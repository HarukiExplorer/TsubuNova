// Shared PBR & optical shading helpers for `mesh_vfx.wgsl` (3D VFX emitters) and
// `material_pbr.wgsl` (Material Lab 3D relight). Prepended in Rust before compilation.

const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;

fn srgb_to_linear(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0)), vec3<f32>(2.2));
}

fn fresnel_schlick(u_val: f32, f0: vec3<f32>) -> vec3<f32> {
    let k = clamp(1.0 - u_val, 0.0, 1.0);
    let k2 = k * k;
    return f0 + (vec3<f32>(1.0) - f0) * (k2 * k2 * k);
}

fn distribution_ggx(NoH: f32, alpha: f32) -> f32 {
    let a2 = alpha * alpha;
    let d = NoH * NoH * (a2 - 1.0) + 1.0;
    return a2 / max(PI * d * d, 1e-6);
}

fn visibility_smith_ggx(NoV: f32, NoL: f32, alpha: f32) -> f32 {
    let a2 = alpha * alpha;
    let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
    let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
    return 0.5 / max(gv + gl, 1e-5);
}

fn specular_ggx(n: vec3<f32>, v: vec3<f32>, l: vec3<f32>, roughness: f32, f0: vec3<f32>) -> vec3<f32> {
    let h = normalize(v + l);
    let NoL = clamp(dot(n, l), 0.0, 1.0);
    let NoV = max(dot(n, v), 1e-4);
    let NoH = clamp(dot(n, h), 0.0, 1.0);
    let VoH = clamp(dot(v, h), 0.0, 1.0);
    let a = max(roughness, 0.045);
    let alpha = a * a;
    return PI * distribution_ggx(NoH, alpha) * visibility_smith_ggx(NoV, NoL, alpha) * fresnel_schlick(VoH, f0) * NoL;
}

fn env_brdf_approx(f0: vec3<f32>, NoV: f32, roughness: f32) -> vec3<f32> {
    let r = roughness * vec4<f32>(-1.0, -0.0275, -0.572, 0.022) + vec4<f32>(1.0, 0.0425, 1.04, -0.04);
    let a = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
    let ab = vec2<f32>(-1.04, 1.04) * a + r.zw;
    return f0 * ab.x + vec3<f32>(ab.y);
}

fn thin_film_airy(thick_nm: f32, cos_theta: f32) -> vec3<f32> {
    let path = 12.56637 * 2.15 * thick_nm * sqrt(0.8142 + 0.1858 * cos_theta * cos_theta);
    var film = vec3<f32>(0.0);
    var w = vec3<f32>(0.0);
    for (var i = 0; i < 10; i = i + 1) {
        let nm = 412.0 + 29.0 * f32(i);
        let d = (vec3<f32>(nm) - vec3<f32>(615.0, 537.0, 452.0)) / vec3<f32>(36.0, 28.0, 23.0);
        let s = exp(-0.5 * d * d);
        film += s * (0.5 + 0.5 * cos(path / nm + 0.37));
        w += s;
    }
    return vec3<f32>(0.04) + 0.88 * pow(max(film / max(w, vec3<f32>(1e-4)), vec3<f32>(0.0)), vec3<f32>(1.32));
}

fn rot_y(v: vec3<f32>, a: f32) -> vec3<f32> {
    let c = cos(a);
    let s = sin(a);
    return vec3<f32>(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

/// Photographic studio softbox environment (Caldera Cycles rig). `rot_az` yaws the environment
/// and `intensity` scales it; VFX meshes use rotation 0 and intensity 1.
fn studio_env_rot(dir_world: vec3<f32>, rough: f32, rot_az: f32, intensity: f32) -> vec3<f32> {
    let d = normalize(rot_y(dir_world, rot_az));
    let up = smoothstep(-0.35, 0.85, d.y);
    var env = mix(vec3<f32>(0.045, 0.052, 0.068), vec3<f32>(0.18, 0.21, 0.27), up);
    let blur = mix(1.0, 0.16, rough * rough);
    let sharp = mix(22.0, 2.2, rough);
    let key = pow(max(dot(d, normalize(vec3<f32>(-0.58, 0.64, 0.50))), 0.0), sharp) * (2.6 * blur + 0.45);
    let rim = pow(max(dot(d, normalize(vec3<f32>(0.54, 0.36, -0.76))), 0.0), sharp * 0.85) * (2.8 * blur + 0.40);
    let top_strip = exp(-pow((d.y - 0.88) / (0.14 + rough * 0.38), 2.0)) * (1.25 * blur + 0.22);
    let band = exp(-pow((d.y - 0.04) / (0.07 + rough * 0.28), 2.0)) * (0.48 * blur);
    env += vec3<f32>(1.0, 0.91, 0.79) * key
        + vec3<f32>(0.74, 0.88, 1.0) * rim
        + vec3<f32>(0.92, 0.95, 1.0) * top_strip
        + vec3<f32>(0.55, 0.62, 0.72) * band;
    return env * intensity;
}

fn iridescent_f0(albedo: vec3<f32>, metal: f32, NoV: f32, irid_amt: f32, film_nm_base: f32, opt_mask: f32) -> vec3<f32> {
    var f0 = mix(vec3<f32>(0.04), albedo, metal);
    if (irid_amt > 0.01) {
        let film = thin_film_airy(film_nm_base * (0.72 + 0.56 * opt_mask), NoV);
        f0 = mix(f0, max(f0, film * 0.92), irid_amt * (0.45 + 0.55 * pow(1.0 - NoV, 1.6)));
    }
    return f0;
}

/// 3-wavelength chromatic dispersion refraction with Beer-Lambert absorption and grazing rim.
fn dispersion_refraction(
    V: vec3<f32>,
    N: vec3<f32>,
    R: vec3<f32>,
    ior_in: f32,
    disp_in: f32,
    rough: f32,
    albedo: vec3<f32>,
    NoV: f32,
    rot_az: f32,
    env_intensity: f32,
) -> vec3<f32> {
    let ior = max(ior_in, 1.05);
    let disp = disp_in * 0.055;
    let rr = refract(-V, N, 1.0 / max(ior - disp, 1.02));
    let rg = refract(-V, N, 1.0 / ior);
    let rb = refract(-V, N, 1.0 / (ior + disp));
    let er = studio_env_rot(select(R, rr, dot(rr, rr) > 0.01), rough * 0.5, rot_az, env_intensity).r;
    let eg = studio_env_rot(select(R, rg, dot(rg, rg) > 0.01), rough * 0.5, rot_az, env_intensity).g;
    let eb = studio_env_rot(select(R, rb, dot(rb, rb) > 0.01), rough * 0.5, rot_az, env_intensity).b;
    let refr_col = vec3<f32>(er, eg, eb);
    let thickness = 0.65 + 1.35 * (1.0 - NoV);
    let absorb = exp(-(vec3<f32>(1.0) - clamp(albedo, vec3<f32>(0.05), vec3<f32>(0.98))) * thickness * 1.4);
    let fres = fresnel_schlick(NoV, vec3<f32>(pow((ior - 1.0) / (ior + 1.0), 2.0))).r;
    return refr_col * absorb * (1.0 - fres) * 1.85
        + refr_col * pow(1.0 - NoV, 2.2) * (0.35 + disp_in * 0.45);
}
