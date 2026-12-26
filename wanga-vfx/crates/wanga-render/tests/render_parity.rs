//! CPU <-> GPU simulation render parity (Wave 2 exit gate: SSIM >= 0.98).

use std::path::PathBuf;
use wanga_format::EffectDoc;
use wanga_render::{EffectRenderer, FrameSource, RenderSettings};
use wanga_sim_cpu::CpuSim;
use wanga_sim_gpu::{require_gpu_context, GpuSim};

fn sample_doc() -> EffectDoc {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../examples/kinetic_burst_04.wfx.json");
    EffectDoc::load(&path).expect("sample effect loads")
}

/// Windowed SSIM over luma (8x8 non-overlapping windows).
fn ssim(a: &[u8], b: &[u8], w: usize, h: usize) -> f64 {
    assert_eq!(a.len(), b.len());
    let c1 = (0.01f64 * 255.0).powi(2);
    let c2 = (0.03f64 * 255.0).powi(2);
    let mut total = 0.0;
    let mut windows = 0usize;
    let luma = |buf: &[u8], i: usize| -> f64 {
        0.2126 * buf[i * 4] as f64 + 0.7152 * buf[i * 4 + 1] as f64 + 0.0722 * buf[i * 4 + 2] as f64
    };
    let bs = 8usize;
    let mut y0 = 0;
    while y0 < h {
        let mut x0 = 0;
        while x0 < w {
            let y1 = (y0 + bs).min(h);
            let x1 = (x0 + bs).min(w);
            let n = ((y1 - y0) * (x1 - x0)) as f64;
            let mut sa = 0.0;
            let mut sb = 0.0;
            for y in y0..y1 {
                for x in x0..x1 {
                    let i = y * w + x;
                    sa += luma(a, i);
                    sb += luma(b, i);
                }
            }
            let ma = sa / n;
            let mb = sb / n;
            let mut va = 0.0;
            let mut vb = 0.0;
            let mut cov = 0.0;
            for y in y0..y1 {
                for x in x0..x1 {
                    let i = y * w + x;
                    let da = luma(a, i) - ma;
                    let db = luma(b, i) - mb;
                    va += da * da;
                    vb += db * db;
                    cov += da * db;
                }
            }
            va /= n;
            vb /= n;
            cov /= n;
            let s = ((2.0 * ma * mb + c1) * (2.0 * cov + c2)) / ((ma * ma + mb * mb + c1) * (va + vb + c2));
            total += s;
            windows += 1;
            x0 += bs;
        }
        y0 += bs;
    }
    total / windows as f64
}

#[test]
fn cpu_and_gpu_render_match_ssim() {
    let Some(ctx) = require_gpu_context() else { return };
    let doc = sample_doc();
    let (w, h) = (640u32, 360u32);
    let steps = 51u64; // 0.85 s at 60 fps

    let mut cpu = CpuSim::new(&doc).expect("cpu sim");
    cpu.simulate_to_step(steps);
    let cpu_frame = cpu.frame();
    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).expect("gpu sim");
    gpu.simulate_to_step(steps);

    let mut settings = RenderSettings::for_size(w, h);
    settings.time = steps as f32 / doc.fps as f32;
    let mut renderer = EffectRenderer::new(&ctx.device);

    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Cpu(&cpu_frame), &settings);
    let cpu_img = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("cpu readback");
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    let gpu_img = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("gpu readback");

    // Save artifacts for review.
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../renders");
    let _ = std::fs::create_dir_all(&dir);
    let _ = image::save_buffer(dir.join("parity-cpu.png"), &cpu_img, w, h, image::ExtendedColorType::Rgba8);
    let _ = image::save_buffer(dir.join("parity-gpu.png"), &gpu_img, w, h, image::ExtendedColorType::Rgba8);

    let score = ssim(&cpu_img, &gpu_img, w as usize, h as usize);
    let mut abs = 0u64;
    let mut bright = 0usize;
    for (i, (pa, pb)) in cpu_img.iter().zip(&gpu_img).enumerate() {
        abs += (*pa as i32 - *pb as i32).unsigned_abs() as u64;
        if i % 4 == 0 && (cpu_img[i] as u16 + cpu_img[i + 1] as u16 + cpu_img[i + 2] as u16) > 600 {
            bright += 1;
        }
    }
    let mae = abs as f64 / cpu_img.len() as f64;
    eprintln!("render parity: SSIM={score:.5} MAE={mae:.3}/255 bright_px={bright}");
    assert!(bright > 200, "render looks blank");
    assert!(score >= 0.98, "SSIM {score:.4} below 0.98 gate (MAE {mae:.3})");
}

