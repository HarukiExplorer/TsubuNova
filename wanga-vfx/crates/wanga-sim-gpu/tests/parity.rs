//! CPU <-> GPU parity test (exit gate for Wave 2).

use std::path::PathBuf;
use wanga_format::EffectDoc;
use wanga_sim_cpu::CpuSim;
use wanga_sim_gpu::{require_gpu_context, GpuSim};

fn sample_doc() -> EffectDoc {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../examples/kinetic_burst_04.wfx.json");
    EffectDoc::load(&path).expect("sample effect loads")
}

#[test]
fn gpu_sim_matches_cpu_reference() {
    let Some(ctx) = require_gpu_context() else { return };
    eprintln!("parity on {} ({})", ctx.adapter_name, ctx.backend);
    let doc = sample_doc();
    let steps = 72u64;

    let mut cpu = CpuSim::new(&doc).expect("cpu sim");
    for _ in 0..steps {
        cpu.step();
    }
    let cpu_frame = cpu.frame();

    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).expect("gpu sim");
    gpu.simulate_to_step(steps);
    let readback = gpu.readback();

    assert_eq!(cpu_frame.emitters.len(), readback.len(), "emitter count");
    let mut worst = 0.0f32;
    let mut worst_emitter = String::new();
    let mut total_alive_cpu = 0usize;
    let mut total_alive_gpu = 0usize;
    for cf in &cpu_frame.emitters {
        let g = readback.iter().find(|r| r.id == cf.id).unwrap_or_else(|| panic!("missing gpu emitter {}", cf.id));
        assert_eq!(g.capacity, cf.capacity as usize);
        let mut alive_cpu = 0usize;
        let mut alive_gpu = 0usize;
        let mut alive_mismatch = 0usize;
        for (slot, p) in cf.slots.iter().enumerate() {
            let g_alive = g.is_alive(slot);
            let c_alive = p.is_alive();
            if c_alive {
                alive_cpu += 1;
            }
            if g_alive {
                alive_gpu += 1;
            }
            if c_alive != g_alive {
                alive_mismatch += 1;
                continue;
            }
            if c_alive {
                let gp = wanga_core::Vec3::new(g.pos_age[slot][0], g.pos_age[slot][1], g.pos_age[slot][2]);
                let d = (gp - p.pos_vec()).length();
                if d > worst {
                    worst = d;
                    worst_emitter = format!("{}[{}]", cf.id, slot);
                }
            }
        }
        total_alive_cpu += alive_cpu;
        total_alive_gpu += alive_gpu;
        eprintln!("  {:<18} cpu_alive={alive_cpu:<5} gpu_alive={alive_gpu:<5} mismatch={alive_mismatch}", cf.id);
        assert_eq!(alive_mismatch, 0, "alive/dead mismatch in {} (cpu={alive_cpu} gpu={alive_gpu})", cf.id);
    }
    eprintln!("total alive cpu={total_alive_cpu} gpu={total_alive_gpu}; worst position delta={worst:.6} m at {worst_emitter}");
    assert!(total_alive_cpu > 2000);
    assert!(worst <= 1.0e-3, "parity failed: worst position delta {worst} m at {worst_emitter}");
}

#[test]
fn gpu_reset_and_seek_match_cpu() {
    let Some(ctx) = require_gpu_context() else { return };
    let doc = sample_doc();
    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).expect("gpu sim");
    gpu.simulate_to_step(90);
    gpu.simulate_to_step(30);
    let readback = gpu.readback();
    let mut cpu = CpuSim::new(&doc).expect("cpu");
    cpu.simulate_to_step(30);
    let cf = cpu.frame();
    for e in &cf.emitters {
        let g = readback.iter().find(|r| r.id == e.id).expect("emitter");
        for (slot, p) in e.slots.iter().enumerate() {
            assert_eq!(p.is_alive(), g.is_alive(slot), "alive mismatch after seek in {}[{}]", e.id, slot);
        }
    }
}

#[test]
fn gpu_overflow_burst_spawned_total_matches_cpu() {
    let Some(ctx) = require_gpu_context() else { return };
    let mut doc = sample_doc();
    doc.nodes.truncate(1);
    {
        let em = doc.nodes[0].as_emitter_mut().expect("emitter");
        em.enabled = true;
        em.capacity = 32;
        em.spawn.mode = wanga_format::SpawnMode::Burst;
        em.spawn.rate = 0.0;
        em.spawn.start_sec = 0.0;
        em.spawn.duration_sec = doc.duration_sec;
        em.spawn.bursts = vec![wanga_format::Burst { time: 0.0, count: 100 }];
        for force in &mut em.forces {
            *force = wanga_format::ForceConfig::Drag { per_sec: 0.0 };
        }
    }
    let mut cpu = CpuSim::new(&doc).expect("cpu sim");
    cpu.step();
    let cpu_spawned = cpu.emitters()[0].spawned_total;
    let mut gpu = GpuSim::new(ctx.device.clone(), ctx.queue.clone(), &doc).expect("gpu sim");
    gpu.step();
    let _ = ctx.device.poll(wgpu::Maintain::Wait);
    let gpu_spawned = gpu.emitters()[0].spawned_total;
    assert_eq!(cpu_spawned, 32, "only capacity survivors count on CPU");
    assert_eq!(gpu_spawned, cpu_spawned, "GPU spawned_total must count surviving spawns only");
}
