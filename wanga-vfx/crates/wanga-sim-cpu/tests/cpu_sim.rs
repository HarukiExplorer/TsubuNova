use std::path::PathBuf;
use wanga_core::Vec3;
use wanga_format::EffectDoc;
use wanga_sim_cpu::{max_position_delta, CpuSim};

fn sample_doc() -> EffectDoc {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../examples/kinetic_burst_04.wfx.json");
    EffectDoc::load(&path).expect("sample effect loads and validates")
}

#[test]
fn sample_effect_is_deterministic_across_runs() {
    let doc = sample_doc();
    let steps = 72;
    let mut a = CpuSim::new(&doc).expect("sim a");
    let mut b = CpuSim::new(&doc).expect("sim b");
    for _ in 0..steps {
        a.step();
        b.step();
    }
    let fa = a.frame();
    let fb = b.frame();
    assert_eq!(fa.emitters.len(), fb.emitters.len());
    for (ea, eb) in fa.emitters.iter().zip(&fb.emitters) {
        assert_eq!(ea.id, eb.id);
        assert_eq!(ea.slots.len(), eb.slots.len());
        for (pa, pb) in ea.slots.iter().zip(&eb.slots) {
            assert_eq!(pa.age.to_bits(), pb.age.to_bits(), "age must be bit-identical");
            assert_eq!(pa.pos.map(f32::to_bits), pb.pos.map(f32::to_bits), "pos must be bit-identical");
        }
    }
    assert!(a.active_particles() > 1000, "sample effect should have many live particles");
}

#[test]
fn seeking_backwards_replays_identically() {
    let doc = sample_doc();
    let mut sim = CpuSim::new(&doc).expect("sim");
    sim.simulate_to_step(90);
    let before = sim.frame();
    sim.simulate_to_step(150);
    sim.simulate_to_step(90);
    let after = sim.frame();
    for (ea, eb) in before.emitters.iter().zip(&after.emitters) {
        assert_eq!(max_position_delta(&ea.slots, &eb.slots), 0.0);
    }
}

#[test]
fn gravity_and_drag_match_analytic_solution() {
    // One emitter, one particle with fixed RNG-independent setup is validated through the
    // pure step function: v(t) = v0 * exp(-k t) + g/k (1 - exp(-k t)).
    let p = wanga_sim_cpu::CpuParticle {
        pos: [0.0; 3],
        vel: [0.0, 4.0, 0.0],
        age: 0.0,
        lifetime: 10.0,
        size: 0.1,
        seed: 0.5,
        spawn_index: 0,
    };
    let doc = sample_doc();
    let em = doc.emitter("core_ignite").expect("emitter");
    // Build a custom force list: gravity + drag only.
    let custom = wanga_format::EmitterNode {
        forces: vec![
            wanga_format::ForceConfig::Gravity { accel: [0.0, -2.0, 0.0] },
            wanga_format::ForceConfig::Drag { per_sec: 1.5 },
        ],
        ..em.clone()
    };
    let dt = 1.0 / 60.0;
    // PackedForces is crate-private; drive a one-emitter doc through CpuSim instead.
    let mut doc2 = doc.clone();
    let node = doc2.emitter_mut("core_ignite").expect("emitter");
    node.forces = custom.forces.clone();
    node.capacity = 1;
    node.spawn.mode = wanga_format::SpawnMode::Burst;
    node.spawn.rate = 0.0;
    node.spawn.bursts = vec![wanga_format::Burst { time: 0.0, count: 1 }];
    node.spawn.shape = wanga_format::ShapeConfig::Point;
    node.spawn.velocity = wanga_format::VelocityConfig::Directional {
        direction: [0.0, 1.0, 0.0],
        speed: wanga_format::RangeF::new(4.0, 4.0),
        spread: 0.0,
        jitter: 0.0,
    };
    node.spawn.lifetime = wanga_format::RangeF::new(10.0, 10.0);
    // Remove all other emitters so only the test emitter runs.
    doc2.nodes.retain(|n| n.id() == "core_ignite");
    let mut sim = CpuSim::new(&doc2).expect("sim");
    // Step 0 spawns the particle at origin with v=(0,4,0); every step then integrates.
    sim.step();
    for _ in 0..60 {
        sim.step();
    }
    let p_sim = sim.emitters()[0].slots[0];
    let t = 60.0 * dt;
    let k = 1.5f32;
    let g = -2.0f32;
    let v_analytic = 4.0 * (-k * t).exp() + (g / k) * (1.0 - (-k * t).exp());
    // Semi-implicit Euler with dt=1/60 differs slightly from the continuous solution.
    assert!((p_sim.vel[1] - v_analytic).abs() < 0.05, "vel sim={} analytic={}", p_sim.vel[1], v_analytic);
    assert!((p_sim.vel[0]).abs() < 1e-5 && (p_sim.vel[2]).abs() < 1e-5);
    let _ = (p.pos, p.vel, t, Vec3::ZERO);
}

#[test]
fn burst_and_rate_spawn_expected_counts() {
    let doc = sample_doc();
    let mut sim = CpuSim::new(&doc).expect("sim");
    // Run past the burst times.
    sim.simulate_to_step(60);
    let stardust = sim.emitter_state("stardust").expect("stardust");
    // Example doc: stardust spawns at 280/s from t = 0, so 1.0 s of steps spawns 280.
    assert!(stardust.spawned_total >= 279 && stardust.spawned_total <= 281, "got {}", stardust.spawned_total);
    let core = sim.emitter_state("core_ignite").expect("core");
    // Example doc: core_ignite is a single burst of 500 particles at t = 0.12 s.
    assert_eq!(core.spawned_total, 500);
    // No particle should exceed its lifetime.
    for em in sim.emitters() {
        assert!(em.slots.iter().all(|p| p.age < p.lifetime || p.age < 0.0));
    }
}

#[test]
fn reset_restores_initial_state() {
    let doc = sample_doc();
    let mut sim = CpuSim::new(&doc).expect("sim");
    sim.simulate_to_step(120);
    sim.reset();
    assert_eq!(sim.active_particles(), 0);
    assert_eq!(sim.step_count(), 0);
    sim.step();
    assert!(sim.active_particles() > 0);
}
