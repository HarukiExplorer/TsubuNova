//! Strict validator for `.wfx.json` v1 documents.

use crate::gpu::{MAX_CURVE_KEYS, MAX_FORCES, MAX_GRADIENT_STOPS};
use crate::*;
use std::collections::{BTreeMap, BTreeSet};
use wanga_core::SCHEMA_VERSION;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidationError {
    pub path: String,
    pub message: String,
}

impl std::fmt::Display for ValidationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.path, self.message)
    }
}

impl std::error::Error for ValidationError {}

fn err(errors: &mut Vec<ValidationError>, path: impl Into<String>, message: impl Into<String>) {
    errors.push(ValidationError { path: path.into(), message: message.into() });
}

fn finite3(v: [f32; 3]) -> bool {
    v.iter().all(|x| x.is_finite())
}
fn finite4(v: [f32; 4]) -> bool {
    v.iter().all(|x| x.is_finite())
}
fn valid_ident(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.chars().next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// Asset aliases become file names under `textures/<alias>.png`, so they must be one
/// safe path component. Path separators, dots and whitespace are rejected.
fn valid_asset_alias(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.chars().next().is_some_and(|c| c.is_ascii_alphanumeric() || c == '_')
        && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn check_known_fields(obj: &serde_json::Value, allowed: &[&str], path: &str) -> std::result::Result<(), ValidationError> {
    if let Some(map) = obj.as_object() {
        for key in map.keys() {
            if !allowed.contains(&key.as_str()) {
                return Err(ValidationError {
                    path: format!("{path}.{key}"),
                    message: "unknown field".into(),
                });
            }
        }
    }
    Ok(())
}

fn check_tagged_fields(
    value: &serde_json::Value,
    variants: &[(&str, &[&str])],
    path: &str,
) -> std::result::Result<(), ValidationError> {
    let Some(kind) = value.get("kind").and_then(serde_json::Value::as_str) else {
        return Ok(());
    };
    let Some((_, allowed)) = variants.iter().find(|(name, _)| *name == kind) else {
        return Ok(());
    };
    check_known_fields(value, allowed, path)
}

/// Reject unknown fields inside internally tagged nested enums. Serde ignores
/// `deny_unknown_fields` for internally tagged enums, so the JSON is checked before parsing.
/// Unknown enum tags are left to serde, which reports them as parse errors.
pub fn reject_unknown_nested_fields(text: &str) -> std::result::Result<(), ValidationError> {
    let Ok(root) = serde_json::from_str::<serde_json::Value>(text) else {
        return Ok(());
    };
    let Some(nodes) = root.get("nodes").and_then(serde_json::Value::as_array) else {
        return Ok(());
    };
    const SHAPES: &[(&str, &[&str])] = &[
        ("point", &["kind"]),
        ("sphere", &["kind", "radius"]),
        ("sphere_shell", &["kind", "radius"]),
        ("box", &["kind", "half_extents"]),
        ("ring", &["kind", "radius", "thickness", "axis"]),
        ("cylinder", &["kind", "radius", "height", "axis"]),
        ("cone", &["kind", "radius", "height", "angle", "axis"]),
        ("torus", &["kind", "major_radius", "minor_radius", "axis"]),
        ("helix", &["kind", "radius", "height", "turns", "thickness", "axis"]),
    ];
    const VELOCITIES: &[(&str, &[&str])] = &[
        ("radial", &["kind", "speed"]),
        ("directional", &["kind", "direction", "speed", "spread", "jitter"]),
        ("orbit", &["kind", "axis", "speed", "radial_speed"]),
        ("random", &["kind", "speed"]),
    ];
    const FORCES: &[(&str, &[&str])] = &[
        ("gravity", &["kind", "accel"]),
        ("drag", &["kind", "per_sec"]),
        ("vortex", &["kind", "axis", "center", "strength", "radius"]),
        ("attractor", &["kind", "center", "strength", "radius"]),
        ("curl_noise", &["kind", "strength", "frequency", "speed"]),
        ("collider_plane", &["kind", "y", "bounce", "friction"]),
        ("collider_sphere", &["kind", "center", "radius", "bounce", "friction"]),
        ("swirl_field", &["kind", "axis", "center", "spin", "pull", "lift", "radius"]),
    ];
    for (i, node) in nodes.iter().enumerate() {
        let Some(spawn) = node.get("spawn") else { continue };
        if let Some(shape) = spawn.get("shape") {
            check_tagged_fields(shape, SHAPES, &format!("nodes[{i}].spawn.shape"))?;
        }
        if let Some(velocity) = spawn.get("velocity") {
            check_tagged_fields(velocity, VELOCITIES, &format!("nodes[{i}].spawn.velocity"))?;
        }
        if let Some(forces) = node.get("forces").and_then(serde_json::Value::as_array) {
            for (fi, force) in forces.iter().enumerate() {
                check_tagged_fields(force, FORCES, &format!("nodes[{i}].forces[{fi}]"))?;
            }
        }
    }
    Ok(())
}

pub fn validate(doc: &EffectDoc) -> Vec<ValidationError> {
    let mut e = Vec::new();
    if doc.schema_version != SCHEMA_VERSION {
        err(&mut e, "schema_version", format!("must be {SCHEMA_VERSION}, got {}", doc.schema_version));
    }
    if doc.id.trim().is_empty() || doc.id.len() > 96 {
        err(&mut e, "id", "must be 1..=96 characters");
    }
    if doc.name.trim().is_empty() || doc.name.chars().count() > 96 {
        err(&mut e, "name", "must be 1..=96 characters");
    }
    if doc.description.chars().count() > 4096 {
        err(&mut e, "description", "must be <= 4096 characters");
    }
    if !(doc.duration_sec.is_finite() && (0.05..=3600.0).contains(&doc.duration_sec)) {
        err(&mut e, "duration_sec", "must be finite and in 0.05..=3600");
    }
    if !(1..=240).contains(&doc.fps) {
        err(&mut e, "fps", "must be in 1..=240");
    }
    if !finite3(doc.bounds_m.min) || !finite3(doc.bounds_m.max) {
        err(&mut e, "bounds_m", "min/max must be finite");
    } else if (0..3).any(|i| doc.bounds_m.min[i] > doc.bounds_m.max[i]) {
        err(&mut e, "bounds_m", "min must be <= max on every axis");
    } else if (0..3).any(|i| doc.bounds_m.max[i] - doc.bounds_m.min[i] <= 0.0) {
        err(&mut e, "bounds_m", "bounds must have positive volume");
    } else if (0..3).any(|i| doc.bounds_m.min[i] < -1000.0 || doc.bounds_m.max[i] > 1000.0) {
        err(&mut e, "bounds_m", "min/max must be in -1000..=1000");
    }

    // Scalability tiers must be ordered sensibly.
    let t = &doc.scalability.tiers;
    if t.ultra.max_particles < t.standard.max_particles
        || t.standard.max_particles < t.mobile.max_particles
        || t.mobile.max_particles < t.fallback.max_particles
    {
        err(&mut e, "scalability.tiers", "max_particles must be non-increasing from ultra to fallback");
    }
    if t.ultra.max_particles > 10_000_000 {
        err(&mut e, "scalability.tiers.ultra.max_particles", "must be <= 10,000,000");
    }
    for (name, tier) in [("ultra", t.ultra), ("standard", t.standard), ("mobile", t.mobile), ("fallback", t.fallback)] {
        if tier.fluid_grid > 256 {
            err(&mut e, format!("scalability.tiers.{name}.fluid_grid"), "must be <= 256");
        }
    }
    let lod = &doc.scalability.distance_lod_m;
    if !(lod.near.is_finite() && lod.far.is_finite() && lod.near > 0.0 && lod.far > lod.near) {
        err(&mut e, "scalability.distance_lod_m", "near must be > 0 and far must be > near");
    }
    if !(lod.min_spawn_scale.is_finite() && (0.0..=1.0).contains(&lod.min_spawn_scale)) {
        err(&mut e, "scalability.distance_lod_m.min_spawn_scale", "must be in 0..=1");
    }

    // Parameters: only the parameters wired into the runtime are accepted.
    const ACTIVE_PARAMETERS: [(&str, wanga_core::ParamKind); 2] = [
        ("intensity", wanga_core::ParamKind::F32),
        ("tint", wanga_core::ParamKind::Color),
    ];
    if doc.parameters.len() > ACTIVE_PARAMETERS.len() {
        err(
            &mut e,
            "parameters",
            "only the active parameters 'intensity' (f32) and 'tint' (color) are supported",
        );
    }
    let mut param_names = BTreeSet::new();
    for (i, p) in doc.parameters.iter().enumerate() {
        let path = format!("parameters[{i}]");
        match ACTIVE_PARAMETERS.iter().find(|(name, _)| *name == p.name) {
            Some((_, expected)) if p.kind == *expected => {}
            Some((_, expected)) => err(
                &mut e,
                format!("{path}.kind"),
                format!("parameter '{}' must have kind {expected:?}", p.name),
            ),
            None => {
                err(
                    &mut e,
                    format!("{path}.name"),
                    format!("unsupported parameter '{}' (only 'intensity' and 'tint' are active)", p.name),
                );
                continue;
            }
        }
        if !valid_ident(&p.name) {
            err(&mut e, format!("{path}.name"), "must be an identifier (letters, digits, underscore)");
        }
        if !param_names.insert(p.name.as_str()) {
            err(&mut e, format!("{path}.name"), format!("duplicate parameter '{}'", p.name));
        }
        if !p.default.matches_kind(p.kind) {
            err(&mut e, format!("{path}.default"), "value does not match declared kind");
        }
        if p.min.is_some_and(|v| !v.is_finite()) {
            err(&mut e, format!("{path}.min"), "must be finite");
        }
        if p.max.is_some_and(|v| !v.is_finite()) {
            err(&mut e, format!("{path}.max"), "must be finite");
        }
        match &p.default {
            wanga_core::ParamValue::F32(v) => {
                if !v.is_finite() {
                    err(&mut e, format!("{path}.default"), "must be finite");
                }
                if let Some(min) = p.min {
                    if !min.is_finite() || *v < min {
                        err(&mut e, format!("{path}.default"), "below min");
                    }
                }
                if let Some(max) = p.max {
                    if !max.is_finite() || *v > max {
                        err(&mut e, format!("{path}.default"), "above max");
                    }
                }
                if let (Some(min), Some(max)) = (p.min, p.max) {
                    if min > max {
                        err(&mut e, format!("{path}"), "min > max");
                    }
                }
            }
            wanga_core::ParamValue::Vec(v) => {
                if !finite3(*v) || v.iter().any(|c| *c < -1000.0 || *c > 1000.0) {
                    err(&mut e, format!("{path}.default"), "components must be in -1000..=1000");
                }
            }
            wanga_core::ParamValue::Color(v) => {
                if !finite4(*v) || v.iter().any(|c| *c < 0.0 || *c > 64.0) {
                    err(&mut e, format!("{path}.default"), "components must be in 0..=64");
                }
            }
        }
        if !matches!(&p.default, wanga_core::ParamValue::F32(_)) {
            if p.min.is_some_and(|v| !v.is_finite()) {
                err(&mut e, format!("{path}.min"), "must be finite");
            }
            if p.max.is_some_and(|v| !v.is_finite()) {
                err(&mut e, format!("{path}.max"), "must be finite");
            }
        }
    }

    // Assets (forward-compatible references).
    if doc.assets.len() > 128 {
        err(&mut e, "assets", "at most 128 assets");
    }
    let mut aliases = BTreeSet::new();
    for (i, a) in doc.assets.iter().enumerate() {
        if !valid_asset_alias(&a.alias) || !aliases.insert(a.alias.as_str()) {
            err(
                &mut e,
                format!("assets[{i}].alias"),
                "must be 1..=64 filename-safe characters (letters, digits, '_', '-') and unique",
            );
        }
        let hash_hex = a.hash.strip_prefix("blake3:").unwrap_or("");
        if hash_hex.len() != 64 || !hash_hex.bytes().all(|b| b.is_ascii_hexdigit()) {
            err(&mut e, format!("assets[{i}].hash"), "must be a blake3:<64 hex> digest");
        }
        if a.kind.trim().is_empty() || a.kind.len() > 32 {
            err(&mut e, format!("assets[{i}].kind"), "must be 1..=32 characters");
        }
        if let Some([cols, rows]) = a.grid {
            if !(1..=16).contains(&cols) || !(1..=16).contains(&rows) {
                err(&mut e, format!("assets[{i}].grid"), "cols and rows must be in 1..=16");
            }
        }
    }

    // Nodes.
    if doc.nodes.is_empty() {
        err(&mut e, "nodes", "at least one emitter node is required");
    }
    if doc.nodes.len() > 128 {
        err(&mut e, "nodes", "at most 128 nodes are supported in v1");
    }
    let mut ids: BTreeMap<&str, &EmitterNode> = BTreeMap::new();
    let mut names = BTreeSet::new();
    let mut capacity_sum: u64 = 0;
    for (i, node) in doc.nodes.iter().enumerate() {
        let Node::Emitter(em) = node;
        let base = format!("nodes[{i}]");
        if !valid_ident(&em.id) {
            err(&mut e, format!("{base}.id"), "must be an identifier");
        }
        if ids.insert(em.id.as_str(), em).is_some() {
            err(&mut e, format!("{base}.id"), format!("duplicate node id '{}'", em.id));
        }
        if em.name.trim().is_empty() || em.name.chars().count() > 64 {
            err(&mut e, format!("{base}.name"), "must be 1..=64 characters");
        }
        if !names.insert(em.name.as_str()) {
            err(&mut e, format!("{base}.name"), format!("duplicate emitter name '{}'", em.name));
        }
        if em.capacity == 0 || em.capacity > 2_500_000 {
            err(&mut e, format!("{base}.capacity"), "must be in 1..=2,500,000");
        }
        capacity_sum += em.capacity as u64;
        if !finite3(em.origin) || em.origin.iter().any(|v| v.abs() > 1000.0) {
            err(&mut e, format!("{base}.origin"), "must be finite and in -1000..=1000");
        }
        if !finite4(em.rotation_quat) || em.rotation_quat.iter().all(|v| *v == 0.0) {
            err(&mut e, format!("{base}.rotation_quat"), "must be a finite non-zero quaternion");
        }
        if !finite3(em.scale) || em.scale.iter().any(|v| *v == 0.0 || v.abs() > 1000.0) {
            err(&mut e, format!("{base}.scale"), "must be finite, non-zero and |component| <= 1000");
        }
        validate_spawn(&mut e, &format!("{base}.spawn"), &em.spawn);
        if em.forces.len() > MAX_FORCES {
            err(&mut e, format!("{base}.forces"), "at most 8 forces per emitter");
        }
        for (fi, f) in em.forces.iter().enumerate() {
            validate_force(&mut e, &format!("{base}.forces[{fi}]"), f);
        }
        validate_renderer(&mut e, &format!("{base}.renderer"), &em.renderer);
        if let Some(alias) = &em.renderer.texture {
            match doc.assets.iter().find(|a| a.alias == *alias) {
                Some(asset) if asset.is_texture() => {}
                Some(_) => err(
                    &mut e,
                    format!("{base}.renderer.texture"),
                    "must reference a 'texture' or 'flipbook' asset, not a non-texture asset",
                ),
                None => err(&mut e, format!("{base}.renderer.texture"), "must reference an asset alias declared in assets"),
            }
        }
    }
    // Capacity budget across enabled emitters must fit the ultra tier.
    let enabled_capacity: u64 = doc
        .nodes
        .iter()
        .filter_map(|n| n.as_emitter())
        .filter(|em| em.enabled)
        .map(|em| em.capacity as u64)
        .sum();
    if capacity_sum > 50_000_000 {
        err(&mut e, "nodes", "total capacity is unreasonably large");
    }
    if enabled_capacity > doc.scalability.tiers.ultra.max_particles as u64 {
        err(
            &mut e,
            "nodes",
            format!(
                "enabled capacity {enabled_capacity} exceeds ultra tier max_particles {}",
                doc.scalability.tiers.ultra.max_particles
            ),
        );
    }
    // Parent links: must exist, be an emitter, and not form a cycle.
    for (i, node) in doc.nodes.iter().enumerate() {
        let Node::Emitter(em) = node;
        if let Some(parent) = &em.parent {
            let base = format!("nodes[{i}].parent");
            if parent == &em.id {
                err(&mut e, base, "an emitter cannot parent itself");
                continue;
            }
            if !ids.contains_key(parent.as_str()) {
                err(&mut e, base, format!("unknown parent '{parent}'"));
                continue;
            }
            let mut cursor = Some(parent.as_str());
            let mut hops = 0usize;
            while let Some(cur) = cursor {
                hops += 1;
                if hops > doc.nodes.len() + 1 {
                    err(&mut e, format!("nodes[{i}].parent"), "parent chain forms a cycle");
                    break;
                }
                if cur == em.id {
                    err(&mut e, format!("nodes[{i}].parent"), "parent chain forms a cycle");
                    break;
                }
                cursor = ids.get(cur).and_then(|p| p.parent.as_deref());
            }
        }
    }

    // Events.
    if doc.events.len() > 128 {
        err(&mut e, "events", "at most 128 events");
    }
    let mut event_names = BTreeSet::new();
    for (i, ev) in doc.events.iter().enumerate() {
        if !valid_ident(&ev.name) {
            err(&mut e, format!("events[{i}].name"), "must be an identifier");
        }
        if !event_names.insert(ev.name.as_str()) {
            err(&mut e, format!("events[{i}].name"), "duplicate event name");
        }
        if ev.payload.len() > 16 {
            err(&mut e, format!("events[{i}].payload"), "at most 16 payload fields");
        }
        for (fi, field) in ev.payload.iter().enumerate() {
            if field.trim().is_empty() || field.len() > 64 {
                err(&mut e, format!("events[{i}].payload[{fi}]"), "must be 1..=64 characters");
            }
        }
    }
    // Audio cues.
    if doc.audio_cues.len() > 64 {
        err(&mut e, "audio_cues", "at most 64 audio cues");
    }
    let mut cue_ids = BTreeSet::new();
    for (i, cue) in doc.audio_cues.iter().enumerate() {
        let path = format!("audio_cues[{i}]");
        if cue.id.trim().is_empty() || cue.id.len() > 64 || !cue_ids.insert(cue.id.as_str()) {
            err(&mut e, format!("{path}.id"), "must be 1..=64 characters and unique");
        }
        if !valid_ident(&cue.asset) {
            err(&mut e, format!("{path}.asset"), "must be an asset alias identifier");
        }
        if !(cue.at_sec.is_finite() && cue.at_sec >= 0.0 && cue.at_sec <= doc.duration_sec + 60.0) {
            err(&mut e, format!("{path}.at_sec"), "must be finite and in 0..=duration_sec + 60");
        }
        if !(cue.gain_db.is_finite() && (-96.0..=24.0).contains(&cue.gain_db)) {
            err(&mut e, format!("{path}.gain_db"), "must be in -96..=24");
        }
        if !(cue.pitch_semi.is_finite() && (-48.0..=48.0).contains(&cue.pitch_semi)) {
            err(&mut e, format!("{path}.pitch_semi"), "must be in -48..=48");
        }
    }
    e
}

fn validate_range(e: &mut Vec<ValidationError>, path: &str, r: &RangeF, min_allowed: f32, max_allowed: f32) {
    if !r.min.is_finite() || !r.max.is_finite() {
        err(e, path, "min/max must be finite");
    } else if r.min < min_allowed || r.max > max_allowed || r.min > r.max {
        err(e, path, format!("must satisfy {min_allowed} <= min <= max <= {max_allowed}"));
    }
}

fn validate_spawn(e: &mut Vec<ValidationError>, base: &str, s: &SpawnConfig) {
    if !(s.rate.is_finite() && (0.0..=2_500_000.0).contains(&s.rate)) {
        err(e, format!("{base}.rate"), "must be in 0..=2,500,000");
    }
    if !(s.start_sec.is_finite() && (0.0..=3600.0).contains(&s.start_sec)) {
        err(e, format!("{base}.start_sec"), "must be in 0..=3600");
    }
    if !(s.duration_sec.is_finite() && s.duration_sec > 0.0 && s.duration_sec <= 3600.0) {
        err(e, format!("{base}.duration_sec"), "must be finite and in (0, 3600]");
    }
    if s.bursts.len() > 64 {
        err(e, format!("{base}.bursts"), "at most 64 bursts per emitter");
    }
    let mut burst_total: u64 = 0;
    for (i, b) in s.bursts.iter().enumerate() {
        if !(b.time.is_finite() && (0.0..=3600.0).contains(&b.time)) {
            err(e, format!("{base}.bursts[{i}].time"), "must be in 0..=3600");
        }
        if b.count == 0 || b.count > 2_500_000 {
            err(e, format!("{base}.bursts[{i}].count"), "must be in 1..=2,500,000");
        }
        burst_total += b.count as u64;
    }
    if s.mode == SpawnMode::Burst && s.bursts.is_empty() {
        // Both solvers force rate to 0 in burst mode, so a positive rate would be inert.
        err(e, format!("{base}"), "burst mode needs at least one burst");
    } else if s.rate <= 0.0 && s.bursts.is_empty() {
        err(e, format!("{base}"), "emitter never spawns (set rate > 0 or add a burst)");
    }
    if burst_total > 20_000_000 {
        err(e, format!("{base}.bursts"), "total burst count is too large");
    }
    match &s.shape {
        ShapeConfig::Point => {}
        ShapeConfig::Sphere { radius } | ShapeConfig::SphereShell { radius } => {
            if !(radius.is_finite() && *radius > 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.shape.radius"), "must be in (0, 1000]");
            }
        }
        ShapeConfig::Box { half_extents } => {
            if !finite3(*half_extents) || half_extents.iter().any(|v| *v <= 0.0 || *v > 1000.0) {
                err(e, format!("{base}.shape.half_extents"), "must be in (0, 1000]");
            }
        }
        ShapeConfig::Ring { radius, thickness, .. } => {
            if !(radius.is_finite() && *radius > 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.shape.radius"), "must be in (0, 1000]");
            }
            if !(thickness.is_finite() && *thickness >= 0.0 && *thickness <= 1000.0) {
                err(e, format!("{base}.shape.thickness"), "must be in [0, 1000]");
            }
        }
        ShapeConfig::Cylinder { radius, height, .. } => {
            if !(radius.is_finite() && *radius > 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.shape.radius"), "must be in (0, 1000]");
            }
            if !(height.is_finite() && *height > 0.0 && *height <= 1000.0) {
                err(e, format!("{base}.shape.height"), "must be in (0, 1000]");
            }
        }
        ShapeConfig::Cone { radius, height, angle, .. } => {
            if !(radius.is_finite() && *radius >= 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.shape.radius"), "must be in [0, 1000]");
            }
            if !(height.is_finite() && *height > 0.0 && *height <= 1000.0) {
                err(e, format!("{base}.shape.height"), "must be in (0, 1000]");
            }
            if !(angle.is_finite() && (0.0..=1.45).contains(angle)) {
                err(e, format!("{base}.shape.angle"), "must be in [0, 1.45] rad");
            }
        }
        ShapeConfig::Torus { major_radius, minor_radius, .. } => {
            if !(major_radius.is_finite() && *major_radius > 0.0 && *major_radius <= 1000.0) {
                err(e, format!("{base}.shape.major_radius"), "must be in (0, 1000]");
            }
            if !(minor_radius.is_finite() && *minor_radius >= 0.0 && *minor_radius <= 1000.0) {
                err(e, format!("{base}.shape.minor_radius"), "must be in [0, 1000]");
            }
        }
        ShapeConfig::Helix { radius, height, turns, thickness, .. } => {
            if !(radius.is_finite() && *radius > 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.shape.radius"), "must be in (0, 1000]");
            }
            if !(height.is_finite() && *height > 0.0 && *height <= 1000.0) {
                err(e, format!("{base}.shape.height"), "must be in (0, 1000]");
            }
            if !(turns.is_finite() && turns.abs() <= 64.0) {
                err(e, format!("{base}.shape.turns"), "must be finite and |turns| <= 64");
            }
            if !(thickness.is_finite() && *thickness >= 0.0 && *thickness <= 100.0) {
                err(e, format!("{base}.shape.thickness"), "must be in [0, 100]");
            }
        }
    }
    validate_range(e, &format!("{base}.lifetime"), &s.lifetime, 0.01, 120.0);
    validate_range(e, &format!("{base}.size"), &s.size, 0.0, 100.0);
    match &s.velocity {
        VelocityConfig::Radial { speed } | VelocityConfig::Random { speed } => {
            validate_range(e, &format!("{base}.velocity.speed"), speed, -1000.0, 1000.0);
        }
        VelocityConfig::Directional { direction, speed, spread, jitter } => {
            let len = (direction[0] * direction[0] + direction[1] * direction[1] + direction[2] * direction[2]).sqrt();
            if !finite3(*direction) || len < 1e-4 {
                err(e, format!("{base}.velocity.direction"), "must be a finite non-zero vector");
            }
            validate_range(e, &format!("{base}.velocity.speed"), speed, -1000.0, 1000.0);
            if !(spread.is_finite() && (0.0..=4.0).contains(spread)) {
                err(e, format!("{base}.velocity.spread"), "must be in 0..=4");
            }
            if !(jitter.is_finite() && (0.0..=1000.0).contains(jitter)) {
                err(e, format!("{base}.velocity.jitter"), "must be in 0..=1000");
            }
        }
        VelocityConfig::Orbit { axis, speed, radial_speed } => {
            let len = (axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]).sqrt();
            if !finite3(*axis) || len < 1e-4 {
                err(e, format!("{base}.velocity.axis"), "must be a finite non-zero vector");
            }
            validate_range(e, &format!("{base}.velocity.speed"), speed, -1000.0, 1000.0);
            validate_range(e, &format!("{base}.velocity.radial_speed"), radial_speed, -1000.0, 1000.0);
        }
    }
}

fn validate_force(e: &mut Vec<ValidationError>, base: &str, f: &ForceConfig) {
    match f {
        ForceConfig::Gravity { accel } => {
            if !finite3(*accel) || accel.iter().any(|v| v.abs() > 1000.0) {
                err(e, base, "accel must be finite and in -1000..=1000");
            }
        }
        ForceConfig::Drag { per_sec } => {
            if !(per_sec.is_finite() && (0.0..=100.0).contains(per_sec)) {
                err(e, format!("{base}.per_sec"), "must be in 0..=100");
            }
        }
        ForceConfig::Vortex { axis, center, strength, radius } => {
            let len = (axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]).sqrt();
            if !finite3(*axis) || len < 1e-4 {
                err(e, format!("{base}.axis"), "must be a finite non-zero vector");
            }
            if !finite3(*center) || center.iter().any(|v| v.abs() > 1000.0) {
                err(e, format!("{base}.center"), "must be finite and in -1000..=1000");
            }
            if !(strength.is_finite() && (-1000.0..=1000.0).contains(strength)) {
                err(e, format!("{base}.strength"), "must be finite and in -1000..=1000");
            }
            if !(radius.is_finite() && *radius > 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.radius"), "must be in (0, 1000]");
            }
        }
        ForceConfig::Attractor { center, strength, radius } => {
            if !finite3(*center) || center.iter().any(|v| v.abs() > 1000.0) {
                err(e, format!("{base}.center"), "must be finite and in -1000..=1000");
            }
            if !(strength.is_finite() && (-1000.0..=1000.0).contains(strength)) {
                err(e, format!("{base}.strength"), "must be finite and in -1000..=1000");
            }
            if !(radius.is_finite() && *radius > 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.radius"), "must be in (0, 1000]");
            }
        }
        ForceConfig::CurlNoise { strength, frequency, speed } => {
            if !(strength.is_finite() && strength.abs() <= 1000.0) {
                err(e, format!("{base}.strength"), "must be finite and |strength| <= 1000");
            }
            if !(frequency.is_finite() && (0.01..=100.0).contains(frequency)) {
                err(e, format!("{base}.frequency"), "must be in 0.01..=100");
            }
            if !(speed.is_finite() && (0.0..=100.0).contains(speed)) {
                err(e, format!("{base}.speed"), "must be in 0..=100");
            }
        }
        ForceConfig::ColliderPlane { y, bounce, friction } => {
            if !(y.is_finite() && (-1000.0..=1000.0).contains(y)) {
                err(e, format!("{base}.y"), "must be in -1000..=1000");
            }
            if !(bounce.is_finite() && (0.0..=2.0).contains(bounce)) {
                err(e, format!("{base}.bounce"), "must be in 0..=2");
            }
            if !(friction.is_finite() && (0.0..=1.0).contains(friction)) {
                err(e, format!("{base}.friction"), "must be in 0..=1");
            }
        }
        ForceConfig::ColliderSphere { center, radius, bounce, friction } => {
            if !finite3(*center) || center.iter().any(|v| v.abs() > 1000.0) {
                err(e, format!("{base}.center"), "must be finite and in -1000..=1000");
            }
            if !(radius.is_finite() && *radius > 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.radius"), "must be in (0, 1000]");
            }
            if !(bounce.is_finite() && (0.0..=2.0).contains(bounce)) {
                err(e, format!("{base}.bounce"), "must be in 0..=2");
            }
            if !(friction.is_finite() && (0.0..=1.0).contains(friction)) {
                err(e, format!("{base}.friction"), "must be in 0..=1");
            }
        }
        ForceConfig::SwirlField { axis, center, spin, pull, lift, radius } => {
            let len = (axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]).sqrt();
            if !finite3(*axis) || len < 1e-4 {
                err(e, format!("{base}.axis"), "must be a finite non-zero vector");
            }
            if !finite3(*center) || center.iter().any(|v| v.abs() > 1000.0) {
                err(e, format!("{base}.center"), "must be finite and in -1000..=1000");
            }
            if !(spin.is_finite() && spin.abs() <= 1000.0)
                || !(pull.is_finite() && pull.abs() <= 1000.0)
                || !(lift.is_finite() && lift.abs() <= 1000.0)
            {
                err(e, format!("{base}"), "spin/pull/lift must be finite and in -1000..=1000");
            }
            if !(radius.is_finite() && *radius > 0.0 && *radius <= 1000.0) {
                err(e, format!("{base}.radius"), "must be in (0, 1000]");
            }
        }
    }
}

