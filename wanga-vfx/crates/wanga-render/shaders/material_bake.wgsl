// Wanga Material Lab — Pass 1: Toroidal Procedural PBR + Optical Surface Baker.
// Ports all 24 Caldera surfaces (MIT, gokayfem/caldera) plus 12 surpassing optical,
// mineral, organic, and VFX shaders inspired by glsl-studies, shader-skills, and Cycles/VFX studies.
// Also supports live-injected custom `user_surface(p, t)` WGSL code when compiled dynamically.

struct BakeUniform {
    /// x = shader_id (0..35, 99 = custom user_surface), y = uv_scale, z = time, w = photo_patch_blend
    params0: vec4<f32>,
    /// x = rough_mult, y = metal_bias, z = emissive_gain, w = resolution_px
    params1: vec4<f32>,
};

@group(0) @binding(0) var<uniform> ub: BakeUniform;
@group(0) @binding(1) var patch_tex: texture_2d<f32>;
@group(0) @binding(2) var patch_samp: sampler;

struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VsOut {
    var out: VsOut;
    var p = vec2<f32>(-1.0, -1.0);
    if (i == 1u) { p = vec2<f32>(3.0, -1.0); }
    else if (i == 2u) { p = vec2<f32>(-1.0, 3.0); }
    out.pos = vec4<f32>(p, 0.0, 1.0);
    out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    return out;
}

struct BakeOut {
    /// rgb = sRGB albedo, a = roughness [0.028..1.0]
    @location(0) albedo_rough: vec4<f32>,
    /// r = height [0..1], g = metallic [0..1], b = optical_mask [0..1], a = detail_phase [0..1]
    @location(1) height_metal_opt: vec4<f32>,
    /// rgb = linear HDR emissive, a = 1.0
    @location(2) emissive: vec4<f32>,
};

// Shared surface helpers (Surface, Cell, noise, thin-film, ink) are prepended from
// `wanga-material/shaders/surface_prelude.wgsl` in Rust before this file is compiled.

// Source photo patch frequency separation (Caldera core.glsl).
fn patch_response(v: vec2<f32>) -> vec3<f32> {
    let q = fract(v);
    let real_tx = textureSampleLevel(patch_tex, patch_samp, q, 0.0).rgb;
    let avg = (
        textureSampleLevel(patch_tex, patch_samp, fract(q + vec2<f32>(0.04, 0.0)), 0.0).rgb +
        textureSampleLevel(patch_tex, patch_samp, fract(q - vec2<f32>(0.04, 0.0)), 0.0).rgb +
        textureSampleLevel(patch_tex, patch_samp, fract(q + vec2<f32>(0.0, 0.04)), 0.0).rgb +
        textureSampleLevel(patch_tex, patch_samp, fract(q - vec2<f32>(0.0, 0.04)), 0.0).rgb
    ) * 0.25;
    return clamp((real_tx - avg) / (vec3<f32>(0.09) + avg), vec3<f32>(-0.38), vec3<f32>(0.38));
}

fn patch_focus(p: vec2<f32>) -> vec3<f32> {
    let v = fract(p);
    let w = vec2<f32>(0.5) - 0.5 * cos(TAU * v);
    let a = mix(patch_response(v + vec2<f32>(0.5)), patch_response(v + vec2<f32>(0.0, 0.5)), w.x);
    let b = mix(patch_response(v + vec2<f32>(0.5, 0.0)), patch_response(v), w.x);
    return mix(a, b, w.y);
}

// Catalog surface functions and the shader_id dispatcher live in
// `wanga-material/shaders/surface_prelude.wgsl` (shared with the WGSL export).


// __WANGA_USER_SURFACE_HOOK__
fn user_surface(p: vec2<f32>, t: f32) -> Surface {
    return surf_marble(p, vec3<f32>(0.0), 0.0, 0.0);
}

@fragment
fn fs_main(in: VsOut) -> BakeOut {
    let p = fract(in.uv * max(ub.params0.y, 0.1));
    let t = ub.params0.z;
    let photo_w = sat(ub.params0.w);
    var loc = vec3<f32>(0.0);
    if (photo_w > 0.001) {
        loc = (patch_focus(p) * 0.67 + patch_focus(p * 2.0 + vec2<f32>(0.23)) * 0.24 + patch_focus(p * 4.0 + vec2<f32>(0.721)) * 0.15) * photo_w;
    }
    let pores = dot(loc, vec3<f32>(0.3, 0.55, 0.15));
    let sand = grit(p) * 0.64 + pn1(p, 256.0) * 0.36;

    let id = u32(round(ub.params0.x));
    var m: Surface;
    if (id == 99u) {
        m = user_surface(p, t);
    } else {
        m = wanga_catalog_surface(id, p, t, loc, pores, sand);
    }

    let pigment = clamp(m.tint, vec3<f32>(0.002), vec3<f32>(1.0));
    let rough = clamp(m.rough * ub.params1.x, 0.028, 1.0);
    let metal = sat(m.metal + ub.params1.y);
    let em = max(m.emissive * ub.params1.z, vec3<f32>(0.0));

    var out: BakeOut;
    out.albedo_rough = vec4<f32>(pigment, rough);
    out.height_metal_opt = vec4<f32>(sat(m.level), metal, sat(m.optical), 0.5);
    out.emissive = vec4<f32>(em, 1.0);
    return out;
}
