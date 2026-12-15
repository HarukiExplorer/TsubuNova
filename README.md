# <img src="web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

**English** · [日本語](docs/README.ja.md) · [简体中文](docs/README.zh-CN.md) · [한국어](docs/README.ko.md)

TsubuNova lets you create 3D visual effects for your game in a browser on your computer. Wrap a crystal in lightning, make a flower bloom inside a ring of light, or turn a splash into a sprite animation.

**You can build, preview and export offline.** No coding, API key, game engine or Blender is required to create effects. Bring the result into Unreal Engine, Unity or Godot, or use a transparent PNG sprite sheet.

**[Download for Windows x64](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS and Linux (Node.js)](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [All downloads](https://github.com/HarukiExplorer/tsubunova/releases/latest)

## What you can do

| I want to… | Try this |
| --- | --- |
| Create a spell or shield | Pick from 120 parts in 14 categories, or start with one of 24 combinations. In **Storm Engine**, delay the lightning so the crystal appears first. |
| Make a hit feel more powerful | Time a shockwave to the moment a shell breaks. Link the sparks to the end of the flash and use curves to fade them out. |
| Add atmosphere to a scene | Mix drifting petals, rain or glowing embers. Combine a 3D rock with moving smoke and inspect the smoke as it moves. |
| Check how an effect looks in play | Pause at the moment of impact, orbit the effect and compare six views. Spot a pattern that disappears when seen from the side. |
| Ask AI for a variation | Describe the change in your own words. Use Codex or Claude via MCP to preview and compare versions, then finish the details yourself. |

![Combining three parts, orbiting the effect and opening Export in the browser](docs/media/studio.gif)

*In the editor, combine three parts, adjust the stardust, then rotate the camera around [Moon Garden](examples/MoonGarden.tsubunova.json).*

## Start the editor

- **Windows x64** — Extract the entire ZIP to a local folder. Double-click `TsubuNova.cmd`. The browser opens automatically.
- **macOS, Linux or a source checkout** — Use Node.js 22.15 or later. Run `node server.mjs` in the extracted folder and open [the local editor](http://127.0.0.1:4317/).

Use a browser with WebGL 2. Keep the terminal open while editing and press Ctrl+C to stop the server. The language menu switches between English, 日本語, 简体中文 and 한국어.

Both downloads include all parts and combinations. You can also browse [all 24 examples](docs/media/combinations.png), download [144 editable projects](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip) and open `index.html`, or get [24 ready-to-use PNG sheets](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip) with 64 frames each.

## Make your first effect

1. Open **Parts** and choose **New effect**. Change **All** to **Combinations** and select **Moon Garden**.
2. Choose **Stardust** in the list. Set **Start** to **0.8 s** and **Brightness** to **0.4×**. Drag the preview to see the flower through the sparks from different angles.
3. Select **Apply**. The three parts become five editable layers. Pick the petals and change their colors. Use **Timing & curves** to animate a value.
4. Press Space to pause. Open **Check quality** to compare six moments and six angles. You can try a 3D surface if a flat pattern vanishes from the side.
5. **Save** downloads an editable `.tsubunova.json` file. Save a copy before switching projects. **Open** also accepts older `.flux.json` files.

If a loop jumps, check the start time, lifetime and number of turns. For a continuous effect, try starting at 0 s and completing a full turn before playback restarts.

## Use the effect in your game

Choose **Export**. For a moving game camera, use an engine package to keep the effect in 3D. For a 2D game or UI animation, choose a PNG flipbook to bake one camera angle. Every export ZIP includes the project so you can change the effect and export it again.

| Target | What you get | Setup |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ plugin and material installer | [Unreal guide](unreal/INSTALL.txt) |
| Unity 6 | C# component and shaders for the Built-in Render Pipeline | [Unity guide](unity/INSTALL.txt) |
| Godot 4.8 .NET | Reusable 3D scene, spatial shader and orbit preview (.NET 10 SDK) | [Godot guide](godot/INSTALL.txt) |
| Flipbook | Fixed-view RGBA PNG atlas with JSON frame timing | [Authoring guide](docs/authoring.md) |

## Examples you can edit

| **[Astral Bloom](examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](docs/media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![Animated blue and gold petals viewed from a moving camera](docs/media/astral-bloom.gif) | ![Golden ribbons rising through orange sparks](docs/media/solar-vortex.gif) |
| **[Crystal Vein](examples/Stone.tsubunova.json)** | **[Spirit Bloom](docs/media/spirit-bloom.tsubunova.json)** |
| ![A rotating view of blue crystal veins on basalt](docs/media/crystal-vein.gif) | ![Turquoise particles arcing out of a fountain](docs/media/spirit-bloom.gif) |

Select a title, download the raw JSON and drag it into the editor. In **Astral Bloom**, the flower opens as the camera moves. **Crystal Vein** keeps the rock still so you can see how the surface changes with the viewing angle.

[Open Astral Bloom in the running editor](http://127.0.0.1:4317/#shader)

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

## Project resources

- [Authoring, shaders and rendering](docs/authoring.md) · [Azure Helix example](examples/AzureHelix.tsubunova.json)
- [MCP setup and tool reference](mcp/README.md) · [Development and testing](CONTRIBUTING.md)
- [MIT license](LICENSE) · [Bundled dependency notices](mcp/THIRD-PARTY.txt)
