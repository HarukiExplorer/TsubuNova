use std::ffi::{CStr, CString};
use wanga_ffi::*;

const DOC: &str = include_str!("../../../examples/kinetic_burst_04.wfx.json");

unsafe fn pop_all(rt: *mut wanga_runtime::EffectInstance) -> Vec<(String, String, f32)> {
    let mut out = Vec::new();
    loop {
        let mut time = 0.0f32;
        let mut name = [0u8; 32];
        let mut payload = [0u8; 64];
        let got = wanga_runtime_pop_event(rt, &mut time, name.as_mut_ptr(), name.len(), payload.as_mut_ptr(), payload.len());
        if got == 0 {
            break;
        }
        let n = CStr::from_ptr(name.as_ptr() as *const std::ffi::c_char).to_string_lossy().into_owned();
        let p = CStr::from_ptr(payload.as_ptr() as *const std::ffi::c_char).to_string_lossy().into_owned();
        out.push((n, p, time));
    }
    out
}

#[test]
fn c_abi_lifecycle() {
    unsafe {
        assert_eq!(wanga_runtime_abi_version(), 3);
        assert_eq!(std::mem::size_of::<WangaParticle>(), 64);
        assert_eq!(std::mem::size_of::<WangaTrailPoint>(), 64);
        assert_eq!(std::mem::size_of::<WangaEmitterInfo>(), 272);
        let info = CStr::from_ptr(wanga_runtime_info()).to_str().unwrap();
        assert!(info.contains("abi 3"));

        let rt = wanga_runtime_create(DOC.as_ptr(), DOC.len());
        assert!(!rt.is_null(), "create failed: {}", CStr::from_ptr(wanga_runtime_last_error()).to_str().unwrap());
        assert_eq!(wanga_runtime_duration(rt), 4.0);
        assert_eq!(wanga_runtime_fps(rt), 60);
        assert_eq!(wanga_runtime_state(rt), 0);

        wanga_runtime_restart(rt);
        assert_eq!(wanga_runtime_state(rt), 1);
        wanga_runtime_advance(rt, 0.5);
        assert!((wanga_runtime_time(rt) - 0.5).abs() < 1e-4);

        let count = wanga_runtime_particle_count(rt);
        assert!(count > 100, "expected live particles, got {count}");
        let mut buf = vec![WangaParticle { position: [0.0; 3], size: 0.0, color: [0.0; 4], velocity: [0.0; 3], age_norm: 0.0, age: 0.0, emitter_index: 0, sprite: 0, seed: 0.0 }; count as usize];
        let written = wanga_runtime_copy_particles(rt, buf.as_mut_ptr(), count);
        assert_eq!(written, count);
        assert!(buf.iter().all(|p| p.position.iter().all(|v| v.is_finite()) && p.age_norm >= 0.0 && p.age_norm <= 1.0));
        let max_sprite = wanga_runtime::SPRITE_SHAPE_COUNT;
        assert!(buf.iter().all(|p| p.sprite < max_sprite && (0.0..=1.0).contains(&p.seed)));
        // The example doc uses glow(0), spark(1), star(2), shard(3), smoke(5) and bolt(8).
        let expected = [0u32, 1, 2, 3, 5, 8];
        let seen: std::collections::HashSet<u32> = buf.iter().map(|p| p.sprite).collect();
        assert!(seen.iter().all(|code| expected.contains(code)), "unexpected sprite code in C ABI particles: {seen:?}");
        assert!(seen.contains(&8), "bolt (code 8) particles must cross the C ABI, saw {seen:?}");
        // Buffer too small: only max_particles are written.
        let mut small = vec![buf[0]; 3];
        assert_eq!(wanga_runtime_copy_particles(rt, small.as_mut_ptr(), 3), 3);

        let events = pop_all(rt);
        assert_eq!(events[0].0, "started");
        assert!(events.iter().any(|(n, p, _)| n == "audio_cue" && p == "cue_charge"));
        assert!(events.iter().any(|(n, p, _)| n == "audio_cue" && p == "cue_impact"));
        assert_eq!(wanga_runtime_event_count(rt), 0);

        // Parameters.
        let intensity = CString::new("intensity").unwrap();
        let missing = CString::new("nope").unwrap();
        assert_eq!(wanga_runtime_set_f32(rt, intensity.as_ptr(), 2.5), 1);
        let mut v = 0.0f32;
        assert_eq!(wanga_runtime_get_f32(rt, intensity.as_ptr(), &mut v), 1);
        assert!((v - 2.5).abs() < 1e-6);
        assert_eq!(wanga_runtime_set_f32(rt, missing.as_ptr(), 1.0), 0);
        let tint = CString::new("tint").unwrap();
        assert_eq!(wanga_runtime_set_color(rt, tint.as_ptr(), 1.0, 0.5, 0.25, 1.0), 1);
        // Only intensity and tint are active parameters.
        let tint_f32 = wanga_runtime_set_f32(rt, tint.as_ptr(), 1.0);
        assert_eq!(tint_f32, 0);

        // Emitter metadata and tier clamping on the example doc.
        let emitter_count = wanga_runtime_emitter_count(rt);
        assert!(emitter_count >= 6, "enabled emitters: {emitter_count}");
        let mut infos = vec![std::mem::zeroed::<WangaEmitterInfo>(); emitter_count as usize];
        assert_eq!(wanga_runtime_copy_emitters(rt, infos.as_mut_ptr(), emitter_count), emitter_count);
        assert!(infos.iter().all(|e| e.capacity > 0));
        assert_eq!(wanga_runtime_tier(rt), 0);
        assert_eq!(wanga_runtime_set_tier(rt, 9), 0);
        assert_eq!(wanga_runtime_set_tier(rt, 3), 1);
        assert_eq!(wanga_runtime_tier(rt), 3);
        let fallback_count = wanga_runtime_emitter_count(rt);
        let mut low = vec![infos[0]; fallback_count as usize];
        wanga_runtime_copy_emitters(rt, low.as_mut_ptr(), fallback_count);
        assert!(low.iter().map(|e| e.capacity).sum::<u32>() < infos.iter().map(|e| e.capacity).sum::<u32>());
        assert_eq!(wanga_runtime_set_tier(rt, 0), 1);

        wanga_runtime_pause(rt);
        assert_eq!(wanga_runtime_state(rt), 2);
        let t = wanga_runtime_time(rt);
        wanga_runtime_advance(rt, 1.0);
        assert_eq!(wanga_runtime_time(rt), t);
        wanga_runtime_toggle(rt);
        assert_eq!(wanga_runtime_state(rt), 1);

        wanga_runtime_set_loop(rt, 0);
        wanga_runtime_restart(rt);
        wanga_runtime_advance(rt, 5.0);
        assert_eq!(wanga_runtime_state(rt), 3);
        let events = pop_all(rt);
        assert!(events.iter().any(|(n, _, _)| n == "finished"));

        wanga_runtime_prewarm(rt, 30);
        assert!((wanga_runtime_time(rt) - 0.5).abs() < 1e-4);
        wanga_runtime_seek(rt, 1.8);
        assert!((wanga_runtime_time(rt) - 1.8).abs() <= 1.0 / 60.0 + 1e-4);
        wanga_runtime_stop(rt);
        assert_eq!(wanga_runtime_state(rt), 0);
        assert_eq!(wanga_runtime_particle_count(rt), 0);

        wanga_runtime_destroy(rt);
    }
}

