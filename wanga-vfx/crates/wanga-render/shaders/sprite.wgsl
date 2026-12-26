// Wanga VFX HDR sprite shader. One quad (6 vertices) per particle slot, instanced.
// Dead slots collapse outside the clip volume in the vertex shader.
//
// Procedural shapes are packed in `u.params2.w`:
//   0=Glow (baseline, parity-preserving), 1=Spark, 2=Star, 3=Shard, 4=Petal,
//   5=Smoke, 6=Ring, 7=Rune, 8=Bolt, 9=Orb (3D raycast iridescent sphere),
//   10=Prism (3D faceted metallic/crystal block), 11=Caustic (chromatic Voronoi),
//   12=Contour (topographic glowing isoline waves).
// When `u.texture.x > 0.5` the fragment samples a custom PNG atlas instead.

struct RenderUniform {
    view: mat4x4<f32>,
    view_proj: mat4x4<f32>,
    proj: mat4x4<f32>,
    camera_pos: vec4<f32>,   // xyz + time
    params: vec4<f32>,       // alignment, stretch, size_scale, emissive
    params2: vec4<f32>,      // softness, intensity, alpha_mult, sprite_shape
    tint: vec4<f32>,
    base_color: vec4<f32>,
    counts: vec4<f32>,       // stop_count, curve_count, 0, 0
    stops_t: array<vec4<f32>, 8>,
    stops_c: array<vec4<f32>, 8>,
    curve: array<vec4<f32>, 8>,
    viewport: vec4<f32>,
    fade: vec4<f32>,
    texture: vec4<f32>,      // custom atlas flag, cols, rows, flipbook mode
    render_matrix: mat4x4<f32>, // effect-space -> world (emitter hierarchy transform)
    transform: vec4<f32>,    // x = composed scale
};

@group(0) @binding(0) var<uniform> u: RenderUniform;
@group(0) @binding(1) var<storage, read> pos_age: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> vel_life: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> aux: array<vec4<f32>>;
@group(0) @binding(4) var sprite_tex: texture_2d<f32>;
@group(0) @binding(5) var sprite_sampler: sampler;

struct VsOut {
    @builtin(position) clip: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) color: vec4<f32>,
    @location(2) pinfo: vec2<f32>, // x = per-particle seed [0,1], y = normalized age [0,1]
};

const TAU: f32 = 6.2831853;

fn eval_gradient(t: f32) -> vec4<f32> {
    let n = min(u32(u.counts.x), 8u);
    if (n == 0u) {
        return u.base_color;
    }
    if (t <= u.stops_t[0].x) {
        return u.stops_c[0];
    }
    for (var i = 0u; i + 1u < n; i = i + 1u) {
        let a = u.stops_t[i].x;
        let b = u.stops_t[i + 1u].x;
        if (t >= a && t <= b) {
            let span = b - a;
            if (span <= 1.0e-6) {
                return u.stops_c[i + 1u];
            }
            return mix(u.stops_c[i], u.stops_c[i + 1u], (t - a) / span);
        }
    }
    return u.stops_c[n - 1u];
}

fn eval_curve(t: f32) -> f32 {
    let n = min(u32(u.counts.y), 8u);
    if (n == 0u) {
        return mix(1.0, 0.0, t);
    }
    if (t <= u.curve[0].x) {
        return u.curve[0].y;
    }
    for (var i = 0u; i + 1u < n; i = i + 1u) {
        let a = u.curve[i].x;
        let b = u.curve[i + 1u].x;
        if (t >= a && t <= b) {
            let span = b - a;
            if (span <= 1.0e-6) {
                return u.curve[i + 1u].y;
            }
            return mix(u.curve[i].y, u.curve[i + 1u].y, (t - a) / span);
        }
    }
    return u.curve[n - 1u].y;
}

