//! Deterministic CPU reference solver for Wanga VFX.
//!
//! Mirrors the WGSL compute shaders in `wanga-sim-gpu` operation-for-operation so that
//! fixed-step CPU and GPU simulations agree within 1e-3 m. Also serves as the Tier 0
//! fallback and headless CI truth model.

pub mod physics;

use std::collections::BTreeMap;
use wanga_core::{rand4, Vec3, WangaError, Result};
use wanga_format::gpu::{MAX_FORCES, FORCE_STRIDE};
use wanga_format::{EffectDoc, EmitterNode, ForceConfig};

pub use physics::{spawn_particle, step_particle, ParticleSeed};

/// One particle slot. `age < 0` or `age >= lifetime` means the slot is dead.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CpuParticle {
    pub pos: [f32; 3],
    pub vel: [f32; 3],
    pub age: f32,
    pub lifetime: f32,
    pub size: f32,
    pub seed: f32,
    /// Spawn index that last wrote this slot (for GPU parity diagnostics).
    pub spawn_index: u32,
}

impl CpuParticle {
    pub fn dead() -> Self {
        Self { pos: [0.0; 3], vel: [0.0; 3], age: -1.0, lifetime: 0.0, size: 0.0, seed: 0.0, spawn_index: u32::MAX }
    }
    pub fn is_alive(&self) -> bool {
        self.age >= 0.0 && self.age < self.lifetime
    }
    pub fn pos_vec(&self) -> Vec3 {
        Vec3::from_array(self.pos)
    }
}

/// Simulation events emitted during a step (death events for runtime listeners).
#[derive(Debug, Clone, PartialEq)]
pub struct SimEvent {
    pub kind: SimEventKind,
    pub emitter_id: String,
    pub position: [f32; 3],
    pub time: f32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SimEventKind {
    Death,
    Custom(u32),
}

#[derive(Debug, Clone)]
pub struct CpuEmitterState {
    pub node_index: usize,
    pub id: String,
    pub capacity: usize,
    pub spawn_index: u64,
    pub spawned_total: u64,
    pub slots: Vec<CpuParticle>,
}

impl CpuEmitterState {
    pub fn alive_count(&self) -> usize {
        self.slots.iter().filter(|p| p.is_alive()).count()
    }
}

/// Snapshot of all enabled emitters at one step, used for rendering and parity checks.
#[derive(Debug, Clone)]
pub struct CpuFrame {
    pub step: u64,
    pub emitters: Vec<CpuEmitterFrame>,
}

#[derive(Debug, Clone)]
pub struct CpuEmitterFrame {
    pub node_index: usize,
    pub id: String,
    pub capacity: u32,
    pub slots: Vec<CpuParticle>,
}

pub struct CpuSim {
    doc: EffectDoc,
    dt: f32,
    step: u64,
    emitters: Vec<CpuEmitterState>,
    last_events: Vec<SimEvent>,
    /// Packed force state for fast stepping, rebuilt on reset.
    packed_forces: BTreeMap<usize, PackedForces>,
}

/// Pre-extracted force data for one emitter, matching the GPU uniform layout.
#[derive(Debug, Clone)]
pub(crate) struct PackedForces {
    pub count: usize,
    pub slots: [[f32; 4]; MAX_FORCES * FORCE_STRIDE],
}

impl PackedForces {
    pub fn pack(em: &EmitterNode, dt: f32) -> Self {
        let mut slots = [[0.0f32; 4]; MAX_FORCES * FORCE_STRIDE];
        let count = em.forces.len().min(MAX_FORCES);
        for (i, f) in em.forces.iter().take(MAX_FORCES).enumerate() {
            let base = i * FORCE_STRIDE;
            let (s0, s1, s2) = match f {
                ForceConfig::Gravity { accel } => ([0.0, accel[0], accel[1], accel[2]], [0.0; 4], [0.0; 4]),
                ForceConfig::Drag { per_sec } => ([1.0, (-per_sec * dt).exp(), 0.0, 0.0], [0.0; 4], [0.0; 4]),
                ForceConfig::Vortex { axis, center, strength, radius } => (
                    [2.0, axis[0], axis[1], axis[2]],
                    [*strength, *radius, center[0], center[1]],
                    [center[2], 0.0, 0.0, 0.0],
                ),
                ForceConfig::Attractor { center, strength, radius } => (
                    [3.0, center[0], center[1], center[2]],
                    [*radius, *strength, 0.0, 0.0],
                    [0.0; 4],
                ),
                ForceConfig::CurlNoise { strength, frequency, speed } => {
                    ([4.0, *strength, *frequency, *speed], [0.0; 4], [0.0; 4])
                }
                ForceConfig::ColliderPlane { y, bounce, friction } => {
                    ([5.0, *y, *bounce, *friction], [0.0; 4], [0.0; 4])
                }
                ForceConfig::ColliderSphere { center, radius, bounce, friction } => (
                    [6.0, center[0], center[1], center[2]],
                    [*radius, *bounce, *friction, 0.0],
                    [0.0; 4],
                ),
                ForceConfig::SwirlField { axis, center, spin, pull, lift, radius } => {
                    let len = (axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]).sqrt();
                    let inv = if len > 1e-6 { 1.0 / len } else { 0.0 };
                    (
                        [7.0, axis[0] * inv, axis[1] * inv, axis[2] * inv],
                        [*spin, *pull, *lift, *radius],
                        [center[0], center[1], center[2], 0.0],
                    )
                }
            };
            slots[base] = s0;
            slots[base + 1] = s1;
            slots[base + 2] = s2;
        }
        Self { count, slots }
    }
}

