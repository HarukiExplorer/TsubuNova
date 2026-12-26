//! Plain WebAssembly module (no wasm-bindgen, no JS glue): the host writes the
//! `.wfx.json` into linear memory, calls `wanga_wasm_create`, advances the effect
//! and reads packed particles (`16 f32` each) back out of memory.
//!
//! The same functions are exported in the native build so host tests can exercise
//! the ABI without a wasm runner. See `plugins/three` for the JavaScript wrapper.
//!
//! Handles: 1..=N; 0 means "no instance" (invalid handle or create failure).

use std::cell::RefCell;
use serde::Serialize;
use wanga_format::ScalabilityTier;
use wanga_runtime::{EffectInstance, RUNTIME_ABI_VERSION};

struct WasmState {
    instances: Vec<Option<EffectInstance>>,
    scratch: Vec<u8>,
    error: Vec<u8>,
}

thread_local! {
    static STATE: RefCell<WasmState> = RefCell::new(WasmState {
        instances: Vec::new(),
        scratch: Vec::new(),
        error: Vec::new(),
    });
}

fn with_instance<R>(handle: u32, f: impl FnOnce(&mut EffectInstance) -> R) -> Option<R> {
    if handle == 0 {
        return None;
    }
    STATE.with(|s| {
        let mut s = s.borrow_mut();
        let slot = s.instances.get_mut((handle - 1) as usize)?;
        slot.as_mut().map(f)
    })
}

fn set_error(msg: &str) {
    STATE.with(|s| {
        let mut s = s.borrow_mut();
        s.error.clear();
        s.error.extend_from_slice(msg.as_bytes());
        s.error.push(0);
    });
}

#[derive(Serialize)]
struct EventJson<'a> {
    name: &'a str,
    payload: &'a str,
    time: f32,
}

/// ABI revision (3).
#[no_mangle]
pub extern "C" fn wanga_wasm_abi_version() -> u32 {
    RUNTIME_ABI_VERSION
}

/// Resize the shared scratch buffer to at least `len` bytes and return its pointer.
/// Write the JSON document there, then call `wanga_wasm_create(ptr, len)`.
#[no_mangle]
pub extern "C" fn wanga_wasm_scratch(len: usize) -> *mut u8 {
    STATE.with(|s| {
        let mut s = s.borrow_mut();
        if s.scratch.len() < len {
            s.scratch.resize(len, 0);
        }
        s.scratch.as_mut_ptr()
    })
}

/// Copy the last error message (UTF-8 JSON string) into `out`. Returns bytes written.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_last_error(out: *mut u8, cap: usize) -> u32 {
    STATE.with(|s| {
        let s = s.borrow();
        let bytes: &[u8] = if s.error.is_empty() { &[] } else { &s.error[..s.error.len().saturating_sub(1)] };
        if out.is_null() || cap == 0 {
            return 0;
        }
        let n = bytes.len().min(cap);
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), out, n);
        n as u32
    })
}

/// Create an instance from UTF-8 JSON at `json_ptr`. Returns a handle or 0 on failure.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_create(json_ptr: *const u8, json_len: usize) -> u32 {
    if json_ptr.is_null() || json_len == 0 {
        set_error("empty document");
        return 0;
    }
    let bytes = std::slice::from_raw_parts(json_ptr, json_len);
    let text = match std::str::from_utf8(bytes) {
        Ok(t) => t,
        Err(e) => {
            set_error(&format!("invalid UTF-8: {e}"));
            return 0;
        }
    };
    match EffectInstance::from_json(text) {
        Ok(instance) => STATE.with(|s| {
            let mut s = s.borrow_mut();
            if let Some(i) = s.instances.iter().position(|slot| slot.is_none()) {
                s.instances[i] = Some(instance);
                (i + 1) as u32
            } else {
                s.instances.push(Some(instance));
                s.instances.len() as u32
            }
        }),
        Err(e) => {
            set_error(&e.to_string());
            0
        }
    }
}

#[no_mangle]
pub extern "C" fn wanga_wasm_destroy(handle: u32) {
    if handle == 0 {
        return;
    }
    STATE.with(|s| {
        let mut s = s.borrow_mut();
        if let Some(slot) = s.instances.get_mut((handle - 1) as usize) {
            *slot = None;
        }
    });
}

#[no_mangle]
pub extern "C" fn wanga_wasm_play(handle: u32) {
    with_instance(handle, |rt| rt.play());
}

#[no_mangle]
pub extern "C" fn wanga_wasm_pause(handle: u32) {
    with_instance(handle, |rt| rt.pause());
}

