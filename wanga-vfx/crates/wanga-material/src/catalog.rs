//! 36 procedural PBR, optical, mineral, organic, and VFX materials:
//! - 0..=23: All 24 Caldera Bathhouse materials (with full coat, sheen & transmission optical responses).
//! - 24..=35: 12 next-gen optical, mineral, organic & VFX shaders from GLSL Studies, Shader Skills,
//!   Blender Cycles/Geometry Nodes studies, and cinematic VFX references.

use crate::mesh::PreviewMesh;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MaterialFamily {
    All,
    Stone,
    Metal,
    Ceramic,
    Wood,
    Fibre,
    Organic,
    Optical,
    Mineral,
    VfxEnergy,
}

impl MaterialFamily {
    pub const FILTERS: [MaterialFamily; 10] = [
        MaterialFamily::All,
        MaterialFamily::VfxEnergy,
        MaterialFamily::Optical,
        MaterialFamily::Mineral,
        MaterialFamily::Metal,
        MaterialFamily::Stone,
        MaterialFamily::Organic,
        MaterialFamily::Ceramic,
        MaterialFamily::Wood,
        MaterialFamily::Fibre,
    ];

    pub fn label(self) -> &'static str {
        match self {
            MaterialFamily::All => "ALL",
            MaterialFamily::Stone => "STONE",
            MaterialFamily::Metal => "METAL",
            MaterialFamily::Ceramic => "CERAMIC",
            MaterialFamily::Wood => "WOOD",
            MaterialFamily::Fibre => "FIBRE",
            MaterialFamily::Organic => "ORGANIC",
            MaterialFamily::Optical => "OPTICAL",
            MaterialFamily::Mineral => "MINERAL",
            MaterialFamily::VfxEnergy => "VFX / ENERGY",
        }
    }

    pub fn accent_rgb(self) -> [u8; 3] {
        match self {
            MaterialFamily::All => [0x94, 0x9E, 0xAE],
            MaterialFamily::Stone => [0x94, 0xA3, 0xB8],
            MaterialFamily::Metal => [0xEA, 0xB3, 0x08],
            MaterialFamily::Ceramic => [0x06, 0xB6, 0xD4],
            MaterialFamily::Wood => [0xD9, 0x77, 0x06],
            MaterialFamily::Fibre => [0xC5, 0xAE, 0x95],
            MaterialFamily::Organic => [0x22, 0xC5, 0x5E],
            MaterialFamily::Optical => [0x38, 0xBD, 0xF8],
            MaterialFamily::Mineral => [0xA8, 0x55, 0xF7],
            MaterialFamily::VfxEnergy => [0xF9, 0x73, 0x16],
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct MaterialSpec {
    pub id: &'static str,
    pub shader_id: u32,
    pub name: &'static str,
    pub family: MaterialFamily,
    pub source_credit: &'static str,
    pub note: &'static str,
    /// Default physical height/displacement depth multiplier.
    pub depth: f32,
    pub clearcoat: f32,
    pub clearcoat_rough: f32,
    pub sheen: f32,
    pub sheen_color: [f32; 3],
    pub transmission: f32,
    pub ior: f32,
    pub dispersion: f32,
    pub iridescence: f32,
    pub film_thickness_nm: f32,
    pub sss: f32,
    pub sss_color: [f32; 3],
    pub emissive: f32,
    pub animated: bool,
    pub default_mesh: PreviewMesh,
}

const fn base_spec(
    id: &'static str,
    shader_id: u32,
    name: &'static str,
    family: MaterialFamily,
    source_credit: &'static str,
    note: &'static str,
    depth: f32,
) -> MaterialSpec {
    MaterialSpec {
        id,
        shader_id,
        name,
        family,
        source_credit,
        note,
        depth,
        clearcoat: 0.0,
        clearcoat_rough: 0.16,
        sheen: 0.0,
        sheen_color: [0.77, 0.68, 0.58],
        transmission: 0.0,
        ior: 1.50,
        dispersion: 0.0,
        iridescence: 0.0,
        film_thickness_nm: 480.0,
        sss: 0.0,
        sss_color: [0.85, 0.25, 0.18],
        emissive: 0.0,
        animated: false,
        default_mesh: PreviewMesh::CalibrationBall,
    }
}

pub const MATERIALS: &[MaterialSpec] = &[
    // --- 01..24: Caldera 24 Bathhouse Surfaces ---
    MaterialSpec { clearcoat: 0.35, clearcoat_rough: 0.09, ..base_spec("marble", 0, "Rosso Breccia", MaterialFamily::Stone, "Caldera", "Pale calcite threads split oxblood stone into angular breccia islands with flush polished coat.", 0.028) },
    base_spec("hammer", 1, "Planished Copper", MaterialFamily::Metal, "Caldera", "Overlapping planishing hammer dimples with tilted specular shoulders and warm soot patina.", 0.085),
    base_spec("oxide", 2, "Verdigris Oxide", MaterialFamily::Metal, "Caldera", "Patina crust transitioning from warm exposed copper into azurite and malachite oxidation.", 0.068),
    MaterialSpec { clearcoat: 0.52, clearcoat_rough: 0.08, ..base_spec("tile", 3, "Lagoon Zellige", MaterialFamily::Ceramic, "Caldera", "Hand-cut glazed teal terracotta tiles with slight tilt variation and recessed mortar joints.", 0.088) },
    base_spec("plaster", 4, "Sienna Limewash", MaterialFamily::Stone, "Caldera", "Trowel-swept warm lime plaster with fine mineral sand pits and matte chalky falloff.", 0.052),
    base_spec("cedar", 5, "Charred Cedar", MaterialFamily::Wood, "Caldera", "Shou Sugi Ban planked cedar with deep carbonized wood grain and subtle resin sheen.", 0.078),
    base_spec("brass", 6, "Satin Brass", MaterialFamily::Metal, "Caldera", "Fine directional brushed satin brass with subtle micro-scratches and soft oxide wear.", 0.032),
    MaterialSpec { clearcoat: 0.58, clearcoat_rough: 0.07, ..base_spec("celadon", 7, "Celadon Crackle", MaterialFamily::Ceramic, "Caldera", "Jade-green stoneware glaze laced with dual-scale Voronoi craze lines and iron freckles.", 0.036) },
    MaterialSpec { transmission: 0.92, ior: 1.52, dispersion: 0.25, clearcoat: 0.30, clearcoat_rough: 0.04, ..base_spec("glass", 8, "Reeded Glass", MaterialFamily::Optical, "Caldera", "Architectural fluted glass ribs with continuous valley refraction and fine drawing striae.", 0.092) },
    MaterialSpec { clearcoat: 0.28, clearcoat_rough: 0.14, ..base_spec("walnut", 9, "Oiled Walnut", MaterialFamily::Wood, "Caldera", "Cathedral walnut grain with dark knots, early/late growth rings and open-pore vessels.", 0.044) },
    base_spec("basket", 10, "Basket Willow", MaterialFamily::Fibre, "Caldera", "Over-under alternating willow stakes and woven strips with natural bark fibre tone.", 0.105),
    MaterialSpec { sheen: 0.28, ..base_spec("linen", 11, "Undyed Linen", MaterialFamily::Fibre, "Caldera", "High-frequency plain-weave linen yarns with slub variation and soft grazing fibre sheen.", 0.064) },
    MaterialSpec { sheen: 0.36, sheen_color: [0.92, 0.88, 0.81], ..base_spec("terry", 12, "Ivory Terry", MaterialFamily::Fibre, "Caldera", "Dual-layer looped cotton terry pile with soft isotropic scatter and micro-fuzz.", 0.075) },
    base_spec("basalt", 13, "Cavern Basalt", MaterialFamily::Stone, "Caldera", "Sheared volcanic basalt strata with fault crevices, angular fractures and mineral dust.", 0.115),
    MaterialSpec { clearcoat: 0.44, clearcoat_rough: 0.06, ..base_spec("wetrock", 14, "Waterline Basalt", MaterialFamily::Stone, "Caldera", "Damp darkened basalt shelves with glossy wet pools contrasting matte grit crests.", 0.095) },
    MaterialSpec { sheen: 0.24, sheen_color: [0.58, 0.74, 0.22], ..base_spec("moss", 15, "Cushion Moss", MaterialFamily::Organic, "Caldera", "Clustered velvet moss mounds built from 3-layer oriented Voronoi gametophyte tips.", 0.098) },
    MaterialSpec { clearcoat: 0.34, clearcoat_rough: 0.14, sss: 0.38, sss_color: [0.35, 0.72, 0.14], ..base_spec("leaf", 16, "Elephant Ear Leaf", MaterialFamily::Organic, "Caldera", "Waxy tropical leaf blade with midrib, pinnate veins, cellular reticulation and backlit SSS.", 0.056) },
    MaterialSpec { sss: 0.28, sss_color: [0.30, 0.65, 0.12], ..base_spec("fern", 17, "Fern Canopy", MaterialFamily::Organic, "Caldera", "Four overlapping generations of procedural fern fronds with rachis stems and leaflets.", 0.088) },
    base_spec("cast", 18, "Cast Portal Concrete", MaterialFamily::Stone, "Caldera", "Architectural board-formed concrete with air-void bug holes and fine exposed aggregate.", 0.058),
    MaterialSpec { clearcoat: 0.40, clearcoat_rough: 0.07, ..base_spec("slate", 19, "Wet Flagstone", MaterialFamily::Stone, "Caldera", "Irregular cleaved slate flagstones separated by sandy mortar and darkened rain puddles.", 0.082) },
    MaterialSpec { clearcoat: 0.32, clearcoat_rough: 0.10, ..base_spec("terrazzo", 20, "Honey Terrazzo", MaterialFamily::Stone, "Caldera", "Three-scale angular marble and amber aggregate chips suspended in polished warm cement.", 0.032) },
    base_spec("pebbles", 21, "River Shingle", MaterialFamily::Stone, "Caldera", "Smooth convex river pebbles with quartz bands packed tightly into dark wet silt.", 0.120),
    base_spec("steel", 22, "Blackened Steel", MaterialFamily::Metal, "Caldera", "Hot-rolled mill scale steel with fine directional grinding scratches and bare bright edges.", 0.042),
    MaterialSpec { transmission: 0.94, ior: 1.333, dispersion: 0.18, clearcoat: 0.40, clearcoat_rough: 0.03, animated: true, ..base_spec("water", 23, "Spring Water", MaterialFamily::Optical, "Caldera", "Animated multi-band thermal spring ripples with Fresnel sky reflection and teal depth.", 0.068) },

    // --- 25..36: Next-Gen VFX, Optical, Mineral & Organic Shaders (Surpassing Caldera) ---
    MaterialSpec {
        transmission: 0.92,
        ior: 1.56,
        dispersion: 1.15,
        clearcoat: 0.65,
        clearcoat_rough: 0.04,
        iridescence: 0.25,
        film_thickness_nm: 420.0,
        emissive: 1.0,
        animated: true,
        default_mesh: PreviewMesh::CrystalCluster,
        ..base_spec("proximity_crystal", 24, "Proximity Dispersion Crystal", MaterialFamily::VfxEnergy, "Reference Video + .blend", "Animated proximity morph from matte porcelain into spiky RGB-dispersive emerald/cyan crystal facets.", 0.165)
    },
    MaterialSpec {
        transmission: 0.55,
        ior: 1.52,
        dispersion: 0.65,
        clearcoat: 0.50,
        clearcoat_rough: 0.06,
        emissive: 2.6,
        animated: true,
        default_mesh: PreviewMesh::CalibrationBall,
        ..base_spec("hard_light_crack", 25, "Hard-Light Crack Crystal", MaterialFamily::VfxEnergy, "Reference Video (hard light)", "Translucent crystalline shell laced with razor-sharp glowing ultraviolet Voronoi cracks & reveal pulse.", 0.085)
    },
    MaterialSpec {
        clearcoat: 0.35,
        clearcoat_rough: 0.10,
        iridescence: 0.35,
        film_thickness_nm: 540.0,
        emissive: 2.8,
        animated: true,
        default_mesh: PreviewMesh::TorusKnot,
        ..base_spec("contour_energy", 26, "Third-Eye Contour Energy", MaterialFamily::VfxEnergy, "Reference Video (shield)", "Obsidian sculpted surface swept by glowing gold-to-cyan topographic isoline waves and harmonic pulses.", 0.055)
    },
    MaterialSpec {
        clearcoat: 0.45,
        clearcoat_rough: 0.04,
        iridescence: 1.0,
        film_thickness_nm: 620.0,
        emissive: 1.45,
        animated: true,
        default_mesh: PreviewMesh::TorusKnot,
        ..base_spec("iridescent_chrome", 27, "Iridescent Liquid Chrome", MaterialFamily::VfxEnergy, "Reference Video (Metallic Flow)", "Anisotropic brushed chrome ribs with 14-band thin-film soap/oil interference and crimson emissive seams.", 0.072)
    },
    MaterialSpec {
        transmission: 0.88,
        ior: 1.333,
        dispersion: 0.95,
        clearcoat: 0.50,
        clearcoat_rough: 0.03,
        emissive: 1.35,
        animated: true,
        default_mesh: PreviewMesh::ReliefPlate,
        ..base_spec("underwater_caustics", 28, "Underwater Chromatic Caustics", MaterialFamily::Optical, ".blend + Shader Skills", "Dual-layer animated Voronoi dispersion caustics with RGB prism split and Beer-Lambert aqua depth.", 0.075)
    },
    MaterialSpec {
        clearcoat: 0.48,
        clearcoat_rough: 0.18,
        sss: 0.92,
        sss_color: [0.95, 0.18, 0.12],
        sheen: 0.18,
        sheen_color: [0.92, 0.62, 0.56],
        default_mesh: PreviewMesh::TorusKnot,
        ..base_spec("organic_flesh", 29, "Organic Subsurface Flesh", MaterialFamily::Organic, "Cycles Flesh .blend", "Multi-scale Voronoi skin pores, sub-dermal capillary networks, wet clearcoat sheen and deep red SSS.", 0.088)
    },
    MaterialSpec {
        clearcoat: 0.55,
        clearcoat_rough: 0.12,
        iridescence: 0.42,
        film_thickness_nm: 510.0,
        sss: 0.45,
        sss_color: [0.16, 0.85, 0.95],
        emissive: 1.65,
        animated: true,
        default_mesh: PreviewMesh::TorusKnot,
        ..base_spec("abyssal_tentacle", 30, "Abyssal Tentacle Chitin", MaterialFamily::Organic, "3DT Tentacle .blend", "Segmented organic tentacle ridges with deep occluded creases and pulsing cyan-magenta bioluminescence.", 0.110)
    },
    MaterialSpec {
        clearcoat: 0.50,
        clearcoat_rough: 0.06,
        iridescence: 1.0,
        film_thickness_nm: 690.0,
        emissive: 1.0,
        default_mesh: PreviewMesh::CrystalCluster,
        ..base_spec("bismuth_hopper", 31, "Bismuth Hopper Crystal", MaterialFamily::Mineral, "GLSL Studies (minerals/13)", "Stepped concentric hopper crystal terraces shaded by 14-wavelength physical thin-film oxide interference.", 0.145)
    },
    MaterialSpec {
        clearcoat: 0.62,
        clearcoat_rough: 0.07,
        iridescence: 0.85,
        film_thickness_nm: 460.0,
        default_mesh: PreviewMesh::CalibrationBall,
        ..base_spec("labradorite", 32, "Labradorite Feldspar", MaterialFamily::Mineral, "GLSL Studies (minerals/14)", "Dark twinned plagioclase plates flashing directional electric blue-gold-violet Schiller labradorescence.", 0.048)
    },
    MaterialSpec {
        clearcoat: 0.18,
        clearcoat_rough: 0.16,
        iridescence: 0.22,
        film_thickness_nm: 380.0,
        ..base_spec("diamond_knurl", 33, "Diamond Knurl Titanium", MaterialFamily::Metal, "GLSL Studies (sculpt/07)", "Precision cross-cut diamond knurling on machined titanium with heat-blued tool edges.", 0.115)
    },
    MaterialSpec {
        clearcoat: 0.55,
        clearcoat_rough: 0.04,
        iridescence: 1.0,
        film_thickness_nm: 560.0,
        dispersion: 1.2,
        animated: true,
        default_mesh: PreviewMesh::CalibrationBall,
        ..base_spec("diffraction_grating", 34, "Ruled Diffraction Grating", MaterialFamily::Optical, "GLSL Studies (optics/03)", "Optical micro-grooved grating splitting grazing light into physical multi-order spectral rainbow bands.", 0.045)
    },
    MaterialSpec {
        clearcoat: 0.30,
        clearcoat_rough: 0.11,
        emissive: 3.2,
        animated: true,
        default_mesh: PreviewMesh::CalibrationBall,
        ..base_spec("fractured_magma", 35, "Fractured Obsidian Magma", MaterialFamily::Mineral, "GLSL Studies (sculpt/15)", "Conchoidal glassy black obsidian fracture plates split by incandescent blackbody lava fissures.", 0.125)
    },
];

pub fn find_material(id: &str) -> Option<&'static MaterialSpec> {
    MATERIALS.iter().find(|m| m.id == id)
}

pub fn material_index(id: &str) -> usize {
    MATERIALS.iter().position(|m| m.id == id).unwrap_or(0)
}
