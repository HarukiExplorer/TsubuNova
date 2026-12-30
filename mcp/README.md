# TsubuNova MCP server

[Back to TsubuNova](../README.md) · [Authoring guide](../docs/authoring.md) · [Desktop configuration](claude_desktop_config.example.json)

The model in your MCP client designs the effect and calls TsubuNova's local tools. The server renders images, checks projects, stores revisions and builds exports. It runs over standard input and output without a browser, a game engine or a separate generation API key. Your client controls its own model, permissions, data handling and costs. The editor's provider settings do not affect MCP.

## Connect a client

Keep the entire project together. Node.js 22.15 or later runs the included `mcp/server.mjs` and `mcp/sdk.mjs`. Start with the project root as your working directory. Choose the command for your client.

### Windows portable download

From the extracted Windows folder, resolve the bundled executable and entry point in PowerShell. Run the first two lines, then choose one of the two client commands. The browser launcher is separate from the stdio server.

```powershell
$node = (Resolve-Path -LiteralPath '.\runtime\node.exe').Path
$entry = (Resolve-Path -LiteralPath '.\app\mcp\server.mjs').Path

# Codex
codex mcp add tsubunova -- $node $entry

# Claude Code
claude mcp add --transport stdio --scope user tsubunova -- $node $entry
```

For Claude Desktop, use the same absolute paths for `command` and the single item in `args`. The default shared workspace in this download is `app\output\mcp`.

### Codex from the Node ZIP or source checkout

```powershell
$node = (Get-Command node.exe).Source
$entry = (Resolve-Path -LiteralPath '.\mcp\server.mjs').Path
codex mcp add tsubunova -- $node $entry
codex mcp get tsubunova
```

### Claude Code from the Node ZIP or source checkout

```powershell
$node = (Get-Command node.exe).Source
$entry = (Resolve-Path -LiteralPath '.\mcp\server.mjs').Path
claude mcp add --transport stdio --scope user tsubunova -- $node $entry
claude mcp get tsubunova
```

### macOS and Linux shells

```sh
# Codex
codex mcp add tsubunova -- "$(command -v node)" "$PWD/mcp/server.mjs"

# Claude Code
claude mcp add --transport stdio --scope user tsubunova -- "$(command -v node)" "$PWD/mcp/server.mjs"
```

### Claude Desktop and other stdio clients

Merge the `tsubunova` entry from the [example configuration](claude_desktop_config.example.json) into your existing `mcpServers` object. Replace the placeholder with the absolute path to `mcp/server.mjs`. On Windows, forward slashes work in JSON paths. If the desktop app cannot find Node, use its absolute executable path for `command`.

Restart the client or open a new conversation to refresh its tool list. If you moved the project, update the registered path. Older configurations pointing at this same file can still launch the server. The tool prefix is now `tsubunova_`. Keep only one registration for the same checkout.

## Check which server is running

Call `tsubunova_capabilities` with `{}`. Copy **code** into **MCP → Check MCP features** in the editor to compare the JSON format, catalog size and recent features. The code contains no project paths, keys or settings. Source builds can share a version number while offering different tools. If the tool is missing, point your client to the current `mcp/server.mjs` and restart the server.

## Try a first edit

> Use TsubuNova to make a variation of Spirit Bloom called Glass Garden. Turn the fountain icy blue, add a few gold fireflies, and show the effect at 0.5, 1 and 1.5 seconds. Compare it with the original before exporting a Unity ZIP.

Use **MCP → Share current project** in the editor to make the current project available to the client. Copy its `fx-…` ID into the conversation. In the opposite direction, open **MCP → Refresh list** to load a revision the client created. Editor autosaves stay in the browser until you share them.

Keep the list open and enable **Refresh the first page** to check the local server for new saves about every 3.5 seconds. The editor only requests list metadata. It pauses while you compare, focus a row, visit another page or hide the tab. Closing the window turns it off.

Select **Review** next to a saved ID. Scrub and turn both previews together. The change list compares layers by position, so moving a layer can flag more than one row. **Apply saved version** replaces the entire project in one undoable edit and respects locked layers. **Back to list** leaves both versions intact. **Open** still loads a project directly. No selection sends an instruction back to the MCP client.

A direct `tsubunova_edit` request for the variation can use the following arguments.

```json
{
  "id": "spirit-bloom",
  "settings": { "name": "Glass Garden" },
  "changes": [
    { "index": 0, "color": "#c1f5ff", "endColor": "#3984ff" },
    { "index": 1, "color": "#fff1b4", "endColor": "#ee9c40", "count": 95 }
  ]
}
```

Layer indices are zero-based and refer to the source revision. Use the returned ID for follow-up calls. Times are seconds, distances are centimeters, angles are degrees, and Z is up. The two MCP resources are `tsubunova://studio/guide` and `tsubunova://studio/schema`.

## Animate an imported image

On a shader layer with a drawing, send `tsubunova_edit` the saved project ID and a change like this one. Use the layer's zero-based index. The new revision reuses the same pixel grid.