@vertex
fn vs_main(@builtin(vertex_index) vid: u32, @builtin(instance_index) iid: u32) -> VsOut {
    var out: VsOut;
    let pa = pos_age[iid];
    let vl = vel_life[iid];
    let ax = aux[iid];
    let life = vl.w;
    if (!(pa.w >= 0.0 && pa.w < life && life > 0.0)) {
        out.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
        out.uv = vec2<f32>(0.0);
        out.color = vec4<f32>(0.0);
        out.pinfo = vec2<f32>(0.0);
        return out;
    }
    let tn = clamp(pa.w / life, 0.0, 1.0);
    let base_size = ax.x * u.params.z * eval_curve(tn) * u.transform.x;
    let world_p = (u.render_matrix * vec4<f32>(pa.xyz, 1.0)).xyz;
    let world_v = (u.render_matrix * vec4<f32>(vl.xyz, 0.0)).xyz;

    // Two triangles: (0,0) (1,0) (0,1) and (0,1) (1,0) (1,1).
    var corner = vec2<f32>(-1.0, -1.0);
    if (vid == 1u) { corner = vec2<f32>(1.0, -1.0); }
    else if (vid == 2u) { corner = vec2<f32>(-1.0, 1.0); }
    else if (vid == 3u) { corner = vec2<f32>(-1.0, 1.0); }
    else if (vid == 4u) { corner = vec2<f32>(1.0, -1.0); }
    else if (vid == 5u) { corner = vec2<f32>(1.0, 1.0); }

    var offset = corner * base_size;
    if (u.params.x > 0.5) {
        let vv = (u.view * vec4<f32>(world_v, 0.0)).xy;
        let sp = length(vv);
        if (sp > 1.0e-4) {
            let dir = vv / sp;
            let perp = vec2<f32>(-dir.y, dir.x);
            offset = dir * (corner.x * base_size * (1.0 + u.params.y * sp)) + perp * (corner.y * base_size);
        }
    }

    let center_clip = u.view_proj * vec4<f32>(world_p, 1.0);
    let clip = center_clip + vec4<f32>(offset.x * u.proj[0].x, offset.y * u.proj[1].y, 0.0, 0.0);
    let grad = eval_gradient(tn);
    let hdr = grad.rgb * u.tint.rgb * (u.params.w * u.params2.y);
    let alpha = clamp(grad.a * u.tint.a * u.params2.z * u.fade.x, 0.0, 1.0);
    out.clip = clip;
    out.uv = corner;
    out.color = vec4<f32>(hdr, alpha);
    out.pinfo = vec2<f32>(ax.y, tn);
    return out;
}

fn rot2(p: vec2<f32>, a: f32) -> vec2<f32> {
    let c = cos(a);
    let s = sin(a);
    return vec2<f32>(p.x * c - p.y * s, p.x * s + p.y * c);
}

/// Gaussian band: 1 at x = 0, falling off with width `w`.
fn band(x: f32, w: f32) -> f32 {
    let k = x / w;
    return exp(-k * k);
}

fn hash21(p: vec2<f32>) -> f32 {
    let q = fract(p * vec2<f32>(123.34, 456.21));
    return fract((q.x + q.y) * dot(q, q + 45.32));
}

