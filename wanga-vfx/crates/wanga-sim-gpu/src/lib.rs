//! GPU particle simulation on `wgpu` compute.
//!
//! Mirrors `wanga-sim-cpu` bit-for-bit in algorithms: same Philox RNG, same spawn shapes,
//! same force order, same fixed-step schedule. Buffers are Structure-of-Arrays per emitter:
//! `pos_age` (xyz, age), `vel_life` (xyz, lifetime), `aux` (size, seed, spawn_index, 0).

use std::borrow::Cow;
use std::num::NonZeroU64;
use std::sync::Arc;
use wanga_core::{Result, WangaError};
use wanga_format::gpu::{pack_sim_uniform, pack_spawn_uniform, SimUniform, SpawnUniform};
use wanga_format::{EffectDoc, SpawnMode};

pub const WORKGROUP_SIZE: u32 = 64;

const SPAWN_WGSL: &str = include_str!("../shaders/spawn.wgsl");
const UPDATE_WGSL: &str = include_str!("../shaders/update.wgsl");
const CLEAR_WGSL: &str = include_str!("../shaders/clear.wgsl");

/// Headless wgpu context (adapter, device, queue).
pub struct GpuContext {
    pub device: Arc<wgpu::Device>,
    pub queue: Arc<wgpu::Queue>,
    pub adapter_name: String,
    pub backend: String,
}

/// Environment variable that explicitly allows GPU tests to skip when no adapter exists.
pub const ALLOW_NO_GPU_ENV: &str = "WANGA_VFX_ALLOW_NO_GPU";

/// Create the headless context for a GPU test. A missing adapter fails the test unless
/// `WANGA_VFX_ALLOW_NO_GPU` is set, so GPU coverage cannot silently disappear from `cargo test`.
pub fn require_gpu_context() -> Option<GpuContext> {
    match create_headless_context() {
        Ok(ctx) => Some(ctx),
        Err(e) => {
            if std::env::var(ALLOW_NO_GPU_ENV).ok().as_deref() == Some("1") {
                eprintln!("SKIPPED: no GPU adapter ({e}); {ALLOW_NO_GPU_ENV}=1 is set");
                None
            } else {
                panic!(
                    "GPU test requires an adapter: {e}. Set {ALLOW_NO_GPU_ENV}=1 to skip GPU tests explicitly."
                );
            }
        }
    }
}

/// Create a headless GPU context using the highest-performance adapter available.
pub fn create_headless_context() -> Result<GpuContext> {
    pollster::block_on(async {
        let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor {
            backends: wgpu::Backends::all(),
            ..Default::default()
        });
        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::HighPerformance,
                compatible_surface: None,
                force_fallback_adapter: false,
            })
            .await
            .ok_or_else(|| WangaError::Gpu("no suitable GPU adapter found".to_string()))?;
        let info = adapter.get_info();
        let (device, queue) = adapter
            .request_device(
                &wgpu::DeviceDescriptor {
                    label: Some("wanga-headless"),
                    required_features: wgpu::Features::empty(),
                    required_limits: wgpu::Limits::default(),
                    memory_hints: wgpu::MemoryHints::Performance,
                },
                None,
            )
            .await
            .map_err(|e| WangaError::Gpu(format!("request_device failed: {e}")))?;
        Ok(GpuContext {
            device: Arc::new(device),
            queue: Arc::new(queue),
            adapter_name: info.name,
            backend: format!("{:?}", info.backend),
        })
    })
}

struct Pipelines {
    spawn: wgpu::ComputePipeline,
    update: wgpu::ComputePipeline,
    clear: wgpu::ComputePipeline,
    spawn_layout: wgpu::BindGroupLayout,
    update_layout: wgpu::BindGroupLayout,
    clear_layout: wgpu::BindGroupLayout,
}

fn uniform_entry(binding: u32, min_size: u64) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty: wgpu::BindingType::Buffer {
            ty: wgpu::BufferBindingType::Uniform,
            has_dynamic_offset: false,
            min_binding_size: NonZeroU64::new(min_size),
        },
        count: None,
    }
}

