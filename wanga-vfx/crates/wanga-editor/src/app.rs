//! `StudioApp`: GPU-backed editor state, top chrome, docked workspaces and 3D viewport.

use crate::graph::{add_emitter_to_doc, show_graph, GraphState};
use crate::library::{
    apply_custom_part, apply_palette, apply_part, synthesize_effect_from_prompt, ComposeMode,
    ComposeOpts, CustomPart, CustomParts, PartCategory, PartCategoryUi, ThumbnailCache,
    CUSTOM_PARTS_FILE, EMBEDDED_KINETIC_BURST, PALETTES, PARTS, PRESETS, SPRITE_ASSETS,
};
use crate::material_lab::{MaterialBinding, MaterialLabAction, MaterialLabState, MaterialViewMode};
use crate::textures::TextureLibrary;
use crate::panels::*;
use crate::sequencer::{show_sequencer, SeqState};
use crate::theme::*;
use crate::widgets;
use eframe::CreationContext;
use egui::{Align2, Color32, CornerRadius, FontId, Margin, Pos2, Rect, RichText, Sense, Stroke, StrokeKind, Ui, Vec2};
use egui_dock::{DockArea, DockState, NodeIndex};
use std::path::{Path, PathBuf};
use std::time::Instant;
use wanga_core::{ParamStore, Vec3};
use wanga_format::{EffectDoc, RendererKind};
use wanga_material::TonemapMode;
use wanga_render::{EffectRenderer, FrameSource, OrbitCamera, RenderLook, RenderSettings};
use wanga_sim_gpu::GpuSim;

/// Below this window width the studio switches to compact dock proportions and chrome.
const COMPACT_WIDTH: f32 = 1280.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WorkspaceMode {
    Viewport,
    NodeGraph,
    ParticleLab,
    MaterialLab,
    Sequencer,
}

