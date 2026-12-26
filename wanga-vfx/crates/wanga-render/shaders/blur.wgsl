// Separable 9-tap Gaussian blur.

struct BlurUniform {
    dir: vec2<f32>,   // texel step * direction * radius
    _pad: vec2<f32>,
};

@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var tex: texture_2d<f32>;
@group(0) @binding(2) var<uniform> u: BlurUniform;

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
    var acc = textureSample(tex, samp, in.uv).rgb * 0.227027;
    acc = acc + textureSample(tex, samp, in.uv + u.dir * 1.3846153846).rgb * 0.3162162162;
    acc = acc + textureSample(tex, samp, in.uv - u.dir * 1.3846153846).rgb * 0.3162162162;
    acc = acc + textureSample(tex, samp, in.uv + u.dir * 3.2307692308).rgb * 0.0702702703;
    acc = acc + textureSample(tex, samp, in.uv - u.dir * 3.2307692308).rgb * 0.0702702703;
    return vec4<f32>(acc, 1.0);
}
