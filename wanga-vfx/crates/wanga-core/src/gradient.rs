//! Linear HDR color gradients.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GradientStop {
    pub t: f32,
    pub color: [f32; 4],
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Gradient1D {
    pub stops: Vec<GradientStop>,
}

impl Gradient1D {
    pub fn new(mut stops: Vec<GradientStop>) -> Self {
        stops.sort_by(|a, b| a.t.total_cmp(&b.t));
        Self { stops }
    }

    /// Linear interpolation over sorted stops. Returns `default` when empty.
    pub fn eval(&self, t: f32, default: [f32; 4]) -> [f32; 4] {
        let stops = &self.stops;
        if stops.is_empty() {
            return default;
        }
        if t <= stops[0].t {
            return stops[0].color;
        }
        let last = stops[stops.len() - 1];
        if t >= last.t {
            return last.color;
        }
        for w in stops.windows(2) {
            let (a, b) = (w[0], w[1]);
            if t >= a.t && t <= b.t {
                let span = b.t - a.t;
                if span <= f32::EPSILON {
                    return b.color;
                }
                let f = (t - a.t) / span;
                return [
                    a.color[0] + (b.color[0] - a.color[0]) * f,
                    a.color[1] + (b.color[1] - a.color[1]) * f,
                    a.color[2] + (b.color[2] - a.color[2]) * f,
                    a.color[3] + (b.color[3] - a.color[3]) * f,
                ];
            }
        }
        last.color
    }

    pub fn normalized_valid(&self, max_stops: usize) -> bool {
        self.stops.len() <= max_stops
            && self
                .stops
                .iter()
                .all(|s| s.t.is_finite() && s.color.iter().all(|c| c.is_finite() && (0.0..=64.0).contains(c)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interpolates_hdr_stops() {
        let g = Gradient1D::new(vec![
            GradientStop { t: 1.0, color: [0.0, 0.0, 1.0, 1.0] },
            GradientStop { t: 0.0, color: [1.0, 0.0, 0.0, 1.0] },
        ]);
        let mid = g.eval(0.5, [9.0; 4]);
        assert!((mid[0] - 0.5).abs() < 1e-6 && (mid[2] - 0.5).abs() < 1e-6);
        assert_eq!(g.eval(-1.0, [0.0; 4]), [1.0, 0.0, 0.0, 1.0]);
        assert_eq!(Gradient1D::default().eval(0.5, [2.0; 4]), [2.0; 4]);
    }
}
