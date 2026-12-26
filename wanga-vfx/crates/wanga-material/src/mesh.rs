//! Procedural 3D preview & VFX meshes: Caldera calibration ball (grooved sphere + 5 geodesic
//! dimples + turned foot), faceted crystal cluster, sculpted torus knot, relief plate, beveled
//! metallic block, orbital ring, and organic tentacle tendril.

use bytemuck::{Pod, Zeroable};
use glam::{Vec2, Vec3};
use serde::{Deserialize, Serialize};
use std::f32::consts::{PI, TAU};

#[repr(C)]
#[derive(Debug, Clone, Copy, Pod, Zeroable)]
pub struct MaterialVertex {
    pub pos: [f32; 3],
    pub normal: [f32; 3],
    /// Tangent xyz + bitangent handedness sign w (+1 or -1).
    pub tangent: [f32; 4],
    pub uv: [f32; 2],
}

#[derive(Debug, Clone)]
pub struct MeshData {
    pub vertices: Vec<MaterialVertex>,
    pub indices: Vec<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PreviewMesh {
    #[default]
    CalibrationBall,
    CrystalCluster,
    TorusKnot,
    ReliefPlate,
}

impl PreviewMesh {
    pub const ALL: [PreviewMesh; 4] = [
        PreviewMesh::CalibrationBall,
        PreviewMesh::CrystalCluster,
        PreviewMesh::TorusKnot,
        PreviewMesh::ReliefPlate,
    ];

    pub fn label(self) -> &'static str {
        match self {
            PreviewMesh::CalibrationBall => "Caldera Ball",
            PreviewMesh::CrystalCluster => "Crystal Geode",
            PreviewMesh::TorusKnot => "Torus Knot",
            PreviewMesh::ReliefPlate => "Relief Plate",
        }
    }
}

pub fn build_preview_mesh(kind: PreviewMesh) -> MeshData {
    match kind {
        PreviewMesh::CalibrationBall => build_calibration_ball(false),
        PreviewMesh::CrystalCluster => build_crystal_cluster(),
        PreviewMesh::TorusKnot => build_torus_knot(192, 40),
        PreviewMesh::ReliefPlate => build_relief_plate(96),
    }
}

/// Compute averaged vertex normals (when `recompute_normals`) and MikkTSpace-style smooth
/// tangents with handedness sign so normal maps shade cleanly across curved meshes.
pub fn finalize_mesh(mut positions: Vec<Vec3>, mut normals: Vec<Vec3>, uvs: Vec<Vec2>, indices: Vec<u32>, recompute_normals: bool) -> MeshData {
    let n = positions.len();
    if recompute_normals || normals.len() != n {
        normals = vec![Vec3::ZERO; n];
        for tri in indices.chunks_exact(3) {
            let (i0, i1, i2) = (tri[0] as usize, tri[1] as usize, tri[2] as usize);
            let fnrm = (positions[i1] - positions[i0]).cross(positions[i2] - positions[i0]);
            normals[i0] += fnrm;
            normals[i1] += fnrm;
            normals[i2] += fnrm;
        }
        for nrm in &mut normals {
            let l = nrm.length();
            *nrm = if l > 1e-8 { *nrm / l } else { Vec3::Y };
        }
    }
    let mut tan1 = vec![Vec3::ZERO; n];
    let mut tan2 = vec![Vec3::ZERO; n];
    for tri in indices.chunks_exact(3) {
        let (i0, i1, i2) = (tri[0] as usize, tri[1] as usize, tri[2] as usize);
        let p0 = positions[i0];
        let p1 = positions[i1];
        let p2 = positions[i2];
        let w0 = uvs[i0];
        let w1 = uvs[i1];
        let w2 = uvs[i2];
        let e1 = p1 - p0;
        let e2 = p2 - p0;
        let d1 = w1 - w0;
        let d2 = w2 - w0;
        let det = d1.x * d2.y - d2.x * d1.y;
        if det.abs() > 1e-10 {
            let r = 1.0 / det;
            let sdir = (e1 * d2.y - e2 * d1.y) * r;
            let tdir = (e2 * d1.x - e1 * d2.x) * r;
            tan1[i0] += sdir;
            tan1[i1] += sdir;
            tan1[i2] += sdir;
            tan2[i0] += tdir;
            tan2[i1] += tdir;
            tan2[i2] += tdir;
        }
    }
    let vertices = (0..n)
        .map(|i| {
            let nrm = normals[i].normalize_or_zero();
            let nrm = if nrm.length_squared() < 1e-6 { Vec3::Y } else { nrm };
            let t = tan1[i];
            let ortho = t - nrm * nrm.dot(t);
            let tangent = if ortho.length_squared() > 1e-8 {
                ortho.normalize()
            } else {
                let up = if nrm.y.abs() < 0.95 { Vec3::Y } else { Vec3::X };
                up.cross(nrm).normalize()
            };
            let w = if nrm.cross(tangent).dot(tan2[i]) < 0.0 { -1.0 } else { 1.0 };
            let p = positions[i];
            let uv = uvs[i];
            MaterialVertex {
                pos: p.to_array(),
                normal: nrm.to_array(),
                tangent: [tangent.x, tangent.y, tangent.z, w],
                uv: uv.to_array(),
            }
        })
        .collect();
    positions.clear();
    MeshData { vertices, indices }
}

