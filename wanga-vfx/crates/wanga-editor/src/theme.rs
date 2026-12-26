//! Visual tokens and shared small widgets for `WANGA_VFX // STUDIO`.
//! Mirrors `docs/rust-vfx/03-ui-ux-map.md`.

use egui::{Color32, CornerRadius, FontFamily, FontId, Margin, RichText, Stroke, TextStyle, Ui};

pub const BG_CANVAS: Color32 = Color32::from_rgb(0x0F, 0x11, 0x15);
pub const BG_SHELL: Color32 = Color32::from_rgb(0x16, 0x18, 0x1E);
pub const BG_PANEL: Color32 = Color32::from_rgb(0x1C, 0x1F, 0x26);
pub const BG_SURFACE: Color32 = Color32::from_rgb(0x24, 0x28, 0x32);
pub const BG_HOVER: Color32 = Color32::from_rgb(0x2E, 0x34, 0x42);
pub const BORDER: Color32 = Color32::from_rgb(0x2B, 0x30, 0x3B);
pub const BORDER_SOFT: Color32 = Color32::from_rgb(0x23, 0x27, 0x30);
pub const FOCUS: Color32 = Color32::from_rgb(0x4E, 0xA8, 0xFF);
pub const TEXT: Color32 = Color32::from_rgb(0xE6, 0xEA, 0xF2);
pub const TEXT2: Color32 = Color32::from_rgb(0x94, 0x9E, 0xAE);
pub const MUTED: Color32 = Color32::from_rgb(0x63, 0x6C, 0x7C);
pub const GREEN: Color32 = Color32::from_rgb(0x34, 0xD3, 0x99);
pub const AMBER: Color32 = Color32::from_rgb(0xF5, 0x9E, 0x0B);
pub const RED: Color32 = Color32::from_rgb(0xF4, 0x3F, 0x5E);
pub const VIOLET: Color32 = Color32::from_rgb(0xA8, 0x55, 0xF7);
pub const CYAN: Color32 = Color32::from_rgb(0x38, 0xBD, 0xF8);
pub const ORANGE: Color32 = Color32::from_rgb(0xF9, 0x73, 0x16);
pub const EMERALD: Color32 = Color32::from_rgb(0x22, 0xC5, 0x5E);
pub const GOLD: Color32 = Color32::from_rgb(0xEA, 0xB3, 0x08);
pub const TEAL: Color32 = Color32::from_rgb(0x06, 0xB6, 0xD4);

// Top chrome (matched to the studio mockup: charcoal bar, raised trapezoid switcher).
pub const TOP_BG: Color32 = Color32::from_rgb(0x1F, 0x21, 0x25);
pub const TOP_STRIP: Color32 = Color32::from_rgb(0x27, 0x2A, 0x30);
pub const TOP_TAB_ACTIVE: Color32 = Color32::from_rgb(0x2F, 0x33, 0x3B);
pub const TOP_BTN_BG: Color32 = Color32::from_rgb(0x25, 0x28, 0x2E);
pub const TOP_BTN_BORDER: Color32 = Color32::from_rgb(0x3B, 0x41, 0x4C);
pub const TOP_TEXT_DIM: Color32 = Color32::from_rgb(0x8F, 0x97, 0xA5);
pub const TOP_RULE: Color32 = Color32::from_rgb(0x2C, 0x30, 0x37);

pub fn font_mono(size: f32) -> FontId {
    FontId::new(size, FontFamily::Monospace)
}
pub fn font_ui(size: f32) -> FontId {
    FontId::new(size, FontFamily::Proportional)
}

