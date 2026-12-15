# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · **日本語** · [简体中文](README.zh-CN.md) · [한국어](README.ko.md)

TsubuNova は、ゲームで使う3Dエフェクトを自分のPCのブラウザで作れるツールです。結晶に雷をまとわせたり、光の輪の中で花を咲かせたり、水しぶきを2Dアニメーションにしたりできます。

**制作からプレビュー、書き出しまでオフラインで完結します。** コードを書く必要はありません。API キー、ゲームエンジン、Blender がなくても始められます。作った作品は Unreal Engine・Unity・Godot で使えるほか、背景が透ける PNG シートにもできます。

**[Windows x64 版をダウンロード](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS・Linux 版（Node.js）](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [配布ファイル一覧](https://github.com/HarukiExplorer/tsubunova/releases/latest)

## 何ができる？

| 作りたいもの・試したいこと | TsubuNova でできること |
| --- | --- |
| 魔法やバリアを作りたい | 14カテゴリー・120種類のパーツを組み合わせたり、24種類の作例をアレンジしたりできます。「雷の炉心」なら、結晶が現れた後に雷が走るように調整できます。 |
| 攻撃が当たる瞬間に迫力を出したい | 盾が砕ける瞬間に衝撃波を広げ、閃光が消えるタイミングで火花を散らせます。光の強さが時間とともにどう変わるかもカーブで調整できます。 |
| シーンに動きを加えたい | 舞い散る花びら、雨、残り火を重ねられます。立体的な岩に煙をまとわせ、回り込んだときの見え方も確認できます。 |
| 横や真上から見ても自然にしたい | 好きな瞬間で一時停止してカメラを回し、同じ瞬間を6方向から比較できます。横から見ると消えてしまう模様も見つけられます。 |
| AI と別案を試したい | Codex や Claude に言葉で変更を頼み、MCP 経由で作った案を見比べてから、自分で色や動きを仕上げられます。 |

![ブラウザで素材を3つ組み合わせ、視点を回して書き出し画面を開く様子](media/studio.gif)

「光の花びら」「紫の光輪」「星屑」を重ねて明るさを調整し、カメラを回して確認する様子です。[月の庭のプロジェクトを開く](../examples/MoonGarden.tsubunova.json)

## 使い始める

- **Windows x64** では ZIP をすべて展開し、`TsubuNova.cmd` をダブルクリックします。ブラウザが自動で開きます。
- **macOS・Linux またはソースコードから起動する場合** は Node.js 22.15 以降を用意します。展開先で `node server.mjs` を実行し、[エディタを開きます](http://127.0.0.1:4317/)。

WebGL 2 対応ブラウザを使用してください。初期表示は英語です。画面上部の **English** から日本語・简体中文・한국어 に切り替えられます。作業中はターミナルを開いたままにし、終了するときは Ctrl+C を押します。

どちらのアプリにもすべての素材と作例が入っています。[24作例の一覧を見る](media/combinations.png)ことも、[編集用プロジェクト144件](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)を展開して `index.ja.html` から選ぶこともできます。画像だけ使いたい方には、[各64コマの透過PNGシート24件](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)も用意しています。

## 最初の作品を作る

1. **パーツ** から **新規作成** を選びます。カテゴリーを「すべて」から「組み合わせ作例」に切り替え、「月の庭」を選んでください。
2. 右側の「星屑」を選び、**開始時間** を **0.8秒**、**明るさ** を **0.4倍** に設定してみましょう。プレビューをドラッグすると、光の粒の奥にある花をいろいろな角度から見られます。
3. **適用** を押すと、3つのパーツが5つのレイヤーに展開されます。花びらの色を変えたり、**連動・カーブ** で時間に沿って値を変えたりできます。
4. Space キーで一時停止します。**品質チェック** で6つの時刻と6方向の見え方を確認できます。横から見えにくい平面の模様には、立体的な描画面を試せます。
5. **保存** で再編集用の `.tsubunova.json` をダウンロードします。別の作品に切り替える前に保存してください。**開く** から旧形式の `.flux.json` も読み込めます。

ループの継ぎ目が気になるときは、開始時刻・寿命・回転数を確認します。回り続ける模様なら、0秒から始めて再生が戻るまでにちょうど1回転させると、向きがそろいます。

## ゲームに組み込む

**書き出し** で用途を選びます。ゲーム中にカメラが動くなら、各エンジン向けの3D形式が適しています。2DゲームやUIで使うなら、好みの角度から撮った連番画像を1枚にまとめる「フリップブック」が便利です。どの ZIP にも再編集用のプロジェクトが入るので、後から別の形式にも書き出せます。

| 書き出し先 | 内容 | 導入手順 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ プラグインとマテリアルの導入コード | [Unreal 向けガイド](../unreal/INSTALL.txt) |
| Unity 6 | Built-in Render Pipeline 向け C# コンポーネントとシェーダー | [Unity 向けガイド](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 再利用できる 3D シーン、空間シェーダー、回転プレビュー（.NET 10 SDK） | [Godot 向けガイド](../godot/INSTALL.txt) |
| フリップブック | 視点を固定した透過 PNG シートと再生情報の JSON | [制作ガイド](authoring.md) |

## 自分で編集できるサンプル

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![青と金の花びらの周りをカメラが一周する様子](media/astral-bloom.gif) | ![金色の光の筋と火花が渦を巻いて上昇する様子](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![青い結晶脈のある玄武岩を一周するカメラ](media/crystal-vein.gif) | ![青緑の光が噴水のように弧を描く様子](media/spirit-bloom.gif) |

タイトルをクリックして元の JSON ファイルをダウンロードし、エディタにドラッグすると編集できます。**Astral Bloom** では花が開く様子を周囲から、**Crystal Vein** では静止した岩の表面をさまざまな角度から見られます。

[起動中のエディタで Astral Bloom を開く](http://127.0.0.1:4317/#shader)

<details>
<summary>Astral Bloom の同じ瞬間を6方向から見る</summary>

1.2秒の時点で、上段は正面・右側面・背面、下段は左側面・真上・真下です。

![同じ時刻のAstral Bloomを6方向から見た画像](media/astral-views.png)

同じサンプルや自分の作品で[266方向の検査を再現](authoring.md#reproduce-the-full-camera-sweep)できます。角度、時刻、投影方式ごとの測定値をCSVに保存します。

</details>

## AI と一緒に作る（任意）

> 青い結晶が現れ、0.5秒後に紫の雷が周囲を走る魔法を作って。火花で結晶が隠れないようにして、正面と真上から見せて。

MCP を接続したチャットには、このように依頼できます。エディタの AI パネルからも生成できます。**独自シェーダーを生成** を選ぶと、表面の模様やその動きも AI に依頼できます。

- **Codex・Claude と [MCP](../mcp/README.md) を使う** — 接続元の AI がローカルツールを呼び出し、作成・プレビュー・比較・書き出しを行います。TsubuNova 用の API キーは不要です。エディタの **MCP** から同じ PC のクライアントに作品を共有できます。
- **外部チャット** — 指示をコピーしてチャットに貼り付け、返ってきた JSON を TsubuNova に入力します。
- **API を直接使う** — **API 設定** で OpenAI、Claude、Gemini のいずれかを選び、モデルとキーを設定します。サーバーを終了するまで使う方法と、Windows ユーザー単位で暗号化して保存する方法があります。[環境変数の設定例](../.env.example) もあります。

API による生成では、指示と選択した入力をサービスに送信します。AI による改善では検査画像も送信し、追加料金が発生する場合があります。編集、ローカル検査、書き出しはキーなしでオフラインでも使えます。

## 関連資料

- [制作・シェーダー・動画出力](authoring.md) · [Azure Helix の作例](../examples/AzureHelix.tsubunova.json)
- [MCP の設定とツール一覧](../mcp/README.md) · [開発とテスト](../CONTRIBUTING.md)
- [MIT ライセンス](../LICENSE) · [同梱ライブラリのライセンス](../mcp/THIRD-PARTY.txt)
