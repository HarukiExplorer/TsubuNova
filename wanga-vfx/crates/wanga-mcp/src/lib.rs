//! `wanga-mcp` — Full Model Context Protocol (MCP) JSON-RPC 2.0 server for Wanga VFX Studio
//! with VFX authoring, Material Lab baking/shader codegen, Prompt-to-VFX, Prompt-to-Material,
//! and live Unreal / Unity / Godot loopback editor bridges.
//!
//! Bridge tools (`bridge_status`, `bridge_push_effect`, `bridge_push_material`,
//! `bridge_set_param`, `bridge_trigger_event`) call the engine-side scripts over newline-delimited
//! JSON-RPC on loopback TCP (see [`bridge`]). The engine scripts own the project-side contract:
//! file locations, spawn/reload of matching actors, copying baked maps into the project, and
//! applying parameters or playback/custom events to live effects.

pub mod bridge;
pub mod export;

use bridge::{call_bridge, probe_all, probe_engine, EngineTarget};
use export::{default_export_dir, export_effect_bundle, BundleTarget};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use wanga_format::{
    normalize_branch_depth, normalize_trail_segments, EffectDoc, MeshKind, RendererKind, SpriteShape,
};
use wanga_library::{
    apply_part, synthesize_effect_from_prompt, ComposeMode, ComposeOpts, PALETTES, PARTS, PRESETS,
};
use wanga_material::{
    default_custom_wgsl, export_material_shader, find_material, synthesize_material_from_prompt,
    MaterialParams, ShaderExportTarget, MATERIALS,
};
use wanga_render::{EffectRenderer, FrameSource, MaterialRenderer, OrbitCamera, RenderSettings};
use wanga_sim_gpu::{create_headless_context, GpuSim};

pub const MCP_PROTOCOL_VERSION: &str = "2024-11-05";

pub struct McpServer {
    pub active_doc: EffectDoc,
    /// Folder of the loaded `.wfx.json`, used to resolve `textures/<alias>.png` for renders.
    pub active_doc_dir: Option<PathBuf>,
    pub active_material: MaterialParams,
    pub active_material_wgsl: String,
    pub workspace_root: PathBuf,
}

impl Default for McpServer {
    fn default() -> Self {
        let doc = (PRESETS[0].build)();
        let mat_spec = &MATERIALS[24];
        let active_material = MaterialParams::from_spec(mat_spec);
        let active_material_wgsl = default_custom_wgsl(mat_spec);
        let workspace_root = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
        Self { active_doc: doc, active_doc_dir: None, active_material, active_material_wgsl, workspace_root }
    }
}

impl McpServer {
    pub fn new(workspace_root: PathBuf) -> Self {
        let mut s = Self::default();
        s.workspace_root = workspace_root;
        s
    }

    /// Lexically normalize a path by dropping `.` and folding `..` into the preceding component.
    fn lexical_normalize(path: &Path) -> PathBuf {
        let mut out = PathBuf::new();
        for comp in path.components() {
            match comp {
                std::path::Component::CurDir => {}
                std::path::Component::ParentDir => {
                    out.pop();
                }
                other => out.push(other.as_os_str()),
            }
        }
        out
    }

