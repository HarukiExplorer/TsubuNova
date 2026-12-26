//! Multi-renderer HDR VFX pipeline for Wanga VFX on `wgpu`.
//!
//! Draws GPU-instanced 3D PBR/optical meshes, 3D ribbons, recursive branching beams, and
//! 13 procedural WGSL sprite shapes (or custom PNG sprite/flipbook atlases) into an
//! `Rgba16Float` + `Depth32Float` scene buffer, applies half-res bright-pass + Gaussian
//! bloom, and composites with AgX / AgX Punchy / PBR Neutral / ACES tonemapping.

pub mod material;
pub mod texture;
pub use material::MaterialRenderer;
pub use texture::SpriteTexture;

use std::borrow::Cow;
use std::collections::{HashMap, HashSet};
use std::num::NonZeroU64;
use std::path::Path;
use wanga_core::{Mat4, Result, Vec3, WangaError};
use wanga_format::gpu::{bind_texture_uniform, pack_render_uniform, RenderUniform};
use wanga_format::{BlendMode, EffectDoc, MeshKind, RendererKind};
use wanga_material::{
    build_beveled_block, build_calibration_ball, build_single_crystal_shard, build_tentacle_mesh,
    build_torus_knot, build_torus_ring, build_uv_sphere, find_material, material_index,
    MaterialOptical, MaterialParams, MaterialVertex, MeshData, TonemapMode, MATERIALS,
};
use wanga_sim_cpu::CpuFrame;
use wanga_sim_gpu::GpuEmitter;

const SPRITE_WGSL: &str = include_str!("../shaders/sprite.wgsl");
pub(crate) const PBR_COMMON_WGSL: &str = include_str!("../shaders/pbr_common.wgsl");
pub(crate) const TONEMAP_WGSL: &str = include_str!("../shaders/tonemap.wgsl");
const MESH_VFX_WGSL: &str = include_str!("../shaders/mesh_vfx.wgsl");
const RIBBON_VFX_WGSL: &str = include_str!("../shaders/ribbon_vfx.wgsl");
const BRIGHT_WGSL: &str = include_str!("../shaders/bright.wgsl");
const BLUR_WGSL: &str = include_str!("../shaders/blur.wgsl");
const COMPOSITE_WGSL: &str = include_str!("../shaders/composite.wgsl");

/// Orbit camera, angles in degrees. Right-handed, Y-up, meters.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OrbitCamera {
    pub yaw_deg: f32,
    pub pitch_deg: f32,
    pub distance: f32,
    pub target: [f32; 3],
    pub fov_deg: f32,
}

impl Default for OrbitCamera {
    fn default() -> Self {
        Self { yaw_deg: 22.0, pitch_deg: 10.0, distance: 7.6, target: [0.0, 0.04, 0.0], fov_deg: 36.0 }
    }
}

impl OrbitCamera {
    pub fn eye(&self) -> Vec3 {
        let yaw = self.yaw_deg.to_radians();
        let pitch = self.pitch_deg.to_radians().clamp(-1.5, 1.5);
        let dir = Vec3::new(pitch.cos() * yaw.sin(), pitch.sin(), pitch.cos() * yaw.cos());
        Vec3::from_array(self.target) + dir * self.distance
    }
    pub fn view(&self) -> Mat4 {
        Mat4::look_at_rh(self.eye(), Vec3::from_array(self.target), Vec3::Y)
    }
    pub fn proj(&self, aspect: f32) -> Mat4 {
        Mat4::perspective_rh(self.fov_deg.to_radians(), aspect.max(1.0e-4), 0.05, 250.0)
    }
    pub fn view_proj(&self, aspect: f32) -> Mat4 {
        self.proj(aspect) * self.view()
    }
    pub fn orbit(&mut self, dx: f32, dy: f32) {
        self.yaw_deg = (self.yaw_deg + dx).rem_euclid(360.0);
        self.pitch_deg = (self.pitch_deg + dy).clamp(-85.0, 85.0);
    }
    pub fn zoom(&mut self, scroll: f32) {
        self.distance = (self.distance * (1.0 - scroll * 0.0015)).clamp(1.0, 60.0);
    }
}

/// Viewport environment & inspection look preset.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum RenderLook {
    #[default]
    ObsidianStudio,
    StudioNeutral,
    CombatArena,
    DaylightSky,
    OverdrawHeatmap,
    SplitCompare,
}

impl RenderLook {
    pub const ALL: [RenderLook; 6] = [
        RenderLook::ObsidianStudio,
        RenderLook::StudioNeutral,
        RenderLook::CombatArena,
        RenderLook::DaylightSky,
        RenderLook::OverdrawHeatmap,
        RenderLook::SplitCompare,
    ];

    pub fn code(self) -> u32 {
        match self {
            RenderLook::ObsidianStudio => 0,
            RenderLook::StudioNeutral => 1,
            RenderLook::CombatArena => 2,
            RenderLook::DaylightSky => 3,
            RenderLook::OverdrawHeatmap => 4,
            RenderLook::SplitCompare => 5,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            RenderLook::ObsidianStudio => "Obsidian",
            RenderLook::StudioNeutral => "Neutral",
            RenderLook::CombatArena => "Arena",
            RenderLook::DaylightSky => "Daylight",
            RenderLook::OverdrawHeatmap => "Overdraw",
            RenderLook::SplitCompare => "Split A/B",
        }
    }

    pub fn backdrop(self) -> ([f32; 3], [f32; 3]) {
        match self {
            RenderLook::ObsidianStudio | RenderLook::OverdrawHeatmap | RenderLook::SplitCompare => {
                ([0.012, 0.014, 0.020], [0.004, 0.005, 0.008])
            }
            RenderLook::StudioNeutral => ([0.095, 0.105, 0.125], [0.045, 0.050, 0.062]),
            RenderLook::CombatArena => ([0.032, 0.024, 0.028], [0.012, 0.010, 0.015]),
            RenderLook::DaylightSky => ([0.18, 0.28, 0.44], [0.08, 0.11, 0.16]),
        }
    }
}

/// Render settings for one frame.
#[derive(Debug, Clone)]
pub struct RenderSettings {
    pub width: u32,
    pub height: u32,
    pub camera: OrbitCamera,
    pub time: f32,
    pub exposure: f32,
    pub bloom_intensity: f32,
    pub bloom_threshold: f32,
    /// Linear studio backdrop gradient.
    pub bg_top: [f32; 3],
    pub bg_bottom: [f32; 3],
    pub tonemap: TonemapMode,
    pub look: RenderLook,
    /// Global parameter application.
    pub intensity: f32,
    pub tint: [f32; 4],
    /// Show only this emitter id (solo).
    pub solo_emitter: Option<String>,
    /// Emitters hidden with the eye toggle.
    pub hidden_emitters: Vec<String>,
}

impl RenderSettings {
    pub fn for_size(width: u32, height: u32) -> Self {
        Self {
            width: width.max(1),
            height: height.max(1),
            camera: OrbitCamera::default(),
            time: 0.0,
            exposure: 1.0,
            bloom_intensity: 0.36,
            bloom_threshold: 1.0,
            bg_top: [0.012, 0.014, 0.020],
            bg_bottom: [0.004, 0.005, 0.008],
            tonemap: TonemapMode::AgX,
            look: RenderLook::ObsidianStudio,
            intensity: 1.0,
            tint: [1.0, 1.0, 1.0, 1.0],
            solo_emitter: None,
            hidden_emitters: Vec::new(),
        }
    }
}

#[derive(Debug, Default, Clone, Copy)]
pub struct RenderPassStats {
    pub sprite_emitters: u32,
    pub ribbon_emitters: u32,
    pub beam_emitters: u32,
    pub mesh_emitters: u32,
    /// PBR map bakes actually executed this frame (unchanged materials reuse their cache).
    pub mesh_bakes: u32,
}

/// Prepend shared WGSL helper blocks to a shader body.
pub(crate) fn compose_shader(commons: &[&str], body: &str) -> String {
    let cap = body.len() + commons.iter().map(|c| c.len() + 2).sum::<usize>();
    let mut src = String::with_capacity(cap);
    for common in commons {
        src.push_str(common);
        src.push_str("\n\n");
    }
    src.push_str(body);
    src
}

