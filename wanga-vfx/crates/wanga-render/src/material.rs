//! GPU-accelerated Procedural PBR & Optical Material Studio Renderer (`MaterialRenderer`).
//!
//! Runs a 3-pass `wgpu` pipeline:
//! 1. `material_bake.wgsl` -> toroidal Albedo/Roughness, Height/Metallic/Optical, Emissive maps.
//! 2. `material_relief.wgsl` -> dual-scale tangent Normal (+Y), 8-dir × 6-scale Horizon AO, Curvature.
//! 3. `material_pbr.wgsl` / `material_plate.wgsl` -> 3D sculpted relighting (Caldera ball, crystal
//!    cluster, torus knot, relief plate) or flat PBR map inspection & PNG baking (Albedo,
//!    Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, Emissive, Curvature).

use crate::{compose_shader, uniform_buf, OrbitCamera, PBR_COMMON_WGSL, TONEMAP_WGSL};
use bytemuck::{Pod, Zeroable};
use std::borrow::Cow;
use std::collections::HashMap;
use std::num::NonZeroU64;
use std::path::Path;
use wanga_core::{Result, WangaError};
use wanga_material::{
    build_preview_mesh, MapChannel, MaterialParams, MaterialVertex, MeshData, PreviewMesh,
};

// Prepends the shared surface helpers and catalog surface functions owned by `wanga-material`
// so the live bake shader and the exported WGSL target compile against the same code.
const BAKE_BODY_WGSL: &str = include_str!("../shaders/material_bake.wgsl");

fn bake_wgsl() -> &'static str {
    static COMBINED: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    COMBINED.get_or_init(|| format!("{}\n{}", wanga_material::SURFACE_PRELUDE_WGSL, BAKE_BODY_WGSL))
}
const RELIEF_WGSL: &str = include_str!("../shaders/material_relief.wgsl");
const PBR_WGSL: &str = include_str!("../shaders/material_pbr.wgsl");
const PLATE_WGSL: &str = include_str!("../shaders/material_plate.wgsl");

