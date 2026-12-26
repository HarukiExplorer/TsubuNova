//! Particle spawn and integration math.
//!
//! Every formula here has an exact mirror in `wanga-sim-gpu/shaders/spawn.wgsl` and
//! `update.wgsl`. Change both together and run the CPU/GPU parity test.

use crate::PackedForces;
use std::f32::consts::TAU;
use wanga_core::noise::curl_noise;
use wanga_core::{rand4, Vec3};
use wanga_format::{Axis, EmitterNode, ShapeConfig, VelocityConfig};

pub type ParticleSeed = [f32; 4];

#[derive(Debug, Clone, Copy)]
pub struct SpawnInput {
    pub effect_seed: u32,
    pub emitter_seed: u32,
    pub spawn_index: u32,
    pub origin: [f32; 3],
}

/// Normalize a random [0,1)^3 triple into a unit direction (remapped to [-1,1]).
/// Falls back to +X if the vector is near zero. Mirrors WGSL `unit_dir`.
#[inline]
pub fn unit_dir(r: [f32; 3]) -> Vec3 {
    let v = Vec3::new(r[0] * 2.0 - 1.0, r[1] * 2.0 - 1.0, r[2] * 2.0 - 1.0);
    let len2 = v.dot(v);
    if len2 < 1.0e-8 {
        Vec3::X
    } else {
        v * (1.0 / len2.sqrt())
    }
}

/// Shape-local spawn offset. Mirrors `shape_offset` in spawn.wgsl.
pub fn shape_offset(shape: &ShapeConfig, r: [f32; 4]) -> Vec3 {
    match shape {
        ShapeConfig::Point => Vec3::ZERO,
        ShapeConfig::Sphere { radius } => unit_dir([r[0], r[1], r[2]]) * (*radius * r[3]),
        ShapeConfig::SphereShell { radius } => unit_dir([r[0], r[1], r[2]]) * *radius,
        ShapeConfig::Box { half_extents } => Vec3::new(
            (r[0] * 2.0 - 1.0) * half_extents[0],
            (r[1] * 2.0 - 1.0) * half_extents[1],
            (r[2] * 2.0 - 1.0) * half_extents[2],
        ),
        ShapeConfig::Ring { radius, thickness, axis } => {
            let a = r[0] * TAU;
            let rr = radius + (r[1] * 2.0 - 1.0) * thickness;
            let (c, s) = (a.cos() * rr, a.sin() * rr);
            match axis {
                Axis::X => Vec3::new(0.0, c, s),
                Axis::Y => Vec3::new(c, 0.0, s),
                Axis::Z => Vec3::new(c, s, 0.0),
            }
        }
        ShapeConfig::Cylinder { radius, height, axis } => {
            let rr = radius * r[0].sqrt();
            let a = r[1] * TAU;
            let h = (r[2] - 0.5) * height;
            let (c, s) = (a.cos() * rr, a.sin() * rr);
            match axis {
                Axis::X => Vec3::new(h, c, s),
                Axis::Y => Vec3::new(c, h, s),
                Axis::Z => Vec3::new(c, s, h),
            }
        }
        ShapeConfig::Cone { radius, height, angle, axis } => {
            let h = r[2] * height;
            let rr = (radius + h * angle.clamp(0.0, 1.45).tan()) * r[0].sqrt();
            let a = r[1] * TAU;
            let (c, s) = (a.cos() * rr, a.sin() * rr);
            match axis {
                Axis::X => Vec3::new(h, c, s),
                Axis::Y => Vec3::new(c, h, s),
                Axis::Z => Vec3::new(c, s, h),
            }
        }
        ShapeConfig::Torus { major_radius, minor_radius, axis } => {
            let a = r[0] * TAU;
            let b = r[1] * TAU;
            let tube_r = minor_radius * r[2].sqrt();
            let rr = major_radius + b.cos() * tube_r;
            let (c, s, w) = (a.cos() * rr, a.sin() * rr, b.sin() * tube_r);
            match axis {
                Axis::X => Vec3::new(w, c, s),
                Axis::Y => Vec3::new(c, w, s),
                Axis::Z => Vec3::new(c, s, w),
            }
        }
        ShapeConfig::Helix { radius, height, turns, thickness, axis } => {
            let t = r[0];
            let a = t * turns * TAU;
            let rr = radius + (r[1] * 2.0 - 1.0) * thickness;
            let h = (t - 0.5) * height + (r[2] * 2.0 - 1.0) * thickness;
            let (c, s) = (a.cos() * rr, a.sin() * rr);
            match axis {
                Axis::X => Vec3::new(h, c, s),
                Axis::Y => Vec3::new(c, h, s),
                Axis::Z => Vec3::new(c, s, h),
            }
        }
    }
}