/// Particle storage source for rendering.
pub enum FrameSource<'a> {
    Cpu(&'a CpuFrame),
    Gpu(&'a [GpuEmitter]),
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct BrightUniform {
    threshold: f32,
    knee: f32,
    intensity: f32,
    _pad: f32,
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct BlurUniform {
    dir: [f32; 2],
    _pad: [f32; 2],
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct CompositeUniform {
    exposure: f32,
    bloom_intensity: f32,
    time: f32,
    aspect: f32,
    bg_top: [f32; 4],
    bg_bottom: [f32; 4],
    modes: [f32; 4],
}

#[allow(dead_code)]
struct Targets {
    width: u32,
    height: u32,
    bloom_w: u32,
    bloom_h: u32,
    scene_tex: wgpu::Texture,
    scene_view: wgpu::TextureView,
    depth_tex: wgpu::Texture,
    depth_view: wgpu::TextureView,
    bloom_a_tex: wgpu::Texture,
    bloom_a_view: wgpu::TextureView,
    bloom_b_tex: wgpu::Texture,
    bloom_b_view: wgpu::TextureView,
    final_tex: wgpu::Texture,
    final_view: wgpu::TextureView,
}

struct GpuVfxMesh {
    vbuf: wgpu::Buffer,
    ibuf: wgpu::Buffer,
    index_count: u32,
}

struct Pipelines {
    sprite_layout: wgpu::BindGroupLayout,
    geom_layout: wgpu::BindGroupLayout,
    mesh_layout: wgpu::BindGroupLayout,
    bright_layout: wgpu::BindGroupLayout,
    blur_layout: wgpu::BindGroupLayout,
    composite_layout: wgpu::BindGroupLayout,
    sprite_additive: wgpu::RenderPipeline,
    sprite_alpha: wgpu::RenderPipeline,
    mesh_opaque: wgpu::RenderPipeline,
    mesh_additive: wgpu::RenderPipeline,
    ribbon_additive: wgpu::RenderPipeline,
    ribbon_alpha: wgpu::RenderPipeline,
    bright: wgpu::RenderPipeline,
    blur: wgpu::RenderPipeline,
    composite: wgpu::RenderPipeline,
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct MeshMaterialUniform {
    /// x = has_baked_maps, y = relief_disp, z = normal_strength, w = clearcoat
    p0: [f32; 4],
    /// x = clearcoat_rough, y = sheen, z = iridescence, w = film_thickness_nm
    p1: [f32; 4],
    /// x = transmission, y = ior, z = dispersion, w = sss
    p2: [f32; 4],
    /// rgb = sss_color, w = emissive_gain
    p3: [f32; 4],
    /// rgb = sheen_color, w = is_custom_wgsl
    p4: [f32; 4],
}

struct DefaultMeshMaps {
    _albedo: wgpu::Texture,
    albedo_view: wgpu::TextureView,
    _hmo: wgpu::Texture,
    hmo_view: wgpu::TextureView,
    _normal: wgpu::Texture,
    normal_view: wgpu::TextureView,
    _emissive: wgpu::Texture,
    emissive_view: wgpu::TextureView,
}

struct CachedMeshMaterial {
    targets: material::BakeTargets,
    custom_pipe: Option<wgpu::RenderPipeline>,
    custom_compiled: bool,
    last_bake_key: Option<u64>,
    last_use: u64,
}

const MAX_BAKED_MESH_MATERIALS: usize = 16;
const MESH_BAKE_SIZE: u32 = 512;

fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut h = 0xcbf29ce484222325u64;
    for &b in bytes {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

/// Quantized hash of the parameters that feed the baked PBR maps. Optical-only uniforms
/// (clearcoat, sheen, iridescence…) are intentionally excluded so slider tweaks reuse the bake.
fn mesh_bake_param_hash(params: &MaterialParams) -> u64 {
    let q = |v: f32| (v * 1000.0).round() as i32 as u32 as u64;
    let mut h = 0xcbf29ce484222325u64;
    for v in [
        q(params.uv_scale),
        q(params.roughness_mult),
        q(params.metallic_bias),
        q(params.emissive_gain),
        q(params.relief),
        q(params.photo_patch_blend),
        q(params.anim_speed),
    ] {
        h ^= v;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn mesh_bake_key(shader_id: u32, use_custom: bool, params: &MaterialParams, t_quant: u32) -> u64 {
    let mut h = 0xcbf29ce484222325u64;
    for v in [shader_id as u64, use_custom as u64, mesh_bake_param_hash(params), t_quant as u64] {
        h ^= v;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

/// Shared bake-cache key for `MaterialRenderer` and VFX mesh emitters: the same bake-affecting
/// parameter hash, 30 Hz animation quantization, and a map-size component.
pub(crate) fn material_bake_key(map_size: u32, shader_id: u32, use_custom: bool, params: &MaterialParams, t_quant: u32) -> u64 {
    let mut h = mesh_bake_key(shader_id, use_custom, params, t_quant);
    h ^= map_size as u64;
    h.wrapping_mul(0x100000001b3)
}

/// Effective material parameters for a mesh emitter: catalog defaults with saved
/// `material_optical` overrides applied, or the catalog-0 fallback for custom WGSL.
fn mesh_material_params(
    mat_id: &str,
    custom_wgsl: Option<&str>,
    optical: Option<&MaterialOptical>,
) -> Option<MaterialParams> {
    let mut params = find_material(mat_id)
        .map(MaterialParams::from_spec)
        .or_else(|| custom_wgsl.map(|_| MaterialParams::from_spec(&MATERIALS[0])))?;
    if let Some(o) = optical {
        params.apply_optical(o);
    }
    Some(params)
}

/// Cache key for one material's baked map set: material id, optional custom WGSL hash, and
/// the bake-affecting parameter hash (which includes the optical fields that feed the maps,
/// such as uv_scale, relief, roughness_mult, metallic_bias, emissive_gain and anim_speed).
/// Emitters that need different baked maps get separate targets instead of re-baking a
/// shared target every frame; optical-only uniform tweaks still share one bake.
fn mesh_material_cache_key(mat_id: &str, custom_wgsl: Option<&str>, params: &MaterialParams) -> String {
    let bake = mesh_bake_param_hash(params);
    match custom_wgsl {
        Some(code) => format!("custom:{mat_id}:{:016x}:{bake:016x}", fnv1a64(code.as_bytes())),
        None => format!("{mat_id}:{bake:016x}"),
    }
}

struct CpuEmitterBuffers {
    capacity: u32,
    pos_age: wgpu::Buffer,
    vel_life: wgpu::Buffer,
    aux: wgpu::Buffer,
}

/// Offscreen HDR multi-pass renderer supporting procedural/custom sprites, 3D ribbons,
/// multi-branch spectral lightning beams, GPU-instanced PBR/optical 3D meshes, and AgX bloom.
pub struct EffectRenderer {
    pipelines: Pipelines,
    sampler: wgpu::Sampler,
    repeat_sampler: wgpu::Sampler,
    targets: Option<Targets>,
    cpu_buffers: HashMap<String, CpuEmitterBuffers>,
    /// 1x1 white texture bound for procedural sprites (created on first render).
    default_view: Option<wgpu::TextureView>,
    default_mesh_maps: Option<DefaultMeshMaps>,
    material_baker: Option<MaterialRenderer>,
    baked_materials: HashMap<String, CachedMeshMaterial>,
    bake_tick: u64,
    textures: HashMap<String, GpuSpriteTexture>,
    vfx_meshes: HashMap<u32, GpuVfxMesh>,
    pub last_stats: RenderPassStats,
}

struct GpuSpriteTexture {
    _tex: wgpu::Texture,
    view: wgpu::TextureView,
}

fn make_target(device: &wgpu::Device, label: &str, w: u32, h: u32, format: wgpu::TextureFormat, usage: wgpu::TextureUsages) -> (wgpu::Texture, wgpu::TextureView) {
    let tex = device.create_texture(&wgpu::TextureDescriptor {
        label: Some(label),
        size: wgpu::Extent3d { width: w.max(1), height: h.max(1), depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage,
        view_formats: &[],
    });
    let view = tex.create_view(&wgpu::TextureViewDescriptor::default());
    (tex, view)
}

fn texture_entry(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: true }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
        count: None,
    }
}

fn sampler_entry(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
        count: None,
    }
}

fn fs_uniform_entry(binding: u32, min_size: u64) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Buffer {
            ty: wgpu::BufferBindingType::Uniform,
            has_dynamic_offset: false,
            min_binding_size: NonZeroU64::new(min_size),
        },
        count: None,
    }
}

fn make_fullscreen_pipeline(device: &wgpu::Device, label: &str, layout: &wgpu::PipelineLayout, module: &wgpu::ShaderModule, format: wgpu::TextureFormat) -> wgpu::RenderPipeline {
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(label),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module,
            entry_point: Some("vs_main"),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            buffers: &[],
        },
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        fragment: Some(wgpu::FragmentState {
            module,
            entry_point: Some("fs_main"),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            targets: &[Some(wgpu::ColorTargetState { format, blend: None, write_mask: wgpu::ColorWrites::ALL })],
        }),
        multiview: None,
        cache: None,
    })
}

impl EffectRenderer {
    pub fn new(device: &wgpu::Device) -> Self {
        let sprite_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.sprite.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(SPRITE_WGSL)),
        });
        let mesh_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.mesh_vfx.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Owned(compose_shader(&[PBR_COMMON_WGSL], MESH_VFX_WGSL))),
        });
        let ribbon_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.ribbon_vfx.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(RIBBON_VFX_WGSL)),
        });
        let bright_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.bright.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(BRIGHT_WGSL)),
        });
        let blur_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.blur.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(BLUR_WGSL)),
        });
        let composite_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.composite.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Owned(compose_shader(&[TONEMAP_WGSL], COMPOSITE_WGSL))),
        });

        let storage_read = |binding: u32| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Storage { read_only: true },
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        };
        let render_u_entry = wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: NonZeroU64::new(std::mem::size_of::<RenderUniform>() as u64),
            },
            count: None,
        };
        let vf = wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT;
        let sprite_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.sprite.bgl"),
            entries: &[render_u_entry, storage_read(1), storage_read(2), storage_read(3), texture_entry(4), sampler_entry(5)],
        });
        let geom_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.geom.bgl"),
            entries: &[render_u_entry, storage_read(1), storage_read(2), storage_read(3)],
        });
        let mesh_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.mesh.bgl"),
            entries: &[
                render_u_entry,
                storage_read(1),
                storage_read(2),
                storage_read(3),
                texture_entry(4),
                wgpu::BindGroupLayoutEntry {
                    binding: 5,
                    visibility: vf,
                    ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: true }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
                    count: None,
                },
                texture_entry(6),
                texture_entry(7),
                wgpu::BindGroupLayoutEntry {
                    binding: 8,
                    visibility: vf,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 9,
                    visibility: vf,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: NonZeroU64::new(std::mem::size_of::<MeshMaterialUniform>() as u64),
                    },
                    count: None,
                },
            ],
        });
        let bright_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.bright.bgl"),
            entries: &[sampler_entry(0), texture_entry(1), fs_uniform_entry(2, std::mem::size_of::<BrightUniform>() as u64)],
        });
        let blur_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.blur.bgl"),
            entries: &[sampler_entry(0), texture_entry(1), fs_uniform_entry(2, std::mem::size_of::<BlurUniform>() as u64)],
        });
        let composite_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.composite.bgl"),
            entries: &[
                sampler_entry(0),
                texture_entry(1),
                texture_entry(2),
                fs_uniform_entry(3, std::mem::size_of::<CompositeUniform>() as u64),
            ],
        });

        let sprite_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.sprite.pl"),
            bind_group_layouts: &[&sprite_layout],
            push_constant_ranges: &[],
        });
        let geom_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.geom.pl"),
            bind_group_layouts: &[&geom_layout],
            push_constant_ranges: &[],
        });
        let mesh_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.mesh.pl"),
            bind_group_layouts: &[&mesh_layout],
            push_constant_ranges: &[],
        });
        let bright_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.bright.pl"),
            bind_group_layouts: &[&bright_layout],
            push_constant_ranges: &[],
        });
        let blur_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.blur.pl"),
            bind_group_layouts: &[&blur_layout],
            push_constant_ranges: &[],
        });
        let composite_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.composite.pl"),
            bind_group_layouts: &[&composite_layout],
            push_constant_ranges: &[],
        });

        let depth_read = Some(wgpu::DepthStencilState {
            format: wgpu::TextureFormat::Depth32Float,
            depth_write_enabled: false,
            depth_compare: wgpu::CompareFunction::LessEqual,
            stencil: wgpu::StencilState::default(),
            bias: wgpu::DepthBiasState::default(),
        });
        let depth_write = Some(wgpu::DepthStencilState {
            format: wgpu::TextureFormat::Depth32Float,
            depth_write_enabled: true,
            depth_compare: wgpu::CompareFunction::LessEqual,
            stencil: wgpu::StencilState::default(),
            bias: wgpu::DepthBiasState::default(),
        });

        let make_sprite = |label: &str, module: &wgpu::ShaderModule, layout: &wgpu::PipelineLayout, blend: wgpu::BlendState| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(layout),
                vertex: wgpu::VertexState {
                    module,
                    entry_point: Some("vs_main"),
                    compilation_options: wgpu::PipelineCompilationOptions::default(),
                    buffers: &[],
                },
                primitive: wgpu::PrimitiveState { topology: wgpu::PrimitiveTopology::TriangleList, cull_mode: None, ..Default::default() },
                depth_stencil: depth_read.clone(),
                multisample: wgpu::MultisampleState::default(),
                fragment: Some(wgpu::FragmentState {
                    module,
                    entry_point: Some("fs_main"),
                    compilation_options: wgpu::PipelineCompilationOptions::default(),
                    targets: &[Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba16Float, blend: Some(blend), write_mask: wgpu::ColorWrites::ALL })],
                }),
                multiview: None,
                cache: None,
            })
        };
        let mesh_vlayout = wgpu::VertexBufferLayout {
            array_stride: std::mem::size_of::<MaterialVertex>() as u64,
            step_mode: wgpu::VertexStepMode::Vertex,
            attributes: &[
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 0, shader_location: 0 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 12, shader_location: 1 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 24, shader_location: 2 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x2, offset: 40, shader_location: 3 },
            ],
        };
        let make_mesh = |label: &str, blend: wgpu::BlendState, write_depth: bool| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&mesh_pl),
                vertex: wgpu::VertexState {
                    module: &mesh_module,
                    entry_point: Some("vs_main"),
                    compilation_options: wgpu::PipelineCompilationOptions::default(),
                    buffers: &[mesh_vlayout.clone()],
                },
                primitive: wgpu::PrimitiveState { topology: wgpu::PrimitiveTopology::TriangleList, cull_mode: None, ..Default::default() },
                depth_stencil: if write_depth { depth_write.clone() } else { depth_read.clone() },
                multisample: wgpu::MultisampleState::default(),
                fragment: Some(wgpu::FragmentState {
                    module: &mesh_module,
                    entry_point: Some("fs_main"),
                    compilation_options: wgpu::PipelineCompilationOptions::default(),
                    targets: &[Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba16Float, blend: Some(blend), write_mask: wgpu::ColorWrites::ALL })],
                }),
                multiview: None,
                cache: None,
            })
        };
        let additive = wgpu::BlendState {
            color: wgpu::BlendComponent { src_factor: wgpu::BlendFactor::One, dst_factor: wgpu::BlendFactor::One, operation: wgpu::BlendOperation::Add },
            alpha: wgpu::BlendComponent { src_factor: wgpu::BlendFactor::One, dst_factor: wgpu::BlendFactor::One, operation: wgpu::BlendOperation::Add },
        };
        let sprite_additive = make_sprite("wanga.sprite.additive", &sprite_module, &sprite_pl, additive);
        let sprite_alpha = make_sprite("wanga.sprite.alpha", &sprite_module, &sprite_pl, wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING);
        let ribbon_additive = make_sprite("wanga.ribbon.additive", &ribbon_module, &geom_pl, additive);
        let ribbon_alpha = make_sprite("wanga.ribbon.alpha", &ribbon_module, &geom_pl, wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING);
        let mesh_opaque = make_mesh("wanga.mesh.opaque", wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING, true);
        let mesh_additive = make_mesh("wanga.mesh.additive", additive, false);
        let bright = make_fullscreen_pipeline(device, "wanga.bright.pipeline", &bright_pl, &bright_module, wgpu::TextureFormat::Rgba16Float);
        let blur = make_fullscreen_pipeline(device, "wanga.blur.pipeline", &blur_pl, &blur_module, wgpu::TextureFormat::Rgba16Float);
        let composite = make_fullscreen_pipeline(device, "wanga.composite.pipeline", &composite_pl, &composite_module, wgpu::TextureFormat::Rgba8UnormSrgb);
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("wanga.linear.clamp"),
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            address_mode_w: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });
        let repeat_sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("wanga.linear.repeat"),
            address_mode_u: wgpu::AddressMode::Repeat,
            address_mode_v: wgpu::AddressMode::Repeat,
            address_mode_w: wgpu::AddressMode::Repeat,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });
        Self {
            pipelines: Pipelines {
                sprite_layout,
                geom_layout,
                mesh_layout,
                bright_layout,
                blur_layout,
                composite_layout,
                sprite_additive,
                sprite_alpha,
                mesh_opaque,
                mesh_additive,
                ribbon_additive,
                ribbon_alpha,
                bright,
                blur,
                composite,
            },
            sampler,
            repeat_sampler,
            targets: None,
            cpu_buffers: HashMap::new(),
            default_view: None,
            default_mesh_maps: None,
            material_baker: None,
            baked_materials: HashMap::new(),
            bake_tick: 0,
            textures: HashMap::new(),
            vfx_meshes: HashMap::new(),
            last_stats: RenderPassStats::default(),
        }
    }

    fn ensure_default_texture(&mut self, device: &wgpu::Device, queue: &wgpu::Queue) {
        if self.default_view.is_some() {
            return;
        }
        let (tex, view) = make_target(device, "wanga.sprite.white", 1, 1, wgpu::TextureFormat::Rgba8UnormSrgb, wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST);
        queue.write_texture(
            wgpu::TexelCopyTextureInfo { texture: &tex, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            &[255u8; 4],
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(4), rows_per_image: Some(1) },
            wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 },
        );
        self.default_view = Some(view);
    }

    /// Load `textures/<alias>.png` for every texture asset in `doc`, relative to `base_dir`
    /// (normally the folder that contains the `.wfx.json`). Missing or invalid textures are
    /// reported as warnings and leave the built-in procedural sprite in place.
    pub fn load_doc_textures(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        doc: &EffectDoc,
        base_dir: &Path,
    ) -> Vec<String> {
        let mut warnings = Vec::new();
        for asset in &doc.assets {
            if !asset.is_texture() {
                continue;
            }
            let path = base_dir.join("textures").join(format!("{}.png", asset.alias));
            match SpriteTexture::from_png(&path, asset.grid.unwrap_or([1, 1])) {
                Ok(tex) => self.set_texture(device, queue, &asset.alias, &tex),
                Err(e) => warnings.push(format!("texture '{}' not loaded from {}: {e}", asset.alias, path.display())),
            }
        }
        warnings
    }

    /// Upload (or replace) a custom sprite / flipbook texture bound to emitters by alias.
    pub fn set_texture(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, alias: &str, tex: &SpriteTexture) {
        let size = wgpu::Extent3d { width: tex.width, height: tex.height, depth_or_array_layers: 1 };
        let gpu_tex = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("wanga.sprite.texture"),
            size,
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8UnormSrgb,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        queue.write_texture(
            wgpu::TexelCopyTextureInfo { texture: &gpu_tex, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            &tex.pixels,
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(tex.width * 4), rows_per_image: Some(tex.height) },
            size,
        );
        let view = gpu_tex.create_view(&wgpu::TextureViewDescriptor::default());
        self.textures.insert(alias.to_string(), GpuSpriteTexture { _tex: gpu_tex, view });
    }

    pub fn remove_texture(&mut self, alias: &str) {
        self.textures.remove(alias);
    }

    pub fn has_texture(&self, alias: &str) -> bool {
        self.textures.contains_key(alias)
    }

    fn ensure_default_mesh_maps(&mut self, device: &wgpu::Device, queue: &wgpu::Queue) {
        if self.default_mesh_maps.is_some() {
            return;
        }
        let mk = |label: &str, px: [u8; 4]| {
            let (t, v) = make_target(device, label, 1, 1, wgpu::TextureFormat::Rgba8Unorm, wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST);
            queue.write_texture(
                wgpu::TexelCopyTextureInfo { texture: &t, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
                &px,
                wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(4), rows_per_image: Some(1) },
                wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 },
            );
            (t, v)
        };
        let (_albedo, albedo_view) = mk("wanga.mesh.default.ar", [255, 255, 255, 128]);
        let (_hmo, hmo_view) = mk("wanga.mesh.default.hmo", [128, 0, 0, 255]);
        let (_normal, normal_view) = mk("wanga.mesh.default.nao", [128, 128, 255, 255]);
        let (_emissive, emissive_view) = mk("wanga.mesh.default.em", [0, 0, 0, 255]);
        self.default_mesh_maps = Some(DefaultMeshMaps { _albedo, albedo_view, _hmo, hmo_view, _normal, normal_view, _emissive, emissive_view });
    }

    /// `pinned` holds every cache key needed by the current frame so an eviction during the
    /// pre-ensure loop can never drop a map set that a later emitter in the same frame uses.
    fn ensure_baked_mesh_material(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        mat_id: &str,
        custom_wgsl: Option<&str>,
        optical: Option<&MaterialOptical>,
        time: f32,
        pinned: &HashSet<String>,
    ) -> Option<(String, MeshMaterialUniform, bool)> {
        let mut params = mesh_material_params(mat_id, custom_wgsl, optical)?;
        let spec = params.spec();
        let wants_custom = custom_wgsl.is_some();
        params.custom_wgsl_enabled = wants_custom;
        let cache_key = mesh_material_cache_key(mat_id, custom_wgsl, &params);

        self.bake_tick = self.bake_tick.wrapping_add(1);
        let tick = self.bake_tick;
        let baker = self.material_baker.get_or_insert_with(|| MaterialRenderer::new(device));

        if !self.baked_materials.contains_key(&cache_key) && self.baked_materials.len() >= MAX_BAKED_MESH_MATERIALS {
            if let Some(evict) = self.baked_materials.iter()
                .filter(|(k, _)| !pinned.contains(*k))
                .min_by_key(|(_, v)| v.last_use)
                .map(|(k, _)| k.clone())
            {
                self.baked_materials.remove(&evict);
            }
        }
        let entry = self.baked_materials.entry(cache_key.clone()).or_insert_with(|| CachedMeshMaterial {
            targets: material::BakeTargets::new(device, MESH_BAKE_SIZE),
            custom_pipe: None,
            custom_compiled: false,
            last_bake_key: None,
            last_use: tick,
        });
        entry.last_use = tick;

        if wants_custom && !entry.custom_compiled {
            entry.custom_compiled = true;
            if let Some(code) = custom_wgsl {
                match baker.compile_surface_pipeline(device, code) {
                    Ok(pipe) => {
                        entry.custom_pipe = Some(pipe);
                        entry.last_bake_key = None;
                    }
                    Err(e) => eprintln!("warning: custom mesh material '{mat_id}' failed to compile: {e}"),
                }
            }
        }

        let use_custom = wants_custom && entry.custom_pipe.is_some();
        let shader_id = if use_custom { 99u32 } else { spec.shader_id };
        let anim_t = time * params.anim_speed;
        let t_quant = if params.anim_speed > 0.001 || use_custom { (anim_t * 30.0).round() as u32 } else { 0 };
        let key = mesh_bake_key(shader_id, use_custom, &params, t_quant);
        let mut baked = false;
        if entry.last_bake_key != Some(key) {
            baker.bake_into(device, queue, &entry.targets, entry.custom_pipe.as_ref(), &params, time);
            entry.last_bake_key = Some(key);
            baked = true;
        }

        let mu = MeshMaterialUniform {
            p0: [
                1.0,
                // `mesh_vfx.wgsl` applies the shared 0.42 displacement factor once, matching
                // the Material Lab preview (`MaterialRenderer::render_3d`).
                spec.depth * params.relief,
                (0.95 * params.relief).clamp(0.0, 2.5),
                params.clearcoat,
            ],
            p1: [params.clearcoat_rough.clamp(0.03, 0.9), params.sheen, params.iridescence, params.film_thickness_nm],
            p2: [params.transmission, params.ior, params.dispersion, params.sss],
            p3: [spec.sss_color[0], spec.sss_color[1], spec.sss_color[2], params.emissive_gain],
            p4: [spec.sheen_color[0], spec.sheen_color[1], spec.sheen_color[2], if use_custom { 1.0 } else { 0.0 }],
        };
        Some((cache_key, mu, baked))
    }

    fn ensure_vfx_mesh(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, kind: MeshKind) -> u32 {
        let code = kind.code();
        if !self.vfx_meshes.contains_key(&code) {
            let data: MeshData = match kind {
                MeshKind::Orb => build_uv_sphere(24, 36, 1.0),
                MeshKind::Crystal => build_single_crystal_shard(),
                MeshKind::Block => build_beveled_block(0.85, 0.24, 0.42),
                MeshKind::Ring => build_torus_ring(64, 16, 1.0, 0.032),
                MeshKind::Tentacle => build_tentacle_mesh(32, 14),
                MeshKind::Monolith => build_calibration_ball(false),
                MeshKind::Torus => build_torus_knot(96, 20),
            };
            let vbytes = bytemuck::cast_slice(&data.vertices);
            let ibytes = bytemuck::cast_slice(&data.indices);
            let vbuf = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("wanga.vfx.mesh.v"),
                size: vbytes.len().max(16) as u64,
                usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            let ibuf = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("wanga.vfx.mesh.i"),
                size: ibytes.len().max(16) as u64,
                usage: wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            queue.write_buffer(&vbuf, 0, vbytes);
            queue.write_buffer(&ibuf, 0, ibytes);
            self.vfx_meshes.insert(code, GpuVfxMesh { vbuf, ibuf, index_count: data.indices.len() as u32 });
        }
        code
    }

    fn ensure_targets(&mut self, device: &wgpu::Device, width: u32, height: u32) {
        let width = width.max(1);
        let height = height.max(1);
        if let Some(t) = &self.targets {
            if t.width == width && t.height == height {
                return;
            }
        }
        let hdr_usage = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING;
        let (scene_tex, scene_view) = make_target(device, "wanga.scene", width, height, wgpu::TextureFormat::Rgba16Float, hdr_usage);
        let (depth_tex, depth_view) = make_target(device, "wanga.scene.depth", width, height, wgpu::TextureFormat::Depth32Float, wgpu::TextureUsages::RENDER_ATTACHMENT);
        let bloom_w = (width / 2).max(1);
        let bloom_h = (height / 2).max(1);
        let (bloom_a_tex, bloom_a_view) = make_target(device, "wanga.bloom_a", bloom_w, bloom_h, wgpu::TextureFormat::Rgba16Float, hdr_usage);
        let (bloom_b_tex, bloom_b_view) = make_target(device, "wanga.bloom_b", bloom_w, bloom_h, wgpu::TextureFormat::Rgba16Float, hdr_usage);
        let (final_tex, final_view) = make_target(
            device,
            "wanga.final",
            width,
            height,
            wgpu::TextureFormat::Rgba8UnormSrgb,
            wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_SRC,
        );
        self.targets = Some(Targets {
            width,
            height,
            bloom_w,
            bloom_h,
            scene_tex,
            scene_view,
            depth_tex,
            depth_view,
            bloom_a_tex,
            bloom_a_view,
            bloom_b_tex,
            bloom_b_view,
            final_tex,
            final_view,
        });
    }

    fn ensure_cpu_buffers<'a>(&'a mut self, device: &wgpu::Device, queue: &wgpu::Queue, id: &str, capacity: u32, pos_age: &[f32], vel_life: &[f32], aux: &[f32]) -> &'a CpuEmitterBuffers {
        let need = capacity > 0 && !self.cpu_buffers.get(id).is_some_and(|b| b.capacity == capacity);
        if need {
            let size = capacity as u64 * 16;
            let make = |label: String| {
                device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some(&label),
                    size,
                    usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            };
            let buffers = CpuEmitterBuffers {
                capacity,
                pos_age: make(format!("wanga.cpu.{id}.pos_age")),
                vel_life: make(format!("wanga.cpu.{id}.vel_life")),
                aux: make(format!("wanga.cpu.{id}.aux")),
            };
            self.cpu_buffers.insert(id.to_string(), buffers);
        }
        let b = self.cpu_buffers.get(id).expect("cpu buffers were just ensured");
        queue.write_buffer(&b.pos_age, 0, bytemuck::cast_slice(pos_age));
        queue.write_buffer(&b.vel_life, 0, bytemuck::cast_slice(vel_life));
        queue.write_buffer(&b.aux, 0, bytemuck::cast_slice(aux));
        b
    }

    /// Render one frame into the internal HDR targets and final sRGB texture.
    #[allow(clippy::too_many_arguments)]
    pub fn render(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, doc: &EffectDoc, source: FrameSource<'_>, settings: &RenderSettings) {
        let width = settings.width.max(1);
        let height = settings.height.max(1);
        self.ensure_targets(device, width, height);
        let aspect = width as f32 / height as f32;
        let cam = &settings.camera;
        let view = cam.view();
        let proj = cam.proj(aspect);
        let view_proj = proj * view;
        let eye = cam.eye();

        struct DrawItem {
            node_index: usize,
            id: String,
            capacity: u32,
            kind: RendererKind,
            blend: BlendMode,
            mesh: MeshKind,
            trail_segments: u32,
            branch_depth: u32,
        }
        let mut items: Vec<DrawItem> = Vec::new();
        let mut stats = RenderPassStats::default();
        for (node_index, node) in doc.nodes.iter().enumerate() {
            let Some(em) = node.as_emitter() else { continue };
            if !em.enabled || !em.visible {
                continue;
            }
            if let Some(solo) = &settings.solo_emitter {
                if &em.id != solo {
                    continue;
                }
            }
            if settings.hidden_emitters.iter().any(|h| h == &em.id) {
                continue;
            }
            let capacity = match &source {
                FrameSource::Cpu(frame) => frame.emitters.iter().find(|e| e.id == em.id && e.capacity > 0).map(|e| e.capacity),
                FrameSource::Gpu(emitters) => emitters.iter().find(|e| e.id == em.id && e.capacity > 0).map(|e| e.capacity),
            };
            let Some(capacity) = capacity else {
                continue;
            };
            match em.renderer.kind {
                RendererKind::Sprite => stats.sprite_emitters += 1,
                RendererKind::Ribbon => stats.ribbon_emitters += 1,
                RendererKind::Beam => stats.beam_emitters += 1,
                RendererKind::Mesh => stats.mesh_emitters += 1,
            }
            items.push(DrawItem {
                node_index,
                id: em.id.clone(),
                capacity,
                kind: em.renderer.kind,
                blend: em.renderer.blend,
                mesh: em.renderer.mesh,
                trail_segments: em.renderer.effective_trail_segments(),
                branch_depth: em.renderer.effective_branch_depth(),
            });
        }
        // Order: 3D opaque/alpha meshes (write depth) -> 3D additive meshes -> alpha sprites/ribbons -> additive sprites/ribbons/beams.
        items.sort_by_key(|d| match (d.kind, d.blend) {
            (RendererKind::Mesh, BlendMode::Alpha) => 0u8,
            (RendererKind::Mesh, BlendMode::Additive) => 1u8,
            (_, BlendMode::Alpha) => 2u8,
            (_, BlendMode::Additive) => 3u8,
        });

        enum PreparedDraw {
            Sprite { blend: BlendMode, capacity: u32, bg: wgpu::BindGroup },
            Mesh { blend: BlendMode, capacity: u32, mesh_code: u32, bg: wgpu::BindGroup },
            RibbonOrBeam { blend: BlendMode, capacity: u32, vertex_count: u32, bg: wgpu::BindGroup },
        }

        // Pre-ensure 3D meshes and baked PBR/custom-WGSL material maps needed this frame.
        let pinned: HashSet<String> = items.iter().filter(|it| it.kind == RendererKind::Mesh).filter_map(|it| {
            let em = doc.nodes.get(it.node_index)?.as_emitter()?;
            let mat = em.renderer.material.as_deref();
            let wgsl = em.renderer.material_wgsl.as_deref();
            if mat.is_none() && wgsl.is_none() {
                return None;
            }
            let mat_id = mat.unwrap_or("custom_wgsl");
            let params = mesh_material_params(mat_id, wgsl, em.renderer.material_optical.as_ref())?;
            Some(mesh_material_cache_key(mat_id, wgsl, &params))
        }).collect();
        let mut mesh_mats: Vec<Option<(String, MeshMaterialUniform, bool)>> = vec![None; items.len()];
        let mut mesh_bakes = 0u32;
        for (idx, item) in items.iter().enumerate() {
            if item.kind == RendererKind::Mesh {
                let _ = self.ensure_vfx_mesh(device, queue, item.mesh);
                if let Some(em) = doc.nodes.get(item.node_index).and_then(|n| n.as_emitter()) {
                    if em.renderer.material.is_some() || em.renderer.material_wgsl.is_some() {
                        let mat_id = em.renderer.material.as_deref().unwrap_or("custom_wgsl");
                        mesh_mats[idx] = self.ensure_baked_mesh_material(
                            device,
                            queue,
                            mat_id,
                            em.renderer.material_wgsl.as_deref(),
                            em.renderer.material_optical.as_ref(),
                            settings.time,
                            &pinned,
                        );
                        if mesh_mats[idx].as_ref().is_some_and(|(_, _, baked)| *baked) {
                            mesh_bakes += 1;
                        }
                    }
                }
            }
        }
        stats.mesh_bakes = mesh_bakes;
        self.last_stats = stats;

        // Prepare per-emitter GPU resources before recording passes.
        let mut prepared: Vec<PreparedDraw> = Vec::with_capacity(items.len());
        let mut cpu_data: HashMap<String, (Vec<f32>, Vec<f32>, Vec<f32>)> = HashMap::new();
        if let FrameSource::Cpu(frame) = &source {
            for ef in &frame.emitters {
                let cap = ef.capacity as usize;
                let mut pos_age = Vec::with_capacity(cap * 4);
                let mut vel_life = Vec::with_capacity(cap * 4);
                let mut aux = Vec::with_capacity(cap * 4);
                for p in ef.slots.iter().take(cap) {
                    pos_age.extend_from_slice(&[p.pos[0], p.pos[1], p.pos[2], if p.is_alive() { p.age } else { -1.0 }]);
                    vel_life.extend_from_slice(&[p.vel[0], p.vel[1], p.vel[2], p.lifetime]);
                    aux.extend_from_slice(&[p.size, p.seed, p.spawn_index as f32, 0.0]);
                }
                cpu_data.insert(ef.id.clone(), (pos_age, vel_life, aux));
            }
            for (id, (pa, vl, ax)) in &cpu_data {
                let cap = (pa.len() / 4) as u32;
                if cap > 0 {
                    let _ = self.ensure_cpu_buffers(device, queue, id, cap, pa, vl, ax);
                }
            }
        }
        let mut keep_alive: Vec<wgpu::Buffer> = Vec::new();
        self.ensure_default_texture(device, queue);
        self.ensure_default_mesh_maps(device, queue);
        let default_view = self.default_view.as_ref().expect("default sprite texture ensured");
        let default_maps = self.default_mesh_maps.as_ref().expect("default mesh maps ensured");
        for (idx, item) in items.iter().enumerate() {
            let Some(em) = doc.nodes.get(item.node_index).and_then(|n| n.as_emitter()) else { continue };
            let mut u = pack_render_uniform(doc, em, view, view_proj, proj, eye, (width, height), settings.time, settings.intensity, settings.tint, 1.0);
            let mut tex_view = default_view;
            if item.kind == RendererKind::Sprite {
                if let Some(asset) = doc.emitter_texture(em) {
                    if let Some(gpu_tex) = self.textures.get(&asset.alias) {
                        bind_texture_uniform(&mut u, asset.grid.unwrap_or([1, 1]), asset.kind == "flipbook");
                        tex_view = &gpu_tex.view;
                    }
                }
            } else if item.kind == RendererKind::Mesh {
                // Pack material shader_id in params2[3] (default 99 = universal PBR).
                u.params2[3] = em.renderer.material.as_deref().map(|id| material_index(id) as f32).unwrap_or(99.0);
            } else {
                // Ribbon or Beam: pack segment count in params2[3], mode (0 ribbon / 1 beam) in counts[2].
                let segs = item.trail_segments;
                u.params2[3] = segs as f32;
                u.counts[2] = if item.kind == RendererKind::Beam { 1.0 } else { 0.0 };
            }
            let ubuf = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("wanga.render.uniform"),
                size: std::mem::size_of::<RenderUniform>() as u64,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            queue.write_buffer(&ubuf, 0, bytemuck::bytes_of(&u));

            let (pa_buf, vl_buf, ax_buf) = match &source {
                FrameSource::Cpu(_) => {
                    let Some(b) = self.cpu_buffers.get(&item.id) else { continue };
                    (&b.pos_age, &b.vel_life, &b.aux)
                }
                FrameSource::Gpu(emitters) => {
                    let Some(g) = emitters.iter().find(|e| e.id == item.id) else { continue };
                    g.buffers()
                }
            };

            if item.kind == RendererKind::Sprite {
                let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("wanga.sprite.bg"),
                    layout: &self.pipelines.sprite_layout,
                    entries: &[
                        wgpu::BindGroupEntry { binding: 0, resource: ubuf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 1, resource: pa_buf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 2, resource: vl_buf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 3, resource: ax_buf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 4, resource: wgpu::BindingResource::TextureView(tex_view) },
                        wgpu::BindGroupEntry { binding: 5, resource: wgpu::BindingResource::Sampler(&self.sampler) },
                    ],
                });
                prepared.push(PreparedDraw::Sprite { blend: item.blend, capacity: item.capacity, bg });
            } else if item.kind == RendererKind::Mesh {
                let (ar_v, hmo_v, nao_v, em_v, mu) = match &mesh_mats[idx] {
                    Some((cache_key, mu, _)) => {
                        let cached = self.baked_materials.get(cache_key).expect("baked material ensured");
                        (&cached.targets.albedo_view, &cached.targets.hmo_view, &cached.targets.normal_ao_view, &cached.targets.emissive_view, *mu)
                    }
                    None => (
                        &default_maps.albedo_view,
                        &default_maps.hmo_view,
                        &default_maps.normal_view,
                        &default_maps.emissive_view,
                        MeshMaterialUniform { p0: [0.0; 4], p1: [0.0; 4], p2: [0.0; 4], p3: [0.0; 4], p4: [0.0; 4] },
                    ),
                };
                let mbuf = uniform_buf(device, "wanga.mesh.mat.u", &mu);
                let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("wanga.mesh.bg"),
                    layout: &self.pipelines.mesh_layout,
                    entries: &[
                        wgpu::BindGroupEntry { binding: 0, resource: ubuf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 1, resource: pa_buf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 2, resource: vl_buf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 3, resource: ax_buf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 4, resource: wgpu::BindingResource::TextureView(ar_v) },
                        wgpu::BindGroupEntry { binding: 5, resource: wgpu::BindingResource::TextureView(hmo_v) },
                        wgpu::BindGroupEntry { binding: 6, resource: wgpu::BindingResource::TextureView(nao_v) },
                        wgpu::BindGroupEntry { binding: 7, resource: wgpu::BindingResource::TextureView(em_v) },
                        wgpu::BindGroupEntry { binding: 8, resource: wgpu::BindingResource::Sampler(&self.repeat_sampler) },
                        wgpu::BindGroupEntry { binding: 9, resource: mbuf.as_entire_binding() },
                    ],
                });
                keep_alive.push(mbuf);
                prepared.push(PreparedDraw::Mesh { blend: item.blend, capacity: item.capacity, mesh_code: item.mesh.code(), bg });
            } else {
                let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("wanga.geom.bg"),
                    layout: &self.pipelines.geom_layout,
                    entries: &[
                        wgpu::BindGroupEntry { binding: 0, resource: ubuf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 1, resource: pa_buf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 2, resource: vl_buf.as_entire_binding() },
                        wgpu::BindGroupEntry { binding: 3, resource: ax_buf.as_entire_binding() },
                    ],
                });
                let segs = u.params2[3] as u32;
                let strands = if item.kind == RendererKind::Beam && item.branch_depth > 0 {
                    1 + (item.branch_depth * 2)
                } else {
                    1
                };
                prepared.push(PreparedDraw::RibbonOrBeam { blend: item.blend, capacity: item.capacity, vertex_count: segs * 6 * strands, bg });
            }
            keep_alive.push(ubuf);
        }

        let targets = self.targets.as_ref().expect("targets ensured");
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("wanga.render") });

        // 1. Scene pass: 3D instanced meshes + ribbons + branching beams + sprites with depth testing.
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("wanga.scene"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &targets.scene_view,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT), store: wgpu::StoreOp::Store },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &targets.depth_view,
                    depth_ops: Some(wgpu::Operations { load: wgpu::LoadOp::Clear(1.0), store: wgpu::StoreOp::Store }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            for draw in &prepared {
                match draw {
                    PreparedDraw::Sprite { blend, capacity, bg } => {
                        let pipeline = match blend {
                            BlendMode::Additive => &self.pipelines.sprite_additive,
                            BlendMode::Alpha => &self.pipelines.sprite_alpha,
                        };
                        pass.set_pipeline(pipeline);
                        pass.set_bind_group(0, bg, &[]);
                        pass.draw(0..6, 0..*capacity);
                    }
                    PreparedDraw::Mesh { blend, capacity, mesh_code, bg } => {
                        let Some(gm) = self.vfx_meshes.get(mesh_code) else { continue };
                        let pipeline = match blend {
                            BlendMode::Alpha => &self.pipelines.mesh_opaque,
                            BlendMode::Additive => &self.pipelines.mesh_additive,
                        };
                        pass.set_pipeline(pipeline);
                        pass.set_bind_group(0, bg, &[]);
                        pass.set_vertex_buffer(0, gm.vbuf.slice(..));
                        pass.set_index_buffer(gm.ibuf.slice(..), wgpu::IndexFormat::Uint32);
                        pass.draw_indexed(0..gm.index_count, 0, 0..*capacity);
                    }
                    PreparedDraw::RibbonOrBeam { blend, capacity, vertex_count, bg } => {
                        let pipeline = match blend {
                            BlendMode::Additive => &self.pipelines.ribbon_additive,
                            BlendMode::Alpha => &self.pipelines.ribbon_alpha,
                        };
                        pass.set_pipeline(pipeline);
                        pass.set_bind_group(0, bg, &[]);
                        pass.draw(0..*vertex_count, 0..*capacity);
                    }
                }
            }
        }

        // 2. Bloom chain.
        let make_fs_bind = |layout: &wgpu::BindGroupLayout, entries: &[wgpu::BindGroupEntry]| device.create_bind_group(&wgpu::BindGroupDescriptor { label: Some("wanga.fs.bind"), layout, entries });
        let sampler_binding = wgpu::BindingResource::Sampler(&self.sampler);

        // 2a. Bright pass scene -> bloom_a.
        let bright_u = BrightUniform { threshold: settings.bloom_threshold, knee: 0.35, intensity: 1.0, _pad: 0.0 };
        let bright_buf = uniform_buf(device, "wanga.bright.u", &bright_u);
        let bright_bg = make_fs_bind(
            &self.pipelines.bright_layout,
            &[
                wgpu::BindGroupEntry { binding: 0, resource: sampler_binding.clone() },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&targets.scene_view) },
                wgpu::BindGroupEntry { binding: 2, resource: bright_buf.as_entire_binding() },
            ],
        );
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("wanga.bright"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &targets.bloom_a_view,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT), store: wgpu::StoreOp::Store },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.pipelines.bright);
            pass.set_bind_group(0, &bright_bg, &[]);
            pass.draw(0..3, 0..1);
        }

        // 2b. Blur iterations (separable H/V).
        let bw = targets.bloom_w as f32;
        let bh = targets.bloom_h as f32;
        let blur_passes: [(bool, &wgpu::TextureView, &wgpu::TextureView, f32, &str); 4] = [
            (true, &targets.bloom_a_view, &targets.bloom_b_view, 1.0, "h1"),
            (false, &targets.bloom_b_view, &targets.bloom_a_view, 1.0, "v1"),
            (true, &targets.bloom_a_view, &targets.bloom_b_view, 2.2, "h2"),
            (false, &targets.bloom_b_view, &targets.bloom_a_view, 2.2, "v2"),
        ];
        for (horizontal, src_view, dst_view, radius, label) in blur_passes {
            let dir = if horizontal { [radius / bw, 0.0] } else { [0.0, radius / bh] };
            let bu = BlurUniform { dir, _pad: [0.0, 0.0] };
            let buf = uniform_buf(device, label, &bu);
            let bg = make_fs_bind(
                &self.pipelines.blur_layout,
                &[
                    wgpu::BindGroupEntry { binding: 0, resource: sampler_binding.clone() },
                    wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(src_view) },
                    wgpu::BindGroupEntry { binding: 2, resource: buf.as_entire_binding() },
                ],
            );
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("wanga.blur"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: dst_view,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT), store: wgpu::StoreOp::Store },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.pipelines.blur);
            pass.set_bind_group(0, &bg, &[]);
            pass.draw(0..3, 0..1);
        }

        // 2c. Composite scene + bloom -> final sRGB texture.
        let (look_top, look_bot) = settings.look.backdrop();
        let bg_top = if settings.look == RenderLook::ObsidianStudio { settings.bg_top } else { look_top };
        let bg_bot = if settings.look == RenderLook::ObsidianStudio { settings.bg_bottom } else { look_bot };
        let comp_u = CompositeUniform {
            exposure: settings.exposure,
            bloom_intensity: settings.bloom_intensity,
            time: settings.time,
            aspect,
            bg_top: [bg_top[0], bg_top[1], bg_top[2], 0.0],
            bg_bottom: [bg_bot[0], bg_bot[1], bg_bot[2], 0.0],
            modes: [settings.tonemap.code() as f32, settings.look.code() as f32, 0.0, 0.0],
        };
        let comp_buf = uniform_buf(device, "wanga.composite.u", &comp_u);
        let comp_bg = make_fs_bind(
            &self.pipelines.composite_layout,
            &[
                wgpu::BindGroupEntry { binding: 0, resource: sampler_binding.clone() },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&targets.scene_view) },
                wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::TextureView(&targets.bloom_a_view) },
                wgpu::BindGroupEntry { binding: 3, resource: comp_buf.as_entire_binding() },
            ],
        );
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("wanga.composite"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &targets.final_view,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.pipelines.composite);
            pass.set_bind_group(0, &comp_bg, &[]);
            pass.draw(0..3, 0..1);
        }

        queue.submit(Some(encoder.finish()));
        // Buffers referenced by bind groups / passes are kept alive by wgpu; dropping here is safe
        // after submit. Explicit drop documents intent.
        drop(keep_alive);
    }

    /// Final tonemapped sRGB texture view (register with egui or use for previews).
    pub fn final_view(&self) -> Option<&wgpu::TextureView> {
        self.targets.as_ref().map(|t| &t.final_view)
    }
    pub fn final_texture(&self) -> Option<&wgpu::Texture> {
        self.targets.as_ref().map(|t| &t.final_tex)
    }
    pub fn target_size(&self) -> Option<(u32, u32)> {
        self.targets.as_ref().map(|t| (t.width, t.height))
    }

    /// Copy the final sRGB texture back to the host as tightly packed RGBA8 rows.
    pub fn readback_rgba(&self, device: &wgpu::Device, queue: &wgpu::Queue) -> Result<Vec<u8>> {
        let t = self.targets.as_ref().ok_or_else(|| WangaError::Gpu("nothing rendered yet".to_string()))?;
        readback_texture_rgba(device, queue, &t.final_tex, t.width, t.height)
    }

    /// Convenience: render, read back and save a PNG.
    pub fn render_to_png(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, doc: &EffectDoc, source: FrameSource<'_>, settings: &RenderSettings, path: &std::path::Path) -> Result<()> {
        self.render(device, queue, doc, source, settings);
        let rgba = self.readback_rgba(device, queue)?;
        let img: image::RgbaImage = image::ImageBuffer::from_raw(settings.width.max(1), settings.height.max(1), rgba)
            .ok_or_else(|| WangaError::Gpu("bad readback dimensions".to_string()))?;
        img.save(path).map_err(|e| WangaError::Io(std::io::Error::other(e)))?;
        Ok(())
    }
}

