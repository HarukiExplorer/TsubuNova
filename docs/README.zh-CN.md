# TsubuNova

[English](../README.md) · [日本語](README.ja.md) · **简体中文** · [한국어](README.ko.md)

TsubuNova 是一款在本地运行的 3D 特效编辑器。你可以在浏览器中制作特效，从任意角度预览，并导出为 Unreal Engine C++ 插件、Unity C# 资源、Godot .NET 3D 场景或透明 PNG 序列图集。创作和预览无需启动游戏引擎或 Blender。

![在浏览器中组合三个部件、旋转视角并打开导出窗口](media/studio.gif)

打开录屏中的五层作品 [Moon Garden](../examples/MoonGarden.tsubunova.json)。手动组合时，将「星尘」的亮度调到 **0.6 倍** 即可重现预览效果。

## 示例特效

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![相机环绕蓝金色的动态花瓣](media/astral-bloom.gif) | ![金色光带在橙色火花间盘旋上升](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![相机环绕带有蓝色晶脉的玄武岩](media/crystal-vein.gif) | ![青绿色粒子如喷泉般划出弧线](media/spirit-bloom.gif) |

以上动画均由 TsubuNova 渲染。点击标题，下载原始 JSON 文件并拖入编辑器即可编辑。Astral Bloom 展示相机围绕动态花瓣旋转一周的效果，Crystal Vein 展示相机环绕静止网格的效果。

<details>
<summary>从六个方向查看同一时刻的花朵</summary>

画面定格在 1.2 秒。上排为正面、右侧、背面，下排为左侧、俯视、仰视。

![从六个视角查看同一时刻的 Astral Bloom](media/astral-views.png)

使用此示例或自己的项目[复现 266 个方向的检查](authoring.md#reproduce-the-full-camera-sweep)。命令会将各视角、时刻和投影方式的测量值保存到 CSV 文件。

</details>

## 启动编辑器

请使用 Node.js 22.15 或更高版本以及支持 WebGL 2 的浏览器。仓库内含编译好的 WebAssembly 内核和 MCP 运行时，克隆仓库或解压 ZIP 后即可运行。

```sh
node server.mjs
```

打开 [127.0.0.1:4317](http://127.0.0.1:4317/)。在 Windows 上也可以双击 [TsubuNova.cmd](../TsubuNova.cmd) 启动服务器并打开浏览器。按 Ctrl+C 停止服务器。

默认界面语言为英语。通过顶部的 **English** 菜单可切换到简体中文、日本語或 한국어。浏览器会记住你的选择。

## 编辑特效

打开**部件**，无需 API 密钥即可组合 14 个类别中的 120 种内置素材。选择**新建特效**，依次添加「光之花瓣」「紫色光环」和「星尘」，拖动预览以旋转视角。点击**应用**后，即可分别编辑生成的 5 个图层。

在类别菜单中选择**组合示例**，即可从 24 个成品中选择一个，并单独调整每个部件。

1. 启动服务器后，打开 [Astral Bloom](http://127.0.0.1:4317/#shader) 或从六种预设中任选一种。拖动旋转视角，滚轮缩放，按空格键暂停。
2. 选择图层并调整颜色或编辑着色器。使用 **联动与曲线** 关联图层并让参数随时间变化。
3. 着色器和冲击波图层默认绘制在三维曲面上。可在 **绘制表面** 中选择 **球壳（3D）** 或 **花瓣（3D）**，并调整 **纵深**。平面图案可选 **平面（2D）**。
4. **质量检查** 展示六个时刻和同一瞬间的六个视角，点击任意一帧即可跳到对应时间和视角。如果平面着色器或冲击波在某些视角消失，可以创建立体方案并与原版对比。
5. 点击 **保存** 下载 `.tsubunova.json` 项目文件。浏览器会自动保存最近编辑的项目，切换项目前请保存副本。**打开** 也兼容旧版 `.flux.json` 文件。
6. 点击 **导出** 并选择目标。每个 ZIP 都附有可编辑的项目 JSON，方便日后重新打开并导出其他格式。

| 目标 | 导出内容 | 使用说明 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ 插件及材质安装程序 | [Unreal 指南](../unreal/INSTALL.txt) |
| Unity 6 | 内置渲染管线的 C# 组件及着色器 | [Unity 指南](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 可复用的 3D 场景、空间着色器和环绕预览（.NET 10 SDK） | [Godot 指南](../godot/INSTALL.txt) |
| 序列图集 | 固定视角的透明 PNG 图集和 JSON 帧时间信息 | [制作指南](authoring.md) |

## 使用 AI 创作

- **通过 [MCP](../mcp/README.md) 使用 Codex 或 Claude** — 客户端中的模型可直接调用本地工具创建、预览、对比和导出项目。TsubuNova 无需额外的 API 密钥。使用编辑器顶部的 **MCP** 与同一台电脑上的客户端共享项目版本。
- **外部聊天** — 复制生成的指令到聊天工具，再将返回的 JSON 粘贴到 TsubuNova 中。
- **直接调用 API** — 在 **API 设置** 中选择 OpenAI、Claude 或 Gemini，设置模型并输入密钥。可以仅在服务器运行期间使用，也可以按 Windows 用户加密保存。还可参考[环境变量示例](../.env.example)。

直接生成会将提示词和选定的输入发送给服务商。AI 优化还会发送预览帧，可能产生额外费用。编辑、本地检查和导出均可离线使用，无需密钥。

## 相关资料

- [制作、着色器与渲染](authoring.md) · [Azure Helix 示例](../examples/AzureHelix.tsubunova.json)
- [MCP 设置和工具列表](../mcp/README.md) · [开发与测试](../CONTRIBUTING.md)
- [MIT 许可证](../LICENSE) · [第三方依赖许可声明](../mcp/THIRD-PARTY.txt)
