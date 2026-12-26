//! Wanga VFX asset library (data only, no UI or GPU dependencies): 10 cinema-grade
//! multi-emitter presets (3D PBR meshes, ribbons, spectral branching beams, orbital wireframes),
//! 39 categorized composable VFX parts, 13 procedural sprite assets, 8 HDR material palettes,
//! offline Prompt-to-VFX synthesis, and user-saved custom parts persisted as JSON.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use wanga_core::{CurveKey, GradientStop, ParamDef, ParamKind, ParamValue, SCHEMA_VERSION};
use wanga_format::{
    Alignment, Axis, BlendMode, BoundsDoc, Burst, EffectDoc, EmitterNode, ForceConfig as F,
    MeshKind, Node, RangeF, RendererConfig, RendererKind, ScalabilityDoc, ShapeConfig as S,
    SimSpace, SpawnConfig, SpawnMode, SpriteShape, VelocityConfig as V,
};

pub const EMBEDDED_KINETIC_BURST: &str = include_str!("../../../examples/kinetic_burst_04.wfx.json");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PartCategory {
    All,
    Light,
    Motion,
    Nature,
    Magic,
    Electric,
    Fire,
    Atmosphere,
}

impl PartCategory {
    pub const FILTERS: [PartCategory; 8] = [
        PartCategory::All,
        PartCategory::Light,
        PartCategory::Motion,
        PartCategory::Nature,
        PartCategory::Magic,
        PartCategory::Electric,
        PartCategory::Fire,
        PartCategory::Atmosphere,
    ];

