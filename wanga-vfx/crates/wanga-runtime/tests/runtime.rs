use wanga_runtime::{EffectInstance, PlaybackState};

const DOC: &str = include_str!("../../../examples/kinetic_burst_04.wfx.json");

fn instance() -> EffectInstance {
    EffectInstance::from_json(DOC).expect("example doc parses")
}

#[test]
fn builds_from_example_document() {
    let rt = instance();
    assert_eq!(rt.duration(), 4.0);
    assert_eq!(rt.fps(), 60);
    assert_eq!(rt.cycle_steps(), 240);
    assert!(rt.looping());
    assert_eq!(rt.state(), PlaybackState::Stopped);
    assert_eq!(rt.particle_count(), 0);
    assert_eq!(rt.intensity(), 1.0);
    assert_eq!(rt.tint(), [1.0, 1.0, 1.0, 1.0]);
}

#[test]
fn restart_play_advance_and_pause() {
    let mut rt = instance();
    rt.restart();
    assert_eq!(rt.state(), PlaybackState::Playing);
    let events = rt.drain_events();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].name, "started");

    let dt = rt.step_dt();
    rt.advance(dt * 30.0);
    assert!((rt.time() - 0.5).abs() < 1e-4, "time was {}", rt.time());
    let particles = rt.particles();
    assert!(!particles.is_empty());
    assert_eq!(rt.particle_count() as usize, particles.len());
    for p in &particles {
        assert!(p.position.iter().all(|v| v.is_finite()));
        assert!(p.velocity.iter().all(|v| v.is_finite()));
        assert!(p.size.is_finite() && p.size >= 0.0);
        assert!(p.color.iter().all(|v| v.is_finite()));
        assert!((0.0..=1.0).contains(&p.age_norm));
        assert!(p.age >= 0.0);
    }

    // Audio cues at 0.02 s, 0.12 s and 0.35 s fire once each.
    let names: Vec<_> = rt.drain_events().into_iter().map(|e| (e.name, e.payload)).collect();
    assert_eq!(
        names,
        vec![
            ("audio_cue".to_string(), "cue_charge".to_string()),
            ("audio_cue".to_string(), "cue_impact".to_string()),
            ("audio_cue".to_string(), "cue_tail".to_string())
        ]
    );

    rt.pause();
    let t = rt.time();
    let alive = rt.particle_count();
    rt.advance(1.0);
    assert_eq!(rt.time(), t);
    assert_eq!(rt.particle_count(), alive);
    assert_eq!(rt.state(), PlaybackState::Paused);

    rt.play();
    rt.advance(dt * 6.0);
    assert!((rt.time() - (t + dt * 6.0)).abs() < 1e-3);
}

#[test]
fn seek_is_deterministic_and_forward_replay_matches() {
    let mut a = instance();
    a.restart();
    a.advance(1.0);
    let dt = a.step_dt();
    a.advance(-dt + 1e-7 * -1.0); // ignored (non-positive)
    a.pause();

    let mut b = instance();
    b.seek(1.0);
    b.pause();
    b.drain_events();

    let pa = a.particles();
    let pb = b.particles();
    assert_eq!(pa.len(), pb.len());
    for (x, y) in pa.iter().zip(&pb) {
        for k in 0..3 {
            assert!((x.position[k] - y.position[k]).abs() < 1e-5);
            assert!((x.color[k] - y.color[k]).abs() < 1e-5);
        }
        assert!((x.size - y.size).abs() < 1e-5);
    }

    // Seeking backwards replays from zero and does not re-emit old audio cues.
    b.drain_events();
    b.seek(0.1);
    assert!(b.drain_events().is_empty());
    b.restart();
    b.advance(0.1);
    let cues: Vec<_> = b.drain_events().into_iter().filter(|e| e.name == "audio_cue").map(|e| e.payload).collect();
    assert_eq!(cues, vec!["cue_charge".to_string()]);
    assert_eq!(b.particle_count(), a.particle_count().min(b.particle_count()));
}

#[test]
fn non_looping_effect_finishes() {
    let mut rt = instance();
    rt.set_loop(false);
    rt.restart();
    rt.drain_events();
    rt.advance(5.0);
    assert_eq!(rt.state(), PlaybackState::Finished);
    assert!((rt.time() - 4.0).abs() < 1e-4);
    let events = rt.drain_events();
    assert!(events.iter().any(|e| e.name == "finished"));
    let t = rt.time();
    rt.advance(1.0);
    assert_eq!(rt.time(), t);
    // Playing again restarts from zero.
    rt.play();
    assert_eq!(rt.state(), PlaybackState::Playing);
    assert_eq!(rt.time(), 0.0);
}

