//! Studio side panels: Hierarchy, Presets & Assets, Inspector, AI Generator,
//! Particle Lab, Node Palette, and Curve/Cue Editor.

use crate::graph::{add_emitter_to_doc, add_force_to_chain, force_choices, GraphState};
use crate::library::{
    custom_part_visible, paint_thumb_placeholder, part_visible, preset_visible, ComposeMode, ComposeOpts,
    CustomParts, PartCategory, PartCategoryUi, ThumbnailCache, PALETTES, PARTS, PRESETS, SPRITE_ASSETS,
};
use crate::textures::TextureLibrary;
use crate::theme::*;
use crate::widgets::*;
use egui::{Color32, CornerRadius, Pos2, Rect, RichText, ScrollArea, Sense, Stroke, StrokeKind, Ui, Vec2};
use std::collections::HashSet;
use wanga_core::{GradientStop, ParamStore, ParamValue};
use wanga_format::{
    normalize_branch_depth, normalize_trail_segments, Alignment, Axis, BlendMode, Burst, EffectDoc,
    ForceConfig, MeshKind, Node, RendererKind, ShapeConfig, SpriteShape, MAX_BRANCH_DEPTH,
    MAX_TRAIL_SEGMENTS, MIN_TRAIL_SEGMENTS,
};
use wanga_material::MATERIALS;
use wanga_render::RenderPassStats;

// ---------------------------------------------------------------------------
// Hierarchy
// ---------------------------------------------------------------------------

#[derive(Default)]
pub struct HierarchyState {
    pub search: String,
    pub expanded: HashSet<String>,
}

#[derive(Default)]
pub struct HierarchyAction {
    pub changed: bool,
    pub add_emitter: bool,
}

fn duplicate_emitter(doc: &mut EffectDoc, id: &str) -> Option<String> {
    let mut clone = doc.emitter(id)?.clone();
    let base_id = clone.id.clone();
    let base_name = clone.name.clone();
    let mut n = 2u32;
    while doc.nodes.iter().any(|nd| nd.id() == clone.id || nd.name() == clone.name) {
        clone.id = format!("{base_id}_{n}");
        clone.name = format!("{base_name}_{n}");
        n += 1;
    }
    clone.emitter_seed = clone.emitter_seed.wrapping_add(31);
    let new_id = clone.id.clone();
    let mut cand = doc.clone();
    cand.nodes.push(Node::Emitter(clone));
    cand.validate().ok()?;
    *doc = cand;
    Some(new_id)
}

fn delete_emitter(doc: &mut EffectDoc, id: &str, solo: &mut Option<String>) -> bool {
    if doc.nodes.len() <= 1 {
        return false;
    }
    doc.nodes.retain(|n| n.id() != id);
    if solo.as_deref() == Some(id) {
        *solo = None;
    }
    true
}

pub fn show_hierarchy(
    ui: &mut Ui,
    doc: &mut EffectDoc,
    selected: &mut Option<String>,
    solo: &mut Option<String>,
    state: &mut HierarchyState,
) -> HierarchyAction {
    let mut action = HierarchyAction::default();
    let total = doc.nodes.len();
    let enabled = doc.enabled_emitters().len();

    egui::Frame::NONE.inner_margin(egui::Margin::symmetric(8, 6)).show(ui, |ui| {
        // Search + Add emitter bar (no duplicate panel header — dock tab is the header).
        ui.horizontal(|ui| {
            let add_w = 50.0;
            let search_w = (ui.available_width() - add_w - 6.0).max(60.0);
            egui::Frame::NONE
                .fill(BG_SURFACE)
                .stroke(Stroke::new(1.0, BORDER))
                .corner_radius(CornerRadius::same(4))
                .inner_margin(egui::Margin::symmetric(7, 3))
                .show(ui, |ui| {
                    ui.set_width(search_w - 14.0);
                    ui.horizontal(|ui| {
                        ui.label(RichText::new("⌕").font(font_mono(11.0)).color(MUTED));
                        ui.add(
                            egui::TextEdit::singleline(&mut state.search)
                                .hint_text(RichText::new("Search emitters...").font(font_ui(11.0)).color(MUTED))
                                .desired_width(f32::INFINITY)
                                .frame(false),
                        );
                    });
                });
            if tool_button(ui, "+ ADD", false, "Add a new emitter to the effect") {
                action.add_emitter = true;
            }
        });
        ui.add_space(4.0);

        let sec_title = format!("SYSTEM_HIERARCHY // {:02} ({} ON)", total, enabled);
        collapsible_section(ui, "hierarchy_tree", &sec_title, true, |ui| {
            let filter = state.search.trim().to_lowercase();
            let ids: Vec<String> = doc.nodes.iter().map(|n| n.id().to_string()).collect();
            let mut toggle_vis: Option<String> = None;
            let mut toggle_lock: Option<String> = None;
            let mut duplicate_id: Option<String> = None;
            let mut delete_id: Option<String> = None;
            let avail_h = ui.available_height().max(60.0);
            ScrollArea::vertical().max_height(avail_h).auto_shrink([false, false]).show(ui, |ui| {
                for id in ids {
                    let (name, visible, locked, is_enabled, force_names) = {
                        let Some(em) = doc.emitter(&id) else { continue };
                        let fnames: Vec<(&'static str, Color32)> = em
                            .forces
                            .iter()
                            .map(|f| match f {
                                ForceConfig::Gravity { .. } => ("Gravity", CYAN),
                                ForceConfig::Drag { .. } => ("Drag", CYAN),
                                ForceConfig::Vortex { .. } => ("Vortex Field", CYAN),
                                ForceConfig::Attractor { .. } => ("Point Attractor", CYAN),
                                ForceConfig::CurlNoise { .. } => ("Turbulence Noise", EMERALD),
                                ForceConfig::ColliderPlane { .. } => ("Plane Collider", AMBER),
                                ForceConfig::ColliderSphere { .. } => ("Sphere Collider", AMBER),
                                ForceConfig::SwirlField { .. } => ("Swirl Field", VIOLET),
                            })
                            .collect();
                        (em.name.clone(), em.visible, em.locked, em.enabled, fnames)
                    };
                    if !filter.is_empty() && !name.to_lowercase().contains(&filter) {
                        continue;
                    }
                    let is_sel = selected.as_deref() == Some(id.as_str());
                    let is_exp = state.expanded.contains(&id);
                    let has_children = !force_names.is_empty();
                    let (row_rect, row_resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 24.0), Sense::click());
                    let accent = emitter_accent(matrix_index(doc, &id));
                    let p = ui.painter_at(row_rect);
                    if is_sel {
                        p.rect_filled(row_rect, CornerRadius::same(3), Color32::from_rgb(0x1F, 0x2C, 0x3D));
                        p.rect_stroke(row_rect, CornerRadius::same(3), Stroke::new(1.0, FOCUS.gamma_multiply(0.55)), StrokeKind::Inside);
                        p.rect_filled(Rect::from_min_size(row_rect.left_top() + Vec2::new(0.0, 4.0), Vec2::new(2.0, 16.0)), CornerRadius::same(1), FOCUS);
                    } else if row_resp.hovered() {
                        p.rect_filled(row_rect, CornerRadius::same(3), BG_SURFACE);
                    }
                    let tc = if is_enabled { if is_sel { TEXT } else { TEXT2 } } else { MUTED };
                    let chev_rect = Rect::from_min_size(row_rect.left_top(), Vec2::new(18.0, row_rect.height()));
                    if has_children {
                        p.text(chev_rect.center(), egui::Align2::CENTER_CENTER, if is_exp { "▾" } else { "▸" }, font_mono(9.0), TEXT2);
                    }
                    p.circle_filled(Pos2::new(row_rect.left() + 22.0, row_rect.center().y), 3.2, if is_enabled { accent } else { MUTED });
                    // Clip name cleanly before right controls.
                    let controls_w = 72.0;
                    let name_clip = Rect::from_min_max(Pos2::new(row_rect.left() + 30.0, row_rect.top()), Pos2::new((row_rect.right() - controls_w).max(row_rect.left() + 40.0), row_rect.bottom()));
                    p.with_clip_rect(name_clip).text(Pos2::new(row_rect.left() + 30.0, row_rect.center().y), egui::Align2::LEFT_CENTER, &name, font_ui(11.0), tc);

                    // Right-side controls: visibility, lock, solo.
                    let eye_rect = Rect::from_min_size(Pos2::new(row_rect.right() - 62.0, row_rect.top() + 3.0), Vec2::new(19.0, 18.0));
                    let lock_rect = Rect::from_min_size(Pos2::new(row_rect.right() - 42.0, row_rect.top() + 3.0), Vec2::new(19.0, 18.0));
                    let solo_rect = Rect::from_min_size(Pos2::new(row_rect.right() - 22.0, row_rect.top() + 3.0), Vec2::new(19.0, 18.0));
                    let is_solo = solo.as_deref() == Some(id.as_str());
                    p.text(eye_rect.center(), egui::Align2::CENTER_CENTER, if visible { "●" } else { "○" }, font_mono(9.5), if visible { TEXT2 } else { MUTED });
                    p.text(lock_rect.center(), egui::Align2::CENTER_CENTER, if locked { "L" } else { "·" }, font_mono(9.0), if locked { AMBER } else { MUTED });
                    if is_solo {
                        p.rect_filled(solo_rect, CornerRadius::same(3), Color32::from_rgb(0x4A, 0x3A, 0x12));
                    }
                    p.text(solo_rect.center(), egui::Align2::CENTER_CENTER, "S", font_mono(9.0), if is_solo { AMBER } else { MUTED });

                    if row_resp.clicked() {
                        if let Some(pos) = row_resp.interact_pointer_pos() {
                            if has_children && chev_rect.contains(pos) {
                                if is_exp {
                                    state.expanded.remove(&id);
                                } else {
                                    state.expanded.insert(id.clone());
                                }
                            } else if eye_rect.contains(pos) {
                                toggle_vis = Some(id.clone());
                            } else if lock_rect.contains(pos) {
                                toggle_lock = Some(id.clone());
                            } else if solo_rect.contains(pos) {
                                *solo = if is_solo { None } else { Some(id.clone()) };
                            } else {
                                *selected = Some(id.clone());
                            }
                        } else {
                            *selected = Some(id.clone());
                        }
                    }

                    row_resp.context_menu(|ui| {
                        if ui.button("Duplicate Emitter").clicked() {
                            duplicate_id = Some(id.clone());
                            ui.close_menu();
                        }
                        if ui.button(if is_solo { "Unsolo" } else { "Solo Emitter" }).clicked() {
                            *solo = if is_solo { None } else { Some(id.clone()) };
                            ui.close_menu();
                        }
                        if ui.add_enabled(total > 1, egui::Button::new("Delete Emitter")).clicked() {
                            delete_id = Some(id.clone());
                            ui.close_menu();
                        }
                    });

                    // Expanded force sub-nodes.
                    if is_exp && has_children {
                        for (fname, fcol) in &force_names {
                            let (sub_rect, sub_resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 19.0), Sense::click());
                            let sp = ui.painter_at(sub_rect);
                            sp.vline(sub_rect.left() + 18.0, sub_rect.top()..=sub_rect.bottom(), Stroke::new(1.0, BORDER));
                            sp.circle_filled(Pos2::new(sub_rect.left() + 28.0, sub_rect.center().y), 2.3, *fcol);
                            sp.text(Pos2::new(sub_rect.left() + 36.0, sub_rect.center().y), egui::Align2::LEFT_CENTER, *fname, font_mono(9.5), TEXT2);
                            if sub_resp.clicked() {
                                *selected = Some(id.clone());
                            }
                        }
                    }
                }
            });
            if let Some(id) = toggle_vis {
                if let Some(em) = doc.emitter_mut(&id) {
                    em.visible = !em.visible;
                    action.changed = true;
                }
            }
            if let Some(id) = toggle_lock {
                if let Some(em) = doc.emitter_mut(&id) {
                    em.locked = !em.locked;
                    action.changed = true;
                }
            }
            if let Some(id) = duplicate_id {
                if let Some(new_id) = duplicate_emitter(doc, &id) {
                    *selected = Some(new_id);
                    action.changed = true;
                }
            }
            if let Some(id) = delete_id {
                if delete_emitter(doc, &id, solo) {
                    *selected = doc.nodes.first().map(|n| n.id().to_string());
                    action.changed = true;
                }
            }
        });
    });
    action
}