    pub fn label(self) -> &'static str {
        match self {
            PartCategory::All => "ALL",
            PartCategory::Light => "LIGHT",
            PartCategory::Motion => "MOTION",
            PartCategory::Nature => "NATURE",
            PartCategory::Magic => "MAGIC",
            PartCategory::Electric => "ELECTRIC",
            PartCategory::Fire => "FIRE",
            PartCategory::Atmosphere => "ATMOS",
        }
    }

    /// Categories offered when saving a custom part (`All` is a filter only).
    pub const SAVE_CATEGORIES: [PartCategory; 7] = [
        PartCategory::Light,
        PartCategory::Motion,
        PartCategory::Nature,
        PartCategory::Magic,
        PartCategory::Electric,
        PartCategory::Fire,
        PartCategory::Atmosphere,
    ];

    /// Accent colour as plain RGB (the editor maps these to its theme tokens).
    pub fn accent_rgb(self) -> [u8; 3] {
        match self {
            PartCategory::All => [0x94, 0x9E, 0xAE],
            PartCategory::Light => [0xEA, 0xB3, 0x08],
            PartCategory::Motion => [0x38, 0xBD, 0xF8],
            PartCategory::Nature => [0x22, 0xC5, 0x5E],
            PartCategory::Magic => [0xA8, 0x55, 0xF7],
            PartCategory::Electric => [0x06, 0xB6, 0xD4],
            PartCategory::Fire => [0xF9, 0x73, 0x16],
            PartCategory::Atmosphere => [0x94, 0xA3, 0xB8],
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ComposeMode {
    Append,
    Replace,
    New,
}

#[derive(Debug, Clone, Copy)]
pub struct ComposeOpts {
    pub scale: f32,
    pub emissive: f32,
    pub start_delay: f32,
}

impl Default for ComposeOpts {
    fn default() -> Self {
        Self { scale: 1.0, emissive: 1.0, start_delay: 0.0 }
    }
}

pub struct PresetEntry {
    pub id: &'static str,
    pub name: &'static str,
    pub category: PartCategory,
    pub tagline: &'static str,
    pub preview_time: f32,
    pub preview_dist: f32,
    pub build: fn() -> EffectDoc,
}

pub struct PartEntry {
    pub id: &'static str,
    pub name: &'static str,
    pub category: PartCategory,
    pub tagline: &'static str,
    pub preview_time: f32,
    pub preview_dist: f32,
    pub build: fn() -> Vec<EmitterNode>,
}

pub struct SpriteAsset {
    pub id: &'static str,
    pub shape: SpriteShape,
    pub tagline: &'static str,
    pub preview_color: [f32; 4],
    pub preview_blend: BlendMode,
    pub preview_softness: f32,
}

pub struct PaletteAsset {
    pub name: &'static str,
    pub tagline: &'static str,
    pub blend: BlendMode,
    pub emissive: f32,
    pub stops: &'static [(f32, [f32; 4])],
}

pub const SPRITE_ASSETS: &[SpriteAsset] = &[
    SpriteAsset { id: "glow", shape: SpriteShape::Glow, tagline: "Soft radial HDR bloom", preview_color: [2.4, 1.45, 0.45, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.72 },
    SpriteAsset { id: "spark", shape: SpriteShape::Spark, tagline: "Incandescent streak needle", preview_color: [2.8, 1.6, 0.45, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.35 },
    SpriteAsset { id: "star", shape: SpriteShape::Star, tagline: "8-ray diffraction star flare", preview_color: [1.8, 2.3, 2.9, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.45 },
    SpriteAsset { id: "shard", shape: SpriteShape::Shard, tagline: "Faceted crystal & debris", preview_color: [0.85, 2.1, 2.8, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.25 },
    SpriteAsset { id: "petal", shape: SpriteShape::Petal, tagline: "Notched organic petal", preview_color: [2.5, 1.05, 1.45, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.45 },
    SpriteAsset { id: "smoke", shape: SpriteShape::Smoke, tagline: "3-octave fBM billow cloud", preview_color: [0.34, 0.38, 0.5, 0.8], preview_blend: BlendMode::Alpha, preview_softness: 0.85 },
    SpriteAsset { id: "ring", shape: SpriteShape::Ring, tagline: "Shockwave & energy ripple", preview_color: [0.55, 2.2, 2.8, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.35 },
    SpriteAsset { id: "rune", shape: SpriteShape::Rune, tagline: "Sacred-geometry arcane sigil", preview_color: [2.6, 1.9, 0.65, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.3 },
    SpriteAsset { id: "bolt", shape: SpriteShape::Bolt, tagline: "Spectral high-voltage arc", preview_color: [1.3, 2.2, 3.0, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.25 },
    SpriteAsset { id: "orb", shape: SpriteShape::Orb, tagline: "3D raycast iridescent liquid orb", preview_color: [1.1, 1.35, 1.85, 1.0], preview_blend: BlendMode::Alpha, preview_softness: 0.2 },
    SpriteAsset { id: "prism", shape: SpriteShape::Prism, tagline: "Beveled metallic/crystal prism", preview_color: [1.45, 1.75, 2.35, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.22 },
    SpriteAsset { id: "caustic", shape: SpriteShape::Caustic, tagline: "Chromatic RGB Voronoi caustic", preview_color: [0.55, 2.1, 2.5, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.3 },
    SpriteAsset { id: "contour", shape: SpriteShape::Contour, tagline: "Glowing topographic isoline wave", preview_color: [2.4, 1.65, 0.42, 1.0], preview_blend: BlendMode::Additive, preview_softness: 0.28 },
];

pub const PALETTES: &[PaletteAsset] = &[
    PaletteAsset {
        name: "Solar Plasma",
        tagline: "White-gold core to deep crimson",
        blend: BlendMode::Additive,
        emissive: 1.0,
        stops: &[(0.0, [2.4, 1.8, 0.85, 1.0]), (0.35, [2.1, 0.78, 0.14, 0.88]), (0.75, [1.25, 0.2, 0.04, 0.55]), (1.0, [0.35, 0.04, 0.02, 0.0])],
    },
    PaletteAsset {
        name: "Cryo Ice",
        tagline: "Glacial frost white to cobalt",
        blend: BlendMode::Additive,
        emissive: 1.0,
        stops: &[(0.0, [1.5, 2.3, 2.6, 1.0]), (0.4, [0.42, 1.35, 2.3, 0.86]), (0.78, [0.16, 0.48, 1.75, 0.5]), (1.0, [0.06, 0.14, 0.75, 0.0])],
    },
    PaletteAsset {
        name: "Arcane Void",
        tagline: "Ultraviolet plasma & magenta",
        blend: BlendMode::Additive,
        emissive: 1.0,
        stops: &[(0.0, [1.7, 0.95, 2.6, 1.0]), (0.4, [1.05, 0.36, 2.35, 0.86]), (0.75, [0.42, 0.16, 1.65, 0.5]), (1.0, [0.14, 0.05, 0.75, 0.0])],
    },
    PaletteAsset {
        name: "Emerald Spirit",
        tagline: "Mint bioluminescence to teal",
        blend: BlendMode::Additive,
        emissive: 1.0,
        stops: &[(0.0, [1.2, 2.4, 1.85, 1.0]), (0.42, [0.18, 1.95, 1.55, 0.85]), (0.78, [0.08, 0.85, 1.55, 0.48]), (1.0, [0.04, 0.25, 0.75, 0.0])],
    },
    PaletteAsset {
        name: "Sakura Rose",
        tagline: "Blossom pink with warm sunlit edge",
        blend: BlendMode::Additive,
        emissive: 0.85,
        stops: &[(0.0, [2.2, 1.35, 1.6, 1.0]), (0.45, [2.0, 0.52, 0.92, 0.86]), (0.8, [1.35, 0.22, 0.55, 0.48]), (1.0, [0.55, 0.08, 0.28, 0.0])],
    },
    PaletteAsset {
        name: "Volcanic Ember",
        tagline: "Molten amber to dark cinder",
        blend: BlendMode::Additive,
        emissive: 1.05,
        stops: &[(0.0, [2.5, 1.75, 0.52, 1.0]), (0.38, [2.0, 0.55, 0.08, 0.86]), (0.75, [0.95, 0.14, 0.03, 0.5]), (1.0, [0.25, 0.03, 0.01, 0.0])],
    },
    PaletteAsset {
        name: "High-Voltage Cyan",
        tagline: "Arc-flash white to electric blue",
        blend: BlendMode::Additive,
        emissive: 1.15,
        stops: &[(0.0, [2.4, 2.55, 2.8, 1.0]), (0.35, [0.55, 1.75, 2.6, 0.9]), (0.75, [0.3, 0.48, 2.1, 0.52]), (1.0, [0.12, 0.16, 1.0, 0.0])],
    },
    PaletteAsset {
        name: "Volumetric Ash",
        tagline: "Alpha-blended slate storm smoke",
        blend: BlendMode::Alpha,
        emissive: 0.48,
        stops: &[(0.0, [0.55, 0.62, 0.78, 0.0]), (0.28, [0.42, 0.48, 0.64, 0.34]), (0.72, [0.24, 0.28, 0.38, 0.24]), (1.0, [0.12, 0.14, 0.2, 0.0])],
    },
];

// ---------------------------------------------------------------------------
// Emitter builder helpers
// ---------------------------------------------------------------------------

fn grad(stops: &[(f32, [f32; 4])]) -> Vec<GradientStop> {
    stops.iter().map(|&(t, color)| GradientStop { t, color }).collect()
}

fn curve(keys: &[(f32, f32)]) -> Vec<CurveKey> {
    keys.iter().map(|&(t, v)| CurveKey { t, v }).collect()
}

fn default_params() -> Vec<ParamDef> {
    vec![
        ParamDef { name: "intensity".into(), kind: ParamKind::F32, default: ParamValue::F32(1.0), min: Some(0.0), max: Some(4.0) },
        ParamDef { name: "tint".into(), kind: ParamKind::Color, default: ParamValue::Color([1.0; 4]), min: None, max: None },
    ]
}

fn make_doc(id: &str, name: &str, desc: &str, duration: f32, seed: u32, emitters: Vec<EmitterNode>) -> EffectDoc {
    EffectDoc {
        schema_version: SCHEMA_VERSION,
        id: id.into(),
        name: name.into(),
        description: desc.into(),
        duration_sec: duration,
        fps: 60,
        looping: true,
        seed,
        bounds_m: BoundsDoc { min: [-3.2, -2.4, -3.2], max: [3.2, 2.8, 3.2] },
        parameters: default_params(),
        scalability: ScalabilityDoc::default(),
        assets: Vec::new(),
        nodes: emitters.into_iter().map(Node::Emitter).collect(),
        events: Vec::new(),
        audio_cues: Vec::new(),
    }
}

#[allow(clippy::too_many_arguments)]
fn emitter(
    id: &str,
    name: &str,
    seed: u32,
    cap: u32,
    origin: [f32; 3],
    spawn: SpawnConfig,
    forces: Vec<F>,
    sprite: SpriteShape,
    blend: BlendMode,
    alignment: Alignment,
    stretch: f32,
    emissive: f32,
    softness: f32,
    colors: Vec<GradientStop>,
    sizes: Vec<CurveKey>,
) -> EmitterNode {
    EmitterNode {
        id: id.into(),
        name: name.into(),
        parent: None,
        enabled: true,
        locked: false,
        visible: true,
        sim_space: SimSpace::World,
        capacity: cap,
        emitter_seed: seed,
        origin,
        rotation_quat: [0.0, 0.0, 0.0, 1.0],
        scale: [1.0, 1.0, 1.0],
        spawn,
        forces,
        renderer: RendererConfig {
            kind: RendererKind::Sprite,
            sprite,
            texture: None,
            mesh: MeshKind::Orb,
            material: None,
            material_wgsl: None,
            material_optical: None,
            trail_segments: 0,
            branch_depth: 0,
            dispersion: 0.0,
            alignment,
            blend,
            size_scale: 1.0,
            stretch: stretch.clamp(0.0, 2.0),
            color: [1.0; 4],
            color_over_life: colors,
            size_over_life: sizes,
            emissive: emissive.clamp(0.0, 64.0),
            softness: softness.clamp(0.0, 1.0),
        },
    }
}

fn with_mesh(mut em: EmitterNode, mesh: MeshKind, material: &str, dispersion: f32) -> EmitterNode {
    em.renderer.kind = RendererKind::Mesh;
    em.renderer.mesh = mesh;
    em.renderer.material = Some(material.to_string());
    em.renderer.dispersion = dispersion;
    em
}

fn with_ribbon(mut em: EmitterNode, segments: u32, dispersion: f32) -> EmitterNode {
    em.renderer.kind = RendererKind::Ribbon;
    em.renderer.trail_segments = segments;
    em.renderer.dispersion = dispersion;
    em
}

fn with_beam(mut em: EmitterNode, segments: u32, branch_depth: u32, dispersion: f32) -> EmitterNode {
    em.renderer.kind = RendererKind::Beam;
    em.renderer.trail_segments = segments;
    em.renderer.branch_depth = branch_depth;
    em.renderer.dispersion = dispersion;
    em
}

fn rate_spawn(rate: f32, start: f32, dur: f32, shape: S, life: (f32, f32), size: (f32, f32), velocity: V) -> SpawnConfig {
    SpawnConfig {
        mode: SpawnMode::Rate,
        rate,
        bursts: Vec::new(),
        start_sec: start,
        duration_sec: dur,
        shape,
        lifetime: RangeF::new(life.0, life.1),
        size: RangeF::new(size.0, size.1),
        velocity,
    }
}

fn burst_spawn(bursts: Vec<Burst>, rate: f32, start: f32, dur: f32, shape: S, life: (f32, f32), size: (f32, f32), velocity: V) -> SpawnConfig {
    SpawnConfig {
        mode: SpawnMode::Burst,
        rate,
        bursts,
        start_sec: start,
        duration_sec: dur,
        shape,
        lifetime: RangeF::new(life.0, life.1),
        size: RangeF::new(size.0, size.1),
        velocity,
    }
}

// ---------------------------------------------------------------------------
// Production VFX Part Builders (28 parts across 7 categories)
// ---------------------------------------------------------------------------

// --- LIGHT ---
fn part_solar_core() -> Vec<EmitterNode> {
    vec![
        emitter(
            "solar_core_glow",
            "Solar_Core",
            101,
            800,
            [0.0, 0.05, 0.0],
            rate_spawn(85.0, 0.0, 4.0, S::Sphere { radius: 0.22 }, (0.55, 1.0), (0.07, 0.15), V::Radial { speed: RangeF::new(0.08, 0.38) }),
            vec![F::Attractor { center: [0.0, 0.05, 0.0], strength: 2.0, radius: 1.4 }, F::CurlNoise { strength: 1.1, frequency: 2.0, speed: 0.9 }],
            SpriteShape::Glow,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.52,
            0.82,
            grad(&[(0.0, [2.2, 1.35, 0.45, 0.9]), (0.4, [1.85, 0.52, 0.08, 0.72]), (1.0, [0.45, 0.06, 0.02, 0.0])]),
            curve(&[(0.0, 0.45), (0.25, 1.2), (1.0, 0.1)]),
        ),
        emitter(
            "solar_core_flare",
            "Solar_Flare_Stars",
            105,
            64,
            [0.0, 0.05, 0.0],
            rate_spawn(4.5, 0.0, 4.0, S::Sphere { radius: 0.14 }, (0.55, 0.95), (0.22, 0.42), V::Random { speed: RangeF::new(0.03, 0.16) }),
            vec![F::Drag { per_sec: 1.5 }],
            SpriteShape::Star,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.78,
            0.4,
            grad(&[(0.0, [2.5, 1.85, 0.75, 0.95]), (0.5, [2.1, 0.9, 0.18, 0.7]), (1.0, [0.6, 0.14, 0.03, 0.0])]),
            curve(&[(0.0, 0.2), (0.28, 1.2), (1.0, 0.05)]),
        ),
    ]
}

fn part_shock_ring() -> Vec<EmitterNode> {
    vec![
        emitter(
            "shock_wave_rings",
            "Shockwave_Rings",
            102,
            32,
            [0.0, 0.0, 0.0],
            burst_spawn(
                vec![Burst { time: 0.05, count: 1 }, Burst { time: 1.35, count: 1 }],
                0.7,
                0.0,
                3.6,
                S::Point,
                (0.75, 1.15),
                (0.7, 0.95),
                V::Radial { speed: RangeF::new(0.0, 0.0) },
            ),
            vec![],
            SpriteShape::Ring,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.85,
            0.32,
            grad(&[(0.0, [0.9, 2.2, 2.6, 0.95]), (0.45, [0.28, 1.15, 2.3, 0.72]), (1.0, [0.08, 0.22, 0.95, 0.0])]),
            curve(&[(0.0, 0.25), (0.3, 0.95), (1.0, 1.75)]),
        ),
        emitter(
            "shock_ring_sparks",
            "Shock_Sparks",
            106,
            1400,
            [0.0, 0.0, 0.0],
            burst_spawn(
                vec![Burst { time: 0.05, count: 320 }, Burst { time: 1.35, count: 280 }],
                0.0,
                0.0,
                2.5,
                S::Ring { radius: 0.38, thickness: 0.06, axis: Axis::Y },
                (0.55, 1.05),
                (0.02, 0.048),
                V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(0.5, 1.1), radial_speed: RangeF::new(2.0, 3.2) },
            ),
            vec![F::Drag { per_sec: 1.6 }, F::CurlNoise { strength: 0.7, frequency: 1.8, speed: 0.5 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.1,
            0.85,
            0.36,
            grad(&[(0.0, [1.0, 2.1, 2.6, 0.95]), (0.45, [0.28, 1.0, 2.2, 0.78]), (1.0, [0.08, 0.18, 0.85, 0.0])]),
            curve(&[(0.0, 0.65), (0.2, 1.15), (1.0, 0.08)]),
        ),
    ]
}

fn part_afterglow_pulse() -> Vec<EmitterNode> {
    vec![emitter(
        "afterglow_pulse",
        "Afterglow_Pulse",
        103,
        1600,
        [0.0, 0.0, 0.0],
        burst_spawn(
            vec![Burst { time: 0.05, count: 480 }, Burst { time: 1.8, count: 420 }],
            65.0,
            0.0,
            3.2,
            S::SphereShell { radius: 0.22 },
            (0.8, 1.6),
            (0.045, 0.12),
            V::Radial { speed: RangeF::new(0.8, 2.3) },
        ),
        vec![F::Drag { per_sec: 1.9 }, F::CurlNoise { strength: 1.3, frequency: 1.5, speed: 0.7 }],
        SpriteShape::Star,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.3,
        0.5,
        grad(&[(0.0, [2.7, 2.35, 1.2, 1.0]), (0.45, [2.2, 0.78, 0.18, 0.85]), (1.0, [0.45, 0.08, 0.04, 0.0])]),
        curve(&[(0.0, 0.45), (0.2, 1.3), (0.7, 0.75), (1.0, 0.05)]),
    )]
}

fn part_glacial_halo() -> Vec<EmitterNode> {
    vec![emitter(
        "glacial_halo",
        "Glacial_Halo",
        104,
        1400,
        [0.0, 0.15, 0.0],
        rate_spawn(
            320.0,
            0.0,
            4.0,
            S::Ring { radius: 1.15, thickness: 0.09, axis: Axis::Y },
            (0.9, 1.8),
            (0.045, 0.11),
            V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(0.85, 1.6), radial_speed: RangeF::new(-0.08, 0.22) },
        ),
        vec![F::CurlNoise { strength: 0.65, frequency: 1.6, speed: 0.5 }],
        SpriteShape::Star,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.35,
        0.45,
        grad(&[(0.0, [1.8, 2.6, 2.9, 1.0]), (0.5, [0.45, 1.45, 2.6, 0.82]), (1.0, [0.15, 0.4, 1.35, 0.0])]),
        curve(&[(0.0, 0.25), (0.3, 1.2), (1.0, 0.08)]),
    )]
}

fn part_supernova_flare() -> Vec<EmitterNode> {
    vec![
        emitter(
            "supernova_core",
            "Supernova_Star",
            107,
            32,
            [0.0, 0.0, 0.0],
            rate_spawn(2.5, 0.0, 4.0, S::Sphere { radius: 0.06 }, (0.75, 1.25), (0.48, 0.85), V::Random { speed: RangeF::new(0.01, 0.08) }),
            vec![F::Drag { per_sec: 2.0 }],
            SpriteShape::Star,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.9,
            0.35,
            grad(&[(0.0, [2.6, 2.3, 1.9, 0.95]), (0.4, [0.95, 1.55, 2.6, 0.8]), (1.0, [0.38, 0.16, 1.2, 0.0])]),
            curve(&[(0.0, 0.35), (0.3, 1.25), (1.0, 0.1)]),
        ),
        emitter(
            "supernova_ring",
            "Accretion_Ring",
            108,
            1800,
            [0.0, 0.0, 0.0],
            rate_spawn(
                440.0,
                0.0,
                4.0,
                S::Ring { radius: 1.35, thickness: 0.16, axis: Axis::Y },
                (1.0, 1.8),
                (0.022, 0.052),
                V::Orbit { axis: [0.18, 1.0, 0.12], speed: RangeF::new(2.2, 3.4), radial_speed: RangeF::new(-0.65, -0.15) },
            ),
            vec![F::Attractor { center: [0.0, 0.0, 0.0], strength: 3.5, radius: 2.2 }, F::Drag { per_sec: 0.5 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.6,
            1.3,
            0.35,
            grad(&[(0.0, [0.45, 1.8, 2.9, 1.0]), (0.5, [1.6, 0.65, 2.8, 0.88]), (1.0, [2.8, 1.9, 0.9, 0.0])]),
            curve(&[(0.0, 0.4), (0.35, 1.1), (1.0, 0.1)]),
        ),
    ]
}

// --- MOTION ---
fn part_plasma_tendrils() -> Vec<EmitterNode> {
    vec![emitter(
        "plasma_tendrils",
        "Plasma_Tendrils",
        201,
        3200,
        [0.0, 0.0, 0.0],
        rate_spawn(
            800.0,
            0.0,
            4.0,
            S::Ring { radius: 0.5, thickness: 0.14, axis: Axis::X },
            (0.7, 1.5),
            (0.022, 0.052),
            V::Directional { direction: [1.0, 0.0, 0.0], speed: RangeF::new(1.5, 3.6), spread: 0.25, jitter: 0.3 },
        ),
        vec![
            F::Vortex { axis: [1.0, 0.0, 0.0], center: [0.0, 0.0, 0.0], strength: 6.0, radius: 0.7 },
            F::Drag { per_sec: 0.9 },
            F::CurlNoise { strength: 2.6, frequency: 1.2, speed: 0.9 },
        ],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.75,
        1.2,
        0.38,
        grad(&[(0.0, [0.35, 1.5, 2.7, 1.0]), (0.45, [0.75, 0.48, 2.5, 0.86]), (1.0, [1.1, 0.22, 1.4, 0.0])]),
        curve(&[(0.0, 0.45), (0.25, 1.0), (1.0, 0.05)]),
    )]
}

fn part_solar_helix() -> Vec<EmitterNode> {
    vec![emitter(
        "solar_helix",
        "Solar_Helix",
        202,
        3200,
        [0.0, -1.1, 0.0],
        rate_spawn(
            640.0,
            0.0,
            4.0,
            S::Ring { radius: 0.82, thickness: 0.1, axis: Axis::Y },
            (1.2, 2.1),
            (0.024, 0.055),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(1.1, 1.8), spread: 0.12, jitter: 0.15 },
        ),
        vec![
            F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 7.4, radius: 1.0 },
            F::Attractor { center: [0.0, 0.3, 0.0], strength: 1.2, radius: 2.2 },
            F::Drag { per_sec: 0.65 },
        ],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.65,
        1.25,
        0.36,
        grad(&[(0.0, [2.6, 0.78, 0.16, 1.0]), (0.5, [2.7, 1.55, 0.48, 0.9]), (1.0, [2.6, 2.25, 1.35, 0.0])]),
        curve(&[(0.0, 0.4), (0.25, 1.15), (0.8, 0.82), (1.0, 0.08)]),
    )]
}

fn part_frost_rays() -> Vec<EmitterNode> {
    vec![emitter(
        "frost_rays",
        "Frost_Rays",
        203,
        2800,
        [0.0, 0.0, 0.0],
        burst_spawn(
            vec![Burst { time: 0.06, count: 560 }, Burst { time: 1.85, count: 520 }],
            120.0,
            0.0,
            3.5,
            S::SphereShell { radius: 0.18 },
            (0.7, 1.45),
            (0.02, 0.048),
            V::Radial { speed: RangeF::new(1.6, 3.8) },
        ),
        vec![F::Drag { per_sec: 1.3 }, F::CurlNoise { strength: 1.3, frequency: 1.8, speed: 0.6 }],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.65,
        0.9,
        0.34,
        grad(&[(0.0, [1.35, 2.1, 2.5, 0.82]), (0.45, [0.3, 1.1, 2.15, 0.68]), (1.0, [0.1, 0.28, 1.3, 0.0])]),
        curve(&[(0.0, 0.6), (0.2, 1.15), (1.0, 0.08)]),
    )]
}

fn part_ice_shards() -> Vec<EmitterNode> {
    vec![emitter(
        "ice_shards",
        "Ice_Crystal_Shards",
        206,
        900,
        [0.0, 0.0, 0.0],
        burst_spawn(
            vec![Burst { time: 0.08, count: 160 }, Burst { time: 1.85, count: 150 }],
            28.0,
            0.0,
            3.5,
            S::Sphere { radius: 0.42 },
            (0.9, 1.85),
            (0.055, 0.13),
            V::Radial { speed: RangeF::new(1.2, 2.8) },
        ),
        vec![F::Gravity { accel: [0.0, -0.55, 0.0] }, F::Drag { per_sec: 1.1 }],
        SpriteShape::Shard,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        0.58,
        0.22,
        grad(&[(0.0, [1.1, 1.9, 2.45, 0.85]), (0.5, [0.3, 1.1, 2.2, 0.72]), (1.0, [0.12, 0.32, 1.2, 0.0])]),
        curve(&[(0.0, 0.4), (0.2, 1.2), (0.8, 0.9), (1.0, 0.1)]),
    )]
}

fn part_cyan_fountain() -> Vec<EmitterNode> {
    vec![emitter(
        "cyan_fountain",
        "Cyan_Fountain",
        204,
        3000,
        [0.0, -1.0, 0.0],
        rate_spawn(
            620.0,
            0.0,
            4.0,
            S::Ring { radius: 0.28, thickness: 0.08, axis: Axis::Y },
            (1.1, 1.9),
            (0.022, 0.052),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(2.6, 4.0), spread: 0.35, jitter: 0.25 },
        ),
        vec![
            F::Gravity { accel: [0.0, -2.6, 0.0] },
            F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 2.4, radius: 1.5 },
            F::Drag { per_sec: 0.55 },
        ],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.35,
        1.2,
        0.4,
        grad(&[(0.0, [1.6, 2.6, 2.1, 1.0]), (0.5, [0.18, 2.2, 1.9, 0.86]), (1.0, [0.08, 0.78, 1.9, 0.0])]),
        curve(&[(0.0, 0.5), (0.25, 1.1), (1.0, 0.1)]),
    )]
}

fn part_arc_pulse() -> Vec<EmitterNode> {
    vec![emitter(
        "arc_pulse",
        "Arc_Pulse",
        205,
        2000,
        [0.0, 0.0, 0.0],
        rate_spawn(
            420.0,
            0.0,
            4.0,
            S::SphereShell { radius: 0.58 },
            (0.45, 0.95),
            (0.04, 0.095),
            V::Orbit { axis: [0.3, 1.0, 0.2], speed: RangeF::new(2.2, 3.8), radial_speed: RangeF::new(0.2, 0.9) },
        ),
        vec![F::CurlNoise { strength: 4.5, frequency: 2.2, speed: 1.5 }, F::Drag { per_sec: 1.1 }],
        SpriteShape::Bolt,
        BlendMode::Additive,
        Alignment::Velocity,
        1.5,
        1.4,
        0.3,
        grad(&[(0.0, [1.9, 1.8, 2.9, 1.0]), (0.45, [0.55, 2.3, 2.7, 0.9]), (1.0, [0.45, 0.3, 1.8, 0.0])]),
        curve(&[(0.0, 0.8), (0.3, 1.15), (1.0, 0.06)]),
    )]
}

// --- NATURE ---
fn part_sakura_petals() -> Vec<EmitterNode> {
    vec![emitter(
        "sakura_petals",
        "Sakura_Petals",
        301,
        1100,
        [0.0, 1.2, 0.0],
        rate_spawn(
            125.0,
            0.0,
            4.0,
            S::Cylinder { radius: 1.45, height: 0.6, axis: Axis::Y },
            (1.8, 3.0),
            (0.065, 0.13),
            V::Directional { direction: [0.15, -1.0, 0.05], speed: RangeF::new(0.45, 1.1), spread: 0.48, jitter: 0.35 },
        ),
        vec![
            F::Gravity { accel: [0.0, -0.35, 0.0] },
            F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 2.3, radius: 1.8 },
            F::CurlNoise { strength: 1.6, frequency: 1.1, speed: 0.65 },
            F::Drag { per_sec: 0.9 },
        ],
        SpriteShape::Petal,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        0.62,
        0.3,
        grad(&[(0.0, [2.1, 0.95, 1.35, 0.86]), (0.55, [1.9, 0.38, 0.78, 0.76]), (1.0, [1.1, 0.18, 0.45, 0.0])]),
        curve(&[(0.0, 0.35), (0.2, 1.15), (0.82, 0.95), (1.0, 0.12)]),
    )]
}

fn part_stardust_field() -> Vec<EmitterNode> {
    vec![emitter(
        "stardust_field",
        "Stardust_Field",
        302,
        1800,
        [0.0, 0.0, 0.0],
        rate_spawn(
            320.0,
            0.0,
            4.0,
            S::Sphere { radius: 1.45 },
            (1.4, 2.6),
            (0.032, 0.082),
            V::Random { speed: RangeF::new(0.08, 0.45) },
        ),
        vec![
            F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 1.5, radius: 2.0 },
            F::CurlNoise { strength: 0.9, frequency: 1.3, speed: 0.45 },
        ],
        SpriteShape::Star,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.4,
        0.45,
        grad(&[(0.0, [2.6, 2.2, 2.9, 1.0]), (0.5, [1.3, 1.2, 2.6, 0.85]), (1.0, [0.4, 0.35, 1.3, 0.0])]),
        curve(&[(0.0, 0.15), (0.35, 1.25), (0.7, 0.9), (1.0, 0.05)]),
    )]
}

fn part_fireflies() -> Vec<EmitterNode> {
    vec![emitter(
        "spirit_fireflies",
        "Spirit_Fireflies",
        303,
        1600,
        [0.0, -0.4, 0.0],
        rate_spawn(
            260.0,
            0.0,
            4.0,
            S::Cylinder { radius: 1.1, height: 1.6, axis: Axis::Y },
            (1.3, 2.4),
            (0.036, 0.088),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.25, 0.85), spread: 0.65, jitter: 0.4 },
        ),
        vec![F::CurlNoise { strength: 2.1, frequency: 1.7, speed: 0.8 }, F::Drag { per_sec: 1.2 }],
        SpriteShape::Star,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.45,
        0.48,
        grad(&[(0.0, [0.7, 2.7, 2.0, 1.0]), (0.5, [1.7, 2.6, 2.0, 0.9]), (1.0, [0.25, 1.25, 1.05, 0.0])]),
        curve(&[(0.0, 0.2), (0.3, 1.25), (0.75, 0.9), (1.0, 0.05)]),
    )]
}

fn part_jade_petals() -> Vec<EmitterNode> {
    vec![emitter(
        "jade_petals",
        "Jade_Petals",
        305,
        1400,
        [0.0, -0.5, 0.0],
        rate_spawn(
            240.0,
            0.0,
            4.0,
            S::Ring { radius: 0.72, thickness: 0.22, axis: Axis::Y },
            (1.3, 2.3),
            (0.068, 0.14),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.65, 1.35), spread: 0.48, jitter: 0.25 },
        ),
        vec![F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 4.0, radius: 1.4 }, F::Drag { per_sec: 0.85 }],
        SpriteShape::Petal,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.2,
        0.4,
        grad(&[(0.0, [0.55, 2.6, 1.9, 1.0]), (0.5, [0.22, 2.1, 2.3, 0.88]), (1.0, [0.1, 0.7, 1.3, 0.0])]),
        curve(&[(0.0, 0.35), (0.3, 1.2), (1.0, 0.08)]),
    )]
}

// --- MAGIC ---
fn part_void_rings() -> Vec<EmitterNode> {
    vec![
        emitter(
            "void_outer_ring",
            "Void_Outer_Ring",
            401,
            2400,
            [0.0, 0.0, 0.0],
            rate_spawn(
                520.0,
                0.0,
                4.0,
                S::Ring { radius: 1.25, thickness: 0.07, axis: Axis::Y },
                (1.1, 1.9),
                (0.024, 0.052),
                V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(1.6, 2.4), radial_speed: RangeF::new(-0.08, 0.08) },
            ),
            vec![F::Attractor { center: [0.0, 0.0, 0.0], strength: 1.8, radius: 2.0 }, F::Drag { per_sec: 0.45 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.5,
            1.25,
            0.4,
            grad(&[(0.0, [1.65, 0.82, 2.8, 1.0]), (0.5, [0.6, 0.48, 2.6, 0.86]), (1.0, [0.2, 0.15, 1.1, 0.0])]),
            curve(&[(0.0, 0.5), (0.3, 1.1), (1.0, 0.1)]),
        ),
        emitter(
            "void_inner_ring",
            "Void_Inner_Ring",
            402,
            1800,
            [0.0, 0.08, 0.0],
            rate_spawn(
                380.0,
                0.0,
                4.0,
                S::Ring { radius: 0.8, thickness: 0.06, axis: Axis::Y },
                (1.0, 1.7),
                (0.022, 0.045),
                V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(-2.2, -1.4), radial_speed: RangeF::new(-0.05, 0.1) },
            ),
            vec![F::CurlNoise { strength: 0.9, frequency: 1.6, speed: 0.7 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.35,
            1.25,
            0.42,
            grad(&[(0.0, [0.6, 1.2, 2.8, 1.0]), (0.5, [1.95, 0.95, 2.6, 0.86]), (1.0, [0.5, 0.15, 1.15, 0.0])]),
            curve(&[(0.0, 0.45), (0.3, 1.1), (1.0, 0.1)]),
        ),
    ]
}

fn part_rune_halo() -> Vec<EmitterNode> {
    vec![
        emitter(
            "rune_sigil_core",
            "Arcane_Sigil",
            406,
            16,
            [0.0, -0.45, 0.0],
            rate_spawn(0.95, 0.0, 4.0, S::Sphere { radius: 0.02 }, (1.7, 2.2), (0.85, 1.15), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.02, 0.06), spread: 0.05, jitter: 0.0 }),
            vec![F::Drag { per_sec: 1.2 }],
            SpriteShape::Rune,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.72,
            0.3,
            grad(&[(0.0, [2.3, 1.55, 0.55, 0.0]), (0.2, [2.2, 1.35, 0.38, 0.85]), (0.8, [1.7, 0.62, 0.16, 0.62]), (1.0, [0.6, 0.14, 0.04, 0.0])]),
            curve(&[(0.0, 0.72), (0.35, 1.1), (1.0, 1.25)]),
        ),
        emitter(
            "rune_halo_sparks",
            "Rune_Orbit_Sparks",
            403,
            1200,
            [0.0, -0.5, 0.0],
            rate_spawn(
                240.0,
                0.0,
                4.0,
                S::Ring { radius: 1.25, thickness: 0.05, axis: Axis::Y },
                (1.2, 2.0),
                (0.026, 0.054),
                V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(0.7, 1.1), radial_speed: RangeF::new(0.0, 0.12) },
            ),
            vec![F::Gravity { accel: [0.0, 0.28, 0.0] }, F::Drag { per_sec: 0.5 }],
            SpriteShape::Star,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.85,
            0.45,
            grad(&[(0.0, [2.3, 1.65, 0.65, 0.92]), (0.5, [2.0, 0.72, 0.2, 0.78]), (1.0, [0.65, 0.16, 0.06, 0.0])]),
            curve(&[(0.0, 0.3), (0.25, 1.15), (0.8, 0.85), (1.0, 0.05)]),
        ),
    ]
}

fn part_gold_lotus() -> Vec<EmitterNode> {
    vec![emitter(
        "gold_lotus",
        "Gold_Lotus",
        404,
        1800,
        [0.0, -0.2, 0.0],
        rate_spawn(
            340.0,
            0.0,
            4.0,
            S::Ring { radius: 0.65, thickness: 0.16, axis: Axis::Y },
            (1.1, 1.9),
            (0.068, 0.135),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.6, 1.4), spread: 0.65, jitter: 0.2 },
        ),
        vec![F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 3.4, radius: 1.4 }, F::Drag { per_sec: 1.0 }],
        SpriteShape::Petal,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.25,
        0.45,
        grad(&[(0.0, [2.7, 2.3, 1.25, 1.0]), (0.45, [2.5, 1.5, 0.34, 0.88]), (1.0, [1.2, 0.45, 0.08, 0.0])]),
        curve(&[(0.0, 0.35), (0.3, 1.2), (1.0, 0.08)]),
    )]
}

