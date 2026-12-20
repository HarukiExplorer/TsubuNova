# Changelog

[Current downloads](https://github.com/HarukiExplorer/tsubunova/releases/latest) · [Getting started](README.md) · [Contributor guide](CONTRIBUTING.md)

Changes under **Unreleased** are on `main`. The downloads still contain the latest published version. Dates below use UTC.

## Unreleased

- Try a moving target in Cast or `tsubunova_cast`. Set a sideways speed, compare fixed and predictive aim, and bake first contact into ordinary layers.

- Bind named game events to timeline markers. Preview a one-shot or loop, call TriggerEvent from Unreal, Unity or Godot, and match optional game audio by sample range.

- Bind weapon trails to animated world-space grip and tip positions in Unreal, Unity and Godot. The player keeps up to 96 samples per instance and reprojects them when the parent moves.

- Add weapon trails to the editor, MCP and game players. Use Moon Cut to try a 3D sweep, then tune the edge and persistence. The offline library now includes 256 parts and 88 combinations.

- Drag 3D handles in perspective or orthographic view. Transform marked tracks around a shared pivot, snap points to a grid, ground or another layer, and correct a gesture with one undo.

- Place layers in local 3D space. Paths, fields, spatial sound and baked smoke follow position, rotation and uniform scale in the editor and game exports.

- Shape emitter paths and beam tubes with two independent XYZ Bézier handles. The editor, spatial audio and all three game exports use the same curve.

- Preserve Cast targeting, launch and hit times after trail edits, reordering or removing a secondary layer. Inspect the bindings before exporting to all three engines.

- Check required desktop features before reopening a web project. Compare MCP capabilities and find exact part IDs and names first.

- Add a laser, helix, plasma stream or pulse train from the Layers toolbar. Set the width, colors, reach time, XYZ endpoints and arc. [Try Ion Gate](https://tsubunova-demo.h72067341.workers.dev/#beam).
- Browse eight new laser and beam parts and eight editable combinations. The library now has 248 parts and 80 combinations. MCP can list the `beams` group or create a `beam` layer directly.
- Aim a beam from an effect instance to a world position in Unreal Engine, Unity or Godot with `SetTargetLocation`. The game supplies the target and handles collisions.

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
