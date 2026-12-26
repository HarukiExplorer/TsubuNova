// Wanga Material Lab — Pass 3: Physical 3D Studio Relighting + Optical BRDF Shader.
// Implements Filament/Karis GGX + Smith specular, dual-lobe Clearcoat, Charlie Sheen,
// 14-wavelength Airy Thin-Film Iridescence, 3-wavelength RGB Chromatic Dispersion Refraction,
// Backlit Subsurface Scattering, HDR Emissive, Vertex Height Displacement, and AgX / Neutral / ACES.

struct MaterialSceneUniform {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,    // xyz + time
    light_dir: vec4<f32>,     // xyz key dir + light azimuth rad
    /// x = relief_disp, y = normal_strength, z = clearcoat, w = clearcoat_rough
    p0: vec4<f32>,
    /// x = sheen, y = iridescence, z = film_nm, w = transmission
    p1: vec4<f32>,
    /// x = ior, y = dispersion, z = sss, w = emissive_gain
    p2: vec4<f32>,
    /// rgb = sss_color, w = env_intensity
    p3: vec4<f32>,
    /// rgb = sheen_color, w = exposure
    p4: vec4<f32>,
    /// x = tonemap_mode (0 AgX, 1 AgX Punchy, 2 Neutral, 3 ACES), y = uv_scale, z = 0, w = 0
    p5: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: MaterialSceneUniform;
@group(0) @binding(1) var albedo_rough_tex: texture_2d<f32>;
@group(0) @binding(2) var height_metal_opt_tex: texture_2d<f32>;
@group(0) @binding(3) var normal_ao_tex: texture_2d<f32>;
@group(0) @binding(4) var emissive_tex: texture_2d<f32>;
@group(0) @binding(5) var samp: sampler;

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
    @location(2) world_t: vec4<f32>,
    @location(3) uv: vec2<f32>,
};

@vertex
fn vs_main(in: VsIn) -> VsOut {
    let uv = in.uv;
    let h = textureSampleLevel(height_metal_opt_tex, samp, fract(uv), 0.0).r;
    // Fade displacement gently at the very bottom pedestal plane so it stays seated on the floor.
    let foot_fade = smoothstep(-0.96, -0.84, in.pos.y);
    let disp = (h - 0.5) * u.p0.x * foot_fade;
    let wp = in.pos + normalize(in.normal) * disp;
    var out: VsOut;
    out.clip = u.view_proj * vec4<f32>(wp, 1.0);
    out.world_pos = wp;
    out.world_n = normalize(in.normal);
    out.world_t = in.tangent;
    out.uv = uv;
    return out;
}

