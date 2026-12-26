// Shared Material Lab WGSL surface helpers.
// Used by both the live bake shader (`material_bake.wgsl`, prepended in Rust) and the
// self-contained WGSL shader export, so `user_surface(p, t)` sees the same functions everywhere.

struct Surface {
    tint: vec3<f32>,
    level: f32,
    rough: f32,
    metal: f32,
    emissive: vec3<f32>,
    optical: f32,
};

struct Cell {
    r: f32,
    edge: f32,
    seed: f32,
    offset: vec2<f32>,
};

const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;

fn sat(v: f32) -> f32 { return clamp(v, 0.0, 1.0); }
fn sat3(v: vec3<f32>) -> vec3<f32> { return clamp(v, vec3<f32>(0.0), vec3<f32>(1.0)); }
fn ss(a: f32, b: f32, v: f32) -> f32 { return smoothstep(a, b, v); }
fn sq(x: f32) -> f32 { return x * x; }
fn bell(v: f32) -> f32 { return exp(-v * v); }
fn gauss(p: vec2<f32>) -> f32 { return exp(-dot(p, p)); }
fn fmod2(x: vec2<f32>, y: vec2<f32>) -> vec2<f32> { return x - y * floor(x / y); }
fn fmod1(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }

fn rot2(a: f32) -> mat2x2<f32> {
    let c = cos(a);
    let s = sin(a);
    return mat2x2<f32>(vec2<f32>(c, s), vec2<f32>(-s, c));
}

// Hash without sine (David Hoskins / Shader Skills / Caldera).
fn hash11(p_in: f32) -> f32 {
    var p = fract(p_in * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}

fn hash12(p: vec2<f32>) -> f32 {
    var q = fract(vec3<f32>(p.x, p.y, p.x) * 0.1031);
    q += vec3<f32>(dot(q, vec3<f32>(q.y, q.z, q.x) + vec3<f32>(33.33)));
    return fract((q.x + q.y) * q.z);
}

fn hash32(p: vec2<f32>) -> vec3<f32> {
    var q = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973));
    q += vec3<f32>(dot(q, vec3<f32>(q.y, q.x, q.z) + vec3<f32>(33.33)));
    return fract((vec3<f32>(q.x, q.x, q.y) + vec3<f32>(q.y, q.z, q.z)) * vec3<f32>(q.z, q.y, q.x));
}

fn quintic_fade(f: vec2<f32>) -> vec2<f32> {
    return f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
}

fn lattice_gradient(cell: vec2<f32>) -> vec2<f32> {
    let a = TAU * hash12(cell);
    return vec2<f32>(cos(a), sin(a));
}

fn rect_dist(v: vec2<f32>, r: vec2<f32>, b: f32) -> f32 {
    let d = abs(v) - r + vec2<f32>(b);
    return length(max(d, vec2<f32>(0.0))) + min(0.0, max(d.x, d.y)) - b;
}

// Wrapped gradient lattice noise on the unit torus (integer frequencies tile seamlessly).
fn pn(uv: vec2<f32>, f: vec2<f32>) -> f32 {
    let ff = max(round(f), vec2<f32>(1.0));
    let q = uv * ff;
    let i = floor(q);
    let s = fract(q);
    let u = quintic_fade(s);
    let ex = vec2<f32>(1.0, 0.0);
    let ey = vec2<f32>(0.0, 1.0);
    let a = dot(lattice_gradient(fmod2(i, ff)), s);
    let b = dot(lattice_gradient(fmod2(i + ex, ff)), s - ex);
    let c = dot(lattice_gradient(fmod2(i + ey, ff)), s - ey);
    let d = dot(lattice_gradient(fmod2(i + vec2<f32>(1.0), ff)), s - vec2<f32>(1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.57;
}

fn pn1(uv: vec2<f32>, f: f32) -> f32 { return pn(uv, vec2<f32>(f)); }

fn fb(u: vec2<f32>, f: vec2<f32>) -> f32 {
    return pn(u, f) * 0.565
        + pn(u + vec2<f32>(0.41), f * 2.0) * 0.275
        + pn(u + vec2<f32>(0.09), f * 4.0) * 0.147
        + pn(u + vec2<f32>(0.83), f * 8.0) * 0.084
        + pn(u + vec2<f32>(0.33), f * 16.0) * 0.048;
}

fn fb1(u: vec2<f32>, f: f32) -> f32 { return fb(u, vec2<f32>(f)); }

fn ridged_fb(u: vec2<f32>, f: vec2<f32>) -> f32 {
    var sum = 0.0;
    var amp = 0.52;
    var w = 1.0;
    var freq = f;
    for (var i = 0; i < 4; i = i + 1) {
        var n = 1.0 - abs(pn(u + vec2<f32>(f32(i) * 0.27), freq));
        n = n * n;
        sum += amp * n * w;
        w = sat(n * 1.9);
        amp *= 0.5;
        freq *= 2.0;
    }
    return sum;
}

fn billow_fb(u: vec2<f32>, f: vec2<f32>) -> f32 {
    var sum = 0.0;
    var amp = 0.52;
    var freq = f;
    for (var i = 0; i < 4; i = i + 1) {
        let n = abs(pn(u + vec2<f32>(f32(i) * 0.31), freq));
        sum += amp * n * (2.0 - n);
        amp *= 0.5;
        freq *= 2.0;
    }
    return sum;
}

fn drift(p: vec2<f32>, f: f32) -> vec2<f32> {
    return vec2<f32>(fb1(p, f), fb1(p + vec2<f32>(0.475), f));
}

fn vor(p: vec2<f32>, period_in: vec2<f32>, jitter: f32) -> Cell {
    let period = max(round(period_in), vec2<f32>(1.0));
    let z = p * period;
    let ip = floor(z);
    let fp = fract(z);
    var a = 10.0;
    var b = 11.0;
    var tag = 0.0;
    var v = vec2<f32>(0.0);
    for (var j = -1; j <= 1; j = j + 1) {
        for (var i = -1; i <= 1; i = i + 1) {
            let l = vec2<f32>(f32(i), f32(j));
            let t = hash32(fmod2(ip + l, period));
            let d = fp - l - vec2<f32>(0.5) - (t.xy - vec2<f32>(0.5)) * jitter;
            let w = dot(d, d);
            if (w < a) {
                b = a;
                a = w;
                tag = t.z;
                v = d;
            } else {
                b = min(b, w);
            }
        }
    }
    a = sqrt(a);
    return Cell(a, sqrt(b) - a, tag, v);
}

fn vor1(p: vec2<f32>, period: f32, jitter: f32) -> Cell {
    return vor(p, vec2<f32>(period), jitter);
}

fn grit(p: vec2<f32>) -> f32 {
    return hash12(fmod2(floor(p * 1024.0), vec2<f32>(1024.0))) - 0.5;
}

fn srgb_to_linear(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0)), vec3<f32>(2.2));
}

fn linear_to_srgb(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2));
}

fn ink(a: vec3<f32>, b: vec3<f32>, m: f32) -> vec3<f32> {
    return linear_to_srgb(mix(srgb_to_linear(a), srgb_to_linear(b), sat(m)));
}

// 14-band thin-film oxide interference from glsl-studies/minerals/13_bismuth_hopper_crystal.
fn thin_film_oxide(thick_nm: f32, cosine: f32) -> vec3<f32> {
    let path = 12.56637 * 2.15 * thick_nm * sqrt(0.8142 + 0.1858 * cosine * cosine);
    var film = vec3<f32>(0.0);
    var weight = vec3<f32>(0.0);
    for (var i = 0; i < 14; i = i + 1) {
        let nm = 403.0 + 23.0 * f32(i);
        let v = (vec3<f32>(nm) - vec3<f32>(615.0, 537.0, 452.0)) / vec3<f32>(36.0, 28.0, 23.0);
        let s = exp(-0.5 * v * v);
        film += s * (0.5 + 0.5 * cos(path / nm + 0.37));
        weight += s;
    }
    return vec3<f32>(0.04) + 0.82 * pow(max(film / max(weight, vec3<f32>(1e-4)), vec3<f32>(0.0)), vec3<f32>(1.38));
}

fn make_s(tint: vec3<f32>, level: f32, rough: f32, metal: f32) -> Surface {
    return Surface(tint, level, rough, metal, vec3<f32>(0.0), 0.0);
}

// ---- 0..23: Caldera 24 Bathhouse Materials ----

