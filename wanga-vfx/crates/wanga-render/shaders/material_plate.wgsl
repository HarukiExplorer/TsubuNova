// Wanga Material Lab — Studio Backdrop / Contact Shadow + PBR Map Plate Inspector.
// mode 0 = studio gradient backdrop + radial contact shadow under shader ball
// mode 1..10 = flat 2D PBR channel inspection & PNG export plate
// Channel codes follow `MapChannel::code`: 0 Albedo, 1 Roughness, 2 IoR Specular, 3 Metallic,
// 4 Normals, 5 Height, 6 Alpha, 7 AO, 8 Emissive, 9 Curvature, 99 Backdrop.

struct PlateUniform {
    /// x = channel code, y = aspect, z = zoom, w = exposure
    p0: vec4<f32>,
    /// x = ior, y = transmission, z = reserved, w = reserved
    p1: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: PlateUniform;
@group(0) @binding(1) var albedo_rough_tex: texture_2d<f32>;
@group(0) @binding(2) var height_metal_opt_tex: texture_2d<f32>;
@group(0) @binding(3) var normal_ao_tex: texture_2d<f32>;
@group(0) @binding(4) var emissive_tex: texture_2d<f32>;
@group(0) @binding(5) var curvature_tex: texture_2d<f32>;
@group(0) @binding(6) var samp: sampler;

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
    out.pos = vec4<f32>(p, 0.9999, 1.0);
    out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    return out;
}

/// Exact sRGB EOTF. The output target is Rgba8UnormSrgb, so writing the decoded value makes the
/// stored PNG bytes equal the albedo/data value (a 2.2 power curve darkens low data values).
fn srgb_to_linear(c: vec3<f32>) -> vec3<f32> {
    let cc = clamp(c, vec3<f32>(0.0), vec3<f32>(1.0));
    let lo = cc / 12.92;
    let hi = pow((cc + vec3<f32>(0.055)) / 1.055, vec3<f32>(2.4));
    return select(hi, lo, cc <= vec3<f32>(0.04045));
}

/// IoR specular level: 0.5 = neutral IOR 1.5 (F0 0.04); metals saturate to 1.0.
fn ior_specular_level(ior: f32, metal: f32) -> f32 {
    let i = max(ior, 1.0);
    let f0 = pow((i - 1.0) / (i + 1.0), 2.0);
    return mix(clamp(f0 * 12.5, 0.0, 1.0), 1.0, clamp(metal, 0.0, 1.0));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let ch = u32(round(u.p0.x));
    if (ch == 99u) {
        // Photographic Caldera-inspired studio cyclorama backdrop with soft radial pool & floor shadow.
        let p = in.uv - vec2<f32>(0.5, 0.50);
        let radial = exp(-dot(p * vec2<f32>(1.1, 0.95), p * vec2<f32>(1.1, 0.95)) * 2.8);
        let grad = mix(vec3<f32>(0.028, 0.032, 0.042), vec3<f32>(0.008, 0.010, 0.014), smoothstep(0.0, 1.0, in.uv.y));
        var col = grad + vec3<f32>(0.048, 0.052, 0.064) * radial;
        // Soft grounded shadow ellipse below the shader ball
        let sp = (in.uv - vec2<f32>(0.5, 0.78)) * vec2<f32>(3.2, 11.0);
        let sh = exp(-dot(sp, sp) * 1.4);
        col *= 1.0 - 0.72 * sh;
        return vec4<f32>(col, 1.0);
    }

    // Keep 1:1 seamless proportion on non-square viewports; square PNG exports (aspect == 1) stay untouched.
    let aspect = max(u.p0.y, 0.01);
    let centered = in.uv - vec2<f32>(0.5, 0.5);
    let uv = select(
        fract(in.uv),
        fract(vec2<f32>(centered.x * max(aspect, 1.0), centered.y / min(aspect, 1.0)) + vec2<f32>(0.5, 0.5)),
        abs(aspect - 1.0) > 0.01,
    );

    let ar = textureSample(albedo_rough_tex, samp, uv);
    let hmo = textureSample(height_metal_opt_tex, samp, uv);
    let nao = textureSample(normal_ao_tex, samp, uv);
    var c = vec3<f32>(0.0);
    if (ch == 0u) {
        // Albedo is stored sRGB in the bake texture; convert to linear because the output is Rgba8UnormSrgb.
        c = srgb_to_linear(ar.rgb);
    } else if (ch == 1u) {
        c = srgb_to_linear(vec3<f32>(ar.a));
    } else if (ch == 2u) {
        c = srgb_to_linear(vec3<f32>(ior_specular_level(u.p1.x, hmo.g)));
    } else if (ch == 3u) {
        c = srgb_to_linear(vec3<f32>(hmo.g));
    } else if (ch == 4u) {
        c = srgb_to_linear(nao.rgb);
    } else if (ch == 5u) {
        c = srgb_to_linear(vec3<f32>(hmo.r));
    } else if (ch == 6u) {
        // Alpha / opacity: transmissive optical regions become see-through.
        c = srgb_to_linear(vec3<f32>(clamp(1.0 - u.p1.y * hmo.b, 0.0, 1.0)));
    } else if (ch == 7u) {
        c = srgb_to_linear(vec3<f32>(nao.a));
    } else if (ch == 8u) {
        let em = textureSample(emissive_tex, samp, uv).rgb * u.p0.w;
        c = em / (vec3<f32>(1.0) + em);
    } else {
        let cv = textureSample(curvature_tex, samp, uv).r;
        c = srgb_to_linear(vec3<f32>(cv));
    }
    return vec4<f32>(clamp(c, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
