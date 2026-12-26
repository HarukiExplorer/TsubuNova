//! `wanga` headless CLI: validate, inspect, render, export and benchmark `.wfx.json` effects.

use clap::{Parser, Subcommand, ValueEnum};
use std::path::{Path, PathBuf};
use std::time::Instant;
use wanga_format::EffectDoc;
use wanga_mcp::export::{default_export_dir, export_effect_bundle, BundleTarget};
use wanga_render::{parse_view, EffectRenderer, FrameSource, RenderSettings};
use wanga_sim_cpu::CpuSim;
use wanga_sim_gpu::{create_headless_context, GpuSim};

mod sheet;

#[derive(Parser, Debug)]
#[command(name = "wanga", version, about = "Wanga VFX Studio headless CLI")]
struct Cli {
    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Clone, Copy, Debug, ValueEnum)]
enum Backend {
    Cpu,
    Gpu,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, ValueEnum)]
enum ExportTarget {
    Three,
    Unreal,
    Unity,
    Godot,
    Json,
}

impl ExportTarget {
    fn bundle(self) -> BundleTarget {
        match self {
            ExportTarget::Three => BundleTarget::Three,
            ExportTarget::Unreal => BundleTarget::Unreal,
            ExportTarget::Unity => BundleTarget::Unity,
            ExportTarget::Godot => BundleTarget::Godot,
            ExportTarget::Json => BundleTarget::Json,
        }
    }
}

fn export_effect(file: &Path, target: ExportTarget, out: Option<PathBuf>) {
    let doc = load(file);
    let bundle = target.bundle();
    let dir = out.unwrap_or_else(|| default_export_dir(&doc, bundle));
    match export_effect_bundle(&doc, bundle, &dir) {
        Ok(summary) => {
            println!(
                "exported {} [{}] -> {} ({} files)",
                doc.id,
                summary.target.name(),
                summary.dir.display(),
                summary.files.len()
            );
            for f in &summary.files {
                println!("  - {f}");
            }
            for n in &summary.notes {
                println!("  note: {n}");
            }
        }
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(2);
        }
    }
}

fn print_tool_reply(reply: &str) {
    let failed = serde_json::from_str::<serde_json::Value>(reply)
        .ok()
        .map(|v| {
            v.get("error").is_some()
                || v.pointer("/result/isError").and_then(|b| b.as_bool()) == Some(true)
        })
        .unwrap_or(false);
    if failed {
        let message = serde_json::from_str::<serde_json::Value>(reply)
            .ok()
            .and_then(|v| {
                v.pointer("/error/message")
                    .and_then(|m| m.as_str().map(String::from))
                    .or_else(|| {
                        v.pointer("/result/content/0/text")
                            .and_then(|m| m.as_str().map(String::from))
                    })
            })
            .unwrap_or_else(|| reply.to_string());
        eprintln!("bridge push failed: {message}");
        std::process::exit(1);
    }
    println!("{reply}");
}

