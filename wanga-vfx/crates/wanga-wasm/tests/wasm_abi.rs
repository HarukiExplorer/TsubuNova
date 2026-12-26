use wanga_wasm::*;

const DOC: &str = include_str!("../../../examples/kinetic_burst_04.wfx.json");

fn last_error() -> String {
    let mut buf = vec![0u8; 1024];
    let n = unsafe { wanga_wasm_last_error(buf.as_mut_ptr(), buf.len()) };
    String::from_utf8_lossy(&buf[..n as usize]).into_owned()
}

fn create_from_scratch(json: &str) -> u32 {
    unsafe {
        let ptr = wanga_wasm_scratch(json.len());
        std::ptr::copy_nonoverlapping(json.as_ptr(), ptr, json.len());
        wanga_wasm_create(ptr, json.len())
    }
}

fn drain_events(handle: u32) -> serde_json::Value {
    let mut buf = vec![0u8; 16384];
    let n = unsafe { wanga_wasm_drain_events_json(handle, buf.as_mut_ptr(), buf.len()) };
    serde_json::from_slice(&buf[..n as usize]).expect("events JSON")
}

#[test]
fn wasm_abi_runs_effect_and_packs_particles() {
    assert_eq!(wanga_wasm_abi_version(), 3);
    let handle = create_from_scratch(DOC);
    assert_ne!(handle, 0, "create failed: {}", last_error());
    assert_eq!(wanga_wasm_duration(handle), 4.0);
    assert_eq!(wanga_wasm_fps(handle), 60);
    assert_eq!(wanga_wasm_state(handle), 0);

    wanga_wasm_restart(handle);
    assert_eq!(wanga_wasm_state(handle), 1);
    wanga_wasm_advance(handle, 0.5);
    assert!((wanga_wasm_time(handle) - 0.5).abs() < 1e-4);

    let count = wanga_wasm_particle_count(handle);
    assert!(count > 100, "live particles: {count}");
    let mut out = vec![0f32; count as usize * 16];
    let written = unsafe { wanga_wasm_copy_particles(handle, out.as_mut_ptr(), count as usize) };
    assert_eq!(written, count);
    for chunk in out.chunks_exact(16) {
        assert!(chunk[0..3].iter().all(|v| v.is_finite()));
        assert!(chunk[3] >= 0.0 && chunk[3].is_finite());
        assert!(chunk[4..8].iter().all(|v| v.is_finite()));
        assert!(chunk[11] >= 0.0 && chunk[11] <= 1.0);
        assert!(
            chunk[14] >= 0.0 && chunk[14] < wanga_runtime::SPRITE_SHAPE_COUNT as f32 && chunk[14] == chunk[14].round(),
            "sprite code {} outside 0..{}", chunk[14], wanga_runtime::SPRITE_SHAPE_COUNT
        );
        assert!((0.0..=1.0).contains(&chunk[15]), "seed {}", chunk[15]);
    }
    // Too small a buffer truncates.
    let mut small = vec![0f32; 32];
    assert_eq!(unsafe { wanga_wasm_copy_particles(handle, small.as_mut_ptr(), 2) }, 2);

    let events = drain_events(handle);
    let arr = events.as_array().unwrap();
    assert_eq!(arr[0]["name"], "started");
    assert!(arr.iter().any(|e| e["name"] == "audio_cue" && e["payload"] == "cue_charge"));
    assert!(arr.iter().any(|e| e["name"] == "audio_cue" && e["payload"] == "cue_impact"));

    // Parameters by name bytes.
    let name = b"intensity";
    assert_eq!(unsafe { wanga_wasm_set_f32(handle, name.as_ptr(), name.len(), 3.0) }, 1);
    let mut v = 0.0f32;
    assert_eq!(unsafe { wanga_wasm_get_f32(handle, name.as_ptr(), name.len(), &mut v) }, 1);
    assert!((v - 3.0).abs() < 1e-6);
    assert_eq!(unsafe { wanga_wasm_set_f32(handle, b"nope".as_ptr(), 4, 1.0) }, 0);
    let tint = b"tint";
    assert_eq!(unsafe { wanga_wasm_set_color(handle, tint.as_ptr(), tint.len(), 1.0, 0.0, 0.0, 1.0) }, 1);
    assert_eq!(unsafe { wanga_wasm_set_f32(handle, tint.as_ptr(), tint.len(), 1.0) }, 0);

    // Emitter metadata and tier clamping on the example doc.
    let emitter_count = wanga_wasm_emitter_count(handle);
    assert!(emitter_count >= 6);
    let mut info_buf = vec![0u8; 65536];
    let n = unsafe { wanga_wasm_render_info_json(handle, info_buf.as_mut_ptr(), info_buf.len()) };
    let info: serde_json::Value = serde_json::from_slice(&info_buf[..n as usize]).expect("render info JSON");
    let emitters = info["emitters"].as_array().expect("emitters array");
    assert_eq!(emitters.len(), emitter_count as usize);
    assert!(emitters.iter().all(|e| e["capacity"].as_u64().unwrap() > 0));
    assert_eq!(wanga_wasm_tier(handle), 0);
    assert_eq!(wanga_wasm_set_tier(handle, 42), 0);
    assert_eq!(wanga_wasm_set_tier(handle, 3), 1);
    assert_eq!(wanga_wasm_tier(handle), 3);
    let mut low = vec![0u8; 65536];
    let n2 = unsafe { wanga_wasm_render_info_json(handle, low.as_mut_ptr(), low.len()) };
    let low_info: serde_json::Value = serde_json::from_slice(&low[..n2 as usize]).unwrap();
    let low_total: u64 = low_info["emitters"].as_array().unwrap().iter().map(|e| e["capacity"].as_u64().unwrap()).sum();
    let high_total: u64 = emitters.iter().map(|e| e["capacity"].as_u64().unwrap()).sum();
    assert!(low_total < high_total, "fallback tier must clamp capacity");
    assert_eq!(wanga_wasm_set_tier(handle, 0), 1);

    wanga_wasm_pause(handle);
    let t = wanga_wasm_time(handle);
    wanga_wasm_advance(handle, 1.0);
    assert_eq!(wanga_wasm_time(handle), t);
    wanga_wasm_toggle(handle);
    assert_eq!(wanga_wasm_state(handle), 1);

    wanga_wasm_set_loop(handle, 0);
    wanga_wasm_restart(handle);
    wanga_wasm_advance(handle, 5.0);
    assert_eq!(wanga_wasm_state(handle), 3);
    let events = drain_events(handle);
    assert!(events.as_array().unwrap().iter().any(|e| e["name"] == "finished"));

    wanga_wasm_seek(handle, 1.8);
    assert!((wanga_wasm_time(handle) - 1.8).abs() <= 1.0 / 60.0 + 1e-4);
    wanga_wasm_stop(handle);
    assert_eq!(wanga_wasm_state(handle), 0);
    assert_eq!(wanga_wasm_particle_count(handle), 0);

    wanga_wasm_destroy(handle);
    assert_eq!(wanga_wasm_particle_count(handle), 0);
    assert_eq!(wanga_wasm_state(handle), 0);
}

