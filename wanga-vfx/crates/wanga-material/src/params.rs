//! Live authoring parameters and multi-target shader codegen (WGSL, GLSL 450, HLSL SM6,
//! Unity URP ShaderLab, Unreal HLSL `.usf`, Godot 4 `.gdshader`, three.js `.mjs`
//! material module using `MeshPhysicalMaterial` map bindings, not TSL nodes).

use crate::catalog::{MaterialSpec, MATERIALS};
use crate::mesh::PreviewMesh;
use serde::{Deserialize, Serialize};

/// Shared WGSL surface helpers (`Surface`, `Cell`, noise, `ink`, thin-film). The live Material Lab
/// bake shader prepends this same source, so exported WGSL is self-contained.
pub const SURFACE_PRELUDE_WGSL: &str = include_str!("../shaders/surface_prelude.wgsl");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TonemapMode {
    #[default]
    AgX,
    AgXPunchy,
    PbrNeutral,
    Aces,
}

impl TonemapMode {
    pub const ALL: [TonemapMode; 4] = [
        TonemapMode::AgX,
        TonemapMode::AgXPunchy,
        TonemapMode::PbrNeutral,
        TonemapMode::Aces,
    ];

    pub fn code(self) -> u32 {
        match self {
            TonemapMode::AgX => 0,
            TonemapMode::AgXPunchy => 1,
            TonemapMode::PbrNeutral => 2,
            TonemapMode::Aces => 3,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            TonemapMode::AgX => "AgX",
            TonemapMode::AgXPunchy => "AgX Punchy",
            TonemapMode::PbrNeutral => "PBR Neutral",
            TonemapMode::Aces => "ACES",
        }
    }
}

/// Channels baked from a Material Lab surface. The first eight are the standard PBR map set
/// (Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO); Emissive and
/// Curvature stay available as extra maps.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MapChannel {
    #[default]
    Albedo,
    Roughness,
    IorSpecular,
    Metallic,
    Normals,
    Height,
    Alpha,
    Ao,
    Emissive,
    Curvature,
}

impl MapChannel {
    pub const ALL: [MapChannel; 10] = [
        MapChannel::Albedo,
        MapChannel::Roughness,
        MapChannel::IorSpecular,
        MapChannel::Metallic,
        MapChannel::Normals,
        MapChannel::Height,
        MapChannel::Alpha,
        MapChannel::Ao,
        MapChannel::Emissive,
        MapChannel::Curvature,
    ];

    pub fn code(self) -> u32 {
        match self {
            MapChannel::Albedo => 0,
            MapChannel::Roughness => 1,
            MapChannel::IorSpecular => 2,
            MapChannel::Metallic => 3,
            MapChannel::Normals => 4,
            MapChannel::Height => 5,
            MapChannel::Alpha => 6,
            MapChannel::Ao => 7,
            MapChannel::Emissive => 8,
            MapChannel::Curvature => 9,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            MapChannel::Albedo => "Albedo",
            MapChannel::Roughness => "Roughness",
            MapChannel::IorSpecular => "IoR Specular",
            MapChannel::Metallic => "Metallic",
            MapChannel::Normals => "Normals",
            MapChannel::Height => "Height",
            MapChannel::Alpha => "Alpha",
            MapChannel::Ao => "AO",
            MapChannel::Emissive => "Emissive",
            MapChannel::Curvature => "Curvature",
        }
    }

    pub fn file_stem(self) -> &'static str {
        match self {
            MapChannel::Albedo => "albedo",
            MapChannel::Roughness => "roughness",
            MapChannel::IorSpecular => "ior_specular",
            MapChannel::Metallic => "metallic",
            MapChannel::Normals => "normal",
            MapChannel::Height => "height",
            MapChannel::Alpha => "alpha",
            MapChannel::Ao => "ao",
            MapChannel::Emissive => "emissive",
            MapChannel::Curvature => "curvature",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ShaderExportTarget {
    #[default]
    Wgsl,
    Glsl450,
    HlslSm6,
    UnityShaderLab,
    UnrealUsf,
    GodotSpatial,
    ThreeTsl,
}

impl ShaderExportTarget {
    pub const ALL: [ShaderExportTarget; 7] = [
        ShaderExportTarget::Wgsl,
        ShaderExportTarget::Glsl450,
        ShaderExportTarget::HlslSm6,
        ShaderExportTarget::UnityShaderLab,
        ShaderExportTarget::UnrealUsf,
        ShaderExportTarget::GodotSpatial,
        ShaderExportTarget::ThreeTsl,
    ];

    pub fn label(self) -> &'static str {
        match self {
            ShaderExportTarget::Wgsl => "WGSL (wgpu / WebGPU)",
            ShaderExportTarget::Glsl450 => "GLSL 450 (Vulkan)",
            ShaderExportTarget::HlslSm6 => "HLSL SM6",
            ShaderExportTarget::UnityShaderLab => "Unity URP ShaderLab (.shader)",
            ShaderExportTarget::UnrealUsf => "Unreal HLSL (.usf)",
            ShaderExportTarget::GodotSpatial => "Godot 4 (.gdshader)",
            ShaderExportTarget::ThreeTsl => "three.js material (.mjs)",
        }
    }

    pub fn extension(self) -> &'static str {
        match self {
            ShaderExportTarget::Wgsl => "wgsl",
            ShaderExportTarget::Glsl450 => "frag",
            ShaderExportTarget::HlslSm6 => "hlsl",
            ShaderExportTarget::UnityShaderLab => "shader",
            ShaderExportTarget::UnrealUsf => "usf",
            ShaderExportTarget::GodotSpatial => "gdshader",
            ShaderExportTarget::ThreeTsl => "mjs",
        }
    }
}

