# Contributing to TsubuNova

Start with the [editor](README.md) and the [authoring guide](docs/authoring.md). A checkout contains everything needed to run the editor and the stdio server with Node.js 22.15 or later. A normal editing session requires no package installation.

## Pull requests

Create a topic branch from the latest `main` and open a pull request for every change. Keep the branch up to date, resolve review conversations and wait for the Linux and Windows checks plus **Dependency review** before merging. GitHub removes the merged topic branch automatically. Use a new branch for the next change.

The repository owner can merge their own pull requests once the checks pass. Every other author, including Dependabot, needs a GitHub **Approve** review from @HarukiExplorer on the latest commit. A comment or an approval of an older commit does not count. The **Owner approval** check runs again when a review is submitted or dismissed.

For a contribution, **Review instructions** explains why **Owner approval** can show as expected until a review arrives. Pushing another commit requires a fresh approval. Allow any pending fork workflows after inspecting the changes. Use **Squash and merge** once all required checks pass.

Dependabot checks npm and GitHub Actions weekly. Keep actions pinned to a verified full commit SHA with a release comment. The editor ships a bundled MCP server. If an npm update changes its contents, run `npm ci --ignore-scripts` and `npm run build:mcp`, then include the updated `mcp/sdk.mjs` and `mcp/THIRD-PARTY.txt` in the same PR. CI checks both generated files against the lockfile.

For each update, revise [English](README.md), [日本語](docs/README.ja.md), [简体中文](docs/README.zh-CN.md) and [한국어](docs/README.ko.md) in the same PR. Explain what a player or artist can do, give a short example and mention limitations. Keep the quick starts short. Link to a task in the [English](docs/guide.md), [Japanese](docs/guide.ja.md), [Simplified Chinese](docs/guide.zh-CN.md) and [Korean](docs/guide.ko.md) guides for detailed instructions. Keep the same section IDs across languages. Match the labels in each interface. Use the same downloads, examples and artwork across languages. Keep promotional videos and production files outside this repository and its releases.

## Development setup

From the repository root, install the locked development tools and run the offline tests. Provider tests use simulated responses. Do not put real API keys in fixtures, screenshots or bug reports.

```sh
npm ci --ignore-scripts
npm test
npm run test:mcp
npm run check:release
```