fn surf_marble(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let cut = vec2<f32>(p.x + 0.38 * sin(TAU * p.y) * 0.19, p.y);
    let v = cut + 0.097 * drift(cut, 3.0) + 0.019 * drift(cut, 13.0) + 0.005 * drift(p, 32.0);
    let g = vor(v, vec2<f32>(4.0, 3.0), 0.95);
    let cracks = vor(v + 0.025 * drift(v, 6.0), vec2<f32>(10.0, 8.0), 1.0);
    let w = fb1(v, 9.0) + 0.32 * fb1(p, 48.0);
    let grain = fb1(p, 125.0);
    let calc = 1.0 - ss(0.009, 0.032 + 0.023 * ss(-0.33, 0.36, w), g.edge + 0.008 * grain);
    let glaze = 1.0 - ss(0.002, 0.013, cracks.edge + 0.003 * grain);
    let cirrus = bell((pn(v, vec2<f32>(5.0, 2.0)) + 0.42 * w + 0.09 * grain) * 14.0);
    let vein = max(calc, glaze * 0.68) * 0.93 + cirrus * 0.28;
    let vugs = ss(0.12, 0.42, fb(v, vec2<f32>(21.0, 10.0)) - 0.22 * w);
    var pigment = ink(vec3<f32>(0.245, 0.063, 0.056), vec3<f32>(0.62, 0.271, 0.193), 0.2 + g.seed * 0.36 + w * 0.52 + pores * 0.75);
    pigment = ink(pigment, vec3<f32>(0.78, 0.505, 0.408), 0.29 * bell(g.edge * 13.0) + 0.14 * vugs);
    pigment = ink(pigment, vec3<f32>(0.975, 0.878, 0.74), vein * (0.83 + 0.23 * w + 0.14 * grain));
    return make_s(pigment * (vec3<f32>(1.0) + loc * 0.54 + vec3<f32>(0.079 * grain + 0.022 * sand)), 0.5 + 0.055 * w + 0.023 * vein + 0.006 * sand + 0.035 * pores, 0.22 + 0.058 * w - 0.09 * vein + 0.038 * sand + 0.14 * pores, 0.0);
}

fn surf_hammer(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let f = vec2<f32>(23.0, 25.0);
    let q = p + 0.003 * drift(p, 31.0);
    let z = q * f;
    var h = 0.0;
    var peak = 0.0;
    var tilt = 0.0;
    var pressure = 0.0;
    for (var j = -1; j <= 1; j = j + 1) {
        for (var i = -1; i <= 1; i = i + 1) {
            let k = vec2<f32>(f32(i), f32(j));
            let t = hash32(fmod2(floor(z) + k, f));
            let d = fract(z) - k - vec2<f32>(0.5) - 0.75 * (t.xy - vec2<f32>(0.5));
            let r = length(d * vec2<f32>(1.0, 0.91)) / (0.51 + 0.21 * t.z);
            let footprint = sq(max(1.0 - r * r, 0.0));
            h += footprint * (0.76 + 0.25 * t.y + 0.46 * dot(d, vec2<f32>(t.x, t.z) - vec2<f32>(0.5)));
            peak += bell((r - 0.91) * 7.0) * 0.65;
            tilt += footprint * (t.z - 0.5);
            pressure += footprint;
        }
    }
    let fine = fb1(p, 53.0) + 0.34 * pores;
    let soot = ss(0.12, 0.42, fb1(p, 3.0) + 0.31 * fine);
    let c = ink(vec3<f32>(0.69, 0.292, 0.159), vec3<f32>(1.0, 0.666, 0.448), 0.71 + 0.27 * fine + 0.39 * tilt - 0.58 * soot);
    return make_s(c * (vec3<f32>(1.0) + loc * 0.29 + vec3<f32>(0.031 * sand)), 0.65 - 0.39 * h + 0.036 * peak + 0.027 * fine + 0.007 * sand + 0.05 * pores, 0.22 + 0.073 * fine + 0.09 * soot - 0.046 * pressure + 0.03 * sand, 0.994 - 0.14 * soot);
}

fn surf_oxide(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let w = p + 0.086 * drift(p, 3.0);
    let f = fb(w, vec2<f32>(6.0, 4.0)) + 0.49 * fb1(w, 20.0) + 0.21 * fb1(p, 93.0);
    let streak = fb(w, vec2<f32>(87.0, 8.0));
    let ox = ss(-0.14, 0.024, f + 0.1 * streak + 0.21 * pores);
    let scale = fb1(p, 115.0) + 0.21 * sand;
    let azurite = ss(-0.02, 0.39, fb1(w + vec2<f32>(0.711), 6.0) + 0.32 * scale + 0.13 * streak);
    let green = ink(vec3<f32>(0.09, 0.23, 0.203), vec3<f32>(0.415, 0.729, 0.617), 0.26 + 0.44 * f + 0.46 * azurite + 0.25 * scale);
    let cu = ink(vec3<f32>(0.274, 0.109, 0.068), vec3<f32>(0.937, 0.552, 0.336), ss(-0.32, 0.08, -f - 0.39 + scale * 0.15));
    let c = ink(cu, green, ox) * (vec3<f32>(1.0) + loc * 0.36 + vec3<f32>(0.13 * streak + 0.058 * sand));
    return make_s(c, 0.37 + 0.17 * ox + 0.08 * f + 0.036 * scale + 0.011 * sand + 0.048 * pores, 0.28 + 0.45 * ox + 0.1 * scale + 0.09 * streak, 1.0 - 0.99 * ox);
}

fn surf_tile(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let u = p + 0.006 * drift(p, 7.0) + 0.0016 * drift(p, 54.0);
    let g = u * 6.0;
    let d = fract(g) - vec2<f32>(0.5);
    let t = hash32(fmod2(floor(g), vec2<f32>(6.0)));
    let e = -rect_dist(d, vec2<f32>(0.484), 0.052);
    let face = ss(-0.004, 0.011, e);
    let bezel = ss(-0.013, 0.064, e);
    let pool = fb1(p, 18.0) + 0.27 * pn1(p, 213.0);
    let angle = dot(d, t.xy - vec2<f32>(0.5));
    var body = ink(vec3<f32>(0.02, 0.132, 0.174), vec3<f32>(0.124, 0.588, 0.593), 0.055 + 0.58 * t.z + 0.17 * pool + 0.06 * pores);
    body *= 1.0 - 0.21 * bell((e - 0.036) * 19.0);
    let cement = vec3<f32>(0.507, 0.502, 0.433) * (0.86 + 0.31 * pool + 0.28 * sand);
    let h = mix(0.14 + 0.061 * sand, 0.642 + angle * 0.24 + 0.032 * pool + 0.012 * pores, bezel);
    return make_s(mix(cement, body * (vec3<f32>(1.0) + loc * 0.23 + vec3<f32>(0.02 * sand)), face), h, mix(0.83, 0.145 + 0.105 * pool + 0.056 * t.y, face), 0.0);
}

fn surf_plaster(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let v = p + 0.034 * drift(p, 4.0);
    let lime = fb1(v, 4.0) + 0.39 * fb1(v, 16.0);
    let trowel = fb(v, vec2<f32>(6.0, 17.0));
    let sandgrains = fb1(p, 64.0) + 0.23 * sand;
    let pit = ss(0.39, 0.62, sandgrains - 0.13 * trowel + 0.32 * pores);
    let lip = bell(trowel * 14.0) * 0.54 + ss(0.02, 0.10, trowel) * 0.33;
    let h = 0.44 + 0.16 * lime + 0.058 * lip + 0.11 * sandgrains - 0.14 * pit + 0.074 * pores;
    let c = ink(vec3<f32>(0.48, 0.208, 0.118), vec3<f32>(0.91, 0.589, 0.386), 0.38 + lime * 0.48 + lip * 0.09);
    return make_s(c * (vec3<f32>(1.0) + loc * 0.63 + vec3<f32>(0.135 * sandgrains - 0.29 * pit)), h, 0.7 - 0.11 * lip + 0.09 * sandgrains + 0.056 * lime, 0.0);
}

fn surf_cedar(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let t = p.x * 9.0 + 0.013 * fb(p, vec2<f32>(27.0, 3.0));
    let board = hash11(fmod1(floor(t), 9.0));
    let joint = min(fract(t), 1.0 - fract(t));
    let width = ss(0.019, 0.07, joint);
    let q = p + vec2<f32>(0.006 * fb(p, vec2<f32>(9.0, 3.0)) + 0.001 * fb1(p, 25.0), 0.0);
    let fibre = fb(q, vec2<f32>(109.0, 8.0)) + 0.24 * pn(q, vec2<f32>(220.0, 21.0));
    let charred = ss(0.25, 0.62, fibre + 0.19 * fb1(q, 7.0));
    let shine = ss(0.17, 0.4, fb(q, vec2<f32>(45.0, 3.0)));
    var c = ink(vec3<f32>(0.049, 0.042, 0.035), vec3<f32>(0.288, 0.245, 0.217), 0.14 + 0.24 * board + 0.38 * fibre + 0.15 * shine);
    c *= mix(0.21, 1.0, ss(0.01, 0.058, joint)) * (1.0 - 0.38 * charred);
    return make_s(c * (vec3<f32>(1.0) + 0.28 * loc), 0.12 + 0.51 * width + 0.081 * fibre - 0.11 * charred + 0.016 * sand + 0.036 * pores, 0.45 + 0.235 * charred + 0.15 * fibre - 0.14 * shine, 0.0);
}

