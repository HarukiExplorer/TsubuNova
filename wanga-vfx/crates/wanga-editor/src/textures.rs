//! Custom PNG sprite and flipbook textures: disk import, project copies under
//! `textures/<alias>.png`, egui previews and GPU upload bookkeeping.

use crate::library::ThumbnailCache;
use egui::{ColorImage, TextureOptions};
use std::path::{Path, PathBuf};
use wanga_format::{AssetRef, EffectDoc};
use wanga_render::{EffectRenderer, SpriteTexture};

pub const TEXTURES_DIR: &str = "textures";
/// Validator limit on `doc.assets`; importing a new alias beyond this cap is rejected.
pub const MAX_TEXTURE_ASSETS: usize = 128;

#[derive(Clone)]
pub struct LoadedTexture {
    pub alias: String,
    /// `"texture"` (random frame per particle) or `"flipbook"` (lifetime-mapped frames).
    pub kind: String,
    pub grid: [u32; 2],
    /// Content hash from the document asset entry; changes trigger a reload on sync.
    pub hash: String,
    pub tex: Option<SpriteTexture>,
}

impl LoadedTexture {
    pub fn is_flipbook(&self) -> bool {
        self.kind == "flipbook"
    }

    pub fn badge(&self) -> String {
        let [c, r] = self.grid;
        if self.is_flipbook() {
            format!("FLIP {c}x{r}")
        } else if c * r > 1 {
            format!("ATLAS {c}x{r}")
        } else {
            "PNG".to_string()
        }
    }

    pub fn detail(&self) -> String {
        match &self.tex {
            Some(t) => {
                let [c, r] = t.grid;
                format!("{}x{} PNG · {c}x{r} grid · cell {}x{} · {} frame{}", t.width, t.height, t.width / c, t.height / r, c * r, if c * r == 1 { "" } else { "s" })
            }
            None => "PNG file missing from textures/".to_string(),
        }
    }
}

#[derive(Clone)]
pub struct ImportState {
    pub open: bool,
    pub path: String,
    pub alias: String,
    pub cols: u32,
    pub rows: u32,
    pub flipbook: bool,
    pub error: String,
}

impl Default for ImportState {
    fn default() -> Self {
        Self { open: false, path: String::new(), alias: String::new(), cols: 1, rows: 1, flipbook: false, error: String::new() }
    }
}

#[derive(Default)]
pub struct TextureLibrary {
    pub entries: Vec<LoadedTexture>,
    pub import: ImportState,
    /// Directory that contains the `textures/` folder (the opened document's folder).
    base_dir: PathBuf,
}

impl TextureLibrary {
    /// Point texture lookups at the folder that contains the opened `.wfx.json`.
    /// Changing the folder drops cached entries so the next sync reloads from the new base.
    pub fn set_base_dir(&mut self, base: PathBuf) {
        let base = if base.as_os_str().is_empty() { PathBuf::from(".") } else { base };
        if self.base_dir != base {
            self.base_dir = base;
            self.entries.clear();
        }
    }

    pub fn textures_dir(&self) -> PathBuf {
        if self.base_dir.as_os_str().is_empty() || self.base_dir == Path::new(".") {
            return PathBuf::from(TEXTURES_DIR);
        }
        self.base_dir.join(TEXTURES_DIR)
    }
}

/// Filename-safe alias (lowercase letters, digits, `_`, `-`), capped at the 64-character
/// asset alias limit enforced by the validator.
pub fn sanitize_alias(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.trim().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch == '_' || ch == '-' || ch == ' ') && !out.is_empty() && !out.ends_with('_') {
            out.push('_');
        }
    }
    if out.len() > 64 {
        out.truncate(64);
    }
    out.trim_matches('_').to_string()
}

/// Snapshot path for an older PNG revision, so undo can restore a previous import of the
/// same alias after a newer import overwrote `textures/<alias>.png`.
pub fn history_file(textures_dir: &Path, alias: &str, hash: &str) -> PathBuf {
    let hex: String = hash
        .trim_start_matches("blake3:")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(64)
        .collect();
    textures_dir.join(".undo").join(format!("{alias}-{hex}.png"))
}

