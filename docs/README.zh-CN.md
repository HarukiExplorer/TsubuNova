# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · [日本語](README.ja.md) · **简体中文** · [한국어](README.ko.md)

**在浏览器中制作游戏用的 3D 特效。** 组合火花、烟雾与动态着色器，旋转视角检查效果，然后导出到 Unreal Engine、Unity、Godot，或生成透明 PNG 序列图集。

**[在浏览器中试用](https://tsubunova-demo.h72067341.workers.dev/#weave)** · **[下载 Windows x64 版](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS 和 Linux 版（Node.js）](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [全部下载](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![环绕黑洞的视角、闪电与冰晶、绯红花朵、两条发光的锦鲤和凤凰](media/showcase.gif)

*这五个特效使用 TsubuNova 的着色器和粒子制作。想动手试试？请下载[可以直接编辑的示例](#可以直接编辑的示例)。*

TsubuNova 在本机运行。240 个部件和 72 个组合示例都可以离线使用，无需使用生成式 AI、编写代码、配置 API 密钥或安装游戏引擎和 Blender。也可以通过 [MCP](../mcp/README.md) 使用 Codex 或 Claude。

**v4.6.0 新功能** · 选择**简洁 → 浏览组合**开始创作。切回**完整**后，可同时编辑多个关键帧，让闪光对准音效，并随游戏资源一起导出混音。[用月之庭试一试](#制作第一个特效)。

**连锁特效** · 在 [Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) 的**图表**中调整第一个触发点，闪光和闪电的时机会一起改变。通过下载版的 **Live Link**，可在游戏运行时预览颜色、运动和时间变化。

**选择生成方式** [Stable Audio 3 Small SFX](authoring.md#generate-a-sound) 需要单独设置，完成后可离线运行。使用 [ElevenLabs SFX v3](authoring.md#use-elevenlabs-sfx-v3) 时，请在**管理密钥**中设置密钥。生成时会向 ElevenLabs 发送描述和音效参数并消耗额度。每段时长 0.5–30 秒。使用内置音效混音无需配置任何服务。

**在游戏中复用特效** · 重新导出后，调用 `SetTargetLocation` 指定世界坐标，再用 `SetRadius(1.5f)` 和 `Play()` 以 1.5 倍大小播放。请保留投射效果前五层的顺序、路径和关联。碰撞由游戏处理。[Unreal](../unreal/INSTALL.txt) · [Unity](../unity/INSTALL.txt) · [Godot](../godot/INSTALL.txt)

**制作视频** 在**导出 → 视频**中选择**环绕**或**已存视角**，勾选**包含立体声音效**即可试听混音。在网页版或下载版中预览并保存横屏、方形或竖屏视频，最长 30 秒。MP4 和 WebM 支持情况取决于浏览器。[渲染视频](authoring.md#render-a-video)

**查看大量粒子** · 在**部件**中搜索 `sleet-squall`。火花和拖尾符合条件时会自动使用 WebGL 2 实例化绘制。包含网格或烟雾的场景按深度绘制。视频渲染完毕后，可在下方查看烟雾的渲染方式和网格分辨率。[渲染详情](authoring.md#particle-and-smoke-quality)

**制作音效** 打开 **SE** 旁的**混音**，对照画面对比八个版本，也可单独保存一个图层的 WAV。点击**关联 WAV…** 加入录音或生成的音效。刷新后，打开便携项目或为 JSON 项目重新关联同一文件。[调整音效](authoring.md#listen-while-editing)

**为烟雾打光** 给同一缕烟雾换两种光。在**部件 → 新建特效**中搜索 `smoke-column`（烟柱）并应用。暂停在 1.3 秒，在**渲染 → 灯光**中切换**月光烟雾**和**琥珀烟雾**，再试试柔化阴影。选择**仅粒子**时无法使用这些选项。[烟雾照明](authoring.md#light-smoke)

**设计发射与命中。** 打开**发射**试试炎弹、冰矛或雷击。拖动旋转视角，调整目标横向偏移，或直接跳到命中时刻。选择**命中时使用当前作品**即可让自己的特效在接触时播放。应用后可逐层编辑，MCP 可调用 `tsubunova_cast`。需预留五个图层，总时长不超过 30 秒。目标球仅用于预览。[试射](authoring.md#cast-a-projectile)

**导入 3D 模型** 拖入 OBJ 或静态 GLB 即可添加 3D 模型。选择**棱晶**、**合金**或**熔岩**，拖动预览形状。要替换岩石，请选择该图层并点击**载入 OBJ 或 GLB**。仅导入形状，每个文件上限 4 MiB、2,048 个顶点、3,072 个三角形。项目总大小仍限 64 KiB。

**让自己的图案发光。** 拖入静态 PNG、WebP 或简单 SVG，包裹在球面或花瓣上，选择**扫光**并拖动查看各个角度。黑色图标可用**透明度蒙版**。每张图转换为 65 × 65 网格，项目容量允许时最多三张。[图像格式与限制](authoring.md#draw-with-your-own-image)

**试做发光水母**　打开 **部件 → 新建特效 → 组合示例**，搜索“水母伞盖”。选择“发光水母”，将“夜光浮游生物”的 **亮度** 调到 **0.4 倍**，拖动预览画面，从下方观察。点击 **应用**，就能分层编辑伞盖、触须和浮游生物。即使界面是英文，也能用中文等四种语言的部件名查找示例。

可以跨类别组合部件。每个作品最多包含 24 个图层和 8,192 个粒子，一个部件可能占用多个图层。节奏特效的节拍已预设，可通过时间曲线调整。

**网页体验版** · 拖动以旋转视角查看 [Aurora Weave](https://tsubunova-demo.h72067341.workers.dev/#weave)，或打开 [Astral Bloom](https://tsubunova-demo.h72067341.workers.dev/#shader) 编辑花瓣。按**空格键**暂停特效，点击预览停止相机自动旋转，再拖动调整构图。选择**保存**下载 JSON，或选择**导出 → 可编辑 PNG**。两种文件都能用下载版打开。

特效在本机渲染，自动保存的数据只保存在当前浏览器中。更换设备前请先保存文件。你可以复制指令到外部聊天。如需导出适用于 Unreal Engine、Unity 或 Godot 的特效，请在下载版中打开 JSON 或可编辑 PNG，再选择**导出**。下载版还支持导出序列帧图集、检查质量、直连 AI 和使用 MCP。

缩短翻页动画的导出范围后，`Atlas.json` 中会写入 `loop: false`。仅完整时间轴继承项目的循环设置，随附项目仍保留原设置。

## 开始使用

- **Windows x64** — 完整解压 ZIP，双击 `TsubuNova.cmd`，浏览器会自动打开。
- **macOS、Linux 或源码** — 使用 Node.js 22.15 或更高版本，在解压目录中运行 `node server.mjs`，然后[打开本地编辑器](http://127.0.0.1:4317/)。

请使用支持 WebGL 2 的浏览器。默认界面为英文。点击顶部的 **English** 可切换到简体中文、日本語或 한국어。编辑时保持终端开启，按 Ctrl+C 停止服务。

**已启动编辑器？** 在本机打开示例，拖动画面旋转视角。

[Aurora Weave](http://127.0.0.1:4317/#weave) · [Ember Cascade](http://127.0.0.1:4317/#cascade) · [Moon Garden](http://127.0.0.1:4317/#garden) · [Astral Bloom](http://127.0.0.1:4317/#shader) · [Crystal Vein](http://127.0.0.1:4317/#stone) · [Azure Helix](http://127.0.0.1:4317/#helix)

**只需要素材？** 两个版本都内置了全部部件和组合示例。你还可以[预览全部 72 个示例](media/combinations.png)，下载[312 个可编辑项目](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)并打开 `index.zh-CN.html` 挑选作品，或直接使用[72 张透明 PNG 序列图集](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)，每张包含 64 帧。

## 制作第一个特效

![在浏览器中用三个部件制作月之庭，回放保存的镜头运动并选择导出格式](media/studio.gif)

三个部件会展开为五个可单独编辑的图层。[获取“月之庭”项目](../examples/MoonGarden.tsubunova.json)

1. 选择**简洁 → 浏览组合 → 月之庭**。在完整模式下，也可从**部件 → 新建特效 → 组合示例**找到这张卡片。
2. 开启 **SE**，拖动预览画面，观察花瓣如何围绕发光的花心弯曲。想让光点更柔和，可将“星尘”的 **开始时间** 设为 **0.8 秒**，把 **亮度** 调到 **0.4 倍**。
3. 点击**应用**，三个部件会展开成五个可单独编辑的图层。试着改变花瓣的颜色，再切换到**完整 → 联动与曲线**，让参数随时间变化。
4. 按空格键暂停，拖动视角，从侧面和上方观察花瓣。在下载版中，可用**质量检查**比较六个时刻、六个方向的效果。
5. 点击 **保存** 下载可编辑的 `.tsubunova.json` 文件。切换作品前请先保存。**打开** 也支持旧版 `.flux.json` 文件。

<details>
<summary>调整时间、对比两个版本并导出到 Unity</summary>

想让花瓣渐渐亮起？选中花瓣图层，打开 **联动与曲线 → 发光与密度**，选择 **淡入淡出**。拖动中间两个点可以调整持续发光的时间。此操作会替换所选曲线，可点击 **撤销** 恢复。

**试试镜头运动。** 在“月之庭”中按 **V**，依次选择 **载入示例视角** 和 **播放镜头运动**。按 **1、2、3** 可在相应视角暂停。已有视角时，可通过 **打开** 载入 [MoonGarden.views.json](../examples/MoonGarden.views.json) 来替换。三个视角在本浏览器的所有项目中共享。可用 FFmpeg [渲染为 MP4](authoring.md#save-and-replay-camera-views)。游戏中使用引擎的相机。

**应用后调整部件。** 按 **T**，拖动条或使用 ← → 移动整组。按住 Shift 单独移动，拖动右端调整时长，点击菱形打开曲线。勾选多行并输入组名即可分组。独奏只影响预览和试听。锁定可防止直接编辑，手动移动父图层时子图层仍会跟随。

在 **AI 编辑** 中选择图层或分组。系统会发送整个项目以提供上下文。局部编辑或存在锁定图层时，保留图层名称、顺序、全局设置和范围外的时间。对比使用当前取景和时间，A 结束后停在最后一帧。按 **J** 可在此浏览器的当前地址保存最多 32 个版本。请下载 JSON 长期备份。

**比较光照**　在 **Ember Cascade** 中点击 **固定 A**，选择 **渲染 → 逆光**，然后点击 **对比**。光照影响岩石、碎片和体积气体。在 **导出 → 序列图集** 中，将 **边缘平滑** 设为 2×2，**运动模糊** 设为 2×，每像素会采样 8 次，耗时更长。两项均可选。

**保持游戏中的引用** · 在“播放与相机设置”中将游戏特效 ID 设为 `ice_hit`，导出后即可从 Unreal、Unity 或 Godot 调用 `SelectEffect`。编辑后在“导出”中选择上次的 `TsubuNova.manifest.json` [仅下载改动](authoring.md#update-an-existing-game-export)。补丁只能用于同一引擎、渲染管线和对应版本。

**在 Unity 中使用。** 选择**导出 → Unity 6** 和项目所用的渲染管线。下载 ZIP 并将 `Assets/TsubuNova` 复制到项目中。每个 ZIP 仅适用于一种管线。若要在 URP 或 HDRP 中折射背景，请按包内 `README.txt` 的说明进行额外设置。

</details>

**不写代码也能制作脉冲。** 依次选择**添加着色器 → 节点 → 载入图案… → 脉冲**。点击 `intensity` 中的 `2.5`，将下方的数值改为 `4`，再点击**应用到项目**。用**导出 → 可编辑 PNG** 分享带有封面的项目。节点支持着色器图层和岩石、烟雾的自定义材质。重新打开后自动排列。编辑节点会重新生成源代码，原有格式和注释会丢失。

## 可以做什么？

| 想实现的效果 | 可以这样做 |
| --- | --- |
| 分享作品和镜头 | 用**导出 → 便携项目**将项目、可编辑预览与可选相机标记存为 .tsubunova 文件。打开或拖入即可继续。包含关联的 WAV 前，请确认可以分享原文件及其元数据。 |
| 用一张图片分享整个项目 | 选择**导出 → 可编辑 PNG**，选好封面帧并保存。用**打开**载入 [Astral Bloom 的 PNG](../examples/AstralBloom.tsubunova.png) 原文件，即可旋转、播放和改色。 |
| 串联闪光和火花 | 打开 [Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) 的**图表**，将 Crown 的触发位置从 75% 调至 50%，Arc 也会提前。拖动 **＋** 连接图层。每层最多一个父层。[操作指南](authoring.md#connect-layers-in-the-effect-graph) |
| 对齐闪光与冲击声 | 在**完整 → 联动与曲线**中按住 Shift 点击多个关键帧，移动或复制它们。用[贝塞尔手柄](authoring.md#edit-a-group-of-keys)调整过渡。在**轨道**中可显示波形、放大至 8 倍并设置 IN 和 OUT 循环播放选段。每个项目可保存 32 个标记。 |
| 检查瞬间动作 | 编辑时启用**快速预览**，暂停后恢复完整画质。下载版的**质量检查 → 6 个时刻 × 6 个方向**可[检查短暂闪光](authoring.md#review-six-views-over-time)。用**软粒子**柔化与物体接触的边缘。无纹理的曲面波和着色器可调整**曲面细分**。 |
| 预估游戏导出工作量 | 使用**导出 → 估算游戏导出工作量** 或 `tsubunova_plan_export` 查看峰值粒子数、网格和未压缩的烟雾数据。压缩后的大小会不同。再次导出可[复用未变的资源](authoring.md#repeat-a-game-export)。每个进程最多缓存 64 MiB，闲置五分钟后清除。在源码目录中运行 `node scripts/export.mjs --plan --game-audio stereo`，可先估算而不写入 ZIP。 |
| 在游戏中预览修改 | 在下载版中选择**导出 → Live Link**，打开游戏项目中的 `TsubuNova.tnlive`，再在引擎播放器上启用该功能。修改颜色或拖动播放头定格。需要桌面版 Chrome 或 Edge。[设置与限制](authoring.md#preview-changes-with-live-link) |
| 减少远处的粒子 | 在 **渲染 → 启用距离淡出** 中，选择 **近距离** 和 **远距离** 进行对比。游戏相机按米控制淡出。固定网格、烟雾和少量粒子保持原样。PNG 和视频保留所有粒子。 |
| 找出开销大的图层 | 在 **质量检查 → 渲染开销** 中查看重绘热图。选择 **移动端 → 生成轻量版本**，对比两版后再应用。数据来自 12 张预览，实际帧耗时请在目标设备测量。 |
| 让火花绕开球体 | 打开 [Ember Cascade](../examples/EmberCascade.tsubunova.json)，选择 **Cinders → 力场**，将球体半径设为 0 后撤销。地面与球体作用于 9 种轨迹的粒子中心，独立于游戏场景几何体。 |
| 让粒子撞上斜坡或模型 | 在 **Ember Cascade → Cinders → 力场** 中选择 **斜坡** 或打开静态 OBJ 或 GLB，旋转琥珀色辅助线。每层可设置一个固定的双面碰撞面，随特效导出至三种引擎。每个项目最多 4,096 个碰撞三角形。 |
| 制作法术或护盾 | 自由组合 22 个类别中的 240 种部件，或改编 72 个组合示例。试试“雷暴核心”，让水晶先出现，再引出闪电。 |
| 制作轻量版 | 在**变体 → 5 档画质**中选择 Low，开启“左侧显示原作”，拖动分界线、旋转视角并预览后再应用。下载版还可测量屏幕重叠和像素变化。锁定图层和固定网格可能仍会产生较高开销。 |
| 导出多档画质 | 下载版选择**导出 → 为游戏导出全部 5 档画质**。在 Unreal、Unity 或 Godot 中选择 `ice_hit-low` 等 ID 播放。一次一个项目，[烟雾烘焙数据合计上限为 192 MiB](authoring.md#compare-five-quality-levels)。 |
| 对比不同方案 | 在**变体**中选择要修改的参数，查看同一时刻的九种效果。选中喜欢的效果后点击**基于此方案生成**。 |
| 整理和备份部件 | 悬停或用键盘选中卡片可静音预览。在**部件 → 文件夹和标签**中收藏、添加标签、按使用情况排序，再选择**备份部件库**。可从最大 40 MiB 的私人 JSON 文件中[恢复](authoring.md#move-your-personal-library)最多 512 个项目（每个最多 64 KiB）及署名信息。请另存 WAV。 |
| 重用组合 | 在**部件**中保存所选部件。每个浏览器的**我的部件**最多保存 512 项。重新打开即可调整或替换一组部件，下载 JSON 即可备份。 |
| 与团队分享部件 | 在**我的部件**中选择**创建素材包**。打开 `.tsubunova-pack.zip` 时可以只选需要的部件。[MCP](../mcp/README.md) 工具 `tsubunova_export_pack` 需要 1 到 24 个项目 ID、名称、作者和使用条款。请在编辑器中选择是否附带原始 WAV。 |
| 让打击声更厚重 | 在**混音 → 均衡与动态**中选择**厚重**，调整低音、高音、压缩比和混响发送。选择**平直**以重置。生成音效的匹配响度只用于试听。 |
| 增强打击感 | 让冲击波在护盾破碎的瞬间扩散，闪光结束后再溅出火花。用曲线控制光芒的衰减。 |
| 让场景更生动 | 叠加雨滴和飘落的花瓣，或在“大地裂隙”中环绕岩石，观察岩石升起时裂纹逐渐发亮，然后落回尘土中。 岩石和烟雾预览会在每个视图内复用排序缓冲区。复杂场景的帧率仍取决于 GPU 性能。 |
| 让声音跟上闪光 | 在**混音 → 关联 WAV → 裁剪与同步**中拖动白色边缘，或用**起音对齐图层**将首次起音移至图层起点。保留原始 WAV，最短选择 10 毫秒。 |
| 比较本机生成的音效 | 在下载版的**混音 → 生成音效**中将**每次生成**设为 3，然后在本机生成。需先配置本地模型。只加载一次，最多 4 段，总计 30 秒。 |
| 检查不同视角下的表现 | 暂停在击中的一刻，旋转视角并对比六个方向，找出从侧面看会消失的图案。 |
| 修改后回到同一画面 | 暂停后按 **Shift + 1** 保存视角。调整辉光并旋转画面，再按 **1** 回到相同的角度、缩放和时间。 |
| 听音效判断时机 | 在 **部件** 中选择“雷暴核心”，开启 **SE**，调整闪电的开始时间，再次播放并听取变化。 |
| 撤销编辑 | 在**混音**中更改风格，再选择**应用混音**。每次撤销或重做只自动保存一次。即使浏览器存储空间已满，当前标签页仍可保留最近 70 步。关闭前请保存文件。 |
| 管理录音 | 在**混音**中关联 WAV，展开**录音列表**查看使用状态、保存原始文件并释放空间。每个标签页最多 24 个 WAV，合计 64 MiB。刷新后清空。 |
| 保存游戏音效 | 选择**混音 → 保存 WAV** 或使用 `tsubunova_export_sound` 单独保存 48 kHz、24 位 WAV。使用独奏可仅导出一个图层。下载版的**导出 → 游戏 ZIP 音效**可打包 48 kHz、16 位单声道或立体声 WAV 和[时间数据](authoring.md#add-sound-to-a-game-library)。请在游戏中配置播放。 |
| 借助 AI 尝试不同方案 | 通过 MCP 用自然语言让 Codex 或 Claude 修改特效。比较多个版本后，再自己微调颜色和动作。 |

![从正面、上方和背面观察同一片火花](media/ember-cascade.png)

### 试用五种材质

![金属、玻璃、熔岩、冰和液体在球面与岩石上的效果](../web/materials.png)

选择**添加着色器 → 熔岩**或编辑岩石着色器。旋转预览并调整细节、循环次数和高光，也可用代码或节点继续编辑。MCP 支持 `tsubunova_material`。上排为球面，下排为不透明岩石。玻璃和液体使用风格化着色器。

## 把作品用到游戏里

点击 **导出** 选择目标。如果游戏镜头会围绕特效移动，选择对应引擎的 3D 包。制作 2D 游戏或界面动画时，可以选择序列图集，把固定视角下的各帧排在一张透明 PNG 中。每个 ZIP 都包含项目文件，方便日后修改并导出其他格式。

| 目标 | 导出内容 | 使用说明 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ 插件及材质安装程序 | [Unreal 指南](../unreal/INSTALL.txt) |
| Unity 6 | 适用于 Built-in、URP 或 HDRP 的 C# 组件和着色器 | [Unity 指南](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 可复用的 3D 场景、空间着色器和环绕预览（.NET 10 SDK） | [Godot 指南](../godot/INSTALL.txt) |
| 序列图集 | 固定视角的透明 PNG 图集和 JSON 帧时间信息 | [制作指南](authoring.md) |

**将混音放入游戏 ZIP** · 默认不包含音频。可选单声道 3D 声源或立体声，WAV 合计不超过 64 MiB。使用关联录音前请确认混音的分发权限。MCP 只支持内置音源。在 [Godot 演示](authoring.md#play-exported-sound-in-the-godot-demo)中按 **S** 试听。在游戏中用 `TsubuNova.audio.json` 同步播放。更新时请保留相同的音频设置，以继续包含这些文件。

**更新 Unreal 项目时**，请重新构建导出的插件，运行 `TsubuNova.InstallMaterial` 并替换手动指定的材质。这可修复 5.8 编译错误和烟雾中出现蓝色方块的问题。原有资源会保留。

重新导出 Unity 或 Godot 资源后，花瓣和光迹会更平滑。在 Godot 中打开 Sakura Drift 并旋转相机，查看花瓣边缘。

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

<details>
<summary>从六个方向查看 Astral Bloom 的同一瞬间</summary>

画面定格在 1.2 秒。上排为正面、右侧、背面，下排为左侧、俯视、仰视。

![从六个视角查看同一时刻的 Astral Bloom](media/astral-views.png)

使用此示例或自己的项目[复现 266 个方向的检查](authoring.md#reproduce-the-full-camera-sweep)。命令会将各视角、时刻和投影方式的测量值保存到 CSV 文件。

</details>

## 用 AI 辅助创作（可选）

> 让一颗蓝色水晶出现，半秒后在它周围放出紫色闪电。保持水晶清晰可见，别让火花挡住它。给我看正面和俯视效果。

在连接了 MCP 的客户端里试试这段描述。也可以用编辑器的 AI 面板生成特效。勾选 **生成自定义着色器**，让 AI 设计新的动态表面图案。

- **通过 [MCP](../mcp/README.md) 使用 Codex 或 Claude** — 客户端中的模型可直接调用本地工具创建、预览、对比和导出项目。TsubuNova 无需额外的 API 密钥。使用编辑器顶部的 **MCP** 与同一台电脑上的客户端共享项目版本。
- **外部聊天** — 复制生成的指令到聊天工具，再将返回的 JSON 粘贴到 TsubuNova 中。
- **直接调用 API** — 在 **API 设置** 中选择 OpenAI、Claude 或 Gemini，设置模型并输入密钥。可以仅在服务器运行期间使用，也可以按 Windows 用户加密保存。还可参考[环境变量示例](../.env.example)。

直接生成会将提示词和选定的输入发送给服务商。AI 优化还会发送预览帧，可能产生额外费用。编辑、本地检查和导出均可离线使用，无需密钥。

## 分享你的作品

**请以文件形式发送原始 PNG。** 图片包含整个项目、隐藏图层、名称、着色器代码和封面视角。缩放或转发可能使项目数据丢失。API 设置、参考素材和本地历史不会随图片共享。

做出了魔法、天气或其他有趣的特效？欢迎带上 **#TsubuNova** 分享一段短视频。如果希望把作品作为可复用的示例贡献给项目，请在[拉取请求](../CONTRIBUTING.md)中附上可编辑的 JSON、预览图和相机角度。

## 相关资料

- [制作、着色器与渲染](authoring.md) · [Azure Helix 示例](../examples/AzureHelix.tsubunova.json)
- 从源码运行时，完成开发环境设置后执行 `npm run test:coverage`，即可查看 Node 测试未覆盖的模块。本地版界面可另行[使用 Chrome 检查](../CONTRIBUTING.md#check-the-local-editor)。
- 使用 .NET 10 [编译测试项目](../CONTRIBUTING.md#check-the-managed-export)，即可从源码检查共用的 C# 模拟代码和 Godot 脚本，无需启动引擎。
- 修改源码后，在开发环境中运行 `npm run lint` 和 `npm run typecheck`。类型检查目前仅覆盖[已启用检查的模块](../CONTRIBUTING.md#check-javascript)。
- [MCP 设置和工具列表](../mcp/README.md) · [开发与测试](../CONTRIBUTING.md)
- [MIT 许可证](../LICENSE) · [第三方依赖许可声明](../mcp/THIRD-PARTY.txt) · [预览音效来源](../web/SOUND-CREDITS.md)