    /// Canonicalize the deepest existing entry of `path` and re-append the missing tail.
    /// Returns `None` when an existing entry cannot be canonicalized (for example a dangling
    /// symlink), so callers fail closed instead of accepting a path that may escape the root.
    fn canonicalize_existing_ancestor(path: &Path) -> Option<PathBuf> {
        let mut probe = path;
        let mut suffix: Vec<std::ffi::OsString> = Vec::new();
        loop {
            match std::fs::symlink_metadata(probe) {
                Ok(_) => break,
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
                    suffix.push(probe.file_name()?.to_os_string());
                    let parent = probe.parent()?;
                    if parent == probe {
                        return None;
                    }
                    probe = parent;
                }
                Err(_) => return None,
            }
        }
        let mut out = std::fs::canonicalize(probe).ok()?;
        for name in suffix.iter().rev() {
            out.push(name);
        }
        Some(out)
    }

    /// Resolve a user-supplied path inside `workspace_root`. Relative paths may not contain
    /// `..` or a drive prefix. Absolute paths are accepted only when their resolved target is
    /// inside the workspace root, including after following symlinks on existing components.
    fn resolve_path(&self, raw: &str) -> Result<PathBuf, String> {
        let p = Path::new(raw);
        let root_canon = std::fs::canonicalize(&self.workspace_root).ok();
        let root_abs = match &root_canon {
            Some(root) => root.clone(),
            None => {
                let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
                Self::lexical_normalize(&cwd.join(&self.workspace_root))
            }
        };
        let candidate_abs = if p.is_absolute() {
            Self::lexical_normalize(p)
        } else {
            if p.components().any(|c| matches!(c, std::path::Component::ParentDir | std::path::Component::Prefix(_))) {
                return Err(format!("relative path '{raw}' may not traverse parent directories ('..') or use a drive prefix"));
            }
            root_abs.join(p)
        };
        let inside = match &root_canon {
            Some(root) => Self::canonicalize_existing_ancestor(&candidate_abs)
                .is_some_and(|resolved| resolved.starts_with(root)),
            None => candidate_abs.starts_with(&root_abs),
        };
        if !inside {
            return Err(format!("path '{raw}' is outside the workspace root"));
        }
        if p.is_absolute() {
            Ok(candidate_abs)
        } else {
            Ok(self.workspace_root.join(p))
        }
    }

    /// Bake the accompanying PBR map pack for `params` into `raw_dir`, optionally compiling a
    /// custom WGSL surface first. Shared by prompt, bake and live bridge-push tools.
    fn bake_material_pack(
        &self,
        params: &MaterialParams,
        custom: Option<&str>,
        raw_dir: &str,
        size: u32,
    ) -> Result<(PathBuf, Vec<String>), String> {
        let out_dir = self.resolve_path(raw_dir)?;
        let size = size.clamp(256, 2048);
        let ctx = create_headless_context().map_err(|e| format!("map bake failed: {e}"))?;
        let mut mr = MaterialRenderer::new(&ctx.device);
        if let Some(code) = custom {
            mr.compile_custom_surface(&ctx.device, code)
                .map_err(|e| format!("WGSL compile error: {e}"))?;
        }
        let files = mr
            .export_pbr_pack(&ctx.device, &ctx.queue, params, &out_dir, size, 0.5)
            .map_err(|e| format!("map bake failed: {e}"))?;
        Ok((out_dir, files))
    }

    /// Run stdio loop, auto-detecting both newline-delimited JSON-RPC and `Content-Length:` MCP framing.
    pub fn serve_stdio(&mut self) -> std::io::Result<()> {
        let stdin = std::io::stdin();
        let stdout = std::io::stdout();
        let mut reader = BufReader::new(stdin.lock());
        let mut out = stdout.lock();

        while let Some((payload, framed)) = read_next_message(&mut reader)? {
            if let Some(reply) = self.handle_json(&payload) {
                if framed {
                    write!(out, "Content-Length: {}\r\n\r\n{}", reply.len(), reply)?;
                } else {
                    writeln!(out, "{reply}")?;
                }
                out.flush()?;
            }
        }
        Ok(())
    }

    /// Handle a single JSON-RPC 2.0 request string. Returns `None` for notifications.
    pub fn handle_json(&mut self, input: &str) -> Option<String> {
        let msg: Value = match serde_json::from_str(input) {
            Ok(v) => v,
            Err(e) => {
                return Some(
                    json!({
                        "jsonrpc": "2.0",
                        "id": Value::Null,
                        "error": { "code": -32700, "message": format!("parse error: {e}") }
                    })
                    .to_string(),
                );
            }
        };
        let id = msg.get("id").cloned();
        let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
        let params = msg.get("params").cloned().unwrap_or_else(|| json!({}));

        // JSON-RPC notifications have no `id` and expect no response.
        if id.is_none() || method.starts_with("notifications/") {
            return None;
        }
        let id = id.unwrap();

        let result = match method {
            "initialize" => Ok(json!({
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {
                    "tools": { "listChanged": false },
                    "resources": { "subscribe": false, "listChanged": false }
                },
                "serverInfo": {
                    "name": "wanga-vfx-mcp",
                    "version": env!("CARGO_PKG_VERSION")
                }
            })),
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": tool_definitions() })),
            "tools/call" => {
                let name = params.get("name").and_then(Value::as_str).unwrap_or("");
                let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
                match self.dispatch_tool(name, &args) {
                    Ok(val) => Ok(json!({
                        "content": [{ "type": "text", "text": serde_json::to_string_pretty(&val).unwrap_or_default() }],
                        "isError": false
                    })),
                    Err(err) => Ok(json!({
                        "content": [{ "type": "text", "text": err }],
                        "isError": true
                    })),
                }
            }
            "resources/list" => Ok(json!({
                "resources": [
                    { "uri": "wanga://presets", "name": "VFX Presets", "mimeType": "application/json" },
                    { "uri": "wanga://materials", "name": "Material Lab Catalog (36 shaders)", "mimeType": "application/json" },
                    { "uri": "wanga://active-effect", "name": "Active Effect Document", "mimeType": "application/json" },
                    { "uri": "wanga://bridges", "name": "Unreal / Unity / Godot Live Bridge Status", "mimeType": "application/json" }
                ]
            })),
            "resources/read" => {
                let uri = params.get("uri").and_then(Value::as_str).unwrap_or("");
                match self.read_resource(uri) {
                    Ok(text) => Ok(json!({
                        "contents": [{ "uri": uri, "mimeType": "application/json", "text": text }]
                    })),
                    Err(e) => Err((-32602, e)),
                }
            }
            _ => Err((-32601, format!("unknown method '{method}'"))),
        };

        let resp = match result {
            Ok(res) => json!({ "jsonrpc": "2.0", "id": id, "result": res }),
            Err((code, message)) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }),
        };
        Some(resp.to_string())
    }

    fn read_resource(&self, uri: &str) -> Result<String, String> {
        let v = match uri {
            "wanga://presets" => json!(PRESETS.iter().map(|p| json!({
                "id": p.id, "name": p.name, "category": p.category.label(), "tagline": p.tagline
            })).collect::<Vec<_>>()),
            "wanga://materials" => json!(MATERIALS.iter().map(|m| json!({
                "id": m.id, "name": m.name, "family": m.family.label(), "shader_id": m.shader_id
            })).collect::<Vec<_>>()),
            "wanga://active-effect" => serde_json::to_value(&self.active_doc).map_err(|e| e.to_string())?,
            "wanga://bridges" => probe_all(),
            _ => return Err(format!("unknown resource '{uri}'")),
        };
        serde_json::to_string_pretty(&v).map_err(|e| e.to_string())
    }

    fn dispatch_tool(&mut self, name: &str, args: &Value) -> Result<Value, String> {
        match name {
            "list_presets" => Ok(json!({
                "presets": PRESETS.iter().map(|p| json!({
                    "id": p.id, "name": p.name, "category": p.category.label(), "tagline": p.tagline, "preview_time": p.preview_time
                })).collect::<Vec<_>>(),
                "parts_count": PARTS.len(),
                "palettes": PALETTES.iter().map(|p| p.name).collect::<Vec<_>>()
            })),

            "load_effect" => {
                if let Some(pid) = args.get("preset").and_then(Value::as_str) {
                    let p = PRESETS
                        .iter()
                        .find(|p| p.id.eq_ignore_ascii_case(pid) || p.name.eq_ignore_ascii_case(pid))
                        .ok_or_else(|| format!("unknown preset '{pid}'"))?;
                    self.active_doc = (p.build)();
                    self.active_doc_dir = None;
                    Ok(json!({ "loaded": self.active_doc.id, "name": self.active_doc.name, "emitters": self.active_doc.emitters().len() }))
                } else if let Some(file) = args.get("file").and_then(Value::as_str) {
                    let path = self.resolve_path(file)?;
                    let doc = EffectDoc::load(&path).map_err(|e| e.to_string())?;
                    self.active_doc_dir = path.parent().map(Path::to_path_buf);
                    self.active_doc = doc;
                    Ok(json!({ "loaded": self.active_doc.id, "file": path.display().to_string(), "emitters": self.active_doc.emitters().len() }))
                } else {
                    Err("provide either 'preset' or 'file'".into())
                }
            }

            "validate_effect" => {
                let doc = if let Some(raw) = args.get("json").and_then(Value::as_str) {
                    EffectDoc::from_json(raw).map_err(|e| e.to_string())?
                } else if let Some(file) = args.get("file").and_then(Value::as_str) {
                    let path = self.resolve_path(file)?;
                    EffectDoc::load(&path).map_err(|e| e.to_string())?
                } else {
                    self.active_doc.clone()
                };
                doc.validate().map_err(|e| e.to_string())?;
                Ok(json!({
                    "valid": true,
                    "id": doc.id,
                    "name": doc.name,
                    "emitters": doc.emitters().len(),
                    "capacity": doc.enabled_emitters().iter().map(|e| e.capacity).sum::<u32>()
                }))
            }

            "inspect_effect" => {
                let doc = if let Some(file) = args.get("file").and_then(Value::as_str) {
                    EffectDoc::load(&self.resolve_path(file)?).map_err(|e| e.to_string())?
                } else {
                    self.active_doc.clone()
                };
                let emitters: Vec<Value> = doc.emitters().into_iter().map(|e| json!({
                    "id": e.id,
                    "name": e.name,
                    "enabled": e.enabled,
                    "capacity": e.capacity,
                    "rate": e.spawn.rate,
                    "renderer_kind": format!("{:?}", e.renderer.kind),
                    "sprite": e.renderer.sprite.label(),
                    "mesh": e.renderer.mesh.label(),
                    "material": e.renderer.material,
                    "emissive": e.renderer.emissive,
                    "dispersion": e.renderer.dispersion,
                    "branch_depth": e.renderer.branch_depth,
                    "forces": e.forces.len()
                })).collect();
                Ok(json!({
                    "id": doc.id,
                    "name": doc.name,
                    "duration_sec": doc.duration_sec,
                    "fps": doc.fps,
                    "emitters": emitters,
                    "parameters": doc.parameters
                }))
            }

            "edit_emitter" => {
                let id = args.get("emitter_id").and_then(Value::as_str).ok_or("missing 'emitter_id'")?;
                let mut candidate = self.active_doc.clone();
                let em = candidate
                    .emitter_mut(id)
                    .ok_or_else(|| format!("emitter '{id}' not found"))?;
                if let Some(v) = args.get("enabled").and_then(Value::as_bool) { em.enabled = v; }
                if let Some(v) = args.get("rate").and_then(Value::as_f64) { em.spawn.rate = v as f32; }
                if let Some(v) = args.get("emissive").and_then(Value::as_f64) { em.renderer.emissive = (v as f32).clamp(0.0, 64.0); }
                if let Some(v) = args.get("size_scale").and_then(Value::as_f64) { em.renderer.size_scale = (v as f32).clamp(0.05, 10.0); }
                if let Some(v) = args.get("dispersion").and_then(Value::as_f64) { em.renderer.dispersion = (v as f32).clamp(0.0, 2.0); }
                if let Some(v) = args.get("branch_depth").and_then(Value::as_u64) { em.renderer.branch_depth = normalize_branch_depth(v as u32); }
                if let Some(v) = args.get("trail_segments").and_then(Value::as_u64) { em.renderer.trail_segments = normalize_trail_segments(v as u32); }
                if let Some(mat) = args.get("material").and_then(Value::as_str) {
                    em.renderer.material = if mat.is_empty() { None } else { Some(mat.to_string()) };
                }
                if let Some(rk) = args.get("renderer_kind").and_then(Value::as_str) {
                    em.renderer.kind = match rk.to_ascii_lowercase().as_str() {
                        "sprite" => RendererKind::Sprite,
                        "ribbon" => RendererKind::Ribbon,
                        "beam" => RendererKind::Beam,
                        "mesh" => RendererKind::Mesh,
                        _ => return Err(format!("unknown renderer_kind '{rk}'")),
                    };
                }
                if let Some(mk) = args.get("mesh").and_then(Value::as_str) {
                    em.renderer.mesh = MeshKind::ALL
                        .iter()
                        .copied()
                        .find(|k| k.label().eq_ignore_ascii_case(mk) || format!("{k:?}").eq_ignore_ascii_case(mk))
                        .ok_or_else(|| format!("unknown mesh '{mk}'"))?;
                }
                if let Some(sp) = args.get("sprite").and_then(Value::as_str) {
                    em.renderer.sprite = SpriteShape::ALL
                        .iter()
                        .copied()
                        .find(|s| s.label().eq_ignore_ascii_case(sp) || format!("{s:?}").eq_ignore_ascii_case(sp))
                        .ok_or_else(|| format!("unknown sprite '{sp}'"))?;
                }
                if let Some(arr) = args.get("origin").and_then(Value::as_array) {
                    if arr.len() == 3 {
                        em.origin = [
                            arr[0].as_f64().unwrap_or(0.0) as f32,
                            arr[1].as_f64().unwrap_or(0.0) as f32,
                            arr[2].as_f64().unwrap_or(0.0) as f32,
                        ];
                    }
                }
                candidate.validate().map_err(|e| e.to_string())?;
                self.active_doc = candidate;
                Ok(json!({ "updated": id, "emitters": self.active_doc.emitters().len() }))
            }

            "compose_part" => {
                let part_id = args.get("part_id").and_then(Value::as_str).ok_or("missing 'part_id'")?;
                let part = PARTS
                    .iter()
                    .find(|p| p.id.eq_ignore_ascii_case(part_id) || p.name.eq_ignore_ascii_case(part_id))
                    .ok_or_else(|| format!("unknown part '{part_id}'"))?;
                let mode = match args.get("mode").and_then(Value::as_str).unwrap_or("append") {
                    "replace" => ComposeMode::Replace,
                    "new" => ComposeMode::New,
                    _ => ComposeMode::Append,
                };
                let replace_id = args.get("replace_id").and_then(Value::as_str);
                let opts = ComposeOpts {
                    scale: args.get("scale").and_then(Value::as_f64).unwrap_or(1.0) as f32,
                    emissive: args.get("emissive").and_then(Value::as_f64).unwrap_or(1.0) as f32,
                    start_delay: args.get("start_delay").and_then(Value::as_f64).unwrap_or(0.0) as f32,
                };
                let (first_id, msg) = apply_part(&mut self.active_doc, part, mode, replace_id, &opts)?;
                Ok(json!({ "message": msg, "first_emitter_id": first_id, "emitters": self.active_doc.emitters().len() }))
            }

            "prompt_to_vfx" => {
                let prompt = args.get("prompt").and_then(Value::as_str).ok_or("missing 'prompt'")?;
                let (doc, summary) = synthesize_effect_from_prompt(prompt)?;
                let saved = if let Some(out) = args.get("save_path").and_then(Value::as_str) {
                    let path = self.resolve_path(out)?;
                    if let Some(parent) = path.parent() {
                        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                    }
                    let json_text = doc.to_canonical_json().map_err(|e| e.to_string())?;
                    std::fs::write(&path, json_text).map_err(|e| e.to_string())?;
                    Some(path.display().to_string())
                } else {
                    None
                };
                self.active_doc = doc;
                self.active_doc_dir = None;
                Ok(json!({
                    "id": self.active_doc.id,
                    "name": self.active_doc.name,
                    "emitters": self.active_doc.emitters().len(),
                    "summary": summary,
                    "saved_path": saved
                }))
            }

            "render_preview" => {
                let out_str = args.get("out").and_then(Value::as_str).unwrap_or("renders/mcp_preview.png");
                let out_path = self.resolve_path(out_str)?;
                let time = args.get("time").and_then(Value::as_f64).unwrap_or(1.2) as f32;
                let width = args.get("width").and_then(Value::as_u64).unwrap_or(960).clamp(64, 2048) as u32;
                let height = args.get("height").and_then(Value::as_u64).unwrap_or(540).clamp(64, 2048) as u32;
                let distance = args.get("distance").and_then(Value::as_f64).unwrap_or(5.6) as f32;

                let ctx = create_headless_context().map_err(|e| e.to_string())?;
                let mut sim = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &self.active_doc)
                    .map_err(|e| e.to_string())?;
                sim.simulate_to_step((time.max(0.0) * self.active_doc.fps as f32).round() as u64);
                let _ = ctx.device.poll(wgpu::Maintain::Wait);
                let mut settings = RenderSettings::for_size(width, height);
                settings.time = time;
                settings.camera.distance = distance;
                let mut renderer = EffectRenderer::new(&ctx.device);
                let texture_base = self
                    .active_doc_dir
                    .clone()
                    .unwrap_or_else(|| self.workspace_root.clone());
                let texture_warnings = renderer.load_doc_textures(&ctx.device, &ctx.queue, &self.active_doc, &texture_base);
                renderer
                    .render_to_png(&ctx.device, &ctx.queue, &self.active_doc, FrameSource::Gpu(sim.emitters()), &settings, &out_path)
                    .map_err(|e| e.to_string())?;
                Ok(json!({
                    "out": out_path.display().to_string(),
                    "width": width,
                    "height": height,
                    "time": time,
                    "texture_warnings": texture_warnings,
                    "stats": {
                        "mesh_emitters": renderer.last_stats.mesh_emitters,
                        "ribbon_emitters": renderer.last_stats.ribbon_emitters,
                        "beam_emitters": renderer.last_stats.beam_emitters,
                        "sprite_emitters": renderer.last_stats.sprite_emitters
                    }
                }))
            }

            "export_engine_bundle" => {
                let target_raw = args.get("target").and_then(Value::as_str).unwrap_or("json");
                let target = BundleTarget::parse(target_raw)
                    .ok_or_else(|| format!("unknown export target '{target_raw}' (expected three, unreal, unity, godot, or json)"))?;
                let out_str = match args.get("out").and_then(Value::as_str) {
                    Some(out) => out.to_string(),
                    None => default_export_dir(&self.active_doc, target).to_string_lossy().into_owned(),
                };
                let dir = self.resolve_path(&out_str)?;
                let summary = export_effect_bundle(&self.active_doc, target, &dir)?;
                Ok(json!({
                    "exported_dir": summary.dir.display().to_string(),
                    "target": summary.target.name(),
                    "document": summary.document,
                    "files": summary.files,
                    "notes": summary.notes
                }))
            }

            "list_materials" => {
                let family_filter = args.get("family").and_then(Value::as_str).map(|s| s.to_ascii_lowercase());
                let items: Vec<Value> = MATERIALS
                    .iter()
                    .filter(|m| {
                        family_filter.as_ref().is_none_or(|f| {
                            f == "all" || m.family.label().to_ascii_lowercase().contains(f)
                        })
                    })
                    .map(|m| json!({
                        "id": m.id,
                        "name": m.name,
                        "family": m.family.label(),
                        "shader_id": m.shader_id,
                        "note": m.note,
                        "emissive": m.emissive,
                        "iridescence": m.iridescence,
                        "transmission": m.transmission,
                        "dispersion": m.dispersion
                    }))
                    .collect();
                Ok(json!({ "count": items.len(), "materials": items }))
            }

            "inspect_material" => {
                let id = args.get("id").and_then(Value::as_str).unwrap_or(&self.active_material.material_id);
                let spec = find_material(id).ok_or_else(|| format!("unknown material '{id}'"))?;
                Ok(json!({
                    "id": spec.id,
                    "name": spec.name,
                    "family": spec.family.label(),
                    "shader_id": spec.shader_id,
                    "note": spec.note,
                    "depth": spec.depth,
                    "ior": spec.ior,
                    "clearcoat": spec.clearcoat,
                    "iridescence": spec.iridescence,
                    "transmission": spec.transmission,
                    "dispersion": spec.dispersion,
                    "sss": spec.sss,
                    "emissive": spec.emissive,
                    "default_wgsl": default_custom_wgsl(spec)
                }))
            }

            "prompt_to_material" => {
                let prompt = args.get("prompt").and_then(Value::as_str).ok_or("missing 'prompt'")?;
                let synth = synthesize_material_from_prompt(prompt);
                let mut compiled = None;
                let mut rendered_path = None;
                let mut baked_dir = None;
                let mut baked_files = None;
                if let Some(out_str) = args.get("render_out").and_then(Value::as_str) {
                    let out_path = self.resolve_path(out_str)?;
                    if let Some(parent) = out_path.parent() {
                        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                    }
                    let ctx = create_headless_context().map_err(|e| e.to_string())?;
                    let mut mr = MaterialRenderer::new(&ctx.device);
                    mr.compile_custom_surface(&ctx.device, &synth.wgsl)
                        .map_err(|e| format!("WGSL compile error: {e}"))?;
                    compiled = Some(true);
                    let mut cam = OrbitCamera::default();
                    cam.distance = 2.65;
                    mr.render_3d(&ctx.device, &ctx.queue, &synth.params, &cam, 0.75, 512, 512, 512);
                    let rgba = mr.readback_rgba(&ctx.device, &ctx.queue).map_err(|e| e.to_string())?;
                    let img: image::RgbaImage = image::ImageBuffer::from_raw(512, 512, rgba)
                        .ok_or("bad material image dimensions")?;
                    img.save(&out_path).map_err(|e| e.to_string())?;
                    rendered_path = Some(out_path.display().to_string());
                }
                if let Some(out_str) = args.get("bake_dir").and_then(Value::as_str) {
                    let size = args.get("bake_size").and_then(Value::as_u64).unwrap_or(512) as u32;
                    let (out_dir, files) = self.bake_material_pack(&synth.params, Some(&synth.wgsl), out_str, size)?;
                    compiled = Some(true);
                    baked_dir = Some(out_dir.display().to_string());
                    baked_files = Some(files);
                }
                // Commit the active material only after every requested compile/bake/render
                // succeeded, so a failed call cannot leave an uncompiled custom shader active.
                self.active_material = synth.params.clone();
                self.active_material_wgsl = synth.wgsl.clone();
                Ok(json!({
                    "material_id": synth.params.material_id,
                    "mesh": synth.params.mesh.label(),
                    "summary": synth.summary,
                    "compiled": compiled,
                    "render_out": rendered_path,
                    "bake_dir": baked_dir,
                    "baked_files": baked_files,
                    "wgsl": synth.wgsl
                }))
            }

            "bake_material_maps" => {
                let id = args.get("id").and_then(Value::as_str).unwrap_or(&self.active_material.material_id);
                let params = if id == self.active_material.material_id {
                    self.active_material.clone()
                } else {
                    let spec = find_material(id).ok_or_else(|| format!("unknown material '{id}'"))?;
                    MaterialParams::from_spec(spec)
                };
                let size = args.get("size").and_then(Value::as_u64).unwrap_or(512).clamp(256, 2048) as u32;
                let out_str = args
                    .get("out_dir")
                    .and_then(Value::as_str)
                    .map(String::from)
                    .unwrap_or_else(|| format!("exports/materials/{id}"));
                let custom = if params.custom_wgsl_enabled && id == self.active_material.material_id {
                    Some(self.active_material_wgsl.as_str())
                } else {
                    None
                };
                let (out_dir, files) = self.bake_material_pack(&params, custom, &out_str, size)?;
                Ok(json!({ "material_id": id, "size": size, "out_dir": out_dir.display().to_string(), "files": files }))
            }

            "export_material_shader" => {
                let id = args.get("id").and_then(Value::as_str).unwrap_or(&self.active_material.material_id);
                let spec = find_material(id).ok_or_else(|| format!("unknown material '{id}'"))?;
                let params = if id == self.active_material.material_id {
                    self.active_material.clone()
                } else {
                    MaterialParams::from_spec(spec)
                };
                let target_str = args.get("target").and_then(Value::as_str).unwrap_or("wgsl").to_ascii_lowercase();
                let target = match target_str.as_str() {
                    "wgsl" => ShaderExportTarget::Wgsl,
                    "glsl" => ShaderExportTarget::Glsl450,
                    "hlsl" => ShaderExportTarget::HlslSm6,
                    "unity" => ShaderExportTarget::UnityShaderLab,
                    "unreal" | "usf" => ShaderExportTarget::UnrealUsf,
                    "godot" | "gdshader" => ShaderExportTarget::GodotSpatial,
                    "three" | "tsl" => ShaderExportTarget::ThreeTsl,
                    _ => return Err(format!("unknown shader target '{target_str}'")),
                };
                let custom = if params.custom_wgsl_enabled && id == self.active_material.material_id {
                    Some(self.active_material_wgsl.as_str())
                } else {
                    None
                };
                let code = export_material_shader(spec, &params, custom, target);
                let saved = if let Some(out_str) = args.get("out").and_then(Value::as_str) {
                    let p = self.resolve_path(out_str)?;
                    if let Some(parent) = p.parent() {
                        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                    }
                    std::fs::write(&p, &code).map_err(|e| e.to_string())?;
                    Some(p.display().to_string())
                } else {
                    None
                };
                Ok(json!({ "id": spec.id, "target": target.label(), "extension": target.extension(), "saved": saved, "code": code }))
            }

            "bridge_status" => {
                if let Some(eng) = args.get("engine").and_then(Value::as_str) {
                    let target = EngineTarget::parse(eng).ok_or_else(|| format!("unknown engine '{eng}'"))?;
                    let addr = args.get("address").and_then(Value::as_str);
                    Ok(probe_engine(target, addr))
                } else {
                    Ok(probe_all())
                }
            }

            "bridge_push_effect" => {
                let eng = args.get("engine").and_then(Value::as_str).ok_or("missing 'engine' (unreal|unity|godot)")?;
                let target = EngineTarget::parse(eng).ok_or_else(|| format!("unknown engine '{eng}'"))?;
                let addr = args.get("address").and_then(Value::as_str);
                let doc = if let Some(pid) = args.get("preset").and_then(Value::as_str) {
                    let p = PRESETS.iter().find(|p| p.id.eq_ignore_ascii_case(pid)).ok_or_else(|| format!("unknown preset '{pid}'"))?;
                    (p.build)()
                } else if let Some(file) = args.get("file").and_then(Value::as_str) {
                    EffectDoc::load(&self.resolve_path(file)?).map_err(|e| e.to_string())?
                } else {
                    self.active_doc.clone()
                };
                let canonical = doc.to_canonical_json().map_err(|e| e.to_string())?;
                let res = call_bridge(
                    target,
                    addr,
                    "push_effect",
                    json!({
                        "id": doc.id,
                        "name": doc.name,
                        "wfx_json": canonical,
                        "spawn": args.get("spawn").and_then(Value::as_bool).unwrap_or(true)
                    }),
                )?;
                Ok(json!({ "engine": target.name(), "effect_id": doc.id, "bridge_reply": res }))
            }

            "bridge_push_material" => {
                let eng = args.get("engine").and_then(Value::as_str).ok_or("missing 'engine' (unreal|unity|godot)")?;
                let target = EngineTarget::parse(eng).ok_or_else(|| format!("unknown engine '{eng}'"))?;
                let addr = args.get("address").and_then(Value::as_str);
                let id = args.get("material_id").and_then(Value::as_str).unwrap_or(&self.active_material.material_id);
                let spec = find_material(id).ok_or_else(|| format!("unknown material '{id}'"))?;
                let params = if id == self.active_material.material_id {
                    self.active_material.clone()
                } else {
                    MaterialParams::from_spec(spec)
                };
                let custom = if params.custom_wgsl_enabled && id == self.active_material.material_id {
                    Some(self.active_material_wgsl.as_str())
                } else {
                    None
                };
                let shader_target = target.shader_target();
                let shader_code = export_material_shader(spec, &params, custom, shader_target);
                // When a maps folder is requested, bake the full PBR map pack into it before the push,
                // so the engine receives the shader and its matching maps together.
                let mut maps_dir: Option<String> = None;
                let mut baked_files: Option<Vec<String>> = None;
                if let Some(raw_dir) = args.get("maps_dir").and_then(Value::as_str) {
                    let size = args.get("map_size").and_then(Value::as_u64).unwrap_or(512) as u32;
                    let (out_dir, files) = self.bake_material_pack(&params, custom, raw_dir, size)?;
                    maps_dir = Some(out_dir.display().to_string());
                    baked_files = Some(files);
                }
                let res = call_bridge(
                    target,
                    addr,
                    "push_material",
                    json!({
                        "id": spec.id,
                        "name": spec.name,
                        "shader_ext": shader_target.extension(),
                        "shader_code": shader_code,
                        "maps_dir": maps_dir,
                        "params": {
                            "ior": params.ior,
                            "clearcoat": params.clearcoat,
                            "iridescence": params.iridescence,
                            "transmission": params.transmission,
                            "dispersion": params.dispersion,
                            "emissive_gain": params.emissive_gain
                        }
                    }),
                )?;
                Ok(json!({
                    "engine": target.name(),
                    "material_id": spec.id,
                    "maps_dir": maps_dir,
                    "baked_files": baked_files,
                    "bridge_reply": res
                }))
            }

            "bridge_set_param" => {
                let eng = args.get("engine").and_then(Value::as_str).ok_or("missing 'engine'")?;
                let target = EngineTarget::parse(eng).ok_or_else(|| format!("unknown engine '{eng}'"))?;
                let addr = args.get("address").and_then(Value::as_str);
                let res = call_bridge(
                    target,
                    addr,
                    "set_param",
                    json!({
                        "effect_id": args.get("effect_id").and_then(Value::as_str).unwrap_or(&self.active_doc.id),
                        "name": args.get("name").and_then(Value::as_str).ok_or("missing 'name'")?,
                        "value": args.get("value").cloned().ok_or("missing 'value'")?
                    }),
                )?;
                Ok(json!({ "engine": target.name(), "bridge_reply": res }))
            }

            "bridge_trigger_event" => {
                let eng = args.get("engine").and_then(Value::as_str).ok_or("missing 'engine'")?;
                let target = EngineTarget::parse(eng).ok_or_else(|| format!("unknown engine '{eng}'"))?;
                let addr = args.get("address").and_then(Value::as_str);
                let res = call_bridge(
                    target,
                    addr,
                    "trigger_event",
                    json!({
                        "effect_id": args.get("effect_id").and_then(Value::as_str).unwrap_or(&self.active_doc.id),
                        "event": args.get("event").and_then(Value::as_str).ok_or("missing 'event'")?,
                        "payload": args.get("payload").cloned().unwrap_or(Value::Null)
                    }),
                )?;
                Ok(json!({ "engine": target.name(), "bridge_reply": res }))
            }

            _ => Err(format!("unknown tool '{name}'")),
        }
    }
}