/// Initial velocity. Mirrors `spawn_velocity` in spawn.wgsl.
pub fn spawn_velocity(vel: &VelocityConfig, local: Vec3, r_vel: [f32; 4], r_shape: [f32; 3]) -> Vec3 {
    match vel {
        VelocityConfig::Radial { speed } => {
            let len2 = local.dot(local);
            let dir = if len2 < 1.0e-8 { unit_dir([r_vel[0], r_vel[1], r_vel[2]]) } else { local * (1.0 / len2.sqrt()) };
            dir * speed.lerp(r_vel[3])
        }
        VelocityConfig::Directional { direction, speed, spread, jitter } => {
            let base = Vec3::from_array(*direction);
            let blen = base.length();
            let base = if blen > 1.0e-6 { base / blen } else { Vec3::Y };
            let rnd = unit_dir([r_vel[0], r_vel[1], r_vel[2]]);
            let mut dir = base + rnd * *spread;
            let dl = dir.length();
            if dl > 1.0e-6 {
                dir /= dl;
            } else {
                dir = base;
            }
            dir * speed.lerp(r_vel[3]) + rnd * *jitter
        }
        // Orbit uses a radial-speed lane from the shape RNG stream; handled in `spawn_particle`.
        VelocityConfig::Orbit { .. } => {
            let _ = (local, r_vel, r_shape);
            Vec3::ZERO
        }
        VelocityConfig::Random { speed } => unit_dir([r_vel[0], r_vel[1], r_vel[2]]) * speed.lerp(r_vel[3]),
    }
}

/// Spawn a particle from RNG streams; mirrors spawn.wgsl exactly.
pub fn spawn_particle(effect_seed: u32, em: &EmitterNode, spawn_index: u32) -> crate::CpuParticle {
    let r0 = rand4(effect_seed, em.emitter_seed, spawn_index, 0);
    let r1 = rand4(effect_seed, em.emitter_seed, spawn_index, 1);
    let r2 = rand4(effect_seed, em.emitter_seed, spawn_index, 2);

    let local = shape_offset(&em.spawn.shape, [r0[0], r0[1], r0[2], r0[3]]);
    let origin = Vec3::from_array(em.origin);
    let pos = origin + local;

    let vel = match &em.spawn.velocity {
        VelocityConfig::Orbit { axis, speed, radial_speed } => {
            let ax = Vec3::from_array(*axis);
            let axl = ax.length();
            let axis = if axl > 1.0e-6 { ax / axl } else { Vec3::Y };
            let len2 = local.dot(local);
            let t_raw = axis.cross(local);
            let tl2 = t_raw.dot(t_raw);
            let tangent = if tl2 < 1.0e-8 { unit_dir([r1[0], r1[1], r1[2]]) } else { t_raw * (1.0 / tl2.sqrt()) };
            let radial_dir = if len2 < 1.0e-8 { Vec3::ZERO } else { local * (1.0 / len2.sqrt()) };
            tangent * speed.lerp(r1[3]) + radial_dir * radial_speed.lerp(r0[3])
        }
        other => spawn_velocity(other, local, r1, [r0[0], r0[1], r0[2]]),
    };

    let lifetime = em.spawn.lifetime.lerp(r2[0]);
    let size = em.spawn.size.lerp(r2[1]);
    crate::CpuParticle {
        pos: pos.to_array(),
        vel: vel.to_array(),
        age: 0.0,
        lifetime,
        size,
        seed: r2[2],
        spawn_index,
    }
}