/// Decode the texture bytes that match `asset.hash`, falling back to a saved undo snapshot
/// when the live PNG has since been overwritten by a newer import.
fn load_asset_texture(asset: &AssetRef, textures_dir: &Path) -> Option<SpriteTexture> {
    let grid = asset.grid.unwrap_or([1, 1]);
    let current = std::fs::read(textures_dir.join(format!("{}.png", asset.alias))).ok();
    if let Some(bytes) = &current {
        let current_hash = format!("blake3:{}", blake3::hash(bytes).to_hex());
        if current_hash == asset.hash {
            if let Ok(tex) = SpriteTexture::from_png_bytes(bytes, grid) {
                return Some(tex);
            }
        }
    }
    let snapshot = history_file(textures_dir, &asset.alias, &asset.hash);
    if let Ok(bytes) = std::fs::read(&snapshot) {
        if let Ok(tex) = SpriteTexture::from_png_bytes(&bytes, grid) {
            return Some(tex);
        }
    }
    // Hand-authored documents may carry a stale hash; keep the old best-effort behavior of
    // showing the PNG that exists instead of dropping the texture entirely.
    current.and_then(|bytes| SpriteTexture::from_png_bytes(&bytes, grid).ok())
}

/// Neighbourhood-downscaled preview (max 192 px) so large atlases stay light on the GPU.
pub fn make_thumb(tex: &SpriteTexture) -> ColorImage {
    let (w, h) = (tex.width as usize, tex.height as usize);
    let max_side = 192usize;
    if w <= max_side && h <= max_side {
        return ColorImage::from_rgba_unmultiplied([w, h], &tex.pixels);
    }
    let scale = max_side as f32 / w.max(h) as f32;
    let nw = ((w as f32 * scale).round() as usize).max(1);
    let nh = ((h as f32 * scale).round() as usize).max(1);
    let mut out = vec![0u8; nw * nh * 4];
    for y in 0..nh {
        let sy = (y * h / nh).min(h - 1);
        for x in 0..nw {
            let sx = (x * w / nw).min(w - 1);
            let s = (sy * w + sx) * 4;
            let d = (y * nw + x) * 4;
            out[d..d + 4].copy_from_slice(&tex.pixels[s..s + 4]);
        }
    }
    ColorImage::from_rgba_unmultiplied([nw, nh], &out)
}

/// Validate, decode, copy to `textures_dir/<alias>.png`, and register a PNG sprite or flipbook
/// asset inside `doc.assets` without touching egui or the GPU.
pub fn import_png_into_doc(
    doc: &mut EffectDoc,
    raw_path: &str,
    raw_alias: &str,
    cols: u32,
    rows: u32,
    flipbook: bool,
    textures_dir: &Path,
) -> Result<(LoadedTexture, String), String> {
    let raw_path = raw_path.trim().trim_matches('"');
    if raw_path.is_empty() {
        return Err("CHOOSE A PNG FILE".into());
    }
    let alias = sanitize_alias(raw_alias);
    if alias.is_empty() {
        return Err("ALIAS MUST CONTAIN LETTERS OR DIGITS".into());
    }
    let cols = cols.clamp(1, 16);
    let rows = rows.clamp(1, 16);
    let existing_alias = doc.assets.iter().any(|a| a.alias == alias);
    if !existing_alias && doc.assets.len() >= MAX_TEXTURE_ASSETS {
        return Err(format!("ASSET LIMIT REACHED · MAX {MAX_TEXTURE_ASSETS} ASSETS"));
    }
    let bytes = std::fs::read(raw_path).map_err(|e| format!("CANNOT READ PNG: {e}"))?;
    let tex = SpriteTexture::from_png_bytes(&bytes, [cols, rows]).map_err(|e| format!("IMPORT FAILED · {e}"))?;
    let dest = textures_dir.join(format!("{alias}.png"));
    std::fs::create_dir_all(textures_dir).map_err(|e| format!("CANNOT CREATE textures/: {e}"))?;
    if let Ok(previous) = std::fs::read(&dest) {
        let previous_hash = format!("blake3:{}", blake3::hash(&previous).to_hex());
        let snapshot = history_file(textures_dir, &alias, &previous_hash);
        if let Some(parent) = snapshot.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("CANNOT CREATE textures/.undo/: {e}"))?;
        }
        // Preserve the overwritten PNG so undo/redo can restore this revision by hash.
        std::fs::write(&snapshot, &previous).map_err(|e| format!("CANNOT SNAPSHOT {}: {e}", snapshot.display()))?;
    }
    std::fs::write(&dest, &bytes).map_err(|e| format!("CANNOT WRITE {}: {e}", dest.display()))?;
    let kind = if flipbook { "flipbook" } else { "texture" };
    let hash = format!("blake3:{}", blake3::hash(&bytes).to_hex());
    let asset = AssetRef { alias: alias.clone(), hash: hash.clone(), kind: kind.into(), grid: Some([cols, rows]) };
    match doc.assets.iter_mut().find(|a| a.alias == alias) {
        Some(existing) => *existing = asset,
        None => doc.assets.push(asset),
    }
    let frames = cols * rows;
    let msg = format!(
        "IMPORTED PNG -> {} · {}x{} · {}x{} GRID · {} FRAME{} · {}",
        alias.to_uppercase(),
        tex.width,
        tex.height,
        cols,
        rows,
        frames,
        if frames == 1 { "" } else { "S" },
        if kind == "flipbook" { "FLIPBOOK" } else { "SPRITE" }
    );
    let entry = LoadedTexture { alias, kind: kind.into(), grid: [cols, rows], hash, tex: Some(tex) };
    Ok((entry, msg))
}