#[test]
fn render_has_no_particles_past_end_and_image_is_dark() {
    let Some(ctx) = require_gpu_context() else { return };
    let doc = sample_doc();
    let (w, h) = (320u32, 180u32);
    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).expect("gpu sim");
    // 3.8 s: nearly everything has expired before the 4 s loop restarts.
    gpu.simulate_to_step((3.99 * doc.fps as f32) as u64);
    let counts = gpu.read_alive_counts();
    let alive: usize = counts.iter().map(|(_, c)| c).sum();
    eprintln!("alive at 3.99s: {alive} ({counts:?})");
    assert!(alive < 80, "expected a quiet tail before loop, got {alive} alive particles");
    let mut settings = RenderSettings::for_size(w, h);
    settings.time = 3.99;
    let mut renderer = EffectRenderer::new(&ctx.device);
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    let img = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback");
    let max_brightness = img.chunks_exact(4).map(|p| p[0].max(p[1]).max(p[2])).max().unwrap_or(0);
    assert!(max_brightness < 200, "tail frame should be near background, max channel {max_brightness}");
}

#[test]
fn material_renderer_renders_3d_custom_prompt_wgsl_and_all_pbr_map_channels() {
    let Some(ctx) = require_gpu_context() else { return };
    let mut mr = wanga_render::MaterialRenderer::new(&ctx.device);
    let synth = wanga_material::synthesize_material_from_prompt(
        "iridescent emerald crystal with glowing golden contour waves",
    );
    mr.compile_custom_surface(&ctx.device, &synth.wgsl)
        .expect("prompt-synthesized WGSL compiles cleanly");

    let mut cam = wanga_render::OrbitCamera::default();
    cam.distance = 2.65;
    mr.render_3d(&ctx.device, &ctx.queue, &synth.params, &cam, 0.75, 256, 256, 256);
    let main_epoch = mr.view_epoch();
    let rgba = mr.readback_rgba(&ctx.device, &ctx.queue).expect("3d readback");
    let lit = rgba.chunks_exact(4).filter(|p| p[0] > 40 || p[1] > 40 || p[2] > 40).count();
    assert!(lit > 4000, "material 3D render looks empty ({lit} lit px)");

    for ch in wanga_material::MapChannel::ALL {
        mr.render_map_plate(&ctx.device, &ctx.queue, &synth.params, ch, 0.75, 128, 128, 256);
        let plate = mr.readback_rgba(&ctx.device, &ctx.queue).expect("plate readback");
        assert_eq!(plate.len(), 128 * 128 * 4);
    }

    // Thumbnail renders replace the shared view target. Rendering the main view at the old size
    // again must still advance the epoch so the editor rebinds its UI texture instead of freezing.
    mr.render_3d(&ctx.device, &ctx.queue, &synth.params, &cam, 0.75, 256, 256, 256);
    assert_eq!(mr.target_size(), Some((256, 256)));
    assert_ne!(mr.view_epoch(), main_epoch, "view epoch must change after thumbnail renders recreate the shared view");
}

#[test]
fn multi_renderer_vfx_mesh_ribbon_beam_renders_non_empty() {
    let Some(ctx) = require_gpu_context() else { return };
    let mut doc = sample_doc();
    if let Some(em) = doc.nodes.first_mut().and_then(|n| n.as_emitter_mut()) {
        em.renderer.kind = wanga_format::RendererKind::Mesh;
        em.renderer.mesh = wanga_format::MeshKind::Block;
        em.renderer.material = Some("iridescent_chrome".into());
        em.renderer.dispersion = 0.9;
    }
    if let Some(em) = doc.nodes.get_mut(1).and_then(|n| n.as_emitter_mut()) {
        em.renderer.kind = wanga_format::RendererKind::Ribbon;
        em.renderer.trail_segments = 16;
    }
    if let Some(em) = doc.nodes.get_mut(2).and_then(|n| n.as_emitter_mut()) {
        em.renderer.kind = wanga_format::RendererKind::Beam;
        em.renderer.trail_segments = 16;
        em.renderer.branch_depth = 3;
        em.renderer.dispersion = 1.2;
    }
    doc.validate().expect("multi-renderer doc valid");

    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).expect("gpu sim");
    gpu.simulate_to_step(45);
    let mut settings = RenderSettings::for_size(320, 180);
    settings.time = 0.75;
    let mut renderer = EffectRenderer::new(&ctx.device);
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    let rgba = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback");
    let lit = rgba.chunks_exact(4).filter(|p| p[0] > 45 || p[1] > 45 || p[2] > 45).count();
    assert!(lit > 300, "multi-renderer scene looks blank ({lit} lit px)");
    assert_eq!(renderer.last_stats.mesh_emitters, 1);
    assert_eq!(renderer.last_stats.ribbon_emitters, 1);
    assert_eq!(renderer.last_stats.beam_emitters, 1);
}