fn validate_material_optical(e: &mut Vec<ValidationError>, base: &str, m: &MaterialOptical) {
    let checks: [(&str, f32, f32, f32); 15] = [
        ("uv_scale", m.uv_scale, 0.05, 64.0),
        ("relief", m.relief, 0.0, 8.0),
        ("roughness_mult", m.roughness_mult, 0.05, 8.0),
        ("metallic_bias", m.metallic_bias, -2.0, 2.0),
        ("clearcoat", m.clearcoat, 0.0, 1.0),
        ("clearcoat_rough", m.clearcoat_rough, 0.0, 1.0),
        ("sheen", m.sheen, 0.0, 1.0),
        ("iridescence", m.iridescence, 0.0, 1.0),
        ("film_thickness_nm", m.film_thickness_nm, 1.0, 2000.0),
        ("transmission", m.transmission, 0.0, 1.0),
        ("ior", m.ior, 1.0, 3.0),
        ("dispersion", m.dispersion, 0.0, 4.0),
        ("sss", m.sss, 0.0, 1.0),
        ("emissive_gain", m.emissive_gain, 0.0, 64.0),
        ("anim_speed", m.anim_speed, 0.0, 16.0),
    ];
    for (name, value, lo, hi) in checks {
        if !(value.is_finite() && (lo..=hi).contains(&value)) {
            err(e, format!("{base}.{name}"), format!("must be in {lo}..={hi}"));
        }
    }
}