/// Faithful Rust port of Caldera's sculpted calibration shader ball (`caldera/scripts/lathe.py`):
/// grooved sphere with two rebated meridians, two witness rings, five geodesic calibration dimples,
/// and a turned pedestal base, rotated into right-handed Y-up studio coordinates centered at origin.
pub fn build_calibration_ball(hi: bool) -> MeshData {
    let mut positions: Vec<Vec3> = Vec::new();
    let mut uvs: Vec<Vec2> = Vec::new();
    let mut indices: Vec<u32> = Vec::new();

    let smooth01 = |t: f32| {
        let c = t.clamp(0.0, 1.0);
        c * c * (3.0 - 2.0 * c)
    };
    let meridian = |a: f32| -> f32 {
        let mut r = 1.0f32;
        for (k, w, h, b) in [
            (0.119f32, 0.037f32, 0.048f32, 0.012f32),
            (0.046, 0.006, 0.012, 0.0055),
            (0.879, 0.023, 0.036, 0.011),
            (0.815, 0.006, 0.010, 0.005),
        ] {
            r -= h * smooth01((w + b - (a - k).abs()) / (b * 2.0));
        }
        r
    };

    // Build latitude sampling biased toward grooves and dimple belt (matching lathe.py).
    let n = if hi { 2usize } else { 1usize };
    let mut lats: Vec<f32> = Vec::new();
    let push_lin = |dst: &mut Vec<f32>, a: f32, b: f32, count: usize| {
        for i in 0..count {
            let t = i as f32 / (count.saturating_sub(1).max(1)) as f32;
            dst.push(((a + (b - a) * t) * 1e5).round() * 1e-5);
        }
    };
    push_lin(&mut lats, -1.36, 1.57069, 96 * n);
    push_lin(&mut lats, 0.029, 0.179, 32 * n);
    push_lin(&mut lats, 0.794, 0.928, 28 * n);
    push_lin(&mut lats, 0.336, 0.601, 30 * n);
    lats.sort_by(|a, b| a.total_cmp(b));
    lats.dedup_by(|a, b| (*a - *b).abs() < 1e-4);

    let dimples: [(f32, f32, f32); 5] = [
        (0.22, 0.47, 0.105),
        (0.451, 0.47, 0.073),
        (0.625, 0.47, 0.051),
        (0.758, 0.47, 0.034),
        (0.861, 0.47, 0.021),
    ];

    // Ball surface
    let segs_ball = 192 * n;
    let base_ball = positions.len() as u32;
    let a_rot = -0.48f32;
    let b_rot = 0.315f32;
    for &lat_val in &lats {
        let mr = meridian(lat_val);
        let r0 = lat_val.cos() * mr;
        let z0 = lat_val.sin() * mr;
        let lat_ang = z0.atan2(r0);
        for j in 0..=segs_ball {
            let t = -PI + TAU * (j as f32 / segs_ball as f32);
            let mut x = r0 * t.sin();
            let mut y = -r0 * t.cos();
            let mut zz = z0;
            for (az, el, radius) in dimples {
                let d = 1.0 - (x * el.cos() * az.sin() - y * az.cos() * el.cos() + zz * el.sin());
                let denom = (1.0 - radius.cos()).max(1e-6);
                let b = (1.0 - d / denom).clamp(0.0, 1.0);
                let rr = 1.0 - radius * 0.5 * (b * b * (2.0 - b));
                x *= rr;
                y *= rr;
                zz *= rr;
            }
            let side = y * b_rot.cos() - zz * b_rot.sin();
            let vertical = y * b_rot.sin() + zz * b_rot.cos();
            let px = x * a_rot.cos() + vertical * a_rot.sin();
            let pz = vertical * a_rot.cos() - x * a_rot.sin();
            // Convert Caldera Z-up (x, side, pz + 1.219) into right-handed Y-up centered at 0:
            // rotateX(-pi/2) -> (px, pz + 1.219 - 0.965, -side)
            positions.push(Vec3::new(px, pz + 1.219 - 0.965, -side));
            let u = if lat_ang > 0.882 { 0.5 + x * 0.485 } else { 0.5 + t / TAU * 3.0 };
            let v = if lat_ang > 0.882 { 0.5 + y * 0.485 } else { 0.5 + lat_ang / TAU * 3.0 };
            uvs.push(Vec2::new(u, v));
        }
    }
    let stride_ball = (segs_ball + 1) as u32;
    for i in 0..(lats.len() - 1) as u32 {
        for j in 0..segs_ball as u32 {
            let a = base_ball + i * stride_ball + j;
            let b = a + 1;
            let c = a + stride_ball + 1;
            let d = a + stride_ball;
            indices.extend_from_slice(&[a, b, c, a, c, d]);
        }
    }

    // Turned pedestal foot profile (from lathe.py)
    let profile: [[f32; 2]; 40] = [
        [0.001, 0.004], [0.748, 0.004], [0.767, 0.007], [0.776, 0.017], [0.776, 0.035],
        [0.782, 0.040], [0.889, 0.040], [0.902, 0.044], [0.913, 0.052], [0.919, 0.064],
        [0.920, 0.077], [0.920, 0.095], [0.916, 0.101], [0.894, 0.106], [0.893, 0.116],
        [0.918, 0.119], [0.921, 0.126], [0.921, 0.173], [0.918, 0.193], [0.910, 0.207],
        [0.890, 0.226], [0.858, 0.247], [0.838, 0.255], [0.811, 0.259], [0.779, 0.259],
        [0.770, 0.249], [0.765, 0.237], [0.750, 0.237], [0.747, 0.250], [0.735, 0.261],
        [0.707, 0.260], [0.560, 0.263], [0.542, 0.268], [0.531, 0.278], [0.525, 0.296],
        [0.503, 0.326], [0.475, 0.342], [0.412, 0.351], [0.250, 0.351], [0.001, 0.351],
    ];
    let mut arc_s = vec![0.0f32; profile.len()];
    for i in 1..profile.len() {
        let dr = profile[i][0] - profile[i - 1][0];
        let dz = profile[i][1] - profile[i - 1][1];
        arc_s[i] = arc_s[i - 1] + (dr * dr + dz * dz).sqrt();
    }

    let segs_base = 128 * n;
    let base_foot = positions.len() as u32;
    for (pi, &[r, z]) in profile.iter().enumerate() {
        let top = z > 0.259 && r <= 0.865;
        let v_lin = 0.52 + 0.6 * (arc_s[pi] - 0.5);
        for j in 0..=segs_base {
            let t = -PI + TAU * (j as f32 / segs_base as f32);
            let x = r * t.sin();
            let y = -r * t.cos();
            positions.push(Vec3::new(x, z - 0.965, -y));
            let u = if top { 0.5 + 0.525 * x } else { 0.5 + t / TAU * 3.0 };
            let v = if top { 0.5 + 0.525 * y } else { v_lin };
            uvs.push(Vec2::new(u, v));
        }
    }
    let stride_base = (segs_base + 1) as u32;
    for i in 0..(profile.len() - 1) as u32 {
        for j in 0..segs_base as u32 {
            let a = base_foot + i * stride_base + j;
            let b = a + 1;
            let c = a + stride_base + 1;
            let d = a + stride_base;
            indices.extend_from_slice(&[a, b, c, a, c, d]);
        }
    }

    // Ensure outward-facing normals and weld seam normals along t = ±PI so there is zero lighting crease.
    let mut mesh = finalize_mesh(positions, Vec::new(), uvs, indices, true);
    // Weld seam normals across first/last column of each latitude ring for ball and base.
    let weld_ring = |verts: &mut [MaterialVertex], start: usize, rows: usize, cols: usize| {
        let stride = cols + 1;
        for r in 0..rows {
            let a = start + r * stride;
            let b = a + cols;
            let avg = (Vec3::from_array(verts[a].normal) + Vec3::from_array(verts[b].normal)).normalize_or_zero();
            if avg.length_squared() > 0.5 {
                verts[a].normal = avg.to_array();
                verts[b].normal = avg.to_array();
            }
        }
    };
    weld_ring(&mut mesh.vertices, base_ball as usize, lats.len(), segs_ball);
    weld_ring(&mut mesh.vertices, base_foot as usize, profile.len(), segs_base);
    mesh
}