fn matrix_index(doc: &EffectDoc, id: &str) -> usize {
    doc.nodes.iter().position(|n| n.id() == id).unwrap_or(0)
}

// ---------------------------------------------------------------------------
// Presets, Parts & Files Browser
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AssetTab {
    Presets,
    Parts,
    Sprites,
    Files,
}

pub struct AssetsState {
    pub tab: AssetTab,
    pub search: String,
    pub category: PartCategory,
    pub only_favorites: bool,
    pub favorites: HashSet<String>,
    pub selected_preset: usize,
    pub selected_part: usize,
    pub selected_custom: Option<usize>,
    pub selected_sprite: usize,
    pub selected_texture: Option<usize>,
    pub selected_palette: usize,
    /// Modal Sprites tab detail pane: 0 = procedural sprite, 1 = custom texture.
    pub modal_sprite_kind: u8,
    /// Thumbnail zoom multiplier (0.7..=1.8).
    pub thumb_zoom: f32,
    pub list_view: bool,
    /// Composer modal tab: 0 = Presets, 1 = Parts, 2 = Sprites & Palettes.
    pub modal_tab: usize,
    pub compose_mode: ComposeMode,
    pub compose_opts: ComposeOpts,
}

impl Default for AssetsState {
    fn default() -> Self {
        Self {
            tab: AssetTab::Presets,
            search: String::new(),
            category: PartCategory::All,
            only_favorites: false,
            favorites: HashSet::new(),
            selected_preset: 0,
            selected_part: 0,
            selected_custom: None,
            selected_sprite: 2,
            selected_texture: None,
            selected_palette: 0,
            modal_sprite_kind: 0,
            thumb_zoom: 1.0,
            list_view: false,
            modal_tab: 1,
            compose_mode: ComposeMode::Append,
            compose_opts: ComposeOpts::default(),
        }
    }
}

pub enum LibraryAction {
    None,
    LoadPreset(usize),
    ApplyPart { part_idx: usize, mode: ComposeMode, opts: ComposeOpts },
    ApplyCustomPart { part_idx: usize, mode: ComposeMode, opts: ComposeOpts },
    ApplySprite(SpriteShape),
    ApplyTexture(String),
    UnbindTexture,
    OpenImportTexture,
    ApplyPalette(usize),
    OpenLibraryModal,
}

// ---------------------------------------------------------------------------
// Shared gallery layer (docked browser + Explore Assets modal)
// ---------------------------------------------------------------------------

/// One card in a library grid or list. Built once per frame from the library data.
pub struct GalleryCard {
    pub key: String,
    pub name: String,
    pub badge: String,
    pub accent: Color32,
    pub selected: bool,
    pub favorite: bool,
    pub tip: String,
}

#[derive(Default)]
pub struct GalleryHit {
    pub clicked: Option<usize>,
    pub double: Option<usize>,
    pub secondary: Option<usize>,
}

/// Lay cards out in a responsive grid (or compact list) and report which indices were hit.
pub fn card_grid(ui: &mut Ui, cards: &[GalleryCard], thumbs: &ThumbnailCache, zoom: f32, base_w: f32, base_h: f32, spacing: f32, list_view: bool) -> GalleryHit {
    let mut hit = GalleryHit::default();
    if cards.is_empty() {
        return hit;
    }
    if list_view {
        for (i, c) in cards.iter().enumerate() {
            let resp = draw_library_row(ui, &c.name, &c.tip, c.accent, thumbs.get(&c.key), c.selected);
            if resp.clicked() {
                hit.clicked = Some(i);
            }
            if resp.double_clicked() {
                hit.double = Some(i);
            }
            if resp.secondary_clicked() {
                hit.secondary = Some(i);
            }
        }
        return hit;
    }
    let w = ui.available_width().max(48.0);
    let cols = (((w + spacing) / (base_w * zoom + spacing)).floor() as usize).max(1);
    let card_w = ((w - spacing * cols.saturating_sub(1) as f32) / cols as f32).max(44.0);
    let card_h = (base_h * zoom).clamp(base_h * 0.72, base_h * 1.75);
    for (row, chunk) in cards.chunks(cols).enumerate() {
        ui.horizontal_top(|ui| {
            ui.spacing_mut().item_spacing.x = spacing;
            for (col, c) in chunk.iter().enumerate() {
                let idx = row * cols + col;
                let (rect, resp) = ui.allocate_exact_size(Vec2::new(card_w, card_h), Sense::click());
                draw_thumb_card(ui, rect, &c.name, &c.badge, c.accent, thumbs.get(&c.key), c.selected, resp.hovered(), c.favorite);
                if resp.clicked() {
                    hit.clicked = Some(idx);
                }
                if resp.double_clicked() {
                    hit.double = Some(idx);
                }
                if resp.secondary_clicked() {
                    hit.secondary = Some(idx);
                }
                if !c.tip.is_empty() {
                    let _ = resp.on_hover_text(&c.tip);
                }
            }
        });
        ui.add_space(spacing);
    }
    hit
}

pub fn filter_lower(state: &AssetsState) -> String {
    state.search.trim().to_lowercase()
}

pub fn visible_presets(state: &AssetsState) -> Vec<usize> {
    let f = filter_lower(state);
    PRESETS.iter().enumerate().filter(|(_, p)| preset_visible(p, &f)).map(|(i, _)| i).collect()
}

pub fn visible_parts(state: &AssetsState) -> Vec<usize> {
    let f = filter_lower(state);
    PARTS.iter().enumerate().filter(|(_, p)| part_visible(p, &f, state.category, &state.favorites, state.only_favorites)).map(|(i, _)| i).collect()
}

pub fn visible_custom_parts(state: &AssetsState, custom: &CustomParts) -> Vec<usize> {
    let f = filter_lower(state);
    custom.parts.iter().enumerate().filter(|(_, p)| custom_part_visible(p, &f, state.category, &state.favorites, state.only_favorites)).map(|(i, _)| i).collect()
}

pub fn preset_cards(vis: &[usize], state: &AssetsState) -> Vec<GalleryCard> {
    vis.iter()
        .map(|&pi| {
            let p = &PRESETS[pi];
            GalleryCard {
                key: format!("preset:{}", p.id),
                name: p.name.to_string(),
                badge: p.category.label().to_string(),
                accent: p.category.accent(),
                selected: state.selected_preset == pi,
                favorite: false,
                tip: format!("{}\n{}\nDouble-click to load preset", p.name, p.tagline),
            }
        })
        .collect()
}

pub fn part_cards(vis: &[usize], state: &AssetsState) -> Vec<GalleryCard> {
    vis.iter()
        .map(|&pi| {
            let p = &PARTS[pi];
            GalleryCard {
                key: format!("part:{}", p.id),
                name: p.name.to_string(),
                badge: p.category.label().to_string(),
                accent: p.category.accent(),
                selected: state.selected_custom.is_none() && state.selected_part == pi,
                favorite: state.favorites.contains(p.id),
                tip: format!("{}\n{}\nDouble-click: append · Right-click: favorite", p.name, p.tagline),
            }
        })
        .collect()
}

pub fn custom_cards(vis: &[usize], state: &AssetsState, custom: &CustomParts) -> Vec<GalleryCard> {
    vis.iter()
        .map(|&ci| {
            let p = &custom.parts[ci];
            GalleryCard {
                key: format!("custom:{}", p.id),
                name: p.name.clone(),
                badge: "CUSTOM".to_string(),
                accent: p.category.accent(),
                selected: state.selected_custom == Some(ci),
                favorite: state.favorites.contains(&p.id),
                tip: format!("{}\n{}\nDouble-click: append · Right-click: favorite", p.name, p.tagline),
            }
        })
        .collect()
}

pub fn sprite_cards(state: &AssetsState) -> Vec<GalleryCard> {
    SPRITE_ASSETS
        .iter()
        .enumerate()
        .map(|(si, s)| GalleryCard {
            key: format!("sprite:{}", s.id),
            name: s.shape.label().to_string(),
            badge: "GPU".to_string(),
            accent: CYAN,
            selected: state.selected_sprite == si,
            favorite: false,
            tip: format!("{}\n{}\nClick to apply to selected emitter", s.shape.label(), s.tagline),
        })
        .collect()
}

pub fn texture_cards(textures: &TextureLibrary, state: &AssetsState) -> Vec<GalleryCard> {
    textures
        .entries
        .iter()
        .enumerate()
        .map(|(i, t)| GalleryCard {
            key: format!("texture:{}", t.alias),
            name: t.alias.clone(),
            badge: t.badge(),
            accent: CYAN,
            selected: state.selected_texture == Some(i),
            favorite: false,
            tip: format!("{}\n{}\nClick to bind to the selected emitter", t.alias, t.detail()),
        })
        .collect()
}

pub fn toggle_favorite(favorites: &mut HashSet<String>, id: &str) {
    if favorites.contains(id) {
        favorites.remove(id);
    } else {
        favorites.insert(id.to_string());
    }
}

pub fn library_search_box(ui: &mut Ui, text: &mut String, hint: &str, width: f32) {
    egui::Frame::NONE
        .fill(BG_SURFACE)
        .stroke(Stroke::new(1.0, BORDER))
        .corner_radius(CornerRadius::same(4))
        .inner_margin(egui::Margin::symmetric(6, 3))
        .show(ui, |ui| {
            ui.set_width((width - 12.0).max(24.0));
            ui.add(
                egui::TextEdit::singleline(text)
                    .hint_text(RichText::new(hint).font(font_ui(10.5)).color(MUTED))
                    .desired_width(f32::INFINITY)
                    .frame(false),
            );
        });
}

pub fn category_chips(ui: &mut Ui, state: &mut AssetsState, custom: &CustomParts) {
    ScrollArea::horizontal().id_salt("parts_cat_bar").show(ui, |ui| {
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 3.0;
            for cat in PartCategory::FILTERS {
                let builtin = if cat == PartCategory::All { PARTS.len() } else { PARTS.iter().filter(|p| p.category == cat).count() };
                let extra = if cat == PartCategory::All { custom.parts.len() } else { custom.parts.iter().filter(|p| p.category == cat).count() };
                if tool_button(ui, &format!("{} ({})", cat.label(), builtin + extra), state.category == cat, "") {
                    state.category = cat;
                }
            }
        });
    });
}

