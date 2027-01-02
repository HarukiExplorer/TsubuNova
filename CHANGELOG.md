# Changelog

[Current downloads](https://github.com/HarukiExplorer/tsubunova/releases/latest) · [Getting started](README.md) · [Contributor guide](CONTRIBUTING.md)

Changes under **Unreleased** are on `main`. The downloads still contain the latest published version. Dates below use UTC.

## Unreleased

- Re-export PixiJS 3D ZIPs to update the bundled dat.GUI panel. Dropdown labels and preset names keep literal characters such as `<` and `&` when you edit, save, switch or copy a preset.
- Export all ten skills and ten impact studies together for PixiJS 3D. Each effect has its own surface slots. A library supports up to 64 projects and 256 distinct surface programs. Larger program sets get suggested input ranges to export separately.
- Choose PixiJS 3D in **Export → Check game compatibility**. The editor, CLI and MCP distinguish skill definitions from game controls and report no pre-baked smoke or OBJ files for this target.
- Run `npm run verify` on Apple Silicon with the same vertex tolerance as other platforms. The native comparison now rounds multiplication and addition separately. Game builds are unchanged. Audio tests also accept macOS paths containing `private`.
- Open or drop a shot replay JSON while editing a compatible skill. Confirm to open it paused in Playtest and replace the last recording in this tab. The current project stays intact. Projects are limited to 64 KiB and replays to 256 KiB.
- Pause the PixiJS 3D preview and step forward or back by 1/60 second. The dialog keeps your play state when you scrub the timeline, and applies playback commands after a renderer switch finishes.
- PixiJS 3D delivers cues in playback order across loops and skips stale completion callbacks if a cue restarts the effect. Re-export existing ZIPs to update the player.
- The desktop editor holds the stage at its current frame during PixiJS 3D preview and resumes from there when you close the dialog. PixiJS 3D ZIPs use the same compression in the editor, CLI and MCP.
- Clear **Use current project** in external chat to import a whole project with its ID, markers, skill routes, layer transforms and sound settings. The editor still protects existing layers when editing the current project.
- Tab and Shift+Tab move between controls. Space activates a focused button and still plays or pauses the stage. Use Shift+F to expand the viewport and Esc to return.
- PixiJS 3D resolves effect IDs before display names. The demo and editor preview frame transformed layers and curved paths, and preserve the view and playback position when switching render modes. Re-export existing packages to get the updated runtime.
- Export effects to a self-contained PixiJS 3D (`@pixi/3d`) ZIP containing an English demo `index.html`, the JSON library (project data plus precompiled GLSL/WGSL shaders) and a single `runtime/` folder with runtime scripts, WASM kernels and locally bundled `pixi.js`, `@pixi/3d` and dat.GUI modules (pinned by SHA-384 digests, no CDN or network access needed), from the editor's Export → PixiJS 3D card, `node scripts/export.mjs --engine pixi3d`, `/api/export` or MCP (`tsubunova_export_pixi3d`). Desktop release archives include `pixi3d/`. The demo renders on a black background with an auto-framed camera and an editor-style ground grid (native and offscreen quad modes), uses a dat.GUI panel with a WebGPU / WebGL 2 switcher (defaulting to WebGPU when available) and a bottom-left FPS readout, shows effect names as plain text with fixed dat.GUI option labels, and loads URL parameters from JSON only. In the editor, clicking Export → PixiJS 3D opens an in-editor live preview dialog with editor-styled controls; its iframe is served from an isolated loopback origin (`frame-src` limited to that exact origin in the editor CSP, `frame-ancestors` limited to the editor origin, hashed inline scripts without `'unsafe-inline'`) and communicates with the dialog through checked `postMessage` commands only. `?library=` loads a library from the same site only (unless listed in `window.tsubunovaPixi3D.libraryOrigins`) and passes `untrustedLibrary: true` to loaders, keeping only projects that pass the editor's validation and rebuilding shaders from the project. Pass `untrustedLibrary: true` to the loaders directly for the same checks. Runtime loaders resolve relative `libraryUrl`/`wasmBaseUrl` values against an absolute base. Native quad buffers grow on demand and are reused, and playback callbacks can safely restart or destroy instances.
- PixiJS 3D preview dialog: the effect keeps playing after you release the timeline, and turning Loop back on restarts a finished effect. Parameters and the timeline stay disabled until the preview can take them, so no setting is lost while it loads. A load error from the preview is no longer replaced by a timeout message, and it clears on your next adjustment. If the local server was restarted while the editor page stayed open, the dialog asks for a page reload instead of timing out. Export ZIP and Open in new tab keep working in that state. The editor also opens when the preview listener cannot start.
- PixiJS 3D demo page: when a GPU backend switch fails, the broken scene is removed, the page returns to WebGL 2 and the status line keeps the error if no renderer could be restored. The next selection tries again. A page framed with `?embed=1` by an untrusted parent builds its full control panel once the library has loaded.

## [v5.1.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v5.1.0) · 2026-12-26

### Play, edit and replay a shot

- Open [Frost Mirror](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) and choose **Play replay** to see an ice bolt reflect off water. Try ten editable impact examples, each with its own camera move, in Playtest, the offline Parts catalog or MCP.
- See how long one fully charged shot lasts in Playtest. Switch contact or remap an event to update the timing breakdown.
- Save shot input as a separate JSON file, step through a replay, compare edits and render a clip of the selected response with optional stereo sound. Replays work in both the demo and the download and last up to 30 seconds.
- Aim sparks, dust or splashes along the surface normal. Reflect a beam, chain lightning or split a projectile. Add smoke, fire or melting ice to the aftermath. Shake, flash and hit stop are optional in replays and movies.

### Match sounds to the action

- Generate up to four sounds per skill with Stable Audio 3 Small SFX or Medium. Audition the mix with the shot before applying it. Optionally keep up to 24 favorite WAV takes and their prompts in this browser (64 MiB total).
- Reduce clipping in local sound effects. Takes shorter than three seconds use an onset-aligned excerpt with tapered ends.
- Check local audio packages, CUDA memory and the selected model cache. Keep a model loaded for repeat takes for up to two idle minutes or release it immediately.

### Try a skill in your game

- Check game package settings before downloading. View engine-specific setup steps, catch missing WAVs or mismatched updates and inspect the same checklist in MCP or the CLI.
- Drive playable skills from an Unreal 5.8 Blueprint or C++ pool with optional per-cue WAVs, bounded concurrency and explicit hit, guard and ground outcomes.
- Try a Unity 6 prefab or a Godot 4.8 .NET GDScript scene. Both use pooled shots, per-contact WAVs and the same C# playback rules.

### Automate local work with MCP

- Build directional impacts with MCP and exchange playable input with the editor. Reuse a replay with another skill revision or render a specific moment as PNG.
- Render an MP4 of a project or skill replay from MCP with optional stereo sound. Enable it by pointing the MCP launcher at a trusted FFmpeg executable.
- Opt in to offline Stable Audio 3 from MCP. Generate WAV takes or give a playable skill a set of synchronized sounds, then open the portable bundle or reuse its local recordings in WAV and MP4 exports.

## [v5.0.1](https://github.com/HarukiExplorer/tsubunova/releases/tag/v5.0.1) · 2026-12-21

### Generate sound effects on your computer

- In **Mix → Generate SFX… → Stable Audio 3**, choose **Small SFX** or **Medium**. Use the in-editor **Setup guide** to prepare Python and download only the models you need. Offline generation is available in the Windows and Node editors. Medium needs more memory.
- Use **Reuse settings** to restore a take's model, description, duration and seed, then switch models to compare. Model names appear in the take list and saved WAV filenames. Existing requests still default to Small SFX.
- The downloads include maintenance updates to the bundled MCP SDK. The demo build and browser tests use updated tooling.

## [v5.0.0](https://github.com/HarukiExplorer/tsubunova/releases/tag/v5.0.0) · 2026-12-20

### Play a skill

- Pick one of ten original, editable effects in **Playtest** on desktop or in the web demo. Aim, charge and release. Try a hit, guard or ground contact. Cancel to see the charge dissipate.
- Route six gameplay signals to timeline intervals. Adjust charge time, intensity, size and sound, then apply the result in one undoable edit. Sound starts muted.
- In the Parts download, open the offline catalog in any of the four languages. Select a card to save a copy without leaving the gallery. The ZIP includes 256 parts, 88 combinations and ten editable skill projects in `skills/`.

### Use the effect in a game

- Drive the same event routes from Unreal Engine C++ or Blueprints, Unity and Godot .NET. Set a target, update a held charge and send a contact when it happens. Each player keeps its own state. The game owns collision, damage and audio playback.
- Match the optional 48 kHz sound export to the selected event. Independent regions fade at their boundaries. Download the matching player code for projects using new features.
- Crop transparent flipbook margins in the editor or MCP. All frames use a common crop and retain their pivot and timing.

### Create and refine

- Draw sparks toward a moving emitter with **3D gathering**. Lightning filaments taper to a point. Preview images use the same rendering as the editor.
- Try Corona, Dissolve, Current, Lattice and Nebula. Use `facing` to shade surfaces according to the view angle. Animate imported images with scrolling, tiling, mirrored edges and ripples.
- Place a glowing seal, cracks, water rings or heat shimmer at the playhead. The mark stays at the sampled position and can be rotated by hand.
- Pick colors from a local image or video. A video can also drive a glow curve or an approximate X/Z path from nine samples. The media stays on the device.
- Browse ten skill templates and trace a signal sequence with MCP. Compare a saved project to the current effect in two synchronized views. Check the changes and apply or discard the revision.
- Start with shorter READMEs in English, Japanese, Simplified Chinese and Korean. Find detailed instructions and links to each skill in the localized guides.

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
