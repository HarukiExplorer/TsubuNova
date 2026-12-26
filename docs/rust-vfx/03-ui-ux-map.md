# 03 — UI/UX Architecture & Visual System Map

> **Implementation status (updated 2026-12-26):** This is the target UI spec; several details
> below are not shipped. Shipped: 5 docked workspaces, dark theme tokens, custom-painted
> viewport/sequencer/gradient/curve widgets, 3D translate/scale gizmo (no rotation handle),
> scrollable sequencer with row selection and inline size curves, undo/redo, PNG texture
> import with undo snapshots, high-contrast borders, reduced-motion toggle (disables egui
> hover/collapse animation and Material Lab auto-animation), UI zoom 85–150%, offline
> Prompt-to-VFX / Prompt-to-Material. Not shipped: Fluent `.ftl` localization (English-only
> strings), full keyboard navigation of every control, marquee selection, audio waveform mip
> pyramid, a live 2.5M-particle 60 FPS preview (not benchmarked), and any external AI
> provider call. The tier selector now rebuilds the GPU simulation with proportionally
> clamped capacities and the HUD reports the live tier; quick export calls the shared bundle
> exporter (three.js target). AI // Effect Generator is now the docked `Tab::Ai` offline
> synthesizer described in §4.8; the old queued prompt/provider-not-connected text is stale.

This specification defines the desktop studio interface for **Wanga VFX Studio** (`WANGA_VFX // STUDIO`), directly translating the target visual direction into a pure-Rust `egui` + `egui_dock` + `egui-wgpu` implementation.

---

## 1. Visual Language & Design Tokens

The interface uses a **technical dark-room studio aesthetic**: low-luminance graphite surfaces so HDR emissive VFX pop cleanly without hue shift, crisp 1 px hairline dividers, uppercase technical section headers with `//` separators, tabular monospace telemetry readouts, and semantic accent coding for node types and timeline tracks.

### Color Tokens (`wanga-editor/src/theme.rs`)

| Token | Hex | Usage |
| --- | --- | --- |
| `bg.canvas` | `#0F1115` | 3D viewport clear background & deep recesses |
| `bg.shell` | `#16181E` | Top chrome bar, dock tab strips, panel headers |
| `bg.panel` | `#1C1F26` | Panel body fills (Hierarchy, Assets, Inspector, Graph, Sequencer) |
| `bg.surface` | `#242832` | Input fields, slider wells, inactive buttons, asset cards |
| `bg.surface_hover` | `#2E3442` | Hovered rows, active controls |
| `border.subtle` | `#2B303B` | 1 px panel frames, dividers, input outlines |
| `border.focus` | `#4EA8FF` | Active keyboard focus ring, selected dock tab underline |
| `text.primary` | `#E6EAF2` | Titles, active labels, numeric values |
| `text.secondary` | `#949EAE` | Section sublabels, inactive tabs, axis tags |
| `text.muted` | `#636C7C` | Hints, disabled items, grid tick labels |
| `status.simulating` | `#34D399` | Active simulation pill dot & healthy FPS readout |
| `status.warning` | `#F59E0B` | Budget warning, tier fallback notice |
| `status.error` | `#F43F5E` | Graph compile error, missing asset, budget overflow |

### Semantic Node & Track Accents

| Category | Accent Hex | Applied To |
| --- | --- | --- |
| **Spawn / Output** | `#F97316` (Amber-Orange) | `Emitter Spawn`, `GPU Particle Output`, core burst tracks |
| **Noise / Procedural** | `#22C55E` (Emerald) | `Fractal Noise`, `Curl Noise`, procedural modifier nodes |
| **Forces / Vector Fields** | `#38BDF8` (Cyan) | `Turbulence Field`, `Vector Field Force`, velocity nodes |
| **Color / Material** | `#A855F7` (Violet) | `Color Ramp`, `Material Output`, tendril/plasma tracks |
| **Physics / Debris** | `#EAB308` (Gold) | `Debris_Friction_Sim`, collision nodes, mesh scatter tracks |
| **Shader / Material Lab** | `#06B6D4` (Teal) | `Material_PBR_Surface`, optical/dispersion shader nodes & material tracks |

