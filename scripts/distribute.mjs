// Build the four public downloads from checked sources. The runtime is
// fetched only by the release command and is never loaded by this process.
import {archiveName,checksumFile,sha256 as sha} from './verify-downloads.mjs';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {zip} from '../lib/export.mjs';
import {checkRelease} from './check-release.mjs';
import {partFiles,sheetFiles} from './catalog.mjs';

const nodeVersion='v24.24.0';
const runtime=[
  ['node.exe','https://nodejs.org/dist/'+nodeVersion+'/win-x64/node.exe',
    '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'],
  ['LICENSE','https://raw.githubusercontent.com/nodejs/node/'+nodeVersion+'/LICENSE',
    '0d3371e921ea91519c5fb046f169eb2fb3ac3a9cee53d06a7e87604425dc491b']
];

export function checkRuntime(name,body) {
  if(!body||sha(body)!==runtime.find(row=>row[0]===name)?.[2])
    throw Error('Unexpected SHA-256 for Node.js '+nodeVersion+' '+name);
}
async function loadRuntime() {
  const dir=new URL('../.build/node-'+nodeVersion+'-win-x64/',import.meta.url);
  mkdirSync(dir,{recursive:true});
  const files=new Map();
  for(const [name,url] of runtime) {
    const path=new URL(name,dir);
    let body;
    if(existsSync(path)) body=readFileSync(path);
    else {
      const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(180000)});
      if(!r.ok) throw Error('Cannot download '+name+' (HTTP '+r.status+')');
      body=Buffer.from(await r.arrayBuffer());
      checkRuntime(name,body);
      writeFileSync(path,body,{flag:'wx'});
    }
    checkRuntime(name,body);
    files.set(name,body);
  }
  return files;
}

const start=(version,win)=>{
  const parts=win?['TsubuNova.cmd','runtime\\node.exe','app\\mcp\\server.mjs','app\\output\\mcp']:['node server.mjs','node','mcp/server.mjs','output/mcp'];
  const [launch,command,entry,output]=parts;
  const guide='https://github.com/HarukiExplorer/tsubunova/tree/v'+version;
  return Buffer.from(`TsubuNova ${version}  |  ${win?'Windows x64 / Node.js '+nodeVersion+' included':'Requires Node.js 22.15+'}

${win?'Extract the whole ZIP and double-click':'Extract the ZIP, open a terminal here and run'} ${launch}
Open http://127.0.0.1:4317/ in a WebGL 2 browser. Keep the terminal open.
Open Playtest 10 skills, choose Thunder Lance, then hold on the stage, aim and release.
For a camera replay, choose Impacts > Frost Mirror > Play replay. Save your last replay first.
Select Edit this skill to bring its layers and event routes into the editor.
Choose Parts > New effect > Combinations. Select an effect, then Apply.
Choose Export > PixiJS 3D to preview the effect, then Export ZIP.
Extract the whole effect ZIP and serve its folder over local HTTP. Open index.html in the browser.
Select SE to preview sound effects. Audio starts muted. Use Mix to save a WAV.
Mix > Generate SFX > Stable Audio 3 > Setup guide shows how to install Small SFX or Medium.
Put the printed Python setting in ${win?'app/.env':'.env'} and restart. Models and Python are separate downloads.
ElevenLabs is an optional alternative and uses credits.
Press V, choose Load sample views in the empty panel, then Play camera move.
Save your project as JSON before closing. Press Ctrl+C to stop the server.
Local editing and MCP need no separate generation API key.

日本語
ZIP をすべて展開して ${launch} を実行します。ブラウザ上部で日本語に切り替えられます。
「10種類の技を試し撃ち」から雷槍を選びます。長押しして狙い、離すと発射します。
「着弾作例」→「氷鏡」→「作例を再生」でカメラ付きの試射を見られます。前のリプレイは先に保存してください。
「この技を編集」でレイヤーやイベントの割り当てを変更できます。
「パーツ」→「新規作成」→「組み合わせ作例」で作品を選び、「適用」を押します。
「書き出し」→「PixiJS 3D」でプレビューし、「ZIP を書き出す」を押します。
書き出した ZIP をすべて展開し、そのフォルダーをローカル HTTP サーバーで配信して index.html を開きます。
初期状態は消音です。SE で試聴し、ミックスでWAVを保存できます。
ミックス → 効果音を生成 → Stable Audio 3 → セットアップ手順で、Small SFX または Medium を選んで準備できます。
表示されたPythonの設定行を ${win?'app/.env':'.env'} に貼り付けて再起動します。モデルとPythonは別途取得してください。
任意のクラウド生成にはElevenLabsのクレジットを使います。
V で視点の一覧を開き、空の状態で「作例の視点を読み込む」→「カメラ移動を再生」を選びます。
終了前に作品を保存し、ターミナルで Ctrl+C を押します。

简体中文
解压整个 ZIP 文件并运行 ${launch}。在浏览器顶部切换语言。
点击“试玩十种技能”，选择雷霆之枪。长按画面瞄准，松开发射。选择“编辑此技能”即可修改图层和事件绑定。
选择“命中示例”→“冰镜”→“播放示范”观看带镜头运动的回放。请先保存上次回放。
在“部件”中选择“新建特效”，从“组合示例”中选择作品并点击“应用”。
选择“导出”→“PixiJS 3D”预览特效，然后点击“导出 ZIP”。
完整解压导出的 ZIP，用本地 HTTP 服务器提供该目录的内容，在浏览器中打开 index.html。
默认静音。点击 SE 试听，用“混音”保存 WAV。
混音 → 生成音效 → Stable Audio 3 → 设置指南中可查看 Small SFX 或 Medium 的配置步骤。
将输出的 Python 配置行粘贴到 ${win?'app/.env':'.env'} 并重启。需单独下载模型和 Python。
也可选择云端生成，会消耗 ElevenLabs 额度。
按 V，在空白的视角面板中选择“载入示例视角”，再点击“播放镜头运动”。
保存作品后，在终端中按 Ctrl+C 停止服务。

한국어
ZIP 파일을 모두 풀고 ${launch} 명령을 실행하세요. 브라우저 상단에서 언어를 바꿀 수 있습니다.
스킬 10종 테스트에서 뇌창을 선택하세요. 길게 눌러 조준한 뒤 놓으면 발사합니다.
충돌 예제 → 얼음 거울 → 예제 재생으로 카메라 움직임을 확인하세요. 이전 리플레이는 먼저 저장하세요.
스킬 편집을 선택하면 레이어와 이벤트 연결을 수정할 수 있습니다.
파츠에서 새 효과를 선택한 뒤 조합 예제에서 작품을 고르고 적용을 누르세요.
내보내기 → PixiJS 3D에서 효과를 미리 보고 ZIP 내보내기를 선택하세요.
내보낸 ZIP 파일을 모두 풀고 해당 폴더에서 로컬 HTTP 서버를 실행한 뒤 브라우저에서 index.html을 여세요.
처음에는 음소거 상태입니다. SE로 들어 보고 믹스에서 WAV를 저장하세요.
믹스 → 효과음 생성 → Stable Audio 3 → 설정 가이드에서 Small SFX 또는 Medium을 준비하세요.
출력된 Python 설정 줄을 ${win?'app/.env':'.env'}에 붙여 넣고 서버를 다시 시작하세요. 모델과 Python은 별도로 다운로드해야 합니다.
선택 기능인 클라우드 생성에는 ElevenLabs 크레딧이 필요합니다.
V를 누르고 시점 목록이 비어 있으면 예제 시점 불러오기 → 카메라 이동 재생을 선택하세요.
작품을 저장한 다음 터미널에서 Ctrl+C를 눌러 종료하세요.

MCP (optional)
Use absolute paths to ${command} and ${entry} as command and argument.
Local revisions and exports are stored in ${output} by default.
For an upgrade, extract to a fresh folder and keep copies of your projects.
Never redistribute your working directory with saved settings or revisions.

${guide}
${guide}/mcp
https://github.com/HarukiExplorer/tsubunova/blob/v${version}/docs/authoring.md#generate-a-sound
`.replaceAll('\n',win?'\r\n':'\n'));
};