/// Complete editable material & studio lighting parameters.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MaterialParams {
    pub material_id: String,
    pub mesh: PreviewMesh,
    pub tonemap: TonemapMode,
    pub uv_scale: f32,
    pub relief: f32,
    pub roughness_mult: f32,
    pub metallic_bias: f32,
    pub clearcoat: f32,
    pub clearcoat_rough: f32,
    pub sheen: f32,
    pub iridescence: f32,
    pub film_thickness_nm: f32,
    pub transmission: f32,
    pub ior: f32,
    pub dispersion: f32,
    pub sss: f32,
    pub emissive_gain: f32,
    pub anim_speed: f32,
    pub light_azimuth_deg: f32,
    pub light_elevation_deg: f32,
    pub exposure: f32,
    pub env_intensity: f32,
    pub photo_patch_blend: f32,
    pub custom_wgsl_enabled: bool,
}

impl MaterialParams {
    pub fn from_spec(spec: &MaterialSpec) -> Self {
        Self {
            material_id: spec.id.to_string(),
            mesh: spec.default_mesh,
            tonemap: TonemapMode::AgX,
            uv_scale: 1.0,
            relief: 1.0,
            roughness_mult: 1.0,
            metallic_bias: 0.0,
            clearcoat: spec.clearcoat,
            clearcoat_rough: spec.clearcoat_rough,
            sheen: spec.sheen,
            iridescence: spec.iridescence,
            film_thickness_nm: spec.film_thickness_nm,
            transmission: spec.transmission,
            ior: spec.ior,
            dispersion: spec.dispersion,
            sss: spec.sss,
            emissive_gain: spec.emissive,
            anim_speed: if spec.animated { 1.0 } else { 0.0 },
            light_azimuth_deg: 26.0,
            light_elevation_deg: 38.0,
            exposure: 1.08,
            env_intensity: 0.62,
            photo_patch_blend: 0.0,
            custom_wgsl_enabled: false,
        }
    }

    pub fn spec(&self) -> &'static MaterialSpec {
        crate::catalog::find_material(&self.material_id).unwrap_or(&MATERIALS[0])
    }

    /// Extract the emitter-relevant surface & optical settings for `.wfx.json` persistence.
    pub fn optical(&self) -> wanga_format::MaterialOptical {
        wanga_format::MaterialOptical {
            uv_scale: self.uv_scale,
            relief: self.relief,
            roughness_mult: self.roughness_mult,
            metallic_bias: self.metallic_bias,
            clearcoat: self.clearcoat,
            clearcoat_rough: self.clearcoat_rough,
            sheen: self.sheen,
            iridescence: self.iridescence,
            film_thickness_nm: self.film_thickness_nm,
            transmission: self.transmission,
            ior: self.ior,
            dispersion: self.dispersion,
            sss: self.sss,
            emissive_gain: self.emissive_gain,
            anim_speed: self.anim_speed,
        }
    }

    /// Overlay saved surface & optical settings onto these parameters.
    pub fn apply_optical(&mut self, o: &wanga_format::MaterialOptical) {
        self.uv_scale = o.uv_scale;
        self.relief = o.relief;
        self.roughness_mult = o.roughness_mult;
        self.metallic_bias = o.metallic_bias;
        self.clearcoat = o.clearcoat;
        self.clearcoat_rough = o.clearcoat_rough;
        self.sheen = o.sheen;
        self.iridescence = o.iridescence;
        self.film_thickness_nm = o.film_thickness_nm;
        self.transmission = o.transmission;
        self.ior = o.ior;
        self.dispersion = o.dispersion;
        self.sss = o.sss;
        self.emissive_gain = o.emissive_gain;
        self.anim_speed = o.anim_speed;
    }
}

impl Default for MaterialParams {
    fn default() -> Self {
        Self::from_spec(&MATERIALS[0])
    }
}

/// Safe single path component / file stem for a material id. Catalog ids are already
/// `[a-z0-9_]`; hand-edited `.wfx.json` values may contain path separators or `..`, so
/// every exporter (Material Lab, PNG map pack, CLI, MCP) uses this shared rule.
pub fn safe_material_file_id(id: &str) -> String {
    let cleaned: String = id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect();
    if cleaned.is_empty() {
        "material".to_string()
    } else {
        cleaned
    }
}