/// Create a mapped-at-creation uniform buffer initialized from `data`.
pub(crate) fn uniform_buf<T: bytemuck::Pod>(device: &wgpu::Device, label: &str, data: &T) -> wgpu::Buffer {
    let buf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size: std::mem::size_of::<T>() as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: true,
    });
    buf.slice(..).get_mapped_range_mut().copy_from_slice(bytemuck::bytes_of(data));
    buf.unmap();
    buf
}

/// Shared RGBA8 texture readback helper used by `EffectRenderer` and `MaterialRenderer`.
pub(crate) fn readback_texture_rgba(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    tex: &wgpu::Texture,
    width: u32,
    height: u32,
) -> Result<Vec<u8>> {
    let unpadded = width as usize * 4;
    let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT as usize;
    let padded = unpadded.div_ceil(align) * align;
    let staging = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("wanga.tex.readback"),
        size: (padded * height as usize) as u64,
        usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("wanga.tex.copy") });
    encoder.copy_texture_to_buffer(
        wgpu::TexelCopyTextureInfo { texture: tex, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
        wgpu::TexelCopyBufferInfo {
            buffer: &staging,
            layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(padded as u32), rows_per_image: Some(height) },
        },
        wgpu::Extent3d { width, height, depth_or_array_layers: 1 },
    );
    queue.submit(Some(encoder.finish()));
    let slice = staging.slice(..);
    let (tx, rx) = std::sync::mpsc::channel();
    slice.map_async(wgpu::MapMode::Read, move |res| {
        let _ = tx.send(res);
    });
    let _ = device.poll(wgpu::Maintain::Wait);
    match rx.recv() {
        Ok(Ok(())) => {}
        _ => return Err(WangaError::Gpu("failed to map readback buffer".to_string())),
    }
    let raw = slice.get_mapped_range();
    let mut out = Vec::with_capacity(unpadded * height as usize);
    for row in 0..height as usize {
        let start = row * padded;
        out.extend_from_slice(&raw[start..start + unpadded]);
    }
    drop(raw);
    staging.unmap();
    Ok(out)
}