fn single_mesh_doc(material: &str, custom_wgsl: Option<String>) -> EffectDoc {
    let mut doc = sample_doc();
    doc.nodes.truncate(1);
    let em = doc.nodes[0].as_emitter_mut().expect("emitter");
    em.enabled = true;
    em.visible = true;
    em.origin = [0.0, 0.0, 0.0];
    em.capacity = 1;
    em.spawn.rate = 0.0;
    em.spawn.bursts = vec![wanga_format::Burst { time: 0.0, count: 1 }];
    em.spawn.shape = wanga_format::ShapeConfig::Point;
    em.spawn.lifetime = wanga_format::RangeF::new(2.0, 2.0);
    em.spawn.size = wanga_format::RangeF::new(1.5, 1.5);
    em.spawn.velocity = wanga_format::VelocityConfig::Directional {
        direction: [0.0, 1.0, 0.0],
        speed: wanga_format::RangeF::new(0.0, 0.0),
        spread: 0.0,
        jitter: 0.0,
    };
    em.forces.clear();
    em.renderer.kind = wanga_format::RendererKind::Mesh;
    em.renderer.mesh = wanga_format::MeshKind::Monolith;
    em.renderer.blend = wanga_format::BlendMode::Alpha;
    em.renderer.material = Some(material.into());
    em.renderer.material_wgsl = custom_wgsl;
    em.renderer.material_optical = None;
    em.renderer.size_scale = 1.0;
    em.renderer.size_over_life = vec![
        wanga_core::CurveKey { t: 0.0, v: 1.0 },
        wanga_core::CurveKey { t: 1.0, v: 1.0 },
    ];
    em.renderer.color_over_life = vec![
        wanga_core::GradientStop { t: 0.0, color: [1.0, 1.0, 1.0, 1.0] },
        wanga_core::GradientStop { t: 1.0, color: [1.0, 1.0, 1.0, 1.0] },
    ];
    doc.validate().expect("single mesh doc valid");
    doc
}

fn mean_abs_diff(a: &[u8], b: &[u8]) -> f64 {
    assert_eq!(a.len(), b.len());
    let sum: u64 = a.iter().zip(b).map(|(x, y)| (*x as i32 - *y as i32).unsigned_abs() as u64).sum();
    sum as f64 / a.len() as f64
}

#[test]
fn mesh_vfx_renders_distinct_catalog_materials_without_fallback() {
    let Some(ctx) = require_gpu_context() else { return };
    let doc_a = single_mesh_doc("marble", None);
    let doc_b = single_mesh_doc("tile", None);
    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc_a).expect("gpu sim");
    gpu.simulate_to_step(18);
    let mut settings = RenderSettings::for_size(256, 256);
    settings.camera.distance = 3.8;
    settings.time = 0.3;

    let mut renderer = EffectRenderer::new(&ctx.device);
    renderer.render(&ctx.device, &ctx.queue, &doc_a, FrameSource::Gpu(gpu.emitters()), &settings);
    let img_a = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback marble");
    renderer.render(&ctx.device, &ctx.queue, &doc_b, FrameSource::Gpu(gpu.emitters()), &settings);
    let img_b = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback tile");

    let lit_a = img_a.chunks_exact(4).filter(|p| p[0] > 40 || p[1] > 40 || p[2] > 40).count();
    let lit_b = img_b.chunks_exact(4).filter(|p| p[0] > 40 || p[1] > 40 || p[2] > 40).count();
    let diff = mean_abs_diff(&img_a, &img_b);
    eprintln!("mesh baked PBR catalog diff (marble vs tile): lit=({lit_a},{lit_b}) MAD={diff:.2}");
    assert!(lit_a > 1500 && lit_b > 1500, "catalog mesh renders look empty ({lit_a}, {lit_b})");
    assert!(diff > 5.0, "expected distinct baked PBR output for marble vs tile, got MAD={diff:.2}");
}

