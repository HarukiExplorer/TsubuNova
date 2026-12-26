//! `04/ MATERIAL LAB` — GPU Procedural PBR & Optical Shader Studio (surpassing Caldera).
//!
//! Features:
//! - 36 built-in procedural shaders (24 Caldera Bathhouse + 12 optical/mineral/organic/VFX).
//! - Prompt-to-Shader / Material synthesis (`synthesize_material_from_prompt`) -> live WGSL compile.
//! - 4 sculpted 3D preview meshes (Caldera calibration ball, crystal cluster, torus knot, relief plate).
//! - Live PBR map strip (Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO,
//!   Emissive, Curvature) baked from the active surface.
//! - Live custom WGSL `user_surface(p, t)` editor with safe validation + 7-target shader export.
//! - Photo-patch frequency-separation relighting & 1-click PBR PNG baking (shader + maps) + VFX emitter binding.

use crate::theme::*;
use crate::widgets::*;
use egui::{Align2, Color32, CornerRadius, Pos2, Rect, RichText, ScrollArea, Sense, Stroke, StrokeKind, Ui, Vec2};
use std::collections::HashMap;
use std::path::Path;
use wanga_material::{
    default_custom_wgsl, export_material_shader, find_material, safe_material_file_id,
    synthesize_material_from_prompt, MapChannel, MaterialFamily, MaterialOptical, MaterialParams,
    MaterialSpec, PreviewMesh, ShaderExportTarget, TonemapMode, MATERIALS,
};
use wanga_render::{MaterialRenderer, OrbitCamera};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MaterialViewMode {
    Relight3D,
    MapInspector,
    ShaderCode,
}

/// Snapshot of a Material Lab shader (catalog id, tuned PBR/optical params, optional custom WGSL).
#[derive(Clone)]
pub struct MaterialBinding {
    pub material_id: String,
    pub params: MaterialParams,
    pub custom_wgsl: Option<String>,
}

impl MaterialBinding {
    /// Optical payload to save on the emitter; `None` when every field is at catalog defaults.
    pub fn optical_override(&self) -> Option<MaterialOptical> {
        let base = MaterialParams::from_spec(self.params.spec()).optical();
        let cur = self.params.optical();
        (cur != base).then_some(cur)
    }
}

#[derive(Default)]
pub struct MaterialLabAction {
    pub status: Option<String>,
    /// Bind this material (and optional custom WGSL) onto the currently selected VFX emitter.
    pub bind_to_emitter: Option<MaterialBinding>,
    /// Propagate live parameter or custom-WGSL changes to the bound emitter (if still valid).
    pub live_sync: Option<MaterialBinding>,
}

/// Resolve a requested material id to a catalog entry. Unknown ids (for example a
/// hand-edited `.wfx.json` `renderer.material` value) fall back to the first catalog entry.
fn resolve_material_spec(id: &str) -> &'static MaterialSpec {
    find_material(id).unwrap_or(&MATERIALS[0])
}

pub struct MaterialLabState {
    /// Main canvas renderer (3D relight / map plate). Its view target is never resized for thumbnails.
    pub renderer: MaterialRenderer,
    /// Offscreen renderer for library thumbnails, map-strip thumbnails and PNG pack bakes, so
    /// offscreen renders never replace the canvas view texture or evict its bake targets.
    thumb_renderer: MaterialRenderer,
    pub params: MaterialParams,
    pub camera: OrbitCamera,
    pub tex_id: egui::TextureId,
    pub tex_size: (u32, u32),
    /// Renderer view generation that `tex_id` currently points to; a thumbnail render replaces the
    /// renderer's view textures, so the egui binding must follow the epoch and not only the size.
    tex_epoch: u64,
    pub viewport_px: (u32, u32),
    pub view_mode: MaterialViewMode,
    /// Emitter explicitly bound via BIND or loaded via OPENED IN MATERIAL LAB.
    pub bound_emitter: Option<String>,
    pub selected_channel: MapChannel,
    pub export_target: ShaderExportTarget,
    pub bake_size: u32,
    /// Editable WGSL source buffer (may be newer than `compiled_wgsl`).
    pub custom_wgsl: String,
    /// Source that was last accepted by the GPU compiler. Binding, export and live sync use
    /// only this source, never unverified edits from the text buffer.
    pub compiled_wgsl: Option<String>,
    pub compile_error: Option<String>,
    pub prompt: String,
    pub prompt_summary: String,
    pub family: MaterialFamily,
    pub search: String,
    pub photo_patch_path: String,
    pub animate: bool,
    pub time: f32,
    thumbs: HashMap<String, egui::TextureHandle>,
    map_thumbs: Vec<Option<egui::TextureHandle>>,
    /// A new refresh cycle is needed (material/param change).
    map_thumbs_dirty: bool,
    /// One map thumbnail is refreshed per frame; this flag marks a cycle in progress.
    map_thumbs_refresh: bool,
    map_thumb_cursor: usize,
    thumb_cursor: usize,
}