#[test]
fn wasm_render_kinds_expose_trails_and_meshes() {
    const RENDER_DOC: &str = include_str!("../../../examples/render_kinds.wfx.json");
    let handle = create_from_scratch(RENDER_DOC);
    assert_ne!(handle, 0, "create failed: {}", last_error());
    wanga_wasm_restart(handle);
    wanga_wasm_advance(handle, 0.4);
    assert_eq!(wanga_wasm_emitter_count(handle), 4);
    let mut info_buf = vec![0u8; 65536];
    let n = unsafe { wanga_wasm_render_info_json(handle, info_buf.as_mut_ptr(), info_buf.len()) };
    assert!(n > 0 && (n as usize) < info_buf.len(), "render info must fit the buffer");
    let info: serde_json::Value = serde_json::from_slice(&info_buf[..n as usize]).expect("render info JSON");
    let emitters = info["emitters"].as_array().unwrap();
    assert_eq!(emitters.len(), 4);
    let kinds: Vec<u64> = emitters.iter().map(|e| e["renderer_kind"].as_u64().unwrap()).collect();
    assert_eq!(kinds, vec![0, 1, 2, 3]);
    assert_eq!(emitters[3]["mesh_kind"], 0);
    assert_eq!(emitters[2]["branch_depth"], 1);
    assert!(emitters.iter().all(|e| e["world_matrix"].as_array().unwrap().len() == 16));
    let trail_count = wanga_wasm_trail_point_count(handle);
    assert!(trail_count > 0);
    let mut trail = vec![0f32; trail_count as usize * 16];
    assert_eq!(unsafe { wanga_wasm_copy_trail_points(handle, trail.as_mut_ptr(), trail_count as usize) }, trail_count);
    assert!(trail.chunks_exact(16).all(|p| p[0..3].iter().all(|v| v.is_finite()) && p[10] >= 0.0));
    assert!(trail.chunks_exact(16).any(|p| p[11] == 0.0) && trail.chunks_exact(16).any(|p| p[11] == 1.0));
    assert_eq!(wanga_wasm_set_tier(handle, 3), 1);
    let mut low = vec![0u8; 65536];
    let n2 = unsafe { wanga_wasm_render_info_json(handle, low.as_mut_ptr(), low.len()) };
    let low_info: serde_json::Value = serde_json::from_slice(&low[..n2 as usize]).unwrap();
    let low_total: u64 = low_info["emitters"].as_array().unwrap().iter().map(|e| e["capacity"].as_u64().unwrap()).sum();
    assert_eq!(low_total, 256);
    wanga_wasm_destroy(handle);
}