#[no_mangle]
pub extern "C" fn wanga_wasm_toggle(handle: u32) {
    with_instance(handle, |rt| rt.toggle());
}

#[no_mangle]
pub extern "C" fn wanga_wasm_stop(handle: u32) {
    with_instance(handle, |rt| rt.stop());
}

#[no_mangle]
pub extern "C" fn wanga_wasm_restart(handle: u32) {
    with_instance(handle, |rt| rt.restart());
}

#[no_mangle]
pub extern "C" fn wanga_wasm_advance(handle: u32, dt: f32) {
    with_instance(handle, |rt| rt.advance(dt));
}

#[no_mangle]
pub extern "C" fn wanga_wasm_seek(handle: u32, time_sec: f32) {
    with_instance(handle, |rt| rt.seek(time_sec));
}

#[no_mangle]
pub extern "C" fn wanga_wasm_set_loop(handle: u32, looping: u8) {
    with_instance(handle, |rt| rt.set_loop(looping != 0));
}

/// 0 = stopped, 1 = playing, 2 = paused, 3 = finished.
#[no_mangle]
pub extern "C" fn wanga_wasm_state(handle: u32) -> u32 {
    with_instance(handle, |rt| rt.state().as_u32()).unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn wanga_wasm_time(handle: u32) -> f32 {
    with_instance(handle, |rt| rt.time()).unwrap_or(0.0)
}

#[no_mangle]
pub extern "C" fn wanga_wasm_duration(handle: u32) -> f32 {
    with_instance(handle, |rt| rt.duration()).unwrap_or(0.0)
}

#[no_mangle]
pub extern "C" fn wanga_wasm_fps(handle: u32) -> u32 {
    with_instance(handle, |rt| rt.fps()).unwrap_or(0)
}

#[no_mangle]
pub extern "C" fn wanga_wasm_particle_count(handle: u32) -> u32 {
    with_instance(handle, |rt| rt.particle_count()).unwrap_or(0)
}

/// Write up to `max_particles` live particles into `out_ptr` as packed `f32`s
/// (16 floats per particle, see `RuntimeParticle::to_floats`). Returns the count written.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_copy_particles(handle: u32, out_ptr: *mut f32, max_particles: usize) -> u32 {
    if out_ptr.is_null() || max_particles == 0 {
        return 0;
    }
    with_instance(handle, |rt| {
        let particles = rt.particles();
        let n = particles.len().min(max_particles);
        for (i, p) in particles.into_iter().take(n).enumerate() {
            let floats = p.to_floats();
            std::ptr::copy_nonoverlapping(floats.as_ptr(), out_ptr.add(i * 16), 16);
        }
        n as u32
    })
    .unwrap_or(0)
}

unsafe fn name_from(ptr: *const u8, len: usize) -> Option<String> {
    if ptr.is_null() || len == 0 {
        return None;
    }
    std::str::from_utf8(std::slice::from_raw_parts(ptr, len)).ok().map(|s| s.to_string())
}

/// Set a float parameter. Returns 1 on success.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_set_f32(handle: u32, name_ptr: *const u8, name_len: usize, value: f32) -> u8 {
    match name_from(name_ptr, name_len) {
        Some(name) => with_instance(handle, |rt| rt.set_f32(&name, value) as u8).unwrap_or(0),
        None => 0,
    }
}

/// Set a color parameter. Returns 1 on success.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_set_color(handle: u32, name_ptr: *const u8, name_len: usize, r: f32, g: f32, b: f32, a: f32) -> u8 {
    match name_from(name_ptr, name_len) {
        Some(name) => with_instance(handle, |rt| rt.set_color(&name, [r, g, b, a]) as u8).unwrap_or(0),
        None => 0,
    }
}

/// Read a float parameter (NaN when missing). Writes `out_value` and returns 1 on success.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_get_f32(handle: u32, name_ptr: *const u8, name_len: usize, out_value: *mut f32) -> u8 {
    if out_value.is_null() {
        return 0;
    }
    let Some(name) = name_from(name_ptr, name_len) else { return 0 };
    match with_instance(handle, |rt| rt.get_f32(&name)) {
        Some(Some(v)) => {
            *out_value = v;
            1
        }
        _ => 0,
    }
}

/// Select scalability tier: 0 ultra, 1 standard, 2 mobile, 3 fallback. Returns 1 on success.
#[no_mangle]
pub extern "C" fn wanga_wasm_set_tier(handle: u32, tier: u32) -> u8 {
    match ScalabilityTier::from_u32(tier) {
        Some(t) => with_instance(handle, |rt| rt.set_tier(t) as u8).unwrap_or(0),
        None => 0,
    }
}

