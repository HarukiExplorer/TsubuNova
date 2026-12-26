//! C ABI over `wanga-runtime`. The header lives in `include/wanga_runtime.h`.
//!
//! The host owns the returned `WangaRuntime*` and must release it with
//! `wanga_runtime_destroy`. All functions accept a null pointer and fail safely.

use std::cell::RefCell;
use std::ffi::{c_char, CStr, CString};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::OnceLock;
use wanga_runtime::{EffectInstance, EmitterRenderInfo, RuntimeParticle, RuntimeTrailPoint, RUNTIME_ABI_VERSION};
use wanga_format::ScalabilityTier;

/// C mirror of `wanga_runtime::RuntimeParticle` (64 bytes, 16 x 4-byte fields).
#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub struct WangaParticle {
    pub position: [f32; 3],
    pub size: f32,
    pub color: [f32; 4],
    pub velocity: [f32; 3],
    pub age_norm: f32,
    pub age: f32,
    pub emitter_index: u32,
    pub sprite: u32,
    pub seed: f32,
}

/// Engine-facing emitter metadata (272 bytes). Mirrors `EmitterRenderInfo` in
/// `wanga_runtime::render`. `id` is a null-terminated UTF-8 identifier.
#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub struct WangaEmitterInfo {
    pub index: u32,
    /// 0 sprite, 1 ribbon, 2 beam, 3 mesh.
    pub renderer_kind: u32,
    pub sprite: u32,
    pub mesh_kind: u32,
    /// 0 additive, 1 alpha.
    pub blend: u32,
    /// 0 billboard, 1 velocity.
    pub alignment: u32,
    pub trail_segments: u32,
    pub branch_depth: u32,
    /// Enabled-emitter index of the parent, or -1 for a root emitter.
    pub parent_index: i32,
    /// 0 world, 1 local.
    pub sim_space: u32,
    pub capacity: u32,
    pub softness: f32,
    pub dispersion: f32,
    pub stretch: f32,
    pub size_scale: f32,
    pub emissive: f32,
    pub color: [f32; 4],
    /// `parent_world * T(origin) * R * S` (column-major).
    pub world_matrix: [f32; 16],
    /// Effect-space particle to world-space matrix (column-major).
    pub render_matrix: [f32; 16],
    pub id: [u8; 64],
}

impl From<&EmitterRenderInfo> for WangaEmitterInfo {
    fn from(info: &EmitterRenderInfo) -> Self {
        let mut id = [0u8; 64];
        let bytes = info.id.as_bytes();
        let n = bytes.len().min(id.len() - 1);
        id[..n].copy_from_slice(&bytes[..n]);
        Self {
            index: info.index,
            renderer_kind: info.renderer_kind,
            sprite: info.sprite,
            mesh_kind: info.mesh_kind,
            blend: info.blend,
            alignment: info.alignment,
            trail_segments: info.trail_segments,
            branch_depth: info.branch_depth,
            parent_index: info.parent_index,
            sim_space: info.sim_space,
            capacity: info.capacity,
            softness: info.softness,
            dispersion: info.dispersion,
            stretch: info.stretch,
            size_scale: info.size_scale,
            emissive: info.emissive,
            color: info.color,
            world_matrix: info.world_matrix,
            render_matrix: info.render_matrix,
            id,
        }
    }
}

/// One ribbon/beam centerline sample (64 bytes). Expand each strand into a camera-facing
/// strip: side = normalize(cross(tangent, camera - position)), vertices = position +/- side * width.
#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub struct WangaTrailPoint {
    pub position: [f32; 3],
    pub color: [f32; 4],
    pub seed: f32,
    pub age_norm: f32,
    pub s: f32,
    pub width: f32,
    /// 0 ribbon, 1 beam.
    pub mode: f32,
    pub emitter_index: u32,
    pub strand_id: u32,
    pub strand: u32,
    pub branch_depth: u32,
}

impl From<RuntimeTrailPoint> for WangaTrailPoint {
    fn from(p: RuntimeTrailPoint) -> Self {
        Self {
            position: p.position,
            color: p.color,
            seed: p.seed,
            age_norm: p.age_norm,
            s: p.s,
            width: p.width,
            mode: p.mode,
            emitter_index: p.emitter_index,
            strand_id: p.strand_id,
            strand: p.strand,
            branch_depth: p.branch_depth,
        }
    }
}

impl From<RuntimeParticle> for WangaParticle {
    fn from(p: RuntimeParticle) -> Self {
        Self {
            position: p.position,
            size: p.size,
            color: p.color,
            velocity: p.velocity,
            age_norm: p.age_norm,
            age: p.age,
            emitter_index: p.emitter_index,
            sprite: p.sprite,
            seed: p.seed,
        }
    }
}

thread_local! {
    static LAST_ERROR: RefCell<CString> = RefCell::new(CString::new("").unwrap());
}

fn clear_error() {
    LAST_ERROR.with(|e| *e.borrow_mut() = CString::new("").unwrap());
}

