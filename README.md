# TsubuNova

**English** · [日本語](docs/README.ja.md) · [简体中文](docs/README.zh-CN.md) · [한국어](docs/README.ko.md)

TsubuNova is a local 3D visual effects editor. Build an effect in the browser, inspect it from any angle, and export it as an Unreal Engine C++ plugin, Unity C# assets, a Godot .NET scene, or a transparent PNG flipbook. The editor runs without a game engine or Blender.

![Combining three parts, orbiting the effect and opening Export in the browser](docs/media/studio.gif)

Try [Moon Garden](examples/MoonGarden.tsubunova.json), the five-layer effect in this recording. Set **Stardust** brightness to **0.6×** to match the preview.

## Sample effects

| **[Astral Bloom](examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](docs/media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![Animated blue and gold petals viewed from a moving camera](docs/media/astral-bloom.gif) | ![Golden ribbons rising through orange sparks](docs/media/solar-vortex.gif) |
| **[Crystal Vein](examples/Stone.tsubunova.json)** | **[Spirit Bloom](docs/media/spirit-bloom.tsubunova.json)** |
| ![A rotating view of blue crystal veins on basalt](docs/media/crystal-vein.gif) | ![Turquoise particles arcing out of a fountain](docs/media/spirit-bloom.gif) |

Each animation was rendered in TsubuNova. Select a title to open its project JSON. Download the raw file and drop it into the editor. Astral Bloom orbits while the petals move. Crystal Vein shows a camera orbit around a paused mesh.

<details>
<summary>Check a frozen flower from six directions</summary>

At 1.2 seconds the upper row shows front, right and back. The lower row shows left, top and bottom.

![Six views of Astral Bloom at the same moment](docs/media/astral-views.png)

[Repeat the 266-direction check](docs/authoring.md#reproduce-the-full-camera-sweep) with this sample or your own project. The command writes one CSV with a row for each camera angle, time and projection.

</details>

## Start the editor

Use Node.js 22.15 or newer and a browser with WebGL 2. The repository includes the compiled WebAssembly kernels and MCP runtime. You can start with a fresh checkout or an extracted ZIP.

```sh
node server.mjs
```

Open [127.0.0.1:4317](http://127.0.0.1:4317/). On Windows, double-click [TsubuNova.cmd](TsubuNova.cmd) to start the server and open the editor. Press Ctrl+C in the terminal to stop it.

English is the default. The language menu in the header also offers 日本語, 简体中文 and 한국어. Your choice stays in the browser.

## Try an effect

Open **Parts** to combine 120 built-in effects across 14 categories, without an API key. Choose **New effect**, add **Silk Bloom**, **Violet Rings** and **Stardust**, then drag the preview to orbit. Select **Apply** to edit the five resulting layers.

For a finished effect, choose **Combinations** in the category menu. Each of the 24 examples loads its parts with separate controls.

1. Open [Astral Bloom](http://127.0.0.1:4317/#shader) with the server running, or choose one of six presets. Drag to orbit, scroll to zoom, and press Space to pause.
2. Select a layer. Change its colors, edit a shader, or use **Timing & curves** to link layers and animate values.
3. Shader and shockwave layers use 3D surfaces by default. In **Surface**, choose **Shell (3D)** or **Petals (3D)** and adjust **Depth**. Use **Plane (2D)** for a flat mark.
4. **Check quality** shows six moments and the same instant from six angles. Select a frame to inspect it. If an angle warning involves a flat shader or shockwave, try a 3D variation and compare it with the original.
5. **Save** downloads a `.tsubunova.json` project. Save a copy before switching projects. The browser autosaves the latest edit. **Open** also accepts older `.flux.json` projects.
6. Choose **Export** and select a target. Each ZIP includes the editable project so you can reopen it and export for another target.

| Target | What you get | Setup |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ plugin and material installer | [Unreal guide](unreal/INSTALL.txt) |
| Unity 6 | C# component and shaders for the Built-in Render Pipeline | [Unity guide](unity/INSTALL.txt) |
| Godot 4.8 .NET | Reusable 3D scene, spatial shader and orbit preview (.NET 10 SDK) | [Godot guide](godot/INSTALL.txt) |
| Flipbook | Fixed-view RGBA PNG atlas with JSON frame timing | [Authoring guide](docs/authoring.md) |

## Work with AI

- **Codex or Claude via [MCP](mcp/README.md)** — Your client’s model can create, preview, compare and export projects through the local server. TsubuNova needs no provider API key for this workflow. Use **MCP** in the editor to share a revision with the client on the same computer.
- **External chat** — Copy the generated instructions into a chat and paste the returned JSON into TsubuNova.
- **Direct API** — Choose OpenAI, Claude or Gemini in **API settings**. Select a model and enter a key. You can use a key for the server session or opt into Windows user encryption. The [environment template](.env.example) is another option.

Direct generation sends the prompt and selected inputs to the provider. AI review also sends rendered frames and can incur additional charges. You can edit, run local checks and export offline without a key.

## Project resources

- [Authoring, shaders and rendering](docs/authoring.md) · [Azure Helix example](examples/AzureHelix.tsubunova.json)
- [MCP setup and tool reference](mcp/README.md) · [Development and testing](CONTRIBUTING.md)
- [MIT license](LICENSE) · [Bundled dependency notices](mcp/THIRD-PARTY.txt)