fn surf_brass(p: vec2<f32>, loc: vec3<f32>, sand: f32) -> Surface {
    let brush = pn(p, vec2<f32>(4.0, 360.0)) + 0.5 * pn(p, vec2<f32>(34.0, 480.0));
    let wear = fb1(p, 6.0) + 0.43 * fb1(p, 52.0);
    let thin = ss(0.56, 0.77, pn(p, vec2<f32>(11.0, 260.0)));
    let c = ink(vec3<f32>(0.715, 0.422, 0.157), vec3<f32>(1.0, 0.828, 0.435), 0.72 + 0.35 * wear + 0.13 * brush);
    return make_s(c * (vec3<f32>(1.0) + 0.051 * loc + vec3<f32>(0.025 * sand)), 0.5 + 0.099 * brush + 0.042 * sand - 0.18 * thin + 0.032 * wear, 0.26 + 0.104 * brush + 0.165 * wear + 0.17 * thin, 0.986);
}

fn surf_celadon(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let q = p + 0.0032 * drift(p, 31.0) + 0.019 * drift(p, 6.0);
    let a = vor1(q, 14.0, 1.0);
    let b = vor1(q + 0.0012 * drift(p, 51.0), 26.0, 0.98);
    let threads = 1.0 - ss(0.012, 0.036, a.edge);
    let fine = (1.0 - ss(0.002, 0.028, b.edge)) * (0.34 + 0.53 * ss(-0.01, 0.34, fb1(p, 6.0)));
    let cobweb = max(threads, fine);
    let mood = fb1(p, 5.0);
    let freckles = ss(0.45, 0.71, pn1(p, 143.0) + 0.35 * pn1(p, 80.0));
    var c = ink(vec3<f32>(0.128, 0.228, 0.166), vec3<f32>(0.482, 0.626, 0.457), 0.275 + 0.097 * a.seed + 0.36 * mood + 0.09 * fb1(p, 48.0));
    c = mix(c, vec3<f32>(0.108, 0.125, 0.074), cobweb * 0.71 + freckles * 0.23);
    return make_s(c * (vec3<f32>(1.0) + 0.28 * loc), 0.5 + 0.15 * mood + 0.011 * pn1(p, 180.0) - 0.062 * cobweb + 0.008 * pores, 0.135 + 0.049 * mood + 0.055 * cobweb + 0.016 * sand, 0.0);
}

fn surf_glass(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let flow = vec2<f32>(p.x + 0.00028 * pn(p, vec2<f32>(8.0, 4.0)), p.y);
    let t = fract(flow.x * 24.0) * 2.0 - 1.0;
    let lens = sqrt(max(0.0, 1.0 - 0.996 * t * t));
    let arc = mix(lens, 0.086 + 2.72 * (1.0 - abs(t)), ss(0.92, 1.0, abs(t)));
    let stria = fb(flow, vec2<f32>(110.0, 4.0));
    let c = vec3<f32>(0.965, 0.915, 0.828) * (vec3<f32>(1.0) + 0.031 * loc + vec3<f32>(0.014 * stria));
    return Surface(c, 0.158 + 0.67 * arc + 0.017 * stria + 0.004 * pores, 0.075 + 0.037 * stria + 0.008 * sand + 0.024 * pores, 0.0, vec3<f32>(0.0), 1.0);
}

fn surf_walnut(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    var d = fract(p - vec2<f32>(0.343, 0.68) + vec2<f32>(0.5)) - vec2<f32>(0.5);
    var e = fract(p - vec2<f32>(0.81, 0.18) + vec2<f32>(0.5)) - vec2<f32>(0.5);
    d *= vec2<f32>(5.0, 9.0);
    e *= vec2<f32>(7.0, 12.0);
    let bed = gauss(d) + gauss(e);
    let curl = pn(p, vec2<f32>(2.0, 3.0));
    var q = p;
    q.y += 0.029 * curl + 0.006 * pn(p, vec2<f32>(2.0, 11.0)) + 0.11 * d.y * gauss(d) + 0.068 * e.y * gauss(e);
    let fibre = fb(q, vec2<f32>(6.0, 105.0));
    let ring = q.y * 23.0 + pn(q, vec2<f32>(2.0, 12.0)) * 0.79 + 0.18 * fb(q, vec2<f32>(6.0, 40.0)) + 0.35 * bed;
    let spring = 0.5 + 0.5 * cos(TAU * ring);
    let late = pow(spring, 4.0);
    let annual = fb(q, vec2<f32>(3.0, 29.0));
    let vessels = ss(0.32, 0.75, pn(q, vec2<f32>(31.0, 240.0)) + 0.44 * pn(q, vec2<f32>(5.0, 130.0)));
    let black = gauss(d * 3.4) + gauss(e * 4.0);
    var c = ink(vec3<f32>(0.182, 0.072, 0.035), vec3<f32>(0.663, 0.348, 0.164), 0.425 + 0.39 * annual + 0.17 * fibre + 0.08 * spring - 0.21 * late - 0.24 * bed + 0.08 * curl);
    c *= 1.0 - 0.25 * vessels - 0.63 * black;
    return make_s(c * (vec3<f32>(1.0) + 0.31 * loc + vec3<f32>(0.035 * sand)), 0.53 + 0.083 * fibre + 0.041 * annual - 0.17 * vessels - 0.074 * late - 0.17 * black + 0.022 * pores, 0.328 + 0.064 * fibre + 0.19 * vessels + 0.038 * late + 0.031 * sand, 0.0);
}

fn surf_basket(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let q = p + 0.0016 * drift(p, 8.0);
    let n = vec2<f32>(18.0, 26.0);
    let u = q * n;
    let x = fract(u) - vec2<f32>(0.5);
    let id = fmod2(floor(u), n);
    let arc = cos(PI * (u - vec2<f32>(0.5)));
    let w = arc.x * arc.y;
    let stake = (1.0 - ss(0.301, 0.403, abs(x.x))) * (0.8 + 0.20 * cos(x.x * TAU));
    let strip = (1.0 - ss(0.41, 0.478, abs(x.y))) * (0.89 + 0.11 * cos(x.y * TAU));
    let a = stake * (0.54 + 0.28 * w);
    let b = strip * (0.56 - 0.28 * w);
    let f = vec2<f32>(pn(q, vec2<f32>(220.0, 11.0)), pn(q, vec2<f32>(13.0, 240.0)));
    let t = ss(-0.048, 0.048, b - a);
    let reed = mix(f.x, f.y, t);
    let tone = mix(hash11(id.x + 31.0), hash11(id.y + 23.0), t);
    let h = max(a, b);
    let c = ink(vec3<f32>(0.24, 0.105, 0.044), vec3<f32>(0.847, 0.578, 0.291), 0.19 + 0.35 * tone + 0.18 * reed + 0.15 * t + 0.107 * fb1(p, 7.0));
    return make_s(c * (0.45 + 0.55 * ss(0.06, 0.54, h)) * (vec3<f32>(1.0) + loc * 0.22 + vec3<f32>(0.052 * sand)), 0.05 + h + 0.022 * reed + 0.008 * sand + 0.014 * pores, 0.477 + 0.12 * reed + 0.06 * pores + 0.084 * sand, 0.0);
}

fn surf_linen(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let q = p + 0.0014 * drift(p, 38.0) + 0.001 * drift(p, 10.0);
    let coord = q * 64.0;
    let uv = fract(coord) - vec2<f32>(0.5);
    let wave = cos(PI * (coord - vec2<f32>(0.5)));
    let slub = vec2<f32>(pn(q, vec2<f32>(98.0, 9.0)), pn(q, vec2<f32>(9.0, 82.0)));
    let width = abs(uv) * (vec2<f32>(0.97) + 0.173 * slub);
    let yarn = sqrt(max(vec2<f32>(0.0), vec2<f32>(1.0) - width * width * 4.46));
    let twist = wave.x * wave.y;
    let h = yarn * (vec2<f32>(0.50) + 0.25 * vec2<f32>(twist, -twist));
    let t = ss(-0.07, 0.07, h.y - h.x);
    let top = max(h.x, h.y);
    let fibre = mix(cos(TAU * (q.x * 220.0 + q.y * 90.0)), cos(TAU * (q.y * 220.0 - q.x * 96.0)), t);
    let b = mix(slub.x, slub.y, t);
    let fuzz = 0.31 * pn1(p, 280.0) + 0.62 * sand;
    let c = ink(vec3<f32>(0.46, 0.325, 0.232), vec3<f32>(0.96, 0.879, 0.718), 0.405 + 0.19 * t + 0.26 * b + 0.23 * fuzz + 0.11 * fb1(p, 5.0));
    return make_s(c * (0.63 + 0.37 * ss(0.06, 0.53, top)) * (vec3<f32>(1.0) + 0.21 * loc), 0.085 + top + 0.037 * fibre + 0.092 * fuzz + 0.035 * b + 0.029 * pores, 0.779 + 0.09 * fuzz + 0.071 * b, 0.0);
}

