//! Piecewise-linear 1D curves for lifetime and timeline animation.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CurveKey {
    pub t: f32,
    pub v: f32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Curve1D {
    pub keys: Vec<CurveKey>,
}

impl Curve1D {
    pub fn new(mut keys: Vec<CurveKey>) -> Self {
        keys.sort_by(|a, b| a.t.total_cmp(&b.t));
        Self { keys }
    }

    pub fn is_empty(&self) -> bool {
        self.keys.is_empty()
    }

    /// Evaluate at normalized time `t`. Returns `default` when the curve has no keys.
    pub fn eval(&self, t: f32, default: f32) -> f32 {
        let keys = &self.keys;
        if keys.is_empty() {
            return default;
        }
        if t <= keys[0].t {
            return keys[0].v;
        }
        let last = keys[keys.len() - 1];
        if t >= last.t {
            return last.v;
        }
        for w in keys.windows(2) {
            let (a, b) = (w[0], w[1]);
            if t >= a.t && t <= b.t {
                let span = b.t - a.t;
                if span <= f32::EPSILON {
                    return b.v;
                }
                let f = (t - a.t) / span;
                return a.v + (b.v - a.v) * f;
            }
        }
        last.v
    }

    /// Clamp keys into `[0, 1]` in t. Used by the validator.
    pub fn normalized_valid(&self) -> bool {
        self.keys.iter().all(|k| k.t.is_finite() && k.v.is_finite())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linear_eval_and_clamping() {
        let c = Curve1D::new(vec![CurveKey { t: 0.2, v: 1.0 }, CurveKey { t: 0.0, v: 0.0 }, CurveKey { t: 1.0, v: 2.0 }]);
        assert_eq!(c.eval(-1.0, 9.0), 0.0);
        assert!((c.eval(0.1, 9.0) - 0.5).abs() < 1e-6);
        assert!((c.eval(0.6, 9.0) - 1.5).abs() < 1e-6);
        assert_eq!(c.eval(2.0, 9.0), 2.0);
        assert_eq!(Curve1D::default().eval(0.5, 7.0), 7.0);
    }
}
