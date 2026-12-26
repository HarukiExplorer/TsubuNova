//! Reusable custom-painted widgets: HDR gradient ramp, transport buttons, value rows.

use crate::theme::*;
use egui::{Color32, CornerRadius, Mesh, Pos2, Rect, RichText, Sense, Stroke, StrokeKind, Ui, Vec2};
use wanga_core::{CurveKey, GradientStop};
use wanga_format::gpu::MAX_GRADIENT_STOPS;

/// Interactive HDR gradient ramp. Returns true when stops changed.
/// - click a stop handle to select it
/// - drag a handle to move it
/// - double-click empty bar area to add a stop
/// - right-click a handle to remove it (keeps at least 2)
pub fn gradient_ramp(ui: &mut Ui, stops: &mut Vec<GradientStop>, selected: &mut usize) -> bool {
    if stops.len() < 2 {
        stops.clear();
        stops.push(GradientStop { t: 0.0, color: [1.0, 1.0, 1.0, 1.0] });
        stops.push(GradientStop { t: 1.0, color: [1.0, 0.4, 0.1, 0.0] });
    }
    stops.sort_by(|a, b| a.t.total_cmp(&b.t));
    if *selected >= stops.len() {
        *selected = 0;
    }
    let mut changed = false;
    let (bar_rect, bar_resp) = ui.allocate_exact_size(egui::vec2(ui.available_width().max(80.0), 26.0), Sense::click_and_drag());
    let handle_zone = Rect::from_min_max(bar_rect.left_top() - Vec2::new(4.0, 0.0), bar_rect.right_bottom() + Vec2::new(4.0, 10.0));
    // Gradient bar as a triangle strip of 32 segments over a dark checker backdrop.
    let painter = ui.painter_at(handle_zone);
    painter.rect_filled(bar_rect, CornerRadius::same(4), Color32::from_rgb(0x10, 0x12, 0x18));
    let segs = 40;
    let mut mesh = Mesh::default();
    let grad = wanga_core::Gradient1D::new(stops.clone());
    for i in 0..=segs {
        let t = i as f32 / segs as f32;
        let c = grad.eval(t, [1.0; 4]);
        let mut ldr = hdr_to_color32([c[0] / (1.0 + c[0] * 0.15), c[1] / (1.0 + c[1] * 0.15), c[2] / (1.0 + c[2] * 0.15), 1.0]);
        ldr = Color32::from_rgb(ldr.r(), ldr.g(), ldr.b());
        let x = bar_rect.left() + t * bar_rect.width();
        mesh.colored_vertex(Pos2::new(x, bar_rect.top() + 3.0), ldr);
        mesh.colored_vertex(Pos2::new(x, bar_rect.bottom() - 3.0), ldr);
        if i < segs {
            let b = (i as u32) * 2;
            mesh.add_triangle(b, b + 1, b + 2);
            mesh.add_triangle(b + 1, b + 2, b + 3);
        }
    }
    painter.add(egui::Shape::mesh(mesh));
    painter.rect_stroke(bar_rect, CornerRadius::same(4), Stroke::new(1.0, BORDER), egui::StrokeKind::Inside);

    // Determine hovered stop for dragging / right-click delete.
    let pointer = ui.input(|i| i.pointer.interact_pos());
    let mut hovered: Option<usize> = None;
    if let Some(p) = pointer {
        if handle_zone.contains(p) {
            let mut best = 12.0f32;
            for (i, s) in stops.iter().enumerate() {
                let x = bar_rect.left() + s.t.clamp(0.0, 1.0) * bar_rect.width();
                let d = (p.x - x).abs();
                if d < best {
                    best = d;
                    hovered = Some(i);
                }
            }
        }
    }
    if bar_resp.drag_started() {
        if let Some(h) = hovered {
            *selected = h;
        }
    }
    if bar_resp.dragged() {
        if let Some(p) = pointer {
            let t = ((p.x - bar_rect.left()) / bar_rect.width().max(1.0)).clamp(0.0, 1.0);
            let idx = if let Some(h) = hovered { h } else { *selected };
            if idx < stops.len() && (stops[idx].t - t).abs() > 0.002 {
                stops[idx].t = t;
                changed = true;
            }
        }
    }
    if bar_resp.double_clicked() && stops.len() < MAX_GRADIENT_STOPS {
        if let Some(p) = pointer {
            let t = ((p.x - bar_rect.left()) / bar_rect.width().max(1.0)).clamp(0.0, 1.0);
            let c = grad.eval(t, [1.0; 4]);
            stops.push(GradientStop { t, color: c });
            stops.sort_by(|a, b| a.t.total_cmp(&b.t));
            *selected = stops.iter().position(|s| s.t == t).unwrap_or(*selected);
            changed = true;
        }
    }
    if bar_resp.secondary_clicked() {
        if let Some(h) = hovered {
            if stops.len() > 2 {
                stops.remove(h);
                *selected = (*selected).min(stops.len() - 1);
                changed = true;
            }
        }
    }

    // Draw stop handles as small downward pennants.
    for (i, s) in stops.iter().enumerate() {
        let x = bar_rect.left() + s.t.clamp(0.0, 1.0) * bar_rect.width();
        let top = bar_rect.top() - 4.0;
        let sel = i == *selected;
        let col = hdr_to_color32(s.color);
        let pts = vec![
            Pos2::new(x, top),
            Pos2::new(x + 5.0, top + 4.0),
            Pos2::new(x + 3.5, top + 12.0),
            Pos2::new(x - 3.5, top + 12.0),
            Pos2::new(x - 5.0, top + 4.0),
        ];
        painter.add(egui::Shape::convex_polygon(pts, col, Stroke::new(if sel { 1.6 } else { 1.0 }, if sel { TEXT } else { Color32::from_black_alpha(180) })));
    }
    changed
}