/// Starter WGSL surface function for live Shader Authoring inside `04/ MATERIAL LAB`.
pub fn default_custom_wgsl(spec: &MaterialSpec) -> String {
    format!(
        r#"// Custom Wanga Procedural Surface (based on: {name})
// Available helpers from Caldera + Shader Skills + GLSL Studies:
//   pn(uv, freq), fb(uv, freq), drift(uv, freq), vor(uv, freq, jitter) -> Cell(r, edge, seed, offset),
//   ridged_fb(uv, freq), billow_fb(uv, freq), thin_film_oxide(nm, cos_theta),
//   ink(srgb_a, srgb_b, t), ss(a, b, x), bell(x), sat(x), TAU
// Return Surface(albedo_srgb, height_01, rough_01, metal_01, emissive_hdr, optical_01)
// Accompanying PBR maps baked from this surface: albedo, roughness, ior_specular, metallic,
//   normal, height, alpha, ao (+ emissive, curvature).
fn user_surface(p: vec2<f32>, t: f32) -> Surface {{
    let w = p + 0.045 * drift(p + vec2<f32>(t * 0.04, 0.0), 4.0);
    let c = vor(w, vec2<f32>(7.0, 7.0), 0.94);
    let veins = 1.0 - ss(0.015, 0.055, c.edge);
    let grain = fb(w, vec2<f32>(16.0, 16.0));
    let base = ink(vec3<f32>(0.08, 0.12, 0.22), vec3<f32>(0.24, 0.52, 0.72), 0.45 + 0.4 * c.seed + 0.25 * grain);
    let glow = vec3<f32>(0.45, 0.85, 1.8) * veins * (0.7 + 0.3 * sin(t * 2.4 + c.seed * TAU));
    let h = sat(0.45 + 0.32 * (1.0 - c.r) + 0.12 * grain - 0.18 * veins);
    let rough = sat(0.18 + 0.22 * (1.0 - veins) + 0.12 * grain);
    return Surface(base, h, rough, 0.65, glow, 0.5);
}}
"#,
        name = spec.name
    )
}

