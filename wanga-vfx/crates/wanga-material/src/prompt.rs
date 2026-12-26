//! Local prompt-to-shader / material synthesizer (`Prompt -> MaterialParams + custom WGSL`).
//! Parses material cues (substrate, pattern, optics, palette, emission, motion) into a
//! live-compilable WGSL `user_surface(p, t)` function and tuned PBR/optical parameters.

use crate::catalog::find_material;
use crate::mesh::PreviewMesh;
use crate::params::MaterialParams;

#[derive(Debug, Clone)]
pub struct SynthesizedMaterial {
    pub params: MaterialParams,
    pub wgsl: String,
    pub summary: String,
}

fn has_any(text: &str, words: &[&str]) -> bool {
    words.iter().any(|w| text.contains(w))
}

/// One-line, comment-safe prompt excerpt for a WGSL `//` header comment. Newlines or
/// control characters inside the prompt must never end the comment and become code.
fn comment_safe(text: &str) -> String {
    let mut out = String::new();
    let mut chars = 0usize;
    for ch in text.chars() {
        if chars >= 180 {
            break;
        }
        match ch {
            '\n' | '\r' | '\t' => out.push(' '),
            '"' => out.push('\''),
            c if c.is_control() => {}
            c => out.push(c),
        }
        chars += 1;
    }
    out.trim().to_string()
}

fn pick_palette(lower: &str) -> ([f32; 3], [f32; 3], [f32; 3]) {
    if has_any(lower, &["gold", "brass", "amber", "solar", "sun", "honey"]) {
        ([0.42, 0.22, 0.05], [0.96, 0.76, 0.30], [2.4, 1.55, 0.32])
    } else if has_any(lower, &["copper", "bronze", "rust", "terracotta", "lava", "magma", "volcanic", "ember", "fire"]) {
        ([0.22, 0.06, 0.04], [0.88, 0.42, 0.18], [3.0, 0.75, 0.10])
    } else if has_any(lower, &["crimson", "red", "blood", "ruby", "flesh", "meat", "muscle"]) {
        ([0.32, 0.06, 0.07], [0.84, 0.36, 0.30], [2.8, 0.22, 0.26])
    } else if has_any(lower, &["violet", "purple", "arcane", "amethyst", "void", "ultraviolet", "hard light"]) {
        ([0.08, 0.04, 0.18], [0.46, 0.24, 0.82], [1.45, 0.65, 2.85])
    } else if has_any(lower, &["cyan", "aqua", "ice", "frost", "water", "ocean", "caustic", "emerald", "jade", "teal", "crystal"]) {
        ([0.04, 0.22, 0.30], [0.32, 0.86, 0.88], [0.35, 1.95, 2.35])
    } else if has_any(lower, &["moss", "leaf", "fern", "forest", "green", "jade", "biolum"]) {
        ([0.06, 0.18, 0.08], [0.38, 0.66, 0.20], [0.42, 2.2, 1.15])
    } else if has_any(lower, &["chrome", "silver", "steel", "titanium", "iron", "mercury", "metal"]) {
        ([0.16, 0.18, 0.22], [0.82, 0.86, 0.92], [0.95, 1.35, 2.2])
    } else if has_any(lower, &["obsidian", "black", "dark", "basalt", "slate", "charred"]) {
        ([0.04, 0.045, 0.055], [0.18, 0.19, 0.22], [1.8, 0.85, 2.4])
    } else if has_any(lower, &["white", "ivory", "porcelain", "ceramic", "linen", "marble"]) {
        ([0.62, 0.58, 0.52], [0.95, 0.92, 0.86], [1.2, 1.5, 2.1])
    } else {
        ([0.12, 0.16, 0.24], [0.46, 0.66, 0.86], [0.65, 1.45, 2.45])
    }
}