impl MaterialLabState {
    pub fn new(rs: &egui_wgpu::RenderState) -> Self {
        let spec = &MATERIALS[24]; // Default hero: Proximity Dispersion Crystal
        let params = MaterialParams::from_spec(spec);
        let custom_wgsl = default_custom_wgsl(spec);
        let mut camera = OrbitCamera::default();
        camera.yaw_deg = 24.0;
        camera.pitch_deg = 14.0;
        camera.distance = 3.70;
        camera.target = [0.0, 0.10, 0.0];
        let viewport_px = (640u32, 480u32);
        let mut renderer = MaterialRenderer::new(&rs.device);
        let thumb_renderer = MaterialRenderer::new(&rs.device);
        renderer.render_3d(&rs.device, &rs.queue, &params, &camera, 0.65, viewport_px.0, viewport_px.1, 512);
        let _ = rs.device.poll(wgpu::Maintain::Wait);
        let tex_size = renderer.target_size().unwrap_or(viewport_px);
        let tex_epoch = renderer.view_epoch();
        let tex_id = rs.renderer.write().register_native_texture(
            &rs.device,
            renderer.final_view().expect("material render target"),
            wgpu::FilterMode::Linear,
        );
        Self {
            renderer,
            thumb_renderer,
            params,
            camera,
            tex_id,
            tex_size,
            tex_epoch,
            viewport_px,
            view_mode: MaterialViewMode::Relight3D,
            bound_emitter: None,
            selected_channel: MapChannel::Albedo,
            export_target: ShaderExportTarget::Wgsl,
            bake_size: 1024,
            custom_wgsl,
            compiled_wgsl: None,
            compile_error: None,
            prompt: "Iridescent bismuth crystal with glowing violet Voronoi fracture veins".to_string(),
            prompt_summary: String::new(),
            family: MaterialFamily::All,
            search: String::new(),
            photo_patch_path: String::new(),
            animate: true,
            time: 0.65,
            thumbs: HashMap::new(),
            map_thumbs: (0..MapChannel::ALL.len()).map(|_| None).collect(),
            map_thumbs_dirty: true,
            map_thumbs_refresh: false,
            map_thumb_cursor: 0,
            thumb_cursor: 0,
        }
    }

