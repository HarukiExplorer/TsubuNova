// Wanga Material Lab — Pass 2: Dual-Scale Tangent Normal (+Y), 8-dir x 6-scale Horizon AO,
// and Curvature/Cavity derivation from the baked toroidal height map (surpassing Caldera relief.frag).

struct ReliefUniform {
    amplitude: f32,
    pixels: f32,
    _pad0: f32,
    _pad1: f32,
};

@group(0) @binding(0) var<uniform> u: ReliefUniform;
@group(0) @binding(1) var hmo_tex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;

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

struct ReliefOut {
    /// rgb = tangent normal [0..1] (OpenGL +Y), a = horizon AO [0..1]
    @location(0) normal_ao: vec4<f32>,
    /// r = curvature [0..1] (0.5 neutral, >0.5 convex, <0.5 concave)
    @location(1) curvature: vec4<f32>,
};

fn h_at(p: vec2<f32>) -> f32 {
    return textureSampleLevel(hmo_tex, samp, fract(p), 0.0).r;
}

@fragment
fn fs_main(in: VsOut) -> ReliefOut {
    let px = max(u.pixels, 64.0);
    let dx = vec2<f32>(1.0 / px, 0.0);
    let dy = vec2<f32>(0.0, 1.0 / px);
    let st = in.uv;
    let height = h_at(st);
    let hl = h_at(st - dx);
    let hr = h_at(st + dx);
    let hd = h_at(st - dy);
    let hu = h_at(st + dy);
    let d1 = 0.5 * vec2<f32>(hr - hl, hu - hd);
    let d2 = 0.25 * vec2<f32>(h_at(st + dx * 2.0) - h_at(st - dx * 2.0), h_at(st + dy * 2.0) - h_at(st - dy * 2.0));
    let grad = mix(d1, d2, 0.15) * px * u.amplitude;
    // OpenGL +Y tangent normal (st.y runs top->bottom in wgpu so flip Y derivative).
    let n = normalize(vec3<f32>(-grad.x, grad.y, 1.0));

    // 8-direction x 6-scale horizon-based ambient occlusion (Caldera relief.frag).
    var occ = 0.0;
    for (var k = 0; k < 8; k = k + 1) {
        let a = 6.283185307 * f32(k) / 8.0;
        let dir = vec2<f32>(cos(a), sin(a));
        var horizon = 0.0;
        for (var j = 0; j < 6; j = j + 1) {
            let f = exp2(f32(j)) * 2.0;
            let y = h_at(st + dir * (f / px));
            horizon = max(horizon, (y - height) * px * u.amplitude / f);
        }
        occ += horizon / sqrt(1.0 + horizon * horizon);
    }
    let ao = clamp(1.0 - occ / 8.0, 0.0, 1.0);

    // Dual-scale Laplacian curvature (convex peaks bright, concave crevices dark).
    let lap1 = height - 0.25 * (hl + hr + hd + hu);
    let lap2 = height - 0.25 * (h_at(st - dx * 3.0) + h_at(st + dx * 3.0) + h_at(st - dy * 3.0) + h_at(st + dy * 3.0));
    let curv = clamp(0.5 + (lap1 * 10.0 + lap2 * 5.0) * (0.4 + u.amplitude * 12.0), 0.0, 1.0);

    var out: ReliefOut;
    out.normal_ao = vec4<f32>(n * 0.5 + vec3<f32>(0.5), ao);
    out.curvature = vec4<f32>(curv, curv, curv, 1.0);
    return out;
}
