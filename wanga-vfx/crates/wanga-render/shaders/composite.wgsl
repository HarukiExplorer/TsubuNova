// Final composite: scene + bloom + environment backdrop, AgX / AgX Punchy / Neutral / ACES
// tonemapping (ported from shader-skills/glsl/tonemap.glsl), Overdraw Heatmap, Split A/B compare,
// and Interleaved Gradient Noise TPDF dithering (eliminates 8-bit banding).

struct CompositeUniform {
    exposure: f32,
    bloom_intensity: f32,
    time: f32,
    aspect: f32,
    bg_top: vec4<f32>,
    bg_bottom: vec4<f32>,
    /// x = tonemap_mode (0 AgX, 1 AgX Punchy, 2 Neutral, 3 ACES), y = look_mode (0..3 env, 4 overdraw, 5 split A/B), z = 0, w = 0
    modes: vec4<f32>,
};

@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var scene_tex: texture_2d<f32>;
@group(0) @binding(2) var bloom_tex: texture_2d<f32>;
@group(0) @binding(3) var<uniform> u: CompositeUniform;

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

fn ign(pixel: vec2<f32>) -> f32 {
    return fract(52.9829189 * fract(dot(pixel, vec2<f32>(0.06711056, 0.00583715))));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let raw = textureSample(scene_tex, samp, in.uv);
    let scene = raw.rgb;
    let bloom = textureSample(bloom_tex, samp, in.uv).rgb;
    let look = u32(round(u.modes.y));

    // Overdraw / HDR energy heatmap inspection mode
    if (look == 4u) {
        let energy = clamp(log2(1.0 + dot(scene, vec3<f32>(0.2126, 0.7152, 0.0722)) * 1.4 + raw.a * 0.45) * 0.34, 0.0, 1.0);
        let c0 = vec3<f32>(0.02, 0.03, 0.06);
        let c1 = vec3<f32>(0.04, 0.28, 0.78);
        let c2 = vec3<f32>(0.10, 0.85, 0.42);
        let c3 = vec3<f32>(0.96, 0.78, 0.08);
        let c4 = vec3<f32>(0.98, 0.16, 0.22);
        var hm = mix(c0, c1, smoothstep(0.0, 0.22, energy));
        hm = mix(hm, c2, smoothstep(0.22, 0.48, energy));
        hm = mix(hm, c3, smoothstep(0.48, 0.74, energy));
        hm = mix(hm, c4, smoothstep(0.74, 1.0, energy));
        return vec4<f32>(hm, 1.0);
    }

    let d = (in.uv - vec2<f32>(0.5, 0.56)) * vec2<f32>(1.0, 0.82);
    let radial = 1.0 - smoothstep(0.0, 0.72, length(d));
    var bg_top = u.bg_top.rgb;
    var bg_bot = u.bg_bottom.rgb;
    var pool = vec3<f32>(0.011, 0.014, 0.024);

    // Split A/B Compare: left half dark studio, right half bright neutral daylight backdrop
    if (look == 5u && in.uv.x > 0.5) {
        bg_top = vec3<f32>(0.24, 0.28, 0.34);
        bg_bot = vec3<f32>(0.13, 0.15, 0.19);
        pool = vec3<f32>(0.04, 0.045, 0.055);
    }

    let backdrop = mix(bg_bot, bg_top, smoothstep(0.0, 1.0, in.uv.y)) + pool * radial;
    let hdr = (scene + bloom * u.bloom_intensity + backdrop) * u.exposure;

    let tm = u32(round(u.modes.x));
    var c: vec3<f32>;
    if (tm == 1u) { c = tonemap_agx(hdr, true); }
    else if (tm == 2u) { c = tonemap_neutral(hdr); }
    else if (tm == 3u) { c = tonemap_aces(hdr); }
    else { c = tonemap_agx(hdr, false); }

    let v = smoothstep(1.06, 0.26, length((in.uv - vec2<f32>(0.5)) * vec2<f32>(1.0, 0.9)));
    c = c * mix(0.82, 1.0, v);

    // Split A/B center divider line
    if (look == 5u && abs(in.uv.x - 0.5) < 0.0014) {
        c = vec3<f32>(0.45, 0.72, 1.0);
    }

    // Subtle TPDF dither to prevent 8-bit dark-studio banding
    let n1 = ign(floor(in.pos.xy));
    let n2 = ign(floor(in.pos.xy) + vec2<f32>(17.0, 31.0));
    c = clamp(c + vec3<f32>((n1 + n2 - 1.0) / 512.0), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(c, 1.0);
}