#[test]
fn mesh_vfx_renders_custom_synthesized_wgsl_material() {
    let Some(ctx) = require_gpu_context() else { return };
    let synth = wanga_material::synthesize_material_from_prompt(
        "glowing neon cyan volcanic cracks with molten gold veins",
    );
    let base_id = synth.params.material_id.clone();
    let doc_builtin = single_mesh_doc(&base_id, None);
    let doc_custom = single_mesh_doc(&base_id, Some(synth.wgsl.clone()));

    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc_builtin).expect("gpu sim");
    gpu.simulate_to_step(18);
    let mut settings = RenderSettings::for_size(256, 256);
    settings.camera.distance = 3.8;
    settings.time = 0.3;

    let mut renderer = EffectRenderer::new(&ctx.device);
    renderer.render(&ctx.device, &ctx.queue, &doc_builtin, FrameSource::Gpu(gpu.emitters()), &settings);
    let img_builtin = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback builtin");
    renderer.render(&ctx.device, &ctx.queue, &doc_custom, FrameSource::Gpu(gpu.emitters()), &settings);
    let img_custom = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback custom");

    let diff = mean_abs_diff(&img_builtin, &img_custom);
    eprintln!("mesh custom WGSL vs builtin ({base_id}): MAD={diff:.2}");
    assert!(diff > 5.0, "expected custom synthesized WGSL mesh render to differ from builtin, got MAD={diff:.2}");
}

#[test]
fn mesh_optical_tweaks_reuse_bake_cache_and_change_render() {
    let Some(ctx) = require_gpu_context() else { return };
    let mut doc = single_mesh_doc("marble", None);
    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).expect("gpu sim");
    gpu.simulate_to_step(18);
    let mut settings = RenderSettings::for_size(256, 256);
    settings.camera.distance = 3.8;
    settings.time = 0.3;

    let mut renderer = EffectRenderer::new(&ctx.device);
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    assert_eq!(renderer.last_stats.mesh_bakes, 1, "first render bakes the PBR maps");
    let img_base = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback base");

    // Identical document: no re-bake, identical pixels.
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    assert_eq!(renderer.last_stats.mesh_bakes, 0, "unchanged params must reuse the cached bake");
    let img_again = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback again");
    assert!(mean_abs_diff(&img_base, &img_again) < 0.01, "cached bake render should match");

    // Optical-only tweak (clearcoat / sheen / iridescence): uniform update, no re-bake.
    let marble = wanga_material::find_material("marble").expect("marble spec");
    let mut optical = wanga_material::MaterialParams::from_spec(marble).optical();
    optical.clearcoat = 1.0;
    optical.sheen = 1.0;
    optical.iridescence = 0.6;
    doc.nodes[0].as_emitter_mut().unwrap().renderer.material_optical = Some(optical);
    doc.validate().expect("optical doc valid");
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    assert_eq!(renderer.last_stats.mesh_bakes, 0, "optical-only tweak must reuse cached bake targets");
    let img_opt = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("readback optical");
    let diff = mean_abs_diff(&img_base, &img_opt);
    eprintln!("mesh optical uniform-only tweak MAD={diff:.3}");
    assert!(diff > 0.2, "optical tweak should visibly change mesh shading, got MAD={diff:.3}");

    // Bake-affecting tweak: re-bakes once, then caches again.
    doc.nodes[0].as_emitter_mut().unwrap().renderer.material_optical.as_mut().unwrap().roughness_mult = 1.8;
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    assert_eq!(renderer.last_stats.mesh_bakes, 1, "roughness change re-bakes the maps");
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    assert_eq!(renderer.last_stats.mesh_bakes, 0, "settled bake is cached again");
}

