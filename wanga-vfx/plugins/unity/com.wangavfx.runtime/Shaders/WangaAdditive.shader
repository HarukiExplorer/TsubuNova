// Additive unlit particle material for WangaEffectRenderer (built-in render pipeline).
// TEXCOORD1 carries (sprite shape code, seed, ageNorm). Vertex colour carries HDR rgb +
// alpha from the runtime; _Intensity scales HDR output. All thirteen procedural shapes
// mirror crates/wanga-render/shaders/sprite.wgsl (0=glow 1=spark 2=star 3=shard 4=petal
// 5=smoke 6=ring 7=rune 8=bolt 9=orb 10=prism 11=caustic 12=contour).
// _Softness (default 0.65) and _Dispersion (default 0) are material-wide values matching the
// document defaults; per-emitter renderer values are not in the particle stream forwarded to
// Unity yet. The fragment shader returns premultiplied colour (rgb * alpha), so the blend is One/One:
// SrcAlpha/One would multiply alpha twice.
Shader "Wanga/Additive"
{
    Properties
    {
        _MainTex ("Soft Dot (optional)", 2D) = "white" {}
        _Intensity ("HDR Intensity", Range(0, 8)) = 1
        _Softness ("Edge Softness", Range(0, 1)) = 0.65
        _Dispersion ("Spectral Dispersion", Range(0, 1)) = 0
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Blend One One
        ZWrite Off
        Cull Off

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "UnityCG.cginc"

            sampler2D _MainTex;
            float4 _MainTex_ST;
            float _Intensity;
            float _Softness;
            float _Dispersion;

            struct appdata
            {
                float4 vertex : POSITION;
                float2 uv : TEXCOORD0;
                float4 extra : TEXCOORD1;   // x = sprite code, y = seed, z = ageNorm
                fixed4 color : COLOR;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
                float4 extra : TEXCOORD1;
                float4 color : COLOR;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = TRANSFORM_TEX(v.uv, _MainTex);
                o.extra = v.extra;
                o.color = v.color;
                return o;
            }

            float band(float x, float w)
            {
                float k = x / w;
                return exp(-k * k);
            }

            float2 rot2(float2 p, float a)
            {
                float c = cos(a), s = sin(a);
                return float2(p.x * c - p.y * s, p.x * s + p.y * c);
            }

            float hash21(float2 p)
            {
                float2 q = frac(p * float2(123.34, 456.21));
                return frac((q.x + q.y) * dot(q, q + 45.32));
            }

            float vnoise2(float2 p)
            {
                float2 i = floor(p);
                float2 f = frac(p);
                float2 w = f * f * (3.0 - 2.0 * f);
                float a = hash21(i);
                float b = hash21(i + float2(1.0, 0.0));
                float c = hash21(i + float2(0.0, 1.0));
                float d = hash21(i + float2(1.0, 1.0));
                return lerp(lerp(a, b, w.x), lerp(c, d, w.x), w.y);
            }

            float fbm3(float2 p)
            {
                float v = 0.0;
                float amp = 0.52;
                for (int i = 0; i < 3; i++)
                {
                    v += amp * vnoise2(p);
                    p = rot2(p * 2.07 + float2(17.3, 9.2), 0.65);
                    amp *= 0.5;
                }
                return v;
            }

            // Returns (shape, core_boost) for procedural sprite kinds 1..8, 10 and 12.
            // Kinds 0 (glow), 9 (orb) and 11 (chromatic caustic) return RGB directly in frag.
            float2 wangaShape(float2 p, int kind, float seed, float age, float soft)
            {
                float TAU = 6.2831853;
                float r = length(p);
                float2 q;
                float2 dq;
                float shape = 0.0;
                float core = 0.0;

                if (kind == 1)
                {
                    // Plasma Spark — crisp tapered needle with a hot incandescent core.
                    float ends = smoothstep(1.0, 0.04, abs(p.x));
                    float w = lerp(0.045, 0.11, soft) * (0.35 + 0.65 * ends);
                    float streak = band(p.y, w) * ends;
                    float hot = band(r, 0.15) * smoothstep(1.0, 0.72, r);
                    shape = clamp(streak + hot * 0.85, 0.0, 1.0);
                    core = hot * 0.6;
                }
                else if (kind == 2)
                {
                    // Gleam Star — 4 main rays + 4 diagonal diffraction spikes + bright center.
                    float spin = (seed - 0.5) * TAU + age * (seed - 0.5) * 2.2;
                    q = rot2(p, spin);
                    dq = rot2(q, 0.785398);
                    float rays = band(q.y, 0.075) * smoothstep(1.0, 0.0, abs(q.x))
                               + band(q.x, 0.075) * smoothstep(1.0, 0.0, abs(q.y));
                    float diag = band(dq.y, 0.06) * smoothstep(0.72, 0.0, abs(dq.x))
                               + band(dq.x, 0.06) * smoothstep(0.72, 0.0, abs(dq.y));
                    float hot = band(r, 0.2);
                    shape = clamp((rays * 0.72 + diag * 0.45 + hot) * smoothstep(1.0, 0.8, r), 0.0, 1.0);
                    core = hot * 0.7;
                }
                else if (kind == 3)
                {
                    // Crystal Shard — faceted asymmetric diamond with a crisp specular bevel.
                    q = rot2(p, seed * TAU + age * (seed - 0.5) * 5.2);
                    float d = abs(q.x) * 1.6 + abs(q.y) * 0.95 + max(0.0, -q.y) * 0.35;
                    float edge = 1.0 - smoothstep(0.78 - soft * 0.14, 0.88, d);
                    float facet = 0.58 + 0.42 * smoothstep(-0.3, 0.35, q.x * 0.8 + q.y * 0.45);
                    float bevel = smoothstep(0.55, 0.80, d) * edge;
                    shape = edge * facet;
                    core = bevel * 0.65;
                }
                else if (kind == 4)
                {
                    // Blossom Petal — pointed base, broad round lobes and a heart notch at the top.
                    float dir = seed > 0.5 ? 1.0 : -1.0;
                    q = rot2(p, seed * TAU + age * (1.2 + seed * 2.6) * dir);
                    float s = clamp((q.y + 0.82) / 1.62, 0.0, 1.0);
                    float lobe = 1.32 * s * pow(max(1.0 - s, 0.0), 0.3);
                    float aa = lerp(0.035, 0.11, soft);
                    float body = smoothstep(-aa, aa, lobe - abs(q.x));
                    float notch = band(q.x, 0.14) * smoothstep(0.34, 0.9, s);
                    float mask = body * smoothstep(1.0, 0.9, s) * smoothstep(0.0, 0.03, s) * (1.0 - notch * 0.8);
                    float vein = band(q.x, 0.075) * smoothstep(0.66, 0.08, s) * smoothstep(0.0, 0.1, s);
                    shape = mask * (0.55 + 0.45 * smoothstep(-0.85, 0.65, q.y));
                    core = vein * mask * 0.5;
                }
                else if (kind == 5)
                {
                    // Wispy Smoke — 3-octave fBM billow eroded over the particle lifetime.
                    q = rot2(p, seed * TAU + age * (seed - 0.5) * 1.4);
                    float n = fbm3(q * 2.7 + float2(seed * 19.3, seed * 7.1 + age * 0.45));
                    float radial = pow(clamp(1.0 - r, 0.0, 1.0), lerp(1.6, 0.9, soft)) * smoothstep(1.0, 0.58, r);
                    float erode = smoothstep(0.28 + age * 0.34, 0.92, n * 0.95 + radial * 0.55);
                    shape = clamp(radial * erode, 0.0, 1.0);
                }
                else if (kind == 6)
                {
                    // Shock Ring — crisp energy ring with a faint inner echo.
                    float radius = lerp(0.62, 0.84, age * 0.35);
                    float ring = band(r - radius, lerp(0.075, 0.15, soft));
                    float echo = band(r - radius * 0.65, 0.1) * 0.26;
                    shape = clamp((ring + echo) * smoothstep(1.0, 0.88, r), 0.0, 1.0);
                    core = ring * 0.45;
                }
                else if (kind == 7)
                {
                    // Arcane Rune — concentric rings, 18 ticks and a hexagram (two of triangles).
                    float dir = seed > 0.5 ? 1.0 : -1.0;
                    q = rot2(p, seed * TAU + age * 1.25 * dir);
                    float ang = atan2(q.y, q.x);
                    float outer = band(r - 0.88, 0.032);
                    float mid = band(r - 0.68, 0.022) * 0.8;
                    float ticks = smoothstep(0.55, 0.95, cos(ang * 18.0)) * band(r - 0.78, 0.04) * 0.7;
                    float R = 0.74;
                    float star = 0.0;
                    for (int k = 0; k < 6; k++)
                    {
                        float a = (float)k * 1.0471976 + 0.5235988;
                        float d = abs(dot(q, float2(cos(a), sin(a))) - R * 0.5);
                        star = max(star, band(d, 0.034));
                    }
                    star *= 1.0 - smoothstep(R * 0.94, R, r);
                    float hot = band(r, 0.07) * 0.55;
                    shape = clamp(outer + mid + ticks + star * 0.85 + hot, 0.0, 1.0);
                    core = (outer + hot) * 0.45;
                }
                else if (kind == 8)
                {
                    // Spectral Lightning Bolt — jagged high-voltage arc filament.
                    float jag = (vnoise2(float2(p.x * 6.5 + seed * 31.0, age * 14.0 + seed * 11.0)) - 0.5) * 0.46
                              + (vnoise2(float2(p.x * 16.0 + seed * 13.0, age * 26.0)) - 0.5) * 0.16;
                    float d = abs(p.y - jag);
                    float filament = band(d, 0.036) + band(d, 0.15) * 0.52;
                    float ends = smoothstep(1.0, 0.65, abs(p.x));
                    shape = clamp(filament * ends, 0.0, 1.0);
                    core = band(d, 0.036) * 0.92;
                }
                else if (kind == 10)
                {
                    // Metallic / Crystal Prism — rotating beveled 3D faceted prism imposter.
                    q = rot2(p, seed * TAU + age * (seed - 0.5) * 4.2);
                    float bx = max(abs(q.x) * 1.25, abs(q.y) * 1.05);
                    float edge = 1.0 - smoothstep(0.72 - soft * 0.08, 0.80, bx);
                    float bevel = smoothstep(0.52, 0.74, bx) * edge;
                    float facet = 0.48 + 0.52 * smoothstep(-0.4, 0.4, q.x * 0.9 + q.y * 0.6);
                    float spec = pow(clamp(1.0 - abs(q.x - q.y * 0.6) * 2.4, 0.0, 1.0), 5.0) * edge;
                    shape = edge * facet;
                    core = bevel * 0.85 + spec * 0.9;
                }
                else
                {
                    // Topographic Contour Isolines — razor-sharp glowing rings.
                    float warp = (fbm3(p * 2.4 + float2(seed * 7.0, age * 0.8)) - 0.5) * 0.32;
                    float wave = frac((r + warp) * 5.0 - age * 1.8);
                    float ring = band(wave - 0.5, lerp(0.06, 0.14, soft));
                    shape = ring * smoothstep(1.0, 0.72, r);
                    core = ring * 0.65;
                }
                return float2(shape, core);
            }

            float4 frag(v2f i) : SV_Target
            {
                float2 p = i.uv * 2.0 - 1.0;
                int kind = (int)round(i.extra.x);
                float seed = i.extra.y;
                float age = i.extra.z;
                // _MainTex is an optional soft-dot mask (white by default).
                float tex = tex2D(_MainTex, i.uv).r;
                float alpha = i.color.a * tex;
                float soft = saturate(_Softness);
                float TAU = 6.2831853;
                float r2 = dot(p, p);
                float r = sqrt(max(r2, 0.0));
                float peak = max(max(i.color.r, i.color.g), i.color.b);
                float shape = 0.0;
                float core = 0.0;

                if (kind == 0)
                {
                    if (r2 > 1.0) discard;
                    float e = clamp(1.0 - r, 0.0, 1.0);
                    float a0 = pow(e, lerp(4.0, 1.2, soft)) * alpha;
                    return float4(i.color.rgb * a0 * _Intensity, a0);
                }
                if (r2 > 1.0) discard;

                if (kind == 11)
                {
                    // Chromatic Voronoi Caustic — dual-layer RGB dispersion light caustic.
                    float2 q = rot2(p, seed * TAU) * 2.8 + float2(seed * 11.0, age * 1.4);
                    float n_r = abs(vnoise2(q + float2(0.16, 0.08)) - 0.5);
                    float n_g = abs(vnoise2(q) - 0.5);
                    float n_b = abs(vnoise2(q - float2(0.16, 0.08)) - 0.5);
                    float3 c_rgb = float3(exp(-n_r * 14.0), exp(-n_g * 14.0), exp(-n_b * 14.0));
                    float mask = smoothstep(1.0, 0.35, r);
                    float a = clamp(max(c_rgb.r, max(c_rgb.g, c_rgb.b)) * mask * alpha, 0.0, 1.0);
                    if (a <= 0.002) discard;
                    return float4(i.color.rgb * c_rgb * 1.55 * mask * alpha * _Intensity, a);
                }

                if (kind == 9)
                {
                    // Liquid Chrome / Iridescent Orb — true 3D per-pixel raycast sphere imposter.
                    float z = sqrt(max(1.0 - r2, 0.0));
                    float3 n = normalize(float3(p, z));
                    float3 v = float3(0.0, 0.0, 1.0);
                    float NoV = max(n.z, 0.001);
                    float fres = pow(1.0 - NoV, 2.8);
                    float3 l1 = normalize(float3(-0.55, 0.65, 0.52));
                    float3 l2 = normalize(float3(0.62, -0.25, 0.74));
                    float s1 = pow(max(dot(n, normalize(l1 + v)), 0.0), 42.0);
                    float s2 = pow(max(dot(n, normalize(l2 + v)), 0.0), 22.0);
                    float film_nm = 440.0 + 260.0 * frac(seed + age * 0.35 + n.y * 0.25);
                    float path = 12.56637 * 2.1 * film_nm * sqrt(0.8142 + 0.1858 * NoV * NoV);
                    float3 irid = pow(max(0.5 + 0.5 * cos(path / float3(615.0, 537.0, 452.0) + float3(0.37, 0.37, 0.37)), float3(0.0)), float3(1.25));
                    float edge_aa = smoothstep(1.0, 0.90, r);
                    float a = edge_aa * alpha;
                    float refl_band = 0.25 + 0.75 * smoothstep(-0.35, 0.75, reflect(-v, n).y);
                    float3 base_c = lerp(i.color.rgb * refl_band * 0.65, irid * peak * 0.95, clamp(0.45 + _Dispersion * 0.5, 0.0, 1.0));
                    float3 rgb = base_c * (0.35 + 1.15 * fres) + float3(1.6, 1.7, 1.9) * (s1 * 1.4 + s2 * 0.65);
                    return float4(rgb * a * _Intensity, a);
                }

                float2 sc = wangaShape(p, kind, seed, age, soft);
                shape = sc.x;
                core = sc.y;
                if (shape <= 0.002) discard;

                if (kind == 8 && _Dispersion > 0.05)
                {
                    // Spectral edge iridescence on the lightning bolt (sprite.wgsl fade.y).
                    float jag = (vnoise2(float2(p.x * 6.5 + seed * 31.0, age * 14.0 + seed * 11.0)) - 0.5) * 0.46
                              + (vnoise2(float2(p.x * 16.0 + seed * 13.0, age * 26.0)) - 0.5) * 0.16;
                    float d = abs(p.y - jag);
                    float3 spec = 0.55 + 0.45 * cos(TAU * (float3(p.x * 1.6 + seed * 3.0, p.x * 1.6 + seed * 3.0 + 0.30, p.x * 1.6 + seed * 3.0 + 0.64)));
                    float a = shape * alpha;
                    float3 rgb = lerp(i.color.rgb, spec * peak * 1.2, smoothstep(0.03, 0.14, d) * saturate(_Dispersion));
                    return float4((rgb + core * 1.4) * a * _Intensity, a);
                }

                float a = shape * alpha;
                float3 rgb = i.color.rgb + core * peak * 0.35;
                return float4(rgb * a * _Intensity, a);
            }
            ENDCG
        }
    }
    Fallback Off
}
