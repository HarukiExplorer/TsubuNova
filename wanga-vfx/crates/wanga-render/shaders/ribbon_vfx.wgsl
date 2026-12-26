// Wanga VFX — GPU 3D Ribbon Trails, Spectral Fractal Branching Lightning Beams & Orbital Arcs.
// Driven directly from particle SoA buffers (`pos_age`, `vel_life`, `aux`) with zero CPU rebuild:
// - mode 0 (`RendererKind::Ribbon`): smooth tapering 3D plasma/energy ribbon trailing behind each particle.
// - mode 1 (`RendererKind::Beam`, branch_depth > 0): multi-branch 3D recursive jagged lightning bolts
//   with spectral chromatic iridescence (inspired by snapgram.io_fns6dcp8pmbk.mp4).
// - mode 1 (`RendererKind::Beam`, branch_depth == 0): razor-sharp 3D geometric orbital wireframe arcs
//   & energy rings (inspired by snapgram.io_veic61kdlt5u.mp4 and shield.mp4).

struct RenderUniform {
    view: mat4x4<f32>,
    view_proj: mat4x4<f32>,
    proj: mat4x4<f32>,
    camera_pos: vec4<f32>,   // xyz + time
    params: vec4<f32>,       // alignment, stretch, size_scale, emissive
    params2: vec4<f32>,      // softness, intensity, alpha_mult, segments
    tint: vec4<f32>,
    base_color: vec4<f32>,
    counts: vec4<f32>,       // stop_count, curve_count, mode (0 ribbon, 1 beam), 0
    stops_t: array<vec4<f32>, 8>,
    stops_c: array<vec4<f32>, 8>,
    curve: array<vec4<f32>, 8>,
    viewport: vec4<f32>,
    /// x = fade, y = dispersion, z = mesh_kind, w = branch_depth
    fade: vec4<f32>,
    texture: vec4<f32>,
    render_matrix: mat4x4<f32>,
    transform: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: RenderUniform;
@group(0) @binding(1) var<storage, read> pos_age: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> vel_life: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> aux: array<vec4<f32>>;

struct VsOut {
    @builtin(position) clip: vec4<f32>,
    @location(0) uv: vec2<f32>,    // x = along strip [0..1], y = across [-1..1]
    @location(1) color: vec4<f32>,
    @location(2) pinfo: vec3<f32>, // seed, age_norm, branch_tier (0=trunk, 1=fork, 2=twig)
};

const TAU: f32 = 6.28318530718;

fn eval_gradient(t: f32) -> vec4<f32> {
    let n = min(u32(u.counts.x), 8u);
    if (n == 0u) { return u.base_color; }
    if (t <= u.stops_t[0].x) { return u.stops_c[0]; }
    for (var i = 0u; i + 1u < n; i = i + 1u) {
        let a = u.stops_t[i].x;
        let b = u.stops_t[i + 1u].x;
        if (t >= a && t <= b) {
            let span = b - a;
            if (span <= 1.0e-6) { return u.stops_c[i + 1u]; }
            return mix(u.stops_c[i], u.stops_c[i + 1u], (t - a) / span);
        }
    }
    return u.stops_c[n - 1u];
}

fn eval_curve(t: f32) -> f32 {
    let n = min(u32(u.counts.y), 8u);
    if (n == 0u) { return 1.0; }
    if (t <= u.curve[0].x) { return u.curve[0].y; }
    for (var i = 0u; i + 1u < n; i = i + 1u) {
        let a = u.curve[i].x;
        let b = u.curve[i + 1u].x;
        if (t >= a && t <= b) {
            let span = b - a;
            if (span <= 1.0e-6) { return u.curve[i + 1u].y; }
            return mix(u.curve[i].y, u.curve[i + 1u].y, (t - a) / span);
        }
    }
    return u.curve[n - 1u].y;
}

fn hash11(p_in: f32) -> f32 {
    var p = fract(p_in * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}

fn hash31(p: f32) -> vec3<f32> {
    var p3 = fract(vec3<f32>(p) * vec3<f32>(0.1031, 0.1030, 0.0973));
    p3 += vec3<f32>(dot(p3, p3.yzx + vec3<f32>(33.33)));
    return fract((p3.xxy + p3.yzz) * p3.zyx);
}

fn vnoise1(x: f32) -> f32 {
    let i = floor(x);
    let f = fract(x);
    let u_f = f * f * (3.0 - 2.0 * f);
    return mix(hash11(i), hash11(i + 1.0), u_f) * 2.0 - 1.0;
}

fn bolt_jag(s: f32, seed: f32, tick: f32, amp: f32) -> vec3<f32> {
    let env = sin(clamp(s, 0.0, 1.0) * 3.14159265);
    let p = s * 7.5 + seed * 37.0 + tick * 19.3;
    let p2 = s * 19.0 + seed * 71.0 + tick * 31.7;
    let dx = vnoise1(p) * 0.72 + vnoise1(p2) * 0.28;
    let dy = vnoise1(p + 13.7) * 0.72 + vnoise1(p2 + 29.1) * 0.28;
    let dz = vnoise1(p + 41.3) * 0.72 + vnoise1(p2 + 57.9) * 0.28;
    return vec3<f32>(dx, dy, dz) * (amp * env);
}

fn eval_ribbon_point(s: f32, head: vec3<f32>, vel: vec3<f32>, seed: f32, time: f32, len_scale: f32) -> vec3<f32> {
    // Trace gracefully backward along curved velocity + helical curl wake
    let sp = length(vel);
    let dir = select(vec3<f32>(0.0, 1.0, 0.0), vel / sp, sp > 1e-4);
    let ref_u = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(dir.y) < 0.92);
    let right = normalize(cross(ref_u, dir));
    let up = cross(dir, right);
    let trail_len = (0.55 + sp * 0.42) * len_scale;
    let wave = s * 5.2 - time * 3.4 + seed * TAU;
    let sway = (0.06 + 0.14 * s) * len_scale;
    return head - dir * (s * trail_len) + right * (sin(wave) * sway) + up * (cos(wave * 0.85) * sway);
}

fn eval_beam_point(s: f32, pos: vec3<f32>, vel: vec3<f32>, seed: f32, time: f32, branch_idx: u32, branch_depth: u32, len_scale: f32) -> vec3<f32> {
    if (branch_depth == 0u) {
        // Geometric orbital wireframe arc around origin!
        let r = max(length(pos), 0.55);
        let dir0 = select(vec3<f32>(1.0, 0.0, 0.0), normalize(pos), length(pos) > 1e-4);
        let v_perp = vel - dir0 * dot(vel, dir0);
        let tang = select(normalize(cross(vec3<f32>(0.0, 1.0, 0.0), dir0)), normalize(v_perp), length(v_perp) > 1e-4);
        let arc_span = (1.6 + 3.4 * hash11(seed * 23.1)) * clamp(len_scale * 0.65, 0.5, 1.8);
        let ang = (s - 0.5) * arc_span;
        return (dir0 * cos(ang) + tang * sin(ang)) * r;
    }

    // Multi-branch recursive 3D lightning trunk + secondary forks!
    let tick = floor(time * 16.0 + seed * 9.0);
    let sp = length(vel);
    let axis = select(vec3<f32>(0.0, -1.0, 0.0), vel / sp, sp > 1e-4);
    let length_m = (1.45 + 1.35 * hash11(seed * 17.3)) * len_scale;
    let p_start = pos - axis * (length_m * 0.45);
    let p_end = pos + axis * (length_m * 0.55);
    let base_trunk = mix(p_start, p_end, s) + bolt_jag(s, seed, tick, 0.28 * len_scale);

    if (branch_idx == 0u) {
        return base_trunk;
    }
    // Secondary / tertiary fork branching off a deterministic point on the trunk
    let b_f = f32(branch_idx);
    let anchor_t = clamp(0.14 + 0.72 * hash11(seed * 41.0 + b_f * 7.3 + tick * 0.13), 0.1, 0.88);
    let anchor = mix(p_start, p_end, anchor_t) + bolt_jag(anchor_t, seed, tick, 0.28 * len_scale);
    let rdir = normalize(hash31(seed * 97.0 + b_f * 13.7 + tick * 1.9) * 2.0 - vec3<f32>(1.0));
    let fork_dir = normalize(axis * 0.68 + rdir * 0.85);
    let fork_len = length_m * (0.28 + 0.34 * hash11(seed * 53.0 + b_f * 11.1)) / (1.0 + 0.22 * b_f);
    return anchor + fork_dir * (s * fork_len) + bolt_jag(s, seed + b_f * 0.37, tick + b_f * 3.0, 0.14 * len_scale);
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
        out.pinfo = vec3<f32>(0.0);
        return out;
    }

