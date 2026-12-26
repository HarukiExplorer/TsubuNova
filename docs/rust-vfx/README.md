# Wanga VFX Studio — Product, Architecture & Engineering Pack

> **Implementation status (updated 2026-12-26):** This pack is the original target design. The
> shipped workspace in `wanga-vfx/` implements a subset: see
> [Targets and limits](../../wanga-vfx/README.md#targets-and-limits) and the
> [Wave 05 ABI 3 addendum](waves/wave-05-handoff.md#abi-3-full-renderer-addendum-2026-12-26).
> Runtime ABI 3 now exposes full sprite/ribbon/beam/mesh render metadata, world transforms,
> ribbon/beam centerline trails and working tier clamping; active parameters are only
> `intensity` and `tint`. Unimplemented targets called out below include: 2.5M-particle /
> 128³-fluid live preview, GPU indirect draw/GPU sort, `.wpack`/`.wcache`, `wanga-graph`/
> `wanga-assets`/`wanga-fluid`/`wanga-audio`/`wanga-bake`, wasm-bindgen, Fluent localization,
> native asset exporters (Niagara/VFX Graph/GPUParticles3D), and cross-engine golden-frame CI.
> Engine plugins now draw full renderers: Unity and Unreal were compiled in real engines on
> 2026-12-26 (no scene/GPU draw or PIE run), three.js passed Node tests (no browser run), and
> Godot was not installed, so its scripts were not run.

> **Name origin:** **Wanga** (*Haitian Creole*: spell, charm, conjured magical working).
> **Brand display:** `WANGA_VFX // STUDIO` · **Crate prefix:** `wanga-*` · **Effect format:** `.wfx.json` · **npm scope:** `@wanga-vfx/*`
> *(Alternative Creole candidates if a different tone is preferred later: **SòFX** ["spell"], **Etensèl** ["spark"], **Zèklè** ["lightning"]. All naming tokens are isolated to product metadata so renaming takes one pass.)*

---

## Executive Summary

**Wanga VFX Studio** is a standalone, local-first, Rust-native real-time 3D VFX & procedural PBR/optical material studio and portable GPU runtime built for game developers and technical artists. It pairs a high-density dark studio desktop UI (`egui` + `egui_dock` + `egui-wgpu`) with a WebGPU-first compute simulation engine (3D PBR instanced meshes, ribbons, recursive branching beams, and 13 procedural sprites) plus a 36-shader Material Lab (`wanga-material`, surpassing Caldera) and full MCP server with live Unreal / Unity / Godot bridges (`wanga-mcp`).

Author an effect or shader once using the visual node graph, 3D viewport gizmos, `04/ MATERIAL LAB` (including Prompt-to-VFX & Prompt-to-Material), and inline-curve sequencer — then ship or live-push it directly to **Unreal Engine 5**, **Unity 6+**, **Godot 4**, and **three.js** through a unified runtime, MCP loopback bridges, and package-managed engine plugins.

---

## Document Suite

| # | Document | Purpose | Audience |
| --- | --- | --- | --- |
| 01 | [Product Requirements Document (PRD)](01-prd.md) | Vision, personas, competitive gap map, functional & non-functional requirements, hardware tiers, success metrics | Product, Leads, Engineering |
| 02 | [Feature Map & Capability Matrix](02-feature-map.md) | Feature inventory across 7 domains, priority tags (`P0`/`P1`/`P2`), phase mapping, and a target cross-target parity matrix | Product, Engineering, QA |
| 03 | [UI/UX Architecture & Visual System Map](03-ui-ux-map.md) | Faithful breakdown of the target studio UI, design tokens, 5 workspace modes, dockable panels, custom `egui` painting, shortcuts & a11y | Design, Frontend/Editor Eng |
| 04 | [TDD Part 1 — Crates, Format & Graph Pipeline](04-tdd-core-and-crates.md) | Cargo workspace DAG, `.wfx.json` / `.wpack` / `.wcache` schemas, typed multi-stage node graph, SSA IR & multi-target shader codegen | Core & Compiler Engineers |
| 05 | [TDD Part 2 — Runtime API & Engine Plugins](05-tdd-runtime-and-exporters.md) | GPU indirect compute & CPU reference solver, C ABI & Wasm contract, Unreal / Unity / Godot / three.js plugin architectures, bake pipeline | Runtime & Engine Engineers |
| 06 | [Phased Plan, Verification & Engineering Handoff](06-phased-plan-and-handoff.md) | Phases 0–4 roadmap, exit gates, cross-engine CI harness, risk register, Day-1 repo bootstrap & Sprint 1 tickets | Tech Lead, Incoming Team |

---

## High-Level System Architecture

```mermaid
flowchart TD
    UI["Desktop Studio UI\n(egui + egui_dock + egui-wgpu)\nViewport · Flow Graph · Sequencer · Inspector · Profiler"]
    DOC["Authoring Document & Packs\n.wfx.json (plain-text diffable) + .wpack (BLAKE3 assets) + .wcache (compiled binary)"]
    GRAPH["Node Graph & Shader Compiler (wanga-graph)\nTyped Multi-Stage Graph -> SSA IR -> Naga/Custom Codegen\nWGSL · HLSL SM6 · GLSL 450/ES3 · Godot Shader · three.js TSL"]
    RT["Portable Rust Runtime (wanga-runtime)\nGPU Compute (wgpu / Engine RHI) + CPU Deterministic Truth\nC ABI (libwanga_runtime) · Wasm (wasm-bindgen) · LOD · Events · Pooling"]
    BAKE["Offline Bake & Interchange (wanga-bake)\nEXR/PNG HDR Flipbooks · AOVs · OpenVDB · VAT · Point Caches · Audio Cues"]

    UE["Unreal Engine 5 Plugin\nC++ FPrimitiveSceneProxy + RDG + HLSL\n(Phase 4: Niagara subset)"]
    UN["Unity 6+ UPM Package\nC# + Native Plugin + Indirect Draw\nBuilt-in / URP / HDRP (Phase 4: VFX Graph)"]
    GD["Godot 4 GDExtension\nRust gdext (GDScript + C#)\nForward+ / Mobile / Compat (Phase 4: GPUParticles3D)"]
    TH["three.js npm Package\n@wanga-vfx/three (Object3D)\nWebGPU Compute + TSL / WebGL2 Fallback"]

    UI -->|Commands / Undo| DOC
    DOC -->|Validate & Compile| GRAPH
    GRAPH -->|Bytecode & Shaders| RT
    DOC -->|Batch / CLI| BAKE
    RT --> UE
    RT --> UN
    RT --> GD
    RT --> TH
```

---

## Core Architectural Decisions (Locked)

1. **Pure Rust desktop stack:** `egui` + `egui_dock` + `egui-wgpu` for a single native binary, zero-copy 3D viewport compositing, and bespoke high-FPS painting for the node graph, inline curve lanes, gradient ramps, and telemetry bars.
2. **Desktop/WebGPU-first with tiered fallbacks:** Author up to **2.5M GPU particles** and **128³–256³ real-time 3D fluids** on Vulkan/DX12/Metal/WebGPU, with automatic scalability tiers, GPU culling/LODs, and deterministic CPU/WebGL2 fallback for mobile and older web browsers.
3. **Runtime-first, native engine assets second:** Ship one rock-solid portable runtime across Unreal, Unity, Godot, and three.js first (guaranteeing visual and behavioral parity), then add clean subset exporters to Niagara, VFX Graph, and `GPUParticles3D` in Phase 4.
4. **Source vs. binary separation:** Keep `.wfx.json` human-readable and Git-diffable; keep heavy textures/meshes/volumes/audio in content-addressed `.wpack` blobs; treat `.wcache` compiled shaders and sim caches as disposable build artifacts.
5. **Single simulation truth:** Every GPU compute pass has a deterministic CPU reference counterpart (`wanga-sim-cpu`) used for automated golden parity tests, headless CI baking, and low-tier fallback.

---

## Implementation Status (waves executed)

The design pack is being executed in `wanga-vfx/` (Rust workspace + plugins). Each wave ends with a handoff:

| Wave | Scope | Handoff |
| --- | --- | --- |
| 01 | `wanga-core`, `wanga-format`, `wanga-sim-cpu`, example `.wfx.json` | [`waves/wave-01-handoff.md`](waves/wave-01-handoff.md) |
| 02 | `wanga-sim-gpu` (WGSL compute, CPU parity 0.000067 m), `wanga-render` (HDR sprites + bloom, parity SSIM 1.00000), `wanga-cli` | [`waves/wave-02-handoff.md`](waves/wave-02-handoff.md) |
| 03 | `wanga-editor` (`wanga-studio`): docking studio UI matching the mockup, top chrome, viewport, inspector, flow graph, sequencer, AI prompt panel, modals | [`waves/wave-03-handoff.md`](waves/wave-03-handoff.md) |
| 04 | `wanga-runtime`, `wanga-ffi` (C ABI + header), `wanga-wasm` (plain wasm), `wanga-godot` (GDExtension), `plugins/three` (npm + Node test), Unity UPM package, Unreal plugin, `wanga export` | [`waves/wave-04-handoff.md`](waves/wave-04-handoff.md) |
| 05 | `wanga-library` (10 cinema multi-renderer presets, 39 parts, 13 sprites, custom parts, Prompt-to-VFX), `wanga-material` (36 PBR/optical shaders surpassing Caldera + Prompt-to-Material + 7-dialect shader codegen + PBR map pack GPU baker), `wanga-render` (3D Mesh/Ribbon/Beam/Depth32 + AgX/PBR Neutral + MaterialRenderer + PNG flipbooks), `wanga-mcp` (19-tool MCP server + Unreal/Unity/Godot live loopback bridges), `wanga-editor` (`04/ MATERIAL LAB`, Undo/Redo, 3D gizmo drag, UI redundancy cleanup) | [`waves/wave-05-handoff.md`](waves/wave-05-handoff.md) |

Entry point for the code: [`../../wanga-vfx/README.md`](../../wanga-vfx/README.md).

Still open after Wave 5 (Phase 2+ items from `06-phased-plan-and-handoff.md`): `.wpack`/`.wcache` binary packs + `wanga-assets`, full SSA IR `wanga-graph` compiler, external LLM provider wiring alongside offline synthesis, native engine-asset exporters (Niagara / VFX Graph / GPUParticles3D), and compiling/running the engine plugins & bridges inside real Unreal/Unity/Godot installs.
