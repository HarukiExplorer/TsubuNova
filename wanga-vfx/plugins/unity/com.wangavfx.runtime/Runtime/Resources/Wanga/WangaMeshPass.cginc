// Shared mesh fragment code for Wanga/Mesh (built-in, URP and HDRP passes).
// Vertices are pre-transformed to world space on the CPU from emitter world_matrix rotation and
// particle size. UV0 = primitive UV; TEXCOORD1 = (seed, ageNorm, dispersion, softness).
// Mirrors the universal metallic/iridescent fallback in crates/wanga-render/shaders/mesh_vfx.wgsl.
#ifndef WANGA_MESH_PASS_INCLUDED
#define WANGA_MESH_PASS_INCLUDED
#include "UnityCG.cginc"

float _Intensity;

struct appdata
{
    float4 vertex : POSITION;
    float3 normal : NORMAL;
    float2 uv : TEXCOORD0;
    float4 extra : TEXCOORD1;   // x = seed, y = ageNorm, z = dispersion, w = softness
    fixed4 color : COLOR;
};

struct v2f
{
    float4 pos : SV_POSITION;
    float3 worldPos : TEXCOORD0;
    float3 worldNormal : TEXCOORD1;
    float2 uv : TEXCOORD2;
    float4 extra : TEXCOORD3;
    float4 color : COLOR;
};

v2f vert(appdata v)
{
    v2f o;
    float4 world = mul(unity_ObjectToWorld, v.vertex);
    o.pos = mul(UNITY_MATRIX_VP, world);
    o.worldPos = world.xyz;
    o.worldNormal = normalize(mul((float3x3)unity_ObjectToWorld, v.normal));
    o.uv = v.uv;
    o.extra = v.extra;
    o.color = v.color;
    return o;
}

float4 frag(v2f i) : SV_Target
{
    if (i.color.a <= 0.005) discard;
    float3 V = normalize(_WorldSpaceCameraPos - i.worldPos);
    float3 N = normalize(i.worldNormal);
    if (dot(N, V) < 0.0) N = -N;
    float seed = i.extra.x;
    float age = i.extra.y;
    float dispersion = saturate(i.extra.z);
    float peak = max(i.color.r, max(i.color.g, i.color.b));
    float NoV = max(dot(N, V), 0.001);
    float fresnel = pow(1.0 - NoV, 3.2);
    float3 lKey = normalize(float3(-0.48, 0.72, 0.50));
    float3 lRim = normalize(float3(0.64, 0.32, -0.70));
    float3 lFill = normalize(float3(0.58, 0.46, 0.67));
    float NoL = saturate(dot(N, lKey));
    float fill = saturate(dot(N, lFill));
    float specK = pow(saturate(dot(N, normalize(lKey + V))), 48.0);
    float specR = pow(saturate(dot(N, normalize(lRim + V))), 28.0);
    // Thin-film style tint driven by dispersion.
    float film = 480.0 + seed * 260.0 + age * 120.0;
    float3 irid = 0.5 + 0.5 * cos(6.2831853 * (float3(0.9, 0.72, 0.55) * film * 0.001 + NoV * 1.4));
    float3 baseRgb = i.color.rgb;
    float3 rgb = baseRgb * (0.22 + 0.78 * NoL + 0.35 * fill + fresnel * 0.9)
               + lerp(float3(0.85, 0.90, 1.0), irid, dispersion) * (0.25 + 0.85 * fresnel) * lerp(0.35, 1.0, max(peak, 0.25))
               + float3(1.6, 1.6, 1.7) * (specK * 1.5 + specR * 0.85);
    float a = i.color.a;
    return float4(rgb * a * _Intensity, a);
}
#endif
