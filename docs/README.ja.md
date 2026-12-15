# TsubuNova

[English](../README.md) · **日本語** · [简体中文](README.zh-CN.md) · [한국어](README.ko.md)

TsubuNova はブラウザで動作するローカルの3Dエフェクトエディタです。好きな角度から動きを確認し、Unreal Engine 向けの C++ プラグイン、Unity 向けの C# アセット、Godot .NET 向けの 3D シーン、透過 PNG のフリップブックに書き出せます。作成やプレビューにゲームエンジンや Blender は必要ありません。

![ブラウザで素材を3つ組み合わせ、視点を回して書き出し画面を開く様子](media/studio.gif)

動画で作成した5層の作品 [Moon Garden](../examples/MoonGarden.tsubunova.json) を試せます。同じ見た目にするには「星屑」の明るさを **0.6倍** に設定します。

## サンプル

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![青と金の花びらの周りをカメラが一周する様子](media/astral-bloom.gif) | ![金色の光の筋と火花が渦を巻いて上昇する様子](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![青い結晶脈のある玄武岩を一周するカメラ](media/crystal-vein.gif) | ![青緑の光が噴水のように弧を描く様子](media/spirit-bloom.gif) |

4本とも TsubuNova で描画した作例です。タイトルをクリックし、リンク先の JSON をダウンロードしてエディタにドロップすると編集できます。Astral Bloom は開く花びらの周りを、Crystal Vein は静止したメッシュの周りをカメラが一周します。

<details>
<summary>同じ瞬間の花を6方向から見る</summary>

1.2秒の時点で、上段は正面・右側面・背面、下段は左側面・真上・真下です。

![同じ時刻のAstral Bloomを6方向から見た画像](media/astral-views.png)

同じサンプルや自分の作品で[266方向の検査を再現](authoring.md#reproduce-the-full-camera-sweep)できます。角度、時刻、投影方式ごとの測定値をCSVに保存します。

</details>

## 起動する

Node.js 22.15 以降と WebGL 2 対応ブラウザを用意します。コンパイル済みの WebAssembly と MCP の実行ファイルを同梱しているので、クローンしたフォルダや ZIP の展開先からすぐに起動できます。

```sh
node server.mjs
```

[127.0.0.1:4317](http://127.0.0.1:4317/) を開きます。Windows では [TsubuNova.cmd](../TsubuNova.cmd) をダブルクリックするとサーバーとブラウザが起動します。終了するときはターミナルで Ctrl+C を押してください。

初回は英語で開きます。画面上部の **English** を押すと、日本語・简体中文・한국어 に切り替えられます。選択した言語はブラウザに保存されます。

## 作品を編集する

**パーツ** から14カテゴリー・120種類の素材を自由に組み合わせられます。API キーは不要です。**新規作成** で「光の花びら」「紫の光輪」「星屑」を追加し、プレビューをドラッグして角度を確認してください。**適用** すると、5つのレイヤーを個別に編集できます。

カテゴリーで **組み合わせ作例** を選ぶと、24種類の作例を読み込めます。使われているパーツを個別に調整できます。

1. サーバーを起動して [Astral Bloom](http://127.0.0.1:4317/#shader) を開くか、6種類のプリセットから選びます。ドラッグで回転、ホイールでズーム、Space で一時停止できます。
2. レイヤーを選んで色やシェーダーを編集します。**連動・カーブ** で他のレイヤーと開始時刻を合わせたり、時間に沿って値を変えたりできます。
3. シェーダーと衝撃波は標準で立体的な曲面に描画されます。**描画面** で **球殻（3D）** または **花びら（3D）** を選び、**奥行き** を調整できます。平らな紋様には **平面（2D）** を選びます。
4. **品質チェック** で6時刻と同じ瞬間の6方向を比較し、画像を押すとその時刻・視点に移動できます。平面のシェーダーや衝撃波が視点によって消える場合は、立体化案を作って元の作品と比較できます。
5. **保存** で `.tsubunova.json` をダウンロードします。ブラウザは最後の作品を自動保存するので、別の作品に切り替える前に必要なものを保存してください。**開く** から以前の `.flux.json` も読み込めます。
6. **書き出し** で用途を選びます。どの ZIP にも再編集用の JSON が入るので、あとから別の形式に書き出せます。

| 書き出し先 | 内容 | 導入手順 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ プラグインとマテリアルの導入コード | [Unreal 向けガイド](../unreal/INSTALL.txt) |
| Unity 6 | Built-in Render Pipeline 向け C# コンポーネントとシェーダー | [Unity 向けガイド](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 再利用できる 3D シーン、空間シェーダー、回転プレビュー（.NET 10 SDK） | [Godot 向けガイド](../godot/INSTALL.txt) |
| フリップブック | 視点を固定した透過 PNG シートと再生情報の JSON | [制作ガイド](authoring.md) |

## AI と制作する

- **Codex・Claude と [MCP](../mcp/README.md) を使う** — 接続元の AI がローカルツールを呼び出し、作成・プレビュー・比較・書き出しを行います。TsubuNova 用の API キーは不要です。エディタの **MCP** から同じ PC のクライアントに作品を共有できます。
- **外部チャット** — 指示をコピーしてチャットに貼り付け、返ってきた JSON を TsubuNova に入力します。
- **API を直接使う** — **API 設定** で OpenAI、Claude、Gemini のいずれかを選び、モデルとキーを設定します。サーバーを終了するまで使う方法と、Windows ユーザー単位で暗号化して保存する方法があります。[環境変数の設定例](../.env.example) もあります。

API による生成では、指示と選択した入力をサービスに送信します。AI による改善では検査画像も送信し、追加料金が発生する場合があります。編集、ローカル検査、書き出しはキーなしでオフラインでも使えます。

## 関連資料

- [制作・シェーダー・動画出力](authoring.md) · [Azure Helix の作例](../examples/AzureHelix.tsubunova.json)
- [MCP の設定とツール一覧](../mcp/README.md) · [開発とテスト](../CONTRIBUTING.md)
- [MIT ライセンス](../LICENSE) · [同梱ライブラリのライセンス](../mcp/THIRD-PARTY.txt)