fn storage_entry(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::COMPUTE,
        ty: wgpu::BindingType::Buffer {
            ty: wgpu::BufferBindingType::Storage { read_only: false },
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    }
}

fn build_pipelines(device: &wgpu::Device) -> Pipelines {
    let spawn_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("wanga.spawn.bgl"),
        entries: &[
            uniform_entry(0, std::mem::size_of::<SpawnUniform>() as u64),
            storage_entry(1),
            storage_entry(2),
            storage_entry(3),
        ],
    });
    let update_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("wanga.update.bgl"),
        entries: &[
            uniform_entry(0, std::mem::size_of::<SimUniform>() as u64),
            storage_entry(1),
            storage_entry(2),
            storage_entry(3),
        ],
    });
    let clear_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("wanga.clear.bgl"),
        entries: &[uniform_entry(0, 16), storage_entry(1)],
    });

    let spawn_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("wanga.spawn.wgsl"),
        source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(SPAWN_WGSL)),
    });
    let update_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("wanga.update.wgsl"),
        source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(UPDATE_WGSL)),
    });
    let clear_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("wanga.clear.wgsl"),
        source: wgpu::ShaderSource::Wgsl(Cow::Borrowed(CLEAR_WGSL)),
    });

    let spawn_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("wanga.spawn.pl"),
        bind_group_layouts: &[&spawn_bgl],
        push_constant_ranges: &[],
    });
    let update_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("wanga.update.pl"),
        bind_group_layouts: &[&update_bgl],
        push_constant_ranges: &[],
    });
    let clear_pl = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("wanga.clear.pl"),
        bind_group_layouts: &[&clear_bgl],
        push_constant_ranges: &[],
    });

    let spawn = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("wanga.spawn.pipeline"),
        layout: Some(&spawn_pl),
        module: &spawn_module,
        entry_point: Some("main"),
        compilation_options: wgpu::PipelineCompilationOptions::default(),
        cache: None,
    });
    let update = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("wanga.update.pipeline"),
        layout: Some(&update_pl),
        module: &update_module,
        entry_point: Some("main"),
        compilation_options: wgpu::PipelineCompilationOptions::default(),
        cache: None,
    });
    let clear = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: Some("wanga.clear.pipeline"),
        layout: Some(&clear_pl),
        module: &clear_module,
        entry_point: Some("main"),
        compilation_options: wgpu::PipelineCompilationOptions::default(),
        cache: None,
    });
    Pipelines {
        spawn,
        update,
        clear,
        spawn_layout: spawn_bgl,
        update_layout: update_bgl,
        clear_layout: clear_bgl,
    }
}

/// One GPU emitter's buffers and bind groups.
pub struct GpuEmitter {
    pub node_index: usize,
    pub id: String,
    pub capacity: u32,
    pub spawn_index: u64,
    pub spawned_total: u64,
    pos_age: wgpu::Buffer,
    vel_life: wgpu::Buffer,
    aux: wgpu::Buffer,
    sim_uniform: wgpu::Buffer,
    spawn_uniform: wgpu::Buffer,
    clear_uniform: wgpu::Buffer,
    spawn_bind: wgpu::BindGroup,
    update_bind: wgpu::BindGroup,
    clear_bind: wgpu::BindGroup,
}

impl GpuEmitter {
    /// Particle storage buffers in the layout expected by `wanga-render`.
    pub fn buffers(&self) -> (&wgpu::Buffer, &wgpu::Buffer, &wgpu::Buffer) {
        (&self.pos_age, &self.vel_life, &self.aux)
    }
    pub fn buffer_bytes(&self) -> u64 {
        self.capacity as u64 * 16
    }
}

/// GPU simulation state.
pub struct GpuSim {
    device: Arc<wgpu::Device>,
    queue: Arc<wgpu::Queue>,
    doc: EffectDoc,
    dt: f32,
    step: u64,
    emitters: Vec<GpuEmitter>,
    pipelines: Pipelines,
    adapter_name: String,
}