```json
{"id":"my-rune","changes":[{"index":0,"flow":{"tiles":2,"u":1,"v":-2,"ripple":0.25,"mirror":true}}]}
```

Use 1–4 repeats, −4 to 4 whole cycles per lifetime on each axis, ripple from 0 to 1 and a Boolean mirror flag. A mirrored cycle is a round trip. The editor's **Stop texture flow** removes the movement.

## Stamp a surface at a point in time

Use `tsubunova_edit` with `contact` on its own. For example, `{"id":"my-shot","contact":{"index":2,"time":0.8,"style":"ripple"}}` returns a new project with one silent shader layer. Choose `seal`, `cracks`, `ripple` or `heat`. The zero-based index determines the emitter or beam whose position is sampled. The mark stays fixed. Leave at least 0.1 seconds before the end of the clip.

For a charge visible from any angle, use `motion: "gather"` on a particle layer with `radius` 80, `height` 80, `spread` 0.9 and `trail` 0.2. The 3D spiral completes once per lifetime. Query `tsubunova_capabilities` for `gather` before passing the project to another editor.

## Try a playable skill

Call `tsubunova_list` with `{}` and choose a key from `skills`. Call `tsubunova_skill` with `{"sample":"thunder-lance"}` to save a complete, editable project. The ten sample keys are stable across languages. Reconnect the client after an upgrade.

Use the returned revision in `tsubunova_get`. For example, replace the placeholder ID below with the actual saved ID.

```json
{"id":"fx-0123456789abcdef0000","sequence":["charge","release","guard"],"held":0.55}
```

Read `trace` in order. The last cue contains the range to sample with `tsubunova_preview`. Hold time is in seconds and defaults to the full charge for this skill. Each release locks in the light, size and audio multipliers for that shot. A sequence can contain up to 12 signals and uses one holding time. The preview never judges collisions.

Send the complete `project.skill` under `settings.skill` to `tsubunova_edit`. For a water spell that splashes on a shield, set `routes.guard` to `ground`. Try the two versions side by side. Keep the marker and route names in sync. Only the charge can loop. Set `settings.skill` to `null` to remove the bindings in a new revision and keep all markers and layers.

## Start from an impact replay

`tsubunova_list` includes ten `showcases` alongside the original `skills`. Each has a sample key, branch, material, path and residue. Call `tsubunova_showcase` to save a playable copy and the matching camera input.

```json
{"sample":"frost-mirror"}
```

Pass both `id` and `replayId` to `tsubunova_replay` to see the ice bolt reflect. Use the same pair with `tsubunova_export_movie` for an MP4. To generate local effects for this example, pass its `id` and `"branch":"guard"` to `tsubunova_sound_kit`, then use the **new** ID with the original replay ID and enable `sound` and `generated` in the movie tool. Movie and sound generation each need their own launcher setting.

The project holds editable layers. The file at `replay.path` holds input only. To reproduce the shot in the editor, open the project, enter Playtest and choose **Shot replay → Open replay**.

## Replay a shot from MCP

Start with a water reflection on guard. Call `tsubunova_impact` with the following arguments.

```json
{"sample":"thunder-lance","branch":"guard","material":"water","path":"reflect","residue":"melt","normal":[-1,0,0.6]}
```

Choose `metal`, `soil` or `water`. Paths are `none`, `chain`, `reflect` and `split`. Residues are `none`, `smoke`, `fire` and `melt`. The normal points out from the surface. Distance is 40–180 cm and heading is −180 to 180 degrees. A factory sample replaces that contact. A saved `id` appends to a copy. When the 24-layer limit is reached, only the factory copy can omit silent Hit decorations and only with explicit `allowTrim: true`.

Use the returned revision ID with `tsubunova_replay`. Match the branch you just edited.

```json
{"id":"fx-0123456789abcdef0000","branch":"guard","hold":0.73,"aim":[170,32,-10],"camera":{"shake":0.3,"flash":0.25,"freeze":0.06},"time":1.21}
```

- Omit `cut` for contact. Use zero to cancel charge, or a positive number of seconds after release to interrupt before contact. The aim is an XYZ target in cm for a Cast. Optional yaw and pitch are degrees. Shake and flash range from 0 to 1, freeze from 0 to 0.12 seconds.
- The result includes a PNG, the chosen timeline and a local input file. Open that revision from **MCP**, open **Playtest → Shot replay**, then load the `.tsubunova.replay.json` file. Keep both files. The replay contains input, camera and timing only.
- To compare versions, pass the same `replayId` and a different skill `id`. Alternatively pass the editor’s parsed JSON as `record`, including its original radian keyframes. Never pass a filename. Use either saved input or new shot settings. Preview `time` is in playback seconds at `rate` 1, 0.5 or 0.25. The complete playback must fit 30 seconds. Changing preview time, size or speed leaves the input intact.


## Export an MP4