impl CpuSim {
    pub fn new(doc: &EffectDoc) -> Result<Self> {
        Self::new_with_budget(doc, None)
    }

    /// Build a simulation whose enabled-emitter capacities are clamped to `budget`
    /// (see [`wanga_format::scaled_capacities`]). `None` keeps the authored capacities.
    pub fn new_with_budget(doc: &EffectDoc, budget: Option<u32>) -> Result<Self> {
        doc.validate()?;
        let dt = 1.0 / doc.fps as f32;
        let caps = budget.map(|b| wanga_format::scaled_capacities(doc, b));
        let emitters = doc
            .nodes
            .iter()
            .enumerate()
            .filter_map(|(i, n)| n.as_emitter().map(|e| (i, e)))
            .filter(|(_, e)| e.enabled)
            .enumerate()
            .map(|(ei, (i, e))| {
                let capacity = caps.as_ref().and_then(|c| c.get(ei).copied()).unwrap_or(e.capacity) as usize;
                CpuEmitterState {
                    node_index: i,
                    id: e.id.clone(),
                    capacity,
                    spawn_index: 0,
                    spawned_total: 0,
                    slots: vec![CpuParticle::dead(); capacity],
                }
            })
            .collect();
        let mut packed_forces = BTreeMap::new();
        for (i, node) in doc.nodes.iter().enumerate() {
            if let Some(em) = node.as_emitter() {
                packed_forces.insert(i, PackedForces::pack(em, dt));
            }
        }
        Ok(Self { doc: doc.clone(), dt, step: 0, emitters, last_events: Vec::new(), packed_forces })
    }

    pub fn doc(&self) -> &EffectDoc {
        &self.doc
    }

    pub fn fps(&self) -> u32 {
        self.doc.fps
    }

    pub fn dt(&self) -> f32 {
        self.dt
    }

    /// Current step index (number of fixed steps simulated since reset).
    pub fn step_count(&self) -> u64 {
        self.step
    }

    pub fn time_sec(&self) -> f32 {
        self.step as f32 * self.dt
    }

    pub fn last_events(&self) -> &[SimEvent] {
        &self.last_events
    }

    pub fn reset(&mut self) {
        self.step = 0;
        self.last_events.clear();
        for em in &mut self.emitters {
            em.spawn_index = 0;
            em.spawned_total = 0;
            for slot in &mut em.slots {
                *slot = CpuParticle::dead();
            }
        }
    }