#[test]
fn looping_effect_wraps_and_keeps_time() {
    let mut rt = instance();
    rt.restart();
    rt.drain_events();
    rt.advance(5.0);
    assert_eq!(rt.state(), PlaybackState::Playing);
    assert_eq!(rt.loops(), 1);
    assert!((rt.time() - 1.0).abs() < 1e-3, "time was {}", rt.time());
    let events = rt.drain_events();
    assert!(events.iter().any(|e| e.name == "looped"));
    assert!(events.iter().any(|e| e.name == "audio_cue" && e.payload == "cue_charge"));
    assert!(events.iter().any(|e| e.name == "audio_cue" && e.payload == "cue_tail"));
}

#[test]
fn parameters_validate_kind_and_clamp() {
    let mut rt = instance();
    assert!(rt.set_f32("intensity", 2.0));
    assert_eq!(rt.intensity(), 2.0);
    assert!(rt.set_f32("intensity", 99.0));
    assert_eq!(rt.intensity(), 4.0);
    assert!(rt.set_f32("intensity", -3.0));
    assert_eq!(rt.intensity(), 0.0);
    assert!(!rt.set_f32("intensity", f32::NAN));
    assert!(!rt.set_f32("missing", 1.0));
    assert!(!rt.set_f32("tint", 1.0));
    assert!(rt.set_color("tint", [2.0, 1.0, 0.5, 1.0]));
    assert_eq!(rt.tint(), [2.0, 1.0, 0.5, 1.0]);
    assert!(!rt.set_color("tint", [f32::INFINITY, 0.0, 0.0, 1.0]));

    // Intensity scales HDR color; tint multiplies rgb and alpha.
    rt.restart();
    rt.advance(0.5);
    rt.set_f32("intensity", 1.0);
    rt.set_color("tint", [1.0, 1.0, 1.0, 1.0]);
    let base = rt.particles();
    rt.set_f32("intensity", 2.0);
    let doubled = rt.particles();
    assert_eq!(base.len(), doubled.len());
    for (a, b) in base.iter().zip(&doubled) {
        for k in 0..3 {
            assert!((b.color[k] - a.color[k] * 2.0).abs() <= 1e-4 * (1.0 + a.color[k]), "intensity must double rgb");
        }
        assert!((b.color[3] - a.color[3]).abs() < 1e-6, "intensity must not change alpha");
    }
    rt.set_color("tint", [0.0, 0.0, 0.0, 0.5]);
    let tinted = rt.particles();
    assert!(tinted.iter().all(|p| p.color[0] == 0.0 && p.color[1] == 0.0 && p.color[2] == 0.0));
    assert!(tinted.iter().all(|p| p.color[3] <= 0.5 + 1e-6));
}

#[test]
fn prewarm_fills_scene_without_events() {
    let mut rt = instance();
    rt.restart();
    rt.drain_events();
    let mut warm = instance();
    warm.prewarm(30);
    assert_eq!(warm.state(), PlaybackState::Stopped);
    assert!((warm.time() - 0.5).abs() < 1e-4);
    assert!(warm.particle_count() > 0);
    assert!(warm.drain_events().is_empty());
    let warm_particles = warm.particles();
    rt.advance(0.5);
    rt.drain_events();
    let live = rt.particles();
    assert_eq!(live.len(), warm_particles.len());
    for (a, b) in live.iter().zip(&warm_particles) {
        assert!((a.position[0] - b.position[0]).abs() < 1e-5);
    }
}

#[test]
fn prewarm_then_play_keeps_warmed_state() {
    let mut warm = instance();
    warm.prewarm(30);
    let warm_time = warm.time();
    let warm_particles = warm.particles();
    assert!(warm.particle_count() > 0);
    assert!((warm_time - 0.5).abs() < 1e-4);

    // The Unity and Godot renderers start a prewarmed effect with play(), not restart().
    warm.play();
    assert_eq!(warm.state(), PlaybackState::Playing);
    assert!((warm.time() - warm_time).abs() < 1e-6);
    assert_eq!(warm.particle_count() as usize, warm_particles.len());
    for (a, b) in warm.particles().iter().zip(&warm_particles) {
        assert_eq!(a.position, b.position);
    }
    assert!(warm.drain_events().is_empty(), "play() after prewarm must not restart or emit started");

    let dt = warm.step_dt();
    warm.advance(dt * 6.0);
    assert!((warm.time() - (warm_time + dt * 6.0)).abs() < 1e-3);
}

#[test]
fn packed_particle_layout() {
    let mut rt = instance();
    rt.restart();
    rt.advance(0.5);
    let p = rt.particles().into_iter().next().expect("particles alive");
    let f = p.to_floats();
    assert_eq!(f.len(), 16);
    assert_eq!(&f[0..3], &p.position);
    assert_eq!(f[3], p.size);
    assert_eq!(&f[4..8], &p.color);
    assert_eq!(&f[8..11], &p.velocity);
    assert_eq!(f[11], p.age_norm);
    assert_eq!(f[12], p.age);
    assert_eq!(f[13], p.emitter_index as f32);
    assert_eq!(f[14], p.sprite as f32);
    assert_eq!(f[15], p.seed);
    assert_eq!(std::mem::size_of::<wanga_runtime::RuntimeParticle>(), 64);
}

