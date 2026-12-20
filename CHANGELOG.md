# Changelog

[Current downloads](https://github.com/HarukiExplorer/tsubunova/releases/latest) · [Getting started](README.md) · [Contributor guide](CONTRIBUTING.md)

Changes under **Unreleased** are on `main`. The downloads still contain the latest published version. Dates below use UTC.

## Unreleased

- Try ten editable skills in Playtest on desktop and in the web demo. Aim, charge, fire and cancel with the mouse, touch or keyboard. Adjust event routes, size, light and sound before applying in one undo. Find all ten projects in the Parts ZIP under `skills/` or open the offline catalog in your language.

- Drive skill signals, charge response and late contacts from Unreal C++, Blueprints, Unity or Godot. Exports include per-engine examples and optional 48 kHz audio routes.

- Start from ten editable skills with a looping charge, a projectile, three contacts and a cancel. Inspect a signal sequence and its light, size and audio response offline with MCP.

- Soften the tips of lightning filaments while keeping the glowing trunk continuous. The included thumbnails and flipbook preview use the same shading.
- Gather particles toward a moving source in 3D. Set the radius, depth, spin and tail length and keep the same particle centers while orbiting in the editor or a game.

- Optionally crop transparent flipbook borders in the editor or MCP with a stable pivot and the same crop on every frame.

- Sample a color pair from a photo or video in the browser. Preview nine brightness samples and an optional X/Z motion estimate, then apply only the controls you choose. The source stays on your device.

- Compare saved MCP projects in two synchronized views, inspect changed layers and settings, and apply a revision with one undo. Optional first-page refresh stops when you leave the list.

- Pause a moving emitter or beam to add a rune, scorch mark, ripple or heat shimmer. Edit and rotate the resulting shader layer independently of the original path. The same operation is available in MCP.

- Shorten the four READMEs. Keep the demo, downloads, example GIFs and engine requirements together, with step-by-step editing instructions in the localized guides.

- Animate PNG, WebP and simple SVG drawings on shells, petals and planes. Adjust tile count, mirrored edges, two scroll speeds and ripple in the inspector or MCP. Keep the same imagery and motion in the three game players.

- Add Corona, Dissolve, Current, Lattice and Nebula to the material picker and MCP. Use `facing` in shader expressions or graphs to light the moving rim of shells and petals.

## [v4.7.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.7.0) · 2026-12-20

### Create and aim

- Open [Ion Gate](https://tsubunova-demo.h72067341.workers.dev/#beam) for a laser or [Moon Cut](https://tsubunova-demo.h72067341.workers.dev/#blade) for a weapon trail. Try 256 parts and 88 combinations, including 16 beam designs and 16 sword sweeps. Each combination has a transparent 64-frame atlas.
- Drag the 3D handles in perspective or orthographic view. Move, rotate and scale selected tracks around a shared pivot. Snap to a grid, the ground or another layer, and undo each gesture in one step.
- Bend paths and beams with two XYZ Bézier handles. Layer transforms carry through to fields, spatial audio and baked smoke.
- Aim ahead of a moving target in Cast or `tsubunova_cast`. The editor finds the first contact and saves the flight as editable layers. You can reorder the layers or remove a secondary trail without losing the binding.

### Connect to a game

- Call `SetTargetLocation` with a hit point or update `SetWeaponEndpoints(grip, tip)` each frame. Each player keeps up to 96 blade samples and reprojects them when the parent moves.
- Create a loop or a one-shot under **Tracks → Game events**. Call `TriggerEvent("release")` from Unreal Engine, Unity or Godot. Optional game audio includes the matching sample ranges. Your game controls input, collision and audio playback.
- Check desktop compatibility before reopening web projects. Use `tsubunova_capabilities` from MCP and search by exact part ID or localized name.

## [v4.6.1](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.6.1) · 2026-12-20

- A trimmed flipbook now sets `loop: false` in `Atlas.json`. A full-length export follows the original loop setting. The embedded project stays editable with its original settings. Thanks to [@javadavado-svg](https://github.com/HarukiExplorer/tsubunova/pull/81).
- Find startup steps and task guides in [English](docs/guide.md), [日本語](docs/guide.ja.md), [简体中文](docs/guide.zh-CN.md) and [한국어](docs/guide.ko.md).
- The release workflow builds and tests all four ZIPs. New version tags from the owner produce a draft with verified build provenance for each ZIP and the checksum file. [Verify a download](CONTRIBUTING.md#verify-a-download).
- The local editor and ZIP builder share one browser file list. The test suite checks imports, worker files, styles and HTTP responses before shipping.
- The desktop Chrome checks now exercise every panel across two isolated sessions and report function counts for each session.
- Contributors can inspect Node coverage, run desktop Chrome checks, compile the shared C# and Godot code, and check JavaScript with Oxlint and TypeScript.

## [v4.6.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.6.0) · 2026-12-19

Edit groups of keys with cubic curves, mark impacts, and align sound with the timeline. Try the Simple workspace, back up your personal library and estimate export work. Include a permitted mono or stereo mix in a game ZIP and audition it in Godot.

## [v4.5.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.5.0) · 2026-12-19

Preview and organize parts, then share a selection as a pack of editable projects.

## [v4.4.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.4.0) · 2026-12-19

Compare five quality levels and export them together for a game.

## [v4.3.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.3.0) · 2026-12-19

Keep effect IDs stable across game exports, apply updates, and see Live Link acknowledgments and projectile events.

## [v4.2.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.2.0) · 2026-12-19

Inspect a single moment from six angles and review the effect over time.

## [v4.1.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.1.0) · 2026-12-19

Reuse a branch of linked layers with its motion and sound.

## [v4.0.1](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.0.1) · 2026-12-19

Recover drafts and protect work when the same project is open in more than one tab.

## [v4.0.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v4.0.0) · 2026-12-18

Connect timed effects in the graph and preview edits in a running game with Live Link.

## Earlier releases

| Release | Date | Highlights |
| --- | --- | --- |
| [v3.9.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.9.0) | 2026-12-18 | Editable materials and particle collisions |
| [v3.8.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.8.0) | 2026-12-18 | Waveform editing, EQ and dynamics |
| [v3.7.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.7.0) | 2026-12-18 | Portable projects with sound |
| [v3.6.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.6.0) | 2026-12-18 | Editor history and rendering performance |
| [v3.5.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.5.0) | 2026-12-18 | Generate and compare sound effects |
| [v3.4.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.4.0) | 2026-12-17 | Smoke lighting and dense particle rendering |
| [v3.3.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.3.0) | 2026-12-17 | Aim, tint and resize effects in a game |
| [v3.2.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.2.0) | 2026-12-17 | Video export with camera moves and sound |
| [v3.1.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.1.0) | 2026-12-17 | Sound mixing, linked recordings and spatial WAV export |
| [v3.0.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v3.0.0) | 2026-12-17 | Cast projectiles from charge to impact |
| [v2.9.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.9.0) | 2026-12-17 | Import models and light textures |
| [v2.8.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.8.0) | 2026-12-17 | Compare nine variations |
| [v2.7.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.7.0) | 2026-12-17 | Save, remix and replace your own parts |
| [v2.6.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.6.0) | 2026-12-16 | 240 parts and 72 combinations |
| [v2.5.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.5.0) | 2026-12-16 | Shader nodes and editable PNGs |
| [v2.4.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.4.0) | 2026-12-16 | Performance profiles, distance detail and Unity pipelines |
| [v2.3.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.3.0) | 2026-12-16 | Particle forces, lighting and smoother flipbooks |
| [v2.2.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.2.0) | 2026-12-16 | Timeline editing and live comparisons |
| [v2.1.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.1.0) | 2026-12-15 | Camera moves, 3D presets and sound previews |
| [v2.0.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v2.0.0) | 2026-12-15 | TsubuNova 2.0 downloads |