/// Synthesize a live-compilable WGSL procedural material + PBR/optical settings from a user prompt.
pub fn synthesize_material_from_prompt(prompt: &str) -> SynthesizedMaterial {
    let trimmed = prompt.trim();
    let lower = trimmed.to_ascii_lowercase();

    // Start from the closest built-in optical profile.
    let base_id = if has_any(&lower, &["bismuth", "hopper", "terrace"]) {
        "bismuth_hopper"
    } else if has_any(&lower, &["labradorite", "schiller"]) {
        "labradorite"
    } else if has_any(&lower, &["diffraction", "grating", "hologram", "rainbow"]) {
        "diffraction_grating"
    } else if has_any(&lower, &["proximity", "crystal", "quartz", "gem", "prism"]) {
        "proximity_crystal"
    } else if has_any(&lower, &["crack", "fracture", "hard light", "shatter"]) {
        "hard_light_crack"
    } else if has_any(&lower, &["contour", "isoline", "shield", "third eye", "topo"]) {
        "contour_energy"
    } else if has_any(&lower, &["caustic", "underwater", "pool"]) {
        "underwater_caustics"
    } else if has_any(&lower, &["flesh", "skin", "organic", "vein", "muscle"]) {
        "organic_flesh"
    } else if has_any(&lower, &["tentacle", "chitin", "alien", "abyss"]) {
        "abyssal_tentacle"
    } else if has_any(&lower, &["knurl", "machined", "titanium"]) {
        "diamond_knurl"
    } else if has_any(&lower, &["magma", "lava", "volcanic", "obsidian"]) {
        "fractured_magma"
    } else if has_any(&lower, &["chrome", "liquid metal", "iridescent", "oil"]) {
        "iridescent_chrome"
    } else if has_any(&lower, &["copper", "hammer", "planish"]) {
        "hammer"
    } else if has_any(&lower, &["glass", "reeded", "water"]) {
        "glass"
    } else if has_any(&lower, &["moss", "leaf", "fern"]) {
        "moss"
    } else {
        "marble"
    };

    let spec = find_material(base_id).expect("base material exists");
    let mut params = MaterialParams::from_spec(spec);
    params.custom_wgsl_enabled = true;

    let (c0, c1, cem) = pick_palette(&lower);
    let is_metal = has_any(&lower, &["metal", "chrome", "gold", "brass", "copper", "steel", "titanium", "bismuth", "iron", "knurl"]);
    let is_glass = has_any(&lower, &["crystal", "glass", "water", "ice", "caustic", "gem", "refract", "transluc"]);
    let is_irid = has_any(&lower, &["iridesc", "rainbow", "bismuth", "oil", "soap", "holo", "diffract", "labradorite", "prism", "chrome"]);
    let is_emissive = has_any(&lower, &["glow", "emiss", "neon", "crack", "lava", "magma", "energy", "contour", "biolum", "plasma", "hard light", "caustic", "pulse", "rune"]);
    let is_wet = has_any(&lower, &["wet", "gloss", "polish", "glaze", "lacquer", "clearcoat", "rain", "slime"]);
    let is_matte = has_any(&lower, &["matte", "rough", "chalk", "plaster", "fabric", "linen", "terry", "moss", "stone", "concrete"]);
    let is_sss = has_any(&lower, &["flesh", "skin", "wax", "jade", "leaf", "petal", "subsurface", "sss", "organic", "tentacle"]);
    let is_anim = has_any(&lower, &["anim", "pulse", "flow", "wave", "caustic", "energy", "water", "plasma", "magma", "morph", "proximity", "crack"]);

    if is_metal {
        params.metallic_bias = 0.0;
        params.roughness_mult = if is_matte { 1.15 } else { 0.85 };
    }
    if is_glass {
        params.transmission = params.transmission.max(0.84);
        params.dispersion = params.dispersion.max(0.85);
        params.ior = if lower.contains("water") { 1.333 } else { 1.54 };
        params.clearcoat = params.clearcoat.max(0.55);
    }
    if is_irid {
        params.iridescence = params.iridescence.max(0.92);
        params.film_thickness_nm = if lower.contains("bismuth") { 680.0 } else { 540.0 };
    }
    if is_wet {
        params.clearcoat = params.clearcoat.max(0.68);
        params.clearcoat_rough = 0.06;
        params.roughness_mult = 0.72;
    }
    if is_matte {
        params.roughness_mult = 1.25;
        params.clearcoat = 0.0;
    }
    if is_sss {
        params.sss = params.sss.max(0.75);
    }
    if is_emissive {
        params.emissive_gain = params.emissive_gain.max(2.1);
    }
    if is_anim {
        params.anim_speed = 1.0;
    }
    if has_any(&lower, &["crystal", "gem", "bismuth", "shard", "geode"]) {
        params.mesh = PreviewMesh::CrystalCluster;
    } else if has_any(&lower, &["contour", "chrome", "flesh", "tentacle", "knot", "ribbon"]) {
        params.mesh = PreviewMesh::TorusKnot;
    } else if has_any(&lower, &["tile", "caustic", "plate", "floor", "wall"]) {
        params.mesh = PreviewMesh::ReliefPlate;
    } else {
        params.mesh = PreviewMesh::CalibrationBall;
    }

    let metal_val = if is_metal { 0.94 } else if is_glass { 0.04 } else { 0.12 };
    let rough_base = if is_glass { 0.06 } else if is_wet { 0.14 } else if is_matte { 0.68 } else if is_metal { 0.18 } else { 0.34 };
    let em_mult = if is_emissive { 1.0 } else { 0.0 };

    // Choose procedural pattern generator matching prompt keywords.
    let (pattern_label, pattern_body) = if has_any(&lower, &["contour", "isoline", "topo", "wave", "ring", "shield"]) {
        (
            "topographic contour isolines",
            format!(
                r#"    let w = p + 0.065 * drift(p, 3.0);
    let elev = length(p - vec2<f32>(0.5)) * 2.5 + 0.36 * fb1(w, 5.0);
    let wave = fract(elev * 8.0 - t * 0.45);
    let accent = bell((wave - 0.5) * 18.0);
    let grain = fb1(w, 16.0);
    let h = sat(0.45 + 0.30 * accent + 0.14 * grain);
    let base = ink(vec3<f32>({c00:.3}, {c01:.3}, {c02:.3}), vec3<f32>({c10:.3}, {c11:.3}, {c12:.3}), 0.35 + 0.45 * grain + 0.25 * accent);"#,
                c00 = c0[0], c01 = c0[1], c02 = c0[2], c10 = c1[0], c11 = c1[1], c12 = c1[2]
            ),
        )
    } else if has_any(&lower, &["bismuth", "terrace", "step", "knurl", "grid", "panel", "tile", "rib"]) {
        (
            "terraced geometric relief",
            format!(
                r#"    let g = p * 7.0;
    let lv = abs(fract(g) - vec2<f32>(0.5)) * 2.0;
    let box_d = max(lv.x, lv.y);
    let terrace = floor(box_d * 5.0) / 5.0;
    let accent = 1.0 - ss(0.02, 0.10, abs(fract(box_d * 5.0) - 0.5));
    let grain = fb1(p, 24.0);
    let h = sat(0.20 + 0.65 * terrace + 0.08 * accent + 0.05 * grain);
    let base = ink(vec3<f32>({c00:.3}, {c01:.3}, {c02:.3}), vec3<f32>({c10:.3}, {c11:.3}, {c12:.3}), 0.25 + 0.62 * terrace + 0.15 * grain);"#,
                c00 = c0[0], c01 = c0[1], c02 = c0[2], c10 = c1[0], c11 = c1[1], c12 = c1[2]
            ),
        )
    } else if has_any(&lower, &["caustic", "water", "ripple", "ocean", "pool"]) {
        (
            "dual-layer Voronoi caustics",
            format!(
                r#"    let s1 = vec2<f32>(t * 0.05, t * 0.03);
    let s2 = vec2<f32>(-t * 0.04, t * 0.05);
    let w = 0.045 * drift(p + s1 * 0.5, 4.0);
    let c1 = vor1(p + w + s1, 7.0, 0.95);
    let c2 = vor1(p - w * 0.7 + s2, 11.0, 0.92);
    let accent = sat(pow(sat(1.0 - c1.edge * 2.3), 3.0) + pow(sat(1.0 - c2.edge * 2.4), 3.0));
    let grain = fb1(p + s1, 8.0);
    let h = sat(0.45 + 0.28 * grain + 0.22 * accent);
    let base = ink(vec3<f32>({c00:.3}, {c01:.3}, {c02:.3}), vec3<f32>({c10:.3}, {c11:.3}, {c12:.3}), 0.35 + 0.40 * grain + 0.35 * accent);"#,
                c00 = c0[0], c01 = c0[1], c02 = c0[2], c10 = c1[0], c11 = c1[1], c12 = c1[2]
            ),
        )
    } else {
        (
            "domain-warped Voronoi facets & veins",
            format!(
                r#"    let w = p + 0.055 * drift(p + vec2<f32>(t * 0.02, 0.0), 4.0);
    let c1 = vor1(w, 7.0, 0.95);
    let c2 = vor1(w + 0.015 * drift(p, 14.0), 15.0, 0.96);
    let accent = sat(max(1.0 - ss(0.008, 0.055, c1.edge), (1.0 - ss(0.004, 0.032, c2.edge)) * 0.6));
    let ridge = ridged_fb(w, vec2<f32>(6.0, 6.0));
    let grain = fb1(p, 28.0);
    let h = sat(0.32 + 0.36 * (1.0 - c1.r) + 0.24 * ridge - 0.26 * accent + 0.06 * grain);
    let base = ink(vec3<f32>({c00:.3}, {c01:.3}, {c02:.3}), vec3<f32>({c10:.3}, {c11:.3}, {c12:.3}), 0.25 + 0.42 * c1.seed + 0.30 * ridge + 0.15 * grain);"#,
                c00 = c0[0], c01 = c0[1], c02 = c0[2], c10 = c1[0], c11 = c1[1], c12 = c1[2]
            ),
        )
    };

    let irid_mix = if is_irid {
        "    let final_col = mix(base, thin_film_oxide(380.0 + 360.0 * h, 0.78), 0.58);"
    } else {
        "    let final_col = base;"
    };

    let wgsl = format!(
        r#"// Synthesized from prompt: "{prompt}"
// Pattern: {pattern_label} · Base profile: {base_name}
fn user_surface(p: vec2<f32>, t: f32) -> Surface {{
{pattern_body}
{irid_mix}
    let pulse = 0.78 + 0.22 * sin(t * 2.4 + p.y * TAU);
    let em = vec3<f32>({em0:.3}, {em1:.3}, {em2:.3}) * accent * ({em_mult:.2} * pulse);
    let rough = sat({rough:.3} + 0.14 * (1.0 - accent));
    return Surface(final_col, h, rough, {metal:.3}, em, sat(0.45 + 0.55 * accent));
}}
"#,
        prompt = comment_safe(trimmed),
        pattern_label = pattern_label,
        base_name = spec.name,
        pattern_body = pattern_body,
        irid_mix = irid_mix,
        em0 = cem[0],
        em1 = cem[1],
        em2 = cem[2],
        em_mult = em_mult,
        rough = rough_base,
        metal = metal_val
    );

    let summary = format!(
        "SYNTHESIZED {} ({}) · METAL {:.0}% · IRID {:.0}% · TRANS {:.0}% · EMISSIVE {:.1}",
        pattern_label.to_uppercase(),
        params.mesh.label().to_uppercase(),
        metal_val * 100.0,
        params.iridescence * 100.0,
        params.transmission * 100.0,
        params.emissive_gain
    );

    SynthesizedMaterial { params, wgsl, summary }
}
