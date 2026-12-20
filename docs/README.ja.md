# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · **日本語** · [简体中文](README.zh-CN.md) · [한국어](README.ko.md)

**ブラウザでゲーム用の3Dエフェクトを作れます。** 火花や煙、アニメーションするシェーダーを組み合わせ、視点を回して仕上がりを確認。Unreal Engine・Unity・Godot や透過PNGシートに書き出せます。

**[ブラウザで試す](https://tsubunova-demo.h72067341.workers.dev/#weave)** · **[Windows x64 版をダウンロード](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS・Linux 版（Node.js）](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [配布ファイル一覧](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![ブラックホールを回り込むカメラ、雷と氷の結晶、紅い花、光る2匹の鯉、不死鳥](media/showcase.gif)

*TsubuNova のシェーダーと粒子で制作した5作品です。手元で試せるプロジェクトは[自分で編集できるサンプル](#自分で編集できるサンプル)に掲載しています。*

TsubuNova は自分のPCで動きます。パーツの組み合わせや作例の編集はオフラインででき、生成AI、コードの記述、API キー、ゲームエンジン、Blender は不要です。[MCP](../mcp/README.md) で Codex や Claude からも操作できます。

## 使い始める

[ブラウザで試す](https://tsubunova-demo.h72067341.workers.dev/#weave) を開き、ドラッグで視点を回し、**Space** で一時停止します。端末を変える前に JSON か編集できる PNG を保存してください。ゲーム向け書き出し、フリップブック、MCP、AI への直接接続はダウンロード版で使えます。

- **Windows x64** では ZIP をすべて展開し、`TsubuNova.cmd` をダブルクリックします。ブラウザが自動で開きます。
- **macOS・Linux またはソースコードから起動する場合** は Node.js 22.15 以降を用意します。展開先で `node server.mjs` を実行し、[エディタを開きます](http://127.0.0.1:4317/)。

WebGL 2 対応ブラウザを使用してください。初期表示は英語です。画面上部の **English** から日本語・简体中文・한국어 に切り替えられます。作業中はターミナルを開いたままにし、終了するときは Ctrl+C を押します。

**[イオンゲートを試す](https://tsubunova-demo.h72067341.workers.dev/#beam)** · **ビームの種類** を **螺旋** から **パルス** に変え、[始点と終点を指定](guide.ja.md#beams)してみましょう。レーザー・ビームの8パーツと8作例はWeb体験版と最新のソースで使えます。v4.6.1の配布版には含まれないため、ゲーム用の書き出しには最新のソースをお使いください。

**発射** で「標的の横ずれ」を32 cm、「標的の横移動速度 Y」を60 cm/sに設定し、「標的の移動先を狙う」を有効にすると、外れた弾が命中する様子を確認できます。軌道と接触時刻を書き出し、実行時の衝突はゲーム側で判定します。

[月光斬](https://tsubunova-demo.h72067341.workers.dev/#blade)で回転数を負にすると、逆向きに振れます。**パーツ → 武器の残像** に8種類の軌道を追加し、組み合わせ例も8件用意しました。ゲーム向け書き出しには4.7版が必要です。

**トラック → ゲームイベント** で詠唱区間をループし、ゲーム側から `TriggerEvent("release")` で発射に切り替えられます。0.05秒以上の区間を設定し、書き出す前に試せます。

ゲーム内では毎フレーム `SetWeaponEndpoints(grip, tip)` に柄と切っ先の位置を渡すと、剣の動きに残像が追従します。履歴は1インスタンスあたり最大96点です。

**パーツ** で `ion-gate` を検索すると完全一致が先頭に出ます。Web 体験版の **書き出し** でビームに必要な版を確認できます。PC 版の **MCP → MCP の機能を確認** に `tsubunova_capabilities` が返す `code` を貼り付けてください。古いサーバーは更新後に再接続します。

**エディターを起動済みの方へ**　このPCで作例を開き、ドラッグして視点を回してみてください。

[Aurora Weave](http://127.0.0.1:4317/#weave) · [Ember Cascade](http://127.0.0.1:4317/#cascade) · [Moon Garden](http://127.0.0.1:4317/#garden) · [Astral Bloom](http://127.0.0.1:4317/#shader) · [Crystal Vein](http://127.0.0.1:4317/#stone) · [Azure Helix](http://127.0.0.1:4317/#helix) · [Ion Gate](http://127.0.0.1:4317/#beam)

**素材だけ使いたいときは？** [88作例の一覧](media/combinations.png)から探せます。v4.6.1の配布物には、`index.ja.html` から選べる[編集用プロジェクト312件](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)と[各64コマの透過PNGシート72件](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)があります。

[SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt) を使って[ダウンロードしたファイルを確認](../CONTRIBUTING.md#verify-a-download)できます。v4.6.1 からは、各ファイルを作成した GitHub Actions のワークフローと元のコミットも検証できます。

**v4.6.1 の修正** · ダウンロード版の[書き出し → フリップブック](guide.ja.md#export)で範囲を短くすると、`Atlas.json` に `loop: false` が記録されます。全範囲を書き出すと、作品のループ設定がそのまま使われます。

**[使い方ガイド](guide.ja.md)** · [変更履歴](../CHANGELOG.md)

## 最初の作品を作る

![ブラウザで3つのパーツを組み合わせて月の庭を作り、保存したカメラ移動を再生して書き出し先を選ぶ様子](media/studio.gif)

3つのパーツが、個別に編集できる5つのレイヤーになります。[月の庭のプロジェクトを入手](../examples/MoonGarden.tsubunova.json)

1. **かんたん → 組み合わせを探す** から「月の庭」を選びます。「すべて」では **パーツ → 新規作成 → 組み合わせ作例** からも開けます。
2. **SE** をオンにしてプレビューをドラッグすると、光る中心を包むように花びらが曲がっているのがわかります。星を控えめにしたいときは「星屑」の **開始時間** を **0.8秒**、**明るさ** を **0.4倍** にします。
3. **適用** を押すと、3つのパーツが5つのレイヤーに展開されます。花びらの色を変えてみましょう。**すべて → 連動・カーブ** で時間に沿って値を変えられます。
4. Spaceキーで一時停止し、ドラッグして花びらを横や真上から見てみましょう。ダウンロード版では **品質チェック** で6時点・6方向の見え方を比較できます。
5. **保存** で再編集用の `.tsubunova.json` をダウンロードします。別の作品に切り替える前に保存してください。**開く** から旧形式の `.flux.json` も読み込めます。

[操作例と設定](guide.ja.md#motion)

## 何ができる？

| 作りたいもの・試したいこと | TsubuNova でできること |
| --- | --- |
| [パーツから組み立てる](guide.ja.md#parts) | **雷の炉心** のパーツを組み替えて魔法の色を変えます。 |
| [レイヤーとカメラを動かす](guide.ja.md#motion) | **Pulse Relay** のグラフで、閃光に合わせて火花を出します。 |
| [画像・モデル・シェーダーを使う](guide.ja.md#art) | PNG・SVG・OBJ・GLB を読み込んで質感を試します。 |
| [音を付けて動画を作る](guide.ja.md#audio) | 着弾音を聞きながら WAV を切り出し、回り込むカメラで動画にします。 |
| [品質と描画負荷を確認する](guide.ja.md#quality) | 6方向から形を確認し、負荷を抑えた案と比較します。 |
| [ゲームに書き出す](guide.ja.md#export) | ゲームでの参照を保ったままエフェクトを更新します。 |
| [作品を保存・共有する、AIを使う](guide.ja.md#share) | 編集できる PNG や再利用できるパーツ集を渡します。 |

## ゲームに組み込む

**書き出し** で用途を選びます。ゲーム中にカメラが動くなら、各エンジン向けの3D形式が適しています。2DゲームやUIで使うなら、好みの角度から撮った連番画像を1枚にまとめる「フリップブック」が便利です。どの ZIP にも再編集用のプロジェクトが入るので、後から別の形式にも書き出せます。

| 書き出し先 | 内容 | 導入手順 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ プラグインとマテリアルの導入コード | [Unreal 向けガイド](../unreal/INSTALL.txt) |
| Unity 6 | Built-in、URP、HDRP 向け C# コンポーネントとシェーダー | [Unity 向けガイド](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 再利用できる 3D シーン、空間シェーダー、回転プレビュー（.NET 10 SDK） | [Godot 向けガイド](../godot/INSTALL.txt) |
| フリップブック | 視点を固定した透過 PNG シートと再生情報の JSON | [制作ガイド](guide.ja.md#export) |

**発射** で作成した軌跡を編集し、**書き出し** で `ChargeComplete()` と `Hit()` の連動を確認できます。発射体は魔法陣の終了につないでください。外れた場合は発射のみ有効です。

ビームの **3次ベジェ軌道** で始点側 Y を 60、終点側 Y を −60 にしてカメラを回すと、S 字の軌道が見えます。ゲーム内で目標を指定した単独ビームは直線になります。

**3D 変形** でレイヤーを移動・回転し、軌道ごと拡大縮小できます。追従中の煙は親に合わせて動きます。レンズマスクは対象外です。

フルモードで **W** は移動、**E** は回転、**R** は拡大縮小、**P** は軌道編集です。ハンドルをドラッグし、途中でやめるときは Esc を押します。ガイドは書き出されません。

## 自分で編集できるサンプル

![紫の星を青緑と金の光の帯が包む Aurora Weave](../examples/AuroraWeave.tsubunova.png)

**Aurora Weave** · [編集できるPNG](../examples/AuroraWeave.tsubunova.png) · [作品のJSON](../examples/AuroraWeave.tsubunova.json)

**使い方とショートカット → Aurora Weave を開く** で8秒のループを再生できます。**Silk → シェーダーを編集 → ノード** を開き、下のメニューで `wave` を選びます。最初の入力を `0.49` から `0.22` にすると、光の帯のうねりが緩やかになります。

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![青と金の花びらの周りをカメラが一周する様子](media/astral-bloom.gif) | ![金色の光の筋と火花が渦を巻いて上昇する様子](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![青い結晶脈のある玄武岩を一周するカメラ](media/crystal-vein.gif) | ![青緑の光が噴水のように弧を描く様子](media/spirit-bloom.gif) |

表のタイトルを押し、元の JSON ファイルをダウンロードしてエディターにドラッグします。Astral Bloom では視点を回す間に花びらが開きます。Crystal Vein は岩を静止させたまま、見る角度で表面の輝きが変わります。

[Azure Helix の作例](../examples/AzureHelix.tsubunova.json)

<details>
<summary>Astral Bloom の同じ瞬間を6方向から見る</summary>

1.2秒の時点で、上段は正面・右側面・背面、下段は左側面・真上・真下です。

![同じ時刻のAstral Bloomを6方向から見た画像](media/astral-views.png)

[カメラの確認](guide.ja.md#quality)

</details>

## AI と一緒に作る（任意）

> 青い結晶が現れ、0.5秒後に紫の雷が周囲を走る魔法を作って。火花で結晶が隠れないようにして、正面と真上から見せて。

MCP を接続したチャットには、このように依頼できます。エディタの AI パネルからも生成できます。**独自シェーダーを生成** を選ぶと、表面の模様やその動きも AI に依頼できます。

- **Codex・Claude と [MCP](../mcp/README.md) を使う** — 接続元の AI がローカルツールを呼び出し、作成・プレビュー・比較・書き出しを行います。TsubuNova 用の API キーは不要です。エディタの **MCP** から同じ PC のクライアントに作品を共有できます。
- **外部チャット** — 指示をコピーしてチャットに貼り付け、返ってきた JSON を TsubuNova に入力します。
- **API を直接使う** — **API 設定** で OpenAI、Claude、Gemini のいずれかを選び、モデルとキーを設定します。サーバーを終了するまで使う方法と、Windows ユーザー単位で暗号化して保存する方法があります。[環境変数の設定例](../.env.example) もあります。

API による生成では、指示と選択した入力をサービスに送信します。AI による改善では検査画像も送信し、追加料金が発生する場合があります。編集、ローカル検査、書き出しはキーなしでオフラインでも使えます。

Windows で通常どおりリビジョンを保存するか ZIP を書き出してください。ハードリンクが使えない場合は Windows PowerShell で同じフォルダー内の移動を試みます。両方が禁止されている場合、既存ファイルを上書きせずに失敗します。 この処理中も MCP は他のリクエストに応答できます。移動はファイルごとに最大 10 秒待ちます。ゲーム用 ZIP とマニフェストは別々に保存されます。

## 作品をシェアする

**元のPNGをファイルのまま渡してください。** 非表示レイヤー、名前、シェーダー、表紙の視点を含む作品全体が入ります。縮小やSNSへの投稿で編集情報が消えることがあります。API設定、参考素材、ローカルの履歴は入りません。

魔法や天候のエフェクトができたら、短い動画に **#TsubuNova** を付けて紹介してみてください。みんなが使える作例として提供する場合は、編集用 JSON とプレビュー、カメラの角度を添えて[プルリクエスト](../CONTRIBUTING.md)を送れます。

パーツを投稿したら、プルリクエストの **Checks → Review instructions** を確認してください。マージには最新コミットに対するオーナーの承認が必要です。

## 関連資料

- [使い方ガイド](guide.ja.md) · [制作リファレンス（英語）](authoring.md) · [変更履歴](../CHANGELOG.md)
- [MCP の設定とツール一覧](../mcp/README.md) · [開発とテスト](../CONTRIBUTING.md)
- [MIT ライセンス](../LICENSE) · [同梱ライブラリのライセンス](../mcp/THIRD-PARTY.txt) · [試聴用効果音のクレジット](../web/SOUND-CREDITS.md)

<details>
<summary>ソースから開発する場合</summary>

開発用の依存パッケージをインストールすると、`npm run lint`、`npm run typecheck`、`npm run test:coverage` を実行できます。ブラウザと C# の検証には Chrome と .NET が別途必要です。

[ブラウザ試験の準備](../CONTRIBUTING.md#check-the-local-editor)が済んだら、`node demo/check-editor.mjs` で各パネルのテスト結果を確認できます。試験には一時プロファイルと合成した音を使います。

Node 24 と[指定バージョンの Wrangler](../demo/package.json) で[Web 体験版をローカルで起動](../CONTRIBUTING.md#check-the-web-demo)し、ローカルサーバーの `/#beam` を開くと、イオンゲートを試せます。Cloudflare のアカウントやデプロイは不要です。

[JavaScriptの検査](../CONTRIBUTING.md#check-javascript) · [C#のビルド](../CONTRIBUTING.md#check-the-managed-export)

</details>
