//! `NODE GRAPH // FLOW` panel: editable, custom-painted flow graph for the selected emitter.
//!
//! Editing model (maps 1:1 onto `EmitterNode.forces` so every change drives the live GPU sim):
//! - `Spawn -> F0 -> F1 -> ... -> Fn -> Color Ramp -> GPU Particle Output` is the active chain.
//! - `EmitterNode.forces` holds exactly the connected chain, in order. Detached ("unwired")
//!   forces live in editor-only `EmitterGraphLayout::detached` until they are wired again; they
//!   are not part of the effect (and not saved) while disconnected.
//! - Dragging an output pin to a force input moves/inserts that force right after the source
//!   (`Spawn` = first). Dropping on `Color Ramp` ends the chain at the source (tail forces detach).
//! - Dragging a connected input pin pulls its wire off (`Color Ramp` input is a fixed sink).
//! - Right-clicking a wire cuts it. `Color Ramp -> Output` is connected while the emitter is visible.

use crate::theme::*;
use egui::{Color32, CornerRadius, Pos2, Rect, RichText, Sense, Stroke, StrokeKind, Ui, Vec2};
use std::collections::HashMap;
use wanga_format::gpu::MAX_FORCES;
use wanga_format::{Alignment, BlendMode, EffectDoc, EmitterNode, ForceConfig, MeshKind, Node, RangeF, RendererConfig, RendererKind, ShapeConfig, SpawnConfig, SpawnMode, SpriteShape, VelocityConfig};
use wanga_format::ForceConfig as F;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StageFilter {
    All,
    Spawn,
    Forces,
    Render,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Cat {
    Spawn,
    Noise,
    Field,
    Color,
    Output,
}

impl Cat {
    fn accent(self) -> Color32 {
        match self {
            Cat::Spawn => ORANGE,
            Cat::Noise => EMERALD,
            Cat::Field => CYAN,
            Cat::Color => VIOLET,
            Cat::Output => AMBER,
        }
    }
    fn stage(self) -> StageFilter {
        match self {
            Cat::Spawn => StageFilter::Spawn,
            Cat::Noise | Cat::Field => StageFilter::Forces,
            Cat::Color | Cat::Output => StageFilter::Render,
        }
    }
}

/// Graph node keys: special nodes use high reserved ids, forces use their uid (>= 1).
const KEY_SPAWN: u64 = u64::MAX;
const KEY_RAMP: u64 = u64::MAX - 1;
const KEY_OUTPUT: u64 = u64::MAX - 2;

const NODE_W: f32 = 172.0;
const NODE_H: f32 = 54.0;
const PIN_Y: f32 = 36.0;
const COL_X: [f32; 4] = [8.0, 204.0, 400.0, 596.0];
const ROW_Y0: f32 = 6.0;
const ROW_STEP: f32 = 64.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutPort {
    Spawn,
    Force(u64),
    Ramp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InPort {
    Force(u64),
    Ramp,
    Output,
}

#[derive(Debug, Clone)]
pub struct DetachedForce {
    pub uid: u64,
    pub force: ForceConfig,
}

/// Per-emitter graph layout + editor-only detached forces. Synced against `EmitterNode.forces`.
#[derive(Debug, Clone, Default)]
pub struct EmitterGraphLayout {
    pub uid_seq: u64,
    /// One uid per entry in `EmitterNode.forces` (parallel arrays, same order).
    pub chain_uids: Vec<u64>,
    /// Forces that exist only in the editor graph until wired back into the chain.
    pub detached: Vec<DetachedForce>,
    /// Graph-space top-left positions keyed by node key.
    pub positions: HashMap<u64, Vec2>,
}

fn mid_y(force_count: usize) -> f32 {
    ROW_Y0 + (force_count.saturating_sub(1)) as f32 * ROW_STEP * 0.5
}

impl EmitterGraphLayout {
    pub fn new(em: &EmitterNode) -> Self {
        let mut l = Self::default();
        l.sync(em);
        l
    }

    /// Keep `chain_uids` aligned with `em.forces` and ensure every node has a position.
    pub fn sync(&mut self, em: &EmitterNode) {
        let n = em.forces.len();
        self.positions
            .entry(KEY_SPAWN)
            .or_insert(Vec2::new(COL_X[0], ROW_Y0));
        self.positions
            .entry(KEY_RAMP)
            .or_insert(Vec2::new(COL_X[2], mid_y(n)));
        self.positions
            .entry(KEY_OUTPUT)
            .or_insert(Vec2::new(COL_X[3], mid_y(n)));
        while self.chain_uids.len() < n {
            self.uid_seq += 1;
            self.chain_uids.push(self.uid_seq);
        }
        if self.chain_uids.len() > n {
            self.chain_uids.truncate(n);
        }
        for i in 0..n {
            let uid = self.chain_uids[i];
            self.positions
                .entry(uid)
                .or_insert(Vec2::new(COL_X[1], ROW_Y0 + i as f32 * ROW_STEP));
        }
        // Drop uids that are neither in the chain nor detached (e.g. after an external doc reset).
        let mut live: Vec<u64> = self.chain_uids.clone();
        live.extend(self.detached.iter().map(|d| d.uid));
        self.positions.retain(|k, _| *k >= KEY_OUTPUT || live.contains(k));
    }

    fn all_positions(&self, em: &EmitterNode) -> Vec<Vec2> {
        let mut out = Vec::new();
        for k in [KEY_SPAWN, KEY_RAMP, KEY_OUTPUT] {
            if let Some(p) = self.positions.get(&k) {
                out.push(*p);
            }
        }
        for uid in &self.chain_uids {
            if let Some(p) = self.positions.get(uid) {
                out.push(*p);
            }
        }
        for d in &self.detached {
            if let Some(p) = self.positions.get(&d.uid) {
                out.push(*p);
            }
        }
        let _ = em;
        out
    }

    /// Reset all node coordinates into a tidy left-to-right stage layout (`L` shortcut).
    pub fn auto_layout(&mut self, em: &EmitterNode) {
        self.sync(em);
        let n = em.forces.len();
        self.positions.insert(KEY_SPAWN, Vec2::new(COL_X[0], mid_y(n)));
        for (i, uid) in self.chain_uids.iter().enumerate() {
            self.positions.insert(*uid, Vec2::new(COL_X[1], ROW_Y0 + i as f32 * ROW_STEP));
        }
        for (i, d) in self.detached.iter().enumerate() {
            self.positions.insert(d.uid, Vec2::new(COL_X[1], ROW_Y0 + (n + i + 1) as f32 * ROW_STEP));
        }
        self.positions.insert(KEY_RAMP, Vec2::new(COL_X[2], mid_y(n)));
        self.positions.insert(KEY_OUTPUT, Vec2::new(COL_X[3], mid_y(n)));
    }

    /// First free default-column slot for a newly added force.
    fn free_force_slot(&self) -> Vec2 {
        let mut y = ROW_Y0;
        loop {
            let p = Vec2::new(COL_X[1], y);
            let occupied = self.positions.values().any(|q| {
                (q.x - p.x).abs() < NODE_W * 0.6 && (q.y - p.y).abs() < NODE_H + 8.0
            });
            if !occupied {
                return p;
            }
            y += ROW_STEP;
        }
    }
}

/// One drag gesture on the graph canvas.
#[derive(Debug, Clone)]
enum GraphInteraction {
    None,
    Pan,
    /// `grab` is the offset from the pointer to the node's top-left, in graph space.
    Node { key: u64, grab: Vec2 },
    /// Dragging a wire. `pulling` is set when the drag started on a connected input pin; the
    /// wire only detaches once the pointer moves past the click threshold (`active`).
    Wire { source: OutPort, pulling: Option<InPort>, active: bool, press_pos: Pos2 },
}

impl Default for GraphInteraction {
    fn default() -> Self {
        Self::None
    }
}

pub struct GraphState {
    pub pan: Vec2,
    pub zoom: f32,
    pub stage: StageFilter,
    pub fit_pending: bool,
    pub layouts: HashMap<String, EmitterGraphLayout>,
    pub selected_node: Option<u64>,
    pub notice: Option<String>,
    pub notice_until: f64,
    shown_emitter: Option<String>,
    interaction: GraphInteraction,
    last_canvas: Vec2,
    user_navigated: bool,
}

impl Default for GraphState {
    fn default() -> Self {
        Self {
            pan: Vec2::new(6.0, 5.0),
            zoom: 0.78,
            stage: StageFilter::All,
            fit_pending: true,
            layouts: HashMap::new(),
            selected_node: None,
            notice: None,
            notice_until: -1.0,
            shown_emitter: None,
            interaction: GraphInteraction::None,
            last_canvas: Vec2::ZERO,
            user_navigated: false,
        }
    }
}

impl GraphState {
    pub fn notify(&mut self, msg: impl Into<String>, now: f64) {
        self.notice = Some(msg.into());
        self.notice_until = now + 3.5;
    }

    fn active_notice(&self, now: f64) -> Option<&str> {
        if self.notice_until > now {
            self.notice.as_deref()
        } else {
            None
        }
    }
}

/// What `show_graph` changed for the app shell.
#[derive(Debug, Default)]
pub struct GraphResult {
    pub changed: bool,
    pub select_changed: bool,
    pub status: Option<String>,
}

// ---------------------------------------------------------------------------
// Force descriptors
// ---------------------------------------------------------------------------

fn force_title(f: &ForceConfig) -> &'static str {
    match f {
        F::Gravity { .. } => "Gravity Force",
        F::Drag { .. } => "Drag Force",
        F::Vortex { .. } => "Vortex Field",
        F::Attractor { .. } => "Point Attractor",
        F::CurlNoise { .. } => "Turbulence Field",
        F::ColliderPlane { .. } => "Plane Collider",
        F::ColliderSphere { .. } => "Sphere Collider",
        F::SwirlField { .. } => "Swirl Field",
    }
}

fn force_short(f: &ForceConfig) -> &'static str {
    match f {
        F::Gravity { .. } => "GRAVITY",
        F::Drag { .. } => "DRAG",
        F::Vortex { .. } => "VORTEX",
        F::Attractor { .. } => "ATTRACTOR",
        F::CurlNoise { .. } => "TURBULENCE",
        F::ColliderPlane { .. } => "PLANE COLLIDER",
        F::ColliderSphere { .. } => "SPHERE COLLIDER",
        F::SwirlField { .. } => "SWIRL FIELD",
    }
}