The browser uses its own codecs. To enable the separate CPU renderer for MCP, install a trusted FFmpeg build with libx264 and AAC. Set `TSUBUNOVA_MCP_FFMPEG` to the absolute executable path in the MCP client's server environment, for example `C:/Tools/ffmpeg/bin/ffmpeg.exe` or `/usr/bin/ffmpeg`. Restart the server. FFmpeg is optional and is not included in the downloads. Setting `FFMPEG_PATH` for the CLI does not enable this tool.

Check `tsubunova_capabilities`. A true `local.movie` means the configured file exists. A missing codec or execute permission can still prevent export. Select a project or preset. For a specific skill performance, also pass a `replayId` returned by `tsubunova_replay`.

```json
{"id":"fx-0123456789abcdef0000","replayId":"shot-0123456789abcdef0000","ratio":"vertical","size":720,"fps":30,"orbit":45,"sound":true}
```

- Choose `wide`, `vertical` or `square`. The short edge can be 360, 720 or 1080 pixels. Frame rates are 24, 30 and 60. Defaults are wide, 360, 24 and silent. Optional `orbit` adds a turn in degrees. `quality: "fine"` samples twice per frame and supersamples at 360 or 720.
- Optional `start` and `end` use playback seconds, with a minimum range of 0.05 seconds. A replay supports `rate` 1, 0.5 or 0.25. At most 30 seconds of playback, 128 MiB, ten minutes of CPU rendering and one job per server. Set a suitable tool timeout in the client. Cancel to stop an unfinished render.
- Audio uses the bundled stereo mix and only the selected replay cues. Pass `generated: true` with `sound: true` for MCP sound kits. Mix other recordings in the editor. The result includes a local MP4 path, SHA-256, dimensions, frame count and exact duration. No upload or output path argument. Omit the environment setting to disable movie export.

## Generate sound effects locally

