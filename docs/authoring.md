# Authoring in TsubuNova

[Start the editor](../README.md) · [MCP tools](../mcp/README.md) · [Development](../CONTRIBUTING.md)

For shorter task guides, choose [English](guide.md), [日本語](guide.ja.md), [简体中文](guide.zh-CN.md) or [한국어](guide.ko.md).

## Save a branch or selection

1. Open Pulse Relay, choose **Graph**, select **Crown** and press **Save part**. Crown and its child Arc are selected. For a custom range, mark the layers in **Tracks** and choose **Save part** there.
2. Rename the copy or adjust the checkboxes. Each row shows the new start in seconds and any selected parent. **Save & preview** adds a copy to **My parts** and stages it as a new effect. The source stays unchanged until you apply a composition. Try **SE**, rotate the preview, then cancel or choose **Append** to combine the part with the current effect.
3. To use it in another project, open **Parts → My parts**, add the part and apply. In **Graph**, connect its independent starts to any new parent. A charge, flight and landing sequence can also use the entire extracted effect as its hit in **Cast**.

Timing starts at the first selected visual or earlier assigned sound. Relative delays, internal cues, curves, layer sound settings and locks travel with the copy. A parent outside the selection is removed from the copy, preserving the child's current timing and inherited path. A follower cannot continue colliding with an omitted rock. Include the rock to retain that relationship. Recomposition uses the destination's seed, look and mix. Automatic sounds may change with surrounding layers. WAV references require the original recordings. The shelf accepts 512 parts per browser origin, each subject to the 64 KiB project limit and 30-second timeline.

## Recover a draft

Select the save indicator beside **Projects**. **Saved locally** means the browser has accepted the latest edit on this origin. Expand **Recent edits** to restore or compare one of the last eight edits across projects when space permits. Saving a named snapshot keeps a separate copy outside this rotating history. Clearing site data removes both. Download a file before switching devices.

If you see **Tab conflict**, autosave has stopped updating the shared project. Save a named copy, then choose **Load latest & resume** to take the other tab's version. If the shared copy was deleted, this starts autosaving your current version. A tab can recover its own edits on reload while session storage is available. If storage is full or disabled, use **Save** to download JSON. Local drafts, snapshots and JSON keep only the WAV references. For original recordings use **Export → Portable project** and opt in to include audio.

In **Tracks**, lock Arc in Pulse Relay, then move its parent Crown. Edits that would move locked descendants, including inherited motion and sound timing, are rejected in Tracks, Graph, the inspector and MCP. Unlock the affected layer to continue.

## Listen while editing

Start a preview and select **SE** beside the playback controls. In **Frost Nova**, press Home to replay the crack as the ice appears. In **Parts**, try **Storm Engine**. Change the lightning start time and replay the combination to hear the difference.

The editor starts muted on every page load. The timeline, Parts and Cast share a setting. The first click loads the [local recordings](../web/SOUND-CREDITS.md) and starts playback at the playhead. Select **SE** again to mute. Pause or scrub to stop the sound. Playback speed also changes pitch. Hiding the tab stops the sound until you return.

The editor combines 42 short field recordings and edits into 24 sound types. Each sound can layer an attack, a body and a detail. Simultaneous automatic cues can share a sound. In **Cast**, compare **Ember shot**, **Frost lance** and **Storm bolt** from the first spark through the impact. The listener faces the current camera direction at the start of each pass, so orbiting during playback will not restart a sound.

### Move a project with its sound

1. Set the camera and time you want to see on opening. Choose **Export → Portable project** in either editor.
2. If any layer links a WAV, confirm you can share the original recordings, including their embedded metadata. The project includes every referenced WAV once, even for muted or hidden layers. Relink missing files before saving. The three browser camera marks are shared across projects and only included if you select them.
3. Choose **Save .tsubunova**. On another device, choose **Open** or drop the file into TsubuNova. Review the counts and choose **Open portable project**. Restoring browser camera marks needs a separate check. It replaces the three slots and can be undone from Views.
4. Reopen the file after reloading the browser. Linked audio remains in memory for this tab. Use **Mix → Recordings** to free space first if existing audio and the incoming files exceed 24 recordings or 64 MiB in total.

The file is an uncompressed ZIP with a fixed layout. It contains a manifest, a regular project JSON file, a fresh editable PNG preview, the linked WAVs and optional camera marks. The editor verifies the layout, checksums, project, camera and audio fingerprints before switching projects. It never extracts files to disk. Repacked or compressed archives are unsupported. Keep the original download. The editor adds no local paths, API settings, generation prompts, undo history or unused audio takes. Check recordings for private metadata before sharing.

**Save** and editable PNGs continue to store just references to linked WAVs. Use the JSON member with the CLI or MCP and import game audio separately. Portable projects are editor files.

### Bring a recording

Choose **Mix → Layer → Link WAV…** to use a field recording, an original sample or the output of a sound generator you have permission to use. TsubuNova reads the WAV locally and never calls a sound service. Use **Loop during layer** for rain, a burner or a sustained electric arc. A single strike starts at the cue and can ring past a brief flash, until the project ends. The attack, body and detail sliders control the bundled sounds. Linked recordings keep their own pitch and gain across styles. The room and loudness controls affect the whole mix.

