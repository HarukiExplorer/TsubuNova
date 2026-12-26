// AgX / AgX Punchy / PBR Neutral / ACES tonemappers (from shader-skills/glsl/tonemap.glsl).
// Shared by `composite.wgsl` (VFX pipeline) and `material_pbr.wgsl` (Material Lab relight).

fn tonemap_agx(c_in: vec3<f32>, punchy: bool) -> vec3<f32> {
    let inset = mat3x3<f32>(
        vec3<f32>(0.84247906, 0.07843360, 0.07922375),
        vec3<f32>(0.04232824, 0.87846864, 0.07916613),
        vec3<f32>(0.04237565, 0.07843360, 0.87914297),
    );
    let outset = mat3x3<f32>(
        vec3<f32>(1.19687901, -0.09802088, -0.09902974),
        vec3<f32>(-0.05289685, 1.15190313, -0.09896118),
        vec3<f32>(-0.05297164, -0.09804345, 1.15107367),
    );
    let min_ev = -12.47393;
    let max_ev = 4.026069;
    var c = inset * max(c_in, vec3<f32>(0.0));
    c = clamp((log2(max(c, vec3<f32>(1e-10))) - vec3<f32>(min_ev)) / (max_ev - min_ev), vec3<f32>(0.0), vec3<f32>(1.0));
    let x2 = c * c;
    let x4 = x2 * x2;
    c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - vec3<f32>(0.00232);
    if (punchy) {
        c = pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.35));
        let luma = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
        c = vec3<f32>(luma) + 1.4 * (c - vec3<f32>(luma));
    }
    c = outset * c;
    return pow(max(c, vec3<f32>(0.0)), vec3<f32>(2.2));
}

fn tonemap_neutral(c_in: vec3<f32>) -> vec3<f32> {
    var c = max(c_in, vec3<f32>(0.0));
    let x = min(c.r, min(c.g, c.b));
    let offset = select(0.04, x - 6.25 * x * x, x < 0.08);
    c -= vec3<f32>(offset);
    let peak = max(c.r, max(c.g, c.b));
    if (peak < 0.76) { return c; }
    let d = 0.24;
    let new_peak = 1.0 - d * d / (peak + d - 0.76);
    c *= new_peak / peak;
    let g = 1.0 - 1.0 / (0.15 * (peak - new_peak) + 1.0);
    return mix(c, vec3<f32>(new_peak), g);
}

fn tonemap_aces(c_in: vec3<f32>) -> vec3<f32> {
    let c = max(c_in, vec3<f32>(0.0));
    let x = c * (2.51 * c + vec3<f32>(0.03));
    let y = c * (2.43 * c + vec3<f32>(0.59)) + vec3<f32>(0.14);
    return clamp(x / y, vec3<f32>(0.0), vec3<f32>(1.0));
}
