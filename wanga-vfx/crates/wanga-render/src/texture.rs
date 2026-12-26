//! PNG sprite and flipbook atlas import for the HDR sprite renderer.

use std::path::Path;
use wanga_core::{Result, WangaError};

/// Upper bounds for imported sprite/flipbook textures. The limit keeps a hostile or
/// accidental multi-megapixel PNG from exhausting memory during decode or GPU upload.
pub const MAX_TEXTURE_DIMENSION: u32 = 4096;
pub const MAX_TEXTURE_PIXELS: u64 = 16_777_216;

fn check_dimensions(width: u32, height: u32) -> Result<()> {
    if width == 0 || height == 0 {
        return Err(WangaError::Invalid("texture has zero size".into()));
    }
    if width > MAX_TEXTURE_DIMENSION || height > MAX_TEXTURE_DIMENSION {
        return Err(WangaError::Invalid(format!(
            "texture {width}x{height} exceeds the {MAX_TEXTURE_DIMENSION}px dimension limit"
        )));
    }
    if width as u64 * height as u64 > MAX_TEXTURE_PIXELS {
        return Err(WangaError::Invalid(format!(
            "texture {width}x{height} exceeds the {MAX_TEXTURE_PIXELS} pixel limit"
        )));
    }
    Ok(())
}

/// Decoded RGBA8 texture for a custom sprite or flipbook.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpriteTexture {
    pub width: u32,
    pub height: u32,
    /// Atlas grid as `[cols, rows]`; every cell is a whole number of pixels.
    pub grid: [u32; 2],
    /// Tightly packed RGBA8 rows, straight alpha, top-left origin.
    pub pixels: Vec<u8>,
}

impl SpriteTexture {
    /// Decode a PNG file and validate it against an atlas grid (`[1, 1]` for a single sprite).
    pub fn from_png(path: &Path, grid: [u32; 2]) -> Result<Self> {
        let bytes = std::fs::read(path)?;
        Self::from_png_bytes(&bytes, grid)
            .map_err(|e| WangaError::Invalid(format!("{}: {e}", path.display())))
    }

    pub fn from_png_bytes(bytes: &[u8], grid: [u32; 2]) -> Result<Self> {
        // Read the PNG header dimensions first so oversized images are rejected before the
        // full pixel buffer is allocated and decoded.
        let reader = image::ImageReader::new(std::io::Cursor::new(bytes))
            .with_guessed_format()
            .map_err(|e| WangaError::Invalid(format!("PNG read failed: {e}")))?;
        let (width, height) = reader
            .into_dimensions()
            .map_err(|e| WangaError::Invalid(format!("PNG header invalid: {e}")))?;
        check_dimensions(width, height)?;
        let img = image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
            .map_err(|e| WangaError::Invalid(format!("PNG decode failed: {e}")))?;
        let rgba = img.to_rgba8();
        Self::from_rgba(rgba.width(), rgba.height(), grid, rgba.into_raw())
    }

    /// Validate dimensions, grid and pixel buffer without decoding a file.
    pub fn from_rgba(width: u32, height: u32, grid: [u32; 2], pixels: Vec<u8>) -> Result<Self> {
        check_dimensions(width, height)?;
        let [cols, rows] = grid;
        if !(1..=16).contains(&cols) || !(1..=16).contains(&rows) {
            return Err(WangaError::Invalid("atlas grid cols/rows must be in 1..=16".into()));
        }
        if width % cols != 0 || height % rows != 0 {
            return Err(WangaError::Invalid(format!(
                "texture {width}x{height} is not divisible by a {cols}x{rows} grid"
            )));
        }
        if pixels.len() != width as usize * height as usize * 4 {
            return Err(WangaError::Invalid("pixel buffer does not match width x height x 4".into()));
        }
        Ok(Self { width, height, grid: [cols, rows], pixels })
    }

    /// Size of one atlas cell in pixels.
    pub fn cell_size(&self) -> (u32, u32) {
        (self.width / self.grid[0], self.height / self.grid[1])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png_bytes(width: u32, height: u32, rgba: [u8; 4]) -> Vec<u8> {
        let img = image::RgbaImage::from_pixel(width, height, image::Rgba(rgba));
        let mut out = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img)
            .write_to(&mut out, image::ImageFormat::Png)
            .expect("encode png");
        out.into_inner()
    }

    #[test]
    fn decodes_png_and_splits_atlas_cells() {
        let bytes = png_bytes(64, 32, [255, 128, 0, 200]);
        let tex = SpriteTexture::from_png_bytes(&bytes, [4, 2]).expect("valid atlas");
        assert_eq!((tex.width, tex.height), (64, 32));
        assert_eq!(tex.cell_size(), (16, 16));
        assert_eq!(tex.pixels.len(), 64 * 32 * 4);
        assert_eq!(&tex.pixels[0..4], &[255, 128, 0, 200]);
    }

    #[test]
    fn rejects_bad_grids_and_missing_files() {
        let bytes = png_bytes(30, 30, [255, 255, 255, 255]);
        let err = SpriteTexture::from_png_bytes(&bytes, [4, 4]).unwrap_err().to_string();
        assert!(err.contains("divisible"), "{err}");
        assert!(SpriteTexture::from_png_bytes(&bytes, [0, 1]).is_err());
        assert!(SpriteTexture::from_png_bytes(&bytes, [17, 1]).is_err());
        assert!(SpriteTexture::from_png_bytes(b"not a png", [1, 1]).is_err());
        assert!(SpriteTexture::from_png(Path::new("does-not-exist-wanga.png"), [1, 1]).is_err());
        assert!(SpriteTexture::from_rgba(2, 2, [1, 1], vec![0; 15]).is_err());
    }

    #[test]
    fn rejects_oversized_texture_dimensions_before_allocating_pixels() {
        let err = SpriteTexture::from_rgba(MAX_TEXTURE_DIMENSION + 1, 1, [1, 1], Vec::new()).unwrap_err().to_string();
        assert!(err.contains("dimension limit"), "{err}");
        let err = SpriteTexture::from_rgba(4096, 4096, [1, 1], Vec::new()).unwrap_err().to_string();
        assert!(err.contains("pixel buffer"), "exact max size should pass dimension checks");
    }
}
