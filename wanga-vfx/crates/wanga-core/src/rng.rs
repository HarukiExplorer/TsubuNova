//! Counter-based Philox4x32-10 RNG shared bit-for-bit with the WGSL compute shaders.
//!
//! `rand4(effect_seed, emitter_seed, spawn_index, channel)` produces four floats in `[0, 1)`.
//! The GPU spawn shader calls the exact same function, so a particle with the same
//! `(effect_seed, emitter_seed, spawn_index)` gets identical random numbers on CPU and GPU.

const PHILOX_M0: u32 = 0xD251_1F53;
const PHILOX_M1: u32 = 0xCD9E_8D57;
const PHILOX_W0: u32 = 0x9E37_79B9;
const PHILOX_W1: u32 = 0xBB67_AE85;

#[inline]
fn mul_hi(a: u32, b: u32) -> u32 {
    (((a as u64) * (b as u64)) >> 32) as u32
}

/// Philox4x32-10 with 10 rounds. The 128-bit key is
/// `[effect_seed ^ rotl(emitter_seed, 16), emitter_seed, W0, W1]` and the counter is
/// `[spawn_index, channel, emitter_seed, 0]`. Both CPU and WGSL call the same function.
pub fn philox4x32_10(spawn_index: u32, channel: u32, effect_seed: u32, emitter_seed: u32) -> [u32; 4] {
    let mut c = [spawn_index, channel, emitter_seed, 0u32];
    let mut k = [effect_seed ^ emitter_seed.rotate_left(16), emitter_seed, PHILOX_W0, PHILOX_W1];
    for round in 0..10u32 {
        let lo0 = PHILOX_M0.wrapping_mul(c[0]);
        let hi0 = mul_hi(PHILOX_M0, c[0]);
        let lo1 = PHILOX_M1.wrapping_mul(c[2]);
        let hi1 = mul_hi(PHILOX_M1, c[2]);
        c[0] = hi1 ^ c[1] ^ k[0];
        c[1] = lo1;
        c[2] = hi0 ^ c[3] ^ k[1];
        c[3] = lo0;
        if round < 9 {
            k[0] = k[0].wrapping_add(PHILOX_W0);
            k[1] = k[1].wrapping_add(PHILOX_W1);
        }
    }
    c
}

#[inline]
pub fn u32_to_unit_f32(x: u32) -> f32 {
    ((x >> 8) as f32) * (1.0 / 16_777_216.0)
}

/// Four uniform floats in `[0, 1)` for a particle channel.
pub fn rand4(effect_seed: u32, emitter_seed: u32, spawn_index: u32, channel: u32) -> [f32; 4] {
    let c = philox4x32_10(spawn_index, channel, effect_seed, emitter_seed);
    [
        u32_to_unit_f32(c[0]),
        u32_to_unit_f32(c[1]),
        u32_to_unit_f32(c[2]),
        u32_to_unit_f32(c[3]),
    ]
}

/// One uniform float in `[0, 1)`.
pub fn rand_f32(effect_seed: u32, emitter_seed: u32, spawn_index: u32, channel: u32, lane: usize) -> f32 {
    rand4(effect_seed, emitter_seed, spawn_index, channel)[lane & 3]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deterministic_and_in_range() {
        let a = rand4(417, 11, 1234, 0);
        let b = rand4(417, 11, 1234, 0);
        assert_eq!(a, b);
        for v in a {
            assert!((0.0..1.0).contains(&v), "value out of range: {v}");
        }
        // Different seeds / indices produce different streams.
        assert_ne!(rand4(417, 11, 1234, 0), rand4(417, 11, 1235, 0));
        assert_ne!(rand4(417, 11, 1234, 0), rand4(418, 11, 1234, 0));
        assert_ne!(rand4(417, 12, 1234, 0), rand4(417, 11, 1234, 0));
    }

    #[test]
    fn philox_matches_reference_vector() {
        // Philox4x32-10 known-answer vector: counter = (0, 0, 0, 0), key = (0, 0, W0, W1)
        // (effect_seed = 0, emitter_seed = 0) after 10 rounds.
        assert_eq!(
            philox4x32_10(0, 0, 0, 0),
            [0x6627_e8d5, 0xe169_c58d, 0xbc57_ac4c, 0x9b00_dbd8]
        );
        // The packaged (effect_seed, emitter_seed, spawn_index, channel) wrapper is stable.
        let a = rand4(0x5A5A_5A5A, 7, 1234, 2);
        assert_eq!(a, rand4(0x5A5A_5A5A, 7, 1234, 2));
    }

    #[test]
    fn mean_is_about_half() {
        let mut sum = 0.0f64;
        let n = 20_000u32;
        for i in 0..n {
            sum += rand_f32(7, 9, i, 0, 0) as f64;
        }
        let mean = sum / n as f64;
        assert!((mean - 0.5).abs() < 0.02, "mean={mean}");
    }
}
