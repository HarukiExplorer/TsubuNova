//! `SEQUENCER // TIMELINE` panel: custom-painted multi-track timeline with inline curves,
//! playhead scrubbing, audio cue markers and transport controls.

use crate::theme::*;
use egui::{Color32, CornerRadius, Pos2, Rect, RichText, Sense, Stroke, Ui, Vec2};
use wanga_format::{EffectDoc, SpawnMode};

#[derive(Debug, Clone)]
pub struct SeqState {
    pub zoom: f32,
    pub snap: bool,
    pub curve_view: bool,
    pub dragging_edge: Option<(String, bool)>, // (emitter_id, is_end)
}

impl Default for SeqState {
    fn default() -> Self {
        Self { zoom: 1.0, snap: true, curve_view: true, dragging_edge: None }
    }
}

pub struct SeqAction {
    pub seek: Option<f32>,
    pub select: Option<String>,
    /// Document edit that needs the GPU simulation rebuilt (spawn window trims).
    pub changed: bool,
    /// Playback-only document edit (`doc.looping`); marks the document dirty without a sim rebuild.
    pub loop_changed: bool,
}

/// Timecode `MM:SS.ss`.
pub fn timecode(t: f32) -> String {
    let t = t.max(0.0);
    let m = (t / 60.0).floor() as u32;
    let s = t - m as f32 * 60.0;
    format!("{:02}:{:05.2}", m, s)
}