    /// Active catalog spec for the edited material (falls back to the first entry).
    pub fn spec(&self) -> &'static MaterialSpec {
        resolve_material_spec(&self.params.material_id)
    }

    /// Active compiled custom WGSL source, or `None` when the catalog shader is active.
    pub fn custom_wgsl(&self) -> Option<&str> {
        if self.params.custom_wgsl_enabled {
            self.compiled_wgsl.as_deref()
        } else {
            None
        }
    }

    /// Compile custom WGSL into both renderers. `renderer` draws the main view; `thumb_renderer`
    /// bakes map thumbnails and PBR export packs, so it must own the same compiled pipeline
    /// or exported maps would silently fall back to the catalog shader.
    fn compile_custom_surfaces(&mut self, device: &wgpu::Device, code: &str) -> Result<(), String> {
        self.renderer.compile_custom_surface(device, code)?;
        if let Err(e) = self.thumb_renderer.compile_custom_surface(device, code) {
            self.renderer.clear_custom_surface();
            return Err(e);
        }
        Ok(())
    }

    fn clear_custom_surfaces(&mut self) {
        self.renderer.clear_custom_surface();
        self.thumb_renderer.clear_custom_surface();
    }

    /// True when the text buffer differs from the source that was last compiled.
    pub fn has_uncompiled_edits(&self) -> bool {
        self.params.custom_wgsl_enabled
            && self.compiled_wgsl.as_deref() != Some(self.custom_wgsl.as_str())
    }

    pub fn current_binding(&self) -> MaterialBinding {
        MaterialBinding {
            material_id: self.params.material_id.clone(),
            params: self.params.clone(),
            custom_wgsl: self.custom_wgsl().map(str::to_string),
        }
    }

    /// Manually choose a catalog material. Clears the emitter binding so later slider or
    /// compile edits cannot overwrite the previously bound emitter until BIND is pressed.
    pub fn select_material(&mut self, id: &str) {
        let spec = resolve_material_spec(id);
        self.params = MaterialParams::from_spec(spec);
        // Store the resolved catalog id, never the raw request string: `material_id` is used
        // as the export folder name, and a loaded .wfx.json may carry an arbitrary value.
        self.params.material_id = spec.id.to_string();
        self.custom_wgsl = default_custom_wgsl(spec);
        self.compiled_wgsl = None;
        self.params.custom_wgsl_enabled = false;
        self.compile_error = None;
        self.clear_custom_surfaces();
        self.bound_emitter = None;
        self.map_thumbs_dirty = true;
    }

    /// Load a material bound to a VFX emitter: catalog shader, saved optical settings, and
    /// saved custom WGSL (compiled live when present). Pass `emitter_id = None` to unbind.
    pub fn load_from_emitter(
        &mut self,
        device: &wgpu::Device,
        emitter_id: Option<&str>,
        id: &str,
        custom_wgsl: Option<&str>,
        optical: Option<&MaterialOptical>,
    ) {
        self.select_material(id);
        self.bound_emitter = emitter_id.map(str::to_string);
        if let Some(o) = optical {
            self.params.apply_optical(o);
            self.map_thumbs_dirty = true;
        }
        if let Some(code) = custom_wgsl {
            self.custom_wgsl = code.to_string();
            match self.compile_custom_surfaces(device, code) {
                Ok(()) => {
                    self.params.custom_wgsl_enabled = true;
                    self.compiled_wgsl = Some(code.to_string());
                    self.compile_error = None;
                }
                Err(e) => {
                    self.params.custom_wgsl_enabled = false;
                    self.compiled_wgsl = None;
                    self.clear_custom_surfaces();
                    self.compile_error = Some(e.to_string());
                }
            }
            self.map_thumbs_dirty = true;
        }
    }

    pub fn apply_prompt(&mut self, device: &wgpu::Device, prompt: &str) -> String {
        let synth = synthesize_material_from_prompt(prompt);
        self.params = synth.params;
        self.custom_wgsl = synth.wgsl.clone();
        self.bound_emitter = None;
        self.prompt_summary = synth.summary.clone();
        self.map_thumbs_dirty = true;
        let code = self.custom_wgsl.clone();
        match self.compile_custom_surfaces(device, &code) {
            Ok(()) => {
                self.compile_error = None;
                self.params.custom_wgsl_enabled = true;
                self.compiled_wgsl = Some(code);
                synth.summary
            }
            Err(e) => {
                self.compile_error = Some(e.to_string());
                self.params.custom_wgsl_enabled = false;
                self.compiled_wgsl = None;
                self.clear_custom_surfaces();
                format!("SHADER COMPILE ERROR: {e}")
            }
        }
    }

    /// Render the active material view + pump at most one lazy library thumbnail per frame.
    pub fn tick_and_render(&mut self, ctx: &egui::Context, rs: &egui_wgpu::RenderState, dt: f32) {
        if self.animate {
            self.time = (self.time + dt * self.params.anim_speed.max(0.25)) % 120.0;
        }

        // Pump 1 gallery shader-ball thumbnail per frame until all 36 are cached.
        if self.thumbs.len() < MATERIALS.len() {
            let mut tries = 0;
            while tries < MATERIALS.len() {
                let idx = self.thumb_cursor % MATERIALS.len();
                self.thumb_cursor = (self.thumb_cursor + 1) % MATERIALS.len();
                tries += 1;
                let spec = &MATERIALS[idx];
                if !self.thumbs.contains_key(spec.id) {
                    let p = MaterialParams::from_spec(spec);
                    let mut cam = OrbitCamera::default();
                    cam.yaw_deg = 24.0;
                    cam.pitch_deg = 14.0;
                    cam.distance = 3.25;
                    self.thumb_renderer.render_3d(&rs.device, &rs.queue, &p, &cam, 0.65, 128, 128, 256);
                    if let Ok(rgba) = self.thumb_renderer.readback_rgba(&rs.device, &rs.queue) {
                        let img = egui::ColorImage::from_rgba_unmultiplied([128, 128], &rgba);
                        let handle = ctx.load_texture(format!("mat_thumb_{}", spec.id), img, egui::TextureOptions::LINEAR);
                        self.thumbs.insert(spec.id.to_string(), handle);
                    }
                    break;
                }
            }
        } else {
            // Refresh the live PBR map strip thumbnails one channel per frame (64x64 each) so a
            // material pick or slider drag never blocks the UI thread on ten GPU readbacks.
            if self.map_thumbs_dirty && !self.map_thumbs_refresh {
                self.map_thumbs_dirty = false;
                self.map_thumbs_refresh = true;
                self.map_thumb_cursor = 0;
            }
            if self.map_thumbs_refresh {
                let i = self.map_thumb_cursor.min(MapChannel::ALL.len() - 1);
                let ch = MapChannel::ALL[i];
                self.thumb_renderer.render_map_plate(&rs.device, &rs.queue, &self.params, ch, self.time, 64, 64, 256);
                if let Ok(rgba) = self.thumb_renderer.readback_rgba(&rs.device, &rs.queue) {
                    let img = egui::ColorImage::from_rgba_unmultiplied([64, 64], &rgba);
                    let handle = ctx.load_texture(format!("mat_map_{i}"), img, egui::TextureOptions::LINEAR);
                    self.map_thumbs[i] = Some(handle);
                }
                self.map_thumb_cursor += 1;
                if self.map_thumb_cursor >= MapChannel::ALL.len() {
                    self.map_thumbs_refresh = false;
                }
            }
        }

        // Render the live main viewport texture (3D relight or flat PBR map plate).
        let (w, h) = (self.viewport_px.0.max(64), self.viewport_px.1.max(64));
        match self.view_mode {
            MaterialViewMode::Relight3D | MaterialViewMode::ShaderCode => {
                self.renderer.render_3d(&rs.device, &rs.queue, &self.params, &self.camera, self.time, w, h, 512);
            }
            MaterialViewMode::MapInspector => {
                self.renderer.render_map_plate(&rs.device, &rs.queue, &self.params, self.selected_channel, self.time, w, h, 512);
            }
        }
        if let Some(sz) = self.renderer.target_size() {
            let epoch = self.renderer.view_epoch();
            if sz != self.tex_size || epoch != self.tex_epoch {
                if let Some(view) = self.renderer.final_view() {
                    rs.renderer.write().update_egui_texture_from_wgpu_texture(&rs.device, view, wgpu::FilterMode::Linear, self.tex_id);
                    self.tex_size = sz;
                    self.tex_epoch = epoch;
                }
            }
        }
    }

    pub fn has_pending_thumbs(&self) -> bool {
        self.thumbs.len() < MATERIALS.len() || self.map_thumbs_dirty || self.map_thumbs_refresh
    }

    // -----------------------------------------------------------------------
    // Left tab: 36-Material Gallery
    // -----------------------------------------------------------------------

    pub fn show_library(&mut self, ui: &mut Ui) -> MaterialLabAction {
        let mut act = MaterialLabAction::default();
        egui::Frame::NONE.inner_margin(egui::Margin::symmetric(8, 6)).show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.add(
                    egui::TextEdit::singleline(&mut self.search)
                        .hint_text("Search 36 shaders...")
                        .desired_width(ui.available_width().max(80.0)),
                );
            });
            ui.add_space(4.0);
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing = Vec2::new(3.0, 3.0);
                for fam in MaterialFamily::FILTERS {
                    if tool_button(ui, fam.label(), self.family == fam, "") {
                        self.family = fam;
                    }
                }
            });
            ui.add_space(5.0);

            let q = self.search.trim().to_ascii_lowercase();
            let filtered: Vec<usize> = MATERIALS
                .iter()
                .enumerate()
                .filter(|(_, m)| {
                    (self.family == MaterialFamily::All || m.family == self.family)
                        && (q.is_empty()
                            || m.name.to_ascii_lowercase().contains(&q)
                            || m.note.to_ascii_lowercase().contains(&q)
                            || m.family.label().to_ascii_lowercase().contains(&q))
                })
                .map(|(i, _)| i)
                .collect();

            micro_label(ui, &format!("CATALOG // {} / {} SHADERS", filtered.len(), MATERIALS.len()), MUTED);
            ui.add_space(4.0);

            ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
                let cols = if ui.available_width() > 360.0 { 3 } else { 2 };
                let gap = 6.0;
                let card_w = ((ui.available_width() - gap * (cols as f32 - 1.0)) / cols as f32).max(90.0);
                let thumb_h = (card_w * 0.82).clamp(72.0, 124.0);
                for row in filtered.chunks(cols) {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = gap;
                        for &idx in row {
                            let spec = &MATERIALS[idx];
                            let selected = self.params.material_id == spec.id && !self.params.custom_wgsl_enabled;
                            let rgb = spec.family.accent_rgb();
                            let accent = Color32::from_rgb(rgb[0], rgb[1], rgb[2]);
                            let (rect, resp) = ui.allocate_exact_size(Vec2::new(card_w, thumb_h + 32.0), Sense::click());
                            let p = ui.painter_at(rect);
                            p.rect_filled(rect, CornerRadius::same(4), if selected { Color32::from_rgb(0x1F, 0x2C, 0x3D) } else { BG_SURFACE });
                            p.rect_stroke(rect, CornerRadius::same(4), Stroke::new(if selected { 1.4 } else { 1.0 }, if selected { FOCUS } else if resp.hovered() { accent } else { BORDER }), StrokeKind::Inside);

                            let img_r = Rect::from_min_size(rect.left_top() + Vec2::new(2.0, 2.0), Vec2::new(card_w - 4.0, thumb_h - 2.0));
                            if let Some(h) = self.thumbs.get(spec.id) {
                                p.image(h.id(), img_r, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
                            } else {
                                p.rect_filled(img_r, CornerRadius::same(3), BG_CANVAS);
                                p.text(img_r.center(), Align2::CENTER_CENTER, "...", font_mono(10.0), MUTED);
                            }
                            // Family bar + title
                            p.rect_filled(Rect::from_min_size(Pos2::new(rect.left() + 4.0, img_r.bottom() + 5.0), Vec2::new(3.0, 20.0)), CornerRadius::same(1), accent);
                            let clip = Rect::from_min_max(Pos2::new(rect.left() + 10.0, img_r.bottom() + 2.0), Pos2::new(rect.right() - 4.0, rect.bottom() - 2.0));
                            p.with_clip_rect(clip).text(Pos2::new(rect.left() + 10.0, img_r.bottom() + 10.0), Align2::LEFT_CENTER, spec.name, font_ui(10.0), if selected { TEXT } else { TEXT2 });
                            p.with_clip_rect(clip).text(Pos2::new(rect.left() + 10.0, img_r.bottom() + 22.0), Align2::LEFT_CENTER, spec.family.label(), font_mono(8.0), accent);

                            if resp.clicked() {
                                self.select_material(spec.id);
                                act.status = Some(format!("MATERIAL -> {} ({})", spec.name.to_uppercase(), spec.family.label()));
                            }
                            if resp.double_clicked() {
                                self.select_material(spec.id);
                                act.bind_to_emitter = Some(self.current_binding());
                            }
                        }
                    });
                    ui.add_space(gap);
                }
            });
        });
        act
    }

    // -----------------------------------------------------------------------
    // Center tab: Live 3D Relight Viewport / PBR Map Plate / WGSL Shader Editor
    // -----------------------------------------------------------------------

    pub fn show_viewport(&mut self, ui: &mut Ui, rs: &egui_wgpu::RenderState) -> MaterialLabAction {
        let mut act = MaterialLabAction::default();

        // Single-row toolbar matching 01/ VIEWPORT style
        egui::Frame::NONE.fill(BG_PANEL).inner_margin(egui::Margin::symmetric(8, 4)).show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 4.0;
                if tool_button(ui, "3D RELIGHT", self.view_mode == MaterialViewMode::Relight3D, "Interactive 3D PBR & optical material relighting") {
                    self.view_mode = MaterialViewMode::Relight3D;
                }
                if tool_button(ui, "PBR MAP PLATE", self.view_mode == MaterialViewMode::MapInspector, "Inspect flat 2D seamless PBR maps") {
                    self.view_mode = MaterialViewMode::MapInspector;
                }
                if tool_button(ui, "SHADER CODE", self.view_mode == MaterialViewMode::ShaderCode, "Edit live WGSL surface shader & export to engines") {
                    self.view_mode = MaterialViewMode::ShaderCode;
                }
                ui.separator();
                egui::ComboBox::from_id_salt("mat_mesh_sel")
                    .selected_text(RichText::new(self.params.mesh.label()).font(font_mono(9.0)).color(TEXT2))
                    .width(106.0)
                    .show_ui(ui, |ui| {
                        for mesh in PreviewMesh::ALL {
                            ui.selectable_value(&mut self.params.mesh, mesh, mesh.label());
                        }
                    });
                egui::ComboBox::from_id_salt("mat_tm_sel")
                    .selected_text(RichText::new(self.params.tonemap.label()).font(font_mono(9.0)).color(TEXT2))
                    .width(86.0)
                    .show_ui(ui, |ui| {
                        for tm in TonemapMode::ALL {
                            ui.selectable_value(&mut self.params.tonemap, tm, tm.label());
                        }
                    });
                if tool_button(ui, if self.animate { "ANIM ON" } else { "ANIM OFF" }, self.animate, "Animate procedural time") {
                    self.animate = !self.animate;
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if primary_button(ui, "BIND TO VFX EMITTER", true, "Apply this material to the selected 3D mesh VFX emitter") {
                        act.bind_to_emitter = Some(self.current_binding());
                    }
                });
            });
        });

        let map_count = MapChannel::ALL.len();
        let strip_cols = if ui.available_width() < 620.0 { 5 } else { map_count };
        let strip_rows = map_count.div_ceil(strip_cols);
        let strip_h = 84.0 + strip_rows.saturating_sub(1) as f32 * 73.0;
        let main_h = (ui.available_height() - strip_h - 6.0).max(140.0);

        if self.view_mode == MaterialViewMode::ShaderCode {
            let (main_rect, _) = ui.allocate_exact_size(Vec2::new(ui.available_width().max(240.0), main_h), Sense::hover());
            let inner = main_rect.shrink2(Vec2::new(10.0, 6.0));
            ui.scope_builder(egui::UiBuilder::new().max_rect(inner).layout(egui::Layout::top_down(egui::Align::LEFT)), |ui| {
                ui.set_clip_rect(inner);
                ui.horizontal_wrapped(|ui| {
                    if ui
                        .add(
                            egui::Button::new(RichText::new("COMPILE LIVE WGSL").font(font_mono(9.5)).color(Color32::from_rgb(0xDC, 0xEE, 0xFF)))
                                .fill(Color32::from_rgb(0x18, 0x45, 0x36))
                                .stroke(Stroke::new(1.0, GREEN))
                                .corner_radius(CornerRadius::same(4)),
                        )
                        .clicked()
                    {
                        let code = self.custom_wgsl.clone();
                        match self.compile_custom_surfaces(&rs.device, &code) {
                            Ok(()) => {
                                self.params.custom_wgsl_enabled = true;
                                self.compiled_wgsl = Some(code);
                                self.compile_error = None;
                                self.map_thumbs_dirty = true;
                                act.live_sync = Some(self.current_binding());
                                act.status = Some("CUSTOM WGSL COMPILED & ACTIVE".into());
                            }
                            Err(e) => {
                                self.compile_error = Some(e.to_string());
                                self.params.custom_wgsl_enabled = false;
                                self.compiled_wgsl = None;
                                self.clear_custom_surfaces();
                                self.map_thumbs_dirty = true;
                                act.live_sync = Some(self.current_binding());
                                act.status = Some(format!("WGSL ERROR: {e}"));
                            }
                        }
                    }
                    if tool_button(ui, "USE BUILT-IN", !self.params.custom_wgsl_enabled, "Switch back to catalog shader") {
                        self.params.custom_wgsl_enabled = false;
                        self.compiled_wgsl = None;
                        self.compile_error = None;
                        self.clear_custom_surfaces();
                        self.map_thumbs_dirty = true;
                        act.live_sync = Some(self.current_binding());
                    }
                    if tool_button(ui, "RESET HOOK", false, "Reset WGSL buffer from active catalog shader") {
                        self.custom_wgsl = default_custom_wgsl(self.spec());
                        self.compile_error = None;
                    }
                    if let Some(err) = &self.compile_error {
                        pill(ui, &format!("ERR: {}", err.chars().take(42).collect::<String>()), RED, Color32::from_rgb(0x38, 0x16, 0x1E));
                    } else if self.has_uncompiled_edits() {
                        pill(ui, "UNCOMPILED EDITS", AMBER, Color32::from_rgb(0x33, 0x26, 0x12));
                    } else if self.params.custom_wgsl_enabled {
                        pill(ui, "CUSTOM WGSL LIVE", GREEN, Color32::from_rgb(0x12, 0x2C, 0x26));
                    } else {
                        pill(ui, "CATALOG SHADER", CYAN, BG_SURFACE);
                    }
                });
                ui.add_space(6.0);
                let col_gap = 12.0;
                let half_w = ((ui.available_width() - col_gap) * 0.5).max(160.0);
                let body_top = ui.cursor().top();
                let header_h = 24.0;
                let editor_h = (inner.bottom() - body_top - header_h - 4.0).max(100.0);
                let left_rect = Rect::from_min_size(Pos2::new(inner.left(), body_top), Vec2::new(half_w, header_h + editor_h + 4.0));
                let right_rect = Rect::from_min_size(Pos2::new(left_rect.right() + col_gap, body_top), Vec2::new(half_w, header_h + editor_h + 4.0));
                let div_x = left_rect.right() + col_gap * 0.5;
                ui.painter().line_segment([Pos2::new(div_x, body_top), Pos2::new(div_x, inner.bottom())], Stroke::new(1.0, BORDER));

                // Left: editable WGSL user_surface(p, t)
                ui.scope_builder(egui::UiBuilder::new().max_rect(left_rect).layout(egui::Layout::top_down(egui::Align::LEFT)), |ui| {
                    ui.set_clip_rect(left_rect);
                    ui.allocate_ui_with_layout(Vec2::new(half_w, header_h), egui::Layout::left_to_right(egui::Align::Center), |ui| {
                        micro_label(ui, "LIVE WGSL // fn user_surface(p, t) -> Surface", TEXT2);
                    });
                    ui.add_space(2.0);
                    ScrollArea::both()
                        .id_salt("wgsl_edit_scroll")
                        .auto_shrink([false, false])
                        .max_width(half_w)
                        .max_height(editor_h)
                        .show(ui, |ui| {
                            ui.add(
                                egui::TextEdit::multiline(&mut self.custom_wgsl)
                                    .code_editor()
                                    .desired_width(half_w - 14.0)
                                    .min_size(Vec2::new(half_w - 14.0, editor_h))
                                    .font(font_mono(10.5)),
                            );
                        });
                });

                // Right: generated engine shader dialect preview
                ui.scope_builder(egui::UiBuilder::new().max_rect(right_rect).layout(egui::Layout::top_down(egui::Align::LEFT)), |ui| {
                    ui.set_clip_rect(right_rect);
                    ui.allocate_ui_with_layout(Vec2::new(half_w, header_h), egui::Layout::left_to_right(egui::Align::Center), |ui| {
                        micro_label(ui, "DIALECT", MUTED);
                        let combo_w = (half_w - 122.0).clamp(96.0, 196.0);
                        egui::ComboBox::from_id_salt("mat_export_dialect")
                            .selected_text(RichText::new(self.export_target.label()).font(font_mono(9.5)).color(TEXT))
                            .width(combo_w)
                            .show_ui(ui, |ui| {
                                for t in ShaderExportTarget::ALL {
                                    ui.selectable_value(&mut self.export_target, t, t.label());
                                }
                            });
                        if tool_button(ui, "COPY", false, "Copy exported shader code to clipboard") {
                            let spec = self.spec();
                            let code = export_material_shader(spec, &self.params, self.custom_wgsl(), self.export_target);
                            ui.ctx().copy_text(code);
                            act.status = Some(format!("COPIED {} SHADER TO CLIPBOARD", self.export_target.label().to_uppercase()));
                        }
                    });
                    ui.add_space(2.0);
                    let spec = self.spec();
                    let mut preview = export_material_shader(spec, &self.params, self.custom_wgsl(), self.export_target);
                    ScrollArea::both()
                        .id_salt("wgsl_export_scroll")
                        .auto_shrink([false, false])
                        .max_width(half_w)
                        .max_height(editor_h)
                        .show(ui, |ui| {
                            ui.add(
                                egui::TextEdit::multiline(&mut preview)
                                    .code_editor()
                                    .interactive(false)
                                    .desired_width(half_w - 14.0)
                                    .min_size(Vec2::new(half_w - 14.0, editor_h))
                                    .font(font_mono(10.0)),
                            );
                        });
                });
            });
        } else {
            // Live GPU 3D Relight / PBR Map Plate canvas
            let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width().max(64.0), main_h), Sense::click_and_drag());
            let ppp = ui.ctx().pixels_per_point();
            let want_w = ((rect.width() * ppp).round() as u32).clamp(64, 2048) & !1;
            let want_h = ((rect.height() * ppp).round() as u32).clamp(64, 1600) & !1;
            if (want_w as i64 - self.viewport_px.0 as i64).abs() > 2 || (want_h as i64 - self.viewport_px.1 as i64).abs() > 2 {
                self.viewport_px = (want_w, want_h);
                ui.ctx().request_repaint();
            }
            if self.view_mode == MaterialViewMode::Relight3D {
                if resp.dragged_by(egui::PointerButton::Primary) {
                    let d = resp.drag_delta();
                    self.camera.orbit(d.x * 0.4, d.y * 0.35);
                } else if resp.dragged_by(egui::PointerButton::Secondary) {
                    let d = resp.drag_delta();
                    self.params.light_azimuth_deg = (self.params.light_azimuth_deg + d.x * 0.5) % 360.0;
                    self.params.light_elevation_deg = (self.params.light_elevation_deg - d.y * 0.35).clamp(5.0, 82.0);
                }
                if resp.hovered() {
                    let scroll = ui.input(|i| i.smooth_scroll_delta.y);
                    if scroll.abs() > 0.01 {
                        self.camera.zoom(scroll * 0.5);
                        self.camera.distance = self.camera.distance.clamp(1.6, 6.5);
                    }
                }
                if resp.double_clicked() {
                    self.camera.yaw_deg = 24.0;
                    self.camera.pitch_deg = 14.0;
                    self.camera.distance = 3.70;
                    self.camera.target = [0.0, 0.10, 0.0];
                }
            }

            let p = ui.painter_at(rect);
            p.rect_filled(rect, CornerRadius::ZERO, BG_CANVAS);
            p.image(self.tex_id, rect, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);

            // Clean minimal HUD overlay
            let spec = self.spec();
            let hud_title = if self.params.custom_wgsl_enabled {
                format!("CUSTOM WGSL // {} · {}", self.params.mesh.label().to_uppercase(), self.params.tonemap.label().to_uppercase())
            } else {
                format!("{} // {} · {}", spec.name.to_uppercase(), spec.family.label(), self.params.tonemap.label().to_uppercase())
            };
            let badge_r = Rect::from_min_size(rect.left_top() + Vec2::new(10.0, 10.0), Vec2::new((hud_title.len() as f32 * 6.0 + 18.0).min(rect.width() - 20.0), 20.0));
            p.rect_filled(badge_r, CornerRadius::same(3), Color32::from_rgba_unmultiplied(0x10, 0x12, 0x18, 195));
            p.rect_stroke(badge_r, CornerRadius::same(3), Stroke::new(1.0, BORDER), StrokeKind::Inside);
            p.text(badge_r.left_center() + Vec2::new(8.0, 0.0), Align2::LEFT_CENTER, hud_title, font_mono(9.0), TEXT);

            if self.view_mode == MaterialViewMode::Relight3D {
                p.text(
                    Pos2::new(rect.left() + 12.0, rect.bottom() - 12.0),
                    Align2::LEFT_CENTER,
                    "LMB: ORBIT · RMB: RELIGHT KEY · SCROLL: ZOOM · DBL-CLICK: RESET",
                    font_mono(8.5),
                    Color32::from_rgba_unmultiplied(0x94, 0x9E, 0xAE, 150),
                );
            } else {
                let plate_label = format!("SEAMLESS PBR MAP PLATE // {}", self.selected_channel.label().to_uppercase());
                let plate_w = (plate_label.len() as f32 * 5.7 + 18.0).min(rect.width() - 20.0);
                let plate_r = Rect::from_min_size(Pos2::new(rect.left() + 10.0, rect.bottom() - 28.0), Vec2::new(plate_w, 19.0));
                p.rect_filled(plate_r, CornerRadius::same(3), Color32::from_rgba_unmultiplied(0x10, 0x12, 0x18, 210));
                p.rect_stroke(plate_r, CornerRadius::same(3), Stroke::new(1.0, BORDER), StrokeKind::Inside);
                p.text(plate_r.left_center() + Vec2::new(8.0, 0.0), Align2::LEFT_CENTER, plate_label, font_mono(8.5), CYAN);
            }
        }

        // Bottom PBR Map Strip (wraps to two rows on narrow docks)
        egui::Frame::NONE.fill(BG_SHELL).inner_margin(egui::Margin::symmetric(8, 5)).show(ui, |ui| {
            let gap = 4.0;
            let w = ((ui.available_width() - gap * (strip_cols as f32 - 1.0)) / strip_cols as f32).clamp(44.0, 128.0);
            let h = 68.0;
            for (row_idx, row) in MapChannel::ALL.chunks(strip_cols).enumerate() {
                if row_idx > 0 {
                    ui.add_space(5.0);
                }
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = gap;
                    for (col, ch) in row.iter().enumerate() {
                        let i = row_idx * strip_cols + col;
                        let active = self.view_mode == MaterialViewMode::MapInspector && self.selected_channel == *ch;
                        let (r, resp) = ui.allocate_exact_size(Vec2::new(w, h), Sense::click());
                        let p = ui.painter_at(r);
                        p.rect_filled(r, CornerRadius::same(4), BG_PANEL);
                        p.rect_stroke(r, CornerRadius::same(4), Stroke::new(if active { 1.5 } else { 1.0 }, if active { CYAN } else if resp.hovered() { FOCUS } else { BORDER }), StrokeKind::Inside);
                        let img_r = Rect::from_min_size(r.left_top() + Vec2::new(2.0, 2.0), Vec2::new(w - 4.0, h - 18.0));
                        if let Some(handle) = &self.map_thumbs[i] {
                            p.image(handle.id(), img_r, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
                        } else {
                            p.rect_filled(img_r, CornerRadius::same(2), BG_CANVAS);
                        }
                        let label = ch.label().to_uppercase();
                        let fs = (w / (label.chars().count().max(1) as f32 * 0.66)).clamp(5.5, 8.0);
                        p.text(Pos2::new(r.center().x, r.bottom() - 8.0), Align2::CENTER_CENTER, &label, font_mono(fs), if active { CYAN } else { TEXT2 });
                        if resp.clicked() {
                            if active {
                                self.view_mode = MaterialViewMode::Relight3D;
                            } else {
                                self.selected_channel = *ch;
                                self.view_mode = MaterialViewMode::MapInspector;
                            }
                        }
                    }
                });
            }
        });

        act
    }

    // -----------------------------------------------------------------------
    // Right tab: Prompt-to-Material + Optical/PBR/Lighting Controls & Export
    // -----------------------------------------------------------------------

    pub fn show_inspector(&mut self, ui: &mut Ui, rs: &egui_wgpu::RenderState) -> MaterialLabAction {
        let mut act = MaterialLabAction::default();
        let spec = self.spec();
        panel_header(ui, &format!("MATERIAL_PROPERTIES // {}", spec.name.to_uppercase()), Some(spec.family.label()));

        egui::Frame::NONE.inner_margin(egui::Margin::symmetric(10, 6)).show(ui, |ui| {
            ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
                // ---- 00 // PROMPT TO SHADER / MATERIAL ----
                collapsible_section(ui, "mat_prompt", "PROMPT TO SHADER / MATERIAL", true, |ui| {
                    let edit = ui.add(
                        egui::TextEdit::multiline(&mut self.prompt)
                            .desired_rows(2)
                            .desired_width(f32::INFINITY)
                            .hint_text("Describe any shader/material (e.g. iridescent bismuth crystal with violet cracks, wet volcanic lava contours, underwater RGB caustics)...")
                            .font(font_ui(11.0)),
                    );
                    let enter = edit.has_focus() && ui.input(|i| i.modifiers.command && i.key_pressed(egui::Key::Enter));
                    ui.horizontal(|ui| {
                        if primary_button(ui, "SYNTHESIZE SHADER", !self.prompt.trim().is_empty(), "")
                            || (enter && !self.prompt.trim().is_empty())
                        {
                            let prompt_copy = self.prompt.clone();
                            let msg = self.apply_prompt(&rs.device, &prompt_copy);
                            if self.compile_error.is_none() {
                                act.live_sync = Some(self.current_binding());
                            }
                            act.status = Some(msg);
                        }
                        if tool_button(ui, "VIEW CODE", self.view_mode == MaterialViewMode::ShaderCode, "Inspect or edit the synthesized WGSL") {
                            self.view_mode = MaterialViewMode::ShaderCode;
                        }
                    });
                    if !self.prompt_summary.is_empty() {
                        micro_label(ui, &self.prompt_summary, GREEN);
                    }
                });

                // ---- 01 // SURFACE & PHOTO PATCH ----
                let mut bake_dirty = false;
                collapsible_section(ui, "mat_surface", "01 // SURFACE & PHOTO PATCH", true, |ui| {
                    bake_dirty |= slider_row(ui, "UV Scale", &mut self.params.uv_scale, 0.25..=6.0, "×", 2);
                    bake_dirty |= slider_row(ui, "Relief Depth", &mut self.params.relief, 0.0..=2.5, "×", 2);
                    bake_dirty |= slider_row(ui, "Roughness Mult", &mut self.params.roughness_mult, 0.1..=2.2, "×", 2);
                    bake_dirty |= slider_row(ui, "Metallic Bias", &mut self.params.metallic_bias, -1.0..=1.0, "", 2);
                    ui.add_space(4.0);
                    micro_label(ui, "PHOTO PATCH (CALDERA FREQ-SEP RELIGHT)", MUTED);
                    ui.horizontal(|ui| {
                        ui.add(egui::TextEdit::singleline(&mut self.photo_patch_path).hint_text("path/to/photo.png").desired_width((ui.available_width() - 72.0).max(80.0)).font(font_mono(9.5)));
                        if tool_button(ui, "LOAD", false, "Load PNG photo patch into frequency-separation relighting") {
                            let p = Path::new(self.photo_patch_path.trim());
                            match image::open(p) {
                                Ok(img) => {
                                    let rgba = img.to_rgba8();
                                    let (w, h) = rgba.dimensions();
                                    self.renderer.set_photo_patch(&rs.device, &rs.queue, w, h, rgba.as_raw());
                                    self.params.photo_patch_blend = 0.85;
                                    bake_dirty = true;
                                    act.status = Some(format!("PHOTO PATCH LOADED ({w}x{h})"));
                                }
                                Err(e) => act.status = Some(format!("PATCH LOAD FAILED: {e}")),
                            }
                        }
                        if self.params.photo_patch_blend > 0.01 && tool_button(ui, "CLR", false, "Disable photo patch") {
                            self.params.photo_patch_blend = 0.0;
                            bake_dirty = true;
                        }
                    });
                });

                // ---- 02 // OPTICAL & SUBSURFACE ----
                let mut optical_dirty = false;
                collapsible_section(ui, "mat_optical", "02 // OPTICAL & SUBSURFACE", true, |ui| {
                    optical_dirty |= slider_row(ui, "Clearcoat", &mut self.params.clearcoat, 0.0..=1.0, "", 2);
                    optical_dirty |= slider_row(ui, "Coat Rough", &mut self.params.clearcoat_rough, 0.03..=0.6, "", 2);
                    optical_dirty |= slider_row(ui, "Sheen", &mut self.params.sheen, 0.0..=1.0, "", 2);
                    optical_dirty |= slider_row(ui, "Iridescence", &mut self.params.iridescence, 0.0..=1.0, "", 2);
                    optical_dirty |= slider_row(ui, "Film Thick", &mut self.params.film_thickness_nm, 180.0..=980.0, " nm", 0);
                    // IoR and Transmission feed the IoR Specular and Alpha maps, so refresh thumbnails too.
                    let trans_changed = slider_row(ui, "Transmission", &mut self.params.transmission, 0.0..=1.0, "", 2);
                    optical_dirty |= trans_changed;
                    bake_dirty |= trans_changed;
                    let ior_changed = slider_row(ui, "IOR", &mut self.params.ior, 1.1..=2.6, "", 3);
                    optical_dirty |= ior_changed;
                    bake_dirty |= ior_changed;
                    optical_dirty |= slider_row(ui, "Dispersion", &mut self.params.dispersion, 0.0..=1.8, "", 2);
                    optical_dirty |= slider_row(ui, "Subsurface", &mut self.params.sss, 0.0..=1.0, "", 2);
                    let em_changed = slider_row(ui, "Emissive Gain", &mut self.params.emissive_gain, 0.0..=6.0, " EV", 2);
                    bake_dirty |= em_changed;
                    optical_dirty |= em_changed;
                });

                // ---- 03 // STUDIO LIGHTING ----
                collapsible_section(ui, "mat_light", "03 // STUDIO LIGHTING", false, |ui| {
                    slider_row(ui, "Key Azimuth", &mut self.params.light_azimuth_deg, -180.0..=180.0, "°", 0);
                    slider_row(ui, "Key Elevation", &mut self.params.light_elevation_deg, 5.0..=82.0, "°", 0);
                    slider_row(ui, "Env Intensity", &mut self.params.env_intensity, 0.2..=2.5, "×", 2);
                    slider_row(ui, "Exposure", &mut self.params.exposure, 0.4..=2.4, " EV", 2);
                });

                // ---- 04 // BAKE & ENGINE EXPORT ----
                collapsible_section(ui, "mat_export", "04 // BAKE PBR MAPS & EXPORT", true, |ui| {
                    ui.horizontal(|ui| {
                        micro_label(ui, "BAKE RES", MUTED);
                        for sz in [512u32, 1024, 2048] {
                            if tool_button(ui, &format!("{sz}"), self.bake_size == sz, "") {
                                self.bake_size = sz;
                            }
                        }
                    });
                    ui.add_space(4.0);
                    ui.horizontal_wrapped(|ui| {
                        if primary_button(ui, "BAKE PBR PNG PACK", true, "Bake Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, Emissive, Curvature maps to exports/materials/") {
                            let out_dir = Path::new("exports").join("materials").join(safe_material_file_id(&self.params.material_id));
                            match self.thumb_renderer.export_pbr_pack(&rs.device, &rs.queue, &self.params, &out_dir, self.bake_size, self.time) {
                                Ok(files) => act.status = Some(format!("BAKED {} PBR MAPS ({}px) -> {}", files.len(), self.bake_size, out_dir.display())),
                                Err(e) => act.status = Some(format!("BAKE FAILED: {e}")),
                            }
                        }
                        if tool_button(ui, "EXPORT SHADER + MAPS", false, "Write selected dialect shader and all accompanying PBR maps to exports/materials/") {
                            let out_dir = Path::new("exports").join("materials").join(safe_material_file_id(&self.params.material_id));
                            let _ = std::fs::create_dir_all(&out_dir);
                            let code = export_material_shader(spec, &self.params, self.custom_wgsl(), self.export_target);
                            let fname = format!("{}.{}", spec.id, self.export_target.extension());
                            match std::fs::write(out_dir.join(&fname), code) {
                                Ok(()) => match self.thumb_renderer.export_pbr_pack(&rs.device, &rs.queue, &self.params, &out_dir, self.bake_size, self.time) {
                                    Ok(files) => act.status = Some(format!("EXPORTED {fname} + {} PBR MAPS -> {}", files.len(), out_dir.display())),
                                    Err(e) => act.status = Some(format!("{fname} WRITTEN, MAP BAKE FAILED: {e}")),
                                },
                                Err(e) => act.status = Some(format!("SHADER EXPORT FAILED: {e}")),
                            }
                        }
                    });
                    ui.add_space(4.0);
                    micro_label(ui, &format!("SOURCE // {}", spec.source_credit), MUTED);
                });

                if bake_dirty {
                    self.map_thumbs_dirty = true;
                }
                if bake_dirty || optical_dirty {
                    act.live_sync = Some(self.current_binding());
                }
            });
        });

        act
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_material_ids_resolve_to_catalog_entries_and_safe_export_names() {
        assert_eq!(resolve_material_spec("marble").id, "marble");
        assert_eq!(resolve_material_spec("../../evil").id, MATERIALS[0].id);
        assert_eq!(resolve_material_spec("/etc/passwd").id, MATERIALS[0].id);
        assert_eq!(resolve_material_spec("").id, MATERIALS[0].id);
        // Export folder names use the shared sanitizer, never the raw renderer.material value.
        assert_eq!(safe_material_file_id("../../evil"), "______evil");
        assert_eq!(safe_material_file_id("marble"), "marble");
    }
}
