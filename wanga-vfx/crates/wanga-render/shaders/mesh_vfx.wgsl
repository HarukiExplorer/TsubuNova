// Wanga VFX — GPU-Instanced 3D Procedural PBR & Optical Mesh Shader (`RendererKind::Mesh`).
// Shades every emitter with Material Lab's baked toroidal PBR maps (Albedo/Rough,
// Height/Metallic/Optical, Tangent Normal/AO, HDR Emissive) and live/custom WGSL surfaces.
// Falls back to a universal metallic/iridescent shader when no material is bound.

struct RenderUniform {
    view: mat4x4<f32>,
    view_proj: mat4x4<f32>,
    proj: mat4x4<f32>,
    camera_pos: vec4<f32>,   // xyz + time
    params: vec4<f32>,       // alignment, stretch, size_scale, emissive
    params2: vec4<f32>,      // softness, intensity, alpha_mult, material_shader_id
    tint: vec4<f32>,
    base_color: vec4<f32>,
    counts: vec4<f32>,       // stop_count, curve_count, 0, 0
    stops_t: array<vec4<f32>, 8>,
    stops_c: array<vec4<f32>, 8>,
    curve: array<vec4<f32>, 8>,
    viewport: vec4<f32>,
    /// x = fade, y = dispersion/iridescence, z = mesh_kind, w = branch_depth/style
    fade: vec4<f32>,
    texture: vec4<f32>,
    render_matrix: mat4x4<f32>,
    transform: vec4<f32>,
};

struct MeshMaterialUniform {
    /// x = has_baked_maps, y = relief_disp, z = normal_strength, w = clearcoat
    p0: vec4<f32>,
    /// x = clearcoat_rough, y = sheen, z = iridescence, w = film_thickness_nm
    p1: vec4<f32>,
    /// x = transmission, y = ior, z = dispersion, w = sss
    p2: vec4<f32>,
    /// rgb = sss_color, w = emissive_gain (already baked into emissive_tex)
    p3: vec4<f32>,
    /// rgb = sheen_color, w = is_custom_wgsl
    p4: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: RenderUniform;
@group(0) @binding(1) var<storage, read> pos_age: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> vel_life: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> aux: array<vec4<f32>>;
@group(0) @binding(4) var albedo_rough_tex: texture_2d<f32>;
@group(0) @binding(5) var height_metal_opt_tex: texture_2d<f32>;
@group(0) @binding(6) var normal_ao_tex: texture_2d<f32>;
@group(0) @binding(7) var emissive_tex: texture_2d<f32>;
@group(0) @binding(8) var mat_sampler: sampler;
@group(0) @binding(9) var<uniform> m: MeshMaterialUniform;

struct VsIn {
    @location(0) pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) tangent: vec4<f32>,
    @location(3) uv: vec2<f32>,
};

struct VsOut {
    @builtin(position) clip: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) world_n: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) color: vec4<f32>,
    @location(4) pinfo: vec3<f32>, // seed, age_norm, local_y
    @location(5) world_t: vec4<f32>,
};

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

fn hash33(p3_in: vec3<f32>) -> vec3<f32> {
    var p3 = fract(p3_in * vec3<f32>(0.1031, 0.1030, 0.0973));
    p3 += vec3<f32>(dot(p3, p3.yxz + vec3<f32>(33.33)));
    return fract((p3.xxy + p3.yxx) * p3.zyx);
}

fn vnoise3(p: vec3<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let w = f * f * (3.0 - 2.0 * f);
    let a = hash33(i + vec3<f32>(0.0, 0.0, 0.0)).x;
    let b = hash33(i + vec3<f32>(1.0, 0.0, 0.0)).x;
    let c = hash33(i + vec3<f32>(0.0, 1.0, 0.0)).x;
    let d = hash33(i + vec3<f32>(1.0, 1.0, 0.0)).x;
    let e = hash33(i + vec3<f32>(0.0, 0.0, 1.0)).x;
    let g = hash33(i + vec3<f32>(1.0, 0.0, 1.0)).x;
    let h = hash33(i + vec3<f32>(0.0, 1.0, 1.0)).x;
    let k = hash33(i + vec3<f32>(1.0, 1.0, 1.0)).x;
    return mix(mix(mix(a, b, w.x), mix(c, d, w.x), w.y), mix(mix(e, g, w.x), mix(h, k, w.x), w.y), w.z);
}