/// Faceted multi-spire hexagonal crystal cluster protruding from a faceted geode core.
pub fn build_crystal_cluster() -> MeshData {
    let mut positions = Vec::new();
    let mut uvs = Vec::new();
    let mut indices = Vec::new();

    let spires: [(Vec3, Vec3, f32, f32); 11] = [
        (Vec3::new(0.0, -0.55, 0.0), Vec3::new(0.04, 1.0, 0.02), 0.36, 1.75),
        (Vec3::new(0.38, -0.52, 0.16), Vec3::new(0.46, 0.86, 0.22), 0.27, 1.38),
        (Vec3::new(-0.36, -0.54, 0.22), Vec3::new(-0.48, 0.82, 0.30), 0.26, 1.32),
        (Vec3::new(0.14, -0.52, -0.38), Vec3::new(0.22, 0.84, -0.49), 0.25, 1.28),
        (Vec3::new(-0.28, -0.56, -0.32), Vec3::new(-0.40, 0.78, -0.46), 0.24, 1.18),
        (Vec3::new(0.56, -0.56, -0.18), Vec3::new(0.72, 0.62, -0.24), 0.20, 1.02),
        (Vec3::new(-0.56, -0.58, -0.04), Vec3::new(-0.74, 0.60, -0.06), 0.20, 0.98),
        (Vec3::new(0.04, -0.58, 0.54), Vec3::new(0.08, 0.62, 0.74), 0.21, 1.04),
        (Vec3::new(0.42, -0.58, 0.44), Vec3::new(0.62, 0.52, 0.58), 0.17, 0.86),
        (Vec3::new(-0.40, -0.60, 0.44), Vec3::new(-0.62, 0.50, 0.58), 0.16, 0.82),
        (Vec3::new(-0.08, -0.56, -0.56), Vec3::new(-0.14, 0.56, -0.78), 0.18, 0.90),
    ];

    for (si, (base_p, dir_raw, radius, height)) in spires.iter().enumerate() {
        let up = dir_raw.normalize();
        let ref_v = if up.y.abs() < 0.95 { Vec3::Y } else { Vec3::X };
        let right = up.cross(ref_v).normalize();
        let fwd = right.cross(up).normalize();
        let sides = 6usize;
        let shaft_h = height * 0.70;
        let phase = si as f32 * 0.53;
        // Separate crisp flat-faceted faces so crystal edges catch razor specular highlights!
        let ring_pt = |k: usize, h: f32, r: f32| -> Vec3 {
            let a = phase + (k as f32 / sides as f32) * TAU;
            let asym = 1.0 + 0.12 * (a * 2.0 + si as f32).sin();
            *base_p + up * h + (right * a.cos() + fwd * a.sin()) * (r * asym)
        };
        let tip = *base_p + up * *height;
        for k in 0..sides {
            let k1 = (k + 1) % sides;
            let p0 = ring_pt(k, 0.0, *radius * 1.08);
            let p1 = ring_pt(k1, 0.0, *radius * 1.08);
            let p2 = ring_pt(k1, shaft_h, *radius * 0.90);
            let p3 = ring_pt(k, shaft_h, *radius * 0.90);
            let u0 = k as f32 / sides as f32;
            let u1 = (k + 1) as f32 / sides as f32;
            let b = positions.len() as u32;
            positions.extend_from_slice(&[p0, p1, p2, p3]);
            uvs.extend_from_slice(&[Vec2::new(u0, 0.0), Vec2::new(u1, 0.0), Vec2::new(u1, 0.7), Vec2::new(u0, 0.7)]);
            // Outward-facing winding (the material mesh pipeline uses cull_mode: None and
            // finalize_mesh derives vertex normals from the triangle winding).
            indices.extend_from_slice(&[b, b + 2, b + 1, b, b + 3, b + 2]);

            // Pyramid cap facet
            let c = positions.len() as u32;
            positions.extend_from_slice(&[p3, p2, tip]);
            uvs.extend_from_slice(&[Vec2::new(u0, 0.7), Vec2::new(u1, 0.7), Vec2::new((u0 + u1) * 0.5, 1.0)]);
            indices.extend_from_slice(&[c, c + 2, c + 1]);
        }
    }

    finalize_mesh(positions, Vec::new(), uvs, indices, true)
}