#[allow(clippy::too_many_arguments)]
pub fn show_sequencer(
    ui: &mut Ui,
    doc: &mut EffectDoc,
    time: f32,
    playing: &mut bool,
    selected: &Option<String>,
    state: &mut SeqState,
) -> SeqAction {
    let mut action = SeqAction { seek: None, select: None, changed: false, loop_changed: false };
    let duration = doc.duration_sec.max(0.05);
    let frame = 1.0 / doc.fps as f32;

    // --- Toolbar ---
    egui::Frame::NONE.fill(BG_PANEL).inner_margin(egui::Margin::symmetric(8, 4)).show(ui, |ui| {
        let compact = ui.available_width() < 560.0;
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 4.0;
            if crate::widgets::tool_button(ui, "|<", false, "Go to start (Home)") {
                action.seek = Some(0.0);
            }
            if crate::widgets::tool_button(ui, "<", false, "Step backward 1 frame") {
                *playing = false;
                action.seek = Some((time - frame).max(0.0));
            }
            let play_label = if *playing { "II" } else { ">" };
            if crate::widgets::tool_button(ui, play_label, *playing, "Play / Pause (Space)") {
                *playing = !*playing;
            }
            if crate::widgets::tool_button(ui, ">", false, "Step forward 1 frame") {
                *playing = false;
                action.seek = Some((time + frame).min((duration - frame).max(0.0)));
            }
            if crate::widgets::tool_button(ui, ">|", false, "Go to end") {
                action.seek = Some((duration - frame).max(0.0));
            }
            if crate::widgets::tool_button(ui, "LOOP", doc.looping, "Toggle loop") {
                doc.looping = !doc.looping;
                action.loop_changed = true;
            }
            ui.label(RichText::new(format!("{} / {}", timecode(time), timecode(duration))).font(font_mono(10.0)).color(TEXT));
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                ui.spacing_mut().item_spacing.x = 4.0;
                if crate::widgets::tool_button(ui, "FIT", false, "Reset timeline zoom to 100%") {
                    state.zoom = 1.0;
                }
                crate::widgets::zoom_slider(ui, if compact { "" } else { "ZOOM" }, &mut state.zoom, 1.0..=6.0, 1.0, if compact { 56.0 } else { 84.0 }, "Timeline zoom");
                if crate::widgets::tool_button(ui, "SNAP", state.snap, "Snap to frames") {
                    state.snap = !state.snap;
                }
                if crate::widgets::tool_button(ui, "CURVES", state.curve_view, "Show inline curves") {
                    state.curve_view = !state.curve_view;
                }
            });
        });
    });

    // --- Canvas ---
    let row_h = 23.0;
    let ruler_h = 24.0;
    let label_w = 142.0;
    let emitters: Vec<&wanga_format::EmitterNode> = doc.enabled_emitters();
    let needed_h = ruler_h + emitters.len() as f32 * row_h + 8.0;
    let canvas_h = ui.available_height().max(needed_h);
    let (canvas, resp) = ui.allocate_exact_size(Vec2::new(ui.available_width(), canvas_h), Sense::click_and_drag());
    let painter = ui.painter_at(canvas);
    painter.rect_filled(canvas, CornerRadius::ZERO, BG_PANEL);

    let track_left = canvas.left() + label_w;
    let track_w = (canvas.right() - track_left - 10.0).max(80.0);
    let visible_span = duration / state.zoom;
    let view_start = if state.zoom <= 1.001 {
        0.0
    } else {
        (time - visible_span * 0.45).clamp(0.0, (duration - visible_span).max(0.0))
    };
    let x_of = |t: f32| -> f32 { track_left + ((t - view_start) / visible_span) * track_w };
    let t_of = |x: f32| -> f32 { (view_start + ((x - track_left) / track_w) * visible_span).clamp(0.0, duration) };

    // Left label column background.
    let labels_rect = Rect::from_min_max(canvas.left_top(), Pos2::new(track_left - 1.0, canvas.bottom()));
    painter.rect_filled(labels_rect, CornerRadius::ZERO, BG_SHELL);
    painter.vline(track_left - 1.0, canvas.top()..=canvas.bottom(), Stroke::new(1.0, BORDER));
    painter.hline(canvas.left()..=canvas.right(), canvas.top() + ruler_h, Stroke::new(1.0, BORDER));

    // Ruler ticks.
    let target_ticks = 10.0 / state.zoom.clamp(1.0, 3.0);
    let raw_step = duration / target_ticks;
    let steps = [0.05f32, 0.1, 0.2, 0.25, 0.5, 1.0, 2.0, 4.0, 5.0, 10.0];
    let tick_step = steps.iter().copied().find(|s| *s >= raw_step).unwrap_or(10.0);
    painter.text(Pos2::new(canvas.left() + 10.0, canvas.top() + 12.0), egui::Align2::LEFT_CENTER, "TRACK TIMER", font_mono(8.5), MUTED);
    let mut tk = (view_start / tick_step).ceil() * tick_step;
    while tk <= view_start + visible_span + 1e-4 {
        let x = x_of(tk);
        if x >= track_left && x <= canvas.right() - 4.0 {
            painter.vline(x, canvas.top() + 14.0..=canvas.top() + ruler_h, Stroke::new(1.0, BORDER));
            painter.text(Pos2::new(x + 3.0, canvas.top() + 11.0), egui::Align2::LEFT_CENTER, format!("{:.2}", tk), font_mono(8.5), MUTED);
            // Vertical grid.
            painter.vline(x, canvas.top() + ruler_h..=canvas.bottom(), Stroke::new(1.0, Color32::from_rgb(0x20, 0x23, 0x2B)));
        }
        tk += tick_step;
    }
    // Audio cue markers.
    for cue in &doc.audio_cues {
        let x = x_of(cue.at_sec);
        if x >= track_left && x <= canvas.right() {
            painter.vline(x, canvas.top() + 2.0..=canvas.top() + ruler_h, Stroke::new(1.5, AMBER));
            painter.circle_filled(Pos2::new(x, canvas.top() + 2.0), 2.2, AMBER);
        }
    }

    // Clip ruler + tracks vertically.
    let tracks_top = canvas.top() + ruler_h;
    let pointer = ui.input(|i| i.pointer.interact_pos());

    for (row, em) in emitters.iter().enumerate() {
        let y0 = tracks_top + row as f32 * row_h;
        if y0 > canvas.bottom() {
            break;
        }
        let row_rect = Rect::from_min_max(Pos2::new(canvas.left(), y0), Pos2::new(canvas.right(), y0 + row_h));
        let is_sel = selected.as_deref() == Some(em.id.as_str());
        let accent = emitter_accent(row);
        if is_sel {
            painter.rect_filled(row_rect, CornerRadius::ZERO, Color32::from_rgb(0x22, 0x26, 0x31));
        }
        painter.hline(canvas.left()..=canvas.right(), y0 + row_h, Stroke::new(1.0, Color32::from_rgb(0x23, 0x27, 0x30)));
        // Label: color bar + name + dot tag.
        painter.rect_filled(Rect::from_min_size(Pos2::new(canvas.left() + 8.0, y0 + 5.0), Vec2::new(3.0, row_h - 10.0)), CornerRadius::same(1), accent);
        let name_clip = Rect::from_min_max(Pos2::new(canvas.left() + 16.0, y0), Pos2::new(track_left - 20.0, y0 + row_h));
        painter.with_clip_rect(name_clip).text(Pos2::new(canvas.left() + 18.0, y0 + row_h * 0.5), egui::Align2::LEFT_CENTER, &em.name, font_ui(10.5), if is_sel { TEXT } else { TEXT2 });
        painter.circle_filled(Pos2::new(track_left - 12.0, y0 + row_h * 0.5), 2.5, if em.visible { accent } else { MUTED });

        // Spawn window bar.
        let start = em.spawn.start_sec.max(0.0).min(duration);
        let dur = if em.spawn.mode == SpawnMode::Burst && em.spawn.rate <= 0.0 { 0.12 } else { em.spawn.duration_sec.min(duration - start) };
        let end = (start + dur).min(duration);
        let x0 = x_of(start).max(track_left);
        let x1 = x_of(end).min(canvas.right() - 10.0).max(x0 + 6.0);
        let bar_rect = Rect::from_min_max(Pos2::new(x0, y0 + 6.0), Pos2::new(x1, y0 + row_h - 6.0));
        if bar_rect.right() > track_left && bar_rect.left() < canvas.right() {
            let fill = accent.gamma_multiply(if is_sel { 0.42 } else { 0.24 });
            painter.rect_filled(bar_rect, CornerRadius::same(3), fill);
            painter.rect_stroke(bar_rect, CornerRadius::same(3), Stroke::new(1.0, accent.gamma_multiply(if is_sel { 0.9 } else { 0.5 })), egui::StrokeKind::Inside);
            // Burst diamonds.
            for b in &em.spawn.bursts {
                let bx = x_of(b.time);
                if bx >= track_left {
                    let cy = y0 + row_h * 0.5;
                    let pts = vec![Pos2::new(bx, cy - 4.0), Pos2::new(bx + 4.0, cy), Pos2::new(bx, cy + 4.0), Pos2::new(bx - 4.0, cy)];
                    painter.add(egui::Shape::convex_polygon(pts, accent, Stroke::new(1.0, Color32::from_black_alpha(150))));
                }
            }
            // Inline lifetime curve on the selected track (size-over-life).
            if is_sel && state.curve_view {
                let curve = em.renderer.size_curve();
                let pts: Vec<Pos2> = (0..=24)
                    .map(|k| {
                        let t = k as f32 / 24.0;
                        let v = curve.eval(t, 1.0).clamp(0.0, 1.6);
                        Pos2::new(x0 + (x1 - x0) * t, y0 + row_h - 5.0 - (v / 1.6) * (row_h - 12.0))
                    })
                    .collect();
                painter.add(egui::Shape::line(pts, Stroke::new(1.5, TEXT.gamma_multiply(0.9))));
                for key in &curve.keys {
                    let kx = x0 + (x1 - x0) * key.t.clamp(0.0, 1.0);
                    let ky = y0 + row_h - 5.0 - (key.v.clamp(0.0, 1.6) / 1.6) * (row_h - 12.0);
                    painter.circle_filled(Pos2::new(kx, ky), 2.6, accent);
                    painter.circle_stroke(Pos2::new(kx, ky), 2.6, Stroke::new(1.0, TEXT));
                }
            }
        }
        // Row selection click.
        if is_sel {
            painter.vline(track_left - 1.0, y0..=y0 + row_h, Stroke::new(2.0, accent));
        }
    }

    // Empty-area hint if few tracks.
    if emitters.is_empty() {
        painter.text(canvas.center(), egui::Align2::CENTER_CENTER, "No enabled emitters", font_mono(11.0), MUTED);
    }

    // Playhead.
    let px = x_of(time);
    if px >= track_left - 1.0 && px <= canvas.right() {
        painter.vline(px, canvas.top() + 2.0..=canvas.bottom(), Stroke::new(1.5, Color32::from_rgb(0xE8, 0xED, 0xF6)));
        let pts = vec![Pos2::new(px, canvas.top() + 2.0), Pos2::new(px + 5.0, canvas.top() + 8.0), Pos2::new(px + 3.0, canvas.top() + 14.0), Pos2::new(px, canvas.top() + 14.0), Pos2::new(px - 3.0, canvas.top() + 14.0), Pos2::new(px - 5.0, canvas.top() + 8.0)];
        painter.add(egui::Shape::convex_polygon(pts, Color32::from_rgb(0xE8, 0xED, 0xF6), Stroke::NONE));
    }

    // Collect emitter bar edge hit targets for drag trimming before dropping immutable borrow.
    let mut edge_hits: Vec<(String, Rect, Rect)> = Vec::new();
    for (row, em) in emitters.iter().enumerate() {
        let y0 = tracks_top + row as f32 * row_h;
        let start = em.spawn.start_sec.max(0.0).min(duration);
        let dur = if em.spawn.mode == SpawnMode::Burst && em.spawn.rate <= 0.0 { 0.12 } else { em.spawn.duration_sec.min(duration - start) };
        let x0 = x_of(start).max(track_left);
        let x1 = x_of((start + dur).min(duration)).min(canvas.right() - 10.0).max(x0 + 6.0);
        let left_h = Rect::from_min_max(Pos2::new(x0 - 5.0, y0 + 4.0), Pos2::new(x0 + 5.0, y0 + row_h - 4.0));
        let right_h = Rect::from_min_max(Pos2::new(x1 - 5.0, y0 + 4.0), Pos2::new(x1 + 5.0, y0 + row_h - 4.0));
        edge_hits.push((em.id.clone(), left_h, right_h));
    }
    let row_ids: Vec<String> = emitters.iter().map(|e| e.id.clone()).collect();
    let row_count = row_ids.len();
    drop(emitters);

    // Scrub / trim / select interaction.
    let scrub_rect = Rect::from_min_max(Pos2::new(track_left, canvas.top()), Pos2::new(canvas.right(), canvas.top() + ruler_h));
    if resp.drag_started() {
        if let Some(p) = pointer {
            for (eid, lh, rh) in &edge_hits {
                if rh.contains(p) {
                    state.dragging_edge = Some((eid.clone(), true));
                    break;
                } else if lh.contains(p) {
                    state.dragging_edge = Some((eid.clone(), false));
                    break;
                }
            }
        }
    }
    if resp.dragged() {
        if let Some(p) = pointer {
            if let Some((eid, is_end)) = state.dragging_edge.clone() {
                let mut t = t_of(p.x);
                if state.snap {
                    t = (t / frame).round() * frame;
                }
                if let Some(em) = doc.emitter_mut(&eid) {
                    if is_end {
                        em.spawn.duration_sec = (t - em.spawn.start_sec).clamp(0.05, duration);
                    } else {
                        let old_end = (em.spawn.start_sec + em.spawn.duration_sec).min(duration);
                        em.spawn.start_sec = t.clamp(0.0, (old_end - 0.05).max(0.0));
                        em.spawn.duration_sec = (old_end - em.spawn.start_sec).max(0.05);
                    }
                    action.changed = true;
                }
            } else if scrub_rect.contains(p) {
                let mut t = t_of(p.x);
                if state.snap {
                    t = (t / frame).round() * frame;
                }
                action.seek = Some(t.clamp(0.0, duration));
            }
        }
    }
    if resp.drag_stopped() {
        state.dragging_edge = None;
    }
    if resp.clicked() {
        if let Some(p) = pointer {
            if scrub_rect.contains(p) && p.x >= track_left {
                let mut t = t_of(p.x);
                if state.snap {
                    t = (t / frame).round() * frame;
                }
                action.seek = Some(t.clamp(0.0, duration));
            } else if p.y > tracks_top && p.y <= tracks_top + row_count as f32 * row_h {
                // Clicking a row label or its lane selects that track.
                let row = ((p.y - tracks_top) / row_h).floor() as usize;
                if let Some(eid) = row_ids.get(row) {
                    action.select = Some(eid.clone());
                }
            }
        }
    }
    action
}