fn part_summon_spiral() -> Vec<EmitterNode> {
    vec![emitter(
        "summon_spiral",
        "Summon_Spiral",
        405,
        2600,
        [0.0, -0.9, 0.0],
        rate_spawn(
            540.0,
            0.0,
            4.0,
            S::Ring { radius: 0.95, thickness: 0.08, axis: Axis::Y },
            (1.2, 2.0),
            (0.022, 0.05),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.9, 1.6), spread: 0.15, jitter: 0.12 },
        ),
        vec![
            F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 8.0, radius: 1.2 },
            F::Attractor { center: [0.0, 0.6, 0.0], strength: 1.6, radius: 2.0 },
            F::Drag { per_sec: 0.7 },
        ],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.55,
        1.25,
        0.38,
        grad(&[(0.0, [0.5, 2.6, 1.8, 1.0]), (0.5, [0.18, 1.75, 2.5, 0.86]), (1.0, [0.1, 0.45, 1.6, 0.0])]),
        curve(&[(0.0, 0.4), (0.25, 1.1), (1.0, 0.05)]),
    )]
}

fn part_sanctuary_ward() -> Vec<EmitterNode> {
    vec![
        emitter(
            "sanctuary_sigil",
            "Sanctuary_Rune",
            407,
            16,
            [0.0, -0.25, 0.0],
            rate_spawn(0.95, 0.0, 4.0, S::Sphere { radius: 0.02 }, (1.8, 2.3), (0.9, 1.25), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.02, 0.06), spread: 0.05, jitter: 0.0 }),
            vec![F::Drag { per_sec: 1.1 }],
            SpriteShape::Rune,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.78,
            0.3,
            grad(&[(0.0, [0.65, 2.3, 1.75, 0.0]), (0.25, [0.42, 2.1, 1.55, 0.88]), (0.75, [2.0, 1.65, 0.65, 0.65]), (1.0, [0.45, 1.0, 0.35, 0.0])]),
            curve(&[(0.0, 0.6), (0.35, 1.12), (1.0, 1.3)]),
        ),
        emitter(
            "sanctuary_ring",
            "Sanctuary_Pulse",
            408,
            24,
            [0.0, -0.25, 0.0],
            burst_spawn(vec![Burst { time: 0.1, count: 1 }, Burst { time: 1.6, count: 1 }], 0.6, 0.0, 3.6, S::Point, (1.1, 1.6), (0.65, 0.95), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.15, 0.3), spread: 0.05, jitter: 0.0 }),
            vec![F::Drag { per_sec: 0.8 }],
            SpriteShape::Ring,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.82,
            0.38,
            grad(&[(0.0, [2.2, 1.95, 0.88, 0.9]), (0.5, [0.38, 1.95, 1.5, 0.68]), (1.0, [0.12, 0.75, 0.68, 0.0])]),
            curve(&[(0.0, 0.35), (0.4, 1.1), (1.0, 1.6)]),
        ),
    ]
}

// --- ELECTRIC ---
fn part_tesla_coil() -> Vec<EmitterNode> {
    vec![emitter(
        "tesla_coil",
        "Tesla_Coil",
        501,
        2000,
        [0.0, -1.0, 0.0],
        rate_spawn(
            340.0,
            0.0,
            4.0,
            S::Cylinder { radius: 0.55, height: 1.8, axis: Axis::Y },
            (0.32, 0.72),
            (0.045, 0.11),
            V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(2.5, 4.5), radial_speed: RangeF::new(-0.2, 0.6) },
        ),
        vec![
            F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 9.5, radius: 0.8 },
            F::CurlNoise { strength: 5.5, frequency: 2.8, speed: 2.2 },
        ],
        SpriteShape::Bolt,
        BlendMode::Additive,
        Alignment::Velocity,
        1.55,
        1.05,
        0.25,
        grad(&[(0.0, [2.2, 1.9, 2.8, 0.8]), (0.4, [0.9, 0.58, 2.15, 0.7]), (1.0, [0.3, 0.15, 1.25, 0.0])]),
        curve(&[(0.0, 0.85), (0.3, 1.15), (1.0, 0.06)]),
    )]
}

fn part_sky_fork() -> Vec<EmitterNode> {
    vec![emitter(
        "sky_fork",
        "Sky_Fork",
        502,
        1800,
        [0.0, 1.4, 0.0],
        burst_spawn(
            vec![Burst { time: 0.08, count: 400 }, Burst { time: 1.5, count: 400 }],
            140.0,
            0.0,
            3.5,
            S::Sphere { radius: 0.2 },
            (0.28, 0.62),
            (0.055, 0.135),
            V::Directional { direction: [0.0, -1.0, 0.0], speed: RangeF::new(4.0, 6.8), spread: 0.35, jitter: 0.8 },
        ),
        vec![F::CurlNoise { strength: 6.5, frequency: 3.0, speed: 2.5 }, F::Drag { per_sec: 1.0 }],
        SpriteShape::Bolt,
        BlendMode::Additive,
        Alignment::Velocity,
        1.6,
        1.15,
        0.25,
        grad(&[(0.0, [2.25, 2.3, 2.85, 0.82]), (0.4, [0.48, 1.15, 2.45, 0.74]), (1.0, [0.15, 0.32, 1.42, 0.0])]),
        curve(&[(0.0, 0.9), (0.35, 1.1), (1.0, 0.05)]),
    )]
}

fn part_volt_ring() -> Vec<EmitterNode> {
    vec![emitter(
        "volt_ring",
        "Volt_Ring",
        503,
        1800,
        [0.0, 0.0, 0.0],
        rate_spawn(
            380.0,
            0.0,
            4.0,
            S::Ring { radius: 1.05, thickness: 0.08, axis: Axis::Y },
            (0.4, 0.85),
            (0.048, 0.115),
            V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(2.8, 4.4), radial_speed: RangeF::new(-0.15, 0.25) },
        ),
        vec![F::CurlNoise { strength: 4.8, frequency: 2.5, speed: 1.8 }, F::Drag { per_sec: 0.8 }],
        SpriteShape::Bolt,
        BlendMode::Additive,
        Alignment::Velocity,
        1.55,
        1.2,
        0.28,
        grad(&[(0.0, [1.4, 2.2, 2.75, 0.86]), (0.5, [0.78, 0.46, 2.25, 0.72]), (1.0, [0.26, 0.1, 1.22, 0.0])]),
        curve(&[(0.0, 0.7), (0.25, 1.15), (1.0, 0.05)]),
    )]
}

// --- FIRE ---
fn part_torch_flame() -> Vec<EmitterNode> {
    vec![
        emitter(
            "torch_flame",
            "Torch_Flame",
            601,
            1800,
            [0.0, -0.7, 0.0],
            rate_spawn(
                360.0,
                0.0,
                4.0,
                S::Sphere { radius: 0.26 },
                (0.7, 1.4),
                (0.08, 0.2),
                V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(1.1, 2.2), spread: 0.28, jitter: 0.25 },
            ),
            vec![F::Gravity { accel: [0.0, 0.8, 0.0] }, F::CurlNoise { strength: 2.2, frequency: 2.0, speed: 1.2 }, F::Drag { per_sec: 1.1 }],
            SpriteShape::Smoke,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            1.35,
            0.7,
            grad(&[(0.0, [2.9, 2.4, 1.15, 1.0]), (0.35, [2.5, 0.95, 0.14, 0.9]), (0.75, [1.5, 0.22, 0.04, 0.55]), (1.0, [0.35, 0.05, 0.02, 0.0])]),
            curve(&[(0.0, 0.65), (0.25, 1.25), (0.75, 0.7), (1.0, 0.08)]),
        ),
        emitter(
            "torch_sparks",
            "Torch_Sparks",
            605,
            900,
            [0.0, -0.65, 0.0],
            rate_spawn(180.0, 0.0, 4.0, S::Sphere { radius: 0.22 }, (0.8, 1.6), (0.015, 0.036), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(1.4, 2.8), spread: 0.4, jitter: 0.35 }),
            vec![F::CurlNoise { strength: 2.4, frequency: 2.2, speed: 1.4 }, F::Drag { per_sec: 0.9 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.3,
            1.4,
            0.35,
            grad(&[(0.0, [3.0, 2.3, 1.1, 1.0]), (0.5, [2.4, 0.7, 0.1, 0.85]), (1.0, [0.8, 0.12, 0.02, 0.0])]),
            curve(&[(0.0, 0.6), (0.25, 1.1), (1.0, 0.05)]),
        ),
    ]
}

fn part_ember_whirl() -> Vec<EmitterNode> {
    vec![emitter(
        "ember_whirl",
        "Ember_Whirl",
        602,
        2800,
        [0.0, -0.9, 0.0],
        rate_spawn(
            560.0,
            0.0,
            4.0,
            S::Ring { radius: 0.72, thickness: 0.14, axis: Axis::Y },
            (1.1, 2.1),
            (0.02, 0.048),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.8, 1.6), spread: 0.25, jitter: 0.2 },
        ),
        vec![
            F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], strength: 6.5, radius: 1.1 },
            F::CurlNoise { strength: 2.0, frequency: 1.5, speed: 0.9 },
            F::Drag { per_sec: 0.7 },
        ],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.45,
        1.3,
        0.38,
        grad(&[(0.0, [2.8, 2.2, 0.8, 1.0]), (0.45, [2.3, 0.68, 0.08, 0.86]), (1.0, [0.7, 0.1, 0.02, 0.0])]),
        curve(&[(0.0, 0.5), (0.25, 1.1), (1.0, 0.08)]),
    )]
}

fn part_ghost_fire() -> Vec<EmitterNode> {
    vec![emitter(
        "ghost_fire",
        "Ghost_Fire",
        603,
        1600,
        [0.0, -0.5, 0.0],
        rate_spawn(
            320.0,
            0.0,
            4.0,
            S::Sphere { radius: 0.32 },
            (0.9, 1.8),
            (0.085, 0.2),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.8, 1.6), spread: 0.35, jitter: 0.25 },
        ),
        vec![
            F::Vortex { axis: [0.0, 1.0, 0.0], center: [0.0, 0.2, 0.0], strength: 3.2, radius: 1.0 },
            F::CurlNoise { strength: 2.3, frequency: 1.8, speed: 1.0 },
            F::Drag { per_sec: 0.9 },
        ],
        SpriteShape::Smoke,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.3,
        0.72,
        grad(&[(0.0, [0.55, 2.4, 2.8, 1.0]), (0.45, [1.35, 0.72, 2.7, 0.86]), (1.0, [0.45, 0.15, 1.5, 0.0])]),
        curve(&[(0.0, 0.5), (0.25, 1.25), (1.0, 0.08)]),
    )]
}

fn part_cinder_bed() -> Vec<EmitterNode> {
    vec![emitter(
        "cinder_bed",
        "Cinder_Bed",
        604,
        2000,
        [0.0, -0.85, 0.0],
        rate_spawn(
            360.0,
            0.0,
            4.0,
            S::Cylinder { radius: 1.25, height: 0.18, axis: Axis::Y },
            (1.1, 2.2),
            (0.024, 0.062),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.35, 1.15), spread: 0.55, jitter: 0.3 },
        ),
        vec![F::Gravity { accel: [0.0, 0.35, 0.0] }, F::CurlNoise { strength: 1.6, frequency: 1.6, speed: 0.75 }],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Billboard,
        0.2,
        1.25,
        0.48,
        grad(&[(0.0, [2.7, 1.55, 0.38, 1.0]), (0.5, [2.0, 0.42, 0.06, 0.82]), (1.0, [0.45, 0.06, 0.02, 0.0])]),
        curve(&[(0.0, 0.4), (0.3, 1.15), (1.0, 0.08)]),
    )]
}

// --- ATMOSPHERE (Smoke & Debris) ---
fn part_nebula_mist() -> Vec<EmitterNode> {
    vec![emitter(
        "nebula_mist",
        "Nebula_Mist",
        304,
        700,
        [0.0, 0.0, 0.0],
        rate_spawn(
            120.0,
            0.0,
            4.0,
            S::Sphere { radius: 0.9 },
            (1.6, 2.8),
            (0.32, 0.65),
            V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(0.3, 0.7), radial_speed: RangeF::new(0.05, 0.2) },
        ),
        vec![F::CurlNoise { strength: 0.8, frequency: 0.85, speed: 0.35 }, F::Drag { per_sec: 0.8 }],
        SpriteShape::Smoke,
        BlendMode::Alpha,
        Alignment::Billboard,
        0.0,
        0.65,
        0.88,
        grad(&[(0.0, [0.26, 0.15, 0.62, 0.0]), (0.3, [0.32, 0.16, 0.68, 0.34]), (0.75, [0.14, 0.24, 0.52, 0.24]), (1.0, [0.06, 0.08, 0.22, 0.0])]),
        curve(&[(0.0, 0.6), (0.5, 1.25), (1.0, 1.5)]),
    )]
}