fn set_error(msg: &str) {
    let clean: String = msg.chars().filter(|c| *c != '\0').collect();
    LAST_ERROR.with(|e| *e.borrow_mut() = CString::new(clean).unwrap_or_else(|_| CString::new("error").unwrap()));
}

unsafe fn rt<'a>(handle: *mut EffectInstance) -> Option<&'a mut EffectInstance> {
    handle.as_mut()
}

unsafe fn cstr<'a>(ptr: *const c_char) -> Option<&'a str> {
    if ptr.is_null() {
        None
    } else {
        CStr::from_ptr(ptr).to_str().ok()
    }
}

/// Copy `src` into `buf` as UTF-8 and null-terminate when there is room.
unsafe fn copy_cstr(src: &str, buf: *mut u8, cap: usize) {
    if buf.is_null() || cap == 0 {
        return;
    }
    let bytes = src.as_bytes();
    let n = bytes.len().min(cap - 1);
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), buf, n);
    *buf.add(n) = 0;
}

/// ABI revision (2).
#[no_mangle]
pub extern "C" fn wanga_runtime_abi_version() -> u32 {
    RUNTIME_ABI_VERSION
}

/// Message for the last failed call on this thread ("" when none).
#[no_mangle]
pub extern "C" fn wanga_runtime_last_error() -> *const c_char {
    LAST_ERROR.with(|e| e.borrow().as_ptr())
}

/// Create a runtime from UTF-8 `.wfx.json` bytes. Returns null on failure.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_create(json: *const u8, json_len: usize) -> *mut EffectInstance {
    clear_error();
    if json.is_null() && json_len > 0 {
        set_error("null JSON pointer");
        return std::ptr::null_mut();
    }
    let result = catch_unwind(AssertUnwindSafe(|| {
        let bytes = if json_len == 0 { &[][..] } else { std::slice::from_raw_parts(json, json_len) };
        let text = std::str::from_utf8(bytes).map_err(|e| format!("invalid UTF-8: {e}"))?;
        EffectInstance::from_json(text).map_err(|e| e.to_string())
    }));
    match result {
        Ok(Ok(instance)) => Box::into_raw(Box::new(instance)),
        Ok(Err(e)) => {
            set_error(&e);
            std::ptr::null_mut()
        }
        Err(_) => {
            set_error("panic while creating runtime");
            std::ptr::null_mut()
        }
    }
}

/// Destroy a runtime created by [`wanga_runtime_create`]. Null is ignored.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_destroy(handle: *mut EffectInstance) {
    if !handle.is_null() {
        drop(Box::from_raw(handle));
    }
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_play(handle: *mut EffectInstance) {
    if let Some(rt) = rt(handle) {
        rt.play();
    }
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_pause(handle: *mut EffectInstance) {
    if let Some(rt) = rt(handle) {
        rt.pause();
    }
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_toggle(handle: *mut EffectInstance) {
    if let Some(rt) = rt(handle) {
        rt.toggle();
    }
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_stop(handle: *mut EffectInstance) {
    if let Some(rt) = rt(handle) {
        rt.stop();
    }
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_restart(handle: *mut EffectInstance) {
    if let Some(rt) = rt(handle) {
        rt.restart();
    }
}

/// Advance playback by `dt` seconds (fixed-step accumulator; no-op unless playing).
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_advance(handle: *mut EffectInstance, dt: f32) {
    if let Some(rt) = rt(handle) {
        rt.advance(dt);
    }
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_seek(handle: *mut EffectInstance, time_sec: f32) {
    if let Some(rt) = rt(handle) {
        rt.seek(time_sec);
    }
}

/// Pre-simulate `steps` fixed steps from t = 0 without changing playback state.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_prewarm(handle: *mut EffectInstance, steps: u32) {
    if let Some(rt) = rt(handle) {
        rt.prewarm(steps);
    }
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_set_loop(handle: *mut EffectInstance, looping: u8) {
    if let Some(rt) = rt(handle) {
        rt.set_loop(looping != 0);
    }
}

/// 0 = stopped, 1 = playing, 2 = paused, 3 = finished.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_state(handle: *mut EffectInstance) -> u32 {
    rt(handle).map(|r| r.state().as_u32()).unwrap_or(0)
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_time(handle: *mut EffectInstance) -> f32 {
    rt(handle).map(|r| r.time()).unwrap_or(0.0)
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_duration(handle: *mut EffectInstance) -> f32 {
    rt(handle).map(|r| r.duration()).unwrap_or(0.0)
}

#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_fps(handle: *mut EffectInstance) -> u32 {
    rt(handle).map(|r| r.fps()).unwrap_or(0)
}

/// Live particle count.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_particle_count(handle: *mut EffectInstance) -> u32 {
    rt(handle).map(|r| r.particle_count()).unwrap_or(0)
}

/// Write up to `max_particles` live particles into `out`. Returns the number written.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_copy_particles(handle: *mut EffectInstance, out: *mut WangaParticle, max_particles: u32) -> u32 {
    let Some(rt) = rt(handle) else { return 0 };
    if out.is_null() || max_particles == 0 {
        return 0;
    }
    let particles = rt.particles();
    let n = particles.len().min(max_particles as usize);
    for (i, p) in particles.into_iter().take(n).enumerate() {
        out.add(i).write(WangaParticle::from(p));
    }
    n as u32
}

/// Set a float parameter. Returns 1 on success.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_set_f32(handle: *mut EffectInstance, name: *const c_char, value: f32) -> u8 {
    match (rt(handle), cstr(name)) {
        (Some(r), Some(name)) => r.set_f32(name, value) as u8,
        _ => 0,
    }
}

/// Set a color parameter. Returns 1 on success.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_set_color(handle: *mut EffectInstance, name: *const c_char, r: f32, g: f32, b: f32, a: f32) -> u8 {
    match (rt(handle), cstr(name)) {
        (Some(rt), Some(name)) => rt.set_color(name, [r, g, b, a]) as u8,
        _ => 0,
    }
}

/// Read a float parameter. Returns 1 on success.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_get_f32(handle: *mut EffectInstance, name: *const c_char, out_value: *mut f32) -> u8 {
    if out_value.is_null() {
        return 0;
    }
    match (rt(handle), cstr(name)) {
        (Some(r), Some(name)) => match r.get_f32(name) {
            Some(v) => {
                *out_value = v;
                1
            }
            None => 0,
        },
        _ => 0,
    }
}

