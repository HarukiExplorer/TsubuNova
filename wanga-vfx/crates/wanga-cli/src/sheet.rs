//! `wanga sheet`: render a labelled contact sheet of all library presets and
//! procedural GPU sprite shapes into one PNG (used for visual review).

use std::path::Path;
use wanga_format::EffectDoc;
use wanga_library::{PresetEntry, SpriteAsset, PRESETS, SPRITE_ASSETS};
use wanga_render::{EffectRenderer, FrameSource, RenderSettings};
use wanga_sim_gpu::{create_headless_context, GpuSim};

const CELL_W: u32 = 420;
const CELL_H: u32 = 252;
const COLS: usize = 5;
const PAD: u32 = 16;
const GAP: u32 = 12;
const CAPTION_H: u32 = 28;
const HEADER_H: u32 = 66;
const SECTION_H: u32 = 30;

const BG: [u8; 3] = [0x0E, 0x11, 0x18];
const BAR: [u8; 3] = [0x15, 0x1A, 0x25];
const GOLD: [u8; 3] = [0xEA, 0xB3, 0x08];
const CYAN: [u8; 3] = [0x3E, 0xC8, 0xE8];
const WHITE: [u8; 3] = [0xE6, 0xEC, 0xF4];
const MUTED: [u8; 3] = [0x86, 0x92, 0xA6];
const BORDER: [u8; 3] = [0x2A, 0x31, 0x40];

/// 5x7 bitmap font. Each glyph is 7 rows of 5 cells, `/`-separated, `#` = lit.
const FONT: &[(char, &str)] = &[
    ('A', ".###./#...#/#...#/#####/#...#/#...#/#...#"),
    ('B', "####./#...#/#...#/####./#...#/#...#/####."),
    ('C', ".###./#...#/#..../#..../#..../#...#/.###."),
    ('D', "####./#...#/#...#/#...#/#...#/#...#/####."),
    ('E', "#####/#..../#..../####./#..../#..../#####"),
    ('F', "#####/#..../#..../####./#..../#..../#...."),
    ('G', ".###./#...#/#..../#.###/#...#/#...#/.###."),
    ('H', "#...#/#...#/#...#/#####/#...#/#...#/#...#"),
    ('I', ".###./..#../..#../..#../..#../..#../.###."),
    ('J', "..###/...#./...#./...#./...#./#..#./.##.."),
    ('K', "#...#/#..#./#.#../##.../#.#../#..#./#...#"),
    ('L', "#..../#..../#..../#..../#..../#..../#####"),
    ('M', "#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#"),
    ('N', "#...#/##..#/#.#.#/#..##/#...#/#...#/#...#"),
    ('O', ".###./#...#/#...#/#...#/#...#/#...#/.###."),
    ('P', "####./#...#/#...#/####./#..../#..../#...."),
    ('Q', ".###./#...#/#...#/#...#/#.#.#/#..#./.##.#"),
    ('R', "####./#...#/#...#/####./#.#../#..#./#...#"),
    ('S', ".####/#..../#..../.###./....#/....#/####."),
    ('T', "#####/..#../..#../..#../..#../..#../..#.."),
    ('U', "#...#/#...#/#...#/#...#/#...#/#...#/.###."),
    ('V', "#...#/#...#/#...#/#...#/#...#/.#.#./..#.."),
    ('W', "#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#"),
    ('X', "#...#/#...#/.#.#./..#../.#.#./#...#/#...#"),
    ('Y', "#...#/#...#/.#.#./..#../..#../..#../..#.."),
    ('Z', "#####/....#/...#./..#../.#.../#..../#####"),
    ('0', ".###./#...#/#..##/#.#.#/##..#/#...#/.###."),
    ('1', "..#../.##../..#../..#../..#../..#../.###."),
    ('2', ".###./#...#/....#/...#./..#../.#.../#####"),
    ('3', "####./....#/....#/.###./....#/....#/####."),
    ('4', "...#./..##./.#.#./#..#./#####/...#./...#."),
    ('5', "#####/#..../####./....#/....#/#...#/.###."),
    ('6', ".###./#...#/#..../####./#...#/#...#/.###."),
    ('7', "#####/....#/...#./..#../.#.../.#.../.#..."),
    ('8', ".###./#...#/#...#/.###./#...#/#...#/.###."),
    ('9', ".###./#...#/#...#/.####/....#/#...#/.###."),
    (' ', "...../...../...../...../...../...../....."),
    ('-', "...../...../...../#####/...../...../....."),
    ('.', "...../...../...../...../...../..##./..##."),
    (':', "...../..#../..#../...../..#../..#../....."),
    ('/', "....#/....#/...#./..#../.#.../#..../#...."),
    ('+', "...../..#../..#../#####/..#../..#../....."),
    ('#', ".#.#./.#.#./#####/.#.#./#####/.#.#./.#.#."),
    ('_', "...../...../...../...../...../...../#####"),
    ('(', "...#./..#../.#.../.#.../.#.../..#../...#."),
    (')', ".#.../..#../...#./...#./...#./..#../.#..."),
    (',', "...../...../...../...../..##./..#../.#..."),
    ('%', "##..#/##..#/...#./..#../.#.../#..##/#..##"),
    ('*', "...../#.#.#/.###./#####/.###./#.#.#/....."),
    ('=', "...../...../#####/...../#####/...../....."),
    ('!', "..#../..#../..#../..#../..#../...../..#.."),
    ('&', ".##../#..#./#.#../.##../#.#.#/#..#./.##.#"),
];