fn surf_terry(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let q = p + 0.0017 * drift(p, 12.0) + 0.0007 * drift(p, 86.0);
    var pile = 0.0;
    var fleck = 0.0;
    for (var j = 0; j < 2; j = j + 1) {
        let v = q + vec2<f32>(0.347, 0.876) * f32(j);
        let a = vor(v, vec2<f32>(72.0, 62.0), 0.72);
        let angle = a.seed * TAU + pn1(p, 6.0) * 0.85;
        let d = rot2(angle) * a.offset;
        let w = length(d * vec2<f32>(1.4, 0.82));
        var yarn = bell((w - 0.325) * 7.6) * (0.87 + 0.16 * a.seed);
        yarn *= 1.0 - ss(0.395, 0.636, a.r);
        if (yarn > pile) { fleck = a.seed - 0.5; }
        pile = max(pile, yarn);
    }
    let b = fb1(p, 13.0) + 0.43 * fb1(p, 51.0);
    let fibre = 0.46 * pn1(p, 240.0) + 0.54 * sand;
    let h = 0.268 + 0.414 * pile + 0.167 * b + 0.106 * fibre + 0.029 * pores;
    let c = vec3<f32>(0.935, 0.878, 0.794) * (vec3<f32>(0.83 + 0.144 * pile + 0.054 * fleck + 0.063 * b + 0.064 * fibre) + 0.19 * loc);
    return make_s(c, h, 0.82 + 0.092 * fibre - 0.105 * pile, 0.0);
}

fn surf_basalt(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let q = vec2<f32>(p.x, p.y - p.x) + 0.069 * drift(p, 4.0) + 0.009 * drift(p, 23.0);
    let field = fb(q, vec2<f32>(4.0, 7.0));
    let fold = abs(fb(q, vec2<f32>(4.0, 17.0)));
    let bed = 1.0 - abs(pn(q, vec2<f32>(3.0, 10.0)) + 0.35 * pn(q, vec2<f32>(12.0, 26.0)));
    let g = vor(q, vec2<f32>(5.0, 8.0), 0.97);
    let a = vor(q + 0.012 * drift(q, 14.0), vec2<f32>(13.0, 26.0), 1.0);
    let ridge = pow(max(0.0, g.edge), 0.51);
    let fault = ss(0.004, 0.093, g.edge);
    let r = fb(q, vec2<f32>(31.0, 78.0)) + 0.34 * fb1(p, 150.0);
    let vein = 1.0 - ss(0.0, 0.023, a.edge + 0.018 * r);
    let flake = ss(0.27, 0.35, r + 0.2 * pores);
    let h = 0.19 + 0.22 * field + 0.18 * bed + 0.11 * ridge + 0.166 * fault + 0.111 * g.seed * fault + 0.069 * r - 0.13 * fold - 0.061 * vein + 0.033 * pores + 0.008 * sand;
    var c = ink(vec3<f32>(0.113, 0.105, 0.093), vec3<f32>(0.428, 0.388, 0.308), 0.28 + 0.37 * field + 0.29 * g.seed + 0.32 * r - 0.23 * fold);
    c *= 0.56 + 0.44 * fault;
    c = mix(c, vec3<f32>(0.146, 0.158, 0.166), 0.34 * ss(0.06, 0.38, fb1(p, 3.0)) + 0.29 * vein);
    return make_s(c * (vec3<f32>(1.0 + 0.17 * flake + 0.095 * sand) + 0.31 * loc), h, 0.676 + 0.156 * r + 0.057 * vein + 0.089 * sand - 0.087 * bed, 0.0);
}

fn surf_wetrock(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    var q = p + 0.049 * drift(p, 4.0);
    q.y += 0.084 * sin(TAU * p.x);
    let g = vor(q, vec2<f32>(6.0, 10.0), 1.0);
    let grit0 = fb(q, vec2<f32>(12.0, 26.0));
    let wear = fb(q, vec2<f32>(4.0, 7.0));
    let edge = ss(0.0, 0.21, g.edge);
    let shelf = pow(edge, 0.74) * (0.52 + 0.44 * g.seed);
    let granular = fb1(p, 69.0) + 0.32 * fb1(p, 200.0);
    let wet = ss(-0.184, 0.08, 0.44 * edge - 0.38 + wear * 0.73 + 0.46 * grit0);
    let h = 0.283 + 0.342 * shelf + 0.193 * wear + 0.115 * grit0 + 0.051 * granular + 0.009 * sand + 0.04 * pores;
    var c = ink(vec3<f32>(0.075, 0.07, 0.062), vec3<f32>(0.327, 0.314, 0.286), 0.225 + 0.15 * edge + 0.19 * g.seed + 0.365 * grit0 + 0.31 * granular);
    c *= 0.817 + 0.183 * edge - 0.28 * wet;
    return make_s(c * (vec3<f32>(1.0 + 0.108 * sand) + 0.43 * loc), h, mix(0.515, 0.114, wet) + 0.112 * granular + 0.024 * sand, 0.0);
}

fn surf_moss(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let q = p + 0.027 * drift(p, 6.0);
    let c = vor1(q, 9.0, 1.0);
    let mound = 1.0 - ss(0.16, 0.73, c.r);
    let f = fb1(q, 6.0) + 0.41 * fb1(q, 23.0);
    let bed = ss(-0.255, 0.205, 0.77 * f + 0.54 * mound - 0.16);
    let flecks = fb1(p, 94.0);
    var tips = 0.0;
    for (var i = 0; i < 3; i = i + 1) {
        let bud = vor1(p + vec2<f32>(0.169, 0.387) * f32(i), 96.0, 0.96);
        let t = bud.seed * TAU;
        let v = rot2(t) * bud.offset;
        let b = gauss(v * vec2<f32>(6.8, 2.4)) * (0.69 + 0.47 * bud.seed);
        tips = max(tips, b);
    }
    let fresh = ss(-0.09, 0.491, f + 0.52 * flecks + 0.23 * tips);
    let under = ink(vec3<f32>(0.08, 0.074, 0.035), vec3<f32>(0.326, 0.342, 0.097), 0.21 + 0.75 * flecks + 0.36 * tips);
    let growth = ink(vec3<f32>(0.157, 0.229, 0.045), vec3<f32>(0.622, 0.698, 0.175), 0.115 + 0.48 * fresh + 0.22 * flecks + 0.29 * tips);
    let pigment = ink(under, growth, bed);
    return make_s(pigment * (vec3<f32>(0.88 + 0.153 * sand + 0.15 * tips) + 0.38 * loc), 0.165 + 0.34 * bed + 0.127 * mound + 0.123 * f + 0.109 * flecks + 0.096 * tips + 0.017 * sand + 0.033 * pores, 0.723 + 0.14 * flecks - 0.17 * tips + 0.092 * sand, 0.0);
}

fn surf_leaf(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let x = p.x - 0.5 + 0.019 * sin(TAU * p.y) + 0.004 * pn1(p, 4.0);
    let a = abs(fract(x + 0.5) - 0.5);
    let rib = bell(a * 92.0);
    let f = fb1(p, 6.0);
    let y = p.y + 0.023 * f - 0.81 * a + 0.61 * a * a + 0.003 * fb1(p, 46.0);
    let stripes = y * 9.0 + 0.21 * sin(x * TAU);
    let mid = sin(stripes * PI);
    let crown = bell(mid * 7.5) * (1.0 - ss(0.31, 0.5, a));
    let wrinkle = abs(mid) * 0.97;
    let u = vec2<f32>(p.x, y);
    let fine = bell(sin(PI * 6.0 * stripes + 0.59 * pn1(u, 22.0)) * 3.0);
    let web = 1.0 - ss(0.0, 0.075, vor1(p + 0.002 * drift(p, 29.0), 78.0, 0.96).edge);
    let grain = fb(u, vec2<f32>(47.0, 112.0));
    let tone = 0.188 + 0.36 * f + 0.195 * grain + 0.16 * ss(0.49, 0.72, wrinkle) + 0.129 * fine + 0.065 * web;
    var c = ink(vec3<f32>(0.04, 0.154, 0.076), vec3<f32>(0.264, 0.473, 0.126), tone);
    c = ink(c, vec3<f32>(0.718, 0.793, 0.321), 0.57 * rib + 0.26 * crown * (1.0 - rib));
    let h = 0.316 + 0.29 * rib + 0.127 * crown + 0.111 * wrinkle + 0.089 * f + 0.026 * grain + 0.019 * web + 0.024 * fine + 0.024 * pores;
    return make_s(c * (vec3<f32>(1.0 + 0.048 * sand) + 0.284 * loc), h, 0.295 + 0.11 * grain + 0.044 * web + 0.041 * sand + 0.08 * rib, 0.0);
}

