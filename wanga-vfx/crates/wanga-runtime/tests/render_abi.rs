use wanga_format::{EffectDoc, Node, RendererKind, ScalabilityTier};
use wanga_runtime::{EffectInstance, RUNTIME_ABI_VERSION};

const DOC: &str = include_str!("../../../examples/kinetic_burst_04.wfx.json");
const RENDER_DOC: &str = include_str!("../../../examples/render_kinds.wfx.json");

fn render_instance() -> EffectInstance {
    let doc = EffectDoc::from_json(RENDER_DOC).expect("render doc parses");
    EffectInstance::new(doc).expect("instance")
}

#[test]
fn abi_is_revision_3() {
    assert_eq!(RUNTIME_ABI_VERSION, 3);
    assert_eq!(std::mem::size_of::<wanga_runtime::RuntimeTrailPoint>(), 64);
}

#[test]
fn emitter_infos_cover_enabled_emitters_and_kinds() {
    let rt = render_instance();
    let infos = rt.emitter_infos();
    assert_eq!(infos.len(), 4);
    let kinds: Vec<u32> = infos.iter().map(|e| e.renderer_kind).collect();
    assert_eq!(kinds, vec![0, 1, 2, 3]);
    assert!(infos.iter().any(|e| e.renderer_kind == 1), "ribbon emitter");
    assert!(infos.iter().any(|e| e.renderer_kind == 2), "beam emitter");
    assert!(infos.iter().any(|e| e.renderer_kind == 3), "mesh emitter");
    for (i, info) in infos.iter().enumerate() {
        assert_eq!(info.index, i as u32);
        assert!(info.world_matrix.iter().all(|v| v.is_finite()));
        assert_eq!(info.world_matrix[15], 1.0);
        assert!(!info.id.is_empty() && info.id.len() <= 64);
    }
}

#[test]
fn trails_cover_ribbons_and_beams_in_world_space() {
    let mut rt = render_instance();
    rt.restart();
    rt.advance(0.5);
    let trail = rt.trail_points();
    assert!(!trail.is_empty());
    assert!(trail.iter().any(|p| p.mode == 0.0));
    assert!(trail.iter().any(|p| p.mode == 1.0));
    for p in &trail {
        assert!(p.position.iter().all(|v| v.is_finite()));
        assert!(p.width >= 0.0 && p.width.is_finite());
        assert!((0.0..=1.0).contains(&p.s));
        assert!(p.emitter_index < rt.emitter_infos().len() as u32);
    }
    // Beam with branch depth emits trunk + fork strands (distinct strand ids).
    let beam_idx = rt.emitter_infos().iter().find(|e| e.renderer_kind == 2).unwrap().index;
    let strands: std::collections::HashSet<u32> = trail
        .iter()
        .filter(|p| p.emitter_index == beam_idx)
        .map(|p| p.strand_id)
        .collect();
    assert!(strands.len() >= 3, "branched beam strands: {}", strands.len());
    // Intensity scales trail RGB.
    let dim = trail.iter().map(|p| p.color[0]).sum::<f32>();
    rt.set_f32("intensity", 2.0);
    let bright = rt.trail_points().iter().map(|p| p.color[0]).sum::<f32>();
    assert!((bright - dim * 2.0).abs() < 1e-2 * (1.0 + dim), "intensity must scale trails");
}