/// Boxed library preview image with placeholder fallback (used by the modal detail pane).
pub fn preview_panel(ui: &mut Ui, w: f32, h: f32, key: &str, accent: Color32, thumbs: &ThumbnailCache) {
    let (prev, _) = ui.allocate_exact_size(Vec2::new(w, h), Sense::hover());
    if let Some(handle) = thumbs.get(key) {
        ui.painter_at(prev).image(handle.id(), prev, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
    } else {
        paint_thumb_placeholder(&ui.painter_at(prev), prev, accent);
    }
    ui.painter_at(prev).rect_stroke(prev, CornerRadius::same(4), Stroke::new(1.0, BORDER), StrokeKind::Inside);
}

pub fn show_assets(
    ui: &mut Ui,
    doc: &EffectDoc,
    state: &mut AssetsState,
    thumbs: &mut ThumbnailCache,
    custom: &CustomParts,
    textures: &TextureLibrary,
) -> LibraryAction {
    let mut action = LibraryAction::None;

    egui::Frame::NONE.inner_margin(egui::Margin::symmetric(8, 6)).show(ui, |ui| {
        // Clean tab strip (no duplicate panel header — dock tab is the panel header).
        let narrow = ui.available_width() < 290.0;
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 3.0;
            for (tab, label, tip) in [
                (AssetTab::Presets, if narrow { "PRESETS".to_string() } else { format!("PRESETS ({})", PRESETS.len()) }, "Full multi-emitter effect presets"),
                (AssetTab::Parts, if narrow { "PARTS".to_string() } else { format!("PARTS ({})", PARTS.len()) }, "Composable VFX parts library"),
                (AssetTab::Sprites, "SPRITES".to_string(), "Procedural GPU sprites & HDR palettes"),
                (AssetTab::Files, "FILES".to_string(), "Current document assets, cues and events"),
            ] {
                if tool_button(ui, &label, state.tab == tab, &tip) {
                    state.tab = tab;
                }
            }
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if tool_button(ui, "↗", false, "Open full Asset & Parts Composer library") {
                    action = LibraryAction::OpenLibraryModal;
                }
            });
        });
        ui.add_space(5.0);

        match state.tab {
            AssetTab::Presets => {
                // Search + Thumbnail Zoom slider + Grid/List toggle.
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = 4.0;
                    let search_w = (ui.available_width() - 134.0).max(56.0);
                    library_search_box(ui, &mut state.search, "Filter presets...", search_w);
                    zoom_slider(ui, "", &mut state.thumb_zoom, 0.7..=1.8, 1.0, 44.0, "Thumbnail size");
                    if tool_button(ui, if state.list_view { "⊞" } else { "≡" }, false, "Toggle grid / list view") {
                        state.list_view = !state.list_view;
                    }
                });
                ui.add_space(5.0);

                let visible = visible_presets(state);
                for &pi in &visible {
                    thumbs.request_preset(&PRESETS[pi]);
                }
                let cards = preset_cards(&visible, state);
                let scroll_h = (ui.available_height() - 28.0).max(60.0);
                ScrollArea::vertical().id_salt("presets_grid_scroll").max_height(scroll_h).auto_shrink([false, false]).show(ui, |ui| {
                    if cards.is_empty() {
                        micro_label(ui, "NO MATCHING PRESETS", MUTED);
                    }
                    let hit = card_grid(ui, &cards, thumbs, state.thumb_zoom, 104.0, 78.0, 6.0, state.list_view);
                    if let Some(i) = hit.clicked {
                        state.selected_preset = visible[i];
                    }
                    if let Some(i) = hit.double {
                        state.selected_preset = visible[i];
                        action = LibraryAction::LoadPreset(visible[i]);
                    }
                });

                // Footer action bar.
                let sel = &PRESETS[state.selected_preset.min(PRESETS.len() - 1)];
                ui.add_space(2.0);
                ui.horizontal(|ui| {
                    micro_label(ui, &sel.name.to_uppercase(), TEXT);
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if primary_button(ui, "LOAD PRESET", true, "Load this preset into the live 3D viewport") {
                            action = LibraryAction::LoadPreset(state.selected_preset);
                        }
                    });
                });
            }

            AssetTab::Parts => {
                // Search + Favorites + Zoom slider.
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = 4.0;
                    let search_w = (ui.available_width() - 158.0).max(48.0);
                    library_search_box(ui, &mut state.search, "Filter parts...", search_w);
                    if tool_button(ui, "★", state.only_favorites, "Show favorite parts only") {
                        state.only_favorites = !state.only_favorites;
                    }
                    zoom_slider(ui, "", &mut state.thumb_zoom, 0.7..=1.8, 1.0, 42.0, "Thumbnail size");
                    if tool_button(ui, if state.list_view { "⊞" } else { "≡" }, false, "Toggle grid / list view") {
                        state.list_view = !state.list_view;
                    }
                });
                ui.add_space(4.0);
                category_chips(ui, state, custom);
                ui.add_space(4.0);

                let vis_custom = visible_custom_parts(state, custom);
                let vis_parts = visible_parts(state);
                for &ci in &vis_custom {
                    thumbs.request_custom(&custom.parts[ci]);
                }
                for &pi in &vis_parts {
                    thumbs.request_part(&PARTS[pi]);
                }
                let custom_cards = custom_cards(&vis_custom, state, custom);
                let part_cards = part_cards(&vis_parts, state);
                let scroll_h = (ui.available_height() - 28.0).max(56.0);
                ScrollArea::vertical().id_salt("parts_grid_scroll").max_height(scroll_h).auto_shrink([false, false]).show(ui, |ui| {
                    if custom_cards.is_empty() && part_cards.is_empty() {
                        micro_label(ui, "NO MATCHING PARTS", MUTED);
                    }
                    if !custom_cards.is_empty() {
                        section_header(ui, &format!("CUSTOM PARTS ({})", custom_cards.len()));
                        let hit = card_grid(ui, &custom_cards, thumbs, state.thumb_zoom, 100.0, 74.0, 6.0, state.list_view);
                        if let Some(i) = hit.clicked {
                            state.selected_custom = Some(vis_custom[i]);
                        }
                        if let Some(i) = hit.secondary {
                            toggle_favorite(&mut state.favorites, &custom.parts[vis_custom[i]].id);
                        }
                        if let Some(i) = hit.double {
                            state.selected_custom = Some(vis_custom[i]);
                            action = LibraryAction::ApplyCustomPart { part_idx: vis_custom[i], mode: ComposeMode::Append, opts: ComposeOpts::default() };
                        }
                    }
                    if !part_cards.is_empty() {
                        if !custom_cards.is_empty() {
                            section_header(ui, "BUILT-IN PARTS");
                        }
                        let hit = card_grid(ui, &part_cards, thumbs, state.thumb_zoom, 100.0, 74.0, 6.0, state.list_view);
                        if let Some(i) = hit.clicked {
                            state.selected_part = vis_parts[i];
                            state.selected_custom = None;
                        }
                        if let Some(i) = hit.secondary {
                            toggle_favorite(&mut state.favorites, PARTS[vis_parts[i]].id);
                        }
                        if let Some(i) = hit.double {
                            state.selected_part = vis_parts[i];
                            state.selected_custom = None;
                            action = LibraryAction::ApplyPart { part_idx: vis_parts[i], mode: ComposeMode::Append, opts: ComposeOpts::default() };
                        }
                    }
                });

                // Footer action bar: Append / Replace / New for the selected custom or built-in part.
                ui.add_space(2.0);
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = 4.0;
                    if let Some(ci) = state.selected_custom.filter(|ci| *ci < custom.parts.len()) {
                        let sel = &custom.parts[ci];
                        if tool_button(ui, "+ APPEND", false, &format!("Append {} to current effect", sel.name)) {
                            action = LibraryAction::ApplyCustomPart { part_idx: ci, mode: ComposeMode::Append, opts: ComposeOpts::default() };
                        }
                        if tool_button(ui, "REPLACE", false, &format!("Replace selected emitter with {}", sel.name)) {
                            action = LibraryAction::ApplyCustomPart { part_idx: ci, mode: ComposeMode::Replace, opts: ComposeOpts::default() };
                        }
                        if tool_button(ui, "NEW", false, &format!("Start new effect from {}", sel.name)) {
                            action = LibraryAction::ApplyCustomPart { part_idx: ci, mode: ComposeMode::New, opts: ComposeOpts::default() };
                        }
                    } else {
                        let pi = state.selected_part.min(PARTS.len() - 1);
                        let sel = &PARTS[pi];
                        if tool_button(ui, "+ APPEND", false, &format!("Append {} to current effect", sel.name)) {
                            action = LibraryAction::ApplyPart { part_idx: pi, mode: ComposeMode::Append, opts: ComposeOpts::default() };
                        }
                        if tool_button(ui, "REPLACE", false, &format!("Replace selected emitter with {}", sel.name)) {
                            action = LibraryAction::ApplyPart { part_idx: pi, mode: ComposeMode::Replace, opts: ComposeOpts::default() };
                        }
                        if tool_button(ui, "NEW", false, &format!("Start new effect from {}", sel.name)) {
                            action = LibraryAction::ApplyPart { part_idx: pi, mode: ComposeMode::New, opts: ComposeOpts::default() };
                        }
                    }
                });
            }

            AssetTab::Sprites => {
                ScrollArea::vertical().id_salt("sprites_palettes_scroll").auto_shrink([false, false]).show(ui, |ui| {
                    collapsible_section(ui, "lib_sprites_sec", &format!("GPU SPRITES ({})", SPRITE_ASSETS.len()), true, |ui| {
                        for s in SPRITE_ASSETS {
                            thumbs.request_sprite(s);
                        }
                        let cards = sprite_cards(state);
                        let hit = card_grid(ui, &cards, thumbs, state.thumb_zoom, 88.0, 70.0, 6.0, false);
                        if let Some(i) = hit.clicked {
                            state.selected_sprite = i;
                            action = LibraryAction::ApplySprite(SPRITE_ASSETS[i].shape);
                        }
                    });

                    collapsible_section(ui, "lib_textures_sec", &format!("CUSTOM TEXTURES ({})", textures.entries.len()), true, |ui| {
                        ui.horizontal(|ui| {
                            ui.spacing_mut().item_spacing.x = 4.0;
                            if primary_button(ui, "+ IMPORT PNG", true, "Import a PNG sprite or flipbook atlas from disk") {
                                action = LibraryAction::OpenImportTexture;
                            }
                            if tool_button(ui, "UNBIND", false, "Return the selected emitter to its procedural sprite shape") {
                                action = LibraryAction::UnbindTexture;
                            }
                        });
                        ui.add_space(4.0);
                        if textures.entries.is_empty() {
                            micro_label(ui, "NO CUSTOM TEXTURES YET · IMPORT A PNG SPRITE OR FLIPBOOK ATLAS", MUTED);
                        } else {
                            let cards = texture_cards(textures, state);
                            let hit = card_grid(ui, &cards, thumbs, state.thumb_zoom, 88.0, 70.0, 6.0, false);
                            if let Some(i) = hit.clicked {
                                state.selected_texture = Some(i);
                                action = LibraryAction::ApplyTexture(textures.entries[i].alias.clone());
                            }
                        }
                    });

                    collapsible_section(ui, "lib_palettes_sec", &format!("HDR PALETTES ({})", PALETTES.len()), true, |ui| {
                        for (pi, pal) in PALETTES.iter().enumerate() {
                            let resp = draw_palette_row(ui, pal.name, pal.tagline, pal.stops, state.selected_palette == pi);
                            if resp.clicked() {
                                state.selected_palette = pi;
                                action = LibraryAction::ApplyPalette(pi);
                            }
                            ui.add_space(4.0);
                        }
                    });
                });
            }

            AssetTab::Files => {
                ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
                    let json_len = doc.to_canonical_json().map(|s| s.len()).unwrap_or(0);
                    collapsible_section(ui, "files_doc", "DOCUMENT", true, |ui| {
                        micro_label(ui, &format!("{}.wfx.json · {} B · schema v{}", doc.id.to_uppercase(), json_len, doc.schema_version), TEXT2);
                    });
                    collapsible_section(ui, "files_assets", &format!("REGISTERED ASSETS ({})", doc.assets.len()), true, |ui| {
                        if doc.assets.is_empty() {
                            micro_label(ui, "No binary assets registered.", MUTED);
                        }
                        for a in &doc.assets {
                            ui.horizontal(|ui| {
                                micro_label(ui, &a.kind.to_uppercase(), CYAN);
                                ui.label(RichText::new(format!("{} · {}", a.alias, &a.hash[..a.hash.len().min(12)])).font(font_mono(9.5)).color(TEXT2));
                            });
                        }
                    });
                    collapsible_section(ui, "files_audio", &format!("AUDIO CUES ({})", doc.audio_cues.len()), true, |ui| {
                        if doc.audio_cues.is_empty() {
                            micro_label(ui, "No audio cues.", MUTED);
                        }
                        for c in &doc.audio_cues {
                            ui.horizontal(|ui| {
                                micro_label(ui, &format!("{:05.2}s", c.at_sec), AMBER);
                                micro_label(ui, &format!("{} · {} · {:.1} dB", c.id, c.asset, c.gain_db), TEXT2);
                            });
                        }
                    });
                    collapsible_section(ui, "files_events", &format!("EVENTS ({})", doc.events.len()), false, |ui| {
                        if doc.events.is_empty() {
                            micro_label(ui, "No custom events.", MUTED);
                        }
                        for e in &doc.events {
                            micro_label(ui, &format!("{} [{}]", e.name, e.payload.join(", ")), VIOLET);
                        }
                    });
                });
            }
        }
    });
    action
}