impl WorkspaceMode {
    pub const ALL: [(WorkspaceMode, &'static str); 5] = [
        (WorkspaceMode::Viewport, "01/ VIEWPORT"),
        (WorkspaceMode::NodeGraph, "02/ NODE GRAPH"),
        (WorkspaceMode::ParticleLab, "03/ PARTICLE LAB"),
        (WorkspaceMode::MaterialLab, "04/ MATERIAL LAB"),
        (WorkspaceMode::Sequencer, "05/ SEQUENCER"),
    ];
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tab {
    Viewport,
    Inspector,
    Hierarchy,
    Assets,
    NodeGraph,
    NodePalette,
    ParticleLab,
    Sequencer,
    CurveEditor,
    MaterialLibrary,
    MaterialViewport,
    MaterialInspector,
    Ai,
}

impl Tab {
    fn title(self) -> &'static str {
        match self {
            Tab::Viewport => "VIEWPORT",
            Tab::Inspector => "INSPECTOR / PROPERTIES",
            Tab::Hierarchy => "SCENE HIERARCHY",
            Tab::Assets => "PRESETS & ASSETS",
            Tab::NodeGraph => "NODE GRAPH // FLOW",
            Tab::NodePalette => "NODE PALETTE",
            Tab::ParticleLab => "PARTICLE LAB // STACK",
            Tab::Sequencer => "SEQUENCER // TIMELINE",
            Tab::CurveEditor => "CURVES & CUES",
            Tab::MaterialLibrary => "MATERIAL CATALOG (36)",
            Tab::MaterialViewport => "MATERIAL LAB // 3D & CODE",
            Tab::MaterialInspector => "MATERIAL INSPECTOR",
            Tab::Ai => "AI // VFX & SHADER SYNTH",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VpTool {
    Select,
    Move,
    Scale,
}

/// Camera look presets for the viewport toolbar pills.
pub const VIEW_PRESETS: [(&str, f32, f32, f32); 4] = [
    ("Portrait", 22.0, 10.0, 7.6),
    ("Combat", 38.0, 14.0, 6.8),
    ("Trail", -34.0, 16.0, 7.2),
    ("Cinematic", 12.0, 4.0, 8.8),
];

pub struct ViewportUiState {
    pub tool: VpTool,
    pub show_bounds: bool,
    pub show_grid: bool,
    pub show_gizmo: bool,
    pub preset: usize,
}

impl Default for ViewportUiState {
    fn default() -> Self {
        Self { tool: VpTool::Move, show_bounds: true, show_grid: true, show_gizmo: true, preset: 0 }
    }
}

pub struct RenderOpts {
    pub exposure: f32,
    pub bloom_intensity: f32,
    pub bloom_threshold: f32,
}

impl Default for RenderOpts {
    fn default() -> Self {
        Self { exposure: 1.0, bloom_intensity: 0.36, bloom_threshold: 1.0 }
    }
}

/// Document + live parameter state captured for undo/redo history.
#[derive(Debug, Clone, PartialEq)]
struct EditorSnapshot {
    doc: EffectDoc,
    params: ParamStore,
}

const UNDO_LIMIT: usize = 64;

/// Bounded undo/redo stack with pointer-drag coalescing across frames.
#[derive(Default)]
struct UndoHistory {
    undo_stack: Vec<EditorSnapshot>,
    redo_stack: Vec<EditorSnapshot>,
    frame_base: Option<EditorSnapshot>,
    drag_base: Option<EditorSnapshot>,
}

impl UndoHistory {
    fn can_undo(&self) -> bool {
        !self.undo_stack.is_empty()
    }

    fn can_redo(&self) -> bool {
        !self.redo_stack.is_empty()
    }

    fn begin_frame(&mut self, snap: EditorSnapshot) {
        self.frame_base = Some(snap);
    }

    fn push(&mut self, snap: EditorSnapshot) {
        if self.undo_stack.last().is_some_and(|s| *s == snap) {
            return;
        }
        self.undo_stack.push(snap);
        if self.undo_stack.len() > UNDO_LIMIT {
            self.undo_stack.remove(0);
        }
        self.redo_stack.clear();
    }

    /// Push the pre-edit baseline captured at frame start when state changed.
    /// Held-pointer drags coalesce into one undo entry, skipping reverted no-op drags.
    fn commit_frame(&mut self, current: &EditorSnapshot, pointer_down: bool) {
        let Some(base) = self.frame_base.take() else { return };
        if base == *current {
            if !pointer_down {
                if let Some(b) = self.drag_base.take() {
                    if b != *current {
                        self.push(b);
                    }
                }
            }
            return;
        }
        if pointer_down {
            if self.drag_base.is_none() {
                self.drag_base = Some(base);
            }
        } else if let Some(b) = self.drag_base.take() {
            if b != *current {
                self.push(b);
            }
        } else {
            self.push(base);
        }
    }

    fn undo(&mut self, current: EditorSnapshot) -> Option<EditorSnapshot> {
        let prev = self.undo_stack.pop()?;
        self.redo_stack.push(current);
        Some(prev)
    }

    fn redo(&mut self, current: EditorSnapshot) -> Option<EditorSnapshot> {
        let next = self.redo_stack.pop()?;
        self.undo_stack.push(current);
        Some(next)
    }

    fn reset_frame(&mut self, snap: EditorSnapshot) {
        self.frame_base = Some(snap);
        self.drag_base = None;
    }
}

/// State of the "save emitter as custom part" modal.
pub struct SavePartState {
    pub open: bool,
    pub name: String,
    pub category: PartCategory,
    pub use_all: bool,
    pub error: String,
}

impl Default for SavePartState {
    fn default() -> Self {
        Self { open: false, name: String::new(), category: PartCategory::Magic, use_all: false, error: String::new() }
    }
}

/// Optional startup overrides used for deterministic captures and scripted launches.
#[derive(Default, Clone)]
pub struct LaunchOptions {
    pub mode: Option<WorkspaceMode>,
    pub mat_view: Option<MaterialViewMode>,
    pub mat_channel: Option<usize>,
    pub preset: Option<usize>,
    pub time: Option<f32>,
    pub explore: bool,
    pub explore_tab: Option<usize>,
    pub paused: bool,
}

pub struct StudioApp {
    pub doc: EffectDoc,
    pub doc_path: Option<PathBuf>,
    pub params: ParamStore,
    pub selected: Option<String>,
    pub solo: Option<String>,
    pub mode: WorkspaceMode,
    pub compact_layout: bool,
    pub dock: DockState<Tab>,

    rs: egui_wgpu::RenderState,
    pub sim: GpuSim,
    pub renderer: EffectRenderer,
    pub tex_id: egui::TextureId,
    pub tex_size: (u32, u32),
    pub viewport_px: (u32, u32),
    pub adapter_name: String,

    pub time: f32,
    pub playing: bool,
    /// Set by graph/panel edits; the next `sync_and_render` rebuilds the GPU sim from `doc`.
    pub sim_dirty: bool,
    pub speed: f32,
    pub camera: OrbitCamera,
    pub opts: RenderOpts,

    pub hierarchy: HierarchyState,
    pub assets: AssetsState,
    pub inspector: InspectorState,
    pub graph: GraphState,
    pub seq: SeqState,
    pub material_lab: MaterialLabState,
    pub particle_lab: ParticleLabState,
    pub curve_editor: CurveEditorState,
    pub vp: ViewportUiState,
    pub look: RenderLook,
    pub tonemap: TonemapMode,
    pub scalability_tier: u8,
    /// Tier the current `GpuSim` was built with (rebuilt when `scalability_tier` changes).
    pub sim_tier: u8,
    pub gizmo_drag_axis: Option<usize>,
    pub high_contrast: bool,
    pub reduced_motion: bool,
    pub ai: AiState,
    pub thumbs: ThumbnailCache,
    pub show_asset_library: bool,
    pub custom_parts: CustomParts,
    pub textures: TextureLibrary,
    pub save_part: SavePartState,
    history: UndoHistory,
    pub ui_zoom: f32,
    applied_ui_zoom: f32,

    pub alive: Vec<(String, usize)>,
    pub alive_total: usize,
    fps_smooth: f32,
    gpu_ms: f32,
    last_frame: Instant,
    last_alive_poll: f32,
    wall_time: f32,
    pub dirty: bool,
    pub status: String,
    status_at: f32,
    pub time_at_last_poll: f32,
    pub show_shortcuts: bool,
}

impl StudioApp {
    pub fn new(cc: &CreationContext<'_>, file: Option<String>, launch: LaunchOptions) -> Self {
        apply_theme(&cc.egui_ctx);
        let rs = cc.wgpu_render_state.as_ref().expect("eframe wgpu render state").clone();

        // Load document: CLI file arg, else embedded showcase effect.
        let mut status = String::new();
        let (mut doc, doc_path) = match file {
            Some(path) => match EffectDoc::load(std::path::Path::new(&path)) {
                Ok(d) => (d, Some(PathBuf::from(path))),
                Err(e) => {
                    status = format!("LOAD FAILED: {}", e);
                    (EffectDoc::from_json(EMBEDDED_KINETIC_BURST).expect("embedded effect"), None)
                }
            },
            None => ((PRESETS[0].build)(), None),
        };
        // Scripted launch: `--preset <idx>` loads a library preset instead of the default doc.
        let preset_entry = launch.preset.and_then(|i| PRESETS.get(i.min(PRESETS.len() - 1)));
        if let Some(p) = preset_entry {
            doc = (p.build)();
        }
        let params = ParamStore::from_defs(&doc.parameters);

        let device = std::sync::Arc::new(rs.device.clone());
        let queue = std::sync::Arc::new(rs.queue.clone());
        let mut sim = GpuSim::new(device.clone(), queue.clone(), &doc).expect("GPU simulation init");
        let mut renderer = EffectRenderer::new(&rs.device);

        let start_time = launch.time.unwrap_or_else(|| preset_entry.map(|p| p.preview_time).unwrap_or(0.85)).min(doc.duration_sec);
        let viewport_px = (1180u32, 540u32);
        let camera = match preset_entry {
            Some(p) => OrbitCamera { distance: p.preview_dist, ..OrbitCamera::default() },
            None => OrbitCamera::default(),
        };
        let fps = doc.fps.max(1) as f32;
        let target_step = (start_time * fps).floor() as u64;
        sim.simulate_to_step(target_step);
        let mut settings = RenderSettings::for_size(viewport_px.0, viewport_px.1);
        settings.camera = camera;
        settings.time = start_time;
        settings.intensity = 1.0;
        renderer.render(&rs.device, &rs.queue, &doc, FrameSource::Gpu(sim.emitters()), &settings);
        let _ = rs.device.poll(wgpu::Maintain::Wait);
        let tex_size = renderer.target_size().unwrap_or(viewport_px);
        let tex_id = rs.renderer.write().register_native_texture(&rs.device, renderer.final_view().expect("render target"), wgpu::FilterMode::Linear);
        let adapter_name = {
            let info = rs.adapter.get_info();
            let name = info.name.trim().to_string();
            match info.backend {
                wgpu::Backend::Vulkan => format!("{} · VK", name),
                wgpu::Backend::Dx12 => format!("{} · DX12", name),
                wgpu::Backend::Metal => format!("{} · MTL", name),
                _ => name,
            }
        };
        let alive = sim.read_alive_counts();
        let alive_total = alive.iter().map(|(_, n)| *n).sum();
        let selected = doc.enabled_emitters().first().map(|e| e.id.clone());
        let showing = doc.id.to_uppercase();
        // `update` detects the real window width and rebuilds the dock if it is compact on the
        // first frame; do not query egui input here (the context is still being initialized).
        let compact_layout = false;
        if status.is_empty() {
            status = format!("LOADED {} · {} EMITTERS · GPU SIM READY", showing, doc.nodes.len());
        }

        let mut material_lab = MaterialLabState::new(&rs);
        if let Some(view) = launch.mat_view {
            material_lab.view_mode = view;
        }
        if let Some(ch) = launch.mat_channel {
            if let Some(c) = wanga_material::MapChannel::ALL.get(ch.min(wanga_material::MapChannel::ALL.len() - 1)) {
                material_lab.selected_channel = *c;
            }
        }
        let initial_mode = launch.mode.unwrap_or(if launch.mat_view.is_some() { WorkspaceMode::MaterialLab } else { WorkspaceMode::Viewport });
        let mut app = Self {
            doc,
            doc_path,
            params,
            selected,
            solo: None,
            mode: initial_mode,
            compact_layout,
            dock: build_dock(initial_mode, compact_layout),
            rs,
            sim,
            renderer,
            tex_id,
            tex_size,
            viewport_px,
            adapter_name,
            time: start_time,
            playing: !launch.paused,
            sim_dirty: false,
            speed: 1.0,
            camera,
            opts: RenderOpts::default(),
            hierarchy: HierarchyState::default(),
            assets: AssetsState::default(),
            inspector: InspectorState::default(),
            graph: GraphState::default(),
            seq: SeqState::default(),
            material_lab,
            particle_lab: ParticleLabState::default(),
            curve_editor: CurveEditorState::default(),
            vp: ViewportUiState::default(),
            look: RenderLook::ObsidianStudio,
            tonemap: TonemapMode::AgX,
            scalability_tier: 0,
            sim_tier: 0,
            gizmo_drag_axis: None,
            high_contrast: false,
            reduced_motion: false,
            ai: AiState::default(),
            thumbs: ThumbnailCache::default(),
            show_asset_library: launch.explore,
            custom_parts: CustomParts::load(std::path::Path::new(CUSTOM_PARTS_FILE)),
            textures: TextureLibrary::default(),
            save_part: SavePartState::default(),
            history: UndoHistory::default(),
            ui_zoom: 1.0,
            applied_ui_zoom: 1.0,
            alive,
            alive_total,
            fps_smooth: 60.0,
            gpu_ms: 0.0,
            last_frame: Instant::now(),
            last_alive_poll: 0.0,
            wall_time: 0.0,
            dirty: false,
            status,
            status_at: 0.0,
            time_at_last_poll: start_time,
            show_shortcuts: false,
        };
        if let Some(tab) = launch.explore_tab {
            app.assets.modal_tab = tab.min(2);
        }
        app.sync_textures_from_doc(&cc.egui_ctx);
        app.sync_material_lab_from_doc();
        let init_snap = app.snapshot();
        app.history.reset_frame(init_snap);
        app
    }

    fn set_mode(&mut self, mode: WorkspaceMode) {
        if self.mode != mode {
            self.mode = mode;
            self.dock = build_dock(mode, self.compact_layout);
            // Panels resize per workspace: refit the flow graph next time it is drawn.
            self.graph.fit_pending = true;
        }
    }

    fn set_status(&mut self, msg: impl Into<String>) {
        self.status = msg.into();
        self.status_at = self.wall_time;
    }

    /// Mark document edits (graph/panel) and schedule a GPU simulation rebuild.
    fn on_doc_edited(&mut self, status: Option<String>) {
        self.dirty = true;
        self.sim_dirty = true;
        self.last_alive_poll = f32::NEG_INFINITY;
        if let Some(s) = status {
            self.set_status(s);
        }
    }

    fn load_preset(&mut self, ctx: &egui::Context, idx: usize) {
        let Some(p) = PRESETS.get(idx) else { return };
        let doc = (p.build)();
        self.params = ParamStore::from_defs(&doc.parameters);
        self.selected = doc.enabled_emitters().first().map(|e| e.id.clone());
        self.solo = None;
        self.doc = doc;
        self.doc_path = None;
        self.sync_textures_from_doc(ctx);
        self.time = p.preview_time.min(self.doc.duration_sec);
        self.camera = OrbitCamera { distance: p.preview_dist, ..OrbitCamera::default() };
        self.vp.preset = 0;
        self.graph.layouts.clear();
        self.graph.selected_node = None;
        self.graph.fit_pending = true;
        self.inspector.stop_selected = 0;
        self.material_lab.bound_emitter = None;
        self.sim_dirty = true;
        self.dirty = false;
        self.last_alive_poll = f32::NEG_INFINITY;
        self.set_status(format!("LOADED PRESET {} · {} EMITTERS", p.name.to_uppercase(), self.doc.nodes.len()));
    }

    fn apply_sprite_to_selected(&mut self, shape: wanga_format::SpriteShape) {
        let Some(id) = self.selected.clone() else {
            self.set_status("SELECT AN EMITTER TO APPLY SPRITE");
            return;
        };
        if let Some(em) = self.doc.emitter(&id) {
            if em.renderer.kind != RendererKind::Sprite {
                let msg = format!("SPRITES APPLY TO SPRITE RENDERERS ONLY · {} IS {:?}", em.name.to_uppercase(), em.renderer.kind);
                self.set_status(msg);
                return;
            }
        }
        if let Some(em) = self.doc.emitter_mut(&id) {
            em.renderer.sprite = shape;
            em.renderer.texture = None;
            let name = em.name.to_uppercase();
            self.dirty = true;
            self.set_status(format!("SPRITE -> {} ON {}", shape.label().to_uppercase(), name));
        }
    }

    // -----------------------------------------------------------------------
    // Custom PNG sprite / flipbook textures
    // -----------------------------------------------------------------------

    /// Align the texture library with `doc.assets`, uploading new PNGs to the GPU.
    fn sync_textures_from_doc(&mut self, ctx: &egui::Context) {
        let device = self.sim.device().clone();
        let queue = self.sim.queue().clone();
        // Resolve `textures/<alias>.png` relative to the opened document, matching the CLI
        // and MCP render paths. Documents without a file path (presets/embedded) use `./textures`.
        let base = self
            .doc_path
            .as_deref()
            .and_then(Path::parent)
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."));
        self.textures.set_base_dir(base);
        self.textures.sync_from_doc(&self.doc, ctx, &mut self.thumbs, &mut self.renderer, &device, &queue);
    }

    fn apply_texture_to_selected(&mut self, alias: &str) {
        let Some(id) = self.selected.clone() else {
            self.set_status("SELECT AN EMITTER TO BIND A TEXTURE");
            return;
        };
        if !self.doc.assets.iter().any(|a| a.alias == alias && a.is_texture()) {
            self.set_status(format!("TEXTURE {} IS NOT A TEXTURE ASSET IN THIS DOCUMENT", alias.to_uppercase()));
            return;
        }
        let label = self.textures.entry(alias).map(|t| if t.is_flipbook() { "FLIPBOOK" } else { "SPRITE" }).unwrap_or("SPRITE");
        if let Some(em) = self.doc.emitter(&id) {
            if em.renderer.kind != RendererKind::Sprite {
                let msg = format!("TEXTURES APPLY TO SPRITE RENDERERS ONLY · {} IS {:?}", em.name.to_uppercase(), em.renderer.kind);
                self.set_status(msg);
                return;
            }
        }
        if let Some(em) = self.doc.emitter_mut(&id) {
            em.renderer.texture = Some(alias.to_string());
            let name = em.name.to_uppercase();
            self.dirty = true;
            self.set_status(format!("TEXTURE -> {} ({}) ON {}", alias.to_uppercase(), label, name));
        }
    }

    fn unbind_selected_texture(&mut self) {
        let Some(id) = self.selected.clone() else {
            self.set_status("SELECT AN EMITTER TO UNBIND ITS TEXTURE");
            return;
        };
        if let Some(em) = self.doc.emitter_mut(&id) {
            if em.renderer.texture.take().is_some() {
                let name = em.name.to_uppercase();
                self.dirty = true;
                self.set_status(format!("TEXTURE UNBOUND ON {} · PROCEDURAL SPRITE RESTORED", name));
            } else {
                self.set_status("EMITTER USES A PROCEDURAL SPRITE");
            }
        }
    }

    /// Unregister a texture from the document and unbind it from emitters. The PNG file in
    /// `textures/` is kept so undo can restore the asset reference.
    fn remove_texture(&mut self, ctx: &egui::Context, alias: &str) {
        self.doc.assets.retain(|a| a.alias != alias);
        let mut unbound = 0usize;
        for node in self.doc.nodes.iter_mut() {
            if let Some(em) = node.as_emitter_mut() {
                if em.renderer.texture.as_deref() == Some(alias) {
                    em.renderer.texture = None;
                    unbound += 1;
                }
            }
        }
        self.dirty = true;
        self.sync_textures_from_doc(ctx);
        self.set_status(format!("REMOVED TEXTURE {} · {} EMITTER(S) UNBOUND · PNG KEPT IN textures/", alias.to_uppercase(), unbound));
    }

    // -----------------------------------------------------------------------
    // Custom parts
    // -----------------------------------------------------------------------

    fn open_save_part(&mut self) {
        let Some(em) = self.selected.as_deref().and_then(|id| self.doc.emitter(id)) else {
            self.set_status("SELECT AN EMITTER TO SAVE AS A PART");
            return;
        };
        self.save_part = SavePartState { open: true, name: em.name.replace('_', " "), category: PartCategory::Magic, use_all: false, error: String::new() };
    }

    fn confirm_save_part(&mut self) {
        let emitters: Vec<wanga_format::EmitterNode> = if self.save_part.use_all {
            self.doc.enabled_emitters().into_iter().cloned().collect()
        } else {
            self.selected.as_deref().and_then(|id| self.doc.emitter(id)).cloned().into_iter().collect()
        };
        let name = self.save_part.name.clone();
        let category = self.save_part.category;
        match self.custom_parts.add_from_emitters(&name, category, emitters) {
            Ok(part) => {
                let idx = self.custom_parts.parts.len() - 1;
                match self.custom_parts.save(std::path::Path::new(CUSTOM_PARTS_FILE)) {
                    Ok(()) => {
                        self.thumbs.request_custom(&part);
                        self.assets.selected_custom = Some(idx);
                        self.assets.category = PartCategory::All;
                        self.save_part.open = false;
                        self.save_part.error.clear();
                        self.set_status(format!("SAVED CUSTOM PART {} · {} EMITTER(S) · REUSABLE FROM PARTS TAB", part.name.to_uppercase(), part.emitters.len()));
                    }
                    Err(e) => self.save_part.error = format!("SAVE FAILED · {}", e.to_uppercase()),
                }
            }
            Err(e) => self.save_part.error = e,
        }
    }

    fn remove_custom_part(&mut self, id: &str) {
        let Some(removed) = self.custom_parts.remove(id) else { return };
        self.assets.favorites.remove(id);
        if self.assets.selected_custom.map(|i| i >= self.custom_parts.parts.len()).unwrap_or(false) {
            self.assets.selected_custom = self.custom_parts.parts.len().checked_sub(1);
        }
        match self.custom_parts.save(std::path::Path::new(CUSTOM_PARTS_FILE)) {
            Ok(()) => self.set_status(format!("REMOVED CUSTOM PART {}", removed.name.to_uppercase())),
            Err(e) => self.set_status(format!("CUSTOM PARTS SAVE FAILED · {e}")),
        }
    }

    // -----------------------------------------------------------------------
    // Undo / redo history
    // -----------------------------------------------------------------------

    fn snapshot(&self) -> EditorSnapshot {
        EditorSnapshot { doc: self.doc.clone(), params: self.params.clone() }
    }

    fn commit_frame_change(&mut self, pointer_down: bool) {
        let current = self.snapshot();
        self.history.commit_frame(&current, pointer_down);
    }

    fn apply_snapshot(&mut self, snap: EditorSnapshot, verb: &str, ctx: &egui::Context) {
        self.doc = snap.doc;
        self.params = snap.params;
        self.time = self.time.clamp(0.0, self.doc.duration_sec.max(0.0));
        if self.selected.as_deref().and_then(|id| self.doc.emitter(id)).is_none() {
            self.selected = self.doc.enabled_emitters().first().map(|e| e.id.clone());
        }
        if self.solo.as_deref().and_then(|id| self.doc.emitter(id)).is_none() {
            self.solo = None;
        }
        self.graph.layouts.clear();
        self.graph.fit_pending = true;
        self.inspector.stop_selected = 0;
        self.sim_dirty = true;
        self.dirty = true;
        self.last_alive_poll = f32::NEG_INFINITY;
        self.sync_textures_from_doc(ctx);
        self.sync_material_lab_from_doc();
        self.history.reset_frame(self.snapshot());
        self.set_status(format!("{verb} · {} EMITTERS · {} ASSET(S)", self.doc.nodes.len(), self.doc.assets.len()));
    }

    /// Saved Material Lab inputs when `id` names a 3D mesh emitter with a material.
    fn mesh_emitter_material(&self, id: &str) -> Option<(String, Option<String>, Option<wanga_format::MaterialOptical>)> {
        let em = self.doc.emitter(id)?;
        if em.renderer.kind != RendererKind::Mesh {
            return None;
        }
        let mat = em.renderer.material.clone()?;
        // Only catalog materials can be loaded into Material Lab; reject unknown ids from
        // hand-edited documents instead of showing the wrong shader or exporting under them.
        wanga_material::find_material(&mat)?;
        Some((mat, em.renderer.material_wgsl.clone(), em.renderer.material_optical.clone()))
    }

    /// Load Material Lab from the bound emitter when it still exists, otherwise from the
    /// selected 3D mesh emitter, so saved optical settings and custom WGSL follow the
    /// document on startup and after undo/redo.
    fn sync_material_lab_from_doc(&mut self) {
        let candidate = self
            .material_lab
            .bound_emitter
            .clone()
            .filter(|id| self.mesh_emitter_material(id).is_some())
            .or_else(|| self.selected.clone().filter(|id| self.mesh_emitter_material(id).is_some()));
        let Some(em_id) = candidate else {
            self.material_lab.bound_emitter = None;
            return;
        };
        let Some((mat_id, wgsl, optical)) = self.mesh_emitter_material(&em_id) else {
            return;
        };
        let device = self.rs.device.clone();
        self.material_lab.load_from_emitter(&device, Some(&em_id), &mat_id, wgsl.as_deref(), optical.as_ref());
    }

    fn undo(&mut self, ctx: &egui::Context) {
        let cur = self.snapshot();
        if let Some(prev) = self.history.undo(cur) {
            self.apply_snapshot(prev, "UNDO", ctx);
        } else {
            self.set_status("NOTHING TO UNDO");
        }
    }

    fn redo(&mut self, ctx: &egui::Context) {
        let cur = self.snapshot();
        if let Some(next) = self.history.redo(cur) {
            self.apply_snapshot(next, "REDO", ctx);
        } else {
            self.set_status("NOTHING TO REDO");
        }
    }

    fn apply_palette_to_selected(&mut self, pal_idx: usize) {
        let Some(pal) = PALETTES.get(pal_idx) else { return };
        let Some(id) = self.selected.clone() else {
            self.set_status("SELECT AN EMITTER TO APPLY PALETTE");
            return;
        };
        if let Some(em) = self.doc.emitter_mut(&id) {
            apply_palette(em, pal);
            let name = em.name.to_uppercase();
            self.inspector.stop_selected = 0;
            self.dirty = true;
            self.set_status(format!("PALETTE -> {} ON {}", pal.name.to_uppercase(), name));
        }
    }

    fn finish_part_apply(&mut self, ctx: &egui::Context, mode: ComposeMode, preview_time: f32, preview_dist: f32, result: Result<(Option<String>, String), String>) {
        match result {
            Ok((first_id, msg)) => {
                if mode == ComposeMode::New {
                    self.params = ParamStore::from_defs(&self.doc.parameters);
                    self.solo = None;
                    self.doc_path = None;
                    self.time = preview_time.min(self.doc.duration_sec);
                    self.camera = OrbitCamera { distance: preview_dist, ..OrbitCamera::default() };
                }
                if let Some(id) = first_id {
                    self.selected = Some(id);
                }
                self.material_lab.bound_emitter = None;
                self.graph.layouts.clear();
                self.graph.fit_pending = true;
                self.inspector.stop_selected = 0;
                // ComposeMode::New replaces the document (and may drop texture assets);
                // keep the texture library, thumbnails and GPU bindings aligned with it.
                self.sync_textures_from_doc(ctx);
                self.on_doc_edited(Some(msg));
            }
            Err(e) => self.set_status(e),
        }
    }

    fn apply_library_part(&mut self, ctx: &egui::Context, part_idx: usize, mode: ComposeMode, opts: ComposeOpts) {
        let Some(part) = PARTS.get(part_idx) else { return };
        let replace_id = self.selected.clone();
        let res = apply_part(&mut self.doc, part, mode, replace_id.as_deref(), &opts);
        self.finish_part_apply(ctx, mode, part.preview_time, part.preview_dist, res);
    }

    fn apply_custom_library_part(&mut self, ctx: &egui::Context, part_idx: usize, mode: ComposeMode, opts: ComposeOpts) {
        let Some(part): Option<CustomPart> = self.custom_parts.parts.get(part_idx).cloned() else { return };
        let replace_id = self.selected.clone();
        let res = apply_custom_part(&mut self.doc, &part, mode, replace_id.as_deref(), &opts);
        self.finish_part_apply(ctx, mode, part.preview_time, part.preview_dist, res);
    }

    fn handle_library_action(&mut self, ctx: &egui::Context, action: LibraryAction) {
        match action {
            LibraryAction::None => {}
            LibraryAction::LoadPreset(idx) => self.load_preset(ctx, idx),
            LibraryAction::ApplyPart { part_idx, mode, opts } => self.apply_library_part(ctx, part_idx, mode, opts),
            LibraryAction::ApplyCustomPart { part_idx, mode, opts } => self.apply_custom_library_part(ctx, part_idx, mode, opts),
            LibraryAction::ApplySprite(shape) => self.apply_sprite_to_selected(shape),
            LibraryAction::ApplyTexture(alias) => self.apply_texture_to_selected(&alias),
            LibraryAction::UnbindTexture => self.unbind_selected_texture(),
            LibraryAction::OpenImportTexture => self.textures.open_import(String::new()),
            LibraryAction::ApplyPalette(idx) => self.apply_palette_to_selected(idx),
            LibraryAction::OpenLibraryModal => {
                self.assets.modal_tab = match self.assets.tab {
                    AssetTab::Presets => 0,
                    AssetTab::Sprites => 2,
                    _ => 1,
                };
                self.show_asset_library = true;
            }
        }
    }

    fn poll_alive(&mut self) {
        self.alive = self.sim.read_alive_counts();
        self.alive_total = self.alive.iter().map(|(_, n)| *n).sum();
        self.last_alive_poll = self.wall_time;
        self.time_at_last_poll = self.time;
    }

    /// Sync deterministic GPU simulation to the current timeline time and render the viewport.
    fn sync_and_render(&mut self, ctx: &egui::Context) {
        // Structural edits and tier changes rebuild the sim; capacities are clamped
        // proportionally to the tier's `max_particles` budget.
        if self.sim_dirty || self.sim_tier != self.scalability_tier {
            let device = self.sim.device().clone();
            let queue = self.sim.queue().clone();
            let tier = wanga_format::ScalabilityTier::from_u32(self.scalability_tier as u32)
                .unwrap_or(wanga_format::ScalabilityTier::Ultra);
            let budget = tier.budget(&self.doc.scalability.tiers);
            match GpuSim::new_with_budget(device, queue, &self.doc, Some(budget)) {
                Ok(sim) => {
                    self.sim = sim;
                    self.sim_dirty = false;
                    self.sim_tier = self.scalability_tier;
                    self.last_alive_poll = f32::NEG_INFINITY;
                }
                Err(e) => {
                    // Keep the dirty flag so the next frame retries after the user fixes the
                    // document; rendering the old sim against a changed document would lie.
                    self.set_status(format!("SIM REBUILD FAILED: {e}"));
                    return;
                }
            }
        }
        let total_steps = (self.doc.duration_sec * self.doc.fps as f32).round() as u64;
        let target = ((self.time.max(0.0) * self.doc.fps as f32).floor() as u64).min(total_steps);
        if target != self.sim.step_count() {
            if target < self.sim.step_count() {
                self.sim.reset();
            }
            self.sim.simulate_to_step(target);
        }
        let w = (self.viewport_px.0.clamp(128, 2560)) & !1;
        let h = (self.viewport_px.1.clamp(72, 1600)) & !1;
        let mut s = RenderSettings::for_size(w, h);
        s.camera = self.camera;
        s.time = self.time;
        s.exposure = self.opts.exposure;
        s.bloom_intensity = self.opts.bloom_intensity;
        s.bloom_threshold = self.opts.bloom_threshold;
        s.look = self.look;
        s.tonemap = self.tonemap;
        s.intensity = self.params.get("intensity").and_then(|v| v.as_f32()).unwrap_or(1.0);
        s.tint = self.params.get("tint").and_then(|v| v.as_color()).unwrap_or([1.0; 4]);
        s.solo_emitter = self.solo.clone();
        s.hidden_emitters = self.doc.emitters().iter().filter(|e| !e.visible).map(|e| e.id.clone()).collect();

        let device = self.sim.device().clone();
        let queue = self.sim.queue().clone();
        let t0 = Instant::now();
        {
            let Self { renderer, sim, doc, .. } = self;
            renderer.render(&device, &queue, doc, FrameSource::Gpu(sim.emitters()), &s);
        }
        let _ = device.poll(wgpu::Maintain::Wait);
        self.gpu_ms = t0.elapsed().as_secs_f32() * 1000.0;

        if let Some(size) = self.renderer.target_size() {
            if size != self.tex_size {
                if let Some(view) = self.renderer.final_view() {
                    self.rs.renderer.write().update_egui_texture_from_wgpu_texture(&self.rs.device, view, wgpu::FilterMode::Linear, self.tex_id);
                }
                self.tex_size = size;
            }
        }
        let _ = ctx;
    }

    fn save_doc(&mut self) {
        if let Err(e) = self.doc.validate() {
            self.set_status(format!("SAVE FAILED: {:?}", e));
            return;
        }
        let json = match self.doc.to_canonical_json() {
            Ok(j) => j,
            Err(e) => {
                self.set_status(format!("SAVE FAILED: {}", e));
                return;
            }
        };
        let path = match &self.doc_path {
            Some(p) => p.clone(),
            None => {
                let dir = PathBuf::from("exports");
                if let Err(e) = std::fs::create_dir_all(&dir) {
                    self.set_status(format!("SAVE FAILED: {}", e));
                    return;
                }
                dir.join(format!("{}.wfx.json", wanga_material::safe_material_file_id(&self.doc.id)))
            }
        };
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                let _ = std::fs::create_dir_all(parent);
            }
        }
        match std::fs::write(&path, &json) {
            Ok(_) => {
                self.dirty = false;
                let disp = path.to_string_lossy().replace('\\', "/");
                self.set_status(format!("SAVED {} · {} BYTES", disp, json.len()));
            }
            Err(e) => self.set_status(format!("SAVE FAILED: {}", e)),
        }
    }

    fn export_doc(&mut self) {
        // Quick export uses the shared bundle exporter (same output as
        // `wanga export --target three`): document, three.js runtime + wasm, manifest.
        let dir = PathBuf::from("exports");
        match wanga_mcp::export::export_effect_bundle(&self.doc, wanga_mcp::export::BundleTarget::Three, &dir) {
            Ok(summary) => {
                self.set_status(format!(
                    "EXPORTED exports/{} (three bundle, {} files)",
                    summary.document,
                    summary.files.len()
                ));
            }
            Err(e) => self.set_status(format!("EXPORT FAILED: {}", e)),
        }
    }

    // -----------------------------------------------------------------------
    // Top chrome
    // -----------------------------------------------------------------------

    fn top_bar(&mut self, ui: &mut Ui) {
        let w = ui.available_width();
        let mut clicked_mode: Option<WorkspaceMode> = None;

        // ============ Row 1: brand · trapezoid workspace switcher · action buttons ============
        let (rect, _) = ui.allocate_exact_size(Vec2::new(w, 46.0), Sense::hover());
        let p = ui.painter_at(rect);
        let cy = rect.center().y;
        p.rect_filled(rect, CornerRadius::ZERO, TOP_BG);
        p.hline(rect.left()..=rect.right(), rect.bottom() - 1.0, Stroke::new(1.0, Color32::from_rgb(0x0E, 0x10, 0x14)));

        // Brand block: WANGA_VFX // STUDIO · v0.1 · status pill. Compact below 1260 px so the
        // workspace tabs never collide with the brand or the right-hand buttons.
        let tight = rect.width() < 1260.0;
        let mut x = rect.left() + if tight { 10.0 } else { 14.0 };
        let brand_font = FontId::proportional(if tight { 19.0 } else { 25.0 });
        let studio_col = Color32::from_rgb(0xBD, 0xC3, 0xCC);
        let g_brand = p.layout_no_wrap("WANGA_VFX".to_string(), brand_font.clone(), TEXT);
        let g_studio = p.layout_no_wrap(" // STUDIO".to_string(), brand_font, studio_col);
        let brand_y = cy - g_brand.size().y * 0.5 - if tight { 0.5 } else { 1.5 };
        for off in [0.0f32, 0.8] {
            p.galley(Pos2::new(x + off, brand_y), g_brand.clone(), TEXT);
        }
        x += g_brand.size().x;
        for off in [0.0f32, 0.6] {
            p.galley(Pos2::new(x + off, brand_y), g_studio.clone(), studio_col);
        }
        x += g_studio.size().x + if tight { 7.0 } else { 8.0 };
        if !tight {
            let g_ver = p.layout_no_wrap("v0.1".to_string(), font_mono(9.5), MUTED);
            p.galley(Pos2::new(x, cy - g_ver.size().y * 0.5 + 3.0), g_ver.clone(), MUTED);
            x += g_ver.size().x + 11.0;
        }
        let (status_text, status_col) = if self.playing {
            (if tight { "SIMULATING" } else { "STATUS: SIMULATING" }, GREEN)
        } else {
            (if tight { "PAUSED" } else { "STATUS: PAUSED" }, AMBER)
        };
        let status_font = font_mono(if tight { 9.0 } else { 9.5 });
        let g_status = p.layout_no_wrap(status_text.to_string(), status_font, TEXT);
        let pill_h = if tight { 20.0 } else { 22.0 };
        let dot_off = if tight { 9.0 } else { 11.0 };
        let text_off = if tight { 15.0 } else { 18.0 };
        let right_pad = if tight { 8.0 } else { 12.0 };
        let status_rect = Rect::from_min_size(Pos2::new(x, cy - pill_h * 0.5), Vec2::new(g_status.size().x + dot_off + right_pad, pill_h));
        p.rect_filled(status_rect, CornerRadius::same(11), TOP_BTN_BG);
        p.rect_stroke(status_rect, CornerRadius::same(11), Stroke::new(1.0, TOP_BTN_BORDER), StrokeKind::Inside);
        p.circle_filled(Pos2::new(status_rect.left() + dot_off, cy), if tight { 2.5 } else { 2.8 }, status_col);
        p.galley(Pos2::new(status_rect.left() + text_off, cy - g_status.size().y * 0.5), g_status.clone(), Color32::from_rgb(0xD6, 0xDB, 0xE2));
        let left_end = status_rect.right();

        // Right controls: [EXPLORE ASSETS] [SAVE] [EXPORT] [UNDO] [REDO] [?]
        let narrow = rect.width() < 1380.0;
        let mut rx = rect.right() - 12.0;
        let help_rect = Rect::from_min_size(Pos2::new(rx - 26.0, cy - 12.0), Vec2::new(26.0, 24.0));
        if paint_top_button(ui, &p, help_rect, "?", self.show_shortcuts, "toolbar_help").on_hover_text("Shortcuts & accessibility (F1)").clicked() {
            self.show_shortcuts = !self.show_shortcuts;
        }
        rx = help_rect.left() - 6.0;
        let redo_rect = Rect::from_min_size(Pos2::new(rx - 30.0, cy - 12.0), Vec2::new(30.0, 24.0));
        if paint_top_button(ui, &p, redo_rect, "↪", self.history.can_redo(), "toolbar_redo").on_hover_text("Redo (Ctrl+Shift+Z)").clicked() {
            self.redo(ui.ctx());
        }
        rx = redo_rect.left() - 4.0;
        let undo_rect = Rect::from_min_size(Pos2::new(rx - 30.0, cy - 12.0), Vec2::new(30.0, 24.0));
        if paint_top_button(ui, &p, undo_rect, "↩", self.history.can_undo(), "toolbar_undo").on_hover_text("Undo (Ctrl+Z)").clicked() {
            self.undo(ui.ctx());
        }
        rx = undo_rect.left() - 8.0;
        {
            // Save and Export stay available at every width; narrow windows use short labels.
            let export_w = if narrow { 44.0 } else { 64.0 };
            let export_label = if narrow { "EXP" } else { "EXPORT" };
            let export_rect = Rect::from_min_size(Pos2::new(rx - export_w, cy - 12.0), Vec2::new(export_w, 24.0));
            if paint_top_button(ui, &p, export_rect, export_label, true, "toolbar_export").on_hover_text("Quick export (Ctrl+E)").clicked() {
                self.export_doc();
            }
            rx = export_rect.left() - 4.0;
            let save_w = if narrow { 42.0 } else { 54.0 };
            let save_rect = Rect::from_min_size(Pos2::new(rx - save_w, cy - 12.0), Vec2::new(save_w, 24.0));
            if paint_top_button(ui, &p, save_rect, "SAVE", false, "toolbar_save").on_hover_text("Save .wfx.json (Ctrl+S)").clicked() {
                self.save_doc();
            }
            rx = save_rect.left() - 8.0;
        }
        let g_explore = p.layout_no_wrap("EXPLORE ASSETS".to_string(), font_mono(9.5), TEXT);
        let explore_w = g_explore.size().x + 34.0;
        let explore_rect = Rect::from_min_size(Pos2::new(rx - explore_w, cy - 12.0), Vec2::new(explore_w, 24.0));
        let explore_resp = ui.interact(explore_rect, ui.make_persistent_id("toolbar_explore"), Sense::click()).on_hover_text("Open the asset library");
        let (ebg, ebd) = if explore_resp.hovered() { (Color32::from_rgb(0x31, 0x36, 0x40), FOCUS) } else { (TOP_BTN_BG, TOP_BTN_BORDER) };
        p.rect_filled(explore_rect, CornerRadius::same(5), ebg);
        p.rect_stroke(explore_rect, CornerRadius::same(5), Stroke::new(1.0, ebd), StrokeKind::Inside);
        paint_cube_icon(&p, Pos2::new(explore_rect.left() + 14.0, cy), Color32::from_rgb(0xC8, 0xCE, 0xD8));
        p.galley(Pos2::new(explore_rect.left() + 24.0, cy - g_explore.size().y * 0.5), g_explore.clone(), TEXT);
        if explore_resp.clicked() {
            self.show_asset_library = !self.show_asset_library;
        }
        let right_start = explore_rect.left();

        // Center trapezoid workspace switcher. Shrinks the font, then falls back to short
        // labels, when the space between brand and right-hand buttons gets tight.
        let full_labels = ["01/ VIEWPORT", "02/ NODE GRAPH", "03/ PARTICLE LAB", "04/ MATERIAL LAB", "05/ SEQUENCER"];
        let short_labels = ["01 VIEW", "02 GRAPH", "03 LAB", "04 MAT", "05 SEQ"];
        let make_galleys = |size: f32, labels: &[&str; 5]| -> Vec<std::sync::Arc<egui::Galley>> {
            labels.iter().map(|label| p.layout_no_wrap((*label).to_string(), font_mono(size), TEXT)).collect()
        };
        let gap = if tight { 1.0 } else { 2.0 };
        let wing = if tight { 14.0 } else { 20.0 };
        let min_x = left_end + 14.0;
        let max_right = right_start - wing - 4.0;
        let avail = (max_right - min_x).max(10.0);
        let mut galleys: Vec<std::sync::Arc<egui::Galley>> = make_galleys(if tight { 10.0 } else { 10.5 }, &full_labels);
        let mut sumw: f32 = galleys.iter().map(|g| g.size().x).sum();
        let mut pad = ((avail - 4.0 * gap - sumw) / 10.0).clamp(2.0, 15.0);
        if sumw + 10.0 * pad + 4.0 * gap > avail + 0.5 {
            galleys = make_galleys(9.0, &full_labels);
            sumw = galleys.iter().map(|g| g.size().x).sum();
            pad = ((avail - 4.0 * gap - sumw) / 10.0).clamp(2.0, 15.0);
        }
        if sumw + 10.0 * pad + 4.0 * gap > avail + 0.5 {
            galleys = make_galleys(9.0, &short_labels);
            sumw = galleys.iter().map(|g| g.size().x).sum();
            pad = ((avail - 4.0 * gap - sumw) / 10.0).clamp(2.0, 15.0);
        }
        let total_tabs = sumw + 10.0 * pad + 4.0 * gap;
        let max_x = (max_right - total_tabs).max(min_x);
        let tx = (rect.center().x - total_tabs * 0.5).clamp(min_x, max_x);
        let strip_pts = vec![
            Pos2::new(tx - wing, rect.bottom()),
            Pos2::new(tx - 5.0, rect.top() + 4.0),
            Pos2::new(tx + total_tabs + 5.0, rect.top() + 4.0),
            Pos2::new(tx + total_tabs + wing, rect.bottom()),
        ];
        p.add(egui::Shape::convex_polygon(strip_pts, TOP_STRIP, Stroke::new(1.0, Color32::from_rgb(0x38, 0x3D, 0x47))));
        let mut hx = tx;
        for (i, (mode, _)) in WorkspaceMode::ALL.iter().enumerate() {
            let tw = galleys[i].size().x + pad * 2.0;
            let tab_rect = Rect::from_min_size(Pos2::new(hx, rect.top() + 5.0), Vec2::new(tw, rect.height() - 6.0));
            let resp = ui.interact(tab_rect, ui.make_persistent_id(("ws_tab", i)), Sense::click());
            let active = self.mode == *mode;
            if active {
                let pts = vec![
                    Pos2::new(tab_rect.left() + 1.0, rect.bottom()),
                    Pos2::new(tab_rect.left() + 8.0, tab_rect.top()),
                    Pos2::new(tab_rect.right() - 8.0, tab_rect.top()),
                    Pos2::new(tab_rect.right() - 1.0, rect.bottom()),
                ];
                p.add(egui::Shape::convex_polygon(pts, TOP_TAB_ACTIVE, Stroke::new(1.0, Color32::from_rgb(0x46, 0x4D, 0x59))));
                p.hline((tab_rect.left() + 4.0)..=(tab_rect.right() - 4.0), rect.bottom() - 2.0, Stroke::new(2.0, Color32::from_rgb(0xEC, 0xF1, 0xF8)));
            } else if resp.hovered() {
                p.rect_filled(tab_rect.shrink2(Vec2::new(2.0, 5.0)), CornerRadius::same(3), Color32::from_rgb(0x2E, 0x32, 0x3A));
            }
            let tcol = if active { Color32::from_rgb(0xF3, 0xF5, 0xF9) } else if resp.hovered() { TEXT } else { TOP_TEXT_DIM };
            let gy = tab_rect.center().y - galleys[i].size().y * 0.5 - if active { 1.0 } else { 0.0 };
            p.galley(Pos2::new(hx + pad, gy), galleys[i].clone(), tcol);
            if active {
                p.galley(Pos2::new(hx + pad + 0.5, gy), galleys[i].clone(), tcol);
            }
            if resp.clicked() {
                clicked_mode = Some(*mode);
            }
            hx += tw + gap;
        }

        // ============ Row 2: centered telemetry strip + right-aligned UI zoom slider ============
        let (rect2, _) = ui.allocate_exact_size(Vec2::new(w, 25.0), Sense::hover());
        let p2 = ui.painter_at(rect2);
        let cy2 = rect2.center().y;
        p2.rect_filled(rect2, CornerRadius::ZERO, Color32::from_rgb(0x1E, 0x20, 0x24));
        p2.hline(rect2.left()..=rect2.right(), rect2.top(), Stroke::new(1.0, TOP_RULE));
        p2.hline(rect2.left()..=rect2.right(), rect2.bottom() - 1.0, Stroke::new(1.0, Color32::from_rgb(0x0E, 0x10, 0x14)));
        let segs: [(&str, String, Color32); 4] = [
            ("FPS", format!("{:.1}", self.fps_smooth), if self.fps_smooth >= 50.0 { GREEN } else if self.fps_smooth >= 30.0 { AMBER } else { RED }),
            ("GPU", format!("{:.2}ms", self.gpu_ms), TEXT),
            ("PARTICLES", format_thousands(self.alive_total as u64), TEXT),
            ("Project", project_label(&self.doc), Color32::from_rgb(0xEC, 0xEF, 0xF4)),
        ];
        let f_label = font_mono(9.5);
        let mut parts: Vec<(std::sync::Arc<egui::Galley>, Color32, f32)> = Vec::new();
        for (i, (label, value, vcol)) in segs.iter().enumerate() {
            if i > 0 {
                let g = p2.layout_no_wrap("|".to_string(), f_label.clone(), TOP_TEXT_DIM);
                let gw = g.size().x + 16.0;
                parts.push((g, Color32::from_rgb(0x4A, 0x51, 0x5E), gw));
            }
            let gl = p2.layout_no_wrap(format!("{}:", label), f_label.clone(), TOP_TEXT_DIM);
            let wl = gl.size().x + 5.0;
            parts.push((gl, TOP_TEXT_DIM, wl));
            let gv = p2.layout_no_wrap(value.clone(), f_label.clone(), *vcol);
            let wv = gv.size().x;
            parts.push((gv, *vcol, wv));
        }
        let total: f32 = parts.iter().map(|(_, _, w)| *w).sum();
        let zoom_zone_w = 132.0;
        let max_tele_right = rect2.right() - zoom_zone_w - 8.0;
        let mut px = (rect2.center().x - total * 0.5).min(max_tele_right - total).max(rect2.left() + 12.0);
        for (g, col, wdt) in &parts {
            let centered = (wdt - g.size().x) * 0.5;
            p2.galley(Pos2::new(px + centered, cy2 - g.size().y * 0.5), g.clone(), *col);
            px += wdt;
        }
        if self.dirty {
            let gd = p2.layout_no_wrap("EDITED".to_string(), font_mono(9.0), AMBER);
            let dx = px + 10.0;
            if dx + gd.size().x + 12.0 < max_tele_right {
                p2.circle_filled(Pos2::new(dx + 3.0, cy2), 2.5, AMBER);
                p2.galley(Pos2::new(dx + 9.0, cy2 - gd.size().y * 0.5), gd.clone(), AMBER);
            }
        }
        // Transient status message on the left of Row 2 when room allows.
        if !self.status.is_empty() && self.wall_time - self.status_at < 4.5 {
            let gs = p2.layout_no_wrap(self.status.clone(), font_mono(9.0), FOCUS);
            if rect2.left() + 14.0 + gs.size().x + 12.0 < (rect2.center().x - total * 0.5) {
                p2.galley(Pos2::new(rect2.left() + 14.0, cy2 - gs.size().y * 0.5), gs.clone(), FOCUS);
            }
        }
        // Right-aligned UI zoom slider (85% - 150%, commits cleanly when pointer releases).
        let zoom_rect = Rect::from_min_max(Pos2::new(rect2.right() - zoom_zone_w, rect2.top() + 2.0), Pos2::new(rect2.right() - 8.0, rect2.bottom() - 2.0));
        ui.allocate_new_ui(egui::UiBuilder::new().max_rect(zoom_rect), |ui| {
            widgets::zoom_slider(ui, "UI", &mut self.ui_zoom, 0.85..=1.50, 1.0, 56.0, "Studio UI scale");
        });

        if let Some(m) = clicked_mode {
            self.set_mode(m);
        }
    }

    // -----------------------------------------------------------------------
    // Viewport tab
    // -----------------------------------------------------------------------

    fn viewport_tab(&mut self, ui: &mut Ui) {
        let compact = ui.available_width() < 740.0;
        let tiny = ui.available_width() < 340.0;
        egui::Frame::NONE.fill(BG_PANEL).inner_margin(Margin::symmetric(8, 4)).show(ui, |ui| {
            let tools: [(VpTool, &str, &str); 3] = if compact {
                [(VpTool::Select, "SEL", "Select (Q)"), (VpTool::Move, "MOV", "Move (W)"), (VpTool::Scale, "SCL", "Scale (R)")]
            } else {
                [(VpTool::Select, "SELECT", "Select (Q)"), (VpTool::Move, "MOVE", "Move (W)"), (VpTool::Scale, "SCALE", "Scale (R)")]
            };
            let ov: [(&str, &str); 3] = if compact {
                [("BND", "Effect bounds overlay"), ("GRD", "Ground grid overlay"), ("GIZ", "Emitter transform gizmo")]
            } else {
                [("BOUNDS", "Effect bounds overlay"), ("GRID", "Ground grid overlay"), ("GIZMO", "Emitter transform gizmo")]
            };
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 4.0;
                for (tool, label, tip) in tools {
                    if widgets::tool_button(ui, label, self.vp.tool == tool, tip) {
                        self.vp.tool = tool;
                    }
                }
                vsep_small(ui);
                if widgets::tool_button(ui, ov[0].0, self.vp.show_bounds, ov[0].1) {
                    self.vp.show_bounds = !self.vp.show_bounds;
                }
                if widgets::tool_button(ui, ov[1].0, self.vp.show_grid, ov[1].1) {
                    self.vp.show_grid = !self.vp.show_grid;
                }
                if widgets::tool_button(ui, ov[2].0, self.vp.show_gizmo, ov[2].1) {
                    self.vp.show_gizmo = !self.vp.show_gizmo;
                }
                if !compact {
                    vsep_small(ui);
                    egui::ComboBox::from_id_salt("vp_look_sel")
                        .selected_text(RichText::new(self.look.label()).font(font_mono(9.0)).color(TEXT2))
                        .width(74.0)
                        .show_ui(ui, |ui| {
                            for lk in RenderLook::ALL {
                                ui.selectable_value(&mut self.look, lk, lk.label());
                            }
                        });
                    egui::ComboBox::from_id_salt("vp_tm_sel")
                        .selected_text(RichText::new(self.tonemap.label()).font(font_mono(9.0)).color(TEXT2))
                        .width(74.0)
                        .show_ui(ui, |ui| {
                            for tm in TonemapMode::ALL {
                                ui.selectable_value(&mut self.tonemap, tm, tm.label());
                            }
                        });
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.spacing_mut().item_spacing.x = 4.0;
                        // Viewport camera zoom slider (mapped inversely to camera distance so dragging right zooms IN).
                        let mut vp_zoom = (7.6 / self.camera.distance.max(1.0)).clamp(0.30, 3.0);
                        if widgets::zoom_slider(ui, "ZOOM", &mut vp_zoom, 0.30..=3.0, 1.0, 66.0, "Viewport camera zoom") {
                            self.camera.distance = (7.6 / vp_zoom).clamp(1.2, 40.0);
                            self.vp.preset = usize::MAX;
                        }
                        vsep_small(ui);
                        for (i, p) in VIEW_PRESETS.iter().enumerate().rev() {
                            if widgets::tool_button(ui, p.0, self.vp.preset == i, "Camera look preset") {
                                self.vp.preset = i;
                                self.camera = OrbitCamera { yaw_deg: p.1, pitch_deg: p.2, distance: p.3, ..OrbitCamera::default() };
                            }
                        }
                    });
                }
            });
            if compact {
                // Narrow dock panels (PiP viewports): second toolbar row keeps look, tonemap,
                // camera presets and zoom reachable (wrapped so nothing clips off-screen).
                ui.add_space(2.0);
                ui.horizontal_wrapped(|ui| {
                    ui.spacing_mut().item_spacing.x = 4.0;
                    egui::ComboBox::from_id_salt("vp_look_sel_compact")
                        .selected_text(RichText::new(self.look.label()).font(font_mono(9.0)).color(TEXT2))
                        .width(62.0)
                        .show_ui(ui, |ui| {
                            for lk in RenderLook::ALL {
                                ui.selectable_value(&mut self.look, lk, lk.label());
                            }
                        });
                    egui::ComboBox::from_id_salt("vp_tm_sel_compact")
                        .selected_text(RichText::new(self.tonemap.label()).font(font_mono(9.0)).color(TEXT2))
                        .width(62.0)
                        .show_ui(ui, |ui| {
                            for tm in TonemapMode::ALL {
                                ui.selectable_value(&mut self.tonemap, tm, tm.label());
                            }
                        });
                    vsep_small(ui);
                    for (i, p) in VIEW_PRESETS.iter().enumerate() {
                        if widgets::tool_button(ui, p.0, self.vp.preset == i, "Camera look preset") {
                            self.vp.preset = i;
                            self.camera = OrbitCamera { yaw_deg: p.1, pitch_deg: p.2, distance: p.3, ..OrbitCamera::default() };
                        }
                    }
                    if !tiny {
                        ui.spacing_mut().item_spacing.x = 4.0;
                        let mut vp_zoom = (7.6 / self.camera.distance.max(1.0)).clamp(0.30, 3.0);
                        if widgets::zoom_slider(ui, "", &mut vp_zoom, 0.30..=3.0, 1.0, 48.0, "Viewport camera zoom") {
                            self.camera.distance = (7.6 / vp_zoom).clamp(1.2, 40.0);
                            self.vp.preset = usize::MAX;
                        }
                    }
                });
            }
        });

        let avail = ui.available_size();
        let (rect, resp) = ui.allocate_exact_size(Vec2::new(avail.x.max(64.0), avail.y.max(64.0)), Sense::click_and_drag());
        let ppp = ui.ctx().pixels_per_point();
        let want_w = ((rect.width() * ppp).round() as u32).clamp(64, 2560) & !1;
        let want_h = ((rect.height() * ppp).round() as u32).clamp(64, 1600) & !1;
        if (want_w as i64 - self.viewport_px.0 as i64).abs() > 2 || (want_h as i64 - self.viewport_px.1 as i64).abs() > 2 {
            self.viewport_px = (want_w, want_h);
            ui.ctx().request_repaint();
        }

        let aspect = rect.width() / rect.height().max(1.0);
        let vp = self.camera.view_proj(aspect);
        let project = |w: Vec3| -> Option<Pos2> {
            let clip = vp * wanga_core::Vec4::new(w.x, w.y, w.z, 1.0);
            if clip.w <= 0.02 {
                return None;
            }
            let ndc = clip.truncate() / clip.w;
            Some(Pos2::new(rect.center().x + ndc.x * rect.width() * 0.5, rect.center().y - ndc.y * rect.height() * 0.5))
        };

        // Interactive 3D TRS gizmo handle hit-test & axis drag (Move / Scale) + clickable Orientation Gizmo.
        let mut consumed_drag = false;
        let ptr_pos = ui.input(|i| i.pointer.interact_pos());
        let oc = Pos2::new(rect.right() - 40.0, rect.top() + 42.0);
        if resp.clicked() {
            if let Some(p) = ptr_pos {
                let view_m = self.camera.view();
                for (axis, yaw, pitch) in [(Vec3::X, 90.0f32, 0.0f32), (Vec3::Y, 0.0, 82.0), (Vec3::Z, 0.0, 0.0)] {
                    let v = view_m.transform_vector3(axis);
                    let end = oc + Vec2::new(v.x, -v.y) * 20.0;
                    if end.distance(p) <= 10.0 {
                        self.camera.yaw_deg = yaw;
                        self.camera.pitch_deg = pitch;
                        self.vp.preset = usize::MAX;
                        consumed_drag = true;
                        break;
                    }
                }
            }
        }
        if self.vp.show_gizmo && matches!(self.vp.tool, VpTool::Move | VpTool::Scale) {
            if let Some(sel_id) = self.selected.clone() {
                if let Some(em_origin) = self.doc.emitter(&sel_id).filter(|e| !e.locked).map(|e| e.origin_vec()) {
                    let len = 0.62f32;
                    let axes = [Vec3::X, Vec3::Y, Vec3::Z];
                    if resp.drag_started_by(egui::PointerButton::Primary) {
                        if let Some(p) = ptr_pos {
                            self.gizmo_drag_axis = None;
                            for (ai, axis) in axes.iter().enumerate() {
                                if let Some(tip) = project(em_origin + *axis * len) {
                                    if tip.distance(p) <= 14.0 {
                                        self.gizmo_drag_axis = Some(ai);
                                        break;
                                    }
                                }
                            }
                        }
                    }
                    if resp.dragged_by(egui::PointerButton::Primary) {
                        if let Some(ai) = self.gizmo_drag_axis {
                            consumed_drag = true;
                            let d = resp.drag_delta();
                            if let (Some(o_scr), Some(t_scr)) = (project(em_origin), project(em_origin + axes[ai] * len)) {
                                let axis_dir = (t_scr - o_scr).normalized();
                                let px_len = (t_scr - o_scr).length().max(20.0);
                                let world_delta = d.dot(axis_dir) * (len / px_len);
                                if let Some(em) = self.doc.emitter_mut(&sel_id) {
                                    if self.vp.tool == VpTool::Move {
                                        em.origin[ai] = (em.origin[ai] + world_delta).clamp(-8.0, 8.0);
                                        self.sim_dirty = true;
                                    } else {
                                        em.renderer.size_scale = (em.renderer.size_scale * (1.0 + world_delta * 0.6)).clamp(0.05, 6.0);
                                    }
                                    self.dirty = true;
                                }
                            }
                        }
                    }
                    if resp.drag_stopped() {
                        self.gizmo_drag_axis = None;
                    }
                }
            }
        }

        // Camera interaction (when not dragging a 3D gizmo handle).
        if !consumed_drag && resp.dragged_by(egui::PointerButton::Primary) {
            let d = resp.drag_delta();
            self.camera.orbit(d.x * 0.35, d.y * 0.30);
            self.vp.preset = usize::MAX;
        }
        if resp.hovered() {
            let scroll = ui.input(|i| i.smooth_scroll_delta.y);
            if scroll.abs() > 0.01 {
                self.camera.zoom(scroll);
                self.vp.preset = usize::MAX;
            }
            ui.ctx().set_cursor_icon(if self.gizmo_drag_axis.is_some() { egui::CursorIcon::Move } else { egui::CursorIcon::Grab });
        }
        if resp.double_clicked() {
            self.camera = OrbitCamera::default();
            self.vp.preset = 0;
        }

        let painter = ui.painter_at(rect);
        painter.rect_filled(rect, CornerRadius::ZERO, BG_CANVAS);
        painter.image(self.tex_id, rect, Rect::from_min_max(Pos2::new(0.0, 0.0), Pos2::new(1.0, 1.0)), Color32::WHITE);

        // Ground grid (0.5 m cells on y = 0).
        if self.vp.show_grid {
            let b = &self.doc.bounds_m;
            let ext = (b.max[0].abs().max(b.max[2].abs()).max(b.min[0].abs()).max(b.min[2].abs())).clamp(2.0, 6.0).ceil();
            let step = 0.5f32;
            let col = Color32::from_rgba_unmultiplied(0x8A, 0x98, 0xB2, 26);
            let axis_col = Color32::from_rgba_unmultiplied(0x4E, 0xA8, 0xFF, 64);
            let mut k = -ext;
            while k <= ext + 1e-4 {
                let axis = k.abs() < 1e-4;
                let stroke = Stroke::new(1.0, if axis { axis_col } else { col });
                if let (Some(a), Some(c)) = (project(Vec3::new(k, 0.0, -ext)), project(Vec3::new(k, 0.0, ext))) {
                    painter.line_segment([a, c], stroke);
                }
                if let (Some(a), Some(c)) = (project(Vec3::new(-ext, 0.0, k)), project(Vec3::new(ext, 0.0, k))) {
                    painter.line_segment([a, c], stroke);
                }
                k += step;
            }
            if let Some(p) = project(Vec3::new(-ext, 0.0, ext)) {
                if rect.contains(p) {
                    painter.text(p + Vec2::new(4.0, -8.0), Align2::LEFT_BOTTOM, format!("GRID {}m", ext as i32 * 2), font_mono(8.0), Color32::from_rgba_unmultiplied(0x94, 0x9E, 0xAE, 110));
                }
            }
        }

        // Effect bounds AABB.
        if self.vp.show_bounds {
            let b = &self.doc.bounds_m;
            let (mn, mx) = (b.min, b.max);
            let corners = [
                Vec3::new(mn[0], mn[1], mn[2]), Vec3::new(mx[0], mn[1], mn[2]), Vec3::new(mx[0], mn[1], mx[2]), Vec3::new(mn[0], mn[1], mx[2]),
                Vec3::new(mn[0], mx[1], mn[2]), Vec3::new(mx[0], mx[1], mn[2]), Vec3::new(mx[0], mx[1], mx[2]), Vec3::new(mn[0], mx[1], mx[2]),
            ];
            let edges = [(0, 1), (1, 2), (2, 3), (3, 0), (4, 5), (5, 6), (6, 7), (7, 4), (0, 4), (1, 5), (2, 6), (3, 7)];
            let col = Color32::from_rgba_unmultiplied(0x4E, 0xA8, 0xFF, 52);
            let corner_col = Color32::from_rgba_unmultiplied(0x7C, 0xC4, 0xFF, 120);
            for (i, (a, c)) in edges.iter().enumerate() {
                if let (Some(pa), Some(pc)) = (project(corners[*a]), project(corners[*c])) {
                    painter.line_segment([pa, pc], Stroke::new(if i < 8 { 1.0 } else { 1.0 }, col));
                    // Corner ticks.
                    let tick = 0.16;
                    let dir = if i < 4 { Vec3::Y } else if i < 8 { -Vec3::Y } else { Vec3::Y };
                    if let Some(pt) = project(corners[*a] + dir * tick) {
                        painter.line_segment([pa, pt], Stroke::new(1.6, corner_col));
                    }
                    if let Some(pt) = project(corners[*c] + dir * tick) {
                        painter.line_segment([pc, pt], Stroke::new(1.6, corner_col));
                    }
                }
            }
        }

        // Selected emitter TRS gizmo.
        if let Some(em) = self.selected.as_deref().and_then(|id| self.doc.emitter(id)) {
            let origin = em.origin_vec();
            if self.vp.show_gizmo {
                let len = 0.62f32;
                let axes = [
                    (Vec3::X, RED, "X"),
                    (Vec3::Y, Color32::from_rgb(0x4A, 0xDE, 0x80), "Y"),
                    (Vec3::Z, Color32::from_rgb(0x60, 0xA5, 0xFA), "Z"),
                ];
                if let Some(o) = project(origin) {
                    for (axis, col, label) in axes {
                        if let Some(tip) = project(origin + axis * len) {
                            painter.line_segment([o, tip], Stroke::new(2.2, col));
                            painter.circle_filled(tip, 6.0, Color32::from_rgba_unmultiplied(0x12, 0x14, 0x1A, 230));
                            painter.circle_stroke(tip, 6.0, Stroke::new(1.2, col));
                            painter.text(tip, Align2::CENTER_CENTER, label, font_mono(7.5), col);
                        }
                    }
                    if matches!(self.vp.tool, VpTool::Scale) {
                        let r = 0.5f32;
                        let mut ring: Vec<Pos2> = Vec::new();
                        for k in 0..=28 {
                            let a = k as f32 / 28.0 * std::f32::consts::TAU;
                            if let Some(p) = project(origin + Vec3::new(a.cos() * r, 0.0, a.sin() * r)) {
                                ring.push(p);
                            }
                        }
                        if ring.len() > 2 {
                            painter.add(egui::Shape::line(ring, Stroke::new(1.3, Color32::from_rgba_unmultiplied(0xFF, 0xD5, 0x66, 170))));
                        }
                    }
                    // Selection ring + label.
                    painter.circle_stroke(o, 11.0, Stroke::new(1.2, Color32::from_rgba_unmultiplied(0xE6, 0xEA, 0xF2, 90)));
                    painter.line_segment([o - Vec2::new(16.0, 0.0), o - Vec2::new(4.0, 0.0)], Stroke::new(1.0, Color32::from_rgba_unmultiplied(0xE6, 0xEA, 0xF2, 110)));
                    painter.line_segment([o + Vec2::new(4.0, 0.0), o + Vec2::new(16.0, 0.0)], Stroke::new(1.0, Color32::from_rgba_unmultiplied(0xE6, 0xEA, 0xF2, 110)));
                    painter.line_segment([o - Vec2::new(0.0, 16.0), o - Vec2::new(0.0, 4.0)], Stroke::new(1.0, Color32::from_rgba_unmultiplied(0xE6, 0xEA, 0xF2, 110)));
                    painter.line_segment([o + Vec2::new(0.0, 4.0), o + Vec2::new(0.0, 16.0)], Stroke::new(1.0, Color32::from_rgba_unmultiplied(0xE6, 0xEA, 0xF2, 110)));
                    let label = format!("{}  ·  {:.2}, {:.2}, {:.2} m", em.id.to_uppercase(), em.origin[0], em.origin[1], em.origin[2]);
                    let lg = painter.layout_no_wrap(label, font_mono(8.0), TEXT);
                    let lw = (lg.size().x + 14.0).min((rect.width() - 16.0).max(60.0));
                    let lp = Pos2::new((o.x + 14.0).min(rect.right() - lw - 6.0).max(rect.left() + 8.0), (o.y - 18.0).max(rect.top() + 62.0));
                    let lr = Rect::from_min_size(lp, Vec2::new(lw, 18.0));
                    painter.rect_filled(lr, CornerRadius::same(3), Color32::from_rgba_unmultiplied(0x1A, 0x22, 0x30, 210));
                    painter.rect_stroke(lr, CornerRadius::same(3), Stroke::new(1.0, FOCUS.gamma_multiply(0.55)), StrokeKind::Inside);
                    painter.with_clip_rect(lr.shrink2(Vec2::new(4.0, 0.0))).galley(Pos2::new(lr.left() + 7.0, lr.center().y - lg.size().y * 0.5), lg, TEXT);
                }
            }
        }

        // --- HUD: top-left camera/frame badges (short text in narrow viewports) ---
        let hud_compact = rect.width() < 470.0;
        let frame = ((self.time * self.doc.fps as f32).round() as u32).min((self.doc.duration_sec * self.doc.fps as f32).round() as u32);
        let total_frames = (self.doc.duration_sec * self.doc.fps as f32).round() as u32;
        let b1 = badge(&painter, rect.left_top() + Vec2::new(12.0, 10.0), if hud_compact { "PERSPECTIVE // HDR" } else { "PERSPECTIVE // HDR + BLOOM" }, TEXT, Color32::from_rgba_unmultiplied(0x10, 0x12, 0x18, 190));
        let line2 = if hud_compact {
            format!("F{:03}/{:03}  t={:.2}s  YAW {:.0}°  P {:.0}°  D {:.1}m", frame, total_frames, self.time, self.camera.yaw_deg, self.camera.pitch_deg, self.camera.distance)
        } else {
            format!("FRAME {:03} / {:03}   t = {:.2}s   YAW {:.0}°  PITCH {:.0}°  DIST {:.1}m", frame, total_frames, self.time, self.camera.yaw_deg, self.camera.pitch_deg, self.camera.distance)
        };
        badge(&painter, Pos2::new(b1.left(), b1.bottom() + 4.0), &line2, TEXT2, Color32::from_rgba_unmultiplied(0x10, 0x12, 0x18, 170));

        // --- HUD: top-right orientation gizmo ---
        let oc = Pos2::new(rect.right() - 40.0, rect.top() + 42.0);
        painter.circle_filled(oc, 26.0, Color32::from_rgba_unmultiplied(0x10, 0x12, 0x18, 170));
        painter.circle_stroke(oc, 26.0, Stroke::new(1.0, BORDER));
        let view = self.camera.view();
        let mut gaxes = [
            (Vec3::X, RED, "X", 0.0f32),
            (Vec3::Y, Color32::from_rgb(0x4A, 0xDE, 0x80), "Y", 0.0f32),
            (Vec3::Z, Color32::from_rgb(0x60, 0xA5, 0xFA), "Z", 0.0f32),
        ];
        for (axis, _, _, depth) in gaxes.iter_mut() {
            let v = view.transform_vector3(*axis);
            *depth = v.z;
        }
        gaxes.sort_by(|a, b| a.3.total_cmp(&b.3));
        for (axis, col, label, _) in gaxes {
            let v = view.transform_vector3(axis);
            let end = oc + Vec2::new(v.x, -v.y) * 20.0;
            painter.line_segment([oc, end], Stroke::new(1.8, col));
            painter.circle_filled(end, 7.0, Color32::from_rgb(0x14, 0x17, 0x1E));
            painter.circle_stroke(end, 7.0, Stroke::new(1.2, col));
            painter.text(end, Align2::CENTER_CENTER, label, font_mono(8.0), col);
        }
        painter.text(Pos2::new(oc.x, rect.top() + 76.0), Align2::CENTER_CENTER, "WORLD", font_mono(8.0), MUTED);

        // --- HUD: bottom-left status badges (non-redundant: seed, scalability tier, tonemapper) ---
        let mut bx = rect.left() + 12.0;
        let by = rect.bottom() - 30.0;
        let tier_name = ["ULTRA", "STANDARD", "MOBILE", "FALLBACK"][(self.scalability_tier as usize).min(3)];
        for (text, fg) in [
            (format!("SEED #{}", self.doc.seed), TEXT2),
            (format!("TIER: {tier_name}"), FOCUS),
            (self.tonemap.label().to_uppercase(), GREEN),
        ] {
            let galley = painter.layout_no_wrap(text.clone(), font_mono(9.0), fg);
            if bx + galley.size().x + 14.0 > rect.right() - 8.0 {
                break;
            }
            let r = badge(&painter, Pos2::new(bx, by), &text, fg, Color32::from_rgba_unmultiplied(0x10, 0x12, 0x18, 190));
            bx = r.right() + 6.0;
        }

        // --- HUD: bottom-right audio cue strip (only shown when the effect actually defines audio cues) ---
        let strip = Rect::from_min_size(Pos2::new(rect.right() - 222.0, rect.bottom() - 44.0), Vec2::new(210.0, 32.0));
        if rect.width() > 560.0 && !self.doc.audio_cues.is_empty() {
            let cue_label = format!("AUDIO // {}", self.doc.audio_cues[0].asset.to_uppercase());
            painter.rect_filled(strip, CornerRadius::same(4), Color32::from_rgba_unmultiplied(0x10, 0x12, 0x18, 195));
            painter.rect_stroke(strip, CornerRadius::same(4), Stroke::new(1.0, BORDER), StrokeKind::Inside);
            painter.text(strip.left_top() + Vec2::new(8.0, 8.0), Align2::LEFT_CENTER, cue_label, font_mono(8.0), TEXT2);
            painter.text(strip.right_top() + Vec2::new(-8.0, 8.0), Align2::RIGHT_CENTER, format!("{:05.2}s", self.time), font_mono(8.0), AMBER);
            let bars = 42;
            let progress = (self.time / self.doc.duration_sec.max(0.01)).clamp(0.0, 1.0);
            for i in 0..bars {
                let t = i as f32 / (bars - 1) as f32;
                let env = (0.35 + 0.65 * (t * 9.0).sin().abs()) * (t * std::f32::consts::PI).sin().max(0.25);
                let amp = (env * ((t * 47.0 + 1.3).sin().abs() * 0.6 + 0.4)).clamp(0.12, 1.0);
                let h = amp * 9.0;
                let x = strip.left() + 8.0 + t * (strip.width() - 16.0);
                let y = strip.bottom() - 6.0;
                let col = if t <= progress { AMBER } else { Color32::from_rgb(0x4A, 0x52, 0x62) };
                painter.line_segment([Pos2::new(x, y - h), Pos2::new(x, y + 1.0)], Stroke::new(1.6, col));
            }
            // Cue ticks.
            for cue in &self.doc.audio_cues {
                let t = (cue.at_sec / self.doc.duration_sec.max(0.01)).clamp(0.0, 1.0);
                let x = strip.left() + 8.0 + t * (strip.width() - 16.0);
                painter.line_segment([Pos2::new(x, strip.top() + 3.0), Pos2::new(x, strip.top() + 7.0)], Stroke::new(1.2, TEXT));
            }
        }

        // --- HUD: bottom-center drift hint (only when it clears the badges and audio strip) ---
        if self.time - self.time_at_last_poll < 0.01 && !self.playing {
            let hint = if hud_compact { "DRAG: ORBIT · SCROLL: ZOOM" } else { "DRAG TO ORBIT · SCROLL TO ZOOM · DOUBLE-CLICK TO RESET VIEW" };
            let hcol = Color32::from_rgba_unmultiplied(0x94, 0x9E, 0xAE, 130);
            let hg = painter.layout_no_wrap(hint.to_string(), font_mono(8.0), hcol);
            let hx = rect.center().x - hg.size().x * 0.5;
            let right_limit = if rect.width() > 560.0 { rect.right() - 230.0 } else { rect.right() - 8.0 };
            if hx > bx + 10.0 && hx + hg.size().x < right_limit {
                let hy = rect.bottom() - 14.0 - hg.size().y * 0.5;
                painter.galley(Pos2::new(hx, hy), hg, hcol);
            }
        }
    }

    // -----------------------------------------------------------------------
    // Modals: Full Asset & Presets Composer Library & AI settings
    // -----------------------------------------------------------------------

    fn asset_library_modal(&mut self, ctx: &egui::Context) {
        if !self.show_asset_library {
            return;
        }
        let mut open = true;
        let mut pending_preset: Option<usize> = None;
        let mut pending_part: Option<(usize, ComposeMode, ComposeOpts)> = None;
        let mut pending_custom: Option<(usize, ComposeMode, ComposeOpts)> = None;
        let mut pending_sprite: Option<wanga_format::SpriteShape> = None;
        let mut pending_texture: Option<String> = None;
        let mut pending_unbind = false;
        let mut pending_remove_texture: Option<String> = None;
        let mut pending_remove_custom: Option<String> = None;
        let mut pending_palette: Option<usize> = None;
        let mut open_import = false;
        let custom_total = self.custom_parts.parts.len();

        egui::Window::new("EXPLORE ASSETS // PRESETS, PARTS & MATERIALS")
            .open(&mut open)
            .collapsible(false)
            .fixed_size([880.0, 570.0])
            .anchor(Align2::CENTER_CENTER, Vec2::ZERO)
            .frame(egui::Frame::NONE.fill(BG_PANEL).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(6)).inner_margin(Margin::same(12)))
            .show(ctx, |ui| {
                // Top filter & zoom bar.
                ui.horizontal(|ui| {
                    if widgets::tool_button(ui, &format!("PRESETS ({})", PRESETS.len()), self.assets.modal_tab == 0, "Complete multi-emitter effect presets") {
                        self.assets.modal_tab = 0;
                    }
                    if widgets::tool_button(ui, &format!("PARTS ({})", PARTS.len() + custom_total), self.assets.modal_tab == 1, "Composable VFX parts across 8 categories + custom parts") {
                        self.assets.modal_tab = 1;
                    }
                    if widgets::tool_button(ui, &format!("SPRITES & TEXTURES ({})", SPRITE_ASSETS.len() + self.textures.entries.len()), self.assets.modal_tab == 2, "Procedural GPU sprites, custom PNG textures & HDR material palettes") {
                        self.assets.modal_tab = 2;
                    }
                    ui.add_space(6.0);
                    if self.assets.modal_tab < 2 {
                        ui.add(egui::TextEdit::singleline(&mut self.assets.search).hint_text("Search library...").desired_width(160.0));
                    }
                    if self.assets.modal_tab == 1 {
                        if widgets::tool_button(ui, "★", self.assets.only_favorites, "Filter favorite parts") {
                            self.assets.only_favorites = !self.assets.only_favorites;
                        }
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        widgets::zoom_slider(ui, "ZOOM", &mut self.assets.thumb_zoom, 0.7..=1.8, 1.0, 74.0, "Thumbnail card size");
                    });
                });
                if self.assets.modal_tab == 1 {
                    ui.add_space(4.0);
                    category_chips(ui, &mut self.assets, &self.custom_parts);
                }
                ui.add_space(6.0);
                ui.separator();
                ui.add_space(6.0);

                // Two-column layout: left scrollable thumbnail gallery, right preview & composer.
                let total_w = ui.available_width();
                let right_w = 248.0f32.min(total_w * 0.36);
                let left_w = (total_w - right_w - 14.0).max(220.0);
                let body_h = ui.available_height().max(320.0);

                ui.horizontal_top(|ui| {
                    // Left: gallery grid (shared card_grid across all tabs).
                    ui.allocate_ui_with_layout(Vec2::new(left_w, body_h), egui::Layout::top_down(egui::Align::LEFT), |ui| {
                        egui::ScrollArea::vertical().id_salt("modal_lib_gallery").auto_shrink([false, false]).show(ui, |ui| {
                            let zoom = self.assets.thumb_zoom;
                            match self.assets.modal_tab {
                                0 => {
                                    let vis = visible_presets(&self.assets);
                                    for &pi in &vis {
                                        self.thumbs.request_preset(&PRESETS[pi]);
                                    }
                                    let cards = preset_cards(&vis, &self.assets);
                                    let hit = card_grid(ui, &cards, &self.thumbs, zoom, 108.0, 82.0, 8.0, false);
                                    if let Some(i) = hit.clicked {
                                        self.assets.selected_preset = vis[i];
                                    }
                                    if let Some(i) = hit.double {
                                        self.assets.selected_preset = vis[i];
                                        pending_preset = Some(vis[i]);
                                    }
                                }
                                1 => {
                                    let vis_custom = visible_custom_parts(&self.assets, &self.custom_parts);
                                    let vis_parts = visible_parts(&self.assets);
                                    for &ci in &vis_custom {
                                        self.thumbs.request_custom(&self.custom_parts.parts[ci]);
                                    }
                                    for &pi in &vis_parts {
                                        self.thumbs.request_part(&PARTS[pi]);
                                    }
                                    if vis_custom.is_empty() && vis_parts.is_empty() {
                                        micro_label(ui, "NO MATCHING PARTS IN THIS CATEGORY", MUTED);
                                    }
                                    let custom = custom_cards(&vis_custom, &self.assets, &self.custom_parts);
                                    if !custom.is_empty() {
                                        section_header(ui, &format!("CUSTOM PARTS ({})", custom.len()));
                                        let hit = card_grid(ui, &custom, &self.thumbs, zoom, 108.0, 82.0, 8.0, false);
                                        if let Some(i) = hit.clicked {
                                            self.assets.selected_custom = Some(vis_custom[i]);
                                        }
                                        if let Some(i) = hit.secondary {
                                            toggle_favorite(&mut self.assets.favorites, &self.custom_parts.parts[vis_custom[i]].id);
                                        }
                                        if let Some(i) = hit.double {
                                            self.assets.selected_custom = Some(vis_custom[i]);
                                            pending_custom = Some((vis_custom[i], self.assets.compose_mode, self.assets.compose_opts));
                                        }
                                        ui.add_space(4.0);
                                    }
                                    let parts = part_cards(&vis_parts, &self.assets);
                                    if !parts.is_empty() {
                                        if !custom.is_empty() {
                                            section_header(ui, "BUILT-IN PARTS");
                                        }
                                        let hit = card_grid(ui, &parts, &self.thumbs, zoom, 108.0, 82.0, 8.0, false);
                                        if let Some(i) = hit.clicked {
                                            self.assets.selected_part = vis_parts[i];
                                            self.assets.selected_custom = None;
                                        }
                                        if let Some(i) = hit.secondary {
                                            toggle_favorite(&mut self.assets.favorites, PARTS[vis_parts[i]].id);
                                        }
                                        if let Some(i) = hit.double {
                                            self.assets.selected_part = vis_parts[i];
                                            self.assets.selected_custom = None;
                                            pending_part = Some((vis_parts[i], self.assets.compose_mode, self.assets.compose_opts));
                                        }
                                    }
                                }
                                _ => {
                                    section_header(ui, "PROCEDURAL GPU SPRITES (CLICK TO APPLY)");
                                    for s in SPRITE_ASSETS {
                                        self.thumbs.request_sprite(s);
                                    }
                                    let cards = sprite_cards(&self.assets);
                                    let hit = card_grid(ui, &cards, &self.thumbs, zoom, 108.0, 82.0, 8.0, false);
                                    if let Some(i) = hit.clicked {
                                        self.assets.selected_sprite = i;
                                        self.assets.modal_sprite_kind = 0;
                                    }
                                    if let Some(i) = hit.double {
                                        self.assets.selected_sprite = i;
                                        self.assets.modal_sprite_kind = 0;
                                        pending_sprite = Some(SPRITE_ASSETS[i].shape);
                                    }
                                    section_header(ui, &format!("CUSTOM TEXTURES ({})", self.textures.entries.len()));
                                    ui.horizontal(|ui| {
                                        if widgets::tool_button(ui, "+ IMPORT PNG", false, "Import a PNG sprite or flipbook from disk") {
                                            open_import = true;
                                        }
                                        if let Some(alias) = self.selected.as_deref().and_then(|id| self.doc.emitter(id)).and_then(|e| e.renderer.texture.clone()) {
                                            micro_label(ui, &format!("BOUND: {}", alias.to_uppercase()), CYAN);
                                        }
                                    });
                                    if self.textures.entries.is_empty() {
                                        micro_label(ui, "NO CUSTOM TEXTURES YET · IMPORT A PNG SPRITE OR FLIPBOOK ATLAS", MUTED);
                                    } else {
                                        let tcards = texture_cards(&self.textures, &self.assets);
                                        let hit = card_grid(ui, &tcards, &self.thumbs, zoom, 108.0, 82.0, 8.0, false);
                                        if let Some(i) = hit.clicked {
                                            self.assets.selected_texture = Some(i);
                                            self.assets.modal_sprite_kind = 1;
                                        }
                                        if let Some(i) = hit.double {
                                            self.assets.selected_texture = Some(i);
                                            self.assets.modal_sprite_kind = 1;
                                            pending_texture = Some(self.textures.entries[i].alias.clone());
                                        }
                                    }
                                    ui.add_space(4.0);
                                    section_header(ui, "HDR MATERIAL PALETTES (CLICK TO APPLY)");
                                    for (pi, pal) in PALETTES.iter().enumerate() {
                                        let resp = draw_palette_row(ui, pal.name, pal.tagline, pal.stops, self.assets.selected_palette == pi);
                                        if resp.clicked() {
                                            self.assets.selected_palette = pi;
                                            pending_palette = Some(pi);
                                        }
                                        ui.add_space(4.0);
                                    }
                                }
                            }
                        });
                    });

                    ui.separator();

                    // Right: preview & composer controls for the current selection.
                    ui.allocate_ui_with_layout(Vec2::new(right_w, body_h), egui::Layout::top_down(egui::Align::LEFT), |ui| {
                        match self.assets.modal_tab {
                            0 => {
                                let pi = self.assets.selected_preset.min(PRESETS.len() - 1);
                                let p = &PRESETS[pi];
                                self.thumbs.request_preset(p);
                                preview_panel(ui, right_w - 6.0, 152.0, &format!("preset:{}", p.id), p.category.accent(), &self.thumbs);
                                ui.add_space(6.0);
                                ui.label(RichText::new(p.name).font(font_ui(14.0)).color(TEXT).strong());
                                micro_label(ui, &format!("{} · {}", p.category.label(), p.tagline.to_uppercase()), p.category.accent());
                                ui.add_space(10.0);
                                if widgets::primary_button_sized(ui, Vec2::new(right_w - 6.0, 28.0), "LOAD FULL PRESET") {
                                    pending_preset = Some(pi);
                                }
                                ui.add_space(6.0);
                                micro_label(ui, "Replaces the active workspace document and simulates live on GPU.", MUTED);
                            }
                            1 => {
                                let custom_sel = self.assets.selected_custom.filter(|ci| *ci < self.custom_parts.parts.len());
                                let (name, tag, accent, preview_key) = if let Some(ci) = custom_sel {
                                    let p = &self.custom_parts.parts[ci];
                                    self.thumbs.request_custom(p);
                                    (p.name.clone(), format!("CUSTOM · {} · {}", p.category.label(), p.tagline.to_uppercase()), p.category.accent(), format!("custom:{}", p.id))
                                } else {
                                    let pi = self.assets.selected_part.min(PARTS.len() - 1);
                                    let p = &PARTS[pi];
                                    self.thumbs.request_part(p);
                                    (p.name.to_string(), format!("{} · {}", p.category.label(), p.tagline), p.category.accent(), format!("part:{}", p.id))
                                };
                                preview_panel(ui, right_w - 6.0, 138.0, &preview_key, accent, &self.thumbs);
                                ui.add_space(6.0);
                                ui.horizontal(|ui| {
                                    ui.label(RichText::new(&name).font(font_ui(14.0)).color(TEXT).strong());
                                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                        let fav_id = custom_sel.map(|ci| self.custom_parts.parts[ci].id.clone()).unwrap_or_else(|| PARTS[self.assets.selected_part.min(PARTS.len() - 1)].id.to_string());
                                        let is_fav = self.assets.favorites.contains(&fav_id);
                                        if widgets::tool_button(ui, if is_fav { "★" } else { "☆" }, is_fav, "Toggle favorite") {
                                            toggle_favorite(&mut self.assets.favorites, &fav_id);
                                        }
                                    });
                                });
                                micro_label(ui, &tag, accent);
                                ui.add_space(6.0);
                                if let Some(ci) = custom_sel {
                                    let emitter_count = self.custom_parts.parts[ci].emitters.len();
                                    micro_label(ui, &format!("SAVED CUSTOM PART · {} EMITTER(S) · CUSTOM_PARTS.JSON", emitter_count), MUTED);
                                    ui.add_space(4.0);
                                    if ui
                                        .add_sized([right_w - 6.0, 22.0], egui::Button::new(RichText::new("REMOVE CUSTOM PART").font(font_mono(9.0)).color(RED)).fill(BG_SURFACE).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(4)))
                                        .clicked()
                                    {
                                        pending_remove_custom = Some(self.custom_parts.parts[ci].id.clone());
                                    }
                                } else {
                                    micro_label(ui, "BUILT-IN PART · COMPOSE MODE", MUTED);
                                }
                                ui.add_space(4.0);
                                ui.horizontal(|ui| {
                                    for (m, lbl) in [(ComposeMode::Append, "APPEND"), (ComposeMode::Replace, "REPLACE"), (ComposeMode::New, "NEW")] {
                                        if widgets::tool_button(ui, lbl, self.assets.compose_mode == m, "") {
                                            self.assets.compose_mode = m;
                                        }
                                    }
                                });
                                ui.add_space(4.0);
                                widgets::slider_row(ui, "Size Scale", &mut self.assets.compose_opts.scale, 0.35..=2.5, "×", 2);
                                widgets::slider_row(ui, "Emissive Mult", &mut self.assets.compose_opts.emissive, 0.25..=2.5, "×", 2);
                                widgets::slider_row(ui, "Start Delay", &mut self.assets.compose_opts.start_delay, 0.0..=3.0, " s", 2);
                                ui.add_space(6.0);
                                let btn_lbl = match self.assets.compose_mode {
                                    ComposeMode::Append => "+ APPEND TO EFFECT",
                                    ComposeMode::Replace => "REPLACE SELECTED",
                                    ComposeMode::New => "START NEW FROM PART",
                                };
                                if widgets::primary_button_sized(ui, Vec2::new(right_w - 6.0, 28.0), btn_lbl) {
                                    if let Some(ci) = custom_sel {
                                        pending_custom = Some((ci, self.assets.compose_mode, self.assets.compose_opts));
                                    } else {
                                        pending_part = Some((self.assets.selected_part.min(PARTS.len() - 1), self.assets.compose_mode, self.assets.compose_opts));
                                    }
                                }
                            }
                            _ => {
                                let tex_sel = self.assets.selected_texture.filter(|i| *i < self.textures.entries.len());
                                if self.assets.modal_sprite_kind == 1 && tex_sel.is_some() {
                                    let t = &self.textures.entries[tex_sel.unwrap_or(0)];
                                    preview_panel(ui, right_w - 6.0, 152.0, &format!("texture:{}", t.alias), CYAN, &self.thumbs);
                                    ui.add_space(6.0);
                                    ui.label(RichText::new(&t.alias).font(font_ui(14.0)).color(TEXT).strong());
                                    micro_label(ui, &format!("{} · {}", t.badge(), t.detail().to_uppercase()), CYAN);
                                    ui.add_space(8.0);
                                    let target_name = self.selected.as_deref().and_then(|id| self.doc.emitter(id)).map(|e| e.name.clone()).unwrap_or_else(|| "None".to_string());
                                    micro_label(ui, &format!("TARGET EMITTER // {}", target_name.to_uppercase()), TEXT2);
                                    ui.add_space(6.0);
                                    if widgets::primary_button_sized(ui, Vec2::new(right_w - 6.0, 28.0), "BIND TEXTURE TO EMITTER") {
                                        pending_texture = Some(t.alias.clone());
                                    }
                                    ui.add_space(4.0);
                                    if ui
                                        .add_sized([right_w - 6.0, 24.0], egui::Button::new(RichText::new("UNBIND EMITTER").font(font_mono(9.5)).color(TEXT2)).fill(BG_SURFACE).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(4)))
                                        .clicked()
                                    {
                                        pending_unbind = true;
                                    }
                                    ui.add_space(4.0);
                                    if ui
                                        .add_sized([right_w - 6.0, 24.0], egui::Button::new(RichText::new("REMOVE FROM PROJECT").font(font_mono(9.5)).color(RED)).fill(BG_SURFACE).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(4)))
                                        .clicked()
                                    {
                                        pending_remove_texture = Some(t.alias.clone());
                                    }
                                    ui.add_space(8.0);
                                    micro_label(ui, "Sprite = random atlas frame per particle · flipbook = frames mapped over particle lifetime.", MUTED);
                                } else {
                                    let si = self.assets.selected_sprite.min(SPRITE_ASSETS.len() - 1);
                                    let s = &SPRITE_ASSETS[si];
                                    self.thumbs.request_sprite(s);
                                    preview_panel(ui, right_w - 6.0, 152.0, &format!("sprite:{}", s.id), CYAN, &self.thumbs);
                                    ui.add_space(6.0);
                                    ui.label(RichText::new(s.shape.label()).font(font_ui(14.0)).color(TEXT).strong());
                                    micro_label(ui, &format!("PROCEDURAL WGSL · {}", s.tagline.to_uppercase()), CYAN);
                                    ui.add_space(10.0);
                                    let target_name = self.selected.as_deref().and_then(|id| self.doc.emitter(id)).map(|e| e.name.clone()).unwrap_or_else(|| "None".to_string());
                                    micro_label(ui, &format!("TARGET EMITTER // {}", target_name.to_uppercase()), TEXT2);
                                    ui.add_space(6.0);
                                    if widgets::primary_button_sized(ui, Vec2::new(right_w - 6.0, 28.0), "APPLY SPRITE TO EMITTER") {
                                        pending_sprite = Some(s.shape);
                                    }
                                    ui.add_space(8.0);
                                    micro_label(ui, "Click any HDR palette on the left to apply its gradient, blend mode & emissive immediately.", MUTED);
                                }
                            }
                        }
                    });
                });
            });

        if let Some(pi) = pending_preset {
            self.load_preset(ctx, pi);
            self.show_asset_library = false;
        } else if let Some((pi, mode, opts)) = pending_part {
            self.apply_library_part(ctx, pi, mode, opts);
        } else if let Some((ci, mode, opts)) = pending_custom {
            self.apply_custom_library_part(ctx, ci, mode, opts);
        } else if let Some(shape) = pending_sprite {
            self.apply_sprite_to_selected(shape);
        } else if let Some(alias) = pending_texture {
            self.apply_texture_to_selected(&alias);
        } else if pending_unbind {
            self.unbind_selected_texture();
        } else if let Some(id) = pending_remove_custom {
            self.remove_custom_part(&id);
        } else if let Some(alias) = pending_remove_texture {
            self.remove_texture(ctx, &alias);
        } else if let Some(pal_idx) = pending_palette {
            self.apply_palette_to_selected(pal_idx);
        }
        if open_import {
            self.textures.open_import(String::new());
        }
        if !open {
            self.show_asset_library = false;
        }
    }

    // -----------------------------------------------------------------------
    // Modals: PNG sprite / flipbook import & save custom part
    // -----------------------------------------------------------------------

    fn texture_import_modal(&mut self, ctx: &egui::Context) {
        if !self.textures.import.open {
            return;
        }
        let mut open = true;
        let mut confirm = false;
        let mut cancel = false;
        egui::Window::new("IMPORT PNG // SPRITE OR FLIPBOOK")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(Align2::CENTER_CENTER, Vec2::ZERO)
            .frame(egui::Frame::NONE.fill(BG_PANEL).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(6)).inner_margin(Margin::same(14)))
            .show(ctx, |ui| {
                ui.set_width(460.0);
                micro_label(ui, "PNG FILE // ABSOLUTE OR WORKSPACE-RELATIVE PATH", MUTED);
                ui.add(egui::TextEdit::singleline(&mut self.textures.import.path).hint_text("C:/art/spark_4x4.png").desired_width(f32::INFINITY).font(font_mono(10.0)));
                ui.add_space(8.0);
                ui.horizontal(|ui| {
                    micro_label(ui, "ALIAS", MUTED);
                    ui.add(egui::TextEdit::singleline(&mut self.textures.import.alias).hint_text("spark_atlas").desired_width(180.0).font(font_mono(10.0)));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if widgets::tool_button(ui, "FLIPBOOK", self.textures.import.flipbook, "Lifetime-mapped flipbook frames (off = random atlas frame per particle)") {
                            self.textures.import.flipbook = !self.textures.import.flipbook;
                        }
                    });
                });
                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    micro_label(ui, "ATLAS GRID", MUTED);
                    ui.add(egui::DragValue::new(&mut self.textures.import.cols).speed(1.0).range(1..=16).prefix("cols "));
                    ui.add(egui::DragValue::new(&mut self.textures.import.rows).speed(1.0).range(1..=16).prefix("rows "));
                    micro_label(ui, &format!("{} FRAME(S)", self.textures.import.cols.clamp(1, 16) * self.textures.import.rows.clamp(1, 16)), TEXT2);
                });
                ui.add_space(6.0);
                micro_label(ui, &format!("MODE // {}", if self.textures.import.flipbook { "FLIPBOOK · FRAMES ADVANCE OVER PARTICLE LIFETIME" } else { "SPRITE · RANDOM ATLAS FRAME PER PARTICLE" }), CYAN);
                ui.add_space(4.0);
                micro_label(ui, "The PNG is copied to textures/<alias>.png and registered in the document's assets.", MUTED);
                if !self.textures.import.error.is_empty() {
                    ui.add_space(6.0);
                    ui.label(RichText::new(&self.textures.import.error).font(font_mono(9.5)).color(RED));
                }
                ui.add_space(10.0);
                ui.horizontal(|ui| {
                    if widgets::primary_button_sized(ui, Vec2::new(150.0, 28.0), "IMPORT TEXTURE") {
                        confirm = true;
                    }
                    if ui.add_sized([90.0, 28.0], egui::Button::new(RichText::new("CANCEL").font(font_mono(10.0)).color(TEXT2)).fill(BG_SURFACE).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(4))).clicked() {
                        cancel = true;
                    }
                });
            });
        if confirm {
            let device = self.sim.device().clone();
            let queue = self.sim.queue().clone();
            let res = self.textures.confirm_import(&mut self.doc, ctx, &mut self.thumbs, &mut self.renderer, &device, &queue);
            match res {
                Ok(msg) => {
                    self.dirty = true;
                    self.set_status(msg);
                }
                Err(e) => self.textures.import.error = e,
            }
        }
        if cancel || !open {
            self.textures.import.open = false;
            self.textures.import.error.clear();
        }
    }

    fn save_part_modal(&mut self, ctx: &egui::Context) {
        if !self.save_part.open {
            return;
        }
        let mut open = true;
        let mut confirm = false;
        let mut cancel = false;
        egui::Window::new("SAVE AS CUSTOM PART // LIBRARY")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(Align2::CENTER_CENTER, Vec2::ZERO)
            .frame(egui::Frame::NONE.fill(BG_PANEL).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(6)).inner_margin(Margin::same(14)))
            .show(ctx, |ui| {
                ui.set_width(420.0);
                micro_label(ui, "PART NAME", MUTED);
                ui.add(egui::TextEdit::singleline(&mut self.save_part.name).hint_text("Ember Helix").desired_width(f32::INFINITY).font(font_ui(12.5)));
                ui.add_space(8.0);
                micro_label(ui, "CATEGORY", MUTED);
                ui.horizontal_wrapped(|ui| {
                    ui.spacing_mut().item_spacing.x = 4.0;
                    for cat in PartCategory::SAVE_CATEGORIES {
                        if widgets::tool_button(ui, cat.label(), self.save_part.category == cat, "") {
                            self.save_part.category = cat;
                        }
                    }
                });
                ui.add_space(8.0);
                micro_label(ui, "SOURCE EMITTERS", MUTED);
                ui.horizontal(|ui| {
                    let sel_name = self.selected.as_deref().and_then(|id| self.doc.emitter(id)).map(|e| e.name.clone()).unwrap_or_else(|| "None".to_string());
                    if widgets::tool_button(ui, "SELECTED", !self.save_part.use_all, "Save only the selected emitter") {
                        self.save_part.use_all = false;
                    }
                    if widgets::tool_button(ui, "ALL ENABLED", self.save_part.use_all, "Save every enabled emitter as one reusable multi-emitter part") {
                        self.save_part.use_all = true;
                    }
                    let src = if self.save_part.use_all { format!("{} EMITTERS", self.doc.enabled_emitters().len()) } else { sel_name.to_uppercase() };
                    micro_label(ui, &src, TEXT2);
                });
                ui.add_space(6.0);
                micro_label(ui, "Stored in custom_parts.json · listed under Parts with a CUSTOM badge · bind textures after appending.", MUTED);
                if !self.save_part.error.is_empty() {
                    ui.add_space(6.0);
                    ui.label(RichText::new(&self.save_part.error).font(font_mono(9.5)).color(RED));
                }
                ui.add_space(10.0);
                ui.horizontal(|ui| {
                    if widgets::primary_button_sized(ui, Vec2::new(150.0, 28.0), "SAVE PART") {
                        confirm = true;
                    }
                    if ui.add_sized([90.0, 28.0], egui::Button::new(RichText::new("CANCEL").font(font_mono(10.0)).color(TEXT2)).fill(BG_SURFACE).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(4))).clicked() {
                        cancel = true;
                    }
                });
            });
        if confirm {
            self.confirm_save_part();
        }
        if cancel || !open {
            self.save_part.open = false;
        }
    }

    fn ai_settings_modal(&mut self, ctx: &egui::Context) {
        if !self.ai.show_settings {
            return;
        }
        let mut open = true;
        egui::Window::new("AI // API SETTINGS")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(Align2::CENTER_CENTER, Vec2::ZERO)
            .frame(egui::Frame::NONE.fill(BG_PANEL).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(6)).inner_margin(Margin::same(14)))
            .show(ctx, |ui| {
                ui.set_width(440.0);
                micro_label(ui, "ENVIRONMENT VARIABLES // READ AT WORKER LAUNCH", MUTED);
                ui.add_space(6.0);
                for key in AI_ENV_KEYS {
                    let set = std::env::var(key).map(|v| !v.trim().is_empty()).unwrap_or(false);
                    ui.horizontal(|ui| {
                        micro_label(ui, key, TEXT2);
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if key == "WANGA_AI_API_KEY" {
                                if set {
                                    pill(ui, "SET · HIDDEN", GREEN, Color32::from_rgb(0x12, 0x2C, 0x26));
                                } else {
                                    pill(ui, "NOT SET", AMBER, Color32::from_rgb(0x33, 0x2A, 0x15));
                                }
                            } else if set {
                                pill(ui, "SET", GREEN, Color32::from_rgb(0x12, 0x2C, 0x26));
                            } else {
                                pill(ui, "NOT SET", MUTED, BG_SURFACE);
                            }
                        });
                    });
                }
                ui.add_space(6.0);
                micro_label(ui, "Keys stay in environment variables. They are never stored in .wfx.json, logs, or prompts.", MUTED);
                ui.add_space(8.0);
                section_header(ui, "MCP & LIVE ENGINE BRIDGES");
                micro_label(ui, "Offline Prompt-to-VFX & Prompt-to-Material synthesis run locally with zero API key.", TEXT2);
                ui.add_space(4.0);
                micro_label(ui, "Run `wanga mcp` for the 19-tool stdio JSON-RPC 2.0 MCP server.", MUTED);
                ui.add_space(4.0);
                for (engine, addr) in [("UNREAL 5", "127.0.0.1:47701"), ("UNITY", "127.0.0.1:47702"), ("GODOT 4", "127.0.0.1:47703")] {
                    ui.horizontal(|ui| {
                        micro_label(ui, engine, TEXT2);
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            micro_label(ui, addr, CYAN);
                        });
                    });
                }
            });
        if !open {
            self.ai.show_settings = false;
        }
    }

    // -----------------------------------------------------------------------
    // Shortcuts window
    // -----------------------------------------------------------------------

    fn shortcuts_window(&mut self, ctx: &egui::Context) {
        if !self.show_shortcuts {
            return;
        }
        let mut open = true;
        egui::Window::new("SHORTCUTS // STUDIO")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(Align2::CENTER_CENTER, Vec2::ZERO)
            .frame(egui::Frame::NONE.fill(BG_PANEL).stroke(Stroke::new(1.0, BORDER)).corner_radius(CornerRadius::same(6)).inner_margin(Margin::same(16)))
            .show(ctx, |ui| {
                for (k, v) in [
                    ("Space", "Play / pause timeline"),
                    ("Home", "Jump to frame 0"),
                    ("1 – 5", "Switch workspace (04 = Material Lab)"),
                    ("Q / W / R", "Select / Move / Scale tool"),
                    ("F / G / H / L", "Frame emitter / Grid / Hide emitter / Auto-layout graph"),
                    ("Ctrl + Z / Shift+Z", "Undo / Redo (Ctrl + Y also works)"),
                    ("Ctrl + S / Ctrl + E", "Save .wfx.json / Quick export manifest"),
                    ("F1", "Toggle this shortcuts & accessibility window"),
                    ("Drag 3D Gizmo", "Translate or scale selected emitter directly in 3D"),
                    ("Click X / Y / Z", "Snap camera to axis in orientation gizmo"),
                    ("Drag / Scroll", "Orbit & zoom camera (RMB in Material Lab relights key)"),
                    ("Drag / Cut Wires", "Rewire node pins; right-click wire to cut"),
                    ("Drag Sequencer", "Scrub ruler or trim emitter start/end handles"),
                ] {
                    ui.horizontal(|ui| {
                        pill(ui, k, TEXT, BG_SURFACE);
                        ui.label(RichText::new(v).font(font_ui(11.5)).color(TEXT2));
                    });
                }
                ui.add_space(8.0);
                section_header(ui, "ACCESSIBILITY");
                if widgets::toggle_pill(ui, &mut self.high_contrast, "High-contrast panel borders") {
                    ctx.all_styles_mut(|s| {
                        let bd = if self.high_contrast { Color32::from_rgb(0x64, 0x74, 0x8B) } else { BORDER };
                        s.visuals.window_stroke = Stroke::new(1.0, bd);
                        s.visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, bd);
                    });
                }
                if widgets::toggle_pill(ui, &mut self.reduced_motion, "Reduced UI motion") {
                    let anim = if self.reduced_motion { 0.0 } else { 0.083 };
                    ctx.all_styles_mut(|s| s.animation_time = anim);
                    if self.reduced_motion {
                        self.material_lab.animate = false;
                    }
                }
                ui.add_space(4.0);
                micro_label(ui, &format!("GPU // {}", self.adapter_name.to_uppercase()), MUTED);
            });
        if !open {
            self.show_shortcuts = false;
        }
    }
}

