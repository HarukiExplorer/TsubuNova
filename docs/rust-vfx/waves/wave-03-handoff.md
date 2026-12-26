# Wave 03 Handoff — `wanga-studio` Editor (egui + egui_dock + wgpu)

Wave 3 delivers the desktop studio UI specified in [`../03-ui-ux-map.md`](../03-ui-ux-map.md).

## 1. What shipped

Crate `wanga-editor` (`wanga-vfx/crates/wanga-editor/`, bin **`wanga-studio`**), Rust 1.95,
`egui/eframe/egui-wgpu 0.31.1`, `egui_dock 0.16`, `wgpu 24`, `serde_json`. The viewport is an offscreen wgpu render target registered as an egui native texture (no `egui_wgpu::Callback`). Embeds
`examples/kinetic_burst_04.wfx.json` and starts at t = 0.85 s, playing, looping.

| File | Contents |
|---|---|
| `src/main.rs` | eframe entry (`WANGA_VFX // STUDIO`, 1600×932 default) |
| `src/app.rs` | `StudioApp`: state, playback clock, top chrome painter, dock presets, viewport (native wgpu texture), modals, shortcuts, save/export |
| `src/theme.rs` | Color tokens (`TOP_*`, `FOCUS`, `ACCENT`, …), `apply_theme` (Dark preference + visuals applied to all style slots), dock style, pills, headers, `hdr_to_color32` |
| `src/panels.rs` | `show_hierarchy`, `show_assets` (+ pub `CARDS` / `draw_asset_card`), `show_inspector`, `show_fluid_lab`, `AiState` + `show_ai` |
| `src/graph.rs` | Flow node graph canvas, stage filter, fit-to-panel, 150×54 nodes in 4 columns |
| `src/sequencer.rs` | Timeline canvas: ruler, playhead scrub, tracks, inline curve lane, audio cue ticks |
| `src/widgets.rs` | Gradient ramp, tool buttons, helpers |

### Top chrome (matches the reference mockup)

- **Row 1 (46 px, #1F2125):** bold brand `WANGA_VFX // STUDIO`, `v0.1`, dynamic status pill
  `STATUS: SIMULATING` / `STATUS: PAUSED`; centered trapezoid workspace strip
  `01/ VIEWPORT … 05/ SEQUENCER` (active tab raised + underlined); right side
  `EXPLORE ASSETS` (cube icon), `SAVE`, `EXPORT` (`SAVE` and `EXPORT` are both hidden below
  1380 px window width), 4-icon layout preset segment.
- **Row 2 (25 px):** centered telemetry `FPS: | GPU: | PARTICLES: | Project:` (`Project:`
  shows the id without `wfx_`, e.g. `KINETIC_BURST_04`), right-aligned transient status
  message, `EDITED` dot when dirty.
- `SAVE` writes canonical JSON to `exports/<id>.wfx.json`. `EXPORT` is a quick export: it
  writes `exports/<id>.wfx.json` plus an `exports/<id>.export.json` manifest (effect metadata,
  emitters, parameters, events, cues). Engine bundles come from
  `wanga export --target three|unreal|unity|godot` in the CLI. Both buttons report in the
  telemetry-row status message.

### Default dock layout (`WorkspaceMode::Viewport`)

```
root: [left_region 78% | right_col 22%]
right_col  -> Inspector 63% / AI 37%
left_region -> top 64% [ left_col 23% | Viewport 77% ] / bottom 36% [ NodeGraph 44% | Sequencer 56% ]
left_col   -> Hierarchy 48% / Assets 52%
```

Tab titles: `VIEWPORT`, `INSPECTOR / PROPERTIES`, `SCENE HIERARCHY`, `ASSETS`,
`NODE GRAPH // FLOW`, `SEQUENCER // TIMELINE`, `FLUID SIM`, `AI // EFFECT GENERATOR`.

### Panels

- **Hierarchy:** search filter, `SYSTEM_HIERARCHY`, rows with accent dot, name, live
  particles/s and visibility `S` toggle; row click selects the emitter (Inspector, viewport
  gizmo and sequencer follow).
- **Assets:** `ASSETS` / `FILES` tabs, filter box, 3×2 preset cards (`CARDS` in
  `panels.rs`), selected-card highlight. `EXPLORE ASSETS` opens a modal with the same six
  cards, project asset list and audio cue list.
- **Viewport:** responsive toolbar (`compact` below 640 px → `SEL/MOVE/ROT/SCL`, `BND/GRD/GIZ`),
  view-preset combo showing `Custom Camera` after orbit/zoom, HUD lines (frame/time, yaw/pitch/
  dist, seed, pool, solver/FPS badges), orbit drag, wheel zoom, 3D axis gizmo, audio strip.
- **Inspector:** emitter header, LIVE PARAMETERS (intensity/tint), SOLO/VISIBLE/ACTIVE,
  spawn sliders, GPU physics toggles, scrollable.
- **Node Graph // Flow:** stage filter, fit on mode change/reset, auto-fit node layout,
  wires, footer counts.
- **Sequencer // Timeline:** transport (`|<`, pause/play, `>|`, LOOP), time readout, CURVES/
  SNAP, 100% zoom, ruler with playhead (drag to scrub), tracks with inline curve lane and
  amber audio cue ticks.
- **Fluid Sim:** honest placeholder panel (Phase 1 notice, domain/resolution/footprint sliders).
- **AI // Effect Generator (added per user request):** prompt textarea (2400 char limit,
  default prompt, `Ctrl+Enter`), char counter, `Use current project` / `Custom shader`
  checkboxes, `EDIT TARGET` combo, `REVIEW PASSES 0–3`, `GENERATE`, `API SETTINGS` (modal
  listing `WANGA_AI_ENDPOINT/MODEL/API_KEY` presence only). `GENERATE` queues the prompt
  in-session and reports `AI PROMPT QUEUED (#n) · PROVIDER NOT CONNECTED — GENERATION
  ENGINE SHIPS IN PHASE 2`. No network calls; Phase 2 (`wanga-ai`) does the real generation.