/// Integrate one particle by `dt` at absolute `time` (time at the start of the step).
/// Mirrors `update.wgsl` split into two `for` passes over the same force list.
#[allow(private_interfaces)]
pub fn step_particle(p: &mut crate::CpuParticle, forces: &PackedForces, dt: f32, time: f32, _origin: &[f32; 3]) {
    if !p.is_alive() {
        p.age = -1.0;
        return;
    }
    p.age += dt;
    if p.age >= p.lifetime {
        p.age = -1.0;
        return;
    }
    let mut pos = Vec3::from_array(p.pos);
    let mut vel = Vec3::from_array(p.vel);
    for i in 0..forces.count {
        let s0 = forces.slots[i * wanga_format::gpu::FORCE_STRIDE];
        let s1 = forces.slots[i * wanga_format::gpu::FORCE_STRIDE + 1];
        let s2 = forces.slots[i * wanga_format::gpu::FORCE_STRIDE + 2];
        let kind = s0[0] as u32;
        match kind {
            0 => {
                // Gravity: s0 = [0, ax, ay, az]
                let accel = Vec3::new(s0[1], s0[2], s0[3]);
                vel += accel * dt;
            }
            1 => {
                // Drag: multiplied by precomputed factor exp(-k*dt).
                vel *= s0[1];
            }
            2 => {
                // Vortex: s0 = [2, axis.xyz], s1 = [strength, radius, center.x, center.y], s2.x = center.z
                let axis = Vec3::new(s0[1], s0[2], s0[3]);
                let strength = s1[0];
                let radius = s1[1];
                let center = Vec3::new(s1[2], s1[3], s2[0]);
                let rel = pos - center;
                let r2 = rel.dot(rel);
                let rr = radius * radius;
                let falloff = 1.0 / (1.0 + r2 / rr);
                let tangent = axis.cross(rel);
                let accel = tangent * (strength * falloff / radius);
                vel += accel * dt;
            }
            3 => {
                // Attractor: s0 = [3, center.xyz], s1 = [radius, strength]
                let center = Vec3::new(s0[1], s0[2], s0[3]);
                let radius = s1[0];
                let strength = s1[1];
                let rel = center - pos;
                let r2 = rel.dot(rel);
                let r = r2.sqrt();
                let falloff = 1.0 / (1.0 + r2 / (radius * radius));
                let dir = if r > 1.0e-4 { rel / r } else { Vec3::ZERO };
                vel += dir * (strength * falloff) * dt;
            }
            4 => {
                // Curl noise: s0 = [4, strength, frequency, speed]
                let strength = s0[1];
                let freq = s0[2];
                let speed = s0[3];
                let sp = pos * freq + Vec3::new(13.1, 7.7, time * speed);
                let c = curl_noise(sp);
                vel += c * (strength * dt);
            }
            5 => {
                // ColliderPlane: s0 = [5, y, bounce, friction]
                let py = s0[1];
                let bounce = s0[2];
                let fric = 1.0 - s0[3];
                if pos.y + vel.y * dt < py && vel.y < 0.0 {
                    vel.y = -vel.y * bounce;
                    vel.x *= fric;
                    vel.z *= fric;
                }
            }
            6 => {
                // ColliderSphere: s0 = [6, cx, cy, cz], s1 = [radius, bounce, friction, 0]
                let center = Vec3::new(s0[1], s0[2], s0[3]);
                let radius = s1[0];
                let bounce = s1[1];
                let fric = 1.0 - s1[2];
                let next_rel = (pos + vel * dt) - center;
                let dist = next_rel.length();
                if dist < radius && dist > 1.0e-4 {
                    let n = next_rel / dist;
                    let vn = vel.dot(n);
                    if vn < 0.0 {
                        let vt = vel - n * vn;
                        vel = vt * fric - n * (vn * bounce);
                    }
                }
            }
            7 => {
                // SwirlField: s0 = [7, ax, ay, az], s1 = [spin, pull, lift, radius], s2 = [cx, cy, cz, 0]
                let axis = Vec3::new(s0[1], s0[2], s0[3]);
                let spin = s1[0];
                let pull = s1[1];
                let lift = s1[2];
                let radius = s1[3];
                let center = Vec3::new(s2[0], s2[1], s2[2]);
                let rel = pos - center;
                let axial = rel.dot(axis);
                let radial_v = rel - axis * axial;
                let r = radial_v.length();
                let r_dir = if r > 1.0e-4 { radial_v / r } else { Vec3::X };
                let tang = axis.cross(r_dir);
                let falloff = 1.0 / (1.0 + (r * r) / (radius * radius).max(0.01));
                let ring_pull = (radius - r) * pull;
                vel += (tang * (spin * falloff) + r_dir * ring_pull + axis * (lift * falloff - axial * pull * 0.35)) * dt;
            }
            _ => {}
        }
    }
    pos += vel * dt;
    p.pos = pos.to_array();
    p.vel = vel.to_array();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unit_dir_fallback_and_length() {
        assert_eq!(unit_dir([0.5, 0.5, 0.5]), Vec3::X);
        let d = unit_dir([1.0, 0.0, 0.5]);
        assert!((d.length() - 1.0).abs() < 1e-6);
    }
}
