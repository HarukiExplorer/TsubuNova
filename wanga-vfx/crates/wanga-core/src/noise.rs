//! Hash-based 3D value noise and curl noise.
//!
//! Uses only integer multiply/xor and f32 add/mul/floor, so the WGSL port produces
//! practically identical results (the only divergence is FMA contraction).

use glam::Vec3;

#[inline]
pub fn hash3(x: i32, y: i32, z: i32) -> f32 {
    let mut h = (x as u32)
        .wrapping_mul(0x8da6_b343)
        ^ (y as u32).wrapping_mul(0xd816_3841)
        ^ (z as u32).wrapping_mul(0xcb1a_b31f);
    h ^= h >> 13;
    h = h.wrapping_mul(0x5bd1_e995);
    h ^= h >> 15;
    ((h >> 8) as f32) * (1.0 / 16_777_216.0)
}

#[inline]
fn smooth(t: f32) -> f32 {
    t * t * (3.0 - 2.0 * t)
}

/// Value noise in `[0, 1]`.
pub fn value_noise3(p: Vec3) -> f32 {
    let i = Vec3::new(p.x.floor(), p.y.floor(), p.z.floor());
    let f = Vec3::new(p.x - i.x, p.y - i.y, p.z - i.z);
    let (ix, iy, iz) = (i.x as i32, i.y as i32, i.z as i32);
    let u = smooth(f.x);
    let v = smooth(f.y);
    let w = smooth(f.z);
    let c000 = hash3(ix, iy, iz);
    let c100 = hash3(ix + 1, iy, iz);
    let c010 = hash3(ix, iy + 1, iz);
    let c110 = hash3(ix + 1, iy + 1, iz);
    let c001 = hash3(ix, iy, iz + 1);
    let c101 = hash3(ix + 1, iy, iz + 1);
    let c011 = hash3(ix, iy + 1, iz + 1);
    let c111 = hash3(ix + 1, iy + 1, iz + 1);
    let x00 = c000 + (c100 - c000) * u;
    let x10 = c010 + (c110 - c010) * u;
    let x01 = c001 + (c101 - c001) * u;
    let x11 = c011 + (c111 - c011) * u;
    let y0 = x00 + (x10 - x00) * v;
    let y1 = x01 + (x11 - x01) * v;
    y0 + (y1 - y0) * w
}

#[inline]
fn potential(p: Vec3, comp: f32) -> f32 {
    // Three decorrelated scalar potentials from one noise call each via offsets.
    let off = match comp as i32 {
        0 => Vec3::new(0.0, 0.0, 0.0),
        1 => Vec3::new(31.4, 47.2, 12.3),
        _ => Vec3::new(17.1, 23.7, 53.9),
    };
    value_noise3(p + off) * 2.0 - 1.0
}

/// Curl of a vector potential: `curl = (dPz/dy - dPy/dz, dPx/dz - dPz/dx, dPy/dx - dPx/dy)`.
/// Uses forward differences with `e = 0.05`; mirror this in WGSL exactly.
pub fn curl_noise(p: Vec3) -> Vec3 {
    let e = 0.05;
    let px = potential(p, 0.0);
    let py = potential(p, 1.0);
    let pz = potential(p, 2.0);
    let px_dz = potential(p + Vec3::new(0.0, 0.0, e), 0.0);
    let px_dy = potential(p + Vec3::new(0.0, e, 0.0), 0.0);
    let py_dz = potential(p + Vec3::new(0.0, 0.0, e), 1.0);
    let py_dx = potential(p + Vec3::new(e, 0.0, 0.0), 1.0);
    let pz_dx = potential(p + Vec3::new(e, 0.0, 0.0), 2.0);
    let pz_dy = potential(p + Vec3::new(0.0, e, 0.0), 2.0);
    // 20.0 is exact in f32 and matches the WGSL constant (avoids a division rounding difference).
    let inv_e = 20.0;
    Vec3::new(
        (pz_dy - pz) * inv_e - (py_dz - py) * inv_e,
        (px_dz - px) * inv_e - (pz_dx - pz) * inv_e,
        (py_dx - py) * inv_e - (px_dy - px) * inv_e,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noise_is_bounded_and_continuous() {
        for k in 0..100 {
            let p = Vec3::new(k as f32 * 0.37, k as f32 * -0.21, k as f32 * 0.53);
            let n = value_noise3(p);
            assert!((0.0..=1.0).contains(&n));
            let c = curl_noise(p);
            assert!(c.length() < 20.0);
        }
        let p = Vec3::new(1.25, -3.5, 0.75);
        assert!((value_noise3(p) - value_noise3(p + Vec3::new(1e-4, 0.0, 0.0))).abs() < 0.01);
    }
}
