//! Engine-agnostic Wanga VFX runtime.
//!
//! One `EffectInstance` owns a parsed `.wfx.json`, a deterministic fixed-step CPU
//! solver, a parameter store and a playback clock. It needs no GPU and no OS, so the
//! same code drives the C ABI (`wanga-ffi`), the WebAssembly build (`wanga-wasm`),
//! editor previews and the engine plugins. Particle shading values (size, HDR color)
//! follow the sprite shader in `wanga-render`, so every host draws the same look.

pub mod render;

pub use render::{EmitterRenderInfo, RuntimeTrailPoint};

use std::collections::{BTreeMap, VecDeque};
use wanga_core::{Curve1D, Gradient1D, ParamValue, Result};
use wanga_format::transform::{max_scale, render_matrix_at};
use wanga_format::{EffectDoc, ScalabilityTier};
use wanga_sim_cpu::CpuSim;

/// ABI revision shared by the C header, the wasm module and the engine plugins.
pub const RUNTIME_ABI_VERSION: u32 = 3;

/// Maximum number of undelivered runtime events kept per instance. When the queue is full,
/// the oldest event is dropped so the newest events stay available to the host.
pub const MAX_QUEUED_EVENTS: usize = 256;

/// Number of procedural sprite shape codes exposed to hosts (`0..=SPRITE_SHAPE_COUNT - 1`).
pub use wanga_format::SPRITE_SHAPE_COUNT;

/// Playback state of an [`EffectInstance`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlaybackState {
    Stopped,
    Playing,
    Paused,
    Finished,
}

impl PlaybackState {
    pub fn as_u32(self) -> u32 {
        match self {
            PlaybackState::Stopped => 0,
            PlaybackState::Playing => 1,
            PlaybackState::Paused => 2,
            PlaybackState::Finished => 3,
        }
    }
}

/// An event produced by the runtime while advancing: `"started"`, `"looped"`,
/// `"finished"` or `"audio_cue"` (with the cue id as payload).
#[derive(Debug, Clone, PartialEq)]
pub struct RuntimeEvent {
    pub name: String,
    pub payload: String,
    pub time: f32,
}

impl RuntimeEvent {
    fn new(name: &str, payload: impl Into<String>, time: f32) -> Self {
        Self { name: name.to_string(), payload: payload.into(), time }
    }
}

/// A live particle ready for drawing (64 bytes, C-compatible). The packed wasm /
/// float representation is a 16-float (64-byte) stride with the same layout.
#[derive(Debug, Clone, Copy, PartialEq)]
#[repr(C)]
pub struct RuntimeParticle {
    pub position: [f32; 3],
    pub size: f32,
    /// HDR color: rgb already multiplied by tint, emissive and intensity.
    pub color: [f32; 4],
    pub velocity: [f32; 3],
    pub age_norm: f32,
    pub age: f32,
    pub emitter_index: u32,
    /// Procedural sprite shape of the emitter (`0..=SPRITE_SHAPE_COUNT - 1`, see `SpriteShape::code`).
    pub sprite: u32,
    /// Per-particle random seed in [0, 1] (shape rotation, frame pick).
    pub seed: f32,
}

impl RuntimeParticle {
    /// Number of `f32` values in the packed representation.
    pub const FLOATS: usize = 16;

    /// Pack as `[x, y, z, size, r, g, b, a, vx, vy, vz, age_norm, age, emitter, sprite, seed]`.
    pub fn to_floats(self) -> [f32; Self::FLOATS] {
        [
            self.position[0],
            self.position[1],
            self.position[2],
            self.size,
            self.color[0],
            self.color[1],
            self.color[2],
            self.color[3],
            self.velocity[0],
            self.velocity[1],
            self.velocity[2],
            self.age_norm,
            self.age,
            self.emitter_index as f32,
            self.sprite as f32,
            self.seed,
        ]
    }
}

