//! `.wfx.json` v1 effect document: schema, strict validation, canonical JSON and migrations.

pub mod canonical;
pub mod gpu;
pub mod transform;
pub mod validate;

pub use validate::ValidationError;

use serde::{Deserialize, Serialize};
use std::path::Path;
use wanga_core::{Curve1D, CurveKey, Gradient1D, GradientStop, ParamDef, Result, WangaError, SCHEMA_VERSION};

fn default_true() -> bool {
    true
}
fn default_one() -> f32 {
    1.0
}
fn default_long_duration() -> f32 {
    3600.0
}
fn default_quat() -> [f32; 4] {
    [0.0, 0.0, 0.0, 1.0]
}
fn default_scale() -> [f32; 3] {
    [1.0, 1.0, 1.0]
}
fn default_axis_y() -> Axis {
    Axis::Y
}

/// Ribbon / beam trail segment range shared by the validator, renderer, MCP and editor.
/// `0` keeps the renderer default (`DEFAULT_RIBBON_SEGMENTS` / `DEFAULT_BEAM_SEGMENTS`).
pub const MIN_TRAIL_SEGMENTS: u32 = 4;
pub const MAX_TRAIL_SEGMENTS: u32 = 64;
pub const DEFAULT_RIBBON_SEGMENTS: u32 = 18;
pub const DEFAULT_BEAM_SEGMENTS: u32 = 20;
/// Maximum recursive branch depth for `Beam` (the renderer draws `1 + depth * 2` strands).
pub const MAX_BRANCH_DEPTH: u32 = 4;

/// Normalize an edited trail segment count: `0` stays auto (renderer default), other values
/// clamp to `MIN_TRAIL_SEGMENTS..=MAX_TRAIL_SEGMENTS`.
pub fn normalize_trail_segments(value: u32) -> u32 {
    if value == 0 {
        0
    } else {
        value.clamp(MIN_TRAIL_SEGMENTS, MAX_TRAIL_SEGMENTS)
    }
}