/// Sculpted (2, 3) trefoil torus knot for showcasing reflections, anisotropy, SSS & contour waves.
pub fn build_torus_knot(u_segs: usize, v_segs: usize) -> MeshData {
    let mut positions = Vec::new();
    let mut uvs = Vec::new();
    let mut indices = Vec::new();
    let p = 2.0f32;
    let q = 3.0f32;
    let tube_r = 0.25f32;
    let scale = 0.42f32;

    let spine = |t: f32| -> Vec3 {
        let ct = (q * t).cos();
        let st = (q * t).sin();
        let r = 2.0 + ct;
        Vec3::new(r * (p * t).cos(), st * 1.35, r * (p * t).sin()) * scale
    };

    for i in 0..=u_segs {
        let u = i as f32 / u_segs as f32;
        let t = u * TAU;
        let c = spine(t);
        let tang = (spine(t + 1e-3) - spine(t - 1e-3)).normalize();
        let ref_up = if tang.y.abs() < 0.92 { Vec3::Y } else { Vec3::X };
        let b = tang.cross(ref_up).normalize();
        let n = b.cross(tang).normalize();
        for j in 0..=v_segs {
            let v = j as f32 / v_segs as f32;
            let phi = v * TAU;
            let radial = n * phi.cos() + b * phi.sin();
            positions.push(c + radial * tube_r);
            uvs.push(Vec2::new(u * 4.0, v * 1.5));
        }
    }
    let stride = (v_segs + 1) as u32;
    for i in 0..u_segs as u32 {
        for j in 0..v_segs as u32 {
            let a = i * stride + j;
            let b = a + 1;
            let c = a + stride + 1;
            let d = a + stride;
            // Outward-facing winding so recomputed vertex normals point away from the tube spine.
            indices.extend_from_slice(&[a, c, d, a, b, c]);
        }
    }
    finalize_mesh(positions, Vec::new(), uvs, indices, true)
}