fn force_cat(f: &ForceConfig) -> Cat {
    match f {
        F::CurlNoise { .. } => Cat::Noise,
        _ => Cat::Field,
    }
}

fn force_subtitle(f: &ForceConfig) -> String {
    match f {
        F::Gravity { accel } => format!("{:.2}, {:.2}, {:.2} m/s²", accel[0], accel[1], accel[2]),
        F::Drag { per_sec } => format!("{:.2} /s (damping)", per_sec),
        F::Vortex { strength, radius, .. } => format!("strength {:.1} · radius {:.2}", strength, radius),
        F::Attractor { strength, radius, .. } => format!("strength {:.1} · radius {:.2}", strength, radius),
        F::CurlNoise { strength, frequency, speed } => format!("{:.1} amp · {:.2} freq · {:.2} spd", strength, frequency, speed),
        F::ColliderPlane { y, bounce, friction } => format!("y={:.2}m · bounce {:.2} · fric {:.2}", y, bounce, friction),
        F::ColliderSphere { radius, bounce, .. } => format!("r={:.2}m · bounce {:.2}", radius, bounce),
        F::SwirlField { spin, pull, lift, .. } => format!("spin {:.1} · pull {:.1} · lift {:.1}", spin, pull, lift),
    }
}

pub fn force_choices() -> [(&'static str, &'static str, ForceConfig); 8] {
    [
        ("Gravity", "Pulls particles down (-Y). Accel 1.5 m/s².", F::Gravity { accel: [0.0, -1.5, 0.0] }),
        ("Drag", "Dampens velocity over time. 2.0 /s.", F::Drag { per_sec: 2.0 }),
        ("Vortex", "Spins particles around the Y axis. Strength 4.0, radius 1.5 m.", F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.6, 0.0], strength: 4.0, radius: 1.5 }),
        ("Attractor", "Pulls particles toward a point (0, 0.8, 0). Strength 3.0, radius 2.5 m.", F::Attractor { center: [0.0, 0.8, 0.0], strength: 3.0, radius: 2.5 }),
        ("Turbulence (Curl Noise)", "Procedural swirling noise. Amplitude 2.0, frequency 1.5.", F::CurlNoise { strength: 2.0, frequency: 1.5, speed: 0.6 }),
        ("Swirl Field", "Combined orbital spin, inward pull & helical lift.", F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], spin: 4.0, pull: 1.0, lift: 0.3, radius: 1.8 }),
        ("Plane Collider", "Bounces particles off a floor plane at y = -1.0 m.", F::ColliderPlane { y: -1.0, bounce: 0.6, friction: 0.2 }),
        ("Sphere Collider", "Deflects particles off a sphere at the origin (r = 0.7 m).", F::ColliderSphere { center: [0.0, 0.0, 0.0], radius: 0.7, bounce: 0.65, friction: 0.15 }),
    ]
}

// ---------------------------------------------------------------------------
// Chain editing operations (pure, unit-tested)
// ---------------------------------------------------------------------------

fn force_uid_index(layout: &EmitterGraphLayout, uid: u64) -> Option<usize> {
    layout.chain_uids.iter().position(|u| *u == uid)
}

fn detach_at(em: &mut EmitterNode, layout: &mut EmitterGraphLayout, idx: usize) {
    if idx < em.forces.len() && idx < layout.chain_uids.len() {
        let uid = layout.chain_uids.remove(idx);
        let force = em.forces.remove(idx);
        layout.detached.push(DetachedForce { uid, force });
    }
}

fn detach_tail_ordered(em: &mut EmitterNode, layout: &mut EmitterGraphLayout, from: usize) {
    let mut tail: Vec<DetachedForce> = Vec::new();
    while em.forces.len() > from {
        let idx = em.forces.len() - 1;
        let uid = layout.chain_uids.remove(idx);
        let force = em.forces.remove(idx);
        tail.push(DetachedForce { uid, force });
    }
    tail.reverse();
    layout.detached.extend(tail);
}

/// Run a chain edit on cloned doc+layout; validate and commit only when it reports a change
/// (returned `Some(status)`).
fn apply_chain_edit<F>(doc: &mut EffectDoc, em_id: &str, layout: &mut EmitterGraphLayout, f: F) -> Result<Option<String>, String>
where
    F: FnOnce(&mut EmitterNode, &mut EmitterGraphLayout) -> Result<Option<String>, String>,
{
    let mut new_doc = doc.clone();
    let mut new_layout = layout.clone();
    let Some(em) = new_doc.emitter_mut(em_id) else {
        return Err("EMITTER NOT FOUND".to_string());
    };
    let Some(status) = f(em, &mut new_layout)? else {
        return Ok(None);
    };
    new_doc.validate().map_err(|e| format!("EDIT REJECTED · {e}"))?;
    *doc = new_doc;
    *layout = new_layout;
    Ok(Some(status))
}

/// Connect `source` output to `target` input.
pub fn connect_wire(doc: &mut EffectDoc, em_id: &str, layout: &mut EmitterGraphLayout, source: OutPort, target: InPort) -> Result<Option<String>, String> {
    match (source, target) {
        (OutPort::Ramp, InPort::Output) => apply_chain_edit(doc, em_id, layout, |em, _l| {
            if em.visible {
                Ok(None)
            } else {
                em.visible = true;
                Ok(Some("OUTPUT CONNECTED · EMITTER VISIBLE".to_string()))
            }
        }),
        (OutPort::Ramp, _) => Err("TYPE MISMATCH · COLOR OUTPUT CONNECTS ONLY TO GPU PARTICLE OUTPUT".to_string()),
        (_, InPort::Output) => Err("TYPE MISMATCH · GPU PARTICLE OUTPUT TAKES COLOR FROM COLOR RAMP".to_string()),
        (OutPort::Spawn | OutPort::Force(_), InPort::Force(target_uid)) => apply_chain_edit(doc, em_id, layout, |em, l| {
            if let Some(t) = force_uid_index(l, target_uid) {
                let moved_name = force_short(&em.forces[t]).to_string();
                match source {
                    OutPort::Spawn => {
                        if t == 0 {
                            return Ok(None);
                        }
                        let uid = l.chain_uids.remove(t);
                        let f = em.forces.remove(t);
                        em.forces.insert(0, f);
                        l.chain_uids.insert(0, uid);
                        Ok(Some(format!("REWIRED · {moved_name} NOW RUNS FIRST")))
                    }
                    OutPort::Force(source_uid) => {
                        let Some(s) = force_uid_index(l, source_uid) else {
                            return Err("SOURCE FORCE IS NOT CONNECTED".to_string());
                        };
                        if s == t {
                            return Err("A FORCE CANNOT CONNECT TO ITSELF".to_string());
                        }
                        if s + 1 == t {
                            return Ok(None);
                        }
                        let uid = l.chain_uids.remove(t);
                        let f = em.forces.remove(t);
                        let s_after = if s > t { s - 1 } else { s };
                        em.forces.insert(s_after + 1, f);
                        l.chain_uids.insert(s_after + 1, uid);
                        Ok(Some(format!("REWIRED · {moved_name} NOW FOLLOWS {}", force_short(&em.forces[s_after]))))
                    }
                    OutPort::Ramp => unreachable!(),
                }
            } else if let Some(d) = l.detached.iter().position(|d| d.uid == target_uid) {
                if em.forces.len() >= MAX_FORCES {
                    return Err(format!("FORCE LIMIT · AT MOST {MAX_FORCES} CONNECTED FORCES PER EMITTER"));
                }
                let at = match source {
                    OutPort::Spawn => 0,
                    OutPort::Force(source_uid) => match force_uid_index(l, source_uid) {
                        Some(s) => s + 1,
                        None => return Err("SOURCE FORCE IS NOT CONNECTED".to_string()),
                    },
                    OutPort::Ramp => unreachable!(),
                };
                let d = l.detached.remove(d);
                let name = force_short(&d.force).to_string();
                em.forces.insert(at, d.force);
                l.chain_uids.insert(at, d.uid);
                Ok(Some(format!("CONNECTED · {name} ADDED TO THE EFFECT")))
            } else {
                Err("TARGET FORCE NOT FOUND".to_string())
            }
        }),
        (OutPort::Spawn | OutPort::Force(_), InPort::Ramp) => apply_chain_edit(doc, em_id, layout, |em, l| match source {
            OutPort::Spawn => {
                if em.forces.is_empty() {
                    return Ok(None);
                }
                let n = em.forces.len();
                detach_tail_ordered(em, l, 0);
                Ok(Some(format!("CHAIN BYPASSED · {n} FORCE(S) DETACHED")))
            }
            OutPort::Force(source_uid) => {
                let Some(s) = force_uid_index(l, source_uid) else {
                    return Err("SOURCE FORCE IS NOT CONNECTED".to_string());
                };
                if s + 1 == em.forces.len() {
                    return Ok(None);
                }
                let n = em.forces.len() - (s + 1);
                let name = force_short(&em.forces[s]).to_string();
                detach_tail_ordered(em, l, s + 1);
                Ok(Some(format!("CHAIN ENDS AT {name} · {n} FORCE(S) DETACHED")))
            }
            OutPort::Ramp => unreachable!(),
        }),
    }
}