MCP sound generation is **off by default**. Use the [downloaded editor's setup guide](../README.md) to prepare Stable Audio 3 Small SFX or Medium and cache the model on this computer. Review the license for the model you select. The server reads the launcher's process environment. It does not use the editor's `.env` or saved API keys.

Add an environment block to your MCP client's TsubuNova server entry. Replace the example path with the absolute path of your trusted Python interpreter. On macOS and Linux, point to the environment's `bin/python`. If the model cache is in a custom location, set `HF_HUB_CACHE` there too. Do not add tokens to the client configuration.

```json
{
  "env": {
    "TSUBUNOVA_SFX_PYTHON": "C:/Audio/.venv/Scripts/python.exe",
    "TSUBUNOVA_MCP_STABLE_AUDIO": "1"
  }
}
```

Restart the client and check `tsubunova_capabilities`. The `local.stableAudio` flag confirms opt-in and an interpreter file. Check the model in the editor first. Generation runs offline, with one model per request, up to four WAVs and 30 seconds in total. The server releases the worker after each batch. Allow five minutes for a cold start and generation. Remove the opt-in setting and restart to turn it off.

Ask `tsubunova_generate_sfx` for two takes of the same sound.

```json
{"model":"small-sfx","prompt":"Sharp ice crack, brittle fragments skittering to a stop. No music or voices.","count":2,"seconds":1.8,"seed":42}
```

Each take is a 24-bit PCM WAV. Choose `small-sfx` (default) or `medium`. Use 0.5 to 30 seconds per take. Seeds advance from the supplied value, wrapping to zero after 2147483647. Keep the prompt and seed to repeat a request. Outputs can vary by hardware and model.

For a playable project with no linked WAVs, call `tsubunova_sound_kit` with its ID.

```json
{"id":"fx-0123456789abcdef0000","branch":"guard","model":"medium","seed":579,"prompts":{"contact":"A lightning bolt deflected by a water shield. Sharp crack, then a wide splash."}}
```

- The tool selects editable layers for charge, release, the chosen contact and the tail. Missing stages are skipped. Provide any of `charge`, `release`, `contact` and `tail` in `prompts` to customize them. The automatic prompts come from built-in sound descriptions. No project files go to the model.
- The original remains intact. Open **`bundle.path`** in the editor to load the new project and its linked sounds together. The revision JSON alone contains fingerprints. Keep the separate WAVs in the MCP export folder for subsequent mixes.
- With the new ID, pass `generated: true` to `tsubunova_export_sound`, or both `generated: true` and `sound: true` to `tsubunova_export_movie`. Only matching LocalSFX WAVs in this workspace are read. For an engine ZIP with these sounds, open the bundle in the editor and confirm the rights to include them.

## Build a projectile and attach an impact

Call `tsubunova_cast` with `{"element":"frost","impactId":"frost-nova","charge":0.5,"distance":300,"speed":400,"radius":40,"arc":0}`. The new id contains a five-layer cast and a copy of the source impact. Preview it at `shot.launch` and just after `shot.end` (1.15 s in this example). The source stays unchanged.

Saved Cast revisions report `castStatus`. A `hit` enables both events. A `launch` has no active impact. For `outside`, extend the clip. For `disconnected`, restore the seal and the projectile paths and end links. Keep one launch and one flight role per clip. Duplicated art should omit `castRole`.

Choose `flame`, `frost` or `storm`. Distance, arc, radius and lateral offset are centimeters. Speed measures forward motion in cm/s along X. Omit `impactId` for the built-in impact, or try `{"lateral":80}` for a miss without impact layers. Using an impact id requires an unlocked source and a hit. The exported clip has the resolved trajectory and linked delays. The preview sphere is not a runtime collider.

Compare `{"lateral":32,"drift":60}` with `{"lateral":32,"drift":60,"lead":true}`. The first misses and the second aims at the predicted center. `drift` is signed Y speed after launch, from −60 to 60 cm/s. Both settings default to off. `shot.target` gives the final center relative to the projectile's endpoint, `shot.side` the signed Y distance traveled when nonzero, and `shot.end` the first touch or end of flight in seconds.

## Compare nine variations

Call `tsubunova_variations` to generate a 3 × 3 PNG without creating revisions. For example, change only the colors on the first layer of a preset.

```json
{"id":"solar-vortex","indices":[0],"seed":17,"amount":0.8,"change":["palette"],"time":0.7,"yaw":26,"pitch":15}
```

Choose a slot from 0 (upper left) to 8 (lower right). Send the same project ID and generation settings to `tsubunova_apply_variation` with a slot. Omit the preview camera and time.

```json
{"id":"solar-vortex","indices":[0],"seed":17,"amount":0.8,"change":["palette"],"slot":1}
```

Omit `indices` for all unlocked layers. Defaults use the project seed, strength 0.85 (range 0.05 to 1) and all of `palette`, `motion`, `light` and `timing`. Locked indices are rejected. Timing keeps continuous loop periods. If `changed` is false, use another slot or change the options. A successful application returns a local revision and angle check. Use that revision as the next starting point to explore further.

## Extract a branch or selection

Use `tsubunova_get` to see the graph, then call `tsubunova_extract_part` with a project `id` and exactly one of `root` (a layer and all its descendants) or `indices` (any unique set of layers). In Pulse Relay, `{"id":"…","root":1,"name":"Storm"}` returns the same project as `{"id":"…","indices":[1,4],"name":"Storm"}`. The returned `start` is 0.75 seconds on the original timeline, and Arc starts 0.18 seconds into the new project.

Use the new revision ID in `tsubunova_compose` as a `sourceId` or, for an unlocked copy, in `tsubunova_cast` as an `impactId`. The starting point includes leading sound cues. Internal links are remapped in source order. Omitted parents leave resolved timing and movement, without a live obstacle. External audio is referenced by ID only. The tool writes to the local MCP workspace, independently of the browser shelf.

## Reuse an edited layer group

Give each new part a group name by passing `"grouped":true` to `tsubunova_compose`. Use `tsubunova_get` to find a member's zero-based layer index. To replace a group, pass that index as `replaceIndex` alongside `baseId`. The following call replaces the group containing layer 2 with the group containing layer 0 of a different revision. Substitute IDs from your own workspace.

```json
{
  "baseId": "fx-01234567890123456789",
  "replaceIndex": 2,
  "parts": [{ "sourceId": "fx-12345678901234567890", "sourceIndex": 0, "hue": 80, "speed": 1.2 }]
}
```

Omit `sourceIndex` to copy a whole project. Use either a library `id` or a `sourceId` for each item. Copies use the destination's focus, seed, framing and look. Target groups must be unlocked, with all timing links internal. A copied group must include any parents it needs. A replacement starts at the first selected layer and preserves the order of other layers. Changing layer order can change particle placement. Multi-layer sources become one group by default on copy or replacement. Existing revisions are immutable. Browser-only parts must first be opened as projects and shared with MCP.

## Create a laser or beam

After updating the source, restart the MCP server. Call `tsubunova_list_parts` with `{"group":"beams"}` to find eight editable parts. Pass `{"parts":[{"id":"ion-gate"}]}` to `tsubunova_compose` for a layered example. To aim a single beam, send this to `tsubunova_create`.

```json
{
  "name": "Arcing helix",
  "duration": 2,
  "layers": [{
    "name": "Ray", "motion": "beam", "shape": "star",
    "size": 5.5, "turns": 3, "trail": 0.2, "spread": 0.9,
    "color": "#084fff", "endColor": "#29ffff",
    "travel": {"x": -100, "y": 0, "z": -25, "toX": 100, "toY": 40, "toZ": 15, "lift": 35}
  }]
}
```

Use `spark` for a laser, `star` for a helix, `mist` for plasma or `shard` for pulses. Each beam takes one layer and has a count of one. Both endpoints are in centimeters relative to the layer offset. Omit `travel` for a centered beam and use `radius` for the full horizontal span and `height` for the rise. Set `trail` to zero for an instant shot. Use `tsubunova_preview_multiview` with the returned ID to check it from six directions. Game exports can track a [world target](../docs/authoring.md#lasers-and-beams).

In `travel`, add the optional numbers `outX`, `outY`, `outZ`, `inX`, `inY` and `inZ` in centimetres (−1000 to 1000). These are offsets of the two cubic Bézier control points from the default arc. Try `"outY":60,"inY":-60` on a horizontal beam. Omitted values are zero. The same controls work on emitter paths.

Use `pose` on a layer for a local 3D transform. For example, `{"x":40,"y":0,"z":12,"rx":0,"ry":15,"rz":45,"scale":1.25}` moves the result in centimetres, rotates it in degrees and scales around the layer base. Supply all seven numbers. Omit the object for identity. A follower inherits the parent pose. Lens masks cannot use a pose.

## Combine local parts

Call `tsubunova_list_parts` with `{}` or a category such as `{"group":"magic"}`. Each row gives the stable part ID, maximum scale, layer count and particle cost. Pass an ordered list to `tsubunova_compose`.

Use `query` to narrow the results before composing. The search accepts up to 120 characters and matches all words across IDs, names, categories, motions and recipe ingredients in the four editor languages. For example, `{"group":"recipes","query":"クラゲの傘 plankton"}` finds **Lantern Jelly**. Try `{"group":"ocean"}` to browse its 15 underwater parts. Other new groups are `healing`, `status`, `travel`, `tech`, `festival`, `alchemy` and `rhythm`.

Use `{"group":"recipes"}` for the 88 combinations. Send `{"parts":[{"id":"storm-engine","scale":0.85}]}` to transform the entire effect. For separate control, copy the entry’s `recipe` array into `parts` and change individual values.

```json
{
  "name": "Moon Garden",
  "parts": [
    {"id": "silk-bloom"},
    {"id": "violet-rings"},
    {"id": "stardust", "intensity": 0.6}
  ]
}
```

Set `baseId` to append to a preset or revision. Without it, the parts form a separate project. The result includes a new immutable revision ID and the same six-direction check as `tsubunova_create`. Use that ID for preview, edits and export. Both tools run locally and need no provider key.

## Compare five quality levels

Call `tsubunova_detail_levels` with `{"id":"solar-vortex"}` to get a read-only sheet. Its rows run from Cinematic (original) to Low. Columns are front, right, back, left, top and bottom. Optional `time` pins the six angles. Inspect `rows` for particles, reserved quads, peak screen coverage, uncompressed smoke bytes and the visibly changed fraction across six moments and six angles. An empty comparison can return null. Locked layers and fixed meshes can leave costs above the soft targets in `over`.

Save one candidate with `tsubunova_apply_detail` and `{"id":"solar-vortex","level":"low"}`. You can reuse the result in other tools. Keep the original ID when comparing different levels so the reductions do not compound.

## Preview distance detail

Set `settings.lod` to `{"start":8,"end":28}` in `tsubunova_edit`. Send `distance: 28` to `tsubunova_preview` and compare with `distance: 0` using the same time and framing. All distances use meters. Use `settings.lod: null` to remove it. Dense particle layers lose up to three quarters of the particles over the authored distance. The near view is the default. The exported game camera controls the fade.

## Light a scene

Read the current `look` with `tsubunova_get` and copy it into `settings.look` for `tsubunova_edit`. Add `"rig":{"azimuth":109,"elevation":26,"fill":0.18,"key":1.75,"rim":2.14}` to backlight rocks, debris and volumetric gas. Add `point` (gain), `x`, `y`, `z`, `reach` (local cm) and `pulse` (Hz) for a local light. Rim lighting applies to meshes only. Clear overrides with `"rig":null`.

## Inspect depth

To bend rain around an obstacle, patch a rain layer with `"physics":{"sphere":40,"z":92,"ground":true,"drag":0.1,"bounce":0.4}`. Use cm and seconds. Wind is acceleration, positive `pull` attracts, negative repels, `spin` circulates around Z, `gust` adds turbulence. The sphere shares the field center. Each edit replaces that physics object. Send `null` to clear it. Supported paths are vortex, orbit, burst, fountain, rain, drift, nova, arc and surge. See [Ember Cascade](../examples/EmberCascade.tsubunova.json).

Read `graph.nodes` and `graph.edges` in the result of `tsubunova_get`. The nodes follow the layer order, including muted and locked layers. Edges include the trigger, the relative delay and the fraction for a cue. Times refer to the start and end of the first lifetime in seconds. Send `{"id":"solar-vortex","link":{"parent":0,"child":1,"event":"cue","cueAt":0.75,"delay":0.05}}` to `tsubunova_edit` to trigger layer 1 at 75% of layer 0 plus 50 ms. Read the returned graph to see the resulting timing. Use a separate call with the new revision ID and `"link":{"parent":-1,"child":1}` to keep the resolved time and motion while unlinking. Each operation checks cycles and locked dependents. A layer accepts one incoming link and can drive multiple children.

To move a group, read its indices from `tsubunova_get`, then send `tsubunova_edit` with `{"id":"…","shift":{"indices":[0,1],"seconds":0.2}}` on its own. A linked child inherits the move once. Local delays clamp together at 0 and 30 seconds. Use `changes` to set a shared `group` name or `locked: true`. A locked layer must first be unlocked with `{"index":0,"locked":false}` in a separate revision. Locking also rejects edits to parents that would change a locked layer’s resolved timing or motion. Global settings still apply.

`tsubunova_create` and `tsubunova_edit` return a local `viewCheck` alongside the revision ID. Inspect `warnings` for angles where the main effect may disappear. `retention` is the ratio of the weakest to the strongest contrast energy across six directions. If the local rendering budget is exceeded, `viewCheck.error` accompanies the saved revision. These checks use no AI provider.

For a full contact sheet, call `tsubunova_analyze_quality` with `{"id":"…","detailed":true}`. The six rows use event-aware sample times. Columns are front, right, back, left, top and bottom. Inspect `rows` for per-time retention, `frames` for the camera, relative contrast and flags, and `lowest` for the weakest nonempty sample. Each tile is 256 × 144 pixels. A relative value of 1 is the strongest view at that time. Empty samples can have a null ratio. With `directional:true`, intentionally flat or camera-facing effects skip angle warnings while retaining clipping and highlight checks. Omit `time` for the detailed pass. Request the quick check separately for performance estimates.

The first check is at the strongest sampled instant. In clips with flat surfaces or ground marks, up to two other stages are checked when there is less 3D support. The first angle warning takes priority. `viewCheck.time` identifies the selected instant, `checkedTimes` lists the instants tested, and `planes` lists the active flat shader and shockwave layer indices at a warning. If the planes are unintentional, pass the indices and `surface: "shell"` or `"petals"` to `tsubunova_edit`. Compare the revisions at the same `time` using `tsubunova_analyze_quality`.

Use `surface: "shell"` (default) or `surface: "petals"` on a shader or shockwave. Adjust `depth` between 0.1 and 1.5. A shader can read signed depth as `z`. Reserve `surface: "plane"` for intentionally flat layers. For a rotating in-game camera, export an Unreal, Unity or Godot runtime. A flipbook records one angle.

To check another instant, call `tsubunova_preview_multiview` with the returned `id` and `time` in seconds. Omitting `angles` yields front, right, back, left, top and bottom. Omitting `time` chooses the strongest sampled moment. To see a detected problem, supply `viewCheck.time`. For oblique views supply, for example, `"angles": [{"yaw": 45, "pitch": 30}, {"yaw": -135, "pitch": -30}]`.

## Update a game library

For an editable collection, call `tsubunova_export_pack` with the creator's actual terms. For example, a creator sharing a private review build might use the following arguments.

```json
{"ids":["solar-vortex","spirit-bloom"],"title":"Review set","author":"Example Studio","license":"For internal review only","credits":"Example Studio FX team"}
```

Use the returned path to open **Parts → My parts → Import pack**. Names and credits are stored as plain text in the ZIP. The server accepts no recording paths from a client. If `unlinkedRecordings` is greater than zero, link the original WAVs in the editor. Use the editor's **Create pack** to include those originals with permission. See [Share a part pack](../docs/authoring.md#share-a-part-pack).

To check a batch before writing, call `tsubunova_plan_export` with `{"engine":"godot","ids":["solar-vortex"],"allLevels":true}`. For an update pass the matching manifest ID as well. Clip order follows the manifest. The geometry fields are per-clip estimates. Volume sizes describe raw data before compression. Only the completed bake can establish whether it fits the shared 192 MiB compressed limit. Cache matches are a snapshot and can expire. Use the target's export tool to write the ZIP.

In the returned `compatibility` object, inspect `target`, the number of clips with skill definitions (`skills`) and the `depth`, `lens` and `volume` flags. Each row in `checks` has a stable `code`, a `level` (setup, attention or info) and a message. These steps describe this package. They cannot verify the local engine installation or device performance.

For PixiJS 3D, pass `{"engine":"pixi3d","ids":["solar-vortex","frost-nova"]}`. Pass those same IDs to `tsubunova_export_pixi3d` to write the ZIP. Use saved revision IDs for skill and impact samples. `compatibility.playableSkills` is zero because the host game handles input and branching. Meshes and volumes run live, so baked assets and cache hits are zero. `shaderSlots` is the largest table needed by one effect. Split the batch if `shaderPrograms` would exceed the library limit of 256 distinct surface programs. Each batch accepts up to 64 projects.

For optional game sound, pass `"gameAudio":{"mode":"spatial","nearMeters":1,"farMeters":30}` or `"gameAudio":{"mode":"stereo"}` to a game export or plan. The spatial distances are optional and describe linear attenuation in metres. The near distance must be at least 0.1 and below the far distance, which may be up to 1000. ZIPs include mono or stereo WAVs (48 kHz, 16-bit, 64 MiB total), source credits and `TsubuNova.audio.json` with sample offsets. Use the optional skill pool for automatic cue selection or connect standalone effects manually. The five levels share one original mix. Omit this field for visual files only, which retires audio on updates. MCP game exports use bundled sounds only. See [game sound](../docs/authoring.md#add-sound-to-a-game-library).

To export the five quality levels of one project in a single game library, pass `allLevels: true` to `tsubunova_export_ue`, `tsubunova_export_unity` or `tsubunova_export_godot`.

```json
{"ids":["solar-vortex"],"allLevels":true}
```

Pick `solar-vortex-low` or any returned game ID before playback. Each effect row has `level` and the same `sourceId` instead of a separate revision ID. The original remains unchanged. Repeat `allLevels: true` with the five-level `previousManifestId` to update this export. One input only, 64 KiB per resulting project and 192 MiB of baked smoke across all levels. To create a separately editable workspace revision, use `tsubunova_apply_detail`.

Set `settings.effectId` in `tsubunova_edit` to pin a game key such as `ice_hit`. This ID stays constant across revisions. The immutable project ID changes after edits. The three engine export tools return `effects` with both IDs and each game index, a local `manifestId`, and lists of changed and retired files.

Use the following arguments with the same export tool after making an edit. Substitute IDs from your previous response and the new revisions.

```json
{"ids":["fx-00000000000000000000","solar-vortex"],"previousManifestId":"export-00000000000000000000","changesOnly":true}
```

Pass all original game IDs once, in any order, and use the same engine and pipeline. New effects go at the end. Omit `changesOnly` to keep the old indices in a complete ZIP. Patches apply only to the matching export. Inspect the retired list before removing unused generated files. Keep the latest manifest ID for the next update. A token resolves only in the same MCP workspace.

## Tool reference

| Tool | Inputs and result |
| --- | --- |
| `tsubunova_capabilities` | Show the running build version, feature code and catalog counts without opening a project. |
| `tsubunova_list_parts` | Use `group: "blades"` for weapon trails or find `moon-cut` in recipes. Lists 256 offline parts and 88 combinations. Filter by `group`, `query` or both. |
| `tsubunova_extract_part` | [Copies a graph branch or layer selection](#extract-a-branch-or-selection) as a reusable revision. |
| `tsubunova_compose` | Combines `parts` with optional `name` and `baseId`. Each item takes `id` and optional `start` in seconds, `lift` in cm, `scale`, `intensity`, `hue` (−180° to 180°) and `speed` (0.5× to 2×). Can also [reuse a group](#reuse-an-edited-layer-group) with `sourceId` or `replaceIndex`. |
| `tsubunova_list` | Lists presets and shared revisions. Use `offset` and `limit` to page. |
| `tsubunova_get` | Returns the full project and layer order for an `id`. |
| `tsubunova_create` | Takes a `name` and either `preset` or `layers`. A new layer needs a name and motion, plus shader code for a shader layer. |
| `tsubunova_edit` | Applies `settings`, `changes`, `remove` or `addLayers` to an `id`. Each changed or removed index may appear once. |
| `tsubunova_validate` | Checks a complete `project` without saving and reports counts and timing warnings. |
| `tsubunova_preview` | Renders an inline PNG for `id` at `time`. Optional `yaw`, `pitch`, `zoom` and `size` control framing. |
| `tsubunova_render_sequence` | Shows up to 12 `times` in a contact sheet. |
| `tsubunova_preview_multiview` | Shows one `time` from up to six `angles`, each with `yaw` and `pitch`. |
| `tsubunova_analyze_quality` | Renders six times and six principal angles. Optional `time` pins the angles to one instant. Use `detailed:true` instead for 36 views and per-frame flags. Returns the sheet, statistics and warnings. `performance` includes a 32×18 overdraw heatmap, per-layer peak screen coverage, reserved quads and raw gas cache bytes. These are estimates, independent of hardware timings. |
| `tsubunova_material` | Use `{"material":"lava","mode":"rock"}` for a new study or `{"id":"fx-…","index":0,"material":"ice","keepColors":true}` to restyle an unlocked shader or rock. Other choices include metal, glass, liquid, corona, dissolve, current, lattice and nebula. On procedural surfaces, corona and nebula use the new `facing` input. On solid meshes they use light. Optional controls are `detail` (0.5–3), `cycles` (0–4 whole cycles) and `power` (0.1–3). Image layers are excluded. |
| `tsubunova_impact` | Adds a material, propagation and aftermath to one skill outcome. |
| `tsubunova_replay` | Saves an input-only replay, returns timing and renders a PNG at one moment. |
| `tsubunova_showcase` | Saves a playable impact example and the matching input. Returns `id` and `replayId`. |
| `tsubunova_skill` | Saves a playable skill from the ten samples listed by `tsubunova_list`. |
| `tsubunova_cast` | Creates a charge, projectile and optional impact with first contact time and an angle check. |
| `tsubunova_variations` | Compares nine local alternatives in a 3 × 3 PNG. Keeps the source and workspace unchanged. |
| `tsubunova_apply_variation` | Saves a chosen slot as an editable revision with a six-axis check. |
| `tsubunova_compare` | Shows `before` and `after` in two rows at matching relative times. Accepts up to four `times` from the first project. |
| `tsubunova_detail_levels` | Compare `cinematic`, `ultra`, `high`, `medium` and `low` with optional `time`. |
| `tsubunova_apply_detail` | Save a level by name and return its immutable ID and estimated costs. |
| `tsubunova_optimize` | Tunes framing, brightness and timing. For a lighter variation without timing or framing edits, set `profile` to `mobile`, `balanced` or `desktop`. Optional `maxParticles` sets a hard budget including disabled layers. Profiles keep locked and hidden layers. Compare the result with the original. |
| `tsubunova_generate_sfx` | Generates one to four local WAV takes with a cached Stable Audio 3 model. |
| `tsubunova_sound_kit` | Generates local skill sounds and links them to a copy in a portable bundle. |
| `tsubunova_export_movie` | Renders a local MP4 with optional stereo audio through a configured FFmpeg. |
| `tsubunova_export_sound` | Saves one 48 kHz, 24-bit PCM WAV. Pass an `id`, optional `style` (`natural`, `cinematic`, `game`), `take` (0–7), `yaw` in degrees and `layout` (`stereo`, `5.1`, `7.1.4`). These overrides do not change the project. Uses bundled recordings by default. For sound kits made by MCP, pass `generated: true` to mix the linked local WAVs. For other recordings, link the WAVs in the editor and save the mix there. |
| `tsubunova_export_pack` | Creates an editable part pack from 1–24 distinct preset or revision IDs and explicit credits. No original WAVs or browser labels. |
| `tsubunova_export_card` | Saves one editable 1280 × 720 PNG for `id`. Set `time` in seconds, `yaw` and `pitch` in degrees, `zoom` and `ortho`. The file includes hidden layers and shader source. Send the original file for editing, or use `tsubunova_preview` for an image without the project. |
| `tsubunova_export_flipbook` | Bakes one `id` to a transparent PNG atlas. Set `frames` to 16, 36 or 64 and `tile` to 128, 256 or 512. Optional `start` and `end` select a range. Set `scale: 2` for 2×2 antialiasing, `samples: 2` or `4` for motion blur. `shutter` is a fraction of a frame (0–1, default 0.5). Up to 16 samples per pixel. Use `trim: true` for a shared centered crop. Read `atlas.tile` for the output width and `atlas.trim.inset` for the removed margin. |
| `tsubunova_plan_export` | Check `ids` and `engine` (`unreal`, `unity`, `godot`, `pixi3d`) before writing. Accepts the same optional `allLevels`, `previousManifestId`, `changesOnly` and Unity `pipeline` for game engines; for `pixi3d` pass only `ids` and `engine`. Returns an engine setup checklist, per-clip IDs, geometry, cache matches, shader slots and raw volume costs. |
| `tsubunova_clear_export_cache` | Call with `{}` to release generated export buffers in this MCP server. Returns `cleared` and `bytesFreed`. Saved projects, archives and the editor cache stay intact. |
| `tsubunova_export_ue` | Packs 1–64 unique `ids` into one Unreal Engine C++ plugin ZIP, in Effect Index order. |
| `tsubunova_export_godot` | Exports 1–64 unique `ids` in order as a [Godot 4.8 .NET project](../godot/INSTALL.txt) with C# code, reusable scene, spatial shader and orbit preview. |
| `tsubunova_export_unity` | Packs 1–64 unique `ids` into one Unity 6 ZIP in the same order. Choose `pipeline` from `builtin` (default), `urp` or `hdrp`. Import it in a project with the matching pipeline. |
| `tsubunova_export_pixi3d` | Packs 1–64 unique `ids` in order into a self-contained [PixiJS 3D ZIP](../pixi3d/INSTALL.txt) containing `index.html`, `TsubuNovaLibrary.json` and a single `runtime/` folder with the runtime scripts and WASM kernels (plus manifest, `README.txt` and `LICENSE.txt`). Serve the unzipped folder over HTTP and open `index.html` directly. Pass only `ids`. |

Preset IDs are `solar-vortex`, `frost-nova`, `sakura-drift`, `void-gate`, `ember-fall` and `spirit-bloom`. Tool arguments use IDs, never input file paths. For a single preview, sizes 256, 384, 512 and 768 are square. Sizes 720 and 1080 select 16:9 output. Local CPU rendering can differ slightly from the WebGL preview.

## Storage

Revisions are keyed by a content hash. Editing keeps the original, and saving identical data returns the same ID. Projects go to `output/mcp/projects/`. Exports go to `output/mcp/exports/` and return a path, byte count and SHA-256 digest. Set `TSUBUNOVA_MCP_DIR` to an absolute directory in both processes to share another location. Restart each process after changing its environment.

The stdio server sends only JSON-RPC to standard output. See [Contributing](../CONTRIBUTING.md) for the client smoke test and SDK rebuild.

### Game events

Use `tsubunova_edit` with the project ID and `settings.markers`. Include existing entries to keep them. A marker without a cue remains an editor note.

```json
{"settings":{"markers":[{"name":"Charge","time":0.1,"cue":{"id":"charge","end":0.5,"loop":true}}]}}
```

The range must be inside the project and at least 0.05 seconds long. Use unique lowercase IDs with the same syntax as effect IDs. Export and call `TriggerEvent("charge")` on the engine player. Use `Play()` to return to full playback.