const HOOK_MARKER: &str = "// __WANGA_USER_SURFACE_HOOK__";

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct BakeUniform {
    params0: [f32; 4],
    params1: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct ReliefUniform {
    amplitude: f32,
    pixels: f32,
    _pad0: f32,
    _pad1: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct MaterialSceneUniform {
    view_proj: [[f32; 4]; 4],
    camera_pos: [f32; 4],
    light_dir: [f32; 4],
    p0: [f32; 4],
    p1: [f32; 4],
    p2: [f32; 4],
    p3: [f32; 4],
    p4: [f32; 4],
    p5: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct PlateUniform {
    p0: [f32; 4],
    /// x = ior, y = transmission, z/w = reserved (used by the IoR Specular and Alpha maps).
    p1: [f32; 4],
}

struct GpuMesh {
    vbuf: wgpu::Buffer,
    ibuf: wgpu::Buffer,
    index_count: u32,
}

pub(crate) struct BakeTargets {
    pub(crate) size: u32,
    _albedo_tex: wgpu::Texture,
    pub(crate) albedo_view: wgpu::TextureView,
    _hmo_tex: wgpu::Texture,
    pub(crate) hmo_view: wgpu::TextureView,
    _emissive_tex: wgpu::Texture,
    pub(crate) emissive_view: wgpu::TextureView,
    _normal_ao_tex: wgpu::Texture,
    pub(crate) normal_ao_view: wgpu::TextureView,
    _curv_tex: wgpu::Texture,
    pub(crate) curv_view: wgpu::TextureView,
}

impl BakeTargets {
    pub(crate) fn new(device: &wgpu::Device, size: u32) -> Self {
        let size = size.clamp(128, 2048);
        let u = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING;
        let (_albedo_tex, albedo_view) = tex2d(device, "wanga.mat.albedo", size, size, wgpu::TextureFormat::Rgba16Float, u);
        let (_hmo_tex, hmo_view) = tex2d(device, "wanga.mat.hmo", size, size, wgpu::TextureFormat::Rgba16Float, u);
        let (_emissive_tex, emissive_view) = tex2d(device, "wanga.mat.emissive", size, size, wgpu::TextureFormat::Rgba16Float, u);
        let (_normal_ao_tex, normal_ao_view) = tex2d(device, "wanga.mat.normal_ao", size, size, wgpu::TextureFormat::Rgba16Float, u);
        let (_curv_tex, curv_view) = tex2d(device, "wanga.mat.curv", size, size, wgpu::TextureFormat::Rgba16Float, u);
        Self {
            size,
            _albedo_tex,
            albedo_view,
            _hmo_tex,
            hmo_view,
            _emissive_tex,
            emissive_view,
            _normal_ao_tex,
            normal_ao_view,
            _curv_tex,
            curv_view,
        }
    }
}

struct ViewTargets {
    width: u32,
    height: u32,
    _depth_tex: wgpu::Texture,
    depth_view: wgpu::TextureView,
    final_tex: wgpu::Texture,
    final_view: wgpu::TextureView,
}

fn tex2d(
    device: &wgpu::Device,
    label: &str,
    w: u32,
    h: u32,
    format: wgpu::TextureFormat,
    usage: wgpu::TextureUsages,
) -> (wgpu::Texture, wgpu::TextureView) {
    let t = device.create_texture(&wgpu::TextureDescriptor {
        label: Some(label),
        size: wgpu::Extent3d { width: w.max(1), height: h.max(1), depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage,
        view_formats: &[],
    });
    let v = t.create_view(&wgpu::TextureViewDescriptor::default());
    (t, v)
}

fn upload_mesh(device: &wgpu::Device, queue: &wgpu::Queue, label: &str, data: &MeshData) -> GpuMesh {
    let vbytes = bytemuck::cast_slice(&data.vertices);
    let ibytes = bytemuck::cast_slice(&data.indices);
    let vbuf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size: vbytes.len().max(16) as u64,
        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let ibuf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size: ibytes.len().max(16) as u64,
        usage: wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    queue.write_buffer(&vbuf, 0, vbytes);
    queue.write_buffer(&ibuf, 0, ibytes);
    GpuMesh { vbuf, ibuf, index_count: data.indices.len() as u32 }
}

fn make_bake_pipeline(
    device: &wgpu::Device,
    layout: &wgpu::PipelineLayout,
    wgsl_source: &str,
) -> wgpu::RenderPipeline {
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("wanga.material.bake.wgsl"),
        source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(wgsl_source)),
    });
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("wanga.material.bake.pipeline"),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module: &module,
            entry_point: Some("vs_main"),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            buffers: &[],
        },
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        fragment: Some(wgpu::FragmentState {
            module: &module,
            entry_point: Some("fs_main"),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            targets: &[
                Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba16Float, blend: None, write_mask: wgpu::ColorWrites::ALL }),
                Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba16Float, blend: None, write_mask: wgpu::ColorWrites::ALL }),
                Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba16Float, blend: None, write_mask: wgpu::ColorWrites::ALL }),
            ],
        }),
        multiview: None,
        cache: None,
    })
}

pub struct MaterialRenderer {
    bake_bgl: wgpu::BindGroupLayout,
    bake_pl: wgpu::PipelineLayout,
    bake_pipeline: wgpu::RenderPipeline,
    custom_bake_pipeline: Option<wgpu::RenderPipeline>,
    relief_bgl: wgpu::BindGroupLayout,
    relief_pipeline: wgpu::RenderPipeline,
    pbr_bgl: wgpu::BindGroupLayout,
    pbr_pipeline: wgpu::RenderPipeline,
    plate_bgl: wgpu::BindGroupLayout,
    plate_pipeline: wgpu::RenderPipeline,
    backdrop_pipeline: wgpu::RenderPipeline,
    repeat_sampler: wgpu::Sampler,
    meshes: HashMap<u8, GpuMesh>,
    bake: Option<BakeTargets>,
    view: Option<ViewTargets>,
    /// Increments whenever `view` gets new textures (size change, thumbnail resizes). UI texture
    /// bindings must be refreshed when this changes even if the final size matches the old one.
    view_epoch: u64,
    patch_tex: Option<(wgpu::Texture, wgpu::TextureView)>,
    last_bake_key: Option<u64>,
}