#[derive(Clone)]
struct EmitterStyle {
    gradient: Gradient1D,
    curve: Curve1D,
    size_scale: f32,
    emissive: f32,
    base_color: [f32; 4],
    sprite: u32,
}

/// A playable instance of one effect.
pub struct EffectInstance {
    doc: EffectDoc,
    sim: CpuSim,
    params: ParamValueStore,
    styles: BTreeMap<usize, EmitterStyle>,
    /// Audio cues sorted by time: `(at_sec, id)`.
    cues: Vec<(f32, String)>,
    state: PlaybackState,
    loop_enabled: bool,
    /// Fixed-step accumulator in f64 to avoid drift across long running sessions.
    accumulator: f64,
    cue_index: usize,
    loops: u64,
    events: VecDeque<RuntimeEvent>,
    tier: ScalabilityTier,
}

/// Small wrapper over [`wanga_core::ParamStore`] that also keeps parameter bounds.
struct ParamValueStore {
    store: wanga_core::ParamStore,
    defs: Vec<wanga_core::ParamDef>,
}

impl ParamValueStore {
    fn new(defs: &[wanga_core::ParamDef]) -> Self {
        Self { store: wanga_core::ParamStore::from_defs(defs), defs: defs.to_vec() }
    }

    fn set_f32(&mut self, name: &str, mut value: f32) -> bool {
        let Some(def) = self.defs.iter().find(|d| d.name == name && d.kind == wanga_core::ParamKind::F32) else {
            return false;
        };
        if !value.is_finite() {
            return false;
        }
        if let Some(min) = def.min {
            value = value.max(min);
        }
        if let Some(max) = def.max {
            value = value.min(max);
        }
        self.store.set(name, ParamValue::F32(value))
    }

    fn set_color(&mut self, name: &str, mut value: [f32; 4]) -> bool {
        let Some(def) = self.defs.iter().find(|d| d.name == name && d.kind == wanga_core::ParamKind::Color) else {
            return false;
        };
        if !value.iter().all(|v| v.is_finite()) {
            return false;
        }
        if let Some(lo) = def.min {
            for c in &mut value {
                *c = c.max(lo);
            }
        }
        if let Some(hi) = def.max {
            for c in &mut value {
                *c = c.min(hi);
            }
        }
        self.store.set(name, ParamValue::Color(value))
    }

    fn f32_or(&self, name: &str, default: f32) -> f32 {
        self.store.f32_or(name, default)
    }

    fn color_or(&self, name: &str, default: [f32; 4]) -> [f32; 4] {
        self.store.color_or(name, default)
    }

    fn get(&self, name: &str) -> Option<&ParamValue> {
        self.store.get(name)
    }
}

impl EffectInstance {
    /// Build an instance from a validated document at the Ultra tier.
    pub fn new(doc: EffectDoc) -> Result<Self> {
        let tier = ScalabilityTier::Ultra;
        let budget = tier.budget(&doc.scalability.tiers);
        let sim = CpuSim::new_with_budget(&doc, Some(budget))?;
        let mut styles = BTreeMap::new();
        for (i, node) in doc.nodes.iter().enumerate() {
            if let Some(em) = node.as_emitter() {
                styles.insert(
                    i,
                    EmitterStyle {
                        gradient: em.renderer.gradient(),
                        curve: em.renderer.size_curve(),
                        size_scale: em.renderer.size_scale,
                        emissive: em.renderer.emissive,
                        base_color: em.renderer.color,
                        sprite: em.renderer.sprite.code() as u32,
                    },
                );
            }
        }
        let mut cues: Vec<(f32, String)> = doc.audio_cues.iter().map(|c| (c.at_sec.max(0.0), c.id.clone())).collect();
        cues.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        let params = ParamValueStore::new(&doc.parameters);
        let loop_enabled = doc.looping;
        Ok(Self {
            doc,
            sim,
            params,
            styles,
            cues,
            state: PlaybackState::Stopped,
            loop_enabled,
            accumulator: 0.0,
            cue_index: 0,
            loops: 0,
            events: VecDeque::new(),
            tier,
        })
    }