impl eframe::App for StudioApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        let now = Instant::now();
        let wall_dt = now.duration_since(self.last_frame).as_secs_f32().max(0.0001);
        self.last_frame = now;
        self.wall_time += wall_dt;
        let inst_fps = 1.0 / wall_dt.min(0.25);
        self.fps_smooth = self.fps_smooth * 0.9 + inst_fps * 0.1;
        // Baseline for this frame's undo transaction (compared again after the UI runs).
        // PNG import mutates `doc.assets` inside a modal, so it must be part of the same
        // frame transaction; otherwise undo after an import cannot return to the old assets.
        let snap = self.snapshot();
        self.history.begin_frame(snap);

        // Keyboard shortcuts (ignored while typing).
        if !ctx.wants_keyboard_input() {
            let (space, home, save, export, help, undo, redo, key_f, key_g, key_h, key_l, tool_keys, digits) = ctx.input(|i| {
                let cmd = i.modifiers.command;
                let digits: Vec<usize> = [egui::Key::Num1, egui::Key::Num2, egui::Key::Num3, egui::Key::Num4, egui::Key::Num5]
                    .iter()
                    .enumerate()
                    .filter(|(_, k)| i.key_pressed(**k) && !cmd)
                    .map(|(idx, _)| idx)
                    .collect();
                let tool_keys: Vec<VpTool> = [(egui::Key::Q, VpTool::Select), (egui::Key::W, VpTool::Move), (egui::Key::R, VpTool::Scale)]
                    .into_iter()
                    .filter(|(k, _)| i.key_pressed(*k) && !cmd)
                    .map(|(_, t)| t)
                    .collect();
                let undo = cmd && !i.modifiers.shift && i.key_pressed(egui::Key::Z);
                let redo = cmd && ((i.modifiers.shift && i.key_pressed(egui::Key::Z)) || i.key_pressed(egui::Key::Y));
                (
                    i.key_pressed(egui::Key::Space),
                    i.key_pressed(egui::Key::Home),
                    cmd && i.key_pressed(egui::Key::S),
                    cmd && i.key_pressed(egui::Key::E),
                    i.key_pressed(egui::Key::F1),
                    undo,
                    redo,
                    !cmd && i.key_pressed(egui::Key::F),
                    !cmd && i.key_pressed(egui::Key::G),
                    !cmd && i.key_pressed(egui::Key::H),
                    !cmd && i.key_pressed(egui::Key::L),
                    tool_keys,
                    digits,
                )
            });
            if space {
                self.playing = !self.playing;
            }
            if home {
                self.time = 0.0;
                self.sim.reset();
            }
            if save {
                self.save_doc();
            }
            if export {
                self.export_doc();
            }
            if help {
                self.show_shortcuts = !self.show_shortcuts;
            }
            if undo {
                self.undo(ctx);
            }
            if redo {
                self.redo(ctx);
            }
            if key_f {
                if let Some(em) = self.selected.as_deref().and_then(|id| self.doc.emitter(id)) {
                    self.camera.target = em.origin;
                    self.camera.distance = 5.4;
                    self.set_status(format!("FRAMED {}", em.name.to_uppercase()));
                }
            }
            if key_g {
                self.vp.show_grid = !self.vp.show_grid;
            }
            if key_h {
                if let Some(id) = self.selected.clone() {
                    if let Some(msg) = self.doc.emitter_mut(&id).map(|em| {
                        em.visible = !em.visible;
                        format!("{} {}", em.name.to_uppercase(), if em.visible { "VISIBLE" } else { "HIDDEN" })
                    }) {
                        self.dirty = true;
                        self.set_status(msg);
                    }
                }
            }
            if key_l {
                if let Some(id) = self.selected.clone() {
                    if let Some(em) = self.doc.emitter(&id) {
                        let layout = self.graph.layouts.entry(id).or_insert_with(|| crate::graph::EmitterGraphLayout::new(em));
                        layout.auto_layout(em);
                        self.graph.fit_pending = true;
                        self.set_status("GRAPH AUTO-LAYOUT APPLIED");
                    }
                }
            }
            for t in tool_keys {
                self.vp.tool = t;
            }
            for d in digits {
                let m = WorkspaceMode::ALL[d].0;
                self.set_mode(m);
            }
        }

        // Drop a PNG onto the window to open the texture import modal pre-filled.
        let dropped_png: Option<String> = ctx.input(|i| {
            i.raw.dropped_files.iter().filter_map(|f| f.path.as_ref()).map(|p| p.to_string_lossy().into_owned()).find(|p| p.to_lowercase().ends_with(".png"))
        });
        if let Some(path) = dropped_png {
            self.textures.open_import(path);
        }

        // Advance playback clock.
        if self.playing {
            let dt = wall_dt.clamp(0.0005, 0.05);
            self.time += dt * self.speed;
            let dur = self.doc.duration_sec.max(0.05);
            if self.time >= dur {
                if self.doc.looping {
                    self.time = self.time % dur;
                } else {
                    self.time = (dur - 1.0 / self.doc.fps.max(1) as f32).max(0.0);
                    self.playing = false;
                }
            }
        }
        if !self.status.is_empty() && self.wall_time - self.status_at > 4.5 {
            self.status.clear();
        }

        // GPU sim sync + render (or Material Lab GPU render when in 04/ MATERIAL LAB).
        if self.mode == WorkspaceMode::MaterialLab {
            let t0 = Instant::now();
            self.material_lab.tick_and_render(ctx, &self.rs, wall_dt.clamp(0.0005, 0.05));
            self.gpu_ms = t0.elapsed().as_secs_f32() * 1000.0;
        } else {
            self.sync_and_render(ctx);
            // Pump at most one lazy GPU thumbnail per frame so gallery cards render crisp real VFX.
            self.thumbs.pump_one(ctx, self.sim.device(), self.sim.queue());
        }

        // Apply UI zoom factor cleanly once pointer drag settles so the slider never fights the cursor.
        if (self.ui_zoom - self.applied_ui_zoom).abs() > 0.005 && !ctx.is_using_pointer() {
            self.applied_ui_zoom = self.ui_zoom;
            ctx.set_zoom_factor(self.ui_zoom);
        }

        // Poll alive counts periodically (and immediately after scrubs while paused).
        if self.wall_time - self.last_alive_poll > 0.5 || (!self.playing && (self.time - self.time_at_last_poll).abs() > 0.05) {
            self.poll_alive();
        }

        // Rebuild the dock preset when the window crosses the compact breakpoint (e.g. at the
        // 1120x680 minimum size) so the side columns keep usable widths.
        let want_compact = ctx.screen_rect().width() < COMPACT_WIDTH;
        if want_compact != self.compact_layout {
            self.compact_layout = want_compact;
            self.dock = build_dock(self.mode, want_compact);
            self.graph.fit_pending = true;
        }

        // Top chrome.
        egui::TopBottomPanel::top("chrome").frame(egui::Frame::NONE.fill(BG_SHELL)).show(ctx, |ui| self.top_bar(ui));

        // Docked workspace (leaf collapse/minimize buttons enabled).
        let style = dock_style(ctx);
        let mut dock = std::mem::replace(&mut self.dock, DockState::new(vec![Tab::Viewport]));
        egui::CentralPanel::default().frame(egui::Frame::NONE.fill(BG_CANVAS)).show(ctx, |ui| {
            let mut viewer = Viewer { app: self };
            DockArea::new(&mut dock)
                .id(egui::Id::new("wanga_dock"))
                .style(style)
                .show_close_buttons(false)
                .show_add_buttons(false)
                .show_leaf_close_all_buttons(false)
                .show_leaf_collapse_buttons(true)
                .draggable_tabs(true)
                .show_inside(ui, &mut viewer);
        });
        self.dock = dock;

        self.asset_library_modal(ctx);
        self.ai_settings_modal(ctx);
        self.shortcuts_window(ctx);
        self.texture_import_modal(ctx);
        self.save_part_modal(ctx);
        // Record any document / parameter edits from this frame (coalescing pointer drags).
        self.commit_frame_change(ctx.input(|i| i.pointer.any_down()));

        if self.playing
            || !self.status.is_empty()
            || self.dirty
            || self.thumbs.has_pending()
            || (self.mode == WorkspaceMode::MaterialLab && (self.material_lab.animate || self.material_lab.has_pending_thumbs()))
        {
            ctx.request_repaint();
        }
    }
}


