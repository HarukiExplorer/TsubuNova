//! Godot 4 GDExtension for Wanga VFX.
//!
//! Registers a `WangaEffect` class (extends `RefCounted`) that wraps
//! `wanga-runtime::EffectInstance`. Typical GDScript use:
//!
//! ```gdscript
//! var fx := WangaEffect.new()
//! fx.load_json(FileAccess.get_file_as_string("res://effects/kinetic_burst_04.wfx.json"))
//! fx.restart()
//! fx.advance(delta)                 # call every frame
//! var packed := fx.particles()      # 16 floats per particle (layout on particles())
//! var events := JSON.parse_string(fx.drain_events_json())
//! ```

use godot::builtin::{Color, PackedFloat32Array};
use godot::classes::RefCounted;
use godot::prelude::*;
use wanga_runtime::EffectInstance;

#[derive(GodotClass)]
#[class(init, base=RefCounted)]
struct WangaEffect {
    base: Base<RefCounted>,
    instance: Option<EffectInstance>,
}

#[godot_api]
impl WangaEffect {
    /// Parse `.wfx.json` text and build the effect. Returns false on invalid input.
    #[func]
    fn load_json(&mut self, json: GString) -> bool {
        match EffectInstance::from_json(&json.to_string()) {
            Ok(instance) => {
                self.instance = Some(instance);
                true
            }
            Err(err) => {
                godot_error!("WangaEffect.load_json failed: {err}");
                false
            }
        }
    }

    /// Load a `.wfx.json` file from disk (`res://` paths must be read with
    /// `FileAccess.get_file_as_string` and passed to `load_json` instead).
    #[func]
    fn load_file(&mut self, path: GString) -> bool {
        let path = path.to_string();
        match std::fs::read_to_string(&path).map_err(|e| e.to_string()).and_then(|text| EffectInstance::from_json(&text).map_err(|e| e.to_string())) {
            Ok(instance) => {
                self.instance = Some(instance);
                true
            }
            Err(err) => {
                godot_error!("WangaEffect.load_file('{path}') failed: {err}");
                false
            }
        }
    }

    #[func]
    fn play(&mut self) {
        if let Some(rt) = &mut self.instance {
            rt.play();
        }
    }

    #[func]
    fn pause(&mut self) {
        if let Some(rt) = &mut self.instance {
            rt.pause();
        }
    }

    #[func]
    fn toggle(&mut self) {
        if let Some(rt) = &mut self.instance {
            rt.toggle();
        }
    }

    #[func]
    fn stop(&mut self) {
        if let Some(rt) = &mut self.instance {
            rt.stop();
        }
    }

    #[func]
    fn restart(&mut self) {
        if let Some(rt) = &mut self.instance {
            rt.restart();
        }
    }

    /// Advance playback by `dt` seconds (fixed-step accumulator, only while playing).
    #[func]
    fn advance(&mut self, dt: f64) {
        if let Some(rt) = &mut self.instance {
            rt.advance(dt as f32);
        }
    }

    #[func]
    fn seek(&mut self, time_sec: f64) {
        if let Some(rt) = &mut self.instance {
            rt.seek(time_sec as f32);
        }
    }

    #[func]
    fn prewarm(&mut self, steps: i64) {
        if let Some(rt) = &mut self.instance {
            rt.prewarm(steps.max(0) as u32);
        }
    }

    #[func]
    fn set_loop(&mut self, looping: bool) {
        if let Some(rt) = &mut self.instance {
            rt.set_loop(looping);
        }
    }

    #[func]
    fn time(&self) -> f64 {
        self.instance.as_ref().map(|r| r.time() as f64).unwrap_or(0.0)
    }

    #[func]
    fn duration(&self) -> f64 {
        self.instance.as_ref().map(|r| r.duration() as f64).unwrap_or(0.0)
    }

    #[func]
    fn fps(&self) -> i64 {
        self.instance.as_ref().map(|r| r.fps() as i64).unwrap_or(0)
    }

    /// 0 = stopped, 1 = playing, 2 = paused, 3 = finished.
    #[func]
    fn state(&self) -> i64 {
        self.instance.as_ref().map(|r| r.state().as_u32() as i64).unwrap_or(0)
    }

    #[func]
    fn particle_count(&self) -> i64 {
        self.instance.as_ref().map(|r| r.particle_count() as i64).unwrap_or(0)
    }