#[test]
fn sprite_flipbook_texture_advances_frames_over_lifetime() {
    let Some(ctx) = require_gpu_context() else { return };
    let mut pixels = vec![0u8; 64 * 64 * 4];
    for y in 0..64usize {
        for x in 0..64usize {
            let color = match (x >= 32, y >= 32) {
                (false, false) => [255, 20, 20, 255],   // frame 0: red
                (true, false) => [20, 255, 20, 255],    // frame 1: green
                (false, true) => [20, 20, 255, 255],    // frame 2: blue
                (true, true) => [255, 230, 20, 255],    // frame 3: yellow
            };
            let i = (y * 64 + x) * 4;
            pixels[i..i + 4].copy_from_slice(&color);
        }
    }
    let tex = wanga_render::SpriteTexture::from_rgba(64, 64, [2, 2], pixels).expect("flipbook tex");

    let mut doc = sample_doc();
    doc.nodes.truncate(1);
    let digest = format!("blake3:{}", "a".repeat(64));
    doc.assets.push(wanga_format::AssetRef { alias: "quad_flip".into(), hash: digest, kind: "flipbook".into(), grid: Some([2, 2]) });
    let em = doc.nodes[0].as_emitter_mut().expect("emitter");
    em.enabled = true;
    em.visible = true;
    em.origin = [0.0, 0.0, 0.0];
    em.capacity = 1;
    em.spawn.rate = 0.0;
    em.spawn.bursts = vec![wanga_format::Burst { time: 0.0, count: 1 }];
    em.spawn.shape = wanga_format::ShapeConfig::Point;
    em.spawn.lifetime = wanga_format::RangeF::new(1.0, 1.0);
    em.spawn.size = wanga_format::RangeF::new(2.0, 2.0);
    em.spawn.velocity = wanga_format::VelocityConfig::Directional {
        direction: [0.0, 1.0, 0.0],
        speed: wanga_format::RangeF::new(0.0, 0.0),
        spread: 0.0,
        jitter: 0.0,
    };
    em.forces.clear();
    em.renderer.kind = wanga_format::RendererKind::Sprite;
    em.renderer.texture = Some("quad_flip".into());
    em.renderer.blend = wanga_format::BlendMode::Alpha;
    em.renderer.size_scale = 1.0;
    em.renderer.size_over_life = vec![
        wanga_core::CurveKey { t: 0.0, v: 1.0 },
        wanga_core::CurveKey { t: 1.0, v: 1.0 },
    ];
    em.renderer.color_over_life = vec![
        wanga_core::GradientStop { t: 0.0, color: [1.0, 1.0, 1.0, 1.0] },
        wanga_core::GradientStop { t: 1.0, color: [1.0, 1.0, 1.0, 1.0] },
    ];
    doc.validate().expect("flipbook doc valid");

    let mut renderer = EffectRenderer::new(&ctx.device);
    renderer.set_texture(&ctx.device, &ctx.queue, "quad_flip", &tex);
    let mut settings = RenderSettings::for_size(128, 128);
    settings.camera.distance = 4.0;
    settings.bg_top = [0.0, 0.0, 0.0];
    settings.bg_bottom = [0.0, 0.0, 0.0];
    settings.bloom_intensity = 0.0;

    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).expect("gpu sim");
    gpu.simulate_to_step(7); // ~0.12s -> frame 0 (red)
    settings.time = 0.12;
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    let early = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("early flipbook");

    gpu.simulate_to_step(51); // ~0.85s -> frame 3 (yellow)
    settings.time = 0.85;
    renderer.render(&ctx.device, &ctx.queue, &doc, FrameSource::Gpu(gpu.emitters()), &settings);
    let late = renderer.readback_rgba(&ctx.device, &ctx.queue).expect("late flipbook");

    let avg_rgb = |img: &[u8]| -> (f64, f64, f64) {
        let mut r = 0f64;
        let mut g = 0f64;
        let mut b = 0f64;
        let mut n = 0f64;
        for p in img.chunks_exact(4) {
            if p[0] > 40 || p[1] > 40 || p[2] > 40 {
                r += p[0] as f64;
                g += p[1] as f64;
                b += p[2] as f64;
                n += 1.0;
            }
        }
        assert!(n > 100.0, "flipbook sprite looks empty ({n} lit px)");
        (r / n, g / n, b / n)
    };
    let (er, eg, eb) = avg_rgb(&early);
    let (lr, lg, lb) = avg_rgb(&late);
    eprintln!("flipbook avg RGB: early=({er:.1},{eg:.1},{eb:.1}) late=({lr:.1},{lg:.1},{lb:.1})");
    assert!(er > eg * 2.0 && er > eb * 2.0, "early frame should be red-dominant, got ({er:.1},{eg:.1},{eb:.1})");
    assert!(lr > lb * 2.0 && lg > lb * 2.0, "late frame should be yellow-dominant, got ({lr:.1},{lg:.1},{lb:.1})");
}