export function editorFiles({files,version},windowsRuntime) {
  const win=!!windowsRuntime;
  const data=new Map([['START.txt',start(version,win)]]);
  for(const [name,body] of files) {
    if(/^(?:web|lib|examples|unreal|unity|godot|pixi3d)\//.test(name)||
       ['server.mjs','LICENSE','mcp/preview.mjs','mcp/sdk.mjs','mcp/server.mjs','mcp/THIRD-PARTY.txt',
        'scripts/render.mjs','scripts/export.mjs'].includes(name))
      data.set((win?'app/':'')+name,body);
  }
  if(win) {
    for(const [name] of runtime) {
      const body=windowsRuntime.get(name);
      checkRuntime(name,body);
      data.set('runtime/'+(name==='LICENSE'?'LICENSE.txt':name),body);
    }
    data.set('TsubuNova.cmd',files.get('scripts/portable.cmd'));
  }
  return data;
}

export function bundle(files,folder) {
  const entries=Array.from(files,([file,bytes])=>[folder+'/'+file,bytes]);
  return zip(entries,{compress:true});
}

async function distribute() {
  const release=checkRelease();
  const output=new URL('../output/release/',import.meta.url);
  mkdirSync(output,{recursive:true});
  const checksums=[];
  function save(kind,files) {
    const name=archiveName(kind);
    const body=bundle(files,'TsubuNova-'+release.version+'-'+kind);
    writeFileSync(new URL(name,output),body);
    checksums.push(sha(body)+'  '+name);
    console.log(name,body.length,'bytes');
  }
  save('Node',editorFiles(release));
  save('Parts',partFiles(release));
  save('Windows-x64',editorFiles(release,await loadRuntime()));
  save('Flipbooks',await sheetFiles(release));
  writeFileSync(new URL(checksumFile,output),checksums.join('\n')+'\n');
  console.log(fileURLToPath(output));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) await distribute();