    #[func]
    fn loops(&self) -> i64 {
        self.instance.as_ref().map(|r| r.loops() as i64).unwrap_or(0)
    }

    /// Set a float parameter (clamped to the document's min/max). Returns true if it exists.
    #[func]
    fn set_float(&mut self, name: GString, value: f64) -> bool {
        self.instance.as_mut().map(|r| r.set_f32(&name.to_string(), value as f32)).unwrap_or(false)
    }

    /// Set a color parameter.
    #[func]
    fn set_color(&mut self, name: GString, color: Color) -> bool {
        self.instance.as_mut().map(|r| r.set_color(&name.to_string(), [color.r, color.g, color.b, color.a])).unwrap_or(false)
    }

    /// Select scalability tier: 0 ultra, 1 standard, 2 mobile, 3 fallback. Rebuilds the
    /// simulation at t = 0 with the tier's clamped capacities.
    #[func]
    fn set_tier(&mut self, tier: i64) -> bool {
        let Some(t) = wanga_format::ScalabilityTier::from_u32(tier.max(0) as u32) else { return false };
        self.instance.as_mut().map(|r| r.set_tier(t)).unwrap_or(false)
    }

    /// Current scalability tier (0..=3).
    #[func]
    fn tier(&self) -> i64 {
        self.instance.as_ref().map(|r| r.tier().as_u32() as i64).unwrap_or(0)
    }

    /// Emitter render metadata as JSON: `{"emitters":[...]}`, indexed like
    /// `particle.emitter_index` (renderer_kind, sprite, mesh_kind, blend, alignment,
    /// trail_segments, branch_depth, parent_index, capacity, emissive, world_matrix, ...).
    #[func]
    fn emitters_json(&self) -> GString {
        let Some(rt) = &self.instance else { return GString::from("{\"emitters\":[]}") };
        let value = serde_json::json!({ "emitters": rt.emitter_infos() });
        GString::from(value.to_string().as_str())
    }

    /// Ribbon/beam centerline samples, 16 floats each: `[x, y, z, r, g, b, a, seed,
    /// age_norm, s, width, mode, emitter_index, strand_id, strand, branch_depth]` in world
    /// space. Expand each strand into a camera-facing strip.
    #[func]
    fn trail_points(&self) -> PackedFloat32Array {
        let mut out = PackedFloat32Array::new();
        let Some(rt) = &self.instance else { return out };
        let points = rt.trail_points();
        out.resize(points.len() * 16);
        let slice = out.as_mut_slice();
        for (i, p) in points.into_iter().enumerate() {
            slice[i * 16..i * 16 + 16].copy_from_slice(&p.to_floats());
        }
        out
    }

    /// Read a float parameter (NaN when missing).
    #[func]
    fn get_float(&self, name: GString) -> f64 {
        self.instance.as_ref().and_then(|r| r.get_f32(&name.to_string())).map(|v| v as f64).unwrap_or(f64::NAN)
    }

    /// Live particles, 16 floats each: `[x, y, z, size, r, g, b, a, vx, vy, vz,
    /// age_norm, age_sec, emitter_index, sprite, seed]`. `sprite` is the procedural
    /// shape code 0..12; `seed` is the per-particle random value in [0, 1].
    #[func]
    fn particles(&self) -> PackedFloat32Array {
        let mut out = PackedFloat32Array::new();
        let Some(rt) = &self.instance else { return out };
        let particles = rt.particles();
        out.resize(particles.len() * 16);
        let slice = out.as_mut_slice();
        for (i, p) in particles.into_iter().enumerate() {
            slice[i * 16..i * 16 + 16].copy_from_slice(&p.to_floats());
        }
        out
    }

    /// Drain runtime events as JSON: `[{"name","payload","time"}]`.
    #[func]
    fn drain_events_json(&mut self) -> GString {
        let Some(rt) = &mut self.instance else { return GString::from("[]") };
        let events = rt.drain_events();
        let items: Vec<serde_json::Value> = events
            .iter()
            .map(|e| serde_json::json!({ "name": e.name, "payload": e.payload, "time": e.time }))
            .collect();
        GString::from(serde_json::to_string(&items).unwrap_or_else(|_| "[]".to_string()).as_str())
    }
}

struct WangaVfxLibrary;

#[gdextension]
unsafe impl ExtensionLibrary for WangaVfxLibrary {}
