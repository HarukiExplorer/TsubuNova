//! Canonical JSON serialization: lexicographically sorted object keys, 2-space indent,
//! minimal round-trip float formatting (serde_json uses ryu).

use crate::EffectDoc;
use wanga_core::Result;

pub fn to_canonical_json(doc: &EffectDoc) -> Result<String> {
    let value = serde_json::to_value(doc)
        .map_err(|e| wanga_core::WangaError::Invalid(format!("serialize error: {e}")))?;
    let text = serde_json::to_string_pretty(&value)
        .map_err(|e| wanga_core::WangaError::Invalid(format!("serialize error: {e}")))?;
    Ok(text + "\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn sample_effect_round_trips_through_canonical_json() {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../examples/kinetic_burst_04.wfx.json");
        let doc = EffectDoc::load(&path).expect("sample effect loads");
        let json = doc.to_canonical_json().expect("canonical json");
        let again = EffectDoc::from_json(&json).expect("canonical json reloads");
        assert_eq!(doc, again);
        // Keys are sorted at every object level.
        let v: serde_json::Value = serde_json::from_str(&json).expect("valid json");
        let top = v.as_object().expect("object");
        let keys: Vec<&String> = top.keys().collect();
        let mut sorted = keys.clone();
        sorted.sort();
        assert_eq!(keys, sorted);
    }

    #[test]
    fn material_optical_round_trips_and_validates() {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../examples/kinetic_burst_04.wfx.json");
        let mut doc = EffectDoc::load(&path).expect("sample effect loads");
        let em = doc.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).expect("emitter");
        em.renderer.material = Some("marble".into());
        em.renderer.material_wgsl = Some("fn user_surface(p: vec2<f32>, t: f32) -> Surface { var s: Surface; return s; }".into());
        em.renderer.material_optical = Some(crate::MaterialOptical {
            uv_scale: 2.0,
            relief: 1.5,
            clearcoat: 0.6,
            iridescence: 0.9,
            film_thickness_nm: 640.0,
            transmission: 0.25,
            ior: 1.55,
            dispersion: 0.4,
            emissive_gain: 2.0,
            anim_speed: 0.5,
            ..Default::default()
        });
        let json = doc.to_canonical_json().expect("canonical json");
        assert!(json.contains("material_optical"));
        let again = EffectDoc::from_json(&json).expect("optical doc reloads");
        assert_eq!(doc, again);
        let opt = again.emitters()[0].renderer.material_optical.as_ref().expect("optical persisted");
        assert_eq!((opt.uv_scale, opt.relief, opt.clearcoat), (2.0, 1.5, 0.6));
        assert_eq!((opt.ior, opt.dispersion, opt.emissive_gain), (1.55, 0.4, 2.0));
        assert_eq!(opt.anim_speed, 0.5);

        // Omitted optical block stays optional on older documents.
        let mut plain = again.clone();
        plain.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().renderer.material_optical = None;
        let plain_json = plain.to_canonical_json().expect("plain json");
        assert!(!plain_json.contains("material_optical"));
        assert_eq!(EffectDoc::from_json(&plain_json).unwrap(), plain);

        // Out-of-range and non-finite optical fields are rejected.
        let mut bad = again.clone();
        bad.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().renderer.material_optical.as_mut().unwrap().ior = 9.0;
        assert!(bad.validate().is_err());
        let mut nan = again.clone();
        nan.nodes.iter_mut().find_map(|n| n.as_emitter_mut()).unwrap().renderer.material_optical.as_mut().unwrap().clearcoat = f32::NAN;
        assert!(nan.validate().is_err());
    }
}