/// Shared card renderer used by the docked Presets/Parts browser AND the Explore Assets composer modal.
#[allow(clippy::too_many_arguments)]
pub fn draw_thumb_card(
    ui: &mut Ui,
    rect: Rect,
    name: &str,
    badge_text: &str,
    accent: Color32,
    tex: Option<&egui::TextureHandle>,
    selected: bool,
    hovered: bool,
    favorite: bool,
) {
    let painter = ui.painter_at(rect);
    let radius = CornerRadius::same(5);
    painter.rect_filled(rect, radius, if hovered { BG_HOVER } else { BG_SURFACE });
    painter.rect_stroke(rect, radius, Stroke::new(if selected { 1.6 } else { 1.0 }, if selected { FOCUS } else { BORDER }), StrokeKind::Inside);
    let footer_h = 20.0;
    let thumb = Rect::from_min_size(rect.left_top() + Vec2::new(3.0, 3.0), Vec2::new((rect.width() - 6.0).max(4.0), (rect.height() - footer_h - 3.0).max(8.0)));
    if let Some(handle) = tex {
        painter.image(handle.id(), thumb, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
    } else {
        paint_thumb_placeholder(&painter, thumb, accent);
    }
    painter.rect_stroke(thumb, CornerRadius::same(3), Stroke::new(1.0, Color32::from_rgba_unmultiplied(0xFF, 0xFF, 0xFF, 16)), StrokeKind::Inside);
    // Top-left category pill inside thumbnail (only when card is wide enough).
    if rect.width() >= 82.0 {
        let g = painter.layout_no_wrap(badge_text.to_string(), font_mono(7.5), accent);
        let br = Rect::from_min_size(thumb.left_top() + Vec2::new(4.0, 4.0), Vec2::new(g.size().x + 8.0, 13.0));
        painter.rect_filled(br, CornerRadius::same(2), Color32::from_rgba_unmultiplied(0x0E, 0x10, 0x16, 200));
        painter.galley(Pos2::new(br.left() + 4.0, br.center().y - g.size().y * 0.5), g, accent);
    }
    if favorite {
        painter.text(thumb.right_top() + Vec2::new(-5.0, 4.0), egui::Align2::RIGHT_TOP, "★", font_mono(10.0), GOLD);
    }
    // Bottom name clipped cleanly to card width.
    let name_clip = Rect::from_min_max(Pos2::new(rect.left() + 4.0, thumb.bottom()), Pos2::new(rect.right() - 4.0, rect.bottom()));
    painter.with_clip_rect(name_clip).text(
        Pos2::new(rect.left() + 6.0, rect.bottom() - footer_h * 0.5),
        egui::Align2::LEFT_CENTER,
        name,
        font_mono(8.5),
        if selected { TEXT } else { TEXT2 },
    );
}

fn draw_library_row(
    ui: &mut Ui,
    name: &str,
    tagline: &str,
    accent: Color32,
    tex: Option<&egui::TextureHandle>,
    selected: bool,
) -> egui::Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 34.0), Sense::click());
    let p = ui.painter_at(rect);
    p.rect_filled(rect, CornerRadius::same(4), if selected { Color32::from_rgb(0x1F, 0x2C, 0x3D) } else if resp.hovered() { BG_HOVER } else { BG_SURFACE });
    p.rect_stroke(rect, CornerRadius::same(4), Stroke::new(1.0, if selected { FOCUS } else { BORDER_SOFT }), StrokeKind::Inside);
    let thumb = Rect::from_min_size(rect.left_top() + Vec2::new(4.0, 4.0), Vec2::new(34.0, 26.0));
    if let Some(handle) = tex {
        p.image(handle.id(), thumb, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
    } else {
        paint_thumb_placeholder(&p, thumb, accent);
    }
    let tx = thumb.right() + 8.0;
    p.text(Pos2::new(tx, rect.top() + 11.0), egui::Align2::LEFT_CENTER, name, font_mono(9.5), if selected { TEXT } else { TEXT2 });
    p.text(Pos2::new(tx, rect.bottom() - 9.0), egui::Align2::LEFT_CENTER, tagline, font_ui(9.5), MUTED);
    resp
}

/// Interactive HDR material palette swatch row (painted multi-stop gradient bar).
pub fn draw_palette_row(
    ui: &mut Ui,
    name: &str,
    tagline: &str,
    stops: &[(f32, [f32; 4])],
    selected: bool,
) -> egui::Response {
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width().max(80.0), 34.0), Sense::click());
    let p = ui.painter_at(rect);
    p.rect_filled(rect, CornerRadius::same(4), if selected { Color32::from_rgb(0x1F, 0x2C, 0x3D) } else if resp.hovered() { BG_HOVER } else { BG_SURFACE });
    p.rect_stroke(rect, CornerRadius::same(4), Stroke::new(1.0, if selected { FOCUS } else { BORDER_SOFT }), StrokeKind::Inside);
    // Top gradient strip.
    let strip = Rect::from_min_max(Pos2::new(rect.left() + 5.0, rect.top() + 4.0), Pos2::new(rect.right() - 5.0, rect.top() + 14.0));
    let grad = wanga_core::Gradient1D::new(stops.iter().map(|&(t, color)| GradientStop { t, color }).collect());
    let segs = 24usize;
    let mut mesh = egui::Mesh::default();
    for i in 0..=segs {
        let t = i as f32 / segs as f32;
        let c = grad.eval(t, [1.0; 4]);
        let ldr = hdr_to_color32([c[0] / (1.0 + c[0] * 0.18), c[1] / (1.0 + c[1] * 0.18), c[2] / (1.0 + c[2] * 0.18), 1.0]);
        let rgb = Color32::from_rgb(ldr.r(), ldr.g(), ldr.b());
        let x = strip.left() + t * strip.width();
        mesh.colored_vertex(Pos2::new(x, strip.top()), rgb);
        mesh.colored_vertex(Pos2::new(x, strip.bottom()), rgb);
        if i < segs {
            let b = (i as u32) * 2;
            mesh.add_triangle(b, b + 1, b + 2);
            mesh.add_triangle(b + 1, b + 2, b + 3);
        }
    }
    p.add(egui::Shape::mesh(mesh));
    p.rect_stroke(strip, CornerRadius::same(2), Stroke::new(1.0, BORDER), StrokeKind::Inside);
    p.text(Pos2::new(rect.left() + 6.0, rect.bottom() - 9.0), egui::Align2::LEFT_CENTER, name, font_mono(9.0), if selected { TEXT } else { TEXT2 });
    if rect.width() > 170.0 {
        p.text(Pos2::new(rect.right() - 6.0, rect.bottom() - 9.0), egui::Align2::RIGHT_CENTER, tagline, font_ui(9.0), MUTED);
    }
    resp.on_hover_text(format!("{name} — {tagline}\nClick to apply HDR gradient to selected emitter"))
}

// ---------------------------------------------------------------------------
// Inspector
// ---------------------------------------------------------------------------

pub struct InspectorState {
    pub stop_selected: usize,
    pub dragging_curve_key: Option<usize>,
}

impl Default for InspectorState {
    fn default() -> Self {
        Self { stop_selected: 0, dragging_curve_key: None }
    }
}

#[derive(Default)]
pub struct InspectorAction {
    pub changed: bool,
    pub sim_dirty: bool,
    pub save_part: bool,
    pub open_material_lab: Option<String>,
}