impl MaterialRenderer {
    pub fn new(device: &wgpu::Device) -> Self {
        let ubuf_entry = |binding: u32, vis: wgpu::ShaderStages, size: usize| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: vis,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: NonZeroU64::new(size as u64),
            },
            count: None,
        };
        let tex_entry = |binding: u32, vis: wgpu::ShaderStages| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: vis,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: true },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        };
        let samp_entry = |binding: u32, vis: wgpu::ShaderStages| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: vis,
            ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
            count: None,
        };

        let bake_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.mat.bake.bgl"),
            entries: &[
                ubuf_entry(0, wgpu::ShaderStages::FRAGMENT, std::mem::size_of::<BakeUniform>()),
                tex_entry(1, wgpu::ShaderStages::FRAGMENT),
                samp_entry(2, wgpu::ShaderStages::FRAGMENT),
            ],
        });
        let bake_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.mat.bake.pl"),
            bind_group_layouts: &[&bake_bgl],
            push_constant_ranges: &[],
        });
        let bake_pipeline = make_bake_pipeline(device, &bake_pl, bake_wgsl());

        let relief_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.mat.relief.bgl"),
            entries: &[
                ubuf_entry(0, wgpu::ShaderStages::FRAGMENT, std::mem::size_of::<ReliefUniform>()),
                tex_entry(1, wgpu::ShaderStages::FRAGMENT),
                samp_entry(2, wgpu::ShaderStages::FRAGMENT),
            ],
        });
        let relief_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.mat.relief.pl"),
            bind_group_layouts: &[&relief_bgl],
            push_constant_ranges: &[],
        });
        let relief_mod = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.mat.relief.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(RELIEF_WGSL)),
        });
        let relief_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("wanga.mat.relief.pipeline"),
            layout: Some(&relief_pl),
            vertex: wgpu::VertexState { module: &relief_mod, entry_point: Some("vs_main"), compilation_options: Default::default(), buffers: &[] },
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            fragment: Some(wgpu::FragmentState {
                module: &relief_mod,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[
                    Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba16Float, blend: None, write_mask: wgpu::ColorWrites::ALL }),
                    Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba16Float, blend: None, write_mask: wgpu::ColorWrites::ALL }),
                ],
            }),
            multiview: None,
            cache: None,
        });

        let vf = wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT;
        let pbr_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.mat.pbr.bgl"),
            entries: &[
                ubuf_entry(0, vf, std::mem::size_of::<MaterialSceneUniform>()),
                tex_entry(1, wgpu::ShaderStages::FRAGMENT),
                tex_entry(2, vf),
                tex_entry(3, wgpu::ShaderStages::FRAGMENT),
                tex_entry(4, wgpu::ShaderStages::FRAGMENT),
                samp_entry(5, vf),
            ],
        });
        let pbr_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.mat.pbr.pl"),
            bind_group_layouts: &[&pbr_bgl],
            push_constant_ranges: &[],
        });
        let pbr_mod = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.mat.pbr.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Owned(compose_shader(&[PBR_COMMON_WGSL, TONEMAP_WGSL], PBR_WGSL))),
        });
        let vbuf_layout = wgpu::VertexBufferLayout {
            array_stride: std::mem::size_of::<MaterialVertex>() as u64,
            step_mode: wgpu::VertexStepMode::Vertex,
            attributes: &[
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 0, shader_location: 0 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 12, shader_location: 1 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 24, shader_location: 2 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x2, offset: 40, shader_location: 3 },
            ],
        };
        let pbr_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("wanga.mat.pbr.pipeline"),
            layout: Some(&pbr_pl),
            vertex: wgpu::VertexState {
                module: &pbr_mod,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[vbuf_layout],
            },
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleList,
                cull_mode: None,
                ..Default::default()
            },
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: true,
                depth_compare: wgpu::CompareFunction::LessEqual,
                stencil: wgpu::StencilState::default(),
                bias: wgpu::DepthBiasState::default(),
            }),
            multisample: wgpu::MultisampleState::default(),
            fragment: Some(wgpu::FragmentState {
                module: &pbr_mod,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: wgpu::TextureFormat::Rgba8UnormSrgb,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            multiview: None,
            cache: None,
        });

        let plate_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("wanga.mat.plate.bgl"),
            entries: &[
                ubuf_entry(0, wgpu::ShaderStages::FRAGMENT, std::mem::size_of::<PlateUniform>()),
                tex_entry(1, wgpu::ShaderStages::FRAGMENT),
                tex_entry(2, wgpu::ShaderStages::FRAGMENT),
                tex_entry(3, wgpu::ShaderStages::FRAGMENT),
                tex_entry(4, wgpu::ShaderStages::FRAGMENT),
                tex_entry(5, wgpu::ShaderStages::FRAGMENT),
                samp_entry(6, wgpu::ShaderStages::FRAGMENT),
            ],
        });
        let plate_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("wanga.mat.plate.pl"),
            bind_group_layouts: &[&plate_bgl],
            push_constant_ranges: &[],
        });
        let plate_mod = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("wanga.mat.plate.wgsl"),
            source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(PLATE_WGSL)),
        });
        let plate_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("wanga.mat.plate.pipeline"),
            layout: Some(&plate_pl),
            vertex: wgpu::VertexState { module: &plate_mod, entry_point: Some("vs_main"), compilation_options: Default::default(), buffers: &[] },
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            fragment: Some(wgpu::FragmentState {
                module: &plate_mod,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba8UnormSrgb, blend: None, write_mask: wgpu::ColorWrites::ALL })],
            }),
            multiview: None,
            cache: None,
        });
        let backdrop_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("wanga.mat.backdrop.pipeline"),
            layout: Some(&plate_pl),
            vertex: wgpu::VertexState { module: &plate_mod, entry_point: Some("vs_main"), compilation_options: Default::default(), buffers: &[] },
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: false,
                depth_compare: wgpu::CompareFunction::Always,
                stencil: wgpu::StencilState::default(),
                bias: wgpu::DepthBiasState::default(),
            }),
            multisample: wgpu::MultisampleState::default(),
            fragment: Some(wgpu::FragmentState {
                module: &plate_mod,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba8UnormSrgb, blend: None, write_mask: wgpu::ColorWrites::ALL })],
            }),
            multiview: None,
            cache: None,
        });

        let repeat_sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("wanga.mat.repeat"),
            address_mode_u: wgpu::AddressMode::Repeat,
            address_mode_v: wgpu::AddressMode::Repeat,
            address_mode_w: wgpu::AddressMode::Repeat,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });

        Self {
            bake_bgl,
            bake_pl,
            bake_pipeline,
            custom_bake_pipeline: None,
            relief_bgl,
            relief_pipeline,
            pbr_bgl,
            pbr_pipeline,
            plate_bgl,
            plate_pipeline,
            backdrop_pipeline,
            repeat_sampler,
            meshes: HashMap::new(),
            bake: None,
            view: None,
            view_epoch: 0,
            patch_tex: None,
            last_bake_key: None,
        }
    }

    /// Compile custom `fn user_surface(p: vec2<f32>, t: f32) -> Surface` into a standalone bake pipeline.
    pub(crate) fn compile_surface_pipeline(&self, device: &wgpu::Device, user_fn_wgsl: &str) -> std::result::Result<wgpu::RenderPipeline, String> {
        let bake = bake_wgsl();
        let Some(hook_idx) = bake.find(HOOK_MARKER) else {
            return Err("internal shader hook missing".into());
        };
        let Some(fs_idx) = bake[hook_idx..].find("@fragment") else {
            return Err("internal shader fragment anchor missing".into());
        };
        let mut combined = String::with_capacity(bake.len() + user_fn_wgsl.len() + 32);
        combined.push_str(&bake[..hook_idx]);
        combined.push_str("\n// User custom surface\n");
        combined.push_str(user_fn_wgsl);
        combined.push_str("\n\n");
        combined.push_str(&bake[hook_idx + fs_idx..]);

        device.push_error_scope(wgpu::ErrorFilter::Validation);
        let pipe = make_bake_pipeline(device, &self.bake_pl, &combined);
        let err = pollster::block_on(device.pop_error_scope());
        if let Some(e) = err {
            return Err(format!("{e}"));
        }
        Ok(pipe)
    }

    /// Compile custom `fn user_surface(p: vec2<f32>, t: f32) -> Surface` WGSL safely without crashing on syntax errors.
    pub fn compile_custom_surface(&mut self, device: &wgpu::Device, user_fn_wgsl: &str) -> std::result::Result<(), String> {
        let pipe = self.compile_surface_pipeline(device, user_fn_wgsl)?;
        self.custom_bake_pipeline = Some(pipe);
        self.last_bake_key = None;
        Ok(())
    }

    pub fn clear_custom_surface(&mut self) {
        self.custom_bake_pipeline = None;
        self.last_bake_key = None;
    }

    /// Upload a source photo patch (RGBA8) for Caldera-style frequency-separated surface sampling.
    pub fn set_photo_patch(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, width: u32, height: u32, rgba: &[u8]) {
        let (t, v) = tex2d(device, "wanga.mat.patch", width, height, wgpu::TextureFormat::Rgba8UnormSrgb, wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST);
        queue.write_texture(
            wgpu::TexelCopyTextureInfo { texture: &t, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            rgba,
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(width * 4), rows_per_image: Some(height) },
            wgpu::Extent3d { width, height, depth_or_array_layers: 1 },
        );
        self.patch_tex = Some((t, v));
        self.last_bake_key = None;
    }

    fn ensure_patch(&mut self, device: &wgpu::Device, queue: &wgpu::Queue) {
        if self.patch_tex.is_none() {
            self.set_photo_patch(device, queue, 1, 1, &[128, 128, 128, 255]);
        }
    }

    fn ensure_bake_targets(&mut self, device: &wgpu::Device, size: u32) {
        let size = size.clamp(128, 2048);
        if self.bake.as_ref().is_some_and(|b| b.size == size) {
            return;
        }
        self.bake = Some(BakeTargets::new(device, size));
        self.last_bake_key = None;
    }

    fn ensure_view_targets(&mut self, device: &wgpu::Device, width: u32, height: u32) {
        let w = width.max(1);
        let h = height.max(1);
        if self.view.as_ref().is_some_and(|v| v.width == w && v.height == h) {
            return;
        }
        let (_depth_tex, depth_view) = tex2d(device, "wanga.mat.depth", w, h, wgpu::TextureFormat::Depth32Float, wgpu::TextureUsages::RENDER_ATTACHMENT);
        let (final_tex, final_view) = tex2d(
            device,
            "wanga.mat.final",
            w,
            h,
            wgpu::TextureFormat::Rgba8UnormSrgb,
            wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_SRC,
        );
        self.view = Some(ViewTargets { width: w, height: h, _depth_tex, depth_view, final_tex, final_view });
        self.view_epoch = self.view_epoch.wrapping_add(1);
    }

    fn ensure_mesh(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, kind: PreviewMesh) -> u8 {
        let key = match kind {
            PreviewMesh::CalibrationBall => 0,
            PreviewMesh::CrystalCluster => 1,
            PreviewMesh::TorusKnot => 2,
            PreviewMesh::ReliefPlate => 3,
        };
        if !self.meshes.contains_key(&key) {
            let data = build_preview_mesh(kind);
            let gm = upload_mesh(device, queue, kind.label(), &data);
            self.meshes.insert(key, gm);
        }
        key
    }

    /// Bake `params` into an external `BakeTargets` reusing this renderer's bake & relief pipelines.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn bake_into(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        targets: &BakeTargets,
        custom_pipe: Option<&wgpu::RenderPipeline>,
        params: &MaterialParams,
        time: f32,
    ) {
        self.ensure_patch(device, queue);
        let spec = params.spec();
        let use_custom = params.custom_wgsl_enabled && custom_pipe.is_some();
        let shader_id = if use_custom { 99u32 } else { spec.shader_id };
        let anim_t = time * params.anim_speed;
        let patch_view = &self.patch_tex.as_ref().expect("patch tex").1;
        let pipe = if use_custom { custom_pipe.unwrap_or(&self.bake_pipeline) } else { &self.bake_pipeline };
        encode_bake_passes(
            device,
            queue,
            &self.bake_bgl,
            &self.relief_bgl,
            pipe,
            &self.relief_pipeline,
            &self.repeat_sampler,
            patch_view,
            targets,
            shader_id,
            spec.depth,
            params,
            anim_t,
        );
    }

    /// Run Pass 1 (surface bake) + Pass 2 (tangent normal + 8-dir HBAO + curvature) if needed.
    pub fn bake_maps(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, params: &MaterialParams, time: f32, map_size: u32) {
        self.ensure_patch(device, queue);
        self.ensure_bake_targets(device, map_size);
        let spec = params.spec();
        let use_custom = params.custom_wgsl_enabled && self.custom_bake_pipeline.is_some();
        let shader_id = if use_custom { 99u32 } else { spec.shader_id };
        let anim_t = time * params.anim_speed;
        let t_quant = if params.anim_speed > 0.001 || use_custom { (anim_t * 30.0).round() as u32 } else { 0 };
        // Share one hash rule with VFX mesh emitters so bake invalidation cannot drift.
        let key = crate::material_bake_key(map_size, shader_id, use_custom, params, t_quant);
        if self.last_bake_key == Some(key) {
            return;
        }
        self.last_bake_key = Some(key);

        let bake = self.bake.as_ref().expect("bake targets");
        let patch_view = &self.patch_tex.as_ref().expect("patch tex").1;
        let pipe = if use_custom { self.custom_bake_pipeline.as_ref().unwrap_or(&self.bake_pipeline) } else { &self.bake_pipeline };
        encode_bake_passes(
            device,
            queue,
            &self.bake_bgl,
            &self.relief_bgl,
            pipe,
            &self.relief_pipeline,
            &self.repeat_sampler,
            patch_view,
            bake,
            shader_id,
            spec.depth,
            params,
            anim_t,
        );
    }

    /// Render the 3D studio shader ball / crystal / torus / plate into `final_view`.
    #[allow(clippy::too_many_arguments)]
    pub fn render_3d(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        params: &MaterialParams,
        camera: &OrbitCamera,
        time: f32,
        width: u32,
        height: u32,
        map_size: u32,
    ) {
        self.bake_maps(device, queue, params, time, map_size);
        self.ensure_view_targets(device, width, height);
        let mesh_key = self.ensure_mesh(device, queue, params.mesh);
        let spec = params.spec();
        let bake = self.bake.as_ref().expect("bake");
        let view = self.view.as_ref().expect("view");
        let mesh = self.meshes.get(&mesh_key).expect("mesh");

        let aspect = view.width as f32 / view.height.max(1) as f32;
        let vp = camera.view_proj(aspect);
        let eye = camera.eye();
        let az = params.light_azimuth_deg.to_radians();
        let el = params.light_elevation_deg.to_radians();
        let key_dir = [el.cos() * az.sin() * -1.0, el.sin(), el.cos() * az.cos()];

        let su = MaterialSceneUniform {
            view_proj: vp.to_cols_array_2d(),
            camera_pos: [eye.x, eye.y, eye.z, time],
            light_dir: [key_dir[0], key_dir[1], key_dir[2], az],
            p0: [
                spec.depth * params.relief * 0.42,
                (0.95 * params.relief).clamp(0.0, 2.5),
                params.clearcoat,
                params.clearcoat_rough.clamp(0.03, 0.9),
            ],
            p1: [params.sheen, params.iridescence, params.film_thickness_nm, params.transmission],
            p2: [params.ior, params.dispersion, params.sss, params.emissive_gain],
            p3: [spec.sss_color[0], spec.sss_color[1], spec.sss_color[2], params.env_intensity],
            p4: [spec.sheen_color[0], spec.sheen_color[1], spec.sheen_color[2], params.exposure],
            p5: [params.tonemap.code() as f32, params.uv_scale, 0.0, 0.0],
        };
        let sbuf = uniform_buf(device, "wanga.mat.scene.u", &su);

        let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("wanga.mat.pbr.bg"),
            layout: &self.pbr_bgl,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: sbuf.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&bake.albedo_view) },
                wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::TextureView(&bake.hmo_view) },
                wgpu::BindGroupEntry { binding: 3, resource: wgpu::BindingResource::TextureView(&bake.normal_ao_view) },
                wgpu::BindGroupEntry { binding: 4, resource: wgpu::BindingResource::TextureView(&bake.emissive_view) },
                wgpu::BindGroupEntry { binding: 5, resource: wgpu::BindingResource::Sampler(&self.repeat_sampler) },
            ],
        });

        let pu = PlateUniform {
            p0: [99.0, aspect, 1.0, params.exposure],
            p1: [params.ior, params.transmission, 0.0, 0.0],
        };
        let pbuf = uniform_buf(device, "wanga.mat.bg.u", &pu);
        let plate_bg = self.plate_bind_group(device, "wanga.mat.backdrop.bg", &pbuf, bake);

        let mut enc = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("wanga.mat.3d") });
        {
            let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("wanga.mat.3d.pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view.final_view,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &view.depth_view,
                    depth_ops: Some(wgpu::Operations { load: wgpu::LoadOp::Clear(1.0), store: wgpu::StoreOp::Store }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.backdrop_pipeline);
            pass.set_bind_group(0, &plate_bg, &[]);
            pass.draw(0..3, 0..1);

            pass.set_pipeline(&self.pbr_pipeline);
            pass.set_bind_group(0, &bg, &[]);
            pass.set_vertex_buffer(0, mesh.vbuf.slice(..));
            pass.set_index_buffer(mesh.ibuf.slice(..), wgpu::IndexFormat::Uint32);
            pass.draw_indexed(0..mesh.index_count, 0, 0..1);
        }
        queue.submit(Some(enc.finish()));
    }

    fn plate_bind_group(&self, device: &wgpu::Device, label: &str, pbuf: &wgpu::Buffer, bake: &BakeTargets) -> wgpu::BindGroup {
        device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some(label),
            layout: &self.plate_bgl,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: pbuf.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&bake.albedo_view) },
                wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::TextureView(&bake.hmo_view) },
                wgpu::BindGroupEntry { binding: 3, resource: wgpu::BindingResource::TextureView(&bake.normal_ao_view) },
                wgpu::BindGroupEntry { binding: 4, resource: wgpu::BindingResource::TextureView(&bake.emissive_view) },
                wgpu::BindGroupEntry { binding: 5, resource: wgpu::BindingResource::TextureView(&bake.curv_view) },
                wgpu::BindGroupEntry { binding: 6, resource: wgpu::BindingResource::Sampler(&self.repeat_sampler) },
            ],
        })
    }

    /// Render one flat 2D PBR map channel into `final_view` (used by Map Inspector & PNG export).
    pub fn render_map_plate(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        params: &MaterialParams,
        channel: MapChannel,
        time: f32,
        width: u32,
        height: u32,
        map_size: u32,
    ) {
        self.bake_maps(device, queue, params, time, map_size);
        self.ensure_view_targets(device, width, height);
        let bake = self.bake.as_ref().expect("bake");
        let view = self.view.as_ref().expect("view");
        let pu = PlateUniform {
            p0: [channel.code() as f32, view.width as f32 / view.height.max(1) as f32, 1.0, params.exposure],
            p1: [params.ior, params.transmission, 0.0, 0.0],
        };
        let pbuf = uniform_buf(device, "wanga.mat.plate.u", &pu);
        let bg = self.plate_bind_group(device, "wanga.mat.plate.bg", &pbuf, bake);
        let mut enc = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("wanga.mat.plate") });
        {
            let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("wanga.mat.plate.pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view.final_view,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.plate_pipeline);
            pass.set_bind_group(0, &bg, &[]);
            pass.draw(0..3, 0..1);
        }
        queue.submit(Some(enc.finish()));
    }

    pub fn final_view(&self) -> Option<&wgpu::TextureView> {
        self.view.as_ref().map(|v| &v.final_view)
    }

    pub fn target_size(&self) -> Option<(u32, u32)> {
        self.view.as_ref().map(|v| (v.width, v.height))
    }

    /// Monotonic id of the current `final_view` textures; changes when the view target is recreated
    /// (for example when a thumbnail render resizes the shared view, then the main view resizes back).
    pub fn view_epoch(&self) -> u64 {
        self.view_epoch
    }

    pub fn readback_rgba(&self, device: &wgpu::Device, queue: &wgpu::Queue) -> Result<Vec<u8>> {
        let v = self.view.as_ref().ok_or_else(|| WangaError::Gpu("material renderer has no frame".into()))?;
        crate::readback_texture_rgba(device, queue, &v.final_tex, v.width, v.height)
    }

    /// Bake and export all accompanying PBR texture maps as PNG files to `out_dir`:
    /// Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, Emissive, Curvature.
    pub fn export_pbr_pack(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        params: &MaterialParams,
        out_dir: &Path,
        size: u32,
        time: f32,
    ) -> Result<Vec<String>> {
        std::fs::create_dir_all(out_dir)?;
        let size = size.clamp(256, 2048);
        // File names come from the material id, which can originate in a hand-edited
        // `.wfx.json`; share the sanitizer with Material Lab so it cannot escape `out_dir`.
        let file_id = wanga_material::safe_material_file_id(&params.material_id);
        let mut written = Vec::new();
        for ch in MapChannel::ALL {
            self.render_map_plate(device, queue, params, ch, time, size, size, size);
            let rgba = self.readback_rgba(device, queue)?;
            let name = format!("{}_{}.png", file_id, ch.file_stem());
            let path = out_dir.join(&name);
            let img: image::RgbaImage = image::ImageBuffer::from_raw(size, size, rgba)
                .ok_or_else(|| WangaError::Gpu("bad material bake dimensions".into()))?;
            img.save(&path).map_err(|e| WangaError::Io(std::io::Error::other(e)))?;
            written.push(name);
        }
        Ok(written)
    }
}

