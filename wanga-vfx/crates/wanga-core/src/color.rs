//! Small color helpers (linear RGB throughout the engine).

/// sRGB -> linear for a single channel.
pub fn srgb_to_linear(c: f32) -> f32 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

/// Linear -> sRGB for a single channel.
pub fn linear_to_srgb(c: f32) -> f32 {
    let c = c.clamp(0.0, 1.0);
    if c <= 0.003_130_8 {
        c * 12.92
    } else {
        1.055 * c.powf(1.0 / 2.4) - 0.055
    }
}

/// ACES filmic tonemap approximation (Narkowicz 2015).
pub fn aces_tonemap(x: [f32; 3]) -> [f32; 3] {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    let f = |v: f32| ((v * (a * v + b)) / (v * (c * v + d) + e)).clamp(0.0, 1.0);
    [f(x[0]), f(x[1]), f(x[2])]
}
