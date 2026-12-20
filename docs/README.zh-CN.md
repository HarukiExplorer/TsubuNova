# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · [日本語](README.ja.md) · **简体中文** · [한국어](README.ko.md)

**在浏览器中制作游戏用的 3D 特效。** 组合火花、烟雾与动态着色器，旋转视角检查效果，然后导出到 Unreal Engine、Unity、Godot，或生成透明 PNG 序列图集。

**[在浏览器中试用](https://tsubunova-demo.h72067341.workers.dev/#weave)** · **[下载 Windows x64 版](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS 和 Linux 版（Node.js）](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [全部下载](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![环绕黑洞的视角、闪电与冰晶、绯红花朵、两条发光的锦鲤和凤凰](media/showcase.gif)

*这五个特效使用 TsubuNova 的着色器和粒子制作。想动手试试？请下载[可以直接编辑的示例](#可以直接编辑的示例)。*

TsubuNova 在本机运行。你可以离线组合部件、编辑示例，无需使用生成式 AI、编写代码、配置 API 密钥或安装游戏引擎和 Blender。也可以通过 [MCP](../mcp/README.md) 使用 Codex 或 Claude。

## 开始使用

[打开网页版](https://tsubunova-demo.h72067341.workers.dev/#weave)，拖动以环绕观察，按 **空格键** 暂停。更换设备前请保存 JSON 或可编辑 PNG。游戏引擎导出、序列图集、MCP 和直连 AI 服务需要下载版。

- **Windows x64** — 完整解压 ZIP，双击 `TsubuNova.cmd`，浏览器会自动打开。
- **macOS、Linux 或源码** — 使用 Node.js 22.15 或更高版本，在解压目录中运行 `node server.mjs`，然后[打开本地编辑器](http://127.0.0.1:4317/)。

请使用支持 WebGL 2 的浏览器。默认界面为英文。点击顶部的 **English** 可切换到简体中文、日本語或 한국어。编辑时保持终端开启，按 Ctrl+C 停止服务。

**[试用离子门](https://tsubunova-demo.h72067341.workers.dev/#beam)** · 将**光束样式**从**螺旋**切换到**脉冲**，再[设置起点和终点](guide.zh-CN.md#beams)。网页版和最新源码提供 8 个激光与光束部件以及 8 个组合示例。v4.6.1 下载版尚未包含这些内容，导出到游戏引擎请使用最新源码。

在**发射**中，将「目标横向偏移」设为 32 cm，「目标横向速度 Y」设为 60 cm/s。开启「预判目标位置」让原本射偏的弹道命中。导出会保留轨迹和接触时间，实时碰撞由游戏处理。

打开[月光斩](https://tsubunova-demo.h72067341.workers.dev/#blade)，将转数设为负数即可反向挥动。在**部件 → 武器拖尾**中试用 8 种挥动轨迹，另有 8 个组合示例。游戏导出需要 4.7 版。

在**轨道 → 游戏事件**中将蓄力区间设为循环，从游戏调用 `TriggerEvent("release")` 即可发射。区间至少 0.05 秒，可在导出前预览。

在游戏中每帧调用 `SetWeaponEndpoints(grip, tip)`，拖尾就会跟随剑的实际动作。每个实例最多保留 96 个采样点。

在**部件**中搜索 `ion-gate`，精确匹配会排在最前。网页演示的**导出**会提示光束所需的桌面版本。在桌面版的 **MCP → 检查 MCP 功能**中粘贴 `tsubunova_capabilities` 返回的 `code`。更新旧服务器后请重新连接。

**已启动编辑器？** 在本机打开示例，拖动画面旋转视角。

[Aurora Weave](http://127.0.0.1:4317/#weave) · [Ember Cascade](http://127.0.0.1:4317/#cascade) · [Moon Garden](http://127.0.0.1:4317/#garden) · [Astral Bloom](http://127.0.0.1:4317/#shader) · [Crystal Vein](http://127.0.0.1:4317/#stone) · [Azure Helix](http://127.0.0.1:4317/#helix) · [Ion Gate](http://127.0.0.1:4317/#beam)

**只需要素材？** [预览全部 88 个组合示例](media/combinations.png)。v4.6.1 提供 [312 个可编辑项目](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)，可在 `index.zh-CN.html` 中浏览。还可以下载 [72 张透明 PNG 序列图集](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)，每张包含 64 帧。

使用 [SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt) [校验下载文件](../CONTRIBUTING.md#verify-a-download)。从 v4.6.1 开始，还可验证每个文件的构建来源，包括 GitHub Actions 工作流和源代码提交。

**v4.6.1 修复** · 在下载版中选择[导出 → 序列图集](guide.zh-CN.md#export)，缩短导出范围后，`Atlas.json` 会写入 `loop: false`。导出完整时间轴时仍沿用项目的循环设置。

**[使用指南](guide.zh-CN.md)** · [更新日志](../CHANGELOG.md)

## 制作第一个特效

![在浏览器中用三个部件制作月之庭，回放保存的镜头运动并选择导出格式](media/studio.gif)

三个部件会展开为五个可单独编辑的图层。[获取“月之庭”项目](../examples/MoonGarden.tsubunova.json)

1. 选择**简洁 → 浏览组合 → 月之庭**。在完整模式下，也可从**部件 → 新建特效 → 组合示例**找到这张卡片。
2. 开启 **SE**，拖动预览画面，观察花瓣如何围绕发光的花心弯曲。想让光点更柔和，可将“星尘”的 **开始时间** 设为 **0.8 秒**，把 **亮度** 调到 **0.4 倍**。
3. 点击**应用**，三个部件会展开成五个可单独编辑的图层。试着改变花瓣的颜色，再切换到**完整 → 联动与曲线**，让参数随时间变化。
4. 按空格键暂停，拖动视角，从侧面和上方观察花瓣。在下载版中，可用**质量检查**比较六个时刻、六个方向的效果。
5. 点击 **保存** 下载可编辑的 `.tsubunova.json` 文件。切换作品前请先保存。**打开** 也支持旧版 `.flux.json` 文件。

[更多操作示例](guide.zh-CN.md#motion)

## 可以做什么？

| 想实现的效果 | 可以这样做 |
| --- | --- |
| [用部件搭建特效](guide.zh-CN.md#parts) | 重新组合 **雷暴核心** 的部件并调整法术颜色。 |
| [为图层和相机设置动画](guide.zh-CN.md#motion) | 在 **Pulse Relay** 的节点图中让火花跟随闪光触发。 |
| [使用图像、模型和着色器](guide.zh-CN.md#art) | 导入 PNG、SVG、OBJ 或 GLB 并试用不同材质。 |
| [混合音效并制作视频](guide.zh-CN.md#audio) | 试听冲击声、裁剪 WAV，保存带环绕镜头的视频。 |
| [检查画质与性能](guide.zh-CN.md#quality) | 从六个角度观察轮廓并对比轻量版。 |
| [导出到游戏](guide.zh-CN.md#export) | 保留效果 ID，更新游戏里的特效。 |
| [保存、分享和使用 AI](guide.zh-CN.md#share) | 分享可编辑 PNG 或可复用的部件包。 |

## 把作品用到游戏里

点击 **导出** 选择目标。如果游戏镜头会围绕特效移动，选择对应引擎的 3D 包。制作 2D 游戏或界面动画时，可以选择序列图集，把固定视角下的各帧排在一张透明 PNG 中。每个 ZIP 都包含项目文件，方便日后修改并导出其他格式。

| 目标 | 导出内容 | 使用说明 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ 插件及材质安装程序 | [Unreal 指南](../unreal/INSTALL.txt) |
| Unity 6 | 适用于 Built-in、URP 或 HDRP 的 C# 组件和着色器 | [Unity 指南](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 可复用的 3D 场景、空间着色器和环绕预览（.NET 10 SDK） | [Godot 指南](../godot/INSTALL.txt) |
| 序列图集 | 固定视角的透明 PNG 图集和 JSON 帧时间信息 | [制作指南](guide.zh-CN.md#export) |

用**发射**创建效果，编辑尾迹后在**导出**中检查 `ChargeComplete()` 和 `Hit()`。请将弹体连接到法阵结束事件。未命中时只有发射事件。

在光束的**三次贝塞尔路径**中将起点侧 Y 设为 60、终点侧 Y 设为 −60，旋转视角查看效果。游戏内指定目标的独立光束仍为直线。

在 **3D 变换**中平移、旋转图层或连同路径一起缩放。跟随的烟雾随父图层移动。镜头遮罩除外。

在完整模式中按 **W** 移动、**E** 旋转、**R** 缩放、**P** 编辑路径。拖动控制柄，按 Esc 取消。辅助线不会被导出。

## 可以直接编辑的示例

![青色与金色的光带环绕紫色星光，构成 Aurora Weave](../examples/AuroraWeave.tsubunova.png)

**Aurora Weave** · [可编辑 PNG](../examples/AuroraWeave.tsubunova.png) · [项目 JSON](../examples/AuroraWeave.tsubunova.json)

选择**帮助与快捷键 → 打开 Aurora Weave**，播放 8 秒循环。选择 **Silk → 编辑着色器 → 节点**，在下方菜单中选择 `wave`。将第一个输入值从 `0.49` 改为 `0.22`，光带的起伏会变得平缓。

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![相机环绕蓝金色的动态花瓣](media/astral-bloom.gif) | ![金色光带在橙色火花间盘旋上升](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![相机环绕带有蓝色晶脉的玄武岩](media/crystal-vein.gif) | ![青绿色粒子如喷泉般划出弧线](media/spirit-bloom.gif) |

点击表格中的标题，下载原始 JSON 文件并拖入编辑器。转动视角，观察 Astral Bloom 的花瓣如何绽放。在 Crystal Vein 中，岩石静止不动，表面的亮光却会随角度变化。

[Azure Helix 示例](../examples/AzureHelix.tsubunova.json)

<details>
<summary>从六个方向查看 Astral Bloom 的同一瞬间</summary>

画面定格在 1.2 秒。上排为正面、右侧、背面，下排为左侧、俯视、仰视。

![从六个视角查看同一时刻的 Astral Bloom](media/astral-views.png)

[相机检查](guide.zh-CN.md#quality)

</details>

## 用 AI 辅助创作（可选）

> 让一颗蓝色水晶出现，半秒后在它周围放出紫色闪电。保持水晶清晰可见，别让火花挡住它。给我看正面和俯视效果。

在连接了 MCP 的客户端里试试这段描述。也可以用编辑器的 AI 面板生成特效。勾选 **生成自定义着色器**，让 AI 设计新的动态表面图案。

- **通过 [MCP](../mcp/README.md) 使用 Codex 或 Claude** — 客户端中的模型可直接调用本地工具创建、预览、对比和导出项目。TsubuNova 无需额外的 API 密钥。使用编辑器顶部的 **MCP** 与同一台电脑上的客户端共享项目版本。
- **外部聊天** — 复制生成的指令到聊天工具，再将返回的 JSON 粘贴到 TsubuNova 中。
- **直接调用 API** — 在 **API 设置** 中选择 OpenAI、Claude 或 Gemini，设置模型并输入密钥。可以仅在服务器运行期间使用，也可以按 Windows 用户加密保存。还可参考[环境变量示例](../.env.example)。

直接生成会将提示词和选定的输入发送给服务商。AI 优化还会发送预览帧，可能产生额外费用。编辑、本地检查和导出均可离线使用，无需密钥。

在 Windows 上照常保存修订版本或导出 ZIP 即可。如果无法创建硬链接，程序会尝试通过 Windows PowerShell 在同一目录内移动文件。若两种方式都被阻止，保存会失败且不会覆盖已有文件。 在此期间，MCP 仍可处理其他请求。每个文件的移动最多等待 10 秒，游戏 ZIP 和清单分别保存。

## 分享你的作品

**请以文件形式发送原始 PNG。** 图片包含整个项目、隐藏图层、名称、着色器代码和封面视角。缩放或转发可能使项目数据丢失。API 设置、参考素材和本地历史不会随图片共享。

做出了魔法、天气或其他有趣的特效？欢迎带上 **#TsubuNova** 分享一段短视频。如果希望把作品作为可复用的示例贡献给项目，请在[拉取请求](../CONTRIBUTING.md)中附上可编辑的 JSON、预览图和相机角度。

提交部件后，在拉取请求中查看 **Checks → Review instructions**。合并前需要仓库所有者批准最新提交。

## 相关资料

- [使用指南](guide.zh-CN.md) · [创作参考手册（英文）](authoring.md) · [更新日志](../CHANGELOG.md)
- [MCP 设置和工具列表](../mcp/README.md) · [开发与测试](../CONTRIBUTING.md)
- [MIT 许可证](../LICENSE) · [第三方依赖许可声明](../mcp/THIRD-PARTY.txt) · [预览音效来源](../web/SOUND-CREDITS.md)

<details>
<summary>从源码开发</summary>

安装开发依赖后可运行 `npm run lint`、`npm run typecheck` 和 `npm run test:coverage`。浏览器与 C# 检查另需 Chrome 和 .NET。

完成[浏览器测试准备](../CONTRIBUTING.md#check-the-local-editor)后，运行 `node demo/check-editor.mjs` 查看各面板的测试结果。Chrome 使用临时配置和合成音频。

使用 Node 24 和[指定版本的 Wrangler](../demo/package.json) [在本地预览网页版](../CONTRIBUTING.md#check-the-web-demo)。打开本地服务器上的 `/#beam` 即可试用离子门，无需 Cloudflare 账号，也无需部署。

[JavaScript 检查](../CONTRIBUTING.md#check-javascript) · [C# 构建](../CONTRIBUTING.md#check-the-managed-export)

</details>
