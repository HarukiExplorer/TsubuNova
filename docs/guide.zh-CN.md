# TsubuNova 使用指南

[English](guide.md) · [日本語](guide.ja.md) · **简体中文** · [한국어](guide.ko.md)

[返回启动步骤](README.zh-CN.md) · [更新日志](../CHANGELOG.md)

更详细的技术说明请参阅[创作参考手册](authoring.md)。本页中指向该手册的链接均为英文。

- [试玩技能](#playtest)
- [用部件搭建特效](#parts)
- [调整激光或光束的方向](#beams)
- [为图层和相机设置动画](#motion)
- [使用图像、模型和着色器](#art)
- [混合音效并制作视频](#audio)
- [检查画质与性能](#quality)
- [导出到游戏](#export)
- [在 PixiJS 3D 中使用](#pixi3d)
- [保存、分享和使用 AI](#share)

<a id="playtest"></a>

## 试玩技能

**[试射雷霆之枪](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance)**，也可以任选十种技能之一。长按画面瞄准，松开发射。切换格挡或地面，选择**编辑此技能**即可保留图层和事件绑定。音效默认静音。

除十种基础技能外，**命中示例**还提供十个新示例。打开[冰镜](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror)或[雷火炉](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace)并选择**播放示范**，即可还原瞄准与镜头运动。此操作会替换上次回放，如需保留请先保存。用**命中效果**调整材质、震动和打击停顿，通过**编辑此技能**保留图层。使用 Parts 压缩包时，先打开 `impacts/` 下的作品，再通过**单次回放 → 打开回放**载入同名的 `.tsubunova.replay.json` 文件。

选择命中、格挡或地面，再打开**命中效果**。在画面中瞄准，设置法线（XYZ，+Z 向上）。为金属、泥土或水面加上连锁闪电、反射光束、三束分裂和残留效果。**预览效果**仅替换示例的一个事件，或将图层追加到当前技能的副本。点**还原**可撤销。区间至少需 0.35 秒和 2–6 个空余图层。复杂示例可选择省略无声的命中装饰。镜头震动、闪光和停顿默认关闭，只用于试玩、回放和视频。

发射后打开**单次回放**，可暂停、以 1/60 秒步进或旋转视角。编辑后用**对比原技能**切换回录制时的技能。保存的操作记录可用于其他技能。视频可带音效，慢放时音高也会降低。请另存项目和关联录音。

操作区下方会显示满蓄力、飞行和所选结果的时长及总和。试试更改格挡的事件或蓄力时间。事件旁的时钟表示原时间轴的位置。

长按**空格键**蓄力，松开发射。发射前用 **1、2、3** 选择命中、格挡或地面。**Esc** 可中断。右键拖动，或打开旋转按钮后拖动，从背后观察。**自动演示**会以满蓄力播放一次。

将格挡绑定到 `ground` 后比较两次发射。可调节蓄力时间、亮度、大小和音效音量。关闭面板可放弃更改，应用后也可一步撤销。在**轨道 → 游戏事件**中添加一个循环蓄力区间和至少一个单次区间，即可测试自己的项目。只有关联了投射特效才能移动目标。

![命中示例](../web/impacts.png)

[雷火炉](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace) · [冰镜](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) · [烬火扇](https://tsubunova-demo.h72067341.workers.dev/#play-cinder-fan) · [回锋](https://tsubunova-demo.h72067341.workers.dev/#play-blade-parry) · [雷池](https://tsubunova-demo.h72067341.workers.dev/#play-storm-pool)<br>
[棱光迸裂](https://tsubunova-demo.h72067341.workers.dev/#play-prism-burst) · [翡翠泉](https://tsubunova-demo.h72067341.workers.dev/#play-jade-spring) · [熔岩断层](https://tsubunova-demo.h72067341.workers.dev/#play-magma-fault) · [回声壁](https://tsubunova-demo.h72067341.workers.dev/#play-echo-deflect) · [裂隙风暴](https://tsubunova-demo.h72067341.workers.dev/#play-rift-storm)

![试玩全部十种技能](../web/skills.png)

[雷霆之枪](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance) · [霜晶箭](https://tsubunova-demo.h72067341.workers.dev/#play-rime-arrow) · [炽阳弹](https://tsubunova-demo.h72067341.workers.dev/#play-flare-seed) · [疾风刃](https://tsubunova-demo.h72067341.workers.dev/#play-gale-crescent) · [潮汐铃](https://tsubunova-demo.h72067341.workers.dev/#play-tide-bell)<br>
[棱晶轨道炮](https://tsubunova-demo.h72067341.workers.dev/#play-prism-rail) · [翡翠莲](https://tsubunova-demo.h72067341.workers.dev/#play-lotus-bloom) · [裂地锤](https://tsubunova-demo.h72067341.workers.dev/#play-fault-hammer) · [星音环](https://tsubunova-demo.h72067341.workers.dev/#play-echo-ring) · [暮夜裂隙](https://tsubunova-demo.h72067341.workers.dev/#play-night-rift)

<a id="parts"></a>

## 用部件搭建特效

离线浏览时，解压 `TsubuNova-Parts.zip` 并打开 `index.zh-CN.html`。点击卡片保存可编辑的副本，将 JSON 文件拖进编辑器，或直接打开文件夹中的原件。十种技能的项目文件位于 `skills/`。

三个部件会展开为五个可单独编辑的图层。[获取“月之庭”项目](../examples/MoonGarden.tsubunova.json)

1. 选择**简洁 → 浏览组合 → 月之庭**。在完整模式下，也可从**部件 → 新建特效 → 组合示例**找到这张卡片。
2. 开启 **SE**，拖动预览画面，观察花瓣如何围绕发光的花心弯曲。想让光点更柔和，可将“星尘”的 **开始时间** 设为 **0.8 秒**，把 **亮度** 调到 **0.4 倍**。
3. 点击**应用**，三个部件会展开成五个可单独编辑的图层。试着改变花瓣的颜色，再切换到**完整 → 联动与曲线**，让参数随时间变化。
4. 按空格键暂停，拖动视角，从侧面和上方观察花瓣。在下载版中，可用**质量检查**比较六个时刻、六个方向的效果。
5. 点击 **保存** 下载可编辑的 `.tsubunova.json` 文件。切换作品前请先保存。**打开** 也支持旧版 `.flux.json` 文件。

**试做发光水母**　打开 **部件 → 新建特效 → 组合示例**，搜索“水母伞盖”。选择“发光水母”，将“夜光浮游生物”的 **亮度** 调到 **0.4 倍**，拖动预览画面，从下方观察。点击 **应用**，就能分层编辑伞盖、触须和浮游生物。即使界面是英文，也能用中文等四种语言的部件名查找示例。

可以跨类别组合部件。每个作品最多包含 24 个图层和 8,192 个粒子，一个部件可能占用多个图层。节奏特效的节拍已预设，可通过时间曲线调整。

| 想实现的效果 | 可以这样做 |
| --- | --- |
| 制作法术或护盾 | 自由组合 24 个类别中的 256 种部件，或改编 88 个组合示例。试试“雷暴核心”，让水晶先出现，再引出闪电。 |
| 整理和备份部件 | 悬停或用键盘选中卡片可静音预览。在**部件 → 文件夹和标签**中收藏、添加标签、按使用情况排序，再选择**备份部件库**。可从最大 40 MiB 的私人 JSON 文件中[恢复](authoring.md#move-your-personal-library)最多 512 个项目（每个最多 64 KiB）及署名信息。请另存 WAV。 |
| 重用组合 | 在**部件**中保存所选部件。每个浏览器的**我的部件**最多保存 512 项。重新打开即可调整或替换一组部件，下载 JSON 即可备份。 |
| 与团队分享部件 | 在**我的部件**中选择**创建素材包**。打开 `.tsubunova-pack.zip` 时可以只选需要的部件。[MCP](../mcp/README.md) 工具 `tsubunova_export_pack` 需要 1 到 24 个项目 ID、名称、作者和使用条款。请在编辑器中选择是否附带原始 WAV。 |
| 让场景更生动 | 叠加雨滴和飘落的花瓣，或在“大地裂隙”中环绕岩石，观察岩石升起时裂纹逐渐发亮，然后落回尘土中。 岩石和烟雾预览会在每个视图内复用排序缓冲区。复杂场景的帧率仍取决于 GPU 性能。 |

<a id="beams"></a>

### 弯曲光束、挥动刀刃或瞄准移动目标

1. 在**部件 → 新建特效 → 激光与光束**中选择**螺旋光束**，点击**应用**。要给已有作品添加一道光束，点击图层工具栏中的**添加激光或光束**。
2. 修改**光束样式**、**粗细**和两端的颜色。在**完整 → 基本**中将**到达时间**设为 `0` 秒即可瞬间命中，设为 `0.2` 秒可以看到光束伸长，随后持续照射直到淡出。
3. 点击**设置起点和终点的 XYZ**，将**终点 Y** 设为 `80` 厘米、**弧高**设为 `45` 厘米，再拖动预览旋转视角。两端的 Z 相对于**基准高度**。起点和终点重合时不显示。复制图层可以添加更多光束。

在网页版或下载版试用[离子门](https://tsubunova-demo.h72067341.workers.dev/#beam)。导出到游戏和使用 MCP 需要 v4.7.0 或更新版本。将游戏算出的命中位置传给 `SetTargetLocation`。

用**发射**创建效果，编辑尾迹后在**导出**中检查 `ChargeComplete()` 和 `Hit()`。请将弹体连接到法阵结束事件。未命中时只有发射事件。

在光束的**三次贝塞尔路径**中将起点侧 Y 设为 60、终点侧 Y 设为 −60，旋转视角查看效果。游戏内指定目标的独立光束仍为直线。

在 **3D 变换**中平移、旋转图层或连同路径一起缩放。跟随的烟雾随父图层移动。镜头遮罩除外。

在完整模式中按 **W** 移动、**E** 旋转、**R** 缩放、**P** 编辑路径。拖动控制柄，按 Esc 取消。辅助线不会被导出。

在**发射**中，将「目标横向偏移」设为 32 cm，「目标横向速度 Y」设为 60 cm/s。开启「预判目标位置」让原本射偏的弹道命中。导出会保留轨迹和接触时间，实时碰撞由游戏处理。

打开[月光斩](https://tsubunova-demo.h72067341.workers.dev/#blade)，将转数设为负数即可反向挥动。在**部件 → 武器拖尾**中试用 8 种挥动轨迹，另有 8 个组合示例。游戏导出需要 4.7 版。

在**轨道 → 游戏事件**中将蓄力区间设为循环，从游戏调用 `TriggerEvent("release")` 即可发射。区间至少 0.05 秒，可在导出前预览。

在游戏中每帧调用 `SetWeaponEndpoints(grip, tip)`，拖尾就会跟随剑的实际动作。每个实例最多保留 96 个采样点。

在**部件**中搜索 `ion-gate`，精确匹配会排在最前。网页演示的**导出**会提示光束所需的桌面版本。在桌面版的 **MCP → 检查 MCP 功能**中粘贴 `tsubunova_capabilities` 返回的 `code`。更新旧服务器后请重新连接。

<a id="motion"></a>

## 为图层和相机设置动画

**连锁特效** · 在 [Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) 的**图表**中调整第一个触发点，闪光和闪电的时机会一起改变。通过下载版的 **Live Link**，可在游戏运行时预览颜色、运动和时间变化。

**设计发射与命中。** 打开**发射**试试炎弹、冰矛或雷击。拖动旋转视角，调整目标横向偏移，或直接跳到命中时刻。选择**命中时使用当前作品**即可让自己的特效在接触时播放。应用后可逐层编辑，MCP 可调用 `tsubunova_cast`。需预留五个图层，总时长不超过 30 秒。目标球仅用于预览。[试射](authoring.md#cast-a-projectile)

想让花瓣渐渐亮起？选中花瓣图层，打开 **联动与曲线 → 发光与密度**，选择 **淡入淡出**。拖动中间两个点可以调整持续发光的时间。此操作会替换所选曲线，可点击 **撤销** 恢复。

**试试镜头运动。** 在“月之庭”中按 **V**，依次选择 **载入示例视角** 和 **播放镜头运动**。按 **1、2、3** 可在相应视角暂停。已有视角时，可通过 **打开** 载入 [MoonGarden.views.json](../examples/MoonGarden.views.json) 来替换。三个视角在本浏览器的所有项目中共享。可用 FFmpeg [渲染为 MP4](authoring.md#save-and-replay-camera-views)。游戏中使用引擎的相机。

**应用后调整部件。** 按 **T**，拖动条或使用 ← → 移动整组。按住 Shift 单独移动，拖动右端调整时长，点击菱形打开曲线。勾选多行并输入组名即可分组。独奏只影响预览和试听。锁定可防止直接编辑，手动移动父图层时子图层仍会跟随。

| 想实现的效果 | 可以这样做 |
| --- | --- |
| 串联闪光和火花 | 打开 [Pulse Relay](https://tsubunova-demo.h72067341.workers.dev/#relay) 的**图表**，将 Crown 的触发位置从 75% 调至 50%，Arc 也会提前。拖动 **＋** 连接图层。每层最多一个父层。[操作指南](authoring.md#connect-layers-in-the-effect-graph) |
| 对齐闪光与冲击声 | 在**完整 → 联动与曲线**中按住 Shift 点击多个关键帧，移动或复制它们。用[贝塞尔手柄](authoring.md#edit-a-group-of-keys)调整过渡。在**轨道**中可显示波形、放大至 8 倍并设置 IN 和 OUT 循环播放选段。每个项目可保存 32 个标记。 |
| 让火花绕开球体 | 打开 [Ember Cascade](../examples/EmberCascade.tsubunova.json)，选择 **Cinders → 力场**，将球体半径设为 0 后撤销。地面与球体作用于 9 种轨迹的粒子中心，独立于游戏场景几何体。 |
| 让粒子撞上斜坡或模型 | 在 **Ember Cascade → Cinders → 力场** 中选择 **斜坡** 或打开静态 OBJ 或 GLB，旋转琥珀色辅助线。每层可设置一个固定的双面碰撞面，随特效导出至三种引擎。每个项目最多 4,096 个碰撞三角形。 |
| 修改后回到同一画面 | 暂停后按 **Shift + 1** 保存视角。调整辉光并旋转画面，再按 **1** 回到相同的角度、缩放和时间。 |
| 撤销编辑 | 在**混音**中更改风格，再选择**应用混音**。每次撤销或重做只自动保存一次。即使浏览器存储空间已满，当前标签页仍可保留最近 70 步。关闭前请保存文件。 |

![从正面、上方和背面观察同一片火花](media/ember-cascade.png)

<a id="art"></a>

## 使用图像、模型和着色器

打开 PNG、WebP 或简单 SVG 并应用，选择**添加纹理动画**。把平铺次数调到 2，试试少量波纹。此功能仅限图片图层，编辑器和游戏共用 65 × 65 网格。

选择**帮助与快捷键 → 打开 Aurora Weave**，播放 8 秒循环。选择 **Silk → 编辑着色器 → 节点**，在下方菜单中选择 `wave`。将第一个输入值从 `0.49` 改为 `0.22`，光带的起伏会变得平缓。

**导入 3D 模型** 拖入 OBJ 或静态 GLB 即可添加 3D 模型。选择**棱晶**、**合金**或**熔岩**，拖动预览形状。要替换岩石，请选择该图层并点击**载入 OBJ 或 GLB**。仅导入形状，每个文件上限 4 MiB、2,048 个顶点、3,072 个三角形。项目总大小仍限 64 KiB。

**让自己的图案发光。** 拖入静态 PNG、WebP 或简单 SVG，包裹在球面或花瓣上，选择**扫光**并拖动查看各个角度。黑色图标可用**透明度蒙版**。每张图转换为 65 × 65 网格，项目容量允许时最多三张。[图像格式与限制](authoring.md#draw-with-your-own-image)

**不写代码也能制作脉冲。** 依次选择**添加着色器 → 节点 → 载入图案… → 脉冲**。点击 `intensity` 中的 `2.5`，将下方的数值改为 `4`，再点击**应用到项目**。用**导出 → 可编辑 PNG** 分享带有封面的项目。节点支持着色器图层和岩石、烟雾的自定义材质。重新打开后自动排列。编辑节点会重新生成源代码，原有格式和注释会丢失。

**为烟雾打光** 给同一缕烟雾换两种光。在**部件 → 新建特效**中搜索 `smoke-column`（烟柱）并应用。暂停在 1.3 秒，在**渲染 → 灯光**中切换**月光烟雾**和**琥珀烟雾**，再试试柔化阴影。选择**仅粒子**时无法使用这些选项。[烟雾照明](authoring.md#light-smoke)

**比较光照**　在 **Ember Cascade** 中点击 **固定 A**，选择 **渲染 → 逆光**，然后点击 **对比**。光照影响岩石、碎片和体积气体。在 **导出 → 序列图集** 中，将 **边缘平滑** 设为 2×2，**运动模糊** 设为 2×，每像素会采样 8 次，耗时更长。两项均可选。

### 试用十种材质

![球面与岩石上的十种材质](../web/materials.png)

选择**添加着色器 → 光冕**，旋转视角观察高光如何沿轮廓移动。同一面板还有**溶解、水流、光栅、星云**。在不透明网格上，这些材质会改变表面颜色与光照。

选择**添加着色器 → 熔岩**或编辑岩石着色器。旋转预览并调整细节、循环次数和高光，也可用代码或节点继续编辑。MCP 支持 `tsubunova_material`。上排为球面，下排为不透明岩石。玻璃和液体使用风格化着色器。

<a id="audio"></a>

## 混合音效并制作视频

**制作音效** 打开 **SE** 旁的**混音**，对照画面对比八个版本，也可单独保存一个图层的 WAV。点击**关联 WAV…** 加入录音或生成的音效。刷新后，打开便携项目或为 JSON 项目重新关联同一文件。[调整音效](authoring.md#listen-while-editing)

**技能音效。** 编辑雷霆之枪，在 **混音 → 生成音效 → 为此技能生成整套音效** 中选择格挡并按阶段编辑提示词。一次本地生成最多处理 4 个未锁定且未链接音频的图层。**结合特效试听** 不会修改作品。用 **用于混音** 更新草稿后再应用。将声音复制至候选列表并保存到 **收藏的声音**，可在此浏览器保留最多 24 份 WAV 和设置，合计 64 MiB。清除站点数据会删除收藏。

**检查环境** 显示已安装的版本、所选模型的缓存，以及 CUDA 可用时的剩余显存，不会下载或加载模型。用 **检查模型** 实际加载。启用内存保留后，每次成功检查或生成都会重新计时，空闲 2 分钟后自动释放。切换到另一模型执行任务会替换之前的模型。也可随时点击 **卸载模型以释放内存**。

**在本机生成音效** 在下载版中打开 **混音 → 生成音效… → Stable Audio 3 → 设置指南**，根据系统选择相应的命令。[Small SFX 和 Medium](authoring.md#set-up-stable-audio-3) 需分别配置一次。压缩包不含 Python 和模型文件。重启后点击**检查模型**。Medium 占用更多内存。

**对比两种模型** 先用 **Small SFX** [生成音效](authoring.md#generate-a-sound)，例如雷声。点击**复用设置**，切换到 **Medium** 再次生成。每个候选都会显示模型名称。以相同的试听响度进行比较，保存喜欢的 WAV。

**云端选项** 使用 [ElevenLabs SFX v3](authoring.md#use-elevenlabs-sfx-v3) 时，请在**管理密钥**中设置密钥。生成时会向 ElevenLabs 发送描述和音效参数并消耗额度。每段时长 0.5–30 秒。使用内置音效混音无需配置任何服务。

**制作视频** 在**导出 → 视频**中选择**环绕**或**已存视角**，勾选**包含立体声音效**即可试听混音。在网页版或下载版中预览并保存横屏、方形或竖屏视频，最长 30 秒。MP4 和 WebM 支持情况取决于浏览器。[渲染视频](authoring.md#render-a-video)

| 想实现的效果 | 可以这样做 |
| --- | --- |
| 让打击声更厚重 | 在**混音 → 均衡与动态**中选择**厚重**，调整低音、高音、压缩比和混响发送。选择**平直**以重置。生成音效的匹配响度只用于试听。 |
| 增强打击感 | 让冲击波在护盾破碎的瞬间扩散，闪光结束后再溅出火花。用曲线控制光芒的衰减。 |
| 让声音跟上闪光 | 在**混音 → 关联 WAV → 裁剪与同步**中拖动白色边缘，或用**起音对齐图层**将首次起音移至图层起点。保留原始 WAV，最短选择 10 毫秒。 |
| 比较本机生成的音效 | 在下载版的**混音 → 生成音效**中将**每次生成**设为 3，然后在本机生成。需先配置本地模型。只加载一次，最多 4 段，总计 30 秒。 |
| 听音效判断时机 | 在 **部件** 中选择“雷暴核心”，开启 **SE**，调整闪电的开始时间，再次播放并听取变化。 |
| 管理录音 | 在**混音**中关联 WAV，展开**录音列表**查看使用状态、保存原始文件并释放空间。每个标签页最多 24 个 WAV，合计 64 MiB。刷新后清空。 |
| 保存游戏音效 | 选择**混音 → 保存 WAV** 或使用 `tsubunova_export_sound` 单独保存 48 kHz、24 位 WAV。使用独奏可仅导出一个图层。下载版的**导出 → 游戏 ZIP 音效**可打包 48 kHz、16 位单声道或立体声 WAV 和[时间数据](authoring.md#add-sound-to-a-game-library)。请在游戏中配置播放。 |

<a id="quality"></a>

## 检查画质与性能

**查看大量粒子** · 在**部件**中搜索 `sleet-squall`。火花和拖尾符合条件时会自动使用 WebGL 2 实例化绘制。包含网格或烟雾的场景按深度绘制。视频渲染完毕后，可在下方查看烟雾的渲染方式和网格分辨率。[渲染详情](authoring.md#particle-and-smoke-quality)

| 想实现的效果 | 可以这样做 |
| --- | --- |
| 检查瞬间动作 | 编辑时启用**快速预览**，暂停后恢复完整画质。下载版的**质量检查 → 6 个时刻 × 6 个方向**可[检查短暂闪光](authoring.md#review-six-views-over-time)。用**软粒子**柔化与物体接触的边缘。无纹理的曲面波和着色器可调整**曲面细分**。 |
| 减少远处的粒子 | 在 **渲染 → 启用距离淡出** 中，选择 **近距离** 和 **远距离** 进行对比。游戏相机按米控制淡出。固定网格、烟雾和少量粒子保持原样。PNG 和视频保留所有粒子。 |
| 找出开销大的图层 | 在 **质量检查 → 渲染开销** 中查看重绘热图。选择 **移动端 → 生成轻量版本**，对比两版后再应用。数据来自 12 张预览，实际帧耗时请在目标设备测量。 |
| 制作轻量版 | 在**变体 → 5 档画质**中选择 Low，开启“左侧显示原作”，拖动分界线、旋转视角并预览后再应用。下载版还可测量屏幕重叠和像素变化。锁定图层和固定网格可能仍会产生较高开销。 |
| 对比不同方案 | 在**变体**中选择要修改的参数，查看同一时刻的九种效果。选中喜欢的效果后点击**基于此方案生成**。 |
| 检查不同视角下的表现 | 暂停在击中的一刻，旋转视角并对比六个方向，找出从侧面看会消失的图案。 |

使用此示例或自己的项目[复现 266 个方向的检查](authoring.md#reproduce-the-full-camera-sweep)。命令会将各视角、时刻和投影方式的测量值保存到 CSV 文件。

<a id="export"></a>

## 导出到游戏

**在游戏中复用特效** · 重新导出后，调用 `SetTargetLocation` 指定世界坐标，再用 `SetRadius(1.5f)` 和 `Play()` 以 1.5 倍大小播放。请保留投射效果前五层的顺序、路径和关联。碰撞由游戏处理。[Unreal](../unreal/INSTALL.txt) · [Unity](../unity/INSTALL.txt) · [Godot](../godot/INSTALL.txt)

**检查游戏兼容性** · 在下载版打开 **导出 → 检查游戏兼容性**，选择目标引擎和 Unity 管线。查看建议后可在此面板导出 ZIP。更新目标不匹配、音频距离错误、缺少 WAV 或未确认分发权限时，该按钮不可用。增量包和静音混音仅提示。此检查不探测设备，不验证构建，也不能预测帧率。`tsubunova_plan_export` 的 `compatibility` 字段提供检查清单。

**预制体和 GDScript 示例** · 导出技能。在 Unity 6 导入 `Assets/TsubuNova`，选择 **Tools → TsubuNova → Create Skill Pool Prefab**，把预制体拖到主摄像机前。在 Godot 4.8 .NET 构建项目，打开 `SkillArena.tscn` 后按 F6。按 1、2、3 选择命中、防御或地面，按住空格蓄力后松开。GDScript 示例调用 C# 运行时。两者默认静音，依照 ZIP 的 `README.txt` 安装 48 kHz PCM WAV。世界坐标以米为单位。将发射时的 ID 传给 `ResolveShot`，避免迟到的碰撞事件影响复用后的对象。

**蓝图示例** · 导出 Thunder Lance 并按 ZIP 中的 README 安装插件。将 **TsubuNova Skill Pool** 放入关卡，从 BeginPlay 调用 **Play Example**，传入镜头可见的两个世界坐标（厘米）。若导出了音效，构建前复制 `Audio` 到 `Plugins/TsubuNova/Audio` 并在池中启用音效。用 **Begin Shot** 返回的编号调用 **Release Shot**，游戏确认碰撞后再调用 **Resolve Shot**。编号 0 表示无效或池已满。每池最多 8 发。

**保持游戏中的引用** · 在“播放与相机设置”中将游戏特效 ID 设为 `ice_hit`，导出后即可从 Unreal、Unity 或 Godot 调用 `SelectEffect`。编辑后在“导出”中选择上次的 `TsubuNova.manifest.json` [仅下载改动](authoring.md#update-an-existing-game-export)。补丁只能用于同一引擎、渲染管线和对应版本。

**在 Unity 中使用。** 选择**导出 → Unity 6** 和项目所用的渲染管线。下载 ZIP 并将 `Assets/TsubuNova` 复制到项目中。每个 ZIP 仅适用于一种管线。若要在 URP 或 HDRP 中折射背景，请按包内 `README.txt` 的说明进行额外设置。

| 想实现的效果 | 可以这样做 |
| --- | --- |
| 预估游戏导出工作量 | 使用**导出 → 估算游戏导出工作量** 或 `tsubunova_plan_export` 查看峰值粒子数、网格和未压缩的烟雾数据。压缩后的大小会不同。再次导出可[复用未变的资源](authoring.md#repeat-a-game-export)。每个进程最多缓存 64 MiB，闲置五分钟后清除。在源码目录中运行 `node scripts/export.mjs --plan --game-audio stereo`，可先估算而不写入 ZIP。 |
| 在游戏中预览修改 | 在下载版中选择**导出 → Live Link**，打开游戏项目中的 `TsubuNova.tnlive`，再在引擎播放器上启用该功能。修改颜色或拖动播放头定格。需要桌面版 Chrome 或 Edge。[设置与限制](authoring.md#preview-changes-with-live-link) |
| 导出多档画质 | 下载版选择**导出 → 为游戏导出全部 5 档画质**。在 Unreal、Unity 或 Godot 中选择 `ice_hit-low` 等 ID 播放。一次一个项目，[烟雾烘焙数据合计上限为 192 MiB](authoring.md#compare-five-quality-levels)。 |

缩短翻页动画的导出范围后，`Atlas.json` 中会写入 `loop: false`。仅完整时间轴继承项目的循环设置，随附项目仍保留原设置。

**将混音放入游戏 ZIP** · 默认不包含音频。可选单声道 3D 声源或立体声，WAV 合计不超过 64 MiB。使用关联录音前请确认混音的分发权限。MCP 导出游戏 ZIP 时仅支持内置音源。在 [Godot 演示](authoring.md#play-exported-sound-in-the-godot-demo)中按 **S** 试听。在游戏中用 `TsubuNova.audio.json` 同步播放。更新时请保留相同的音频设置，以继续包含这些文件。

**更新 Unreal 项目时**，请重新构建导出的插件，运行 `TsubuNova.InstallMaterial` 并替换手动指定的材质。这可修复 5.8 编译错误和烟雾中出现蓝色方块的问题。原有资源会保留。

重新导出 Unity 或 Godot 资源后，花瓣和光迹会更平滑。在 Godot 中打开 Sakura Drift 并旋转相机，查看花瓣边缘。

<a id="pixi3d"></a>

## 在 PixiJS 3D 中使用

打开 **熔岩断层（Magma Fault）**，选择**导出 → 检查游戏兼容性 → PixiJS 3D**。可以直接播放特效，输入和技能分支由游戏处理。ZIP 中不含烘焙的烟雾帧、OBJ 文件和游戏 WAV。增量包和分画质设置会为其他导出目标保留。

要批量导出，请在仓库根目录运行以下命令。去掉 `--plan` 即可写入 ZIP。`shaderSlots` 表示单个作品所需的最大槽位数，`shaderPrograms` 表示整个 ZIP 中不同表面着色器的数量，包括不同配色。一次最多可指定 64 个作品。超过 256 种时会按输入顺序提示各批次的范围。单个作品的着色器限制和 64 KiB 大小限制保持不变。分批导出时，请在运行下一批 CLI 命令前移动 `output/TsubuNova-Pixi3D.zip` 或将其重命名，以免被覆盖。

```sh
node scripts/export.mjs --engine pixi3d --plan examples/AuroraWeave.tsubunova.json examples/AzureHelix.tsubunova.json
```

把特效导出到你自己的 PixiJS 3D（`pixi.js` 8.24+、`@pixi/3d` 0.2.x）场景，编辑器预览画布保持不变。导出的 ZIP 解压后结构干净、开箱即用：根目录只有 `index.html`（英文演示页）、`TsubuNovaLibrary.json`（工程数据和预编译 GLSL/WGSL 曲面着色器）、单个 `runtime/` 目录（内含运行时代码与 WASM 内核）以及清单和说明文件，没有其它目录。

在编辑器点击 **导出 → PixiJS 3D**（自动忽略增量和游戏音频设置），或运行 `node scripts/export.mjs --engine pixi3d path/to/Effect.tsubunova.json`、调用 `POST /api/export`（`"engine":"pixi3d"`）或使用 MCP `tsubunova_export_pixi3d`。完整步骤见包内 `README.txt`（[详细说明](../pixi3d/INSTALL.txt)）。

将解压后的文件夹用任意静态 HTTP 服务器托管（VS Code Live Server、`python3 -m http.server` 或网站服务器），直接打开 `index.html` 即可，它会自动加载 `./runtime/` 和同目录的 `TsubuNovaLibrary.json`。`pixi.js`、`@pixi/3d`（含 WebGL 2 / WebGPU 子模块）和 dat.GUI 均已内置在 `runtime/vendor/` 中，import map 同时给出 SHA-384 摘要校验，无需联网或 CDN 即可离线运行。页面打开即自动播放，采用纯黑背景、自动取景相机和与编辑器一致的地面网格（原生模式与离屏面片模式均显示），左下角状态栏实时显示 FPS。dat.GUI 面板提供可实时切换的 **GPU backend**（**WebGPU** / **WebGL 2**，有适配器时默认 WebGPU，不可用时自动回退 WebGL 2）、渲染模式与特效下拉框（dat.GUI 只接收固定选项键，特效名称以纯文本写入）、循环/自动环绕/地面网格开关、速度与时间轴滑块以及底部操作按钮。编辑器中点击 **导出 → PixiJS 3D** 会弹出与导出视频一致的实时预览对话框，提供编辑器原生样式的参数控件、时间轴、**重置镜头**、**在新窗口打开**（打开上述带 dat.GUI 的独立演示页）和**导出 ZIP**。参数和时间轴在预览加载完成后才可操作，**导出 ZIP** 从一开始就可用。播放时拖动时间轴，松开后从所选位置继续播放。暂停时拖动则停在所选位置。**−1** 和 **+1** 会暂停播放，每次后退或前进 1/60 秒，不受播放速度影响。切换渲染模式可保持同一帧和视角。如果在编辑器页面保持打开的情况下重启了本地服务器，对话框会提示刷新页面，刷新后即可再次显示预览。该对话框的 iframe 从独立于编辑器的本地回环地址加载：编辑器 CSP 的 `frame-src` 只允许这个预览源（`script-src` 保持不变），预览页 CSP 的 `frame-ancestors` 只允许该编辑器源，内联脚本按 SHA-256 哈希放行（不含 `'unsafe-inline'`），对话框与预览页之间只通过 `postMessage` 通信（严格校验 `origin`、`source` 与命令白名单）。只有以 `?embed=1` 在框架中加载且父页面可信时，页面才接受这些命令：页面自身由 `http://127.0.0.1` 提供且父页面也位于 `http://127.0.0.1`（编辑器的情况），或父页面的源列在 `window.tsubunovaPixi3D.embedOrigins` 中。其他情况下，框架内的页面不接受命令，也不发送任何消息。可选参数：`?gpu=webgl` 或 `?gpu=webgpu` 指定初始后端，`?mode=offscreen` 进入透明预乘面片模式，`?library=` 指定同一站点上的另一个 JSON 库（宿主页可通过 `window.tsubunovaPixi3D.libraryOrigins` 放行其他来源）。URL 参数绝不会选择加载 JS 模块。通过 `?library=` 指定的库以 `untrustedLibrary: true` 方式加载：每个项目都必须通过与编辑器相同的项目校验，名称和 ID 取自校验后的项目，预编译着色器与音频链接会被忽略。宿主代码调用加载器时也可传入 `untrustedLibrary: true`；如需受信任的外部运行时，可设置 `window.tsubunovaPixi3D = { runtimeBaseUrl }`。

跨过循环边界时，`onCue` 也按播放顺序触发。每次更新中每个标记最多触发一次。如果在提示回调中重新播放，将取消上一次播放尚未触发的 `onComplete`。

在 npm 项目（`pixi.js@^8.24.0`、`@pixi/3d@^0.2.1`）中，把 `runtime/` 目录和 ZIP 根目录的 `TsubuNovaLibrary.json` 一起复制到静态资源目录（如 `public/effects/runtime/` 和 `public/effects/TsubuNovaLibrary.json`），在你自己的 `Application` 和 `View3D` 中调用 `loadTsubuNovaPixi3DNative(app, view, { libraryUrl: '/effects/TsubuNovaLibrary.json', wasmBaseUrl: '/effects/runtime/web/' })`，再 `fx.spawn(fx.list()[0].id, { position: { x: 0, y: 0, z: 0 } })`；相对 URL 会基于页面绝对 base URI 解析；不传选项时会自动加载未改动运行时模块上一级的 `../TsubuNovaLibrary.json` 和同级 `./web/` 下的 WASM。原生模式的四边形缓冲按需扩容并复用，超出硬上限时会通过 `onQuadLimit` 和 `instance.droppedQuads` 报告。它以三维网格写深度、三维粒子做深度测试并在盒体内步进体积烟，输出线性 HDR 颜色，可加 `BloomEffect` 获得辉光。

限制：仅支持完整数据 ZIP（拒绝 `previous`、`changesOnly`、`allLevels`）；不附游戏 WAV 音频，请用 `onCue` 回调播放声音；体积烟在盒体表面对场景几何做深度测试。`@pixi/3d` 处于开放测试阶段，请锁定版本。
<a id="share"></a>


## 保存、分享和使用 AI

**请以文件形式发送原始 PNG。** 图片包含整个项目、隐藏图层、名称、着色器代码和封面视角。缩放或转发可能使项目数据丢失。API 设置、参考素材和本地历史不会随图片共享。

**播放 MCP 技能** · 让客户端调用 `tsubunova_impact`，指定 `sample: thunder-lance`、`material: water`、`path: reflect`、`branch: guard`。将返回的版本 ID 和同一分支传给 `tsubunova_replay`。在编辑器的 MCP 中打开作品，在回放面板载入 `.tsubunova.replay.json`。该文件只记录最长 30 秒的操作，请单独保存作品。

**从聊天导出视频** · 在 MCP 启动配置中将 `TSUBUNOVA_MCP_FFMPEG` 设为可信 FFmpeg 可执行文件的绝对路径，需支持 libx264 和 AAC。重新连接后，可要求将回放导出为带声音的竖屏 MP4。`tsubunova_export_movie` 使用 CPU 渲染，默认 360p、24 帧/秒、静音。每次最长 30 秒、最大 128 MiB、处理限时 10 分钟。编辑器仍可直接导出视频，无需安装 FFmpeg。

**通过 MCP 生成本地音效** · 先准备模型，在 MCP 启动环境中设置 `TSUBUNOVA_SFX_PYTHON` 和 `TSUBUNOVA_MCP_STABLE_AUDIO=1` 后重新连接。用 `tsubunova_generate_sfx` 生成 1 至 4 个候选音效，或用 `tsubunova_sound_kit` 为尚未链接 WAV 的技能配音。打开返回的 `.tsubunova` 文件试听。用新作品 ID 和 `generated: true` 导出 WAV 或视频，视频还需 `sound: true`。请在编辑器中确认使用许可并导出游戏资源。

- **通过 [MCP](../mcp/README.md) 使用 Codex 或 Claude** — 客户端中的模型可直接调用本地工具创建、预览、对比和导出项目。TsubuNova 无需额外的 API 密钥。使用编辑器顶部的 **MCP** 与同一台电脑上的客户端共享项目版本。

直接生成会将提示词和选定的输入发送给服务商。AI 优化还会发送预览帧，可能产生额外费用。编辑、本地检查和导出均可离线使用，无需密钥。

**网页体验版** · 拖动以旋转视角查看 [Aurora Weave](https://tsubunova-demo.h72067341.workers.dev/#weave)，或打开 [Astral Bloom](https://tsubunova-demo.h72067341.workers.dev/#shader) 编辑花瓣。按**空格键**暂停特效，点击预览停止相机自动旋转，再拖动调整构图。选择**保存**下载 JSON，或选择**导出 → 可编辑 PNG**。两种文件都能用下载版打开。

特效在本机渲染，自动保存的数据只保存在当前浏览器中。更换设备前请先保存文件。你可以复制指令到外部聊天。如需导出适用于 Unreal Engine、Unity 或 Godot 的特效，请在下载版中打开 JSON 或可编辑 PNG，再选择**导出**。下载版还支持导出序列帧图集、检查质量、直连 AI 和使用 MCP。

在 **AI 编辑** 中选择图层或分组。系统会发送整个项目以提供上下文。局部编辑或存在锁定图层时，保留图层名称、顺序、全局设置和范围外的时间。对比使用当前取景和时间，A 结束后停在最后一帧。按 **J** 可在此浏览器的当前地址保存最多 32 个版本。请下载 JSON 长期备份。

| 想实现的效果 | 可以这样做 |
| --- | --- |
| 分享作品和镜头 | 用**导出 → 便携项目**将项目、可编辑预览与可选相机标记存为 .tsubunova 文件。打开或拖入即可继续。包含关联的 WAV 前，请确认可以分享原文件及其元数据。 |
| 用一张图片分享整个项目 | 选择**导出 → 可编辑 PNG**，选好封面帧并保存。用**打开**载入 [Astral Bloom 的 PNG](../examples/AstralBloom.tsubunova.png) 原文件，即可旋转、播放和改色。 |
| 借助 AI 尝试不同方案 | 通过 MCP 用自然语言让 Codex 或 Claude 修改特效。比较多个版本后，再自己微调颜色和动作。 |

[返回启动步骤](README.zh-CN.md) · [MCP](../mcp/README.md)