#[cfg(test)]
mod mesh_material_cache_tests {
    use super::*;

    #[test]
    fn mesh_material_cache_key_tracks_bake_affecting_optical_fields() {
        let base = mesh_material_params("marble", None, None).expect("catalog material");
        let base_key = mesh_material_cache_key("marble", None, &base);

        // Every optical field that feeds the baked maps must select a separate cache entry so
        // two emitters with different maps never share (and thrash) one bake target.
        let bake_cases: [(&str, fn(&mut MaterialOptical)); 6] = [
            ("uv_scale", |o| o.uv_scale += 0.75),
            ("roughness_mult", |o| o.roughness_mult = 1.75),
            ("metallic_bias", |o| o.metallic_bias = -0.4),
            ("emissive_gain", |o| o.emissive_gain = 2.5),
            ("relief", |o| o.relief = 2.0),
            ("anim_speed", |o| o.anim_speed = 2.0),
        ];
        for (name, mutate) in bake_cases {
            let mut o = base.optical();
            mutate(&mut o);
            let p = mesh_material_params("marble", None, Some(&o)).unwrap();
            assert_ne!(
                base_key,
                mesh_material_cache_key("marble", None, &p),
                "cache key ignores bake-affecting optical field {name}"
            );
        }

        // Uniform-only optical fields still share the same bake.
        let uniform_cases: [(&str, fn(&mut MaterialOptical)); 9] = [
            ("clearcoat", |o| o.clearcoat = 0.9),
            ("clearcoat_rough", |o| o.clearcoat_rough = 0.05),
            ("sheen", |o| o.sheen = 0.4),
            ("iridescence", |o| o.iridescence = 0.8),
            ("film_thickness_nm", |o| o.film_thickness_nm = 620.0),
            ("transmission", |o| o.transmission = 0.7),
            ("ior", |o| o.ior = 2.2),
            ("dispersion", |o| o.dispersion = 1.1),
            ("sss", |o| o.sss = 0.6),
        ];
        for (name, mutate) in uniform_cases {
            let mut o = base.optical();
            mutate(&mut o);
            let p = mesh_material_params("marble", None, Some(&o)).unwrap();
            assert_eq!(
                base_key,
                mesh_material_cache_key("marble", None, &p),
                "uniform-only optical field {name} needlessly changes the bake key"
            );
        }

        // Custom WGSL keys include both the source hash and the effective bake parameters.
        let mut rough = base.optical();
        rough.roughness_mult = 1.75;
        let code = "fn user_surface(p: vec2<f32>, t: f32) -> Surface { var s: Surface; return s; }";
        let c0 = mesh_material_params("custom_wgsl", Some(code), None).unwrap();
        let c1 = mesh_material_params("custom_wgsl", Some(code), Some(&rough)).unwrap();
        let k0 = mesh_material_cache_key("custom_wgsl", Some(code), &c0);
        let k1 = mesh_material_cache_key("custom_wgsl", Some(code), &c1);
        assert_ne!(k0, k1);
        let other = "fn user_surface(p: vec2<f32>, t: f32) -> Surface { var s: Surface; s.tint = vec3<f32>(1.0); return s; }";
        assert_ne!(k0, mesh_material_cache_key("custom_wgsl", Some(other), &c0));
    }
}