fn surf_fern(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let f = fb1(p, 16.0);
    var h = 0.14 + 0.052 * f;
    var c = ink(vec3<f32>(0.033, 0.074, 0.034), vec3<f32>(0.176, 0.243, 0.071), 0.21 + 0.53 * f);
    for (var k = 0; k < 4; k = k + 1) {
        let band = f32(k);
        let n = vec2<f32>(3.0 + fmod1(band, 2.0));
        let u = p * n + vec2<f32>(0.361, 0.569) * band;
        for (var j = -1; j <= 1; j = j + 1) {
            for (var i = -1; i <= 1; i = i + 1) {
                let o = vec2<f32>(f32(i), f32(j));
                let s = hash32(fmod2(floor(u) + o, n) + vec2<f32>(band * 11.0));
                var v = fract(u) - o - vec2<f32>(0.5) - (s.xy - vec2<f32>(0.5)) * 0.886;
                v = rot2(TAU * s.z) * v;
                let y = v.y / (0.522 + 0.25 * s.x);
                if (abs(y) > 1.0) { continue; }
                let x0 = v.x - 0.071 * sin(y * 3.0 + s.y * 4.0);
                let x = abs(x0);
                let w = (0.143 + 0.138 * s.z) * pow(max(0.001, 1.0 - y * y), 0.47) * (0.945 - 0.28 * y);
                if (x > w + 0.015) { continue; }
                let span = x / max(0.01, w);
                let b = (y + 1.0 - x * 0.689 - 0.094 * span * span) * (9.0 + floor(3.0 * s.y)) + 0.213 * sign(x0);
                let phase = abs(fract(b + 0.5) - 0.5);
                let r = phase / max(0.031, 0.411 * sqrt(max(0.001, 1.0 - span * span)) * (0.82 + 0.14 * sin(span * 12.0 + 3.0)));
                let leaflet = (1.0 - ss(0.87, 1.1, r)) * (1.0 - ss(0.89, 1.0, span));
                let stem = 1.0 - ss(0.004, 0.009, x * (1.0 + 0.53 * y));
                let coverage = max(stem, leaflet) * (1.0 - ss(0.95, 1.0, abs(y)));
                let rib = bell(phase * 23.0);
                let blade = ink(vec3<f32>(0.054, 0.145, 0.041), vec3<f32>(0.507, 0.657, 0.16), 0.042 + 0.17 * band / 3.0 + 0.20 * s.z + 0.22 * y + 0.13 * span + 0.12 * rib + 0.34 * stem + 0.11 * f);
                c = mix(c, blade * (1.0 - 0.22 * min(1.0, r)), coverage);
                h = mix(h, 0.305 + 0.145 * band + 0.083 * stem + 0.061 * rib - 0.086 * min(1.0, r) + 0.051 * y, coverage);
            }
        }
    }
    return make_s(c * (vec3<f32>(1.0 + 0.049 * sand) + 0.29 * loc), h + 0.013 * f + 0.013 * pores, 0.476 + 0.065 * f + 0.081 * sand, 0.0);
}

fn surf_cast(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let f = fb(p, vec2<f32>(5.0, 4.0)) + 0.34 * fb1(p, 61.0);
    let grit0 = pn1(p, 260.0) * 0.46 + fb1(p, 117.0);
    let formwork = pn(p, vec2<f32>(49.0, 2.0)) + 0.47 * pn(p, vec2<f32>(115.0, 7.0));
    let g = vor1(p + 0.001 * drift(p, 70.0), 33.0, 0.9);
    var hole = (1.0 - ss(0.061, 0.145, g.r / (0.418 + g.seed * 0.917))) * ss(0.58, 0.73, g.seed);
    let a = vor1(p, 89.0, 1.0);
    hole = max(hole, 0.58 * (1.0 - ss(0.04, 0.189, a.r)) * ss(0.48, 0.8, a.seed));
    let aggregate = ss(0.34, 0.62, grit0);
    let h = 0.511 + 0.07 * f + 0.046 * grit0 - 0.337 * hole + 0.013 * formwork + 0.021 * sand + 0.061 * pores;
    var c = ink(vec3<f32>(0.448, 0.422, 0.368), vec3<f32>(0.807, 0.784, 0.708), 0.46 + 0.39 * f + 0.243 * grit0 + 0.072 * formwork);
    c *= 1.0 - 0.391 * hole - 0.148 * aggregate;
    return make_s(c * (vec3<f32>(1.0 + 0.065 * sand) + 0.34 * loc), h, 0.59 + 0.092 * f + 0.18 * hole + 0.117 * grit0 + 0.091 * sand, 0.0);
}

fn surf_slate(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let q = p + 0.016 * drift(p, 6.0) + 0.005 * drift(p, 26.0) + 0.0015 * drift(p, 83.0);
    let g = vor(q, vec2<f32>(3.0, 4.0), 0.84);
    let variation = fb1(p, 44.0) + 0.38 * fb1(p, 132.0);
    let edge = g.edge + 0.006 * variation;
    let stone = ss(0.006, 0.027, edge);
    let flank = ss(0.011, 0.067, edge);
    let cleave = fb(q, vec2<f32>(6.0, 14.0));
    let layer = 0.43 + 0.17 * g.seed + 0.076 * cleave + 0.044 * variation + 0.027 * pores + 0.046 * dot(g.offset, g.offset.yx);
    let h = mix(0.186 + 0.082 * variation + 0.024 * sand, layer - 0.093 * (1.0 - flank), stone);
    let water = ss(0.07, 0.19, fb1(p, 4.0) - 0.59 * cleave - 0.172 * g.seed + 0.163) * stone;
    let joint = vec3<f32>(0.527, 0.471, 0.368) * (1.0 + 0.487 * variation);
    var c = ink(vec3<f32>(0.136, 0.128, 0.119), vec3<f32>(0.348, 0.345, 0.323), 0.32 + 0.41 * g.seed + 0.35 * cleave + 0.22 * variation);
    c = mix(joint, c * (0.96 - 0.25 * water), stone);
    return make_s(c * (vec3<f32>(1.0 + 0.065 * sand) + 0.29 * loc), mix(h, 0.508, 0.21 * water), mix(0.58, 0.103, water) + 0.074 * variation + 0.034 * sand, 0.0);
}

fn terrazzo_chip_col(t: f32) -> vec3<f32> {
    if (t < 0.19) { return vec3<f32>(0.194, 0.159, 0.125); }
    if (t < 0.35) { return vec3<f32>(0.462, 0.274, 0.158); }
    if (t < 0.54) { return vec3<f32>(0.887, 0.824, 0.687); }
    if (t < 0.74) { return vec3<f32>(0.604, 0.516, 0.407); }
    if (t < 0.84) { return vec3<f32>(0.756, 0.452, 0.191); }
    return vec3<f32>(0.977, 0.935, 0.878);
}

fn surf_terrazzo(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let b = fb1(p, 6.0);
    let fleck = fb1(p, 137.0);
    var c = ink(vec3<f32>(0.478, 0.333, 0.224), vec3<f32>(0.837, 0.707, 0.537), 0.56 + 0.24 * b + 0.178 * fleck + 0.123 * pores);
    var hard = 0.0;
    for (var i = 0; i < 3; i = i + 1) {
        let k = f32(i);
        let q = p + 0.0016 * drift(p, 48.0) + 0.00031 * drift(p, 143.0);
        var per = 19.0;
        if (i == 0) { per = 96.0; } else if (i == 1) { per = 47.0; }
        let chip = vor1(q + vec2<f32>(0.158 * k), per, 1.0);
        let size = hash11(chip.seed * 213.41);
        let outline = mix(chip.edge, 0.57 - chip.r, 0.29);
        let threshold = mix(0.39, 0.04, size);
        var t = ss(threshold - 0.031, threshold + 0.047, outline);
        t *= ss(0.09 + 0.187 * k, 0.18 + 0.187 * k, hash11(chip.seed * 317.21));
        t *= ss(0.018, 0.079, chip.edge);
        let fragment = terrazzo_chip_col(chip.seed) * (1.0 + 0.105 * fleck + 0.087 * (size - 0.5));
        c = mix(c, fragment, t * (0.75 + 0.107 * k));
        hard = max(hard, t);
    }
    return make_s(c * (vec3<f32>(1.0 + 0.047 * sand) + 0.19 * loc), 0.468 + 0.038 * b + 0.039 * fleck + 0.067 * hard + 0.017 * sand + 0.027 * pores, 0.393 + 0.078 * fleck + 0.033 * sand - 0.143 * hard, 0.0);
}