struct Canvas {
    w: u32,
    h: u32,
    px: Vec<u8>,
}

impl Canvas {
    fn new(w: u32, h: u32, bg: [u8; 3]) -> Self {
        let mut px = vec![0u8; (w * h * 4) as usize];
        for chunk in px.chunks_exact_mut(4) {
            chunk.copy_from_slice(&[bg[0], bg[1], bg[2], 255]);
        }
        Self { w, h, px }
    }

    fn fill(&mut self, x: i32, y: i32, w: i32, h: i32, c: [u8; 3]) {
        let x0 = x.max(0) as u32;
        let y0 = y.max(0) as u32;
        let x1 = ((x + w).max(0) as u32).min(self.w);
        let y1 = ((y + h).max(0) as u32).min(self.h);
        for yy in y0..y1 {
            for xx in x0..x1 {
                let i = ((yy * self.w + xx) * 4) as usize;
                self.px[i..i + 3].copy_from_slice(&c);
            }
        }
    }

    fn frame(&mut self, x: i32, y: i32, w: i32, h: i32, c: [u8; 3]) {
        self.fill(x, y, w, 1, c);
        self.fill(x, y + h - 1, w, 1, c);
        self.fill(x, y, 1, h, c);
        self.fill(x + w - 1, y, 1, h, c);
    }

    fn blit(&mut self, x: u32, y: u32, img: &[u8], iw: u32, ih: u32) {
        for row in 0..ih {
            let dy = y + row;
            if dy >= self.h {
                break;
            }
            let src = (row * iw * 4) as usize;
            let dst_row = ((dy * self.w + x) * 4) as usize;
            let copy = ((iw.min(self.w.saturating_sub(x))) * 4) as usize;
            if copy > 0 && src + copy <= img.len() {
                let dst = &mut self.px[dst_row..dst_row + copy];
                dst.copy_from_slice(&img[src..src + copy]);
                for p in dst.chunks_exact_mut(4) {
                    p[3] = 255;
                }
            }
        }
    }

    fn text(&mut self, x: i32, y: i32, text: &str, scale: i32, c: [u8; 3]) {
        let mut cx = x;
        for ch in text.chars() {
            let up = ch.to_ascii_uppercase();
            if let Some((_, rows)) = FONT.iter().find(|(k, _)| *k == up) {
                for (ry, row) in rows.split('/').enumerate() {
                    for (rx, cell) in row.chars().enumerate() {
                        if cell == '#' {
                            self.fill(cx + rx as i32 * scale, y + ry as i32 * scale, scale, scale, c);
                        }
                    }
                }
            }
            cx += 6 * scale;
        }
    }

