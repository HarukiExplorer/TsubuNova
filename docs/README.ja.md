# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · **日本語** · [简体中文](README.zh-CN.md) · [한국어](README.ko.md)

**ブラウザでゲーム用の3Dエフェクトを作れます。** 火花や煙、アニメーションするシェーダーを組み合わせ、視点を回して仕上がりを確認。Unreal Engine・Unity・Godot や透過PNGシートに書き出せます。

**[Windows x64 版をダウンロード](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS・Linux 版（Node.js）](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [配布ファイル一覧](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![ブラックホールを回り込むカメラ、雷と氷の結晶、紅い花、光る2匹の鯉、不死鳥](media/showcase.gif)

*TsubuNova のシェーダーと粒子で制作した5作品です。手元で試せるプロジェクトは[自分で編集できるサンプル](#自分で編集できるサンプル)に掲載しています。*

TsubuNova は自分のPCで動きます。120種類のパーツと24種類の組み合わせ作例をオフラインで使えます。コードの記述や API キー、ゲームエンジン、Blender は不要です。[MCP](../mcp/README.md) で Codex や Claude からも操作できます。

**v2.1.0 の新機能** · **V** で視点を保存し、カメラ移動を再生できます。6つのプリセットを刷新し、起動時のサムネイル生成も不要になりました。「氷の放射」で **SE** をオンにして Home キーを押すと、氷が立ち上がる瞬間にひび割れる音が聞こえます。初期状態は消音です。効果音はエディターでの試聴用で、保存ファイルや書き出しには含まれません。

## 使い始める

- **Windows x64** では ZIP をすべて展開し、`TsubuNova.cmd` をダブルクリックします。ブラウザが自動で開きます。
- **macOS・Linux またはソースコードから起動する場合** は Node.js 22.15 以降を用意します。展開先で `node server.mjs` を実行し、[エディタを開きます](http://127.0.0.1:4317/)。

WebGL 2 対応ブラウザを使用してください。初期表示は英語です。画面上部の **English** から日本語・简体中文・한국어 に切り替えられます。作業中はターミナルを開いたままにし、終了するときは Ctrl+C を押します。

**エディターを起動済みの方へ**　このPCで作例を開き、ドラッグして視点を回してみてください。

[Moon Garden](http://127.0.0.1:4317/#garden) · [Astral Bloom](http://127.0.0.1:4317/#shader) · [Crystal Vein](http://127.0.0.1:4317/#stone) · [Azure Helix](http://127.0.0.1:4317/#helix)

**素材だけ使いたいときは？** どちらのアプリにもすべての素材と作例が入っています。[24作例の一覧を見る](media/combinations.png)ことも、[編集用プロジェクト144件](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)を展開して `index.ja.html` から選ぶこともできます。画像だけ使いたい方には、[各64コマの透過PNGシート24件](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)も用意しています。

## 最初の作品を作る

![ブラウザで3つのパーツを組み合わせて月の庭を作り、保存したカメラ移動を再生して書き出し先を選ぶ様子](media/studio.gif)

3つのパーツが、個別に編集できる5つのレイヤーになります。[月の庭のプロジェクトを入手](../examples/MoonGarden.tsubunova.json)

1. **パーツ** から **新規作成** を選びます。カテゴリーを「すべて」から「組み合わせ作例」に切り替え、「月の庭」を選んでください。
2. **SE** をオンにしてプレビューをドラッグすると、光る中心を包むように花びらが曲がっているのがわかります。星を控えめにしたいときは「星屑」の **開始時間** を **0.8秒**、**明るさ** を **0.4倍** にします。
3. **適用** を押すと、3つのパーツが5つのレイヤーに展開されます。花びらの色を変えたり、**連動・カーブ** で時間に沿って値を変えたりできます。
4. Space キーで一時停止します。**品質チェック** で6つの時刻と6方向の見え方を確認できます。横から見えにくい平面の模様には、立体的な描画面を試せます。
5. **保存** で再編集用の `.tsubunova.json` をダウンロードします。別の作品に切り替える前に保存してください。**開く** から旧形式の `.flux.json` も読み込めます。

ループの継ぎ目が気になるときは、開始時刻・寿命・回転数を確認します。回り続ける模様なら、0秒から始めて再生が戻るまでにちょうど1回転させると、向きがそろいます。

**カメラを動かしてみましょう。** 「月の庭」で **V** → **作例の視点を読み込む** → **カメラ移動を再生** を選びます。**1・2・3** で各視点に戻って一時停止できます。視点を保存済みの場合は、**開く** で [MoonGarden.views.json](../examples/MoonGarden.views.json) を読み込むと入れ替えられます。3つの視点はこのブラウザ内で全作品に共有されます。FFmpeg で [MP4 に書き出す](authoring.md#save-and-replay-camera-views)こともできます。ゲーム内では各エンジンのカメラを使います。

## 何ができる？

| 作りたいもの・試したいこと | TsubuNova でできること |
| --- | --- |
| 魔法やバリアを作りたい | 14カテゴリー・120種類のパーツを組み合わせたり、24種類の作例をアレンジしたりできます。「雷の炉心」なら、結晶が現れた後に雷が走るように調整できます。 |
| 攻撃が当たる瞬間に迫力を出したい | 盾が砕ける瞬間に衝撃波を広げ、閃光が消えるタイミングで火花を散らせます。光の強さが時間とともにどう変わるかもカーブで調整できます。 |
| シーンに動きを加えたい | 舞い散る花びら、雨、残り火を重ねられます。立体的な岩に煙をまとわせ、回り込んだときの見え方も確認できます。 |
| 横や真上から見ても自然にしたい | 好きな瞬間で一時停止してカメラを回し、同じ瞬間を6方向から比較できます。横から見ると消えてしまう模様も見つけられます。 |
| 調整前と同じ構図で確認したい | 一時停止して **Shift + 1** で保存します。発光を変えて視点を回したあとも、**1** で元の角度・倍率・時刻に戻れます。 |
| 音でタイミングを確かめたい | **パーツ** で「雷の炉心」を選んで **SE** をオンにします。落雷の開始時間をずらしたら、もう一度再生して聴き比べます。 |
| AI と別案を試したい | Codex や Claude に言葉で変更を頼み、MCP 経由で作った案を見比べてから、自分で色や動きを仕上げられます。 |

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

表のタイトルを押し、元の JSON ファイルをダウンロードしてエディターにドラッグします。Astral Bloom では視点を回す間に花びらが開きます。Crystal Vein は岩を静止させたまま、見る角度で表面の輝きが変わります。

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

## 作品をシェアする

魔法や天候のエフェクトができたら、短い動画に **#TsubuNova** を付けて紹介してみてください。みんなが使える作例として提供する場合は、編集用 JSON とプレビュー、カメラの角度を添えて[プルリクエスト](../CONTRIBUTING.md)を送れます。

## 関連資料

- [制作・シェーダー・動画出力](authoring.md) · [Azure Helix の作例](../examples/AzureHelix.tsubunova.json)
- [MCP の設定とツール一覧](../mcp/README.md) · [開発とテスト](../CONTRIBUTING.md)
- [MIT ライセンス](../LICENSE) · [同梱ライブラリのライセンス](../mcp/THIRD-PARTY.txt) · [試聴用効果音のクレジット](../web/SOUND-CREDITS.md)