/// Regression guard for the Unity sprite shader port. The HLSL cannot be compiled here, so
/// compare the shape-branch float constants against `sprite.wgsl` and check the blend/premultiply
/// contract (the shader writes premultiplied rgb, so it must blend One/One, not SrcAlpha/One).
#[cfg(test)]
mod unity_sprite_shader_tests {
    const SPRITE_WGSL: &str = include_str!("../shaders/sprite.wgsl");
    const UNITY_SHADER: &str =
        include_str!("../../../plugins/unity/com.wangavfx.runtime/Shaders/WangaAdditive.shader");

    fn strip_line_comments(src: &str) -> String {
        src.lines()
            .map(|line| line.split("//").next().unwrap_or(""))
            .collect::<Vec<_>>()
            .join("\n")
    }

    fn matching_brace(src: &str, open: usize) -> usize {
        let bytes = src.as_bytes();
        assert_eq!(bytes[open], b'{');
        let mut depth = 0usize;
        for (i, &b) in bytes.iter().enumerate().skip(open) {
            match b {
                b'{' => depth += 1,
                b'}' => {
                    depth -= 1;
                    if depth == 0 {
                        return i;
                    }
                }
                _ => {}
            }
        }
        panic!("unbalanced brace block");
    }

    fn braced_block_after(src: &str, marker: &str) -> String {
        let at = src.find(marker).unwrap_or_else(|| panic!("missing marker {marker:?}"));
        let rest = &src[at + marker.len()..];
        let open = rest.find('{').unwrap_or_else(|| panic!("no block after {marker:?}"));
        rest[open..=matching_brace(rest, open)].to_string()
    }