fn part_ash_plume() -> Vec<EmitterNode> {
    vec![emitter(
        "ash_plume",
        "Volumetric_Ash_Plume",
        706,
        750,
        [0.0, -0.75, 0.0],
        rate_spawn(
            140.0,
            0.0,
            4.0,
            S::Cylinder { radius: 0.45, height: 0.25, axis: Axis::Y },
            (1.6, 2.8),
            (0.28, 0.58),
            V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.65, 1.35), spread: 0.32, jitter: 0.2 },
        ),
        vec![F::Gravity { accel: [0.0, 0.35, 0.0] }, F::CurlNoise { strength: 1.5, frequency: 1.1, speed: 0.55 }, F::Drag { per_sec: 0.7 }],
        SpriteShape::Smoke,
        BlendMode::Alpha,
        Alignment::Billboard,
        0.0,
        0.65,
        0.85,
        grad(&[(0.0, [0.34, 0.16, 0.07, 0.0]), (0.25, [0.15, 0.1, 0.09, 0.34]), (0.7, [0.07, 0.075, 0.09, 0.26]), (1.0, [0.03, 0.032, 0.04, 0.0])]),
        curve(&[(0.0, 0.5), (0.45, 1.2), (1.0, 1.65)]),
    )]
}

fn part_shatter_debris() -> Vec<EmitterNode> {
    vec![emitter(
        "shatter_debris",
        "Shatter_Debris",
        707,
        1200,
        [0.0, 0.1, 0.0],
        burst_spawn(
            vec![Burst { time: 0.08, count: 320 }, Burst { time: 1.9, count: 280 }],
            30.0,
            0.0,
            3.5,
            S::Sphere { radius: 0.28 },
            (1.0, 2.1),
            (0.055, 0.14),
            V::Radial { speed: RangeF::new(1.4, 3.4) },
        ),
        vec![F::Gravity { accel: [0.0, -3.2, 0.0] }, F::Drag { per_sec: 0.55 }],
        SpriteShape::Shard,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.15,
        0.22,
        grad(&[(0.0, [2.5, 1.75, 0.85, 1.0]), (0.45, [1.65, 0.72, 0.28, 0.9]), (1.0, [0.45, 0.18, 0.1, 0.0])]),
        curve(&[(0.0, 0.75), (0.2, 1.15), (0.85, 0.9), (1.0, 0.15)]),
    )]
}

fn part_storm_clouds() -> Vec<EmitterNode> {
    vec![emitter(
        "storm_clouds",
        "Storm_Clouds",
        708,
        600,
        [0.0, 1.0, 0.0],
        rate_spawn(
            110.0,
            0.0,
            4.0,
            S::Cylinder { radius: 1.35, height: 0.55, axis: Axis::Y },
            (1.8, 3.0),
            (0.36, 0.72),
            V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(0.25, 0.65), radial_speed: RangeF::new(-0.08, 0.12) },
        ),
        vec![F::CurlNoise { strength: 0.9, frequency: 0.95, speed: 0.45 }],
        SpriteShape::Smoke,
        BlendMode::Alpha,
        Alignment::Billboard,
        0.0,
        0.6,
        0.9,
        grad(&[(0.0, [0.12, 0.16, 0.32, 0.0]), (0.3, [0.075, 0.095, 0.2, 0.36]), (0.75, [0.04, 0.05, 0.11, 0.26]), (1.0, [0.018, 0.022, 0.05, 0.0])]),
        curve(&[(0.0, 0.65), (0.5, 1.25), (1.0, 1.45)]),
    )]
}

// --- CINEMA-GRADE 3D MESH, RIBBON & BEAM PARTS ---

fn part_orbital_wireframe() -> Vec<EmitterNode> {
    vec![
        with_beam(
            emitter(
                "orbital_arcs",
                "Orbital_Wireframe_Arcs",
                801,
                48,
                [0.0, 0.0, 0.0],
                rate_spawn(
                    18.0,
                    0.0,
                    4.0,
                    S::SphereShell { radius: 1.48 },
                    (1.4, 2.4),
                    (0.014, 0.028),
                    V::Orbit { axis: [0.18, 1.0, 0.24], speed: RangeF::new(1.2, 2.4), radial_speed: RangeF::new(-0.04, 0.04) },
                ),
                vec![F::SwirlField { axis: [0.12, 1.0, 0.18], center: [0.0, 0.0, 0.0], spin: 1.4, pull: 0.45, lift: 0.0, radius: 1.8 }],
                SpriteShape::Ring,
                BlendMode::Additive,
                Alignment::Velocity,
                0.75,
                1.35,
                0.2,
                grad(&[(0.0, [0.55, 1.8, 2.8, 0.0]), (0.18, [1.9, 2.15, 2.8, 0.92]), (0.75, [2.4, 1.65, 0.62, 0.78]), (1.0, [0.45, 0.75, 1.6, 0.0])]),
                curve(&[(0.0, 0.5), (0.25, 1.05), (0.85, 0.95), (1.0, 0.2)]),
            ),
            24,
            0,
            0.35,
        ),
        with_mesh(
            emitter(
                "orbital_gyro_rings",
                "Orbital_Gyro_Rings",
                802,
                12,
                [0.0, 0.0, 0.0],
                burst_spawn(
                    vec![Burst { time: 0.0, count: 4 }],
                    0.0,
                    0.0,
                    4.0,
                    S::Sphere { radius: 0.02 },
                    (4.0, 4.0),
                    (1.15, 1.85),
                    V::Random { speed: RangeF::new(0.0, 0.0) },
                ),
                vec![],
                SpriteShape::Ring,
                BlendMode::Additive,
                Alignment::Billboard,
                0.0,
                1.15,
                0.18,
                grad(&[(0.0, [1.85, 1.65, 2.6, 0.82]), (0.5, [0.75, 1.95, 2.7, 0.82]), (1.0, [2.2, 1.5, 0.75, 0.82])]),
                curve(&[(0.0, 1.0), (1.0, 1.0)]),
            ),
            MeshKind::Ring,
            "iridescent_chrome",
            0.85,
        ),
    ]
}

fn part_singularity_hairlines() -> Vec<EmitterNode> {
    vec![
        emitter(
            "singularity_swirl",
            "Singularity_Hairlines",
            803,
            18000,
            [0.0, 0.0, 0.0],
            rate_spawn(
                6200.0,
                0.0,
                4.0,
                S::Torus { major_radius: 1.55, minor_radius: 0.42, axis: Axis::Y },
                (1.2, 2.6),
                (0.008, 0.022),
                V::Orbit { axis: [0.1, 1.0, 0.14], speed: RangeF::new(2.0, 3.6), radial_speed: RangeF::new(-0.45, 0.15) },
            ),
            vec![
                F::SwirlField { axis: [0.08, 1.0, 0.12], center: [0.0, 0.0, 0.0], spin: 4.8, pull: 1.65, lift: 0.18, radius: 2.0 },
                F::CurlNoise { strength: 2.2, frequency: 1.8, speed: 0.9 },
                F::Drag { per_sec: 0.48 },
            ],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.75,
            0.95,
            0.25,
            grad(&[(0.0, [0.35, 1.55, 2.75, 0.0]), (0.18, [0.65, 1.85, 2.85, 0.78]), (0.58, [2.45, 1.55, 0.55, 0.82]), (0.85, [2.8, 2.35, 1.55, 0.55]), (1.0, [0.55, 0.18, 0.85, 0.0])]),
            curve(&[(0.0, 0.4), (0.25, 1.05), (0.85, 0.8), (1.0, 0.1)]),
        ),
        with_ribbon(
            emitter(
                "singularity_ribbons",
                "Accretion_Ribbons",
                804,
                220,
                [0.0, 0.0, 0.0],
                rate_spawn(
                    72.0,
                    0.0,
                    4.0,
                    S::Torus { major_radius: 1.35, minor_radius: 0.28, axis: Axis::Y },
                    (1.1, 2.1),
                    (0.022, 0.052),
                    V::Orbit { axis: [0.12, 1.0, 0.12], speed: RangeF::new(2.6, 4.2), radial_speed: RangeF::new(-0.5, 0.1) },
                ),
                vec![
                    F::SwirlField { axis: [0.1, 1.0, 0.12], center: [0.0, 0.0, 0.0], spin: 5.5, pull: 1.8, lift: 0.05, radius: 1.9 },
                    F::Drag { per_sec: 0.35 },
                ],
                SpriteShape::Spark,
                BlendMode::Additive,
                Alignment::Velocity,
                1.1,
                1.15,
                0.32,
                grad(&[(0.0, [0.55, 1.95, 2.9, 0.88]), (0.5, [2.6, 1.5, 0.45, 0.78]), (1.0, [0.85, 0.25, 1.65, 0.0])]),
                curve(&[(0.0, 0.6), (0.3, 1.15), (1.0, 0.1)]),
            ),
            18,
            0.65,
        ),
    ]
}

fn part_spectral_lightning() -> Vec<EmitterNode> {
    vec![
        with_beam(
            emitter(
                "spectral_bolt_trunks",
                "Spectral_Lightning_Trunks",
                811,
                32,
                [0.0, 0.1, 0.0],
                rate_spawn(
                    16.0,
                    0.0,
                    4.0,
                    S::Sphere { radius: 0.35 },
                    (0.28, 0.55),
                    (0.068, 0.125),
                    V::Directional { direction: [0.18, -1.0, 0.12], speed: RangeF::new(1.8, 3.2), spread: 0.78, jitter: 0.6 },
                ),
                vec![F::CurlNoise { strength: 2.2, frequency: 1.5, speed: 2.0 }],
                SpriteShape::Bolt,
                BlendMode::Additive,
                Alignment::Velocity,
                1.25,
                1.45,
                0.18,
                grad(&[(0.0, [2.2, 2.5, 3.0, 0.96]), (0.45, [0.65, 2.15, 2.85, 0.92]), (0.8, [1.7, 0.65, 2.7, 0.62]), (1.0, [0.35, 0.18, 1.4, 0.0])]),
                curve(&[(0.0, 0.85), (0.2, 1.2), (0.75, 0.9), (1.0, 0.08)]),
            ),
            24,
            4,
            1.42,
        ),
        with_beam(
            emitter(
                "spectral_bolt_forks",
                "Chromatic_Sub_Arcs",
                812,
                48,
                [0.0, 0.0, 0.0],
                rate_spawn(
                    28.0,
                    0.0,
                    4.0,
                    S::SphereShell { radius: 0.72 },
                    (0.22, 0.45),
                    (0.042, 0.082),
                    V::Radial { speed: RangeF::new(1.2, 2.8) },
                ),
                vec![F::CurlNoise { strength: 3.4, frequency: 2.2, speed: 2.4 }],
                SpriteShape::Bolt,
                BlendMode::Additive,
                Alignment::Velocity,
                0.85,
                1.25,
                0.22,
                grad(&[(0.0, [2.5, 2.15, 1.0, 0.92]), (0.45, [0.45, 2.45, 2.05, 0.84]), (1.0, [1.1, 0.32, 2.35, 0.0])]),
                curve(&[(0.0, 0.9), (0.35, 1.1), (1.0, 0.05)]),
            ),
            16,
            2,
            1.5,
        ),
    ]
}

fn part_iridescent_helix_blocks() -> Vec<EmitterNode> {
    vec![
        with_mesh(
            emitter(
                "metallic_helix_blocks",
                "Metallic_Helix_Blocks",
                821,
                140,
                [0.0, -0.05, 0.0],
                rate_spawn(
                    42.0,
                    0.0,
                    4.0,
                    S::Helix { radius: 0.92, height: 2.5, turns: 2.25, thickness: 0.06, axis: Axis::Y },
                    (1.7, 2.8),
                    (0.18, 0.34),
                    V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(1.3, 2.0), radial_speed: RangeF::new(-0.08, 0.08) },
                ),
                vec![
                    F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], spin: 2.2, pull: 0.5, lift: 0.35, radius: 1.6 },
                    F::Drag { per_sec: 0.45 },
                ],
                SpriteShape::Prism,
                BlendMode::Alpha,
                Alignment::Velocity,
                0.18,
                1.25,
                0.15,
                grad(&[(0.0, [2.9, 0.28, 0.42, 0.0]), (0.14, [2.8, 0.22, 0.38, 1.0]), (0.82, [2.6, 0.18, 0.32, 1.0]), (1.0, [1.2, 0.08, 0.18, 0.0])]),
                curve(&[(0.0, 0.35), (0.18, 1.05), (0.84, 1.0), (1.0, 0.2)]),
            ),
            MeshKind::Block,
            "iridescent_chrome",
            0.78,
        ),
        with_mesh(
            emitter(
                "iridescent_chrome_orbs",
                "Iridescent_Chrome_Orbs",
                822,
                56,
                [0.0, 0.0, 0.0],
                rate_spawn(
                    16.0,
                    0.0,
                    4.0,
                    S::Helix { radius: 1.18, height: 2.3, turns: 1.85, thickness: 0.1, axis: Axis::Y },
                    (1.8, 3.0),
                    (0.14, 0.28),
                    V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(1.6, 2.4), radial_speed: RangeF::new(-0.05, 0.12) },
                ),
                vec![
                    F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], spin: 2.0, pull: 0.35, lift: 0.22, radius: 1.7 },
                    F::CurlNoise { strength: 0.55, frequency: 1.1, speed: 0.45 },
                ],
                SpriteShape::Orb,
                BlendMode::Alpha,
                Alignment::Billboard,
                0.0,
                1.1,
                0.12,
                grad(&[(0.0, [1.0, 1.0, 1.0, 0.0]), (0.16, [2.4, 0.25, 0.45, 1.0]), (0.85, [1.8, 0.35, 0.8, 1.0]), (1.0, [0.8, 0.2, 0.4, 0.0])]),
                curve(&[(0.0, 0.2), (0.2, 1.08), (0.85, 0.96), (1.0, 0.1)]),
            ),
            MeshKind::Orb,
            "iridescent_chrome",
            1.25,
        ),
        with_ribbon(
            emitter(
                "crimson_helix_ribbons",
                "Crimson_Silk_Ribbons",
                823,
                90,
                [0.0, -0.2, 0.0],
                rate_spawn(
                    28.0,
                    0.0,
                    4.0,
                    S::Helix { radius: 1.05, height: 2.4, turns: 2.0, thickness: 0.08, axis: Axis::Y },
                    (1.4, 2.3),
                    (0.045, 0.092),
                    V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(2.2, 3.4), radial_speed: RangeF::new(-0.1, 0.1) },
                ),
                vec![
                    F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], spin: 3.2, pull: 0.65, lift: 0.35, radius: 1.6 },
                    F::Drag { per_sec: 0.4 },
                ],
                SpriteShape::Spark,
                BlendMode::Additive,
                Alignment::Velocity,
                1.15,
                1.35,
                0.28,
                grad(&[(0.0, [2.8, 0.28, 0.42, 0.92]), (0.5, [2.2, 0.14, 0.58, 0.78]), (1.0, [0.65, 0.08, 0.32, 0.0])]),
                curve(&[(0.0, 0.55), (0.25, 1.15), (1.0, 0.08)]),
            ),
            20,
            0.35,
        ),
    ]
}

fn part_proximity_crystal_core() -> Vec<EmitterNode> {
    vec![
        with_mesh(
            emitter(
                "proximity_hero_monolith",
                "Proximity_Crystal_Core",
                831,
                4,
                [0.0, 0.0, 0.0],
                burst_spawn(
                    vec![Burst { time: 0.0, count: 1 }],
                    0.0,
                    0.0,
                    4.0,
                    S::Point,
                    (4.0, 4.0),
                    (1.12, 1.12),
                    V::Random { speed: RangeF::new(0.0, 0.0) },
                ),
                vec![],
                SpriteShape::Shard,
                BlendMode::Alpha,
                Alignment::Billboard,
                0.0,
                1.25,
                0.15,
                grad(&[(0.0, [0.42, 1.85, 1.78, 1.0]), (0.5, [0.55, 2.05, 1.95, 1.0]), (1.0, [0.42, 1.85, 1.78, 1.0])]),
                curve(&[(0.0, 1.0), (1.0, 1.0)]),
            ),
            MeshKind::Monolith,
            "proximity_crystal",
            1.35,
        ),
        with_mesh(
            emitter(
                "proximity_crystal_shards",
                "Dispersion_Crystal_Shards",
                832,
                48,
                [0.0, 0.0, 0.0],
                rate_spawn(
                    18.0,
                    0.0,
                    4.0,
                    S::SphereShell { radius: 1.25 },
                    (1.6, 2.8),
                    (0.18, 0.36),
                    V::Orbit { axis: [0.15, 1.0, 0.1], speed: RangeF::new(0.65, 1.3), radial_speed: RangeF::new(-0.08, 0.14) },
                ),
                vec![F::CurlNoise { strength: 0.45, frequency: 1.0, speed: 0.4 }],
                SpriteShape::Shard,
                BlendMode::Alpha,
                Alignment::Billboard,
                0.0,
                1.3,
                0.15,
                grad(&[(0.0, [0.35, 1.95, 1.85, 0.0]), (0.16, [0.48, 2.15, 2.0, 1.0]), (0.85, [0.65, 1.75, 2.25, 1.0]), (1.0, [0.22, 0.85, 1.15, 0.0])]),
                curve(&[(0.0, 0.25), (0.2, 1.12), (0.82, 0.96), (1.0, 0.1)]),
            ),
            MeshKind::Crystal,
            "proximity_crystal",
            1.4,
        ),
    ]
}

