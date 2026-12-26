//! Emitter hierarchy transforms.
//!
//! Matrices are column-major `[f32; 16]` (the same layout as WGSL/glam `to_cols_array`).
//! Each emitter's local matrix is `T(origin) * R(rotation_quat) * S(scale)` and its world
//! matrix is its parent emitter's world matrix times the local matrix. The runtime and
//! renderer transform simulated particles around the emitter origin with
//! `parent_world * T(origin) * R * S * T(-origin)`, so an identity hierarchy is a no-op.

use crate::{EffectDoc, EmitterNode, Node};

pub type Mat4 = [f32; 16];

pub fn identity() -> Mat4 {
    [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
}

pub fn mul(a: &Mat4, b: &Mat4) -> Mat4 {
    let mut out = [0.0f32; 16];
    for col in 0..4 {
        for row in 0..4 {
            let mut sum = 0.0;
            for k in 0..4 {
                sum += a[k * 4 + row] * b[col * 4 + k];
            }
            out[col * 4 + row] = sum;
        }
    }
    out
}

pub fn translation(t: [f32; 3]) -> Mat4 {
    let mut m = identity();
    m[12] = t[0];
    m[13] = t[1];
    m[14] = t[2];
    m
}

fn normalize_quat(q: [f32; 4]) -> [f32; 4] {
    let len = (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]).sqrt();
    if len > 1e-8 {
        [q[0] / len, q[1] / len, q[2] / len, q[3] / len]
    } else {
        [0.0, 0.0, 0.0, 1.0]
    }
}

/// Local `T(origin) * R(quat) * S(scale)` matrix.
pub fn local_matrix(origin: [f32; 3], quat: [f32; 4], scale: [f32; 3]) -> Mat4 {
    let [x, y, z, w] = normalize_quat(quat);
    let (xx, yy, zz) = (x * x, y * y, z * z);
    let (xy, xz, yz) = (x * y, x * z, y * z);
    let (wx, wy, wz) = (w * x, w * y, w * z);
    let r = [
        [1.0 - 2.0 * (yy + zz), 2.0 * (xy - wz), 2.0 * (xz + wy)],
        [2.0 * (xy + wz), 1.0 - 2.0 * (xx + zz), 2.0 * (yz - wx)],
        [2.0 * (xz - wy), 2.0 * (yz + wx), 1.0 - 2.0 * (xx + yy)],
    ];
    [
        r[0][0] * scale[0], r[1][0] * scale[0], r[2][0] * scale[0], 0.0,
        r[0][1] * scale[1], r[1][1] * scale[1], r[2][1] * scale[1], 0.0,
        r[0][2] * scale[2], r[1][2] * scale[2], r[2][2] * scale[2], 0.0,
        origin[0], origin[1], origin[2], 1.0,
    ]
}

pub fn transform_point(m: &Mat4, p: [f32; 3]) -> [f32; 3] {
    [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ]
}

pub fn transform_vector(m: &Mat4, v: [f32; 3]) -> [f32; 3] {
    [
        m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
        m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
        m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
    ]
}

/// Largest basis-column length of the upper 3x3. Used to scale particle sizes and strip
/// widths when an emitter or parent has a non-unit scale.
pub fn max_scale(m: &Mat4) -> f32 {
    let col = |i: usize| (m[i * 4] * m[i * 4] + m[i * 4 + 1] * m[i * 4 + 1] + m[i * 4 + 2] * m[i * 4 + 2]).sqrt();
    col(0).max(col(1)).max(col(2))
}

fn world_of_id(doc: &EffectDoc, id: &str, depth: usize) -> Mat4 {
    if depth > doc.nodes.len() {
        return identity();
    }
    let Some(em) = doc.emitter(id) else { return identity() };
    let local = local_matrix(em.origin, em.rotation_quat, em.scale);
    match em.parent.as_deref() {
        Some(parent) => mul(&world_of_id(doc, parent, depth + 1), &local),
        None => local,
    }
}

fn parent_world(doc: &EffectDoc, em: &EmitterNode) -> Mat4 {
    em.parent
        .as_deref()
        .map(|parent| world_of_id(doc, parent, 0))
        .unwrap_or_else(identity)
}

/// Standard world matrix `parent_world * T(origin) * R(quat) * S(scale)` for one emitter.
pub fn emitter_world_matrix(doc: &EffectDoc, em: &EmitterNode) -> Mat4 {
    mul(&parent_world(doc, em), &local_matrix(em.origin, em.rotation_quat, em.scale))
}

/// Matrix that turns a simulated particle position in effect space into world space:
/// `parent_world * T(origin) * R(quat) * S(scale) * T(-origin)`. Identity when no parent,
/// rotation and scale are present.
pub fn emitter_render_matrix(doc: &EffectDoc, em: &EmitterNode) -> Mat4 {
    mul(
        &parent_world(doc, em),
        &mul(
            &local_matrix(em.origin, em.rotation_quat, em.scale),
            &translation([-em.origin[0], -em.origin[1], -em.origin[2]]),
        ),
    )
}