    fn save(&self, out: &Path) -> Result<(), String> {
        let img: image::RgbaImage = image::ImageBuffer::from_raw(self.w, self.h, self.px.clone()).ok_or_else(|| "bad sheet canvas size".to_string())?;
        img.save(out).map_err(|e| format!("cannot write {}: {e}", out.display()))
    }
}

fn text_width(text: &str, scale: i32) -> i32 {
    (text.chars().count() as i32 * 6 - 1) * scale
}

fn render_cell(renderer: &mut EffectRenderer, device: &std::sync::Arc<wgpu::Device>, queue: &std::sync::Arc<wgpu::Queue>, doc: &EffectDoc, settings: &RenderSettings) -> Result<Vec<u8>, String> {
    let mut sim = GpuSim::new(device.clone(), queue.clone(), doc).map_err(|e| format!("gpu sim: {e}"))?;
    let steps = (settings.time.max(0.0) * doc.fps as f32).round() as u64;
    sim.simulate_to_step(steps);
    let _ = device.poll(wgpu::Maintain::Wait);
    renderer.render(device, queue, doc, FrameSource::Gpu(sim.emitters()), settings);
    renderer.readback_rgba(device, queue).map_err(|e| format!("readback: {e}"))
}

pub fn render_sheet(out: &Path, time_override: Option<f32>) -> Result<(), String> {
    let ctx = create_headless_context().map_err(|e| format!("{e}"))?;
    eprintln!("adapter: {} ({})", ctx.adapter_name, ctx.backend);
    let mut renderer = EffectRenderer::new(&ctx.device);

    let rows_presets = PRESETS.len().div_ceil(COLS) as u32;
    let rows_sprites = SPRITE_ASSETS.len().div_ceil(COLS) as u32;
    let row_h = CELL_H + CAPTION_H + GAP;
    let width = PAD * 2 + COLS as u32 * CELL_W + (COLS as u32 - 1) * GAP;
    let height = HEADER_H + SECTION_H + rows_presets * row_h + SECTION_H + rows_sprites * row_h + PAD - GAP;
    let mut canvas = Canvas::new(width, height, BG);

    // Header band with gold underline.
    canvas.fill(0, 0, width as i32, HEADER_H as i32, BAR);
    canvas.fill(0, HEADER_H as i32 - 2, width as i32, 2, GOLD);
    canvas.text(PAD as i32, 14, "WANGA VFX STUDIO // CINEMA VFX & SPRITE SHEET", 4, WHITE);
    canvas.text(PAD as i32, 46, "10 MULTI-RENDERER PRESETS (3D PBR MESH + RIBBON + BRANCHING BEAM) + 13 GPU SPRITES", 2, MUTED);
    let stamp = format!("PRESETS: {}  SPRITES: {}", PRESETS.len(), SPRITE_ASSETS.len());
    let sw = text_width(&stamp, 2);
    canvas.text(width as i32 - PAD as i32 - sw, 18, &stamp, 2, GOLD);

    let mut y = HEADER_H as i32;

    // --- Presets ---
    canvas.fill(PAD as i32, y + 4, 4, 20, GOLD);
    canvas.text(PAD as i32 + 12, y + 7, &format!("PRESETS ({}) // FULL MULTI-EMITTER EFFECTS", PRESETS.len()), 2, GOLD);
    y += SECTION_H as i32;
    for (i, preset) in PRESETS.iter().enumerate() {
        draw_preset_cell(&mut canvas, &mut renderer, &ctx.device, &ctx.queue, i, preset, y, time_override)?;
    }
    y += (rows_presets * row_h) as i32;

    // --- Sprites ---
    canvas.fill(PAD as i32, y + 4, 4, 20, CYAN);
    canvas.text(PAD as i32 + 12, y + 7, &format!("PROCEDURAL SPRITES ({}) // WGSL SHAPES 0-12", SPRITE_ASSETS.len()), 2, CYAN);
    y += SECTION_H as i32;
    for (i, sprite) in SPRITE_ASSETS.iter().enumerate() {
        draw_sprite_cell(&mut canvas, &mut renderer, &ctx.device, &ctx.queue, i, sprite, y)?;
    }

    if let Some(parent) = out.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
        }
    }
    canvas.save(out)?;
    println!("sheet: {}x{} -> {}", width, height, out.display());
    Ok(())
}