/// Apply the dark studio theme to the egui context.
pub fn apply_theme(ctx: &egui::Context) {
    let mut visuals = egui::Visuals::dark();
    visuals.panel_fill = BG_PANEL;
    visuals.window_fill = BG_PANEL;
    visuals.extreme_bg_color = BG_SURFACE;
    visuals.faint_bg_color = Color32::from_rgb(0x20, 0x23, 0x2B);
    visuals.code_bg_color = BG_CANVAS;
    visuals.window_stroke = Stroke::new(1.0, BORDER);
    visuals.window_corner_radius = CornerRadius::same(6);
    visuals.menu_corner_radius = CornerRadius::same(4);
    visuals.selection.bg_fill = Color32::from_rgb(0x1E, 0x3A, 0x5A);
    visuals.selection.stroke = Stroke::new(1.0, FOCUS);
    visuals.hyperlink_color = FOCUS;
    visuals.warn_fg_color = AMBER;
    visuals.error_fg_color = RED;
    visuals.widgets.noninteractive.bg_fill = BG_PANEL;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, BORDER_SOFT);
    visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0, TEXT2);
    visuals.widgets.inactive.bg_fill = BG_SURFACE;
    visuals.widgets.inactive.weak_bg_fill = BG_SURFACE;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, BORDER);
    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0, TEXT);
    visuals.widgets.hovered.bg_fill = BG_HOVER;
    visuals.widgets.hovered.weak_bg_fill = BG_HOVER;
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0, FOCUS);
    visuals.widgets.hovered.fg_stroke = Stroke::new(1.0, TEXT);
    visuals.widgets.active.bg_fill = Color32::from_rgb(0x33, 0x3B, 0x4D);
    visuals.widgets.active.weak_bg_fill = Color32::from_rgb(0x33, 0x3B, 0x4D);
    visuals.widgets.active.bg_stroke = Stroke::new(1.0, FOCUS);
    visuals.widgets.active.fg_stroke = Stroke::new(1.0, TEXT);
    visuals.widgets.open.bg_fill = BG_HOVER;
    visuals.widgets.open.weak_bg_fill = BG_HOVER;
    visuals.widgets.open.bg_stroke = Stroke::new(1.0, FOCUS);
    // Pin the studio theme (never follow the OS light theme) and write it into both
    // style slots so a late system-theme event cannot reintroduce light widgets.
    ctx.set_theme(egui::ThemePreference::Dark);
    ctx.all_styles_mut(|style| {
        style.visuals = visuals.clone();
        style.spacing.item_spacing = egui::vec2(8.0, 6.0);
        style.spacing.button_padding = egui::vec2(8.0, 4.0);
        style.spacing.interact_size = egui::vec2(36.0, 22.0);
        style.spacing.slider_width = 150.0;
        style.spacing.scroll.bar_width = 6.0;
        style.text_styles.insert(TextStyle::Body, font_ui(12.5));
        style.text_styles.insert(TextStyle::Button, font_ui(12.0));
        style.text_styles.insert(TextStyle::Small, font_ui(10.5));
        style.text_styles.insert(TextStyle::Monospace, font_mono(11.5));
        style.text_styles.insert(TextStyle::Heading, font_ui(15.0));
    });
}

/// Configure the egui_dock style to match the flat dark studio chrome.
pub fn dock_style(ctx: &egui::Context) -> egui_dock::Style {
    let mut style = egui_dock::Style::from_egui(&ctx.style());
    style.main_surface_border_stroke = Stroke::new(1.0, BORDER);
    style.main_surface_border_rounding = CornerRadius::ZERO;
    style.dock_area_padding = Some(Margin::same(0));
    style.separator.width = 1.0;
    style.separator.color_idle = BORDER;
    style.separator.color_hovered = FOCUS;
    style.separator.color_dragged = FOCUS;
    style.tab_bar.bg_fill = BG_SHELL;
    style.tab_bar.height = 26.0;
    style.tab_bar.hline_color = BORDER;
    style.tab_bar.fill_tab_bar = true;
    style.tab.inactive.bg_fill = BG_SHELL;
    style.tab.inactive.text_color = TEXT2;
    style.tab.inactive.outline_color = Color32::TRANSPARENT;
    style.tab.hovered.bg_fill = BG_HOVER;
    style.tab.hovered.text_color = TEXT;
    style.tab.hovered.outline_color = Color32::TRANSPARENT;
    style.tab.active.bg_fill = BG_PANEL;
    style.tab.active.text_color = TEXT;
    style.tab.active.outline_color = Color32::TRANSPARENT;
    style.tab.focused.bg_fill = BG_PANEL;
    style.tab.focused.text_color = TEXT;
    style.tab.focused.outline_color = Color32::TRANSPARENT;
    style.tab.hline_below_active_tab_name = true;
    style.tab.tab_body.inner_margin = Margin::same(0);
    style.tab.tab_body.bg_fill = BG_PANEL;
    style.tab.tab_body.stroke = Stroke::NONE;
    style.tab.minimum_width = None;
    style.buttons.collapse_tabs_color = TEXT2;
    style.buttons.collapse_tabs_active_color = TEXT;
    style.buttons.collapse_tabs_bg_fill = BG_SURFACE;
    style.buttons.collapse_tabs_border_color = BORDER;
    style
}