#[test]
fn sprite_codes_and_seeds_propagate_per_emitter() {
    use wanga_format::{Burst, EffectDoc, Node, RangeF, RendererKind, SpriteShape};
    let mut doc = EffectDoc::from_json(DOC).expect("example doc parses");
    let shapes = SpriteShape::ALL;
    assert_eq!(shapes.len() as u32, wanga_runtime::SPRITE_SHAPE_COUNT);
    let template = doc.nodes[0].as_emitter().expect("template emitter").clone();
    // One emitter per sprite shape so every code 0..=12 crosses the runtime, not just the first few.
    doc.nodes.clear();
    let mut expect: Vec<u32> = Vec::new();
    for (i, shape) in shapes.iter().enumerate() {
        let mut em = template.clone();
        em.id = format!("shape_{i}");
        em.name = format!("Shape {i}");
        em.enabled = true;
        em.visible = true;
        em.capacity = 32;
        em.spawn.rate = 0.0;
        em.spawn.bursts = vec![Burst { time: 0.0, count: 8 }];
        em.spawn.lifetime = RangeF::new(2.0, 2.0);
        em.renderer.kind = RendererKind::Sprite;
        em.renderer.sprite = *shape;
        doc.nodes.push(Node::Emitter(em));
        expect.push(shape.code() as u32);
    }
    let mut rt = EffectInstance::new(doc).expect("instance");
    rt.restart();
    rt.advance(0.2);
    let particles = rt.particles();
    assert!(!particles.is_empty());
    let mut seen = std::collections::HashSet::new();
    for p in &particles {
        let code = expect[p.emitter_index as usize];
        assert_eq!(p.sprite, code, "emitter {} shape", p.emitter_index);
        assert!((0.0..=1.0).contains(&p.seed));
        let f = p.to_floats();
        assert_eq!(f[14], p.sprite as f32);
        assert_eq!(f[15], p.seed);
        seen.insert(p.sprite);
    }
    assert_eq!(seen.len(), shapes.len(), "every sprite code must reach particles, got {seen:?}");
    for shape in shapes {
        assert!(seen.contains(&(shape.code() as u32)), "missing sprite code for {shape:?}");
    }
}

#[test]
fn event_queue_is_capped_and_keeps_newest_events() {
    let mut rt = instance();
    for _ in 0..(wanga_runtime::MAX_QUEUED_EVENTS + 40) {
        rt.restart();
    }
    assert_eq!(rt.event_count(), wanga_runtime::MAX_QUEUED_EVENTS);
    assert_eq!(rt.queued_events().count(), wanga_runtime::MAX_QUEUED_EVENTS);
    let events = rt.drain_events();
    assert_eq!(events.len(), wanga_runtime::MAX_QUEUED_EVENTS);
    assert!(events.iter().all(|e| e.name == "started" && e.time == 0.0));
    assert_eq!(rt.event_count(), 0);

    // The advance path emits mixed events; oldest are dropped and order is preserved.
    let mut rt = instance();
    rt.restart();
    for _ in 0..70 {
        rt.advance(4.0);
    }
    assert_eq!(rt.event_count(), wanga_runtime::MAX_QUEUED_EVENTS);
    let queued: Vec<_> = rt.queued_events().cloned().collect();
    assert_eq!(queued.len(), wanga_runtime::MAX_QUEUED_EVENTS);
    assert_eq!((queued[0].name.as_str(), queued[0].payload.as_str(), queued[0].time), ("audio_cue", "cue_charge", 0.02));
    assert_eq!((queued[1].name.as_str(), queued[1].payload.as_str()), ("audio_cue", "cue_impact"));
    assert_eq!((queued[2].name.as_str(), queued[2].payload.as_str()), ("audio_cue", "cue_tail"));
    assert_eq!(queued[3].name, "looped");
    assert_eq!(queued.iter().filter(|e| e.name == "audio_cue").count(), 64 * 3);
    assert_eq!(queued.iter().filter(|e| e.name == "looped").count(), 64);
    assert!(queued.iter().all(|e| e.name != "started"), "oldest started event must be dropped");
    let last = queued.last().unwrap();
    assert_eq!((last.name.as_str(), last.time), ("looped", 4.0));
    let drained = rt.drain_events();
    assert_eq!(drained, queued, "drain keeps queue order");
    assert_eq!(rt.event_count(), 0);
}

#[test]
fn stops_and_rewinds() {
    let mut rt = instance();
    rt.restart();
    rt.advance(0.5);
    rt.stop();
    assert_eq!(rt.state(), PlaybackState::Stopped);
    assert_eq!(rt.time(), 0.0);
    assert_eq!(rt.particle_count(), 0);
    rt.toggle();
    assert_eq!(rt.state(), PlaybackState::Playing);
    rt.toggle();
    assert_eq!(rt.state(), PlaybackState::Paused);
}