/// Build a copy of the example document with one emitter per sprite shape (codes 0..=12).
fn all_shape_doc() -> String {
    let shapes = [
        "glow", "spark", "star", "shard", "petal", "smoke", "ring", "rune", "bolt", "orb", "prism",
        "caustic", "contour",
    ];
    assert_eq!(shapes.len() as u32, wanga_runtime::SPRITE_SHAPE_COUNT);
    let mut doc: serde_json::Value = serde_json::from_str(DOC).expect("example doc JSON");
    let template = doc["nodes"][0].clone();
    let mut nodes = Vec::new();
    for (code, shape) in shapes.iter().enumerate() {
        let mut node = template.clone();
        node["id"] = serde_json::json!(format!("shape_{code}"));
        node["name"] = serde_json::json!(format!("Shape {code}"));
        node["capacity"] = serde_json::json!(32);
        node["spawn"]["mode"] = serde_json::json!("burst");
        node["spawn"]["rate"] = serde_json::json!(0);
        node["spawn"]["bursts"] = serde_json::json!([{ "time": 0.0, "count": 8 }]);
        node["spawn"]["lifetime"] = serde_json::json!({ "min": 2.0, "max": 2.0 });
        node["renderer"]["kind"] = serde_json::json!("sprite");
        node["renderer"]["sprite"] = serde_json::json!(shape);
        nodes.push(node);
    }
    doc["nodes"] = serde_json::Value::Array(nodes);
    serde_json::to_string(&doc).expect("doc JSON")
}

#[test]
fn wasm_abi_carries_all_13_sprite_codes() {
    let doc = all_shape_doc();
    let handle = create_from_scratch(&doc);
    assert_ne!(handle, 0, "create failed: {}", last_error());
    wanga_wasm_restart(handle);
    wanga_wasm_advance(handle, 0.2);
    let count = wanga_wasm_particle_count(handle);
    assert!(count >= 13 * 8, "expected particles from all 13 emitters, got {count}");
    let mut out = vec![0f32; count as usize * 16];
    assert_eq!(unsafe { wanga_wasm_copy_particles(handle, out.as_mut_ptr(), count as usize) }, count);
    let mut seen = [false; 13];
    for chunk in out.chunks_exact(16) {
        let emitter = chunk[13] as usize;
        let sprite = chunk[14];
        assert_eq!(sprite, sprite.round(), "sprite code must be an integer, got {sprite}");
        let code = sprite as usize;
        assert!(code < seen.len(), "sprite code {code} outside 0..=12");
        assert_eq!(code, emitter, "emitter {emitter} must carry shape code {emitter}, got {code}");
        seen[code] = true;
    }
    assert!(seen.iter().all(|s| *s), "all 13 sprite codes must reach the host, seen {seen:?}");
    wanga_wasm_destroy(handle);
}

#[test]
fn wasm_handles_are_reused_and_errors_are_readable() {
    let h1 = create_from_scratch(DOC);
    let h2 = create_from_scratch(DOC);
    assert_ne!(h1, h2);
    wanga_wasm_destroy(h1);
    let h3 = create_from_scratch(DOC);
    assert_eq!(h1, h3, "freed handle slot is reused");
    wanga_wasm_destroy(h2);
    wanga_wasm_destroy(h3);

    let bad = create_from_scratch("{ nope");
    assert_eq!(bad, 0);
    assert!(last_error().contains("JSON"), "error was: {}", last_error());
    // Invalid handles never panic.
    assert_eq!(wanga_wasm_particle_count(9999), 0);
    assert_eq!(wanga_wasm_particle_count(0), 0);
    wanga_wasm_advance(9999, 1.0);
    let events = drain_events(9999);
    assert_eq!(events.as_array().unwrap().len(), 0);
}

