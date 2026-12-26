use wanga_material::MapChannel;
use wanga_render::MaterialRenderer;
use wanga_sim_gpu::require_gpu_context;

#[test]
fn material_lab_bakes_and_exports_accompanying_pbr_maps() {
    let Some(ctx) = require_gpu_context() else { return };
    let spec = wanga_material::find_material("proximity_crystal").expect("proximity_crystal");
    let params = wanga_material::MaterialParams::from_spec(spec);
    let mut mr = MaterialRenderer::new(&ctx.device);
    let out_dir = std::env::temp_dir().join(format!("wanga_mat_maps_test_{}", std::process::id()));
    let files = mr
        .export_pbr_pack(&ctx.device, &ctx.queue, &params, &out_dir, 256, 0.65)
        .expect("export PBR map pack");

    // Every requested accompanying map is written with its standard file stem.
    let requested = ["albedo", "roughness", "ior_specular", "metallic", "normal", "height", "alpha", "ao"];
    for stem in requested {
        let expected = format!("proximity_crystal_{stem}.png");
        assert!(files.contains(&expected), "missing map file {expected} in {files:?}");
        let bytes = std::fs::read(out_dir.join(&expected)).expect("map PNG exists");
        assert!(bytes.len() > 100, "map PNG {expected} is empty");
        let img = image::load_from_memory(&bytes).expect("valid PNG").to_rgba8();
        assert_eq!(img.dimensions(), (256, 256), "map {expected} dimensions");
    }

    // The full pack is the 8 standard maps plus Emissive and Curvature.
    assert_eq!(files.len(), MapChannel::ALL.len());
    for ch in MapChannel::ALL {
        assert!(files.contains(&format!("proximity_crystal_{}.png", ch.file_stem())), "missing {ch:?}");
    }

    // The alpha map is opaque where the surface is not transmissive and see-through in crystal regions.
    let alpha = image::open(out_dir.join("proximity_crystal_alpha.png")).expect("alpha PNG").to_luma8();
    let lo = alpha.pixels().map(|p| p[0]).min().unwrap_or(255);
    let hi = alpha.pixels().map(|p| p[0]).max().unwrap_or(0);
    assert!(lo < 100, "alpha map should have transmissive pixels, min={lo}");
    assert!(hi > 250, "alpha map should have opaque pixels, max={hi}");

    // The IoR specular map reflects the material IOR (1.56 -> F0 0.048 -> level ~0.60 -> ~153/255).
    let specular = image::open(out_dir.join("proximity_crystal_ior_specular.png")).expect("specular PNG").to_luma8();
    let mean: f32 = specular.pixels().map(|p| p[0] as f32).sum::<f32>() / specular.pixels().len() as f32;
    assert!((130.0..180.0).contains(&mean), "unexpected IoR specular mean {mean}");

    let _ = std::fs::remove_dir_all(&out_dir);
}

#[test]
fn pbr_map_export_never_escapes_out_dir_for_hostile_material_ids() {
    let Some(ctx) = require_gpu_context() else { return };
    let spec = wanga_material::find_material("marble").expect("marble");
    let mut params = wanga_material::MaterialParams::from_spec(spec);
    let hostile = "../wanga_escape_id";
    params.material_id = hostile.to_string();
    let root = std::env::temp_dir().join(format!("wanga_mat_id_test_{}", std::process::id()));
    let out_dir = root.join("out");
    let mut mr = MaterialRenderer::new(&ctx.device);
    let files = mr
        .export_pbr_pack(&ctx.device, &ctx.queue, &params, &out_dir, 256, 0.0)
        .expect("export PBR map pack with hostile id");

    assert_eq!(files.len(), MapChannel::ALL.len());
    let safe = wanga_material::safe_material_file_id(hostile);
    for name in &files {
        assert!(name.starts_with(&format!("{safe}_")), "unexpected map name {name}");
        assert!(!name.contains('/') && !name.contains('\\') && !name.contains(".."), "unsafe map name {name}");
        assert_eq!(std::path::Path::new(name).components().count(), 1, "map name is not one component: {name}");
        assert!(out_dir.join(name).is_file(), "map {name} was not written inside out_dir");
    }
    let root_entries: Vec<String> = std::fs::read_dir(&root)
        .expect("temp root exists")
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(root_entries, vec!["out".to_string()], "hostile material id wrote outside out_dir");
    let _ = std::fs::remove_dir_all(&root);
}
