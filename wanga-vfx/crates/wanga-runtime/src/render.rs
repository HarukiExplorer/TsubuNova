//! Render-side metadata and camera-independent ribbon/beam centerlines.
//!
//! Ribbon and beam geometry mirrors `crates/wanga-render/shaders/ribbon_vfx.wgsl`
//! (`eval_ribbon_point`, `eval_beam_point`, taper, gradient). Engines expand each centerline
//! sample into a camera-facing strip and apply the reference fragment shader.

use serde::Serialize;
use wanga_format::transform::{max_scale, render_matrix_at, transform_point, transform_vector};
use wanga_format::{BlendMode, EffectDoc, RendererKind, SimSpace};
use wanga_sim_cpu::CpuSim;

const TAU: f32 = 6.28318530718;

fn fract(x: f32) -> f32 {
    x - x.floor()
}

fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

fn smoothstep(e0: f32, e1: f32, x: f32) -> f32 {
    let t = ((x - e0) / (e1 - e0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

fn normalize(v: [f32; 3]) -> [f32; 3] {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if l > 1e-8 {
        [v[0] / l, v[1] / l, v[2] / l]
    } else {
        [0.0, 0.0, 0.0]
    }
}

/// Engine-facing description of one enabled emitter (indexed like `particle.emitter_index`).
#[derive(Debug, Clone, Serialize)]
pub struct EmitterRenderInfo {
    pub index: u32,
    pub id: String,
    /// 0 sprite, 1 ribbon, 2 beam, 3 mesh.
    pub renderer_kind: u32,
    /// Sprite shape code 0..12.
    pub sprite: u32,
    /// Mesh primitive code 0..6 (orb, crystal, block, ring, tentacle, monolith, torus).
    pub mesh_kind: u32,
    /// 0 additive, 1 alpha.
    pub blend: u32,
    /// 0 billboard, 1 velocity.
    pub alignment: u32,
    pub trail_segments: u32,
    pub branch_depth: u32,
    /// Enabled-emitter index of the parent, or -1 for a root emitter.
    pub parent_index: i32,
    /// 0 world, 1 local.
    pub sim_space: u32,
    pub capacity: u32,
    pub softness: f32,
    pub dispersion: f32,
    pub stretch: f32,
    pub size_scale: f32,
    pub emissive: f32,
    pub color: [f32; 4],
    /// Standard world matrix `parent_world * T(origin) * R * S` (column-major).
    pub world_matrix: [f32; 16],
    /// Effect-space particle to world-space matrix (column-major, identity for a root
    /// emitter with no rotation and unit scale).
    pub render_matrix: [f32; 16],
    /// Optional Material Lab material id bound to a mesh emitter.
    pub material: Option<String>,
}

/// One centerline sample of a ribbon or beam strip.
#[derive(Debug, Clone, Copy, PartialEq)]
#[repr(C)]
pub struct RuntimeTrailPoint {
    pub position: [f32; 3],
    pub color: [f32; 4],
    pub seed: f32,
    pub age_norm: f32,
    pub s: f32,
    pub width: f32,
    pub mode: f32,
    pub emitter_index: u32,
    pub strand_id: u32,
    pub strand: u32,
    pub branch_depth: u32,
}

impl RuntimeTrailPoint {
    pub const FLOATS: usize = 16;

    /// Packed float layout:
    /// `[x,y,z, r,g,b,a, seed, age_norm, s, width, mode, emitter, strand_id, strand, branch_depth]`.
    pub fn to_floats(self) -> [f32; Self::FLOATS] {
        [
            self.position[0],
            self.position[1],
            self.position[2],
            self.color[0],
            self.color[1],
            self.color[2],
            self.color[3],
            self.seed,
            self.age_norm,
            self.s,
            self.width,
            self.mode,
            self.emitter_index as f32,
            self.strand_id as f32,
            self.strand as f32,
            self.branch_depth as f32,
        ]
    }
}

fn hash11(p_in: f32) -> f32 {
    let mut p = fract(p_in * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    fract(p)
}

fn hash31(p: f32) -> [f32; 3] {
    let mut p3 = [fract(p * 0.1031), fract(p * 0.1030), fract(p * 0.0973)];
    let d = p3[0] * (p3[1] + 33.33) + p3[1] * (p3[2] + 33.33) + p3[2] * (p3[0] + 33.33);
    p3[0] += d;
    p3[1] += d;
    p3[2] += d;
    [
        fract((p3[0] + p3[1]) * p3[2]),
        fract((p3[0] + p3[2]) * p3[1]),
        fract((p3[1] + p3[0]) * p3[0]),
    ]
}

fn vnoise1(x: f32) -> f32 {
    let i = x.floor();
    let f = x - i;
    let u = f * f * (3.0 - 2.0 * f);
    mix(hash11(i), hash11(i + 1.0), u) * 2.0 - 1.0
}

fn bolt_jag(s: f32, seed: f32, tick: f32, amp: f32) -> [f32; 3] {
    let env = (s.clamp(0.0, 1.0) * std::f32::consts::PI).sin();
    let p = s * 7.5 + seed * 37.0 + tick * 19.3;
    let p2 = s * 19.0 + seed * 71.0 + tick * 31.7;
    let dx = vnoise1(p) * 0.72 + vnoise1(p2) * 0.28;
    let dy = vnoise1(p + 13.7) * 0.72 + vnoise1(p2 + 29.1) * 0.28;
    let dz = vnoise1(p + 41.3) * 0.72 + vnoise1(p2 + 57.9) * 0.28;
    let k = amp * env;
    [dx * k, dy * k, dz * k]
}

fn add(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn scale(a: [f32; 3], k: f32) -> [f32; 3] {
    [a[0] * k, a[1] * k, a[2] * k]
}

fn eval_ribbon_point(s: f32, head: [f32; 3], vel: [f32; 3], seed: f32, time: f32, len_scale: f32) -> [f32; 3] {
    let sp = (vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2]).sqrt();
    let dir = if sp > 1e-4 { scale(vel, 1.0 / sp) } else { [0.0, 1.0, 0.0] };
    // WGSL: select((1,0,0), (0,1,0), abs(dir.y) < 0.92)
    let ref_u = if dir[1].abs() < 0.92 { [0.0, 1.0, 0.0] } else { [1.0, 0.0, 0.0] };
    let right = normalize(cross(ref_u, dir));
    let up = cross(dir, right);
    let trail_len = (0.55 + sp * 0.42) * len_scale;
    let wave = s * 5.2 - time * 3.4 + seed * TAU;
    let sway = (0.06 + 0.14 * s) * len_scale;
    add(
        sub(head, scale(dir, s * trail_len)),
        add(scale(right, wave.sin() * sway), scale(up, (wave * 0.85).cos() * sway)),
    )
}

fn eval_beam_point(
    s: f32,
    pos: [f32; 3],
    vel: [f32; 3],
    seed: f32,
    time: f32,
    branch_idx: u32,
    branch_depth: u32,
    len_scale: f32,
) -> [f32; 3] {
    if branch_depth == 0 {
        let pl = (pos[0] * pos[0] + pos[1] * pos[1] + pos[2] * pos[2]).sqrt();
        let r = pl.max(0.55);
        let dir0 = if pl > 1e-4 { scale(pos, 1.0 / pl) } else { [1.0, 0.0, 0.0] };
        let d = vel[0] * dir0[0] + vel[1] * dir0[1] + vel[2] * dir0[2];
        let v_perp = sub(vel, scale(dir0, d));
        let vpl = (v_perp[0] * v_perp[0] + v_perp[1] * v_perp[1] + v_perp[2] * v_perp[2]).sqrt();
        let tang = if vpl > 1e-4 { scale(v_perp, 1.0 / vpl) } else { normalize(cross([0.0, 1.0, 0.0], dir0)) };
        let arc_span = (1.6 + 3.4 * hash11(seed * 23.1)) * (len_scale * 0.65).clamp(0.5, 1.8);
        let ang = (s - 0.5) * arc_span;
        return scale(add(scale(dir0, ang.cos()), scale(tang, ang.sin())), r);
    }
    let tick = (time * 16.0 + seed * 9.0).floor();
    let sp = (vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2]).sqrt();
    let axis = if sp > 1e-4 { scale(vel, 1.0 / sp) } else { [0.0, -1.0, 0.0] };
    let length_m = (1.45 + 1.35 * hash11(seed * 17.3)) * len_scale;
    let p_start = sub(pos, scale(axis, length_m * 0.45));
    let p_end = add(pos, scale(axis, length_m * 0.55));
    let base_trunk = add(
        [
            mix(p_start[0], p_end[0], s),
            mix(p_start[1], p_end[1], s),
            mix(p_start[2], p_end[2], s),
        ],
        bolt_jag(s, seed, tick, 0.28 * len_scale),
    );
    if branch_idx == 0 {
        return base_trunk;
    }
    let b_f = branch_idx as f32;
    let anchor_t = (0.14 + 0.72 * hash11(seed * 41.0 + b_f * 7.3 + tick * 0.13)).clamp(0.1, 0.88);
    let anchor = add(
        [
            mix(p_start[0], p_end[0], anchor_t),
            mix(p_start[1], p_end[1], anchor_t),
            mix(p_start[2], p_end[2], anchor_t),
        ],
        bolt_jag(anchor_t, seed, tick, 0.28 * len_scale),
    );
    let h = hash31(seed * 97.0 + b_f * 13.7 + tick * 1.9);
    let rdir = [h[0] * 2.0 - 1.0, h[1] * 2.0 - 1.0, h[2] * 2.0 - 1.0];
    let fork_dir = normalize(add(scale(axis, 0.68), scale(rdir, 0.85)));
    let fork_len = length_m * (0.28 + 0.34 * hash11(seed * 53.0 + b_f * 11.1)) / (1.0 + 0.22 * b_f);
    add(
        add(anchor, scale(fork_dir, s * fork_len)),
        bolt_jag(s, seed + b_f * 0.37, tick + b_f * 3.0, 0.14 * len_scale),
    )
}

fn taper(mode: f32, branch_depth: u32, strand: u32, s: f32) -> f32 {
    if mode == 0.0 {
        smoothstep(0.0, 0.08, s) * (1.0 - s).max(0.0).powf(0.72)
    } else if branch_depth > 0 {
        let branch_scale = if strand > 0 { 0.52 / (1.0 + 0.15 * strand as f32) } else { 1.0 };
        branch_scale * (1.0 - 0.65 * s) * smoothstep(0.0, 0.04, s)
    } else {
        smoothstep(0.0, 0.08, s) * smoothstep(1.0, 0.92, s)
    }
}

fn renderer_kind_code(kind: RendererKind) -> u32 {
    match kind {
        RendererKind::Sprite => 0,
        RendererKind::Ribbon => 1,
        RendererKind::Beam => 2,
        RendererKind::Mesh => 3,
    }
}

pub(crate) fn build_emitter_infos(doc: &EffectDoc, sim: &CpuSim) -> Vec<EmitterRenderInfo> {
    let enabled_ids: Vec<&str> = sim
        .emitters()
        .iter()
        .filter_map(|e| doc.nodes.get(e.node_index).and_then(|n| n.as_emitter()).map(|em| em.id.as_str()))
        .collect();
    let mut out = Vec::with_capacity(sim.emitters().len());
    for (index, state) in sim.emitters().iter().enumerate() {
        let Some(em) = doc.nodes.get(state.node_index).and_then(|n| n.as_emitter()) else { continue };
        let parent_index = em
            .parent
            .as_deref()
            .and_then(|pid| enabled_ids.iter().position(|id| *id == pid))
            .map(|i| i as i32)
            .unwrap_or(-1);
        out.push(EmitterRenderInfo {
            index: index as u32,
            id: em.id.clone(),
            renderer_kind: renderer_kind_code(em.renderer.kind),
            sprite: em.renderer.sprite.code() as u32,
            mesh_kind: em.renderer.mesh.code(),
            blend: match em.renderer.blend {
                BlendMode::Additive => 0,
                BlendMode::Alpha => 1,
            },
            alignment: match em.renderer.alignment {
                wanga_format::Alignment::Billboard => 0,
                wanga_format::Alignment::Velocity => 1,
            },
            trail_segments: em.renderer.effective_trail_segments(),
            branch_depth: em.renderer.effective_branch_depth(),
            parent_index,
            sim_space: match em.sim_space {
                SimSpace::World => 0,
                SimSpace::Local => 1,
            },
            capacity: state.capacity as u32,
            softness: em.renderer.softness,
            dispersion: em.renderer.dispersion,
            stretch: em.renderer.stretch,
            size_scale: em.renderer.size_scale,
            emissive: em.renderer.emissive,
            color: em.renderer.color,
            world_matrix: wanga_format::transform::world_matrix_at(doc, state.node_index),
            render_matrix: render_matrix_at(doc, state.node_index),
            material: em.renderer.material.clone(),
        });
    }
    out
}

pub(crate) fn build_trail_points(
    doc: &EffectDoc,
    sim: &CpuSim,
    intensity: f32,
    tint: [f32; 4],
    time: f32,
) -> Vec<RuntimeTrailPoint> {
    let mut out = Vec::new();
    let mut strand_id = 0u32;
    for (emitter_index, state) in sim.emitters().iter().enumerate() {
        let Some(em) = doc.nodes.get(state.node_index).and_then(|n| n.as_emitter()) else { continue };
        let mode = match em.renderer.kind {
            RendererKind::Ribbon => 0.0f32,
            RendererKind::Beam => 1.0f32,
            _ => continue,
        };
        if state.capacity == 0 {
            continue;
        }
        let segs = em.renderer.effective_trail_segments().max(4);
        let branch_depth = if mode == 1.0 { em.renderer.effective_branch_depth() } else { 0 };
        let strands = if mode == 1.0 && branch_depth > 0 { 1 + branch_depth * 2 } else { 1 };
        let render = render_matrix_at(doc, state.node_index);
        let size_factor = max_scale(&render);
        let curve = em.renderer.size_curve();
        let gradient = em.renderer.gradient();
        let base_color = em.renderer.color;
        for slot in &state.slots {
            if !slot.is_alive() {
                continue;
            }
            let tn = (slot.age / slot.lifetime).clamp(0.0, 1.0);
            let seed = slot.seed.clamp(0.0, 1.0);
            let base_w = slot.size * em.renderer.size_scale * curve.eval(tn, 0.0).max(0.0) * size_factor;
            let len_scale = (0.35f32).max(1.0 + em.renderer.stretch);
            for strand in 0..strands {
                let this_strand = strand_id;
                strand_id = strand_id.wrapping_add(1);
                for i in 0..=segs {
                    let s = i as f32 / segs as f32;
                    let p_local = if mode == 0.0 {
                        eval_ribbon_point(s, slot.pos, slot.vel, seed, time, len_scale)
                    } else {
                        eval_beam_point(s, slot.pos, slot.vel, seed, time, strand, branch_depth, len_scale)
                    };
                    let position = transform_point(&render, p_local);
                    let wave = taper(mode, branch_depth, strand, s);
                    let grad_t = if mode == 0.0 { (tn * 0.4 + s * 0.6).clamp(0.0, 1.0) } else { tn };
                    let grad = gradient.eval(grad_t, base_color);
                    let k = em.renderer.emissive * intensity;
                    out.push(RuntimeTrailPoint {
                        position,
                        color: [
                            grad[0] * tint[0] * k,
                            grad[1] * tint[1] * k,
                            grad[2] * tint[2] * k,
                            (grad[3] * tint[3]).clamp(0.0, 1.0),
                        ],
                        seed,
                        age_norm: tn,
                        s,
                        width: base_w * wave,
                        mode,
                        emitter_index: emitter_index as u32,
                        strand_id: this_strand,
                        strand,
                        branch_depth,
                    });
                }
            }
        }
    }
    out
}

/// Transform a simulated particle into world space and scale its size by the emitter's
/// composed scale. Kept here so runtime and tests share one implementation.
pub(crate) fn transform_sim_particle(
    render_matrix: &[f32; 16],
    scale_factor: f32,
    pos: [f32; 3],
    vel: [f32; 3],
    size: f32,
) -> ([f32; 3], [f32; 3], f32) {
    (
        transform_point(render_matrix, pos),
        transform_vector(render_matrix, vel),
        size * scale_factor,
    )
}