    /// Current scalability tier (default Ultra).
    pub fn tier(&self) -> ScalabilityTier {
        self.tier
    }

    /// Select a scalability tier and rebuild the simulation with that tier's total
    /// `max_particles` budget (`wanga_format::scaled_capacities`). The rebuild resets the
    /// simulation to t = 0; a Finished effect becomes Paused, other states are kept.
    pub fn set_tier(&mut self, tier: ScalabilityTier) -> bool {
        if tier == self.tier {
            return true;
        }
        let budget = tier.budget(&self.doc.scalability.tiers);
        let Ok(sim) = CpuSim::new_with_budget(&self.doc, Some(budget)) else {
            return false;
        };
        self.sim = sim;
        self.tier = tier;
        self.accumulator = 0.0;
        self.cue_index = 0;
        if self.state == PlaybackState::Finished {
            self.state = PlaybackState::Paused;
        }
        true
    }

    /// Parse `.wfx.json` text and build an instance.
    pub fn from_json(text: &str) -> Result<Self> {
        Self::new(EffectDoc::from_json(text)?)
    }

    /// Load a `.wfx.json` file and build an instance.
    pub fn from_file(path: &std::path::Path) -> Result<Self> {
        Self::new(EffectDoc::load(path)?)
    }

    pub fn doc(&self) -> &EffectDoc {
        &self.doc
    }

    pub fn duration(&self) -> f32 {
        self.doc.duration_sec
    }

    pub fn fps(&self) -> u32 {
        self.doc.fps
    }

    /// Duration of one fixed simulation step in seconds.
    pub fn step_dt(&self) -> f32 {
        self.sim.dt()
    }

    /// Number of fixed steps in one cycle.
    pub fn cycle_steps(&self) -> u64 {
        (self.doc.duration_sec * self.doc.fps as f32).round().max(1.0) as u64
    }

    /// Current playback time in seconds, clamped to the effect duration.
    pub fn time(&self) -> f32 {
        self.sim.time_sec().min(self.doc.duration_sec)
    }

    pub fn state(&self) -> PlaybackState {
        self.state
    }

    pub fn is_playing(&self) -> bool {
        self.state == PlaybackState::Playing
    }

    pub fn looping(&self) -> bool {
        self.loop_enabled
    }

    pub fn set_loop(&mut self, looping: bool) {
        self.loop_enabled = looping;
    }

    /// Number of completed loop wraps since the instance was created.
    pub fn loops(&self) -> u64 {
        self.loops
    }

    /// Total spawned particles across all emitters in the current cycle.
    pub fn spawned_total(&self) -> u64 {
        self.sim.total_spawned()
    }

    fn push_event(&mut self, name: &str, payload: &str, time: f32) {
        if self.events.len() >= MAX_QUEUED_EVENTS {
            self.events.pop_front();
        }
        self.events.push_back(RuntimeEvent::new(name, payload, time));
    }

    /// Reset the simulation to t = 0 and start playing.
    pub fn restart(&mut self) {
        self.sim.reset();
        self.accumulator = 0.0;
        self.cue_index = 0;
        self.state = PlaybackState::Playing;
        self.push_event("started", "", 0.0);
    }

    /// Start or resume playback. Restarts a finished effect.
    pub fn play(&mut self) {
        match self.state {
            PlaybackState::Finished => self.restart(),
            _ => self.state = PlaybackState::Playing,
        }
    }

    pub fn pause(&mut self) {
        if self.state == PlaybackState::Playing {
            self.state = PlaybackState::Paused;
        }
    }

    pub fn toggle(&mut self) {
        if self.state == PlaybackState::Playing {
            self.pause();
        } else {
            self.play();
        }
    }