/// Number of queued runtime events.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_event_count(handle: *mut EffectInstance) -> u32 {
    rt(handle).map(|r| r.event_count() as u32).unwrap_or(0)
}

/// Pop the oldest event. Returns 1 when an event was written, 0 when the queue is empty.
/// `name_buf`/`payload_buf` receive null-terminated UTF-8 (truncated to fit).
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_pop_event(
    handle: *mut EffectInstance,
    out_time: *mut f32,
    name_buf: *mut u8,
    name_cap: usize,
    payload_buf: *mut u8,
    payload_cap: usize,
) -> u8 {
    let Some(rt) = rt(handle) else { return 0 };
    match rt.pop_event() {
        Some(ev) => {
            if !out_time.is_null() {
                *out_time = ev.time;
            }
            copy_cstr(&ev.name, name_buf, name_cap);
            copy_cstr(&ev.payload, payload_buf, payload_cap);
            1
        }
        None => 0,
    }
}

/// Select scalability tier: 0 ultra, 1 standard, 2 mobile, 3 fallback. Rebuilds the
/// simulation with the tier budget at t = 0. Returns 1 on success.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_set_tier(handle: *mut EffectInstance, tier: u32) -> u8 {
    match (rt(handle), ScalabilityTier::from_u32(tier)) {
        (Some(r), Some(t)) => r.set_tier(t) as u8,
        _ => 0,
    }
}

/// Current scalability tier (0..=3), or 0 for a null handle.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_tier(handle: *mut EffectInstance) -> u32 {
    rt(handle).map(|r| r.tier().as_u32()).unwrap_or(0)
}

/// Number of enabled emitters described by [`wanga_runtime_copy_emitters`].
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_emitter_count(handle: *mut EffectInstance) -> u32 {
    rt(handle).map(|r| r.emitter_infos().len() as u32).unwrap_or(0)
}

/// Write up to `max_emitters` emitter descriptors into `out`. Returns the number written.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_copy_emitters(handle: *mut EffectInstance, out: *mut WangaEmitterInfo, max_emitters: u32) -> u32 {
    let Some(r) = rt(handle) else { return 0 };
    if out.is_null() || max_emitters == 0 {
        return 0;
    }
    let infos = r.emitter_infos();
    let n = infos.len().min(max_emitters as usize);
    for (i, info) in infos.iter().take(n).enumerate() {
        out.add(i).write(WangaEmitterInfo::from(info));
    }
    n as u32
}

/// Number of ribbon/beam centerline samples for the current simulation state.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_trail_point_count(handle: *mut EffectInstance) -> u32 {
    rt(handle).map(|r| r.trail_points().len() as u32).unwrap_or(0)
}

/// Write up to `max_points` ribbon/beam centerline samples into `out`. Returns the number written.
#[no_mangle]
pub unsafe extern "C" fn wanga_runtime_copy_trail_points(handle: *mut EffectInstance, out: *mut WangaTrailPoint, max_points: u32) -> u32 {
    let Some(r) = rt(handle) else { return 0 };
    if out.is_null() || max_points == 0 {
        return 0;
    }
    let points = r.trail_points();
    let n = points.len().min(max_points as usize);
    for (i, p) in points.into_iter().take(n).enumerate() {
        out.add(i).write(WangaTrailPoint::from(p));
    }
    n as u32
}

/// Static description of the ABI, useful for plugin diagnostics.
#[no_mangle]
pub extern "C" fn wanga_runtime_info() -> *const c_char {
    static INFO: OnceLock<CString> = OnceLock::new();
    INFO.get_or_init(|| CString::new(format!("wanga-runtime abi {} (cpu reference solver)", RUNTIME_ABI_VERSION)).unwrap()).as_ptr()
}