/// Uppercase technical section header with a hairline underline.
pub fn section_header(ui: &mut Ui, title: &str) {
    ui.add_space(2.0);
    ui.horizontal(|ui| {
        let (rect, _) = ui.allocate_exact_size(egui::vec2(3.0, 11.0), egui::Sense::hover());
        ui.painter().rect_filled(rect, CornerRadius::same(1), FOCUS);
        ui.label(RichText::new(title).font(font_mono(10.5)).color(TEXT2).strong());
    });
    let rect = ui.available_rect_before_wrap();
    let y = rect.top() - 2.0;
    ui.painter().hline(rect.left()..=rect.right(), y, Stroke::new(1.0, BORDER_SOFT));
    ui.add_space(6.0);
}

/// Collapsible section with a clickable header bar and explicit minimize/expand button (`▾` / `▸` and `−` / `+`).
pub fn collapsible_section<R>(
    ui: &mut Ui,
    id_salt: impl std::hash::Hash,
    title: &str,
    default_open: bool,
    body: impl FnOnce(&mut Ui) -> R,
) -> Option<R> {
    let id = ui.make_persistent_id(("wanga_sec", id_salt));
    let mut open = ui.data_mut(|d| *d.get_persisted_mut_or(id, default_open));
    ui.add_space(2.0);
    let (rect, resp) = ui.allocate_exact_size(egui::vec2(ui.available_width().max(40.0), 22.0), egui::Sense::click());
    if resp.clicked() {
        open = !open;
        ui.data_mut(|d| d.insert_persisted(id, open));
    }
    let p = ui.painter_at(rect);
    let bg = if resp.hovered() { BG_HOVER } else { Color32::from_rgb(0x20, 0x24, 0x2D) };
    p.rect_filled(rect, CornerRadius::same(3), bg);
    p.rect_stroke(rect, CornerRadius::same(3), Stroke::new(1.0, if resp.hovered() { FOCUS.gamma_multiply(0.6) } else { BORDER_SOFT }), egui::StrokeKind::Inside);
    // Left semantic accent + chevron + title.
    p.rect_filled(egui::Rect::from_min_size(rect.left_top() + egui::vec2(0.0, 4.0), egui::vec2(2.5, rect.height() - 8.0)), CornerRadius::same(1), if open { FOCUS } else { MUTED });
    p.text(egui::Pos2::new(rect.left() + 10.0, rect.center().y), egui::Align2::LEFT_CENTER, if open { "▾" } else { "▸" }, font_mono(10.0), if open { TEXT } else { MUTED });
    p.text(egui::Pos2::new(rect.left() + 22.0, rect.center().y), egui::Align2::LEFT_CENTER, title, font_mono(10.0), if open { TEXT } else { TEXT2 });
    // Right-side explicit minimize/restore glyph button.
    let btn = egui::Rect::from_center_size(egui::Pos2::new(rect.right() - 12.0, rect.center().y), egui::vec2(16.0, 14.0));
    p.rect_filled(btn, CornerRadius::same(2), BG_SURFACE);
    p.rect_stroke(btn, CornerRadius::same(2), Stroke::new(1.0, BORDER), egui::StrokeKind::Inside);
    p.text(btn.center(), egui::Align2::CENTER_CENTER, if open { "−" } else { "+" }, font_mono(10.0), if resp.hovered() { TEXT } else { TEXT2 });
    let _ = resp.on_hover_text(if open { "Minimize section" } else { "Expand section" });
    ui.add_space(4.0);
    if open {
        let res = body(ui);
        ui.add_space(4.0);
        Some(res)
    } else {
        None
    }
}

