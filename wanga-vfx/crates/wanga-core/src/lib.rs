//! Core math, deterministic RNG, curves, gradients and shared types for Wanga VFX.

pub mod bounds;
pub mod color;
pub mod curve;
pub mod gradient;
pub mod noise;
pub mod param;
pub mod rng;
pub mod schedule;

pub use bounds::Aabb;
pub use curve::{Curve1D, CurveKey};
pub use gradient::{Gradient1D, GradientStop};
pub use glam::{Mat4, Quat, Vec2, Vec3, Vec4};
pub use param::{ParamDef, ParamKind, ParamStore, ParamValue};
pub use rng::{philox4x32_10, rand4, rand_f32};

pub const SCHEMA_VERSION: u32 = 1;

#[derive(Debug, thiserror::Error)]
pub enum WangaError {
    #[error("invalid document: {0}")]
    Invalid(String),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("gpu error: {0}")]
    Gpu(String),
    #[error("runtime error: {0}")]
    Runtime(String),
}

pub type Result<T> = std::result::Result<T, WangaError>;