fn part_hard_light_shell() -> Vec<EmitterNode> {
    vec![
        with_mesh(
            emitter(
                "hard_light_core",
                "Hard_Light_Voronoi_Core",
                841,
                4,
                [0.0, 0.0, 0.0],
                burst_spawn(
                    vec![Burst { time: 0.0, count: 1 }],
                    0.0,
                    0.0,
                    4.0,
                    S::Point,
                    (4.0, 4.0),
                    (1.15, 1.15),
                    V::Random { speed: RangeF::new(0.0, 0.0) },
                ),
                vec![],
                SpriteShape::Shard,
                BlendMode::Alpha,
                Alignment::Billboard,
                0.0,
                1.35,
                0.18,
                grad(&[(0.0, [1.55, 0.65, 2.85, 1.0]), (0.5, [1.85, 0.82, 3.0, 1.0]), (1.0, [1.45, 0.58, 2.75, 1.0])]),
                curve(&[(0.0, 1.0), (1.0, 1.0)]),
            ),
            MeshKind::Monolith,
            "hard_light_crack",
            0.9,
        ),
        with_mesh(
            emitter(
                "hard_light_splinters",
                "Hard_Light_Splinters",
                842,
                64,
                [0.0, 0.0, 0.0],
                rate_spawn(
                    24.0,
                    0.0,
                    4.0,
                    S::SphereShell { radius: 1.08 },
                    (1.2, 2.2),
                    (0.14, 0.28),
                    V::Radial { speed: RangeF::new(0.28, 0.72) },
                ),
                vec![
                    F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], spin: 1.6, pull: 0.2, lift: 0.25, radius: 1.5 },
                    F::Drag { per_sec: 0.6 },
                ],
                SpriteShape::Shard,
                BlendMode::Additive,
                Alignment::Velocity,
                0.3,
                1.25,
                0.2,
                grad(&[(0.0, [1.8, 0.95, 2.95, 0.0]), (0.2, [1.45, 0.52, 2.75, 0.92]), (0.85, [0.95, 0.35, 2.3, 0.62]), (1.0, [0.42, 0.14, 1.25, 0.0])]),
                curve(&[(0.0, 0.35), (0.25, 1.15), (1.0, 0.1)]),
            ),
            MeshKind::Crystal,
            "hard_light_crack",
            0.85,
        ),
    ]
}

fn part_contour_surge_core() -> Vec<EmitterNode> {
    vec![
        with_mesh(
            emitter(
                "contour_torus_shell",
                "Contour_Isoline_Shell",
                851,
                4,
                [0.0, 0.05, 0.0],
                burst_spawn(
                    vec![Burst { time: 0.0, count: 1 }],
                    0.0,
                    0.0,
                    4.0,
                    S::Point,
                    (4.0, 4.0),
                    (1.08, 1.08),
                    V::Random { speed: RangeF::new(0.0, 0.0) },
                ),
                vec![],
                SpriteShape::Contour,
                BlendMode::Alpha,
                Alignment::Billboard,
                0.0,
                1.35,
                0.2,
                grad(&[(0.0, [2.4, 1.55, 0.42, 1.0]), (0.5, [0.42, 2.1, 2.45, 1.0]), (1.0, [2.4, 1.55, 0.42, 1.0])]),
                curve(&[(0.0, 1.0), (1.0, 1.0)]),
            ),
            MeshKind::Torus,
            "contour_energy",
            0.55,
        ),
        emitter(
            "contour_wave_rings",
            "Topographic_Contour_Waves",
            852,
            36,
            [0.0, -0.75, 0.0],
            rate_spawn(
                9.5,
                0.0,
                4.0,
                S::Cone { radius: 0.32, height: 0.2, angle: 0.48, axis: Axis::Y },
                (1.2, 1.9),
                (0.72, 1.35),
                V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.85, 1.35), spread: 0.12, jitter: 0.05 },
            ),
            vec![F::Drag { per_sec: 0.4 }],
            SpriteShape::Contour,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.95,
            0.25,
            grad(&[(0.0, [2.45, 1.55, 0.35, 0.0]), (0.2, [2.4, 1.5, 0.38, 0.88]), (0.65, [0.32, 2.1, 2.45, 0.72]), (1.0, [0.15, 0.95, 1.65, 0.0])]),
            curve(&[(0.0, 0.45), (0.35, 1.15), (1.0, 1.65)]),
        ),
    ]
}

fn part_abyssal_tentacles() -> Vec<EmitterNode> {
    vec![
        with_mesh(
            emitter(
                "abyssal_tentacles",
                "Abyssal_Tentacles",
                861,
                24,
                [0.0, -0.7, 0.0],
                burst_spawn(
                    vec![Burst { time: 0.0, count: 14 }],
                    0.0,
                    0.0,
                    4.0,
                    S::Ring { radius: 0.62, thickness: 0.18, axis: Axis::Y },
                    (4.0, 4.0),
                    (0.75, 1.22),
                    V::Random { speed: RangeF::new(0.0, 0.0) },
                ),
                vec![],
                SpriteShape::Caustic,
                BlendMode::Alpha,
                Alignment::Billboard,
                0.0,
                1.35,
                0.2,
                grad(&[(0.0, [0.22, 2.25, 2.45, 1.0]), (0.5, [0.42, 2.45, 1.95, 1.0]), (1.0, [0.22, 2.25, 2.45, 1.0])]),
                curve(&[(0.0, 1.0), (1.0, 1.0)]),
            ),
            MeshKind::Tentacle,
            "abyssal_tentacle",
            0.6,
        ),
        emitter(
            "chromatic_caustic_web",
            "Chromatic_Caustic_Web",
            862,
            96,
            [0.0, 0.15, 0.0],
            rate_spawn(
                20.0,
                0.0,
                4.0,
                S::Cylinder { radius: 1.55, height: 1.8, axis: Axis::Y },
                (1.6, 2.6),
                (0.24, 0.48),
                V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.18, 0.45), spread: 0.45, jitter: 0.18 },
            ),
            vec![F::CurlNoise { strength: 0.75, frequency: 0.9, speed: 0.35 }, F::Drag { per_sec: 0.6 }],
            SpriteShape::Caustic,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            0.68,
            0.3,
            grad(&[(0.0, [0.22, 1.95, 2.45, 0.0]), (0.28, [0.35, 2.15, 2.45, 0.56]), (0.78, [0.25, 1.55, 2.15, 0.38]), (1.0, [0.08, 0.55, 1.25, 0.0])]),
            curve(&[(0.0, 0.55), (0.45, 1.2), (1.0, 1.5)]),
        ),
    ]
}

// ---------------------------------------------------------------------------
// 10 Cinema-Grade Multi-Emitter Presets (matching/surpassing reference reel)
// ---------------------------------------------------------------------------

fn preset_kinetic_burst() -> EffectDoc {
    EffectDoc::from_json(EMBEDDED_KINETIC_BURST).expect("embedded kinetic_burst_04 preset")
}

fn preset_orbital_singularity() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_singularity_hairlines());
    emitters.extend(part_orbital_wireframe());
    emitters.push(emitter(
        "singularity_flash_core",
        "Singularity_Core_Flash",
        805,
        24,
        [0.0, 0.0, 0.0],
        rate_spawn(3.2, 0.0, 4.0, S::Sphere { radius: 0.04 }, (0.7, 1.2), (0.36, 0.68), V::Random { speed: RangeF::new(0.0, 0.04) }),
        vec![],
        SpriteShape::Star,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        0.95,
        0.32,
        grad(&[(0.0, [2.8, 2.4, 1.85, 0.95]), (0.45, [0.85, 1.95, 2.8, 0.78]), (1.0, [0.35, 0.18, 1.15, 0.0])]),
        curve(&[(0.0, 0.3), (0.28, 1.25), (1.0, 0.1)]),
    ));
    make_doc(
        "wfx_orbital_singularity",
        "ORBITAL_SINGULARITY",
        "High-density curl-field hairline vortex, 3D geometric orbital wireframe arcs, accretion ribbons and core star flash.",
        4.0,
        6501,
        emitters,
    )
}

fn preset_spectral_lightning() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_storm_clouds());
    emitters.extend(part_spectral_lightning());
    emitters.push(emitter(
        "lightning_sparks",
        "Ionized_Spark_Streaks",
        813,
        1800,
        [0.0, 0.0, 0.0],
        rate_spawn(420.0, 0.0, 4.0, S::Cylinder { radius: 0.85, height: 2.0, axis: Axis::Y }, (0.4, 0.95), (0.016, 0.04), V::Radial { speed: RangeF::new(1.4, 3.6) }),
        vec![F::CurlNoise { strength: 4.2, frequency: 2.4, speed: 2.0 }, F::Drag { per_sec: 1.2 }],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.7,
        1.25,
        0.25,
        grad(&[(0.0, [2.6, 2.5, 2.9, 0.95]), (0.45, [0.55, 2.1, 2.8, 0.82]), (1.0, [1.35, 0.35, 2.15, 0.0])]),
        curve(&[(0.0, 0.65), (0.2, 1.15), (1.0, 0.05)]),
    ));
    make_doc(
        "wfx_spectral_lightning",
        "SPECTRAL_LIGHTNING",
        "Recursive multi-branch 3D spectral chromatic lightning bolts, ionized storm mist and high-voltage spark streaks.",
        4.0,
        6502,
        emitters,
    )
}

fn preset_iridescent_helix() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_iridescent_helix_blocks());
    emitters.push(emitter(
        "helix_prism_debris",
        "Helix_Prism_Debris",
        824,
        1200,
        [0.0, 0.0, 0.0],
        rate_spawn(260.0, 0.0, 4.0, S::Helix { radius: 1.25, height: 2.4, turns: 2.0, thickness: 0.14, axis: Axis::Y }, (1.1, 2.0), (0.028, 0.068), V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(1.2, 2.4), radial_speed: RangeF::new(0.05, 0.35) }),
        vec![F::CurlNoise { strength: 1.2, frequency: 1.6, speed: 0.7 }, F::Drag { per_sec: 0.65 }],
        SpriteShape::Prism,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        0.92,
        0.22,
        grad(&[(0.0, [2.6, 0.38, 0.55, 0.9]), (0.5, [1.55, 1.85, 2.55, 0.78]), (1.0, [0.75, 0.16, 0.45, 0.0])]),
        curve(&[(0.0, 0.35), (0.25, 1.15), (1.0, 0.1)]),
    ));
    make_doc(
        "wfx_iridescent_helix",
        "IRIDESCENT_HELIX",
        "3D brushed metallic blocks with pulsing crimson seams, thin-film iridescent chrome orbs, crimson silk ribbons and prism debris.",
        4.0,
        6503,
        emitters,
    )
}

fn preset_proximity_crystal() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_proximity_crystal_core());
    emitters.push(emitter(
        "crystal_caustic_glints",
        "Crystal_Caustic_Glints",
        833,
        420,
        [0.0, 0.0, 0.0],
        rate_spawn(85.0, 0.0, 4.0, S::SphereShell { radius: 1.15 }, (1.2, 2.2), (0.14, 0.32), V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(0.5, 1.1), radial_speed: RangeF::new(0.05, 0.25) }),
        vec![F::CurlNoise { strength: 0.7, frequency: 1.3, speed: 0.5 }],
        SpriteShape::Caustic,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        0.75,
        0.3,
        grad(&[(0.0, [0.42, 2.15, 2.05, 0.0]), (0.3, [0.35, 2.2, 2.25, 0.65]), (1.0, [0.12, 0.85, 1.35, 0.0])]),
        curve(&[(0.0, 0.4), (0.35, 1.2), (1.0, 0.2)]),
    ));
    emitters.push(emitter(
        "crystal_spec_stars",
        "Dispersion_Spec_Stars",
        834,
        600,
        [0.0, 0.0, 0.0],
        rate_spawn(140.0, 0.0, 4.0, S::SphereShell { radius: 1.05 }, (0.9, 1.8), (0.032, 0.088), V::Radial { speed: RangeF::new(0.15, 0.55) }),
        vec![F::Drag { per_sec: 1.0 }],
        SpriteShape::Star,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.15,
        0.35,
        grad(&[(0.0, [1.85, 2.65, 2.55, 0.95]), (0.5, [0.45, 2.25, 2.1, 0.78]), (1.0, [0.18, 0.85, 1.6, 0.0])]),
        curve(&[(0.0, 0.2), (0.3, 1.25), (1.0, 0.05)]),
    ));
    make_doc(
        "wfx_proximity_crystal",
        "PROXIMITY_CRYSTAL",
        "Porcelain-to-emerald animated spike eruption core with RGB chromatic dispersion refraction, orbiting crystal shards and caustic glints.",
        4.0,
        6504,
        emitters,
    )
}

fn preset_hard_light_fracture() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_hard_light_shell());
    emitters.push(with_ribbon(
        emitter(
            "hard_light_threads",
            "Hard_Light_Threads",
            843,
            110,
            [0.0, -0.1, 0.0],
            rate_spawn(32.0, 0.0, 4.0, S::SphereShell { radius: 1.18 }, (1.1, 1.9), (0.032, 0.068), V::Orbit { axis: [0.2, 1.0, -0.15], speed: RangeF::new(2.0, 3.2), radial_speed: RangeF::new(-0.08, 0.14) }),
            vec![F::SwirlField { axis: [0.15, 1.0, -0.1], center: [0.0, 0.0, 0.0], spin: 2.8, pull: 0.4, lift: 0.2, radius: 1.6 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.1,
            1.25,
            0.25,
            grad(&[(0.0, [2.15, 1.2, 3.0, 0.92]), (0.5, [1.25, 0.42, 2.85, 0.78]), (1.0, [0.42, 0.14, 1.45, 0.0])]),
            curve(&[(0.0, 0.5), (0.28, 1.15), (1.0, 0.08)]),
        ),
        18,
        0.55,
    ));
    emitters.push(emitter(
        "hard_light_sparks",
        "Ultraviolet_Sparks",
        844,
        1400,
        [0.0, 0.0, 0.0],
        rate_spawn(340.0, 0.0, 4.0, S::SphereShell { radius: 1.0 }, (0.8, 1.5), (0.018, 0.045), V::Radial { speed: RangeF::new(0.45, 1.45) }),
        vec![F::CurlNoise { strength: 1.8, frequency: 1.9, speed: 0.9 }, F::Drag { per_sec: 1.1 }],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.4,
        1.1,
        0.3,
        grad(&[(0.0, [2.4, 1.85, 3.0, 0.95]), (0.5, [1.35, 0.48, 2.75, 0.78]), (1.0, [0.42, 0.12, 1.35, 0.0])]),
        curve(&[(0.0, 0.6), (0.25, 1.1), (1.0, 0.05)]),
    ));
    make_doc(
        "wfx_hard_light_fracture",
        "HARD_LIGHT_FRACTURE",
        "Voronoi fractured crystal form with pulsing ultraviolet seams, Fresnel glass rim, levitating crystal splinters and hard-light ribbons.",
        4.0,
        6505,
        emitters,
    )
}

fn preset_contour_surge() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_contour_surge_core());
    emitters.push(with_mesh(
        emitter(
            "contour_vortex_rings",
            "Ascending_Vortex_Rings",
            853,
            24,
            [0.0, -1.1, 0.0],
            rate_spawn(6.0, 0.0, 4.0, S::Point, (1.3, 1.8), (0.45, 0.85), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(1.3, 1.7), spread: 0.04, jitter: 0.0 }),
            vec![],
            SpriteShape::Ring,
            BlendMode::Additive,
            Alignment::Billboard,
            0.0,
            1.15,
            0.2,
            grad(&[(0.0, [2.5, 1.55, 0.35, 0.0]), (0.22, [2.4, 1.48, 0.32, 0.88]), (0.7, [0.28, 2.15, 2.45, 0.76]), (1.0, [0.12, 0.95, 1.55, 0.0])]),
            curve(&[(0.0, 0.4), (0.35, 1.05), (1.0, 1.75)]),
        ),
        MeshKind::Ring,
        "contour_energy",
        0.4,
    ));
    emitters.push(emitter(
        "contour_bokeh_orbs",
        "Bokeh_Energy_Orbs",
        854,
        420,
        [0.0, -0.5, 0.0],
        rate_spawn(85.0, 0.0, 4.0, S::Cylinder { radius: 1.45, height: 2.0, axis: Axis::Y }, (1.4, 2.4), (0.048, 0.135), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.45, 1.15), spread: 0.35, jitter: 0.2 }),
        vec![F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.0, 0.0], spin: 1.8, pull: 0.15, lift: 0.25, radius: 1.8 }, F::CurlNoise { strength: 0.9, frequency: 1.2, speed: 0.5 }],
        SpriteShape::Orb,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        0.95,
        0.24,
        grad(&[(0.0, [2.45, 1.65, 0.45, 0.0]), (0.25, [2.35, 1.5, 0.38, 0.82]), (0.7, [0.28, 2.15, 2.45, 0.74]), (1.0, [0.12, 0.85, 1.45, 0.0])]),
        curve(&[(0.0, 0.35), (0.35, 1.2), (1.0, 0.1)]),
    ));
    make_doc(
        "wfx_contour_surge",
        "CONTOUR_SURGE",
        "Third-Eye glowing gold-to-cyan topographic isoline 3D shell, ascending vortex ring column, contour waves and floating bokeh orbs.",
        4.0,
        6506,
        emitters,
    )
}