pub fn show_inspector(
    ui: &mut Ui,
    doc: &mut EffectDoc,
    selected: &Option<String>,
    solo: &mut Option<String>,
    params: &mut ParamStore,
    state: &mut InspectorState,
) -> InspectorAction {
    let mut act = InspectorAction::default();
    let sel_id = selected.clone().filter(|id| doc.emitter(id).is_some());
    // Canonical single subheader directly beneath the `INSPECTOR / PROPERTIES` dock tab (matches reference mockup).
    match &sel_id {
        Some(id) => {
            let name = doc.emitter(id).map(|e| e.name.to_uppercase()).unwrap_or_default();
            panel_header(ui, &format!("EMITTER_PROPERTIES // {}", name), Some(id));
        }
        None => panel_header(ui, "EFFECT_PROPERTIES", Some(&doc.id.to_uppercase())),
    }

    egui::Frame::NONE.inner_margin(egui::Margin::symmetric(10, 6)).show(ui, |ui| {
        ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
            // ---- Live parameters (collapsible) ----
            collapsible_section(ui, "insp_params", "LIVE PARAMETERS", true, |ui| {
                for def in &doc.parameters {
                    match def.kind {
                        wanga_core::ParamKind::F32 => {
                            let cur = params.get(&def.name).and_then(|v| v.as_f32()).unwrap_or(0.0);
                            let min = def.min.unwrap_or(0.0);
                            let max = def.max.unwrap_or(cur.max(1.0) * 2.0);
                            let mut v = cur;
                            if slider_row(ui, &def.name.replace('_', " ").to_uppercase(), &mut v, min..=max, "", 2) || (v - cur).abs() > 1e-6 {
                                if (v - cur).abs() > 1e-6 {
                                    params.set(&def.name, ParamValue::F32(v));
                                    act.changed = true;
                                }
                            }
                        }
                        wanga_core::ParamKind::Color => {
                            let cur = params.get(&def.name).and_then(|v| v.as_color()).unwrap_or([1.0; 4]);
                            let mut c = cur;
                            ui.horizontal(|ui| {
                                ui.label(RichText::new(def.name.to_uppercase()).font(font_mono(9.5)).color(TEXT2));
                                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                    let (sw, _) = ui.allocate_exact_size(Vec2::new(26.0, 12.0), Sense::hover());
                                    ui.painter().rect_filled(sw, CornerRadius::same(2), hdr_to_color32(c));
                                    ui.painter().rect_stroke(sw, CornerRadius::same(2), Stroke::new(1.0, BORDER), StrokeKind::Inside);
                                });
                            });
                            ui.horizontal(|ui| {
                                for ch in 0..3 {
                                    ui.label(RichText::new(["R", "G", "B"][ch]).font(font_mono(8.5)).color(MUTED));
                                    ui.add(egui::DragValue::new(&mut c[ch]).speed(0.01).range(0.0..=4.0).fixed_decimals(2).update_while_editing(false));
                                }
                                ui.label(RichText::new("A").font(font_mono(8.5)).color(MUTED));
                                ui.add(egui::DragValue::new(&mut c[3]).speed(0.01).range(0.0..=1.0).fixed_decimals(2));
                            });
                            if (0..4).any(|i| (c[i] - cur[i]).abs() > 1e-6) {
                                params.set(&def.name, ParamValue::Color(c));
                                act.changed = true;
                            }
                        }
                        _ => {}
                    }
                }
            });

            if let Some(id) = sel_id.clone() {
                let doc_duration = doc.duration_sec;
                let tiers = doc.scalability.tiers.clone();
                let lod = doc.scalability.distance_lod_m;
                let Some(em) = doc.emitter_mut(&id) else { return };
                if em.locked {
                    // Lock is an edit guard, not just a badge: disable every emitter control below.
                    micro_label(ui, "LOCKED // UNLOCK IN HIERARCHY TO EDIT THIS EMITTER", AMBER);
                    ui.disable();
                }

                // Single emitter state bar (no duplicate simulation toggle below).
                ui.horizontal_wrapped(|ui| {
                    let solo_on = solo.as_deref() == Some(id.as_str());
                    if tool_button(ui, "SOLO", solo_on, "Solo this emitter") {
                        *solo = if solo_on { None } else { Some(id.clone()) };
                    }
                    if tool_button(ui, if em.visible { "VISIBLE" } else { "HIDDEN" }, em.visible, "Toggle visibility") {
                        em.visible = !em.visible;
                        act.changed = true;
                    }
                    if tool_button(ui, if em.enabled { "ACTIVE" } else { "PAUSED" }, em.enabled, "Toggle simulation for this emitter") {
                        em.enabled = !em.enabled;
                        act.changed = true;
                        act.sim_dirty = true;
                    }
                    if tool_button(ui, "+ PART", false, "Save this emitter as a reusable custom part in the library") {
                        act.save_part = true;
                    }
                });
                ui.add_space(4.0);

                // ---- 01 // SPAWN ----
                collapsible_section(ui, "insp_spawn", "01 // SPAWN", true, |ui| {
                    let mut spawn_changed = false;
                    spawn_changed |= slider_row(ui, "Spawn Rate", &mut em.spawn.rate, 0.0..=2500.0, " /s", 0);
                    spawn_changed |= slider_row(ui, "Start Time", &mut em.spawn.start_sec, 0.0..=doc_duration, " s", 2);
                    spawn_changed |= slider_row(ui, "Spawn Duration", &mut em.spawn.duration_sec, 0.05..=doc_duration.max(0.1), " s", 2);
                    let mut lmin = em.spawn.lifetime.min;
                    if slider_row(ui, "Lifetime Min", &mut lmin, 0.05..=em.spawn.lifetime.max.max(0.1), " s", 2) {
                        em.spawn.lifetime.min = lmin.min(em.spawn.lifetime.max);
                        spawn_changed = true;
                    }
                    let mut lmax = em.spawn.lifetime.max;
                    if slider_row(ui, "Lifetime Max", &mut lmax, em.spawn.lifetime.min.max(0.05)..=8.0, " s", 2) {
                        em.spawn.lifetime.max = lmax.max(em.spawn.lifetime.min);
                        spawn_changed = true;
                    }
                    let mut smin = em.spawn.size.min;
                    if slider_row(ui, "Spawn Size", &mut smin, 0.005..=em.spawn.size.max.max(0.02), " m", 3) {
                        em.spawn.size.min = smin.min(em.spawn.size.max);
                        spawn_changed = true;
                    }
                    ui.horizontal(|ui| {
                        micro_label(ui, "SHAPE", MUTED);
                        let cur_shape = match em.spawn.shape {
                            ShapeConfig::Point => "Point",
                            ShapeConfig::Sphere { .. } => "Sphere",
                            ShapeConfig::SphereShell { .. } => "Sphere Shell",
                            ShapeConfig::Box { .. } => "Box",
                            ShapeConfig::Ring { .. } => "Ring",
                            ShapeConfig::Cylinder { .. } => "Cylinder",
                            ShapeConfig::Cone { .. } => "Cone",
                            ShapeConfig::Torus { .. } => "Torus",
                            ShapeConfig::Helix { .. } => "Helix",
                        };
                        egui::ComboBox::from_id_salt("insp_spawn_shape")
                            .selected_text(RichText::new(cur_shape).font(font_ui(10.5)).color(TEXT))
                            .width(120.0)
                            .show_ui(ui, |ui| {
                                for (lbl, cfg) in [
                                    ("Point", ShapeConfig::Point),
                                    ("Sphere", ShapeConfig::Sphere { radius: 0.45 }),
                                    ("Sphere Shell", ShapeConfig::SphereShell { radius: 0.85 }),
                                    ("Box", ShapeConfig::Box { half_extents: [0.5, 0.5, 0.5] }),
                                    ("Ring", ShapeConfig::Ring { radius: 0.9, thickness: 0.08, axis: Axis::Y }),
                                    ("Cylinder", ShapeConfig::Cylinder { radius: 0.7, height: 1.4, axis: Axis::Y }),
                                    ("Cone", ShapeConfig::Cone { radius: 0.35, height: 0.6, angle: 0.45, axis: Axis::Y }),
                                    ("Torus", ShapeConfig::Torus { major_radius: 1.15, minor_radius: 0.28, axis: Axis::Y }),
                                    ("Helix", ShapeConfig::Helix { radius: 0.9, height: 2.2, turns: 2.0, thickness: 0.08, axis: Axis::Y }),
                                ] {
                                    if ui.selectable_label(cur_shape == lbl, lbl).clicked() && cur_shape != lbl {
                                        em.spawn.shape = cfg;
                                        spawn_changed = true;
                                    }
                                }
                            });
                    });
                    if spawn_changed {
                        act.changed = true;
                        act.sim_dirty = true;
                    }
                    for b in &em.spawn.bursts {
                        ui.horizontal(|ui| {
                            let (dot, _) = ui.allocate_exact_size(Vec2::new(6.0, 6.0), Sense::hover());
                            ui.painter().circle_filled(dot.center(), 2.0, ORANGE);
                            micro_label(ui, &format!("BURST t={:.2}s · {} particles", b.time, b.count), TEXT2);
                        });
                    }
                });

                // ---- 02 // GPU PHYSICS ----
                collapsible_section(ui, "insp_physics", &format!("02 // GPU PHYSICS ({})", em.forces.len()), true, |ui| {
                    if em.forces.is_empty() {
                        micro_label(ui, "No forces attached. Add forces in Node Graph or Palette.", MUTED);
                    }
                    let mut remove_idx: Option<usize> = None;
                    for (fi, f) in em.forces.iter_mut().enumerate() {
                        let (title, dot_col) = match f {
                            ForceConfig::Gravity { .. } => ("GRAVITY", CYAN),
                            ForceConfig::Drag { .. } => ("DRAG", CYAN),
                            ForceConfig::Vortex { .. } => ("VORTEX", CYAN),
                            ForceConfig::Attractor { .. } => ("ATTRACTOR", CYAN),
                            ForceConfig::CurlNoise { .. } => ("TURBULENCE FIELD", EMERALD),
                            ForceConfig::ColliderPlane { .. } => ("PLANE COLLIDER", AMBER),
                            ForceConfig::ColliderSphere { .. } => ("SPHERE COLLIDER", AMBER),
                            ForceConfig::SwirlField { .. } => ("SWIRL FIELD", VIOLET),
                        };
                        ui.horizontal(|ui| {
                            let (dot, _) = ui.allocate_exact_size(Vec2::new(10.0, 14.0), Sense::hover());
                            ui.painter().circle_filled(dot.center(), 3.0, dot_col);
                            micro_label(ui, title, TEXT2);
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui.add(egui::Button::new(RichText::new("×").font(font_mono(9.5)).color(MUTED)).frame(false)).on_hover_text("Remove force").clicked() {
                                    remove_idx = Some(fi);
                                }
                            });
                        });
                        let mut fc = false;
                        match f {
                            ForceConfig::Gravity { accel } => fc |= slider_row(ui, "  Accel Y", &mut accel[1], -8.0..=8.0, " m/s²", 2),
                            ForceConfig::Drag { per_sec } => fc |= slider_row(ui, "  Damping", per_sec, 0.0..=12.0, " /s", 2),
                            ForceConfig::Vortex { strength, radius, .. } => {
                                fc |= slider_row(ui, "  Strength", strength, -30.0..=30.0, "", 2);
                                fc |= slider_row(ui, "  Radius", radius, 0.05..=6.0, " m", 2);
                            }
                            ForceConfig::Attractor { strength, radius, .. } => {
                                fc |= slider_row(ui, "  Strength", strength, -30.0..=30.0, "", 2);
                                fc |= slider_row(ui, "  Radius", radius, 0.05..=6.0, " m", 2);
                            }
                            ForceConfig::CurlNoise { strength, frequency, speed } => {
                                fc |= slider_row(ui, "  Amplitude", strength, 0.0..=12.0, "", 2);
                                fc |= slider_row(ui, "  Frequency", frequency, 0.05..=4.0, "", 2);
                                fc |= slider_row(ui, "  Scroll Speed", speed, 0.0..=4.0, "", 2);
                            }
                            ForceConfig::ColliderPlane { y, bounce, friction } => {
                                fc |= slider_row(ui, "  Plane Y", y, -4.0..=4.0, " m", 2);
                                fc |= slider_row(ui, "  Bounce", bounce, 0.0..=1.0, "", 2);
                                fc |= slider_row(ui, "  Friction", friction, 0.0..=1.0, "", 2);
                            }
                            ForceConfig::ColliderSphere { radius, bounce, friction, .. } => {
                                fc |= slider_row(ui, "  Radius", radius, 0.1..=4.0, " m", 2);
                                fc |= slider_row(ui, "  Bounce", bounce, 0.0..=1.0, "", 2);
                                fc |= slider_row(ui, "  Friction", friction, 0.0..=1.0, "", 2);
                            }
                            ForceConfig::SwirlField { spin, pull, lift, radius, .. } => {
                                fc |= slider_row(ui, "  Spin", spin, -20.0..=20.0, "", 2);
                                fc |= slider_row(ui, "  Inward Pull", pull, -10.0..=10.0, "", 2);
                                fc |= slider_row(ui, "  Lift", lift, -8.0..=8.0, "", 2);
                                fc |= slider_row(ui, "  Radius", radius, 0.1..=6.0, " m", 2);
                            }
                        }
                        if fc {
                            act.changed = true;
                            act.sim_dirty = true;
                        }
                    }
                    if let Some(ri) = remove_idx {
                        em.forces.remove(ri);
                        act.changed = true;
                        act.sim_dirty = true;
                    }
                });

                // ---- 03 // COLOR & MATERIAL ----
                collapsible_section(ui, "insp_color", "03 // COLOR & MATERIAL", true, |ui| {
                    ui.horizontal(|ui| {
                        micro_label(ui, "COLOR OVER LIFE", TEXT2);
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            micro_label(ui, "DBL-CLICK ADD · R-CLICK DEL", MUTED);
                        });
                    });
                    ui.add_space(4.0);
                    act.changed |= gradient_ramp(ui, &mut em.renderer.color_over_life, &mut state.stop_selected);
                    if state.stop_selected >= em.renderer.color_over_life.len() {
                        state.stop_selected = 0;
                    }
                    if let Some(stop) = em.renderer.color_over_life.get_mut(state.stop_selected) {
                        let mut t = stop.t;
                        micro_label(ui, &format!("STOP {:02} // POS {:.2}", state.stop_selected + 1, stop.t), TEXT2);
                        if ui.add(egui::Slider::new(&mut t, 0.0..=1.0).show_value(false).trailing_fill(true)).changed() {
                            stop.t = t;
                            act.changed = true;
                        }
                        let mut c = stop.color;
                        ui.horizontal(|ui| {
                            for ch in 0..3 {
                                ui.label(RichText::new(["R", "G", "B"][ch]).font(font_mono(8.5)).color(MUTED));
                                if ui.add(egui::DragValue::new(&mut c[ch]).speed(0.01).range(0.0..=8.0).fixed_decimals(2)).changed() {
                                    stop.color[ch] = c[ch];
                                    act.changed = true;
                                }
                            }
                            ui.label(RichText::new("A").font(font_mono(8.5)).color(MUTED));
                            if ui.add(egui::DragValue::new(&mut c[3]).speed(0.01).range(0.0..=1.0).fixed_decimals(2)).changed() {
                                stop.color[3] = c[3];
                                act.changed = true;
                            }
                        });
                    }
                    ui.horizontal(|ui| {
                        if ui.add(egui::Button::new(RichText::new("+ Add Stop").font(font_ui(10.5)).color(TEXT2)).fill(BG_SURFACE)).clicked() && em.renderer.color_over_life.len() < 8 {
                            let grad = em.renderer.gradient();
                            let c = grad.eval(0.5, [1.0; 4]);
                            em.renderer.color_over_life.push(GradientStop { t: 0.5, color: c });
                            act.changed = true;
                        }
                        if ui.add_enabled(em.renderer.color_over_life.len() > 2, egui::Button::new(RichText::new("- Remove Stop").font(font_ui(10.5)).color(TEXT2)).fill(BG_SURFACE)).clicked() && state.stop_selected < em.renderer.color_over_life.len() {
                            em.renderer.color_over_life.remove(state.stop_selected);
                            act.changed = true;
                        }
                    });
                    ui.add_space(4.0);
                    // Renderer kind selector: Sprite / Ribbon / Beam / 3D Mesh
                    ui.horizontal(|ui| {
                        micro_label(ui, "RENDER", MUTED);
                        for rk in RendererKind::ALL {
                            if tool_button(ui, rk.label(), em.renderer.kind == rk, "Switch GPU renderer pipeline") {
                                em.renderer.kind = rk;
                                if rk == RendererKind::Ribbon && em.renderer.trail_segments == 0 {
                                    em.renderer.trail_segments = 18;
                                }
                                if rk == RendererKind::Beam && em.renderer.trail_segments == 0 {
                                    em.renderer.trail_segments = 20;
                                    em.renderer.branch_depth = 3;
                                    em.renderer.dispersion = 1.2;
                                }
                                if rk == RendererKind::Mesh && em.renderer.material.is_none() {
                                    em.renderer.material = Some("iridescent_chrome".to_string());
                                }
                                act.changed = true;
                            }
                        }
                    });
                    act.changed |= slider_row(ui, "Emissive", &mut em.renderer.emissive, 0.0..=6.0, " EV", 2);
                    act.changed |= slider_row(ui, "Size Scale", &mut em.renderer.size_scale, 0.05..=4.0, "×", 2);
                    act.changed |= slider_row(ui, "Velocity Stretch", &mut em.renderer.stretch, 0.0..=2.0, "", 2);
                    act.changed |= slider_row(ui, "Edge Softness", &mut em.renderer.softness, 0.0..=1.0, "", 2);

                    match em.renderer.kind {
                        RendererKind::Mesh => {
                            ui.horizontal(|ui| {
                                micro_label(ui, "3D MESH", MUTED);
                                egui::ComboBox::from_id_salt("insp_mesh_kind")
                                    .selected_text(RichText::new(em.renderer.mesh.label()).font(font_ui(10.5)).color(TEXT))
                                    .width(126.0)
                                    .show_ui(ui, |ui| {
                                        for mk in MeshKind::ALL {
                                            if ui.selectable_value(&mut em.renderer.mesh, mk, mk.label()).changed() {
                                                act.changed = true;
                                            }
                                        }
                                    });
                            });
                            ui.horizontal(|ui| {
                                micro_label(ui, "SHADER", MUTED);
                                let cur_mat = em.renderer.material.clone().unwrap_or_else(|| "iridescent_chrome".to_string());
                                let is_custom = em.renderer.material_wgsl.is_some();
                                let has_overrides = is_custom || em.renderer.material_optical.is_some();
                                let cur_name = MATERIALS.iter().find(|m| m.id == cur_mat).map(|m| m.name).unwrap_or(cur_mat.as_str());
                                let label = if is_custom { format!("CUSTOM · {cur_name}") } else { cur_name.to_string() };
                                egui::ComboBox::from_id_salt("insp_mat_id")
                                    .selected_text(RichText::new(label).font(font_ui(10.5)).color(if is_custom { GREEN } else { CYAN }))
                                    .width(if is_custom { 92.0 } else { 116.0 })
                                    .show_ui(ui, |ui| {
                                        for m in MATERIALS {
                                            if ui.selectable_label(!has_overrides && cur_mat == m.id, m.name).clicked() {
                                                em.renderer.material = Some(m.id.to_string());
                                                em.renderer.material_wgsl = None;
                                                em.renderer.material_optical = None;
                                                act.changed = true;
                                            }
                                        }
                                    });
                                if has_overrides && tool_button(ui, "CLR", false, "Reset to built-in catalog shader and optical defaults") {
                                    em.renderer.material_wgsl = None;
                                    em.renderer.material_optical = None;
                                    act.changed = true;
                                }
                                if tool_button(ui, "LAB", false, "Open this shader in 04/ MATERIAL LAB") {
                                    act.open_material_lab = Some(cur_mat);
                                }
                            });
                            act.changed |= slider_row(ui, "Dispersion / Irid", &mut em.renderer.dispersion, 0.0..=1.8, "", 2);
                        }
                        RendererKind::Ribbon | RendererKind::Beam => {
                            // 0 = auto: show the effective default (Ribbon 18, Beam 20) so the slider
                            // matches what the renderer draws until the user picks an explicit value.
                            let mut segs = em.renderer.effective_trail_segments() as f32;
                            if slider_row(ui, "Segments", &mut segs, MIN_TRAIL_SEGMENTS as f32..=MAX_TRAIL_SEGMENTS as f32, "", 0) {
                                em.renderer.trail_segments = normalize_trail_segments(segs.round().max(0.0) as u32);
                                act.changed = true;
                            }
                            if em.renderer.kind == RendererKind::Beam {
                                let mut bd = em.renderer.effective_branch_depth() as f32;
                                if slider_row(ui, "Branches (0=Arc)", &mut bd, 0.0..=MAX_BRANCH_DEPTH as f32, "", 0) {
                                    em.renderer.branch_depth = normalize_branch_depth(bd.round().max(0.0) as u32);
                                    act.changed = true;
                                }
                            }
                            act.changed |= slider_row(ui, "Spectral Disp", &mut em.renderer.dispersion, 0.0..=1.8, "", 2);
                        }
                        RendererKind::Sprite => {
                            ui.add_space(2.0);
                            ui.horizontal(|ui| {
                                micro_label(ui, "SPRITE", MUTED);
                                egui::ComboBox::from_id_salt("insp_sprite_shape")
                                    .selected_text(RichText::new(em.renderer.sprite.label()).font(font_ui(11.0)).color(TEXT))
                                    .width(128.0)
                                    .show_ui(ui, |ui| {
                                        for s in SpriteShape::ALL {
                                            if ui.selectable_value(&mut em.renderer.sprite, s, s.label()).changed() {
                                                em.renderer.texture = None;
                                                act.changed = true;
                                            }
                                        }
                                    });
                            });
                            if let Some(alias) = em.renderer.texture.clone() {
                                ui.horizontal(|ui| {
                                    micro_label(ui, "TEXTURE", MUTED);
                                    ui.label(RichText::new(alias).font(font_mono(9.5)).color(CYAN));
                                    if tool_button(ui, "UNBIND", false, "Return to the procedural sprite shape") {
                                        em.renderer.texture = None;
                                        act.changed = true;
                                    }
                                });
                            }
                        }
                    }
                    ui.horizontal(|ui| {
                        micro_label(ui, "BLEND", MUTED);
                        if tool_button(ui, "ADD", em.renderer.blend == BlendMode::Additive, "Additive HDR blend") {
                            em.renderer.blend = BlendMode::Additive;
                            act.changed = true;
                        }
                        if tool_button(ui, "ALPHA", em.renderer.blend == BlendMode::Alpha, "Alpha / opaque depth-tested blend") {
                            em.renderer.blend = BlendMode::Alpha;
                            act.changed = true;
                        }
                        if tool_button(ui, "BILL", em.renderer.alignment == Alignment::Billboard, "Camera-facing / free rotation") {
                            em.renderer.alignment = Alignment::Billboard;
                            act.changed = true;
                        }
                        if tool_button(ui, "VEL", em.renderer.alignment == Alignment::Velocity, "Velocity-aligned streak / twist") {
                            em.renderer.alignment = Alignment::Velocity;
                            act.changed = true;
                        }
                    });
                });

                // ---- 04 // SIZE OVER LIFE (interactive curve editing inline) ----
                collapsible_section(ui, "insp_size_curve", "04 // SIZE OVER LIFE", true, |ui| {
                    act.changed |= size_curve_editor(ui, &mut em.renderer.size_over_life, None, &mut state.dragging_curve_key, 64.0, false);
                });

                // ---- 05 // LOD & SCALABILITY ----
                collapsible_section(ui, "insp_lod", "05 // LOD & SCALABILITY", false, |ui| {
                    for (label, budget, col) in [
                        ("ULTRA", tiers.ultra.max_particles, GREEN),
                        ("STANDARD", tiers.standard.max_particles, CYAN),
                        ("MOBILE", tiers.mobile.max_particles, AMBER),
                        ("FALLBACK", tiers.fallback.max_particles, MUTED),
                    ] {
                        ui.horizontal(|ui| {
                            micro_label(ui, label, TEXT2);
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                micro_label(ui, &format!("{} particles", budget), TEXT);
                                let (r, _) = ui.allocate_exact_size(Vec2::new(46.0, 4.0), Sense::hover());
                                let frac = (em.capacity as f32 / tiers.ultra.max_particles.max(1) as f32).clamp(0.03, 1.0);
                                ui.painter().rect_filled(r, CornerRadius::same(2), BG_SURFACE);
                                ui.painter().rect_filled(Rect::from_min_size(r.left_top(), Vec2::new(r.width() * frac, r.height())), CornerRadius::same(2), col);
                            });
                        });
                    }
                    ui.add_space(2.0);
                    micro_label(ui, &format!("LOD FADE {:.0} m → {:.0} m · MIN SPAWN {:.2}", lod.near, lod.far, lod.min_spawn_scale), MUTED);
                });
            } else {
                collapsible_section(ui, "insp_summary", "EFFECT SUMMARY", true, |ui| {
                    for (k, v) in [
                        ("Name", doc.name.clone()),
                        ("Id", doc.id.clone()),
                        ("Duration", format!("{:.2} s @ {} fps", doc.duration_sec, doc.fps)),
                        ("Seed", format!("#{}", doc.seed)),
                        ("Emitters", format!("{} ({} enabled)", doc.nodes.len(), doc.enabled_emitters().len())),
                        ("Pool", format!("{} particles", doc.total_capacity())),
                    ] {
                        ui.horizontal(|ui| {
                            micro_label(ui, &k.to_uppercase(), MUTED);
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                micro_label(ui, &v, TEXT);
                            });
                        });
                    }
                });
            }
            ui.add_space(8.0);
        });
    });
    act
}

