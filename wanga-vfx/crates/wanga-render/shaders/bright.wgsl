// Bright-pass extraction for bloom (half resolution target).

struct BrightUniform {
    threshold: f32,
    knee: f32,
    intensity: f32,
    _pad: f32,
};

@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var tex: texture_2d<f32>;
@group(0) @binding(2) var<uniform> u: BrightUniform;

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

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let c = textureSample(tex, samp, in.uv).rgb;
    let br = max(c.r, max(c.g, c.b));
    let soft = clamp(br - u.threshold + u.knee, 0.0, 2.0 * u.knee);
    let contrib = max(soft * soft / (4.0 * max(u.knee, 1.0e-4)), br - u.threshold) / max(br, 1.0e-4);
    return vec4<f32>(c * max(contrib, 0.0) * u.intensity, 1.0);
}