/// Compact toggle drawn as a pill switch. Returns true if clicked.
pub fn toggle_pill(ui: &mut Ui, on: &mut bool, label: &str) -> bool {
    let mut clicked = false;
    ui.horizontal(|ui| {
        let (rect, resp) = ui.allocate_exact_size(egui::vec2(30.0, 16.0), Sense::click());
        let bg = if *on { Color32::from_rgb(0x1B, 0x4A, 0x3B) } else { BG_SURFACE };
        let knob = if *on { GREEN } else { MUTED };
        ui.painter().rect_filled(rect, CornerRadius::same(8), bg);
        ui.painter().rect_stroke(rect, CornerRadius::same(8), Stroke::new(1.0, if *on { GREEN.gamma_multiply(0.5) } else { BORDER }), egui::StrokeKind::Inside);
        let kx = if *on { rect.right() - 8.0 } else { rect.left() + 8.0 };
        ui.painter().circle_filled(Pos2::new(kx, rect.center().y), 5.5, knob);
        if resp.clicked() {
            *on = !*on;
            clicked = true;
        }
        ui.label(RichText::new(label).font(font_ui(11.5)).color(if *on { TEXT } else { TEXT2 }));
    });
    clicked
}

/// Label + slider row for a numeric parameter.
pub fn slider_row(ui: &mut Ui, label: &str, value: &mut f32, range: std::ops::RangeInclusive<f32>, suffix: &str, decimals: usize) -> bool {
    let mut changed = false;
    ui.horizontal(|ui| {
        ui.label(RichText::new(label).font(font_ui(11.5)).color(TEXT2));
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            ui.label(RichText::new(format!("{:.*}{}", decimals, value, suffix)).font(font_mono(10.5)).color(TEXT));
        });
    });
    let resp = ui.add(egui::Slider::new(value, range).show_value(false).trailing_fill(true));
    if resp.changed() {
        changed = true;
    }
    ui.add_space(2.0);
    changed
}

/// Centered small icon-ish button used by transport and toolbars.
pub fn tool_button(ui: &mut Ui, text: &str, active: bool, tooltip: &str) -> bool {
    let text_color = if active { TEXT } else { TEXT2 };
    let fill = if active { Color32::from_rgb(0x23, 0x3A, 0x52) } else { BG_SURFACE };
    let stroke = if active { FOCUS } else { BORDER };
    let resp = ui.add(egui::Button::new(RichText::new(text).font(font_mono(10.5)).color(text_color)).fill(fill).stroke(Stroke::new(1.0, stroke)).corner_radius(CornerRadius::same(4)));
    if tooltip.is_empty() {
        resp.clicked()
    } else {
        resp.on_hover_text(tooltip).clicked()
    }
}

/// Primary studio action button (blue fill, focus outline; muted when disabled).
pub fn primary_button(ui: &mut Ui, label: &str, enabled: bool, tooltip: &str) -> bool {
    let (fill, stroke, fg) = if enabled {
        (Color32::from_rgb(0x1C, 0x3F, 0x66), FOCUS, Color32::from_rgb(0xDC, 0xEE, 0xFF))
    } else {
        (BG_SURFACE, BORDER, MUTED)
    };
    let btn = egui::Button::new(RichText::new(label).font(font_mono(9.5)).color(fg))
        .fill(fill)
        .stroke(Stroke::new(1.0, stroke))
        .corner_radius(CornerRadius::same(4));
    let resp = ui.add_enabled(enabled, btn);
    if tooltip.is_empty() {
        resp.clicked()
    } else {
        resp.on_hover_text(tooltip).clicked()
    }
}

