//! Pod uniform layouts shared by the WGSL compute/render shaders and the CPU packers.
//! WGSL mirrors of these structs live in `wanga-sim-gpu/shaders` and `wanga-render/shaders`.

use crate::*;
use bytemuck::{Pod, Zeroable};
use wanga_core::{Mat4, Vec3};

pub const MAX_FORCES: usize = 8;
pub const MAX_GRADIENT_STOPS: usize = 8;
pub const MAX_CURVE_KEYS: usize = 8;
/// Floats per packed force: 3 x vec4.
pub const FORCE_STRIDE: usize = 3;

/// Per-emitter simulation uniform, updated every fixed step.
#[repr(C)]
#[derive(Debug, Clone, Copy, Pod, Zeroable)]
pub struct SimUniform {
    pub dt: f32,
    pub time: f32,
    pub capacity: f32,
    pub force_count: f32,
    /// xyz = emitter origin, w = 0
    pub origin: [f32; 4],
    /// effect_seed, emitter_seed, 0, 0
    pub seeds: [u32; 4],
    /// Per force: `[kind, p0, p1, p2]`, `[p3, p4, p5, p6]`, unused.
    /// - Gravity: p0..2 = accel.xyz
    /// - Drag: p0 = factor exp(-per_sec * dt)
    /// - Vortex: p0..2 = axis.xyz, p3 = strength, p4 = radius, p5..7 = center.xyz
    /// - Attractor: p0..2 = center.xyz, p3 = radius, p4 = strength
    /// - CurlNoise: p0 = strength, p1 = frequency, p2 = speed
    pub forces: [[f32; 4]; MAX_FORCES * FORCE_STRIDE],
}

/// Per-step spawn batch uniform.
#[repr(C)]
#[derive(Debug, Clone, Copy, Pod, Zeroable)]
pub struct SpawnUniform {
    pub first_index: u32,
    pub count: u32,
    pub capacity: u32,
    pub _pad: u32,
    /// effect_seed, emitter_seed, 0, 0
    pub seeds: [u32; 4],
    /// xyz = emitter origin, w = 0
    pub origin: [f32; 4],
    /// kind, radius, thickness, axis
    pub shape: [f32; 4],
    /// half_extents.xyz, height
    pub box_ext: [f32; 4],
    /// lifetime min, max
    pub life: [f32; 4],
    /// size min, max
    pub size: [f32; 4],
    /// velocity kind, speed_min, speed_max, spread
    pub vel: [f32; 4],
    /// direction.xyz, jitter
    pub vel_dir: [f32; 4],
    /// orbit axis.xyz, radial_speed_min
    pub vel_extra: [f32; 4],
    /// radial_speed_max, 0, 0, 0
    pub vel_extra2: [f32; 4],
}

/// Per-emitter render uniform.
#[repr(C)]
#[derive(Debug, Clone, Copy, Pod, Zeroable)]
pub struct RenderUniform {
    pub view: [[f32; 4]; 4],
    pub view_proj: [[f32; 4]; 4],
    pub proj: [[f32; 4]; 4],
    /// camera position xyz, w = time
    pub camera_pos: [f32; 4],
    /// alignment code, stretch, size_scale, emissive
    pub params: [f32; 4],
    /// softness, intensity, alpha multiplier, sprite shape code (0..12 procedural,
    /// or the flipbook texture index when a custom texture is bound)
    pub params2: [f32; 4],
    /// global tint rgba
    pub tint: [f32; 4],
    /// renderer.color
    pub base_color: [f32; 4],
    /// gradient stop count, size curve key count, 0, 0
    pub counts: [f32; 4],
    pub stops_t: [[f32; 4]; MAX_GRADIENT_STOPS],
    pub stops_c: [[f32; 4]; MAX_GRADIENT_STOPS],
    /// t, v, 0, 0
    pub curve: [[f32; 4]; MAX_CURVE_KEYS],
    /// viewport w, h, 1/w, 1/h
    pub viewport: [f32; 4],
    /// distance fade multiplier, 0, 0, 0
    pub fade: [f32; 4],
    /// custom texture: x = 1 when sampled, y = cols, z = rows, w = flipbook mode (1 = lifetime)
    pub texture: [f32; 4],
    /// emitter effect-space -> world matrix (column-major): parent_world * T(origin) * R * S * T(-origin)
    pub render_matrix: [[f32; 4]; 4],
    /// x = composed max scale (for world-space sprite/strip sizes), yzw reserved
    pub transform: [f32; 4],
}

