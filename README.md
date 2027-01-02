# <img src="web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

**English** · [日本語](docs/README.ja.md) · [简体中文](docs/README.zh-CN.md) · [한국어](docs/README.ko.md)

**Create 3D game effects in your browser.** Combine sparks, smoke and animated shaders, orbit your effect, then export it to Unreal Engine, Unity, Godot or a transparent PNG sprite sheet.

**[Play Thunder Lance](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance)** · **[Download for Windows x64](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS and Linux (Node.js)](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [All downloads](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![An orbit around a black hole, a lightning strike in ice, a crimson flower, two luminous koi and a phoenix](docs/media/showcase.gif)

*Five custom effects made in TsubuNova with shaders and particles. Scroll to [Examples you can edit](#examples-you-can-edit) for downloadable projects.*

Combine 256 parts or start from 88 combinations. Edit offline without an API key, Blender or a game engine.

## Start the editor

[Open the demo](https://tsubunova-demo.h72067341.workers.dev/#weave), drag to orbit and press **Space** to pause. Save a JSON file or editable PNG before switching devices. For engine packages, flipbooks, MCP and direct AI connections, use the download.

- **Windows x64** — Extract the entire ZIP to a local folder. Double-click `TsubuNova.cmd`. The browser opens automatically.
- **macOS, Linux or a source checkout** — Use Node.js 22.15 or later. Run `node server.mjs` in the extracted folder and open [the local editor](http://127.0.0.1:4317/).

Use WebGL 2. Keep the terminal open and press Ctrl+C to stop.

**Just want the assets?** [Preview all 88 combinations](docs/media/combinations.png). The v5.1.0 archives contain [256 parts, 88 combinations, 10 skills and 10 impact examples with replays](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip) with an offline `index.html` and [88 transparent PNG sheets](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip) with 64 frames each.

[Verify the downloads](CONTRIBUTING.md#verify-a-download) · [SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt)

## What you can do

**[New in v5.1.0](CHANGELOG.md)** · Replay ten new impacts, generate local sound effects for each stage and try a skill in your game. With optional local tools, Codex and Claude can also render clips and generate sounds through MCP.

**On `main`** · In [external chat](docs/guide.md#share), clear **Use current project**, paste the full project JSON and click **Load preview**. Transforms, sound settings, markers and skill routes survive saving. Keep the box checked for a protected edit. **Tab** moves focus, **Space** activates the focused button or pauses the stage, and **Shift+F** expands the view.

**[PixiJS 3D preview](docs/guide.md#pixi3d) on `main`** · Choose **Export → PixiJS 3D**. The editor holds its place. **Reset view** frames moved layers and paths. Pause and use **−1** or **+1** to step by 1/60 s, then switch modes to compare the same view. **Export ZIP** uses the same compression as the CLI and MCP. Savings vary by project. Re-export to prefer IDs over names and receive `onCue` in playback order across loops. Each marker fires at most once per update.

Try **Simple → Browse combinations → Moon Garden**. Change the petals, turn on **SE** and orbit the result.

![Building Moon Garden from three parts, playing a saved camera move and choosing an export format](docs/media/studio.gif)

**Try in the demo** · [Ion Gate](https://tsubunova-demo.h72067341.workers.dev/#beam) · [Moon Cut](https://tsubunova-demo.h72067341.workers.dev/#blade)

**Playtest** · Choose a skill, hold to charge, aim and release. Try **Guard** or **Ground**, then **Edit this skill** to keep the layers and event routes. Sound starts muted.

**Replay a shot** · After firing, open **Shot replay**. Slow it down, orbit and export a clip with optional sound. Save the input JSON separately from the project. Opening it selects the recorded contact for editing. Both replay and video are limited to 30 seconds.

On `main`, open a skill, then drop a replay JSON onto the editor or choose **Open → [Open in Playtest](docs/guide.md#playtest)**. Confirm to replace the last replay in this tab and keep your project. The limits are 64 KiB per project and 256 KiB per replay.

**Impacts** · Open [Frost Mirror](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) and choose **Play replay** to see an ice bolt reflect off water. Try ten editable examples. Save the previous replay first. Each project holds up to 24 layers.

**Try a skill in your game** · Open **Export → Check game compatibility** for setup steps. Run **Play Example** in an Unreal Blueprint, create a **Skill Pool Prefab** in Unity or play `SkillArena.tscn` in Godot .NET. Up to eight shots per pool. This checks the package settings only.

<details>
<summary>Generate sound effects locally with Stable Audio 3 · Small SFX or Medium (v5.1.0)</summary>

1. Open **Mix → Generate SFX… → Stable Audio 3** in the downloaded editor. Select **Small SFX** or **Medium** and open **Setup guide**. Choose your platform for copyable commands.
2. Get access to your chosen model on Hugging Face. Use Git and uv to prepare a Python environment outside the editor, sign in from the terminal and download that model. The ZIP includes neither Python nor weights.
3. Paste the printed `TSUBUNOVA_SFX_PYTHON=` line into `.env` beside `server.mjs` (`app/.env` on the Windows ZIP). Restart the server, select the same model and use **Check model**.
4. **Check environment** shows the local device and cache. To try several sounds, optionally keep one model loaded for two minutes after each use.
5. For a skill, choose **Generate a set for this skill**. Preview the mix with the VFX and save favorite WAVs and prompts in this browser.
6. For [MCP](mcp/README.md#generate-sound-effects-locally), also set `TSUBUNOVA_SFX_PYTHON` and `TSUBUNOVA_MCP_STABLE_AUDIO=1` in the client launcher. Ask for a skill sound kit, then open the `.tsubunova` file. Up to four WAVs per call.

Try a thunderclap. [Compare takes and link the best one](docs/guide.md#audio). Each model needs its own download. Generation runs offline. Medium uses more memory.

</details>

[Try all ten skills](docs/guide.md#playtest) · [Build from parts](docs/guide.md#parts) · [Aim a laser or beam](docs/guide.md#beams) · [Animate layers and the camera](docs/guide.md#motion) · [Use images, meshes and shaders](docs/guide.md#art)<br>
[Mix sound and share video](docs/guide.md#audio) · [Check quality and performance](docs/guide.md#quality) · [Export to a game](docs/guide.md#export) · [Use in PixiJS 3D](docs/guide.md#pixi3d) · [Save, share and use AI](docs/guide.md#share)

Connect Codex or Claude to the [bundled MCP server](mcp/README.md) to create, preview and export locally. Try “Give Thunder Lance a water reflection on guard and save a replay.” Shots last up to 30 seconds. With `TSUBUNOVA_MCP_FFMPEG` set to a trusted FFmpeg executable, request an MP4 with sound (up to 30 s). Direct OpenAI, Claude or Gemini requests send selected data to the provider and may incur charges.

## Use the effect in your game

| Target | What you get | Setup |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ plugin and material installer | [Unreal guide](unreal/INSTALL.txt) |
| Unity 6 | C# component and shader for Built-in, URP or HDRP | [Unity guide](unity/INSTALL.txt) |
| Godot 4.8 .NET | Reusable 3D scene, spatial shader and orbit preview (.NET 10 SDK) | [Godot guide](godot/INSTALL.txt) |
| PixiJS 3D | Self-contained offline ZIP (`index.html` + JSON + one `runtime/` folder with bundled local JS, no CDN; `?library=` loads validated project JSON from the same site, never JS modules; in-editor preview panel uses an isolated local origin; after restarting the server, reload the editor page to show it again) | [PixiJS 3D export](docs/guide.md#pixi3d) |
| Flipbook | Fixed-view RGBA PNG atlas with JSON frame timing | [Authoring guide](docs/guide.md#export) |

**PixiJS 3D on `main`** · The v5.1.0 downloads predate this target. Choose **Export → Check game compatibility → PixiJS 3D** to see what your game must handle. The CLI and MCP can pack all ten skills and ten impact studies together. A ZIP supports up to 64 projects and 256 distinct surface programs. Re-export existing ZIPs to show dropdown labels and preset names as plain text.

## Examples you can edit

**Aurora Weave** · [Editable PNG](examples/AuroraWeave.tsubunova.png) · [Project JSON](examples/AuroraWeave.tsubunova.json) · [Azure Helix example](examples/AzureHelix.tsubunova.json)

Open the original JSON or editable PNG in TsubuNova. Editable PNGs include all layers, even hidden ones.

<details>
<summary>Ten skills and ten impact replays</summary>

![Impacts](web/impacts.png)

[Arc Furnace](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace) · [Frost Mirror](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) · [Cinder Fan](https://tsubunova-demo.h72067341.workers.dev/#play-cinder-fan) · [Blade Parry](https://tsubunova-demo.h72067341.workers.dev/#play-blade-parry) · [Storm Pool](https://tsubunova-demo.h72067341.workers.dev/#play-storm-pool)<br>
[Prism Burst](https://tsubunova-demo.h72067341.workers.dev/#play-prism-burst) · [Jade Spring](https://tsubunova-demo.h72067341.workers.dev/#play-jade-spring) · [Magma Fault](https://tsubunova-demo.h72067341.workers.dev/#play-magma-fault) · [Echo Guard](https://tsubunova-demo.h72067341.workers.dev/#play-echo-deflect) · [Rift Storm](https://tsubunova-demo.h72067341.workers.dev/#play-rift-storm)

![Try all ten skills](web/skills.png)

[Thunder Lance](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance) · [Rime Arrow](https://tsubunova-demo.h72067341.workers.dev/#play-rime-arrow) · [Solar Ember](https://tsubunova-demo.h72067341.workers.dev/#play-flare-seed) · [Gale Crescent](https://tsubunova-demo.h72067341.workers.dev/#play-gale-crescent) · [Tide Bell](https://tsubunova-demo.h72067341.workers.dev/#play-tide-bell)<br>
[Prism Rail](https://tsubunova-demo.h72067341.workers.dev/#play-prism-rail) · [Jade Lotus](https://tsubunova-demo.h72067341.workers.dev/#play-lotus-bloom) · [Fault Hammer](https://tsubunova-demo.h72067341.workers.dev/#play-fault-hammer) · [Echo Ring](https://tsubunova-demo.h72067341.workers.dev/#play-echo-ring) · [Night Rift](https://tsubunova-demo.h72067341.workers.dev/#play-night-rift)

</details>

<details>
<summary>Editable projects and GIFs</summary>

| **[Astral Bloom](examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](docs/media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![Animated blue and gold petals viewed from a moving camera](docs/media/astral-bloom.gif) | ![Golden ribbons rising through orange sparks](docs/media/solar-vortex.gif) |
| **[Crystal Vein](examples/Stone.tsubunova.json)** | **[Spirit Bloom](docs/media/spirit-bloom.tsubunova.json)** |
| ![A rotating view of blue crystal veins on basalt](docs/media/crystal-vein.gif) | ![Turquoise particles arcing out of a fountain](docs/media/spirit-bloom.gif) |

![Six views of Astral Bloom at the same moment](docs/media/astral-views.png)

</details>

## Project resources

- [Browse the guide](docs/guide.md) · [Technical reference](docs/authoring.md) · [All changes](CHANGELOG.md)
- [Check JavaScript with Oxlint](CONTRIBUTING.md#check-javascript) · Run `npm run lint` to find undefined names and unused variables.
- [Compare C++ with Wasm](CONTRIBUTING.md#verification-for-rendering-changes) · Run `npm run verify` with Clang and C++17. Apple Silicon uses the same rounding checks and tolerance. The flag applies only to this comparison.
- [MCP setup and tool reference](mcp/README.md) · [Development and testing](CONTRIBUTING.md)
- [Preview the demo locally with Wrangler on Node.js 24](CONTRIBUTING.md#check-the-web-demo) · Open `/#weave` and save an editable PNG.
- [Test the editor in Chrome with Playwright](CONTRIBUTING.md#check-the-local-editor)
- [MIT license](LICENSE) · [Bundled dependency notices](mcp/THIRD-PARTY.txt) · [Editor sound credits](web/SOUND-CREDITS.md)