struct Viewer<'a> {
    app: &'a mut StudioApp,
}

impl<'a> egui_dock::TabViewer for Viewer<'a> {
    type Tab = Tab;

    fn title(&mut self, tab: &mut Tab) -> egui::WidgetText {
        tab.title().into()
    }

    fn ui(&mut self, ui: &mut Ui, tab: &mut Tab) {
        match tab {
            Tab::Viewport => self.app.viewport_tab(ui),
            Tab::Hierarchy => {
                let h = show_hierarchy(ui, &mut self.app.doc, &mut self.app.selected, &mut self.app.solo, &mut self.app.hierarchy);
                if h.add_emitter {
                    match add_emitter_to_doc(&mut self.app.doc) {
                        Ok(msg) => {
                            if let Some(em) = self.app.doc.emitters().last() {
                                self.app.selected = Some(em.id.clone());
                            }
                            self.app.graph.fit_pending = true;
                            self.app.on_doc_edited(Some(msg));
                        }
                        Err(e) => self.app.set_status(e),
                    }
                } else if h.changed {
                    self.app.dirty = true;
                }
            }
            Tab::Assets => {
                let action = show_assets(ui, &self.app.doc, &mut self.app.assets, &mut self.app.thumbs, &self.app.custom_parts, &self.app.textures);
                let ctx = ui.ctx().clone();
                self.app.handle_library_action(&ctx, action);
            }
            Tab::Inspector => {
                let act = show_inspector(ui, &mut self.app.doc, &self.app.selected, &mut self.app.solo, &mut self.app.params, &mut self.app.inspector);
                if act.save_part {
                    self.app.open_save_part();
                }
                if let Some(mat_id) = act.open_material_lab {
                    let sel = self.app.selected.clone();
                    let saved = sel.as_deref().and_then(|id| self.app.doc.emitter(id)).map(|e| {
                        (e.renderer.material_wgsl.clone(), e.renderer.material_optical.clone())
                    });
                    let (wgsl, optical) = saved.unwrap_or((None, None));
                    let device = self.app.rs.device.clone();
                    self.app.material_lab.load_from_emitter(
                        &device,
                        sel.as_deref(),
                        &mat_id,
                        wgsl.as_deref(),
                        optical.as_ref(),
                    );
                    self.app.set_mode(WorkspaceMode::MaterialLab);
                    self.app.set_status(format!("OPENED {} IN MATERIAL LAB", mat_id.to_uppercase()));
                }
                if act.sim_dirty {
                    self.app.on_doc_edited(None);
                } else if act.changed {
                    self.app.dirty = true;
                }
            }
            Tab::NodeGraph => {
                let res = show_graph(ui, &mut self.app.doc, &mut self.app.selected, &mut self.app.graph);
                if res.select_changed {
                    self.app.inspector.stop_selected = 0;
                }
                if res.changed {
                    self.app.on_doc_edited(res.status);
                }
            }
            Tab::NodePalette => {
                let res = show_node_palette(ui, &mut self.app.doc, &mut self.app.selected, &mut self.app.graph);
                if res.changed {
                    self.app.on_doc_edited(res.status);
                } else if let Some(msg) = res.status {
                    self.app.set_status(msg);
                }
            }
            Tab::ParticleLab => {
                let res = show_particle_lab(
                    ui,
                    &mut self.app.doc,
                    &self.app.alive,
                    self.app.alive_total,
                    self.app.renderer.last_stats,
                    &mut self.app.scalability_tier,
                    &mut self.app.selected,
                    &mut self.app.solo,
                    &mut self.app.particle_lab,
                );
                if res.sim_dirty {
                    self.app.on_doc_edited(res.status);
                } else if res.changed {
                    self.app.dirty = true;
                    if let Some(msg) = res.status {
                        self.app.set_status(msg);
                    }
                } else if let Some(msg) = res.status {
                    self.app.set_status(msg);
                }
            }
                                Tab::Sequencer => {
                let action = egui::ScrollArea::vertical()
                    .auto_shrink([false, false])
                    .show(ui, |ui| show_sequencer(ui, &mut self.app.doc, self.app.time, &mut self.app.playing, &self.app.selected, &mut self.app.seq))
                    .inner;
                if let Some(t) = action.seek {
                    self.app.time = t;
                }
                if let Some(id) = action.select {
                    self.app.selected = Some(id);
                    self.app.inspector.stop_selected = 0;
                }
                if action.loop_changed {
                    // LOOP is stored in doc.looping (undo snapshots pick it up); no sim rebuild.
                    self.app.dirty = true;
                }
                if action.changed {
                    self.app.on_doc_edited(None);
                }
            }
            Tab::CurveEditor => {
                let res = show_curve_editor(ui, &mut self.app.doc, &self.app.selected, &mut self.app.curve_editor);
                if let Some(t) = res.seek {
                    self.app.time = t;
                }
                if res.sim_dirty {
                    self.app.on_doc_edited(None);
                } else if res.changed {
                    self.app.dirty = true;
                }
            }
            Tab::MaterialLibrary => {
                let act = self.app.material_lab.show_library(ui);
                apply_material_action(self.app, act);
            }
            Tab::MaterialViewport => {
                let rs = self.app.rs.clone();
                let act = self.app.material_lab.show_viewport(ui, &rs);
                apply_material_action(self.app, act);
            }
            Tab::MaterialInspector => {
                let rs = self.app.rs.clone();
                let act = self.app.material_lab.show_inspector(ui, &rs);
                apply_material_action(self.app, act);
            }
            Tab::Ai => {
                let act = show_ai(ui, &mut self.app.ai, &self.app.doc, &self.app.selected);
                if let Some(prompt) = act.vfx_prompt {
                    match synthesize_effect_from_prompt(&prompt) {
                        Ok((doc, summary)) => {
                            self.app.params = ParamStore::from_defs(&doc.parameters);
                            self.app.selected = doc.enabled_emitters().first().map(|e| e.id.clone());
                            self.app.solo = None;
                            self.app.doc = doc;
                            self.app.doc_path = None;
                            self.app.time = 1.15f32.min(self.app.doc.duration_sec);
                            self.app.material_lab.bound_emitter = None;
                            self.app.graph.layouts.clear();
                            self.app.graph.fit_pending = true;
                            let ctx = ui.ctx().clone();
                            self.app.sync_textures_from_doc(&ctx);
                            self.app.on_doc_edited(Some(summary));
                        }
                        Err(e) => self.app.set_status(format!("PROMPT FAILED · {e}")),
                    }
                }
                if let Some(prompt) = act.material_prompt {
                    let device = self.app.rs.device.clone();
                    let msg = self.app.material_lab.apply_prompt(&device, &prompt);
                    self.app.set_mode(WorkspaceMode::MaterialLab);
                    self.app.set_status(msg);
                }
                if let Some(msg) = act.status {
                    self.app.set_status(msg);
                }
            }
        }
    }