/// Panel header used inside dock tabs (e.g. `EMITTER_PROPERTIES // CORE_BURST`).
pub fn panel_header(ui: &mut Ui, title: &str, right: Option<&str>) {
    egui::Frame::NONE.fill(BG_SHELL).inner_margin(Margin::symmetric(10, 7)).show(ui, |ui| {
        let (row, _) = ui.allocate_exact_size(egui::vec2(ui.available_width().max(40.0), 15.0), egui::Sense::hover());
        let p = ui.painter_at(row);
        let mut title_max_x = row.right();
        if let Some(r) = right {
            let rg = p.layout_no_wrap(r.to_string(), font_mono(8.5), MUTED);
            let rw = rg.size().x;
            if row.width() - rw - 10.0 >= 140.0 {
                p.galley(egui::Pos2::new(row.right() - rw, row.center().y - rg.size().y * 0.5), rg, MUTED);
                title_max_x = row.right() - rw - 8.0;
            }
        }
        let clip = egui::Rect::from_min_max(row.left_top(), egui::Pos2::new(title_max_x, row.bottom()));
        let tg = p.layout_no_wrap(title.to_string(), font_mono(10.0), TEXT);
        p.with_clip_rect(clip).galley(egui::Pos2::new(row.left(), row.center().y - tg.size().y * 0.5), tg, TEXT);
    });
    let rect = ui.max_rect();
    ui.painter().hline(rect.left()..=rect.right(), rect.top(), Stroke::new(1.0, BORDER));
}

/// Small rounded status pill.
pub fn pill(ui: &mut Ui, text: &str, fg: Color32, bg: Color32) -> egui::Response {
    let galley = ui.painter().layout_no_wrap(text.to_string(), font_mono(9.5), fg);
    let size = egui::vec2(galley.size().x + 16.0, 19.0);
    let (rect, response) = ui.allocate_exact_size(size, egui::Sense::hover());
    ui.painter().rect_filled(rect, CornerRadius::same(10), bg);
    ui.painter().rect_stroke(rect, CornerRadius::same(10), Stroke::new(1.0, fg.gamma_multiply(0.45)), egui::StrokeKind::Inside);
    ui.painter().galley(rect.left_top() + egui::vec2(8.0, 3.5), galley, fg);
    response
}

/// Convert HDR linear color to an LDR display color for UI swatches (gamma + clamp).
pub fn hdr_to_color32(c: [f32; 4]) -> Color32 {
    let enc = |v: f32| -> u8 { (wanga_core::color::linear_to_srgb(v.clamp(0.0, 1.0)) * 255.0).round() as u8 };
    Color32::from_rgba_unmultiplied(enc(c[0]), enc(c[1]), enc(c[2]), (c[3].clamp(0.0, 1.0) * 255.0) as u8)
}

/// Compact uppercase label.
pub fn micro_label(ui: &mut Ui, text: &str, color: Color32) {
    ui.label(RichText::new(text).font(font_mono(9.5)).color(color));
}

/// Semantic emitter accent (stable hash by emitter index / category).
pub fn emitter_accent(index: usize) -> Color32 {
    match index % 6 {
        0 => ORANGE,
        1 => GOLD,
        2 => CYAN,
        3 => VIOLET,
        4 => TEAL,
        _ => EMERALD,
    }
}