    /// Stop and rewind without emitting events.
    pub fn stop(&mut self) {
        self.sim.reset();
        self.accumulator = 0.0;
        self.cue_index = 0;
        self.state = PlaybackState::Stopped;
    }

    /// Jump to an absolute time (seconds), replaying from t = 0 when going backwards.
    pub fn seek(&mut self, time_sec: f32) {
        let target = if time_sec.is_finite() { time_sec.clamp(0.0, self.doc.duration_sec) } else { 0.0 };
        self.sim.simulate_to_time(target);
        self.accumulator = 0.0;
        let now = self.sim.time_sec();
        self.cue_index = self.cues.iter().filter(|(t, _)| *t <= now + 1e-4).count();
        if self.state == PlaybackState::Finished && target < self.doc.duration_sec {
            self.state = PlaybackState::Paused;
        }
    }

    /// Pre-simulate `steps` fixed steps from t = 0 without touching the playback
    /// state or emitting events (used for "start warm" exports).
    pub fn prewarm(&mut self, steps: u32) {
        let steps = (steps as u64).min(self.cycle_steps());
        self.sim.reset();
        for _ in 0..steps {
            self.sim.step();
        }
        let now = self.sim.time_sec();
        self.cue_index = self.cues.iter().filter(|(t, _)| *t <= now + 1e-4).count();
        self.accumulator = 0.0;
        if self.state == PlaybackState::Finished {
            self.state = PlaybackState::Paused;
        }
    }

    /// Advance playback by `dt` seconds using a fixed-step accumulator. Only steps
    /// while playing. Extra time after a non-looping effect finishes is discarded;
    /// for a looping effect it carries into the next cycle.
    pub fn advance(&mut self, dt: f32) {
        if self.state != PlaybackState::Playing || !dt.is_finite() || dt <= 0.0 {
            return;
        }
        self.accumulator += dt.min(10.0) as f64;
        let step_dt = self.sim.dt() as f64;
        let max_step = self.cycle_steps();
        while self.accumulator + 1e-6 >= step_dt {
            self.accumulator = (self.accumulator - step_dt).max(0.0);
            let prev_time = self.sim.time_sec();
            self.sim.step();
            let now = self.sim.time_sec();
            while self.cue_index < self.cues.len() && self.cues[self.cue_index].0 <= now + 1e-4 {
                let (at, id) = self.cues[self.cue_index].clone();
                if at > prev_time - 1e-4 {
                    self.push_event("audio_cue", &id, at);
                }
                self.cue_index += 1;
            }
            if self.sim.step_count() >= max_step {
                if self.loop_enabled {
                    self.sim.reset();
                    self.cue_index = 0;
                    self.loops += 1;
                    self.push_event("looped", "", self.doc.duration_sec);
                } else {
                    self.state = PlaybackState::Finished;
                    self.accumulator = 0.0;
                    self.push_event("finished", "", self.doc.duration_sec);
                    break;
                }
            }
        }
    }

    /// Read and clear queued runtime events.
    pub fn drain_events(&mut self) -> Vec<RuntimeEvent> {
        self.events.drain(..).collect()
    }

    /// Pop the oldest queued runtime event.
    pub fn pop_event(&mut self) -> Option<RuntimeEvent> {
        self.events.pop_front()
    }

