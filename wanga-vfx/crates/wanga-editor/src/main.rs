//! `wanga-studio` — the Wanga VFX Studio desktop editor (egui + egui_dock + wgpu).

mod app;
mod graph;
mod library;
mod material_lab;
mod panels;
mod sequencer;
mod theme;
mod textures;
mod widgets;

use app::{LaunchOptions, WorkspaceMode};
use material_lab::MaterialViewMode;

fn parse_mode(value: &str) -> Option<WorkspaceMode> {
    match value.to_ascii_lowercase().as_str() {
        "viewport" | "view" => Some(WorkspaceMode::Viewport),
        "graph" | "node" | "nodegraph" => Some(WorkspaceMode::NodeGraph),
        "lab" | "particlelab" => Some(WorkspaceMode::ParticleLab),
        "material" | "mat" | "shader" | "materials" | "fluid" | "fluidsim" => Some(WorkspaceMode::MaterialLab),
        "sequencer" | "seq" => Some(WorkspaceMode::Sequencer),
        _ => None,
    }
}

fn parse_mat_view(value: &str) -> Option<MaterialViewMode> {
    match value.to_ascii_lowercase().as_str() {
        "relight" | "3d" => Some(MaterialViewMode::Relight3D),
        "maps" | "map" | "plate" => Some(MaterialViewMode::MapInspector),
        "code" | "wgsl" | "shader" => Some(MaterialViewMode::ShaderCode),
        _ => None,
    }
}

/// Parse CLI arguments: optional `.wfx.json` path plus scripted-launch flags used for
/// deterministic captures (`--mode`, `--mat-view`, `--mat-channel`, `--preset`, `--time`, `--explore`, `--explore-tab`, `--pause`).
fn parse_args() -> (Option<String>, LaunchOptions) {
    let mut file: Option<String> = None;
    let mut launch = LaunchOptions::default();
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--mode" => {
                if let Some(v) = args.next() {
                    launch.mode = parse_mode(&v);
                }
            }
            "--mat-view" => {
                if let Some(v) = args.next() {
                    launch.mat_view = parse_mat_view(&v);
                }
            }
            "--mat-channel" => {
                if let Some(v) = args.next() {
                    launch.mat_channel = v.parse::<usize>().ok();
                }
            }
            "--preset" => {
                if let Some(v) = args.next() {
                    launch.preset = v.parse::<usize>().ok();
                }
            }
            "--time" => {
                if let Some(v) = args.next() {
                    launch.time = v.parse::<f32>().ok();
                }
            }
            "--explore-tab" => {
                if let Some(v) = args.next() {
                    launch.explore_tab = v.parse::<usize>().ok();
                }
            }
            "--explore" => launch.explore = true,
            "--pause" => launch.paused = true,
            other if !other.starts_with("--") && file.is_none() => file = Some(other.to_string()),
            _ => {}
        }
    }
    (file, launch)
}

fn main() -> eframe::Result<()> {
    let (file, launch) = parse_args();
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("WANGA_VFX // STUDIO")
            .with_inner_size([1600.0, 900.0])
            .with_min_inner_size([1120.0, 680.0]),
        renderer: eframe::Renderer::Wgpu,
        ..Default::default()
    };
    eframe::run_native(
        "WANGA_VFX // STUDIO",
        options,
        Box::new(move |cc| Ok(Box::new(app::StudioApp::new(cc, file.clone(), launch.clone())))),
    )
}