#[test]
fn c_abi_render_metadata_and_trails() {
    const RENDER_DOC: &str = include_str!("../../../examples/render_kinds.wfx.json");
    unsafe {
        let rt = wanga_runtime_create(RENDER_DOC.as_ptr(), RENDER_DOC.len());
        assert!(!rt.is_null());
        wanga_runtime_restart(rt);
        wanga_runtime_advance(rt, 0.4);
        let count = wanga_runtime_emitter_count(rt);
        assert_eq!(count, 4);
        let mut infos = vec![std::mem::zeroed::<WangaEmitterInfo>(); count as usize];
        assert_eq!(wanga_runtime_copy_emitters(rt, infos.as_mut_ptr(), count), count);
        let kinds: Vec<u32> = infos.iter().map(|e| e.renderer_kind).collect();
        assert_eq!(kinds, vec![0, 1, 2, 3]);
        assert_eq!(infos[3].mesh_kind, 0);
        assert_eq!(infos[2].branch_depth, 1);
        assert_eq!(infos[1].trail_segments, 8);
        assert!(infos.iter().all(|e| e.capacity > 0 && e.id[0] != 0));
        let trail_count = wanga_runtime_trail_point_count(rt);
        assert!(trail_count > 0, "ribbon/beam trails are emitted");
        let mut trail = vec![std::mem::zeroed::<WangaTrailPoint>(); trail_count as usize];
        assert_eq!(wanga_runtime_copy_trail_points(rt, trail.as_mut_ptr(), trail_count), trail_count);
        assert!(trail.iter().all(|p| p.position.iter().all(|v| v.is_finite())));
        assert!(trail.iter().any(|p| p.mode == 0.0) && trail.iter().any(|p| p.mode == 1.0));
        assert!(trail.iter().all(|p| p.emitter_index == 1 || p.emitter_index == 2));
        wanga_runtime_destroy(rt);
    }
}

#[test]
fn invalid_input_fails_safely() {
    unsafe {
        let bad = b"{ not json";
        let rt = wanga_runtime_create(bad.as_ptr(), bad.len());
        assert!(rt.is_null());
        let err = CStr::from_ptr(wanga_runtime_last_error()).to_str().unwrap();
        assert!(!err.is_empty());

        let null_rt: *mut wanga_runtime::EffectInstance = std::ptr::null_mut();
        assert_eq!(wanga_runtime_particle_count(null_rt), 0);
        assert_eq!(wanga_runtime_state(null_rt), 0);
        wanga_runtime_advance(null_rt, 1.0);
        wanga_runtime_destroy(null_rt);
        assert_eq!(wanga_runtime_create(std::ptr::null(), 4).is_null(), true);
    }
}