### Typography

- **UI Sans:** Inter / IBM Plex Sans (`12 px` body, `11 px` uppercase tracked section headers `+0.06em`, `14 px` bold condensed display title `WANGA_VFX // STUDIO`).
- **Telemetry & Numerics:** JetBrains Mono / tabular numerals (`tnum`) for `FPS`, `GPU ms`, `PARTICLES`, frame counters, slider inputs, and timecodes (`00:00:00`) so numbers never jitter during playback.
- **Scale Factor:** User-configurable UI zoom (`85%` – `150%`) respecting OS DPI scaling.

---

## 2. Primary Workspace Wireframe & Dock Layout

```text
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ WANGA_VFX // STUDIO v0.1 [STATUS: SIMULATING]  01/ VIEWPORT 02/ NODE GRAPH 03/ PARTICLE LAB ... │
│                                        FPS: 60.0 | GPU: 2.4ms | PARTICLES: 2,450,000 | Proj: .. │
│                                                                     [EXPLORE ASSETS] [□][◫][⊞] │
├───────────────────┬─────────────────────────────────────────────────────────┬───────────────────┤
│ Scene Hierarchy   │ [Viewport] [Node Graph] [Particle] [Material] [Sequencer]│ Inspector / Props │
│ [Search...]  [⧨] │ [Select][Move][Rot][Scale][Box][Grid][Snap] [Port][Comb]│ EMITTER_PROPS //  │
│ ▾ SYSTEM_HIER //  ├─────────────────────────────────────────────────────────┤ ▾ Spawn Rate      │
│   ▸ Core_Emitters │ PERSPECTIVE // LIT + VFX OVERLAYS // FRAME 142 / 240  XYZ│ SPAWN RATE  [420k]│
│   ▸ Tendrils   👁🔒│ SCALE: 4.8m                                             │ ────────●────     │
│   ▸ Smoke_Vol  👁🔒│                       ┌──────────┐                      │ INIT VEL   [16.2] │
│   ▸ Debris_Sim 👁🔒│                       │  3D VFX  │                      │ ──────●──────     │
│   ▸ Vec_Field  👁🔒│                       │ + Gizmo  │                      │ CHAOS/FRIC [84.5%]│
├───────────────────┤                       │ + Bounds │                      │ ──────────●──     │
│ [ASSETS] [Files]  │                       └──────────┘                      │ LIFESPAN   [2.2s] │
│ [Search...]  [⊞] │                                                         │ Color Gradient    │
│ ┌───┐ ┌───┐ ┌───┐ │ [CURATED PRESET]                         04/12 [ılıl →] │ [████▓▒░░░███]    │
│ └───┘ └───┘ └───┘ ├───────────────────────────────┬─────────────────────────┤ ▾ GPU Physics     │
│ ┌───┐ ┌───┐ ┌───┐ │ NODE GRAPH // FLOW            │ SEQUENCER // TIMELINE   │ GPU Dynamic  [● ] │
│ └───┘ └───┘ └───┘ │ File Edit Emit Wires [Speed▾] │ [Fit][Snap][⟳] ⏮ ◀ ▶ ⏭  │ Collisions   [● ] │
│                   │ [Spawn]──►[Turb]──►[Ramp]──►  │ Track  0   40   80  120 │ Depth Fade   [ ○] │
│                   │     └──►[Noise]──►[Field]─┘   │ Core   ●════●═════════● │                   │
│                   │                               │ Tendril  ●═══∿∿∿∿═══●   │                   │
│                   │                               │ Debris       ●═══════●  │                   │
│                   │                               │ Smoke  ●════════●═════● │                   │
└───────────────────┴───────────────────────────────┴─────────────────────────┴───────────────────┘
```