    fn closeable(&mut self, _tab: &mut Tab) -> bool {
        false
    }

    fn allowed_in_windows(&self, _tab: &mut Tab) -> bool {
        false
    }

    fn scroll_bars(&self, _tab: &Tab) -> [bool; 2] {
        [false, false]
    }
}

// ---------------------------------------------------------------------------
// Workspace layouts
// ---------------------------------------------------------------------------

/// egui_dock split contract (verified against 0.16 source):
/// - `split_right(p, f, new) -> [old_left (f), new_right (1-f)]`
/// - `split_left(p, f, new)  -> [old_right (1-f), new_left (f)]`
/// - `split_below(p, f, new) -> [old_top (f), new_bottom (1-f)]`
/// - `split_above(p, f, new) -> [old_bottom (1-f), new_top (f)]`
fn build_dock(mode: WorkspaceMode, compact: bool) -> DockState<Tab> {
    match mode {
        WorkspaceMode::Viewport => {
            let mut dock = DockState::new(vec![Tab::Viewport]);
            let tree = dock.main_surface_mut();
            if compact {
                // Compact (<1280 px): left_region 68% | right_col 32% (Inspector 60% / AI 40%).
                // left_region: top 62% [left_col 25% of 68% ≈ 17% of window (Hierarchy 48% / Assets 52%) | Viewport 75%] / bottom 38% [Node Graph 42% | Sequencer 58%].
                let [left_region, right_col] = tree.split_right(NodeIndex::root(), 0.68, vec![Tab::Inspector]);
                let [_inspector, _ai] = tree.split_below(right_col, 0.60, vec![Tab::Ai]);
                let [center_region, seq] = tree.split_below(left_region, 0.62, vec![Tab::Sequencer]);
                let [_seq, _graph] = tree.split_left(seq, 0.42, vec![Tab::NodeGraph]);
                let [_center, left_col] = tree.split_left(center_region, 0.25, vec![Tab::Hierarchy]);
                let [_h, _a] = tree.split_below(left_col, 0.48, vec![Tab::Assets]);
            } else {
                // Wide: root left_region 78% | right_col 22% (Inspector 63% / AI 37%).
                // left_region: top 64% [left_col 23% ≈ 18% of window (Hierarchy 48% / Assets 52%) | Viewport 77%] / bottom 36% [Node Graph 44% | Sequencer 56%], spanning under left_col + Viewport.
                let [left_region, right_col] = tree.split_right(NodeIndex::root(), 0.78, vec![Tab::Inspector]);
                let [_inspector, _ai] = tree.split_below(right_col, 0.63, vec![Tab::Ai]);
                let [center_region, seq] = tree.split_below(left_region, 0.64, vec![Tab::Sequencer]);
                let [_seq, _graph] = tree.split_left(seq, 0.44, vec![Tab::NodeGraph]);
                let [_center, left_col] = tree.split_left(center_region, 0.23, vec![Tab::Hierarchy]);
                let [_h, _a] = tree.split_below(left_col, 0.48, vec![Tab::Assets]);
            }
            dock
        }
        WorkspaceMode::NodeGraph => {
            let mut dock = DockState::new(vec![Tab::NodeGraph]);
            let tree = dock.main_surface_mut();
            if compact {
                let [graph, inspector] = tree.split_right(NodeIndex::root(), 0.68, vec![Tab::Inspector]);
                let [_inspector, _ai] = tree.split_below(inspector, 0.58, vec![Tab::Ai]);
                let [_graph, left] = tree.split_left(graph, 0.34, vec![Tab::Viewport]);
                let [_vp, _pal] = tree.split_below(left, 0.48, vec![Tab::NodePalette, Tab::Hierarchy]);
            } else {
                // Wide: Left = PiP Viewport + Node Palette · Center = Maximized Node Graph · Right = Inspector + AI.
                let [graph, inspector] = tree.split_right(NodeIndex::root(), 0.76, vec![Tab::Inspector]);
                let [_inspector, _ai] = tree.split_below(inspector, 0.62, vec![Tab::Ai]);
                let [_graph, left] = tree.split_left(graph, 0.31, vec![Tab::Viewport]);
                let [_vp, _pal] = tree.split_below(left, 0.45, vec![Tab::NodePalette, Tab::Hierarchy]);
            }
            dock
        }
        WorkspaceMode::ParticleLab => {
            // Dedicated Particle Lab: Large 3D Viewport top · Emitter Stack & GPU Profiler bottom · Inspector right.
            let mut dock = DockState::new(vec![Tab::Viewport]);
            let tree = dock.main_surface_mut();
            let [main, _inspector] = tree.split_right(NodeIndex::root(), if compact { 0.68 } else { 0.76 }, vec![Tab::Inspector]);
            let [_vp, _lab] = tree.split_below(main, if compact { 0.52 } else { 0.56 }, vec![Tab::ParticleLab]);
            dock
        }
        WorkspaceMode::MaterialLab => {
            // Left: 36-Material Gallery · Center: 3D Relight / 8-Map Plate / WGSL Code · Right: Prompt-to-Shader & Optical Inspector.
            let mut dock = DockState::new(vec![Tab::MaterialViewport]);
            let tree = dock.main_surface_mut();
            let [left_center, _insp] = tree.split_right(NodeIndex::root(), if compact { 0.68 } else { 0.74 }, vec![Tab::MaterialInspector]);
            let [_center, _lib] = tree.split_left(left_center, if compact { 0.30 } else { 0.27 }, vec![Tab::MaterialLibrary]);
            dock
        }
        WorkspaceMode::Sequencer => {
            // Top: Viewport (58%) | Dedicated Curve & Audio Cue Editor (42%) · Bottom: Full-width Sequencer · Right: Inspector.
            let mut dock = DockState::new(vec![Tab::Sequencer]);
            let tree = dock.main_surface_mut();
            let [seq, _inspector] = tree.split_right(NodeIndex::root(), if compact { 0.68 } else { 0.76 }, vec![Tab::Inspector]);
            let [_seq, top] = tree.split_above(seq, if compact { 0.48 } else { 0.52 }, vec![Tab::Viewport]);
            let [_vp, _curves] = tree.split_right(top, if compact { 0.55 } else { 0.58 }, vec![Tab::CurveEditor]);
            dock
        }
    }
}