fn tool_def(name: &str, description: &str, properties: Value, required: &[&str]) -> Value {
    json!({
        "name": name,
        "description": description,
        "inputSchema": {
            "type": "object",
            "properties": properties,
            "required": required
        }
    })
}

pub fn tool_definitions() -> Vec<Value> {
    vec![
        tool_def("list_presets", "List all 10 Wanga VFX presets, palettes, and composable part count.", json!({}), &[]),
        tool_def("load_effect", "Load a built-in preset or .wfx.json file as the active MCP effect.", json!({ "preset": { "type": "string" }, "file": { "type": "string" } }), &[]),
        tool_def("validate_effect", "Validate an active effect, inline .wfx.json string, or file path.", json!({ "json": { "type": "string" }, "file": { "type": "string" } }), &[]),
        tool_def("inspect_effect", "Inspect emitters, renderer kinds, materials, parameters, and capacities.", json!({ "file": { "type": "string" } }), &[]),
        tool_def("edit_emitter", "Edit emitter fields (enabled, rate, emissive, size_scale, renderer_kind, mesh, sprite, material, dispersion, branch_depth 0..=4, trail_segments 0 (auto) or 4..=64, origin).", json!({
            "emitter_id": { "type": "string" }, "enabled": { "type": "boolean" }, "rate": { "type": "number" },
            "emissive": { "type": "number" }, "size_scale": { "type": "number" }, "dispersion": { "type": "number" },
            "branch_depth": { "type": "integer", "minimum": 0, "maximum": 4 }, "trail_segments": { "type": "integer", "minimum": 0, "maximum": 64 },
            "renderer_kind": { "type": "string" }, "mesh": { "type": "string" }, "sprite": { "type": "string" },
            "material": { "type": "string" }, "origin": { "type": "array", "items": { "type": "number" } }
        }), &["emitter_id"]),
        tool_def("compose_part", "Append, replace, or start a new effect from a Wanga composable part. Replace requires replace_id to name an existing emitter.", json!({
            "part_id": { "type": "string" }, "mode": { "type": "string", "enum": ["append", "replace", "new"] },
            "replace_id": { "type": "string" }, "scale": { "type": "number" }, "emissive": { "type": "number" }, "start_delay": { "type": "number" }
        }), &["part_id"]),
        tool_def("prompt_to_vfx", "Synthesize a validated multi-emitter .wfx.json effect from a natural-language prompt.", json!({
            "prompt": { "type": "string" }, "save_path": { "type": "string" }
        }), &["prompt"]),
        tool_def("render_preview", "Render the active effect via headless GPU simulation & renderer to a PNG.", json!({
            "out": { "type": "string" }, "time": { "type": "number" }, "width": { "type": "integer" }, "height": { "type": "integer" }, "distance": { "type": "number" }
        }), &[]),
        tool_def("export_engine_bundle", "Export the active effect as an engine bundle for three, unreal, unity, godot, or json: canonical .wfx.json, runtime/plugin files for the target, and a wanga.export.json manifest. Same shared exporter as `wanga export`.", json!({
            "target": { "type": "string", "enum": ["three", "unreal", "unity", "godot", "json"] }, "out": { "type": "string" }
        }), &[]),
        tool_def("list_materials", "List all 36 Material Lab procedural PBR & optical shaders (optional family filter).", json!({ "family": { "type": "string" } }), &[]),
        tool_def("inspect_material", "Inspect a Material Lab shader specification, optical settings, and WGSL hook.", json!({ "id": { "type": "string" } }), &[]),
        tool_def("prompt_to_material", "Synthesize live-compilable WGSL shader code and PBR/optical parameters from a text prompt (Prompt-to-Material). Pass bake_dir to also bake the accompanying Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha and AO maps.", json!({
            "prompt": { "type": "string" }, "render_out": { "type": "string" }, "bake_dir": { "type": "string" }, "bake_size": { "type": "integer" }
        }), &["prompt"]),
        tool_def("bake_material_maps", "Bake the accompanying PBR maps (Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, Emissive, Curvature) to PNG files.", json!({
            "id": { "type": "string" }, "size": { "type": "integer" }, "out_dir": { "type": "string" }
        }), &[]),
        tool_def("export_material_shader", "Export shader code for WGSL, GLSL, HLSL, Unity URP ShaderLab, Unreal .usf, Godot .gdshader, or a three.js .mjs MeshPhysicalMaterial map module (not TSL).", json!({
            "id": { "type": "string" }, "target": { "type": "string", "enum": ["wgsl", "glsl", "hlsl", "unity", "unreal", "godot", "three"] }, "out": { "type": "string" }
        }), &[]),
        tool_def("bridge_status", "Probe live loopback TCP bridge status for Unreal (47701), Unity (47702), and Godot (47703).", json!({
            "engine": { "type": "string", "enum": ["unreal", "unity", "godot"] }, "address": { "type": "string" }
        }), &[]),
        tool_def("bridge_push_effect", "Live-push the active effect (or preset/file) to a running Unreal, Unity, or Godot editor bridge. Writes <id>.wfx.json into the engine project, reloads every scene actor/node already using that effect id, and when spawn is true (default) creates one Wanga effect actor/GameObject/Node when none exists. The bridge reply reports written, spawned and reloaded.", json!({
            "engine": { "type": "string", "enum": ["unreal", "unity", "godot"] }, "preset": { "type": "string" }, "file": { "type": "string" }, "spawn": { "type": "boolean" }, "address": { "type": "string" }
        }), &["engine"]),
        tool_def("bridge_push_material", "Live-push a Material Lab shader (in engine-native dialect) and PBR maps to Unreal, Unity, or Godot. When maps_dir is given, the accompanying Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, Emissive and Curvature maps are baked into that folder before the push, and the engine bridge copies those PNGs into the project (Assets/WangaVFX/Generated/Textures/<id>, Content/WangaVFX/Generated/Textures/<id>, or res://wanga_generated/textures/<id>) and returns that path in bridge_reply.maps_dir.", json!({
            "engine": { "type": "string", "enum": ["unreal", "unity", "godot"] }, "material_id": { "type": "string" }, "maps_dir": { "type": "string" }, "map_size": { "type": "integer" }, "address": { "type": "string" }
        }), &["engine"]),
        tool_def("bridge_set_param", "Set a live runtime effect parameter on every Unreal, Unity, or Godot effect matching effect_id (all live effects when empty or '*'). Active parameters are intensity (number -> float, 0..4) and tint ([r,g,b,a] or {r,g,b,a} -> color); other names and value shapes are rejected. Returns an error when no effect matches or the runtime rejects the parameter.", json!({
            "engine": { "type": "string", "enum": ["unreal", "unity", "godot"] }, "effect_id": { "type": "string" }, "name": { "type": "string" }, "value": {}, "address": { "type": "string" }
        }), &["engine", "name", "value"]),
        tool_def("bridge_trigger_event", "Trigger live playback or deliver a custom event in Unreal, Unity, or Godot. Playback events: play, pause, toggle, stop, restart, seek (payload seconds), prewarm (payload steps), loop/set_loop (payload bool), tier/set_tier (payload 0..3). Any other event name is delivered with payload to the effect's event callback (Unity onWangaEvent, Unreal OnWangaEvent, Godot wanga_event).", json!({
            "engine": { "type": "string", "enum": ["unreal", "unity", "godot"] }, "effect_id": { "type": "string" }, "event": { "type": "string" }, "payload": {}, "address": { "type": "string" }
        }), &["engine", "event"]),
    ]
}