/// Subdivided beveled relief plate for height displacement and tiling inspection.
pub fn build_relief_plate(res: usize) -> MeshData {
    let mut positions = Vec::new();
    let mut uvs = Vec::new();
    let mut indices = Vec::new();
    let half = 1.05f32;
    for iy in 0..=res {
        let v = iy as f32 / res as f32;
        for ix in 0..=res {
            let u = ix as f32 / res as f32;
            let x = (u * 2.0 - 1.0) * half;
            let z = (v * 2.0 - 1.0) * half;
            let edge = ((1.0 - (u * 2.0 - 1.0).abs()).min(1.0 - (v * 2.0 - 1.0).abs()) * 14.0).clamp(0.0, 1.0);
            let bevel = -0.06 * (1.0 - edge * edge);
            positions.push(Vec3::new(x, bevel, z));
            uvs.push(Vec2::new(u * 2.0, v * 2.0));
        }
    }
    let stride = (res + 1) as u32;
    for iy in 0..res as u32 {
        for ix in 0..res as u32 {
            let a = iy * stride + ix;
            let b = a + 1;
            let c = a + stride + 1;
            let d = a + stride;
            indices.extend_from_slice(&[a, d, c, a, c, b]);
        }
    }
    finalize_mesh(positions, Vec::new(), uvs, indices, true)
}

