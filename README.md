# <img src="web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

**English** · [日本語](docs/README.ja.md) · [简体中文](docs/README.zh-CN.md) · [한국어](docs/README.ko.md)

**Create 3D game effects in your browser.** Combine sparks, smoke and animated shaders, orbit your effect, then export it to Unreal Engine, Unity, Godot or a transparent PNG sprite sheet.

**[Try in your browser](https://tsubunova-demo.h72067341.workers.dev/#weave)** · **[Download for Windows x64](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS and Linux (Node.js)](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [All downloads](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![An orbit around a black hole, a lightning strike in ice, a crimson flower, two luminous koi and a phoenix](docs/media/showcase.gif)

*Five custom effects made in TsubuNova with shaders and particles. Scroll to [Examples you can edit](#examples-you-can-edit) for downloadable projects.*

TsubuNova runs locally. Combine parts and edit examples offline, with no AI, code, API key, game engine or Blender required. You can also use Codex or Claude through [MCP](mcp/README.md).

## Start the editor

[Open the demo](https://tsubunova-demo.h72067341.workers.dev/#weave), drag to orbit and press **Space** to pause. Save a JSON file or editable PNG before switching devices. For engine packages, flipbooks, MCP and direct AI connections, use the download.

- **Windows x64** — Extract the entire ZIP to a local folder. Double-click `TsubuNova.cmd`. The browser opens automatically.
- **macOS, Linux or a source checkout** — Use Node.js 22.15 or later. Run `node server.mjs` in the extracted folder and open [the local editor](http://127.0.0.1:4317/).

Use a browser with WebGL 2. Keep the terminal open while editing and press Ctrl+C to stop the server. The language menu switches between English, 日本語, 简体中文 and 한국어.

**[Try Ion Gate](https://tsubunova-demo.h72067341.workers.dev/#beam)** · Switch **Beam style** from **Helix** to **Pulse**, then [set the endpoints](docs/guide.md#beams). The web demo and current source include eight laser and beam parts and eight combinations. Use the source checkout for game exports. The v4.6.1 downloads predate beams.

In **Cast**, set **Target offset** to 32 cm and **Target speed Y** to 60 cm/s. Turn on **Aim ahead of the target** to turn a miss into a hit. Export saves this trajectory and contact time. Your game still handles collisions.

Open [Moon Cut](https://tsubunova-demo.h72067341.workers.dev/#blade) and reverse the swing with a negative turn value. **Parts → Weapon trails** adds eight editable sweeps and eight combinations. Game export needs the 4.7 build.

Use **Tracks → Game events** to loop a charge until the game calls `TriggerEvent("release")`. Preview each range before export. A range must last at least 0.05 s.

In the game, call `SetWeaponEndpoints(grip, tip)` each frame to follow a moving sword. Each instance keeps up to 96 samples.

Search **Parts** for `ion-gate` to see the exact match first. **Export** in the demo lists the desktop version needed for beams. In **MCP → Check MCP features**, paste the `code` returned by `tsubunova_capabilities`. Reconnect older servers after updating.

**Already running the editor?** Open a sample on this computer and drag to orbit.

[Aurora Weave](http://127.0.0.1:4317/#weave) · [Ember Cascade](http://127.0.0.1:4317/#cascade) · [Moon Garden](http://127.0.0.1:4317/#garden) · [Astral Bloom](http://127.0.0.1:4317/#shader) · [Crystal Vein](http://127.0.0.1:4317/#stone) · [Azure Helix](http://127.0.0.1:4317/#helix) · [Ion Gate](http://127.0.0.1:4317/#beam)

**Just want the assets?** [Preview all 88 combinations](docs/media/combinations.png). The v4.6.1 archives contain [312 editable projects](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip) with an offline `index.html` and [72 transparent PNG sheets](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip) with 64 frames each.

[Verify your download](CONTRIBUTING.md#verify-a-download) with [SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt). From v4.6.1, you can also check which GitHub Actions workflow and source commit produced each file.

**Fixed in v4.6.1** · In the downloaded editor, choose [Export → Flipbook](docs/guide.md#export) and shorten the range. `Atlas.json` now sets `loop: false` for that clip. A full-length export keeps your project’s loop setting.

**[Browse the guide](docs/guide.md)** · [All changes](CHANGELOG.md)

## Make your first effect

![Building Moon Garden from three parts, playing a saved camera move and choosing an export format](docs/media/studio.gif)

*Three parts become five editable layers. [Get the Moon Garden project](examples/MoonGarden.tsubunova.json).*

1. Choose **Simple → Browse combinations → Moon Garden**. In Full, use **Parts → New effect → Combinations** to reach the same card.
2. Turn on **SE** and drag the preview to see the petals curl around the glowing center. For a quieter trail of sparks, choose **Stardust**, set **Start** to **0.8 s** and **Brightness** to **0.4×**.
3. Select **Apply**. The three parts become five editable layers. Pick the petals and change their colors. Switch to **Full → Timing & curves** to animate a value.
4. Press Space to pause. Drag to orbit and inspect the petals from the side or above. In the download, open **Check quality** to compare six moments from six angles.
5. **Save** downloads an editable `.tsubunova.json` file. Save a copy before switching projects. **Open** also accepts older `.flux.json` files.

[More examples and controls](docs/guide.md#motion)

## What you can do

| I want to… | Try this |
| --- | --- |
| [Build from parts](docs/guide.md#parts) | Build a spell from parts and adjust the colors in **Storm Engine**. |
| [Animate layers and the camera](docs/guide.md#motion) | Link sparks to a flash in the **Pulse Relay** graph. |
| [Use images, meshes and shaders](docs/guide.md#art) | Import a PNG, SVG, OBJ or GLB and try a material. |
| [Mix sound and share video](docs/guide.md#audio) | Listen to the hit, trim a WAV and save an orbit video. |
| [Check quality and performance](docs/guide.md#quality) | Compare the silhouette from six angles and try a lighter version. |
| [Export to a game](docs/guide.md#export) | Keep the same effect ID when updating a game. |
| [Save, share and use AI](docs/guide.md#share) | Share editable PNGs or a pack of reusable parts. |

## Use the effect in your game

Choose **Export**. For a moving game camera, use an engine package to keep the effect in 3D. For a 2D game or UI animation, choose a PNG flipbook to bake one camera angle. Every export ZIP includes the project so you can change the effect and export it again.

| Target | What you get | Setup |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ plugin and material installer | [Unreal guide](unreal/INSTALL.txt) |
| Unity 6 | C# component and shader for Built-in, URP or HDRP | [Unity guide](unity/INSTALL.txt) |
| Godot 4.8 .NET | Reusable 3D scene, spatial shader and orbit preview (.NET 10 SDK) | [Godot guide](godot/INSTALL.txt) |
| Flipbook | Fixed-view RGBA PNG atlas with JSON frame timing | [Authoring guide](docs/guide.md#export) |

Use **Cast**, edit a trail, then check **Export** for `ChargeComplete()` and `Hit()`. Keep the projectile linked to the end of the seal. A miss only has a launch event.

Bend a beam in **Cubic Bézier path**. Set Start Y to 60 and End Y to −60, then orbit the view. Game targeting overrides a standalone beam with a straight line.

In **3D transform**, move or tilt a layer and scale its entire path. Linked gas follows its parent. Camera lens masks use the original view controls.

In Full mode, use **W** to move, **E** to rotate, **R** to scale or **P** to drag path controls. Drag a handle, or press Esc to cancel. The guides stay out of exports.

## Examples you can edit

![Cyan and gold ribbons wrap a violet star in Aurora Weave](examples/AuroraWeave.tsubunova.png)

**Aurora Weave** · [Editable PNG](examples/AuroraWeave.tsubunova.png) · [Project JSON](examples/AuroraWeave.tsubunova.json)

Open **Help → Open Aurora Weave** for an eight-second loop. Select **Silk → Edit shader → Nodes**. In the menu below the graph, choose `wave` and change its first input from `0.49` to `0.22` to soften the folds.

| **[Astral Bloom](examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](docs/media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![Animated blue and gold petals viewed from a moving camera](docs/media/astral-bloom.gif) | ![Golden ribbons rising through orange sparks](docs/media/solar-vortex.gif) |
| **[Crystal Vein](examples/Stone.tsubunova.json)** | **[Spirit Bloom](docs/media/spirit-bloom.tsubunova.json)** |
| ![A rotating view of blue crystal veins on basalt](docs/media/crystal-vein.gif) | ![Turquoise particles arcing out of a fountain](docs/media/spirit-bloom.gif) |

Choose a title in this table, download the raw JSON and drag it into the editor. In **Astral Bloom**, the petals open as you orbit. In **Crystal Vein**, the rock stays still while the glints shift across its surface.

[Azure Helix example](examples/AzureHelix.tsubunova.json)

<details>
<summary>See Astral Bloom from six angles at the same instant</summary>

At 1.2 seconds the upper row shows front, right and back. The lower row shows left, top and bottom.

![Six views of Astral Bloom at the same moment](docs/media/astral-views.png)

[Camera checks](docs/guide.md#quality)

</details>

## Create with AI (optional)

> Make a blue crystal appear. After half a second, wrap it in violet lightning. Leave the crystal visible through the sparks. Show me the result from the front and above.

Try this request in an MCP client, or use the editor’s AI panel to generate an effect. Select **Generate a custom shader** to ask for a new animated surface pattern.

- **Codex or Claude via [MCP](mcp/README.md)** — Your client’s model can create, preview, compare and export projects through the local server. TsubuNova needs no provider API key for this workflow. Use **MCP** in the editor to share a revision with the client on the same computer.
- **External chat** — Copy the generated instructions into a chat and paste the returned JSON into TsubuNova.
- **Direct API** — Choose OpenAI, Claude or Gemini in **API settings**. Select a model and enter a key. You can use a key for the server session or opt into Windows user encryption. The [environment template](.env.example) is another option.

Direct generation sends the prompt and selected inputs to the provider. AI review also sends rendered frames and can incur additional charges. You can edit, run local checks and export offline without a key.

On Windows, save a revision or export a ZIP as usual. If hard links are unavailable, TsubuNova tries a same-directory move using Windows PowerShell. If both methods are blocked, saving fails without replacing an existing file. MCP can handle other requests during this fallback. Each file may take up to 10 seconds to move, and a game ZIP and its manifest are saved separately.

## Show us what you made

**Send the original PNG as a file.** It contains your complete project, including hidden layers, names, shader code and one camera angle. Resizing or reposting can remove the project. API settings, reference media and local history stay on your computer.

Made a spell, a weather effect or something unexpected? Share a short clip with **#TsubuNova**. To contribute a reusable effect, include the editable JSON, a preview and the camera angle in your [pull request](CONTRIBUTING.md).

When contributing a part, open **Checks → Review instructions** on your pull request. The owner must approve the latest commit before merging.

## Project resources

- [Browse the guide](docs/guide.md) · [Technical reference](docs/authoring.md) · [All changes](CHANGELOG.md)
- [MCP setup and tool reference](mcp/README.md) · [Development and testing](CONTRIBUTING.md)
- [MIT license](LICENSE) · [Bundled dependency notices](mcp/THIRD-PARTY.txt) · [Editor sound credits](web/SOUND-CREDITS.md)

<details>
<summary>From a source checkout</summary>

Install the development dependencies to run `npm run lint`, `npm run typecheck` and `npm run test:coverage`. Chrome and .NET checks need separate tools.

After [setting up the browser tests](CONTRIBUTING.md#check-the-local-editor), run `node demo/check-editor.mjs` for a panel-by-panel report. Chrome uses temporary profiles and synthetic audio.

[Preview the web demo locally](CONTRIBUTING.md#check-the-web-demo) with Node 24 and the [pinned version of Wrangler](demo/package.json). Open `/#beam` on the local server to try Ion Gate without a Cloudflare account or a deployment.

[JavaScript checks](CONTRIBUTING.md#check-javascript) · [C# build](CONTRIBUTING.md#check-the-managed-export)

</details>