---

## 3. Workspace Modes (Top Numbered Strip)

Clicking any numbered workspace tab reconfigures the `egui_dock::DockState` instantly while keeping the live simulation running seamlessly:

| Tab | Active Layout Focus | Primary Task |
| --- | --- | --- |
| **`01/ VIEWPORT`** (Default) | 5-zone studio layout shown above (Hierarchy + Assets left, 3D Viewport center, Inspector right, Flow Graph + Sequencer split bottom) | Holistic look-dev, timing, framing, and rapid iteration |
| **`02/ NODE GRAPH`** | Maximized Flow Graph + compact picture-in-picture 3D Viewport + Inspector + Node Palette | Deep simulation math, shader logic, custom subgraphs, event routing |
| **`03/ PARTICLE LAB`** | Large 3D Viewport + Emitter Stack Editor + Live GPU Profiler & Particle Data Table | High-density tuning, LOD tiers, overdraw inspection, budget trimming |
| **`04/ MATERIAL LAB`** | 3D Studio Relight Viewport (Caldera Calibration Ball / Crystal / Torus / Tile) + PBR Map Inspector (Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, Emissive, Curvature) + Live WGSL/GLSL Shader Editor + 36-Material Library | Procedural PBR & optical shader authoring, 2K map baking (accompanying PBR maps written alongside the exported shader), photo patch extraction, multi-engine shader export, VFX material binding (saved optical settings + custom WGSL restored on `LAB`, startup, and Undo/Redo; live edits only sync to the explicitly bound emitter) |
| **`05/ SEQUENCER`** | Expanded multi-track Sequencer + full Curve Graph Editor + Camera Track + Audio Waveform Lanes + Viewport top | Multi-stage spell choreography, animation polish, audio cue alignment |

---

## 4. Panel-by-Panel Functional Specification

### 4.1 Top Chrome & Live Telemetry Bar
- **Left:** App mark (`WANGA_VFX // STUDIO`), version tag `v0.1`, and live **Status Pill** (`STATUS: SIMULATING` / `STATUS: PAUSED`).
- **Center Top:** Trapezoid workspace switcher strip (`01/ VIEWPORT` … `05/ SEQUENCER`) with the active tab raised above the strip and underlined; clicking a tab switches the dock layout (`1`–`5` keys also work).
- **Center Telemetry Strip:** `FPS: | GPU: | PARTICLES: | Project:` updated live; the project label shows the effect id without the `wfx_` prefix (e.g. `KINETIC_BURST_04`). Transient action feedback appears on the left of the row, a small `EDITED` dot shows when the document is dirty, and a right-aligned **UI Zoom slider (`85%`–`150%`)** scales the interface cleanly on pointer release.
- **Right:** `EXPLORE ASSETS` button with cube icon (opens the two-column **Presets, Parts, Sprites & Materials** modal with 10 cinema-grade multi-emitter presets, 35+ categorized composable parts + custom parts, 13 procedural GPU sprite shapes + custom PNG textures, 36 procedural PBR/optical materials, and 8 HDR palettes), `UNDO` / `REDO` buttons, `SAVE` (canonical `.wfx.json` to `exports/`), `EXPORT` (quick export), and `?` shortcuts button. *(The former 4-icon duplicate layout switcher was removed as redundant with the center `01/`–`05/` workspace tabs.)*