/// World matrices for every emitter node, indexed like `doc.nodes` (`None` for non-emitters).
pub fn emitter_world_matrices(doc: &EffectDoc) -> Vec<Option<Mat4>> {
    doc.nodes
        .iter()
        .map(|node| {
            let Node::Emitter(em) = node;
            Some(emitter_world_matrix(doc, em))
        })
        .collect()
}

/// World matrix for the emitter at `doc.nodes[node_index]`, falling back to identity.
pub fn world_matrix_at(doc: &EffectDoc, node_index: usize) -> Mat4 {
    doc.nodes
        .get(node_index)
        .and_then(|n| n.as_emitter())
        .map(|em| emitter_world_matrix(doc, em))
        .unwrap_or_else(identity)
}

/// Render (effect-space to world-space) matrix for the emitter at `doc.nodes[node_index]`.
pub fn render_matrix_at(doc: &EffectDoc, node_index: usize) -> Mat4 {
    doc.nodes
        .get(node_index)
        .and_then(|n| n.as_emitter())
        .map(|em| emitter_render_matrix(doc, em))
        .unwrap_or_else(identity)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn approx(a: [f32; 3], b: [f32; 3]) -> bool {
        (a[0] - b[0]).abs() < 1e-4 && (a[1] - b[1]).abs() < 1e-4 && (a[2] - b[2]).abs() < 1e-4
    }

    #[test]
    fn identity_transform_is_a_no_op() {
        let id = identity();
        let p = [1.5, -2.0, 0.75];
        assert_eq!(transform_point(&id, p), p);
        assert_eq!(transform_vector(&id, p), p);
        assert_eq!(max_scale(&id), 1.0);
    }

    #[test]
    fn quaternion_rotation_and_scale_compose_around_origin() {
        let q = (90.0f32.to_radians() * 0.5).sin_cos();
        let s = q.0;
        let c = q.1;
        // 90 degrees around Y: +X maps to -Z.
        let local = local_matrix([2.0, 0.0, 0.0], [0.0, s, 0.0, c], [2.0, 1.0, 1.0]);
        let p = transform_point(&local, [1.0, 0.0, 0.0]);
        assert!(approx(p, [2.0, 0.0, -2.0]), "{p:?}");
        let v = transform_vector(&local, [1.0, 1.0, 0.0]);
        assert!(approx(v, [0.0, 1.0, -2.0]), "{v:?}");
        assert!((max_scale(&local) - 2.0).abs() < 1e-5);
    }

    #[test]
    fn parent_hierarchy_and_pivot_matrix_compose() {
        let doc = crate::EffectDoc::from_json(
            r#"{
              "schema_version": 1, "id": "t", "name": "T", "duration_sec": 1, "fps": 60,
              "seed": 1, "bounds_m": {"min": [-1,-1,-1], "max": [1,1,1]},
              "nodes": [
                {"kind":"emitter","id":"parent","name":"Parent","capacity":8,
                 "origin":[10,0,0],"rotation_quat":[0,0.70710677,0,0.70710677],"scale":[2,2,2],
                 "spawn":{"rate":1,"duration_sec":1,"shape":{"kind":"point"},"lifetime":{"min":1,"max":1},"size":{"min":1,"max":1}},
                 "renderer":{"kind":"sprite"}},
                {"kind":"emitter","id":"child","name":"Child","capacity":8,"parent":"parent",
                 "origin":[1,0,0],"rotation_quat":[0,0,0,1],"scale":[1,1,1],
                 "spawn":{"rate":1,"duration_sec":1,"shape":{"kind":"point"},"lifetime":{"min":1,"max":1},"size":{"min":1,"max":1}},
                 "renderer":{"kind":"sprite"}}
              ]
            }"#,
        )
        .expect("valid test doc");
        let parent = doc.emitter("parent").unwrap();
        let child = doc.emitter("child").unwrap();
        let child_world = emitter_world_matrix(&doc, child);
        // The parent maps child-local [1,0,0] through T(10,0,0) * Ry90 * S(2) to [10,0,-2].
        let world_origin = transform_point(&child_world, [0.0, 0.0, 0.0]);
        assert!(approx(world_origin, [10.0, 0.0, -2.0]), "{world_origin:?}");
        assert!(approx(transform_point(&child_world, [1.0, 0.0, 0.0]), [10.0, 0.0, -4.0]));
        // The render matrix keeps the child's simulated origin fixed in world space.
        let render = emitter_render_matrix(&doc, child);
        assert!(approx(transform_point(&render, [1.0, 0.0, 0.0]), [10.0, 0.0, -2.0]));
        // A point one unit along child +X rotates through the parent Ry90 * S(2).
        assert!(approx(transform_point(&render, [2.0, 0.0, 0.0]), [10.0, 0.0, -4.0]));
        let parent_world = emitter_world_matrix(&doc, parent);
        assert!(approx(transform_point(&parent_world, [0.0, 0.0, 0.0]), [10.0, 0.0, 0.0]));
    }
}