/// Smooth UV sphere for 3D VFX `MeshKind::Orb` and sculpted monolith effects.
pub fn build_uv_sphere(stacks: usize, slices: usize, radius: f32) -> MeshData {
    let mut positions = Vec::new();
    let mut normals = Vec::new();
    let mut uvs = Vec::new();
    let mut indices = Vec::new();
    for i in 0..=stacks {
        let v = i as f32 / stacks as f32;
        let phi = (v - 0.5) * PI;
        let (sp, cp) = (phi.sin(), phi.cos());
        for j in 0..=slices {
            let u = j as f32 / slices as f32;
            let theta = u * TAU;
            let n = Vec3::new(cp * theta.cos(), sp, cp * theta.sin());
            positions.push(n * radius);
            normals.push(n);
            uvs.push(Vec2::new(u * 2.0, v * 2.0));
        }
    }
    let stride = (slices + 1) as u32;
    for i in 0..stacks as u32 {
        for j in 0..slices as u32 {
            let a = i * stride + j;
            let b = a + 1;
            let c = a + stride + 1;
            let d = a + stride;
            // Outward-facing winding matching the explicit radial vertex normals.
            indices.extend_from_slice(&[a, c, b, a, d, c]);
        }
    }
    finalize_mesh(positions, normals, uvs, indices, false)
}

/// Chamfered metallic slab/block for 3D VFX `MeshKind::Block` (e.g. iridescent metallic helix).
pub fn build_beveled_block(hx: f32, hy: f32, hz: f32) -> MeshData {
    let mut positions = Vec::new();
    let mut uvs = Vec::new();
    let mut indices = Vec::new();
    let faces: [(Vec3, Vec3, Vec3, f32, f32, f32); 6] = [
        (Vec3::X, Vec3::Y, Vec3::Z, hx, hy, hz),
        (-Vec3::X, Vec3::Y, -Vec3::Z, hx, hy, hz),
        (Vec3::Y, Vec3::Z, Vec3::X, hy, hz, hx),
        (-Vec3::Y, -Vec3::Z, Vec3::X, hy, hz, hx),
        (Vec3::Z, Vec3::Y, -Vec3::X, hz, hy, hx),
        (-Vec3::Z, Vec3::Y, Vec3::X, hz, hy, hx),
    ];
    for (n, u_ax, v_ax, dn, du, dv) in faces {
        let b = positions.len() as u32;
        let c = n * dn;
        positions.extend_from_slice(&[
            c - u_ax * du - v_ax * dv,
            c + u_ax * du - v_ax * dv,
            c + u_ax * du + v_ax * dv,
            c - u_ax * du + v_ax * dv,
        ]);
        uvs.extend_from_slice(&[Vec2::new(0.0, 0.0), Vec2::new(1.0, 0.0), Vec2::new(1.0, 1.0), Vec2::new(0.0, 1.0)]);
        indices.extend_from_slice(&[b, b + 1, b + 2, b, b + 2, b + 3]);
    }
    finalize_mesh(positions, Vec::new(), uvs, indices, true)
}

/// Crisp 3D torus ring for orbital cages & energy rings (`MeshKind::Ring` / `MeshKind::Torus`).
pub fn build_torus_ring(major_segs: usize, minor_segs: usize, r_major: f32, r_minor: f32) -> MeshData {
    let mut positions = Vec::new();
    let mut normals = Vec::new();
    let mut uvs = Vec::new();
    let mut indices = Vec::new();
    for i in 0..=major_segs {
        let u = i as f32 / major_segs as f32;
        let a = u * TAU;
        let ca = a.cos();
        let sa = a.sin();
        for j in 0..=minor_segs {
            let v = j as f32 / minor_segs as f32;
            let b = v * TAU;
            let cb = b.cos();
            let sb = b.sin();
            let rr = r_major + cb * r_minor;
            positions.push(Vec3::new(ca * rr, sb * r_minor, sa * rr));
            normals.push(Vec3::new(ca * cb, sb, sa * cb).normalize());
            uvs.push(Vec2::new(u * 6.0, v));
        }
    }
    let stride = (minor_segs + 1) as u32;
    for i in 0..major_segs as u32 {
        for j in 0..minor_segs as u32 {
            let a = i * stride + j;
            let b = a + 1;
            let c = a + stride + 1;
            let d = a + stride;
            indices.extend_from_slice(&[a, b, c, a, c, d]);
        }
    }
    finalize_mesh(positions, normals, uvs, indices, false)
}