/// Upper bound for one MCP message (header-framed body or newline-delimited line).
const MAX_MCP_MESSAGE_BYTES: usize = 16 * 1024 * 1024;

/// Read one newline-delimited JSON message or one LSP-style header-framed message.
/// Header names are matched case-insensitively, `Content-Type` may come before
/// `Content-Length`, and over-sized or malformed lengths fail instead of being truncated.
fn read_next_message<R: BufRead>(reader: &mut R) -> std::io::Result<Option<(String, bool)>> {
    let read_line = |reader: &mut R| -> std::io::Result<Option<String>> {
        let mut line = String::new();
        if reader.read_line(&mut line)? == 0 {
            Ok(None)
        } else {
            Ok(Some(line))
        }
    };
    loop {
        let Some(line) = read_line(reader)? else {
            return Ok(None);
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut header = trimmed.to_ascii_lowercase();
        if !header.starts_with("content-length:") && !header.starts_with("content-type:") {
            if trimmed.len() > MAX_MCP_MESSAGE_BYTES {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    "MCP message exceeds the size limit",
                ));
            }
            return Ok(Some((trimmed.to_string(), false)));
        }
        let mut content_length: Option<usize> = None;
        loop {
            if let Some(rest) = header.strip_prefix("content-length:") {
                let len = rest.trim().parse::<usize>().map_err(|_| {
                    std::io::Error::new(std::io::ErrorKind::InvalidData, "invalid Content-Length header")
                })?;
                if content_length.is_some_and(|prev| prev != len) {
                    return Err(std::io::Error::new(
                        std::io::ErrorKind::InvalidData,
                        "conflicting Content-Length headers",
                    ));
                }
                content_length = Some(len);
            }
            let Some(next) = read_line(reader)? else {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::UnexpectedEof,
                    "MCP headers ended before the blank line",
                ));
            };
            let trimmed = next.trim();
            if trimmed.is_empty() {
                break;
            }
            header = trimmed.to_ascii_lowercase();
        }
        let len = content_length.ok_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::InvalidData, "MCP headers did not include Content-Length")
        })?;
        if len == 0 || len > MAX_MCP_MESSAGE_BYTES {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("MCP Content-Length {len} is outside 1..={MAX_MCP_MESSAGE_BYTES}"),
            ));
        }
        let mut buf = vec![0u8; len];
        reader.read_exact(&mut buf)?;
        let payload = String::from_utf8(buf).map_err(|_| {
            std::io::Error::new(std::io::ErrorKind::InvalidData, "MCP payload is not valid UTF-8")
        })?;
        return Ok(Some((payload, true)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use wanga_format::{MAX_BRANCH_DEPTH, MAX_TRAIL_SEGMENTS, MIN_TRAIL_SEGMENTS};

    fn call(srv: &mut McpServer, req: Value) -> Value {
        let reply = srv.handle_json(&req.to_string()).expect("expected reply");
        serde_json::from_str(&reply).expect("valid json reply")
    }

    #[test]
    fn mcp_initialize_list_and_vfx_material_tools() {
        let mut srv = McpServer::default();
        let init = call(&mut srv, json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {} }));
        assert_eq!(init["result"]["protocolVersion"], MCP_PROTOCOL_VERSION);

        let list = call(&mut srv, json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }));
        assert_eq!(list["result"]["tools"].as_array().unwrap().len(), 19);

        let vfx = call(&mut srv, json!({
            "jsonrpc": "2.0", "id": 3, "method": "tools/call",
            "params": { "name": "prompt_to_vfx", "arguments": { "prompt": "spectral violet branching lightning" } }
        }));
        assert_eq!(vfx["result"]["isError"], false);

        let mat = call(&mut srv, json!({
            "jsonrpc": "2.0", "id": 4, "method": "tools/call",
            "params": { "name": "prompt_to_material", "arguments": { "prompt": "iridescent bismuth crystal with glowing cracks" } }
        }));
        assert_eq!(mat["result"]["isError"], false);

        let shader = call(&mut srv, json!({
            "jsonrpc": "2.0", "id": 5, "method": "tools/call",
            "params": { "name": "export_material_shader", "arguments": { "target": "unreal" } }
        }));
        assert_eq!(shader["result"]["isError"], false);
        assert!(shader["result"]["content"][0]["text"].as_str().unwrap().contains("WangaMaterial_"));
    }

    #[test]
    fn bridge_tcp_round_trip_and_non_loopback_rejection() {
        assert!(bridge::resolve_loopback_addr("93.184.216.34:47701").is_err());

        let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
        let addr = listener.local_addr().unwrap().to_string();
        let handle = std::thread::spawn(move || {
            for _ in 0..4 {
                let (mut stream, _) = listener.accept().unwrap();
                let mut line = String::new();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                reader.read_line(&mut line).unwrap();
                let req: Value = serde_json::from_str(line.trim()).unwrap();
                let method = req["method"].as_str().unwrap_or("");
                let reply = json!({
                    "jsonrpc": "2.0",
                    "id": req["id"],
                    "result": { "ok": true, "echo_method": method, "engine": "mock-unreal-5.5" }
                });
                writeln!(stream, "{reply}").unwrap();
            }
        });

        let mut srv = McpServer::default();
        for (id, tool, args) in [
            (10, "bridge_status", json!({ "engine": "unreal", "address": addr })),
            (11, "bridge_push_effect", json!({ "engine": "unreal", "address": addr })),
            (12, "bridge_push_material", json!({ "engine": "unreal", "address": addr, "material_id": "proximity_crystal" })),
            (13, "bridge_trigger_event", json!({ "engine": "unreal", "address": addr, "event": "restart" })),
        ] {
            let res = call(&mut srv, json!({
                "jsonrpc": "2.0", "id": id, "method": "tools/call",
                "params": { "name": tool, "arguments": args }
            }));
            assert_eq!(res["result"]["isError"], false, "tool {tool} failed: {res}");
        }
        handle.join().unwrap();
    }

    #[test]
    fn bridge_push_material_bakes_maps_when_maps_dir_is_given() {
        if wanga_sim_gpu::require_gpu_context().is_none() {
            return;
        }
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
        let addr = listener.local_addr().unwrap().to_string();
        let handle = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut line = String::new();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            reader.read_line(&mut line).unwrap();
            let req: Value = serde_json::from_str(line.trim()).unwrap();
            let reply = json!({
                "jsonrpc": "2.0",
                "id": req["id"],
                "result": { "ok": true, "echo_method": req["method"], "maps_dir": req["params"]["maps_dir"] }
            });
            writeln!(stream, "{reply}").unwrap();
        });

        let workspace = std::env::temp_dir().join(format!("wanga_mcp_push_ws_{}", std::process::id()));
        let maps_dir = workspace.join("maps_out");
        let _ = std::fs::remove_dir_all(&workspace);
        std::fs::create_dir_all(&workspace).expect("create temp workspace");
        let mut srv = McpServer::new(workspace.clone());
        let res = call(&mut srv, json!({
            "jsonrpc": "2.0", "id": 20, "method": "tools/call",
            "params": { "name": "bridge_push_material", "arguments": {
                "engine": "unreal", "address": addr, "material_id": "proximity_crystal",
                "maps_dir": maps_dir.display().to_string(), "map_size": 256
            } }
        }));
        handle.join().unwrap();
        assert_eq!(res["result"]["isError"], false, "push failed: {res}");
        let text = res["result"]["content"][0]["text"].as_str().unwrap();
        let payload: Value = serde_json::from_str(text).expect("tool payload json");
        let baked = payload["baked_files"].as_array().expect("baked_files array");
        assert_eq!(baked.len(), wanga_material::MapChannel::ALL.len());
        for stem in ["albedo", "roughness", "ior_specular", "metallic", "normal", "height", "alpha", "ao"] {
            let name = format!("proximity_crystal_{stem}.png");
            assert!(baked.iter().any(|v| v.as_str() == Some(name.as_str())), "missing {name} in {baked:?}");
            assert!(maps_dir.join(&name).is_file(), "baked file missing on disk: {name}");
        }
        let sent_dir = maps_dir.display().to_string();
        assert_eq!(payload["maps_dir"], Value::String(sent_dir.clone()));
        assert_eq!(payload["bridge_reply"]["echo_method"], "push_material");
        assert_eq!(payload["bridge_reply"]["maps_dir"], Value::String(sent_dir));
        let _ = std::fs::remove_dir_all(&workspace);
    }

    #[test]
    fn resolve_path_stays_inside_workspace_root() {
        let root = std::env::temp_dir().join(format!("wanga_mcp_resolve_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("effects")).unwrap();
        let srv = McpServer::new(root.clone());

        // Relative paths stay under the workspace root; parent traversal is rejected.
        assert_eq!(srv.resolve_path("effects/out.png").unwrap(), root.join("effects/out.png"));
        assert!(srv.resolve_path("../outside.txt").is_err());
        assert!(srv.resolve_path("effects/../../outside.txt").is_err());

        // Absolute paths inside the workspace (existing or not yet created) are accepted.
        let inside = root.join("effects").join("nested.png");
        assert_eq!(srv.resolve_path(&inside.display().to_string()).unwrap(), inside);
        assert_eq!(srv.resolve_path(&root.display().to_string()).unwrap(), root);

        // Absolute paths outside the workspace are rejected, including sibling prefix tricks.
        let outside = std::env::temp_dir().join(format!("wanga_mcp_outside_{}.txt", std::process::id()));
        let err = srv.resolve_path(&outside.display().to_string()).unwrap_err();
        assert!(err.contains("outside the workspace root"), "{err}");
        let sibling = format!("{}_evil{}", root.display(), std::path::MAIN_SEPARATOR);
        assert!(srv.resolve_path(&sibling).is_err());

        // Symlinked directories that point outside the workspace are rejected.
        let escape_target = root.join("escape").join("wanga_escape_probe.txt");
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(std::env::temp_dir(), root.join("escape")).unwrap();
            assert!(srv.resolve_path(&escape_target.display().to_string()).is_err());
            assert!(srv.resolve_path("escape/wanga_escape_probe.txt").is_err());
        }
        #[cfg(windows)]
        {
            // Directory symlinks can need administrator rights on Windows; check when available.
            if std::os::windows::fs::symlink_dir(std::env::temp_dir(), root.join("escape")).is_ok() {
                assert!(srv.resolve_path(&escape_target.display().to_string()).is_err());
                assert!(srv.resolve_path("escape/wanga_escape_probe.txt").is_err());
            }
        }

        // Dangling symlinks fail closed: writes through them must not reach the missing target.
        let dangling_target = std::env::temp_dir().join(format!("wanga_mcp_dangling_{}.txt", std::process::id()));
        let _ = std::fs::remove_file(&dangling_target);
        let dangling_link = root.join("dangling");
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&dangling_target, &dangling_link).unwrap();
            assert!(srv.resolve_path("dangling").is_err());
            assert!(srv.resolve_path(&dangling_link.display().to_string()).is_err());
        }
        #[cfg(windows)]
        {
            if std::os::windows::fs::symlink_file(&dangling_target, &dangling_link).is_ok() {
                assert!(srv.resolve_path("dangling").is_err());
                assert!(srv.resolve_path(&dangling_link.display().to_string()).is_err());
            }
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn mcp_edit_emitter_clamps_shared_ranges_and_replace_needs_target() {
        let mut srv = McpServer::default();
        let emitter_id = srv.active_doc.emitters()[0].id.clone();
        let before = srv.active_doc.nodes.len();

        // Replace without a matching emitter fails and leaves the active document untouched.
        let missing = call(
            &mut srv,
            json!({
                "jsonrpc": "2.0", "id": 30, "method": "tools/call",
                "params": { "name": "compose_part", "arguments": { "part_id": "solar_core", "mode": "replace" } }
            }),
        );
        assert_eq!(missing["result"]["isError"], true, "{missing}");
        let unknown = call(
            &mut srv,
            json!({
                "jsonrpc": "2.0", "id": 31, "method": "tools/call",
                "params": { "name": "compose_part", "arguments": {
                    "part_id": "solar_core", "mode": "replace", "replace_id": "missing_emitter"
                } }
            }),
        );
        assert_eq!(unknown["result"]["isError"], true, "{unknown}");
        assert_eq!(srv.active_doc.nodes.len(), before);

        // MCP edits clamp to the trail/branch limits shared with the validator and renderer.
        let res = call(
            &mut srv,
            json!({
                "jsonrpc": "2.0", "id": 32, "method": "tools/call",
                "params": { "name": "edit_emitter", "arguments": {
                    "emitter_id": emitter_id, "branch_depth": 99, "trail_segments": 999
                } }
            }),
        );
        assert_eq!(res["result"]["isError"], false, "{res}");
        let em = srv.active_doc.emitter(&emitter_id).unwrap();
        assert_eq!(em.renderer.branch_depth, MAX_BRANCH_DEPTH);
        assert_eq!(em.renderer.trail_segments, MAX_TRAIL_SEGMENTS);

        let res = call(
            &mut srv,
            json!({
                "jsonrpc": "2.0", "id": 33, "method": "tools/call",
                "params": { "name": "edit_emitter", "arguments": {
                    "emitter_id": emitter_id, "trail_segments": 2
                } }
            }),
        );
        assert_eq!(res["result"]["isError"], false, "{res}");
        assert_eq!(srv.active_doc.emitter(&emitter_id).unwrap().renderer.trail_segments, MIN_TRAIL_SEGMENTS);

        let res = call(
            &mut srv,
            json!({
                "jsonrpc": "2.0", "id": 34, "method": "tools/call",
                "params": { "name": "edit_emitter", "arguments": {
                    "emitter_id": emitter_id, "trail_segments": 0, "branch_depth": 0
                } }
            }),
        );
        assert_eq!(res["result"]["isError"], false, "{res}");
        let em = srv.active_doc.emitter(&emitter_id).unwrap();
        assert_eq!(em.renderer.trail_segments, 0);
        assert_eq!(em.renderer.branch_depth, 0);
    }

    #[test]
    fn stdio_reader_handles_content_type_first_case_insensitive_and_limits() {
        let raw = b"Content-Type: application/vscode-jsonrpc; charset=utf-8\r\ncontent-length: 10\r\n\r\n{\"id\":123}\n{\"a\":1}\n";
        let mut cursor = std::io::Cursor::new(&raw[..]);
        let (payload, framed) = read_next_message(&mut cursor).unwrap().unwrap();
        assert!(framed);
        assert_eq!(payload, "{\"id\":123}");
        let (payload, framed) = read_next_message(&mut cursor).unwrap().unwrap();
        assert!(!framed);
        assert_eq!(payload, "{\"a\":1}");
        assert!(read_next_message(&mut cursor).unwrap().is_none());

        let over = format!("Content-Length: {}\r\n\r\n", MAX_MCP_MESSAGE_BYTES + 1);
        let mut cursor = std::io::Cursor::new(over.into_bytes());
        assert_eq!(read_next_message(&mut cursor).unwrap_err().kind(), std::io::ErrorKind::InvalidData);

        let bad = b"Content-Length: nope\r\n\r\n{}";
        let mut cursor = std::io::Cursor::new(&bad[..]);
        assert_eq!(read_next_message(&mut cursor).unwrap_err().kind(), std::io::ErrorKind::InvalidData);

        let no_length = b"Content-Type: application/json\r\n\r\n{}";
        let mut cursor = std::io::Cursor::new(&no_length[..]);
        assert_eq!(read_next_message(&mut cursor).unwrap_err().kind(), std::io::ErrorKind::InvalidData);
    }

    #[test]
    fn export_engine_bundle_is_a_real_bundle_and_sanitizes_hostile_ids() {
        let root = std::env::temp_dir().join(format!("wanga_mcp_export_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let mut srv = McpServer::new(root.clone());
        srv.active_doc.id = "../../escaped".into();
        let res = call(
            &mut srv,
            json!({
                "jsonrpc": "2.0", "id": 40, "method": "tools/call",
                "params": { "name": "export_engine_bundle", "arguments": { "target": "unity", "out": "dist" } }
            }),
        );
        assert_eq!(res["result"]["isError"], false, "{res}");
        let body: Value = serde_json::from_str(res["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
        assert_eq!(body["document"], "______escaped.wfx.json");
        assert_eq!(body["target"], "unity");
        let dist = root.join("dist");
        assert!(dist.join("______escaped.wfx.json").exists());
        assert!(dist.join("package.json").exists());
        assert!(dist.join("Runtime/WangaEffectRenderer.cs").exists());
        assert!(!root.parent().unwrap().join("escaped.wfx.json").exists());
        let manifest: Value = serde_json::from_str(&std::fs::read_to_string(dist.join("wanga.export.json")).unwrap()).unwrap();
        let files = manifest["files"].as_array().unwrap();
        let names: Vec<&str> = files.iter().filter_map(Value::as_str).collect();
        assert!(names.contains(&"wanga.export.json"), "manifest must list itself: {names:?}");
        assert!(names.contains(&"Runtime/WangaEffectRenderer.cs"));
        assert!(names.iter().all(|name| dist.join(name).exists()), "manifest lists files that were not written: {names:?}");

        let bad_target = call(
            &mut srv,
            json!({
                "jsonrpc": "2.0", "id": 41, "method": "tools/call",
                "params": { "name": "export_engine_bundle", "arguments": { "target": "not-an-engine" } }
            }),
        );
        assert_eq!(bad_target["result"]["isError"], true, "{bad_target}");
        let _ = std::fs::remove_dir_all(&root);
    }
}