/// Normalize an edited branch depth: clamped to `0..=MAX_BRANCH_DEPTH`.
pub fn normalize_branch_depth(value: u32) -> u32 {
    value.min(MAX_BRANCH_DEPTH)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EffectDoc {
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub duration_sec: f32,
    pub fps: u32,
    #[serde(rename = "loop", default = "default_true")]
    pub looping: bool,
    pub seed: u32,
    pub bounds_m: BoundsDoc,
    #[serde(default)]
    pub parameters: Vec<ParamDef>,
    #[serde(default)]
    pub scalability: ScalabilityDoc,
    #[serde(default)]
    pub assets: Vec<AssetRef>,
    pub nodes: Vec<Node>,
    #[serde(default)]
    pub events: Vec<EventDef>,
    #[serde(default)]
    pub audio_cues: Vec<AudioCue>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BoundsDoc {
    pub min: [f32; 3],
    pub max: [f32; 3],
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScalabilityDoc {
    #[serde(default)]
    pub distance_lod_m: DistanceLodDoc,
    #[serde(default)]
    pub tiers: TiersDoc,
}

impl Default for ScalabilityDoc {
    fn default() -> Self {
        Self { distance_lod_m: DistanceLodDoc::default(), tiers: TiersDoc::default() }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DistanceLodDoc {
    #[serde(default = "d_near")]
    pub near: f32,
    #[serde(default = "d_far")]
    pub far: f32,
    #[serde(default = "d_min_scale")]
    pub min_spawn_scale: f32,
}
fn d_near() -> f32 {
    12.0
}
fn d_far() -> f32 {
    60.0
}
fn d_min_scale() -> f32 {
    0.15
}
impl Default for DistanceLodDoc {
    fn default() -> Self {
        Self { near: d_near(), far: d_far(), min_spawn_scale: d_min_scale() }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TierBudget {
    pub max_particles: u32,
    #[serde(default)]
    pub fluid_grid: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TiersDoc {
    #[serde(default = "ultra_default")]
    pub ultra: TierBudget,
    #[serde(default = "standard_default")]
    pub standard: TierBudget,
    #[serde(default = "mobile_default")]
    pub mobile: TierBudget,
    #[serde(default = "fallback_default")]
    pub fallback: TierBudget,
}
fn ultra_default() -> TierBudget {
    TierBudget { max_particles: 2_500_000, fluid_grid: 128 }
}
fn standard_default() -> TierBudget {
    TierBudget { max_particles: 500_000, fluid_grid: 64 }
}
fn mobile_default() -> TierBudget {
    TierBudget { max_particles: 50_000, fluid_grid: 0 }
}
fn fallback_default() -> TierBudget {
    TierBudget { max_particles: 10_000, fluid_grid: 0 }
}
impl Default for TiersDoc {
    fn default() -> Self {
        Self { ultra: ultra_default(), standard: standard_default(), mobile: mobile_default(), fallback: fallback_default() }
    }
}

/// Scalability tier selector. Ultra is the authored capacity; lower tiers clamp the total
/// live particle capacity of the enabled emitters to the tier's `max_particles` budget.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScalabilityTier {
    #[default]
    Ultra,
    Standard,
    Mobile,
    Fallback,
}

impl ScalabilityTier {
    pub const ALL: [ScalabilityTier; 4] = [
        ScalabilityTier::Ultra,
        ScalabilityTier::Standard,
        ScalabilityTier::Mobile,
        ScalabilityTier::Fallback,
    ];

    pub fn from_u32(value: u32) -> Option<Self> {
        match value {
            0 => Some(ScalabilityTier::Ultra),
            1 => Some(ScalabilityTier::Standard),
            2 => Some(ScalabilityTier::Mobile),
            3 => Some(ScalabilityTier::Fallback),
            _ => None,
        }
    }

    pub fn as_u32(self) -> u32 {
        match self {
            ScalabilityTier::Ultra => 0,
            ScalabilityTier::Standard => 1,
            ScalabilityTier::Mobile => 2,
            ScalabilityTier::Fallback => 3,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            ScalabilityTier::Ultra => "ULTRA",
            ScalabilityTier::Standard => "STANDARD",
            ScalabilityTier::Mobile => "MOBILE",
            ScalabilityTier::Fallback => "FALLBACK",
        }
    }

    pub fn budget(self, tiers: &TiersDoc) -> u32 {
        match self {
            ScalabilityTier::Ultra => tiers.ultra.max_particles,
            ScalabilityTier::Standard => tiers.standard.max_particles,
            ScalabilityTier::Mobile => tiers.mobile.max_particles,
            ScalabilityTier::Fallback => tiers.fallback.max_particles,
        }
    }
}

/// Per-enabled-emitter capacities clamped so their total does not exceed `budget`.
/// The returned vector is ordered like [`EffectDoc::enabled_emitters`]. When the authored
/// total already fits, capacities are unchanged. When it does not, active emitters share
/// the budget proportionally to their authored capacity (each active emitter gets at least
/// one slot while budget allows; if `budget` is smaller than the number of active emitters,
/// the first `budget` active emitters get one slot and the rest get zero).
pub fn scaled_capacities(doc: &EffectDoc, budget: u32) -> Vec<u32> {
    let caps: Vec<u32> = doc.enabled_emitters().iter().map(|em| em.capacity).collect();
    let total: u64 = caps.iter().map(|&c| c as u64).sum();
    if total <= budget as u64 {
        return caps;
    }
    let mut out = vec![0u32; caps.len()];
    if budget == 0 {
        return out;
    }
    let active: Vec<usize> = caps.iter().enumerate().filter(|(_, &c)| c > 0).map(|(i, _)| i).collect();
    if active.is_empty() {
        return out;
    }
    let base_count = active.len().min(budget as usize);
    for &i in active.iter().take(base_count) {
        out[i] = 1;
    }
    let remaining = budget as u64 - base_count as u64;
    if remaining > 0 {
        let active_total: u64 = active.iter().map(|&i| caps[i] as u64).sum();
        for &i in &active {
            if out[i] == 0 {
                continue;
            }
            let share = (caps[i] as u64 * remaining) / active_total.max(1);
            out[i] = out[i].saturating_add(share as u32);
        }
        let mut used: u64 = out.iter().map(|&c| c as u64).sum();
        for &i in &active {
            if used >= budget as u64 {
                break;
            }
            if out[i] > 0 {
                out[i] += 1;
                used += 1;
            }
        }
    }
    out
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AssetRef {
    pub alias: String,
    pub hash: String,
    /// `texture` (random frame per particle) or `flipbook` (lifetime-mapped frames);
    /// other kinds are forward-compatible placeholders.
    pub kind: String,
    /// Flipbook / sprite-sheet grid as `[cols, rows]`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub grid: Option<[u32; 2]>,
}

impl AssetRef {
    /// Frames in the atlas (`cols * rows`).
    pub fn frame_count(&self) -> u32 {
        self.grid.map(|[c, r]| c.max(1) * r.max(1)).unwrap_or(1)
    }

    pub fn is_texture(&self) -> bool {
        self.kind == "texture" || self.kind == "flipbook"
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Node {
    Emitter(EmitterNode),
}

impl Node {
    pub fn id(&self) -> &str {
        match self {
            Node::Emitter(e) => &e.id,
        }
    }
    pub fn name(&self) -> &str {
        match self {
            Node::Emitter(e) => &e.name,
        }
    }
    pub fn as_emitter(&self) -> Option<&EmitterNode> {
        match self {
            Node::Emitter(e) => Some(e),
        }
    }
    pub fn as_emitter_mut(&mut self) -> Option<&mut EmitterNode> {
        match self {
            Node::Emitter(e) => Some(e),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EmitterNode {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub parent: Option<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub locked: bool,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default)]
    pub sim_space: SimSpace,
    pub capacity: u32,
    #[serde(default)]
    pub emitter_seed: u32,
    #[serde(default)]
    pub origin: [f32; 3],
    #[serde(default = "default_quat")]
    pub rotation_quat: [f32; 4],
    #[serde(default = "default_scale")]
    pub scale: [f32; 3],
    pub spawn: SpawnConfig,
    #[serde(default)]
    pub forces: Vec<ForceConfig>,
    pub renderer: RendererConfig,
}

impl EmitterNode {
    pub fn origin_vec(&self) -> wanga_core::Vec3 {
        wanga_core::Vec3::from_array(self.origin)
    }

    pub fn curve(&self, curve: &Option<Vec<CurveKey>>) -> Option<Curve1D> {
        curve.as_ref().map(|k| Curve1D::new(k.clone()))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SimSpace {
    #[default]
    World,
    Local,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SpawnConfig {
    #[serde(default)]
    pub mode: SpawnMode,
    #[serde(default)]
    pub rate: f32,
    #[serde(default)]
    pub bursts: Vec<Burst>,
    #[serde(default)]
    pub start_sec: f32,
    #[serde(default = "default_long_duration")]
    pub duration_sec: f32,
    pub shape: ShapeConfig,
    pub lifetime: RangeF,
    pub size: RangeF,
    #[serde(default)]
    pub velocity: VelocityConfig,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpawnMode {
    #[default]
    Rate,
    Burst,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Burst {
    pub time: f32,
    pub count: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RangeF {
    pub min: f32,
    pub max: f32,
}

impl RangeF {
    pub const fn new(min: f32, max: f32) -> Self {
        Self { min, max }
    }
    pub fn lerp(&self, t: f32) -> f32 {
        self.min + (self.max - self.min) * t
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Axis {
    X,
    Y,
    Z,
}

impl Axis {
    pub fn vec(self) -> [f32; 3] {
        match self {
            Axis::X => [1.0, 0.0, 0.0],
            Axis::Y => [0.0, 1.0, 0.0],
            Axis::Z => [0.0, 0.0, 1.0],
        }
    }
    pub fn code(self) -> u32 {
        match self {
            Axis::X => 0,
            Axis::Y => 1,
            Axis::Z => 2,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ShapeConfig {
    Point,
    Sphere { radius: f32 },
    SphereShell { radius: f32 },
    Box { half_extents: [f32; 3] },
    Ring {
        radius: f32,
        #[serde(default = "d_ring_thickness")]
        thickness: f32,
        #[serde(default = "d_axis_z")]
        axis: Axis,
    },
    Cylinder {
        radius: f32,
        height: f32,
        #[serde(default = "default_axis_y")]
        axis: Axis,
    },
    Cone {
        radius: f32,
        height: f32,
        #[serde(default = "d_cone_angle")]
        angle: f32,
        #[serde(default = "default_axis_y")]
        axis: Axis,
    },
    Torus {
        major_radius: f32,
        minor_radius: f32,
        #[serde(default = "default_axis_y")]
        axis: Axis,
    },
    Helix {
        radius: f32,
        height: f32,
        #[serde(default = "d_helix_turns")]
        turns: f32,
        #[serde(default = "d_ring_thickness")]
        thickness: f32,
        #[serde(default = "default_axis_y")]
        axis: Axis,
    },
}
fn d_ring_thickness() -> f32 {
    0.05
}
fn d_axis_z() -> Axis {
    Axis::Z
}
fn d_cone_angle() -> f32 {
    0.45
}
fn d_helix_turns() -> f32 {
    2.5
}

impl ShapeConfig {
    pub fn code(&self) -> u32 {
        match self {
            ShapeConfig::Point => 0,
            ShapeConfig::Sphere { .. } => 1,
            ShapeConfig::SphereShell { .. } => 2,
            ShapeConfig::Box { .. } => 3,
            ShapeConfig::Ring { .. } => 4,
            ShapeConfig::Cylinder { .. } => 5,
            ShapeConfig::Cone { .. } => 6,
            ShapeConfig::Torus { .. } => 7,
            ShapeConfig::Helix { .. } => 8,
        }
    }
    pub fn axis_code(&self) -> u32 {
        match self {
            ShapeConfig::Ring { axis, .. }
            | ShapeConfig::Cylinder { axis, .. }
            | ShapeConfig::Cone { axis, .. }
            | ShapeConfig::Torus { axis, .. }
            | ShapeConfig::Helix { axis, .. } => axis.code(),
            _ => 2,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum VelocityConfig {
    Radial { speed: RangeF },
    Directional {
        direction: [f32; 3],
        speed: RangeF,
        #[serde(default = "d_spread")]
        spread: f32,
        #[serde(default)]
        jitter: f32,
    },
    Orbit {
        axis: [f32; 3],
        speed: RangeF,
        #[serde(default = "d_zero_range")]
        radial_speed: RangeF,
    },
    Random { speed: RangeF },
}

fn d_spread() -> f32 {
    0.5
}
fn d_zero_range() -> RangeF {
    RangeF::new(0.0, 0.0)
}

impl Default for VelocityConfig {
    fn default() -> Self {
        VelocityConfig::Radial { speed: RangeF::new(1.0, 2.0) }
    }
}

impl VelocityConfig {
    pub fn code(&self) -> u32 {
        match self {
            VelocityConfig::Radial { .. } => 0,
            VelocityConfig::Directional { .. } => 1,
            VelocityConfig::Orbit { .. } => 2,
            VelocityConfig::Random { .. } => 3,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ForceConfig {
    Gravity { accel: [f32; 3] },
    Drag { per_sec: f32 },
    Vortex {
        axis: [f32; 3],
        center: [f32; 3],
        strength: f32,
        radius: f32,
    },
    Attractor {
        center: [f32; 3],
        strength: f32,
        radius: f32,
    },
    CurlNoise {
        strength: f32,
        frequency: f32,
        speed: f32,
    },
    ColliderPlane {
        y: f32,
        #[serde(default = "d_bounce")]
        bounce: f32,
        #[serde(default = "d_friction")]
        friction: f32,
    },
    ColliderSphere {
        center: [f32; 3],
        radius: f32,
        #[serde(default = "d_bounce")]
        bounce: f32,
        #[serde(default = "d_friction")]
        friction: f32,
    },
    SwirlField {
        axis: [f32; 3],
        center: [f32; 3],
        spin: f32,
        pull: f32,
        lift: f32,
        radius: f32,
    },
}
fn d_bounce() -> f32 {
    0.6
}
fn d_friction() -> f32 {
    0.15
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RendererKind {
    #[default]
    Sprite,
    Ribbon,
    Beam,
    Mesh,
}

impl RendererKind {
    pub const ALL: [RendererKind; 4] = [
        RendererKind::Sprite,
        RendererKind::Ribbon,
        RendererKind::Beam,
        RendererKind::Mesh,
    ];

    pub fn label(self) -> &'static str {
        match self {
            RendererKind::Sprite => "Sprite",
            RendererKind::Ribbon => "Ribbon Trail",
            RendererKind::Beam => "3D Beam / Arc",
            RendererKind::Mesh => "3D Instanced Mesh",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MeshKind {
    #[default]
    Orb,
    Crystal,
    Block,
    Ring,
    Tentacle,
    Monolith,
    Torus,
}

impl MeshKind {
    pub const ALL: [MeshKind; 7] = [
        MeshKind::Orb,
        MeshKind::Crystal,
        MeshKind::Block,
        MeshKind::Ring,
        MeshKind::Tentacle,
        MeshKind::Monolith,
        MeshKind::Torus,
    ];

    pub fn code(self) -> u32 {
        match self {
            MeshKind::Orb => 0,
            MeshKind::Crystal => 1,
            MeshKind::Block => 2,
            MeshKind::Ring => 3,
            MeshKind::Tentacle => 4,
            MeshKind::Monolith => 5,
            MeshKind::Torus => 6,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            MeshKind::Orb => "Iridescent Orb",
            MeshKind::Crystal => "Faceted Crystal",
            MeshKind::Block => "Metallic Block",
            MeshKind::Ring => "Orbital Ring",
            MeshKind::Tentacle => "Organic Tendril",
            MeshKind::Monolith => "Sculpted Form",
            MeshKind::Torus => "Energy Torus",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Alignment {
    #[default]
    Billboard,
    Velocity,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpriteShape {
    #[default]
    Glow,
    Spark,
    Star,
    Shard,
    Petal,
    Smoke,
    Ring,
    Rune,
    Bolt,
    Orb,
    Prism,
    Caustic,
    Contour,
}

impl SpriteShape {
    pub const ALL: [SpriteShape; 13] = [
        SpriteShape::Glow,
        SpriteShape::Spark,
        SpriteShape::Star,
        SpriteShape::Shard,
        SpriteShape::Petal,
        SpriteShape::Smoke,
        SpriteShape::Ring,
        SpriteShape::Rune,
        SpriteShape::Bolt,
        SpriteShape::Orb,
        SpriteShape::Prism,
        SpriteShape::Caustic,
        SpriteShape::Contour,
    ];

    pub fn code(self) -> f32 {
        match self {
            SpriteShape::Glow => 0.0,
            SpriteShape::Spark => 1.0,
            SpriteShape::Star => 2.0,
            SpriteShape::Shard => 3.0,
            SpriteShape::Petal => 4.0,
            SpriteShape::Smoke => 5.0,
            SpriteShape::Ring => 6.0,
            SpriteShape::Rune => 7.0,
            SpriteShape::Bolt => 8.0,
            SpriteShape::Orb => 9.0,
            SpriteShape::Prism => 10.0,
            SpriteShape::Caustic => 11.0,
            SpriteShape::Contour => 12.0,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            SpriteShape::Glow => "Soft Glow",
            SpriteShape::Spark => "Plasma Spark",
            SpriteShape::Star => "Gleam Star",
            SpriteShape::Shard => "Crystal Shard",
            SpriteShape::Petal => "Blossom Petal",
            SpriteShape::Smoke => "Wispy Smoke",
            SpriteShape::Ring => "Shock Ring",
            SpriteShape::Rune => "Arcane Rune",
            SpriteShape::Bolt => "Spectral Bolt",
            SpriteShape::Orb => "Liquid Chrome Orb",
            SpriteShape::Prism => "Metallic Prism",
            SpriteShape::Caustic => "Chromatic Caustic",
            SpriteShape::Contour => "Contour Isoline",
        }
    }
}

/// Number of procedural sprite shape codes (`0..=SPRITE_SHAPE_COUNT - 1`).
pub const SPRITE_SHAPE_COUNT: u32 = SpriteShape::ALL.len() as u32;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BlendMode {
    #[default]
    Additive,
    Alpha,
}

/// Optional Material Lab surface & optical settings saved alongside `material_wgsl` on a
/// mesh emitter. Mirrors only the parameters that affect the rendered effect (preview-only
/// studio lighting, tonemap and mesh choices stay in Material Lab). Saved as a complete
/// snapshot; fields omitted in hand-written JSON fall back to `MaterialOptical::default()`,
/// not to per-material catalog values.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct MaterialOptical {
    pub uv_scale: f32,
    pub relief: f32,
    pub roughness_mult: f32,
    pub metallic_bias: f32,
    pub clearcoat: f32,
    pub clearcoat_rough: f32,
    pub sheen: f32,
    pub iridescence: f32,
    pub film_thickness_nm: f32,
    pub transmission: f32,
    pub ior: f32,
    pub dispersion: f32,
    pub sss: f32,
    pub emissive_gain: f32,
    pub anim_speed: f32,
}

impl Default for MaterialOptical {
    fn default() -> Self {
        Self {
            uv_scale: 1.0,
            relief: 1.0,
            roughness_mult: 1.0,
            metallic_bias: 0.0,
            clearcoat: 0.0,
            clearcoat_rough: 0.16,
            sheen: 0.0,
            iridescence: 0.0,
            film_thickness_nm: 480.0,
            transmission: 0.0,
            ior: 1.5,
            dispersion: 0.0,
            sss: 0.0,
            emissive_gain: 1.0,
            anim_speed: 1.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RendererConfig {
    pub kind: RendererKind,
    #[serde(default)]
    pub sprite: SpriteShape,
    /// Optional custom texture asset alias (overrides `sprite` while the texture is loaded).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub texture: Option<String>,
    /// Procedural 3D mesh primitive used when `kind == RendererKind::Mesh`.
    #[serde(default, skip_serializing_if = "is_default_mesh")]
    pub mesh: MeshKind,
    /// Optional procedural PBR/optical material id from `wanga-material` (1..=64 chars).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub material: Option<String>,
    /// Optional custom WGSL `fn user_surface(p: vec2<f32>, t: f32) -> Surface` shader body
    /// (from Material Lab live code or Prompt-to-Material synthesis).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub material_wgsl: Option<String>,
    /// Optional Material Lab surface & optical overrides bound to this emitter's material.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub material_optical: Option<MaterialOptical>,
    /// Segment count for `Ribbon` and `Beam` renderers: 0 = renderer default (Ribbon 18,
    /// Beam 20), otherwise 4..=64 (`MIN_TRAIL_SEGMENTS..=MAX_TRAIL_SEGMENTS`).
    #[serde(default, skip_serializing_if = "is_zero_u32")]
    pub trail_segments: u32,
    /// Recursive branch depth for `Beam` lightning renderers (0..=4, `MAX_BRANCH_DEPTH`).
    #[serde(default, skip_serializing_if = "is_zero_u32")]
    pub branch_depth: u32,
    /// Chromatic spectral dispersion / thin-film iridescence intensity (0..=4).
    #[serde(default, skip_serializing_if = "is_zero_f32")]
    pub dispersion: f32,
    #[serde(default)]
    pub alignment: Alignment,
    #[serde(default)]
    pub blend: BlendMode,
    #[serde(default = "default_one")]
    pub size_scale: f32,
    #[serde(default)]
    pub stretch: f32,
    #[serde(default = "d_white")]
    pub color: [f32; 4],
    #[serde(default)]
    pub color_over_life: Vec<GradientStop>,
    #[serde(default)]
    pub size_over_life: Vec<CurveKey>,
    #[serde(default = "default_one")]
    pub emissive: f32,
    #[serde(default = "d_softness")]
    pub softness: f32,
}
fn is_default_mesh(m: &MeshKind) -> bool {
    *m == MeshKind::Orb
}
fn is_zero_u32(v: &u32) -> bool {
    *v == 0
}
fn is_zero_f32(v: &f32) -> bool {
    *v == 0.0
}
fn d_white() -> [f32; 4] {
    [1.0, 1.0, 1.0, 1.0]
}
fn d_softness() -> f32 {
    0.65
}

impl RendererConfig {
    pub fn gradient(&self) -> Gradient1D {
        if self.color_over_life.is_empty() {
            Gradient1D::new(vec![GradientStop { t: 0.0, color: self.color }, GradientStop { t: 1.0, color: self.color }])
        } else {
            Gradient1D::new(self.color_over_life.clone())
        }
    }

    pub fn size_curve(&self) -> Curve1D {
        if self.size_over_life.is_empty() {
            Curve1D::new(vec![CurveKey { t: 0.0, v: 1.0 }, CurveKey { t: 1.0, v: 0.0 }])
        } else {
            Curve1D::new(self.size_over_life.clone())
        }
    }

    /// Effective Ribbon/Beam segment count: `0` picks the renderer default (Ribbon 18, Beam 20),
    /// otherwise the value clamps to `MIN_TRAIL_SEGMENTS..=MAX_TRAIL_SEGMENTS`.
    pub fn effective_trail_segments(&self) -> u32 {
        if self.trail_segments == 0 {
            if self.kind == RendererKind::Beam {
                DEFAULT_BEAM_SEGMENTS
            } else {
                DEFAULT_RIBBON_SEGMENTS
            }
        } else {
            self.trail_segments.clamp(MIN_TRAIL_SEGMENTS, MAX_TRAIL_SEGMENTS)
        }
    }

    /// Branch depth clamped to `0..=MAX_BRANCH_DEPTH`.
    pub fn effective_branch_depth(&self) -> u32 {
        self.branch_depth.min(MAX_BRANCH_DEPTH)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EventDef {
    pub name: String,
    #[serde(default)]
    pub payload: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AudioCue {
    pub id: String,
    pub asset: String,
    pub at_sec: f32,
    #[serde(default)]
    pub gain_db: f32,
    #[serde(default)]
    pub pitch_semi: f32,
    #[serde(default = "default_true")]
    pub spatial: bool,
}

impl EffectDoc {
    pub fn from_json(text: &str) -> Result<Self> {
        validate::reject_unknown_nested_fields(text)
            .map_err(|e| WangaError::Invalid(e.to_string()))?;
        let doc: EffectDoc = serde_json::from_str(text)
            .map_err(|e| WangaError::Invalid(format!("JSON parse error: {e}")))?;
        doc.validate()?;
        Ok(doc)
    }

    pub fn load(path: &Path) -> Result<Self> {
        let text = std::fs::read_to_string(path)?;
        Self::from_json(&text)
    }

    /// Strict validation. Returns every error found, not only the first.
    pub fn validate(&self) -> Result<()> {
        let errs = validate::validate(self);
        if errs.is_empty() {
            Ok(())
        } else {
            let joined = errs.iter().map(|e| e.to_string()).collect::<Vec<_>>().join("; ");
            Err(WangaError::Invalid(joined))
        }
    }

    pub fn to_canonical_json(&self) -> Result<String> {
        canonical::to_canonical_json(self)
    }

    /// Apply sequential migrations and enforce the current schema version.
    pub fn migrate(mut self) -> Result<Self> {
        if self.schema_version == 0 {
            self.schema_version = 1;
        }
        if self.schema_version != SCHEMA_VERSION {
            return Err(WangaError::Invalid(format!(
                "unsupported schema_version {} (expected {})",
                self.schema_version, SCHEMA_VERSION
            )));
        }
        Ok(self)
    }

    pub fn emitters(&self) -> Vec<&EmitterNode> {
        self.nodes.iter().filter_map(|n| n.as_emitter()).collect()
    }

    pub fn enabled_emitters(&self) -> Vec<&EmitterNode> {
        self.emitters().into_iter().filter(|e| e.enabled).collect()
    }

    pub fn emitter(&self, id: &str) -> Option<&EmitterNode> {
        self.nodes.iter().filter_map(|n| n.as_emitter()).find(|e| e.id == id)
    }

    pub fn emitter_mut(&mut self, id: &str) -> Option<&mut EmitterNode> {
        self.nodes.iter_mut().filter_map(|n| n.as_emitter_mut()).find(|e| e.id == id)
    }

    pub fn asset(&self, alias: &str) -> Option<&AssetRef> {
        self.assets.iter().find(|a| a.alias == alias)
    }

    /// Resolve an emitter's bound texture asset, when the alias exists in `assets`.
    pub fn emitter_texture(&self, em: &EmitterNode) -> Option<&AssetRef> {
        let alias = em.renderer.texture.as_deref()?;
        self.asset(alias).filter(|a| a.is_texture())
    }

    pub fn total_capacity(&self) -> u32 {
        self.enabled_emitters().iter().map(|e| e.capacity).sum()
    }
}

#[cfg(test)]
mod tier_tests {
    use super::*;

    fn doc_with_caps(caps: &[u32]) -> EffectDoc {
        let nodes: Vec<serde_json::Value> = caps
            .iter()
            .enumerate()
            .map(|(i, cap)| {
                serde_json::json!({
                    "kind": "emitter", "id": format!("e{i}"), "name": format!("E{i}"),
                    "capacity": cap,
                    "spawn": { "shape": { "kind": "point" }, "lifetime": { "min": 1, "max": 1 }, "size": { "min": 1, "max": 1 } },
                    "renderer": { "kind": "sprite" }
                })
            })
            .collect();
        serde_json::from_value(serde_json::json!({
            "schema_version": 1, "id": "tier", "name": "Tier", "duration_sec": 1, "fps": 60,
            "seed": 1, "bounds_m": { "min": [-1, -1, -1], "max": [1, 1, 1] }, "nodes": nodes
        }))
        .expect("tier test doc")
    }

    #[test]
    fn scaled_capacities_keep_authored_values_when_budget_fits() {
        let doc = doc_with_caps(&[1000, 500]);
        assert_eq!(scaled_capacities(&doc, 1500), vec![1000, 500]);
        assert_eq!(scaled_capacities(&doc, 4000), vec![1000, 500]);
    }

    #[test]
    fn scaled_capacities_clamp_total_to_budget_and_preserve_order() {
        let doc = doc_with_caps(&[3000, 1000, 0, 4000]);
        for budget in [1u32, 2, 3, 10, 100, 1000, 8000] {
            let caps = scaled_capacities(&doc, budget);
            assert_eq!(caps.len(), 4, "one entry per enabled emitter");
            let total: u32 = caps.iter().sum();
            assert!(total <= budget, "budget {budget}: caps {caps:?} total {total}");
            if budget >= 3 {
                assert!(caps.iter().filter(|c| **c > 0).count() >= 3.min(3), "budget {budget}: {caps:?}");
            }
        }
        let caps = scaled_capacities(&doc, 8000);
        assert_eq!(caps.iter().sum::<u32>(), 8000);
        assert!(caps[0] > caps[1] && caps[3] > caps[1] && caps[2] == 0, "{caps:?}");
        assert_eq!(scaled_capacities(&doc, 0), vec![0, 0, 0, 0]);
        let tiny = scaled_capacities(&doc, 2);
        assert_eq!(tiny, vec![1, 1, 0, 0]);
    }

    #[test]
    fn tier_budget_reads_the_selected_tier() {
        let doc = doc_with_caps(&[100]);
        assert_eq!(ScalabilityTier::Ultra.budget(&doc.scalability.tiers), 2_500_000);
        assert_eq!(ScalabilityTier::Fallback.budget(&doc.scalability.tiers), 10_000);
        assert_eq!(ScalabilityTier::from_u32(2), Some(ScalabilityTier::Mobile));
        assert_eq!(ScalabilityTier::from_u32(9), None);
    }
}