/// Fixed-size primary studio action button used by modals.
pub fn primary_button_sized(ui: &mut Ui, size: Vec2, label: &str) -> bool {
    ui.add_sized(
        size,
        egui::Button::new(RichText::new(label).font(font_mono(10.0)).color(Color32::from_rgb(0xDC, 0xEE, 0xFF)))
            .fill(Color32::from_rgb(0x1C, 0x3F, 0x66))
            .stroke(Stroke::new(1.0, FOCUS))
            .corner_radius(CornerRadius::same(4)),
    )
    .clicked()
}

/// Shared interactive Size-over-Life curve editor (drag to sculpt, dbl-click add, r-click delete).
pub fn size_curve_editor(
    ui: &mut Ui,
    keys: &mut Vec<CurveKey>,
    mut selected_key: Option<&mut usize>,
    dragging_key: &mut Option<usize>,
    height: f32,
    show_vgrid: bool,
) -> bool {
    let mut changed = false;
    let (rect, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width().max(100.0), height), Sense::click_and_drag());
    let p = ui.painter_at(rect);
    p.rect_filled(rect, CornerRadius::same(4), BG_CANVAS);
    p.rect_stroke(rect, CornerRadius::same(4), Stroke::new(1.0, BORDER), StrokeKind::Inside);
    let inner = rect.shrink(if show_vgrid { 12.0 } else { 6.0 });
    let grid_start = if show_vgrid { 0 } else { 1 };
    let grid_end = if show_vgrid { 4 } else { 3 };
    for i in grid_start..=grid_end {
        let y = inner.top() + inner.height() * i as f32 / 4.0;
        p.hline(inner.left()..=inner.right(), y, Stroke::new(1.0, BORDER_SOFT));
        if show_vgrid {
            let x = inner.left() + inner.width() * i as f32 / 4.0;
            p.vline(x, inner.top()..=inner.bottom(), Stroke::new(1.0, BORDER_SOFT));
        }
    }
    if keys.len() < 2 {
        *keys = vec![CurveKey { t: 0.0, v: 1.0 }, CurveKey { t: 1.0, v: 0.1 }];
        *dragging_key = None;
    }
    keys.sort_by(|a, b| a.t.total_cmp(&b.t));
    if dragging_key.is_some_and(|i| i >= keys.len()) {
        *dragging_key = None;
    }
    if let Some(sel) = selected_key.as_deref_mut() {
        if *sel >= keys.len() {
            *sel = 0;
        }
    }

    let to_screen = |t: f32, v: f32| {
        Pos2::new(
            inner.left() + t.clamp(0.0, 1.0) * inner.width(),
            inner.bottom() - (v.clamp(0.0, 2.0) / 2.0) * inner.height(),
        )
    };
    let from_screen = |pos: Pos2| {
        (
            ((pos.x - inner.left()) / inner.width().max(1.0)).clamp(0.0, 1.0),
            ((inner.bottom() - pos.y) / inner.height().max(1.0) * 2.0).clamp(0.0, 2.0),
        )
    };

    if let Some(ptr) = ui.input(|i| i.pointer.interact_pos()) {
        if resp.drag_started() {
            let hit = keys.iter().enumerate().find(|(_, k)| to_screen(k.t, k.v).distance(ptr) <= 10.0).map(|(i, _)| i);
            *dragging_key = hit;
            if let (Some(i), Some(sel)) = (hit, selected_key.as_deref_mut()) {
                *sel = i;
            }
        }
        if resp.dragged() {
            if let Some(i) = *dragging_key {
                if let Some(k) = keys.get_mut(i) {
                    let (t, v) = from_screen(ptr);
                    k.t = t;
                    k.v = v;
                    changed = true;
                    // The moved key can cross its neighbours: re-sort now and keep dragging the
                    // same key next frame instead of whatever key slid into slot `i`.
                    let moved = *k;
                    let new_idx = resort_dragged_key(keys, i, moved);
                    *dragging_key = Some(new_idx);
                    if let Some(sel) = selected_key.as_deref_mut() {
                        *sel = new_idx;
                    }
                }
            }
        }
        if resp.drag_stopped() {
            *dragging_key = None;
        }
        if resp.double_clicked() && keys.len() < 8 {
            let (t, v) = from_screen(ptr);
            keys.push(CurveKey { t, v });
            keys.sort_by(|a, b| a.t.total_cmp(&b.t));
            changed = true;
        }
        if resp.secondary_clicked() && keys.len() > 2 {
            if let Some(hit) = keys.iter().enumerate().find(|(_, k)| to_screen(k.t, k.v).distance(ptr) <= 10.0).map(|(i, _)| i) {
                keys.remove(hit);
                if let Some(sel) = selected_key.as_deref_mut() {
                    if *sel > hit {
                        *sel -= 1;
                    } else if *sel == hit {
                        *sel = hit.min(keys.len() - 1);
                    }
                }
                if let Some(i) = *dragging_key {
                    if i == hit {
                        *dragging_key = None;
                    } else if i > hit {
                        *dragging_key = Some(i - 1);
                    }
                }
                changed = true;
            }
        }
    }
    keys.sort_by(|a, b| a.t.total_cmp(&b.t));
    let curve = wanga_core::Curve1D::new(keys.clone());
    let segs = if show_vgrid { 48 } else { 32 };
    let pts: Vec<Pos2> = (0..=segs)
        .map(|k| {
            let t = k as f32 / segs as f32;
            to_screen(t, curve.eval(t, 1.0))
        })
        .collect();
    p.add(egui::Shape::line(pts, Stroke::new(if show_vgrid { 2.0 } else { 1.6 }, ORANGE)));
    let sel_idx = selected_key.as_deref().copied();
    for (i, k) in keys.iter().enumerate() {
        let pt = to_screen(k.t, k.v);
        let sel = sel_idx == Some(i);
        let r = if sel { 5.0 } else if show_vgrid { 4.0 } else { 3.5 };
        p.circle_filled(pt, r, if sel { FOCUS } else { BG_CANVAS });
        p.circle_stroke(pt, r, Stroke::new(1.5, if sel { TEXT } else { ORANGE }));
    }
    changed
}