    fn enclosing_block_containing(src: &str, marker: &str) -> String {
        let at = src.find(marker).unwrap_or_else(|| panic!("missing marker {marker:?}"));
        let open = src[..at].rfind('{').unwrap_or_else(|| panic!("no enclosing block for {marker:?}"));
        src[open..=matching_brace(src, open)].to_string()
    }

    fn float_literals(src: &str) -> Vec<String> {
        let bytes = src.as_bytes();
        let mut out = Vec::new();
        let mut i = 0;
        while i < bytes.len() {
            let starts_number = bytes[i].is_ascii_digit()
                && (i == 0
                    || !(bytes[i - 1].is_ascii_alphanumeric()
                        || bytes[i - 1] == b'_'
                        || bytes[i - 1] == b'.'));
            if !starts_number {
                i += 1;
                continue;
            }
            let start = i;
            while i < bytes.len() && (bytes[i].is_ascii_digit() || bytes[i] == b'.') {
                i += 1;
            }
            if i < bytes.len() && (bytes[i] == b'e' || bytes[i] == b'E') {
                let save = i;
                i += 1;
                if i < bytes.len() && (bytes[i] == b'+' || bytes[i] == b'-') {
                    i += 1;
                }
                let exp_start = i;
                while i < bytes.len() && bytes[i].is_ascii_digit() {
                    i += 1;
                }
                if i == exp_start {
                    i = save;
                }
            }
            let token = &src[start..i];
            if token.contains('.') {
                out.push(token.trim_end_matches('.').to_string());
            }
        }
        out
    }