/// Pull the wire off a connected input pin. Returns the loose source output port that should
/// follow the pointer. `Ramp` is a fixed sink and cannot be pulled.
pub fn lift_input(doc: &mut EffectDoc, em_id: &str, layout: &mut EmitterGraphLayout, target: InPort) -> Result<Option<(OutPort, Option<String>)>, String> {
    match target {
        InPort::Force(uid) => {
            let Some(t) = force_uid_index(layout, uid) else {
                return Ok(None);
            };
            let source = if t == 0 { OutPort::Spawn } else { OutPort::Force(layout.chain_uids[t - 1]) };
            let name = layout.chain_uids.get(t).and_then(|_| doc.emitter(em_id)).and_then(|e| e.forces.get(t)).map(|f| force_short(f).to_string()).unwrap_or_else(|| "FORCE".to_string());
            let status = apply_chain_edit(doc, em_id, layout, |em, l| {
                detach_at(em, l, t);
                Ok(Some(format!("WIRE LIFTED · {name} DISCONNECTED")))
            })?;
            Ok(status.map(|s| (source, Some(s))))
        }
        InPort::Output => apply_chain_edit(doc, em_id, layout, |em, _l| {
            if !em.visible {
                Ok(None)
            } else {
                em.visible = false;
                Ok(Some("OUTPUT DISCONNECTED · EMITTER HIDDEN".to_string()))
            }
        })
        .map(|status| status.map(|s| (OutPort::Ramp, Some(s)))),
        InPort::Ramp => Ok(None),
    }
}

/// Cut a wire (right-click). Disconnecting the `Ramp` input trims the chain to the forces before
/// the wire's source (`Color Ramp` itself always needs one incoming chain wire).
pub fn cut_wire(doc: &mut EffectDoc, em_id: &str, layout: &mut EmitterGraphLayout, from: OutPort, to: InPort) -> Result<Option<String>, String> {
    match to {
        InPort::Force(uid) => match force_uid_index(layout, uid) {
            Some(t) => apply_chain_edit(doc, em_id, layout, |em, l| {
                let name = force_short(&em.forces[t]).to_string();
                detach_at(em, l, t);
                Ok(Some(format!("WIRE CUT · {name} DISCONNECTED")))
            }),
            None => Ok(None),
        },
        InPort::Output => apply_chain_edit(doc, em_id, layout, |em, _l| {
            if em.visible {
                em.visible = false;
                Ok(Some("WIRE CUT · OUTPUT DISCONNECTED".to_string()))
            } else {
                Ok(None)
            }
        }),
        InPort::Ramp => match from {
            OutPort::Spawn => Ok(None),
            OutPort::Force(uid) => match force_uid_index(layout, uid) {
                Some(s) => apply_chain_edit(doc, em_id, layout, |em, l| {
                    if s >= em.forces.len() {
                        return Ok(None);
                    }
                    let count = em.forces.len() - s;
                    let first = force_short(&em.forces[s]).to_string();
                    detach_tail_ordered(em, l, s);
                    Ok(Some(if count == 1 {
                        format!("WIRE CUT · {first} DISCONNECTED")
                    } else {
                        format!("WIRE CUT · {first} AND {count} TAIL FORCE(S) DISCONNECTED")
                    }))
                }),
                None => Ok(None),
            },
            OutPort::Ramp => Ok(None),
        },
    }
}

/// Add a force at the end of the chain. Returns `(uid, status)`; `Ok(None)` if not added.
pub fn add_force_to_chain(doc: &mut EffectDoc, em_id: &str, layout: &mut EmitterGraphLayout, force: ForceConfig) -> Result<Option<(u64, String)>, String> {
    let mut new_doc = doc.clone();
    let mut new_layout = layout.clone();
    let Some(em) = new_doc.emitter_mut(em_id) else {
        return Err("EMITTER NOT FOUND".to_string());
    };
    if em.forces.len() >= MAX_FORCES {
        return Err(format!("FORCE LIMIT · AT MOST {MAX_FORCES} CONNECTED FORCES PER EMITTER"));
    }
    let name = force_short(&force).to_string();
    new_layout.uid_seq += 1;
    let uid = new_layout.uid_seq;
    let pos = new_layout.free_force_slot();
    new_layout.positions.insert(uid, pos);
    em.forces.push(force);
    new_layout.chain_uids.push(uid);
    new_doc.validate().map_err(|e| format!("EDIT REJECTED · {e}"))?;
    *doc = new_doc;
    *layout = new_layout;
    Ok(Some((uid, format!("FORCE ADDED · {name} CONNECTED TO CHAIN"))))
}

/// Build a new default emitter (rate-based radial spark emitter) and append it to the document.
pub fn add_emitter_to_doc(doc: &mut EffectDoc) -> Result<String, String> {
    if doc.nodes.len() >= 128 {
        return Err("NODE LIMIT · AT MOST 128 NODES IN A DOCUMENT".to_string());
    }
    let cap = 2048u32;
    let enabled_cap: u64 = doc.enabled_emitters().iter().map(|e| e.capacity as u64).sum();
    if enabled_cap + cap as u64 > doc.scalability.tiers.ultra.max_particles as u64 {
        return Err("ULTRA TIER BUDGET REACHED · CANNOT ADD EMITTER".to_string());
    }
    let mut n = doc.nodes.len() + 1;
    let (id, name) = loop {
        let id = format!("emitter_{n:02}");
        let name = format!("Emitter_{n:02}");
        let id_free = doc.nodes.iter().all(|node| node.id() != id);
        let name_free = doc.nodes.iter().all(|node| node.name() != name);
        if id_free && name_free {
            break (id, name);
        }
        n += 1;
    };
    let palettes: [[[f32; 4]; 3]; 4] = [
        [[0.25, 1.40, 2.20, 1.0], [0.15, 0.75, 1.80, 0.55], [0.05, 0.20, 0.70, 0.0]],
        [[2.20, 1.35, 0.35, 1.0], [1.70, 0.55, 0.12, 0.60], [0.50, 0.08, 0.02, 0.0]],
        [[1.50, 0.55, 2.40, 1.0], [0.85, 0.25, 1.70, 0.55], [0.20, 0.05, 0.60, 0.0]],
        [[0.35, 2.00, 1.00, 1.0], [0.12, 1.10, 0.50, 0.55], [0.03, 0.35, 0.20, 0.0]],
    ];
    let pal = palettes[doc.nodes.len() % palettes.len()];
    let stops = vec![
        wanga_core::GradientStop { t: 0.0, color: pal[0] },
        wanga_core::GradientStop { t: 0.45, color: pal[1] },
        wanga_core::GradientStop { t: 1.0, color: pal[2] },
    ];
    let size_over_life = vec![
        wanga_core::CurveKey { t: 0.0, v: 0.65 },
        wanga_core::CurveKey { t: 0.2, v: 1.25 },
        wanga_core::CurveKey { t: 0.7, v: 0.8 },
        wanga_core::CurveKey { t: 1.0, v: 0.06 },
    ];
    let ox = 1.4 + 0.4 * ((doc.nodes.len() % 4) as f32);
    let em = EmitterNode {
        id: id.clone(),
        name,
        parent: None,
        enabled: true,
        locked: false,
        visible: true,
        sim_space: wanga_format::SimSpace::World,
        capacity: cap,
        emitter_seed: doc.seed.wrapping_add((doc.nodes.len() as u32 + 1).wrapping_mul(97)),
        origin: [ox, 0.2, 0.0],
        rotation_quat: [0.0, 0.0, 0.0, 1.0],
        scale: [1.0, 1.0, 1.0],
        spawn: SpawnConfig {
            mode: SpawnMode::Rate,
            rate: 260.0,
            bursts: Vec::new(),
            start_sec: 0.0,
            duration_sec: doc.duration_sec.max(0.1),
            shape: ShapeConfig::Sphere { radius: 0.14 },
            lifetime: RangeF::new(0.5, 1.3),
            size: RangeF::new(0.02, 0.055),
            velocity: VelocityConfig::Radial { speed: RangeF::new(0.35, 1.5) },
        },
        forces: Vec::new(),
        renderer: RendererConfig {
            kind: RendererKind::Sprite,
            sprite: SpriteShape::Spark,
            texture: None,
            mesh: MeshKind::Orb,
            material: None,
            material_wgsl: None,
            material_optical: None,
            trail_segments: 0,
            branch_depth: 0,
            dispersion: 0.0,
            alignment: Alignment::Billboard,
            blend: BlendMode::Additive,
            size_scale: 1.0,
            stretch: 0.35,
            color: [1.0, 1.0, 1.0, 1.0],
            color_over_life: stops,
            size_over_life,
            emissive: 1.0,
            softness: 0.65,
        },
    };
    let mut candidate = doc.clone();
    candidate.nodes.push(Node::Emitter(em));
    candidate.validate().map_err(|e| format!("ADD EMITTER REJECTED · {e}"))?;
    *doc = candidate;
    Ok(format!("EMITTER ADDED · {} ({})", id.to_uppercase(), "DRAG PINS TO REWIRE"))
}

// ---------------------------------------------------------------------------
// Geometry + drawing
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct NodeView {
    key: u64,
    title: String,
    subtitle: String,
    cat: Cat,
    pos: Vec2,
    input: Option<InPort>,
    output: Option<OutPort>,
    wired_in: bool,
    detached: bool,
    output_live: bool,
}

struct Geom {
    nodes: Vec<NodeView>,
    rects: Vec<Rect>,
    wires: Vec<(OutPort, InPort)>,
}

fn out_key(port: OutPort) -> u64 {
    match port {
        OutPort::Spawn => KEY_SPAWN,
        OutPort::Force(uid) => uid,
        OutPort::Ramp => KEY_RAMP,
    }
}

