//! Editor glue for the shared `wanga-library` asset data: theme colour mapping,
//! the lazy GPU thumbnail cache, and placeholder artwork.

use crate::theme::{CYAN, EMERALD, GOLD, ORANGE, TEAL, TEXT2, VIOLET};
use egui::{Color32, ColorImage, TextureHandle, TextureOptions};
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::Arc;
use wanga_format::EffectDoc;
use wanga_render::{EffectRenderer, FrameSource, OrbitCamera, RenderSettings, SpriteTexture};
use wanga_sim_gpu::GpuSim;

pub use wanga_library::*;

/// Theme-token accent for a library category (UI extension over `accent_rgb`).
pub trait PartCategoryUi {
    fn accent(self) -> Color32;
}

impl PartCategoryUi for PartCategory {
    fn accent(self) -> Color32 {
        match self {
            PartCategory::All => TEXT2,
            PartCategory::Light => GOLD,
            PartCategory::Motion => CYAN,
            PartCategory::Nature => EMERALD,
            PartCategory::Magic => VIOLET,
            PartCategory::Electric => TEAL,
            PartCategory::Fire => ORANGE,
            PartCategory::Atmosphere => Color32::from_rgb(0x94, 0xA3, 0xB8),
        }
    }
}

// ---------------------------------------------------------------------------
// Lazy GPU thumbnail renderer (renders 1 thumbnail per frame at 128x96)
// ---------------------------------------------------------------------------

struct ThumbJob {
    key: String,
    doc: EffectDoc,
    time: f32,
    distance: f32,
    yaw: f32,
    pitch: f32,
}

#[derive(Default)]
pub struct ThumbnailCache {
    textures: HashMap<String, TextureHandle>,
    queued: HashSet<String>,
    queue: VecDeque<ThumbJob>,
    renderer: Option<EffectRenderer>,
    /// Custom sprite textures bound by alias; uploaded lazily into the thumbnail renderer.
    sprite_textures: HashMap<String, SpriteTexture>,
}

/// Document-derived thumbnail keys (preset, part, custom part); sprite keys stay untouched.
fn is_doc_thumb_key(key: &str) -> bool {
    key.starts_with("preset:") || key.starts_with("part:") || key.starts_with("custom:")
}

impl ThumbnailCache {
    /// Drop cached and queued preset/part/custom thumbnails so they re-render with new assets.
    fn invalidate_doc_thumbnails(&mut self) {
        self.textures.retain(|k, _| !is_doc_thumb_key(k));
        self.queued.retain(|k| !is_doc_thumb_key(k));
        self.queue.retain(|job| !is_doc_thumb_key(&job.key));
    }

    pub fn get(&self, key: &str) -> Option<&TextureHandle> {
        self.textures.get(key)
    }

    /// Store a UI-ready thumbnail under `key` (imported PNG previews, etc.).
    pub fn put_handle(&mut self, key: String, handle: TextureHandle) {
        self.queued.remove(&key);
        self.queue.retain(|job| job.key != key);
        self.textures.insert(key, handle);
    }

    pub fn has_pending(&self) -> bool {
        !self.queue.is_empty()
    }

    fn enqueue(&mut self, key: String, doc: EffectDoc, time: f32, distance: f32, yaw: f32, pitch: f32) {
        if self.textures.contains_key(&key) || self.queued.contains(&key) {
            return;
        }
        self.queued.insert(key.clone());
        self.queue.push_back(ThumbJob { key, doc, time, distance, yaw, pitch });
    }

    pub fn request_preset(&mut self, p: &PresetEntry) {
        self.enqueue(format!("preset:{}", p.id), (p.build)(), p.preview_time, p.preview_dist, 24.0, 12.0);
    }

    pub fn request_part(&mut self, p: &PartEntry) {
        self.enqueue(format!("part:{}", p.id), part_preview_doc(p), p.preview_time, p.preview_dist, 24.0, 12.0);
    }

    pub fn request_custom(&mut self, p: &CustomPart) {
        self.enqueue(format!("custom:{}", p.id), custom_preview_doc(p), p.preview_time, p.preview_dist, 24.0, 12.0);
    }

    pub fn request_sprite(&mut self, s: &SpriteAsset) {
        self.enqueue(format!("sprite:{}", s.id), sprite_preview_doc(s), 0.35, 3.8, 0.0, 0.0);
    }

    /// Register (or replace) a custom sprite/flipbook texture for thumbnail previews.
    pub fn set_sprite_texture(&mut self, alias: &str, tex: SpriteTexture) {
        self.sprite_textures.insert(alias.to_string(), tex);
        // A re-imported alias can have new pixels: drop the uploaded copy so the next pump
        // uploads the new texture instead of rendering the old atlas.
        if let Some(renderer) = self.renderer.as_mut() {
            renderer.remove_texture(alias);
        }
        // Preset/custom thumbnails rendered before the upload may need re-rendering.
        self.invalidate_doc_thumbnails();
    }