fn surf_pebbles(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let q = p + 0.021 * drift(p, 4.0);
    let g = vor(q, vec2<f32>(7.0, 10.0), 0.91);
    let fine = fb1(q, 46.0) + 0.33 * fb1(p, 134.0);
    let radius = length(g.offset);
    let border_r = g.edge - 0.012 + 0.011 * fine;
    let stone = ss(0.001, 0.052, border_r);
    let convex = sqrt(max(0.001, 1.0 - sq(radius / (radius + max(0.001, border_r) * 0.71))));
    let h = 0.073 + 0.025 * fine + (0.566 + 0.216 * g.seed) * convex * stone + 0.016 * pores;
    let f = fb(q + vec2<f32>(g.seed), vec2<f32>(13.0, 7.0));
    let stripe = bell((f - 0.17) * 36.0) * ss(0.59, 0.78, hash11(g.seed * 51.0));
    var c = ink(vec3<f32>(0.105, 0.1, 0.086), vec3<f32>(0.648, 0.602, 0.526), 0.047 + 0.92 * sq(g.seed) + 0.096 * f + 0.114 * fine);
    c *= mix(vec3<f32>(0.873, 0.916, 0.997), vec3<f32>(1.1, 0.899, 0.766), hash11(g.seed * 78.0));
    c = ink(c, vec3<f32>(0.736, 0.685, 0.548), 0.376 * stripe);
    c = mix(vec3<f32>(0.089, 0.074, 0.051), c, stone);
    return make_s(c * (vec3<f32>(1.0 + 0.027 * sand) + 0.212 * loc), h, mix(0.656, 0.419 - 0.216 * convex, stone) + 0.112 * fine + 0.035 * sand, 0.0);
}

fn surf_steel(p: vec2<f32>, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    let mill = pn(p, vec2<f32>(295.0, 9.0)) + 0.43 * pn(p, vec2<f32>(148.0, 3.0));
    let f = fb1(p, 4.0) + 0.52 * fb1(p, 33.0);
    let chip = ss(0.549, 0.797, pn1(p, 200.0) + 0.105 * sand + 0.38 * f);
    let scrape = ss(0.672, 0.817, pn(p + vec2<f32>(0.0, p.x), vec2<f32>(7.0, 260.0)) + 0.268 * f);
    let hair = ss(0.672, 0.89, pn(p + vec2<f32>(0.011 * sin(TAU * p.y), 0.0), vec2<f32>(300.0, 19.0)) + 0.279 * mill + 0.21 * f);
    let expose = sat(0.818 * chip + 0.62 * hair + 0.417 * scrape);
    var c = ink(vec3<f32>(0.089, 0.079, 0.064), vec3<f32>(0.252, 0.247, 0.233), 0.317 + 0.671 * f + 0.16 * mill);
    c = ink(c, vec3<f32>(0.604, 0.559, 0.499), expose);
    return make_s(c * (vec3<f32>(1.0 + 0.067 * sand) + 0.218 * loc), 0.5 + 0.074 * mill + 0.065 * f + 0.039 * sand - 0.184 * expose + 0.025 * pores, 0.382 + 0.146 * f + 0.106 * mill - 0.156 * expose + 0.053 * sand, 0.772 + 0.204 * expose);
}

fn surf_water(p: vec2<f32>, t: f32, loc: vec3<f32>, pores: f32) -> Surface {
    let shift = vec2<f32>(t * 0.04, -t * 0.06);
    let q = p + shift + 0.054 * drift(p + shift * 0.5, 3.0);
    let swell = pn(q, vec2<f32>(3.0, 8.0));
    let crest = pn(q + 0.021 * drift(p - shift, 6.0), vec2<f32>(8.0, 19.0));
    let ripples = pn(q, vec2<f32>(11.0, 42.0));
    let capillary = pn(p - shift * 1.4, vec2<f32>(24.0, 74.0));
    let roll = sin(TAU * (p.x * 4.0 + p.y * 7.0 + t * 0.18 + 0.234 * pn1(p, 5.0)));
    let h = 0.5 + 0.174 * swell + 0.122 * crest + 0.073 * roll + 0.042 * ripples + 0.016 * capillary;
    let c = vec3<f32>(0.42, 0.84, 0.82) * (vec3<f32>(1.0 + 0.032 * swell) + 0.06 * loc);
    return Surface(c, h, 0.042 + 0.016 * ripples + 0.016 * pores, 0.0, vec3<f32>(0.0), 1.0);
}

// ---- 24..35: Surpassing Optical, Mineral, Organic & VFX Shaders ----

// 24: Proximity Dispersion Crystal (proximity crystal.mp4 + Procedural crystal shader.blend)
fn surf_proximity_crystal(p: vec2<f32>, t: f32) -> Surface {
    let wave = 0.5 + 0.5 * sin(TAU * p.y * 1.0 - t * 1.15 + 0.35 * fb1(p, 4.0));
    let prox = ss(0.28, 0.68, wave + 0.14 * pn1(p, 5.0));
    let c1 = vor1(p + 0.03 * drift(p, 5.0), 9.0, 0.96);
    let c2 = vor1(p + vec2<f32>(0.21, 0.43), 18.0, 0.94);
    let spike = pow(sat(1.0 - c1.r * 1.15), 1.4) * 0.72 + pow(sat(1.0 - c2.r * 1.25), 1.6) * 0.38;
    let facet_edge = 1.0 - ss(0.01, 0.055, c1.edge);
    let crystal_col = ink(vec3<f32>(0.02, 0.24, 0.26), vec3<f32>(0.22, 0.88, 0.78), 0.28 + 0.54 * spike + 0.22 * c1.seed);
    let porcelain = vec3<f32>(0.93, 0.94, 0.95) * (0.96 + 0.04 * fb1(p, 16.0));
    let col = mix(porcelain, crystal_col, prox);
    let h = mix(0.42, 0.14 + 0.84 * sat(spike + 0.16 * facet_edge), prox);
    let rough = mix(0.20, 0.032 + 0.035 * (1.0 - spike), prox);
    let em = vec3<f32>(0.08, 0.88, 0.78) * facet_edge * prox * 0.85 + vec3<f32>(0.55, 1.0, 0.92) * bell((wave - 0.48) * 12.0) * 1.05;
    return Surface(col, h, rough, 0.05 * prox, em, prox);
}

// 25: Hard-Light Crack Crystal (hard light.mp4)
fn surf_hard_light_crack(p: vec2<f32>, t: f32) -> Surface {
    let w = p + 0.04 * drift(p, 4.0);
    let c1 = vor1(w, 7.0, 0.95);
    let c2 = vor1(w + 0.015 * drift(p, 12.0), 15.0, 0.98);
    let pulse = 0.75 + 0.25 * sin(t * 2.6 - p.y * TAU * 2.0 + c1.seed * TAU);
    let crack1 = 1.0 - ss(0.008, 0.048, c1.edge);
    let crack2 = (1.0 - ss(0.004, 0.032, c2.edge)) * 0.65;
    let cracks = sat(max(crack1, crack2));
    let halo = exp(-c1.edge * 14.0) * 0.55;
    let body = ink(vec3<f32>(0.08, 0.04, 0.18), vec3<f32>(0.42, 0.24, 0.78), 0.35 + 0.45 * c1.seed + 0.2 * fb1(p, 12.0));
    let em = (vec3<f32>(0.85, 0.52, 2.4) * cracks * 1.6 + vec3<f32>(1.8, 1.35, 2.8) * pow(crack1, 2.2) + vec3<f32>(0.48, 0.16, 1.2) * halo) * pulse;
    let h = sat(0.55 + 0.22 * (1.0 - c1.r) - 0.32 * crack1 - 0.12 * crack2);
    return Surface(body, h, mix(0.14, 0.04, cracks), 0.18, em, 0.75);
}