fn validate_renderer(e: &mut Vec<ValidationError>, base: &str, r: &RendererConfig) {
    let _ = r.kind;
    if let Some(mat) = &r.material {
        if mat.trim().is_empty() || mat.len() > 64 {
            err(e, format!("{base}.material"), "must be 1..=64 characters");
        }
    }
    if let Some(code) = &r.material_wgsl {
        if code.trim().is_empty() || code.len() > 65_536 {
            err(e, format!("{base}.material_wgsl"), "must be non-empty and <= 65536 bytes");
        }
    }
    if let Some(optical) = &r.material_optical {
        validate_material_optical(e, &format!("{base}.material_optical"), optical);
    }
    if !(r.dispersion.is_finite() && (0.0..=4.0).contains(&r.dispersion)) {
        err(e, format!("{base}.dispersion"), "must be in 0..=4");
    }
    if r.trail_segments != 0 && !(MIN_TRAIL_SEGMENTS..=MAX_TRAIL_SEGMENTS).contains(&r.trail_segments) {
        err(
            e,
            format!("{base}.trail_segments"),
            format!("must be 0 (auto) or in {MIN_TRAIL_SEGMENTS}..={MAX_TRAIL_SEGMENTS}"),
        );
    }
    if r.branch_depth > MAX_BRANCH_DEPTH {
        err(e, format!("{base}.branch_depth"), format!("must be <= {MAX_BRANCH_DEPTH}"));
    }
    if !(r.size_scale.is_finite() && (0.0..=100.0).contains(&r.size_scale)) {
        err(e, format!("{base}.size_scale"), "must be in 0..=100");
    }
    if !(r.stretch.is_finite() && (0.0..=2.0).contains(&r.stretch)) {
        err(e, format!("{base}.stretch"), "must be in 0..=2");
    }
    if !finite4(r.color) || r.color.iter().any(|c| *c < 0.0 || *c > 64.0) {
        err(e, format!("{base}.color"), "components must be in 0..=64");
    }
    if !(r.emissive.is_finite() && (0.0..=64.0).contains(&r.emissive)) {
        err(e, format!("{base}.emissive"), "must be in 0..=64");
    }
    if !(r.softness.is_finite() && (0.0..=1.0).contains(&r.softness)) {
        err(e, format!("{base}.softness"), "must be in 0..=1");
    }
    if r.color_over_life.len() > MAX_GRADIENT_STOPS {
        err(e, format!("{base}.color_over_life"), "at most 8 gradient stops");
    }
    for (i, s) in r.color_over_life.iter().enumerate() {
        let path = format!("{base}.color_over_life[{i}]");
        if !(s.t.is_finite() && (0.0..=1.0).contains(&s.t)) {
            err(e, format!("{path}.t"), "must be in 0..=1");
        }
        if !finite4(s.color) || s.color.iter().any(|c| *c < 0.0 || *c > 64.0) {
            err(e, format!("{path}.color"), "components must be in 0..=64");
        }
    }
    if r.size_over_life.len() > MAX_CURVE_KEYS {
        err(e, format!("{base}.size_over_life"), "at most 8 curve keys");
    }
    for (i, k) in r.size_over_life.iter().enumerate() {
        let path = format!("{base}.size_over_life[{i}]");
        if !(k.t.is_finite() && (0.0..=1.0).contains(&k.t)) {
            err(e, format!("{path}.t"), "must be in 0..=1");
        }
        if !(k.v.is_finite() && (0.0..=100.0).contains(&k.v)) {
            err(e, format!("{path}.v"), "must be in 0..=100");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use wanga_core::{ParamDef, ParamKind, ParamValue};

    const MINIMAL_DOC: &str = r#"{
        "schema_version": 1,
        "id": "validator_test",
        "name": "Validator Test",
        "duration_sec": 2.0,
        "fps": 60,
        "seed": 7,
        "bounds_m": { "min": [-1.0, -1.0, -1.0], "max": [1.0, 1.0, 1.0] },
        "nodes": [{
            "kind": "emitter",
            "id": "core",
            "name": "Core",
            "capacity": 128,
            "spawn": {
                "rate": 16.0,
                "start_sec": 0.0,
                "duration_sec": 2.0,
                "shape": { "kind": "point" },
                "lifetime": { "min": 0.2, "max": 0.6 },
                "size": { "min": 0.1, "max": 0.2 }
            },
            "renderer": { "kind": "sprite" }
        }]
    }"#;

    fn minimal_doc() -> EffectDoc {
        serde_json::from_str(MINIMAL_DOC).expect("minimal doc parses")
    }

    fn has_error(doc: &EffectDoc, path: &str, needle: &str) -> bool {
        validate(doc).iter().any(|e| e.path == path && e.message.contains(needle))
    }

    #[test]
    fn minimal_doc_is_valid() {
        assert!(validate(&minimal_doc()).is_empty(), "{:?}", validate(&minimal_doc()));
    }

    #[test]
    fn renderer_clamps_match_shared_constants() {
        let mut doc = minimal_doc();
        for (segments, depth, ok) in [
            (0u32, 0u32, true),
            (MIN_TRAIL_SEGMENTS, 0, true),
            (MAX_TRAIL_SEGMENTS, MAX_BRANCH_DEPTH, true),
            (1, 0, false),
            (MIN_TRAIL_SEGMENTS - 1, 0, false),
            (MAX_TRAIL_SEGMENTS + 1, 0, false),
            (128, 0, false),
            (16, MAX_BRANCH_DEPTH + 1, false),
        ] {
            {
                let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
                em.renderer.trail_segments = segments;
                em.renderer.branch_depth = depth;
            }
            let errs = validate(&doc);
            assert_eq!(errs.is_empty(), ok, "trail_segments={segments} branch_depth={depth}: {errs:?}");
        }
        {
            let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
            em.renderer.trail_segments = 3;
            em.renderer.branch_depth = 5;
        }
        let errs = validate(&doc);
        assert!(
            errs.iter()
                .any(|e| e.path == "nodes[0].renderer.trail_segments" && e.message.contains("0 (auto) or in 4..=64")),
            "{errs:?}"
        );
        assert!(
            errs.iter().any(|e| e.path == "nodes[0].renderer.branch_depth" && e.message.contains("<= 4")),
            "{errs:?}"
        );
    }

    #[test]
    fn validator_caps_reject_oversized_fields() {
        let mut doc = minimal_doc();

        // Description length.
        doc.description = "x".repeat(4096);
        assert!(validate(&doc).is_empty());
        doc.description.push('x');
        assert!(has_error(&doc, "description", "<= 4096"));
        doc.description.clear();

        // Only the active runtime parameters (intensity f32, tint color) are allowed.
        doc.parameters.push(ParamDef {
            name: "speed".into(),
            kind: ParamKind::F32,
            default: ParamValue::F32(0.5),
            min: Some(0.0),
            max: Some(1.0),
        });
        assert!(has_error(&doc, "parameters[0].name", "only 'intensity' and 'tint' are active"));
        doc.parameters.clear();
        doc.parameters.push(ParamDef {
            name: "intensity".into(),
            kind: ParamKind::Color,
            default: ParamValue::Color([1.0, 1.0, 1.0, 1.0]),
            min: None,
            max: None,
        });
        assert!(has_error(&doc, "parameters[0].kind", "must have kind F32"));
        doc.parameters.clear();
        doc.parameters.push(ParamDef {
            name: "tint".into(),
            kind: ParamKind::Color,
            default: ParamValue::Color([65.0, 0.0, 0.0, 1.0]),
            min: None,
            max: None,
        });
        assert!(has_error(&doc, "parameters[0].default", "0..=64"));
        doc.parameters[0].default = ParamValue::Color([1.0, 1.0, 1.0, 1.0]);
        doc.parameters[0].min = Some(f32::NAN);
        assert!(has_error(&doc, "parameters[0].min", "finite"));
        doc.parameters.clear();
        doc.parameters.push(ParamDef {
            name: "intensity".into(),
            kind: ParamKind::F32,
            default: ParamValue::F32(1.0),
            min: Some(f32::NAN),
            max: Some(4.0),
        });
        assert!(has_error(&doc, "parameters[0].min", "must be finite"));
        doc.parameters.clear();

        // Asset alias length, hash hex digits, kind length and count.
        let valid_hash = format!("blake3:{}", "a".repeat(64));
        doc.assets.push(AssetRef { alias: "ok".into(), hash: valid_hash.clone(), kind: "texture".into(), grid: Some([1, 1]) });
        assert!(validate(&doc).is_empty());
        doc.assets[0].hash = format!("blake3:{}", "g".repeat(64));
        assert!(has_error(&doc, "assets[0].hash", "blake3:<64 hex>"));
        doc.assets[0].hash = valid_hash.clone();
        doc.assets[0].alias = "x".repeat(65);
        assert!(has_error(&doc, "assets[0].alias", "1..=64"));
        doc.assets[0].alias = "ok".into();
        doc.assets[0].kind = "k".repeat(33);
        assert!(has_error(&doc, "assets[0].kind", "1..=32"));
        doc.assets.clear();
        for i in 0..129 {
            doc.assets.push(AssetRef { alias: format!("tex_{i}"), hash: valid_hash.clone(), kind: "texture".into(), grid: None });
        }
        assert!(has_error(&doc, "assets", "at most 128"));
        doc.assets.clear();

        // Event payload caps and audio cue id length.
        doc.events.push(EventDef { name: "on_burst".into(), payload: vec!["vec3:pos".into(); 17] });
        assert!(has_error(&doc, "events[0].payload", "at most 16"));
        doc.events[0].payload = vec![String::new()];
        assert!(has_error(&doc, "events[0].payload[0]", "1..=64"));
        doc.events.clear();
        doc.audio_cues.push(AudioCue {
            id: "c".repeat(65),
            asset: "impact_sfx".into(),
            at_sec: 0.1,
            gain_db: 0.0,
            pitch_semi: 0.0,
            spatial: true,
        });
        assert!(has_error(&doc, "audio_cues[0].id", "1..=64"));
        doc.audio_cues.clear();

        // Spawn duration, burst time/count, material id length and fluid grid cap.
        doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().spawn.duration_sec = 3600.0;
        assert!(validate(&doc).is_empty());
        doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().spawn.duration_sec = 3600.1;
        assert!(has_error(&doc, "nodes[0].spawn.duration_sec", "(0, 3600]"));
        {
            let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
            em.spawn.duration_sec = 2.0;
            em.spawn.mode = SpawnMode::Burst;
            em.spawn.bursts.push(Burst { time: 3601.0, count: 1 });
        }
        assert!(has_error(&doc, "nodes[0].spawn.bursts[0].time", "0..=3600"));
        doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().spawn.bursts[0] = Burst { time: 0.1, count: 2_500_001 };
        assert!(has_error(&doc, "nodes[0].spawn.bursts[0].count", "1..=2,500,000"));
        {
            let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
            em.spawn.bursts.clear();
            em.spawn.mode = SpawnMode::Rate;
            em.renderer.material = Some("m".repeat(65));
        }
        assert!(has_error(&doc, "nodes[0].renderer.material", "1..=64"));
        doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().renderer.material = None;
        doc.scalability.tiers.ultra.fluid_grid = 512;
        assert!(has_error(&doc, "scalability.tiers.ultra.fluid_grid", "<= 256"));
        doc.scalability.tiers.ultra.fluid_grid = 128;

        // Magnitude caps for bounds, transform, vector parameter default, box shape and forces.
        doc.bounds_m.max[0] = 5000.0;
        assert!(has_error(&doc, "bounds_m", "-1000..=1000"));
        doc.bounds_m.max[0] = 1.0;
        {
            let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
            em.origin[0] = 5000.0;
            em.scale[1] = 5000.0;
            em.spawn.shape = ShapeConfig::Box { half_extents: [1001.0, 1.0, 1.0] };
            em.forces.push(ForceConfig::Gravity { accel: [0.0, 5000.0, 0.0] });
            em.forces.push(ForceConfig::ColliderPlane { y: 5000.0, bounce: 0.5, friction: 0.2 });
        }
        assert!(has_error(&doc, "nodes[0].origin", "-1000..=1000"));
        assert!(has_error(&doc, "nodes[0].scale", "<= 1000"));
        assert!(has_error(&doc, "nodes[0].spawn.shape.half_extents", "(0, 1000]"));
        assert!(has_error(&doc, "nodes[0].forces[0]", "-1000..=1000"));
        assert!(has_error(&doc, "nodes[0].forces[1].y", "-1000..=1000"));
        {
            let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
            em.origin = [0.0; 3];
            em.scale = [1.0; 3];
            em.spawn.shape = ShapeConfig::Point;
            em.forces.clear();
        }
        doc.parameters.push(ParamDef {
            name: "target".into(),
            kind: ParamKind::Vec3,
            default: ParamValue::Vec([0.0, 2000.0, 0.0]),
            min: None,
            max: None,
        });
        assert!(has_error(&doc, "parameters[0].name", "unsupported parameter 'target'"));
    }

    #[test]
    fn renderer_clamp_helpers_agree_with_validator() {
        let doc = minimal_doc();
        let mut r = doc.emitters()[0].renderer.clone();
        r.kind = RendererKind::Beam;
        r.trail_segments = 0;
        r.branch_depth = 99;
        assert_eq!(r.effective_trail_segments(), DEFAULT_BEAM_SEGMENTS);
        assert_eq!(r.effective_branch_depth(), MAX_BRANCH_DEPTH);
        r.trail_segments = 1;
        assert_eq!(r.effective_trail_segments(), MIN_TRAIL_SEGMENTS);
        r.trail_segments = 999;
        assert_eq!(r.effective_trail_segments(), MAX_TRAIL_SEGMENTS);
        r.kind = RendererKind::Ribbon;
        r.trail_segments = 0;
        assert_eq!(r.effective_trail_segments(), DEFAULT_RIBBON_SEGMENTS);
        assert_eq!(normalize_trail_segments(0), 0);
        assert_eq!(normalize_trail_segments(2), MIN_TRAIL_SEGMENTS);
        assert_eq!(normalize_trail_segments(65), MAX_TRAIL_SEGMENTS);
        assert_eq!(normalize_branch_depth(9), MAX_BRANCH_DEPTH);
    }

    #[test]
    fn burst_mode_without_bursts_is_rejected_even_with_a_positive_rate() {
        let mut doc = minimal_doc();
        {
            let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
            em.spawn.mode = SpawnMode::Burst;
            em.spawn.rate = 16.0;
            em.spawn.bursts.clear();
        }
        assert!(has_error(&doc, "nodes[0].spawn", "burst mode needs at least one burst"));
        doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().spawn.bursts.push(Burst { time: 0.0, count: 4 });
        assert!(validate(&doc).is_empty(), "burst mode with a burst must validate: {:?}", validate(&doc));
    }

    #[test]
    fn renderer_texture_requires_a_texture_asset_with_a_safe_alias() {
        let mut doc = minimal_doc();
        let valid_hash = format!("blake3:{}", "a".repeat(64));
        doc.assets.push(AssetRef { alias: "impact_sfx".into(), hash: valid_hash.clone(), kind: "audio_wav".into(), grid: None });
        {
            let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
            em.renderer.texture = Some("impact_sfx".into());
        }
        assert!(has_error(&doc, "nodes[0].renderer.texture", "must reference a 'texture' or 'flipbook' asset"));

        doc.assets.push(AssetRef { alias: "spark_atlas".into(), hash: valid_hash, kind: "flipbook".into(), grid: Some([2, 2]) });
        doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().renderer.texture = Some("spark_atlas".into());
        assert!(validate(&doc).is_empty(), "texture binding should validate: {:?}", validate(&doc));
    }

    #[test]
    fn asset_aliases_reject_path_traversal_and_separators() {
        let mut doc = minimal_doc();
        let valid_hash = format!("blake3:{}", "a".repeat(64));
        for bad in ["../escape", "a/b", "a\\b", ".hidden", "has space", ".."] {
            doc.assets.clear();
            doc.assets.push(AssetRef { alias: bad.into(), hash: valid_hash.clone(), kind: "texture".into(), grid: Some([1, 1]) });
            assert!(has_error(&doc, "assets[0].alias", "filename-safe"), "alias '{bad}' must be rejected");
        }
        doc.assets.clear();
        doc.assets.push(AssetRef { alias: "spark_atlas-2".into(), hash: valid_hash, kind: "texture".into(), grid: Some([1, 1]) });
        assert!(validate(&doc).is_empty(), "safe alias should validate: {:?}", validate(&doc));
    }

    #[test]
    fn unknown_nested_shape_velocity_and_force_fields_are_rejected_on_load() {
        let with_bad_shape = MINIMAL_DOC.replace(
            "\"shape\": { \"kind\": \"point\" }",
            "\"shape\": { \"kind\": \"point\", \"bogus\": 1 }",
        );
        let err = EffectDoc::from_json(&with_bad_shape).unwrap_err().to_string();
        assert!(err.contains("nodes[0].spawn.shape.bogus"), "{err}");

        let with_bad_velocity = MINIMAL_DOC.replace(
            "\"shape\": { \"kind\": \"point\" }",
            "\"shape\": { \"kind\": \"point\" }, \"velocity\": { \"kind\": \"radial\", \"speed\": { \"min\": 1.0, \"max\": 2.0 }, \"bogus\": true }",
        );
        let err = EffectDoc::from_json(&with_bad_velocity).unwrap_err().to_string();
        assert!(err.contains("nodes[0].spawn.velocity.bogus"), "{err}");

        let with_bad_force = MINIMAL_DOC.replace(
            "\"renderer\": { \"kind\": \"sprite\" }",
            "\"forces\": [{ \"kind\": \"gravity\", \"accel\": [0, -9.8, 0], \"bogus\": 1 }],\n            \"renderer\": { \"kind\": \"sprite\" }",
        );
        let err = EffectDoc::from_json(&with_bad_force).unwrap_err().to_string();
        assert!(err.contains("nodes[0].forces[0].bogus"), "{err}");
    }
}