// ---------------------------------------------------------------------------
// AI // Prompt-to-VFX & Prompt-to-Shader Generator
// ---------------------------------------------------------------------------

pub struct AiState {
    pub prompt: String,
    pub target_material: bool,
    pub queue: Vec<String>,
    pub show_settings: bool,
}

impl Default for AiState {
    fn default() -> Self {
        Self {
            prompt: "Spectral branching chromatic lightning storm with ionized spark streaks".to_string(),
            target_material: false,
            queue: Vec::new(),
            show_settings: false,
        }
    }
}

#[derive(Default)]
pub struct AiAction {
    pub status: Option<String>,
    pub vfx_prompt: Option<String>,
    pub material_prompt: Option<String>,
}

pub const AI_PROMPT_LIMIT: usize = 2400;
pub const AI_ENV_KEYS: [&str; 3] = ["WANGA_AI_ENDPOINT", "WANGA_AI_MODEL", "WANGA_AI_API_KEY"];

pub fn show_ai(ui: &mut Ui, state: &mut AiState, _doc: &EffectDoc, _selected: &Option<String>) -> AiAction {
    let mut act = AiAction::default();
    let compact_h = ui.available_height() < 290.0;
    let tight_w = ui.available_width() < 316.0;
    let prompt_rows = if compact_h { 2 } else { 3 };
    let margin_x = if tight_w { 8 } else { 10 };
    let margin_y = if compact_h { 5 } else { 6 };

    egui::Frame::NONE.inner_margin(egui::Margin::symmetric(margin_x, margin_y)).show(ui, |ui| {
        ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
            if compact_h {
                ui.spacing_mut().item_spacing.y = 4.0;
            }
            ui.horizontal(|ui| {
                pill(ui, "SYNTHESIS: LIVE", GREEN, Color32::from_rgb(0x12, 0x2C, 0x26));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if tool_button(ui, "MCP / API", state.show_settings, "Local MCP server & external LLM provider environment variables") {
                        state.show_settings = !state.show_settings;
                    }
                });
            });

            let mut submit = false;
            collapsible_section(ui, "ai_prompt_sec", "PROMPT // VFX OR SHADER", true, |ui| {
                ui.horizontal(|ui| {
                    if tool_button(ui, "VFX EFFECT", !state.target_material, "Synthesize a full multi-emitter .wfx.json effect") {
                        state.target_material = false;
                    }
                    if tool_button(ui, "SHADER / MATERIAL", state.target_material, "Synthesize live WGSL shader & open in 04/ MATERIAL LAB") {
                        state.target_material = true;
                    }
                });
                ui.add_space(4.0);
                let prompt_frame = egui::Frame::NONE
                    .fill(BG_CANVAS)
                    .stroke(Stroke::new(1.0, BORDER))
                    .corner_radius(CornerRadius::same(4))
                    .inner_margin(egui::Margin::symmetric(8, if compact_h { 4 } else { 5 }));
                let hint = if state.target_material {
                    "Describe a PBR / optical shader (e.g. iridescent bismuth crystal with violet cracks)..."
                } else {
                    "Describe a VFX effect (e.g. iridescent chrome blocks on a helix, orbital singularity)..."
                };
                let edit_resp = prompt_frame
                    .show(ui, |ui| {
                        ui.add(
                            egui::TextEdit::multiline(&mut state.prompt)
                                .char_limit(AI_PROMPT_LIMIT)
                                .desired_rows(prompt_rows)
                                .desired_width(f32::INFINITY)
                                .frame(false)
                                .font(font_ui(11.5))
                                .hint_text(RichText::new(hint).font(font_ui(11.0)).color(MUTED)),
                        )
                    })
                    .inner;
                ui.horizontal(|ui| {
                    micro_label(ui, &format!("{} / {}", state.prompt.chars().count(), AI_PROMPT_LIMIT), MUTED);
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let can = !state.prompt.trim().is_empty();
                        let btn_label = if state.target_material { "SYNTH SHADER" } else { "GENERATE VFX" };
                        if primary_button(ui, btn_label, can, "") {
                            submit = true;
                        }
                    });
                });
                if edit_resp.has_focus() && ui.input(|i| i.modifiers.command && i.key_pressed(egui::Key::Enter)) && !state.prompt.trim().is_empty() {
                    submit = true;
                }
            });

            if submit {
                let text = state.prompt.trim().to_string();
                state.queue.push(text.clone());
                if state.target_material {
                    act.material_prompt = Some(text);
                } else {
                    act.vfx_prompt = Some(text);
                }
            }
            if let Some(last) = state.queue.last() {
                let preview: String = if last.chars().count() > 54 { format!("{}...", last.chars().take(54).collect::<String>()) } else { last.clone() };
                micro_label(ui, &format!("LAST // \"{}\"", preview), FOCUS);
            }
        });
    });
    act
}