impl TextureLibrary {
    pub fn index_of(&self, alias: &str) -> Option<usize> {
        self.entries.iter().position(|e| e.alias == alias)
    }

    pub fn entry(&self, alias: &str) -> Option<&LoadedTexture> {
        self.entries.get(self.index_of(alias)?)
    }

    /// Store/update an entry, publish its preview thumbnail and upload it to the renderers.
    fn register(&mut self, ctx: &egui::Context, thumbs: &mut ThumbnailCache, renderer: &mut EffectRenderer, device: &wgpu::Device, queue: &wgpu::Queue, entry: LoadedTexture) {
        if let Some(tex) = &entry.tex {
            let img = make_thumb(tex);
            thumbs.put_handle(format!("texture:{}", entry.alias), ctx.load_texture(format!("tex_{}", entry.alias), img, TextureOptions::LINEAR));
            thumbs.set_sprite_texture(&entry.alias, tex.clone());
            renderer.set_texture(device, queue, &entry.alias, tex);
        } else {
            // A replaced entry whose PNG is now missing must not keep drawing the old bitmap.
            renderer.remove_texture(&entry.alias);
            thumbs.remove_sprite_texture(&entry.alias);
        }
        match self.index_of(&entry.alias) {
            Some(i) => self.entries[i] = entry,
            None => self.entries.push(entry),
        }
    }

    /// Align the library with `doc.assets` (startup, import, removal, undo/redo).
    /// Declared textures missing from memory are re-read from `textures/<alias>.png`.
    pub fn sync_from_doc(&mut self, doc: &EffectDoc, ctx: &egui::Context, thumbs: &mut ThumbnailCache, renderer: &mut EffectRenderer, device: &wgpu::Device, queue: &wgpu::Queue) {
        let stale: Vec<String> = self
            .entries
            .iter()
            .filter(|e| !doc.assets.iter().any(|a| a.alias == e.alias && a.is_texture()))
            .map(|e| e.alias.clone())
            .collect();
        for alias in stale {
            renderer.remove_texture(&alias);
            thumbs.remove_sprite_texture(&alias);
            self.entries.retain(|e| e.alias != alias);
        }
        let textures_dir = self.textures_dir();
        for asset in &doc.assets {
            if !asset.is_texture() {
                continue;
            }
            let grid = asset.grid.unwrap_or([1, 1]);
            let kind = if asset.kind == "flipbook" { "flipbook" } else { "texture" };
            if let Some(existing) = self.index_of(&asset.alias).map(|i| &self.entries[i]) {
                if existing.hash == asset.hash
                    && existing.kind == kind
                    && existing.grid == grid
                    && existing.tex.is_some()
                {
                    continue;
                }
            }
            let tex = load_asset_texture(asset, &textures_dir);
            let entry = LoadedTexture {
                alias: asset.alias.clone(),
                kind: kind.into(),
                grid,
                hash: asset.hash.clone(),
                tex,
            };
            self.register(ctx, thumbs, renderer, device, queue, entry);
        }
    }

    /// Open the import modal, pre-filling alias + grid from the file name when given.
    pub fn open_import(&mut self, path: String) {
        let alias = if path.trim().is_empty() {
            String::new()
        } else {
            sanitize_alias(Path::new(path.trim().trim_matches('"')).file_stem().and_then(|s| s.to_str()).unwrap_or(""))
        };
        self.import = ImportState { open: true, path, alias, cols: 1, rows: 1, flipbook: false, error: String::new() };
    }