// 26: Third-Eye Contour Energy (shield.mp4)
fn surf_contour_energy(p: vec2<f32>, t: f32) -> Surface {
    let q = p + 0.075 * drift(p, 3.0);
    let elev = length(p - vec2<f32>(0.5, 0.5)) * 2.4 + 0.38 * fb1(q, 5.0) + 0.12 * fb1(p, 14.0);
    let phase = fract(elev * 8.0 - t * 0.48);
    let line = bell((phase - 0.5) * 18.0);
    let fine = bell((fract(elev * 24.0 - t * 0.96) - 0.5) * 16.0) * 0.22;
    let wave = 0.5 + 0.5 * sin(elev * 9.0 - t * 2.2);
    let gold = vec3<f32>(2.4, 1.55, 0.28);
    let cyan = vec3<f32>(0.25, 2.1, 2.4);
    let em = mix(gold, cyan, ss(0.55, 0.95, wave)) * (line * 1.55 + fine);
    let base = vec3<f32>(0.055, 0.062, 0.078) * (0.85 + 0.25 * fb1(p, 24.0));
    let h = sat(0.45 + 0.28 * line + 0.14 * fb1(q, 6.0));
    return Surface(base, h, mix(0.32, 0.08, line), 0.72, em, 0.25);
}

// 27: Iridescent Liquid Chrome (Metallic_squares_and_orbs_flowing)
fn surf_iridescent_chrome(p: vec2<f32>, t: f32) -> Surface {
    let g = vec2<f32>(p.x * 12.0, p.y * 4.0);
    let cell = fract(g) - vec2<f32>(0.5);
    let id = hash12(fmod2(floor(g), vec2<f32>(12.0, 4.0)));
    let panel = -rect_dist(cell, vec2<f32>(0.45, 0.44), 0.05);
    let face = ss(0.0, 0.04, panel);
    let seam = 1.0 - ss(0.0, 0.06, abs(panel));
    let brush = pn(p, vec2<f32>(6.0, 240.0)) * 0.6 + pn(p, vec2<f32>(24.0, 120.0)) * 0.4;
    let pulse = ss(0.55, 0.96, sin(TAU * (p.x * 2.0 - t * 0.35) + id * TAU));
    let em = vec3<f32>(2.8, 0.16, 0.24) * seam * (0.35 + 1.45 * pulse);
    let col = mix(vec3<f32>(0.12, 0.05, 0.07), vec3<f32>(0.84, 0.87, 0.93) * (0.9 + 0.12 * brush), face);
    let h = sat(mix(0.24, 0.72 + 0.05 * brush + 0.08 * (id - 0.5), face));
    return Surface(col, h, mix(0.42, 0.09 + 0.07 * abs(brush), face), mix(0.25, 0.99, face), em, 0.85);
}

// 28: Underwater Chromatic Caustics (Underwater Caustics Lite.blend + shader-skills/water)
fn surf_underwater_caustics(p: vec2<f32>, t: f32) -> Surface {
    let s1 = vec2<f32>(t * 0.05, t * 0.035);
    let s2 = vec2<f32>(-t * 0.04, t * 0.055);
    let d_off = vec2<f32>(0.011, 0.007);
    let warp = 0.045 * drift(p + s1 * 0.5, 4.0);
    let cr = pow(sat(1.0 - vor1(p + warp + s1 + d_off, 7.0, 0.95).edge * 2.3), 3.2)
           + pow(sat(1.0 - vor1(p - warp * 0.7 + s2 + d_off, 11.0, 0.92).edge * 2.5), 3.4);
    let cg = pow(sat(1.0 - vor1(p + warp + s1, 7.0, 0.95).edge * 2.3), 3.2)
           + pow(sat(1.0 - vor1(p - warp * 0.7 + s2, 11.0, 0.92).edge * 2.5), 3.4);
    let cb = pow(sat(1.0 - vor1(p + warp + s1 - d_off, 7.0, 0.95).edge * 2.3), 3.2)
           + pow(sat(1.0 - vor1(p - warp * 0.7 + s2 - d_off, 11.0, 0.92).edge * 2.5), 3.4);
    let caust = vec3<f32>(cr, cg, cb);
    let deep = ink(vec3<f32>(0.02, 0.16, 0.28), vec3<f32>(0.09, 0.54, 0.66), 0.4 + 0.4 * fb1(p + s1, 6.0));
    let em = caust * vec3<f32>(0.75, 1.35, 1.65);
    let h = sat(0.45 + 0.25 * fb1(p + s1, 6.0) + 0.18 * cg);
    return Surface(deep + caust * 0.35, h, 0.05 + 0.04 * (1.0 - sat(cg)), 0.0, em, 1.0);
}

// 29: Organic Subsurface Flesh (Procedural flesh material cycles.blend)
fn surf_organic_flesh(p: vec2<f32>, sand: f32) -> Surface {
    let w = p + 0.055 * drift(p, 4.0);
    let pores_c = vor1(p + 0.008 * drift(p, 24.0), 42.0, 0.92);
    let cells = vor1(w, 12.0, 0.95);
    let veins = 1.0 - ss(0.015, 0.075, vor1(w + 0.03 * drift(w, 9.0), 8.0, 0.96).edge);
    let fold = ridged_fb(w, vec2<f32>(5.0, 5.0));
    let mottle = fb1(w, 8.0) + 0.35 * fb1(p, 36.0);
    var col = ink(vec3<f32>(0.42, 0.11, 0.09), vec3<f32>(0.84, 0.46, 0.38), 0.42 + 0.38 * mottle + 0.18 * (1.0 - cells.r));
    col = ink(col, vec3<f32>(0.36, 0.05, 0.11), veins * 0.52);
    col = ink(col, vec3<f32>(0.92, 0.66, 0.58), ss(0.45, 0.85, fold) * 0.28);
    let pore_pit = 1.0 - ss(0.08, 0.28, pores_c.r);
    let h = sat(0.46 + 0.24 * fold + 0.14 * (1.0 - cells.r) - 0.09 * pore_pit + 0.05 * veins + 0.015 * sand);
    let rough = sat(0.24 + 0.20 * pore_pit + 0.12 * mottle - 0.10 * fold);
    return Surface(col, h, rough, 0.0, vec3<f32>(0.0), 0.8);
}

// 30: Abyssal Tentacle Chitin (3DT Tentacle Creature.blend)
fn surf_abyssal_tentacle(p: vec2<f32>, t: f32) -> Surface {
    let w = p + 0.035 * drift(p, 5.0);
    let ribs = 0.5 + 0.5 * sin(TAU * (w.y * 16.0 + 0.3 * sin(TAU * w.x * 3.0)));
    let c = vor1(w, 16.0, 0.88);
    let sucker = bell((c.r - 0.26) * 11.0) * ss(0.45, 0.82, c.seed);
    let pulse = 0.6 + 0.4 * sin(t * 2.2 - p.y * TAU * 2.0 + c.seed * TAU);
    let bio = ss(0.58, 0.92, sucker + (1.0 - ss(0.01, 0.04, c.edge)) * 0.35) * pulse;
    var col = ink(vec3<f32>(0.045, 0.055, 0.105), vec3<f32>(0.18, 0.14, 0.28), 0.3 + 0.5 * ribs + 0.2 * fb1(p, 24.0));
    col = ink(col, vec3<f32>(0.12, 0.72, 0.85), bio * 0.55);
    let em = mix(vec3<f32>(0.12, 1.55, 2.2), vec3<f32>(2.1, 0.24, 1.65), c.seed) * bio;
    let h = sat(0.32 + 0.38 * pow(ribs, 1.4) + 0.26 * sucker);
    return Surface(col, h, mix(0.28, 0.11, ribs), 0.22, em, 0.55);
}

// 31: Bismuth Hopper Crystal (glsl-studies/minerals/13_bismuth_hopper_crystal)
fn surf_bismuth_hopper(p: vec2<f32>) -> Surface {
    let g = p * 5.0;
    let id = fmod2(floor(g), vec2<f32>(5.0));
    let rnd = hash32(id);
    let lv = abs(fract(g) - vec2<f32>(0.5));
    let box_d = max(lv.x, lv.y) * 2.0;
    let steps = 6.0;
    let terrace = floor(box_d * steps) / steps;
    let rim = 1.0 - ss(0.02, 0.11, abs(fract(box_d * steps) - 0.5));
    let sub = max(abs(fract(g * 2.0 + rnd.xy) - vec2<f32>(0.5)).x, abs(fract(g * 2.0 + rnd.xy) - vec2<f32>(0.5)).y) * 2.0;
    let terrace2 = floor(sub * 4.0) / 4.0;
    let h = sat(0.18 + 0.62 * terrace + 0.14 * terrace2 + 0.06 * rim);
    let film_nm = 105.0 + 195.0 * fract(terrace * 1.18 + rnd.z * 0.62 + 0.16 * fb1(p, 8.0));
    let irid = thin_film_oxide(film_nm, 0.80);
    let col = mix(vec3<f32>(0.14, 0.16, 0.22), irid * 1.18, 0.95);
    return Surface(col, h, 0.09 + 0.08 * (1.0 - rim), 0.96, irid * rim * 0.18, fract(film_nm / 320.0));
}