- Use an uncompressed mono or stereo WAV at 8–96 kHz. Supported formats include 8-, 16-, 24- and 32-bit integer PCM and 32-bit float. Each recording can span 0.01–30 seconds and take up to 24 MiB. A tab holds up to 24 distinct source WAVs totalling 64 MiB. A separate 32 MiB playback cache keeps recently used 48 kHz audio. Older clips are decoded again when needed.
- Expand **Recordings** to see capacity, duration and which files are used by the current A/B mix or another version in memory. **Save original WAV** downloads a byte-for-byte copy, including any metadata. **Forget** is manual and can require relinking after an undo. A saved project outside the current session may still reference a file shown as unused.
- Project JSON and editable PNGs store the SHA-256 fingerprint and playback settings. They contain no source audio, local filename or path. Recipients need the same WAV to reproduce the mix. Use **Save WAV** to share the rendered audio. Only share sounds you may redistribute.
- After a reload, choose the affected layer and **Relink WAV…**. To replace a missing file with a different one, choose **Auto** first. **Forget** removes the selected audio from this tab and leaves the source file intact. A locked layer can reconnect the identical recording.
- MCP can mix bundled sounds and its own [local sound kits](../mcp/README.md#generate-sound-effects-locally) into WAVs and movies. For other recordings or a game ZIP with linked sounds, open the bundle or link the WAVs in the editor and export there.

### Trim a WAV and place its attack

Use **Mix → Layer → Link WAV…**. Pick **Trim & sync** under the sound controls. Drag the white handles or type start and end times in seconds. You can choose different regions of one recording on different layers. **Use full clip** restores the range. The minimum selection is 10 ms.

The gold line marks the first sample louder than 3.5% of the peak on either channel, with a small minimum threshold. **Trim silence** leaves a short lead-in and a 40 ms tail. **Sync hit to layer** places the detected attack near the layer cue, leaving up to 1.5 ms to fade in and resetting Offset to zero. A quiet lead-in or a noisy recording may need a manual adjustment.

Listen with **Solo** and **Jump to cue**. Pitch changes the playback speed of the selected range. A negative offset before time zero skips that much playback, and **Loop during layer** repeats only the selected region. **Apply mix** saves these settings. The original recording and its fingerprint stay the same. The preview, WAV and movie use the same range.

### Generate a sound

**Check environment** runs an offline diagnostic on demand. It lists Python, PyTorch and Stable Audio 3 versions, device type, CUDA memory if available and whether the selected model’s config and weights appear in the Hugging Face cache. This does not prove the tokenizer, all files or free memory are sufficient. **Check model** verifies a real load. No path, key or traceback is returned.

**Keep one model in memory** is off by default. With it on, a successful check or generation leaves that model in the local server for up to two idle minutes, even if the panel closes. Other tabs on the same server share this one slot. Another model job replaces it. Cancelling an active local job or closing the server also releases it. Use **Unload model** to free it sooner.

In the downloaded editor, open **Mix**, select an unlocked, visible layer and choose **Generate SFX…**. The built-in sound library and **Link WAV…** work without a generator. The public demo does not run sound models. For offline Stable Audio 3 in MCP, [enable local generation separately](../mcp/README.md#generate-sound-effects-locally).

1. Pick **Ice fracture** from the examples. Try a short crack for the leading edge or edit the description to emphasize small pieces skidding away. Each of the 24 editable English examples describes a sound. The editor uses the layer's sound type to suggest one.
2. Set **Length** to 1.5 seconds (range 0.5–30). For a cloud take, follow [Use ElevenLabs SFX v3](#use-elevenlabs-sfx-v3). For a local take, leave **Seed** blank for a random seed, or set a number from 0 to 2147483647. Click **Generate locally**. One job runs at a time and stops after five minutes. **Cancel** interrupts it.
3. Select a take and press **Play**. **Reuse settings** restores the generator, model, description, duration and seed. To compare local models, reuse a Small SFX take, switch to Medium and generate again. The take list and saved original WAV filenames identify the model. Keep up to four candidates in this tab. Removing a take keeps sounds already linked in the mixer.
4. **Save original WAV** keeps the source for relinking. **Use on layer** places your choice in mix B. Press **Play** to hear it. Check it against the picture, adjust timing, gain, pitch and pan, then choose **Apply mix**. Only that last step changes the project. **Save WAV** in the mixer exports the processed mix and has a different fingerprint.

For local generation, **Takes per run** can use the free slots in the four-take list. For example, choose 3, set the length to 1.5 s and enter seed 19. The worker loads the model once and renders seeds 19, 20 and 21 in sequence. The seed after 2147483647 is 0. Use **Reuse settings** to repeat a single choice. The model exits after the job, freeing its memory.

The total duration of one local run cannot exceed 30 seconds. A four-take request allows up to 7.5 seconds per take. The five-minute timeout applies to the whole run. Cancelling or receiving an incomplete response discards the pending group and leaves earlier takes alone. Cloud generation continues to produce one take per request.

**Short local takes.** For requests shorter than three seconds, the local bridge generates three seconds of source audio to avoid unstable short decodes, finds the attack, then cuts to the requested frame count. It fades the edges, applies one gain to both channels with at most 8× make-up and leaves peak headroom. A non-finite, silent or heavily overloaded decode is rejected. Try a different seed or description. The 30-second limit applies to the combined output. A seed can give different results than earlier versions. This processing does not apply to cloud calls or imported recordings.

**Preview with VFX** plays a temporary mix through the corresponding skill route, or from just before the layer on an ordinary timeline. It leaves the mix and linked audio alone. A missing recording in the rest of the mix must be relinked first.

**Generate a set for this skill** is a local Stable Audio option on a bound skill. Select Hit, Guard or Ground. Edit the English directions for the charge, release, contact and tail. The editor selects up to four distinct enabled layers, skipping locked or linked layers. A short region or a shared event can have fewer stages. Each stage gets 0.5–6 seconds with consecutive seeds. The five-minute timeout covers the entire set. Use **Preview with VFX**, then **Use set in mix** to link the whole set to the draft and compare it with the original. **Apply** commits the draft. Changing an event description or contact, generating another set or closing the panel discards the staged set. Copy individual sounds to Takes first to save a WAV or favorite.

**Favorite sounds** stores only the selected WAV and its prompt, generator and settings in this browser profile, under this editor address. The limit is 24 items and 64 MiB, separate from linked recordings. Anyone using that profile can see them. Use **Add to Takes** after a reload, then preview, reuse or link explicitly. Deleting a favorite leaves any copies already linked in this tab alone. A different port or browser has its own list. Clearing site data removes the list. Keep backups.

By default the editor keeps generated takes in memory. Reloading the page clears those temporary takes. Save the source first and follow [Bring a recording](#bring-a-recording) to relink it. Project files contain the same playback settings and fingerprint as other linked WAVs. Audio must be imported into your game separately.

<a id="set-up-stable-audio-3-small-sfx"></a>

#### Set up Stable Audio 3

In **Mix → Generate SFX… → Stable Audio 3**, choose **Small SFX** (the default) or **Medium**. Open **Setup guide** for commands tailored to your model and platform. The editor displays commands for you to review and run in a terminal. It never installs software or downloads models.

1. Review the terms and obtain access to [Small SFX](https://huggingface.co/stabilityai/stable-audio-3-small-sfx) or [Medium](https://huggingface.co/stabilityai/stable-audio-3-medium) on Hugging Face. Each needs separate access and a download. Medium needs more memory. Allow several GB of free space and check the [upstream hardware requirements](https://github.com/Stability-AI/stable-audio-3#installation).
2. Use a trusted environment outside the editor folder. Install [Git](https://git-scm.com/downloads) and [uv](https://docs.astral.sh/uv/getting-started/installation/). The first setup requires internet access. The Python packages, model and text encoder are separate downloads with their own terms.
3. Sign in with the account that has access. Enter a read token only at the Hugging Face CLI prompt. Keep tokens out of the editor, project, commands and `.env`.

For example, on Windows, open PowerShell in a new directory. This example uses the default PyTorch build. For a compatible NVIDIA GPU, choose **Windows · PowerShell · CUDA 12.6** in the editor for the tested GPU install commands. Other GPU builds may need different dependencies. If you already have a working environment, keep it and skip installation.

```powershell
uv venv --python 3.13 .venv
uv pip install --python .venv\Scripts\python.exe "stable-audio-3 @ git+https://github.com/Stability-AI/stable-audio-3.git@4007b6f2987bcb760626c2b4ae3e3541753984e9"
.\.venv\Scripts\hf.exe auth login
```

Run **only the line for the model you want** in the same folder. For a second model, obtain access and run its line in the same environment.

```powershell
.\.venv\Scripts\python.exe -I -c "import sys; from stable_audio_3 import StableAudioModel; StableAudioModel.from_pretrained('small-sfx'); print(sys.executable)"
.\.venv\Scripts\python.exe -I -c "import sys; from stable_audio_3 import StableAudioModel; StableAudioModel.from_pretrained('medium'); print(sys.executable)"
```

On macOS or Linux use `.venv/bin/python` and `.venv/bin/hf`. These commands cache the chosen model and print the interpreter path. The in-editor commands print the complete setting instead. Create or edit `.env` beside `server.mjs` (`app/.env` in the Windows ZIP, `.env` in the Node ZIP). Replace only the line below with your actual path. Save as plain text without a `.txt` suffix.

```dotenv
TSUBUNOVA_SFX_PYTHON="C:\Audio\Stable\.venv\Scripts\python.exe"
```

Save your project, stop the editor server and start it again. Use the same OS account and model cache as the download. Select the model and choose **Check model**. This loads the model without generating audio. Opening the panel checks configuration only.

- **Check model is disabled.** Check the `.env` location, the absolute interpreter path and the server restart. When upgrading, copy the setting to the new installation. Keep your existing Python environment.
- **Cannot load offline.** Check access for this model, complete the download including its text encoder and verify that the server sees the same cache. If you used a custom `HF_HUB_CACHE`, set it to the same directory for the editor. Free GPU memory or try Small SFX.
- **Generation stops.** Check the installed PyTorch build against your hardware, try a shorter take or link an existing WAV. By default, model checks and generation start a fresh Python process. Each run has five minutes, including model loading.

The bridge requests offline mode, omits API credentials from its environment and accepts only `small-sfx` and `medium`. For Medium it adds `TrackType: SFX,` unless a track type is already present, and attenuates peaks over 0.98 with one gain for both channels. Both models return a mono or stereo 24-bit PCM WAV.

#### Use ElevenLabs SFX v3

In **Mix → Generate SFX…**, switch **Generator** to **ElevenLabs SFX v3 · 48 kHz**. This option needs internet access and your own ElevenLabs account. It works independently of the visual AI settings and requires no Python installation.

1. Follow [ElevenLabs API authentication](https://elevenlabs.io/docs/api-reference/authentication) to create a separate key. Limit access to sound generation and set a small credit limit. Check [plan terms](https://elevenlabs.io/pricing) and usage rights before sharing commercial work.
2. Open **Manage key**. Paste the key and choose **Use for session**. On Windows, **Save and use** encrypts it for the current account. Read the storage status above the key field. Saving makes no provider request. The first generation tests access and can incur charges. To switch back to an environment key, choose **Remove key**. This also removes any saved audio key for this Windows account.
3. Set the length and **Prompt influence**. Try 0.30 for variety and 0.65 for a closer match. Click **Generate with ElevenLabs** once. The local editor sends your description, length, influence and the fixed `eleven_text_to_sound_v3` model ID to the [sound generation endpoint](https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert) using the audio key. The project, layer names, images, linked recordings and camera stay local.
4. Compare the take with a local one and save the source WAV for relinking. **Reuse settings** restores the description and controls. It never starts a new request. This model has no seed control here. Two calls can sound different.

The editor requests a one-shot 48 kHz WAV, checks the audio and removes non-audio metadata. It sends no automatic retries. Cancelling or reaching the two-minute cloud timeout may still use credits. Check your provider dashboard before trying again. A session key lasts until the local server stops. You can also set `ELEVENLABS_API_KEY` in a private `.env` and restart. The editor never modifies that file. If you use an extracted Windows download, `server.mjs` and `.env` belong in its `app` folder.

### Shape the sound of one layer

In **Mix**, choose a layer and expand **EQ & dynamics**. **Impact** pushes the low end forward, **Bright** helps fine detail cut through, and **Distant** softens the highs and raises the room send. **Flat** removes the processing. Compare **A · Original** with **B · Edit** before applying. You can hear and export these settings with the built-in recordings or a linked WAV.

- Bass and treble use shelves centered on 150 Hz and 4.5 kHz, each adjustable by up to 12 dB.
- Compression acts on each voice before spatial placement. A 1:1 ratio disables it. Higher ratios reduce peaks above −18 dBFS using a 4 ms attack, a 90 ms release and a common gain for stereo channels.
- Room send multiplies the mix's Room control. Set it to zero to keep one layer dry. Increasing it has no effect if the main Room control is zero.

**Match preview loudness** in the sound generator uses the original take's approximate stereo loudness and aims for −23 LUFS during comparison. The gain increase is capped at 4× with a sample peak ceiling of 0.8. A very quiet or short take may remain quieter. Matching leaves downloads, layer gain and your final mix alone.

### Save a sound effect

1. Open **Mix** beside **SE**. Press **Play** to hear a stereo loop. The two waveform lanes show left and right. Drag along them to seek. The amber marker shows the selected layer's cue.
2. Pick **Natural**, **Cinematic** or **Game** and one of eight takes. Compare **A · Original** and **B · Edit** at the same instant. Editing a control returns to B. **Match loudness** is on by default. Turn it off when adjusting levels across projects.
3. Change the attack, body, detail or room. Choose a layer, then pick an explicit sound or mute it. Set gain in dB, pitch in semitones, offset in seconds and stereo pan. Hidden layers are silent. Locked layers must be unlocked in Tracks before editing. **Solo** isolates a layer, including automatic sounds that normally share a cue.
4. Choose the channel count and **Save WAV**. This exports the mix you are listening to, including A/B and Solo. **Apply mix** commits B to your project in one undo step. Solo and channel count are temporary. Closing the mixer discards uncommitted settings. Playback in the main editor keeps its own mute state.

Use [MCP](../mcp/README.md) to call `tsubunova_export_sound` with `{"id":"frost-nova","style":"cinematic","take":0,"layout":"stereo"}`. Try the same id with `natural` or `game`. The export runs locally on the bundled sounds. The WAV is 48 kHz, 24-bit PCM and lasts exactly one project pass at normal speed. Import it separately in the game editor. The video game packages and PNGs do not play it automatically.

Choose stereo for headphones. For multichannel playback select `5.1` or `7.1.4` with matching speakers. The channel order is front left, front right, center, LFE, back left and back right, followed in 7.1.4 by side left, side right, top front left, top front right, top back left and top back right. These files use WAVEFORMATEXTENSIBLE with fixed channels and contain no Dolby Atmos metadata. Loudness matching aims for about −21 LUFS with a peak ceiling. It is an aid for comparisons and does not certify a delivery format.

## Build from parts

Open **Parts**. Choose **Add to project** to keep the current layers, or **New effect** to start a separate composition. Changes stay in the preview until **Apply**. Search for a motion, name or category in any of the four interface languages. Hover a card or focus it with the keyboard for a short, silent preview. Only one card animates at a time, at up to 12 fps. Use the card's play control on touch devices or with reduced motion. Move away to stop an automatic preview or press a manual preview's button again.

Star any built-in or personal part. In **Folders & tags**, select the pencil on a card, type a folder and up to eight comma-separated tags, then save. Each label can have up to 24 characters. Pick a folder and a tag to narrow the gallery, or search for a label alongside a translated name or motion. Favorites, folders and tags are local to this browser and are omitted from downloaded JSON. Close and reopen Parts to load a change saved in another tab.

1. Add **Silk Bloom** and **Violet Rings**. Select the rings in the list, set **Height** to −20 cm and **Start** to 0.2 s.
2. Add **Stardust**. Reduce **Brightness** to 0.6× to keep the filaments visible. Drag the preview and scrub the timeline. Use the arrows to reorder groups or × to remove a group.
3. Choose **Apply**. Each part expands into regular layers. **Undo** restores the entire previous project in one step. Edit colors, timing links or shaders in the inspector. Save the resulting JSON to reuse or share it.

The library contains 256 parts in 24 categories and 88 combinations. Select **Combinations** in the category menu, then choose **Storm Engine** to load four parts. Move the lightning start time or adjust the size of the central crystal before applying. Each component keeps its own controls. The same part can appear more than once. **Scale** respects the motion's travel limits. **Start** delays the roots of an event chain, preserving child timings. Adding a one-shot can extend the project duration. The normal project limits still apply, including a maximum of 24 layers and 8,192 particles. See the [MCP workflow](../mcp/README.md#combine-local-parts) for local scripting.

### Playtest before export

Open **Playtest 10 skills** in Simple or Full, or link directly to a sample with `#play-thunder-lance`. Pick a shot and hold the pointer over the stage to charge and aim. Release to fire. You can also hold Space over the stage, move the pointer, then release Space. Keys **1**, **2** and **3** select a hit, guard or ground contact before launch. **Esc** interrupts charging or flight. **Demo shot** charges fully and fires once. **SE** is optional. Right-drag to orbit, turn on the orbit tool for touch, or focus the stage and use the arrow keys. Scroll to zoom.

**Impacts** adds ten new examples to the ten base skills. Open [Frost Mirror](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) or [Arc Furnace](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace). **Play replay** loads the aim and moving camera, replacing your last shot. Save it first if you want to keep it. Use **Impact** to change the response or adjust shake and hit stop. **Edit this skill** keeps the layers. In the Parts ZIP, open a project in `impacts/`, then load the matching `.tsubunova.replay.json` under **Shot replay → Open replay**. The two files are separate.

**Event routes** maps each input to a named timeline interval. Try changing Guard to `ground` and fire at the shield again. Turn down **Size** to see how the full-power controls affect even a short tap. The range chooses one contact at the end of the flight for rehearsal. The game decides what actually happened at runtime.

**Edit this skill** replaces the current project with editable layers, sound settings and routes. **Current project** uses a detached copy of your project, including any existing bindings. A project needs at least one looping event for charge and one single-play event for the other inputs. Add more under **Tracks → Game events** to give each input a distinct response. To use the effect without skill controls, select **Tracks → Game events → Remove skill bindings**. All saved markers and layers stay in place. Undo restores the bindings. A complete Cast allows movable targets. Other effects play in place. For each sample, the panel remembers draft edits until it closes. Close without applying to discard all drafts. One undo restores the previous project. Camera moves, test targets, temporary power, guide lines and selected contact stay in the range.

### Build a contact response

In Playtest, select **Hit**, **Guard** or **Ground** and choose **Impact**. Start with **Metal** and **Reflected beam**. Aiming sets the contact point for a Cast rig. Enter a nonzero normal with three components from −1 to 1 in the effect’s local axes (+Z up). The editor normalizes it. Try a diagonal wall (−0.7, 0, 0.7) and then the ground (0, 0, 1). The reflected beam uses the incoming tangent of the authored path, including its final Bézier handle. Without a Cast rig the contact is at the effect origin and the incoming direction defaults to +X.

- A metal strike throws bouncing sparks, earth sends up tumbling fragments and dust, and water emits droplets and ripples. Each uses different bundled sounds. Set **Follow-up** to jump between three positions, reflect a beam or throw three secondary projectiles. Reach is in centimetres. Heading rotates the chain or fan around +Z. Smoke, ground fire and melting ice have separate lifetimes within the cue.
- **Preview impact** starts from the original each time. In a factory sample, this replaces one contact event and preserves the skill routes. On large samples, the optional space-saving checkbox omits up to two silent Hit decorations. You can restore the original. In **Current project**, preview instead appends to a copy and never removes a layer. All signals bound to the same cue see the same edit. Allow at least 0.35 s and 2–6 layer slots within the 24-layer project limit. Apply to continue editing and save the project.
- Follow-up targets and surface directions are baked into ordinary editable layers. A game supplies the actual contact point and selects a cue. Moving enemies, collision queries and damage remain game logic. To switch materials at run time, export separate variants.
- Shake, flash and up to 120 ms of hit stop are off by default. The timing effect holds a pose, then catches up before the end of the cue. The sound and input clocks continue. These settings are part of replay input and rendered movies. Engine exports retain the underlying timing and leave the player's camera alone.

### Replay one shot

After a shot or a cancellation, expand **Shot replay**. The range keeps the last shot in this tab. Its clock starts at zero and follows just the branches you played. A 1.10 s charge on Thunder Lance takes 2.98 s to hit or 2.48 s to meet a guard. Changing the routing or shortening the charge changes the total.

- Pause and step by 1/60 s. Right-drag or use the orbit controls to offset the recorded camera. Reset restores the recorded view. Fire again to replace the last input.
- Edit the effect and return to Playtest. Select **Current project** and replay the shot. Toggle **Compare with original** to play the captured revision with the same input. The reference lasts until the next shot, import or reload.
- **Save replay** writes a small `.tsubunova.replay.json` with the hold time, contact or interruption, aim and camera samples. Open it on a compatible skill. The current skill supplies the event ranges and the new reference. The recording excludes the project, audio, prompts, preview speed and camera adjustments. Save a portable project to keep your artwork and recordings.
- **Export shot** opens the video controls. Choose the recorded camera or add an orbit, trim, set the aspect ratio and optionally include stereo sound. Charge repeats, release stops at the recorded contact or interruption, and only the selected reaction plays. A slower speed stretches sound and lowers pitch. Use 1× to keep its original pitch. The video uses the initial listening direction. Both input duration and output video are limited to 30 seconds. A later flight cut needs a long enough release on the target skill.

### Play a skill in a game

For a working example with optional sound, follow the [skill pool guide](guide.md#export) and the ZIP’s README. The pool reuses up to eight shots, plays selected WAV segments and leaves collisions to your game. Keep each shot’s ticket to use with the release, result or cancellation. Use the standalone component below if you want to control every signal and sound yourself.

Export a playable skill, an impact example or a project with its own signal bindings. The package README lists the six routes and includes sample code for the chosen engine. Keep the same effect instance until the shot resolves. A single instance tracks one shot.

| Game input | Player call | Effect |
| --- | --- | --- |
| Press | `TriggerSkill("charge")` | Start the looping range, reset power. |
| Hold | `UpdateSkillCharge(elapsed)` | Adjust size and light without rewinding. Use total held seconds. |
| Release | `TriggerSkill("release", elapsed)` | Lock the power and play the flight once. |
| Resolve | `TriggerSkill("hit")`, `TriggerSkill("guard")` or `TriggerSkill("ground")` | Interrupt a flight or resolve it later, once. |
| Interrupt | `TriggerSkill("cancel", elapsed)` | Play the cancel range during charge or flight. |
| Reset | `Cancel()` or `Play()` | Hide immediately or replay the complete authoring timeline. |

Use `TEXT("charge")` and the other text literals in Unreal C++. The game handles collision, damage and audio. Use `SetTargetLocation` to aim a Cast. A finished flight hides until the game supplies a terminal signal. Auto-destroy waits too, so send cancel on a miss or return the player to a pool. Unknown and out-of-order signals return false without mutating the active state. Disable Live Link during the test.

Power is the held time divided by the authored duration, clamped to 0–1. From a tap to full charge, the multipliers interpolate from 52% to 100% of the authored intensity, 72% to 100% of the radius and 48% to 100% of the volume. Existing per-player radius and intensity controls multiply the result within their normal bounds. Use `GetSkillPower()` and `GetSkillVolume()` to read the live response.

For optional 48 kHz game sound, look up the signal in `clips[i].events.skill.routes` in `TsubuNova.audio.json`, then select that entry by ID in `events.named`. Play from `startSample` to just before `endSample`. Loop only the charge, stop the previous voice on a transition and apply the volume multiplier once. The audio file remains one ordinary timeline for editing. For a skill with non-overlapping game cues, each boundary stops the previous voice and resets the room tail. Overlapping cues share a mix.

### Game events

In **Tracks → Game events**, choose an existing marker or create one at the playhead. Give it an ID such as `charge`, an end time and a loop setting. **Save and play** previews only that range. Use **Clear range** to go back to the whole timeline. **Unlink event** keeps the marker as a private editing note. Ordinary marker labels never become calls in game code.

For a Cast, the dialog can fill timing from its charge, release and hit. Apply each shortcut you need. A missed projectile has no hit shortcut. Preview ranges are stored as times and remain editable if you later change the Cast. You can also mark a separate miss animation.

- `fx.TriggerEvent("charge")` plays the named interval. Give it a loop to sustain a spell until the next input.
- `fx.TriggerEvent("release")` restarts at a different marker. One-shot events stop at their own end even on a looping clip. Use `Play()` for ordinary playback, or `Cancel()` to hide the instance. Unreal C++ uses `Fx->TriggerEvent(TEXT("release"))`.
- A missing ID returns false with no change. IDs must be unique in each clip, start with a lowercase ASCII letter, then contain only lowercase letters, digits, hyphens or underscores, up to 48 characters. Each range must span at least 0.05 s within the clip. The 32-marker limit includes notes.
- Export again after changing a marker's binding. The ZIP includes the call list and optional game audio includes sample-accurate ranges in `events.named`. The game triggers playback of the matching sound.

### Weapon trails

Try [Moon Cut](http://127.0.0.1:4317/#blade) or add a **Weapon trail** to the current effect. Scrub through the slash and rotate the camera. The sheet connects the grip and tip at 48 successive positions. Two thin strips catch the light at grazing angles. Each active layer uses 144 quads and one simulation slot. A stationary edge leaves no trail.

- **Reach** and **Height** set the extent of the preview swing in centimetres. **Swing turns** can be negative. Start near 0.6 turns and a lifetime of 1 second.
- **Persistence** trims the history in seconds. Zero uses one quarter of the lifetime. **Blade coverage** controls how far the sheet reaches toward the grip. **Edge width** controls the glowing strips.
- Choose **Fine**, **Woven**, **Vapor** or **Pulses** for the edge. Change the attack plane with **3D transform**, then duplicate and stagger the layers to create a combo. The exported clip repeats the authored motion.

#### Play a slash on a moving weapon

Attach two sockets to the animated weapon and call `SetWeaponEndpoints` once per frame. Examples are in each exported README. The first position initializes an empty trail. After the second position the layer draws a strip through up to 96 samples, clipped to its persistence. World samples replace authored endpoints, translation and rotation on **Weapon trail** layers. Blade coverage, edge width, colour and fade are still editable. Try **Silver Fang** for a single layer.

A single pair drives the instance. Use a separate instance for an off-hand weapon. An attached weapon must keep supplying positions. If the tip stops, its older trail fades. A replay or wrap clears history and keeps the binding. Call `Play()` after a teleport, or `ClearWeaponEndpoints()` to return to the authored arc. The Web demo shows the authored swing.

### Lasers and beams

Open [Ion Gate](http://127.0.0.1:4317/#beam) in the running editor or use **Parts → Lasers & beams**. The eight starting points are Crimson Laser, Helix Beam, Plasma Beam, Pulse Rail, Orbital Lance, Crossfire Lasers, Jade Arc and Prism Cannon. In **Combinations**, search for a part to find a layered example. Try **Dawn Strike** to see a beam, sparks and a shockwave arrive together.

Use **Add a laser or beam** in Layers. In Simple, try the color gradient and **Beam style**. In Full, open **General** to choose precise endpoints, timing, twist and glow.

| Control | Project field | What it does |
| --- | --- | --- |
| Beam style | `shape` | `spark` gives a thin laser, `star` a helix, `mist` a plasma stream and `shard` a pulse train. |
| Horizontal span and Height change | `radius`, `height` | The beam runs from (−radius/2, 0, −height/2) to (radius/2, 0, height/2), relative to the base height in centimeters. Use a span of 0 and a negative height change for a downward strike. |
| Set XYZ endpoints | `travel` | Enter the source and destination relative to the same base height (`offset`). This overrides span and height change. The arc height, `lift`, is the vertical offset at the midpoint in centimeters. Identical endpoints hide the beam. |
| Thickness, Twists, Halo & sparks | `size`, `turns`, `spread` | Size scales the filament and halo. Change the sign of turns to reverse winding. At zero spread the extra strands, rings and sparks fade out. |
| Time to reach | `trail` | Seconds from ignition to full extension, up to the smaller of 1.5 seconds and 75% of the lifetime. Use zero for immediate reach. A progress curve retimes the extension and the fade. |

Each `beam` layer uses `count: 1` and a fixed 573 quads. Duplicate a layer for multiple beams. The 3D sheath and moving rings surround a soft core that faces the camera. When looking down its length you see the ends overlap. Gravity and collision surfaces do not bend a beam. For a curved path use the arc control. Older players through v4.6.1 need a fresh export from a version that supports beams.

### Start in Simple

Select **Simple** above the presets. Use **Browse combinations** to open Parts with the Combinations filter and a new draft. Try **Moon Garden**, orbit in the draft, then apply it or cancel. You can also choose a preset, open a file or start from your own saved parts. Select a layer and change its colors, size, timing or brightness where available. The sound button starts muted. **Save** keeps the current project editable.

Use **Full** or **Show all controls** to bring back AI, lighting, curves, physics and custom shaders. Selecting a curve key from Tracks opens Full. Both modes share the same project, selection, history and exports. The workspace preference is local to the browser. New installations open in Full.

### Save, adjust and replace parts

1. Apply **Lantern Jelly**. Reopen **Parts**. The numbered selector shows the groups or individual layers in the current project. Choose **Silk Tentacles → Adjust**. Change **Hue** or **Speed** and choose **Replace**. Speed divides layer lifetimes, relative delays and linger. The Start control still adds seconds after retiming. A fixed-color custom shader may ignore the layer palette.
2. Choose **Save part** to keep a named copy of a group from the current project. **Save selection** combines the staged parts as a single reusable asset instead. These two actions save to the browser immediately, even if you cancel the draft. Open **My parts** to download a JSON file, import one or more projects with **Import JSON**, or delete a copy. Each file becomes one part. Select up to 24 files per batch. Exact duplicates are skipped. If a file fails validation or there is not enough room, the whole batch stays out of the library. Keep downloaded copies before clearing site data. Each browser origin holds up to 512 entries, subject to available site storage. Only 24 personal previews appear on a page. Search and tag filters cover the entire collection.

On the first successful open, IndexedDB copies the previous shelf, favorites, folders, tags and credits. The old storage remains available to earlier versions. Later changes are independent. If storage is blocked, the old copy is read-only. Reopen Parts before saving if a second tab recently changed the library. The normal 64 KiB project limit applies to each file.
3. Choose **Replace** and pick the target group. Click the new part, or drag it into the selection. Dropping onto a staged row replaces that draft row. **Replace** in the footer commits the whole change in one undo step. Locked targets and groups with timing links to other groups cannot be replaced. For selections spanning groups, use [Save a branch or selection](#save-a-branch-or-selection). A replacement starts where the first selected layer was. Unchanged layers keep their settings and mutual timing links. A change in layer order can change particle placement.

Saved parts use the destination project's seed, focus, view size and look when added. They keep their own relative heights and timing. Keep a copy of the original project for exact playback. [MCP can reuse a group in a shared revision](../mcp/README.md#reuse-an-edited-layer-group).

### Move your personal library

In **Parts → Folders & tags**, filter by usage or choose **Back up library**. The private JSON includes the projects, original credits, favorites, labels and usage of both personal and built-in parts. Applying a stack counts each distinct part once. Trying, canceling and exporting leave usage alone. In **My parts**, sort by name, most used or recently used.

Keep the backup private. It can contain use times and custom shaders. Audio recordings stay separate. Save your original WAVs and link them again after moving. To send a few parts to someone else, use **Create pack**.

Open **Restore** on the destination device and choose the library JSON (40 MiB maximum). Review the proposed counts before confirming. Matching requires the same project and credits. Repeated copies are matched one by one. The merge keeps existing local labels, combines stars and uses the higher count and later use time. A failed validation, stale tab, storage failure or shortage of room cancels the entire merge. The limit is 512 personal parts, with up to 2,097,152 UTF-16 code units each for labels, favorites and usage data.

### Share a part pack

Use a pack to give someone a selection of editable effects. The web demo and the downloaded editor can both send and receive these ZIPs without an account. An individual project with its camera and preview still uses [Portable project](#move-a-project-with-its-sound).

1. In **Parts**, save a group or a selection. Open **My parts → Create pack**. Select the parts you want to share. A pack can contain up to 24 projects, each up to 64 KiB.
2. Fill in the pack name and creator (64 characters each), the license or terms of use (128) and optional credits (512). Keep each field on one line. These are the creator's terms. TsubuNova does not assign a license to your work. Keep all required notices with the asset.
3. Choose **Download ZIP**. The original projects, creator and terms go into `.tsubunova-pack.zip`. Folders, tags, favorites and browser IDs stay private. Audio cues and sample references stay in each project. **Original WAVs are off by default.** If you include them, confirm you can redistribute the entire files, including muted takes, audio outside trims and embedded metadata. Shared recordings are stored once. Each WAV must fit in 24 MiB and the total must fit in 64 MiB with at most 24 distinct recordings.
4. On another device, open **Parts → My parts → Import pack** and select the original ZIP. You can also drop the ZIP on the main editor. Review the credits and choose which parts to add. The current project stays open. If you want the included recordings, check the link option **after** choosing parts. Changing the selection clears it. The files are checked locally. Existing projects stay untouched if validation fails or there is insufficient space.
5. Click **Add to My parts**. The personal library keeps at most 512 projects total. Each shared pack still holds at most 24. Exact duplicates are skipped. To relink audio after reloading the tab, import the same pack again with the link option on. Shared recordings use the same tab limit as the mixer. Without the original WAVs, sample cues require a separate link.

The ZIP has a `manifest.json`, numbered projects under `parts/` and optional originals under `audio/`. Use the original download for import. Repacking or changing its entries can make it unreadable. Open **Create pack** to review the original credits on an imported part. Those credits follow that shelf entry into later packs. When saving a new composition or sharing individual JSON files, add any required credits yourself.

### Find a part by the effect you want

Open **Parts → New effect**. Leave the category on **All** to see individual parts and example combinations together. Select **Combinations** to see just the examples. Try `jelly-bell`, `クラゲの傘` or `plankton jelly`. Search matches every word across the four languages, including the names and IDs of the parts in a combination. Use the star to keep the ones you use often.

| Category | Try this combination | Change one part |
| --- | --- | --- |
| Healing | First Aid | Lower Mint Breath to reveal the floating signs. |
| Status effects | Sweet Dreams | Remove Dizzy Stars for a quieter sleep effect. |
| Movement & portals | Return Gate | Delay Arrival Pulse until the gate is open. |
| Machines & signals | Hologram | Remove Pixel Fall to isolate the moving grid. |
| Underwater | Lantern Jelly | Set Blue Plankton to 0.4× brightness and tilt the camera up. |
| Festival & rewards | Level Up | Replace Gold Flakes with Confetti Pop. |
| Alchemy & crafting | Opal Crown | Move Polish Glint earlier to catch the rotating stone. |
| Rhythm & sound | Sound Check | Apply, then edit the scale keys for Meter Ticks. |

Each new category includes 15 parts. The rhythm parts use authored motion. The four-beat scale curve spans two seconds at 120 BPM. To match your own soundtrack, adjust the keys on the timeline.

## Compare nine variations

Open **Variations** with a project on screen. Nine thumbnails share one camera and time. Click one to play it, drag or use the arrow keys on the preview to orbit, then pause or scrub to update every thumbnail. **Original** temporarily shows the project as it was when you opened the panel. The editor changes only on **Apply**, which takes one undo step.

Try **Astral Bloom**, switch off everything except **Color**, then choose **Frost**. **New seed** changes the mix without changing the particle seed. Strength runs from 5% to 100%. **Vary this one** uses the selected result as the starting point for the next nine. **Start over** goes back to the opening project and its seed. The preview can keep selected layers and groups fixed relative to the current starting point.

Locked layers are always fixed. If a fixed layer inherits motion or timing, the generator also preserves the motion and timing of its parents. **Timing** adjusts individual bursts within the clip and keeps continuous loop periods. Some options can produce no change, such as timing alone on a continuous loop. A variation does not add layers, change particle counts or rewrite custom shaders. A shader can ignore color controls, so check the result in motion. Only applied project values are saved.

## Cast a projectile

Click **Cast**, pick **Ember shot**, **Frost lance** or **Storm bolt** and select **Flight**. Use the time slider to inspect the trail, drag the preview to orbit, and choose **Fire again** to start over. The three time buttons show when the charge, flight and impact or miss begin. The **SE** button follows this timeline. The sphere and path are preview guides. Uncheck **Show target and path** to hide them.

Try **Range** 300 cm, **Speed** 400 cm/s, **Arc height** 0, **Target radius** 40 cm and **Charge** 0.5 s. At zero offset the point projectile touches the near side at 1.15 s. Change **Target offset** to 41 cm to miss. The solver finds the first contact of a parabolic path with one sphere. Speed is the forward speed along X. A miss has no impact layers. The shot ends its flight at the target's horizontal distance.

A moving target starts at **Target offset** and travels along Y after launch. Try offset 32 cm and **Target speed Y** 60 cm/s with the other settings at their defaults. In the preview, cyan marks the path. Switch on **Aim ahead of the target** and replay the hit from above. Speed along Y can range from −60 to 60 cm/s. Set it to zero to keep the sphere still.

The aim point is the predicted center when the projectile reaches the target plane. The solver stops at the first contact, including a graze before the sphere moves clear. The path stays fixed once launched. Apply to bake the timing and direction into the editable layers. A game can use its own hit test to fire a different impact event.

Use **Use current effect on hit** to copy your project as the impact. The shot adds five layers and links root delays to the end of the projectile. Inner links stay intact. Unlock all layers first and leave room within 24 layers, 8,192 particles, eight different shaders, 30 seconds and 64 KiB. This option requires a hit. **Use this shot** creates editable layers and Undo brings your work back. The target and collision solver are only for authoring. Exported clips replay the resolved shot.

The **Emitter path** section in the inspector moves a layer from its start to its end over its lifetime. Coordinates are local offsets in centimeters, with Z up and extra arc height at the midpoint. Particle motion and forces remain relative to the moving emitter. Progress curves can retime particles without changing the travel clock. This control excludes rocks, volumes, debris and the lens. A path applies once, even if particles cycle.

Open **Cubic Bézier path** to offset the outgoing and incoming control points independently. For an S-shaped beam along X, set Start Y to 60 cm and End Y to −60 cm. Inspect from above and from the side. **Reset control points** keeps both endpoints and the original arc. Each handle component is limited to ±1,000 cm. The existing arc adds its lift at the midpoint. With handles at zero, older files play as before. Beam retargeting in a game replaces the authored curve with a straight segment until the target is cleared.

### Transform a layer in three dimensions

In **Full**, press **W** to move, **E** to rotate, **R** to scale, or **P** to edit a path. Drag a colored X, Y or Z handle. Drag the center to move parallel to the screen. The background still orbits the camera. An axis pointing straight at the camera may be hidden. Orbit to see it or use the numeric inspector. Focus a handle and use the arrow keys for small edits.

- **P** uses the authored layer. Drag A or B for endpoints, or 1 and 2 for cubic control points. The list lets you select overlapping points. Particles without a path start at the same point. Move B first.
- Enable the layer stack to transform marked tracks, or the selected group when no tracks are marked. They share a pivot. Locked layers and locked followers block the whole change.
- The grid snaps to 10 cm, 15° and 0.1× steps. Hold Shift to invert snapping. The magnet uses nearby visible layer pivots and path endpoints. The floor button sets the pivot or active point to Z = 0.
- The wireframe shows the authored radius and height. Moving particles can travel outside it. Press Esc during a drag to cancel, or undo the entire gesture. Press Esc again to hide the tools. Editor guides are excluded from capture and export. A/B comparison and Simple mode hide them.

Use **3D transform** in the Full inspector. The pivot is the layer’s base height. A point is scaled around that pivot, rotated around X, Y and Z in order, and moved along world axes. Positions are in cm (±2,000), rotations in degrees (±180), and scale ranges from 0.05 to 10. **Reset transform** restores the original shape and path. A layer on Follow inherits its parent’s transform. Edit the parent to move them together. Local forces, collision geometry and the sound position travel with the layer. Camera lens masks have no 3D transform. Targeting a beam or a Cast in the player owns its launch and path until the target is cleared. Re-export after changing a transform before using Live Link.

## Make a loop

Start with **Solar Vortex** or drop [Azure Helix](../examples/AzureHelix.tsubunova.json) into the viewport. Pause the preview, select the first layer and adjust the start and end colors. Increase **Trail** a little to turn points into ribbons. If the center turns white, reduce **Glow** before adding particles.

Open **Playback and camera** using the gear beside the playback speed. Set a four-second duration and give continuous layers a lifetime of one, two or four seconds. A lifetime that divides the duration helps the start and end line up. Scrub across the seam to check it. Save the JSON before trying a different preset.

| Action | Control |
| --- | --- |
| Rotate or zoom | Drag the preview or scroll |
| Inspect the silhouette | Choose a camera angle or switch to orthographic projection |
| Rotate around a paused effect | Toggle the orbit button beside the angle menu |
| Play or pause · restart | Space · Home |
| Reset camera · toggle grid | F · G |
| Expand · restore viewport | Tab · Esc |
| Undo · redo · save a copy | Ctrl+Z · Ctrl+Y · Ctrl+S |

The view controls affect the preview and fixed-camera captures. Engine exports use the camera in the receiving scene. The editor grid and controls are excluded from rendered output.

## Save and replay camera views

Pause an effect and press **Shift + 1** to save its angle, zoom, projection and time. Rotate the camera, save another view with **Shift + 2** and use **1** and **2** to compare the same instant. The picture changes with your edits. Saving a view stores five camera and timing values, with no scene data or screenshots.

**V** or the bookmark button opens the three slots. Click an empty slot to save, or a filled slot to pause there. Use the disk to replace a view and the trash can to remove one. **Undo** inside the panel restores the previous set of views, independently of project undo. The timeline diamonds mark saved times.

**Play camera move** uses all occupied slots in time order, once, at the selected playback speed. Set the same projection throughout and leave at least 0.05 seconds between views. Each move follows the shorter rotation, easing into each stop. Press Space to pause and resume. Drag, zoom, scrub or choose an angle to take over. If you switch to a shorter effect, recalling a late view pauses at the end. Replace or remove any late views before playing a move.

The browser shares these slots across projects at the same local address. Use **Download views** in the panel to keep a separate `.views.json` file. **Open** or drop it on the editor to replace the three slots while keeping the project. Keep the `.views.json` ending. If local storage is unavailable, download your views before leaving the page.

Open [Moon Garden](../examples/MoonGarden.tsubunova.json), press **V**, choose **Load sample views**, then **Play camera move**. The sample button appears only when all slots are empty. It fits the motion to the current duration. For the exact original times, open [its camera file](../examples/MoonGarden.views.json). The Windows ZIP keeps both files under `app/examples/`. The other downloads of the editor use `examples/`.

## Render a video

1. Open **Export → Video** in the demo or downloaded editor. Start with a short 720p clip at 30 fps. Choose 16:9, 9:16 or 1:1 and scrub to check the edges of the frame. The output includes the effect on its dark background, without controls or guides.
2. Keep the current angle, choose **Orbit** and enter a signed turn in degrees, or choose **Saved views** to follow the [camera move](#save-and-replay-camera-views). Saved views set the start and end times. For the other modes you can trim both ends. Leave at least 0.05 seconds. Each pass rounds to the nearest whole frame.
3. Turn on **Include stereo sound effects** to use the applied [mix](#listen-while-editing). Reconnect any linked recordings first. Panning follows the camera. Sound is off by default and independent of the preview mute button.
4. Choose **Render video**, play the result, then save it. To compare another angle, change settings and render again. Stopping or closing the window discards the unsaved clip.

Rendering uses WebCodecs on your device. Try WebM if MP4 is unavailable, lower the resolution or switch browsers. Video uses H.264 or VP9/VP8 with optional 48 kHz AAC or Opus stereo. Choose 360p, 720p or 1080p at 24, 30 or 60 fps. **Fine · motion blur** samples the action twice per frame and also draws at double resolution for 360p and 720p. It takes longer. Up to four repeats fit within 30 seconds and a 128 MiB limit on encoded samples. For transparency use a flipbook in the downloaded editor.

### Render from the command line

To render the same 5.5-second Moon Garden move as a silent MP4, install FFmpeg with libx264 and run this from the project root or the Node.js download.

```sh
node scripts/render.mjs examples/MoonGarden.tsubunova.json output/Garden.mp4 --views examples/MoonGarden.views.json --height 720 --fps 30 --samples 2
```

In the Windows ZIP, run this from the folder containing `TsubuNova.cmd`.

```powershell
.\runtime\node.exe .\app\scripts\render.mjs .\app\examples\MoonGarden.tsubunova.json .\output\Garden.mp4 --views .\app\examples\MoonGarden.views.json --height 720 --fps 30 --samples 2
```

The renderer reads angles in radians and time in seconds. It samples the same path between the first and last view at normal speed in a 16:9 frame. Choose either `--views` or explicit camera and interval flags (`--yaw`, `--pitch`, `--zoom`, `--orbit`, `--freeze`, `--start`, `--duration`). Flipbooks use the current still view. The game engine controls its own camera.

## Share an editable PNG

Choose the angle you want to show, pause playback and choose **Export → Editable PNG**. Scrub **Cover frame** to change the time. The 1280 × 720 image renders the full project with its enabled layers, without the grid, Solo or test distance. **Save editable PNG** writes the picture, the complete editable project and that one camera mark to a single `.tsubunova.png` file on this device. No upload is involved.

Open the original [Astral Bloom PNG](../examples/AstralBloom.tsubunova.png) or drag it onto the editor. The effect opens paused at the cover frame. Orbit to inspect the shape, play it, or change the palette. Your three saved views stay intact. Save your work before switching. **Undo** restores the previous project.

The project includes names, disabled layers and shader source. Check them before sharing. API settings, reference media and project history are separate. Send the original file as an attachment. Resizing, screenshots, image optimizers and social platforms can strip the project. The editor accepts original cards up to 4 MiB. The embedded project has the same 64 KiB limit as JSON. For plain images, use a PNG preview from MCP.

## Time layers and animate parameters

Distances use centimeters, time uses seconds, and Z points up. **View size** sets the vertical span and **Focus height** sets the camera's target height. A seed reproduces the particle layout for the same layer order. Hiding a layer keeps the other layers' seed positions.

Use **Timing & curves** to link a layer to another layer's start or end. The child's delay is relative to that event. For example, link a light pulse to the end of a rising ribbon, then delay a second pulse by 0.08 seconds. A disabled parent can still supply timing. Removing a parent keeps the child's resolved timing and detaches it.

- **Glow / density**, **Scale** and **Heat** multiply the original value. Heat applies to volume layers.
- **Fade in & out** replaces the selected Glow / density, Scale or Heat curve with four smooth keys. The multiplier rises from 0 to 1 over the first 10% of the layer's life, holds through 84%, then falls to 0. Drag the middle points to shape the hold. Use **Undo** to restore the previous curve.
- **Color blend** moves from the start color at 0 to the end color at 1.
- **Motion progress** runs from 0 to 1 without moving backward.
- Click the graph to add a key. Drag to edit or use the numeric inputs. Each layer supports up to 32 keys including inherited progress.

In **First Light**, select the aurora layer and scrub across the last second. The aurora fades while the snow continues. For a solid object, try the **Scale** track on the first layer in **Fault Line**. The rock lifts out of the dust and returns to its starting height. A glow curve changes the light a mesh emits, while its scale changes the silhouette.

For a repeating motion, match the layer's cycles to the project duration and account for its start time. In **Storm Engine**, the electric ring starts at 0.5 s and plays three 1.5 s cycles before the 5 s loop restarts. Use **Check quality** to look for sudden changes near layer boundaries and at the loop point.

A project has 1–24 layers and a total particle budget of 8,192, including hidden layers. Keep the serialized project within 64 KiB. [The project schema](../web/project.mjs) defines limits for individual settings.

### Edit a group of keys

Select **Timing & curves → Glow / density** and try the **Pulse** preset. Shift-click two or more numbered keys or points. Drag the selection, or type a new value or time for the active point to offset all of them. The selection stops before neighboring keys. The first and last progress keys stay pinned. Pick a percent step or a project frame rate for snapping. Hold Alt while dragging to ignore it.

**Copy keys** keeps a private copy in this editor tab. Seek, choose a destination curve and **Paste here**. The earliest copied key lands at the playhead, preserving relative positions in layer time. Occupied times, invalid levels and backward progress are refused. Ctrl/Cmd+C and Ctrl/Cmd+V work while a curve button has focus. The clipboard clears on reload.

For fire or a quick impact, try **Ignite and decay** on **Glow / density**, then **Cool to embers** on **Color blend**. Pick a bright start and a darker end color for this layer. The curves use layer-relative time.

For a segment, select its **starting** key and choose **Bézier**. Drag either handle in the square or enter the X/Y percentages. X controls time and Y controls the amount of change. Each handle stays within 0–100%. Dragging a handle edits the active segment. The two points can coincide, so the fields are also useful for separating them. AI revisions preserve channels with these controls.

### Find a frame or audition an impact

Open **Tracks** and raise the zoom from 1× to 8×. The track ruler zooms around the playhead. Scroll sideways to pan and click the ruler to seek. Type a marker name and choose **+ Mark**. The menu jumps to markers even when zoomed in. Use × to delete the selected marker. Up to 32 names and absolute times are saved in the project and editable PNG. Shortening a project keeps later markers in the list. Direct generation requests omit these annotations.

Pause at the desired start, click **IN**, then seek to the end and click **OUT**. Press Play to review that range repeatedly. The interval must be at least 50 ms. Choose **Clear range** for ordinary playback. Zoom and range belong to this editing session. Camera moves, exported project looping and game timing keep their own boundaries.

**Waveform** computes a stereo mix on this computer, including linked recordings. A missing recording must be relinked first. Sound remains muted until you turn it on. Peak height is relative to the loudest point. The 2,400 columns show timing and dynamics, not individual samples.

### Connect layers in the Effect Graph

[Open Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) or load the [project file](../examples/PulseRelay.tsubunova.json) and choose **Graph**. The blue Crown opens 75% of the way through Gather. Change **Position (%)** to 50. With a one-second Gather, Crown now starts at 0.500 s. The Arc starts 180 ms after Crown and moves with it. Wave still waits for Gather to finish. Play the effect with **SE** on to hear the timing change.

![Pulse Relay playing above its seven linked layers](media/effect-graph.png)

1. Drag a layer's **＋** to another card to start the second layer at the end of the first. You can also tap **＋** then the destination, or focus each control and press Enter. Press Esc to cancel.
2. Select the destination. Choose a parent in **Link to**, set the trigger and add a delay of up to 30 s. **At percentage** follows the first lifetime of the parent. A muted layer can still provide timing. Click the time at the left to jump to that start.
3. **Follow path** also inherits motion on compatible layers. Clear the child's motion progress keys before using it. **Unlink** keeps the resolved start and inherited motion. Shorten the chain first if unlinking would place a start beyond 30 s.
4. **Undo** restores the previous connection. A layer can have one parent and several children. The editor rejects cycles and changes that would retime a locked child. The graph supports the same 24 layers as the project. Orange times indicate starts outside the project duration.

Graph and **Timing & curves** edit the same data. Links use zero-based layer indices in JSON and MCP. A fractional trigger stores `"event":"cue"` and `"cueAt":0.75` for 75%. Use TsubuNova 4.0 or newer to open projects with this trigger. Engine exports resolve the times in seconds. They do not run event callbacks in the game.

## Sample light from local footage

Select an unlocked layer. Below its colors choose **Sample light from a photo or video**. Try a bright object crossing a dark background with the camera still. Pick a swatch in each row for the start and end colors. The strip, orange light curve and blue movement trace let you check the proposed changes. Select **Apply to this layer** to commit one edit. Close to discard. The editor never attaches this file to an AI prompt. The separate **+ Reference** button in the AI panel creates a contact sheet for generation.

Supported files are PNG, JPEG, WebP and browser-decodable MP4, WebM or MOV videos up to 128 MiB and 40 megapixels per frame. The palette uses the strongest visible color groups. A video contributes nine evenly spaced frames. Brightness is normalized to the brightest sample across one layer lifetime. Opting in replaces only that layer’s glow keys and requires room for nine keys. Layer life, trigger timing and all other curves stay unchanged.

Motion is an estimate of the visible center of light on the X/Z plane. It starts at the local origin and replaces the selected travel path with a cubic curve. The camera, background or several moving objects can skew the trace. Aim the path in 3D with the handles after applying. Motion needs at least four visible samples and detectable displacement. Cast rigs, beams, blades and layers without independent travel keep their paths. No depth or source audio is extracted.

## Gather energy in 3D

Choose **3D gathering** on a particle layer. For a slow wind-up use a lifetime of 1.5 s, 130 sparks, radius and height of 80 cm, 1.2 turns, spread 0.9 and a trail of 0.2 s. Negative turns reverse the spiral. A low spread flattens it toward a disc. Gravity bends the path between its endpoints. The emitter can move along a curve while the particles gather. A looping game event can hold the charge beyond one lifetime. The existing gravitational lens retains its optical projection.

Pair the charge with **Lightning** on a second layer. Give the fork a nonzero trail. Each branch fades to a fine point while the core stays bright near the trunk. Tilt the layer and inspect it from above to judge the spread.

## Draw with your own image

Open or drop a still PNG, WebP or simple SVG. Try a bold glyph on a transparent background. Drag the preview and pick a shell for a rounded shape, petals for a moving fold, or a plane for a flat mark. Select **Original**, **Scan** or **Ember**, then apply. On a shader layer, **Load PNG, WebP or SVG** can also replace a drawing. Use **Keep material** to retain a custom shader. Removing the image resets the shader, so use Undo to bring both back.

- Black contributes no light. **Alpha mask** uses just the silhouette so you can color a black icon. To color it over time, change the two layer colors or add color keys. In the shader, `red`, `green` and `blue` include the source pixel, alpha and layer tint. Coordinates `x` and `y` range from −1 to 1 and `z` is 0 for this material.
- Use up to 4096 × 4096 and 4 MiB per still. The SVG subset accepts UTF-8 up to 128 KiB, a viewBox or numeric width and height, groups, basic paths, polygons, lines, rectangles, ellipses and solid fill or stroke. Flatten transforms and convert text to paths first. For styles, filters, gradients, embedded content or animation, render a PNG first.
- Choose **Animate texture** to slide the pixels over the surface independently of its 3D path. Try **Repeats** 2, **Horizontal** 1, **Vertical** −2 and **Ripple** 0.25. Positive values move right and up. Each axis takes −4 to 4 whole cycles per layer lifetime. **Mirror edges** counts a complete round trip. Disable it for one-way tiling. **Stop texture flow** restores the still grid. The editor and all three players interpolate the same four neighboring colors. A grid can repeat up to four times along each axis, so use broad shapes to avoid flicker.
- The editor fits each drawing to a 65 × 65 RGB grid with a dark border. Use broad strokes and check the result at game size. One grid uses about 17 KB of the 64 KiB project budget. Up to three fit if other content leaves space. A shell or folded drawing adds 8,192 quads and a plane adds 4,096. Original files and paths stay out of the project.
- TsubuNova includes the grid in projects, editable cards, saved parts and engine libraries. Direct generation prompts omit the grid, but reference and review images can show the result. Make sure you can share the artwork before publishing. An editable TsubuNova PNG opens as a project when it still has its project data.

## Bring in a static mesh

Drag an OBJ or GLB file onto the editor, or use **Open**. Try **Prism**, **Alloy** and **Lava**. Drag the preview or use the arrow keys to inspect it from other angles. **Y up** starts on for GLB and off for OBJ. Apply adds a new 3D rock layer with the imported shape. Use the layer size, start position, spin, curves, material and lights to fit it into your effect.

To change an existing rock, select it and choose **Load OBJ or GLB**. **Keep material** preserves its colors and shader. **Restore procedural rock** switches back to generated geometry. Changing motion type drops the custom geometry. Undo restores it. Use **Save mesh as OBJ** to get the centered shape in centimeters.

- Use up to 4 MiB, 2,048 positions and 3,072 triangles per model. All referenced geometry in a GLB scene counts. A clip allows six spatial layers and 64 KiB of serialized data. A detailed mesh can use much of that budget.
- Export triangles or convex faces for OBJ. Use glTF 2.0 GLB with embedded, uncompressed triangle data and a static scene. The loader applies node transforms, centers the result and fits it to a unit radius. It quantizes positions to 16 bits per axis and rebuilds flat normals. Zero-area triangles are rejected.
- Only geometry is retained. No external buffers are fetched. Materials, UVs, textures, animation, skinning and morph targets are outside this import path. Gas attached to a mesh continues to use a sphere for collisions.
- The encoded geometry travels with the project, editable PNG, saved parts and engine exports. Direct text prompts omit the vertex data. A review image can still show the shape. Share only assets you have permission to redistribute.

## Work with 3D meshes and smoke

Open [Crystal Vein](../examples/Stone.tsubunova.json), pause it, and orbit the camera. The rock is a closed mesh with 3,072 triangles. Its shader uses local coordinates so the veins rotate with the surface. **Save rock as OBJ** exports a static mesh centered at the origin in centimeters.

Add a volume and choose a source such as fire, smoke, jet or dust. **Follow path** links a rock or volume to another rock or volume, inheriting position, lifetime and motion progress. **Linger** keeps gas moving after emission stops. A stationary emitter uses zero for radius, height and gravity. Trail must be zero on rocks, debris and volumes. A project can combine up to six such layers.

**Look** controls exposure, bloom, contrast, firelight, shadows and turbulence. WebGPU supports smoke grids of 32³, 64³ and 128³. The browser uses a 32³ fallback when WebGPU is unavailable. The game runtimes play cached light and density, using 32³ at low and medium quality or 64³ at high quality. A particle-only look skips this cache. The engine's camera, exposure and bloom also influence the result.

### Reduce playback cost

Toggle **Fast preview** beside the FPS counter. It uses at most one preview pixel per CSS pixel with a 1280 × 720 pixel budget and limits WebGPU smoke to 32³ during playback. Pausing, scrubbing and frame inspection restore your selected Look. The switch is remembered on this browser. Exported stills, movies, game files and the project are unchanged.

For fast playback or close views at 1.5× zoom and above, the WebGL instancing path skips primitives entirely beyond the same edge of the image. This saves GPU uploads at the cost of extra visibility tests. Curves crossing the frame stay visible. The quality report still evaluates the complete effect.

### Particle and smoke quality

- Open **Parts → New effect → Combinations**, search for `sleet-squall`, apply it and orbit the preview. On WebGL 2 the status shows **Instanced particles** when TsubuNova sends a compact set of sparks and trails to the GPU. The C++ simulation still determines each particle's position, width, light and timing.
- This path starts at 128 eligible quads. Solid meshes, debris, gas, diagnostics and CPU rendering keep the expanded buffer. Rendering automatically falls back if instancing is unavailable. Engine exports retain their own players.
- Try **Storm Engine** (`storm-engine`) for smoke. Set **Look → High** and render a short video around a bright frame. When the clip contains a volume, its summary also shows the last active smoke grid. WebGPU supports 32³, 64³ and 128³ depending on quality. Without WebGPU, a high-quality movie uses a 64³ Wasm grid. The live portable preview and other movie quality levels use 32³. A larger grid takes more memory and time.

### Leave a surface mark

Pause a shot just before impact and select the moving layer. Under **Look**, choose **Surface mark** and **Add at playhead**. For a beam the editor samples the front of the beam. For another path it samples the emitter, including parent timing and the layer's transform. A layer without a path uses its pivot. The mark stays fixed when the source moves. Change its size, tilt it with the rotation handles or adjust its material in the shader editor.

**Rune circle**, **Scorch cracks** and **Water rings** start as horizontal XY planes 0.4 cm above the sampled point. They do not raycast or conform to a mesh. **Heat shimmer** is an animated 3D surface with view-dependent highlights. The pattern bends within the shell and leaves the camera background unchanged. Each mark uses one silent shader layer, up to 1.5 s or the time left in the clip. Leave at least 0.1 s. Undo removes the added layer.

### Soften contact with geometry

Open **Look** and try **Soft particles** at 8 cm on sparks passing through a rock. Increase the distance to hide a hard intersection. Zero keeps the original edge. The preview uses solid mesh depth. In a game, check the result against a wall or floor that writes opaque depth.

- In Unreal, run `TsubuNova.InstallMaterial` and assign the new named material after enabling the option. It uses [DepthFade](https://dev.epicgames.com/documentation/en-us/unreal-engine/API/Runtime/Engine/UMaterialExpressionDepthFade).
- In Unity, enable **Sample Scene Depth** on the effect. For [URP](https://docs.unity3d.com/6000.0/Documentation/Manual/urp/writing-shaders-urp-reconstruct-world-position.html), also enable **Depth Texture** on the pipeline asset or camera.
- Godot exports with contact fading request the viewport [depth texture](https://docs.godotengine.org/en/stable/tutorials/shaders/advanced_postprocessing.html) in their material.

**Highlight color** controls how much hue to keep when bright channels approach white. Compare it at 0 and 1 in a rendered image. It applies inside TsubuNova. The game uses its own exposure and tone mapping.

### Light smoke

1. Open **Parts → New effect**. Search for `smoke-column`, select **Smoke Column** and apply it. Pause at 1.3 seconds and press **Pin A**.
2. In **Look → Lighting**, choose **Moonlit smoke**. Turn on **Compare** and orbit. Switch to **Amber smoke**. Both presets change the direction, fill and local light for the whole effect, including lit meshes.
3. Adjust **Smoke warmth** for just the gas. Negative values cool the light, positive values warm it. The hottest glowing regions keep their own color. Raise **Soft shadows** to blend nearby samples along the light rays and bring a little reflected light into the shadows. This costs more rendering time. Both controls preserve smoke density, particle motion and timing.
4. For a closer look at the transition from fire to smoke, repeat with `ember-cloud`. Use **Remove lighting overrides** to restore the original light.

These controls appear with an enabled volume at Low, Medium or High quality. With both sliders at zero a light retains its original smoke shading. They also apply to movies, flipbooks and the baked cache in new engine exports. Use v3.4.0 or newer to reopen projects that include the new settings.

### Light the effect

Open **Help → Open Ember Cascade**. Pause at a bright frame and press **Pin A**. In **Look**, choose **Backlight** or **Pulsing light**, then turn on **Compare**. Orbit both sides together. Adjust key direction in degrees and set the point position and radius in local centimeters. A pulse rate of zero keeps its intensity steady. **Remove lighting overrides** restores the original shading without changing exposure or bloom.

The key and fill affect rocks, debris and ray-marched gas. Rim light follows the silhouette of a mesh. Custom rock materials must use the `light` input to respond. Gas stores its light in the export cache. Emissive particle colors are independent. These lights belong to the effect and do not illuminate the game world.

## Shape petals, ice and lightning

- **Sakura Drift** uses the Petal shape. Try changing its spread while orbiting the preview. Each petal tips and turns around its own axes as it travels. Petals work on Vortex, Orbit, Fountain, Rain and Drift layers with trail set to zero.
- **Frost Nova** uses the Crystal shape on an Ice layer. Each spire has four sides and a tapered tip, with eight quads reserved throughout its lifetime. The other shapes retain the earlier flat ice profile. Use `motion: "ice"` and `shape: "shard"` in a project to request the faceted geometry.
- **Storm Engine** in the Combinations library shows branching lightning. The forks keep their endpoints as the current changes brightness. Adjust spread to change how far apart the branches travel.

## Check a design from all sides

Open [Astral Bloom](../examples/AstralBloom.tsubunova.json), pause at 1.2 seconds and switch between the six camera directions. The petals bend in depth. The smaller inner tier turns about a different axis. The sphere at the center and the pollen remain separate layers. Hide the last four layers to inspect the outer petals and threads on their own.

![Front, right, back, left, top and bottom of Astral Bloom at 1.2 seconds](media/astral-views.png)

New `shader` and `wave` layers use a mesh in world space. **Surface** sets the geometry. **Depth** ranges from 0.1 to 1.5. **Turns** rotates the mesh over one lifetime.

| Surface | Geometry | Typical use |
| --- | --- | --- |
| `shell` | Two hemispheres joined at the equator. Depth multiplies the axis radius. Set it to 1 for a sphere. | Energy fields, luminous globes, shock fronts |
| `petals` | Two curled sheets with lobes folding out from a shared center. Depth controls how far they fold. | Blossoms, spiral fans, magical flares |
| `plane` | One two-sided square. Depth and turns have no effect. | A deliberate decal or screen-facing accent |

On shaders, `shape` chooses the chart orientation. `spark` places it in XZ with depth along Y, `star` in XY with depth along Z and `shard` in YZ with depth along X. `mist` follows the camera only on a plane. On curved shader surfaces it uses XZ. Shader and wave layers each normally use one logical item. A curved surface emits 2,304 quads. A ground marking can still be flat. Pair it with a 3D subject if the design must read from low angles. Individual sparks and smoke sprites can face the viewer while their centers move in 3D.

**Older projects.** Omitting `surface` selects `shell` and omitting `depth` selects 0.86 on shaders and 0.48 on waves. Opening an older project can therefore change its appearance. To restore a previous square shader or flat wave, choose **Plane (2D)**. Choose **Face camera** for a view-aligned shader. Re-export engine assets to include the new geometry.

## Compare five quality levels

Open **Variations → 5 quality levels** in the browser demo or the downloaded editor. Choose Low, turn on **Original on the left**, drag the divider and scrub the same moment. Orbit the preview to check every angle. Apply to replace the current project in one undoable step. Each level starts from the project you opened, independent of edits to the nine creative variations.

Cinematic preserves the original. Ultra, High, Medium and Low aim for 88%, 70%, 45% and 22% of the adjustable particles above one per layer. The four levels target up to 6,500 / 4,500 / 2,600 / 1,100 visible particles and 32,000 / 22,000 / 12,000 / 5,200 reserved quads. Locks, hidden layers, imported geometry, timing, sound, seed, distance settings and every layer slot are retained. Fixed costs can exceed the soft targets. Some simple or completely locked effects will look identical. Brightness is compensated for thinner sprays. High and Medium cap volume quality at medium and Low caps it at low unless a smoke layer is locked.

On a curved **Wave** or **Shader** with no imported image, change **Surface detail** to choose a fixed grid. Each hemisphere uses 96 × 12 cells at Full, 72 × 12 at Medium, 64 × 8 at Low and 48 × 6 at Compact. Medium and Low reduce unlocked curved layers. On Low, large folded petals get priority for extra rings within the same quad budget. Smaller surfaces can drop to Compact. These settings reduce actual geometry and buffer size. Compare the silhouette and fold lines when choosing a grid.

In the downloaded editor choose **Measure all five levels**. Local renders use six moments and six principal views at the strongest sampled moment. The peak screen ratio (×) includes overlapping draws. Δ counts visibly changed pixels in the union of both effects, with a 14/255 threshold on any color channel. A dash means no visible samples. MiB is the raw smoke sequence before compression. These estimates do not predict device frame rates. Inspect gameplay on your target hardware.

To ship all five choices, open the **original** in the downloaded editor, set a game ID such as `ice_hit` and choose **Export → Include 5 quality levels in game exports**. Choose Unreal, Unity or Godot. The editor builds one game library from this one project without applying a level to your original. Applying Low first would make that lighter version the new starting point. In your game, use `SelectEffect("ice_hit-low")` to pick the clip before playing. Your game chooses when to change levels. Particle distance fade still works inside each clip.

The first export uses `-cinematic`, `-ultra`, `-high`, `-medium`, `-low` in that order. Read `README.txt` for the exact keys. For keys over 38 characters the exporter keeps the first 29 characters and adds a short tag from the whole key. Each generated JSON must still fit in 64 KiB including its ID. Baked smoke data has a combined 192 MiB limit. Open the matching `Projects/<index>.tsubunova.json` and use the files under `Live/<index>/` for Live Link with one of these variants.

```sh
node scripts/export.mjs --engine unity --pipeline urp --levels examples/AstralBloom.tsubunova.json
node scripts/export.mjs --engine unity --pipeline urp --levels --previous output/base/TsubuNova.manifest.json --changes-only examples/AstralBloom.tsubunova.json
```

Extract the first ZIP into `output/base` before the second command. For updates, keep the five-level option on and supply the previous five-level manifest for the same engine, pipeline and IDs. Start a new full export when switching from a single clip to five.

In a source checkout, `npm run benchmark` compares a vortex, a projectile, a smoke column and Astral Bloom. Run `node scripts/benchmark.mjs --json` for the rows and platform details. Each local Wasm timing uses 12 warm-up calls and 60 simulation samples across six moments. The p50 and p95 times exclude rendering, GPU work and loading. `retention` is the weakest view's energy divided by the strongest. The regression tests check draw budgets and visible changes independently of machine speed.

## Fade particle detail with distance

Open **Solar Vortex**, pause it, select **Look → Enable distance fade** and try **Far detail**. The **Test distance** slider simulates the game distance without changing framing. **Full detail** restores the near preview. The test distance is temporary. The project saves the start and end distances in meters. The defaults are 8 m and 28 m. The range must fit within 0–1,000 m and span at least 0.1 m.

In Unreal, Unity and Godot the distance runs from the active effect origin to its camera. Turn off **Use Particle Lod** on the component or actor to ignore the authored range. Dense vortex, orbit, burst, fountain, rain, drift, infall, nova, arc and surge layers fade down to one quarter, rounded up, with at least twelve particles retained. Whole trails fade together. The remaining particles use the same seed, motion and forces. Sparse accents, lightning, ice, imported meshes and gas keep their geometry. For a curved surface, choose **By LOD distance** to merge neighboring cells smoothly as the camera moves away. At the far edge the runtime computes a Compact grid, keeping the original slot count for stable buffer offsets. Other surface settings stay fixed. Volume slice LOD remains independent.

The simulation skips retired trajectories and clears unused slots. Vertex buffer capacity and draw calls stay fixed. This setting is distinct from creating a smaller editable variation in **Check quality**. The quality sheet, movies and PNG atlases always use full detail. Profile the effect with your game camera.

## Find expensive layers

Open **Solar Vortex → Check quality → Performance**. The heatmap shows the busiest of the twelve samples. Orange tiles mark repeated drawing in the same region. The table ranks layers by their own peak coverage, which can occur at different moments. A layer covering half the frame twice counts as one screen. The reference renderer counts covered samples before depth rejection. The reported quad count includes geometry slots reserved for animation. Ray marching, bloom and other post effects are outside this count. For gas, the panel shows the uncompressed sequence size before cache encoding.

Choose a target and press **Create lighter version**. Compare the sheets or select the original tab to go back. Performance variations preserve timing, layer order, locked layers and hidden alternatives. They reduce particle counts, compensate some lost brightness and can lower the shared gas quality. Use **Local adjustments** separately for cropping, excessive highlights or long tails.

| Target | Enabled particles | Quads | Peak overlap | Maximum gas quality |
| --- | ---: | ---: | ---: | --- |
| Mobile | 1,200 | 6,000 | 2 screens | Low |
| Balanced | 3,000 | 14,000 | 4 screens | Medium |
| Desktop | 6,000 | 28,000 | 8 screens | High |

These are starting points. Fixed meshes, locks and overlapping surfaces may keep a result above target. Recheck the silhouette and profile the exported effect on the target device. Sampling twelve images cannot predict frame time or catch every spike.

## Try a material

Use **Add a shader** in Layers or edit the shader on a rock or imported model. Try **Metal**, **Glass**, **Lava**, **Ice**, **Liquid**, **Corona**, **Dissolve**, **Current**, **Lattice** or **Nebula**. Drag the preview to inspect the back and poles. The grain and paths follow model coordinates. Try **Detail** 1.4, **Cycles** 2 and **Highlights** 1.2. **Use my layer colors** keeps your gradient. **Restore draft** recovers the shader and colors from before you chose a swatch.

Apply the result and save. When you reopen an unchanged material its sliders are available again. Editing its code or nodes turns it into a regular custom shader. All ten materials use the existing shader language and export paths. A project still has room for eight different shader programs. Image layers and volumes use their own editors. Glass and liquid are stylized shading effects. A rock remains opaque, and the material does not simulate fluid motion or refract the game scene.

**Corona** and **Nebula** use the `facing` input on procedural shader surfaces. On a shell or folded petals it measures the absolute dot product of the local normal and the viewing direction. An edge is near 0 and a face looking straight at the camera is near 1. The players interpolate the signed value first, using one view direction across the object. Camera-facing cards read 1. A plane has a single normal. Try `float rim=pow(1-facing,3);` and orbit the preview. The tint remains independent.

**Dissolve** animates a noisy boundary over a cycle. On an opaque rock or imported mesh the material shades a dark crust. Its geometry and collision shape stay intact. Mesh studies use surface light instead of `facing`. Texture layers and gas have separate inputs. Projects using the new angle input need a player exported with 5.0 or later.

From MCP, call `tsubunova_material` with `{"material":"liquid","cycles":2}` to create a study, then try `{"material":"ice","id":"fx-…","index":0}` with the returned ID. Each call saves a separate revision. For a standalone rock, pass `"mode":"rock"` without an ID.

To rebuild the preview tiles, run `npm run docs:parts -- --materials-only`. The standard shader and Godot tests have a separate material set to keep each export below 32 shader slots. Use `npm run verify:shaders -- --materials` and `npm run verify:godot -- --materials` after setting up the compilers and engine as described in CONTRIBUTING.md.

## Connect shader nodes

Open the original [Aurora Weave PNG](../examples/AuroraWeave.tsubunova.png) to start at 3.3 seconds. Select **Silk → Edit shader → Nodes**. Pick `wave` in the menu below the graph to center that node. Change its first input from `0.49` to `0.22` and press Enter. Watch the folds narrow as you orbit the preview. Choose **Apply to project** to see the ribbon among all 13 layers. For the looping version, use **Help → Open Aurora Weave**.

Choose **Add a shader → Nodes** or open a shader, rock or smoke material and switch from **Code** to **Nodes**. Each named calculation becomes a block. Its left rows hold inputs. The right dot sends one value to any number of rows. **Output** combines red, green, blue and the fourth channel of the material. The graph edits the shader for one layer. For timing between layers, use the tracks panel.

1. Choose **Load a pattern… → Pulse**. Select the `2.5` row on `intensity`, change the number below to `4` and press Enter. Scrub and orbit the preview.
2. Choose **Angular bands** and press **+**. Use **Fit** if needed. Drag the right dot on `bands` onto the `pulse` input on `intensity`, or click the dot and then that row. You can also pick the node, input and replacement in the three menus below the graph. Choose **Number** to disconnect a row.
3. Drag a header to move a node, drag the background to pan and scroll to zoom. On the focused canvas use the arrow keys, +, − and F. **Arrange** resets positions. **Undo** and **Redo** in the node toolbar keep up to 32 changes. Loading a pattern replaces the draft. **Apply to project** commits the preview. Closing cancels it.

The main view pauses while you edit. The isolated layer plays in the preview. The first compile can take a few seconds. On WebGL 2, changing only coefficients or colors usually reuses the compiled shader. Changing the formula, the sign of a literal or the number of materials can require a new compile. Large shaders fall back to literal values when they exceed the device's uniform capacity. **Apply to project** checks the complete effect before replacing your work.

Only the shader program is saved. Reopening rebuilds the layout. Edits regenerate code without original formatting or comments. Switching tabs without edits leaves the source alone. Deleting a node resets its connected inputs to zero. Unconnected nodes are dimmed and still count toward shader limits. Loops are rejected. Edits use the same compiler and budget as hand-written shaders. After switching to **Code** and editing the text, reopening **Nodes** starts a new graph history. MCP and game exports use the same source.

## Write or generate a shader

Add a shader, select **Shell (3D)**, and try this glowing band. Its position varies with the signed depth of the surface.

```glsl
float bend = 0.23 * cos(4*a + tau*t);
float distanceToEdge = abs(z - bend + 0.15*x);
float lightBand = exp(-72 * distanceToEdge);
float halo = 0.24 * exp(-15 * distanceToEdge);
float energy = lightBand + halo + 0.16*fbm(3*x + z, 3*y - z);
return vec4(red*energy, green*energy, blue*energy, 0);
```

Drag the isolated shader preview or focus it and use the arrow keys to orbit. The editor reports the line and column of a syntax error. **Generate a custom shader** asks the selected model to write an original shader or material with the same constraints. Review its result before applying it.

| Layer | Inputs | Return value |
| --- | --- | --- |
| Shader | Chart x and y from −1 to 1, signed local depth z in radii (0 on planes), chart radius r, angle a in radians, view alignment facing, normalized time t and interpolated red, green and blue | Additive RGB plus occlusion. Set the fourth component to 0 for pure light. |
| Rock | Local x, y and z in rock radii, horizontal r and a, surface light, glow, t and tint | Opaque surface color. Use light for shading and multiply emission by glow. |
| Volume | x, y and z relative to the emitter in units of layer size, r, a, heat, density, t and tint | Particle RGB from 0 to 2 and a density multiplier from 0 to 1. Choose Low, Medium or High in Look. |

On curved meshes, x and y cover a disc shared by the two sides. Use z in the pattern to distinguish them. Each side carries half the additive emission. The shader runs on a surface. Use a volume layer when you need density inside the effect.

The language accepts scalar float assignments, arithmetic, math functions, noise and a final `vec4` return. It excludes loops, arbitrary function definitions, texture reads and reassignment. Each program has limits of 3,072 characters and 256 operations. Expensive noise calls also count toward a computation budget. Up to eight distinct programs and 12,288 source characters fit in one project. See [the parser and built-in examples](../web/shader.mjs).

## Review six views over time

In the downloaded editor select **Check quality → 6 times × 6 views**. Each of the six moments shows the front, right, back, left, top and bottom. Times follow the same event-aware samples as the quick check. Click a picture to pause there and orbit from that view. Clicking a frame on a suggested revision also applies that revision. Go back to the quick check to compare versions or tune your effect.

The coverage count tracks layers with at least one sampled time inside their active window. If a layer is missed, use its time button to inspect it. A covered window can still be invisible because of the camera, transparency or the shader. The local tuning controls handle framing, highlights and the tail separately. Loop timing is opt-in and only adjusts independent, unlocked layers by up to 20%.

The value under each time is the weakest angle divided by the strongest at that instant. The six image labels use that same reference. The measure uses squared color differences from the empty background, so 100% means the strongest angle in that row. A dim moment can have a high ratio. A blank row has no ratio and is skipped when reporting the minimum. Try Crystal Vein at 3.6 seconds and compare left with back.

A warning sign marks a sampled angle with very little contrast, a dominant billboard, a near-white area or possible cropping. For a deliberately directional slash, hide angle warnings to focus on highlights and framing. Individual samples can miss a brief flash. Review the timeline as well. The detailed pass and its cached images stay local to the open review. It does not trigger AI calls.

## Use AI and inspect results

For a variation, enable **Use current project**. For a new design, clear it. A useful prompt names a shape, palette, timing and constraints.

> Create a four-second loop of three turquoise ribbons rising around an empty center. Let fine warm sparks drift behind them. Keep the upper tips inside the frame and make the transition back to the start smooth.

**External chat** copies project instructions for use in a chat of your choice. Paste back a JSON object or a fenced JSON block. With [MCP](../mcp/README.md), a connected client can do the same work by calling local tools.

**API settings** lets you choose OpenAI, Claude or Gemini. **Test connection** requests a list of compatible models with your key. This does not submit the project. A successful listing does not guarantee generation access, image input support or sufficient credits. The editor also offers built-in suggestions. Reopen settings to check whether the key is encrypted on Windows, available for this session, or supplied by the environment. A key saved in the editor can be removed there. Removing an environment key requires changing its original environment or local `.env` and restarting.

Choosing a reference decodes it locally. An image becomes a JPEG preview. A video becomes a sheet of nine frames without audio. Direct generation sends selected inputs to the provider. The editor runs a small local check after opening a project or committing a change. Hover **Check quality** for the result. An amber indicator flags a possible problem. Opening the full report renders six moments in the top two rows and six principal views of a single instant in the bottom two. Select an image to pause at its time and camera angle.

The check starts at the strongest sampled moment. If flat shaders, flat shockwaves or ground marks are present, it can test up to two more intervals with less 3D support. It stops at the first angle warning and shows that instant in the lower rows. Otherwise the lower rows show the strongest sample.

For a warning involving flat shader or shockwave layers, choose **Try 3D shells** to compare a local variation at the same instant. Hover the button to see which layers it will change. It keeps the original project, timing and shader code. Hidden layers, ground marks and layers outside that interval are untouched. Keep the variation only if it improves the intended look.

The weakest-to-strongest percentage compares the squared pixel contrast against the empty background at those six angles. Faint sparks have less influence than the main form. A direction under 12% of the strongest view, including the angled reference, can trigger a warning. A scene made entirely of camera-facing shader planes has a separate warning. These checks sample a few frames. Intentional flashes, symmetric subjects and flat markings still require visual judgment.

The angle check uses no provider calls. AI refinement sends the project, metrics, rendered sheet and selected reference to the provider. Additional passes can cost more.

### Reproduce the full camera sweep

Run [check-views.mjs](../scripts/check-views.mjs) to measure your project with the local renderer. The following command checks 266 directions at each of three times using both perspective and orthographic cameras. The output contains 1,596 measurements. Replace the input and times to check another project.

```sh
node scripts/check-views.mjs examples/AstralBloom.tsubunova.json output/angles.csv --step 15 --times 1.2,2.7,4.8 --both
```

For Aurora Weave, sample five moments around its eight-second loop. For each moment and projection the tool divides the lowest contrast energy by the highest across all 266 views. This measures visibility. Orbit the preview to judge the shape and movement.

```sh
node scripts/check-views.mjs examples/AuroraWeave.tsubunova.json output/weave.csv --step 15 --times 0,1.8,3.3,5.4,7.9 --both
```

By default the script samples 62 directions in perspective at the instant selected by the local check. Choose a step of 90, 45, 30 or 15 degrees. Both poles are sampled once. Up to 12 distinct times are supported. A dense sweep can take several minutes on complex projects. Use a new filename or specify `--overwrite`.

Each row describes one 160 × 160 frame. `coverage` measures the fraction of pixels visibly different from the empty plate. `contrast_energy` measures squared contrast averaged over the frame. The summary compares the weakest direction to the strongest **within each time and projection**. To flag a regression, add `--min-retention 0.5` for a threshold of 50%. A result below that threshold still writes the CSV and exits with code 1. Input errors exit with code 2. Choose a threshold suitable for the design. A camera-facing card can have nearly identical brightness at every angle, so also inspect the silhouette from a moving camera.

## Export and render

In the download, open **Export → Check game compatibility**. Choose Unreal, a Unity pipeline or Godot before you start a bake. The panel checks the loaded ID and update manifest, active layers, detail levels, shader limits, linked sound sources, permission and distance settings. It lists the steps to set up the selected package. Review warnings about patches, silent mixes or removing game audio. Use its ZIP button when ready. This check runs locally and does not inspect engine installations, predict frame rates or replace testing an actual build.

The CLI’s `--plan` and MCP’s `tsubunova_plan_export` return a `compatibility` object. Use `target`, `skills` (clip count), `lens`, `depth`, `volume` and `checks`. Each check includes a stable code, level and message. Only the editor can use recordings linked in the browser.

For [PixiJS 3D](guide.md#pixi3d), select that target in **Check game compatibility** before opening the estimate. One effect may contain a skill definition (`skills`) even though input and branching are up to the host game (`playableSkills` is zero). The runtime builds geometry and simulates volumes during playback. The plan counts zero OBJ files, baked volume frames, raw bake bytes and cache hits. It still reports the peak geometry and identifies projects that use live volumes.

The PixiJS 3D runtime selects a surface table per effect. In the plan, `shaderSlots` is the maximum per effect, `shaderPrograms` counts distinct surface programs across all tables, and `shaderProgramLimit` is 256. A different material or color pair can require another program. Each project keeps its own validation limits. For Unreal, Unity and Godot, the library still shares one table of up to 32 slots.

Use **Export** to choose [Unreal Engine 5.8](../unreal/INSTALL.txt), [Unity 6](../unity/INSTALL.txt), [Godot 4.8 .NET](../godot/INSTALL.txt) or a **Flipbook**. The engine packages contain source and generated libraries. Keep each package's files together. To combine effects in one engine library, pass the files in the desired Effect Index order.

```sh
node scripts/export.mjs examples/AstralBloom.tsubunova.json examples/Stone.tsubunova.json
node scripts/export.mjs --engine unity --pipeline urp examples/AzureHelix.tsubunova.json
node scripts/export.mjs --engine godot examples/AstralBloom.tsubunova.json examples/Stone.tsubunova.json
```

To check an export from a source checkout, add `--plan`. It prints JSON without creating an output directory or running the bake. Use the same flags without `--plan` to build the ZIP.

```sh
node scripts/export.mjs --plan --engine godot --game-audio spatial --near 2 --far 20 examples/AstralBloom.tsubunova.json
node scripts/export.mjs --engine godot --game-audio spatial --near 2 --far 20 examples/AstralBloom.tsubunova.json
```

Use `--game-audio stereo` without distances for a stereo mix. The optional sound modes add `-Spatial` or `-Stereo` to the output name, before `-Patch` if present. Leave out the audio flag to keep the usual silent export. The CLI uses built-in sounds. See [game audio and update rules](#add-sound-to-a-game-library).

Without project arguments the command packages all six presets. The ZIPs are written to `output/`.

For **Unity 6**, select **Export → Unity 6**, choose **Built-in**, **Universal (URP)** or **High Definition (HDRP)**, then download the ZIP. The CLI accepts `--engine unity --pipeline builtin`, `urp` or `hdrp`. Omit the pipeline to keep Built-in. The ZIP only includes the pass for the selected pipeline. Import into a project already configured to use it. Back up earlier exports before replacing the library.

URP and HDRP draw the procedural lens without reading the background by default. To bend the scene through it, turn on **Sample Scene Color** on the effect. In URP, enable [Opaque Texture](https://docs.unity3d.com/6000.0/Documentation/Manual/urp/universalrp-asset.html) and expect only opaque scenery in the sample. In HDRP, enable **Frame Settings → Rendering → Refraction** for the camera to sample the [color pyramid](https://github.com/Unity-Technologies/Graphics/blob/52dcb5726277b769559de8bf0155f7b021bea913/Packages/com.unity.render-pipelines.high-definition/Runtime/RenderPipeline/HDRenderPipeline.RenderGraph.cs#L1083). Keep the switch off if that texture is unavailable. Bloom and exposure depend on the game camera. See the Unity 6 [render pipeline tags](https://docs.unity3d.com/6000.0/Documentation/Manual/SL-SubShaderTags.html), [URP pass tags](https://docs.unity3d.com/6000.0/Documentation/Manual/urp/urp-shaders/urp-shaderlab-pass-tags.html) and [HDRP unlit passes](https://github.com/Unity-Technologies/Graphics/blob/52dcb5726277b769559de8bf0155f7b021bea913/Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Unlit/Unlit.shader).

For **Godot**, extract the ZIP, build it with the .NET 10 SDK and open `project.godot` with Godot 4.8 .NET. Press F5 and drag to orbit. Use the arrow keys to switch effects. You can copy just `addons/tsubunova` into an existing .NET project and instance `TsubuNovaEffect.tscn`. Include `addons/tsubunova/*.bytes` in the non-resource export filters for baked volume data. The editor itself does not need Godot or .NET.

For a **Flipbook**, select an interval, 16, 36 or 64 frames, and a tile width of 128, 256 or 512 pixels. Use `Atlas.png` with straight alpha. `Atlas.json` lists frame times and UV rectangles in row-major order from the top left. Its rectangles exclude the two-pixel gutter. Disable mipmaps if neighboring cells bleed. Reopen `Project.tsubunova.json` to render a different angle.

**Trim transparent borders** reduces the texture dimensions when all frames have unused space around the center. The exporter measures the nearest nonzero alpha in any frame and removes the same even number of pixels from each edge. It preserves the pivot, all visible pixels and two pixels of gutter. An empty or edge-filling sequence keeps its original dimensions. The frame count and timing stay fixed. Read the final tile width from `Atlas.json` and the original tile width and removed pixels per edge from `trim.originalTile` and `trim.inset`. Leave trimming off for a fixed tile size.

For an MP4, install FFmpeg with libx264 support or set `FFMPEG_PATH` to the executable. Specify height as a multiple of 18 for a 16:9 frame. The last two commands freeze the effect and orbit the camera. The flower example passes through both side views at zero elevation.

```sh
node scripts/render.mjs examples/AzureHelix.tsubunova.json output/Helix.mp4 --height 720 --fps 30
node scripts/render.mjs examples/Stone.tsubunova.json output/Orbit.mp4 --height 720 --fps 30 --samples 2 --freeze 1.5 --orbit 360 --duration 4
node scripts/render.mjs examples/AstralBloom.tsubunova.json output/Bloom.mp4 --height 540 --fps 30 --samples 2 --freeze 1.2 --pitch 0 --yaw 0 --orbit 360 --duration 6
```

The renderer protects existing videos unless you pass `--overwrite`. For volume rendering on supported hardware, see the [optional GPU setup](../CONTRIBUTING.md) and use `--gpu --quality high`.

### Play exported sound in the Godot demo

In **Export → Game ZIP sound**, choose **Mono · 3D source** and set the distance where sound fades to silence. Export for Godot, extract the whole ZIP and run the preview. Press **S** to listen. Zoom the camera with the wheel, pause with Space, restart with R and switch clips with the arrow keys. Press S again to mute. Stereo uses the mixed left and right channels, independent of camera distance.

Audio is off on startup. Live Link silences baked WAV playback because edits can change timing. The controls belong to the preview scene. Your own game scene chooses when to start the WAV. Keep the JSON event sheet and credits with the source assets.

### Add sound to a game library

In the downloaded editor open **Export → Game ZIP sound**. Choose mono for a 3D source or stereo for the finished mix, then select your engine. Sound is off each time you open Export. If the previous manifest lists game audio, a warning explains how to retain it. A patch made with sound off lists those files for removal and never deletes files on disk. If any active cue uses your recording, relink its WAV in Mix first. Confirm that you may distribute the result. The browser sends the final mix to the local export service on this computer for packaging. The original recording stays in the browser. That job runs once without reusing the editor cache. Manage any extra licenses and credits for your own material.

The sound setting affects only Unreal Engine, Unity and Godot ZIPs. It never changes your project, the separate WAV or the web demo.

Call `tsubunova_plan_export` with `{"engine":"godot","ids":["solar-vortex"],"gameAudio":{"mode":"spatial","nearMeters":1,"farMeters":30}}`. The reported WAV size includes headers. Repeat `gameAudio` on the target export, including updates. Omitting it on a patch retires previously generated audio. MCP accepts only built-in sounds. Open the editor for linked recordings.

- Choose `spatial` for a point source. Use full level through the near distance and linear attenuation to silence at the far distance in metres. Values must satisfy `0.1 ≤ near < far ≤ 1000`. Choose `stereo` without distances for the mixed left and right channels.
- Import the 48 kHz, 16-bit WAVs from `Audio/`. Look up the stable `effectId` in `TsubuNova.audio.json`. Start the WAV with the effect and mirror pause, loop and stop in the game. The standalone component needs your audio player. The optional skill pool can play each signal automatically. One original mix serves every detail level. The full audio library must fit 64 MiB, including unchanged WAVs in an update.
- All times are sample frames per channel. Divide by 48000 for seconds. Cast launch and hit offsets are seek points, with null for missing or out-of-range events. Cue times are scheduled layer ranges. `tailSample` ends the last scheduled cue, exclusive, and may coincide with the clip end. Reflections or release can continue after that point. The WAV already contains every cue.
- Keep the credits and license. For multichannel production audio, use the separate 24-bit WAV export.

#### Start a game sound at impact

For example, if the current clip has `hitSample: 36000`, the hit begins 0.75 seconds into the WAV. Start the visual hit and seek the matching sound together. If the value is `null`, skip the hit. For a normal full cast, start both at zero and let them run. Triggering the sound a second time at impact would double the hit.

| Engine | Hook up one exported clip |
| --- | --- |
| Unreal Engine 5.8 | [Import the WAV](https://dev.epicgames.com/documentation/en-us/unreal-engine/importing-audio-files) and assign the Sound Wave to an Audio Component. Pass `hitSample / 48000.0` to [Play → Start Time](https://dev.epicgames.com/documentation/en-us/unreal-engine/BlueprintAPI/Audio/Components/Audio/Play). |
| Unity 6 | Assign the imported clip to an AudioSource. For [timeSamples](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AudioSource-timeSamples.html), use the closest valid sample at the [imported frequency](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AudioClip-frequency.html). At 48 kHz, use the exported sample index directly. |
| Godot 4.8 .NET | Assign the [WAV stream](https://docs.godotengine.org/en/stable/classes/class_audiostreamwav.html) to an [AudioStreamPlayer3D](https://docs.godotengine.org/en/stable/classes/class_audiostreamplayer3d.html) for a mono source or AudioStreamPlayer for stereo. Call `Play(hitSample / 48000f)`. |

Try an uninterrupted cast, then a hit on its own. Compare the transient with the flash in your game, including after import and any compression. Test pause, cancel and restart together. For a spatial mix, check that the level fades between the exported near and far distances.

### Check the cost before writing

Open **Export → Estimate game export work**. Enable the five quality levels to see the individual budgets. The maximum particle and quad counts describe the heaviest single clip in each category. OBJ files and volume frames are counted across the entire batch. Shared surface shaders count once. A raw volume estimate can exceed 192 MiB and still fit after compression. These figures do not predict frame rate, elapsed time or final ZIP size.

### Repeat a game export

Export the same effect after changing a name, marker or sound. The editor can reuse matching compressed volumes, rock OBJ files and generated shader code. The success message counts reused assets. Changes to a simulation input such as seed or timing trigger fresh work. The original 192 MiB compressed bake limit applies even on a cache hit. ZIPs, project JSON and manifests are rebuilt on every request.

Open **Export → Update a game export** to inspect or clear the editor cache. Up to 96 entries and 64 MiB of generated data are kept in process memory and discarded after five minutes without use. A second concurrent export runs in isolation. Failed or canceled jobs discard their worker. Cards and flipbooks have separate renderers. The MCP workspace has a separate cache with the same bounds. Restarting either process releases its own cache.

### Update an existing game export

1. In **Playback and camera**, assign a **Game effect ID** like `ice_hit`. Start with a lowercase letter. Use up to 48 characters from a–z, 0–9, hyphen and underscore. An empty field derives an ID from the name. Pin that ID before renaming. Older project files keep their original bytes until edited.
2. Export for Unreal, Unity or Godot. Keep the extracted ZIP as your staging folder. Its `TsubuNova.manifest.json` records the target, pipeline, IDs, slots and file hashes. Call `SelectEffect` with the ID in Blueprint, C++ or C# to restart it. It returns false and keeps the current effect on an unknown ID.
3. After editing, open **Export → Update a game export**, choose that manifest and check **Changed files only**. Choose the same engine and Unity pipeline. The browser works on a single effect. Use MCP or the CLI for multi-effect libraries.
4. Overlay the patch on the exact staged export. Review `TsubuNova.changes.json` and retire obsolete generated meshes, caches or link templates if needed. Nothing is deleted automatically. Install the updated engine folder as usual and keep the new manifest. A patch on its own cannot run. Shared libraries and shaders are replaced as complete files when changed. This reduces transfer size, not bake time.

The following commands show a two-effect library. Extract the first ZIP into `output/base` before running the second. Supplying the previous manifest preserves slot order even if the inputs are reversed. New IDs are appended. To drop an ID, switch target or resolve colliding automatic IDs, start a fresh full export and check numeric references.

```sh
node scripts/export.mjs --engine unity --pipeline urp examples/Stone.tsubunova.json examples/AzureHelix.tsubunova.json
node scripts/export.mjs --engine unity --pipeline urp --previous output/base/TsubuNova.manifest.json --changes-only examples/AzureHelix.tsubunova.json examples/Stone.tsubunova.json
```

The game manifest identifies its layout with `tsubunova.export/1`. The producer version records which application wrote the files. Starting with 4.x, a new producer major alone does not invalidate this layout. TsubuNova checks the layout, engine, pipeline, IDs and file list before any update. Keep using the original manifest. If its layout becomes unsupported, export a fresh library.

### Control an effect in a game

Export a fresh ZIP and follow its `README.txt` to install the player and matching shader. Try **Cast → Storm bolt** in the downloaded editor. Place the exported player at the caster's hand and call these methods on that instance. For a second player, try a different color and size. Each keeps its own settings.

| Method | Effect |
| --- | --- |
| `SetColor(color)` | Multiply linear RGB by the supplied values, each clamped to 0–4. Alpha is ignored. |
| `SetIntensity(1.4f)` | Increase brightness. The range is 0–16 and values below 1 also fade coverage and refraction. |
| `SetRadius(1.5f)` | Draw at 1.5 times the original size. The range is 0.01–100. |
| `SetTargetLocation(point)` | Set the world-space destination in engine units. Unreal uses centimeters. Unity and Godot use meters. |
| `Play()` | Restart with the current settings. |
| `ChargeComplete()` | Start at the authored projectile launch time of a Cast. |
| `Hit()` | Start at contact, using the linked impact branch. A miss returns false. |
| `Cancel()` | Hide the effect without destroying it. Call Play to reuse the instance. |
| `ClearTargetLocation()` | Restore the authored path while keeping the other changes. |
| `SetWeaponEndpoints(grip, tip)` | Feed two world positions to all weapon trails on the instance, after animation and before the effect tick. Use centimetres in Unreal and metres in Unity or Godot. |
| `ClearWeaponEndpoints()` | Drop the recorded movement and return to the preview swing. |
| `ResetParameters()` | Clear the target and weapon bindings and reset the color, intensity and radius multipliers to 1. |

For a charged attack, play the Cast, then call `ChargeComplete()` when your game releases the projectile. On a collision set the target and call `Hit()`. On an interruption call `Cancel()`. The two phase controls return false for unrelated clips. They jump to authored times and do not wait for game input by themselves. A paused Live Link frame takes priority. The game owns collision detection and sound playback.

The player applies changes on the next frame. For a moving destination, pass an updated point each frame. A clip marked `[Cast]` in the ZIP launches at the player origin and bends the trail to reach the target. New Casts record the role of the seal, charge, projectile and trails. Edit their paths, remove a secondary layer or reorder with links intact. The projectile and every remaining trail must still start from the end of the seal. **Export** reports disconnected paths, missing contacts and out-of-range events. A missed shot has no `Hit()` event. A copied layer is independent. In older files without roles, keep the original five layers, order and paths to preserve targeting. In other clips, each beam spans the instance origin and destination in a straight line. Radius scales its thickness. Other layers place their focus at the destination. Use a separate instance per target or call `ClearTargetLocation()` to restore authored endpoints and curves. The action keeps its original duration and hit or miss animation. Implement collisions, damage and sound in your game.

See the code examples for [Unreal C++ and Blueprint](../unreal/INSTALL.txt), [Unity C#](../unity/INSTALL.txt) and [Godot .NET](../godot/INSTALL.txt). When upgrading in Unreal, run `TsubuNova.InstallMaterial` and assign the new versioned material from the ZIP instructions.

### Preview changes with Live Link

The downloaded editor can update a running effect in Unreal Engine 5.8, Unity 6 or Godot 4.8 .NET. One local file carries numbers from TsubuNova to the game editor. This works without an account, network connection or AI provider.

1. In desktop Chrome or Edge, open the downloaded TsubuNova editor. Open **Help and shortcuts → Pulse Relay** and export it to your engine. Extract the ZIP and follow **README.txt** to install the player.
2. Put **TsubuNova.tnlive** in the root of the game project. Single-effect ZIPs include it at the top level. For a library copy **Live/0/TsubuNova.tnlive** for effect index 0, or choose the matching index. Keep just one active file per project root.
3. In **Export → Live Link**, select that copy. Check the matching-export message and choose **Allow file updates**. Your browser may also ask for write access. TsubuNova uses the handle in the current tab only. No path or handle goes into the saved project.
4. Set the opt-in control below and play the scene. For a one-shot effect, enable the control before playback or restart the instance. A linked player loops while the editor is playing. Pause in TsubuNova and drag the playhead to hold a specific time in the engine.

| Engine | File location | Preview control |
| --- | --- | --- |
| Unreal Engine | Beside the .uproject file, outside Plugins | Enable **Live Link** on the TsubuNova Effect Actor and use Play in Editor. |
| Unity | Beside the Assets folder, outside it | Enable **Live Link** on the TsubuNova Effect component and enter Play Mode. |
| Godot .NET | Beside project.godot, already in place for the single-effect demo | Enable **Live Link Enabled** on the player, or press **L** in the exported demo. |

Pause Pulse Relay at 1.38 s. Change the start color or radius of Crown. In **Graph**, move its trigger from 75% to 50% and scrub back to 0.60 s to see the difference. The player polls the file about eight times per second. Updates include colors, size, glow, lifetime, radius, height, turns, spread, gravity, offset, resolved delays, existing trail lengths and force values. Realtime playback uses each player's own clock, speed and camera. Scrubbing sends time directly.

**Confirm receipt (optional).** Export the game project again with v4.3 or later. Copy the matching `TsubuNova.tnack` next to `TsubuNova.tnlive`. While linked, open the **Live Link** badge and choose **Select receipt file**. The browser only reads this second file. The game editor validates each update and replaces the matching 36-byte receipt. A check mark confirms the latest request ID and frame checksum, even if a new edit repeats an old value. It does not verify the rendered image. No network port is used. A missing or read-only receipt can leave the display waiting. Check the editor is running and both files came from the same export.

Click the badge and choose **Stop updates** before closing the tab or sharing the project. This marks the file inactive so enabled players return to the exported values. If the tab closes unexpectedly the file can keep its last values. Disable the control in the engine, or replace the file with the original inactive copy. Keep both files out of source control and packaged games. The readers are editor-only.

- **Changes that need a new export** include project or layer renames, layer order, visibility, motion, particle count, adding or removing trails, project settings, motion paths, keys, shaders, textures, meshes, adding forces and changing collision geometry. An incompatible edit pauses updates. Undo it or stop, export and install the new assets. Reopen the player after rebuilding its scripts.
- **Preview limits** include one connected file per tab. All enabled instances of a matching clip in that project can read it. They use the live particle fallback for smoke while linked. Sound, baked volumes and scene objects stay outside the link. Export again to keep the final settings in the game build.
- If the file is missing, changed by another writer, or access is denied, stop other writers, restore the file if needed and select it again. A mismatched export, a bad checksum or a packet outside the supported bounds cannot replace an engine clip.

### Smooth a transparent atlas

In **Export → Flipbook**, **Edge smoothing** at 2×2 averages four samples of brightness and coverage before tone mapping. **Motion blur** takes two or four centered samples across half a frame. Fast sparks leave short streaks. These options keep the same tile size and two-pixel gutter. Combining both can take up to 16 samples per pixel. Leave both at their defaults for the fastest export. When enabled, `Atlas.json` records the settings in `sampling`.

## Reproduce particle contacts

Open [Ember Cascade](../examples/EmberCascade.tsubunova.json) or use **Help → Open Ember Cascade**. Select **Cinders → Forces**, pin A, and change **Sphere radius** from 40 to 0. Scrub back to 2.9 seconds and orbit. **Guides** shows the sphere and floor only in the editor. The sphere is a manually positioned collider in effect space. Moving a mesh does not move this collider. The floor and sphere affect particle centers, so sprite edges can overlap a surface.

Wind, signed radial pull and swirl are accelerations in cm/s². Drag is in inverse seconds. Pull and swirl fade with distance. The field center also positions the sphere. The fixed integration grid uses 24 to 72 steps per particle lifetime. A trail samples the same trajectory as its head. With only the floor and sphere, the solver sweeps to the first contact per step and projects remaining overlap out of the colliders. Very long, fast paths can lose detail. Use shorter lifetimes and fewer particles when tuning expensive effects. Rebuild with `npm run build` after changing [the shared solver](../core/forces.inc) and compare C++, Wasm and the managed runtime with `npm run verify`.

### Deflect sparks with a wall or a mesh

In **Ember Cascade → Cinders → Forces**, select **Ramp**. A short amber wireframe marks a two-sided surface. Try **Pitch (Y)** at −90° for a platform or −45° for a slope. Adjust **Surface Z**, **Bounce** and **Friction**, then orbit or scrub the contact. **Wall** starts vertical. **Extent** sets the half-width and half-height. A layer can use one of these surfaces alongside its infinite floor and sphere. Changing a wind preset keeps the surface. **Remove surface** leaves the other forces intact.

**OBJ / GLB** replaces the surface with static triangles. The editor uses Z up for OBJ and Y up for GLB. Adjust roll, pitch and yaw in that order, then place the center. The import normalizes the farthest vertex to **Extent**. Only compressed positions and triangle indices stay in the project. No filenames, materials or references are required. The guide is editor-only. The collision behavior follows the effect in Unreal, Unity and Godot. The solver works in local effect coordinates and has no access to game-scene objects, skinned animation, or the physics world.

- Use a static model up to 4 MiB, 2,048 vertices and 3,072 triangles. Projects still have a 64 KiB JSON limit.
- All surfaces together can have up to 4,096 triangles. Add up particle count × collision triangle count for each layer and keep the total at or below 524,288. A simple collision proxy lets you keep more sparks.
- Each simulation step sweeps particle centers on both sides of the triangles and resolves up to three contacts. Sprite edges may overlap, and very fast particles bouncing inside narrow gaps can escape. Avoid starting a particle directly on a face.