// ---------------------------------------------------------------------------
// Particle Lab (dedicated Emitter Stack + Live Render Pass & Tier Preview)
// ---------------------------------------------------------------------------

#[derive(Default)]
pub struct ParticleLabState {
    pub filter: String,
}

#[derive(Default)]
pub struct ParticleLabAction {
    pub changed: bool,
    pub sim_dirty: bool,
    pub status: Option<String>,
}

#[allow(clippy::too_many_arguments)]
pub fn show_particle_lab(
    ui: &mut Ui,
    doc: &mut EffectDoc,
    alive: &[(String, usize)],
    alive_total: usize,
    stats: RenderPassStats,
    scalability_tier: &mut u8,
    selected: &mut Option<String>,
    solo: &mut Option<String>,
    state: &mut ParticleLabState,
) -> ParticleLabAction {
    let mut act = ParticleLabAction::default();
    let total_cap: u32 = doc.emitters().iter().map(|e| e.capacity).sum();
    let enabled_cap: u32 = doc.enabled_emitters().iter().map(|e| e.capacity).sum();

    egui::Frame::NONE.inner_margin(egui::Margin::symmetric(10, 6)).show(ui, |ui| {
        ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
            // Section 1: Render Pass Breakdown & Interactive Scalability Tier Switcher.
            collapsible_section(ui, "plab_profiler", "RENDER PASSES & SCALABILITY TIERS", true, |ui| {
                ui.horizontal_wrapped(|ui| {
                    pill(ui, &format!("3D MESH {}", stats.mesh_emitters), CYAN, BG_SURFACE);
                    pill(ui, &format!("RIBBON {}", stats.ribbon_emitters), VIOLET, BG_SURFACE);
                    pill(ui, &format!("BEAM {}", stats.beam_emitters), GOLD, BG_SURFACE);
                    pill(ui, &format!("SPRITE {}", stats.sprite_emitters), TEXT2, BG_SURFACE);
                    let vram_kb = (total_cap as f32 * 48.0 / 1024.0).round() as u32;
                    pill(ui, &format!("SIM ~{} KB", vram_kb), TEXT2, BG_SURFACE);
                });
                ui.add_space(4.0);
                ui.horizontal_wrapped(|ui| {
                    micro_label(ui, "PREVIEW TIER", MUTED);
                    let tiers = &doc.scalability.tiers;
                    for (idx, name, max_p) in [
                        (0u8, "ULTRA", tiers.ultra.max_particles),
                        (1u8, "STD", tiers.standard.max_particles),
                        (2u8, "MOB", tiers.mobile.max_particles),
                        (3u8, "FALLBACK", tiers.fallback.max_particles),
                    ] {
                        let ok = enabled_cap <= max_p;
                        let lbl = format!("{name} {} ({max_p})", if ok { "OK" } else { "OVER" });
                        if tool_button(ui, &lbl, *scalability_tier == idx, "Rebuild the simulation with this tier budget (capacities are clamped proportionally)") {
                            *scalability_tier = idx;
                            act.sim_dirty = true;
                            act.status = Some(format!("SIM TIER -> {name} (BUDGET {max_p} PARTICLES, CAPACITIES CLAMPED)"));
                        }
                    }
                });
                ui.add_space(4.0);
                // Pool utilization bar.
                let util = (alive_total as f32 / total_cap.max(1) as f32).clamp(0.0, 1.0);
                let (bar, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 15.0), Sense::hover());
                let p = ui.painter_at(bar);
                p.rect_filled(bar, CornerRadius::same(3), BG_CANVAS);
                p.rect_filled(Rect::from_min_size(bar.left_top(), Vec2::new(bar.width() * util, bar.height())), CornerRadius::same(3), FOCUS);
                p.rect_stroke(bar, CornerRadius::same(3), Stroke::new(1.0, BORDER), StrokeKind::Inside);
                p.text(bar.center(), egui::Align2::CENTER_CENTER, format!("POOL UTILIZATION {:.1}% ({} / {})", util * 100.0, alive_total, total_cap), font_mono(8.5), TEXT);
            });

            // Section 2: Interactive Emitter Stack Table.
            collapsible_section(ui, "plab_stack", &format!("EMITTER STACK TABLE ({} EMITTERS)", doc.nodes.len()), true, |ui| {
                ui.horizontal(|ui| {
                    if tool_button(ui, "+ ADD EMITTER", false, "Append a new emitter") {
                        match add_emitter_to_doc(doc) {
                            Ok(msg) => {
                                if let Some(last) = doc.emitters().last() {
                                    *selected = Some(last.id.clone());
                                }
                                act.changed = true;
                                act.sim_dirty = true;
                                act.status = Some(msg);
                            }
                            Err(e) => act.status = Some(e),
                        }
                    }
                    let has_sel = selected.as_deref().and_then(|id| doc.emitter(id)).is_some();
                    if ui.add_enabled(has_sel, egui::Button::new(RichText::new("DUPLICATE").font(font_mono(9.5)).color(TEXT2)).fill(BG_SURFACE).stroke(Stroke::new(1.0, BORDER))).clicked() {
                        if let Some(id) = selected.clone() {
                            if let Some(new_id) = duplicate_emitter(doc, &id) {
                                *selected = Some(new_id.clone());
                                act.changed = true;
                                act.sim_dirty = true;
                                act.status = Some(format!("DUPLICATED -> {}", new_id.to_uppercase()));
                            }
                        }
                    }
                    if ui.add_enabled(has_sel && doc.nodes.len() > 1, egui::Button::new(RichText::new("DELETE").font(font_mono(9.5)).color(RED)).fill(BG_SURFACE).stroke(Stroke::new(1.0, BORDER))).clicked() {
                        if let Some(id) = selected.clone() {
                            if delete_emitter(doc, &id, solo) {
                                *selected = doc.nodes.first().map(|n| n.id().to_string());
                                act.changed = true;
                                act.sim_dirty = true;
                                act.status = Some(format!("DELETED EMITTER {}", id.to_uppercase()));
                            }
                        }
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.add(egui::TextEdit::singleline(&mut state.filter).hint_text("Filter stack...").desired_width(130.0));
                    });
                });
                ui.add_space(4.0);

                // Table header.
                ui.horizontal(|ui| {
                    ui.set_min_height(18.0);
                    // Column widths mirror the emitter rows below (frame margin + dot/name/bar/rate/emissive/blend).
                    ui.add_space(20.0);
                    ui.add_sized([136.0, 16.0], egui::Label::new(RichText::new("EMITTER").font(font_mono(9.0)).color(MUTED)));
                    ui.add_sized([104.0, 16.0], egui::Label::new(RichText::new("ALIVE / CAP").font(font_mono(9.0)).color(MUTED)));
                    ui.add_sized([68.0, 16.0], egui::Label::new(RichText::new("RATE /s").font(font_mono(9.0)).color(MUTED)));
                    ui.add_sized([62.0, 16.0], egui::Label::new(RichText::new("EMISSIVE").font(font_mono(9.0)).color(MUTED)));
                    ui.add_sized([64.0, 16.0], egui::Label::new(RichText::new("BLEND").font(font_mono(9.0)).color(MUTED)));
                    ui.label(RichText::new("STATE").font(font_mono(9.0)).color(MUTED));
                });
                ui.separator();

                let filter = state.filter.trim().to_lowercase();
                let ids: Vec<String> = doc.nodes.iter().map(|n| n.id().to_string()).collect();
                for (row_idx, id) in ids.iter().enumerate() {
                    let cur_alive = alive.iter().find(|(eid, _)| eid == id).map(|(_, n)| *n).unwrap_or(0);
                    let Some(em) = doc.emitter_mut(id) else { continue };
                    if !filter.is_empty() && !em.name.to_lowercase().contains(&filter) {
                        continue;
                    }
                    let is_sel = selected.as_deref() == Some(id.as_str());
                    let accent = emitter_accent(row_idx);
                    egui::Frame::NONE
                        .fill(if is_sel { Color32::from_rgb(0x1F, 0x2C, 0x3D) } else { BG_PANEL })
                        .corner_radius(CornerRadius::same(3))
                        .inner_margin(egui::Margin::symmetric(4, 3))
                        .show(ui, |ui| {
                            ui.horizontal(|ui| {
                                // Name + select button.
                                let (dot, _) = ui.allocate_exact_size(Vec2::new(8.0, 16.0), Sense::hover());
                                ui.painter().circle_filled(dot.center(), 3.2, accent);
                                if ui.add_sized([136.0, 18.0], egui::SelectableLabel::new(is_sel, RichText::new(&em.name).font(font_ui(11.0)).color(if em.enabled { TEXT } else { MUTED }))).clicked() {
                                    *selected = Some(id.clone());
                                }
                                // Alive / Cap mini bar.
                                let (br, _) = ui.allocate_exact_size(Vec2::new(104.0, 16.0), Sense::hover());
                                let bp = ui.painter_at(br);
                                bp.rect_filled(br, CornerRadius::same(2), BG_CANVAS);
                                let frac = (cur_alive as f32 / em.capacity.max(1) as f32).clamp(0.0, 1.0);
                                bp.rect_filled(Rect::from_min_size(br.left_top(), Vec2::new(br.width() * frac, br.height())), CornerRadius::same(2), accent.gamma_multiply(0.55));
                                bp.text(br.center(), egui::Align2::CENTER_CENTER, format!("{} / {}", cur_alive, em.capacity), font_mono(8.5), TEXT);
                                // Rate DragValue.
                                if ui.add_sized([68.0, 18.0], egui::DragValue::new(&mut em.spawn.rate).speed(5.0).range(0.0..=5000.0).fixed_decimals(0)).changed() {
                                    act.changed = true;
                                    act.sim_dirty = true;
                                }
                                // Emissive DragValue.
                                if ui.add_sized([62.0, 18.0], egui::DragValue::new(&mut em.renderer.emissive).speed(0.02).range(0.0..=8.0).fixed_decimals(2)).changed() {
                                    act.changed = true;
                                }
                                // Blend label.
                                ui.add_sized([64.0, 16.0], egui::Label::new(RichText::new(format!("{:?}", em.renderer.blend).to_uppercase()).font(font_mono(8.5)).color(TEXT2)));
                                // State toggles.
                                if tool_button(ui, if em.visible { "VIS" } else { "HID" }, em.visible, "Toggle visibility") {
                                    em.visible = !em.visible;
                                    act.changed = true;
                                }
                                if tool_button(ui, if em.enabled { "ON" } else { "OFF" }, em.enabled, "Toggle simulation") {
                                    em.enabled = !em.enabled;
                                    act.changed = true;
                                    act.sim_dirty = true;
                                }
                                let is_solo = solo.as_deref() == Some(id.as_str());
                                if tool_button(ui, "S", is_solo, "Solo emitter") {
                                    *solo = if is_solo { None } else { Some(id.clone()) };
                                }
                            });
                        });
                }
            });
        });
    });
    act
}