    let segs = max(u32(round(u.params2.w)), 4u);
    let mode = u32(round(u.counts.z));
    let branch_depth = u32(round(u.fade.w));
    let verts_per_strand = segs * 6u;
    let strand_idx = vid / verts_per_strand;
    let local_vid = vid % verts_per_strand;
    let seg_idx = local_vid / 6u;
    let corner_idx = local_vid % 6u;

    let tn = clamp(pa.w / life, 0.0, 1.0);
    let seed = ax.y;
    let time = u.camera_pos.w;
    let len_scale = max(0.35, 1.0 + u.params.y);

    // Quad corner within segment: (0,-1) (1,-1) (0,1) (0,1) (1,-1) (1,1)
    var seg_u = 0.0;
    var side = -1.0;
    if (corner_idx == 1u) { seg_u = 1.0; side = -1.0; }
    else if (corner_idx == 2u) { seg_u = 0.0; side = 1.0; }
    else if (corner_idx == 3u) { seg_u = 0.0; side = 1.0; }
    else if (corner_idx == 4u) { seg_u = 1.0; side = -1.0; }
    else if (corner_idx == 5u) { seg_u = 1.0; side = 1.0; }

    let s = (f32(seg_idx) + seg_u) / f32(segs);
    let ds = 1.0 / f32(segs);
    let s_prev = max(0.0, s - ds * 0.5);
    let s_next = min(1.0, s + ds * 0.5);