/// Pack the simulation uniform for one emitter at time `time`.
pub fn pack_sim_uniform(doc: &EffectDoc, em: &EmitterNode, dt: f32, time: f32) -> SimUniform {
    let mut forces = [[0.0f32; 4]; MAX_FORCES * FORCE_STRIDE];
    let count = em.forces.len().min(MAX_FORCES);
    for (i, f) in em.forces.iter().take(MAX_FORCES).enumerate() {
        let base = i * FORCE_STRIDE;
        let (s0, s1, s2): ([f32; 4], [f32; 4], [f32; 4]) = match f {
            ForceConfig::Gravity { accel } => ([0.0, accel[0], accel[1], accel[2]], [0.0; 4], [0.0; 4]),
            ForceConfig::Drag { per_sec } => ([1.0, (-per_sec * dt).exp(), 0.0, 0.0], [0.0; 4], [0.0; 4]),
            ForceConfig::Vortex { axis, center, strength, radius } => (
                [2.0, axis[0], axis[1], axis[2]],
                [*strength, *radius, center[0], center[1]],
                [center[2], 0.0, 0.0, 0.0],
            ),
            ForceConfig::Attractor { center, strength, radius } => {
                ([3.0, center[0], center[1], center[2]], [*radius, *strength, 0.0, 0.0], [0.0; 4])
            }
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
        forces[base] = s0;
        forces[base + 1] = s1;
        forces[base + 2] = s2;
    }
    SimUniform {
        dt,
        time,
        capacity: em.capacity as f32,
        force_count: count as f32,
        origin: [em.origin[0], em.origin[1], em.origin[2], 0.0],
        seeds: [doc.seed, em.emitter_seed, 0, 0],
        forces,
    }
}

pub fn pack_spawn_uniform(doc: &EffectDoc, em: &EmitterNode, first_index: u32, count: u32) -> SpawnUniform {
    let s = &em.spawn;
    let (radius, thickness, axis) = match &s.shape {
        ShapeConfig::Sphere { radius } | ShapeConfig::SphereShell { radius } => (*radius, 0.0, 2),
        ShapeConfig::Ring { radius, thickness, axis } => (*radius, *thickness, axis.code()),
        ShapeConfig::Cylinder { radius, axis, .. } => (*radius, 0.0, axis.code()),
        ShapeConfig::Cone { radius, angle, axis, .. } => (*radius, *angle, axis.code()),
        ShapeConfig::Torus { major_radius, minor_radius, axis } => (*major_radius, *minor_radius, axis.code()),
        ShapeConfig::Helix { radius, thickness, axis, .. } => (*radius, *thickness, axis.code()),
        _ => (0.0, 0.0, 2),
    };
    let (hx, hy, hz, height) = match &s.shape {
        ShapeConfig::Box { half_extents } => (half_extents[0], half_extents[1], half_extents[2], 0.0),
        ShapeConfig::Cylinder { height, .. } | ShapeConfig::Cone { height, .. } => (0.0, 0.0, 0.0, *height),
        ShapeConfig::Helix { height, turns, .. } => (0.0, 0.0, *turns, *height),
        _ => (0.0, 0.0, 0.0, 0.0),
    };
    let (vkind, smin, smax, spread, dir, jitter, axis3, rmin, rmax) = match &s.velocity {
        VelocityConfig::Radial { speed } => (0, speed.min, speed.max, 0.0, [0.0; 3], 0.0, [0.0; 3], 0.0, 0.0),
        VelocityConfig::Directional { direction, speed, spread, jitter } => {
            let len = (direction[0] * direction[0] + direction[1] * direction[1] + direction[2] * direction[2]).sqrt();
            let inv = if len > 1e-6 { 1.0 / len } else { 0.0 };
            (
                1,
                speed.min,
                speed.max,
                *spread,
                [direction[0] * inv, direction[1] * inv, direction[2] * inv],
                *jitter,
                [0.0; 3],
                0.0,
                0.0,
            )
        }
        VelocityConfig::Orbit { axis, speed, radial_speed } => {
            let len = (axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]).sqrt();
            let inv = if len > 1e-6 { 1.0 / len } else { 0.0 };
            (
                2,
                speed.min,
                speed.max,
                0.0,
                [0.0; 3],
                0.0,
                [axis[0] * inv, axis[1] * inv, axis[2] * inv],
                radial_speed.min,
                radial_speed.max,
            )
        }
        VelocityConfig::Random { speed } => (3, speed.min, speed.max, 0.0, [0.0; 3], 0.0, [0.0; 3], 0.0, 0.0),
    };
    SpawnUniform {
        first_index,
        count,
        capacity: em.capacity,
        _pad: 0,
        seeds: [doc.seed, em.emitter_seed, 0, 0],
        origin: [em.origin[0], em.origin[1], em.origin[2], 0.0],
        shape: [s.shape.code() as f32, radius, thickness, axis as f32],
        box_ext: [hx, hy, hz, height],
        life: [s.lifetime.min, s.lifetime.max, 0.0, 0.0],
        size: [s.size.min, s.size.max, 0.0, 0.0],
        vel: [vkind as f32, smin, smax, spread],
        vel_dir: [dir[0], dir[1], dir[2], jitter],
        vel_extra: [axis3[0], axis3[1], axis3[2], rmin],
        vel_extra2: [rmax, 0.0, 0.0, 0.0],
    }
}