// ---------------------------------------------------------------------------
// Small chrome helpers
// ---------------------------------------------------------------------------

fn vsep_small(ui: &mut Ui) {
    let (rect, _) = ui.allocate_exact_size(Vec2::new(7.0, 12.0), Sense::hover());
    ui.painter().vline(rect.center().x, rect.top() + 2.0..=rect.bottom() - 2.0, Stroke::new(1.0, BORDER));
}

/// Rounded outline button used by the top chrome (EXPORT / SAVE).
fn paint_top_button(ui: &mut Ui, p: &egui::Painter, rect: Rect, label: &str, accent: bool, id: &'static str) -> egui::Response {
    let resp = ui.interact(rect, ui.make_persistent_id(("topbtn", id)), Sense::click());
    let (fill, stroke, fg) = if accent {
        if resp.hovered() {
            (Color32::from_rgb(0x25, 0x4D, 0x7C), Color32::from_rgb(0x7C, 0xC4, 0xFF), Color32::from_rgb(0xE4, 0xF2, 0xFF))
        } else {
            (Color32::from_rgb(0x1E, 0x3D, 0x60), FOCUS, Color32::from_rgb(0xDC, 0xEE, 0xFF))
        }
    } else if resp.hovered() {
        (Color32::from_rgb(0x31, 0x36, 0x40), FOCUS, TEXT)
    } else {
        (TOP_BTN_BG, TOP_BTN_BORDER, Color32::from_rgb(0xD2, 0xD7, 0xDF))
    };
    p.rect_filled(rect, CornerRadius::same(5), fill);
    p.rect_stroke(rect, CornerRadius::same(5), Stroke::new(1.0, stroke), StrokeKind::Inside);
    let g = p.layout_no_wrap(label.to_string(), font_mono(9.5), fg);
    p.galley(Pos2::new(rect.center().x - g.size().x * 0.5, rect.center().y - g.size().y * 0.5), g, fg);
    resp
}