The MCP test launches a local stdio server with the official client, enumerates its tools and checks a PNG preview. It does not register the server in your AI clients. To work on the editor, run `npm start`, open [the local page](http://127.0.0.1:4317/) and reload after source changes.

## Check JavaScript

Run `npm run lint` and `npm run typecheck` after installing the locked development dependencies. CI runs both on Linux with Node 24. Neither command changes the editor or adds a build step for users.

Oxlint catches undefined names and unused bindings in `lib/`, `web/`, `demo/`, `scripts/`, `test/`, the local server and the handwritten MCP entry points. Prefix an intentionally unused positional argument with `_`. Keep the generated SDK out of lint.

TypeScript checks JavaScript without emitting code. Start with the editor asset list, export cache, performance reports and sample planning in `lib/`. To cover another library module, put `// @ts-check` on its first line, describe input and return types in JSDoc, and run the two checks and its tests. The remaining modules are not yet type-checked.

## Check the local editor

After the development setup, run `npm run test:coverage` to run the Node suite with V8 coverage. See `coverage/lcov.info` for line data and `coverage/summary.md` for application modules that never appeared in the report. Percentages only cover measured files. These checks exclude the generated MCP bundle and translation catalogs.

Install Chrome and run `npm ci --prefix demo --ignore-scripts`, then `node demo/check-editor.mjs`. CI runs this on Linux with Node 22 and Windows with Node 24. The separate [static demo test](#check-the-web-demo) runs on Linux with Node 24.

The desktop test uses two temporary browser profiles. One checks the MCP list, projectile and flipbook controls, shader cancellation, editable PNGs, collision surfaces and reusable parts. The other checks sound with synthetic audio, Live Link, camera views, quality levels and game updates. Both block off-site requests. No personal library or provider key is needed.

See `coverage/editor.md` for Chrome function counts in each profile. The denominators describe the functions V8 reported for that run. A call confirms that a panel ran, without proving that every control or branch works. If you add a new `*-panel.mjs`, exercise it in one of these sessions and assert a visible result or inspect a saved file. CI requires at least one function call in the main module and each served panel.

Add public browser files to the [editor allowlist](lib/editor-assets.mjs) once. The local HTTP server and release builder both use it. Run `node --test test/editor-assets.test.mjs` to follow imports, literal dynamic imports and CSS references from the desktop page and workers. Check computed asset paths separately. Keep source-only files in the [release inventory](scripts/release-files.txt).

## Check the managed export

With the .NET 10 SDK, run `dotnet build test/managed/TsubuNova.Managed.csproj -p:RestoreLockedMode=true`. The project compiles the simulation shared by Unity and Godot, the Godot preview, Live Link and the C# test probes. It uses the official GodotSharp and Godot.SourceGenerators packages from NuGet.org. If you already use a local Godot feed, add `--source https://api.nuget.org/v3/index.json --packages .build/managed-packages` to isolate the signed packages.

After changing the C# export, run `npm run build:managed` and commit any fixture changes. The small fixture comes from an actual preset export so tools that inspect the checkout before a build can also see the generated types. Keep the two locked packages aligned with the [exported SDK](godot/TsubuNovaPreview.csproj.in). Update their versions together and run `dotnet restore test/managed/TsubuNova.Managed.csproj --force-evaluate` when upgrading.

This checks compilation only. The Unity component still needs UnityEngine and the Unreal module rules need UnrealBuildTool. Keep those rules in `UnrealBuildTool.Rules` so the module class leaves the `TsubuNova` namespace available to the C# exports. Use the engine checks below for runtime behavior. The test project and its NuGet dependencies are not part of the editor downloads or game exports.

## Check the web demo

Run `npm ci --ignore-scripts`, then `npm run build:demo`. Each build prints a fresh directory under `.build`. Serve only the printed `public` folder at the root of a local HTTP server. Open `/#weave`, orbit the preview and export an editable PNG. The checked bundle contains just the browser editor, public examples, media and notices. It has no local API, hosted AI or storage service.

To test with the pinned Cloudflare tools, use Node 24 and run `npm ci --prefix demo --ignore-scripts`. With Chrome installed, run `node demo/check-browser.mjs`. You can also run `npm exec --prefix demo --offline -- wrangler dev --local --config .build/demo-XXXXXX/wrangler.json` with the directory from your build. Keep credentials out of the checkout.

The [Test workflow](.github/workflows/ci.yml) checks the demo without secrets on pull requests. Only a push to the upstream `main` can publish after the editor matrix passes. The GitHub environment `cloudflare-demo` must restrict deployments to the `main` branch and supply `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` to the deploy step. The account needs a registered [workers.dev subdomain](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) and permission to create the Worker and [upload its assets](https://developers.cloudflare.com/api/workers/assets/upload/methods/create-session/). No DNS changes, custom domain or Worker script are required.

The first deployment reserves `tsubunova-demo`. Later runs check the site's identifying header before updating it and skip uploads when the files match. The public verification step compares the published assets with the build without sending credentials. If onboarding or an expired token blocks a deployment, fix the environment and rerun the failed job on the current `main` commit.

## Where to make a change

| Area | Source |
| --- | --- |
| Editor sound previews | [Cue selection and playback](web/sound.mjs), [audio credits](web/SOUND-CREDITS.md), [tests](test/sound.test.mjs) |
| Editor, camera, timeline and controls | [web/main.mjs](web/main.mjs), [web/views.mjs](web/views.mjs), [web/curves.mjs](web/curves.mjs), [web/studio.css](web/studio.css) |
| Schema, timing and shader language | [web/project.mjs](web/project.mjs), [web/timing.mjs](web/timing.mjs), [web/shader.mjs](web/shader.mjs) |
| C++17 simulation and shared sources | [TsubuNovaCore.h](unreal/TsubuNova/Source/TsubuNova/Public/TsubuNovaCore.h), [core](core/preview.cpp), [spatial generator](scripts/spatial.mjs) |
| Camera angle checks | [Local diagnostics](lib/quality.mjs), [offline sweep](scripts/check-views.mjs), [surface tests](test/surfaces.test.mjs) |
| Image and volume rendering | [web/renderer.mjs](web/renderer.mjs), [web/volume.mjs](web/volume.mjs), [WebGPU kernels](web/gas.wgsl) |
| Editor server and provider adapters | [server.mjs](server.mjs), [lib/ai.mjs](lib/ai.mjs), [lib/settings.mjs](lib/settings.mjs) |
| MCP and revision storage | [mcp/server.mjs](mcp/server.mjs), [lib/workspace.mjs](lib/workspace.mjs) |
| Game packages and flipbooks | [lib/export.mjs](lib/export.mjs), [lib/flipbook.mjs](lib/flipbook.mjs), [Unreal](unreal/INSTALL.txt), [Unity](unity/INSTALL.txt), [Godot](godot/INSTALL.txt) |

### Local parts

[The library](web/parts.mjs) composes ordinary project layers from presets and [the collections](web/collections.mjs). Author new curved materials in [patterns.mjs](web/patterns.mjs). Use [recipes](web/recipes.mjs) to combine existing parts with independent transforms. Only use base parts in a recipe. Add labels in all four catalogs. Include an editable example for each new part. Keep its silhouette, motion or material distinct from the rest of the collection. Run `npm run docs:parts` after changing presets or parts to regenerate both the preset strip and the parts atlas and `npm run verify:parts` to check each item at its catalog time from six directions and at the editor's sampled times. The same command checks every combination for jumps, loop seams and cropping with the editor's quality checks. The detailed measurements are saved to `.build/part-views.json`.

### Playable skill examples

Start with an original project in **Playtest**. Apply the sample, edit the layers and save a copy. Include a stable lowercase effect ID, an English description, charge duration and a short sequence of inputs in your PR. Use only artwork and audio you can redistribute under the project terms. Leave out private audio references, unpublished layers and provider settings. Do not add promotional clips.

For built-in examples, keep the six event routes editable. Put timing and sound in [the profiles](web/skill-styles.mjs), surfaces in [the shader set](web/skill-surfaces.mjs) and reactions in [the impact layers](web/skill-impact.mjs). Check a tap, a full charge, cancellation and all three contacts from the front, side and above. Test with sound off first. Add translated titles and descriptions, then run `node --test test/skill.test.mjs test/playtest.test.mjs` and `npm run docs:parts -- --skills-only`. The offline Parts download uses the same projects and portraits. Keep its ordinary parts list separate from the skills list.

### Generated files

- `npm run build` needs Clang with the WebAssembly linker. Set `CXX` to a suitable `clang++` executable if automatic discovery fails. The build synchronizes spatial, [surface](core/surface.inc) and animation sources, derives GLSL and Unreal shader fragments from the Unity includes, and compiles both Wasm kernels.
- `npm run build:mcp` uses esbuild to regenerate the SDK bundle and [third-party notices](mcp/THIRD-PARTY.txt) from the locked dependencies.
- `npm run docs:gallery` uses the local renderer and FFmpeg to rebuild the [README](README.md) animations and downloadable preset snapshots. Set `FFMPEG_PATH` if needed. To rebuild a single clip, run `node scripts/gallery.mjs solar-vortex`. Keep the same image paths in all languages.
- The [showcase](docs/media/showcase.gif) is a silent gallery of five custom shader studies. Keep it separate from the editable gallery downloads and promotional footage. Use local editor output, crop out any private UI and check motion and contrast after GIF compression.
- [The editor walkthrough](docs/media/studio.gif) is a separate browser capture. Use a clean local session with English labels. Choose **Parts** → **New effect** → **Combinations** → **Moon Garden**, enable **SE**, drag the preview and apply. Orbit the camera, then press **V** → **Load sample views** → **Play camera move**. Open **Export** when the camera stops. Check the recording for personal data. Keep [Moon Garden](examples/MoonGarden.tsubunova.json) in sync.

Include generated files when their source changes. If you change the surface tessellation, update the quad budget in `web/project.mjs` and run [the multiview tests](test/surfaces.test.mjs). Avoid hand-editing generated shader or SDK code.

### Verification for rendering changes

Use a C++17 compiler such as Clang for the native comparison. `npm run verify` passes `-ffp-contract=off` only when compiling `test/compare.cpp`. Wasm rounds the multiply and the add separately. A small check at startup catches fused arithmetic before the vertex comparison starts, including on Apple Silicon. Keep the absolute difference below 0.005. The flag leaves game builds and the shipped Wasm unchanged.

```sh
npm run verify
npm run verify:shaders
npm run verify:shaders -- --skills
npm run verify:shaders -- --impacts
```

The Linux Node 22 and Windows Node 24 jobs run `npm run verify` on every pull request. The first command compares native C++ and WebAssembly simulation output and checks baked volume playback. On Windows it also checks C# using the .NET Framework compiler. The second command uses DirectX Shader Compiler. Set `DXC` to its executable if necessary. These checks do not launch Unreal Engine or Unity. When testing in an engine, report the version, render pipeline and any differences in exposure or bloom.

To also compile both stages of the exported URP and HDRP shaders, set `TSUBUNOVA_SRP_ROOT` to a local Unity 6 Graphics source checkout with the Core, Universal and High Definition package folders inside `Packages/`, then run `npm run verify:shaders`. This uses DXC with the D3D11 headers. Check ShaderLab import, the active pipeline and refraction with a scene in Unity separately.

For a Unity 6 scene check, use an empty project for each pipeline. From the repository root run the following with `builtin`, `urp` or `hdrp` to match that project.

```sh
node scripts/export.mjs --engine unity --pipeline urp --game-audio spatial examples/AstralBloom.tsubunova.json examples/Stone.tsubunova.json
```

1. Extract the ZIP printed by the command. Follow its README to copy `Assets/TsubuNova`, add the effect at the origin and aim the camera from (0, 1, -4). Check the console for C# or shader import errors.
2. Play index 0, orbit the petals from the side and above, then play index 1 and check the facets on Crystal Vein. Run each pipeline with matching camera and exposure settings. Compare against the same JSON files in TsubuNova.
3. Import `Audio/Clip0.wav` separately. [Connect the sound](docs/authoring.md#add-sound-to-a-game-library), restart it with index 0 and check the level at the near and far distances. Report the pipeline and Unity version when submitting results.

For the pooled sample, export Thunder Lance with spatial audio. Follow `unity/INSTALL.txt` to create two prefabs and confirm their names are distinct. Place one in front of the camera and enable sound after importing the WAV. Play the example, interrupt a charge and confirm that a late collision cannot end the next shot. On Windows, `npm run verify` also compiles and exercises the shared managed controller without Unity.

On Windows with Unreal Engine 5.8 and its C++ toolchain installed, set `UE_ROOT` to the absolute installation folder containing `Engine`, then run `npm run verify:unreal`. It creates a temporary project in `.build` with Astral Bloom, a rock and smoke test, a targeted Helix Beam, a lightning Cast, a socket sweep, a material study and Thunder Lance. UnrealBuildTool builds both modules for Development Editor. Two unattended editor launches check that `TsubuNova.InstallMaterial` saves the expected asset and preserves its exact bytes on reload. This default test uses NullRHI.

With D3D12 available, run `npm run verify:unreal -- --render`. This adds a test-only capture component to the temporary project, compiles shaders, renders seven PNGs without a visible window, checks the warm rock and smoke for cyan slice artifacts, verifies both beam endpoints and exercises the Cast controls and tests skill cues and pooled audio with sound output disabled. The first run can take several minutes. Inspect `Clip0.png` through `Clip6.png` under the printed folder.

Use `npm run verify:unreal -- --impacts` for a separate D3D12 run with the ten editable impact examples. It captures each chosen contact from three directions and checks that each view is visible and distinct. The probe warms up each view before saving `Clip0.png` through `Clip29.png`.

Add `--cook` to include `/Game/TsubuNova` in the Windows cook and verify the material file and its entry in the runtime asset registry. This optional step uses the local shader cache and can take several minutes. Add `--shipping` to compile a separate minimal Win64 Shipping game without the editor and check its build receipt for the volume data and skill audio tracks. These checks do not package or launch the Shipping game. Verify Live Link and packaging in your game. Neither the engine nor its output is distributed.

For a Godot smoke test, set `GODOT_DOTNET` to a Godot 4.8 .NET executable and install the .NET 10 SDK. Run `npm run verify:godot` to build a temporary project, boot its preview and check the mesh and baked volume data from three directions. The standard run also aims a beam at two world points after moving, rotating and scaling its parent. It loads the exported mono tracks using a dummy audio driver, checks Cast sample offsets and exercises pause, resume and mute. It also opens the exported preview scene and checks the S, L, Space, arrow and restart shortcuts. Add `-- --skills` to instantiate the GDScript sample and test pooled contacts, slot reuse and the exact ground cue sample count. Use `-- --impacts` to repeat the skill checks with the ten impact examples. Add `-- --levels` to check the shared stereo track across the five levels. Add `-- --render` on a machine with a display to save and check rendered frames in the printed directory. For Sakura Drift, the check counts isolated dark pixels surrounded by bright petals from three directions. Inspect the PNGs if more than 3% of interior samples are dark.

For an optional WebGPU comparison, install the test backend locally and run the hardware check.

```sh
npm install --no-save --ignore-scripts webgpu@0.6.2
npm run verify:gpu
```

## Localization

Edit [English](web/locales/en.mjs), [Japanese](web/locales/ja.mjs), [Simplified Chinese](web/locales/zh-CN.mjs) and [Korean](web/locales/ko.mjs) together. Keep message keys and named placeholders consistent. Use `tr` when a message is displayed, especially in long-lived panels. Never translate project data, shader source or MCP identifiers in place. Check the language menu, labels and tooltips, and confirm a typed prompt survives a switch.

## Release cadence

Summarize changes for users under **Unreleased** in the [changelog](CHANGELOG.md). When preparing a release, move those notes under its version heading and add the release date in UTC. Use small commits and reviewable feature PRs. Group related improvements into one release. Keep the current release number during development and describe the changes for main in all four READMEs. After the combined checks, update the version and the release highlights once in a dedicated PR. An urgent fix may warrant its own release.

Project, view, card, portable project, pack, game manifest and runtime formats are versioned independently of application releases. Preserve existing payloads and IDs on read. When a format changes, add a compatibility test with a previous export and a rejection test for unsupported data.

## Verify a download

Download [SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt) and the ZIP from the **same** [GitHub release](https://github.com/HarukiExplorer/tsubunova/releases). For an older release, use its own checksum file. Before extracting, compare the full SHA-256 value with the line for that filename.

| System | Example |
| --- | --- |
| Windows PowerShell | `Get-FileHash -Algorithm SHA256 .\TsubuNova-Windows-x64.zip` |
| macOS | `shasum -a 256 TsubuNova-Node.zip` |
| Linux | `sha256sum TsubuNova-Node.zip` |

For releases built by [Release downloads](.github/workflows/release.yml), you can also check which repository, workflow and tag produced each file. With a current, authenticated [GitHub CLI](https://cli.github.com/), replace `vX.Y.Z` with the release tag and use the name of the ZIP or `SHA256SUMS.txt`.

```sh
gh attestation verify TsubuNova-Node.zip --repo HarukiExplorer/tsubunova --signer-workflow HarukiExplorer/tsubunova/.github/workflows/release.yml --source-ref refs/tags/vX.Y.Z
```

If a digest differs or an expected verification fails, stop and check the release and filename. Releases through v4.6.0 predate this workflow and have no build attestations from it.

## Prepare downloads for GitHub Releases

Before tagging, update the package and lockfile, [runtime version](lib/version.mjs) and Unreal plugin descriptor together. Update the short release highlights in all four READMEs, including the new `v<version>`. The release check verifies version numbers, download links and gallery references.

For a local rehearsal, use a clean checkout of the reviewed commit and run `npm run package:release`, then `npm run verify:downloads`. The builder replaces matching files in its output folder. The verifier rejects unexpected files, invalid archive paths, incorrect versions and checksum differences. The builder writes four ZIPs and `SHA256SUMS.txt` under `output/release/`. The command renders one flipbook for each combination locally, which can take several minutes. Only the Windows bundle needs external files. The release script downloads the official Node.js executable and its license on first use, verifies their pinned SHA-256 values and rechecks cached files on every build. An offline build can prepopulate `.build/node-v24.24.0-win-x64/` with `node.exe` and `LICENSE`.

When upgrading Node.js, update the version and both hashes in [the build script](scripts/distribute.mjs). Compare the Windows x64 binary against [Node.js checksums](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) for the chosen version. On Windows verify the OpenJS Foundation signature with `Get-AuthenticodeSignature`. Include the matching [Node.js license](https://github.com/nodejs/node/blob/v24.24.0/LICENSE).

1. Extract to empty folders. Start the Windows download with `TsubuNova.cmd` and the Node download with `node server.mjs`. Confirm Parts, MCP and each export work without installing dependencies. Set `TSUBUNOVA_NO_OPEN=1` to keep the Windows launcher from opening a browser during a smoke test.
2. Open the parts catalog, load a JSON file and check the flipbook timing, transparency and grid against the included manifests. The flipbook ZIP includes a contact sheet in `Preview.png`. When the combinations change, copy the regenerated sheet to [docs/media/combinations.png](docs/media/combinations.png) and review it before merging.

### Build and review a draft

- **Before tagging**, move the release notes from Unreleased into a dated `## [vX.Y.Z](https://github.com/HarukiExplorer/tsubunova/releases/tag/vX.Y.Z)` heading in [CHANGELOG.md](CHANGELOG.md). Merge the version PR and wait for the full **Test** run on the resulting tip of `main`, including the demo check.
- **To rehearse**, run [Release downloads](https://github.com/HarukiExplorer/tsubunova/actions/workflows/release.yml) manually. Changes to this workflow, the catalog, the download builder or its verifier also trigger a rehearsal on a PR. Both paths build and transfer the four ZIPs and checksum file with read-only permissions. The Actions artifact expires after one day. Neither path creates a release or an attestation.
- **To prepare a draft**, the owner pushes a new `vX.Y.Z` tag at that tested commit. The workflow checks the tag against the package version and changelog, runs the release checks, builds from a fresh checkout and tests every ZIP. Separate jobs attest all five files, verify the provenance and create a **draft** with generated notes. They download the same artifact by ID and never execute project code.
- **Before publishing**, check the draft's tag, notes and five asset names, [verify the downloads](#verify-a-download) and repeat the smoke tests above on the actual downloads. Publish manually on GitHub. Keep the asset names stable for README links.
- **If a run fails**, inspect its logs. For a transient failure before draft creation, rerun the failed job while the artifact is available, or rerun all jobs after it expires. Check that the tag and tested `main` tip still match. A moved tag or an existing draft or release stops creation. Inspect any incomplete draft before deciding how to recover. Never overwrite a published release, move a public tag or upload a used installation.

## Prepare a source ZIP

```sh
npm run check:release
npm run package
```

Only paths in [the release inventory](scripts/release-files.txt) and [the editor allowlist](lib/editor-assets.mjs) go into `output/TsubuNova-<version>.zip`. Check the extracted copy. The package command prints its size and SHA-256 digest. Keep credentials, local revisions, caches and exports out of commits. Review the actual staged changes separately before publishing to GitHub.

When submitting a change, explain the visible behavior and include the checks you ran. For a visual change, include a reproducible project and the camera settings. See [Security](SECURITY.md) before sharing a sample or reporting a sensitive issue.

## Optional local audio checks

With the optional Stable Audio Python environment, run `python -I -B test/stable_audio_test.py` to check short clips, stereo alignment and overload handling with synthetic samples. It uses NumPy only, without model downloads, a GPU or credentials.