/// Sculpted undulating organic tentacle tendril with chitin ridges (`MeshKind::Tentacle`).
pub fn build_tentacle_mesh(segs: usize, radial: usize) -> MeshData {
    let mut positions = Vec::new();
    let mut uvs = Vec::new();
    let mut indices = Vec::new();
    let spine = |t: f32| -> Vec3 {
        let curl = t * PI * 1.8;
        Vec3::new(
            (curl).sin() * 0.35 * t,
            (t - 0.5) * 2.0,
            (curl * 0.7).cos() * 0.28 * t,
        )
    };
    for i in 0..=segs {
        let t = i as f32 / segs as f32;
        let c = spine(t);
        let tang = (spine((t + 0.01).min(1.0)) - spine((t - 0.01).max(0.0))).normalize_or_zero();
        let tang = if tang.length_squared() < 1e-6 { Vec3::Y } else { tang };
        let up = if tang.x.abs() < 0.9 { Vec3::X } else { Vec3::Z };
        let b = tang.cross(up).normalize();
        let n = b.cross(tang).normalize();
        let ridge = 1.0 + 0.14 * (t * 28.0).sin();
        let r = (0.22 * (1.0 - t * 0.88).powf(0.75) + 0.012) * ridge;
        for j in 0..=radial {
            let v = j as f32 / radial as f32;
            let phi = v * TAU;
            let dir = n * phi.cos() + b * phi.sin();
            positions.push(c + dir * r);
            uvs.push(Vec2::new(v * 2.0, t * 4.0));
        }
    }
    let stride = (radial + 1) as u32;
    for i in 0..segs as u32 {
        for j in 0..radial as u32 {
            let a = i * stride + j;
            let b = a + 1;
            let c = a + stride + 1;
            let d = a + stride;
            indices.extend_from_slice(&[a, b, c, a, c, d]);
        }
    }
    finalize_mesh(positions, Vec::new(), uvs, indices, true)
}

/// Sculpted crystalline shard spire for single-instance VFX debris (`MeshKind::Crystal`).
pub fn build_single_crystal_shard() -> MeshData {
    let mut positions = Vec::new();
    let mut uvs = Vec::new();
    let mut indices = Vec::new();
    let sides = 5usize;
    let tip_top = Vec3::new(0.0, 1.0, 0.0);
    let tip_bot = Vec3::new(0.0, -0.75, 0.0);
    let ring = |k: usize, y: f32, r: f32| -> Vec3 {
        let a = k as f32 / sides as f32 * TAU;
        let asym = 1.0 + 0.16 * (a * 2.0).cos();
        Vec3::new(a.cos() * r * asym, y, a.sin() * r * asym)
    };
    for k in 0..sides {
        let k1 = (k + 1) % sides;
        let p0 = ring(k, -0.15, 0.42);
        let p1 = ring(k1, -0.15, 0.42);
        let p2 = ring(k1, 0.35, 0.36);
        let p3 = ring(k, 0.35, 0.36);
        let u0 = k as f32 / sides as f32;
        let u1 = (k + 1) as f32 / sides as f32;
        let b = positions.len() as u32;
        positions.extend_from_slice(&[p0, p1, p2, p3]);
        uvs.extend_from_slice(&[Vec2::new(u0, 0.3), Vec2::new(u1, 0.3), Vec2::new(u1, 0.7), Vec2::new(u0, 0.7)]);
        // Outward-facing winding (side, top cap, bottom cap) so derived normals point out.
        indices.extend_from_slice(&[b, b + 2, b + 1, b, b + 3, b + 2]);

        let t = positions.len() as u32;
        positions.extend_from_slice(&[p3, p2, tip_top]);
        uvs.extend_from_slice(&[Vec2::new(u0, 0.7), Vec2::new(u1, 0.7), Vec2::new((u0 + u1) * 0.5, 1.0)]);
        indices.extend_from_slice(&[t, t + 2, t + 1]);

        let bt = positions.len() as u32;
        positions.extend_from_slice(&[p1, p0, tip_bot]);
        uvs.extend_from_slice(&[Vec2::new(u1, 0.3), Vec2::new(u0, 0.3), Vec2::new((u0 + u1) * 0.5, 0.0)]);
        indices.extend_from_slice(&[bt, bt + 2, bt + 1]);
    }
    finalize_mesh(positions, Vec::new(), uvs, indices, true)
}