fn in_key(port: InPort) -> u64 {
    match port {
        InPort::Force(uid) => uid,
        InPort::Ramp => KEY_RAMP,
        InPort::Output => KEY_OUTPUT,
    }
}

fn wire_valid(source: OutPort, target: InPort) -> bool {
    match (source, target) {
        (OutPort::Ramp, InPort::Output) => true,
        (OutPort::Ramp, _) => false,
        (OutPort::Spawn, InPort::Force(_)) | (OutPort::Spawn, InPort::Ramp) => true,
        (OutPort::Force(_), InPort::Force(_)) => !matches!((source, target), (OutPort::Force(a), InPort::Force(b)) if a == b),
        (OutPort::Force(_), InPort::Ramp) => true,
        (OutPort::Spawn | OutPort::Force(_), InPort::Output) => false,
    }
}

fn build_geom(em: &EmitterNode, layout: &EmitterGraphLayout, pan: Vec2, zoom: f32, canvas: Rect) -> Geom {
    let mut nodes: Vec<NodeView> = Vec::new();
    // Spawn.
    nodes.push(NodeView {
        key: KEY_SPAWN,
        title: "Emitter Spawn".into(),
        subtitle: format!("rate {:.0}/s · cap {:.0}k", em.spawn.rate, em.capacity as f32 / 1000.0),
        cat: Cat::Spawn,
        pos: *layout.positions.get(&KEY_SPAWN).unwrap_or(&Vec2::new(COL_X[0], ROW_Y0)),
        input: None,
        output: Some(OutPort::Spawn),
        wired_in: false,
        detached: false,
        output_live: true,
    });
    // Chain forces.
    for (i, f) in em.forces.iter().enumerate() {
        let uid = layout.chain_uids.get(i).copied().unwrap_or(0);
        nodes.push(NodeView {
            key: uid,
            title: force_title(f).into(),
            subtitle: force_subtitle(f),
            cat: force_cat(f),
            pos: *layout.positions.get(&uid).unwrap_or(&Vec2::new(COL_X[1], ROW_Y0 + i as f32 * ROW_STEP)),
            input: Some(InPort::Force(uid)),
            output: Some(OutPort::Force(uid)),
            wired_in: true,
            detached: false,
            output_live: true,
        });
    }
    // Detached forces.
    for d in &layout.detached {
        nodes.push(NodeView {
            key: d.uid,
            title: force_title(&d.force).into(),
            subtitle: force_subtitle(&d.force),
            cat: force_cat(&d.force),
            pos: *layout.positions.get(&d.uid).unwrap_or(&Vec2::new(COL_X[1], ROW_Y0)),
            input: Some(InPort::Force(d.uid)),
            output: None,
            wired_in: false,
            detached: true,
            output_live: false,
        });
    }
    // Color Ramp.
    nodes.push(NodeView {
        key: KEY_RAMP,
        title: "Color Ramp".into(),
        subtitle: format!("{} stops · {:.2} EVs", em.renderer.color_over_life.len().max(2), em.renderer.emissive),
        cat: Cat::Color,
        pos: *layout.positions.get(&KEY_RAMP).unwrap_or(&Vec2::new(COL_X[2], mid_y(em.forces.len()))),
        input: Some(InPort::Ramp),
        output: Some(OutPort::Ramp),
        wired_in: true,
        detached: false,
        output_live: true,
    });
    // Output.
    nodes.push(NodeView {
        key: KEY_OUTPUT,
        title: "GPU Particle Output".into(),
        subtitle: if em.visible {
            format!("{:?} · {}k · {:?}", em.renderer.blend, em.capacity / 1000, em.renderer.kind)
        } else {
            "DISCONNECTED · connect Color Ramp".into()
        },
        cat: Cat::Output,
        pos: *layout.positions.get(&KEY_OUTPUT).unwrap_or(&Vec2::new(COL_X[3], mid_y(em.forces.len()))),
        input: Some(InPort::Output),
        output: None,
        wired_in: em.visible,
        detached: false,
        output_live: em.visible,
    });

    let to_screen = |p: Vec2| -> Pos2 { canvas.left_top() + pan + p * zoom };
    let rects: Vec<Rect> = nodes
        .iter()
        .map(|n| Rect::from_min_size(to_screen(n.pos), Vec2::new(NODE_W, NODE_H) * zoom))
        .collect();

    let mut wires: Vec<(OutPort, InPort)> = Vec::new();
    if em.forces.is_empty() {
        wires.push((OutPort::Spawn, InPort::Ramp));
    } else {
        let first = layout.chain_uids.first().copied().unwrap_or(0);
        wires.push((OutPort::Spawn, InPort::Force(first)));
        for i in 0..em.forces.len().saturating_sub(1) {
            let a = layout.chain_uids[i];
            let b = layout.chain_uids[i + 1];
            wires.push((OutPort::Force(a), InPort::Force(b)));
        }
        let last = layout.chain_uids.last().copied().unwrap_or(0);
        wires.push((OutPort::Force(last), InPort::Ramp));
    }
    if em.visible {
        wires.push((OutPort::Ramp, InPort::Output));
    }
    Geom { nodes, rects, wires }
}

impl Geom {
    fn pin_in(&self, i: usize, zoom: f32) -> Pos2 {
        let r = self.rects[i];
        Pos2::new(r.left(), r.top() + PIN_Y * zoom)
    }

    fn pin_out(&self, i: usize, zoom: f32) -> Pos2 {
        let r = self.rects[i];
        Pos2::new(r.right(), r.top() + PIN_Y * zoom)
    }

    fn index_of(&self, key: u64) -> Option<usize> {
        self.nodes.iter().position(|n| n.key == key)
    }

    fn out_pin(&self, port: OutPort, zoom: f32) -> Option<Pos2> {
        self.index_of(out_key(port)).map(|i| self.pin_out(i, zoom))
    }

    fn in_pin(&self, port: InPort, zoom: f32) -> Option<Pos2> {
        self.index_of(in_key(port)).map(|i| self.pin_in(i, zoom))
    }

    fn wire_points(&self, from: OutPort, to: InPort, zoom: f32) -> Option<(Pos2, Pos2, Vec<Pos2>)> {
        let p0 = self.out_pin(from, zoom)?;
        let p1 = self.in_pin(to, zoom)?;
        Some((p0, p1, bezier_points(p0, p1, zoom)))
    }

    /// Nearest output pin within `radius` screen px.
    fn pick_out_pin(&self, pointer: Pos2, radius: f32, zoom: f32) -> Option<usize> {
        let mut best: Option<(f32, usize)> = None;
        for (i, n) in self.nodes.iter().enumerate() {
            if n.output.is_none() {
                continue;
            }
            let d = self.pin_out(i, zoom).distance(pointer);
            if d <= radius && best.map_or(true, |(bd, _)| d < bd) {
                best = Some((d, i));
            }
        }
        best.map(|(_, i)| i)
    }

    /// Nearest input pin within `radius` screen px.
    fn pick_in_pin(&self, pointer: Pos2, radius: f32, zoom: f32) -> Option<usize> {
        let mut best: Option<(f32, usize)> = None;
        for (i, n) in self.nodes.iter().enumerate() {
            if n.input.is_none() {
                continue;
            }
            let d = self.pin_in(i, zoom).distance(pointer);
            if d <= radius && best.map_or(true, |(bd, _)| d < bd) {
                best = Some((d, i));
            }
        }
        best.map(|(_, i)| i)
    }

    /// Topmost node under pointer (reverse order, dragged nodes are drawn last).
    fn pick_node(&self, pointer: Pos2, order: &[usize]) -> Option<usize> {
        for &i in order.iter().rev() {
            if self.rects[i].contains(pointer) {
                return Some(i);
            }
        }
        None
    }

    /// Input port under the pointer for a wire drop: nearest input pin, else any node with an input.
    fn pick_target(&self, pointer: Pos2, zoom: f32) -> Option<InPort> {
        let mut best: Option<(f32, InPort)> = None;
        for (i, n) in self.nodes.iter().enumerate() {
            let Some(port) = n.input else { continue };
            let d = self.pin_in(i, zoom).distance(pointer);
            if d <= 16.0 && best.map_or(true, |(bd, _)| d < bd) {
                best = Some((d, port));
            }
        }
        if let Some((_, port)) = best {
            return Some(port);
        }
        for (i, n) in self.nodes.iter().enumerate().rev() {
            if let Some(port) = n.input {
                if self.rects[i].contains(pointer) {
                    return Some(port);
                }
            }
        }
        None
    }

    fn nearest_wire(&self, pointer: Pos2, max_dist: f32, zoom: f32) -> Option<(usize, f32)> {
        let mut best: Option<(usize, f32)> = None;
        for (wi, (from, to)) in self.wires.iter().enumerate() {
            let Some((_, _, pts)) = self.wire_points(*from, *to, zoom) else { continue };
            for seg in pts.windows(2) {
                let d = dist_to_segment(pointer, seg[0], seg[1]);
                if d <= max_dist && best.map_or(true, |(_, bd)| d < bd) {
                    best = Some((wi, d));
                }
            }
        }
        best.map(|(i, d)| (i, d))
    }
}

fn bezier_points(p0: Pos2, p1: Pos2, zoom: f32) -> Vec<Pos2> {
    let dx = (p1.x - p0.x).abs().max(24.0 * zoom);
    let ctrl = (dx * 0.5).clamp(18.0 * zoom, 90.0 * zoom).max(10.0);
    (0..=20)
        .map(|k| {
            let t = k as f32 / 20.0;
            let u = 1.0 - t;
            Pos2::new(
                u * u * u * p0.x + 3.0 * u * u * t * (p0.x + ctrl) + 3.0 * u * t * t * (p1.x - ctrl) + t * t * t * p1.x,
                u * u * u * p0.y + 3.0 * u * u * t * p0.y + 3.0 * u * t * t * p1.y + t * t * t * p1.y,
            )
        })
        .collect()
}

