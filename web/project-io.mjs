import {maxBundleBytes,readBundle} from './bundle.mjs';
import {openBundlePanel} from './bundle-panel.mjs';
import {maxCardBytes,parseCard} from './card.mjs';
import {imageHeader} from './image-import.mjs';
import {parseProject} from './project.mjs';
import {formats,hasFormat} from './formats.mjs';
import {playProject} from './playtest.mjs';
import {maxReplayBytes,prepareShot} from './shot-record.mjs';
import {tr} from './i18n.mjs';

export function saveFile(blob,extension,name) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=(name.replace(/[^\p{Letter}\p{Number}_-]/gu,'_')||'Effect')+extension;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}

// Only the latest open request may replace the editor. Dragging two files
// in succession or editing during a slow read must never lose newer work.
export function bindFiles({$,modal,dialog,current,download,replace,snapshot,openAsset,openParts,openPlaytest,
                           openAtView,prepare,views,cancelMove,notice}) {
  $('save').onclick=()=>download(new Blob([JSON.stringify(current(),null,2)],{type:'application/json'}),'.tsubunova.json');
  $('open').onclick=()=>$('file').click();
  let request=0;
  async function readFile(file) {
    if(!file) return;
    const id=++request,before=snapshot();
    function stale() {
      if(id!==request||dialog.open) return true;
      if(snapshot()===before) return false;
      notice(tr('main.fileChanged'));return true;
    }
    if(/\.(obj|glb|webp|svg)$/i.test(file.name)) return openAsset(file);
    try {
      if(/\.zip$/i.test(file.name)) return await openParts(null,file);
      if(/\.tsubunova$/i.test(file.name)) {
        if(file.size>maxBundleBytes) throw Error(tr('bundle.invalid'));
        const bytes=new Uint8Array(await file.arrayBuffer());
        if(stale()) return;
        const pack=readBundle(bytes);
        openBundlePanel(pack,{modal,prepare,apply:openAtView});
        return;
      }
      if(/\.png$/i.test(file.name)||file.type==='image/png') {
        if(file.size>maxCardBytes) throw Error(tr('card.invalid'));
        const bytes=new Uint8Array(await file.arrayBuffer());
        if(stale()) return;
        if(/\.png$/i.test(file.name)&&!imageHeader(bytes,'png').card) return openAsset(file,undefined,bytes.buffer);
        const {project:p,view:mark}=parseCard(bytes);
        openAtView(p,mark);
        return;
      }
      if(file.size>maxReplayBytes) throw Error(tr('replay.fileSizes'));
      const text=await file.text();
      if(stale()) return;
      // A recording can be renamed. Keep fenced project JSON and syntax errors
      // on the existing project path, with its own smaller byte limit.
      let data;
      try {data=JSON.parse(text);} catch { /* parseProject handles non-JSON input */ }
      if(data?.format===formats.replay.format) {
        if(!hasFormat(data,formats.replay)) throw Error(tr('replay.version'));
        const local=playProject(current());
        if(!local) return notice(tr('replay.needSkill'),9000);
        const {record}=prepareShot(local,data);
        modal(tr('replay.title'),`
          <p id="shot-question"></p>
          <div class="buttons">
            <button id="cancel-shot">${tr('main.cancel')}</button>
            <button id="open-shot" class="primary">${tr('replay.inPlaytest')}</button>
          </div>`);
        $('shot-question').textContent=tr('replay.question',{name:local.name});
        $('cancel-shot').onclick=()=>dialog.close();
        $('open-shot').onclick=async()=>{
          if(!dialog.open) return;
          if(id!==request||snapshot()!==before) {dialog.close();notice(tr('main.fileChanged'));return;}
          await openPlaytest(null,record);
        };
        return;
      }
      if(file.size>65536) throw Error(tr('main.fileSize'));
      if(/\.views(?: \(\d+\))?\.json$/i.test(file.name)) {
        views.load(text);
        cancelMove();
        return;
      }
      replace(parseProject(text));
      notice(tr('main.opened'));
    } catch(e){ if(id===request) notice(e.message); }
  }
  $('file').onchange=e=>{readFile(e.target.files[0]);e.target.value='';};
  document.ondragover=e=>e.preventDefault();
  document.ondrop=e=>{e.preventDefault();if(!dialog.open) readFile(e.dataTransfer.files[0]);};
  return readFile;
}