#[test]
fn wasm_drain_events_batches_and_caps_without_losing_events() {
    let handle = create_from_scratch(DOC);
    assert_ne!(handle, 0, "create failed: {}", last_error());
    for _ in 0..80 {
        wanga_wasm_restart(handle);
    }
    assert_eq!(wanga_wasm_event_count(handle), 80);

    let mut out = vec![0u8; 1024];
    // A buffer too small for one event returns valid `[]` and keeps every event queued.
    let n = unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), 8) } as usize;
    assert_eq!(n, 2);
    assert_eq!(&out[..2], b"[]");
    assert_eq!(wanga_wasm_event_count(handle), 80);

    let mut drained = Vec::new();
    let mut batches = 0;
    while wanga_wasm_event_count(handle) > 0 {
        let before = wanga_wasm_event_count(handle) as usize;
        let cap = 64usize;
        let n = unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), cap) } as usize;
        assert!(n >= 2 && n <= cap, "written {n}");
        let batch: serde_json::Value = serde_json::from_slice(&out[..n]).expect("drain must emit complete JSON");
        let arr = batch.as_array().expect("events array");
        assert!(!arr.is_empty(), "64 bytes must fit at least one event");
        let after = wanga_wasm_event_count(handle) as usize;
        assert_eq!(before - after, arr.len(), "only returned events may leave the queue");
        drained.extend(arr.iter().cloned());
        batches += 1;
        assert!(batches <= 80, "drain made no progress");
    }
    assert!(batches > 1, "expected several batches");
    assert_eq!(drained.len(), 80);
    assert!(drained.iter().all(|e| e["name"] == "started"));

    // The queue is capped at MAX_QUEUED_EVENTS and keeps the newest events.
    for _ in 0..300 {
        wanga_wasm_restart(handle);
    }
    assert_eq!(wanga_wasm_event_count(handle), wanga_runtime::MAX_QUEUED_EVENTS as u32);
    let all = drain_events(handle);
    assert_eq!(all.as_array().unwrap().len(), wanga_runtime::MAX_QUEUED_EVENTS);
    assert_eq!(wanga_wasm_event_count(handle), 0);
    assert_eq!(wanga_wasm_event_count(9999), 0);
    wanga_wasm_destroy(handle);
}

#[test]
fn wasm_drain_events_handles_exact_fit_limits_and_escapes() {
    let handle = create_from_scratch(DOC);
    assert_ne!(handle, 0, "create failed: {}", last_error());
    wanga_wasm_restart(handle);
    assert_eq!(wanga_wasm_event_count(handle), 1);

    let mut out = vec![0u8; 256];
    assert_eq!(unsafe { wanga_wasm_drain_events_json(handle, std::ptr::null_mut(), 256) }, 0);
    assert_eq!(unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), 0) }, 0);
    assert_eq!(unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), 1) }, 0);
    assert_eq!(wanga_wasm_event_count(handle), 1);

    let started = r#"[{"name":"started","payload":"","time":0.0}]"#;
    let n = unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), started.len() - 1) } as usize;
    assert_eq!(n, 2, "one byte short cannot fit the event");
    assert_eq!(&out[..2], b"[]");
    assert_eq!(wanga_wasm_event_count(handle), 1);
    let n = unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), started.len()) } as usize;
    assert_eq!(n, started.len());
    assert_eq!(&out[..n], started.as_bytes());
    assert_eq!(wanga_wasm_event_count(handle), 0);
    wanga_wasm_destroy(handle);

    // JSON escapes and UTF-8 payloads are measured in bytes; a partial fit keeps the event.
    let cue_id = "cue_\"é\\line";
    let mut doc: serde_json::Value = serde_json::from_str(DOC).unwrap();
    doc["audio_cues"] = serde_json::json!([{
        "id": cue_id, "asset": "sfx", "at_sec": 0.0, "gain_db": 0.0, "pitch_semi": 0.0, "spatial": false
    }]);
    let handle = create_from_scratch(&doc.to_string());
    assert_ne!(handle, 0, "create failed: {}", last_error());
    wanga_wasm_restart(handle);
    let n = unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), started.len()) } as usize;
    assert_eq!(&out[..n], started.as_bytes());
    wanga_wasm_advance(handle, 1.0 / 60.0);
    assert_eq!(wanga_wasm_event_count(handle), 1);
    let expected = format!(
        "[{{\"name\":\"audio_cue\",\"payload\":{},\"time\":0.0}}]",
        serde_json::to_string(cue_id).unwrap()
    );
    let n = unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), expected.len() - 1) } as usize;
    assert_eq!(n, 2, "one byte short must not split a UTF-8 event");
    assert_eq!(&out[..2], b"[]");
    assert_eq!(wanga_wasm_event_count(handle), 1);
    let n = unsafe { wanga_wasm_drain_events_json(handle, out.as_mut_ptr(), expected.len()) } as usize;
    assert_eq!(n, expected.len());
    assert_eq!(std::str::from_utf8(&out[..n]).unwrap(), expected);
    let batch: serde_json::Value = serde_json::from_slice(&out[..n]).unwrap();
    assert_eq!(batch[0]["payload"], cue_id);
    assert_eq!(wanga_wasm_event_count(handle), 0);
    wanga_wasm_destroy(handle);
}
