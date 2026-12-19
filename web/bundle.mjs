import {formats} from './formats.mjs';
import {tr} from './i18n.mjs';
import {maxCardBytes,parseCard} from './card.mjs';
import {parseProject,validatedSnapshot} from './project.mjs';
import {serializeViews,parseViewFile,maxViewBytes} from './views.mjs';
import {sourceBudget,fileBudget} from './recording.mjs';
import {recordingIds,checkCuts,encoder,decoder,store,read,audioName} from './portable-zip.mjs';
export {recordingIds};

export const maxBundleBytes=sourceBudget+maxCardBytes+128*1024;
const projectName='project.tsubunova.json',viewsName='camera.views.json';
const limits=new Map([['manifest.json',4096],[projectName,65536],['preview.png',maxCardBytes],[viewsName,maxViewBytes]]);
function check(ok) {if(!ok) throw Error(tr('bundle.invalid'));}
function manifest(ids,views) {
  return JSON.stringify({...formats.bundle,recordings:ids,views},null,2)+'\n';
}
function checkedCard(bytes,text) {
  const {project,view}=parseCard(bytes);
  check(validatedSnapshot(project)===text);
  return view;
}

export async function makeBundle(project,preview,slots,getOriginal) {
  const text=validatedSnapshot(project),ids=recordingIds(project);
  checkedCard(preview,text);
  const files=new Map([
    ['manifest.json',encoder.encode(manifest(ids,!!slots))],
    [projectName,encoder.encode(text)],['preview.png',preview]
  ]);
  if(slots) {
    const value=serializeViews(slots);
    parseViewFile(value);
    files.set(viewsName,encoder.encode(value));
  }
  let total=0;
  for(const id of ids) {
    const data=await getOriginal(id);
    check(data instanceof Uint8Array&&data.length<=fileBudget);
    total+=data.length;check(total<=sourceBudget);
    checkCuts(project,id,data);
    files.set(audioName(id),data);
  }
  return store(files,limits,maxBundleBytes);
}

export function readBundle(bytes) {
  try {
    const files=read(bytes,limits,maxBundleBytes);
    const text=decoder.decode(files.get(projectName));
    const project=parseProject(text);
    check(validatedSnapshot(project)===text);
    const view=checkedCard(files.get('preview.png'),text);
    const ids=recordingIds(project),views=files.has(viewsName)?decoder.decode(files.get(viewsName)):null;
    if(views!==null) parseViewFile(views);
    check(decoder.decode(files.get('manifest.json'))===manifest(ids,views!==null));
    check(files.size===3+ids.length+Number(views!==null));
    // The audio worker verifies all fingerprints and decodes all clips
    // before installing any of them. Never transfer the archive buffer.
    const audio=ids.map(expected=>{
      const bytes=files.get(audioName(expected));check(bytes);
      checkCuts(project,expected,bytes);
      return {expected,bytes:new Uint8Array(bytes)};
    });
    return {project,view,views,audio};
  } catch {throw Error(tr('bundle.invalid'));}
}
