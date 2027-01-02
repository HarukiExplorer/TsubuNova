# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · **日本語** · [简体中文](README.zh-CN.md) · [한국어](README.ko.md)

**ブラウザでゲーム用の3Dエフェクトを作れます。** 火花や煙、アニメーションするシェーダーを組み合わせ、視点を回して仕上がりを確認。Unreal Engine・Unity・Godot や透過PNGシートに書き出せます。

**[雷槍を試し撃ち](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance)** · **[Windows x64 版をダウンロード](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS・Linux 版（Node.js）](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [配布ファイル一覧](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![ブラックホールを回り込むカメラ、雷と氷の結晶、紅い花、光る2匹の鯉、不死鳥](media/showcase.gif)

*TsubuNova のシェーダーと粒子で制作した5作品です。手元で試せるプロジェクトは[自分で編集できるサンプル](#自分で編集できるサンプル)に掲載しています。*

256種類のパーツと88種類の組み合わせから、オフラインで制作できます。APIキー・Blender・ゲームエンジンは不要です。

## 使い始める

[ブラウザで試す](https://tsubunova-demo.h72067341.workers.dev/#weave) を開き、ドラッグで視点を回し、**Space** で一時停止します。端末を変える前に JSON か編集できる PNG を保存してください。ゲーム向け書き出し、フリップブック、MCP、AI への直接接続はダウンロード版で使えます。

- **Windows x64** では ZIP をすべて展開し、`TsubuNova.cmd` をダブルクリックします。ブラウザが自動で開きます。
- **macOS・Linux またはソースコードから起動する場合** は Node.js 22.15 以降を用意します。展開先で `node server.mjs` を実行し、[エディタを開きます](http://127.0.0.1:4317/)。

WebGL 2対応ブラウザを使い、編集中はターミナルを開いたままにします。終了はCtrl+Cです。

**素材だけ使いたいときは？** [88作例の一覧](media/combinations.png)から探せます。v5.1.0の配布物には、`index.ja.html` から選べる[パーツ256種・組み合わせ88作例・技10種・リプレイ付き着弾作例10点](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)と[各64コマの透過PNGシート88件](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)があります。

[ダウンロードの検証](../CONTRIBUTING.md#verify-a-download) · [SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt)

## 何ができる？

**[v5.1.0の新機能](../CHANGELOG.md)** · 着弾作例10点を再生し、技の各段階に合わせてローカルで効果音を作り、ゲーム内で試せます。追加設定でCodexやClaudeからもMCP経由で動画やSEを作成できます。

**`main` での変更** · [外部チャット](guide.ja.md#share)で「現在の作品をベースにする」をオフにし、作品全体の JSON を貼って「プレビューに反映」を選ぶと、配置、効果音設定、マーカー、技の分岐も保存できます。既存の作品を保護しながら編集する場合はオンにします。**Tab** で項目を移動し、**Space** で選択中のボタンを押せます。ステージでは **Space** で再生・一時停止、**Shift+F** で拡大表示を切り替えます。

**[PixiJS 3D プレビュー](guide.ja.md#pixi3d)（`main`）** · 「書き出し → PixiJS 3D」では背面の再生位置を保ちます。「視点をリセット」で配置や経路に合わせて表示し、「−1」「+1」で一時停止して 1/60 秒ずつ移動できます。描画モードを切り替えて同じ瞬間を比較してください。ZIP は CLI・MCP と同じ圧縮方式で、削減量は作品によります。再度書き出すと表示名より ID を優先し、ループをまたぐ `onCue` も通過順に届きます。各マーカーの通知は 1 回の更新につき最大 1 回です。

**かんたん → 組み合わせを探す → 月の庭** を開き、花びらの色を変えてみましょう。SEをオンにして、視点を回せます。

![ブラウザで3つのパーツを組み合わせて月の庭を作り、保存したカメラ移動を再生して書き出し先を選ぶ様子](media/studio.gif)

**ブラウザで試せる作例** · [イオンゲート](https://tsubunova-demo.h72067341.workers.dev/#beam) · [月光斬](https://tsubunova-demo.h72067341.workers.dev/#blade)

**試し撃ち** · 技を選び、画面を長押しして狙い、離すと発射します。**ガード**や**地面**を試したら、**この技を編集**でレイヤーとイベント設定を引き継げます。SEは初期状態で消音です。

**一発リプレイ** · 試し撃ちしたら **一発リプレイ** を開き、スロー再生や視点変更を試して、SE付きの動画を書き出せます。操作記録のJSONと作品は別に保存します。記録を開くと、着弾の編集対象も記録した分岐に切り替わります。記録と動画は各30秒までです。

`main` では技の作品を開き、操作記録の JSON をドロップするか「開く」で選びます。「[試し撃ちで開く](guide.ja.md#playtest)」を押すと、このタブの直近の記録だけが置き換わります。作品は 64 KiB、記録は 256 KiB までです。

**着弾作例** · [氷鏡](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) を開き、**作例を再生**で水面が氷の矢を跳ね返す様子を確認できます。編集できる作例は10点、各24層まで。前のリプレイは先に保存してください。

**ゲームで技を試す** · **書き出し → ゲーム向けの互換性を確認** で書き出し設定と導入手順を確認。UnrealのBlueprintで **Play Example**、Unityで **Skill Pool Prefab** の作成、Godot .NETで `SkillArena.tscn` を実行できます。1プール最大8発。実機の自動診断は行いません。

<details>
<summary>Stable Audio 3で効果音をローカル生成する設定手順 · Small SFX / Medium（v5.1.0）</summary>

1. ダウンロード版で **ミックス → 効果音を生成… → Stable Audio 3** を開きます。**Small SFX** または **Medium** を選び、**セットアップ手順** でOSに合ったコマンドをコピーします。
2. Hugging Faceで使いたいモデルの利用条件を確認してアクセス権を取得します。Gitとuvでエディターの外にPython環境を作り、ターミナルでログインしてモデルを取得します。Pythonとモデルは別途必要です。
3. 最後に表示された `TSUBUNOVA_SFX_PYTHON=` の行を `server.mjs` と同じ階層の `.env` に貼り付けます。Windows配布版では `app/.env` です。サーバーを再起動し、同じモデルを選んで **モデルを確認** を押します。
4. **環境を診断** でデバイスとキャッシュを確認できます。何度も試すときは、使用後2分間だけモデルを保持できます。
5. **スキルのSEをまとめて生成** を開くと、映像に合わせて試聴し、気に入ったWAVとプロンプトをブラウザに保存できます。
6. [MCP](../mcp/README.md#generate-sound-effects-locally)でも使うには、クライアントの起動設定に `TSUBUNOVA_SFX_PYTHON` と `TSUBUNOVA_MCP_STABLE_AUDIO=1` を追加します。「このスキルのSEをまとめて作って」と頼み、`.tsubunova` を開いてください。1回につきWAVは4本までです。

まずは落雷の音を作り、[聴き比べてレイヤーに追加](guide.ja.md#audio)してみましょう。モデルは個別に取得し、生成はオフラインで行えます。Mediumはより多くのメモリを使います。

</details>

[10種類の技を試し撃ち](guide.ja.md#playtest) · [パーツから組み立てる](guide.ja.md#parts) · [レーザーやビームを狙った位置に向ける](guide.ja.md#beams) · [レイヤーとカメラを動かす](guide.ja.md#motion) · [画像・モデル・シェーダーを使う](guide.ja.md#art)<br>
[音を付けて動画を作る](guide.ja.md#audio) · [品質と描画負荷を確認する](guide.ja.md#quality) · [ゲームに書き出す](guide.ja.md#export) · [PixiJS 3D で使う](guide.ja.md#pixi3d) · [作品を保存・共有する、AIを使う](guide.ja.md#share)

Codex や Claude を[同梱の MCP サーバー](../mcp/README.md)に接続すると、ローカルで制作・確認・書き出しができます。「雷槍を防御した時に水面で反射させてリプレイを保存して」と頼めます。1回30秒までです。 信頼できるFFmpegの絶対パスを `TSUBUNOVA_MCP_FFMPEG` に指定すると、音付きMP4も出力できます（最長30秒）。OpenAI・Claude・Gemini の API に直接接続すると、選択したデータが送信され、利用料が発生する場合があります。

## ゲームに組み込む

| 書き出し先 | 内容 | 導入手順 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ プラグインとマテリアルの導入コード | [Unreal 向けガイド](../unreal/INSTALL.txt) |
| Unity 6 | Built-in、URP、HDRP 向け C# コンポーネントとシェーダー | [Unity 向けガイド](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 再利用できる 3D シーン、空間シェーダー、回転プレビュー（.NET 10 SDK） | [Godot 向けガイド](../godot/INSTALL.txt) |
| PixiJS 3D | オフラインで完結する ZIP（`index.html`・JSON・ローカル JS を内蔵した単一 `runtime/`、CDN 不要。`?library=` は同じサイトの検証済みプロジェクト JSON のみ読み込み、JS は読み込まない。プレビューは独立したローカルアドレスでエディター内に表示。サーバーを再起動したあとは、エディターのページを再読み込みすると再び表示できる） | [書き出しガイド](guide.ja.md#pixi3d) |
| フリップブック | 視点を固定した透過 PNG シートと再生情報の JSON | [制作ガイド](guide.ja.md#export) |

**`main` の PixiJS 3D** · 配布版 v5.1.0 には含まれていません。**書き出し → ゲーム向けの互換性を確認 → PixiJS 3D** で、ゲーム側に必要な処理を確認できます。CLI・MCP では技10件と着弾作例10件をまとめて出力できます。1つの ZIP につき最大64作品、表面シェーダーは合計256種類までです。既存の ZIP は再度書き出すと、選択肢やプリセットの名前が文字列のまま表示されます。

## 自分で編集できるサンプル

**Aurora Weave** · [編集できるPNG](../examples/AuroraWeave.tsubunova.png) · [作品のJSON](../examples/AuroraWeave.tsubunova.json) · [Azure Helix の作例](../examples/AzureHelix.tsubunova.json)

JSONか編集用PNGをそのまま開けます。編集用PNGには非表示のレイヤーも含まれます。

<details>
<summary>技10種と着弾作例10点を試す</summary>

![着弾作例](../web/impacts.png)

[雷火炉](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace) · [氷鏡](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) · [火扇](https://tsubunova-demo.h72067341.workers.dev/#play-cinder-fan) · [返し刃](https://tsubunova-demo.h72067341.workers.dev/#play-blade-parry) · [雷の水庭](https://tsubunova-demo.h72067341.workers.dev/#play-storm-pool)<br>
[晶裂](https://tsubunova-demo.h72067341.workers.dev/#play-prism-burst) · [翡翠の泉](https://tsubunova-demo.h72067341.workers.dev/#play-jade-spring) · [熔岩断層](https://tsubunova-demo.h72067341.workers.dev/#play-magma-fault) · [反響壁](https://tsubunova-demo.h72067341.workers.dev/#play-echo-deflect) · [裂界嵐](https://tsubunova-demo.h72067341.workers.dev/#play-rift-storm)

![10種類の技を試し撃ち](../web/skills.png)

[雷槍](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance) · [氷晶の矢](https://tsubunova-demo.h72067341.workers.dev/#play-rime-arrow) · [焔星弾](https://tsubunova-demo.h72067341.workers.dev/#play-flare-seed) · [風の刃](https://tsubunova-demo.h72067341.workers.dev/#play-gale-crescent) · [潮騒の鈴](https://tsubunova-demo.h72067341.workers.dev/#play-tide-bell)<br>
[光晶砲](https://tsubunova-demo.h72067341.workers.dev/#play-prism-rail) · [翠蓮の種](https://tsubunova-demo.h72067341.workers.dev/#play-lotus-bloom) · [岩砕き](https://tsubunova-demo.h72067341.workers.dev/#play-fault-hammer) · [星音環](https://tsubunova-demo.h72067341.workers.dev/#play-echo-ring) · [宵の裂け目](https://tsubunova-demo.h72067341.workers.dev/#play-night-rift)

</details>

<details>
<summary>編集用プロジェクトとGIF</summary>

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![青と金の花びらの周りをカメラが一周する様子](media/astral-bloom.gif) | ![金色の光の筋と火花が渦を巻いて上昇する様子](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![青い結晶脈のある玄武岩を一周するカメラ](media/crystal-vein.gif) | ![青緑の光が噴水のように弧を描く様子](media/spirit-bloom.gif) |

![同じ時刻のAstral Bloomを6方向から見た画像](media/astral-views.png)

</details>

## 関連資料

- [使い方ガイド](guide.ja.md) · [制作リファレンス（英語）](authoring.md) · [変更履歴](../CHANGELOG.md)
- [Oxlint で JavaScript をチェック](../CONTRIBUTING.md#check-javascript) · `npm run lint` で未定義の名前や未使用の変数を確認できます。
- [C++ と Wasm の結果を比較](../CONTRIBUTING.md#verification-for-rendering-changes) · C++17 対応の Clang で `npm run verify` を実行します。Apple Silicon でも同じ許容誤差で検証できます。丸めの設定は比較用プログラムだけに適用します。
- [MCP の設定とツール一覧](../mcp/README.md) · [開発とテスト](../CONTRIBUTING.md)
- [Node.js 24 と Wrangler で Web 体験版をローカル起動](../CONTRIBUTING.md#check-the-web-demo) · `/#weave` を開いて編集用 PNG を保存できます。
- [Playwright で Chrome のエディタ操作をテスト](../CONTRIBUTING.md#check-the-local-editor)
- [MIT ライセンス](../LICENSE) · [同梱ライブラリのライセンス](../mcp/THIRD-PARTY.txt) · [試聴用効果音のクレジット](../web/SOUND-CREDITS.md)