fn dist_to_segment(p: Pos2, a: Pos2, b: Pos2) -> f32 {
    let ab = b - a;
    let len2 = ab.length_sq();
    if len2 <= 1e-6 {
        return p.distance(a);
    }
    let t = ((p - a).dot(ab) / len2).clamp(0.0, 1.0);
    p.distance(a + ab * t)
}

fn fit_graph(state: &mut GraphState, em: &EmitterNode, layout: &EmitterGraphLayout, canvas: Rect) {
    let positions = layout.all_positions(em);
    if positions.is_empty() {
        return;
    }
    let mut min = Vec2::splat(f32::INFINITY);
    let mut max = Vec2::splat(f32::NEG_INFINITY);
    for p in positions {
        min = min.min(p);
        max = max.max(p + Vec2::new(NODE_W, NODE_H));
    }
    let content = (max - min).max(Vec2::splat(1.0));
    let margin = 12.0f32;
    let zw = (canvas.width() - 2.0 * margin).max(40.0) / content.x;
    let zh = (canvas.height() - 2.0 * margin).max(30.0) / content.y;
    let z = zw.min(zh).clamp(0.30, 1.15);
    let free = canvas.size() - content * z;
    state.zoom = z;
    state.pan = Vec2::new(
        (free.x * 0.5).max(margin) - min.x * z,
        (free.y * 0.5).max(margin) - min.y * z,
    );
}

// ---------------------------------------------------------------------------
// Panel entry point
// ---------------------------------------------------------------------------

