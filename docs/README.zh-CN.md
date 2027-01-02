# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · [日本語](README.ja.md) · **简体中文** · [한국어](README.ko.md)

**在浏览器中制作游戏用的 3D 特效。** 组合火花、烟雾与动态着色器，旋转视角检查效果，然后导出到 Unreal Engine、Unity、Godot，或生成透明 PNG 序列图集。

**[试射雷霆之枪](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance)** · **[下载 Windows x64 版](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS 和 Linux 版（Node.js）](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [全部下载](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![环绕黑洞的视角、闪电与冰晶、绯红花朵、两条发光的锦鲤和凤凰](media/showcase.gif)

*这五个特效使用 TsubuNova 的着色器和粒子制作。想动手试试？请下载[可以直接编辑的示例](#可以直接编辑的示例)。*

离线组合 256 个部件，或从 88 个组合示例开始。无需 API 密钥、Blender 或游戏引擎。

## 开始使用

[打开网页版](https://tsubunova-demo.h72067341.workers.dev/#weave)，拖动以环绕观察，按 **空格键** 暂停。更换设备前请保存 JSON 或可编辑 PNG。游戏引擎导出、序列图集、MCP 和直连 AI 服务需要下载版。

- **Windows x64** — 完整解压 ZIP，双击 `TsubuNova.cmd`，浏览器会自动打开。
- **macOS、Linux 或源码** — 使用 Node.js 22.15 或更高版本，在解压目录中运行 `node server.mjs`，然后[打开本地编辑器](http://127.0.0.1:4317/)。

请使用支持 WebGL 2 的浏览器。编辑时保持终端开启，按 Ctrl+C 退出。

**只需要素材？** [预览全部 88 个组合示例](media/combinations.png)。v5.1.0 提供 [256 个部件、88 个组合示例、10 个技能和 10 个带回放的命中示例](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)，可在 `index.zh-CN.html` 中浏览。还可以下载 [88 张透明 PNG 序列图集](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)，每张包含 64 帧。

[验证下载文件](../CONTRIBUTING.md#verify-a-download) · [SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt)

## 可以做什么？

**[v5.1.0 新功能](../CHANGELOG.md)** · 回放十个新命中示例，在本地为技能生成音效并在游戏中试用。配置可选的本地工具后，还可通过 MCP 让 Codex 或 Claude 导出视频或生成音效。

**`main` 分支更新** · 在[外部聊天](guide.zh-CN.md#share)中取消勾选**基于当前项目创作**，粘贴完整的项目 JSON，点击**载入预览**。保存时会保留变换、音效设置、标记和技能分支。要保护现有项目中的手动设置，请保持勾选。用 **Tab** 移动焦点，用 **空格键** 激活当前按钮。在舞台上按 **空格键** 播放或暂停，按 **Shift+F** 切换放大视图。

**[PixiJS 3D 预览](guide.zh-CN.md#pixi3d)（`main`）** · 选择**导出 → PixiJS 3D**，编辑器会保留播放位置。用**重置镜头**按图层位置和路径取景。**−1** 和 **+1** 会暂停播放，每次移动 1/60 秒，方便切换渲染模式比较同一帧。ZIP 与 CLI 和 MCP 使用相同的压缩方式，压缩效果因项目而异。重新导出后，查找时 ID 优先于显示名称。跨过循环边界时 `onCue` 按播放顺序触发，每次更新中每个标记最多触发一次。

选择**简洁 → 浏览组合 → 月之庭**，改变花瓣的颜色、打开音效并旋转视角。

![在浏览器中用三个部件制作月之庭，回放保存的镜头运动并选择导出格式](media/studio.gif)

**在线试用** · [离子门](https://tsubunova-demo.h72067341.workers.dev/#beam) · [月光斩](https://tsubunova-demo.h72067341.workers.dev/#blade)

**试玩技能** · 选择技能，长按蓄力并瞄准，松开发射。尝试格挡或地面落点，选择**编辑此技能**保留图层和事件绑定。音效默认静音。

**单次回放** · 发射后打开**单次回放**，慢放、旋转视角并导出可选音效的视频。操作记录 JSON 和项目分开保存。打开记录时，命中编辑器会选中录制时的分支。回放和视频各限 30 秒。

在 `main` 上，先打开技能项目，再将回放 JSON 拖入编辑器或使用**打开**。确认**[在实战预览中打开](guide.zh-CN.md#playtest)**后，只会替换此标签页最近的记录。项目最大为 64 KiB，回放最大为 256 KiB。

**命中示例** · 打开[冰镜](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror)，选择**播放示范**观看冰箭被水盾反射。提供 10 个可编辑示例，每个最多 24 层。请先保存上次回放。

**在游戏中试用技能** · 打开 **导出 → 检查游戏兼容性** 查看安装步骤。在 Unreal 蓝图中运行 **Play Example**，在 Unity 创建 **Skill Pool Prefab**，或在 Godot .NET 运行 `SkillArena.tscn`。每池最多 8 发。仅检查导出设置。

<details>
<summary>使用 Stable Audio 3 在本地生成音效的设置步骤 · Small SFX / Medium（v5.1.0）</summary>

1. 在下载版中打开 **混音 → 生成音效… → Stable Audio 3**。选择 **Small SFX** 或 **Medium**，在**设置指南**中选择系统并复制对应的命令。
2. 在 Hugging Face 上阅读条款并获取所选模型的访问权限。使用 Git 和 uv 在编辑器目录外创建 Python 环境，在终端登录并下载模型。压缩包不含 Python 和模型权重。
3. 将输出的 `TSUBUNOVA_SFX_PYTHON=` 一行粘贴到 `server.mjs` 同目录的 `.env` 中。Windows 压缩包中为 `app/.env`。重启服务器，选择同一模型并点击**检查模型**。
4. **检查环境** 可查看设备和缓存。反复试听时，可在每次使用后将一个模型保留在内存中 2 分钟。
5. 用 **为此技能生成整套音效** 分阶段配音，结合画面试听，并在此浏览器中收藏 WAV 和提示词。
6. 要通过 [MCP](../mcp/README.md#generate-sound-effects-locally) 使用，请在客户端启动配置中设置 `TSUBUNOVA_SFX_PYTHON` 和 `TSUBUNOVA_MCP_STABLE_AUDIO=1`。要求为技能生成一套音效，然后打开 `.tsubunova` 文件。每次最多 4 个 WAV。

试着制作雷声，[试听不同版本并添加到图层](guide.zh-CN.md#audio)。每个模型需单独下载，完成后即可离线生成。Medium 占用更多内存。

</details>

[试玩全部十种技能](guide.zh-CN.md#playtest) · [用部件搭建特效](guide.zh-CN.md#parts) · [调整激光或光束的方向](guide.zh-CN.md#beams) · [为图层和相机设置动画](guide.zh-CN.md#motion) · [使用图像、模型和着色器](guide.zh-CN.md#art)<br>
[混合音效并制作视频](guide.zh-CN.md#audio) · [检查画质与性能](guide.zh-CN.md#quality) · [导出到游戏](guide.zh-CN.md#export) · [在 PixiJS 3D 中使用](guide.zh-CN.md#pixi3d) · [保存、分享和使用 AI](guide.zh-CN.md#share)

将 Codex 或 Claude 连接到[内置的 MCP 服务器](../mcp/README.md)，即可在本地制作、预览和导出特效。试试“让雷枪被防御时在水面反射并保存回放”。每次最长 30 秒。 将 `TSUBUNOVA_MCP_FFMPEG` 设为可信 FFmpeg 的绝对路径，即可导出最长 30 秒的有声 MP4。直连 OpenAI、Claude 或 Gemini 时，会将所选数据发送给服务商，可能产生费用。

## 把作品用到游戏里

| 目标 | 导出内容 | 使用说明 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ 插件及材质安装程序 | [Unreal 指南](../unreal/INSTALL.txt) |
| Unity 6 | 适用于 Built-in、URP 或 HDRP 的 C# 组件和着色器 | [Unity 指南](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 可复用的 3D 场景、空间着色器和环绕预览（.NET 10 SDK） | [Godot 指南](../godot/INSTALL.txt) |
| PixiJS 3D | 完全离线自包含 ZIP（`index.html` + JSON + 内置本地 JS 库的单个 `runtime/` 目录，不走 CDN；`?library=` 仅加载同一站点经校验的项目 JSON，绝不加载 JS；编辑器内预览面板运行在独立本地地址；重启服务器后需刷新编辑器页面才能再次显示） | [导出指南](guide.zh-CN.md#pixi3d) |
| 序列图集 | 固定视角的透明 PNG 图集和 JSON 帧时间信息 | [制作指南](guide.zh-CN.md#export) |

**`main` 上的 PixiJS 3D** · v5.1.0 下载版尚未包含此目标。选择**导出 → 检查游戏兼容性 → PixiJS 3D**，查看需要在游戏中处理的功能。CLI 和 MCP 可将 10 个技能和 10 个命中示例打包到一起。每个 ZIP 最多包含 64 个作品和 256 种表面着色器。重新导出已有的 ZIP，即可让下拉选项和预设名称按纯文本显示。

## 可以直接编辑的示例

**Aurora Weave** · [可编辑 PNG](../examples/AuroraWeave.tsubunova.png) · [项目 JSON](../examples/AuroraWeave.tsubunova.json) · [Azure Helix 示例](../examples/AzureHelix.tsubunova.json)

在 TsubuNova 中打开原始 JSON 或可编辑 PNG。可编辑 PNG 包含所有图层，包括隐藏的图层。

<details>
<summary>试玩十种技能与十个命中回放示例</summary>

![命中示例](../web/impacts.png)

[雷火炉](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace) · [冰镜](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) · [烬火扇](https://tsubunova-demo.h72067341.workers.dev/#play-cinder-fan) · [回锋](https://tsubunova-demo.h72067341.workers.dev/#play-blade-parry) · [雷池](https://tsubunova-demo.h72067341.workers.dev/#play-storm-pool)<br>
[棱光迸裂](https://tsubunova-demo.h72067341.workers.dev/#play-prism-burst) · [翡翠泉](https://tsubunova-demo.h72067341.workers.dev/#play-jade-spring) · [熔岩断层](https://tsubunova-demo.h72067341.workers.dev/#play-magma-fault) · [回声壁](https://tsubunova-demo.h72067341.workers.dev/#play-echo-deflect) · [裂隙风暴](https://tsubunova-demo.h72067341.workers.dev/#play-rift-storm)

![试玩全部十种技能](../web/skills.png)

[雷霆之枪](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance) · [霜晶箭](https://tsubunova-demo.h72067341.workers.dev/#play-rime-arrow) · [炽阳弹](https://tsubunova-demo.h72067341.workers.dev/#play-flare-seed) · [疾风刃](https://tsubunova-demo.h72067341.workers.dev/#play-gale-crescent) · [潮汐铃](https://tsubunova-demo.h72067341.workers.dev/#play-tide-bell)<br>
[棱晶轨道炮](https://tsubunova-demo.h72067341.workers.dev/#play-prism-rail) · [翡翠莲](https://tsubunova-demo.h72067341.workers.dev/#play-lotus-bloom) · [裂地锤](https://tsubunova-demo.h72067341.workers.dev/#play-fault-hammer) · [星音环](https://tsubunova-demo.h72067341.workers.dev/#play-echo-ring) · [暮夜裂隙](https://tsubunova-demo.h72067341.workers.dev/#play-night-rift)

</details>

<details>
<summary>可编辑项目与 GIF</summary>

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![相机环绕蓝金色的动态花瓣](media/astral-bloom.gif) | ![金色光带在橙色火花间盘旋上升](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![相机环绕带有蓝色晶脉的玄武岩](media/crystal-vein.gif) | ![青绿色粒子如喷泉般划出弧线](media/spirit-bloom.gif) |

![从六个视角查看同一时刻的 Astral Bloom](media/astral-views.png)

</details>

## 相关资料

- [使用指南](guide.zh-CN.md) · [创作参考手册（英文）](authoring.md) · [更新日志](../CHANGELOG.md)
- [用 Oxlint 检查 JavaScript](../CONTRIBUTING.md#check-javascript) · 运行 `npm run lint` 查找未定义的名称和未使用的变量。
- [比较 C++ 和 Wasm 的结果](../CONTRIBUTING.md#verification-for-rendering-changes) · 使用支持 C++17 的 Clang 运行 `npm run verify`。Apple 芯片上采用相同的容差。舍入设置仅用于比对程序。
- [MCP 设置和工具列表](../mcp/README.md) · [开发与测试](../CONTRIBUTING.md)
- [用 Node.js 24 和 Wrangler 在本地预览网页版](../CONTRIBUTING.md#check-the-web-demo) · 打开 `/#weave`，保存可编辑的 PNG。
- [用 Playwright 在 Chrome 中测试编辑器](../CONTRIBUTING.md#check-the-local-editor)
- [MIT 许可证](../LICENSE) · [第三方依赖许可声明](../mcp/THIRD-PARTY.txt) · [预览音效来源](../web/SOUND-CREDITS.md)