fn preset_abyssal_caustics() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_abyssal_tentacles());
    emitters.push(with_ribbon(
        emitter(
            "abyssal_bio_ribbons",
            "Bioluminescent_Currents",
            863,
            100,
            [0.0, -0.5, 0.0],
            rate_spawn(28.0, 0.0, 4.0, S::Cylinder { radius: 1.1, height: 1.2, axis: Axis::Y }, (1.5, 2.4), (0.032, 0.072), V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(1.1, 2.0), radial_speed: RangeF::new(-0.08, 0.12) }),
            vec![F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.2, 0.0], spin: 1.9, pull: 0.2, lift: 0.35, radius: 1.7 }, F::CurlNoise { strength: 1.1, frequency: 1.1, speed: 0.45 }],
            SpriteShape::Caustic,
            BlendMode::Additive,
            Alignment::Velocity,
            1.1,
            1.1,
            0.34,
            grad(&[(0.0, [0.22, 2.35, 2.45, 0.88]), (0.5, [0.25, 2.15, 1.65, 0.74]), (1.0, [0.08, 0.55, 1.35, 0.0])]),
            curve(&[(0.0, 0.5), (0.3, 1.15), (1.0, 0.1)]),
        ),
        20,
        0.55,
    ));
    emitters.push(emitter(
        "abyssal_orb_spores",
        "Abyssal_Spore_Orbs",
        864,
        480,
        [0.0, -0.6, 0.0],
        rate_spawn(95.0, 0.0, 4.0, S::Cylinder { radius: 1.35, height: 1.8, axis: Axis::Y }, (1.6, 2.8), (0.035, 0.095), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.25, 0.75), spread: 0.5, jitter: 0.25 }),
        vec![F::CurlNoise { strength: 1.1, frequency: 1.3, speed: 0.45 }],
        SpriteShape::Orb,
        BlendMode::Additive,
        Alignment::Billboard,
        0.0,
        1.05,
        0.22,
        grad(&[(0.0, [0.55, 2.45, 2.35, 0.0]), (0.28, [0.32, 2.25, 2.15, 0.82]), (1.0, [0.12, 0.72, 1.35, 0.0])]),
        curve(&[(0.0, 0.3), (0.35, 1.2), (1.0, 0.08)]),
    ));
    make_doc(
        "wfx_abyssal_caustics",
        "ABYSSAL_CAUSTICS",
        "Writhing 3D bioluminescent abyssal tentacles, chromatic RGB Voronoi underwater caustics, silky marine currents and floating spore orbs.",
        4.0,
        6507,
        emitters,
    )
}

fn preset_supernova_collapse() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_nebula_mist());
    emitters.extend(part_orbital_wireframe());
    emitters.extend(part_supernova_flare());
    emitters.push(with_mesh(
        emitter(
            "supernova_bismuth_core",
            "Bismuth_Collapse_Core",
            871,
            4,
            [0.0, 0.0, 0.0],
            burst_spawn(vec![Burst { time: 0.0, count: 1 }], 0.0, 0.0, 4.0, S::Point, (4.0, 4.0), (0.58, 0.58), V::Random { speed: RangeF::new(0.0, 0.0) }),
            vec![],
            SpriteShape::Prism,
            BlendMode::Alpha,
            Alignment::Billboard,
            0.0,
            1.25,
            0.15,
            grad(&[(0.0, [2.6, 1.65, 0.55, 1.0]), (1.0, [0.55, 1.75, 2.75, 1.0])]),
            curve(&[(0.0, 1.0), (1.0, 1.0)]),
        ),
        MeshKind::Monolith,
        "bismuth_hopper",
        1.1,
    ));
    emitters.push(with_ribbon(
        emitter(
            "supernova_accretion_ribbons",
            "Accretion_Plasma_Ribbons",
            872,
            140,
            [0.0, 0.0, 0.0],
            rate_spawn(42.0, 0.0, 4.0, S::Torus { major_radius: 1.48, minor_radius: 0.18, axis: Axis::Y }, (1.1, 1.9), (0.032, 0.068), V::Orbit { axis: [0.16, 1.0, 0.1], speed: RangeF::new(2.4, 3.6), radial_speed: RangeF::new(-0.55, -0.1) }),
            vec![F::SwirlField { axis: [0.15, 1.0, 0.1], center: [0.0, 0.0, 0.0], spin: 4.5, pull: 1.9, lift: 0.0, radius: 1.9 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.0,
            1.2,
            0.3,
            grad(&[(0.0, [0.45, 1.95, 2.9, 0.92]), (0.5, [1.85, 0.65, 2.8, 0.8]), (1.0, [2.8, 1.8, 0.72, 0.0])]),
            curve(&[(0.0, 0.5), (0.3, 1.15), (1.0, 0.08)]),
        ),
        18,
        0.75,
    ));
    make_doc(
        "wfx_supernova_collapse",
        "SUPERNOVA_COLLAPSE",
        "Iridescent bismuth core, orbital wireframe gyro rings, imploding accretion plasma ribbons, 8-ray star flare and cosmic nebula.",
        4.0,
        6508,
        emitters,
    )
}

fn preset_arcane_crystal_gate() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_sanctuary_ward());
    emitters.push(with_mesh(
        emitter(
            "arcane_crystal_pylons",
            "Bismuth_Rune_Crystals",
            881,
            32,
            [0.0, 0.0, 0.0],
            rate_spawn(9.0, 0.0, 4.0, S::Ring { radius: 1.25, thickness: 0.1, axis: Axis::Y }, (1.8, 2.8), (0.18, 0.34), V::Orbit { axis: [0.0, 1.0, 0.0], speed: RangeF::new(0.6, 1.1), radial_speed: RangeF::new(-0.04, 0.06) }),
            vec![F::Gravity { accel: [0.0, 0.14, 0.0] }],
            SpriteShape::Shard,
            BlendMode::Alpha,
            Alignment::Billboard,
            0.0,
            1.25,
            0.16,
            grad(&[(0.0, [0.45, 2.25, 1.85, 0.0]), (0.18, [0.42, 2.2, 1.8, 1.0]), (0.82, [2.35, 1.75, 0.55, 1.0]), (1.0, [0.35, 1.15, 0.85, 0.0])]),
            curve(&[(0.0, 0.25), (0.22, 1.12), (0.84, 0.95), (1.0, 0.1)]),
        ),
        MeshKind::Crystal,
        "bismuth_hopper",
        1.15,
    ));
    emitters.push(with_ribbon(
        emitter(
            "arcane_spirit_ribbons",
            "Emerald_Spirit_Ribbons",
            882,
            100,
            [0.0, -0.8, 0.0],
            rate_spawn(30.0, 0.0, 4.0, S::Helix { radius: 0.95, height: 1.8, turns: 1.8, thickness: 0.08, axis: Axis::Y }, (1.4, 2.2), (0.032, 0.068), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(0.85, 1.45), spread: 0.16, jitter: 0.1 }),
            vec![F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.2, 0.0], spin: 4.2, pull: 0.55, lift: 0.25, radius: 1.6 }, F::Drag { per_sec: 0.5 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.0,
            1.2,
            0.3,
            grad(&[(0.0, [0.42, 2.45, 1.85, 0.92]), (0.55, [2.45, 1.85, 0.55, 0.82]), (1.0, [0.18, 0.95, 1.45, 0.0])]),
            curve(&[(0.0, 0.5), (0.3, 1.15), (1.0, 0.08)]),
        ),
        18,
        0.5,
    ));
    emitters.extend(part_fireflies());
    make_doc(
        "wfx_arcane_crystal_gate",
        "ARCANE_CRYSTAL_GATE",
        "Orbiting 3D bismuth rune crystals, sacred hexagram sigil, rising emerald-gold spirit ribbons and bioluminescent fireflies.",
        4.0,
        6509,
        emitters,
    )
}

fn preset_solar_vortex() -> EffectDoc {
    let mut emitters = Vec::new();
    emitters.extend(part_solar_helix());
    emitters.extend(part_solar_core());
    emitters.extend(part_rune_halo());
    emitters.push(with_ribbon(
        emitter(
            "solar_plasma_ribbons",
            "Solar_Plasma_Ribbons",
            891,
            120,
            [0.0, -0.95, 0.0],
            rate_spawn(36.0, 0.0, 4.0, S::Helix { radius: 0.86, height: 2.1, turns: 2.0, thickness: 0.08, axis: Axis::Y }, (1.3, 2.1), (0.036, 0.075), V::Directional { direction: [0.0, 1.0, 0.0], speed: RangeF::new(1.0, 1.6), spread: 0.14, jitter: 0.1 }),
            vec![F::SwirlField { axis: [0.0, 1.0, 0.0], center: [0.0, 0.1, 0.0], spin: 5.2, pull: 0.6, lift: 0.2, radius: 1.6 }, F::Drag { per_sec: 0.45 }],
            SpriteShape::Spark,
            BlendMode::Additive,
            Alignment::Velocity,
            1.1,
            1.25,
            0.3,
            grad(&[(0.0, [2.7, 0.95, 0.22, 0.94]), (0.5, [2.8, 1.75, 0.55, 0.84]), (1.0, [2.5, 2.25, 1.35, 0.0])]),
            curve(&[(0.0, 0.5), (0.28, 1.15), (1.0, 0.08)]),
        ),
        18,
        0.25,
    ));
    emitters.push(emitter(
        "solar_bouncing_embers",
        "Floor_Bounce_Embers",
        892,
        1200,
        [0.0, 0.5, 0.0],
        rate_spawn(240.0, 0.0, 4.0, S::Sphere { radius: 0.5 }, (1.2, 2.2), (0.018, 0.042), V::Radial { speed: RangeF::new(1.0, 2.4) }),
        vec![F::Gravity { accel: [0.0, -3.4, 0.0] }, F::ColliderPlane { y: -1.15, bounce: 0.58, friction: 0.22 }, F::Drag { per_sec: 0.35 }],
        SpriteShape::Spark,
        BlendMode::Additive,
        Alignment::Velocity,
        1.35,
        1.25,
        0.32,
        grad(&[(0.0, [2.8, 2.15, 0.85, 0.95]), (0.5, [2.3, 0.68, 0.1, 0.82]), (1.0, [0.7, 0.1, 0.02, 0.0])]),
        curve(&[(0.0, 0.6), (0.25, 1.1), (1.0, 0.08)]),
    ));
    make_doc(
        "wfx_solar_vortex",
        "SOLAR_VORTEX",
        "Helical solar plasma ribbons, floor-bouncing collider embers, blazing star core and sacred rune halo.",
        4.0,
        6510,
        emitters,
    )
}

pub const PRESETS: &[PresetEntry] = &[
    PresetEntry { id: "orbital_singularity", name: "Orbital Singularity", category: PartCategory::Motion, tagline: "5 emitters · 18k curl swarm & wireframe arcs", preview_time: 1.45, preview_dist: 6.2, build: preset_orbital_singularity },
    PresetEntry { id: "spectral_lightning", name: "Spectral Lightning", category: PartCategory::Electric, tagline: "4 emitters · 3D branching chromatic bolts", preview_time: 0.85, preview_dist: 5.8, build: preset_spectral_lightning },
    PresetEntry { id: "iridescent_helix", name: "Iridescent Helix", category: PartCategory::Motion, tagline: "4 emitters · 3D chrome blocks, orbs & ribbons", preview_time: 1.55, preview_dist: 6.3, build: preset_iridescent_helix },
    PresetEntry { id: "proximity_crystal", name: "Proximity Crystal", category: PartCategory::Light, tagline: "4 emitters · RGB dispersion crystal eruption", preview_time: 1.25, preview_dist: 5.2, build: preset_proximity_crystal },
    PresetEntry { id: "hard_light_fracture", name: "Hard Light Fracture", category: PartCategory::Magic, tagline: "4 emitters · Voronoi crack crystal & threads", preview_time: 1.15, preview_dist: 5.6, build: preset_hard_light_fracture },
    PresetEntry { id: "contour_surge", name: "Contour Surge", category: PartCategory::Magic, tagline: "4 emitters · gold-cyan isolines & bokeh orbs", preview_time: 1.25, preview_dist: 5.9, build: preset_contour_surge },
    PresetEntry { id: "abyssal_caustics", name: "Abyssal Caustics", category: PartCategory::Nature, tagline: "4 emitters · 3D tentacles & RGB caustics", preview_time: 1.35, preview_dist: 5.7, build: preset_abyssal_caustics },
    PresetEntry { id: "kinetic_burst_04", name: "Kinetic Burst 04", category: PartCategory::Magic, tagline: "9 emitters · flagship detonation", preview_time: 0.85, preview_dist: 7.4, build: preset_kinetic_burst },
    PresetEntry { id: "supernova_collapse", name: "Supernova Collapse", category: PartCategory::Light, tagline: "7 emitters · bismuth core, wireframe & ribbons", preview_time: 1.15, preview_dist: 6.2, build: preset_supernova_collapse },
    PresetEntry { id: "arcane_crystal_gate", name: "Arcane Crystal Gate", category: PartCategory::Magic, tagline: "5 emitters · bismuth pylons, runes & ribbons", preview_time: 1.25, preview_dist: 6.0, build: preset_arcane_crystal_gate },
];