/// Draw the editable graph panel. Selection, document edits and status flow back through the
/// arguments / returned `GraphResult`.
pub fn show_graph(ui: &mut Ui, doc: &mut EffectDoc, selected: &mut Option<String>, state: &mut GraphState) -> GraphResult {
    let mut result = GraphResult::default();
    let now = ui.input(|i| i.time);
    let mut reset_clicked = false;
    let mut add_force_req: Option<ForceConfig> = None;
    let mut add_emitter_clicked = false;

    // --- Single unified micro-toolbar: stage filter · add force/emitter · zoom slider · fit ---
    egui::Frame::NONE.fill(BG_PANEL).inner_margin(egui::Margin::symmetric(8, 4)).show(ui, |ui| {
        let compact = ui.available_width() < 640.0;
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 4.0;
            for (label, stage) in [("ALL", StageFilter::All), ("SPAWN", StageFilter::Spawn), ("FORCES", StageFilter::Forces), ("RENDER", StageFilter::Render)] {
                if crate::widgets::tool_button(ui, label, state.stage == stage, "Stage filter") {
                    state.stage = stage;
                }
            }
            egui::ComboBox::from_id_salt("graph_add_force")
                .selected_text(RichText::new("+ FORCE").font(font_mono(9.5)).color(TEXT))
                .width(if compact { 82.0 } else { 96.0 })
                .show_ui(ui, |ui| {
                    ui.set_min_width(190.0);
                    for (label, tip, cfg) in force_choices() {
                        if ui.add(egui::Button::new(RichText::new(label).font(font_ui(11.5)).color(TEXT)).fill(BG_SURFACE)).on_hover_text(tip).clicked() {
                            add_force_req = Some(cfg);
                        }
                    }
                    micro_label(ui, &format!("MAX {} CONNECTED FORCES", MAX_FORCES), MUTED);
                });
            if crate::widgets::tool_button(ui, "+ EMIT", false, "Create a new emitter and open its graph") {
                add_emitter_clicked = true;
            }
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.spacing_mut().item_spacing.x = 4.0;
                if crate::widgets::tool_button(ui, "FIT", false, "Fit all nodes into the panel") {
                    reset_clicked = true;
                }
                let prev_zoom = state.zoom;
                if crate::widgets::zoom_slider(ui, if compact { "" } else { "ZOOM" }, &mut state.zoom, 0.30..=2.2, 0.78, if compact { 46.0 } else { 64.0 }, "Graph zoom") {
                    if (state.zoom - prev_zoom).abs() > 1e-4 {
                        state.user_navigated = true;
                    }
                }
            });
        });
    });

    if reset_clicked {
        state.fit_pending = true;
        state.user_navigated = false;
        state.interaction = GraphInteraction::None;
    }

    // --- + ADD EMITTER ---
    if add_emitter_clicked {
        match add_emitter_to_doc(doc) {
            Ok(msg) => {
                if let Some(em) = doc.emitters().last() {
                    let id = em.id.clone();
                    let layout = EmitterGraphLayout::new(em);
                    state.layouts.insert(id.clone(), layout);
                    state.shown_emitter = Some(id.clone());
                    *selected = Some(id);
                    state.selected_node = Some(KEY_SPAWN);
                    state.fit_pending = true;
                    state.user_navigated = false;
                    state.interaction = GraphInteraction::None;
                    result.changed = true;
                    result.select_changed = true;
                    result.status = Some(msg.clone());
                    state.notify(msg, now);
                }
            }
            Err(e) => state.notify(e, now),
        }
    }

    // Resolve the emitter whose pipeline is shown.
    let em_id: String = match selected.as_deref().filter(|id| doc.emitter(id).is_some()).map(str::to_string) {
        Some(id) => id,
        None => match doc.enabled_emitters().first() {
            Some(em) => {
                *selected = Some(em.id.clone());
                result.select_changed = true;
                em.id.clone()
            }
            None => {
                ui.add_space(24.0);
                ui.vertical_centered(|ui| {
                    micro_label(ui, "NO EMITTER SELECTED", MUTED);
                    micro_label(ui, "Use + ADD EMITTER to create one.", MUTED);
                });
                return result;
            }
        },
    };
    if state.shown_emitter.as_deref() != Some(em_id.as_str()) {
        state.shown_emitter = Some(em_id.clone());
        state.selected_node = None;
        state.fit_pending = true;
        state.user_navigated = false;
        state.interaction = GraphInteraction::None;
    }
    // Ensure and sync the per-emitter layout.
    {
        let em_snapshot = doc.emitter(&em_id).cloned().unwrap();
        let layout = state.layouts.entry(em_id.clone()).or_insert_with(|| EmitterGraphLayout::new(&em_snapshot));
        layout.sync(&em_snapshot);
    }

    // --- + ADD FORCE (appends to the chain) ---
    if let Some(cfg) = add_force_req {
        let add_res = match state.layouts.get_mut(&em_id) {
            Some(layout) => add_force_to_chain(doc, &em_id, layout, cfg),
            None => Err("EMITTER GRAPH NOT READY".to_string()),
        };
        match add_res {
            Ok(Some((uid, msg))) => {
                state.selected_node = Some(uid);
                state.fit_pending = true;
                state.user_navigated = false;
                state.notify(msg.clone(), now);
                result.changed = true;
                result.status = Some(msg);
            }
            Ok(None) => {}
            Err(e) => state.notify(e, now),
        }
    }

    let em_snapshot = doc.emitter(&em_id).cloned().unwrap();
    let canvas_size = ui.available_size().max(Vec2::new(80.0, 60.0));
    let (canvas, resp) = ui.allocate_exact_size(canvas_size, Sense::click_and_drag());
    let painter = ui.painter_at(canvas);
    painter.rect_filled(canvas, CornerRadius::ZERO, BG_CANVAS);

    // Fit on first show / reset / resize (unless the user panned or zoomed manually).
    {
        let em_ref = doc.emitter(&em_id).cloned().unwrap();
        let changed_canvas = (canvas.size() - state.last_canvas).length() > 0.5;
        if state.fit_pending || (changed_canvas && !state.user_navigated) {
            let layout_copy = state.layouts.get(&em_id).cloned().unwrap_or_default();
            fit_graph(state, &em_ref, &layout_copy, canvas);
            state.fit_pending = false;
        }
        state.last_canvas = canvas.size();
    }

    let zoom = state.zoom;
    let mut geom = {
        let em_ref = doc.emitter(&em_id).unwrap();
        let layout_ref = state.layouts.get(&em_id).unwrap();
        build_geom(em_ref, layout_ref, state.pan, state.zoom, canvas)
    };
    let mut geom_dirty = false;

    // Pointer input snapshot.
    let (pressed_raw, released, down, pointer, delta, scroll, time_now) = ui.input(|i| {
        (
            i.pointer.button_pressed(egui::PointerButton::Primary),
            i.pointer.button_released(egui::PointerButton::Primary),
            i.pointer.button_down(egui::PointerButton::Primary),
            i.pointer.interact_pos(),
            i.pointer.delta(),
            i.smooth_scroll_delta.y,
            i.time,
        )
    });

    let to_graph = |p: Pos2, pan: Vec2, z: f32| -> Vec2 { (p - canvas.left_top() - pan) / z };

    // Start a gesture on primary press inside the canvas (only when this panel is hovered, so
    // popups/modals above the canvas never leak clicks into it).
    let mut select_emitter_on_press = false;
    if pressed_raw && resp.hovered() {
        if let Some(p) = pointer {
            if let Some(i) = geom.pick_out_pin(p, 11.0, zoom) {
                if let Some(port) = geom.nodes[i].output {
                    state.selected_node = Some(geom.nodes[i].key);
                    state.interaction = GraphInteraction::Wire { source: port, pulling: None, active: true, press_pos: p };
                    select_emitter_on_press = true;
                }
            } else if let Some(i) = geom.pick_in_pin(p, 11.0, zoom) {
                let n = &geom.nodes[i];
                state.selected_node = Some(n.key);
                select_emitter_on_press = true;
                if n.wired_in {
                    if let Some(port) = n.input {
                        if let Some((source, _)) = geom.wires.iter().find(|(_, to)| *to == port).copied() {
                            state.interaction = GraphInteraction::Wire { source, pulling: Some(port), active: false, press_pos: p };
                        }
                    }
                }
                // Unwired input pins consume the press (no pan / no node jump).
            } else {
                let order: Vec<usize> = node_draw_order(&geom, None);
                if let Some(i) = geom.pick_node(p, &order) {
                    let n = &geom.nodes[i];
                    let grab = n.pos - to_graph(p, state.pan, zoom);
                    state.selected_node = Some(n.key);
                    state.interaction = GraphInteraction::Node { key: n.key, grab };
                    select_emitter_on_press = true;
                } else {
                    state.interaction = GraphInteraction::Pan;
                }
            }
        }
    }
    if select_emitter_on_press && selected.as_deref() != Some(em_id.as_str()) {
        *selected = Some(em_id.clone());
        result.select_changed = true;
    }

    // Right-click a wire to cut it (no active drag).
    if !pressed_raw && resp.secondary_clicked() {
        if let Some(p) = resp.interact_pointer_pos() {
            if let Some((wi, _)) = geom.nearest_wire(p, 7.0, zoom) {
                let (from, to) = geom.wires[wi];
                let layout_ref = state.layouts.get_mut(&em_id).unwrap();
                match cut_wire(doc, &em_id, layout_ref, from, to) {
                    Ok(Some(msg)) => {
                        state.notify(msg.clone(), time_now);
                        result.changed = true;
                        result.status = Some(msg);
                        geom_dirty = true;
                    }
                    Ok(None) => {
                        state.notify("NOTHING TO CUT · SPAWN FEEDS COLOR RAMP DIRECTLY", time_now);
                    }
                    Err(e) => state.notify(e, time_now),
                }
            }
        }
    }

    // Process the active primary gesture. `next_interaction` is what survives into the next
    // frame (`None` after release / cancel).
    let current = std::mem::replace(&mut state.interaction, GraphInteraction::None);
    let mut next_interaction = GraphInteraction::None;
    match current {
        GraphInteraction::None => {}
        GraphInteraction::Pan => {
            if down || released {
                if delta != Vec2::ZERO {
                    state.pan += delta;
                    state.user_navigated = true;
                    geom_dirty = true;
                }
                if down && !released {
                    next_interaction = GraphInteraction::Pan;
                }
            }
        }
        GraphInteraction::Node { key, grab } => {
            if let Some(p) = pointer {
                let g = to_graph(p, state.pan, zoom);
                let new_pos = Vec2::new((g.x + grab.x).clamp(-4000.0, 4000.0), (g.y + grab.y).clamp(-4000.0, 4000.0));
                if let Some(layout_ref) = state.layouts.get_mut(&em_id) {
                    if layout_ref.positions.get(&key).map_or(true, |old| (*old - new_pos).length() > 0.01) {
                        layout_ref.positions.insert(key, new_pos);
                        geom_dirty = true;
                    }
                }
            }
            if down && !released {
                next_interaction = GraphInteraction::Node { key, grab };
            }
        }
        GraphInteraction::Wire { mut source, pulling, mut active, press_pos } => {
            let mut cancelled = false;
            // Pulling an input wire only detaches it after real pointer movement (a click is a
            // no-op). Dragging from an output pin starts already active.
            if !active && !released {
                if let Some(p) = pointer {
                    if p.distance(press_pos) > 4.0 {
                        active = true;
                        if let Some(target) = pulling {
                            let lift_res = {
                                let layout_ref = state.layouts.get_mut(&em_id).unwrap();
                                lift_input(doc, &em_id, layout_ref, target)
                            };
                            match lift_res {
                                Ok(Some((src, status))) => {
                                    source = src;
                                    if let Some(msg) = status {
                                        state.notify(msg.clone(), time_now);
                                        result.changed = true;
                                        result.status = Some(msg);
                                    }
                                    geom_dirty = true;
                                }
                                Ok(None) => {
                                    geom_dirty = true;
                                    cancelled = true;
                                }
                                Err(e) => {
                                    state.notify(e, time_now);
                                    cancelled = true;
                                }
                            }
                        }
                    }
                }
            }
            // Finish on release: drop the wire on a valid input, or leave it detached.
            if cancelled {
                // Gesture consumed by a stale/missing wire.
            } else if released {
                if active {
                    if let Some(p) = pointer {
                        if let Some(target) = geom.pick_target(p, zoom) {
                            if wire_valid(source, target) {
                                let layout_ref = state.layouts.get_mut(&em_id).unwrap();
                                match connect_wire(doc, &em_id, layout_ref, source, target) {
                                    Ok(Some(msg)) => {
                                        state.notify(msg.clone(), time_now);
                                        result.changed = true;
                                        result.status = Some(msg);
                                        geom_dirty = true;
                                    }
                                    Ok(None) => {}
                                    Err(e) => state.notify(e, time_now),
                                }
                            } else {
                                let msg = match (source, target) {
                                    (OutPort::Ramp, _) => "TYPE MISMATCH · COLOR OUTPUT CONNECTS ONLY TO GPU PARTICLE OUTPUT",
                                    _ => "TYPE MISMATCH · PARTICLES MUST PASS THROUGH COLOR RAMP BEFORE OUTPUT",
                                };
                                state.notify(msg, time_now);
                            }
                        }
                    }
                }
            } else if down {
                next_interaction = GraphInteraction::Wire { source, pulling, active, press_pos };
            }
        }
    }
    let interaction = next_interaction;
    let dragging_wire = matches!(interaction, GraphInteraction::Wire { active: true, .. });
    let active_node_key = if let GraphInteraction::Node { key, .. } = &interaction { Some(*key) } else { None };
    if !matches!(interaction, GraphInteraction::None) {
        state.interaction = interaction.clone();
    }

    // Scroll-wheel zoom around the pointer (only when not dragging).
    if matches!(state.interaction, GraphInteraction::None) && resp.hovered() && scroll.abs() > 0.1 {
        let old = state.zoom;
        let new = (old * (1.0 + scroll * 0.0015)).clamp(0.30, 2.2);
        if (new - old).abs() > 1e-4 {
            let anchor = pointer.unwrap_or(canvas.center());
            let before = (anchor - canvas.left_top() - state.pan) / old;
            state.zoom = new;
            state.pan = anchor - canvas.left_top() - before * new;
            state.user_navigated = true;
            geom_dirty = true;
        }
    }

    if geom_dirty {
        let em_ref = doc.emitter(&em_id).unwrap();
        let layout_ref = state.layouts.get(&em_id).unwrap();
        geom = build_geom(em_ref, layout_ref, state.pan, state.zoom, canvas);
    }
    let zoom = state.zoom;
    let em_snapshot = doc.emitter(&em_id).cloned().unwrap_or(em_snapshot);

    // --- Hover detection for drawing / tooltips ---
    let hover_enabled = matches!(state.interaction, GraphInteraction::None) && resp.hovered() && !pressed_raw;
    let order = node_draw_order(&geom, active_node_key);
    let hover_pin: Option<(usize, bool)> = if hover_enabled {
        pointer.and_then(|p| {
            let out = geom.pick_out_pin(p, 11.0, zoom).map(|i| (i, i as f32));
            let inp = geom.pick_in_pin(p, 11.0, zoom).map(|i| (i, -1.0f32));
            match (out, inp) {
                (Some((oi, _)), Some((ii, _))) => {
                    let d_o = geom.pin_out(oi, zoom).distance(p);
                    let d_i = geom.pin_in(ii, zoom).distance(p);
                    if d_o <= d_i { Some((oi, true)) } else { Some((ii, false)) }
                }
                (Some((oi, _)), None) => Some((oi, true)),
                (None, Some((ii, _))) => Some((ii, false)),
                (None, None) => None,
            }
        })
    } else {
        None
    };
    let hover_node: Option<usize> = if hover_enabled && hover_pin.is_none() {
        pointer.and_then(|p| geom.pick_node(p, &order))
    } else {
        None
    };
    let hover_wire: Option<usize> = if hover_enabled && hover_pin.is_none() && hover_node.is_none() {
        pointer.and_then(|p| geom.nearest_wire(p, 7.0, zoom).map(|(wi, _)| wi))
    } else {
        None
    };

    // Wire-drag preview target.
    let wire_drag = if let GraphInteraction::Wire { source, active: true, .. } = &interaction {
        pointer.map(|p| {
            let target = geom.pick_target(p, zoom);
            let valid = target.map_or(false, |t| wire_valid(*source, t));
            (*source, p, target, valid)
        })
    } else {
        None
    };
    let drop_target: Option<(InPort, bool)> = wire_drag.and_then(|(_, _, t, valid)| t.map(|port| (port, valid)));

    // Cursor feedback.
    if resp.hovered() || active_node_key.is_some() || dragging_wire || matches!(interaction, GraphInteraction::Pan) {
        let icon = if matches!(interaction, GraphInteraction::Pan) {
            egui::CursorIcon::Grabbing
        } else if dragging_wire {
            egui::CursorIcon::Crosshair
        } else if active_node_key.is_some() {
            egui::CursorIcon::Grabbing
        } else if hover_pin.is_some() {
            egui::CursorIcon::Crosshair
        } else if hover_node.is_some() {
            egui::CursorIcon::Grab
        } else if hover_wire.is_some() {
            egui::CursorIcon::PointingHand
        } else {
            egui::CursorIcon::Default
        };
        ui.ctx().set_cursor_icon(icon);
    }

    // --- Draw dot grid ---
    let origin = canvas.left_top() + state.pan;
    let step = 22.0 * zoom;
    if step > 6.0 {
        let nx = (canvas.width() / step).ceil() as i32 + 1;
        let ny = (canvas.height() / step).ceil() as i32 + 1;
        let ox = (origin.x - canvas.left()).rem_euclid(step);
        let oy = (origin.y - canvas.top()).rem_euclid(step);
        for iy in 0..ny {
            for ix in 0..nx {
                let p = Pos2::new(canvas.left() + ox + ix as f32 * step, canvas.top() + oy + iy as f32 * step);
                if canvas.contains(p) {
                    painter.circle_filled(p, 0.8, Color32::from_rgb(0x26, 0x2A, 0x34));
                }
            }
        }
    }

    let dimmed = |cat: Cat| -> bool { state.stage != StageFilter::All && cat.stage() != state.stage };

    // --- Draw wires ---
    for (wi, (from, to)) in geom.wires.iter().enumerate() {
        let Some((p0, p1, pts)) = geom.wire_points(*from, *to, zoom) else { continue };
        let a_cat = geom.nodes.iter().find(|n| n.key == out_key(*from)).map(|n| n.cat);
        let b_cat = geom.nodes.iter().find(|n| n.key == in_key(*to)).map(|n| n.cat);
        let is_dim = a_cat.map_or(false, dimmed) || b_cat.map_or(false, dimmed);
        let base = if is_dim {
            Color32::from_rgb(0x30, 0x35, 0x42)
        } else {
            Color32::from_rgb(0x4A, 0x56, 0x6C)
        };
        let hovered = hover_wire == Some(wi);
        let col = if hovered {
            AMBER
        } else if matches!(from, OutPort::Ramp) {
            VIOLET.gamma_multiply(0.75)
        } else {
            base
        };
        let width = if hovered { (2.2 * zoom).max(1.8) } else { (1.4 * zoom).max(1.0) };
        let _ = (p0, p1);
        painter.add(egui::Shape::line(pts, Stroke::new(width, col)));
    }

    // --- Draw wire being dragged ---
    if let Some((source, pointer_pos, target, valid)) = wire_drag {
        if let Some(p0) = geom.out_pin(source, zoom) {
            let p1 = match (target, valid) {
                (Some(t), true) => geom.in_pin(t, zoom).unwrap_or(pointer_pos),
                _ => pointer_pos,
            };
            let col = if target.is_some() && !valid { RED } else { FOCUS };
            let pts = bezier_points(p0, p1, zoom);
            painter.add(egui::Shape::line(pts, Stroke::new(2.2, col)));
            painter.circle_filled(p0, 3.6, col);
            painter.circle_stroke(p1, 5.5, Stroke::new(1.8, col));
            if target.is_some() && !valid {
                painter.line_segment([p1 + Vec2::new(-4.0, -4.0), p1 + Vec2::new(4.0, 4.0)], Stroke::new(2.0, RED));
                painter.line_segment([p1 + Vec2::new(-4.0, 4.0), p1 + Vec2::new(4.0, -4.0)], Stroke::new(2.0, RED));
            }
        }
    }

    // --- Draw nodes ---
    for &i in &order {
        let n = &geom.nodes[i];
        let r = geom.rects[i];
        if !canvas.intersects(r) {
            continue;
        }
        let is_dim = dimmed(n.cat);
        let mut alpha = if is_dim { 0.35 } else { 1.0 };
        if n.detached {
            alpha *= 0.74;
        }
        if n.key == KEY_OUTPUT && !n.output_live {
            alpha *= 0.68;
        }
        let radius = CornerRadius::same((5.0 * zoom).clamp(2.0, 8.0) as u8);
        painter.rect_filled(r, radius, Color32::from_rgb(0x1D, 0x21, 0x2A).gamma_multiply(alpha));
        painter.rect_stroke(r, radius, Stroke::new(1.0, n.cat.accent().gamma_multiply(0.55 * alpha)), StrokeKind::Inside);
        // Header strip.
        let head = Rect::from_min_size(r.left_top(), Vec2::new(r.width(), 20.0 * zoom));
        painter.rect_filled(head, CornerRadius { nw: radius.nw, ne: radius.ne, sw: 0, se: 0 }, n.cat.accent().gamma_multiply(0.92 * alpha));
        // Title.
        let title_color = Color32::from_rgb(0x0E, 0x10, 0x14).gamma_multiply(if is_dim { 0.5 } else { 0.95 });
        let title_font = font_mono((9.5 * zoom).clamp(6.2, 11.5));
        let title_clip = Rect::from_min_max(Pos2::new(head.left() + 6.0 * zoom, head.top()), Pos2::new(head.right() - 14.0 * zoom, head.bottom()));
        painter.with_clip_rect(title_clip).text(head.left_top() + Vec2::new(8.0 * zoom, 10.0 * zoom), egui::Align2::LEFT_CENTER, &n.title, title_font, title_color);
        // Unwired / disconnected indicator dot in the header.
        if n.detached || (n.key == KEY_OUTPUT && !n.output_live) {
            painter.circle_filled(Pos2::new(head.right() - 8.0 * zoom, head.center().y), (2.6 * zoom).clamp(1.8, 3.4), Color32::from_rgb(0x0E, 0x10, 0x14).gamma_multiply(0.85));
        }
        // Subtitle.
        let sub_clip = Rect::from_min_max(Pos2::new(r.left() + 7.0 * zoom, head.bottom()), Pos2::new(r.right() - 7.0 * zoom, r.bottom()));
        painter.with_clip_rect(sub_clip).text(
            r.left_top() + Vec2::new(8.0 * zoom, 34.0 * zoom),
            egui::Align2::LEFT_CENTER,
            &n.subtitle,
            font_mono((8.3 * zoom).clamp(5.4, 10.5)),
            TEXT2.gamma_multiply(alpha),
        );
        // Pins.
        let pin_r = (3.2 * zoom).clamp(2.4, 4.4);
        if let Some(port) = n.input {
            let pin = geom.pin_in(i, zoom);
            let wired = n.wired_in;
            let base = if wired {
                if matches!(port, InPort::Output) { AMBER } else { CYAN }
            } else {
                MUTED
            };
            painter.circle_filled(pin, pin_r + 1.4, BG_CANVAS);
            painter.circle_stroke(pin, pin_r, Stroke::new(1.4, base.gamma_multiply(if is_dim { 0.4 } else { 0.95 })));
            if let Some((dt, ok)) = drop_target {
                if dt == port {
                    let c = if ok { FOCUS } else { RED };
                    painter.circle_stroke(pin, pin_r + 4.5, Stroke::new(1.8, c));
                    painter.circle_filled(pin, pin_r * 0.8, c);
                }
            } else if hover_pin == Some((i, false)) {
                painter.circle_stroke(pin, pin_r + 3.5, Stroke::new(1.4, FOCUS));
            }
        }
        if let Some(_port) = n.output {
            let pin = geom.pin_out(i, zoom);
            let col = if n.cat == Cat::Color { AMBER } else { n.cat.accent() };
            painter.circle_filled(pin, pin_r + 1.4, BG_CANVAS);
            painter.circle_filled(pin, pin_r, col.gamma_multiply(alpha));
            if hover_pin == Some((i, true)) {
                painter.circle_stroke(pin, pin_r + 3.5, Stroke::new(1.4, FOCUS));
            }
        }
        // Node outline states.
        let active = active_node_key == Some(n.key);
        let hovered_node = hover_node == Some(i);
        if active {
            painter.rect_filled(r, radius, Color32::from_rgba_unmultiplied(0x4E, 0xA8, 0xFF, 18));
            painter.rect_stroke(r, radius, Stroke::new(1.8, FOCUS), StrokeKind::Inside);
        } else if hovered_node || state.selected_node == Some(n.key) {
            painter.rect_stroke(r, radius, Stroke::new(1.4, if hovered_node { FOCUS } else { FOCUS.gamma_multiply(0.6) }), StrokeKind::Inside);
        }
    }

    // --- Bottom chips ---
    if canvas.height() >= 44.0 {
        let info = if let Some(notice) = state.active_notice(time_now) {
            notice.to_string()
        } else {
            let chain = em_snapshot.forces.len();
            let mut s = format!("{} NODES · {} FORCES · {} WIRES", geom.nodes.len(), chain, geom.wires.len());
            let layout_ref = state.layouts.get(&em_id);
            let detached = layout_ref.map(|l| l.detached.len()).unwrap_or(0);
            if detached > 0 {
                s.push_str(&format!(" · {detached} UNWIRED"));
            }
            s
        };
        let info_col = if state.active_notice(time_now).is_some() { AMBER } else { TEXT2 };
        let g_info = painter.layout_no_wrap(info, font_mono(8.5), info_col);
        let info_rect = Rect::from_min_size(canvas.left_bottom() + Vec2::new(10.0, -24.0), Vec2::new(g_info.size().x + 16.0, 18.0));
        painter.rect_filled(info_rect, CornerRadius::same(3), Color32::from_rgba_unmultiplied(0x16, 0x18, 0x1E, 228));
        painter.galley(info_rect.left_center() + Vec2::new(8.0, -g_info.size().y * 0.5), g_info, info_col);
    }

    // --- Tooltip ---
    if hover_enabled {
        let tip: Option<String> = if let Some((i, is_out)) = hover_pin {
            let n = &geom.nodes[i];
            Some(if is_out {
                match n.output {
                    Some(OutPort::Ramp) => "OUTPUT · COLOR\nDrag to GPU Particle Output to show the emitter.".to_string(),
                    Some(OutPort::Spawn) => "OUTPUT · PARTICLES\nDrag to a Force input (makes it run first) or to Color Ramp (bypass forces).".to_string(),
                    Some(OutPort::Force(_)) => "OUTPUT · PARTICLES\nDrag to a Force input (moves that force after this one) or Color Ramp (ends the chain here).".to_string(),
                    None => String::new(),
                }
            } else {
                match n.input {
                    Some(InPort::Force(_)) if n.wired_in => "INPUT · PARTICLES\nDrag to pull this wire off and detach the force.".to_string(),
                    Some(InPort::Force(_)) => "INPUT · PARTICLES (UNWIRED)\nThis force is not in the effect. Drop a wire from Spawn or a connected Force output here.".to_string(),
                    Some(InPort::Ramp) => "INPUT · PARTICLES\nDrop a Force output here to end the chain at that force, or Spawn to bypass all forces.".to_string(),
                    Some(InPort::Output) if n.wired_in => "INPUT · COLOR\nDrag to pull the wire off (hides the emitter).".to_string(),
                    Some(InPort::Output) => "INPUT · COLOR (DISCONNECTED)\nDrop the Color Ramp output here to show the emitter.".to_string(),
                    None => String::new(),
                }
            })
        } else if let Some(i) = hover_node {
            let n = &geom.nodes[i];
            let mut t = format!("{}\n{}\nDrag to move.", n.title, n.subtitle);
            if n.detached {
                t.push_str("\nUNWIRED: not applied to the effect.");
            }
            Some(t)
        } else if let Some(wi) = hover_wire {
            let (from, to) = geom.wires[wi];
            Some(match to {
                InPort::Force(_) => "WIRE · PARTICLES\nRight-click to cut (detaches the target force).".to_string(),
                InPort::Ramp => "WIRE · PARTICLES\nRight-click to cut (trims the chain at this wire).".to_string(),
                InPort::Output => "WIRE · COLOR\nRight-click to cut (hides the emitter).".to_string(),
            })
            .map(|s| {
                let _ = from;
                s
            })
        } else {
            None
        };
        if let Some(tip) = tip {
            egui::show_tooltip_at_pointer(ui.ctx(), ui.layer_id(), egui::Id::new("graph_tip"), |ui| {
                ui.label(RichText::new(tip).font(font_mono(10.0)).color(TEXT));
            });
        }
    }

    result
}

