// Shared ribbon/beam strip fragment code for Wanga/Ribbon (built-in, URP and HDRP passes).
// UV0 = (s along strip, side -1..1); TEXCOORD1 = (mode 0 ribbon / 1 beam, seed, ageNorm, softness);
// TEXCOORD2 = (dispersion, branchDepth, strand, 0). Mirrors crates/wanga-render/shaders/ribbon_vfx.wgsl.
// Strip vertices and widths come from runtime trail points (already world-space and tapered).
#ifndef WANGA_RIBBON_PASS_INCLUDED
#define WANGA_RIBBON_PASS_INCLUDED
#include "UnityCG.cginc"

float _Intensity;

struct appdata
{
    float4 vertex : POSITION;
    float2 uv : TEXCOORD0;
    float4 extra : TEXCOORD1;
    float4 extra2 : TEXCOORD2;
    fixed4 color : COLOR;
};

struct v2f
{
    float4 pos : SV_POSITION;
    float2 uv : TEXCOORD0;
    float4 extra : TEXCOORD1;
    float4 extra2 : TEXCOORD2;
    float4 color : COLOR;
};

v2f vert(appdata v)
{
    v2f o;
    o.pos = UnityObjectToClipPos(v.vertex);
    o.uv = v.uv;
    o.extra = v.extra;
    o.extra2 = v.extra2;
    o.color = v.color;
    return o;
}

static float3 wangaSpectralRainbow(float x)
{
    return 0.55 + 0.45 * cos(6.2831853 * (float3(x, x, x) + float3(0.0, 0.28, 0.62)));
}

float4 frag(v2f i) : SV_Target
{
    float across = abs(i.uv.y);
    float along = saturate(i.uv.x);
    int mode = (int)round(i.extra.x);
    float seed = i.extra.y;
    float soft = saturate(i.extra.w);
    float disp = i.extra2.x;
    int branchDepth = (int)round(i.extra2.y);
    float strand = i.extra2.z;
    float t = _Time.y;
    float3 rgb = i.color.rgb;
    float alpha = i.color.a;
    float core;
    float halo;

    if (mode == 0)
    {
        float streak = 0.68 + 0.32 * sin(along * 22.0 - t * 9.0 + seed * 6.2831853) * cos(i.uv.y * 5.0);
        core = exp(-pow(across / lerp(0.22, 0.45, soft), 2.0));
        halo = exp(-pow(across / 0.82, 2.0)) * 0.45;
        float fadeEnd = smoothstep(0.0, 0.06, along) * pow(1.0 - along, 0.65);
        float intensity = (core + halo) * streak * fadeEnd;
        if (disp > 0.05)
        {
            float3 spec = wangaSpectralRainbow(along * 1.4 + i.uv.y * 0.35 + seed);
            rgb = lerp(rgb, rgb * (0.6 + 0.9 * spec), saturate(disp * 0.55) * 0.85);
        }
        float a = clamp(intensity * alpha, 0.0, 1.0);
        if (a <= 0.003) discard;
        float peak = max(rgb.r, max(rgb.g, rgb.b));
        return float4((rgb + core * peak * 0.35) * a * _Intensity, a);
    }

    if (branchDepth > 0)
    {
        core = exp(-pow(across / 0.14, 2.0));
        halo = exp(-pow(across / 0.68, 2.0)) * 0.55;
        float specPhase = along * 3.8 + seed * 5.0 + t * 2.2 + strand * 0.4;
        float3 rainbow = wangaSpectralRainbow(specPhase);
        float fringe = smoothstep(0.08, 0.55, across) * saturate(disp * 0.5) * 0.82;
        rgb = lerp(rgb, rainbow * max(max(rgb.r, rgb.g), rgb.b) * 1.25, fringe);
        float3 whiteHot = float3(2.4, 2.55, 2.8) * core * (strand > 0.5 ? 0.55 : 1.0);
        float a = clamp((core + halo) * alpha, 0.0, 1.0);
        if (a <= 0.003) discard;
        return float4((rgb * halo + whiteHot) * a * _Intensity, a);
    }

    core = exp(-pow(across / 0.24, 2.0));
    float ticks = 0.72 + 0.28 * smoothstep(0.6, 0.95, cos(along * 64.0));
    float a = clamp(core * ticks * alpha, 0.0, 1.0);
    if (a <= 0.003) discard;
    return float4(rgb * a * _Intensity, a);
}
#endif