impl GpuSim {
    pub fn new(device: Arc<wgpu::Device>, queue: Arc<wgpu::Queue>, doc: &EffectDoc) -> Result<Self> {
        Self::new_with_budget(device, queue, doc, None)
    }

    /// Build GPU compute buffers with capacities clamped to `budget` (see
    /// [`wanga_format::scaled_capacities`]). Emitters clamped to zero are omitted.
    pub fn new_with_budget(
        device: Arc<wgpu::Device>,
        queue: Arc<wgpu::Queue>,
        doc: &EffectDoc,
        budget: Option<u32>,
    ) -> Result<Self> {
        doc.validate()?;
        let pipelines = build_pipelines(&device);
        let dt = 1.0 / doc.fps as f32;
        let caps = budget.map(|b| wanga_format::scaled_capacities(doc, b));
        let mut emitters = Vec::new();
        let mut enabled_index = 0usize;
        for (node_index, node) in doc.nodes.iter().enumerate() {
            let Some(em) = node.as_emitter() else { continue };
            if !em.enabled {
                continue;
            }
            let capacity = caps.as_ref().and_then(|c| c.get(enabled_index).copied()).unwrap_or(em.capacity);
            enabled_index += 1;
            if capacity == 0 {
                continue;
            }
            let bytes = capacity as u64 * 16;
            let mut dead = vec![[0.0f32, 0.0, 0.0, -1.0]; capacity as usize];
            // Keep a safety margin so the buffer is at least 16 bytes.
            if dead.is_empty() {
                dead.push([0.0, 0.0, 0.0, -1.0]);
            }
            let pos_age = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some(&format!("wanga.{}.pos_age", em.id)),
                size: bytes,
                usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: true,
            });
            pos_age.slice(..).get_mapped_range_mut().copy_from_slice(bytemuck::cast_slice(&dead));
            pos_age.unmap();
            let vel_life = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some(&format!("wanga.{}.vel_life", em.id)),
                size: bytes,
                usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: true,
            });
            {
                let mut view = vel_life.slice(..).get_mapped_range_mut();
                view.fill(0);
            }
            vel_life.unmap();
            let aux = device.create_buffer(&wgpu::BufferDescriptor {
                label: Some(&format!("wanga.{}.aux", em.id)),
                size: bytes,
                usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: true,
            });
            {
                let mut view = aux.slice(..).get_mapped_range_mut();
                view.fill(0);
            }
            aux.unmap();

            let make_uniform = |label: &str, size: u64| {
                device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some(label),
                    size,
                    usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                })
            };
            let sim_uniform = make_uniform(&format!("wanga.{}.sim_u", em.id), std::mem::size_of::<SimUniform>() as u64);
            let spawn_uniform = make_uniform(&format!("wanga.{}.spawn_u", em.id), std::mem::size_of::<SpawnUniform>() as u64);
            let clear_uniform = make_uniform(&format!("wanga.{}.clear_u", em.id), 16);

            let spawn_bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(&format!("wanga.{}.spawn_bind", em.id)),
                layout: &pipelines.spawn_layout,
                entries: &[
                    wgpu::BindGroupEntry { binding: 0, resource: spawn_uniform.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 1, resource: pos_age.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 2, resource: vel_life.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 3, resource: aux.as_entire_binding() },
                ],
            });
            let update_bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(&format!("wanga.{}.update_bind", em.id)),
                layout: &pipelines.update_layout,
                entries: &[
                    wgpu::BindGroupEntry { binding: 0, resource: sim_uniform.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 1, resource: pos_age.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 2, resource: vel_life.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 3, resource: aux.as_entire_binding() },
                ],
            });
            let clear_bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some(&format!("wanga.{}.clear_bind", em.id)),
                layout: &pipelines.clear_layout,
                entries: &[
                    wgpu::BindGroupEntry { binding: 0, resource: clear_uniform.as_entire_binding() },
                    wgpu::BindGroupEntry { binding: 1, resource: pos_age.as_entire_binding() },
                ],
            });

            emitters.push(GpuEmitter {
                node_index,
                id: em.id.clone(),
                capacity,
                spawn_index: 0,
                spawned_total: 0,
                pos_age,
                vel_life,
                aux,
                sim_uniform,
                spawn_uniform,
                clear_uniform,
                spawn_bind,
                update_bind,
                clear_bind,
            });
        }
        Ok(Self {
            device,
            queue,
            doc: doc.clone(),
            dt,
            step: 0,
            emitters,
            pipelines,
            adapter_name: String::new(),
        })
    }

    pub fn doc(&self) -> &EffectDoc {
        &self.doc
    }
    pub fn dt(&self) -> f32 {
        self.dt
    }
    pub fn step_count(&self) -> u64 {
        self.step
    }
    pub fn time_sec(&self) -> f32 {
        self.step as f32 * self.dt
    }
    pub fn emitters(&self) -> &[GpuEmitter] {
        &self.emitters
    }
    pub fn device(&self) -> &Arc<wgpu::Device> {
        &self.device
    }
    pub fn queue(&self) -> &Arc<wgpu::Queue> {
        &self.queue
    }
    pub fn set_adapter_name(&mut self, name: String) {
        self.adapter_name = name;
    }
    pub fn adapter_name(&self) -> &str {
        &self.adapter_name
    }

    /// Mark all particles dead and reset spawn counters.
    pub fn reset(&mut self) {
        let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("wanga.reset") });
        for em in &mut self.emitters {
            let clear_u: [u32; 4] = [em.capacity, 0, 0, 0];
            self.queue.write_buffer(&em.clear_uniform, 0, bytemuck::cast_slice(&clear_u));
            let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor { label: Some("wanga.clear"), timestamp_writes: None });
            pass.set_pipeline(&self.pipelines.clear);
            pass.set_bind_group(0, &em.clear_bind, &[]);
            pass.dispatch_workgroups(em.capacity.div_ceil(WORKGROUP_SIZE), 1, 1);
            em.spawn_index = 0;
            em.spawned_total = 0;
        }
        self.queue.submit(Some(encoder.finish()));
        self.step = 0;
    }

    /// Advance one fixed step on the GPU.
    pub fn step(&mut self) {
        let queue = self.queue.clone();
        let dt = self.dt;
        let time = self.step as f32 * dt;
        let step_index = self.step;
        let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("wanga.step") });
        for em in &mut self.emitters {
            let Some(node) = self.doc.nodes.get(em.node_index).and_then(|n| n.as_emitter()) else { continue };
            let sched = wanga_core::schedule::SpawnSchedule {
                rate: if node.spawn.mode == SpawnMode::Burst { 0.0 } else { node.spawn.rate },
                bursts: node
                    .spawn
                    .bursts
                    .iter()
                    .map(|b| wanga_core::schedule::BurstSpec { time: b.time, count: b.count })
                    .collect(),
                start_sec: node.spawn.start_sec,
                duration_sec: node.spawn.duration_sec,
            };
            let count = sched.count_in_step(step_index, dt);
            let sim_u = pack_sim_uniform(&self.doc, node, dt, time);
            queue.write_buffer(&em.sim_uniform, 0, bytemuck::bytes_of(&sim_u));

            let skip = count.saturating_sub(em.capacity);
            let batch = count - skip;
            if batch > 0 {
                let first_dispatch = (em.spawn_index + skip as u64) as u32;
                let spawn_u = pack_spawn_uniform(&self.doc, node, first_dispatch, batch);
                queue.write_buffer(&em.spawn_uniform, 0, bytemuck::bytes_of(&spawn_u));
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor { label: Some("wanga.spawn"), timestamp_writes: None });
                pass.set_pipeline(&self.pipelines.spawn);
                pass.set_bind_group(0, &em.spawn_bind, &[]);
                pass.dispatch_workgroups(batch.div_ceil(WORKGROUP_SIZE), 1, 1);
            }
            {
                let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor { label: Some("wanga.update"), timestamp_writes: None });
                pass.set_pipeline(&self.pipelines.update);
                pass.set_bind_group(0, &em.update_bind, &[]);
                pass.dispatch_workgroups(em.capacity.div_ceil(WORKGROUP_SIZE), 1, 1);
            }
            em.spawn_index += count as u64;
            // Only the surviving `batch` spawns count, matching the CPU reference when a
            // burst asks for more particles than the emitter capacity can hold.
            em.spawned_total += batch as u64;
        }
        queue.submit(Some(encoder.finish()));
        self.step += 1;
    }

    /// Advance to an absolute step (resets and replays when seeking backwards).
    pub fn simulate_to_step(&mut self, target_step: u64) {
        if target_step < self.step {
            self.reset();
        }
        while self.step < target_step {
            self.step();
        }
    }

    pub fn simulate_to_time(&mut self, time_sec: f32) {
        let max_step = (self.doc.duration_sec * self.doc.fps as f32).round().max(1.0) as u64;
        let target = ((time_sec.max(0.0) * self.doc.fps as f32).round() as u64).min(max_step);
        self.simulate_to_step(target);
    }

    /// Copy one buffer to the host (blocking).
    fn read_buffer(&self, buffer: &wgpu::Buffer, size: u64) -> Vec<u8> {
        let staging = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("wanga.readback.staging"),
            size,
            usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("wanga.readback") });
        encoder.copy_buffer_to_buffer(buffer, 0, &staging, 0, size);
        self.queue.submit(Some(encoder.finish()));
        let slice = staging.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |res| {
            let _ = tx.send(res);
        });
        let _ = self.device.poll(wgpu::Maintain::Wait);
        match rx.recv() {
            Ok(Ok(())) => {}
            _ => return vec![0u8; size as usize],
        }
        let data = slice.get_mapped_range().to_vec();
        staging.unmap();
        data
    }

    /// Read back all particles from all emitters (CPU sync; for tests, parity checks and HUD counts).
    pub fn readback(&self) -> Vec<GpuEmitterReadback> {
        self.emitters
            .iter()
            .map(|em| {
                let bytes = em.buffer_bytes();
                let to_vec4 = |raw: Vec<u8>| -> Vec<[f32; 4]> {
                    bytemuck::cast_slice::<u8, f32>(&raw)
                        .chunks_exact(4)
                        .take(em.capacity as usize)
                        .map(|c| [c[0], c[1], c[2], c[3]])
                        .collect()
                };
                let pos_age = to_vec4(self.read_buffer(&em.pos_age, bytes));
                let vel_life = to_vec4(self.read_buffer(&em.vel_life, bytes));
                let aux = to_vec4(self.read_buffer(&em.aux, bytes));
                GpuEmitterReadback { id: em.id.clone(), capacity: em.capacity as usize, pos_age, vel_life, aux }
            })
            .collect()
    }

    /// Alive particle count per emitter (requires a readback of `pos_age` only).
    pub fn read_alive_counts(&self) -> Vec<(String, usize)> {
        self.emitters
            .iter()
            .map(|em| {
                let raw = self.read_buffer(&em.pos_age, em.buffer_bytes());
                let floats = bytemuck::cast_slice::<u8, f32>(&raw);
                let alive = floats.chunks_exact(4).filter(|c| c[3] >= 0.0 && c[3] < f32::INFINITY).count();
                // `pos_age.w` stores age, so a live particle has age >= 0. Dead is -1.
                (em.id.clone(), alive)
            })
            .collect()
    }
}

/// Host copy of one emitter's particle slots.
#[derive(Debug, Clone)]
pub struct GpuEmitterReadback {
    pub id: String,
    pub capacity: usize,
    pub pos_age: Vec<[f32; 4]>,
    pub vel_life: Vec<[f32; 4]>,
    pub aux: Vec<[f32; 4]>,
}

impl GpuEmitterReadback {
    pub fn is_alive(&self, slot: usize) -> bool {
        let age = self.pos_age[slot][3];
        let life = self.vel_life[slot][3];
        age >= 0.0 && age < life
    }
    pub fn alive_count(&self) -> usize {
        (0..self.capacity).filter(|&i| self.is_alive(i)).count()
    }
}