/// Isometric cube glyph for the EXPLORE ASSETS button.
fn paint_cube_icon(p: &egui::Painter, c: Pos2, col: Color32) {
    let r = 6.0f32;
    let pts: Vec<Pos2> = (0..6)
        .map(|k| {
            let a = std::f32::consts::FRAC_PI_6 + k as f32 * std::f32::consts::TAU / 6.0;
            Pos2::new(c.x + a.cos() * r, c.y + a.sin() * r)
        })
        .collect();
    let s = Stroke::new(1.1, col);
    for k in 0..6 {
        p.line_segment([pts[k], pts[(k + 1) % 6]], s);
    }
    p.line_segment([pts[0], c], s);
    p.line_segment([pts[2], c], s);
    p.line_segment([pts[4], c], s);
}

/// Push a Material Lab binding into the selected emitter only when Material Lab is explicitly
/// bound to that emitter and it still uses the same material. Unchanged values are a no-op.
/// Returns true when the document changed.
fn sync_material_to_emitter(
    doc: &mut EffectDoc,
    selected: Option<&str>,
    bound: Option<&str>,
    binding: &MaterialBinding,
) -> bool {
    let (Some(sel), Some(bound_id)) = (selected, bound) else {
        return false;
    };
    if sel != bound_id {
        return false;
    }
    let Some(em) = doc.emitter_mut(sel) else {
        return false;
    };
    if em.renderer.kind != RendererKind::Mesh || em.renderer.material.as_deref() != Some(binding.material_id.as_str()) {
        return false;
    }
    let optical = binding.optical_override();
    let mut changed = false;
    if em.renderer.material_wgsl != binding.custom_wgsl {
        em.renderer.material_wgsl = binding.custom_wgsl.clone();
        changed = true;
    }
    if em.renderer.material_optical != optical {
        em.renderer.material_optical = optical;
        changed = true;
    }
    changed
}

