//! Deterministic fixed-step spawn scheduling shared by CPU and GPU simulators.

/// A burst of particles at an absolute effect time.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BurstSpec {
    pub time: f32,
    pub count: u32,
}

/// Spawn schedule for one emitter.
#[derive(Debug, Clone, PartialEq)]
pub struct SpawnSchedule {
    pub rate: f32,
    pub bursts: Vec<BurstSpec>,
    pub start_sec: f32,
    pub duration_sec: f32,
}

impl SpawnSchedule {
    /// Number of spawns in step `step` covering `[t0, t1)` where `t0 = step * dt`, `t1 = t0 + dt`.
    pub fn count_in_step(&self, step: u64, dt: f32) -> u32 {
        let t0 = step as f64 * dt as f64;
        let t1 = t0 + dt as f64;
        rate_count_in(self.rate, self.start_sec, self.duration_sec, t0, t1) + self.burst_count_in(step, dt)
    }

    fn burst_count_in(&self, step: u64, dt: f32) -> u32 {
        let mut total = 0u32;
        for b in &self.bursts {
            // Bursts snap to the nearest fixed step so frame-rate float rounding cannot
            // shift a burst across a step boundary.
            let burst_step = (b.time.max(0.0) as f64 / dt as f64 + 0.5).floor() as u64;
            if burst_step == step {
                total = total.saturating_add(b.count);
            }
        }
        total
    }
}

fn rate_window_count(rate: f64, start: f64, duration: f64, t: f64) -> f64 {
    if rate <= 0.0 || duration <= 0.0 {
        return 0.0;
    }
    let active = (t - start).clamp(0.0, duration);
    (rate * active + 1e-9).floor()
}

fn rate_count_in(rate: f32, start: f32, duration: f32, t0: f64, t1: f64) -> u32 {
    let rate = rate as f64;
    let start = start.max(0.0) as f64;
    let duration = duration.max(0.0) as f64;
    let a = rate_window_count(rate, start, duration, t0);
    let b = rate_window_count(rate, start, duration, t1);
    (b - a).max(0.0) as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn constant_rate_spawns_exact_total() {
        let s = SpawnSchedule { rate: 600.0, bursts: vec![], start_sec: 0.0, duration_sec: 0.5 };
        let dt = 1.0 / 60.0;
        let mut total = 0;
        for step in 0..300 {
            total += s.count_in_step(step, dt);
        }
        assert_eq!(total, 300);
    }

    #[test]
    fn bursts_fire_once() {
        let s = SpawnSchedule {
            rate: 0.0,
            bursts: vec![BurstSpec { time: 0.0, count: 10 }, BurstSpec { time: 0.25, count: 5 }],
            start_sec: 0.0,
            duration_sec: 4.0,
        };
        let dt = 1.0 / 60.0;
        let mut total = 0;
        let mut fired_at = vec![];
        for step in 0..240 {
            let c = s.count_in_step(step, dt);
            if c > 0 {
                fired_at.push((step, c));
                total += c;
            }
        }
        assert_eq!(total, 15);
        assert_eq!(fired_at[0], (0, 10));
        // 0.25s = step 15 exactly -> fires in step 15.
        assert_eq!(fired_at[1], (15, 5));
    }
}