fn vnoise2(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let w = f * f * (3.0 - 2.0 * f);
    let a = hash21(i);
    let b = hash21(i + vec2<f32>(1.0, 0.0));
    let c = hash21(i + vec2<f32>(0.0, 1.0));
    let d = hash21(i + vec2<f32>(1.0, 1.0));
    return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

fn fbm3(p: vec2<f32>) -> f32 {
    var v = 0.0;
    var amp = 0.52;
    var q = p;
    for (var i = 0; i < 3; i = i + 1) {
        v = v + amp * vnoise2(q);
        q = rot2(q * 2.07 + vec2<f32>(17.3, 9.2), 0.65);
        amp = amp * 0.5;
    }
    return v;
}

/// Sample one cell of the bound custom atlas. `mode` 1 maps frames across lifetime,
/// otherwise each particle picks a frame from its seed.
fn sample_atlas(in: VsOut) -> vec4<f32> {
    let cols = max(u.texture.y, 1.0);
    let rows = max(u.texture.z, 1.0);
    let frames = u32(cols * rows);
    let pick = select(in.pinfo.x, in.pinfo.y, u.texture.w > 0.5);
    let frame = min(u32(floor(pick * f32(frames))), frames - 1u);
    let cell = vec2<f32>(f32(frame % u32(cols)), floor(f32(frame) / cols));
    // Quad corner (-1..1, y up) -> cell UV (top-left origin, v flipped for wgpu).
    let uv01 = clamp(vec2<f32>(in.uv.x * 0.5 + 0.5, 0.5 - in.uv.y * 0.5), vec2<f32>(0.002), vec2<f32>(0.998));
    return textureSample(sprite_tex, sprite_sampler, (cell + uv01) / vec2<f32>(cols, rows));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let alpha = in.color.a;

    if (u.texture.x > 0.5) {
        let tex = sample_atlas(in);
        let a = clamp(tex.a * alpha, 0.0, 1.0);
        if (a <= 0.002) {
            discard;
        }
        return vec4<f32>(in.color.rgb * tex.rgb * a, a);
    }

    let r2 = dot(in.uv, in.uv);
    let kind = u32(round(u.params2.w));
    let soft = clamp(u.params2.x, 0.0, 1.0);

    // 0: Soft Glow — original baseline, kept bit-for-bit identical.
    if (kind == 0u) {
        if (r2 > 1.0) {
            discard;
        }
        let e = clamp(1.0 - sqrt(r2), 0.0, 1.0);
        let shape = pow(e, mix(4.0, 1.2, soft));
        let a = shape * alpha;
        return vec4<f32>(in.color.rgb * a, a);
    }

    if (r2 > 1.0) {
        discard;
    }
    let r = sqrt(r2);
    let seed = in.pinfo.x;
    let age = in.pinfo.y;
    let p = in.uv;

    var shape = 0.0;
    var core = 0.0;

    if (kind == 1u) {
        // Plasma Spark — crisp tapered needle with a hot incandescent core.
        let ends = smoothstep(1.0, 0.04, abs(p.x));
        let w = mix(0.045, 0.11, soft) * (0.35 + 0.65 * ends);
        let streak = band(p.y, w) * ends;
        let hot = band(r, 0.15) * smoothstep(1.0, 0.72, r);
        shape = clamp(streak + hot * 0.85, 0.0, 1.0);
        core = hot * 0.6;
    } else if (kind == 2u) {
        // Gleam Star — 4 main rays + 4 diagonal diffraction spikes + bright center.
        let spin = (seed - 0.5) * TAU + age * (seed - 0.5) * 2.2;
        let q = rot2(p, spin);
        let dq = rot2(q, 0.785398);
        let rays = band(q.y, 0.075) * smoothstep(1.0, 0.0, abs(q.x))
                 + band(q.x, 0.075) * smoothstep(1.0, 0.0, abs(q.y));
        let diag = band(dq.y, 0.06) * smoothstep(0.72, 0.0, abs(dq.x))
                 + band(dq.x, 0.06) * smoothstep(0.72, 0.0, abs(dq.y));
        let hot = band(r, 0.2);
        shape = clamp((rays * 0.72 + diag * 0.45 + hot) * smoothstep(1.0, 0.8, r), 0.0, 1.0);
        core = hot * 0.7;
    } else if (kind == 3u) {
        // Crystal Shard — faceted asymmetric diamond with a crisp specular bevel.
        let spin = seed * TAU + age * (seed - 0.5) * 5.2;
        let q = rot2(p, spin);
        let d = abs(q.x) * 1.6 + abs(q.y) * 0.95 + max(0.0, -q.y) * 0.35;
        let edge = 1.0 - smoothstep(0.78 - soft * 0.14, 0.88, d);
        let facet = 0.58 + 0.42 * smoothstep(-0.3, 0.35, q.x * 0.8 + q.y * 0.45);
        let bevel = smoothstep(0.55, 0.80, d) * edge;
        shape = edge * facet;
        core = bevel * 0.65;
    } else if (kind == 4u) {
        // Blossom Petal — pointed base, broad round lobes and a heart notch at the top.
        let dir = select(-1.0, 1.0, seed > 0.5);
        let spin = seed * TAU + age * (1.2 + seed * 2.6) * dir;
        let q = rot2(p, spin);
        let s = clamp((q.y + 0.82) / 1.62, 0.0, 1.0);
        let half = 1.32 * s * pow(max(1.0 - s, 0.0), 0.3);
        let aa = mix(0.035, 0.11, soft);
        let body = smoothstep(-aa, aa, half - abs(q.x));
        let notch = band(q.x, 0.14) * smoothstep(0.34, 0.9, s);
        let mask = body * smoothstep(1.0, 0.9, s) * smoothstep(0.0, 0.03, s) * (1.0 - notch * 0.8);
        let vein = band(q.x, 0.075) * smoothstep(0.66, 0.08, s) * smoothstep(0.0, 0.1, s);
        shape = mask * (0.55 + 0.45 * smoothstep(-0.85, 0.65, q.y));
        core = vein * mask * 0.5;
    } else if (kind == 5u) {
        // Wispy Smoke — 3-octave fBM billow eroded over the particle lifetime.
        let spin = seed * TAU + age * (seed - 0.5) * 1.4;
        let q = rot2(p, spin);
        let n = fbm3(q * 2.7 + vec2<f32>(seed * 19.3, seed * 7.1 + age * 0.45));
        let radial = pow(clamp(1.0 - r, 0.0, 1.0), mix(1.6, 0.9, soft)) * smoothstep(1.0, 0.58, r);
        let erode = smoothstep(0.28 + age * 0.34, 0.92, n * 0.95 + radial * 0.55);
        shape = clamp(radial * erode, 0.0, 1.0);
    } else if (kind == 6u) {
        // Shock Ring — crisp energy ring with a faint inner echo.
        let radius = mix(0.62, 0.84, age * 0.35);
        let ring = band(r - radius, mix(0.075, 0.15, soft));
        let echo = band(r - radius * 0.65, 0.1) * 0.26;
        shape = clamp((ring + echo) * smoothstep(1.0, 0.88, r), 0.0, 1.0);
        core = ring * 0.45;
    } else if (kind == 7u) {
        // Arcane Rune — concentric rings, 18 ticks and a hexagram (two of triangles).
        let dir = select(-1.0, 1.0, seed > 0.5);
        let spin = seed * TAU + age * 1.25 * dir;
        let q = rot2(p, spin);
        let ang = atan2(q.y, q.x);
        let outer = band(r - 0.88, 0.032);
        let mid = band(r - 0.68, 0.022) * 0.8;
        let ticks = smoothstep(0.55, 0.95, cos(ang * 18.0)) * band(r - 0.78, 0.04) * 0.7;
        let R = 0.74;
        var star = 0.0;
        for (var k = 0; k < 6; k = k + 1) {
            let a = f32(k) * 1.0471976 + 0.5235988;
            let d = abs(dot(q, vec2<f32>(cos(a), sin(a))) - R * 0.5);
            star = max(star, band(d, 0.034));
        }
        star = star * (1.0 - smoothstep(R * 0.94, R, r));
        let hot = band(r, 0.07) * 0.55;
        shape = clamp(outer + mid + ticks + star * 0.85 + hot, 0.0, 1.0);
        core = (outer + hot) * 0.45;
    } else if (kind == 8u) {
        // Spectral Lightning Bolt — jagged high-voltage arc filament with optional spectral edge iridescence.
        let jag = (vnoise2(vec2<f32>(p.x * 6.5 + seed * 31.0, age * 14.0 + seed * 11.0)) - 0.5) * 0.46
                + (vnoise2(vec2<f32>(p.x * 16.0 + seed * 13.0, age * 26.0)) - 0.5) * 0.16;
        let d = abs(p.y - jag);
        let filament = band(d, 0.036) + band(d, 0.15) * 0.52;
        let ends = smoothstep(1.0, 0.65, abs(p.x));
        shape = clamp(filament * ends, 0.0, 1.0);
        core = band(d, 0.036) * 0.92;
        if (u.fade.y > 0.05) {
            let spec = 0.55 + 0.45 * cos(TAU * (vec3<f32>(p.x * 1.6 + seed * 3.0) + vec3<f32>(0.0, 0.30, 0.64)));
            let a = shape * alpha;
            let rgb = mix(in.color.rgb, spec * max(max(in.color.r, in.color.g), in.color.b) * 1.2, smoothstep(0.03, 0.14, d) * clamp(u.fade.y, 0.0, 1.0));
            return vec4<f32>((rgb + vec3<f32>(core * 1.4)) * a, a);
        }
    } else if (kind == 9u) {
        // 9: Liquid Chrome / Iridescent Orb — true 3D per-pixel raycast sphere imposter!
        let z = sqrt(max(0.0, 1.0 - r2));
        let n = normalize(vec3<f32>(p.x, p.y, z));
        let v = vec3<f32>(0.0, 0.0, 1.0);
        let NoV = max(n.z, 0.001);
        let fres = pow(1.0 - NoV, 2.8);
        let l1 = normalize(vec3<f32>(-0.55, 0.65, 0.52));
        let l2 = normalize(vec3<f32>(0.62, -0.25, 0.74));
        let s1 = pow(max(dot(n, normalize(l1 + v)), 0.0), 42.0);
        let s2 = pow(max(dot(n, normalize(l2 + v)), 0.0), 22.0);
        let film_nm = 440.0 + 260.0 * fract(seed + age * 0.35 + n.y * 0.25);
        let path = 12.56637 * 2.1 * film_nm * sqrt(0.8142 + 0.1858 * NoV * NoV);
        let irid = pow(max(0.5 + 0.5 * cos(path / vec3<f32>(615.0, 537.0, 452.0) + vec3<f32>(0.37)), vec3<f32>(0.0)), vec3<f32>(1.25));
        let edge_aa = smoothstep(1.0, 0.90, r);
        let a = edge_aa * alpha;
        let refl_band = 0.25 + 0.75 * smoothstep(-0.35, 0.75, reflect(-v, n).y);
        let base_c = mix(in.color.rgb * refl_band * 0.65, irid * max(max(in.color.r, in.color.g), in.color.b) * 0.95, clamp(0.45 + u.fade.y * 0.5, 0.0, 1.0));
        let rgb = base_c * (0.35 + 1.15 * fres) + vec3<f32>(1.6, 1.7, 1.9) * (s1 * 1.4 + s2 * 0.65);
        return vec4<f32>(rgb * a, a);
    } else if (kind == 10u) {
        // 10: Metallic / Crystal Prism — rotating beveled 3D faceted prism imposter.
        let spin = seed * TAU + age * (seed - 0.5) * 4.2;
        let q = rot2(p, spin);
        let bx = max(abs(q.x) * 1.25, abs(q.y) * 1.05);
        let edge = 1.0 - smoothstep(0.72 - soft * 0.08, 0.80, bx);
        let bevel = smoothstep(0.52, 0.74, bx) * edge;
        let facet = 0.48 + 0.52 * smoothstep(-0.4, 0.4, q.x * 0.9 + q.y * 0.6);
        let spec = pow(clamp(1.0 - abs(q.x - q.y * 0.6) * 2.4, 0.0, 1.0), 5.0) * edge;
        shape = edge * facet;
        core = (bevel * 0.85 + spec * 0.9);
    } else if (kind == 11u) {
        // 11: Chromatic Voronoi Caustic — dual-layer RGB dispersion light caustic.
        let spin = seed * TAU;
        let q = rot2(p, spin) * 2.8 + vec2<f32>(seed * 11.0, age * 1.4);
        let n_r = abs(vnoise2(q + vec2<f32>(0.16, 0.08)) - 0.5);
        let n_g = abs(vnoise2(q) - 0.5);
        let n_b = abs(vnoise2(q - vec2<f32>(0.16, 0.08)) - 0.5);
        let c_rgb = vec3<f32>(exp(-n_r * 14.0), exp(-n_g * 14.0), exp(-n_b * 14.0));
        let mask = smoothstep(1.0, 0.35, r);
        let a = clamp(max(c_rgb.r, max(c_rgb.g, c_rgb.b)) * mask * alpha, 0.0, 1.0);
        if (a <= 0.002) { discard; }
        return vec4<f32>(in.color.rgb * c_rgb * 1.55 * mask * alpha, a);
    } else {
        // 12: Contour Isoline — razor-sharp glowing topographic energy rings.
        let warp = (fbm3(p * 2.4 + vec2<f32>(seed * 7.0, age * 0.8)) - 0.5) * 0.32;
        let wave = fract((r + warp) * 5.0 - age * 1.8);
        let ring = band(wave - 0.5, mix(0.06, 0.14, soft));
        shape = ring * smoothstep(1.0, 0.72, r);
        core = ring * 0.65;
    }

    if (shape <= 0.002) {
        discard;
    }
    let a = shape * alpha;
    let peak = max(max(in.color.r, in.color.g), in.color.b);
    let rgb = in.color.rgb + vec3<f32>(core * peak * 0.35);
    return vec4<f32>(rgb * a, a);
}