**Implemented workspace layouts (`wanga-editor/src/app.rs::build_dock`, all dock panes have native leaf collapse/minimize buttons and every panel uses collapsible `−`/`+` sections):**
- **`01/ VIEWPORT`:** Left column (Scene Hierarchy + Presets & Assets), Center (3D Viewport), Bottom strip (Node Graph // Flow | Sequencer // Timeline), Right column (Inspector / Properties + AI // Effect Generator).
- **`02/ NODE GRAPH`:** Left column (PiP 3D Viewport + dedicated **Node Palette** / Hierarchy), Center (Maximized Node Graph // Flow with stage filters, Tab fuzzy search, auto-layout `L`, Bezier/Step wires, minimap), Right column (Inspector + AI).
- **`03/ PARTICLE LAB`:** Large 3D Viewport top + dedicated **Particle Lab // Stack & GPU Profiler** table bottom (per-pass timing, VRAM footprint, Tier 0–3 live preview selector, inline rate/emissive/blend/state editing, add/duplicate/delete) + Inspector right.
- **`04/ MATERIAL LAB`:** Left (36-Material Gallery + Search/Family Filter), Center (Live 3D GPU Material Relight Viewport + PBR Map Plate + PBR Map Strip — Albedo, Roughness, IoR Specular, Metallic, Normals, Height, Alpha, AO, Emissive, Curvature — + Live WGSL Shader Code Editor), Right (**Prompt-to-Shader/Material** synthesizer + PBR, Optical, Lighting, Photo Patch & Multi-Engine Shader Export Inspector).
- **`05/ SEQUENCER`:** 3D Viewport & dedicated **Curves & Cues Editor** top (interactive Size-over-Life spline editor, timing/burst editor, audio cue add/jump list) + full-width Sequencer bottom (draggable emitter bars, work-area in/out brackets, frame-step transport) + Inspector right.

**Implemented zoom sliders across the studio:** Top bar UI Scale (`85%–150%`), Viewport camera zoom (`30%–300%`), Node Graph canvas zoom (`30%–220%`), Presets & Parts thumbnail size (`70%–180%`), and Sequencer timeline zoom (`100%–600%`).

### 4.2 Scene Hierarchy & Asset Tree (Top-Left)
- Live search filter + type filter dropdown (Emitters, Materials, Forces, Colliders, Lights, Cameras).
- Tree root (`SYSTEM_HIERARCHY // <n>`) showing nested emitters, material bindings, forces, and sub-emitter event links.
- Per-row controls: expand chevron, semantic color dot, name, **Visibility eye** (`H`), **Solo** (`S`), **Lock** toggle, and right-click context menu (Duplicate, Solo, Delete).
- Supports drag-and-drop reparenting and multi-select (`Ctrl`/`Shift` click) for batch editing in the Inspector.

### 4.3 Assets & Files Browser (Bottom-Left)
- Tab switcher: **`ASSETS`** (curated presets, noise textures, sprites, flipbooks, mesh primitives, prefabs) vs. **`Files`** (project `.wpack` / workspace directory tree).
- Search bar + grid/list toggle + thumbnail size slider.
- **Drag-and-drop integration:** Drag a preset into Hierarchy to append; drag a texture/noise into Viewport or Node Graph to spawn a `SampleTexture2D` node; drag a `.glb` mesh into Hierarchy to create a Mesh Emitter or Fluid Obstacle.

### 4.4 3D Viewport & Overlays (Center)
- **Dock Tab Bar:** Supports switching or detaching tabs (`Viewport`, `Node Graph`, `Particle Editor`, `Fluid Sim`, `Sequencer`, `Asset Library`).
- **Viewport Toolbar:**
  - Transform tools: Select (`Q`), Translate (`W`), Rotate (`E`), Scale (`R`), Local/World toggle (`X`), Grid/Angle Snap.
  - Overlay toggles: Bounds Wireframe, Force/Vector Field Arrows, Collider Gizmos, Overdraw Heatmap, Wireframe, Grid (`G`).
  - Environment / Look Presets (top-right pill buttons): e.g., `Studio Neutral`, `Combat Arena`, `Night/HDRI`, `Split A/B Compare` — lets artists test spell readability against bright vs. dark game backdrops immediately.
- **Viewport HUD:**
  - Top-left: `PERSPECTIVE // LIT + VFX OVERLAYS // FRAME 142 / 240`, live metric scale (`SCALE: 4.8m`), active scalability tier badge (`TIER 3 ULTRA`).
  - Top-right: Interactive 3D Orientation Gizmo (click X/Y/Z/+/- cones to snap orthographic/axis views).
  - Center: Interactive 3D Transform Gizmo + glowing emitter/domain wireframe bounds + subtle framing crosshairs.
  - Bottom-left: Active preset / variation badge (`Seed #417 · Tier 3`).
  - Bottom-right: Compact **Audio & Take Strip** (`04 / 12 [NEXT]` + live audio waveform visualizer + mute toggle) for rapid variation cycling and audio-sync review.

### 4.5 Inspector / Properties (Right)
- Context-aware header (`EMITTER_PROPERTIES // KINETIC_BURST_01`), updating cleanly for single selection, multi-selection (showing `—` on mixed values), or System/Fluid/Node selection.
- Collapsible accordion sections (`Spawn Rate`, `Initial Velocity`, `Turbulence & Noise`, `Color & Material`, `GPU Physics`, `LOD & Scalability`).
- **Control design:**
  - Label + live formatted value on top-left (`SPAWN RATE (420,000/s)`), sleek horizontal slider with custom pill thumb, and right-aligned numeric drag-box (`420,000/s`) supporting math expressions (e.g. `*2`, `180/3`).
  - **Multi-Stop HDR Color Gradient Ramp:** Click to add stops, drag to reposition, right-click to delete, HDR intensity slider (>1.0 EV for emissive bloom), color-space interpolation toggle (Oklab / Linear RGB).
  - **Curve Binding Pill:** Every numeric parameter has a small curve/graph icon to bind it to Lifetime, Sequencer Timeline, or an exposed Runtime Parameter.
  - **Toggle Switches:** Clean rounded pills for boolean GPU features (`GPU Physics Dynamic`, `Depth Buffer Collisions`, `Distance LOD`).

### 4.6 Node Graph // Flow (Bottom-Left)
- Top micro-toolbar: `File`, `Edit`, `Add Node (Space/Tab)`, `Wire Style (Bezier/Step)`, `Live Preview Speed`, and `Stage Filter` (`All`, `Spawn`, `Update`, `Render`, `Material`).
- Custom `egui::Painter` infinite pan/zoom canvas with subtle dot grid, minimap toggle, box selection, auto-layout (`L`), reroute knots, comment frames, and instant fuzzy search palette on `Tab` / right-click.
- **Typed Color-Coded Nodes:** Colored header bar per category, rounded dark body, left input pins / right output pins with shape-coded port types (circle = scalar/vec, diamond = field/texture, square = event/exec). Invalid connections snap-reject with inline tooltip explaining type mismatch.
- **Live Wire Telemetry:** Optional toggle displays live min/max sampled values or active event pulse glow along wires.

### 4.7 Sequencer // Timeline (Bottom-Right)
- Top toolbar: Fit Range, Snap (`Frame` / `0.05s` / `Audio Transient`), Loop Toggle, Curve View Toggle, Transport Controls (`⏮` Start, `◀` Prev Frame, `▶` Play/Pause `Space`, `⏭` Next Frame, `⏭` End), Zoom Slider, and `100% / 00:00:00` timecode readout.
- Left track header list synced vertically with the ruler: eye visibility toggle, color-coded category bar, track name, expand toggle for sub-curves (Scale, Glow, Spawn Rate, Camera FOV).
- **Timeline Canvas:**
  - Frame/Seconds ruler (`0 .. 240`) with draggable vertical playhead needle and work-area in/out brackets.
  - Active lifetime bars with draggable start/end handles and keyframe diamonds.
  - **Inline Bezier Curve Editing:** Selected scalar tracks (like `Plasma_Tendrils` in the mockup) render smooth editable spline curves right inside the track lane so artists can sculpt timing/intensity without opening a separate modal.
  - Audio cue markers rendered as amber ticks along the top ruler with optional waveform backdrop.

---

### 4.8 AI // Effect Generator (Dock Tab `Tab::Ai`)

Shipped as an **offline deterministic synthesizer**, not an LLM client:

- **Prompt-to-VFX** calls `synthesize_effect_from_prompt` (`wanga-library`) and replaces the
  active document with a validated, generated effect (keyword-driven emitters, parts, palette
  and seed). Errors are reported in the status bar instead of replacing the document.
- **Prompt-to-Material** calls `synthesize_material_from_prompt` (`wanga-material`) and swaps
  the Material Lab to the generated material + WGSL; the shader is compiled on the GPU when
  plausible and the editor switches to Material Lab.
- The API Settings modal still shows whether `WANGA_AI_ENDPOINT`, `WANGA_AI_MODEL` and
  `WANGA_AI_API_KEY` are set (presence only) and lets you edit unsaved endpoint/model text,
  but no network request is made. There is no prompt queue, review-pass selector, or
  `wanga-ai` crate; wiring an external provider remains future work.

---

## 5. `egui` + `wgpu` Rendering & Custom Widget Strategy

| UI Element | Implementation Mechanism | Why |
| --- | --- | --- |
| **Docking & Workspaces** | `egui_dock::DockArea` with 5 serialized `DockState<PanelId>` presets | Native drag-to-split, tabbing, and floating windows in pure Rust |
| **3D Viewport** | `wgpu` renders to an HDR offscreen target; the final view is registered as an egui native texture and drawn into the viewport rect | GPU render, no CPU pixel copies on the hot path; typical presets are far below the 2.5M validator ceiling and 2.5M @ 60 FPS is not benchmarked |
| **3D Gizmos & Overlays** | `egui::Painter` projects 3D lines/axes to screen space and hit-tests axis handles | Translate and scale only (no rotation handle); bounds, grid, orientation gizmo and world-space emitter labels |
| **Flow Node Graph** | Custom layout struct + `egui::Painter` (bezier wires, hit regions, pan/zoom) | Interactive for artist-scale graphs; 300+ node performance is a target and not benchmarked |
| **Inline Curve Sequencer** | Custom `egui::Painter` timeline inside a vertical `ScrollArea`: frame ruler, playhead scrub, start/end trim handles, burst diamonds, audio cue ticks, row/button selection, inline size-over-life curve on the selected track | Needs a row/label or lane click to select a track; no marquee selection or audio waveform backdrop |
| **Gradient Ramp & Curve Editor** | `egui::Painter` gradient bar with draggable/double-click-add stops (capped at 8) and curve-key editor | HDR banding-free preview; audio waveform mip pyramid is not shipped (cue markers only) |

---

## 6. Keyboard Shortcuts, Accessibility & Localization

- **Core Shortcuts (shipped):** `Space` Play/Pause · `Home` Restart · `Q/W/R` Select/Move/Scale · `F` Frame Selection · `G` Grid · `H` Hide Selected Emitter · `L` Auto-Layout Graph · `Ctrl+Z` / `Ctrl+Shift+Z` (or `Ctrl+Y`) Undo/Redo · `Ctrl+S` Save · `Ctrl+E` Quick Export · `1–5` Switch Workspace Mode `01/`–`05/` · `F1` Shortcuts. `Tab` node search, `E` rotate, and `Ctrl+Enter` AI queue are not implemented.
- **Accessibility:** UI zoom (`85%–150%`), high-contrast border toggle, reduced-motion toggle (disables egui animation and Material Lab auto-animation), keyboard shortcuts listed above. Full keyboard navigation of every inspector/hierarchy control and colorblind pin geometry are targets, not shipped guarantees.
- **Localization:** **Not shipped.** All UI strings are English-only literals; there are no Fluent `.ftl` catalogs, and the other-language READMEs are documentation only.