fn apply_material_action(app: &mut StudioApp, act: MaterialLabAction) {
    if let Some(b) = act.live_sync {
        if sync_material_to_emitter(&mut app.doc, app.selected.as_deref(), app.material_lab.bound_emitter.as_deref(), &b) {
            app.dirty = true;
        }
    }
    if let Some(b) = act.bind_to_emitter {
        let Some(sel) = app.selected.clone() else {
            app.set_status("SELECT AN EMITTER TO BIND THIS MATERIAL");
            if let Some(msg) = act.status {
                app.set_status(msg);
            }
            return;
        };
        let bound_name = app.doc.emitter_mut(&sel).map(|em| {
            em.renderer.kind = RendererKind::Mesh;
            em.renderer.material = Some(b.material_id.clone());
            em.renderer.material_wgsl = b.custom_wgsl.clone();
            em.renderer.material_optical = b.optical_override();
            em.name.to_uppercase()
        });
        if let Some(name) = bound_name {
            app.material_lab.bound_emitter = Some(sel);
            app.dirty = true;
            let kind_label = if b.custom_wgsl.is_some() { "CUSTOM WGSL" } else { "MATERIAL" };
            app.set_status(format!("BOUND {kind_label} {} -> 3D MESH EMITTER {}", b.material_id.to_uppercase(), name));
        }
    }
    if let Some(msg) = act.status {
        app.set_status(msg);
    }
}

/// Display name for the open effect (`wfx_kinetic_burst_04` -> `KINETIC_BURST_04`).
fn project_label(doc: &EffectDoc) -> String {
    doc.id.trim_start_matches("wfx_").to_uppercase()
}

fn format_thousands(n: u64) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, ch) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(ch);
    }
    out
}

/// Draw a translucent HUD badge with top-left at `pos`; returns its rect.
fn badge(painter: &egui::Painter, pos: Pos2, text: &str, fg: Color32, bg: Color32) -> Rect {
    let galley = painter.layout_no_wrap(text.to_string(), font_mono(9.0), fg);
    let size = Vec2::new(galley.size().x + 14.0, 19.0);
    let rect = Rect::from_min_size(pos, size);
    painter.rect_filled(rect, CornerRadius::same(3), bg);
    painter.rect_stroke(rect, CornerRadius::same(3), Stroke::new(1.0, BORDER.gamma_multiply(0.8)), StrokeKind::Inside);
    painter.galley(rect.left_top() + Vec2::new(7.0, 3.0), galley, fg);
    rect
}

#[cfg(test)]
mod tests {
    use super::*;
    use wanga_core::ParamValue;
    use wanga_format::AssetRef;

    fn snap(emissive: f32) -> EditorSnapshot {
        let mut doc = (PRESETS[0].build)();
        if let Some(em) = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()) {
            em.renderer.emissive = emissive;
        }
        let params = ParamStore::from_defs(&doc.parameters);
        EditorSnapshot { doc, params }
    }

    #[test]
    fn undo_redo_discrete_edits_and_params_round_trip() {
        let mut hist = UndoHistory::default();
        let s0 = snap(1.0);
        let mut s1 = s0.clone();
        if let Some(em) = s1.doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()) {
            em.renderer.emissive = 3.5;
            em.renderer.material = Some("marble".into());
            em.renderer.material_wgsl = Some("fn user_surface(p: vec2<f32>, t: f32) -> Surface { var s: Surface; s.albedo = vec3<f32>(1.0); return s; }".into());
            em.renderer.material_optical = Some(wanga_format::MaterialOptical { clearcoat: 0.65, dispersion: 0.4, ..Default::default() });
        }
        if let Some(name) = s1.doc.parameters.first().map(|p| p.name.clone()) {
            s1.params.set(&name, ParamValue::F32(0.75));
        }

        // Empty stack is a no-op.
        assert!(hist.undo(s0.clone()).is_none());
        assert!(hist.redo(s0.clone()).is_none());

        // Discrete edit pushes s0 onto undo stack.
        hist.begin_frame(s0.clone());
        hist.commit_frame(&s1, false);
        assert!(hist.can_undo() && !hist.can_redo());

        // Duplicate push is deduplicated.
        hist.push(s0.clone());
        assert_eq!(hist.undo_stack.len(), 1);

        let undone = hist.undo(s1.clone()).expect("undo returns s0");
        assert_eq!(undone, s0);
        assert!(!hist.can_undo() && hist.can_redo());

        let redone = hist.redo(undone).expect("redo returns s1");
        assert_eq!(redone, s1);
        assert!(hist.can_undo() && !hist.can_redo());
    }

    #[test]
    fn undo_coalesces_pointer_drag_and_skips_noop_drag() {
        let mut hist = UndoHistory::default();
        let s0 = snap(1.0);
        let s1 = snap(2.0);
        let s2 = snap(3.0);
        let s3 = snap(4.0);

        // Multi-frame drag with pointer held -> single undo entry back to s0.
        hist.begin_frame(s0.clone());
        hist.commit_frame(&s1, true);
        hist.begin_frame(s1.clone());
        hist.commit_frame(&s2, true);
        hist.begin_frame(s2.clone());
        hist.commit_frame(&s3, false);
        assert_eq!(hist.undo_stack.len(), 1);
        assert_eq!(hist.undo(s3.clone()).unwrap(), s0);

        // Drag that reverts to original value before release pushes nothing.
        hist.begin_frame(s0.clone());
        hist.commit_frame(&s1, true);
        hist.begin_frame(s1.clone());
        hist.commit_frame(&s0, false);
        assert_eq!(hist.undo_stack.len(), 0);
    }

    #[test]
    fn undo_clears_redo_on_new_edit_and_enforces_limit() {
        let mut hist = UndoHistory::default();
        let s0 = snap(0.0);
        let s1 = snap(1.0);
        let s2 = snap(2.0);

        hist.begin_frame(s0.clone());
        hist.commit_frame(&s1, false);
        let _ = hist.undo(s1.clone());
        assert!(hist.can_redo());

        // New edit invalidates redo history.
        hist.begin_frame(s0.clone());
        hist.commit_frame(&s2, false);
        assert!(!hist.can_redo());

        // Pushing beyond UNDO_LIMIT evicts the oldest snapshot.
        hist.undo_stack.clear();
        for i in 0..(UNDO_LIMIT + 10) {
            hist.push(snap(i as f32));
        }
        assert_eq!(hist.undo_stack.len(), UNDO_LIMIT);
        let oldest = hist.undo_stack.first().unwrap().doc.nodes[0].as_emitter().unwrap().renderer.emissive;
        assert_eq!(oldest, 10.0);
    }

    #[test]
    fn undo_redo_preserves_png_flipbook_assets() {
        let mut hist = UndoHistory::default();
        let base = snap(1.0);
        let mut with_tex = base.clone();
        let digest = format!("blake3:{}", blake3::hash(b"flipbook").to_hex());
        with_tex.doc.assets.push(AssetRef { alias: "spark_flip".into(), hash: digest, kind: "flipbook".into(), grid: Some([2, 2]) });
        if let Some(em) = with_tex.doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()) {
            em.renderer.texture = Some("spark_flip".into());
        }
        assert!(with_tex.doc.validate().is_ok());

        hist.begin_frame(base.clone());
        hist.commit_frame(&with_tex, false);
        let reverted = hist.undo(with_tex.clone()).unwrap();
        assert!(reverted.doc.assets.is_empty());
        assert!(reverted.doc.nodes[0].as_emitter().unwrap().renderer.texture.is_none());
        let restored = hist.redo(reverted).unwrap();
        assert_eq!(restored.doc.assets.len(), 1);
        assert_eq!(restored.doc.assets[0].kind, "flipbook");
        assert!(restored.doc.validate().is_ok());
    }

    #[test]
    fn undo_redo_preserves_optical_settings_and_custom_wgsl() {
        let mut hist = UndoHistory::default();
        let base = snap(1.0);
        let mut tuned = base.clone();
        if let Some(em) = tuned.doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()) {
            em.renderer.material = Some("marble".into());
            em.renderer.material_wgsl = Some("fn user_surface(p: vec2<f32>, t: f32) -> Surface { var s: Surface; return s; }".into());
            em.renderer.material_optical = Some(wanga_format::MaterialOptical {
                relief: 1.8,
                clearcoat: 0.7,
                iridescence: 0.9,
                film_thickness_nm: 640.0,
                transmission: 0.35,
                ior: 1.62,
                dispersion: 0.55,
                ..Default::default()
            });
        }
        assert!(tuned.doc.validate().is_ok());
        hist.begin_frame(base.clone());
        hist.commit_frame(&tuned, false);
        let reverted = hist.undo(tuned.clone()).unwrap();
        let em = reverted.doc.nodes[0].as_emitter().unwrap();
        assert!(em.renderer.material_wgsl.is_none());
        assert!(em.renderer.material_optical.is_none());
        let restored = hist.redo(reverted).unwrap();
        let em = restored.doc.nodes[0].as_emitter().unwrap();
        assert_eq!(em.renderer.material_wgsl.as_deref(), Some("fn user_surface(p: vec2<f32>, t: f32) -> Surface { var s: Surface; return s; }"));
        let optical = em.renderer.material_optical.as_ref().expect("optical restored");
        assert_eq!((optical.relief, optical.clearcoat, optical.dispersion), (1.8, 0.7, 0.55));
        assert_eq!(optical.film_thickness_nm, 640.0);
    }

    fn mesh_binding(material: &str, clearcoat: f32) -> MaterialBinding {
        let spec = wanga_material::find_material(material).unwrap();
        let mut params = wanga_material::MaterialParams::from_spec(spec);
        params.clearcoat = clearcoat;
        MaterialBinding {
            material_id: material.to_string(),
            params,
            custom_wgsl: None,
        }
    }

    fn bound_mesh_doc() -> (EffectDoc, String) {
        let mut doc = (PRESETS[0].build)();
        let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap();
        let id = em.id.clone();
        em.renderer.kind = RendererKind::Mesh;
        em.renderer.material = Some("marble".into());
        em.renderer.material_wgsl = None;
        em.renderer.material_optical = None;
        (doc, id)
    }

    #[test]
    fn sync_ignores_unbound_or_different_selection() {
        let (mut doc, id) = bound_mesh_doc();
        let binding = mesh_binding("marble", 0.75);
        // Lab never bound to an emitter.
        assert!(!sync_material_to_emitter(&mut doc, Some(&id), None, &binding));
        // Lab bound to a different emitter than the current selection.
        assert!(!sync_material_to_emitter(&mut doc, Some(&id), Some("other_emitter"), &binding));
        // Bound emitter switched to a different material after binding.
        doc.emitter_mut(&id).unwrap().renderer.material = Some("tile".into());
        assert!(!sync_material_to_emitter(&mut doc, Some(&id), Some(&id), &binding));
        let em = doc.emitter(&id).unwrap();
        assert!(em.renderer.material_wgsl.is_none());
        assert!(em.renderer.material_optical.is_none());
    }

    #[test]
    fn sync_writes_bound_emitter_only_on_change() {
        let (mut doc, id) = bound_mesh_doc();
        let mut binding = mesh_binding("marble", 0.75);
        binding.custom_wgsl = Some("fn user_surface(p: vec2<f32>, t: f32) -> Surface { var s: Surface; return s; }".into());
        assert!(sync_material_to_emitter(&mut doc, Some(&id), Some(&id), &binding));
        let em = doc.emitter(&id).unwrap();
        assert_eq!(em.renderer.material_wgsl, binding.custom_wgsl);
        assert_eq!(em.renderer.material_optical.as_ref().unwrap().clearcoat, 0.75);
        // Same binding again is a no-op (does not dirty the doc).
        assert!(!sync_material_to_emitter(&mut doc, Some(&id), Some(&id), &binding));
        // Default optical values persist as None instead of duplicating defaults.
        let defaults = MaterialBinding {
            material_id: "marble".into(),
            params: wanga_material::MaterialParams::from_spec(wanga_material::find_material("marble").unwrap()),
            custom_wgsl: None,
        };
        assert!(defaults.optical_override().is_none());
        assert!(binding.optical_override().is_some());
    }
}
