//! Shared engine-bundle exporter used by `wanga export` and the MCP
//! `export_engine_bundle` tool. One implementation keeps file lists, safe file names,
//! manifests and target-specific notes identical across both front ends.

use serde_json::json;
use std::path::{Path, PathBuf};
use wanga_format::EffectDoc;

const RUNTIME_HEADER: &str = include_str!("../../wanga-ffi/include/wanga_runtime.h");
const THREE_INDEX_JS: &str = include_str!("../../../plugins/three/index.js");
const THREE_WASM: &[u8] = include_bytes!("../../../plugins/three/wanga_runtime.wasm");
const UNITY_PACKAGE_JSON: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/package.json");
const UNITY_ASMDEF: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/com.wangavfx.runtime.asmdef");
const UNITY_RUNTIME_CS: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/WangaEffect.cs");
const UNITY_NATIVE_CS: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/WangaRuntimeNative.cs");
const UNITY_RENDERER_CS: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/WangaEffectRenderer.cs");
const UNITY_SHADER: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Shaders/WangaAdditive.shader");
const UNITY_SPRITE_SHADER: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/Resources/Wanga/Sprite.shader");
const UNITY_RIBBON_SHADER: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/Resources/Wanga/Ribbon.shader");
const UNITY_MESH_SHADER: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/Resources/Wanga/Mesh.shader");
const UNITY_SPRITE_PASS: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/Resources/Wanga/WangaSpritePass.cginc");
const UNITY_RIBBON_PASS: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/Resources/Wanga/WangaRibbonPass.cginc");
const UNITY_MESH_PASS: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Runtime/Resources/Wanga/WangaMeshPass.cginc");
const UNITY_MCP_BRIDGE: &str = include_str!("../../../plugins/unity/com.wangavfx.runtime/Editor/WangaMcpBridge.cs");
const UNREAL_SPRITE_USF: &str = include_str!("../../../plugins/unreal/WangaVFX/Shaders/WangaSpriteShapes.usf");
const UNREAL_TRAIL_USF: &str = include_str!("../../../plugins/unreal/WangaVFX/Shaders/WangaTrailShapes.usf");
const UNREAL_MESH_USF: &str = include_str!("../../../plugins/unreal/WangaVFX/Shaders/WangaMeshShapes.usf");
const UNREAL_MCP_BRIDGE: &str = include_str!("../../../plugins/unreal/WangaVFX/Scripts/WangaMcpBridge.py");
const GODOT_MCP_BRIDGE: &str = include_str!("../../../plugins/godot/addons/wanga_vfx/wanga_mcp_bridge.gd");
const GODOT_EFFECT_NODE_GD: &str = include_str!("../../../plugins/godot/addons/wanga_vfx/wanga_effect_node.gd");

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BundleTarget {
    Three,
    Unreal,
    Unity,
    Godot,
    Json,
}

impl BundleTarget {
    pub const ALL: [BundleTarget; 5] = [
        BundleTarget::Three,
        BundleTarget::Unreal,
        BundleTarget::Unity,
        BundleTarget::Godot,
        BundleTarget::Json,
    ];

    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "three" | "threejs" => Some(BundleTarget::Three),
            "unreal" | "ue" | "ue5" => Some(BundleTarget::Unreal),
            "unity" => Some(BundleTarget::Unity),
            "godot" | "godot4" => Some(BundleTarget::Godot),
            "json" => Some(BundleTarget::Json),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            BundleTarget::Three => "three",
            BundleTarget::Unreal => "unreal",
            BundleTarget::Unity => "unity",
            BundleTarget::Godot => "godot",
            BundleTarget::Json => "json",
        }
    }
}

#[derive(Debug, Clone)]
pub struct ExportSummary {
    pub target: BundleTarget,
    pub dir: PathBuf,
    pub document: String,
    pub files: Vec<String>,
    pub notes: Vec<&'static str>,
}

