//! `wanga-material` — Procedural PBR & optical material catalog (36+ shaders surpassing Caldera),
//! procedural sculpted meshes, authoring parameters, and multi-engine shader codegen.

pub mod catalog;
pub mod mesh;
pub mod params;
pub mod prompt;

pub use catalog::{find_material, material_index, MaterialFamily, MaterialSpec, MATERIALS};
pub use mesh::{
    build_beveled_block, build_calibration_ball, build_crystal_cluster, build_preview_mesh,
    build_relief_plate, build_single_crystal_shard, build_tentacle_mesh, build_torus_knot,
    build_torus_ring, build_uv_sphere, MaterialVertex, MeshData, PreviewMesh,
};
pub use params::{
    default_custom_wgsl, export_material_shader, safe_material_file_id, MapChannel, MaterialParams,
    ShaderExportTarget, TonemapMode, SURFACE_PRELUDE_WGSL,
};
pub use prompt::{synthesize_material_from_prompt, SynthesizedMaterial};
pub use wanga_format::MaterialOptical;

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn catalog_has_36_unique_materials() {
        assert_eq!(MATERIALS.len(), 36);
        let mut ids = HashSet::new();
        let mut names = HashSet::new();
        for (i, m) in MATERIALS.iter().enumerate() {
            assert_eq!(m.shader_id as usize, i, "shader_id mismatch for {}", m.id);
            assert!(ids.insert(m.id), "duplicate id {}", m.id);
            assert!(names.insert(m.name), "duplicate name {}", m.name);
            assert_eq!(safe_material_file_id(m.id), m.id, "catalog id '{}' is not file-safe", m.id);
            assert!(find_material(m.id).is_some_and(|found| found.shader_id == m.shader_id), "find_material mismatch for {}", m.id);
            assert_eq!(material_index(m.id), i, "material_index mismatch for {}", m.id);
            assert!(!m.name.trim().is_empty() && !m.note.trim().is_empty() && !m.source_credit.trim().is_empty(), "catalog entry '{}' needs name, note and source", m.id);
            assert!(m.family != MaterialFamily::All, "catalog entry '{}' uses the All filter family", m.id);
            assert!(m.depth > 0.0 && m.depth < 1.0);
            for (field, v) in [
                ("clearcoat", m.clearcoat),
                ("clearcoat_rough", m.clearcoat_rough),
                ("sheen", m.sheen),
                ("transmission", m.transmission),
                ("ior", m.ior),
                ("dispersion", m.dispersion),
                ("iridescence", m.iridescence),
                ("film_thickness_nm", m.film_thickness_nm),
                ("sss", m.sss),
                ("emissive", m.emissive),
            ] {
                assert!(v.is_finite() && v >= 0.0, "catalog entry '{}' has invalid {field}", m.id);
            }
            assert!(m.ior >= 1.0, "catalog entry '{}' has ior < 1", m.id);
            for c in m.sheen_color.iter().chain(m.sss_color.iter()) {
                assert!(c.is_finite() && *c >= 0.0, "catalog entry '{}' has an invalid color", m.id);
            }
        }
    }

    #[test]
    fn all_preview_and_vfx_meshes_have_valid_finite_geometry() {
        for kind in PreviewMesh::ALL {
            let m = build_preview_mesh(kind);
            assert!(!m.vertices.is_empty());
            assert!(!m.indices.is_empty());
            assert_eq!(m.indices.len() % 3, 0);
            for &idx in &m.indices {
                assert!((idx as usize) < m.vertices.len());
            }
            for v in &m.vertices {
                assert!(v.pos.iter().all(|x| x.is_finite()));
                assert!(v.normal.iter().all(|x| x.is_finite()));
                assert!(v.tangent.iter().all(|x| x.is_finite()));
                assert!(v.uv.iter().all(|x| x.is_finite()));
            }
        }
        let extra = [
            build_uv_sphere(16, 24, 1.0),
            build_beveled_block(0.5, 0.2, 0.3),
            build_torus_ring(32, 12, 1.0, 0.08),
            build_tentacle_mesh(24, 12),
            build_single_crystal_shard(),
        ];
        for m in extra {
            assert!(!m.vertices.is_empty() && m.indices.len() % 3 == 0);
        }
    }

    fn face_normal(m: &MeshData, tri: &[u32]) -> glam::Vec3 {
        let p = |i: u32| glam::Vec3::from_array(m.vertices[i as usize].pos);
        (p(tri[1]) - p(tri[0])).cross(p(tri[2]) - p(tri[0]))
    }

    #[test]
    fn mesh_winding_and_normals_face_outward() {
        // Every non-degenerate triangle must wind in the same direction as its vertex normals.
        let meshes = [
            build_calibration_ball(false),
            build_crystal_cluster(),
            build_torus_knot(192, 40),
            build_single_crystal_shard(),
            build_tentacle_mesh(32, 14),
            build_torus_ring(64, 16, 1.0, 0.032),
            build_beveled_block(0.5, 0.2, 0.3),
            build_relief_plate(24),
            build_uv_sphere(16, 24, 1.0),
        ];
        for mesh in &meshes {
            for tri in mesh.indices.chunks_exact(3) {
                let f = face_normal(mesh, tri);
                if f.length_squared() < 1e-12 {
                    continue;
                }
                for &idx in tri {
                    let n = glam::Vec3::from_array(mesh.vertices[idx as usize].normal);
                    assert!(f.dot(n) > 0.0, "face winding disagrees with vertex normal {idx}");
                }
            }
        }

        // Signed volume is positive only when faces wind outward (negative when inward).
        let signed_volume = |m: &MeshData| -> f32 {
            let p = |i: u32| glam::Vec3::from_array(m.vertices[i as usize].pos);
            m.indices
                .chunks_exact(3)
                .map(|tri| p(tri[0]).dot(p(tri[1]).cross(p(tri[2]))) / 6.0)
                .sum()
        };
        for (name, mesh) in [
            ("calibration ball", build_calibration_ball(false)),
            ("crystal cluster", build_crystal_cluster()),
            ("crystal shard", build_single_crystal_shard()),
            ("torus knot", build_torus_knot(96, 20)),
            ("torus ring", build_torus_ring(64, 16, 1.0, 0.032)),
            ("uv sphere", build_uv_sphere(16, 24, 1.0)),
            ("beveled block", build_beveled_block(0.5, 0.2, 0.3)),
        ] {
            let volume = signed_volume(&mesh);
            assert!(volume > 0.0, "{name} has inward winding (signed volume {volume})");
        }

        // Torus knot normals must point away from the tube spine (not toward it).
        let knot = build_torus_knot(96, 20);
        let spine = |t: f32| -> glam::Vec3 {
            let ct = (3.0 * t).cos();
            let st = (3.0 * t).sin();
            let r = 2.0 + ct;
            glam::Vec3::new(r * (2.0 * t).cos(), st * 1.35, r * (2.0 * t).sin()) * 0.42
        };
        for v in knot.vertices.iter().step_by(29) {
            let p = glam::Vec3::from_array(v.pos);
            let mut nearest = glam::Vec3::ZERO;
            let mut best = f32::INFINITY;
            for k in 0..720 {
                let t = k as f32 / 720.0 * std::f32::consts::TAU;
                let off = p - spine(t);
                let d = off.length_squared();
                if d < best {
                    best = d;
                    nearest = off;
                }
            }
            let n = glam::Vec3::from_array(v.normal);
            assert!(n.dot(nearest) > 0.0, "torus knot vertex normal points inward");
        }

        // Tentacle normals must point away from the curved spine at every vertex.
        let tentacle = build_tentacle_mesh(32, 14);
        let tentacle_spine = |t: f32| -> glam::Vec3 {
            let curl = t * std::f32::consts::PI * 1.8;
            glam::Vec3::new(curl.sin() * 0.35 * t, (t - 0.5) * 2.0, (curl * 0.7).cos() * 0.28 * t)
        };
        for v in &tentacle.vertices {
            let p = glam::Vec3::from_array(v.pos);
            let mut nearest = glam::Vec3::ZERO;
            let mut best = f32::INFINITY;
            for k in 0..=1024 {
                let c = tentacle_spine(k as f32 / 1024.0);
                let off = p - c;
                let d = off.length_squared();
                if d < best {
                    best = d;
                    nearest = off;
                }
            }
            let n = glam::Vec3::from_array(v.normal);
            assert!(n.dot(nearest) > 0.0, "tentacle vertex normal points inward");
        }

        // The relief plate is an open top surface: every normal must face upward.
        let plate = build_relief_plate(24);
        for v in &plate.vertices {
            assert!(v.normal[1] > 0.0, "relief plate normal does not face upward: {:?}", v.normal);
        }
    }

    #[test]
    fn map_channels_cover_accompanying_pbr_maps() {
        let stems: Vec<&str> = MapChannel::ALL.iter().take(8).map(|c| c.file_stem()).collect();
        assert_eq!(
            stems,
            ["albedo", "roughness", "ior_specular", "metallic", "normal", "height", "alpha", "ao"]
        );
        let labels: Vec<&str> = MapChannel::ALL.iter().take(8).map(|c| c.label()).collect();
        assert_eq!(
            labels,
            ["Albedo", "Roughness", "IoR Specular", "Metallic", "Normals", "Height", "Alpha", "AO"]
        );
    }

    #[test]
    fn material_file_id_is_a_single_safe_path_component() {
        assert_eq!(safe_material_file_id("marble"), "marble");
        assert_eq!(safe_material_file_id(""), "material");
        for hostile in ["../../evil", "..\\..\\evil", "/abs/path", "C:\\temp\\x"] {
            let safe = safe_material_file_id(hostile);
            assert!(safe.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'));
            assert!(!safe.contains("..") && !safe.contains('/') && !safe.contains('\\'));
        }
    }

    #[test]
    fn shader_codegen_covers_all_7_targets() {
        let spec = find_material("bismuth_hopper").expect("bismuth");
        let params = MaterialParams::from_spec(spec);
        let custom = default_custom_wgsl(spec);
        for target in ShaderExportTarget::ALL {
            let src = export_material_shader(spec, &params, Some(&custom), target);
            assert!(src.contains("Bismuth Hopper Crystal"), "missing title in {target:?}");
            assert!(src.contains("bismuth_hopper_albedo.png"), "missing map names in {target:?}");
            assert!(src.contains("bismuth_hopper_ior_specular.png"), "missing specular map in {target:?}");
            assert!(src.contains("bismuth_hopper_alpha.png"), "missing alpha map in {target:?}");
            assert!(src.len() > 200);
        }
    }

    fn strip_comments_and_strings(src: &str) -> String {
        let mut out = String::with_capacity(src.len());
        let mut chars = src.chars().peekable();
        while let Some(c) = chars.next() {
            if c == '/' && chars.peek() == Some(&'/') {
                for n in chars.by_ref() {
                    if n == '\n' {
                        break;
                    }
                }
                out.push('\n');
            } else if c == '/' && chars.peek() == Some(&'*') {
                chars.next();
                while let Some(n) = chars.next() {
                    if n == '*' && chars.peek() == Some(&'/') {
                        chars.next();
                        break;
                    }
                }
                out.push(' ');
            } else if c == '"' {
                out.push(' ');
                while let Some(n) = chars.next() {
                    if n == '\\' {
                        let _ = chars.next();
                    } else if n == '"' {
                        break;
                    }
                }
            } else {
                out.push(c);
            }
        }
        out
    }

    fn assert_balanced(src: &str, label: &str) {
        let clean = strip_comments_and_strings(src);
        let mut stack = Vec::new();
        for c in clean.chars() {
            match c {
                '(' | '{' | '[' => stack.push(c),
                ')' => assert_eq!(stack.pop(), Some('('), "{label}: unbalanced ')'"),
                '}' => assert_eq!(stack.pop(), Some('{'), "{label}: unbalanced '}}'"),
                ']' => assert_eq!(stack.pop(), Some('['), "{label}: unbalanced ']'"),
                _ => {}
            }
        }
        assert!(stack.is_empty(), "{label}: unclosed delimiters {stack:?}");
    }

    fn contains_ident(haystack: &str, ident: &str) -> bool {
        let is_ident = |c: char| c.is_ascii_alphanumeric() || c == '_';
        haystack.match_indices(ident).any(|(i, _)| {
            let before = haystack[..i].chars().next_back();
            let after = haystack[i + ident.len()..].chars().next();
            !before.is_some_and(is_ident) && !after.is_some_and(is_ident)
        })
    }

    fn check_wgsl(src: &str, label: &str) {
        let module = naga::front::wgsl::parse_str(src)
            .unwrap_or_else(|e| panic!("{label}: exported WGSL does not parse: {e:?}"));
        let mut validator = naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::all(),
        );
        validator
            .validate(&module)
            .unwrap_or_else(|e| panic!("{label}: exported WGSL fails validation: {e:?}"));
        assert!(module.entry_points.iter().any(|ep| ep.name == "fs_main"), "{label}: missing fs_main entry point");
    }

    fn check_glsl(src: &str, label: &str) {
        let mut frontend = naga::front::glsl::Frontend::default();
        let options = naga::front::glsl::Options {
            stage: naga::ShaderStage::Fragment,
            defines: Default::default(),
        };
        let module = frontend
            .parse(&options, src)
            .unwrap_or_else(|e| panic!("{label}: exported GLSL 450 does not parse: {e:?}"));
        let mut validator = naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::all(),
        );
        validator
            .validate(&module)
            .unwrap_or_else(|e| panic!("{label}: exported GLSL 450 fails validation: {e:?}"));
        assert!(module.entry_points.iter().any(|ep| ep.name == "main"), "{label}: missing GLSL main entry point");
    }

    fn check_hlsl_sm6(src: &str, label: &str) {
        assert!(src.contains("float4 PSMain("), "{label}: missing PSMain entry point");
        let mut textures = Vec::new();
        for line in src.lines() {
            if let Some(rest) = line.trim().strip_prefix("Texture2D ") {
                textures.push(rest.split_whitespace().next().unwrap_or("").to_string());
            }
        }
        assert!(textures.len() >= 8, "{label}: expected the 8 PBR textures, found {textures:?}");
        let body = src.split("float4 PSMain(").nth(1).expect("PSMain body");
        for name in textures {
            assert!(body.contains(&format!("{name}.Sample(")), "{label}: HLSL texture {name} is never sampled");
        }
    }

    fn check_unity_usage(src: &str, label: &str) {
        assert!(src.contains("HLSLPROGRAM") && src.contains("ENDHLSL"), "{label}: missing HLSLPROGRAM block");
        let props = src
            .split("Properties")
            .nth(1)
            .and_then(|s| s.split("SubShader").next())
            .expect("Unity Properties block");
        let program_raw = src
            .split("HLSLPROGRAM")
            .nth(1)
            .and_then(|s| s.split("ENDHLSL").next())
            .expect("Unity HLSLPROGRAM block");
        let program = strip_comments_and_strings(program_raw);
        let mut checked = 0;
        for line in props.lines() {
            let line = line.trim();
            let Some(rest) = line.strip_prefix('_') else { continue };
            let name = format!("_{}", rest.split_whitespace().next().unwrap_or(""));
            let name = name.trim_matches(|c: char| !(c.is_ascii_alphanumeric() || c == '_'));
            if name.len() <= 1 {
                continue;
            }
            checked += 1;
            let used = program
                .lines()
                .filter(|l| {
                    let t = l.trim();
                    // Skip property declarations (textures, samplers, the float uniform list);
                    // real uses such as `float h = SAMPLE_TEXTURE2D_LOD(_HeightMap, ...)` count.
                    !(t.starts_with("TEXTURE2D(")
                        || t.starts_with("SAMPLER(")
                        || (t.starts_with("float ") && t.ends_with(';') && !t.contains('=') && !t.contains('(')))
                })
                .any(|l| contains_ident(l, name));
            assert!(used, "{label}: Unity property {name} is declared but never used in the HLSL program");
        }
        assert!(checked >= 9, "{label}: expected Unity Properties entries, found {checked}");
    }

    fn check_godot_usage(src: &str, label: &str) {
        let mut body = String::new();
        let mut uniforms = Vec::new();
        for line in src.lines() {
            if let Some(rest) = line.trim().strip_prefix("uniform ") {
                let name = rest
                    .split(|c: char| c.is_whitespace() || c == ':')
                    .filter(|s| !s.is_empty())
                    .nth(1)
                    .unwrap_or("");
                uniforms.push(name.to_string());
            } else {
                body.push_str(line);
                body.push('\n');
            }
        }
        assert!(uniforms.len() >= 10, "{label}: expected Godot uniforms, found {}", uniforms.len());
        let body = strip_comments_and_strings(&body);
        for name in uniforms {
            assert!(contains_ident(&body, &name), "{label}: Godot uniform {name} is declared but never used");
        }
    }

    fn check_unreal_params(src: &str, id: &str, label: &str) {
        let head = format!("float3 WangaMaterial_{id}(");
        let start = src.find(&head).unwrap_or_else(|| panic!("{label}: missing Unreal material function"));
        let open = start + head.len() - 1;
        let close = open + src[open..].find(')').expect("Unreal parameter list");
        let params = &src[open + 1..close];
        let body = &src[close + 1..];
        let mut checked = 0;
        for p in params.split(',') {
            let name = p.split_whitespace().last().unwrap_or("").trim();
            assert!(!name.is_empty(), "{label}: empty Unreal parameter");
            checked += 1;
            assert!(contains_ident(body, name), "{label}: Unreal parameter {name} is never used");
        }
        assert!(checked >= 8, "{label}: expected Unreal material inputs, found {checked}");
    }

    fn check_tsl_with_node(src: &str, label: &str) {
        use std::io::Write;
        use std::process::{Command, Stdio};
        assert!(src.contains("export function createWangaMaterial(maps)"), "{label}: missing material factory export");
        assert!(src.contains("new THREE.MeshPhysicalMaterial("), "{label}: missing MeshPhysicalMaterial");
        let Ok(mut child) = Command::new("node")
            .args(["--input-type=module", "--check"])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
        else {
            panic!("{label}: `node` is required to syntax-check the exported three.js material module");
        };
        child.stdin.take().expect("node stdin").write_all(src.as_bytes()).expect("write TSL source");
        let out = child.wait_with_output().expect("node --check");
        assert!(
            out.status.success(),
            "{label}: exported three.js material module fails node --check:\n{}",
            String::from_utf8_lossy(&out.stderr)
        );
    }

    #[test]
    fn exported_shaders_compile_or_meet_structural_checks() {
        for spec in MATERIALS {
            let params = MaterialParams::from_spec(spec);
            let custom = default_custom_wgsl(spec);
            for target in ShaderExportTarget::ALL {
                let src = export_material_shader(spec, &params, Some(&custom), target);
                let label = format!("{} ({target:?})", spec.id);
                assert_balanced(&src, &label);
                assert!(!contains_ident(&src, "NaN") && !contains_ident(&src, "inf"), "{label}: non-finite numeric literal");
                match target {
                    ShaderExportTarget::Wgsl => {
                        check_wgsl(&src, &label);
                        assert!(src.contains("struct Surface"), "{label}: WGSL export must include the shared Surface helpers");
                        assert!(src.contains("fn wanga_catalog_surface("), "{label}: WGSL export must include the catalog surfaces");
                        assert!(src.contains("fn user_surface("), "{label}: WGSL export must define user_surface");
                        assert!(src.contains("fn fs_main("), "{label}: WGSL export must include a fragment entry point");
                    }
                    ShaderExportTarget::Glsl450 => check_glsl(&src, &label),
                    ShaderExportTarget::HlslSm6 => check_hlsl_sm6(&src, &label),
                    ShaderExportTarget::UnityShaderLab => {
                        check_unity_usage(&src, &label);
                        assert!(src.contains("_Clearcoat ("), "{label}: missing _Clearcoat property");
                    }
                    ShaderExportTarget::UnrealUsf => check_unreal_params(&src, spec.id, &label),
                    ShaderExportTarget::GodotSpatial => check_godot_usage(&src, &label),
                    ShaderExportTarget::ThreeTsl => check_tsl_with_node(&src, &label),
                }
            }
            // The built-in catalog surface (no custom WGSL) must export as valid WGSL that
            // evaluates the selected material even when the uniform is zero-initialized.
            let builtin = export_material_shader(spec, &params, None, ShaderExportTarget::Wgsl);
            check_wgsl(&builtin, &format!("{} (built-in surface)", spec.id));
            assert!(
                builtin.contains(&format!("wanga_catalog_surface({}u", spec.shader_id)),
                "{} (built-in surface): WGSL export must evaluate catalog shader id {}",
                spec.id,
                spec.shader_id
            );
            assert!(
                builtin.contains(&format!("shader_id {}", spec.shader_id)),
                "{} (built-in surface): comment must show numeric shader_id {}",
                spec.id,
                spec.shader_id
            );
        }

        // Prompt-synthesized custom WGSL must export as a self-contained compiling shader too.
        for prompt in [
            "iridescent bismuth crystal with glowing violet cracks",
            "wet volcanic obsidian with glowing lava contours",
            "underwater chromatic caustics glass plate",
            "subsurface organic flesh with fine wet pores",
        ] {
            let synth = synthesize_material_from_prompt(prompt);
            let spec = find_material(&synth.params.material_id).expect("synthesized base material");
            let src = export_material_shader(spec, &synth.params, Some(&synth.wgsl), ShaderExportTarget::Wgsl);
            check_wgsl(&src, prompt);
        }
    }

    #[test]
    fn prompt_to_material_synthesizes_valid_wgsl_across_styles() {
        for prompt in [
            "iridescent bismuth crystal with glowing violet cracks",
            "wet volcanic obsidian with glowing lava contours",
            "underwater chromatic caustics glass plate",
            "subsurface organic flesh with fine wet pores",
        ] {
            let out = synthesize_material_from_prompt(prompt);
            assert!(out.params.custom_wgsl_enabled);
            assert!(out.wgsl.contains("fn user_surface(p: vec2<f32>, t: f32) -> Surface"));
            assert!(out.summary.contains("SYNTHESIZED"));
        }
    }

    #[test]
    fn prompt_with_newlines_and_controls_emits_compilable_wgsl() {
        let out = synthesize_material_from_prompt("iridescent crystal\nwith glowing veins\r\n\u{0007}and \"quoted\" gold");
        let header = out.wgsl.lines().next().expect("prompt header");
        assert!(header.starts_with("// Synthesized from prompt: "), "{header}");
        assert!(header.contains("iridescent crystal with glowing veins"), "{header}");
        assert!(!out.wgsl.contains("\u{0007}"), "control character reached WGSL");
        // The prompt line must stay a comment; the next line starts generated code.
        assert!(out.wgsl.lines().nth(1).is_some_and(|l| l.starts_with("// Pattern:")), "{}", out.wgsl);
        let spec = find_material(&out.params.material_id).expect("base material");
        let src = export_material_shader(spec, &out.params, Some(&out.wgsl), ShaderExportTarget::Wgsl);
        check_wgsl(&src, "multiline prompt");
    }

    #[test]
    fn exported_pbr_shaders_do_not_rescale_already_baked_uvs() {
        let spec = find_material("proximity_crystal").expect("material");
        let mut params = MaterialParams::from_spec(spec);
        params.uv_scale = 2.5;
        let custom = default_custom_wgsl(spec);
        for target in ShaderExportTarget::ALL {
            let src = export_material_shader(spec, &params, Some(&custom), target);
            match target {
                ShaderExportTarget::Glsl450 => {
                    assert!(src.contains("vec2 uv = vUv;"), "GLSL must sample baked maps 1:1");
                    assert!(!src.contains("vUv * 2.500"), "GLSL applied uv_scale twice");
                }
                ShaderExportTarget::HlslSm6 => {
                    assert!(src.contains("float2 p = uv;"), "HLSL must sample baked maps 1:1");
                    assert!(!src.contains("uv * 2.500"), "HLSL applied uv_scale twice");
                }
                ShaderExportTarget::UnityShaderLab => {
                    assert!(!src.contains("_UVScale"), "Unity export still exposes _UVScale although maps are baked");
                    assert!(!src.contains("IN.uv * "), "Unity applied uv_scale twice");
                }
                ShaderExportTarget::GodotSpatial => {
                    assert!(!src.contains("uniform float uv_scale"), "Godot export still exposes uv_scale although maps are baked");
                    assert!(src.contains("vec2 uv = UV;"), "Godot must sample baked maps 1:1");
                }
                ShaderExportTarget::Wgsl | ShaderExportTarget::UnrealUsf | ShaderExportTarget::ThreeTsl => {}
            }
        }
        // The WGSL procedural export still accepts the live uniform because it does not use maps.
        let wgsl = export_material_shader(spec, &params, Some(&custom), ShaderExportTarget::Wgsl);
        assert!(wgsl.contains("wanga_mat.uv_scale"), "procedural WGSL keeps the live uv_scale uniform");
    }
}