    /// Advance one fixed step: spawn, then integrate every emitter.
    pub fn step(&mut self) {
        self.last_events.clear();
        let effect_seed = self.doc.seed;
        let dt = self.dt;
        let time_before = self.step as f32 * dt;
        let step_index = self.step;
        for ei in 0..self.emitters.len() {
            let node_index = self.emitters[ei].node_index;
            let request = match self.doc.nodes[node_index].as_emitter() {
                Some(em) => {
                    let sched = wanga_core::schedule::SpawnSchedule {
                        rate: if em.spawn.mode == wanga_format::SpawnMode::Burst { 0.0 } else { em.spawn.rate },
                        bursts: em
                            .spawn
                            .bursts
                            .iter()
                            .map(|b| wanga_core::schedule::BurstSpec { time: b.time, count: b.count })
                            .collect(),
                        start_sec: em.spawn.start_sec,
                        duration_sec: em.spawn.duration_sec,
                    };
                    let count = sched.count_in_step(step_index, dt);
                    Some((count, em.clone()))
                }
                None => None,
            };
            let Some((count, em)) = request else { continue };
            let capacity = self.emitters[ei].capacity;
            let first_index = self.emitters[ei].spawn_index;
            if capacity == 0 {
                self.emitters[ei].spawn_index = first_index + count as u64;
                continue;
            }
            // Spawn up to `count` particles. If more than capacity spawn in one step, the
            // last `capacity` spawns survive (ring overwrite), matching the GPU dispatch.
            let skip = count.saturating_sub(capacity as u32);
            for k in skip..count {
                let idx_u64 = first_index + k as u64;
                let idx = idx_u64 as u32;
                let slot = (idx_u64 % capacity as u64) as usize;
                let p = physics::spawn_particle(effect_seed, &em, idx);
                self.emitters[ei].slots[slot] = p;
                self.emitters[ei].spawned_total += 1;
            }
            self.emitters[ei].spawn_index = first_index + count as u64;

            // Integrate all slots (CPU reference order).
            let forces = &self.packed_forces[&node_index];
            let mut events = Vec::new();
            for slot in &mut self.emitters[ei].slots {
                let was_alive = slot.is_alive();
                let prev_age = slot.age;
                physics::step_particle(slot, forces, dt, time_before, &em.origin);
                if was_alive && prev_age >= 0.0 && !slot.is_alive() {
                    events.push(SimEvent {
                        kind: SimEventKind::Death,
                        emitter_id: em.id.clone(),
                        position: slot.pos,
                        time: (step_index as f32 + 1.0) * dt,
                    });
                }
            }
            self.last_events.extend(events);
        }
        self.step += 1;
    }

    /// Advance to an absolute step. Resets and replays when seeking backwards.
    pub fn simulate_to_step(&mut self, target_step: u64) {
        if target_step < self.step {
            self.reset();
        }
        while self.step < target_step {
            self.step();
        }
    }

    /// Advance to an absolute time in seconds (rounded to the nearest fixed step).
    pub fn simulate_to_time(&mut self, time_sec: f32) {
        let max_step = (self.doc.duration_sec * self.doc.fps as f32).round().max(1.0) as u64;
        let target = ((time_sec.max(0.0) * self.doc.fps as f32).round() as u64).min(max_step);
        self.simulate_to_step(target);
    }

    pub fn active_particles(&self) -> usize {
        self.emitters.iter().map(|e| e.alive_count()).sum()
    }

    pub fn total_spawned(&self) -> u64 {
        self.emitters.iter().map(|e| e.spawned_total).sum()
    }

    pub fn emitter_state(&self, id: &str) -> Option<&CpuEmitterState> {
        self.emitters.iter().find(|e| e.id == id)
    }

    pub fn emitters(&self) -> &[CpuEmitterState] {
        &self.emitters
    }

    /// Clone current slots into a render/parity snapshot.
    pub fn frame(&self) -> CpuFrame {
        CpuFrame {
            step: self.step,
            emitters: self
                .emitters
                .iter()
                .map(|e| CpuEmitterFrame {
                    node_index: e.node_index,
                    id: e.id.clone(),
                    capacity: e.capacity as u32,
                    slots: e.slots.clone(),
                })
                .collect(),
        }
    }
}

/// Helper: mean CPU position error against another slot slice (used by parity tests).
pub fn max_position_delta(a: &[CpuParticle], b: &[CpuParticle]) -> f32 {
    if a.len() != b.len() {
        return f32::INFINITY;
    }
    let mut m = 0.0f32;
    for (pa, pb) in a.iter().zip(b) {
        if pa.is_alive() != pb.is_alive() {
            return f32::INFINITY;
        }
        if pa.is_alive() {
            let d = (pa.pos_vec() - pb.pos_vec()).length();
            m = m.max(d);
        }
    }
    m
}

/// Random stream helper used by runtime custom events (kept here so runtime has no RNG copy).
pub fn emitter_seed(doc: &EffectDoc, em: &EmitterNode, spawn_index: u32) -> [f32; 4] {
    rand4(doc.seed, em.emitter_seed, spawn_index, 3)
}

#[allow(dead_code)]
fn _assert_error_is_send(_: WangaError) {}