    /// Events waiting to be drained, oldest first, without removing them.
    pub fn queued_events(&self) -> impl Iterator<Item = &RuntimeEvent> + '_ {
        self.events.iter()
    }

    /// Number of queued runtime events (never more than [`MAX_QUEUED_EVENTS`]).
    pub fn event_count(&self) -> usize {
        self.events.len()
    }

    // ---- parameters -------------------------------------------------------------

    /// Set a float parameter. Returns `false` for unknown names, wrong kinds or
    /// non-finite values. Values are clamped to the document's `min`/`max`.
    pub fn set_f32(&mut self, name: &str, value: f32) -> bool {
        self.params.set_f32(name, value)
    }

    /// Set a color parameter.
    pub fn set_color(&mut self, name: &str, value: [f32; 4]) -> bool {
        self.params.set_color(name, value)
    }

    pub fn get_f32(&self, name: &str) -> Option<f32> {
        self.params.get(name).and_then(|v| v.as_f32())
    }

    pub fn get_color(&self, name: &str) -> Option<[f32; 4]> {
        self.params.get(name).and_then(|v| v.as_color())
    }

    /// Current `intensity` parameter (default 1.0).
    pub fn intensity(&self) -> f32 {
        self.params.f32_or("intensity", 1.0)
    }

    /// Current `tint` parameter (default opaque white).
    pub fn tint(&self) -> [f32; 4] {
        self.params.color_or("tint", [1.0, 1.0, 1.0, 1.0])
    }

    // ---- particles --------------------------------------------------------------

    /// Number of live particles.
    pub fn particle_count(&self) -> u32 {
        self.sim.active_particles() as u32
    }

    fn shade(
        &self,
        slot: &wanga_sim_cpu::CpuParticle,
        style: &EmitterStyle,
        emitter_index: u32,
        render_matrix: &[f32; 16],
        scale_factor: f32,
        intensity: f32,
        tint: [f32; 4],
    ) -> RuntimeParticle {
        let tn = (slot.age / slot.lifetime).clamp(0.0, 1.0);
        let grad = style.gradient.eval(tn, style.base_color);
        let curve = style.curve.eval(tn, 0.0).max(0.0);
        let k = style.emissive * intensity;
        let (position, velocity, size) = render::transform_sim_particle(
            render_matrix,
            scale_factor,
            slot.pos,
            slot.vel,
            slot.size * style.size_scale * curve,
        );
        RuntimeParticle {
            position,
            size,
            color: [
                grad[0] * tint[0] * k,
                grad[1] * tint[1] * k,
                grad[2] * tint[2] * k,
                (grad[3] * tint[3]).clamp(0.0, 1.0),
            ],
            velocity,
            age_norm: tn,
            age: slot.age,
            emitter_index,
            sprite: style.sprite,
            seed: slot.seed.clamp(0.0, 1.0),
        }
    }

    /// Metadata for every enabled emitter, indexed like `RuntimeParticle::emitter_index`.
    /// Includes renderer kind, mesh/sprite codes, per-emitter parameters and world matrices.
    pub fn emitter_infos(&self) -> Vec<EmitterRenderInfo> {
        render::build_emitter_infos(&self.doc, &self.sim)
    }

    /// Ribbon and beam centerline samples for the current simulation state, in world space.
    pub fn trail_points(&self) -> Vec<RuntimeTrailPoint> {
        let intensity = self.intensity();
        let tint = self.tint();
        render::build_trail_points(&self.doc, &self.sim, intensity, tint, self.time())
    }

    /// Collect the live particles with size and HDR color applied.
    pub fn particles(&self) -> Vec<RuntimeParticle> {
        let mut out = Vec::with_capacity(self.particle_count() as usize);
        self.copy_particles(&mut out);
        out
    }

    /// Fill `out` with the live particles (cleared first, then grown to fit);
    /// returns the number written.
    pub fn copy_particles(&self, out: &mut Vec<RuntimeParticle>) -> usize {
        let intensity = self.intensity();
        let tint = self.tint();
        out.clear();
        out.reserve(self.particle_count() as usize);
        for (emitter_index, em) in self.sim.emitters().iter().enumerate() {
            let Some(style) = self.styles.get(&em.node_index) else { continue };
            let render_matrix = render_matrix_at(&self.doc, em.node_index);
            let scale_factor = max_scale(&render_matrix);
            for slot in &em.slots {
                if slot.is_alive() {
                    out.push(self.shade(
                        slot,
                        style,
                        emitter_index as u32,
                        &render_matrix,
                        scale_factor,
                        intensity,
                        tint,
                    ));
                }
            }
        }
        out.len()
    }
}