    var p_mid: vec3<f32>;
    var p_prev: vec3<f32>;
    var p_next: vec3<f32>;
    if (mode == 0u) {
        p_mid = eval_ribbon_point(s, pa.xyz, vl.xyz, seed, time, len_scale);
        p_prev = eval_ribbon_point(s_prev, pa.xyz, vl.xyz, seed, time, len_scale);
        p_next = eval_ribbon_point(s_next, pa.xyz, vl.xyz, seed, time, len_scale);
    } else {
        p_mid = eval_beam_point(s, pa.xyz, vl.xyz, seed, time, strand_idx, branch_depth, len_scale);
        p_prev = eval_beam_point(s_prev, pa.xyz, vl.xyz, seed, time, strand_idx, branch_depth, len_scale);
        p_next = eval_beam_point(s_next, pa.xyz, vl.xyz, seed, time, strand_idx, branch_depth, len_scale);
    }

    let w_mid = (u.render_matrix * vec4<f32>(p_mid, 1.0)).xyz;
    let w_prev = (u.render_matrix * vec4<f32>(p_prev, 1.0)).xyz;
    let w_next = (u.render_matrix * vec4<f32>(p_next, 1.0)).xyz;
    let tang_raw = w_next - w_prev;
    let tang = select(vec3<f32>(0.0, 1.0, 0.0), normalize(tang_raw), length(tang_raw) > 1e-5);
    let to_cam = normalize(u.camera_pos.xyz - w_mid);
    let side_raw = cross(tang, to_cam);
    let side_dir = select(vec3<f32>(1.0, 0.0, 0.0), normalize(side_raw), length(side_raw) > 1e-5);

    let base_w = ax.x * u.params.z * eval_curve(tn) * u.transform.x;
    var taper = 1.0;
    if (mode == 0u) {
        // Ribbon tapers smoothly from head to tail
        taper = smoothstep(0.0, 0.08, s) * pow(1.0 - s, 0.72);
    } else if (branch_depth > 0u) {
        // Trunk thicker than secondary forks, tapering cleanly toward tips
        let branch_scale = select(1.0, 0.52 / (1.0 + 0.15 * f32(strand_idx)), strand_idx > 0u);
        taper = branch_scale * (1.0 - 0.65 * s) * smoothstep(0.0, 0.04, s);
    } else {
        // Razor-thin precision orbital arc
        taper = smoothstep(0.0, 0.08, s) * smoothstep(1.0, 0.92, s);
    }