fn cell_origin(i: usize, section_y: i32) -> (u32, u32) {
    let col = (i % COLS) as u32;
    let row = (i / COLS) as u32;
    (PAD + col * (CELL_W + GAP), section_y as u32 + row * (CELL_H + CAPTION_H + GAP))
}

fn caption(canvas: &mut Canvas, x: u32, y: u32, title: &str, idx: &str, accent: [u8; 3]) {
    let cy = (y + CELL_H + 7) as i32;
    let mut name = title.to_ascii_uppercase();
    let max_chars = ((CELL_W as i32 - text_width(idx, 2) - 16) / 12).max(8) as usize;
    if name.chars().count() > max_chars {
        name = name.chars().take(max_chars.saturating_sub(2)).collect::<String>() + "..";
    }
    canvas.text(x as i32, cy, &name, 2, WHITE);
    canvas.text(x as i32 + CELL_W as i32 - text_width(idx, 2), cy, idx, 2, accent);
}

fn draw_preset_cell(canvas: &mut Canvas, renderer: &mut EffectRenderer, device: &std::sync::Arc<wgpu::Device>, queue: &std::sync::Arc<wgpu::Queue>, i: usize, preset: &PresetEntry, section_y: i32, time_override: Option<f32>) -> Result<(), String> {
    let (x, y) = cell_origin(i, section_y);
    let doc = (preset.build)();
    let t = time_override.unwrap_or(preset.preview_time);
    let mut settings = RenderSettings::for_size(CELL_W, CELL_H);
    settings.time = t;
    settings.camera.yaw_deg = 22.0;
    settings.camera.pitch_deg = 10.0;
    settings.camera.distance = preset.preview_dist;
    let rgba = render_cell(renderer, device, queue, &doc, &settings)?;
    canvas.blit(x, y, &rgba, CELL_W, CELL_H);
    canvas.frame(x as i32 - 1, y as i32 - 1, CELL_W as i32 + 2, CELL_H as i32 + 2, BORDER);
    let accent = preset.category.accent_rgb();
    let idx = format!("P{:02}", i + 1);
    caption(canvas, x, y, preset.name, &idx, accent);
    eprintln!("  preset {:02} {} @ {:.2}s", i + 1, preset.name, t);
    Ok(())
}

fn draw_sprite_cell(canvas: &mut Canvas, renderer: &mut EffectRenderer, device: &std::sync::Arc<wgpu::Device>, queue: &std::sync::Arc<wgpu::Queue>, i: usize, sprite: &SpriteAsset, section_y: i32) -> Result<(), String> {
    let (x, y) = cell_origin(i, section_y);
    let doc = wanga_library::sprite_preview_doc(sprite);
    let mut settings = RenderSettings::for_size(CELL_W, CELL_H);
    settings.time = 0.35;
    settings.camera.yaw_deg = 0.0;
    settings.camera.pitch_deg = 0.0;
    settings.camera.distance = 3.5;
    let rgba = render_cell(renderer, device, queue, &doc, &settings)?;
    canvas.blit(x, y, &rgba, CELL_W, CELL_H);
    canvas.frame(x as i32 - 1, y as i32 - 1, CELL_W as i32 + 2, CELL_H as i32 + 2, BORDER);
    let idx = format!("S{:02} #{}", i + 1, sprite.shape.code() as u32);
    // Category accent fallback: use cyan for additive silhouettes, violet for alpha smoke.
    let accent = match sprite.preview_blend {
        wanga_format::BlendMode::Alpha => [0xB8, 0x8C, 0xFF],
        _ => CYAN,
    };
    caption(canvas, x, y, sprite.shape.label(), &idx, accent);
    eprintln!("  sprite {:02} {} ({:?})", i + 1, sprite.shape.label(), sprite.shape);
    Ok(())
}