// 32: Labradorite Feldspar (glsl-studies/minerals/14_labradorite)
fn surf_labradorite(p: vec2<f32>) -> Surface {
    let s = rot2(0.52) * p;
    let g = vor(s + 0.03 * drift(p, 5.0), vec2<f32>(6.0, 9.0), 0.92);
    let twin = pn(vec2<f32>(s.y * 1.0, s.x * 0.25), vec2<f32>(48.0, 6.0));
    let plume = fb(s, vec2<f32>(5.0, 8.0));
    let flash_mask = ss(0.12, 0.68, plume + 0.45 * g.seed) * ss(0.015, 0.08, g.edge);
    let nm = 440.0 + 170.0 * sat(0.45 + 0.4 * plume + 0.22 * twin + 0.2 * g.seed);
    let schiller = thin_film_oxide(nm, 0.82) * vec3<f32>(0.75, 1.05, 1.35);
    let base = ink(vec3<f32>(0.055, 0.062, 0.075), vec3<f32>(0.15, 0.17, 0.19), 0.4 + 0.35 * g.seed + 0.2 * twin);
    let col = mix(base, schiller, flash_mask * 0.72);
    let crack = 1.0 - ss(0.005, 0.025, g.edge);
    let h = sat(0.52 + 0.12 * g.seed + 0.08 * twin - 0.18 * crack);
    return Surface(col, h, mix(0.14, 0.48, crack), 0.35 + 0.42 * flash_mask, vec3<f32>(0.0), flash_mask);
}

// 33: Diamond Knurl Titanium (glsl-studies/sculpt/07_knurl)
fn surf_diamond_knurl(p: vec2<f32>, sand: f32) -> Surface {
    let n = 22.0;
    let u = vec2<f32>(p.x + p.y, p.x - p.y) * n;
    let f = abs(fract(u) - vec2<f32>(0.5)) * 2.0;
    let pyramid = min(1.0 - f.x, 1.0 - f.y);
    let flat_top = min(pyramid * 1.35, 0.82);
    let groove = 1.0 - ss(0.0, 0.16, pyramid);
    let micro = pn(p, vec2<f32>(180.0, 180.0));
    let heat_tint = thin_film_oxide(340.0 + 180.0 * flat_top, 0.85);
    var col = ink(vec3<f32>(0.24, 0.26, 0.31), vec3<f32>(0.76, 0.79, 0.84), 0.35 + 0.55 * flat_top + 0.08 * micro);
    col = mix(col, col * (0.75 + 0.45 * heat_tint), 0.35 * (1.0 - groove));
    let h = sat(0.12 + 0.82 * flat_top + 0.02 * micro + 0.01 * sand);
    return Surface(col, h, mix(0.20, 0.52, groove) + 0.04 * abs(micro), mix(0.95, 0.62, groove), vec3<f32>(0.0), flat_top);
}

// 34: Ruled Diffraction Grating (glsl-studies/optics/03_ruled_diffraction_grating)
fn surf_diffraction_grating(p: vec2<f32>, t: f32) -> Surface {
    let rulings = 0.5 + 0.5 * sin(TAU * p.x * 96.0);
    let micro = pn(p, vec2<f32>(240.0, 12.0));
    let order = fract(p.x * 2.0 + p.y * 1.0 - t * 0.12);
    let nm = 395.0 + 295.0 * order;
    let spec = thin_film_oxide(nm, 0.72);
    let col = mix(vec3<f32>(0.18, 0.21, 0.26), vec3<f32>(0.85, 0.89, 0.94), 0.45 + 0.35 * rulings) * 0.55 + spec * 0.65;
    let h = sat(0.35 + 0.45 * rulings + 0.05 * micro);
    return Surface(col, h, 0.065 + 0.03 * rulings, 0.98, vec3<f32>(0.0), order);
}

// 35: Fractured Obsidian Magma (glsl-studies/sculpt/15_fracture)
fn surf_fractured_magma(p: vec2<f32>, t: f32, sand: f32) -> Surface {
    let w = p + 0.048 * drift(p, 5.0);
    let c1 = vor1(w, 6.0, 0.96);
    let c2 = vor1(w + 0.014 * drift(p, 16.0), 16.0, 0.95);
    let pulse = 0.8 + 0.2 * sin(t * 1.9 + c1.seed * TAU + fb1(p, 5.0) * 4.0);
    let crack = 1.0 - ss(0.012, 0.085, c1.edge);
    let crack_core = 1.0 - ss(0.002, 0.034, c1.edge);
    let sub_crack = (1.0 - ss(0.004, 0.032, c2.edge)) * 0.55;
    let conchoidal = 0.5 + 0.5 * sin(c1.r * 28.0 + fb1(w, 12.0) * 4.0);
    let obsidian = ink(vec3<f32>(0.032, 0.034, 0.042), vec3<f32>(0.13, 0.14, 0.17), 0.3 + 0.45 * c1.seed + 0.25 * conchoidal);
    let lava = (vec3<f32>(3.4, 2.1, 0.45) * crack_core + vec3<f32>(2.4, 0.42, 0.05) * crack + vec3<f32>(1.5, 0.22, 0.03) * sub_crack) * pulse;
    let h = sat(0.68 + 0.16 * (1.0 - c1.r) + 0.06 * conchoidal - 0.58 * crack - 0.16 * sub_crack + 0.015 * sand);
    return Surface(obsidian, h, mix(0.13, 0.72, crack), 0.12 * (1.0 - crack), lava, crack);
}

// ---- Catalog surface dispatch (shared by Material Lab bake and exported WGSL) ----

/// Evaluate one of the 36 catalog surfaces by `shader_id` (0..=35).
/// `loc`, `pores` and `sand` are the baked detail inputs; standalone exports pass zero `loc`/`pores`.
fn wanga_catalog_surface(id: u32, p: vec2<f32>, t: f32, loc: vec3<f32>, pores: f32, sand: f32) -> Surface {
    if (id == 0u) { return surf_marble(p, loc, pores, sand); }
    else if (id == 1u) { return surf_hammer(p, loc, pores, sand); }
    else if (id == 2u) { return surf_oxide(p, loc, pores, sand); }
    else if (id == 3u) { return surf_tile(p, loc, pores, sand); }
    else if (id == 4u) { return surf_plaster(p, loc, pores, sand); }
    else if (id == 5u) { return surf_cedar(p, loc, pores, sand); }
    else if (id == 6u) { return surf_brass(p, loc, sand); }
    else if (id == 7u) { return surf_celadon(p, loc, pores, sand); }
    else if (id == 8u) { return surf_glass(p, loc, pores, sand); }
    else if (id == 9u) { return surf_walnut(p, loc, pores, sand); }
    else if (id == 10u) { return surf_basket(p, loc, pores, sand); }
    else if (id == 11u) { return surf_linen(p, loc, pores, sand); }
    else if (id == 12u) { return surf_terry(p, loc, pores, sand); }
    else if (id == 13u) { return surf_basalt(p, loc, pores, sand); }
    else if (id == 14u) { return surf_wetrock(p, loc, pores, sand); }
    else if (id == 15u) { return surf_moss(p, loc, pores, sand); }
    else if (id == 16u) { return surf_leaf(p, loc, pores, sand); }
    else if (id == 17u) { return surf_fern(p, loc, pores, sand); }
    else if (id == 18u) { return surf_cast(p, loc, pores, sand); }
    else if (id == 19u) { return surf_slate(p, loc, pores, sand); }
    else if (id == 20u) { return surf_terrazzo(p, loc, pores, sand); }
    else if (id == 21u) { return surf_pebbles(p, loc, pores, sand); }
    else if (id == 22u) { return surf_steel(p, loc, pores, sand); }
    else if (id == 23u) { return surf_water(p, t, loc, pores); }
    else if (id == 24u) { return surf_proximity_crystal(p, t); }
    else if (id == 25u) { return surf_hard_light_crack(p, t); }
    else if (id == 26u) { return surf_contour_energy(p, t); }
    else if (id == 27u) { return surf_iridescent_chrome(p, t); }
    else if (id == 28u) { return surf_underwater_caustics(p, t); }
    else if (id == 29u) { return surf_organic_flesh(p, sand); }
    else if (id == 30u) { return surf_abyssal_tentacle(p, t); }
    else if (id == 31u) { return surf_bismuth_hopper(p); }
    else if (id == 32u) { return surf_labradorite(p); }
    else if (id == 33u) { return surf_diamond_knurl(p, sand); }
    else if (id == 34u) { return surf_diffraction_grating(p, t); }
    else if (id == 35u) { return surf_fractured_magma(p, t, sand); }
    // Unknown ids fall back to the first catalog surface.
    return surf_marble(p, loc, pores, sand);
}