    let wp = w_mid + side_dir * (side * base_w * taper);
    let grad = eval_gradient(select(tn, clamp(tn * 0.4 + s * 0.6, 0.0, 1.0), mode == 0u));
    let hdr = grad.rgb * u.tint.rgb * (u.params.w * u.params2.y);
    let alpha = clamp(grad.a * u.tint.a * u.params2.z * u.fade.x, 0.0, 1.0);

    out.clip = u.view_proj * vec4<f32>(wp, 1.0);
    out.uv = vec2<f32>(s, side);
    out.color = vec4<f32>(hdr, alpha);
    out.pinfo = vec3<f32>(seed, tn, f32(strand_idx));
    return out;
}

// Physical spectral dispersion palette for electric plasma arcs (snapgram.io_fns6dcp8pmbk.mp4)
fn spectral_rainbow(x: f32) -> vec3<f32> {
    return 0.55 + 0.45 * cos(TAU * (vec3<f32>(x) + vec3<f32>(0.0, 0.28, 0.62)));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let across = abs(in.uv.y);
    let along = in.uv.x;
    let mode = u32(round(u.counts.z));
    let branch_depth = u32(round(u.fade.w));
    let disp = u.fade.y;
    let soft = clamp(u.params2.x, 0.0, 1.0);

    var core: f32;
    var halo: f32;
    var rgb = in.color.rgb;

    if (mode == 0u) {
        // Flowing volumetric plasma ribbon with silky streaked filaments
        let t = u.camera_pos.w;
        let streak = 0.68 + 0.32 * sin(along * 22.0 - t * 9.0 + in.pinfo.x * TAU) * cos(in.uv.y * 5.0);
        core = exp(-pow(across / mix(0.22, 0.45, soft), 2.0));
        halo = exp(-pow(across / 0.82, 2.0)) * 0.45;
        let fade_end = smoothstep(0.0, 0.06, along) * pow(1.0 - along, 0.65);
        let intensity = (core + halo) * streak * fade_end;
        if (disp > 0.05) {
            let spec = spectral_rainbow(along * 1.4 + in.uv.y * 0.35 + in.pinfo.x);
            rgb = mix(rgb, rgb * (0.6 + 0.9 * spec), clamp(disp * 0.55, 0.0, 0.85));
        }
        let a = clamp(intensity * in.color.a, 0.0, 1.0);
        if (a <= 0.003) { discard; }
        let peak = max(rgb.r, max(rgb.g, rgb.b));
        return vec4<f32>((rgb + vec3<f32>(core * peak * 0.35)) * a, a);
    }

    if (branch_depth > 0u) {
        // High-voltage spectral fractal lightning bolt: incandescent razor core + chromatic fringe halo
        core = exp(-pow(across / 0.14, 2.0));
        halo = exp(-pow(across / 0.68, 2.0)) * 0.55;
        let spec_phase = along * 3.8 + in.pinfo.x * 5.0 + u.camera_pos.w * 2.2 + in.pinfo.z * 0.4;
        let rainbow = spectral_rainbow(spec_phase);
        let fringe = smoothstep(0.08, 0.55, across) * clamp(disp, 0.0, 1.5);
        rgb = mix(rgb, rainbow * max(max(rgb.r, rgb.g), rgb.b) * 1.25, fringe * 0.82);
        let white_hot = vec3<f32>(2.4, 2.55, 2.8) * core * select(1.0, 0.55, in.pinfo.z > 0.5);
        let a = clamp((core + halo) * in.color.a, 0.0, 1.0);
        if (a <= 0.003) { discard; }
        return vec4<f32>((rgb * halo + white_hot) * a, a);
    }

    // Razor-sharp geometric orbital wireframe arc (snapgram.io_veic61kdlt5u.mp4)
    core = exp(-pow(across / 0.24, 2.0));
    let ticks = 0.72 + 0.28 * smoothstep(0.6, 0.95, cos(along * 64.0));
    let a = clamp(core * ticks * in.color.a, 0.0, 1.0);
    if (a <= 0.003) { discard; }
    return vec4<f32>(rgb * a, a);
}