fn voronoi3_edge(p: vec3<f32>) -> vec3<f32> {
    let n = floor(p);
    let f = fract(p);
    var d1 = 8.0;
    var d2 = 8.0;
    var cid = 0.0;
    for (var k = -1; k <= 1; k = k + 1) {
        for (var j = -1; j <= 1; j = j + 1) {
            for (var i = -1; i <= 1; i = i + 1) {
                let g = vec3<f32>(f32(i), f32(j), f32(k));
                let o = hash33(n + g);
                let r = g + o * 0.88 - f;
                let d = dot(r, r);
                if (d < d1) {
                    d2 = d1;
                    d1 = d;
                    cid = o.z;
                } else if (d < d2) {
                    d2 = d;
                }
            }
        }
    }
    let f1 = sqrt(d1);
    return vec3<f32>(sqrt(d2) - f1, f1, cid);
}

fn studio_env(d: vec3<f32>, rough: f32) -> vec3<f32> {
    return studio_env_rot(d, rough, 0.0, 1.0);
}

@vertex
fn vs_main(in: VsIn, @builtin(instance_index) iid: u32) -> VsOut {
    var out: VsOut;
    let pa = pos_age[iid];
    let vl = vel_life[iid];
    let ax = aux[iid];
    let life = vl.w;
    if (!(pa.w >= 0.0 && pa.w < life && life > 0.0)) {
        out.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
        out.world_pos = vec3<f32>(0.0);
        out.world_n = vec3<f32>(0.0, 1.0, 0.0);
        out.world_t = vec4<f32>(1.0, 0.0, 0.0, 1.0);
        out.uv = vec2<f32>(0.0);
        out.color = vec4<f32>(0.0);
        out.pinfo = vec3<f32>(0.0);
        return out;
    }

    let tn = clamp(pa.w / life, 0.0, 1.0);
    let seed = ax.y;
    let t = u.camera_pos.w;
    let sz = ax.x * u.params.z * eval_curve(tn);
    let mat_id = u32(round(u.params2.w));
    let is_custom = m.p4.w > 0.5;

    // Build orthonormal basis aligned to velocity (when alignment==Velocity) or spinning by seed.
    var fwd = vl.xyz;
    let sp = length(fwd);
    var basis_x: vec3<f32>;
    var basis_y: vec3<f32>;
    var basis_z: vec3<f32>;
    if (u.params.x > 0.5 && sp > 1.0e-4) {
        basis_z = fwd / sp;
        let ref_u = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(basis_z.y) < 0.92);
        basis_x = normalize(cross(ref_u, basis_z));
        basis_y = cross(basis_z, basis_x);
        let twist = seed * TAU + tn * 3.0 + t * 0.7;
        let ct = cos(twist);
        let st = sin(twist);
        let rx = basis_x * ct + basis_y * st;
        let ry = -basis_x * st + basis_y * ct;
        basis_x = rx;
        basis_y = ry;
    } else {
        let ay = seed * TAU + t * (0.45 + 0.65 * (seed - 0.5));
        let ax_ang = (seed - 0.5) * 1.4 + sin(t * 0.6 + seed * TAU) * 0.25;
        let cy = cos(ay);
        let sy = sin(ay);
        let cx = cos(ax_ang);
        let sx = sin(ax_ang);
        basis_x = vec3<f32>(cy, 0.0, -sy);
        basis_y = vec3<f32>(sy * sx, cx, cy * sx);
        basis_z = vec3<f32>(sy * cx, -sx, cy * cx);
    }

    var local_p = in.pos;
    var local_n = normalize(in.normal);

    // Preserve 3D morphogenesis for built-in animated hero materials when not running custom WGSL.
    if (!is_custom && mat_id == 24u) {
        let wave = smoothstep(-0.18, 0.28, sin(t * 1.25) * 0.35 - local_p.y * 0.95 + 0.20 * vnoise3(local_p * 3.0));
        let v = voronoi3_edge(local_p * 4.2 + vec3<f32>(seed * 5.0));
        let spike = pow(clamp(1.0 - v.y * 1.25, 0.0, 1.0), 1.75) * wave;
        local_p += local_n * (spike * 0.32);
        local_n = normalize(local_n + vec3<f32>(v.x - 0.25, spike * 0.65, v.z - 0.5) * wave * 0.58);
    } else if (!is_custom && mat_id == 30u) {
        let sway = sin(t * 2.6 + local_p.y * 3.2 + seed * TAU) * 0.22 * (local_p.y + 1.0);
        local_p.x += sway;
        local_p.z += cos(t * 2.1 + local_p.y * 2.8 + seed * 4.0) * 0.16 * (local_p.y + 1.0);
    }

    if (m.p0.x > 0.5) {
        let h = textureSampleLevel(height_metal_opt_tex, mat_sampler, fract(in.uv), 0.0).r;
        local_p += local_n * ((h - 0.5) * m.p0.y * 0.42);
    }

    let stretch_scale = vec3<f32>(1.0, 1.0, 1.0 + u.params.y * min(sp, 4.0) * 0.35);
    let sp_local = local_p * stretch_scale * sz;
    let local_wp = pa.xyz + basis_x * sp_local.x + basis_y * sp_local.y + basis_z * sp_local.z;
    let wp = (u.render_matrix * vec4<f32>(local_wp, 1.0)).xyz;
    let wn_local = basis_x * local_n.x + basis_y * local_n.y + basis_z * local_n.z;
    let wn_raw = (u.render_matrix * vec4<f32>(wn_local, 0.0)).xyz;
    let wn = select(vec3<f32>(0.0, 1.0, 0.0), normalize(wn_raw), length(wn_raw) > 1e-6);
    let wt_local = basis_x * in.tangent.x + basis_y * in.tangent.y + basis_z * in.tangent.z;
    let wt_raw = (u.render_matrix * vec4<f32>(wt_local, 0.0)).xyz;
    let wt_xyz = select(vec3<f32>(1.0, 0.0, 0.0), normalize(wt_raw), length(wt_raw) > 1e-6);

    let grad = eval_gradient(tn);
    let hdr = grad.rgb * u.tint.rgb * (u.params.w * u.params2.y);
    let alpha = clamp(grad.a * u.tint.a * u.params2.z * u.fade.x, 0.0, 1.0);

    out.clip = u.view_proj * vec4<f32>(wp, 1.0);
    out.world_pos = wp;
    out.world_n = wn;
    out.world_t = vec4<f32>(wt_xyz, in.tangent.w);
    out.uv = in.uv;
    out.color = vec4<f32>(hdr, alpha);
    out.pinfo = vec3<f32>(seed, tn, local_p.y);
    return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    if (in.color.a <= 0.005) {
        discard;
    }
    let V = normalize(u.camera_pos.xyz - in.world_pos);
    let seed = in.pinfo.x;
    let t = u.camera_pos.w;
    let mat_id = u32(round(u.params2.w));
    let is_custom = m.p4.w > 0.5;
    let disp_boost = u.fade.y;

    var rgb = vec3<f32>(0.0);

    if (m.p0.x > 0.5) {
        let uv = fract(in.uv);
        let ar = textureSample(albedo_rough_tex, mat_sampler, uv);
        let hmo = textureSample(height_metal_opt_tex, mat_sampler, uv);
        let nao = textureSample(normal_ao_tex, mat_sampler, uv);
        let em = textureSample(emissive_tex, mat_sampler, uv).rgb;

        let albedo = srgb_to_linear(ar.rgb);
        let rough = clamp(ar.a, 0.035, 1.0);
        let metal = clamp(hmo.g, 0.0, 1.0);
        let opt_mask = hmo.b;
        let ao = mix(1.0, nao.a, 0.65);

        let Ng = normalize(in.world_n);
        let t_proj = in.world_t.xyz - Ng * dot(Ng, in.world_t.xyz);
        let T = select(normalize(cross(select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(Ng.y) < 0.9), Ng)), normalize(t_proj), dot(t_proj, t_proj) > 1e-6);
        let B = cross(Ng, T) * in.world_t.w;
        var tn = nao.rgb * 2.0 - vec3<f32>(1.0);
        tn = normalize(vec3<f32>(tn.xy * m.p0.z, max(tn.z, 0.15)));
        let N = normalize(T * tn.x + B * tn.y + Ng * tn.z);
        let NoV = max(dot(N, V), 1e-4);

        let irid_amt = clamp(max(m.p1.z, disp_boost * 0.65), 0.0, 1.0);
        let f0 = iridescent_f0(albedo, metal, NoV, irid_amt, max(m.p1.w, 360.0), opt_mask);

        let lights = array<vec3<f32>, 3>(
            normalize(vec3<f32>(-0.48, 0.72, 0.50)),
            normalize(vec3<f32>(0.64, 0.32, -0.70)),
            normalize(vec3<f32>(0.58, 0.46, 0.67)),
        );
        let colors = array<vec3<f32>, 3>(
            vec3<f32>(2.45, 2.24, 1.98),
            vec3<f32>(1.75, 2.12, 2.58),
            vec3<f32>(0.48, 0.46, 0.43),
        );

        let clearcoat = m.p0.w;
        let coat_rough = max(m.p1.x, 0.03);
        let sheen = m.p1.y;
        let trans_amt = m.p2.x * max(opt_mask, 0.25);
        let sss_amt = m.p2.w;

        var lit = vec3<f32>(0.0);
        for (var li = 0; li < 3; li = li + 1) {
            let L = lights[li];
            let lc = colors[li];
            let NoL = clamp(dot(N, L), 0.0, 1.0);
            let F = fresnel_schlick(NoV, f0);
            let diff_wrap = max((dot(N, L) + sss_amt * 0.45) / pow(1.0 + sss_amt * 0.45, 2.0), 0.0);
            let diffuse = albedo * (1.0 - metal) * (1.0 - trans_amt * 0.88) * (vec3<f32>(1.0) - F) * mix(NoL, diff_wrap, sss_amt);
            let spec = specular_ggx(N, V, L, rough, f0);
            lit += (diffuse + spec) * lc * mix(ao, 1.0, 0.35);

            if (clearcoat > 0.01) {
                lit += specular_ggx(N, V, L, coat_rough, vec3<f32>(0.04)) * clearcoat * lc;
            }
            if (sss_amt > 0.01) {
                let back_h = normalize(L + N * 0.35);
                let back = pow(clamp(dot(V, -back_h), 0.0, 1.0), 3.0) * sss_amt;
                lit += m.p3.rgb * albedo * lc * back * 0.85;
            }
        }

        let R = reflect(-V, N);
        let env_spec = studio_env(R, rough) * env_brdf_approx(f0, NoV, rough);
        let env_diff = studio_env(N, 0.92) * albedo * (1.0 - metal) * (1.0 - trans_amt * 0.9) * 0.42;
        lit += (env_spec + env_diff) * ao;

        if (clearcoat > 0.01) {
            let coat_f = fresnel_schlick(NoV, vec3<f32>(0.04)).r * clearcoat;
            lit += studio_env(R, coat_rough) * coat_f * 0.9;
        }
        if (sheen > 0.01) {
            let rim_s = pow(1.0 - NoV, 3.2) * sheen;
            lit += m.p4.rgb * rim_s * (0.45 + 0.55 * max(dot(N, lights[0]), 0.0)) * ao;
        }
        if (trans_amt > 0.01) {
            let disp_eff = max(m.p2.z, disp_boost * 0.5);
            lit += dispersion_refraction(V, N, R, m.p2.y, disp_eff, rough, albedo, NoV, 0.0, 1.0) * trans_amt;
        }

        let scene_tint = u.tint.rgb * u.params2.y;
        rgb = lit * scene_tint + em * u.params.w * scene_tint;

        // Preserve subtle morph seam luminescence for the hero proximity-crystal shader.
        if (!is_custom && mat_id == 24u) {
            let field = sin(t * 1.25) * 0.35 - in.pinfo.z * 0.95 + 0.20 * vnoise3(in.world_pos * 2.6);
            let seam = exp(-pow(field * 6.5, 2.0));
            rgb += vec3<f32>(0.22, 1.75, 1.45) * seam * 0.72 * scene_tint;
        }
    } else {
        // Fallback when no material is bound: universal metallic/iridescent shader driven by emitter gradient.
        let N = normalize(in.world_n);
        let NoV = max(dot(N, V), 0.001);
        let fresnel = pow(1.0 - NoV, 3.2);
        let R = reflect(-V, N);
        let l_key = normalize(vec3<f32>(-0.48, 0.72, 0.50));
        let l_rim = normalize(vec3<f32>(0.64, 0.32, -0.70));
        let NoL = max(dot(N, l_key), 0.0);
        let spec_k = pow(max(dot(N, normalize(l_key + V)), 0.0), 48.0);
        let spec_r = pow(max(dot(N, normalize(l_rim + V)), 0.0), 28.0);
        let irid = thin_film_airy(480.0 + seed * 260.0, NoV);
        let refl = studio_env(R, 0.10) * mix(vec3<f32>(0.85, 0.90, 1.0), irid, clamp(disp_boost, 0.0, 1.0));
        rgb = in.color.rgb * (0.25 + 0.75 * NoL + fresnel * 0.85) + refl * (0.35 + 0.85 * fresnel) + vec3<f32>(spec_k * 1.6 + spec_r * 0.9);
    }

    return vec4<f32>(rgb * in.color.a, in.color.a);
}