#[allow(clippy::too_many_arguments)]
fn encode_bake_passes(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    bake_bgl: &wgpu::BindGroupLayout,
    relief_bgl: &wgpu::BindGroupLayout,
    bake_pipe: &wgpu::RenderPipeline,
    relief_pipe: &wgpu::RenderPipeline,
    repeat_sampler: &wgpu::Sampler,
    patch_view: &wgpu::TextureView,
    bake: &BakeTargets,
    shader_id: u32,
    spec_depth: f32,
    params: &MaterialParams,
    anim_t: f32,
) {
    let bu = BakeUniform {
        params0: [shader_id as f32, params.uv_scale, anim_t, params.photo_patch_blend],
        params1: [params.roughness_mult, params.metallic_bias, params.emissive_gain.max(0.0), bake.size as f32],
    };
    let bbuf = uniform_buf(device, "wanga.mat.bake.u", &bu);
    let bbg = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("wanga.mat.bake.bg"),
        layout: bake_bgl,
        entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: bbuf.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(patch_view) },
            wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(repeat_sampler) },
        ],
    });

    let ru = ReliefUniform {
        amplitude: (spec_depth * params.relief * 0.65).clamp(0.002, 0.22),
        pixels: bake.size as f32,
        _pad0: 0.0,
        _pad1: 0.0,
    };
    let rbuf = uniform_buf(device, "wanga.mat.relief.u", &ru);
    let rbg = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("wanga.mat.relief.bg"),
        layout: relief_bgl,
        entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: rbuf.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&bake.hmo_view) },
            wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(repeat_sampler) },
        ],
    });

    let mut enc = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("wanga.mat.bake") });
    {
        let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("wanga.mat.bake.pass"),
            color_attachments: &[
                Some(wgpu::RenderPassColorAttachment { view: &bake.albedo_view, resolve_target: None, ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store } }),
                Some(wgpu::RenderPassColorAttachment { view: &bake.hmo_view, resolve_target: None, ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store } }),
                Some(wgpu::RenderPassColorAttachment { view: &bake.emissive_view, resolve_target: None, ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store } }),
            ],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
        });
        pass.set_pipeline(bake_pipe);
        pass.set_bind_group(0, &bbg, &[]);
        pass.draw(0..3, 0..1);
    }
    {
        let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("wanga.mat.relief.pass"),
            color_attachments: &[
                Some(wgpu::RenderPassColorAttachment { view: &bake.normal_ao_view, resolve_target: None, ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store } }),
                Some(wgpu::RenderPassColorAttachment { view: &bake.curv_view, resolve_target: None, ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store } }),
            ],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
        });
        pass.set_pipeline(relief_pipe);
        pass.set_bind_group(0, &rbg, &[]);
        pass.draw(0..3, 0..1);
    }
    queue.submit(Some(enc.finish()));
}
