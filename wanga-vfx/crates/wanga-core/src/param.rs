//! Typed runtime parameters exposed by an effect.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ParamKind {
    F32,
    Vec3,
    Color,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ParamDef {
    pub name: String,
    pub kind: ParamKind,
    pub default: ParamValue,
    #[serde(default)]
    pub min: Option<f32>,
    #[serde(default)]
    pub max: Option<f32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ParamValue {
    F32(f32),
    Vec([f32; 3]),
    Color([f32; 4]),
}

impl ParamValue {
    pub fn as_f32(&self) -> Option<f32> {
        match self {
            ParamValue::F32(v) => Some(*v),
            _ => None,
        }
    }
    pub fn as_vec3(&self) -> Option<[f32; 3]> {
        match self {
            ParamValue::Vec(v) => Some(*v),
            _ => None,
        }
    }
    pub fn as_color(&self) -> Option<[f32; 4]> {
        match self {
            ParamValue::Color(v) => Some(*v),
            _ => None,
        }
    }
    pub fn matches_kind(&self, kind: ParamKind) -> bool {
        matches!(
            (self, kind),
            (ParamValue::F32(_), ParamKind::F32)
                | (ParamValue::Vec(_), ParamKind::Vec3)
                | (ParamValue::Color(_), ParamKind::Color)
        )
    }
}

/// Live parameter values, keyed by name. `intensity` and `tint` are understood by the
/// runtime/renderer when present; all other parameters are available to graphs/exporters.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct ParamStore {
    values: BTreeMap<String, ParamValue>,
}

impl ParamStore {
    pub fn from_defs(defs: &[ParamDef]) -> Self {
        let mut values = BTreeMap::new();
        for d in defs {
            values.insert(d.name.clone(), d.default.clone());
        }
        Self { values }
    }

    pub fn set(&mut self, name: &str, value: ParamValue) -> bool {
        if let Some(slot) = self.values.get_mut(name) {
            *slot = value;
            true
        } else {
            false
        }
    }

    pub fn get(&self, name: &str) -> Option<&ParamValue> {
        self.values.get(name)
    }

    pub fn f32_or(&self, name: &str, default: f32) -> f32 {
        self.values.get(name).and_then(|v| v.as_f32()).unwrap_or(default)
    }

    pub fn color_or(&self, name: &str, default: [f32; 4]) -> [f32; 4] {
        self.values.get(name).and_then(|v| v.as_color()).unwrap_or(default)
    }
}