pub const PARTS: &[PartEntry] = &[
    // Cinema 3D Mesh, Ribbon & Beam Parts
    PartEntry { id: "orbital_wireframe", name: "Orbital Wireframe", category: PartCategory::Motion, tagline: "3D geometric wireframe arcs & gyro rings", preview_time: 1.2, preview_dist: 5.4, build: part_orbital_wireframe },
    PartEntry { id: "singularity_hairlines", name: "Singularity Swirl", category: PartCategory::Motion, tagline: "18k curl-field hairlines & accretion ribbons", preview_time: 1.4, preview_dist: 5.8, build: part_singularity_hairlines },
    PartEntry { id: "spectral_lightning", name: "Spectral Lightning", category: PartCategory::Electric, tagline: "3D recursive branching chromatic lightning", preview_time: 0.8, preview_dist: 5.2, build: part_spectral_lightning },
    PartEntry { id: "iridescent_helix_blocks", name: "Metallic Helix", category: PartCategory::Motion, tagline: "3D chrome blocks, iridescent orbs & crimson silk", preview_time: 1.5, preview_dist: 5.4, build: part_iridescent_helix_blocks },
    PartEntry { id: "proximity_crystal_core", name: "Proximity Crystal", category: PartCategory::Light, tagline: "Morphing RGB dispersion crystal core & shards", preview_time: 1.2, preview_dist: 4.8, build: part_proximity_crystal_core },
    PartEntry { id: "hard_light_shell", name: "Hard Light Core", category: PartCategory::Magic, tagline: "Voronoi crack crystal monolith & splinters", preview_time: 1.1, preview_dist: 4.9, build: part_hard_light_shell },
    PartEntry { id: "contour_surge_core", name: "Contour Isolines", category: PartCategory::Magic, tagline: "Gold-to-cyan topographic isoline 3D shell", preview_time: 1.2, preview_dist: 5.0, build: part_contour_surge_core },
    PartEntry { id: "abyssal_tentacles", name: "Abyssal Tentacles", category: PartCategory::Nature, tagline: "Writhing 3D tentacles & RGB underwater caustics", preview_time: 1.3, preview_dist: 5.2, build: part_abyssal_tentacles },
    // Light
    PartEntry { id: "solar_core", name: "Solar Core", category: PartCategory::Light, tagline: "Radiant plasma + 8-ray flare", preview_time: 0.8, preview_dist: 4.5, build: part_solar_core },
    PartEntry { id: "shock_ring", name: "Shock Ring", category: PartCategory::Light, tagline: "Expanding energy rings & sparks", preview_time: 0.45, preview_dist: 5.5, build: part_shock_ring },
    PartEntry { id: "afterglow_pulse", name: "Afterglow Pulse", category: PartCategory::Light, tagline: "Warm gleaming star burst", preview_time: 0.55, preview_dist: 5.2, build: part_afterglow_pulse },
    PartEntry { id: "glacial_halo", name: "Glacial Halo", category: PartCategory::Light, tagline: "Orbiting frost-star ring", preview_time: 1.1, preview_dist: 5.4, build: part_glacial_halo },
    PartEntry { id: "supernova_flare", name: "Supernova Core", category: PartCategory::Light, tagline: "Star flare & accretion disc", preview_time: 0.9, preview_dist: 5.8, build: part_supernova_flare },
    // Motion
    PartEntry { id: "plasma_tendrils", name: "Plasma Tendrils", category: PartCategory::Motion, tagline: "Cyan-violet vortex ribbons", preview_time: 0.9, preview_dist: 5.8, build: part_plasma_tendrils },
    PartEntry { id: "solar_helix", name: "Solar Helix", category: PartCategory::Motion, tagline: "Rising golden spark column", preview_time: 1.2, preview_dist: 5.6, build: part_solar_helix },
    PartEntry { id: "frost_rays", name: "Frost Rays", category: PartCategory::Motion, tagline: "High-velocity cryo streaks", preview_time: 0.45, preview_dist: 5.6, build: part_frost_rays },
    PartEntry { id: "ice_shards", name: "Ice Shards", category: PartCategory::Motion, tagline: "Tumbling faceted cryo crystals", preview_time: 0.55, preview_dist: 5.4, build: part_ice_shards },
    PartEntry { id: "cyan_fountain", name: "Cyan Fountain", category: PartCategory::Motion, tagline: "Arcing teal-emerald jet", preview_time: 1.0, preview_dist: 5.8, build: part_cyan_fountain },
    PartEntry { id: "arc_pulse", name: "Arc Pulse", category: PartCategory::Motion, tagline: "Orbital electric bolt ribbons", preview_time: 0.65, preview_dist: 5.0, build: part_arc_pulse },
    // Nature
    PartEntry { id: "sakura_petals", name: "Sakura Petals", category: PartCategory::Nature, tagline: "Organic cherry blossom rain", preview_time: 1.4, preview_dist: 5.8, build: part_sakura_petals },
    PartEntry { id: "stardust_field", name: "Stardust Field", category: PartCategory::Nature, tagline: "Twinkling 8-ray star motes", preview_time: 1.2, preview_dist: 5.6, build: part_stardust_field },
    PartEntry { id: "fireflies", name: "Fireflies", category: PartCategory::Nature, tagline: "Rising bioluminescent stars", preview_time: 1.2, preview_dist: 5.6, build: part_fireflies },
    PartEntry { id: "jade_petals", name: "Jade Petals", category: PartCategory::Nature, tagline: "Spiraling emerald blossom leaves", preview_time: 1.1, preview_dist: 5.4, build: part_jade_petals },
    // Magic
    PartEntry { id: "void_rings", name: "Void Rings", category: PartCategory::Magic, tagline: "Counter-rotating portal rings", preview_time: 1.1, preview_dist: 5.6, build: part_void_rings },
    PartEntry { id: "rune_halo", name: "Rune Sigil", category: PartCategory::Magic, tagline: "Sacred hexagram ward & orbit", preview_time: 1.1, preview_dist: 5.2, build: part_rune_halo },
    PartEntry { id: "gold_lotus", name: "Gold Lotus", category: PartCategory::Magic, tagline: "Swirling golden petal bloom", preview_time: 1.0, preview_dist: 5.4, build: part_gold_lotus },
    PartEntry { id: "summon_spiral", name: "Summon Spiral", category: PartCategory::Magic, tagline: "Rising jade-cyan summoning helix", preview_time: 1.1, preview_dist: 5.6, build: part_summon_spiral },
    PartEntry { id: "sanctuary_ward", name: "Sanctuary Ward", category: PartCategory::Magic, tagline: "Healing rune & pulsing ring", preview_time: 1.1, preview_dist: 5.2, build: part_sanctuary_ward },
    // Electric
    PartEntry { id: "tesla_coil", name: "Tesla Coil", category: PartCategory::Electric, tagline: "Crackling high-voltage bolts", preview_time: 0.6, preview_dist: 5.2, build: part_tesla_coil },
    PartEntry { id: "sky_fork", name: "Sky Fork", category: PartCategory::Electric, tagline: "Downward lightning bolt strike", preview_time: 0.35, preview_dist: 5.8, build: part_sky_fork },
    PartEntry { id: "volt_ring", name: "Volt Ring", category: PartCategory::Electric, tagline: "Charged electric arc halo", preview_time: 0.65, preview_dist: 5.4, build: part_volt_ring },
    // Fire
    PartEntry { id: "torch_flame", name: "Torch Flame", category: PartCategory::Fire, tagline: "Turbulent fBM flame & sparks", preview_time: 0.9, preview_dist: 5.0, build: part_torch_flame },
    PartEntry { id: "ember_whirl", name: "Ember Whirl", category: PartCategory::Fire, tagline: "Spiraling vortex of embers", preview_time: 1.1, preview_dist: 5.6, build: part_ember_whirl },
    PartEntry { id: "ghost_fire", name: "Ghost Fire", category: PartCategory::Fire, tagline: "Spectral cyan-violet flame", preview_time: 1.0, preview_dist: 5.2, build: part_ghost_fire },
    PartEntry { id: "cinder_bed", name: "Cinder Bed", category: PartCategory::Fire, tagline: "Glowing floor embers & sparks", preview_time: 1.1, preview_dist: 5.4, build: part_cinder_bed },
    // Atmosphere (Smoke & Debris)
    PartEntry { id: "nebula_mist", name: "Nebula Mist", category: PartCategory::Atmosphere, tagline: "Volumetric fBM cosmic haze", preview_time: 1.4, preview_dist: 5.0, build: part_nebula_mist },
    PartEntry { id: "ash_plume", name: "Ash Plume", category: PartCategory::Atmosphere, tagline: "Rising turbulent smoke column", preview_time: 1.3, preview_dist: 5.4, build: part_ash_plume },
    PartEntry { id: "shatter_debris", name: "Shatter Debris", category: PartCategory::Atmosphere, tagline: "Faceted flying crystal fragments", preview_time: 0.55, preview_dist: 5.4, build: part_shatter_debris },
    PartEntry { id: "storm_clouds", name: "Storm Clouds", category: PartCategory::Atmosphere, tagline: "Swirling alpha-blended thunderhead", preview_time: 1.5, preview_dist: 5.6, build: part_storm_clouds },
];

pub fn part_preview_doc(part: &PartEntry) -> EffectDoc {
    make_doc(
        &format!("wfx_part_{}", part.id),
        &part.name.to_uppercase().replace(' ', "_"),
        part.tagline,
        4.0,
        4200 + part.id.len() as u32 * 13,
        (part.build)(),
    )
}

/// Build a single-particle studio hero showcase doc for previewing a `SpriteAsset`.
pub fn sprite_preview_doc(sprite: &SpriteAsset) -> EffectDoc {
    let em = emitter(
        "sprite_hero",
        "Sprite_Hero",
        88,
        16,
        [0.0, 0.0, 0.0],
        burst_spawn(
            vec![Burst { time: 0.0, count: 1 }],
            0.0,
            0.0,
            1.0,
            S::Point,
            (2.0, 2.0),
            (1.15, 1.15),
            V::Directional { direction: [1.0, 0.0, 0.0], speed: RangeF::new(0.0, 0.0), spread: 0.0, jitter: 0.0 },
        ),
        Vec::new(),
        sprite.shape,
        sprite.preview_blend,
        Alignment::Billboard,
        0.0,
        1.15,
        sprite.preview_softness,
        grad(&[(0.0, sprite.preview_color), (1.0, sprite.preview_color)]),
        curve(&[(0.0, 1.0), (1.0, 1.0)]),
    );
    make_doc(&format!("wfx_sprite_{}", sprite.id), sprite.shape.label(), sprite.tagline, 2.0, 88, vec![em])
}

/// Apply a production HDR material palette directly to an emitter.
pub fn apply_palette(em: &mut EmitterNode, pal: &PaletteAsset) {
    em.renderer.blend = pal.blend;
    em.renderer.emissive = pal.emissive;
    em.renderer.color_over_life = grad(pal.stops);
}

/// Compose a library part into `doc` according to `mode` and `opts`, validating before commit.
/// `ComposeMode::Replace` requires `replace_id` to name an existing emitter; otherwise it fails
/// and leaves `doc` unchanged.
pub fn apply_part(
    doc: &mut EffectDoc,
    part: &PartEntry,
    mode: ComposeMode,
    replace_id: Option<&str>,
    opts: &ComposeOpts,
) -> Result<(Option<String>, String), String> {
    apply_emitters(doc, (part.build)(), part.id, part.name, part.tagline, mode, replace_id, opts)
}

/// Compose a user-saved custom part into `doc` (same rules as [`apply_part`]).
pub fn apply_custom_part(
    doc: &mut EffectDoc,
    part: &CustomPart,
    mode: ComposeMode,
    replace_id: Option<&str>,
    opts: &ComposeOpts,
) -> Result<(Option<String>, String), String> {
    apply_emitters(doc, part.emitters.clone(), &part.id, &part.name, &part.tagline, mode, replace_id, opts)
}

#[allow(clippy::too_many_arguments)]
fn apply_emitters(
    doc: &mut EffectDoc,
    mut emitters: Vec<EmitterNode>,
    part_id: &str,
    display_name: &str,
    tagline: &str,
    mode: ComposeMode,
    replace_id: Option<&str>,
    opts: &ComposeOpts,
) -> Result<(Option<String>, String), String> {
    let scale = opts.scale.clamp(0.25, 3.0);
    let emissive = opts.emissive.clamp(0.1, 4.0);
    let delay = opts.start_delay.clamp(0.0, 12.0);
    for em in &mut emitters {
        em.renderer.size_scale = (em.renderer.size_scale * scale).clamp(0.05, 10.0);
        em.renderer.emissive = (em.renderer.emissive * emissive).clamp(0.0, 64.0);
        em.spawn.start_sec = (em.spawn.start_sec + delay).clamp(0.0, 3600.0);
        for b in &mut em.spawn.bursts {
            b.time = (b.time + delay).clamp(0.0, 3600.0);
        }
    }

    let mut candidate = match mode {
        ComposeMode::New => make_doc(
            &format!("wfx_{part_id}"),
            &display_name.to_uppercase().replace(' ', "_"),
            tagline,
            4.0f32.max(delay + 2.5),
            doc.seed.wrapping_add(17),
            Vec::new(),
        ),
        ComposeMode::Append => doc.clone(),
        ComposeMode::Replace => {
            let Some(rid) = replace_id else {
                return Err("REPLACE FAILED · no emitter selected to replace".into());
            };
            let Some(pos) = doc.nodes.iter().position(|n| n.id() == rid) else {
                return Err(format!("REPLACE FAILED · emitter '{rid}' not found"));
            };
            let mut c = doc.clone();
            c.nodes.remove(pos);
            c
        }
    };

    let mut first_added_id: Option<String> = None;
    for mut em in emitters {
        let base_id = em.id.clone();
        let base_name = em.name.clone();
        let mut suffix = 2u32;
        while candidate.nodes.iter().any(|n| n.id() == em.id || n.name() == em.name) {
            em.id = format!("{base_id}_{suffix}");
            em.name = format!("{base_name}_{suffix}");
            suffix += 1;
        }
        if first_added_id.is_none() {
            first_added_id = Some(em.id.clone());
        }
        candidate.nodes.push(Node::Emitter(em));
    }

    if candidate.duration_sec < delay + 1.0 {
        candidate.duration_sec = (delay + 2.5).min(3600.0);
    }
    candidate.validate().map_err(|e| format!("COMPOSE REJECTED · {e}"))?;
    *doc = candidate;
    let verb = match mode {
        ComposeMode::Append => "APPENDED",
        ComposeMode::Replace => "REPLACED WITH",
        ComposeMode::New => "NEW EFFECT FROM",
    };
    Ok((first_added_id, format!("{verb} {}", display_name.to_uppercase())))
}

// ---------------------------------------------------------------------------
// Filtering helpers shared by the docked library and the Explore Assets modal
// ---------------------------------------------------------------------------

pub fn preset_visible(p: &PresetEntry, filter_lower: &str) -> bool {
    filter_lower.is_empty() || p.name.to_lowercase().contains(filter_lower) || p.tagline.to_lowercase().contains(filter_lower)
}

pub fn part_visible(p: &PartEntry, filter_lower: &str, category: PartCategory, favorites: &HashSet<String>, only_favorites: bool) -> bool {
    (category == PartCategory::All || p.category == category)
        && (!only_favorites || favorites.contains(p.id))
        && (filter_lower.is_empty()
            || p.name.to_lowercase().contains(filter_lower)
            || p.tagline.to_lowercase().contains(filter_lower)
            || p.category.label().to_lowercase().contains(filter_lower))
}

pub fn custom_part_visible(p: &CustomPart, filter_lower: &str, category: PartCategory, favorites: &HashSet<String>, only_favorites: bool) -> bool {
    (category == PartCategory::All || p.category == category)
        && (!only_favorites || favorites.contains(&p.id))
        && (filter_lower.is_empty()
            || p.name.to_lowercase().contains(filter_lower)
            || p.tagline.to_lowercase().contains(filter_lower)
            || p.category.label().to_lowercase().contains(filter_lower))
}

// ---------------------------------------------------------------------------
// Custom parts: user-saved emitters persisted to `custom_parts.json`
// ---------------------------------------------------------------------------

pub const CUSTOM_PARTS_FILE: &str = "custom_parts.json";

/// A reusable part saved from emitter(s) in the editor.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CustomPart {
    pub id: String,
    pub name: String,
    #[serde(default = "default_custom_category")]
    pub category: PartCategory,
    #[serde(default)]
    pub tagline: String,
    pub emitters: Vec<EmitterNode>,
    #[serde(default = "default_custom_preview_time")]
    pub preview_time: f32,
    #[serde(default = "default_custom_preview_dist")]
    pub preview_dist: f32,
}

fn default_custom_category() -> PartCategory {
    PartCategory::Magic
}
fn default_custom_preview_time() -> f32 {
    1.0
}
fn default_custom_preview_dist() -> f32 {
    6.0
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CustomParts {
    #[serde(default)]
    pub parts: Vec<CustomPart>,
}

fn slugify(name: &str) -> String {
    let mut out = String::new();
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if !out.ends_with('_') && !out.is_empty() {
            out.push('_');
        }
    }
    let trimmed = out.trim_matches('_').to_string();
    if trimmed.is_empty() { "part".to_string() } else { trimmed }
}

impl CustomParts {
    /// Load saved parts; a missing or unreadable file yields an empty library.
    pub fn load(path: &Path) -> Self {
        std::fs::read_to_string(path)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent).map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
            }
        }
        let text = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        std::fs::write(path, text).map_err(|e| format!("cannot write {}: {e}", path.display()))
    }

    pub fn find(&self, id: &str) -> Option<&CustomPart> {
        self.parts.iter().find(|p| p.id == id)
    }

    pub fn remove(&mut self, id: &str) -> Option<CustomPart> {
        let idx = self.parts.iter().position(|p| p.id == id)?;
        Some(self.parts.remove(idx))
    }

    /// Save emitter(s) as a reusable part. Rejects empty names/emitters and invalid docs.
    pub fn add_from_emitters(&mut self, name: &str, category: PartCategory, mut emitters: Vec<EmitterNode>) -> Result<CustomPart, String> {
        let name = name.trim();
        if name.is_empty() {
            return Err("CUSTOM PART NEEDS A NAME".into());
        }
        if emitters.is_empty() {
            return Err("SELECT AN EMITTER TO SAVE AS A PART".into());
        }
        // Custom parts store emitters only, not document assets. A texture alias would be
        // undeclared when the part is appended to another document, so strip the binding and
        // let the user bind a texture after inserting the part.
        for em in &mut emitters {
            em.renderer.texture = None;
        }
        let category = if category == PartCategory::All { PartCategory::Magic } else { category };
        let slug = slugify(name);
        let mut id = format!("custom_{slug}");
        let mut n = 2u32;
        while self.parts.iter().any(|p| p.id == id) {
            id = format!("custom_{slug}_{n}");
            n += 1;
        }
        let tagline = format!("{} emitter{} · custom", emitters.len(), if emitters.len() == 1 { "" } else { "s" });
        let probe = make_doc(
            &format!("wfx_{id}"),
            &name.to_uppercase().replace(' ', "_"),
            &tagline,
            4.0,
            9000u32.wrapping_add(self.parts.len() as u32 * 37),
            emitters.clone(),
        );
        probe.validate().map_err(|e| format!("PART REJECTED · {e}"))?;
        let part = CustomPart {
            id,
            name: name.to_string(),
            category,
            tagline,
            emitters,
            preview_time: 1.0,
            preview_dist: 6.0,
        };
        self.parts.push(part.clone());
        Ok(part)
    }
}

/// Preview document for a custom part thumbnail.
pub fn custom_preview_doc(part: &CustomPart) -> EffectDoc {
    make_doc(
        &format!("wfx_{}", part.id),
        &part.name.to_uppercase().replace(' ', "_"),
        &part.tagline,
        4.0,
        7700u32.wrapping_add(part.id.len() as u32 * 13),
        part.emitters.clone(),
    )
}