/// Node draw order: dragged node last so it renders above the rest.
fn node_draw_order(geom: &Geom, lifted_key: Option<u64>) -> Vec<usize> {
    let mut order: Vec<usize> = (0..geom.nodes.len()).collect();
    if let Some(key) = lifted_key {
        if let Some(pos) = order.iter().position(|&i| geom.nodes[i].key == key) {
            let idx = order.remove(pos);
            order.push(idx);
        }
    }
    order
}

#[cfg(test)]
mod tests {
    use super::*;

    const DOC: &str = include_str!("../../../examples/kinetic_burst_04.wfx.json");

    fn doc() -> EffectDoc {
        EffectDoc::from_json(DOC).unwrap()
    }

    fn setup(doc: &EffectDoc) -> (EmitterNode, EmitterGraphLayout) {
        let em = doc.emitter("core_ignite").unwrap().clone();
        let layout = EmitterGraphLayout::new(&em);
        (em, layout)
    }

    #[test]
    fn connect_reorders_forces_and_truncation_detaches_tail() {
        let mut d = doc();
        let (em, mut layout) = setup(&d);
        let u = layout.chain_uids.clone();
        assert_eq!(em.forces.len(), 3);
        // Spawn -> last force makes it run first.
        let st = connect_wire(&mut d, "core_ignite", &mut layout, OutPort::Spawn, InPort::Force(u[2])).unwrap().unwrap();
        assert!(st.contains("FIRST"));
        assert!(matches!(d.emitter("core_ignite").unwrap().forces[0], F::CurlNoise { .. }));
        assert_eq!(layout.chain_uids, vec![u[2], u[0], u[1]]);
        // Connect last (u[1]) after u[2] ends the chain at u[2]; u[0], u[1] detach.
        let st = connect_wire(&mut d, "core_ignite", &mut layout, OutPort::Force(u[2]), InPort::Ramp).unwrap().unwrap();
        assert!(st.contains("DETACHED"));
        assert_eq!(d.emitter("core_ignite").unwrap().forces.len(), 1);
        assert_eq!(layout.chain_uids, vec![u[2]]);
        assert_eq!(layout.detached.len(), 2);
        // Connect detached u[0] from Spawn -> inserted first, u[1] stays detached.
        connect_wire(&mut d, "core_ignite", &mut layout, OutPort::Spawn, InPort::Force(u[0])).unwrap().unwrap();
        assert_eq!(layout.chain_uids, vec![u[0], u[2]]);
        assert_eq!(layout.detached.len(), 1);
        assert_eq!(layout.detached[0].uid, u[1]);
        // Type mismatch is rejected.
        let err = connect_wire(&mut d, "core_ignite", &mut layout, OutPort::Ramp, InPort::Force(u[1])).unwrap_err();
        assert!(err.contains("TYPE MISMATCH"));
        assert_eq!(layout.detached.len(), 1);
    }