    #[test]
    fn unity_additive_shader_stays_premultiplied_and_matches_sprite_wgsl_shapes() {
        let blend_lines: Vec<&str> = UNITY_SHADER
            .lines()
            .map(str::trim)
            .filter(|line| line.starts_with("Blend "))
            .collect();
        assert_eq!(blend_lines, vec!["Blend One One"], "premultiplied output needs One/One blending");
        for expr in [
            "return float4(i.color.rgb * a0 * _Intensity, a0);",
            "return float4(i.color.rgb * c_rgb * 1.55 * mask * alpha * _Intensity, a);",
            "return float4(rgb * a * _Intensity, a);",
            "return float4((rgb + core * 1.4) * a * _Intensity, a);",
        ] {
            assert!(UNITY_SHADER.contains(expr), "Unity shader lost premultiplied return: {expr}");
        }

        let wgsl = strip_line_comments(SPRITE_WGSL);
        let unity = strip_line_comments(UNITY_SHADER);
        for kind in [1usize, 2, 3, 4, 5, 6, 7, 10] {
            let w = braced_block_after(&wgsl, &format!("kind == {kind}u)"));
            let u = braced_block_after(&unity, &format!("if (kind == {kind})"));
            let mut wl = float_literals(&w);
            let mut ul = float_literals(&u);
            wl.sort();
            ul.sort();
            assert_eq!(wl, ul, "Unity sprite kind {kind} drifted from sprite.wgsl");
        }
        // Kind 12 is the final else branch in both shaders.
        let w12 = enclosing_block_containing(&wgsl, "let warp = (fbm3(p * 2.4");
        let u12 = enclosing_block_containing(&unity, "float warp = (fbm3(p * 2.4");
        let mut wl = float_literals(&w12);
        let mut ul = float_literals(&u12);
        wl.sort();
        ul.sort();
        assert_eq!(wl, ul, "Unity sprite kind 12 drifted from sprite.wgsl");

        // Kinds 0, 8, 9 and 11 live directly in the fragment body; make sure none went missing.
        for marker in ["if (kind == 0)", "else if (kind == 8)", "if (kind == 9)", "if (kind == 11)"] {
            assert!(unity.contains(marker), "Unity sprite shader is missing branch {marker}");
        }
    }
}

/// Simple parser for camera view strings: "yaw,pitch[,distance]" in degrees/meters.
pub fn parse_view(spec: &str) -> Option<(f32, f32, Option<f32>)> {
    let parts: Vec<&str> = spec.split(',').collect();
    if parts.len() < 2 {
        return None;
    }
    let yaw = parts[0].trim().parse::<f32>().ok()?;
    let pitch = parts[1].trim().parse::<f32>().ok()?;
    let dist = parts.get(2).and_then(|s| s.trim().parse::<f32>().ok());
    Some((yaw, pitch, dist))
}