// ---------------------------------------------------------------------------
// Node Palette (dedicated panel for 02/ NODE GRAPH mode)
// ---------------------------------------------------------------------------

#[derive(Default)]
pub struct NodePaletteAction {
    pub changed: bool,
    pub status: Option<String>,
}

pub fn show_node_palette(
    ui: &mut Ui,
    doc: &mut EffectDoc,
    selected: &mut Option<String>,
    graph: &mut GraphState,
) -> NodePaletteAction {
    let mut act = NodePaletteAction::default();
    let now = ui.input(|i| i.time);
    let em_id = selected.clone().filter(|id| doc.emitter(id).is_some()).or_else(|| doc.enabled_emitters().first().map(|e| e.id.clone()));

    egui::Frame::NONE.inner_margin(egui::Margin::symmetric(8, 6)).show(ui, |ui| {
        ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
            collapsible_section(ui, "np_forces", "ADD FORCE NODE", true, |ui| {
                for (label, desc, cfg) in force_choices() {
                    let accent = match cfg {
                        ForceConfig::CurlNoise { .. } => EMERALD,
                        _ => CYAN,
                    };
                    let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 38.0), Sense::click());
                    let p = ui.painter_at(rect);
                    p.rect_filled(rect, CornerRadius::same(4), if resp.hovered() { BG_HOVER } else { BG_SURFACE });
                    p.rect_stroke(rect, CornerRadius::same(4), Stroke::new(1.0, if resp.hovered() { accent } else { BORDER }), StrokeKind::Inside);
                    p.rect_filled(Rect::from_min_size(rect.left_top() + Vec2::new(0.0, 4.0), Vec2::new(3.0, rect.height() - 8.0)), CornerRadius::same(1), accent);
                    p.text(Pos2::new(rect.left() + 10.0, rect.top() + 12.0), egui::Align2::LEFT_CENTER, format!("+ {}", label), font_mono(9.5), TEXT);
                    p.text(Pos2::new(rect.left() + 10.0, rect.bottom() - 10.0), egui::Align2::LEFT_CENTER, desc, font_ui(9.5), MUTED);
                    if resp.clicked() {
                        if let Some(id) = &em_id {
                            let em_snap = doc.emitter(id).cloned().unwrap();
                            let layout = graph.layouts.entry(id.clone()).or_insert_with(|| crate::graph::EmitterGraphLayout::new(&em_snap));
                            layout.sync(&em_snap);
                            match add_force_to_chain(doc, id, layout, cfg) {
                                Ok(Some((uid, msg))) => {
                                    graph.selected_node = Some(uid);
                                    graph.fit_pending = true;
                                    graph.notify(msg.clone(), now);
                                    act.changed = true;
                                    act.status = Some(msg);
                                }
                                Ok(None) => {}
                                Err(e) => {
                                    graph.notify(e.clone(), now);
                                    act.status = Some(e);
                                }
                            }
                        }
                    }
                    ui.add_space(4.0);
                }
            });

            collapsible_section(ui, "np_emitters", "EMITTER & LAYOUT ACTIONS", true, |ui| {
                ui.horizontal_wrapped(|ui| {
                    if tool_button(ui, "+ NEW EMITTER NODE", false, "Create a new emitter and open its flow graph") {
                        match add_emitter_to_doc(doc) {
                            Ok(msg) => {
                                if let Some(em) = doc.emitters().last() {
                                    *selected = Some(em.id.clone());
                                }
                                graph.fit_pending = true;
                                act.changed = true;
                                act.status = Some(msg);
                            }
                            Err(e) => act.status = Some(e),
                        }
                    }
                    if tool_button(ui, "AUTO-LAYOUT (L)", false, "Tidy node positions left-to-right") {
                        if let Some(id) = &em_id {
                            if let Some(em) = doc.emitter(id) {
                                let layout = graph.layouts.entry(id.clone()).or_insert_with(|| crate::graph::EmitterGraphLayout::new(em));
                                layout.auto_layout(em);
                                graph.fit_pending = true;
                                act.status = Some("GRAPH AUTO-LAYOUT APPLIED".into());
                            }
                        }
                    }
                });
            });
        });
    });
    act
}

// ---------------------------------------------------------------------------
// Curve & Audio Cue Editor (dedicated panel for 05/ SEQUENCER mode)
// ---------------------------------------------------------------------------

#[derive(Default)]
pub struct CurveEditorState {
    pub selected_key: usize,
    pub dragging_key: Option<usize>,
}

#[derive(Default)]
pub struct CurveEditorAction {
    pub changed: bool,
    pub sim_dirty: bool,
    pub seek: Option<f32>,
}

pub fn show_curve_editor(
    ui: &mut Ui,
    doc: &mut EffectDoc,
    selected: &Option<String>,
    state: &mut CurveEditorState,
) -> CurveEditorAction {
    let mut act = CurveEditorAction::default();
    let sel_id = selected.clone().filter(|id| doc.emitter(id).is_some()).or_else(|| doc.enabled_emitters().first().map(|e| e.id.clone()));

    egui::Frame::NONE.inner_margin(egui::Margin::symmetric(10, 6)).show(ui, |ui| {
        ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
            let doc_duration = doc.duration_sec;
            if let Some(id) = sel_id {
                if let Some(em) = doc.emitter_mut(&id) {
                    collapsible_section(ui, "ce_curve", &format!("SIZE OVER LIFE CURVE // {}", em.name.to_uppercase()), true, |ui| {
                        act.changed |= size_curve_editor(ui, &mut em.renderer.size_over_life, Some(&mut state.selected_key), &mut state.dragging_key, 120.0, true);
                        micro_label(ui, "DRAG KEY TO SCULPT · DBL-CLICK TO ADD · RIGHT-CLICK TO DELETE", MUTED);
                    });

                    collapsible_section(ui, "ce_timing", "TIMING & BURSTS", true, |ui| {
                        let mut tc = false;
                        tc |= slider_row(ui, "Start Time", &mut em.spawn.start_sec, 0.0..=doc_duration, " s", 2);
                        tc |= slider_row(ui, "Duration", &mut em.spawn.duration_sec, 0.05..=doc_duration.max(0.1), " s", 2);
                        let mut del_b: Option<usize> = None;
                        for (bi, b) in em.spawn.bursts.iter_mut().enumerate() {
                            ui.horizontal(|ui| {
                                micro_label(ui, &format!("BURST {:02}", bi + 1), ORANGE);
                                if ui.add(egui::DragValue::new(&mut b.time).speed(0.01).range(0.0..=doc_duration).suffix(" s")).changed() {
                                    tc = true;
                                }
                                if ui.add(egui::DragValue::new(&mut b.count).speed(5.0).range(1..=50000).suffix(" p")).changed() {
                                    tc = true;
                                }
                                if ui.add(egui::Button::new(RichText::new("×").font(font_mono(9.5)).color(MUTED)).frame(false)).clicked() {
                                    del_b = Some(bi);
                                }
                            });
                        }
                        if let Some(i) = del_b {
                            em.spawn.bursts.remove(i);
                            tc = true;
                        }
                        if tool_button(ui, "+ ADD BURST", false, "Add a timed burst event") && em.spawn.bursts.len() < 16 {
                            em.spawn.bursts.push(Burst { time: 0.1, count: 250 });
                            tc = true;
                        }
                        if tc {
                            act.changed = true;
                            act.sim_dirty = true;
                        }
                    });
                }
            }

            collapsible_section(ui, "ce_cues", &format!("AUDIO CUES ({})", doc.audio_cues.len()), true, |ui| {
                if doc.audio_cues.is_empty() {
                    micro_label(ui, "No audio cues in this document.", MUTED);
                }
                for cue in &doc.audio_cues {
                    ui.horizontal(|ui| {
                        if tool_button(ui, "▶", false, "Jump playhead to cue") {
                            act.seek = Some(cue.at_sec);
                        }
                        micro_label(ui, &format!("{:05.2}s", cue.at_sec), AMBER);
                        micro_label(ui, &format!("{} · {} ({:.1} dB)", cue.id, cue.asset, cue.gain_db), TEXT2);
                    });
                }
            });
        });
    });
    act
}