/// Default export folder for an effect. Uses the shared file sanitizer so an arbitrary
/// document id can never add path components or escape `exports/`.
pub fn default_export_dir(doc: &EffectDoc, target: BundleTarget) -> PathBuf {
    let file_id = wanga_material::safe_material_file_id(&doc.id);
    PathBuf::from("exports").join(format!("{file_id}-{}", target.name()))
}

fn write_file(dir: &Path, name: &str, bytes: &[u8], written: &mut Vec<String>) -> Result<(), String> {
    let path = dir.join(name);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
    }
    std::fs::write(&path, bytes).map_err(|e| format!("cannot write {}: {e}", path.display()))?;
    if !written.iter().any(|f| f == name) {
        written.push(name.to_string());
    }
    Ok(())
}

/// Write the canonical effect document, target runtime/plugin files and manifest into `dir`.
pub fn export_effect_bundle(
    doc: &EffectDoc,
    target: BundleTarget,
    dir: &Path,
) -> Result<ExportSummary, String> {
    doc.validate().map_err(|e| e.to_string())?;
    let canonical = doc.to_canonical_json().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(dir).map_err(|e| format!("cannot create {}: {e}", dir.display()))?;
    let file_id = wanga_material::safe_material_file_id(&doc.id);
    let doc_file = format!("{file_id}.wfx.json");
    let mut files: Vec<String> = Vec::new();
    write_file(dir, &doc_file, canonical.as_bytes(), &mut files)?;

    let mut notes: Vec<&'static str> = Vec::new();
    match target {
        BundleTarget::Three => {
            write_file(dir, "index.js", THREE_INDEX_JS.as_bytes(), &mut files)?;
            write_file(dir, "wanga_runtime.wasm", THREE_WASM, &mut files)?;
            let pkg = json!({
                "name": format!("wanga-effect-{}", file_id.replace('_', "-")),
                "version": "0.1.0",
                "type": "module",
                "main": "index.js",
                "exports": { ".": "./index.js", "./effect": format!("./{doc_file}"), "./wanga_runtime.wasm": "./wanga_runtime.wasm" },
                "peerDependencies": { "three": ">=0.150.0" },
                "peerDependenciesMeta": { "three": { "optional": true } }
            });
            let pkg_text = serde_json::to_string_pretty(&pkg).map_err(|e| e.to_string())?;
            write_file(dir, "package.json", pkg_text.as_bytes(), &mut files)?;
            notes.push("import { loadWangaRuntime, createThreeEffect } from './index.js'; load wanga_runtime.wasm with fetch/URL, pass the parsed .wfx.json. createThreeEffect renders sprites, ribbons, beams and meshes (ABI 3) as a THREE.Group.");
        }
        BundleTarget::Unreal => {
            write_file(dir, "wanga_runtime.h", RUNTIME_HEADER.as_bytes(), &mut files)?;
            write_file(dir, "WangaSpriteShapes.usf", UNREAL_SPRITE_USF.as_bytes(), &mut files)?;
            write_file(dir, "WangaTrailShapes.usf", UNREAL_TRAIL_USF.as_bytes(), &mut files)?;
            write_file(dir, "WangaMeshShapes.usf", UNREAL_MESH_USF.as_bytes(), &mut files)?;
            write_file(dir, "Scripts/WangaMcpBridge.py", UNREAL_MCP_BRIDGE.as_bytes(), &mut files)?;
            notes.push("Copy the .wfx.json into Content/Effects/, install plugins/unreal/WangaVFX (ABI 3), set EffectJsonPath to the content-relative path. The component renders sprites, ribbon/beam strips from runtime trail points, and all 7 procedural mesh kinds with emitter transforms.");
            notes.push("Link the native runtime from crates/wanga-ffi (Windows: wanga_ffi.dll + wanga_ffi.dll.lib; Linux: libwanga_ffi.so; macOS: libwanga_ffi.dylib).");
            notes.push("Materials: assign two-sided unlit/emissive materials driven by vertex color (sprite/trail/mesh sections use vertex color and UV channels; helper shader snippets are in Shaders/WangaSpriteShapes.usf, WangaTrailShapes.usf and WangaMeshShapes.usf).");
            notes.push("Live MCP bridge: run `py Scripts/WangaMcpBridge.py` in Unreal's Python console; it listens on 127.0.0.1:47701, uses background socket threads, and supports push_effect (spawn/reload), push_material (copies maps_dir PNGs), set_param (intensity/tint only) and trigger_event.");
        }
        BundleTarget::Unity => {
            write_file(dir, "package.json", UNITY_PACKAGE_JSON.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/com.wangavfx.runtime.asmdef", UNITY_ASMDEF.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/WangaRuntimeNative.cs", UNITY_NATIVE_CS.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/WangaEffect.cs", UNITY_RUNTIME_CS.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/WangaEffectRenderer.cs", UNITY_RENDERER_CS.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/Resources/Wanga/Sprite.shader", UNITY_SPRITE_SHADER.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/Resources/Wanga/Ribbon.shader", UNITY_RIBBON_SHADER.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/Resources/Wanga/Mesh.shader", UNITY_MESH_SHADER.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/Resources/Wanga/WangaSpritePass.cginc", UNITY_SPRITE_PASS.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/Resources/Wanga/WangaRibbonPass.cginc", UNITY_RIBBON_PASS.as_bytes(), &mut files)?;
            write_file(dir, "Runtime/Resources/Wanga/WangaMeshPass.cginc", UNITY_MESH_PASS.as_bytes(), &mut files)?;
            write_file(dir, "Shaders/WangaAdditive.shader", UNITY_SHADER.as_bytes(), &mut files)?;
            write_file(dir, "Editor/WangaMcpBridge.cs", UNITY_MCP_BRIDGE.as_bytes(), &mut files)?;
            write_file(dir, "wanga_runtime.h", RUNTIME_HEADER.as_bytes(), &mut files)?;
            notes.push("Add this folder as a local Unity package (Package Manager > Add package from disk) or copy Runtime/, Editor/ and Shaders/ into Assets/WangaVfx/, copy the .wfx.json into Assets/WangaVFX/Effects/ with a .json extension so Unity imports it as a TextAsset, and place wanga_ffi.dll (or libwanga_ffi.so/.dylib) in Assets/Plugins/x86_64/.");
            notes.push("ABI 3 renderer supports sprites, ribbon/beam strips from runtime trail points, and all 7 procedural mesh kinds with URP, HDRP and Built-in RP SubShaders. Active parameters are intensity and tint only.");
            notes.push("Live MCP bridge auto-starts in Unity Editor on 127.0.0.1:47702 (background socket thread; push_effect spawns/reloads renderers, push_material copies maps_dir PNGs, set_param (intensity/tint only), tier and trigger_event are wired to the runtime).");
        }
        BundleTarget::Godot => {
            write_file(dir, "wanga_runtime.h", RUNTIME_HEADER.as_bytes(), &mut files)?;
            write_file(dir, "wanga_mcp_bridge.gd", GODOT_MCP_BRIDGE.as_bytes(), &mut files)?;
            write_file(dir, "wanga_effect_node.gd", GODOT_EFFECT_NODE_GD.as_bytes(), &mut files)?;
            let usage = format!(
                "# Wanga VFX usage example for Godot 4 (enable plugins/godot/addons/wanga_vfx first).\n# Attach to a Node3D; pass a MultiMeshInstance3D if you want to draw the particles.\n\nvar fx: WangaEffect\n\nfunc _ready() -> void:\n\tfx = WangaEffect.new()\n\tif not fx.load_json(FileAccess.get_file_as_string(\"res://effects/{doc_file}\")):\n\t\tpush_error(\"Wanga: could not load {doc_file}\")\n\t\treturn\n\tfx.restart()\n\nfunc _process(delta: float) -> void:\n\tif fx == null:\n\t\treturn\n\tfx.advance(delta)\n\tvar packed: PackedFloat32Array = fx.particles()   # 16 floats per particle\n\tvar events: Array = JSON.parse_string(fx.drain_events_json())\n\tfor ev in events:\n\t\tif ev[\"name\"] == \"audio_cue\":\n\t\t\tprint(\"cue \", ev[\"payload\"], \" at \", ev[\"time\"])\n"
            );
            write_file(dir, "wanga_effect_usage.gd", usage.as_bytes(), &mut files)?;
            notes.push("Copy the .wfx.json into res://effects/, enable the Wanga VFX GDExtension addon (plugins/godot/addons/wanga_vfx), and call WangaEffect from GDScript (attach wanga_effect_node.gd to a Node for a ready scene wrapper).");
            notes.push("wanga_mcp_bridge.gd preloads wanga_effect_node.gd from the same folder; keep both together when installing the live bridge under res://addons/wanga_vfx/.");
            notes.push("The native GDExtension library is built from crates/wanga-godot and is not included in this bundle.");
        }
        BundleTarget::Json => {
            notes.push("Canonical .wfx.json plus a manifest; no runtime files copied.");
        }
    }

    // The manifest lists every file in the bundle, including itself.
    files.push("wanga.export.json".to_string());
    let manifest = json!({
        "format": "wanga.export",
        "version": 1,
        "target": target.name(),
        "runtime": { "name": "wanga-runtime", "abi": wanga_runtime::RUNTIME_ABI_VERSION, "solver": "cpu-reference", "source": "crates/wanga-runtime" },
        "effect": {
            "id": doc.id,
            "name": doc.name,
            "duration_sec": doc.duration_sec,
            "fps": doc.fps,
            "loop": doc.looping,
            "seed": doc.seed,
            "document": doc_file,
        },
        "emitters": doc.enabled_emitters().iter().map(|e| json!({
            "id": e.id, "name": e.name, "capacity": e.capacity, "seed": e.emitter_seed
        })).collect::<Vec<_>>(),
        "parameters": doc.parameters,
        "events": doc.events,
        "audio_cues": doc.audio_cues,
        "bounds_m": doc.bounds_m,
        "particle_pack": {
            "floats_per_particle": 16,
            "bytes_in_c_struct": 64,
            "layout": ["px", "py", "pz", "size", "r", "g", "b", "a", "vx", "vy", "vz", "age_norm", "age_sec", "emitter_index", "sprite", "seed"],
            "sprite_codes": ["glow", "spark", "star", "shard", "petal", "smoke", "ring", "rune", "bolt", "orb", "prism", "caustic", "contour"],
            "units": "metres, seconds; Y up; rgb is HDR (gradient * tint * emissive * intensity); positions/velocities are world-space after emitter transforms"
        },
        "trail_pack": {
            "floats_per_point": 16,
            "bytes_in_c_struct": 64,
            "layout": ["px", "py", "pz", "r", "g", "b", "a", "seed", "age_norm", "s", "width", "mode", "emitter_index", "strand_id", "strand", "branch_depth"],
            "mode": ["ribbon", "beam"],
            "units": "world-space centerline samples; width is half-width in metres; expand strand_id into a camera-facing strip"
        },
        "emitter_meta": {
            "renderer_kinds": ["sprite", "ribbon", "beam", "mesh"],
            "mesh_kinds": ["orb", "crystal", "block", "ring", "tentacle", "monolith", "torus"],
            "blend": ["additive", "alpha"],
            "alignment": ["billboard", "velocity"],
            "sim_space": ["world", "local"],
            "matrix_layout": "column-major 4x4: world_matrix = parent_world * T(origin) * R * S; render_matrix = effect-space -> world"
        },
        "active_parameters": doc.parameters.iter().filter(|p| p.name == "intensity" || p.name == "tint").map(|p| p.name.clone()).collect::<Vec<_>>(),
        "tiers": ["ultra", "standard", "mobile", "fallback"],
        "files": files,
        "notes": notes,
    });
    let manifest_text = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    write_file(dir, "wanga.export.json", manifest_text.as_bytes(), &mut files)?;

    Ok(ExportSummary { target, dir: dir.to_path_buf(), document: doc_file, files, notes })
}