/// Render a 6x6 Caldera-surpassing shader-ball contact sheet of all 36 Material Lab shaders.
pub fn render_material_sheet(out: &Path, time: f32) -> Result<(), String> {
    let ctx = create_headless_context().map_err(|e| format!("{e}"))?;
    eprintln!("adapter: {} ({})", ctx.adapter_name, ctx.backend);
    let mut mr = wanga_render::MaterialRenderer::new(&ctx.device);

    const MCOLS: usize = 6;
    const MCELL: u32 = 256;
    let rows = wanga_material::MATERIALS.len().div_ceil(MCOLS) as u32;
    let row_h = MCELL + CAPTION_H + GAP;
    let width = PAD * 2 + MCOLS as u32 * MCELL + (MCOLS as u32 - 1) * GAP;
    let height = HEADER_H + SECTION_H + rows * row_h + PAD - GAP;
    let mut canvas = Canvas::new(width, height, BG);

    canvas.fill(0, 0, width as i32, HEADER_H as i32, BAR);
    canvas.fill(0, HEADER_H as i32 - 2, width as i32, 2, CYAN);
    canvas.text(PAD as i32, 14, "WANGA MATERIAL LAB // 36 PROCEDURAL SHADERS", 4, WHITE);
    canvas.text(PAD as i32, 46, "24 CALDERA BATHHOUSE + 12 OPTICAL / MINERAL / ORGANIC / VFX SHADERS // AGX PBR", 2, MUTED);
    let stamp = format!("SHADERS: {}  PBR MAPS", wanga_material::MATERIALS.len());
    canvas.text(width as i32 - PAD as i32 - text_width(&stamp, 2), 18, &stamp, 2, CYAN);

    let section_y = HEADER_H as i32;
    canvas.fill(PAD as i32, section_y + 4, 4, 20, GOLD);
    canvas.text(PAD as i32 + 12, section_y + 7, "CALIBRATION BALL + CRYSTAL / KNOT / RELIEF PREVIEWS (M01-M24 CALDERA, M25-M36 WANGA)", 2, GOLD);
    let grid_y = section_y + SECTION_H as i32;

    for (i, spec) in wanga_material::MATERIALS.iter().enumerate() {
        let params = wanga_material::MaterialParams::from_spec(spec);
        let mut cam = wanga_render::OrbitCamera::default();
        cam.yaw_deg = 24.0;
        cam.pitch_deg = match params.mesh {
            wanga_material::PreviewMesh::ReliefPlate => 34.0,
            _ => 14.0,
        };
        cam.distance = match params.mesh {
            wanga_material::PreviewMesh::CrystalCluster => 3.55,
            wanga_material::PreviewMesh::TorusKnot => 3.45,
            wanga_material::PreviewMesh::ReliefPlate => 3.15,
            wanga_material::PreviewMesh::CalibrationBall => 3.30,
        };
        cam.target = [0.0, 0.0, 0.0];
        mr.render_3d(&ctx.device, &ctx.queue, &params, &cam, time, MCELL, MCELL, 512);
        let rgba = mr.readback_rgba(&ctx.device, &ctx.queue).map_err(|e| format!("{e}"))?;
        let col = (i % MCOLS) as u32;
        let row = (i / MCOLS) as u32;
        let x = PAD + col * (MCELL + GAP);
        let y = grid_y as u32 + row * row_h;
        canvas.blit(x, y, &rgba, MCELL, MCELL);
        canvas.frame(x as i32 - 1, y as i32 - 1, MCELL as i32 + 2, MCELL as i32 + 2, BORDER);
        let idx = format!("M{:02}", i + 1);
        let cy = (y + MCELL + 7) as i32;
        let mut label = spec.name.to_ascii_uppercase();
        let max_chars = ((MCELL as i32 - text_width(&idx, 2) - 10) / 12).max(8) as usize;
        if label.chars().count() > max_chars {
            label = label.chars().take(max_chars.saturating_sub(2)).collect::<String>() + "..";
        }
        canvas.text(x as i32, cy, &label, 2, WHITE);
        canvas.text(x as i32 + MCELL as i32 - text_width(&idx, 2), cy, &idx, 2, spec.family.accent_rgb());
        eprintln!("  material {:02} {} ({})", i + 1, spec.name, spec.family.label());
    }

    if let Some(parent) = out.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
        }
    }
    canvas.save(out)?;
    println!("material sheet: {}x{} -> {}", width, height, out.display());
    Ok(())
}