#[derive(Subcommand, Debug)]
enum Cmd {
    /// Validate a .wfx.json document and print errors.
    Validate { file: PathBuf },
    /// Validate, canonicalize to stdout, or rewrite in place with --write.
    Canonicalize {
        file: PathBuf,
        #[arg(long)]
        write: bool,
        #[arg(long)]
        out: Option<PathBuf>,
    },
    /// Print effect structure, capacities and shader uniform sizes.
    Info { file: PathBuf },
    /// Simulate to a time and render one PNG frame.
    Render {
        file: PathBuf,
        #[arg(long)]
        out: PathBuf,
        #[arg(long, default_value_t = 1.0)]
        time: f32,
        #[arg(long, default_value_t = 1280)]
        width: u32,
        #[arg(long, default_value_t = 720)]
        height: u32,
        /// Camera as "yaw,pitch[,distance]" in degrees/meters.
        #[arg(long, default_value = "22,10")]
        view: String,
        #[arg(long)]
        distance: Option<f32>,
        #[arg(long, value_enum, default_value_t = Backend::Gpu)]
        backend: Backend,
        #[arg(long, default_value_t = 1.0)]
        exposure: f32,
        #[arg(long, default_value_t = 0.36)]
        bloom: f32,
        #[arg(long)]
        solo: Option<String>,
    },
    /// Export an effect plus runtime/integration files for an engine target.
    Export {
        file: PathBuf,
        #[arg(long, value_enum, default_value_t = ExportTarget::Three)]
        target: ExportTarget,
        /// Output folder (default: exports/<effect-id>-<target>).
        #[arg(long)]
        out: Option<PathBuf>,
    },
    /// Render a labelled contact sheet of all library presets and procedural sprites.
    Sheet {
        /// Output PNG path.
        #[arg(long, default_value = "renders/wanga_asset_sheet.png")]
        out: PathBuf,
        /// Override the capture time for every preset cell (default: each preset's preview time).
        #[arg(long)]
        time: Option<f32>,
    },
    /// Render a 6x6 shader-ball contact sheet of all 36 Material Lab shaders (surpassing Caldera).
    MaterialSheet {
        /// Output PNG path.
        #[arg(long, default_value = "renders/wanga_material_sheet.png")]
        out: PathBuf,
        /// Animation timestamp in seconds.
        #[arg(long, default_value_t = 0.65)]
        time: f32,
    },
    /// Render one preset by id directly to a high-res PNG (no external .wfx.json needed).
    RenderPreset {
        /// Built-in preset id (e.g. orbital_singularity, spectral_lightning, iridescent_helix).
        preset: String,
        #[arg(long)]
        out: PathBuf,
        #[arg(long)]
        time: Option<f32>,
        #[arg(long, default_value_t = 1280)]
        width: u32,
        #[arg(long, default_value_t = 720)]
        height: u32,
    },
    /// Bake the accompanying PBR maps (Albedo, Roughness, IoR Specular, Metallic, Normals, Height,
    /// Alpha, AO, Emissive, Curvature) as PNGs + a multi-engine shader for a Material Lab shader.
    MaterialBake {
        /// Material id from the 36-material catalog (e.g. proximity_crystal, bismuth_hopper, marble).
        id: String,
        #[arg(long)]
        out: Option<PathBuf>,
        #[arg(long, default_value_t = 1024, value_parser = clap::value_parser!(u32).range(256..=2048))]
        size: u32,
        /// Shader export dialect: wgsl, glsl, hlsl, unity, unreal, godot, three.
        #[arg(long, default_value = "wgsl")]
        target: String,
    },
    /// Start the Wanga VFX Studio MCP JSON-RPC 2.0 server over stdio.
    Mcp,
    /// Query or live-push effects/materials to Unreal (47701), Unity (47702), or Godot (47703) bridges.
    Bridge {
        /// Engine: unreal, unity, godot, or all (for status).
        engine: String,
        /// Action: status, push-preset, push-material.
        #[arg(default_value = "status")]
        action: String,
        /// Optional preset or material id.
        id: Option<String>,
        /// Optional loopback address override (e.g. 127.0.0.1:47701).
        #[arg(long)]
        address: Option<String>,
    },
    /// Measure simulation + render throughput.
    Bench {
        file: PathBuf,
        #[arg(long, default_value_t = 240)]
        frames: u32,
        #[arg(long, value_enum, default_value_t = Backend::Gpu)]
        backend: Backend,
        #[arg(long, default_value_t = 1280)]
        width: u32,
        #[arg(long, default_value_t = 720)]
        height: u32,
    },
}

/// Upload PNG sprite/flipbook textures referenced by `doc.assets` from `textures/<alias>.png`.
fn load(path: &Path) -> EffectDoc {
    match EffectDoc::load(path) {
        Ok(doc) => doc,
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(2);
        }
    }
}

fn camera_from_args(view: &str, distance: Option<f32>) -> wanga_render::OrbitCamera {
    let mut cam = wanga_render::OrbitCamera::default();
    match parse_view(view) {
        Some((yaw, pitch, dist)) => {
            cam.yaw_deg = yaw;
            cam.pitch_deg = pitch;
            if let Some(d) = dist {
                cam.distance = d;
            }
        }
        None => eprintln!("warning: could not parse --view '{view}', using default"),
    }
    if let Some(d) = distance {
        cam.distance = d;
    }
    cam
}