/// Synthesize a validated multi-emitter `.wfx.json` effect from a natural-language prompt.
pub fn synthesize_effect_from_prompt(prompt: &str) -> Result<(EffectDoc, String), String> {
    let trimmed = prompt.trim();
    let lower = trimmed.to_ascii_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| lower.contains(w));

    let (mut doc, base_label) = if has(&["lightning", "thunder", "bolt", "electric", "arc", "storm", "plasma"]) {
        (preset_spectral_lightning(), "SPECTRAL_LIGHTNING")
    } else if has(&["singularity", "black hole", "orbital", "wireframe", "galaxy", "vortex"]) {
        (preset_orbital_singularity(), "ORBITAL_SINGULARITY")
    } else if has(&["metallic", "chrome", "block", "square", "helix", "iridescent", "orb", "ribbon"]) {
        (preset_iridescent_helix(), "IRIDESCENT_HELIX")
    } else if has(&["proximity", "crystal", "quartz", "prism", "emerald", "gem", "ice", "frost"]) {
        (preset_proximity_crystal(), "PROXIMITY_CRYSTAL")
    } else if has(&["hard light", "crack", "fracture", "shatter", "violet", "void"]) {
        (preset_hard_light_fracture(), "HARD_LIGHT_FRACTURE")
    } else if has(&["contour", "shield", "third eye", "isoline", "wave", "topo", "aura"]) {
        (preset_contour_surge(), "CONTOUR_SURGE")
    } else if has(&["tentacle", "caustic", "underwater", "abyss", "ocean", "water", "creature"]) {
        (preset_abyssal_caustics(), "ABYSSAL_CAUSTICS")
    } else if has(&["supernova", "star", "cosmic", "collapse", "nebula"]) {
        (preset_supernova_collapse(), "SUPERNOVA_COLLAPSE")
    } else if has(&["rune", "arcane", "sanctuary", "magic", "portal", "heal", "spirit"]) {
        (preset_arcane_crystal_gate(), "ARCANE_CRYSTAL_GATE")
    } else if has(&["fire", "solar", "ember", "lava", "flame", "torch", "inferno"]) {
        (preset_solar_vortex(), "SOLAR_VORTEX")
    } else {
        (preset_kinetic_burst(), "KINETIC_BURST_04")
    };

    // Optional palette re-tint from prompt colour keywords.
    let palette_idx = if has(&["gold", "solar", "amber", "fire", "flame", "lava"]) {
        Some(0usize)
    } else if has(&["ice", "frost", "cryo", "glacial", "blue"]) {
        Some(1usize)
    } else if has(&["void", "violet", "purple", "arcane", "magenta"]) {
        Some(2usize)
    } else if has(&["emerald", "jade", "green", "poison", "acid", "nature"]) {
        Some(3usize)
    } else if has(&["sakura", "pink", "rose", "cherry", "blossom"]) {
        Some(4usize)
    } else if has(&["crimson", "red", "blood", "ember", "volcanic"]) {
        Some(5usize)
    } else if has(&["cyan", "electric", "neon", "teal", "aqua"]) {
        Some(6usize)
    } else {
        None
    };

    let emissive_scale = if has(&["intense", "bright", "blinding", "overdrive", "massive", "hdr"]) {
        1.35
    } else if has(&["subtle", "soft", "gentle", "calm", "quiet"]) {
        0.72
    } else {
        1.0
    };
    let rate_scale = if has(&["dense", "swarm", "massive", "heavy", "intense"]) {
        1.35
    } else if has(&["sparse", "minimal", "subtle", "light"]) {
        0.65
    } else {
        1.0
    };

    let mut extras: Vec<&str> = Vec::new();
    if let Some(pidx) = palette_idx {
        let pal = &PALETTES[pidx];
        for n in &mut doc.nodes {
            if let Some(em) = n.as_emitter_mut() {
                if em.renderer.kind == RendererKind::Sprite && em.renderer.blend == BlendMode::Additive {
                    apply_palette(em, pal);
                }
            }
        }
        extras.push(pal.name);
    }

    if has(&["bounce", "floor", "ground", "collide"]) {
        for n in &mut doc.nodes {
            if let Some(em) = n.as_emitter_mut() {
                if em.forces.len() < 8 && !em.forces.iter().any(|f| matches!(f, F::ColliderPlane { .. })) {
                    em.forces.push(F::ColliderPlane { y: -1.15, bounce: 0.62, friction: 0.2 });
                }
            }
        }
        extras.push("Floor Collider");
    }

    for n in &mut doc.nodes {
        if let Some(em) = n.as_emitter_mut() {
            em.renderer.emissive = (em.renderer.emissive * emissive_scale).clamp(0.1, 16.0);
            em.spawn.rate = (em.spawn.rate * rate_scale).clamp(0.0, 20000.0);
        }
    }

    // Compose one secondary part if prompt combines two distinct motifs.
    if has(&["ring", "shockwave"]) && base_label != "ORBITAL_SINGULARITY" {
        apply_part(&mut doc, &PARTS[0], ComposeMode::Append, None, &ComposeOpts::default())?;
        extras.push("+Orbital Wireframe");
    } else if has(&["petal", "sakura", "blossom"]) {
        if let Some(p) = PARTS.iter().find(|p| p.id == "sakura_petals") {
            apply_part(&mut doc, p, ComposeMode::Append, None, &ComposeOpts::default())?;
            extras.push("+Sakura Petals");
        }
    }

    if !trimmed.is_empty() {
        let slug = slugify(trimmed);
        let short_slug: String = slug.chars().take(28).collect();
        doc.id = format!("wfx_prompt_{short_slug}");
        let title: String = trimmed.chars().take(42).collect::<String>().to_uppercase();
        doc.name = title;
        // The validator limits descriptions to 4096 characters; long prompts must not
        // produce an invalid document.
        doc.description = format!("Prompt-synthesized VFX: {trimmed}").chars().take(4096).collect();
    }
    doc.validate().map_err(|e| format!("synthesized effect is invalid: {e}"))?;

    let extra_str = if extras.is_empty() { String::new() } else { format!(" · {}", extras.join(" · ")) };
    let summary = format!(
        "SYNTHESIZED {} ({} EMITTERS){}",
        base_label,
        doc.emitters().len(),
        extra_str.to_uppercase()
    );
    Ok((doc, summary))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_presets_validate() {
        assert_eq!(PRESETS.len(), 10);
        for p in PRESETS {
            let doc = (p.build)();
            if let Err(e) = doc.validate() {
                panic!("preset '{}' failed validation: {}", p.id, e);
            }
            assert!(!doc.nodes.is_empty(), "preset '{}' has no emitters", p.id);
        }
    }

    #[test]
    fn all_parts_validate_and_compose() {
        let base = preset_kinetic_burst();
        for part in PARTS {
            let standalone = part_preview_doc(part);
            if let Err(e) = standalone.validate() {
                panic!("part '{}' standalone failed validation: {}", part.id, e);
            }
            let mut appended = base.clone();
            let before = appended.nodes.len();
            apply_part(&mut appended, part, ComposeMode::Append, None, &ComposeOpts::default())
                .unwrap_or_else(|e| panic!("part '{}' failed append: {}", part.id, e));
            assert!(appended.nodes.len() > before);
            appended.validate().unwrap_or_else(|e| panic!("appended '{}' invalid: {}", part.id, e));
        }
    }

    #[test]
    fn replace_requires_existing_target() {
        let base = preset_proximity_crystal();
        let before = base.clone();
        let part = PARTS.iter().find(|p| p.id == "solar_core").expect("solar_core part");

        // Missing or unknown replace_id fails and leaves the document untouched.
        let mut doc = base.clone();
        let missing = apply_part(&mut doc, part, ComposeMode::Replace, None, &ComposeOpts::default());
        assert!(missing.is_err(), "replace without replace_id must fail");
        assert_eq!(doc, before);
        let unknown = apply_part(&mut doc, part, ComposeMode::Replace, Some("missing_emitter"), &ComposeOpts::default());
        assert!(unknown.is_err(), "replace with an unknown emitter must fail");
        assert_eq!(doc, before);

        // Custom parts follow the same rule.
        let mut custom_parts = CustomParts::default();
        let cp = custom_parts
            .add_from_emitters("Tiny Spark", PartCategory::Light, vec![base.emitters()[0].clone()])
            .expect("custom part");
        let custom_missing = apply_custom_part(&mut doc, &cp, ComposeMode::Replace, Some("nope"), &ComposeOpts::default());
        assert!(custom_missing.is_err(), "custom replace with an unknown emitter must fail");
        assert_eq!(doc, before);

        // A matching replace_id swaps the emitter and still validates.
        let target = base.emitters()[0].id.clone();
        let (first_id, _msg) = apply_part(&mut doc, part, ComposeMode::Replace, Some(&target), &ComposeOpts::default())
            .expect("replace with existing emitter");
        assert!(doc.emitter(&target).is_none(), "old emitter '{}' should be removed", target);
        assert!(first_id.is_some_and(|id| doc.emitter(&id).is_some()));
        doc.validate().expect("replaced doc valid");
    }

    #[test]
    fn catalog_metadata_is_consistent() {
        use std::collections::HashSet;
        let slug_ok = |s: &str| {
            !s.is_empty() && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        };

        assert_eq!(PRESETS.len(), 10, "preset catalog should hold 10 presets");
        let mut preset_ids = HashSet::new();
        let mut preset_names = HashSet::new();
        for p in PRESETS {
            assert!(slug_ok(p.id), "preset id '{}' is not a slug", p.id);
            assert!(preset_ids.insert(p.id), "duplicate preset id '{}'", p.id);
            assert!(preset_names.insert(p.name), "duplicate preset name '{}'", p.name);
            assert!(!p.name.trim().is_empty() && !p.tagline.trim().is_empty(), "preset '{}' needs a name and tagline", p.id);
            assert!(p.category != PartCategory::All, "preset '{}' uses the All filter category", p.id);
            let doc = (p.build)();
            assert_eq!(doc.id, format!("wfx_{}", p.id), "preset '{}' builds a different doc id", p.id);
            assert!(
                p.preview_time.is_finite() && p.preview_time >= 0.0 && p.preview_time <= doc.duration_sec,
                "preset '{}' preview_time {} is outside 0..={}",
                p.id,
                p.preview_time,
                doc.duration_sec
            );
            assert!(p.preview_dist.is_finite() && p.preview_dist > 0.0, "preset '{}' has invalid preview_dist", p.id);
        }

        assert_eq!(PARTS.len(), 39, "part catalog should hold 39 parts");
        let mut part_ids = HashSet::new();
        let mut part_names = HashSet::new();
        for p in PARTS {
            assert!(slug_ok(p.id), "part id '{}' is not a slug", p.id);
            assert!(part_ids.insert(p.id), "duplicate part id '{}'", p.id);
            assert!(part_names.insert(p.name), "duplicate part name '{}'", p.name);
            assert!(!p.name.trim().is_empty() && !p.tagline.trim().is_empty(), "part '{}' needs a name and tagline", p.id);
            assert!(p.category != PartCategory::All, "part '{}' uses the All filter category", p.id);
            let doc = part_preview_doc(p);
            assert!(!doc.nodes.is_empty(), "part '{}' builds no emitters", p.id);
            assert!(
                p.preview_time.is_finite() && p.preview_time >= 0.0 && p.preview_time <= doc.duration_sec,
                "part '{}' preview_time {} is outside 0..={}",
                p.id,
                p.preview_time,
                doc.duration_sec
            );
            assert!(p.preview_dist.is_finite() && p.preview_dist > 0.0, "part '{}' has invalid preview_dist", p.id);
        }

        assert_eq!(SPRITE_ASSETS.len(), 13, "sprite catalog should hold 13 shapes");
        let mut sprite_ids = HashSet::new();
        let mut shapes = HashSet::new();
        for s in SPRITE_ASSETS {
            assert!(slug_ok(s.id), "sprite id '{}' is not a slug", s.id);
            assert!(sprite_ids.insert(s.id), "duplicate sprite id '{}'", s.id);
            assert!(shapes.insert(format!("{:?}", s.shape)), "sprite '{}' reuses a shape", s.id);
            assert!(!s.tagline.trim().is_empty(), "sprite '{}' needs a tagline", s.id);
            assert!(s.preview_color.iter().all(|c| c.is_finite() && *c >= 0.0), "sprite '{}' has an invalid preview color", s.id);
            assert!(
                s.preview_softness.is_finite() && (0.0..=1.0).contains(&s.preview_softness),
                "sprite '{}' preview_softness out of 0..=1",
                s.id
            );
        }
        for shape in SpriteShape::ALL {
            assert!(shapes.contains(&format!("{shape:?}")), "sprite catalog misses shape {shape:?}");
        }

        let mut palette_names = HashSet::new();
        assert_eq!(PALETTES.len(), 8, "palette catalog should hold 8 HDR palettes");
        for pal in PALETTES {
            assert!(!pal.name.trim().is_empty() && !pal.tagline.trim().is_empty(), "palette needs a name and tagline");
            assert!(palette_names.insert(pal.name), "duplicate palette name '{}'", pal.name);
            assert!(pal.emissive.is_finite() && pal.emissive > 0.0, "palette '{}' has invalid emissive", pal.name);
            assert!(pal.stops.len() >= 2 && pal.stops.len() <= 8, "palette '{}' needs 2..=8 stops", pal.name);
            let mut last_t = f32::NEG_INFINITY;
            for &(t, color) in pal.stops {
                assert!(t.is_finite() && (0.0..=1.0).contains(&t), "palette '{}' stop t={t} out of 0..=1", pal.name);
                assert!(t > last_t, "palette '{}' stops must increase strictly", pal.name);
                last_t = t;
                assert!(
                    color.iter().all(|c| c.is_finite() && (0.0..=64.0).contains(c)),
                    "palette '{}' stop color out of range",
                    pal.name
                );
            }
            assert_eq!(pal.stops.first().map(|s| s.0), Some(0.0), "palette '{}' must start at t=0", pal.name);
            assert_eq!(pal.stops.last().map(|s| s.0), Some(1.0), "palette '{}' must end at t=1", pal.name);
        }
    }

    #[test]
    fn all_sprites_and_palettes_validate() {
        assert_eq!(SPRITE_ASSETS.len(), 13);
        for s in SPRITE_ASSETS {
            let doc = sprite_preview_doc(s);
            doc.validate().unwrap_or_else(|e| panic!("sprite '{}' invalid: {}", s.id, e));
        }
        let mut base = preset_kinetic_burst();
        let em_id = base.emitters()[0].id.clone();
        for pal in PALETTES {
            apply_palette(base.emitter_mut(&em_id).unwrap(), pal);
            base.validate().unwrap_or_else(|e| panic!("palette '{}' invalid: {}", pal.name, e));
        }
    }

    #[test]
    fn prompt_to_vfx_synthesizes_valid_effects() {
        for prompt in [
            "spectral branching violet lightning storm",
            "iridescent metallic chrome cubes flowing along a helix with crimson ribbons",
            "emerald proximity crystal with floor bounce sparks",
            "underwater abyssal tentacles with glowing caustics",
        ] {
            let (doc, summary) = synthesize_effect_from_prompt(prompt).expect("prompt synthesis");
            doc.validate().unwrap_or_else(|e| panic!("prompt '{prompt}' invalid: {e}"));
            assert!(!summary.is_empty());
            assert!(!doc.emitters().is_empty());
        }
    }

    #[test]
    fn prompt_to_vfx_truncates_long_descriptions_and_keeps_the_document_valid() {
        let long = "x".repeat(5000);
        let (doc, _) = synthesize_effect_from_prompt(&long).expect("long prompt still synthesizes");
        assert!(doc.description.chars().count() <= 4096);
        doc.validate().expect("long-prompt document must validate");
    }

    #[test]
    fn custom_parts_strip_texture_bindings_that_the_part_cannot_carry() {
        let mut parts = CustomParts::default();
        let mut src = preset_kinetic_burst();
        let em = src.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).expect("emitter");
        em.renderer.texture = Some("spark_atlas".into());
        let cp = parts.add_from_emitters("Textured Spark", PartCategory::Light, vec![em.clone()]).expect("custom part");
        assert!(cp.emitters[0].renderer.texture.is_none(), "texture alias must be stripped from custom parts");
        custom_preview_doc(&cp).validate().expect("custom part preview validates without undeclared assets");
    }

    #[test]
    fn custom_parts_save_apply_and_round_trip() {
        let mut parts = CustomParts::default();
        let src = preset_kinetic_burst();
        let picked = vec![src.emitters()[0].clone()];
        let cp = parts.add_from_emitters("My Spark", PartCategory::Light, picked).expect("add custom part");
        assert!(cp.id.starts_with("custom_my_spark"), "{}", cp.id);
        custom_preview_doc(&cp).validate().expect("custom preview doc");

        let mut base = preset_proximity_crystal();
        let before = base.nodes.len();
        apply_custom_part(&mut base, &cp, ComposeMode::Append, None, &ComposeOpts::default()).expect("append custom part");
        assert_eq!(base.nodes.len(), before + 1);
        base.validate().expect("appended custom part doc");

        assert!(parts.add_from_emitters("   ", PartCategory::Light, vec![]).is_err());
        assert!(parts.add_from_emitters("Empty", PartCategory::Light, vec![]).is_err());

        let path = std::env::temp_dir().join("wanga_custom_parts_round_trip.json");
        parts.save(&path).expect("save custom parts");
        let loaded = CustomParts::load(&path);
        assert_eq!(loaded.parts.len(), 1);
        assert_eq!(loaded.parts[0].name, "My Spark");
        assert_eq!(loaded.parts[0].category, PartCategory::Light);
        let _ = std::fs::remove_file(&path);
        assert!(CustomParts::load(&path).parts.is_empty());
    }
}