    pub fn remove_sprite_texture(&mut self, alias: &str) {
        if self.sprite_textures.remove(alias).is_some() {
            if let Some(renderer) = self.renderer.as_mut() {
                renderer.remove_texture(alias);
            }
            self.invalidate_doc_thumbnails();
        }
    }

    /// Pop the next queued job and clear its pending flag, so a failed render never leaves the
    /// key stuck in `queued` (the UI can request it again next frame).
    fn take_next_job(&mut self) -> Option<ThumbJob> {
        let job = self.queue.pop_front()?;
        self.queued.remove(&job.key);
        Some(job)
    }

    /// Render at most one queued thumbnail this frame so UI stays responsive.
    pub fn pump_one(&mut self, ctx: &egui::Context, device: &Arc<wgpu::Device>, queue: &Arc<wgpu::Queue>) {
        let Some(job) = self.take_next_job() else { return };
        let renderer = self.renderer.get_or_insert_with(|| EffectRenderer::new(device));
        for (alias, tex) in &self.sprite_textures {
            if !renderer.has_texture(alias) {
                renderer.set_texture(device, queue, alias, tex);
            }
        }
        let (w, h) = (128u32, 96u32);
        let Ok(mut sim) = GpuSim::new(device.clone(), queue.clone(), &job.doc) else { return };
        let step = ((job.time * job.doc.fps.max(1) as f32).floor() as u64).min(180);
        sim.simulate_to_step(step);
        let mut settings = RenderSettings::for_size(w, h);
        settings.camera = OrbitCamera { yaw_deg: job.yaw, pitch_deg: job.pitch, distance: job.distance, ..OrbitCamera::default() };
        settings.time = job.time;
        settings.bloom_intensity = 0.44;
        settings.bg_top = [0.015, 0.018, 0.028];
        settings.bg_bottom = [0.005, 0.006, 0.010];
        renderer.render(device, queue, &job.doc, FrameSource::Gpu(sim.emitters()), &settings);
        if let Ok(rgba) = renderer.readback_rgba(device, queue) {
            let img = ColorImage::from_rgba_unmultiplied([w as usize, h as usize], &rgba);
            let handle = ctx.load_texture(format!("thumb_{}", job.key), img, TextureOptions::LINEAR);
            self.textures.insert(job.key, handle);
        }
    }
}

/// Fallback thumbnail artwork shown briefly before the GPU thumbnail finishes rendering.
pub fn paint_thumb_placeholder(painter: &egui::Painter, rect: egui::Rect, accent: Color32) {
    painter.rect_filled(rect, egui::CornerRadius::same(3), Color32::from_rgb(0x0C, 0x0E, 0x15));
    let c = rect.center();
    let r = rect.width().min(rect.height()) * 0.28;
    painter.circle_filled(c, r * 1.4, accent.gamma_multiply(0.14));
    painter.circle_filled(c, r * 0.85, accent.gamma_multiply(0.32));
    painter.circle_filled(c, r * 0.35, Color32::from_rgb(0xEE, 0xF3, 0xFF).gamma_multiply(0.65));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thumbnail_queue_drops_invalidated_and_pumped_jobs() {
        let mut cache = ThumbnailCache::default();
        cache.request_preset(&PRESETS[0]);
        cache.request_part(&PARTS[0]);
        cache.request_sprite(&SPRITE_ASSETS[0]);
        assert_eq!(cache.queue.len(), 3);
        assert_eq!(cache.queued.len(), 3);

        // New sprite textures drop cached and pending document thumbnails (including queued but
        // unrendered jobs); sprite thumbnails stay queued.
        cache.invalidate_doc_thumbnails();
        assert_eq!(cache.queue.iter().map(|j| j.key.as_str()).collect::<Vec<_>>(), vec!["sprite:glow"]);
        assert_eq!(cache.queued.len(), 1);
        assert!(cache.queued.contains("sprite:glow"));

        // Invalidated keys can be requested again with the new assets.
        cache.request_preset(&PRESETS[0]);
        assert_eq!(cache.queue.len(), 2);
        assert!(cache.queued.contains(&format!("preset:{}", PRESETS[0].id)));

        // Popping a job clears its pending flag, so a failed GPU render can be retried next frame.
        let job = cache.take_next_job().expect("sprite job");
        assert_eq!(job.key, "sprite:glow");
        assert!(!cache.queued.contains(&job.key));
        let job = cache.take_next_job().expect("preset job");
        assert_eq!(job.key, format!("preset:{}", PRESETS[0].id));
        assert!(cache.queue.is_empty() && cache.queued.is_empty() && !cache.has_pending());
        cache.request_preset(&PRESETS[0]);
        assert!(cache.has_pending());
    }
}