    #[test]
    fn pull_input_detaches_and_reconnect_restores() {
        let mut d = doc();
        let (_em, mut layout) = setup(&d);
        let u = layout.chain_uids.clone();
        let (source, status) = lift_input(&mut d, "core_ignite", &mut layout, InPort::Force(u[1])).unwrap().unwrap();
        assert_eq!(source, OutPort::Force(u[0]));
        assert!(status.unwrap().contains("DISCONNECTED"));
        assert_eq!(layout.chain_uids, vec![u[0], u[2]]);
        assert_eq!(d.emitter("core_ignite").unwrap().forces.len(), 2);
        assert_eq!(layout.detached.len(), 1);
        // Dropping the loose wire back on the detached force restores the chain.
        let st = connect_wire(&mut d, "core_ignite", &mut layout, source, InPort::Force(u[1])).unwrap().unwrap();
        assert!(st.contains("CONNECTED"));
        assert_eq!(layout.chain_uids, u);
        assert!(layout.detached.is_empty());
        assert_eq!(d.emitter("core_ignite").unwrap().forces.len(), 3);
        // Color Ramp input is a fixed sink and cannot be pulled.
        assert!(lift_input(&mut d, "core_ignite", &mut layout, InPort::Ramp).unwrap().is_none());
        // Output pull hides the emitter; reconnect shows it again.
        let (src, _) = lift_input(&mut d, "core_ignite", &mut layout, InPort::Output).unwrap().unwrap();
        assert_eq!(src, OutPort::Ramp);
        assert!(!d.emitter("core_ignite").unwrap().visible);
        connect_wire(&mut d, "core_ignite", &mut layout, src, InPort::Output).unwrap().unwrap();
        assert!(d.emitter("core_ignite").unwrap().visible);
    }

    #[test]
    fn cut_wire_rules() {
        let mut d = doc();
        let (_em, mut layout) = setup(&d);
        let u = layout.chain_uids.clone();
        // Cutting the last force -> Ramp wire removes that force from the chain.
        let st = cut_wire(&mut d, "core_ignite", &mut layout, OutPort::Force(u[2]), InPort::Ramp).unwrap().unwrap();
        assert!(st.contains("WIRE CUT"));
        assert_eq!(layout.chain_uids, vec![u[0], u[1]]);
        assert_eq!(layout.detached.len(), 1);
        assert_eq!(layout.detached[0].uid, u[2]);
        // Cutting Ramp -> Output hides the emitter.
        cut_wire(&mut d, "core_ignite", &mut layout, OutPort::Ramp, InPort::Output).unwrap().unwrap();
        assert!(!d.emitter("core_ignite").unwrap().visible);
        // Reconnect output.
        connect_wire(&mut d, "core_ignite", &mut layout, OutPort::Ramp, InPort::Output).unwrap().unwrap();
        assert!(d.emitter("core_ignite").unwrap().visible);
        // Cutting Spawn -> Ramp with an empty chain is a no-op.
        connect_wire(&mut d, "core_ignite", &mut layout, OutPort::Spawn, InPort::Ramp).unwrap().unwrap();
        assert!(layout.chain_uids.is_empty());
        assert!(cut_wire(&mut d, "core_ignite", &mut layout, OutPort::Spawn, InPort::Ramp).unwrap().is_none());
    }

    #[test]
    fn add_force_respects_limit_and_keeps_doc_valid() {
        let mut d = doc();
        let (_em, mut layout) = setup(&d);
        assert_eq!(d.emitter("core_ignite").unwrap().forces.len(), 3);
        for i in 0..5 {
            let r = add_force_to_chain(&mut d, "core_ignite", &mut layout, F::Attractor { center: [0.0, 1.0, 0.0], strength: 2.0 + i as f32, radius: 2.0 }).unwrap();
            assert!(r.is_some());
        }
        assert_eq!(d.emitter("core_ignite").unwrap().forces.len(), MAX_FORCES);
        assert!(d.validate().is_ok());
        let err = add_force_to_chain(&mut d, "core_ignite", &mut layout, F::Drag { per_sec: 1.0 }).unwrap_err();
        assert!(err.contains("FORCE LIMIT"));
        assert_eq!(d.emitter("core_ignite").unwrap().forces.len(), MAX_FORCES);
    }

    #[test]
    fn add_emitter_creates_unique_valid_emitter() {
        let mut d = doc();
        let before = d.nodes.len();
        let msg1 = add_emitter_to_doc(&mut d).unwrap();
        let msg2 = add_emitter_to_doc(&mut d).unwrap();
        let id1 = format!("emitter_{:02}", before + 1);
        let id2 = format!("emitter_{:02}", before + 2);
        assert!(msg1.contains(&id1.to_uppercase()));
        assert!(msg2.contains(&id2.to_uppercase()));
        assert_eq!(d.nodes.len(), before + 2);
        d.validate().unwrap();
        let new_em = d.emitter(&id1).unwrap();
        assert!(new_em.enabled && new_em.visible);
        assert!(new_em.forces.is_empty());
        assert!(new_em.spawn.rate > 0.0);
        let layout = EmitterGraphLayout::new(new_em);
        assert!(layout.chain_uids.is_empty());
        assert!(layout.positions.contains_key(&KEY_RAMP));
    }
}