// High-contrast photographic studio softbox HDRI environment (modeled after Caldera Cycles rig).
fn studio_env(dir_world: vec3<f32>, rough: f32) -> vec3<f32> {
    return studio_env_rot(dir_world, rough, -u.light_dir.w, u.p3.w);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
    let uv = fract(in.uv);
    let ar = textureSample(albedo_rough_tex, samp, uv);
    let hmo = textureSample(height_metal_opt_tex, samp, uv);
    let nao = textureSample(normal_ao_tex, samp, uv);
    let em = textureSample(emissive_tex, samp, uv).rgb;

    let albedo = srgb_to_linear(ar.rgb);
    let rough = clamp(ar.a, 0.035, 1.0);
    let metal = clamp(hmo.g, 0.0, 1.0);
    let opt_mask = hmo.b;
    let ao = mix(1.0, nao.a, 0.65);

    // Construct tangent frame and perturb normal by relief strength.
    let Ng = normalize(in.world_n);
    let T = normalize(in.world_t.xyz - Ng * dot(Ng, in.world_t.xyz));
    let B = cross(Ng, T) * in.world_t.w;
    var tn = nao.rgb * 2.0 - vec3<f32>(1.0);
    tn = normalize(vec3<f32>(tn.xy * u.p0.y, max(tn.z, 0.15)));
    let N = normalize(T * tn.x + B * tn.y + Ng * tn.z);
    let V = normalize(u.camera_pos.xyz - in.world_pos);
    let NoV = max(dot(N, V), 1e-4);

    // Thin-film Airy interference modulates F0 and grazing reflection for iridescent materials.
    let irid_amt = u.p1.y;
    let f0 = iridescent_f0(albedo, metal, NoV, irid_amt, u.p1.z, opt_mask);

    // 3-point photographic studio light rig (warm key, cool rim, neutral fill).
    let l_key = normalize(u.light_dir.xyz);
    let l_rim = normalize(rot_y(vec3<f32>(0.52, 0.42, -0.74), u.light_dir.w));
    let l_fill = normalize(rot_y(vec3<f32>(0.58, 0.46, 0.67), u.light_dir.w));
    let c_key = vec3<f32>(2.45, 2.24, 1.98);
    let c_rim = vec3<f32>(1.75, 2.12, 2.58);
    let c_fill = vec3<f32>(0.48, 0.46, 0.43);

    var lit = vec3<f32>(0.0);
    let lights = array<vec3<f32>, 3>(l_key, l_rim, l_fill);
    let colors = array<vec3<f32>, 3>(c_key, c_rim, c_fill);
    let trans_amt = u.p1.w * max(opt_mask, 0.25);
    let sss_amt = u.p2.z;

    for (var li = 0; li < 3; li = li + 1) {
        let L = lights[li];
        let lc = colors[li];
        let NoL = clamp(dot(N, L), 0.0, 1.0);
        let F = fresnel_schlick(NoV, f0);
        let diff_wrap = max((dot(N, L) + sss_amt * 0.45) / pow(1.0 + sss_amt * 0.45, 2.0), 0.0);
        let diffuse = albedo * (1.0 - metal) * (1.0 - trans_amt * 0.88) * (vec3<f32>(1.0) - F) * mix(NoL, diff_wrap, sss_amt);
        let spec = specular_ggx(N, V, L, rough, f0);
        lit += (diffuse + spec) * lc * mix(ao, 1.0, 0.35);

        // Dual-lobe clearcoat
        if (u.p0.z > 0.01) {
            let coat = specular_ggx(N, V, L, u.p0.w, vec3<f32>(0.04)) * u.p0.z;
            lit += coat * lc;
        }
        // Backlit SSS translucency
        if (sss_amt > 0.01) {
            let back_h = normalize(L + N * 0.35);
            let back = pow(clamp(dot(V, -back_h), 0.0, 1.0), 3.0) * sss_amt;
            lit += u.p3.rgb * albedo * lc * back * 0.85;
        }
    }

    // Split-sum environment reflection + diffuse hemisphere fill.
    let R = reflect(-V, N);
    let env_spec = studio_env(R, rough) * env_brdf_approx(f0, NoV, rough);
    let env_diff = studio_env(N, 0.92) * albedo * (1.0 - metal) * (1.0 - trans_amt * 0.9) * 0.42;
    lit += (env_spec + env_diff) * ao;

    // Clearcoat environment reflection
    if (u.p0.z > 0.01) {
        let coat_f = fresnel_schlick(NoV, vec3<f32>(0.04)).r * u.p0.z;
        lit += studio_env(R, u.p0.w) * coat_f * 0.9;
    }

    // Microfiber Charlie grazing sheen (linen, terry, moss, velvet)
    if (u.p1.x > 0.01) {
        let rim_s = pow(1.0 - NoV, 3.2) * u.p1.x;
        lit += u.p4.rgb * rim_s * (0.45 + 0.55 * max(dot(N, l_key), 0.0)) * ao;
    }

    // 3-Wavelength RGB Chromatic Dispersion Refraction + Beer-Lambert absorption (glass, water, crystals)
    if (trans_amt > 0.01) {
        lit += dispersion_refraction(V, N, R, u.p2.x, u.p2.y, rough, albedo, NoV, -u.light_dir.w, u.p3.w) * trans_amt;
    }

    // Emissive HDR layer
    lit += em;

    // Soft studio exposure + selectable tonemapper
    let exposed = lit * u.p4.w;
    let tm = u32(round(u.p5.x));
    var out_c: vec3<f32>;
    if (tm == 1u) { out_c = tonemap_agx(exposed, true); }
    else if (tm == 2u) { out_c = tonemap_neutral(exposed); }
    else if (tm == 3u) { out_c = tonemap_aces(exposed); }
    else { out_c = tonemap_agx(exposed, false); }

    return vec4<f32>(clamp(out_c, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
