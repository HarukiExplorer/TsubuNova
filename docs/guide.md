# TsubuNova user guide

**English** · [日本語](guide.ja.md) · [简体中文](guide.zh-CN.md) · [한국어](guide.ko.md)

[Start the editor](../README.md) · [All changes](../CHANGELOG.md)

For the full technical reference, see [Authoring in TsubuNova](authoring.md).

- [Playtest a skill](#playtest)
- [Build from parts](#parts)
- [Aim a laser or beam](#beams)
- [Animate layers and the camera](#motion)
- [Use images, meshes and shaders](#art)
- [Mix sound and share video](#audio)
- [Check quality and performance](#quality)
- [Export to a game](#export)
- [Use in PixiJS 3D](#pixi3d)
- [Save, share and use AI](#share)

<a id="playtest"></a>

## Playtest a skill

**[Fire Thunder Lance](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance)** or pick one of ten skills. Hold on the stage, aim and release. Try **Guard** and **Ground**, then select **Edit this skill** to keep the layers and event bindings. SE starts muted.

**Impacts** adds ten new examples to the ten base skills. Open [Frost Mirror](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) or [Arc Furnace](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace). **Play replay** loads the aim and moving camera, replacing your last shot. Save it first if you want to keep it. Use **Impact** to change the response or adjust shake and hit stop. **Edit this skill** keeps the layers. In the Parts ZIP, open a project in `impacts/`, then load the matching `.tsubunova.replay.json` under **Shot replay → Open replay**. The two files are separate.

Choose **Hit**, **Guard** or **Ground** and open **Impact**. Aim on the stage, set the contact normal (XYZ, +Z up) and try Metal, Soil or Water. Add chain lightning, a reflected beam or a three-way split and a lingering effect. **Preview impact** rebuilds one sample event or appends layers to a copy of your current skill. **Restore** undoes the preview. A contact needs 0.35 s and 2–6 free layers. Dense samples may ask to omit silent Hit details. Camera shake, flash and hit stop start off and travel with replay files and clips only.

After firing, open **Shot replay**. Pause, step by 1/60 s or orbit the recorded view. Select **Compare with original** after an edit to switch to the captured skill. **Save replay** keeps the input only. Open it on another skill to try the same shot. Export with optional SE. Slow playback lowers pitch. Save the project and linked recordings separately.

The line below the controls totals the full charge, flight and selected response. Switch Guard to a different event or change the full charge time to see it update. The clock beside Event routes shows the original timeline position.

**Space** holds a charge. Release it to fire. **1**, **2** and **3** choose the contact before firing. Cancel with **Esc**. To see the shot from behind, drag with the right button or turn on the orbit control and drag. **Demo shot** plays once at full charge.

Try routing **Guard** to `ground` and compare two shots. Adjust the charge time, intensity, size and SE volume. Close to discard the session. Applying is one undo. For your own project, add a looping cue for charging and one or more single-play cues under **Tracks → Game events**. Aim is fixed unless the project has a linked Cast.

![Impacts](../web/impacts.png)

[Arc Furnace](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace) · [Frost Mirror](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) · [Cinder Fan](https://tsubunova-demo.h72067341.workers.dev/#play-cinder-fan) · [Blade Parry](https://tsubunova-demo.h72067341.workers.dev/#play-blade-parry) · [Storm Pool](https://tsubunova-demo.h72067341.workers.dev/#play-storm-pool)<br>
[Prism Burst](https://tsubunova-demo.h72067341.workers.dev/#play-prism-burst) · [Jade Spring](https://tsubunova-demo.h72067341.workers.dev/#play-jade-spring) · [Magma Fault](https://tsubunova-demo.h72067341.workers.dev/#play-magma-fault) · [Echo Guard](https://tsubunova-demo.h72067341.workers.dev/#play-echo-deflect) · [Rift Storm](https://tsubunova-demo.h72067341.workers.dev/#play-rift-storm)

![Try all ten skills](../web/skills.png)

[Thunder Lance](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance) · [Rime Arrow](https://tsubunova-demo.h72067341.workers.dev/#play-rime-arrow) · [Solar Ember](https://tsubunova-demo.h72067341.workers.dev/#play-flare-seed) · [Gale Crescent](https://tsubunova-demo.h72067341.workers.dev/#play-gale-crescent) · [Tide Bell](https://tsubunova-demo.h72067341.workers.dev/#play-tide-bell)<br>
[Prism Rail](https://tsubunova-demo.h72067341.workers.dev/#play-prism-rail) · [Jade Lotus](https://tsubunova-demo.h72067341.workers.dev/#play-lotus-bloom) · [Fault Hammer](https://tsubunova-demo.h72067341.workers.dev/#play-fault-hammer) · [Echo Ring](https://tsubunova-demo.h72067341.workers.dev/#play-echo-ring) · [Night Rift](https://tsubunova-demo.h72067341.workers.dev/#play-night-rift)

<a id="parts"></a>

## Build from parts

To browse offline, extract `TsubuNova-Parts.zip` and open `index.html`. Choose a card to save an editable copy. Drag the JSON into the editor, or open an original directly from its folder. The ten skill projects are in `skills/`.

*Three parts become five editable layers. [Get the Moon Garden project](../examples/MoonGarden.tsubunova.json).*

1. Choose **Simple → Browse combinations → Moon Garden**. In Full, use **Parts → New effect → Combinations** to reach the same card.
2. Turn on **SE** and drag the preview to see the petals curl around the glowing center. For a quieter trail of sparks, choose **Stardust**, set **Start** to **0.8 s** and **Brightness** to **0.4×**.
3. Select **Apply**. The three parts become five editable layers. Pick the petals and change their colors. Switch to **Full → Timing & curves** to animate a value.
4. Press Space to pause. Drag to orbit and inspect the petals from the side or above. In the download, open **Check quality** to compare six moments from six angles.
5. **Save** downloads an editable `.tsubunova.json` file. Save a copy before switching projects. **Open** also accepts older `.flux.json` files.

**Try Lantern Jelly.** Open **Parts → New effect → Combinations** and search for `jelly-bell`. Select **Lantern Jelly**, lower **Blue Plankton** to **0.4×** brightness and drag the preview to look underneath. Select **Apply** to edit the bell, tentacles and plankton as separate layers. Search matches ingredient names in all four languages, even when the editor is in English.

You can mix categories. Each project has room for 24 layers and 8,192 particles. A single part can use several layers. The rhythm effects use editable timing curves with a fixed beat.

| I want to… | Try this |
| --- | --- |
| Create a spell or shield | Pick from 256 parts in 24 categories, or start with one of 88 combinations. In **Storm Engine**, delay the lightning so the crystal appears first. |
| Find and back up parts | Hover or focus a card for a silent preview. In **Parts → Folders & tags**, star and label parts, sort by use, then choose **Back up library**. [Restore](authoring.md#move-your-personal-library) up to 512 personal projects (64 KiB each) and their credits from a private JSON file up to 40 MiB. Keep the WAVs separately. |
| Reuse a group | In **Parts**, save a selection to **My parts** (up to 512 per browser). Reopen **Parts** to adjust or replace a group. Download JSON to keep a copy. |
| Share a collection with a team | In **My parts**, choose **Create pack** or open a `.tsubunova-pack.zip` to select parts. In [MCP](../mcp/README.md), `tsubunova_export_pack` takes 1–24 project IDs, a pack name, creator and license. Use the editor to include any original WAVs. |
| Add atmosphere to a scene | Layer rain and drifting petals, or try **Fault Line**. Orbit the rock as its cracks light up and it settles back into the dust. Rock and smoke previews now reuse a sorting buffer per view. Large scenes still depend on your GPU. |

<a id="beams"></a>

### Bend a beam, swing a blade or follow a target

1. In **Parts → New effect → Lasers & beams**, choose **Helix Beam** and select **Apply**. To add a beam to an existing effect, use **Add a laser or beam** in the Layers toolbar.
2. Change **Beam style**, **Thickness** and the two colors. In **Full → General**, set **Time to reach** to `0` for an instant laser or `0.2` for a visible extension. The beam holds until it fades.
3. Select **Set XYZ endpoints**. Try **To Y** at `80` cm and **Arc height** at `45` cm, then drag to orbit. Both Z values are relative to **Base height**. Identical endpoints hide the beam. Duplicate the layer for a second beam.

Open [Ion Gate](https://tsubunova-demo.h72067341.workers.dev/#beam) in the demo or in the downloaded editor. For game exports and MCP, use v4.7.0 or later. Call `SetTargetLocation` with the hit point from your game.

Use **Cast**, edit a trail, then check **Export** for `ChargeComplete()` and `Hit()`. Keep the projectile linked to the end of the seal. A miss only has a launch event.

Bend a beam in **Cubic Bézier path**. Set Start Y to 60 and End Y to −60, then orbit the view. Game targeting overrides a standalone beam with a straight line.

In **3D transform**, move or tilt a layer and scale its entire path. Linked gas follows its parent. Camera lens masks use the original view controls.

In Full mode, use **W** to move, **E** to rotate, **R** to scale or **P** to drag path controls. Drag a handle, or press Esc to cancel. The guides stay out of exports.

In **Cast**, set **Target offset** to 32 cm and **Target speed Y** to 60 cm/s. Turn on **Aim ahead of the target** to turn a miss into a hit. Export saves this trajectory and contact time. Your game still handles collisions.

Open [Moon Cut](https://tsubunova-demo.h72067341.workers.dev/#blade) and reverse the swing with a negative turn value. **Parts → Weapon trails** adds eight editable sweeps and eight combinations. Use v4.7.0 or later for game exports.

Use **Tracks → Game events** to loop a charge until the game calls `TriggerEvent("release")`. Preview each range before export. A range must last at least 0.05 s.

In the game, call `SetWeaponEndpoints(grip, tip)` each frame to follow a moving sword. Each instance keeps up to 96 samples.

Search **Parts** for `ion-gate` to see the exact match first. **Export** in the demo lists the desktop version needed for beams. In **MCP → Check MCP features**, paste the `code` returned by `tsubunova_capabilities`. Reconnect older servers after updating.

<a id="motion"></a>

## Animate layers and the camera

**Time a chain reaction** · Open [Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) and move the first trigger in **Graph**. Its flash and lightning follow the new timing. Use **Live Link** in the downloaded editor to preview color, motion and timing edits while a game scene plays.

**Time a projectile.** Choose **Cast** and fire an Ember shot, Frost lance or Storm bolt. Drag the view, adjust the target offset and jump straight to impact. Turn on **Use current effect on hit** to turn your own VFX into the landing effect. Apply to get editable layers or use `tsubunova_cast` from MCP. Leave five layers free and keep the shot within 30 seconds. The target sphere is a preview guide. [Try a cast](authoring.md#cast-a-projectile)

Want the petals to appear gradually? Select their layer, open **Timing & curves → Glow / density** and choose **Fade in & out**. Drag the two middle points to change how long the petals stay bright. This replaces the selected curve. Use **Undo** to go back.

**Try a camera move.** In Moon Garden, press **V** → **Load sample views** → **Play camera move**. Press **1**, **2** or **3** to pause at each shot. Already have saved views? Use **Open** with [MoonGarden.views.json](../examples/MoonGarden.views.json) to replace them. Views are shared across projects in this browser. [Render the move to MP4](authoring.md#save-and-replay-camera-views) with FFmpeg. Your game keeps its own camera.

**Time a part after applying it.** Press **T** and drag a bar, or use ← →. Shift moves a single layer. Drag the right edge to change its lifetime, or click a diamond to open curves. Check rows and enter a group name to move them together. **Solo** affects preview and sound only. Locks protect direct edits. Linked layers still follow parents when you move them manually.

| I want to… | Try this |
| --- | --- |
| Chain a flash and a spark | Open [Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) in **Graph**. Move Crown from 75% to 50% and watch Arc move too. Drag **＋** to connect layers. Each layer has at most one parent. [Graph guide](authoring.md#connect-layers-in-the-effect-graph) |
| Time the flash and impact | In **Full → Timing & curves**, Shift-click several keys to move or copy them. Shape the transition with [Bézier handles](authoring.md#edit-a-group-of-keys). In **Tracks** zoom to 8×, show the waveform and set IN and OUT to replay a section. Up to 32 markers are saved with a project. |
| Deflect a shower of sparks | Open [Ember Cascade](../examples/EmberCascade.tsubunova.json) and select **Cinders → Forces**. Set the sphere radius to 0, then undo. The floor and sphere affect particle centers on nine paths. They are independent of game scene geometry. |
| Bounce particles off a ramp or model | In **Ember Cascade → Cinders → Forces**, try **Ramp** or load a static OBJ or GLB. Rotate the amber guide. One fixed, two-sided surface per layer travels with the effect into all three engines. A project allows 4,096 collision triangles. |
| Revisit a shot after an edit | Pause and press **Shift + 1**. Change the glow, orbit, then press **1** to compare at the same angle, zoom and time. |
| Undo an edit | Change the style in **Mix**, then choose **Apply mix**. Undo and redo each save the project once. The last 70 steps stay available in this tab even if browser storage fills up. Save a file before closing it. |

![The same spark cascade from the front, above and behind](media/ember-cascade.png)

<a id="art"></a>

## Use images, meshes and shaders

Open a PNG, WebP or simple SVG, apply it, then choose **Animate texture**. Try two repeats and a small ripple. Motion uses the same 65 × 65 grid in the editor and games. Only image layers support it.

Open **Help → Open Aurora Weave** for an eight-second loop. Select **Silk → Edit shader → Nodes**. In the menu below the graph, choose `wave` and change its first input from `0.49` to `0.22` to soften the folds.

**Bring in a 3D model.** Drop an OBJ or static GLB onto the editor to add a 3D model. Try **Prism**, **Alloy** or **Lava** and drag to inspect the shape. To replace a rock, select it and choose **Load OBJ or GLB**. Geometry only, up to 4 MiB, 2,048 vertices and 3,072 triangles per model. The project still needs to fit in 64 KiB.

**Bring your own artwork.** Drop a still PNG, WebP or simple SVG on the editor. Wrap it around a shell or fold it into petals, try **Scan** and drag to orbit. Use **Alpha mask** for black icons. Each image becomes a 65 × 65 grid. Up to three fit within the project limit. [Image formats and limits](authoring.md#draw-with-your-own-image)

**Make a pulse without writing code.** Choose **Add a shader → Nodes → Load a pattern… → Pulse**. Select the `intensity` input set to `2.5`, change it to `4` and press **Apply to project**. Try **Export → Editable PNG** to send the project with a cover frame. Nodes work on shader layers and custom rock and smoke materials. Reopening arranges nodes automatically. Graph edits regenerate source formatting and remove comments.

**Light smoke.** Compare two lighting setups on the same plume. In **Parts → New effect**, search for `smoke-column` and apply it. Pause at 1.3 seconds, then switch between **Moonlit smoke** and **Amber smoke** under **Look → Lighting**. Try softer shadows to bring out wisps. Choose Low, Medium or High to see the controls. [Light smoke](authoring.md#light-smoke)

**Change the lighting.** In **Ember Cascade**, press **Pin A** and choose **Look → Backlight → Compare**. Lights affect rocks, debris and volumetric gas. In **Export → Flipbook**, try **Edge smoothing** at 2×2 and **Motion blur** at 2×. This samples each pixel eight times and takes longer. Both are optional.

### Try ten materials

![Ten materials on procedural shells and solid rocks](../web/materials.png)

Choose **Add a shader → Corona**. Orbit the effect to see highlights follow its silhouette. Try **Dissolve**, **Current**, **Lattice** and **Nebula** in the same panel. On opaque meshes these materials change the surface color and light.

Choose **Add a shader → Lava** or edit a rock shader. Rotate the preview and tune detail, cycles and highlights. The result stays editable as code and nodes. Use `tsubunova_material` from MCP. The top row shows shells and the bottom row shows opaque rocks. Glass and liquid are stylized shaders.

<a id="audio"></a>

## Mix sound and share video

**Mix your own sound.** Open **Mix** beside **SE**. Compare eight takes against the picture, isolate a layer and choose **Save WAV**. Try **Link WAV…** with a recording or a generated effect. After reloading, reopen your portable project or relink the same file to a JSON project. [Mix a sound](authoring.md#listen-while-editing)

**Sound for a shot.** Edit Thunder Lance, open **Mix → Generate SFX**, expand **Generate a set for this skill** and pick Guard. Adjust each prompt. One local run covers up to four unlocked, unlinked layers. **Preview with VFX** is temporary. **Use set in mix** changes the draft, then **Apply** saves it to the project. Copy a sound to Takes and explicitly save it to **Favorite sounds** to keep its WAV and settings here (24 sounds, 64 MiB). Clearing site data removes them.

**Check environment** reads installed versions, the selected model’s cache and available GPU memory when CUDA is present. It does not download or load a model. **Check model** tests a real load. Turn on **Keep one model in memory** for repeated takes. Each successful check or generation restarts the two-minute idle timer. To free memory now, choose **Unload model**. Using another local model replaces the first.

**Generate on your PC.** In the downloaded editor, open **Mix → Generate SFX… → Stable Audio 3 → Setup guide**. Follow the commands for your computer. Set up [Small SFX or Medium](authoring.md#set-up-stable-audio-3) once per model. Neither Python nor the model files are in the ZIP. Select **Check model** after restarting. Medium uses more memory.

**Compare two versions.** [Generate a sound](authoring.md#generate-a-sound) like a thunderclap with **Small SFX**. Choose **Reuse settings**, switch to **Medium** and run again. Listen with matched preview loudness, then save the WAV you like. Each take shows its model.

**Cloud option.** For [ElevenLabs SFX v3](authoring.md#use-elevenlabs-sfx-v3), open **Manage key**. Generation sends your description and sound controls to ElevenLabs and uses credits. Each take lasts 0.5–30 seconds. The built-in mixer still works without either service.

**Make a video.** Choose **Export → Video**, set **Orbit** or **Saved views**, then turn on **Include stereo sound effects** to hear your mix. Preview and save a landscape, square or vertical clip in the demo or download. Up to 30 seconds. MP4 and WebM depend on your browser. [Render a video](authoring.md#render-a-video)

| I want to… | Try this |
| --- | --- |
| Give a hit more weight | In **Mix → EQ & dynamics**, choose **Impact** or adjust bass, treble, compression and room send. **Flat** resets these controls. **Match preview loudness** in Generate SFX affects listening only. |
| Make a hit feel more powerful | Time a shockwave to the moment a shell breaks. Link the sparks to the end of the flash and use curves to fade them out. |
| Line up a WAV with a flash | Choose **Mix → Link WAV → Trim & sync**. Drag the white edges or use **Sync hit to layer** to bring the first attack to the layer cue. Edits keep the original WAV and need at least 10 ms. |
| Compare local SFX takes | In the downloaded **Mix → Generate SFX** panel, set **Takes per run** to 3 and generate locally. One model load covers up to four takes and 30 seconds total. Requires a configured local model. |
| Check the timing by ear | In **Parts**, enable **SE**, choose **Storm Engine** and adjust when the lightning strikes. Play it again to hear the change. |
| Manage sounds | In **Mix**, link a WAV and expand **Recordings**. Check which takes are still in use, save originals and free space. Each tab holds up to 24 WAVs or 64 MiB in total. Reloading clears them. |
| Save sound for a game | Choose **Mix → Save WAV** or use `tsubunova_export_sound` for a separate 48 kHz, 24-bit WAV. **Solo** isolates a layer. In the download, **Export → Game ZIP sound** adds 48 kHz, 16-bit mono or stereo WAVs and [timing data](authoring.md#add-sound-to-a-game-library). Game playback needs a separate player. |

<a id="quality"></a>

## Check quality and performance

**Check a dense effect.** Open **Parts → New effect → Combinations** and try **Sleet Squall**. Eligible sparks and trails use WebGL 2 instancing automatically. A scene with a solid mesh or smoke keeps its depth-aware draw order. In a video with smoke, check the renderer and grid size below the finished clip. [Rendering details](authoring.md#particle-and-smoke-quality)

| I want to… | Try this |
| --- | --- |
| Review fast motion | Turn on **Fast preview** while editing. Pause for full detail. In the download, open **Check quality → 6 times × 6 views** to [inspect short flashes](authoring.md#review-six-views-over-time). Try **Soft particles** near a surface and **Surface detail** for curved waves and shaders without textures. |
| Thin out distant particles | In **Look → Enable distance fade**, try **Full detail** and **Far detail** on Solar Vortex. Game cameras drive the fade in meters. Fixed meshes, smoke and small accents keep their shape. PNG sheets and movies keep full density. |
| Find expensive layers | In **Check quality → Performance**, inspect the overlap map. Choose **Mobile → Create lighter version** and compare the two sheets before applying. The 12 sampled views estimate draw work. Check frame times on your device. |
| Make a lighter version | In **Variations → 5 quality levels**, choose Low and turn on **Original on the left**. Move the divider, orbit and scrub before applying. The downloaded editor can also measure screen overlap and changed pixels. Locks and fixed meshes can keep costs high. |
| Compare alternatives | Open **Variations**, choose what to change and compare nine views at one time. **Vary this one** explores a favorite before you apply it. |
| Check how an effect looks in play | Pause at the moment of impact, orbit the effect and compare six views. Spot a pattern that disappears when seen from the side. |

[Repeat the 266-direction check](authoring.md#reproduce-the-full-camera-sweep) with this sample or your own project. The command writes one CSV with a row for each camera angle, time and projection.

<a id="export"></a>

## Export to a game

**Reuse an effect in your game.** Aim one effect at several targets. In a new engine export, call `SetTargetLocation` with a world point, `SetRadius(1.5f)` and `Play()`. Keep the five original Cast layers together for a moving shot. Your game handles collisions. [Unreal](../unreal/INSTALL.txt) · [Unity](../unity/INSTALL.txt) · [Godot](../godot/INSTALL.txt)

**Check game compatibility** · In the downloaded editor open **Export → Check game compatibility** and select your engine and Unity pipeline. Review the steps, then use the ZIP button in the same panel. A wrong update target, invalid sound range, missing recording or unconfirmed permission blocks that button. A patch or a silent mix can still be exported. The check works without an installed engine. It cannot verify a build, inspect your machine or predict frame rates. `tsubunova_plan_export` returns the package checklist under `compatibility`.

**Try a prefab or GDScript** · Export a skill. In Unity 6, import `Assets/TsubuNova`, choose **Tools → TsubuNova → Create Skill Pool Prefab** and drag the new prefab in front of the Main Camera. In Godot 4.8 .NET, build the project, open `SkillArena.tscn` and press F6. Hold Space and release. Choose 1, 2 or 3 for hit, guard or ground. The GDScript example uses the C# runtime. For sound, follow the ZIP’s `README.txt` to install 48 kHz PCM WAVs. Both pools start muted, take world positions in metres and return a shot ID. Keep the ID for `ResolveShot` so late collisions cannot affect a reused slot.

**Blueprint sample** · Export Thunder Lance and complete the plugin setup in the ZIP’s README. Add **TsubuNova Skill Pool** to the level and connect BeginPlay to **Play Example** with two visible world positions in centimetres. With game sound enabled at export, copy `Audio` to `Plugins/TsubuNova/Audio` before building and enable sound on the pool. **Begin Shot** returns a ticket. Call **Release Shot**, then **Resolve Shot** only after your game confirms contact. Zero means invalid or full. One pool supports up to eight active shots.

**Keep the same effect in your game.** In Playback and camera, set the game effect ID to `ice_hit`. Export once, then call `SelectEffect` with that ID in Unreal, Unity or Godot. After editing, select the previous `TsubuNova.manifest.json` in Export to [download only changed files](authoring.md#update-an-existing-game-export). Apply a patch to that exact export with the same engine and pipeline.

**Bring the effect into Unity.** Choose **Export → Unity 6** and select the pipeline your project uses. Download the ZIP and copy `Assets/TsubuNova` into your project. Each ZIP targets one pipeline. For background refraction in URP or HDRP, follow the extra step in its `README.txt`.

| I want to… | Try this |
| --- | --- |
| Estimate a game export | In **Export → Estimate game export work** or `tsubunova_plan_export`, review peak particles, meshes and raw smoke data before writing. The compressed size can differ. Repeating an export can [reuse unchanged assets](authoring.md#repeat-a-game-export) for five idle minutes (64 MiB per process). In a checkout, try `node scripts/export.mjs --plan --game-audio stereo` before writing a ZIP. |
| Preview changes inside a game | In the downloaded editor, choose **Export → Live Link** and select `TsubuNova.tnlive` in the game project. Enable the player in Play Mode. Adjust a color or scrub to hold a frame. Desktop Chrome or Edge is required. [Setup and limits](authoring.md#preview-changes-with-live-link) |
| Ship multiple quality levels | In the download choose **Export → Include 5 quality levels in game exports**. Select a variant such as `ice_hit-low` by ID in Unreal, Unity or Godot. One project per library and a combined [192 MiB smoke limit](authoring.md#compare-five-quality-levels). |

Export a shorter flipbook range to get `loop: false` in `Atlas.json`. Only the full timeline inherits the project’s loop setting. The embedded project keeps its original setting.

**Add the mix to a ZIP.** Sound starts off. Choose **Mono · 3D source** or **Stereo · mixed** and keep the WAVs within 64 MiB. Linked recordings need your permission to distribute the mix. MCP game ZIPs support bundled sounds only. In the [Godot demo](authoring.md#play-exported-sound-in-the-godot-demo) press **S** to listen. In a game, use the included `TsubuNova.audio.json` to sync playback. Include the same sound setting on updates to keep those files.

**Updating an Unreal project?** Rebuild the exported plugin, run `TsubuNova.InstallMaterial` and replace any manually assigned material with the new one. This fixes a 5.8 build error and blue rectangles in smoke. Existing assets stay in place.

Re-export to Unity or Godot for smoother petals and trails. In Godot, open Sakura Drift and orbit the camera to check the edges.

<a id="pixi3d"></a>

## Use in PixiJS 3D

Open **Export → Check game compatibility → PixiJS 3D** and try **Magma Fault**. The preview can play the effect. Your game handles input and skill branches. The ZIP contains no baked smoke frames, OBJ files or game WAVs. The checker ignores patch and quality tier settings for this target and keeps them for other targets.

For a batch, run the command below from the repository root. Remove `--plan` to write the ZIP. `shaderSlots` is the highest slot count for any one effect. `shaderPrograms` counts distinct surface programs across the ZIP, including palette variants. For up to 64 projects, the checker suggests input ranges if the batch exceeds 256 programs. Each project still has its usual shader and 64 KiB limits. When splitting a batch, move or rename `output/TsubuNova-Pixi3D.zip` before the next CLI run so each ZIP is kept.

```sh
node scripts/export.mjs --engine pixi3d --plan examples/AuroraWeave.tsubunova.json examples/AzureHelix.tsubunova.json
```

Export effects for your own PixiJS 3D (`pixi.js` 8.24+ and `@pixi/3d` 0.2.x) scene without changing the editor's preview canvas. Each export is a self-contained ZIP that unpacks cleanly into `index.html` (an English demo page), `TsubuNovaLibrary.json` (project data and precompiled GLSL/WGSL shaders) and a single `runtime/` folder holding the runtime scripts and WASM kernels, plus manifest, `README.txt` and `LICENSE.txt`. Root level has no other directories.

Export from the editor via **Export → PixiJS 3D** (the card ignores patch and game-audio settings), with `node scripts/export.mjs --engine pixi3d path/to/Effect.tsubunova.json`, via `POST /api/export` with `"engine":"pixi3d"`, or through MCP `tsubunova_export_pixi3d`. Full [setup notes](../pixi3d/INSTALL.txt) ship in the ZIP's `README.txt`.

Unzip the package and serve that folder with any static HTTP server (VS Code Live Server, `python3 -m http.server`, or a web host), then open `index.html` directly. It loads `./runtime/` and `./TsubuNovaLibrary.json` automatically. `pixi.js`, `@pixi/3d` (including its WebGL 2 / WebGPU chunks) and dat.GUI are bundled inside `runtime/vendor/` and pinned in the page's import map with SHA-384 digests, so the page runs completely offline without a CDN. The demo starts playing on a black background with an auto-framed camera and an editor-style ground grid (shown in native and offscreen quad modes). Its dat.GUI panel has a live **GPU backend** selector (**WebGPU** / **WebGL 2**, defaulting to WebGPU when an adapter is available and falling back to WebGL 2), render-mode and effect selectors (dat.GUI gets fixed option keys and effect names are set as plain text), loop/auto-orbit/ground-grid toggles, speed/timeline sliders and action buttons at the bottom, plus a live FPS readout in the bottom-left status area. In the editor, clicking **Export → PixiJS 3D** opens a live preview dialog (like Export Video) with editor-styled parameters, timeline, **Reset view**, **Open in new tab** (the standalone dat.GUI page above) and **Export ZIP**. The parameters and the timeline unlock once the preview has loaded, while **Export ZIP** works from the start. Drag the timeline during playback to resume on release. Drag while paused to stay on the chosen frame. Use **−1** and **+1** to pause and step by 1/60 s in either direction, regardless of speed. Compare render modes without changing the frame or camera. If you restart the local server while the editor page stays open, the dialog asks you to reload the page before it can show the preview again. That dialog's iframe is loaded from a separate isolated loopback address, not the editor's origin: the editor's CSP adds `frame-src` for exactly that preview origin (its `script-src` is unchanged), the preview's CSP `frame-ancestors` allows only the editor's origin and runs its inline scripts by hash without `'unsafe-inline'`, and the dialog and preview page talk only through `postMessage` with origin/source checks and whitelisted commands. The page takes these commands only when it is framed with `?embed=1` and the parent is trusted: a parent on `http://127.0.0.1` while the page itself is served from `http://127.0.0.1` (the editor's case), or an origin listed in `window.tsubunovaPixi3D.embedOrigins`. Any other framed page takes no commands and sends nothing. Optional query parameters: `?gpu=webgl` or `?gpu=webgpu` sets the initial backend, `?mode=offscreen` starts in transparent premultiplied quad mode, and `?library=` loads a JSON library from the same site only (host pages may allow other origins via `window.tsubunovaPixi3D.libraryOrigins`). URL parameters never select JavaScript modules. Libraries chosen with `?library=` are loaded with `untrustedLibrary: true`: every project must pass the editor's project validator, names and IDs come from the checked project, and precompiled shaders and sound links are ignored. Pass `untrustedLibrary: true` (or `window.tsubunovaPixi3D = { runtimeBaseUrl }` for a trusted external runtime) from host code as needed.

`onCue` follows playback order across loop boundaries. Each marker fires at most once per update. A restart from a cue cancels the previous run’s pending `onComplete`.

In an npm project (`pixi.js@^8.24.0`, `@pixi/3d@^0.2.1`), copy `runtime/` and the ZIP root `TsubuNovaLibrary.json` into static assets (for example `public/effects/runtime/` and `public/effects/TsubuNovaLibrary.json`) and call `loadTsubuNovaPixi3DNative(app, view, { libraryUrl: '/effects/TsubuNovaLibrary.json', wasmBaseUrl: '/effects/runtime/web/' })` inside your own `Application` and `View3D`, then `fx.spawn(fx.list()[0].id, { position: { x: 0, y: 0, z: 0 } })`. Relative URLs resolve against the page's absolute base URI. With no options, the loader finds `../TsubuNovaLibrary.json` and `./web/` WASM next to an unmodified runtime module. Native mode grows quad buffers on demand and reuses them, reporting hard-limit drops via `onQuadLimit` and `instance.droppedQuads`. It renders debris as 3D depth-writing meshes, particles as depth-tested 3D quads and smoke as GPU volume raymarching, emitting linear HDR color; add `BloomEffect` for glow.

Limits: complete data ZIPs only (`previous`, `changesOnly` and `allLevels` are rejected), no bundled game WAV audio (use `onCue` callbacks), and volume smoke depth-tests scene geometry at the box surface rather than per step inside smoke. `@pixi/3d` is an open beta, so pin its version.
<a id="share"></a>


## Save, share and use AI

**Send the original PNG as a file.** It contains your complete project, including hidden layers, names, shader code and one camera angle. Resizing or reposting can remove the project. API settings, reference media and local history stay on your computer.

**Replay an MCP shot** · Ask your client to call `tsubunova_impact` with `sample: thunder-lance`, `material: water`, `path: reflect` and `branch: guard`. Pass its revision ID and the same branch to `tsubunova_replay`. Open the revision from MCP, then load the returned `.tsubunova.replay.json` in Shot replay. This file stores up to 30 seconds of input only. Keep the project separately.

**Render a movie from chat** · Set `TSUBUNOVA_MCP_FFMPEG` to the absolute path of a trusted FFmpeg executable with libx264 and AAC in the MCP launcher. Reconnect and ask for a vertical MP4 of the replay with sound. `tsubunova_export_movie` renders on the CPU. It defaults to silent 360p at 24 fps. Limit each attempt to 30 seconds, 128 MiB and 10 minutes of processing. The editor can still export movies without FFmpeg.

**Local sound from MCP** · After setting up the model, give the MCP server its own `TSUBUNOVA_SFX_PYTHON` and `TSUBUNOVA_MCP_STABLE_AUDIO=1`. Reconnect. Ask for one to four takes with `tsubunova_generate_sfx` or a skill set with `tsubunova_sound_kit`. A kit needs a skill without linked recordings. Open the returned `.tsubunova` file to hear the new sounds, or pass the new ID and `generated: true` to the WAV or movie tool. Movies also need `sound: true`. For game packages, confirm permission and export in the editor.

- **Codex or Claude via [MCP](../mcp/README.md)** — Your client’s model can create, preview, compare and export projects through the local server. TsubuNova needs no provider API key for this workflow. Use **MCP** in the editor to share a revision with the client on the same computer.

Direct generation sends the prompt and selected inputs to the provider. AI review also sends rendered frames and can incur additional charges. You can edit, run local checks and export offline without a key.

**Web demo** · Drag to orbit [Aurora Weave](https://tsubunova-demo.h72067341.workers.dev/#weave), or open [Astral Bloom](https://tsubunova-demo.h72067341.workers.dev/#shader) and change the petals. Press **Space** to pause the effect. Click the preview to stop the camera, then drag to frame your shot. Choose **Save** for JSON or **Export → Editable PNG**. Both files reopen in the downloaded editor.

The demo renders on your device. Autosaves stay in this browser, so save a file before switching devices. You can copy instructions to an external chat. To export for Unreal Engine, Unity or Godot, open your JSON or editable PNG in the downloaded editor and choose **Export**. The downloaded editor also supports flipbooks, quality checks, direct AI connections and MCP.

Set **AI edit** to a layer or group. The full project is sent for context. Partial edits and edits with locks must preserve layer names, order, global settings and timing outside the target. **Compare** follows the current project's framing and clock, holding A at its end. Press **J** to keep up to 32 named versions in this browser at this address. Download JSON for durable backups.

| I want to… | Try this |
| --- | --- |
| Share a scene with its camera | **Export → Portable project** saves a .tsubunova file with the project, editable preview and optional camera marks. Open or drop the file to resume. To include linked WAVs, confirm that you can share the original files and their metadata. |
| Share a project as a picture | Choose **Export → Editable PNG**, pick a frame and save it. Try **Open** with the original [Astral Bloom PNG](../examples/AstralBloom.tsubunova.png). You can rotate the effect, replay it and change its colors. |
| Ask AI for a variation | Describe the change in your own words. Use Codex or Claude via MCP to preview and compare versions, then finish the details yourself. |

[Start the editor](../README.md) · [MCP](../mcp/README.md)