    /// Import the PNG named in the import form: validate, copy to `textures/<alias>.png`,
    /// register it in `doc.assets`, upload to the GPU and build a preview thumbnail.
    pub fn confirm_import(&mut self, doc: &mut EffectDoc, ctx: &egui::Context, thumbs: &mut ThumbnailCache, renderer: &mut EffectRenderer, device: &wgpu::Device, queue: &wgpu::Queue) -> Result<String, String> {
        let textures_dir = self.textures_dir();
        let (entry, msg) = import_png_into_doc(
            doc,
            &self.import.path,
            &self.import.alias,
            self.import.cols,
            self.import.rows,
            self.import.flipbook,
            &textures_dir,
        )?;
        self.register(ctx, thumbs, renderer, device, queue, entry);
        self.import.open = false;
        self.import.error.clear();
        Ok(msg)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("wanga_tex_test_{tag}_{}_{nanos}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_test_png(path: &Path, w: u32, h: u32) -> Vec<u8> {
        let mut img = image::RgbaImage::new(w, h);
        for y in 0..h {
            for x in 0..w {
                img.put_pixel(x, y, image::Rgba([((x * 255) / w.max(1)) as u8, ((y * 255) / h.max(1)) as u8, 200, 255]));
            }
        }
        img.save(path).unwrap();
        std::fs::read(path).unwrap()
    }

    #[test]
    fn sanitize_alias_and_blake3_asset_validates() {
        assert_eq!(sanitize_alias(" Spark Atlas #1! "), "spark_atlas_1");
        let mut doc = (wanga_library::PRESETS[0].build)();
        let digest = format!("blake3:{}", blake3::hash(b"png-bytes").to_hex());
        doc.assets.push(AssetRef { alias: "spark_atlas_1".into(), hash: digest, kind: "flipbook".into(), grid: Some([2, 2]) });
        if let Some(em) = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()) {
            em.renderer.texture = Some("spark_atlas_1".into());
        }
        assert!(doc.validate().is_ok(), "texture asset with blake3: prefix must pass validation");
    }

    #[test]
    fn import_png_flipbook_copies_hashes_validates_and_updates() {
        let root = temp_dir("flipbook");
        let src = root.join("src_flip.png");
        let tex_dir = root.join("textures");
        let bytes = write_test_png(&src, 64, 64);

        let mut doc = (wanga_library::PRESETS[0].build)();
        let (entry, msg) = import_png_into_doc(&mut doc, &format!("\"{}\"", src.display()), " Fire Flip #2 ", 2, 2, true, &tex_dir).expect("flipbook import succeeds");
        assert!(msg.contains("FIRE_FLIP_2") && msg.contains("2x2 GRID") && msg.contains("4 FRAMES") && msg.contains("FLIPBOOK"));
        assert!(entry.is_flipbook());
        assert_eq!(entry.badge(), "FLIP 2x2");
        assert!(entry.detail().contains("64x64 PNG · 2x2 grid · cell 32x32 · 4 frames"));
        let copied = std::fs::read(tex_dir.join("fire_flip_2.png")).expect("copied png exists");
        assert_eq!(copied, bytes);

        assert_eq!(doc.assets.len(), 1);
        let asset = &doc.assets[0];
        assert_eq!(asset.alias, "fire_flip_2");
        assert_eq!(asset.kind, "flipbook");
        assert_eq!(asset.grid, Some([2, 2]));
        assert_eq!(asset.hash, format!("blake3:{}", blake3::hash(&bytes).to_hex()));
        if let Some(em) = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()) {
            em.renderer.texture = Some("fire_flip_2".into());
        }
        assert!(doc.validate().is_ok());