#[allow(clippy::too_many_arguments)]
pub fn pack_render_uniform(
    doc: &EffectDoc,
    em: &EmitterNode,
    view: Mat4,
    view_proj: Mat4,
    proj: Mat4,
    camera_pos: Vec3,
    viewport: (u32, u32),
    time: f32,
    intensity: f32,
    tint: [f32; 4],
    alpha_mult: f32,
) -> RenderUniform {
    let mut u = RenderUniform::zeroed();
    u.view = view.to_cols_array_2d();
    u.view_proj = view_proj.to_cols_array_2d();
    u.proj = proj.to_cols_array_2d();
    u.camera_pos = [camera_pos.x, camera_pos.y, camera_pos.z, time];
    let alignment = match em.renderer.alignment {
        Alignment::Billboard => 0.0,
        Alignment::Velocity => 1.0,
    };
    u.params = [alignment, em.renderer.stretch, em.renderer.size_scale, em.renderer.emissive];
    u.params2 = [em.renderer.softness, intensity, alpha_mult, em.renderer.sprite.code()];
    u.tint = tint;
    u.base_color = em.renderer.color;
    let grad = em.renderer.gradient();
    let curve = em.renderer.size_curve();
    let sc = grad.stops.len().min(MAX_GRADIENT_STOPS);
    for i in 0..sc {
        u.stops_t[i] = [grad.stops[i].t, 0.0, 0.0, 0.0];
        u.stops_c[i] = grad.stops[i].color;
    }
    let kc = curve.keys.len().min(MAX_CURVE_KEYS);
    for i in 0..kc {
        u.curve[i] = [curve.keys[i].t, curve.keys[i].v, 0.0, 0.0];
    }
    u.counts = [sc as f32, kc as f32, 0.0, 0.0];
    let (w, h) = (viewport.0.max(1) as f32, viewport.1.max(1) as f32);
    u.viewport = [w, h, 1.0 / w, 1.0 / h];
    u.fade = [
        1.0,
        em.renderer.dispersion,
        em.renderer.mesh.code() as f32,
        em.renderer.effective_branch_depth() as f32,
    ];
    u.texture = [0.0, 1.0, 1.0, 0.0];
    let render = crate::transform::emitter_render_matrix(doc, em);
    u.render_matrix = [
        [render[0], render[1], render[2], render[3]],
        [render[4], render[5], render[6], render[7]],
        [render[8], render[9], render[10], render[11]],
        [render[12], render[13], render[14], render[15]],
    ];
    u.transform = [crate::transform::max_scale(&render), 0.0, 0.0, 0.0];
    u
}

/// Bind a custom texture atlas to a packed render uniform. `flipbook` maps frames
/// across particle lifetime; otherwise each particle picks a random frame from its seed.
/// The renderer calls this only when the texture is actually resident on the GPU.
pub fn bind_texture_uniform(u: &mut RenderUniform, grid: [u32; 2], flipbook: bool) {
    let cols = grid[0].max(1) as f32;
    let rows = grid[1].max(1) as f32;
    u.params2[3] = 99.0;
    u.texture = [1.0, cols, rows, if flipbook { 1.0 } else { 0.0 }];
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uniform_sizes_are_16_byte_aligned() {
        assert_eq!(std::mem::size_of::<SimUniform>() % 16, 0);
        assert_eq!(std::mem::size_of::<SpawnUniform>() % 16, 0);
        assert_eq!(std::mem::size_of::<RenderUniform>() % 16, 0);
        assert_eq!(std::mem::size_of::<SimUniform>(), 432);
        assert_eq!(std::mem::size_of::<SpawnUniform>(), 176);
    }
}