#[test]
fn emitter_hierarchy_transforms_particles_and_trails() {
    let mut doc = EffectDoc::from_json(DOC).expect("doc");
    // Parent emitter at a world offset + rotation + uniform scale; child ribbon inherits it.
    let nodes = &mut doc.nodes;
    let first_emitter_index = nodes.iter().position(|n| matches!(n, Node::Emitter(_))).unwrap();
    let template = nodes[first_emitter_index].as_emitter().unwrap().clone();
    let mut parent = template.clone();
    parent.id = "parent_root".into();
    parent.name = "Parent Root".into();
    parent.parent = None;
    parent.origin = [5.0, 0.0, 0.0];
    parent.rotation_quat = [0.0, 0.70710677, 0.0, 0.70710677]; // 90 deg around Y
    parent.scale = [2.0, 2.0, 2.0];
    parent.enabled = true;
    parent.capacity = 16;
    parent.visible = false;
    parent.spawn.rate = 0.0;
    parent.spawn.mode = wanga_format::SpawnMode::Burst;
    parent.spawn.bursts = vec![wanga_format::Burst { time: 0.0, count: 1 }];
    let mut child = template.clone();
    child.id = "child_ribbon".into();
    child.name = "Child Ribbon".into();
    child.parent = Some("parent_root".into());
    child.origin = [1.0, 0.0, 0.0];
    child.rotation_quat = [0.0, 0.0, 0.0, 1.0];
    child.scale = [1.0, 1.0, 1.0];
    child.enabled = true;
    child.visible = true;
    child.capacity = 16;
    child.spawn.rate = 0.0;
    child.spawn.mode = wanga_format::SpawnMode::Burst;
    child.spawn.bursts = vec![wanga_format::Burst { time: 0.0, count: 1 }];
    child.renderer.kind = RendererKind::Ribbon;
    doc.nodes = vec![Node::Emitter(parent), Node::Emitter(child)];
    doc.validate().unwrap_or_else(|e| panic!("doc valid: {e:?}"));

    let mut rt = EffectInstance::new(doc).expect("instance");
    let infos = rt.emitter_infos();
    let parent_info = infos.iter().find(|e| e.id == "parent_root").unwrap();
    let child_info = infos.iter().find(|e| e.id == "child_ribbon").unwrap();
    assert_eq!(child_info.parent_index, parent_info.index as i32);
    // Parent origin (5,0,0), child origin (1,0,0) rotated 90 deg around Y and scaled by 2
    // => child world origin (5,0,-2).
    let p = &child_info.world_matrix;
    assert!((p[12] - 5.0).abs() < 1e-4 && p[13].abs() < 1e-4 && (p[14] + 2.0).abs() < 1e-4, "world pos {:?}", &p[12..15]);
    assert!((p[0]).abs() < 1e-4 && (p[10]).abs() < 1e-4 && (p[2].abs() - 2.0).abs() < 1e-4, "scaled rotation {:?}", &p[0..12]);
    // Render matrix keeps child effect-space origin (1,0,0) fixed at (5,0,-2) and maps
    // local (10,0,0) there plus 9 rotated+scaled units => (5,0,-20).
    let rm = &child_info.render_matrix;
    let (wx, wz) = (rm[0] * 10.0 + rm[12], rm[2] * 10.0 + rm[14]);
    assert!((wx - 5.0).abs() < 1e-4 && (wz + 20.0).abs() < 1e-4, "render matrix -> ({wx}, {wz})");
    let (ox, oz) = (rm[0] * 1.0 + rm[12], rm[2] * 1.0 + rm[14]);
    assert!((ox - 5.0).abs() < 1e-4 && (oz + 2.0).abs() < 1e-4, "render origin -> ({ox}, {oz})");
    rt.restart();
    rt.advance(0.1);
    let particles = rt.particles();
    assert!(!particles.is_empty());
    assert!(particles.iter().all(|p| p.position.iter().all(|v| v.is_finite())));
    let trail = rt.trail_points();
    assert!(!trail.is_empty(), "child ribbon emits trail samples");
    assert!(trail.iter().all(|t| t.position.iter().all(|v| v.is_finite())));
    // Trail points must sit near the transformed child location, not near the world origin.
    let mean_x = trail.iter().map(|t| t.position[0]).sum::<f32>() / trail.len() as f32;
    assert!((mean_x - 5.0).abs() < 4.0, "trail mean x {mean_x} not near parent offset 5");
}

#[test]
fn tier_clamps_capacity_and_resets_to_t0() {
    let mut rt = render_instance();
    rt.restart();
    rt.advance(0.5);
    assert_eq!(rt.tier(), ScalabilityTier::Ultra);
    let ultra: u32 = rt.emitter_infos().iter().map(|e| e.capacity).sum();
    let standard = ScalabilityTier::Standard;
    assert!(rt.set_tier(standard));
    assert_eq!(rt.tier(), standard);
    assert!(rt.time() <= 1.0 / 60.0 + 1e-4, "tier switch rebuilds at t=0");
    let run: u32 = rt.emitter_infos().iter().map(|e| e.capacity).sum();
    assert!(run <= standard.budget(&EffectDoc::from_json(RENDER_DOC).unwrap().scalability.tiers), "sum {run} <= budget");
    assert!(run < ultra);
    assert!(rt.set_tier(ScalabilityTier::Fallback));
    let fallback: u32 = rt.emitter_infos().iter().map(|e| e.capacity).sum();
    assert_eq!(fallback, 256);
    assert!(fallback <= run);
    // Finished effects become Paused after a tier rebuild.
    rt.set_tier(ScalabilityTier::Ultra);
    rt.set_loop(false);
    rt.restart();
    rt.advance(10.0);
    assert_eq!(rt.state(), wanga_runtime::PlaybackState::Finished);
    assert!(rt.set_tier(ScalabilityTier::Mobile));
    assert_eq!(rt.state(), wanga_runtime::PlaybackState::Paused);
}