/// Sort `keys` by time after a key moved from `from` and return its new index. When keys share
/// the same `(t, v)`, prefer the closest index so the handle under the pointer stays active.
fn resort_dragged_key(keys: &mut [CurveKey], from: usize, moved: CurveKey) -> usize {
    keys.sort_by(|a, b| a.t.total_cmp(&b.t));
    keys.iter()
        .enumerate()
        .filter(|(_, k)| **k == moved)
        .map(|(i, _)| i)
        .min_by_key(|i| (*i).abs_diff(from))
        .unwrap_or_else(|| from.min(keys.len().saturating_sub(1)))
}

/// Compact zoom slider (`label` + slider + percentage readout; clicking `%` resets to `default_val`).
pub fn zoom_slider(
    ui: &mut Ui,
    label: &str,
    value: &mut f32,
    range: std::ops::RangeInclusive<f32>,
    default_val: f32,
    width: f32,
    tooltip: &str,
) -> bool {
    let mut changed = false;
    let label_w = if label.is_empty() { 0.0 } else { label.len() as f32 * 6.5 + 8.0 };
    let total_w = label_w + width + 42.0;
    ui.allocate_ui_with_layout(Vec2::new(total_w, 20.0), egui::Layout::left_to_right(egui::Align::Center), |ui| {
        ui.spacing_mut().item_spacing.x = 4.0;
        if !label.is_empty() {
            micro_label(ui, label, MUTED);
        }
        let prev = ui.spacing().slider_width;
        ui.spacing_mut().slider_width = width;
        let resp = ui.add(egui::Slider::new(value, range).show_value(false).trailing_fill(true));
        ui.spacing_mut().slider_width = prev;
        if resp.changed() {
            changed = true;
        }
        let pct = format!("{:.0}%", *value * 100.0);
        let pct_btn = ui.add(egui::Button::new(RichText::new(pct).font(font_mono(9.0)).color(TEXT2)).frame(false));
        if pct_btn.on_hover_text(format!("{tooltip} · Click to reset")).clicked() {
            *value = default_val;
            changed = true;
        }
    });
    changed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dragged_curve_key_keeps_its_index_after_resort() {
        let key = |t, v| CurveKey { t, v };
        let mut keys = vec![key(0.0, 0.2), key(0.4, 1.0), key(0.9, 0.1)];
        // Drag the first key past the second: it moves from slot 0 to slot 1.
        keys[0] = key(0.6, 0.8);
        let moved = keys[0];
        let idx = resort_dragged_key(&mut keys, 0, moved);
        assert_eq!(idx, 1);
        assert_eq!(keys[idx], moved);
        assert_eq!(keys.iter().map(|k| k.t).collect::<Vec<_>>(), vec![0.4, 0.6, 0.9]);

        // Drag it back across the first key: the index follows it again.
        keys[idx] = key(0.1, 0.8);
        let moved = keys[idx];
        let idx = resort_dragged_key(&mut keys, idx, moved);
        assert_eq!(idx, 0);
        assert_eq!(keys[idx], moved);
        assert_eq!(keys.iter().map(|k| k.t).collect::<Vec<_>>(), vec![0.1, 0.4, 0.9]);

        // Duplicate (t, v) keys keep the closest slot so the handle under the pointer stays active.
        let mut dup = vec![key(0.5, 1.0), key(0.5, 1.0), key(0.9, 0.0)];
        let moved = dup[1];
        let idx = resort_dragged_key(&mut dup, 1, moved);
        assert_eq!(idx, 1);
    }
}

