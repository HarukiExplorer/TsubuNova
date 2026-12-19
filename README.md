# <img src="web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

**English** · [日本語](docs/README.ja.md) · [简体中文](docs/README.zh-CN.md) · [한국어](docs/README.ko.md)

**Create 3D game effects in your browser.** Combine sparks, smoke and animated shaders, orbit your effect, then export it to Unreal Engine, Unity, Godot or a transparent PNG sprite sheet.

**[Try in your browser](https://tsubunova-demo.h72067341.workers.dev/#weave)** · **[Download for Windows x64](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS and Linux (Node.js)](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [All downloads](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![An orbit around a black hole, a lightning strike in ice, a crimson flower, two luminous koi and a phoenix](docs/media/showcase.gif)

*Five custom effects made in TsubuNova with shaders and particles. Scroll to [Examples you can edit](#examples-you-can-edit) for downloadable projects.*

TsubuNova runs locally. All 240 parts and 72 combinations work offline, with no AI, code, API key, game engine or Blender required. You can also use Codex or Claude through [MCP](mcp/README.md).

**New in v4.5.0** · Preview a part on hover, star it or file it by folder and tag. In **Parts → My parts → Create pack**, select saved parts, enter credits and [share an editable ZIP](docs/authoring.md#share-a-part-pack). The shelf holds 24 parts. Original WAVs are opt-in on both export and import.

<details>
<summary>Upcoming changes · Try on main</summary>

- Switch a layer from particles to ice or smoke in the inspector or through MCP. Both keep the same motion defaults and protect locked children. Update game exports with a compatible manifest and the same engine and pipeline, even across app releases.
- Keep edits made while a file is opening. Drop a project, then edit or open another before the read finishes. The editor ignores the stale result. Playback, camera moves and rendering now have independent modules.
- Reuse the same motion, shape, animation and surface settings in every player. Export an existing effect for Unreal Engine, Unity or Godot and compare the same frame. Shared runtime definitions keep identifiers and limits aligned without a project conversion.
- Find short flashes in **Quality → 6 times × 6 views**. The six times now favor missed layers. Jump to remaining cues and choose which corrections to try, including an optional loop adjustment for independent emitters within 20%. The timing count describes sampled intervals. Inspect the images for occlusion.
- Try **Surface detail** on an untextured wave or shader. Medium and Low simplify unlocked curves, starting with smaller patches on crowded effects. Choose **By LOD distance** with distance LOD enabled to merge patches smoothly. Auto keeps full buffer capacity. Cinematic, imported meshes and images keep their original detail.
- Under **Look**, set **Soft particles** to 8 cm to soften contact with a rock. Try **Highlight color** on bright sparks in previews, images and movies. Both default to zero. Game contact fading needs opaque scene depth. Enable Sample Scene Depth in Unity and Depth Texture in URP. Reinstall the named material in Unreal.
- Toggle **Fast preview** by the FPS counter to lower resolution and smoke cost during playback. Pause to restore full detail. Zoomed WebGL views also skip offscreen instances. The switch stays on this browser and leaves exports alone.
- In **Timing & curves**, Shift-click several keys to move them together. Copy them to a free time on another curve, snap to frames or drag the two Bézier controls. Progress stays monotonic and the game runtimes play the same authored curves.
- Open **Tracks** to zoom up to 8× and save up to 32 named markers. Set IN and OUT to audition a range of at least 50 ms. **Waveform** mixes stereo peaks locally on demand. The preview range and zoom are temporary.
- Save up to 512 projects in **Parts → My parts**. Search across pages. The first open copies your old library into IndexedDB. JSON imports and shared packs still take up to 24 at a time. Keep copies before clearing browser data.
- In **Parts → Folders & tags**, back up the whole library or restore a private JSON (up to 40 MiB). Credits, stars and usage travel with it. WAVs stay separate. Filter unused parts or sort **My parts** by most recent use.
- Choose **Simple → Browse combinations** to start with a ready-made stack and adjust its colors and timing. **Full** restores the advanced editor. Only the workspace preference is saved in the browser.
- Repeat a game export after a label or sound edit to reuse matching volume bakes, OBJ meshes and generated shader code. **Export → Update a game export → Clear cache** drops the editor’s in-memory copies. Each process keeps at most 64 MiB for five idle minutes.
- Expand **Estimate game export work** in Export or call `tsubunova_plan_export` from MCP to check particle, geometry and raw volume budgets before writing. Only a finished bake reveals compressed size.
- For game ZIPs, add `"gameAudio":{"mode":"spatial"}` to an MCP export for mono WAVs and Cast timing, or select `stereo`. Connect playback in the engine. MCP supports built-in sounds up to 64 MiB per library. In a checkout, try `node scripts/export.mjs --plan --game-audio stereo` before writing a ZIP.
- In the downloaded editor, **Export → Game ZIP sound** adds mono or stereo WAVs. Sound starts off. For linked recordings, confirm distribution rights. Only the final mix goes to the local ZIP builder.
- **Unreal Engine 5.8** fixes editor compilation and blue rectangles in smoke. Re-export, rebuild and run `TsubuNova.InstallMaterial`. The corrected material has a new name. Update any manual assignments. To check the result on Windows, set `UE_ROOT` and run `npm run verify:unreal -- --render` with D3D12. Re-export to Unity or Godot for smoother petals and trails. In Godot, open Sakura Drift and orbit the camera to check the edges.
- In the Godot demo exported with sound, press **S** to listen. Zoom to hear mono attenuation. The preview starts muted and silences baked sound in Live Link. Connect playback separately in your own scene.
<!-- next-release -->
</details>

**Time a chain reaction** · Open [Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) and move the first trigger in **Graph**. Its flash and lightning follow the new timing. Use **Live Link** in the downloaded editor to preview color, motion and timing edits while a game scene plays.

**Choose how to generate.** [Stable Audio 3 Small SFX](docs/authoring.md#generate-a-sound) runs offline after separate setup. For [ElevenLabs SFX v3](docs/authoring.md#use-elevenlabs-sfx-v3), open **Manage key**. Generation sends your description and sound controls to ElevenLabs and uses credits. Each take lasts 0.5–30 seconds. The built-in mixer still works without either service.

**Reuse an effect in your game.** Aim one effect at several targets. In a new engine export, call `SetTargetLocation` with a world point, `SetRadius(1.5f)` and `Play()`. Keep the five original Cast layers together for a moving shot. Your game handles collisions. [Unreal](unreal/INSTALL.txt) · [Unity](unity/INSTALL.txt) · [Godot](godot/INSTALL.txt)

**Make a video.** Choose **Export → Video**, set **Orbit** or **Saved views**, then turn on **Include stereo sound effects** to hear your mix. Preview and save a landscape, square or vertical clip in the demo or download. Up to 30 seconds. MP4 and WebM depend on your browser. [Render a video](docs/authoring.md#render-a-video)

**Check a dense effect.** Open **Parts → New effect → Combinations** and try **Sleet Squall**. Eligible sparks and trails use WebGL 2 instancing automatically. A scene with a solid mesh or smoke keeps its depth-aware draw order. In a video with smoke, check the renderer and grid size below the finished clip. [Rendering details](docs/authoring.md#particle-and-smoke-quality)

**Mix your own sound.** Open **Mix** beside **SE**. Compare eight takes against the picture, isolate a layer and choose **Save WAV**. Try **Link WAV…** with a recording or a generated effect. After reloading, reopen your portable project or relink the same file to a JSON project. [Mix a sound](docs/authoring.md#listen-while-editing)

**Light smoke.** Compare two lighting setups on the same plume. In **Parts → New effect**, search for `smoke-column` and apply it. Pause at 1.3 seconds, then switch between **Moonlit smoke** and **Amber smoke** under **Look → Lighting**. Try softer shadows to bring out wisps. Choose Low, Medium or High to see the controls. [Light smoke](docs/authoring.md#light-smoke)

**Time a projectile.** Choose **Cast** and fire an Ember shot, Frost lance or Storm bolt. Drag the view, adjust the target offset and jump straight to impact. Turn on **Use current effect on hit** to turn your own VFX into the landing effect. Apply to get editable layers or use `tsubunova_cast` from MCP. Leave five layers free and keep the shot within 30 seconds. The target sphere is a preview guide. [Try a cast](docs/authoring.md#cast-a-projectile)

**Bring in a 3D model.** Drop an OBJ or static GLB onto the editor to add a 3D model. Try **Prism**, **Alloy** or **Lava** and drag to inspect the shape. To replace a rock, select it and choose **Load OBJ or GLB**. Geometry only, up to 4 MiB, 2,048 vertices and 3,072 triangles per model. The project still needs to fit in 64 KiB.

**Bring your own artwork.** Drop a still PNG, WebP or simple SVG on the editor. Wrap it around a shell or fold it into petals, try **Scan** and drag to orbit. Use **Alpha mask** for black icons. Each image becomes a 65 × 65 grid. Up to three fit within the project limit. [Image formats and limits](docs/authoring.md#draw-with-your-own-image)

**Try Lantern Jelly.** Open **Parts → New effect → Combinations** and search for `jelly-bell`. Select **Lantern Jelly**, lower **Blue Plankton** to **0.4×** brightness and drag the preview to look underneath. Select **Apply** to edit the bell, tentacles and plankton as separate layers. Search matches ingredient names in all four languages, even when the editor is in English.

You can mix categories. Each project has room for 24 layers and 8,192 particles. A single part can use several layers. The rhythm effects use editable timing curves with a fixed beat.

**Web demo** · Drag to orbit [Aurora Weave](https://tsubunova-demo.h72067341.workers.dev/#weave), or open [Astral Bloom](https://tsubunova-demo.h72067341.workers.dev/#shader) and change the petals. Press **Space** to pause the effect. Click the preview to stop the camera, then drag to frame your shot. Choose **Save** for JSON or **Export → Editable PNG**. Both files reopen in the downloaded editor.

The demo renders on your device. Autosaves stay in this browser, so save a file before switching devices. You can copy instructions to an external chat. To export for Unreal Engine, Unity or Godot, open your JSON or editable PNG in the downloaded editor and choose **Export**. The downloaded editor also supports flipbooks, quality checks, direct AI connections and MCP.

## Start the editor

- **Windows x64** — Extract the entire ZIP to a local folder. Double-click `TsubuNova.cmd`. The browser opens automatically.
- **macOS, Linux or a source checkout** — Use Node.js 22.15 or later. Run `node server.mjs` in the extracted folder and open [the local editor](http://127.0.0.1:4317/).

Use a browser with WebGL 2. Keep the terminal open while editing and press Ctrl+C to stop the server. The language menu switches between English, 日本語, 简体中文 and 한국어.

**Already running the editor?** Open a sample on this computer and drag to orbit.

[Aurora Weave](http://127.0.0.1:4317/#weave) · [Ember Cascade](http://127.0.0.1:4317/#cascade) · [Moon Garden](http://127.0.0.1:4317/#garden) · [Astral Bloom](http://127.0.0.1:4317/#shader) · [Crystal Vein](http://127.0.0.1:4317/#stone) · [Azure Helix](http://127.0.0.1:4317/#helix)

**Just want the assets?** Both downloads include all parts and combinations. You can also browse [all 72 examples](docs/media/combinations.png), download [312 editable projects](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip) and open `index.html`, or get [72 ready-to-use PNG sheets](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip) with 64 frames each.

## Make your first effect

![Building Moon Garden from three parts, playing a saved camera move and choosing an export format](docs/media/studio.gif)

*Three parts become five editable layers. [Get the Moon Garden project](examples/MoonGarden.tsubunova.json).*

1. Open **Parts** and choose **New effect**. Change **All** to **Combinations** and select **Moon Garden**.
2. Turn on **SE** and drag the preview to see the petals curl around the glowing center. For a quieter trail of sparks, choose **Stardust**, set **Start** to **0.8 s** and **Brightness** to **0.4×**.
3. Select **Apply**. The three parts become five editable layers. Pick the petals and change their colors. Use **Timing & curves** to animate a value.
4. Press Space to pause. Open **Check quality** to compare six moments and six angles. You can try a 3D surface if a flat pattern vanishes from the side.
5. **Save** downloads an editable `.tsubunova.json` file. Save a copy before switching projects. **Open** also accepts older `.flux.json` files.

<details>
<summary>Refine the timing, compare two versions and export to Unity</summary>

Want the petals to appear gradually? Select their layer, open **Timing & curves → Glow / density** and choose **Fade in & out**. Drag the two middle points to change how long the petals stay bright. This replaces the selected curve. Use **Undo** to go back.

**Try a camera move.** In Moon Garden, press **V** → **Load sample views** → **Play camera move**. Press **1**, **2** or **3** to pause at each shot. Already have saved views? Use **Open** with [MoonGarden.views.json](examples/MoonGarden.views.json) to replace them. Views are shared across projects in this browser. [Render the move to MP4](docs/authoring.md#save-and-replay-camera-views) with FFmpeg. Your game keeps its own camera.

**Time a part after applying it.** Press **T** and drag a bar, or use ← →. Shift moves a single layer. Drag the right edge to change its lifetime, or click a diamond to open curves. Check rows and enter a group name to move them together. **Solo** affects preview and sound only. Locks protect direct edits. Linked layers still follow parents when you move them manually.

Set **AI edit** to a layer or group. The full project is sent for context. Partial edits and edits with locks must preserve layer names, order, global settings and timing outside the target. **Compare** follows the current project's framing and clock, holding A at its end. Press **J** to keep up to 32 named versions in this browser at this address. Download JSON for durable backups.

**Change the lighting.** In **Ember Cascade**, press **Pin A** and choose **Look → Backlight → Compare**. Lights affect rocks, debris and volumetric gas. In **Export → Flipbook**, try **Edge smoothing** at 2×2 and **Motion blur** at 2×. This samples each pixel eight times and takes longer. Both are optional.

**Keep the same effect in your game.** In Playback and camera, set the game effect ID to `ice_hit`. Export once, then call `SelectEffect` with that ID in Unreal, Unity or Godot. After editing, select the previous `TsubuNova.manifest.json` in Export to [download only changed files](docs/authoring.md#update-an-existing-game-export). Apply a patch to that exact export with the same engine and pipeline.

**Bring the effect into Unity.** Choose **Export → Unity 6** and select the pipeline your project uses. Download the ZIP and copy `Assets/TsubuNova` into your project. Each ZIP targets one pipeline. For background refraction in URP or HDRP, follow the extra step in its `README.txt`.

</details>

**Make a pulse without writing code.** Choose **Add a shader → Nodes → Load a pattern… → Pulse**. Select the `intensity` input set to `2.5`, change it to `4` and press **Apply to project**. Try **Export → Editable PNG** to send the project with a cover frame. Nodes work on shader layers and custom rock and smoke materials. Reopening arranges nodes automatically. Graph edits regenerate source formatting and remove comments.

## What you can do

| I want to… | Try this |
| --- | --- |
| Share a scene with its camera | **Export → Portable project** saves a .tsubunova file with the project, editable preview and optional camera marks. Open or drop the file to resume. To include linked WAVs, confirm that you can share the original files and their metadata. |
| Share a project as a picture | Choose **Export → Editable PNG**, pick a frame and save it. Try **Open** with the original [Astral Bloom PNG](examples/AstralBloom.tsubunova.png). You can rotate the effect, replay it and change its colors. |
| Chain a flash and a spark | Open [Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) in **Graph**. Move Crown from 75% to 50% and watch Arc move too. Drag **＋** to connect layers. Each layer has at most one parent. [Graph guide](docs/authoring.md#connect-layers-in-the-effect-graph) |
| Preview changes inside a game | In the downloaded editor, choose **Export → Live Link** and select `TsubuNova.tnlive` in the game project. Enable the player in Play Mode. Adjust a color or scrub to hold a frame. Desktop Chrome or Edge is required. [Setup and limits](docs/authoring.md#preview-changes-with-live-link) |
| Thin out distant particles | In **Look → Enable distance fade**, try **Full detail** and **Far detail** on Solar Vortex. Game cameras drive the fade in meters. Fixed meshes, smoke and small accents keep their shape. PNG sheets and movies keep full density. |
| Find expensive layers | In **Check quality → Performance**, inspect the overlap map. Choose **Mobile → Create lighter version** and compare the two sheets before applying. The 12 sampled views estimate draw work. Check frame times on your device. |
| Deflect a shower of sparks | Open [Ember Cascade](examples/EmberCascade.tsubunova.json) and select **Cinders → Forces**. Set the sphere radius to 0, then undo. The floor and sphere affect particle centers on nine paths. They are independent of game scene geometry. |
| Bounce particles off a ramp or model | In **Ember Cascade → Cinders → Forces**, try **Ramp** or load a static OBJ or GLB. Rotate the amber guide. One fixed, two-sided surface per layer travels with the effect into all three engines. A project allows 4,096 collision triangles. |
| Create a spell or shield | Pick from 240 parts in 22 categories, or start with one of 72 combinations. In **Storm Engine**, delay the lightning so the crystal appears first. |
| Make a lighter version | In **Variations → 5 quality levels**, choose Low and turn on **Original on the left**. Move the divider, orbit and scrub before applying. The downloaded editor can also measure screen overlap and changed pixels. Locks and fixed meshes can keep costs high. |
| Ship multiple quality levels | In the download choose **Export → Include 5 quality levels in game exports**. Select a variant such as `ice_hit-low` by ID in Unreal, Unity or Godot. One project per library and a combined [192 MiB smoke limit](docs/authoring.md#compare-five-quality-levels). |
| Compare alternatives | Open **Variations**, choose what to change and compare nine views at one time. **Vary this one** explores a favorite before you apply it. |
| Find a part again | In **Parts**, hover or focus a card for a silent preview. Choose **Folders & tags** and the pencil to file it, or star it. In **My parts → Import JSON**, select several files at once. Labels stay in this browser. The shelf holds 512 projects of up to 64 KiB each. |
| Reuse a group | In **Parts**, save a selection to **My parts** (up to 512 per browser). Reopen **Parts** to adjust or replace a group. Download JSON to keep a copy. |
| Share a collection with a team | In **My parts**, choose **Create pack** or open a `.tsubunova-pack.zip` to select parts. In [MCP](mcp/README.md), `tsubunova_export_pack` takes 1–24 project IDs, a pack name, creator and license. Use the editor to include any original WAVs. |
| Give a hit more weight | In **Mix → EQ & dynamics**, choose **Impact** or adjust bass, treble, compression and room send. **Flat** resets these controls. **Match preview loudness** in Generate SFX affects listening only. |
| Make a hit feel more powerful | Time a shockwave to the moment a shell breaks. Link the sparks to the end of the flash and use curves to fade them out. |
| Add atmosphere to a scene | Layer rain and drifting petals, or try **Fault Line**. Orbit the rock as its cracks light up and it settles back into the dust. Rock and smoke previews now reuse a sorting buffer per view. Large scenes still depend on your GPU. |
| Line up a WAV with a flash | Choose **Mix → Link WAV → Trim & sync**. Drag the white edges or use **Sync hit to layer** to bring the first attack to the layer cue. Edits keep the original WAV and need at least 10 ms. |
| Compare local SFX takes | In the downloaded **Mix → Generate SFX** panel, set **Takes per run** to 3 and generate locally. One model load covers up to four takes and 30 seconds total. Requires a configured local model. |
| Check how an effect looks in play | Pause at the moment of impact, orbit the effect and compare six views. Spot a pattern that disappears when seen from the side. |
| Revisit a shot after an edit | Pause and press **Shift + 1**. Change the glow, orbit, then press **1** to compare at the same angle, zoom and time. |
| Check the timing by ear | In **Parts**, enable **SE**, choose **Storm Engine** and adjust when the lightning strikes. Play it again to hear the change. |
| Undo an edit | Change the style in **Mix**, then choose **Apply mix**. Undo and redo each save the project once. The last 70 steps stay available in this tab even if browser storage fills up. Save a file before closing it. |
| Manage sounds | In **Mix**, link a WAV and expand **Recordings**. Check which takes are still in use, save originals and free space. Each tab holds up to 24 WAVs or 64 MiB in total. Reloading clears them. |
| Save sound for a game | Open **Mix**, switch between **Natural**, **Cinematic** and **Game**, then choose **Save WAV**. Use **Solo** to export one layer. MCP also supports `tsubunova_export_sound`. Import the 48 kHz WAV separately. |
| Ask AI for a variation | Describe the change in your own words. Use Codex or Claude via MCP to preview and compare versions, then finish the details yourself. |

![The same spark cascade from the front, above and behind](docs/media/ember-cascade.png)

### Try five materials

![Metal, glass, lava, ice and liquid on shells and rocks](web/materials.png)

Choose **Add a shader → Lava** or edit a rock shader. Rotate the preview and tune detail, cycles and highlights. The result stays editable as code and nodes. Use `tsubunova_material` from MCP. The top row shows shells and the bottom row shows opaque rocks. Glass and liquid are stylized shaders.

## Use the effect in your game

Choose **Export**. For a moving game camera, use an engine package to keep the effect in 3D. For a 2D game or UI animation, choose a PNG flipbook to bake one camera angle. Every export ZIP includes the project so you can change the effect and export it again.

| Target | What you get | Setup |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ plugin and material installer | [Unreal guide](unreal/INSTALL.txt) |
| Unity 6 | C# component and shader for Built-in, URP or HDRP | [Unity guide](unity/INSTALL.txt) |
| Godot 4.8 .NET | Reusable 3D scene, spatial shader and orbit preview (.NET 10 SDK) | [Godot guide](godot/INSTALL.txt) |
| Flipbook | Fixed-view RGBA PNG atlas with JSON frame timing | [Authoring guide](docs/authoring.md) |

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

<details>
<summary>See Astral Bloom from six angles at the same instant</summary>

At 1.2 seconds the upper row shows front, right and back. The lower row shows left, top and bottom.

![Six views of Astral Bloom at the same moment](docs/media/astral-views.png)

[Repeat the 266-direction check](docs/authoring.md#reproduce-the-full-camera-sweep) with this sample or your own project. The command writes one CSV with a row for each camera angle, time and projection.

</details>

## Create with AI (optional)

> Make a blue crystal appear. After half a second, wrap it in violet lightning. Leave the crystal visible through the sparks. Show me the result from the front and above.

Try this request in an MCP client, or use the editor’s AI panel to generate an effect. Select **Generate a custom shader** to ask for a new animated surface pattern.

- **Codex or Claude via [MCP](mcp/README.md)** — Your client’s model can create, preview, compare and export projects through the local server. TsubuNova needs no provider API key for this workflow. Use **MCP** in the editor to share a revision with the client on the same computer.
- **External chat** — Copy the generated instructions into a chat and paste the returned JSON into TsubuNova.
- **Direct API** — Choose OpenAI, Claude or Gemini in **API settings**. Select a model and enter a key. You can use a key for the server session or opt into Windows user encryption. The [environment template](.env.example) is another option.

Direct generation sends the prompt and selected inputs to the provider. AI review also sends rendered frames and can incur additional charges. You can edit, run local checks and export offline without a key.

## Show us what you made

**Send the original PNG as a file.** It contains your complete project, including hidden layers, names, shader code and one camera angle. Resizing or reposting can remove the project. API settings, reference media and local history stay on your computer.

Made a spell, a weather effect or something unexpected? Share a short clip with **#TsubuNova**. To contribute a reusable effect, include the editable JSON, a preview and the camera angle in your [pull request](CONTRIBUTING.md).

## Project resources

- [Authoring, shaders and rendering](docs/authoring.md) · [Azure Helix example](examples/AzureHelix.tsubunova.json)
- [MCP setup and tool reference](mcp/README.md) · [Development and testing](CONTRIBUTING.md)
- [MIT license](LICENSE) · [Bundled dependency notices](mcp/THIRD-PARTY.txt) · [Editor sound credits](web/SOUND-CREDITS.md)