/// Current scalability tier (0..=3), or 0 for an invalid handle.
#[no_mangle]
pub extern "C" fn wanga_wasm_tier(handle: u32) -> u32 {
    with_instance(handle, |rt| rt.tier().as_u32()).unwrap_or(0)
}

/// Number of enabled emitters.
#[no_mangle]
pub extern "C" fn wanga_wasm_emitter_count(handle: u32) -> u32 {
    with_instance(handle, |rt| rt.emitter_infos().len() as u32).unwrap_or(0)
}

/// Write JSON metadata for every enabled emitter into `out_ptr` (UTF-8, not null-terminated).
/// Returns the number of bytes written; call with `cap == 0` (or check `emitter_count`)
/// first, or provide a 64 KiB buffer.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_render_info_json(handle: u32, out_ptr: *mut u8, cap: usize) -> u32 {
    if out_ptr.is_null() || cap == 0 {
        return 0;
    }
    let json = with_instance(handle, |rt| {
        serde_json::to_string(&serde_json::json!({ "emitters": rt.emitter_infos() })).unwrap_or_else(|_| "{\"emitters\":[]}".to_string())
    })
    .unwrap_or_else(|| "{\"emitters\":[]}".to_string());
    let bytes = json.as_bytes();
    let n = bytes.len().min(cap);
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), out_ptr, n);
    n as u32
}

/// Number of ribbon/beam centerline samples for the current simulation state.
#[no_mangle]
pub extern "C" fn wanga_wasm_trail_point_count(handle: u32) -> u32 {
    with_instance(handle, |rt| rt.trail_points().len() as u32).unwrap_or(0)
}

/// Write up to `max_points` ribbon/beam centerline samples as 16 floats each (64 bytes):
/// `[x,y,z, r,g,b,a, seed, age_norm, s, width, mode, emitter, strand_id, strand, branch_depth]`.
/// Returns the number of samples written.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_copy_trail_points(handle: u32, out_ptr: *mut f32, max_points: usize) -> u32 {
    if out_ptr.is_null() || max_points == 0 {
        return 0;
    }
    with_instance(handle, |rt| {
        let points = rt.trail_points();
        let n = points.len().min(max_points);
        for (i, p) in points.into_iter().take(n).enumerate() {
            let floats = p.to_floats();
            std::ptr::copy_nonoverlapping(floats.as_ptr(), out_ptr.add(i * 16), 16);
        }
        n as u32
    })
    .unwrap_or(0)
}

/// Number of queued runtime events waiting to be drained with
/// [`wanga_wasm_drain_events_json`]. Runtime events are capped at
/// `wanga_runtime::MAX_QUEUED_EVENTS`; the oldest events are dropped when the queue is full.
#[no_mangle]
pub extern "C" fn wanga_wasm_event_count(handle: u32) -> u32 {
    with_instance(handle, |rt| rt.event_count() as u32).unwrap_or(0)
}

/// Serialize as many queued events as fit completely in `cap` bytes as a valid JSON array
/// `[{"name","payload","time"}]` into `out_ptr`. Only the returned events are removed from
/// the queue; the rest stay queued for the next call, so a small buffer never loses events.
/// Returns the number of bytes written (always `<= cap`, `2` when the queue is empty or the
/// next event does not fit; `0` only for a null pointer or `cap < 2`). Call
/// [`wanga_wasm_event_count`] to know whether more events remain.
#[no_mangle]
pub unsafe extern "C" fn wanga_wasm_drain_events_json(handle: u32, out_ptr: *mut u8, cap: usize) -> u32 {
    if out_ptr.is_null() || cap < 2 {
        return 0;
    }
    let json = with_instance(handle, |rt| drain_events_batch_json(rt, cap)).unwrap_or_else(|| "[]".to_string());
    let bytes = json.as_bytes();
    let n = bytes.len().min(cap);
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), out_ptr, n);
    n as u32
}

/// Build a complete JSON array of the events that fit in `cap` bytes and pop only those.
fn drain_events_batch_json(rt: &mut EffectInstance, cap: usize) -> String {
    let mut out = String::from("[");
    let mut taken = 0usize;
    for ev in rt.queued_events() {
        let Ok(item) = serde_json::to_string(&EventJson { name: &ev.name, payload: &ev.payload, time: ev.time }) else {
            break;
        };
        let extra = item.len() + usize::from(taken > 0);
        // Keep one byte for the closing ']'.
        if out.len() + extra + 1 > cap {
            break;
        }
        if taken > 0 {
            out.push(',');
        }
        out.push_str(&item);
        taken += 1;
    }
    out.push(']');
    for _ in 0..taken {
        rt.pop_event();
    }
    out
}