### Modes

`01/ VIEWPORT` (studio layout above), `02/ NODE GRAPH` (maximized graph + PiP viewport +
Hierarchy/AI tabs + Inspector), `03/ PARTICLE LAB` (viewport + simplified lab panel),
`04/ FLUID SIM` (viewport + Fluid Lab placeholder + Inspector), `05/ SEQUENCER` (expanded
timeline + curve lane + viewport + Inspector). Modes switch from the top strip, the
layout icons, or keys `1`–`5`; the simulation keeps running across mode changes.

## 2. Verification (live, RTX 3060 / Vulkan, Windows)

Driven through the desktop UI with screenshots before/after each action:

- Launch → default Viewport workspace: top chrome matches the reference (brand + status pill,
  trapezoid tabs, right buttons, telemetry); AI panel visible bottom-right with prompt textarea,
  checkboxes, scope, review passes and `GENERATE`.
- Typing into the AI prompt: clicked the textarea (focus ring + caret), pressed `x` →
  counter `50 / 2400` → `51 / 2400`, text appended.
- `GENERATE` → telemetry message `AI PROMPT QUEUED (#1) · PROVIDER NOT CONNECTED — GENERATION
  ENGINE SHIPS IN PHASE 2`; queue line `QUEUE // 1 · "Make golden sparks spiral up like a
  magical flame.x"` under the controls.
- `API SETTINGS` → modal opens with three `NOT SET` env rows, editable unsaved
  endpoint/model fields with placeholder hints, note; closes via X.
- `EXPLORE ASSETS` → modal opens with 6 preset cards, project assets, audio cues; closes via X.
- Earlier passes (same build line): playback/pause, ruler scrub (paused at 1.80 s, 1,633 alive),
  Hierarchy selection → Inspector/Viewport/Sequencer update, orbit drag → `YAW 61° PITCH 22°`,
  all five modes render, Fluid Lab panel, node graph fit, sequencer tracks with inline curve
  and cue ticks.
- `cargo build -p wanga-editor`: success (no warnings after the final pass).
- Post-audit additions (not UI-tested): `Q/W/E/R` tool keys, `F1` shortcuts window, `EXPORT`
  manifest write (`exports/<id>.export.json`).

## 3. Known gaps / not done yet

- No undo/redo stack; edits are preview-level (visibility, intensity/tint, solo, selection,
  timeline scrub, palette selection, AI queue). Document save writes canonical JSON to
  `exports/`; no in-place editor save/open dialog.
- Node graph is an auto-laid-out visualization of emitters/forces/renderer; nodes/wires are
  not editable yet.
- Particle Lab is a simplified tuning panel; Fluid Lab is a placeholder (no fluid solver).
- Palette "Add node" only selects palette entries; no new node insertion.
- AI generation is not connected (Phase 2); API settings are read-only env presence.
- Wired shortcuts: `Space` play/pause, `Home` jump to 0, `1–5` workspace modes, `Q/W/E/R`
  viewport tool, `Ctrl+S` save, `Ctrl+E` quick export, `F1` shortcuts window, `Ctrl+Enter`
  queue AI prompt. Not implemented: `Ctrl+Z/Y` undo/redo, `F` frame selection, `H` hide, `Tab`
  node search.
- AI options (`Use current project`, `Custom shader`, edit target, review passes) are UI state
  only; the queue entry stores the prompt text alone (provider not connected).
- After the final layout polish (AI panel moved under the Inspector, modal footer text fix)
  the default workspace was re-captured, but the EXPLORE ASSETS and API SETTINGS modals were
  not re-clicked because the computer click tool stopped delivering input; the footer
  overlap fix in the Asset Library modal is verified by code review only. The 1120×680
  minimum window size was not re-tested (tabs/buttons may crowd at that width).
- Renderer inside the viewport uses the GPU sim; the viewport HDR path was verified visually,
  not with automated UI tests.

## 4. Handoff to Wave 4

- Runtime/plugins/export live outside the editor (`wanga-runtime`, `wanga-ffi`, `wanga-wasm`,
  `plugins/*`); the editor does not depend on them.
- The `EXPORT` button in the editor writes only a canonical `.export.json`; engine-target
  exports are produced by `wanga export --target …` (Wave 4).

## 5. Commands

```bash
cd wanga-vfx
cargo build -p wanga-editor
cargo run -p wanga-editor     # opens WANGA_VFX // STUDIO
```