/// Export a material + parameters as idiomatic shader source for the requested engine target.
pub fn export_material_shader(
    spec: &MaterialSpec,
    p: &MaterialParams,
    custom_wgsl: Option<&str>,
    target: ShaderExportTarget,
) -> String {
    let header = format!(
        "// Wanga VFX Studio — Procedural PBR + Optical Material Export\n\
         // Material: {} ({id}) | Family: {} | Credit: {}\n\
         // Accompanying maps: {id}_albedo.png, {id}_roughness.png, {id}_ior_specular.png, {id}_metallic.png,\n\
         //   {id}_normal.png, {id}_height.png, {id}_alpha.png, {id}_ao.png (+ {id}_emissive.png, {id}_curvature.png)\n\
         // Relief: {:.3} | RoughMult: {:.2} | Clearcoat: {:.2} | Iridescence: {:.2} ({:.0} nm)\n\
         // Transmission: {:.2} (IOR {:.3}, Disp {:.2}) | SSS: {:.2} | Emissive: {:.2}\n",
        spec.name,
        spec.family.label(),
        spec.source_credit,
        spec.depth * p.relief,
        p.roughness_mult,
        p.clearcoat,
        p.iridescence,
        p.film_thickness_nm,
        p.transmission,
        p.ior,
        p.dispersion,
        p.sss,
        p.emissive_gain,
        id = spec.id
    );

    match target {
        ShaderExportTarget::Wgsl => {
            let default_body = format!(
                "// Catalog material \"{name}\" (shader_id {shader_id}) uses the shared\n\
                 // wanga_catalog_surface helper above (same surface code as Material Lab).\n\
                 // Replace user_surface with your own procedural surface if needed.\n\
                 fn user_surface(p: vec2<f32>, t: f32) -> Surface {{\n\
                 \x20   let sand = grit(p) * 0.64 + pn1(p, 256.0) * 0.36;\n\
                 \x20   return wanga_catalog_surface({catalog_id}u, p, t, vec3<f32>(0.0), 0.0, sand);\n\
                 }}\n",
                name = spec.name,
                shader_id = spec.shader_id,
                catalog_id = spec.shader_id,
            );
            let body = custom_wgsl.unwrap_or(default_body.as_str());
            format!(
                "{header}\n// Self-contained WGSL: shared surface helpers, user_surface(p, t) and a fragment entry point.\n\
                 // Bind WangaMaterialUniform at @group(0) @binding(0); fragment input @location(0) is uv.\n\
                 {prelude}\n\
                 struct WangaMaterialUniform {{\n\
                 \x20   uv_scale: f32, relief: f32, rough_mult: f32, metal_bias: f32,\n\
                 \x20   clearcoat: f32, sheen: f32, iridescence: f32, film_nm: f32,\n\
                 \x20   transmission: f32, ior: f32, dispersion: f32, sss: f32,\n\
                 \x20   emissive_gain: f32, time: f32, shader_id: u32, _pad: u32,\n\
                 }};\n\n\
                 @group(0) @binding(0) var<uniform> wanga_mat: WangaMaterialUniform;\n\n\
                 // Default uniform values:\n\
                 // shader_id = {id}u, uv_scale = {uv:.3}, relief = {relief:.4}, rough_mult = {rough:.3}\n\n\
                 {body}\n\
                 @fragment\n\
                 fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {{\n\
                 \x20   let m = user_surface(fract(uv * max(wanga_mat.uv_scale, 0.001)), wanga_mat.time);\n\
                 \x20   let em = max(m.emissive * wanga_mat.emissive_gain, vec3<f32>(0.0));\n\
                 \x20   return vec4<f32>(clamp(m.tint, vec3<f32>(0.0), vec3<f32>(1.0)) + em, 1.0);\n\
                 }}\n",
                prelude = SURFACE_PRELUDE_WGSL,
                id = spec.shader_id,
                uv = p.uv_scale,
                relief = spec.depth * p.relief,
                rough = p.roughness_mult,
            )
        }
        ShaderExportTarget::Glsl450 => format!(
                         "{header}\n#version 450\n\
             // Vulkan bindings: set 0 bindings 0..7 = texture2D maps (albedo, roughness, ior_specular,\n\
             // metallic, normals, alpha, ao, emissive), binding 8 = sampler; push_constant block =\n\
             // vec3 camPos + float time.\n\
             layout(location = 0) in vec2 vUv;\n\
             layout(location = 1) in vec3 vNormal;\n\
             layout(location = 2) in vec3 vWorldPos;\n\
             layout(location = 0) out vec4 outColor;\n\
             layout(set = 0, binding = 0) uniform texture2D uAlbedo;\n\
             layout(set = 0, binding = 1) uniform texture2D uRoughness;\n\
             layout(set = 0, binding = 2) uniform texture2D uIorSpecular;\n\
             layout(set = 0, binding = 3) uniform texture2D uMetallic;\n\
             layout(set = 0, binding = 4) uniform texture2D uNormals;\n\
             layout(set = 0, binding = 5) uniform texture2D uAlpha;\n\
             layout(set = 0, binding = 6) uniform texture2D uAo;\n\
             layout(set = 0, binding = 7) uniform texture2D uEmissive;\n\
             layout(set = 0, binding = 8) uniform sampler uLinear;\n\
             layout(push_constant) uniform MatParams {{ vec3 camPos; float time; }};\n\n\
             vec3 thinFilmIridescence(float nm, float cosTheta) {{\n\
             \x20   float path = 12.56637 * 1.48 * nm * sqrt(0.82 + 0.18 * cosTheta * cosTheta);\n\
             \x20   vec3 rgb = 0.5 + 0.5 * cos(path / vec3(615.0, 537.0, 452.0) + 0.37);\n\
             \x20   return pow(max(rgb, 0.0), vec3(1.35));\n\
             }}\n\n\
             void main() {{\n\
             \x20   // The baked map pack already includes uv_scale; sample it 1:1 here. For vertex\n\
             \x20   // displacement use (height.r - 0.5) * {relief:.4} along the normal in the vertex stage.\n\
             \x20   vec2 uv = vUv;\n\
             \x20   vec3 albedo = texture(sampler2D(uAlbedo, uLinear), uv).rgb;\n\
             \x20   float rough = clamp(texture(sampler2D(uRoughness, uLinear), uv).r, 0.03, 1.0);\n\
             \x20   float spec = texture(sampler2D(uIorSpecular, uLinear), uv).r;\n\
             \x20   float metal = texture(sampler2D(uMetallic, uLinear), uv).r;\n\
             \x20   float alpha = texture(sampler2D(uAlpha, uLinear), uv).r;\n\
             \x20   float ao = texture(sampler2D(uAo, uLinear), uv).r;\n\
             \x20   vec3 nMap = texture(sampler2D(uNormals, uLinear), uv).xyz * 2.0 - vec3(1.0);\n\
             \x20   vec3 em = texture(sampler2D(uEmissive, uLinear), uv).rgb * {em:.3};\n\
             \x20   vec3 N = normalize(vNormal);\n\
             \x20   vec3 up = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);\n\
             \x20   vec3 T = normalize(cross(up, N));\n\
             \x20   vec3 B = cross(N, T);\n\
             \x20   N = normalize(T * nMap.x + B * nMap.y + N * nMap.z);\n\
             \x20   vec3 V = normalize(camPos - vWorldPos);\n\
             \x20   float NoV = max(dot(N, V), 0.0);\n\
             \x20   vec3 irid = thinFilmIridescence({film:.1}, NoV) * {irid:.3};\n\
             \x20   vec3 L = normalize(vec3(0.45, 0.72, 0.52));\n\
             \x20   float NoL = max(dot(N, L), 0.0);\n\
             \x20   vec3 H = normalize(L + V);\n\
             \x20   vec3 F0 = mix(vec3(spec * 0.08), albedo, metal);\n\
             \x20   float specPow = exp2(11.0 * (1.0 - rough) + 1.0);\n\
             \x20   float specTerm = pow(max(dot(N, H), 0.0), specPow) * (specPow + 8.0) / 25.133;\n\
             \x20   vec3 col = albedo * (1.0 - metal) * (0.22 + 0.9 * NoL) + F0 * specTerm * NoL;\n\
             \x20   col += irid * pow(1.0 - NoV, 3.0);\n\
             \x20   col = col * ao + em;\n\
             \x20   outColor = vec4(col, alpha);\n\
             }}\n",
            relief = spec.depth * p.relief,
            em = p.emissive_gain,
            film = p.film_thickness_nm,
            irid = p.iridescence
        ),
        ShaderExportTarget::HlslSm6 => format!(
            "{header}\nTexture2D tAlbedo      : register(t0);\n\
             Texture2D tRoughness   : register(t1);\n\
             Texture2D tIorSpecular : register(t2);\n\
             Texture2D tMetallic    : register(t3);\n\
             Texture2D tNormals     : register(t4);\n\
             Texture2D tAlpha       : register(t5);\n\
             Texture2D tAo          : register(t6);\n\
             Texture2D tEmissive    : register(t7);\n\
             SamplerState sLinear   : register(s0);\n\n\
             float3 WangaThinFilm(float nm, float cosTheta) {{\n\
             \x20   float path = 12.56637 * 1.48 * nm * sqrt(0.82 + 0.18 * cosTheta * cosTheta);\n\
             \x20   return pow(max(0.5 + 0.5 * cos(path / float3(615.0, 537.0, 452.0) + 0.37), 0.0), 1.35);\n\
             }}\n\n\
             float4 PSMain(float2 uv : TEXCOORD0, float3 N : NORMAL, float3 V : TEXCOORD1) : SV_Target {{\n\
             \x20   // The baked map pack already includes uv_scale; sample it 1:1 here. For vertex\n\
             \x20   // displacement use (Height.r - 0.5) * {relief:.4} along the normal in the vertex stage.\n\
             \x20   float2 p = uv;\n\
             \x20   float3 albedo = tAlbedo.Sample(sLinear, p).rgb;\n\
             \x20   float rough = clamp(tRoughness.Sample(sLinear, p).r, 0.03, 1.0);\n\
             \x20   float spec = tIorSpecular.Sample(sLinear, p).r;\n\
             \x20   float metal = tMetallic.Sample(sLinear, p).r;\n\
             \x20   float alpha = tAlpha.Sample(sLinear, p).r;\n\
             \x20   float ao = tAo.Sample(sLinear, p).r;\n\
             \x20   float3 nMap = tNormals.Sample(sLinear, p).xyz * 2.0 - 1.0;\n\
             \x20   float3 em = tEmissive.Sample(sLinear, p).rgb * {em:.3};\n\
             \x20   float3 Nn = normalize(N);\n\
             \x20   float3 up = abs(Nn.y) < 0.99 ? float3(0.0, 1.0, 0.0) : float3(1.0, 0.0, 0.0);\n\
             \x20   float3 T = normalize(cross(up, Nn));\n\
             \x20   float3 B = cross(Nn, T);\n\
             \x20   Nn = normalize(T * nMap.x + B * nMap.y + Nn * nMap.z);\n\
             \x20   float3 Vn = normalize(V);\n\
             \x20   float NoV = saturate(dot(Nn, Vn));\n\
             \x20   float3 film = WangaThinFilm({film:.1}, NoV) * {irid:.3};\n\
             \x20   float3 L = normalize(float3(0.45, 0.72, 0.52));\n\
             \x20   float NoL = saturate(dot(Nn, L));\n\
             \x20   float3 H = normalize(L + Vn);\n\
             \x20   float3 F0 = lerp(spec * 0.08, albedo, metal);\n\
             \x20   float specPow = exp2(11.0 * (1.0 - rough) + 1.0);\n\
             \x20   float specTerm = pow(saturate(dot(Nn, H)), specPow) * (specPow + 8.0) / 25.133;\n\
             \x20   float3 col = albedo * (1.0 - metal) * (0.22 + 0.9 * NoL) + F0 * specTerm * NoL;\n\
             \x20   col += film * pow(1.0 - NoV, 3.0);\n\
             \x20   col = col * ao + em;\n\
             \x20   return float4(col, alpha);\n\
             }}\n",
            relief = spec.depth * p.relief,
            em = p.emissive_gain,
            film = p.film_thickness_nm,
            irid = p.iridescence
        ),
        ShaderExportTarget::UnityShaderLab => format!(
            "{header}\nShader \"WangaVFX/Materials/{id}\" {{\n\
             \x20   Properties {{\n\
             \x20       _BaseMap (\"Albedo\", 2D) = \"white\" {{}}\n\
             \x20       _BumpMap (\"Normals\", 2D) = \"bump\" {{}}\n\
             \x20       _HeightMap (\"Height\", 2D) = \"gray\" {{}}\n\
             \x20       _RoughnessMap (\"Roughness\", 2D) = \"gray\" {{}}\n\
             \x20       _SpecularMap (\"IoR Specular\", 2D) = \"gray\" {{}}\n\
             \x20       _MetallicMap (\"Metallic\", 2D) = \"black\" {{}}\n\
             \x20       _AlphaMap (\"Alpha\", 2D) = \"white\" {{}}\n\
             \x20       _OcclusionMap (\"AO\", 2D) = \"white\" {{}}\n\
             \x20       _EmissionMap (\"Emissive\", 2D) = \"black\" {{}}\n\
             \x20       _Relief (\"Relief Depth\", Range(0, 0.3)) = {relief:.4}\n\
             \x20       _Clearcoat (\"Clearcoat\", Range(0, 1)) = {coat:.3}\n\
             \x20       _Iridescence (\"Iridescence\", Range(0, 1)) = {irid:.3}\n\
             \x20       _FilmNm (\"Film Thickness nm\", Range(180, 900)) = {film:.1}\n\
             \x20       _EmissiveGain (\"Emissive HDR\", Range(0, 8)) = {em:.3}\n\
             \x20   }}\n\
             \x20   SubShader {{\n\
             \x20       Tags {{ \"RenderType\"=\"Transparent\" \"Queue\"=\"Transparent\" \"RenderPipeline\"=\"UniversalPipeline\" }}\n\
             \x20       Pass {{\n\
             \x20           Blend SrcAlpha OneMinusSrcAlpha\n\
             \x20           ZWrite Off\n\
             \x20           Cull Back\n\
             \x20           HLSLPROGRAM\n\
             \x20           #pragma vertex vert\n\
             \x20           #pragma fragment frag\n\
             \x20           #include \"Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl\"\n\
             \x20           #include \"Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl\"\n\
             \x20           TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);\n\
             \x20           TEXTURE2D(_BumpMap); SAMPLER(sampler_BumpMap);\n\
             \x20           TEXTURE2D(_HeightMap); SAMPLER(sampler_HeightMap);\n\
             \x20           TEXTURE2D(_RoughnessMap); SAMPLER(sampler_RoughnessMap);\n\
             \x20           TEXTURE2D(_SpecularMap); SAMPLER(sampler_SpecularMap);\n\
             \x20           TEXTURE2D(_MetallicMap); SAMPLER(sampler_MetallicMap);\n\
             \x20           TEXTURE2D(_AlphaMap); SAMPLER(sampler_AlphaMap);\n\
             \x20           TEXTURE2D(_OcclusionMap); SAMPLER(sampler_OcclusionMap);\n\
             \x20           TEXTURE2D(_EmissionMap); SAMPLER(sampler_EmissionMap);\n\
             \x20           float _Relief, _Clearcoat, _Iridescence, _FilmNm, _EmissiveGain;\n\
             \x20           struct Attributes {{ float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv : TEXCOORD0; }};\n\
             \x20           struct Varyings {{ float4 posCS : SV_POSITION; float3 normalWS : TEXCOORD0; float3 posWS : TEXCOORD1; float2 uv : TEXCOORD2; }};\n\
             \x20           Varyings vert(Attributes IN) {{\n\
             \x20               Varyings OUT;\n\
             \x20               // Map pack already includes uv_scale; sample the height map 1:1.\n\
             \x20               float h = SAMPLE_TEXTURE2D_LOD(_HeightMap, sampler_HeightMap, IN.uv, 0).r;\n\
             \x20               float3 posOS = IN.positionOS.xyz + IN.normalOS * (h - 0.5) * _Relief;\n\
             \x20               OUT.posWS = TransformObjectToWorld(posOS);\n\
             \x20               OUT.posCS = TransformWorldToHClip(OUT.posWS); OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS); OUT.uv = IN.uv; return OUT;\n\
             \x20           }}\n\
             \x20           half4 frag(Varyings IN) : SV_Target {{\n\
             \x20               float2 uv = IN.uv;\n\
             \x20               float3 albedo = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, uv).rgb;\n\
             \x20               float rough = clamp(SAMPLE_TEXTURE2D(_RoughnessMap, sampler_RoughnessMap, uv).r, 0.03, 1.0);\n\
             \x20               float spec = SAMPLE_TEXTURE2D(_SpecularMap, sampler_SpecularMap, uv).r;\n\
             \x20               float metal = SAMPLE_TEXTURE2D(_MetallicMap, sampler_MetallicMap, uv).r;\n\
             \x20               float alpha = SAMPLE_TEXTURE2D(_AlphaMap, sampler_AlphaMap, uv).r;\n\
             \x20               float ao = SAMPLE_TEXTURE2D(_OcclusionMap, sampler_OcclusionMap, uv).r;\n\
             \x20               float3 nMap = SAMPLE_TEXTURE2D(_BumpMap, sampler_BumpMap, uv).xyz * 2.0 - 1.0;\n\
             \x20               float3 em = SAMPLE_TEXTURE2D(_EmissionMap, sampler_EmissionMap, uv).rgb * _EmissiveGain;\n\
             \x20               float3 N = normalize(IN.normalWS);\n\
             \x20               float3 up = abs(N.y) < 0.99 ? float3(0.0, 1.0, 0.0) : float3(1.0, 0.0, 0.0);\n\
             \x20               float3 T = normalize(cross(up, N));\n\
             \x20               float3 B = cross(N, T);\n\
             \x20               N = normalize(T * nMap.x + B * nMap.y + N * nMap.z);\n\
             \x20               float3 V = normalize(GetCameraPositionWS() - IN.posWS);\n\
             \x20               float NoV = saturate(dot(N, V));\n\
             \x20               float path = 12.56637 * 1.48 * _FilmNm * sqrt(0.82 + 0.18 * NoV * NoV);\n\
             \x20               float3 film = pow(max(0.5 + 0.5 * cos(path / float3(615.0, 537.0, 452.0) + 0.37), 0.0), 1.35);\n\
             \x20               Light mainLight = GetMainLight();\n\
             \x20               float NoL = saturate(dot(N, mainLight.direction));\n\
             \x20               float3 H = normalize(mainLight.direction + V);\n\
             \x20               float3 F0 = lerp(spec * 0.08, albedo, metal);\n\
             \x20               float specPow = exp2(11.0 * (1.0 - rough) + 1.0);\n\
             \x20               float specTerm = pow(saturate(dot(N, H)), specPow) * (specPow + 8.0) / 25.133;\n\
             \x20               float3 col = albedo * (1.0 - metal) * (0.25 + mainLight.color * NoL) + F0 * specTerm * NoL;\n\
             \x20               col += mainLight.color * film * _Iridescence * pow(1.0 - NoV, 2.5);\n\
             \x20               float coatPow = exp2(11.0 * (1.0 - 0.06) + 1.0);\n\
             \x20               float coatTerm = pow(saturate(dot(N, H)), coatPow) * (coatPow + 8.0) / 25.133;\n\
             \x20               col += mainLight.color * _Clearcoat * (coatTerm * NoL + film * 0.25 * pow(1.0 - NoV, 3.0));\n\
             \x20               col = col * (0.35 + 0.65 * ao) + em;\n\
             \x20               return half4(col, alpha);\n\
             \x20           }}\n\
             \x20           ENDHLSL\n\
             \x20       }}\n\
             \x20   }}\n\
             }}\n",
            id = spec.id,
            relief = spec.depth * p.relief,
            coat = p.clearcoat,
            irid = p.iridescence,
            film = p.film_thickness_nm,
            em = p.emissive_gain
        ),
        ShaderExportTarget::UnrealUsf => format!(
            "{header}\n// Paste into an Unreal Engine Material Custom HLSL node or include via /Plugin/WangaVFX/Shaders/\n\
             // Sample the accompanying map pack with Texture2DSample and pass the values here:\n\
             //   Albedo (RGB, sRGB) -> Base Color, Roughness (R) -> Roughness, IorSpecular (R) -> Specular,\n\
             //   Metallic (R) -> Metallic, Normals (RGB) -> Normal, Height (R) -> World Position Offset,\n\
             //   Alpha (R) -> Opacity, AO (R) -> Ambient Occlusion, Emissive (RGB) -> Emissive Color * {em:.3}.\n\
             float3 WangaMaterial_{id}(float3 WorldNormal, float3 CameraVector, float3 Albedo, float Roughness,\n\
             \x20   float IorSpecular, float Metallic, float3 NormalTS, float AO, float3 EmissiveTex)\n\
             {{\n\
             \x20   float3 N = normalize(WorldNormal);\n\
             \x20   float3 up = abs(N.y) < 0.99 ? float3(0.0, 1.0, 0.0) : float3(1.0, 0.0, 0.0);\n\
             \x20   float3 T = normalize(cross(up, N));\n\
             \x20   float3 B = cross(N, T);\n\
             \x20   N = normalize(T * NormalTS.x + B * NormalTS.y + N * NormalTS.z);\n\
             \x20   float3 V = normalize(CameraVector);\n\
             \x20   float NoV = saturate(dot(N, V));\n\
             \x20   float Fresnel = pow(1.0 - NoV, 4.0);\n\
             \x20   float Path = 12.56637 * 1.48 * {film:.1} * sqrt(0.82 + 0.18 * NoV * NoV);\n\
             \x20   float3 ThinFilm = pow(max(0.5 + 0.5 * cos(Path / float3(615.0, 537.0, 452.0) + 0.37), 0.0), 1.35);\n\
             \x20   float3 L = normalize(float3(0.45, 0.72, 0.52));\n\
             \x20   float NoL = saturate(dot(N, L));\n\
             \x20   float3 H = normalize(L + V);\n\
             \x20   float3 F0 = lerp(IorSpecular * 0.08, Albedo, Metallic);\n\
             \x20   float SpecPow = exp2(11.0 * (1.0 - clamp(Roughness, 0.03, 1.0)) + 1.0);\n\
             \x20   float Spec = pow(saturate(dot(N, H)), SpecPow) * (SpecPow + 8.0) / 25.133;\n\
             \x20   float3 Col = Albedo * (1.0 - Metallic) * (0.22 + 0.9 * NoL) + F0 * Spec * NoL;\n\
             \x20   Col += ThinFilm * ({irid:.3} * (0.35 + 0.65 * Fresnel));\n\
             \x20   float Disp = {disp:.3} * Fresnel;\n\
             \x20   Col += float3(Disp, 0.0, -Disp);\n\
             \x20   Col = Col * (0.35 + 0.65 * AO) + EmissiveTex * {em:.3};\n\
             \x20   return Col;\n\
             }}\n",
            id = spec.id,
            film = p.film_thickness_nm,
            disp = p.dispersion,
            irid = p.iridescence,
            em = p.emissive_gain
        ),
        ShaderExportTarget::GodotSpatial => format!(
            "{header}\nshader_type spatial;\nrender_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;\n\n\
             uniform sampler2D albedo_map : source_color;\n\
             uniform sampler2D roughness_map : hint_roughness_r;\n\
             uniform sampler2D ior_specular_map : hint_default_white;\n\
             uniform sampler2D metallic_map : hint_default_black;\n\
             uniform sampler2D normal_map : hint_normal;\n\
             uniform sampler2D height_map : hint_default_white;\n\
             uniform sampler2D alpha_map : hint_default_white;\n\
             uniform sampler2D ao_map : hint_default_white;\n\
             uniform sampler2D emissive_map : source_color, hint_default_black;\n\
             uniform float height_scale = {relief:.4};\n\
             uniform float clearcoat_amt = {coat:.3};\n\
             uniform float clearcoat_rough = {coat_r:.3};\n\
             uniform float iridescence = {irid:.3};\n\
             uniform float film_nm = {film:.1};\n\
             uniform float emissive_gain = {em:.3};\n\
             uniform float sss_strength = {sss:.3};\n\n\
             // Baked maps already include uv_scale; sample them 1:1.\n\
             void vertex() {{\n\
             \x20   float h = textureLod(height_map, UV, 0.0).r;\n\
             \x20   VERTEX += NORMAL * (h - 0.5) * height_scale;\n\
             }}\n\n\
             void fragment() {{\n\
             \x20   vec2 uv = UV;\n\
             \x20   vec3 base = texture(albedo_map, uv).rgb;\n\
             \x20   float NoV = clamp(dot(NORMAL, VIEW), 0.0, 1.0);\n\
             \x20   float path = 12.56637 * 1.48 * film_nm * sqrt(0.82 + 0.18 * NoV * NoV);\n\
             \x20   vec3 film = pow(max(0.5 + 0.5 * cos(path / vec3(615.0, 537.0, 452.0) + 0.37), vec3(0.0)), vec3(1.35));\n\
             \x20   ALBEDO = mix(base, base * 0.55 + film * 0.75, iridescence * pow(1.0 - NoV, 2.0));\n\
             \x20   NORMAL_MAP = texture(normal_map, uv).rgb;\n\
             \x20   ROUGHNESS = clamp(texture(roughness_map, uv).r, 0.03, 1.0);\n\
             \x20   SPECULAR = texture(ior_specular_map, uv).r;\n\
             \x20   METALLIC = texture(metallic_map, uv).r;\n\
             \x20   AO = texture(ao_map, uv).r;\n\
             \x20   ALPHA = texture(alpha_map, uv).r;\n\
             \x20   CLEARCOAT = clearcoat_amt;\n\
             \x20   CLEARCOAT_ROUGHNESS = clearcoat_rough;\n\
             \x20   SSS_STRENGTH = sss_strength;\n\
             \x20   EMISSION = texture(emissive_map, uv).rgb * emissive_gain;\n\
             }}\n",
            relief = (spec.depth * p.relief).clamp(0.01, 0.3),
            coat = p.clearcoat,
            coat_r = p.clearcoat_rough,
            irid = p.iridescence,
            film = p.film_thickness_nm,
            em = p.emissive_gain,
            sss = p.sss
        ),
        ShaderExportTarget::ThreeTsl => format!(
            "{header}\nimport * as THREE from 'three';\n\n\
             // Textures for createWangaMaterial: maps.albedo, maps.roughness, maps.ior_specular,\n\
             //   maps.metallic, maps.normal, maps.height, maps.alpha, maps.ao, maps.emissive.\n\
             // maps.ior_specular is a linear data map (0.5 = neutral IOR 1.5): set\n\
             //   colorSpace = THREE.NoColorSpace and feed your specular workflow; ior drives dielectric F0 here.\n\
             export function createWangaMaterial(maps) {{\n\
             \x20   return new THREE.MeshPhysicalMaterial({{\n\
             \x20       map: maps.albedo,\n\
             \x20       normalMap: maps.normal,\n\
             \x20       displacementMap: maps.height,\n\
             \x20       displacementScale: {relief:.4},\n\
             \x20       displacementBias: {bias:.4},\n\
             \x20       roughnessMap: maps.roughness,\n\
             \x20       roughness: 1.0,\n\
             \x20       metalnessMap: maps.metallic,\n\
             \x20       metalness: 1.0,\n\
             \x20       aoMap: maps.ao,\n\
             \x20       alphaMap: maps.alpha,\n\
             \x20       transparent: true,\n\
             \x20       emissiveMap: maps.emissive,\n\
             \x20       emissive: new THREE.Color(0xffffff),\n\
             \x20       emissiveIntensity: {em:.3},\n\
             \x20       clearcoat: {coat:.3},\n\
             \x20       clearcoatRoughness: {coat_r:.3},\n\
             \x20       sheen: {sheen:.3},\n\
             \x20       iridescence: {irid:.3},\n\
             \x20       iridescenceIOR: 1.48,\n\
             \x20       iridescenceThicknessRange: [{t0:.0}, {t1:.0}],\n\
             \x20       transmission: {trans:.3},\n\
             \x20       ior: {ior:.3},\n\
             \x20       dispersion: {disp:.3},\n\
             \x20   }});\n\
             }}\n",
            relief = spec.depth * p.relief,
            bias = -0.5 * spec.depth * p.relief,
            em = p.emissive_gain,
            coat = p.clearcoat,
            coat_r = p.clearcoat_rough,
            sheen = p.sheen,
            irid = p.iridescence,
            t0 = (p.film_thickness_nm * 0.7).max(120.0),
            t1 = (p.film_thickness_nm * 1.25).min(950.0),
            trans = p.transmission,
            ior = p.ior,
            disp = p.dispersion
        ),
    }
}