        // Re-importing the same alias replaces it in place rather than duplicating.
        let (updated, _) = import_png_into_doc(&mut doc, &src.to_string_lossy(), "fire_flip_2", 4, 2, false, &tex_dir).expect("re-import succeeds");
        assert_eq!(doc.assets.len(), 1);
        assert_eq!(doc.assets[0].kind, "texture");
        assert_eq!(doc.assets[0].grid, Some([4, 2]));
        assert!(!updated.is_flipbook());
        assert_eq!(updated.badge(), "ATLAS 4x2");

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn import_png_rejects_invalid_inputs() {
        let root = temp_dir("invalid");
        let bad = root.join("not_a_png.png");
        std::fs::write(&bad, b"definitely not png").unwrap();
        let good = root.join("ok.png");
        write_test_png(&good, 16, 16);
        let tex_dir = root.join("textures");
        let mut doc = (wanga_library::PRESETS[0].build)();

        assert!(import_png_into_doc(&mut doc, "   ", "spark", 1, 1, false, &tex_dir).is_err());
        assert!(import_png_into_doc(&mut doc, &good.to_string_lossy(), "!!!", 1, 1, false, &tex_dir).is_err());
        assert!(import_png_into_doc(&mut doc, &root.join("missing.png").to_string_lossy(), "spark", 1, 1, false, &tex_dir).is_err());
        assert!(import_png_into_doc(&mut doc, &bad.to_string_lossy(), "spark", 1, 1, true, &tex_dir).is_err());
        assert!(doc.assets.is_empty(), "failed imports must not mutate doc.assets");

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn make_thumb_preserves_small_and_downscales_large() {
        let small = SpriteTexture::from_rgba(64, 32, [2, 1], vec![255u8; 64 * 32 * 4]).unwrap();
        assert_eq!(make_thumb(&small).size, [64, 32]);

        let large = SpriteTexture::from_rgba(512, 256, [4, 2], vec![128u8; 512 * 256 * 4]).unwrap();
        assert_eq!(make_thumb(&large).size, [192, 96]);
    }

    #[test]
    fn open_import_prefills_sanitized_alias_and_resets_error() {
        let mut lib = TextureLibrary::default();
        lib.import.error = "old error".into();
        lib.open_import("\"C:/assets/Spark-Sheet 01.png\"".into());
        assert!(lib.import.open);
        assert_eq!(lib.import.alias, "spark_sheet_01");
        assert!(lib.import.error.is_empty());
    }

    #[test]
    fn texture_base_dir_follows_document_and_clears_cached_entries_on_change() {
        let mut lib = TextureLibrary::default();
        assert_eq!(lib.textures_dir(), PathBuf::from("textures"));
        lib.set_base_dir(PathBuf::from("/tmp/project/effects"));
        assert_eq!(lib.textures_dir(), PathBuf::from("/tmp/project/effects/textures"));
        lib.set_base_dir(PathBuf::from("."));
        assert_eq!(lib.textures_dir(), PathBuf::from("textures"));
    }

    #[test]
    fn reimport_snapshots_previous_png_and_caps_new_asset_aliases() {
        let root = temp_dir("history");
        let tex_dir = root.join("textures");
        let first = root.join("first.png");
        let second = root.join("second.png");
        let first_bytes = write_test_png(&first, 16, 16);
        let second_bytes = write_test_png(&second, 32, 32);
        let mut doc = (wanga_library::PRESETS[0].build)();

        import_png_into_doc(&mut doc, &first.to_string_lossy(), "fire", 1, 1, false, &tex_dir).unwrap();
        let first_hash = doc.assets[0].hash.clone();
        let (entry, _) = import_png_into_doc(&mut doc, &second.to_string_lossy(), "fire", 2, 2, true, &tex_dir).unwrap();
        assert_ne!(doc.assets[0].hash, first_hash);
        assert_eq!(entry.hash, doc.assets[0].hash);
        assert_eq!(entry.grid, [2, 2]);
        assert!(entry.is_flipbook());
        let snapshot = history_file(&tex_dir, "fire", &first_hash);
        assert_eq!(std::fs::read(snapshot).unwrap(), first_bytes, "old PNG bytes must survive re-import for undo");
        assert_eq!(std::fs::read(tex_dir.join("fire.png")).unwrap(), second_bytes);

        // The validator caps documents at 128 assets; reject a new alias at the cap but
        // still allow replacing an existing alias.
        while doc.assets.len() < MAX_TEXTURE_ASSETS {
            let n = doc.assets.len();
            doc.assets.push(AssetRef {
                alias: format!("filler_{n}"),
                hash: "blake3:00".into(),
                kind: "texture".into(),
                grid: Some([1, 1]),
            });
        }
        let err = import_png_into_doc(&mut doc, &first.to_string_lossy(), "overflow", 1, 1, false, &tex_dir).err().expect("cap must reject");
        assert!(err.contains("ASSET LIMIT"), "{err}");
        assert_eq!(doc.assets.len(), MAX_TEXTURE_ASSETS);
        assert!(import_png_into_doc(&mut doc, &first.to_string_lossy(), "fire", 1, 1, false, &tex_dir).is_ok());
        assert_eq!(doc.assets.len(), MAX_TEXTURE_ASSETS);

        let _ = std::fs::remove_dir_all(&root);
    }
}