fn main() {
    let cli = Cli::parse();
    match cli.cmd {
        Cmd::Validate { file } => {
            let doc = load(&file);
            let emitters = doc.enabled_emitters();
            let capacity: u32 = emitters.iter().map(|e| e.capacity).sum();
            println!(
                "OK  {}  [{}]  {} emitters, {} capacity, {} s @ {} fps, seed {}",
                doc.name,
                doc.id,
                emitters.len(),
                capacity,
                doc.duration_sec,
                doc.fps,
                doc.seed
            );
            for e in &emitters {
                println!("  - {:<20} cap={:<7} seed={} forces={} blend={:?}", e.name, e.capacity, e.emitter_seed, e.forces.len(), e.renderer.blend);
            }
        }
        Cmd::Canonicalize { file, write, out } => {
            let doc = load(&file);
            let text = match doc.to_canonical_json() {
                Ok(t) => t,
                Err(e) => {
                    eprintln!("error: {e}");
                    std::process::exit(2);
                }
            };
            if write {
                if let Err(e) = std::fs::write(&file, &text) {
                    eprintln!("error writing {}: {e}", file.display());
                    std::process::exit(2);
                }
                println!("rewrote {}", file.display());
            } else if let Some(out) = out {
                if let Err(e) = std::fs::write(&out, &text) {
                    eprintln!("error writing {}: {e}", out.display());
                    std::process::exit(2);
                }
                println!("wrote {}", out.display());
            } else {
                print!("{text}");
            }
        }
        Cmd::Info { file } => {
            let doc = load(&file);
            println!("{} — {}", doc.name, doc.id);
            println!("duration: {} s @ {} fps, loop={}, seed={}", doc.duration_sec, doc.fps, doc.looping, doc.seed);
            println!("parameters: {:?}", doc.parameters.iter().map(|p| &p.name).collect::<Vec<_>>());
            let mut cap = 0u32;
            for node in &doc.nodes {
                if let Some(e) = node.as_emitter() {
                    let alive_est = (e.spawn.rate * e.spawn.lifetime.max.max(0.2)).ceil() as u32;
                    cap += e.capacity;
                    println!(
                        "  {:<20} id={:<18} cap={:<7} rate={:<7} bursts={} lifetime={:.2}..{:.2} shape={} vel={} sprite={:?} forces={} blend={:?} (est. steady {})",
                        e.name,
                        e.id,
                        e.capacity,
                        e.spawn.rate,
                        e.spawn.bursts.len(),
                        e.spawn.lifetime.min,
                        e.spawn.lifetime.max,
                        e.spawn.shape.code(),
                        e.spawn.velocity.code(),
                        e.renderer.sprite,
                        e.forces.len(),
                        e.renderer.blend,
                        alive_est
                    );
                }
            }
            println!("total capacity: {cap} / ultra tier {}", doc.scalability.tiers.ultra.max_particles);
        }
        Cmd::Render { file, out, time, width, height, view, distance, backend, exposure, bloom, solo } => {
            let doc = load(&file);
            let ctx = match create_headless_context() {
                Ok(c) => c,
                Err(e) => {
                    eprintln!("error: {e}");
                    std::process::exit(1);
                }
            };
            eprintln!("adapter: {} ({})", ctx.adapter_name, ctx.backend);
            let mut settings = RenderSettings::for_size(width, height);
            settings.camera = camera_from_args(&view, distance);
            settings.time = time;
            settings.exposure = exposure;
            settings.bloom_intensity = bloom;
            settings.solo_emitter = solo;
            let mut renderer = EffectRenderer::new(&ctx.device);
            let texture_base = file.parent().unwrap_or_else(|| Path::new("."));
            for warning in renderer.load_doc_textures(&ctx.device, &ctx.queue, &doc, texture_base) {
                eprintln!("warning: {warning}");
            }
            let started = Instant::now();
            match backend {
                Backend::Cpu => {
                    let mut sim = match CpuSim::new(&doc) {
                        Ok(s) => s,
                        Err(e) => {
                            eprintln!("error: {e}");
                            std::process::exit(1);
                        }
                    };
                    let t0 = Instant::now();
                    sim.simulate_to_time(time);
                    let sim_ms = t0.elapsed().as_secs_f32() * 1000.0;
                    let frame = sim.frame();
                    let alive = sim.active_particles();
                    match renderer.render_to_png(&ctx.device, &ctx.queue, &doc, FrameSource::Cpu(&frame), &settings, &out) {
                        Ok(()) => {}
                        Err(e) => {
                            eprintln!("error: {e}");
                            std::process::exit(1);
                        }
                    }
                    eprintln!("cpu sim {:.1} ms, alive={} particles, total {:.1} ms -> {}", sim_ms, alive, started.elapsed().as_secs_f32() * 1000.0, out.display());
                }
                Backend::Gpu => {
                    let mut sim = match GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc) {
                        Ok(s) => s,
                        Err(e) => {
                            eprintln!("error: {e}");
                            std::process::exit(1);
                        }
                    };
                    let t0 = Instant::now();
                    sim.simulate_to_step((time.max(0.0) * doc.fps as f32).round() as u64);
                    let _ = ctx.device.poll(wgpu::Maintain::Wait);
                    let sim_ms = t0.elapsed().as_secs_f32() * 1000.0;
                    if let Err(e) = renderer.render_to_png(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(sim.emitters()), &settings, &out) {
                        eprintln!("error: {e}");
                        std::process::exit(1);
                    }
                    let counts = sim.read_alive_counts();
                    let alive: usize = counts.iter().map(|(_, c)| *c).sum();
                    eprintln!("gpu sim {:.1} ms, alive={} particles, total {:.1} ms -> {}", sim_ms, alive, started.elapsed().as_secs_f32() * 1000.0, out.display());
                }
            }
        }
        Cmd::Export { file, target, out } => export_effect(&file, target, out),
        Cmd::Sheet { out, time } => {
            if let Err(e) = sheet::render_sheet(&out, time) {
                eprintln!("error: {e}");
                std::process::exit(1);
            }
        }
        Cmd::MaterialSheet { out, time } => {
            if let Err(e) = sheet::render_material_sheet(&out, time) {
                eprintln!("error: {e}");
                std::process::exit(1);
            }
        }
        Cmd::RenderPreset { preset, out, time, width, height } => {
            let Some(entry) = wanga_library::PRESETS.iter().find(|p| p.id.eq_ignore_ascii_case(&preset)) else {
                eprintln!("error: unknown preset '{preset}'. Available: {:?}", wanga_library::PRESETS.iter().map(|p| p.id).collect::<Vec<_>>());
                std::process::exit(2);
            };
            let doc = (entry.build)();
            let t = time.unwrap_or(entry.preview_time);
            let ctx = create_headless_context().unwrap_or_else(|e| { eprintln!("error: {e}"); std::process::exit(1); });
            let mut sim = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).unwrap_or_else(|e| { eprintln!("error: {e}"); std::process::exit(1); });
            sim.simulate_to_step((t.max(0.0) * doc.fps as f32).round() as u64);
            let _ = ctx.device.poll(wgpu::Maintain::Wait);
            let mut settings = RenderSettings::for_size(width, height);
            settings.time = t;
            settings.camera.yaw_deg = 22.0;
            settings.camera.pitch_deg = 10.0;
            settings.camera.distance = entry.preview_dist;
            let mut renderer = EffectRenderer::new(&ctx.device);
            if let Err(e) = renderer.render_to_png(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(sim.emitters()), &settings, &out) {
                eprintln!("error: {e}");
                std::process::exit(1);
            }
            println!("preset {} @ {:.2}s ({}x{}) -> {}", entry.id, t, width, height, out.display());
        }
        Cmd::MaterialBake { id, out, size, target } => {
            let Some(spec) = wanga_material::find_material(&id) else {
                eprintln!("error: unknown material '{id}'");
                std::process::exit(2);
            };
            let params = wanga_material::MaterialParams::from_spec(spec);
            let out_dir = out.unwrap_or_else(|| PathBuf::from("exports").join("materials").join(spec.id));
            let shader_target = match target.to_ascii_lowercase().as_str() {
                "wgsl" => wanga_material::ShaderExportTarget::Wgsl,
                "glsl" => wanga_material::ShaderExportTarget::Glsl450,
                "hlsl" => wanga_material::ShaderExportTarget::HlslSm6,
                "unity" => wanga_material::ShaderExportTarget::UnityShaderLab,
                "unreal" | "usf" => wanga_material::ShaderExportTarget::UnrealUsf,
                "godot" | "gdshader" => wanga_material::ShaderExportTarget::GodotSpatial,
                "three" | "tsl" => wanga_material::ShaderExportTarget::ThreeTsl,
                other => {
                    eprintln!("error: unknown shader target '{other}' (expected wgsl, glsl, hlsl, unity, unreal, godot, or three)");
                    std::process::exit(2);
                }
            };
            let ctx = create_headless_context().unwrap_or_else(|e| { eprintln!("error: {e}"); std::process::exit(1); });
            let mut mr = wanga_render::MaterialRenderer::new(&ctx.device);
            let files = mr.export_pbr_pack(&ctx.device, &ctx.queue, &params, &out_dir, size, 0.65).unwrap_or_else(|e| {
                eprintln!("error: {e}");
                std::process::exit(1);
            });
            let shader_code = wanga_material::export_material_shader(spec, &params, None, shader_target);
            let shader_file = format!("{}.{}", spec.id, shader_target.extension());
            if let Err(e) = std::fs::write(out_dir.join(&shader_file), shader_code) {
                eprintln!("error writing shader: {e}");
                std::process::exit(1);
            }
            println!("baked {} ({} maps + {}) -> {}", spec.id, files.len(), shader_file, out_dir.display());
        }
        Cmd::Mcp => {
            let mut server = wanga_mcp::McpServer::default();
            if let Err(e) = server.serve_stdio() {
                eprintln!("mcp error: {e}");
                std::process::exit(1);
            }
        }
        Cmd::Bridge { engine, action, id, address } => {
            if engine.eq_ignore_ascii_case("all") && action.eq_ignore_ascii_case("status") {
                println!("{}", serde_json::to_string_pretty(&wanga_mcp::bridge::probe_all()).unwrap());
                return;
            }
            let Some(target) = wanga_mcp::bridge::EngineTarget::parse(&engine) else {
                eprintln!("error: unknown engine '{engine}' (expected unreal, unity, godot, or all)");
                std::process::exit(2);
            };
            match action.to_ascii_lowercase().as_str() {
                "status" => {
                    println!("{}", serde_json::to_string_pretty(&wanga_mcp::bridge::probe_engine(target, address.as_deref())).unwrap());
                }
                "push-preset" => {
                    let pid = id.as_deref().unwrap_or("orbital_singularity");
                    let mut srv = wanga_mcp::McpServer::default();
                    let req = serde_json::json!({
                        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
                        "params": { "name": "bridge_push_effect", "arguments": { "engine": target.name(), "preset": pid, "address": address } }
                    });
                    if let Some(reply) = srv.handle_json(&req.to_string()) {
                        print_tool_reply(&reply);
                    }
                }
                "push-material" => {
                    let mid = id.as_deref().unwrap_or("proximity_crystal");
                    let mut srv = wanga_mcp::McpServer::default();
                    let req = serde_json::json!({
                        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
                        "params": { "name": "bridge_push_material", "arguments": { "engine": target.name(), "material_id": mid, "address": address } }
                    });
                    if let Some(reply) = srv.handle_json(&req.to_string()) {
                        print_tool_reply(&reply);
                    }
                }
                other => {
                    eprintln!("error: unknown bridge action '{other}' (expected status, push-preset, push-material)");
                    std::process::exit(2);
                }
            }
        }
        Cmd::Bench { file, frames, backend, width, height } => {
            let doc = load(&file);
            let ctx = match create_headless_context() {
                Ok(c) => c,
                Err(e) => {
                    eprintln!("error: {e}");
                    std::process::exit(1);
                }
            };
            let mut settings = RenderSettings::for_size(width, height);
            settings.camera = camera_from_args("22,10", None);
            let mut renderer = EffectRenderer::new(&ctx.device);
            match backend {
                Backend::Cpu => {
                    let mut sim = match CpuSim::new(&doc) {
                        Ok(s) => s,
                        Err(e) => {
                            eprintln!("error: {e}");
                            std::process::exit(1);
                        }
                    };
                    let mut sim_total = 0.0f64;
                    let mut render_total = 0.0f64;
                    let mut alive_max = 0usize;
                    for i in 0..frames {
                        let t = i as f32 * sim.dt();
                        let a = Instant::now();
                        sim.simulate_to_time(t);
                        sim_total += a.elapsed().as_secs_f64();
                        alive_max = alive_max.max(sim.active_particles());
                        let frame = sim.frame();
                        settings.time = sim.time_sec();
                        let b = Instant::now();
                        renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Cpu(&frame), &settings);
                        render_total += b.elapsed().as_secs_f64();
                    }
                    let _ = ctx.device.poll(wgpu::Maintain::Wait);
                    let n = frames.max(1) as f64;
                    println!(
                        "CPU backend: {frames} frames @ {width}x{height} | sim {:.2} ms/frame | render-submit {:.2} ms/frame | peak alive {alive_max}",
                        sim_total * 1000.0 / n,
                        render_total * 1000.0 / n
                    );
                }
                Backend::Gpu => {
                    let mut sim = match GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc) {
                        Ok(s) => s,
                        Err(e) => {
                            eprintln!("error: {e}");
                            std::process::exit(1);
                        }
                    };
                    // Warm up pipelines.
                    sim.step();
                    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(sim.emitters()), &settings);
                    let _ = ctx.device.poll(wgpu::Maintain::Wait);
                    sim.reset();
                    let start = Instant::now();
                    for i in 0..frames {
                        sim.step();
                        settings.time = (i as f32 + 1.0) * sim.dt();
                        renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(sim.emitters()), &settings);
                        if i % 30 == 29 {
                            let _ = ctx.device.poll(wgpu::Maintain::Wait);
                        }
                    }
                    let _ = ctx.device.poll(wgpu::Maintain::Wait);
                    let total = start.elapsed().as_secs_f64();
                    let n = frames.max(1) as f64;
                    println!(
                        "GPU backend: {frames} frames @ {width}x{height} | {:.2} ms/frame ({:.1} FPS, sim+render queued + blits) | adapter {}",
                        total * 1000.0 / n,
                        1.0 / (total / n),
                        ctx.adapter_name
                    );
                }
            }
        }
    }
}
