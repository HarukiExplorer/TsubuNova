// Keep the loopback service responsive while a volume or a spritesheet bakes.
import {parentPort,workerData} from 'node:worker_threads';
import {renderCard} from './card.mjs';
import {archive} from './export.mjs';
import {createExportMemo} from './export-memo.mjs';
import {flipbook} from './flipbook.mjs';
import {setLanguage} from '../web/i18n.mjs';

// The session retires the whole worker after an idle timeout.
const memo=workerData.keep?createExportMemo({lifetime:0}):undefined;
parentPort.on('message',async request=>{
  if(request?.type!=='tsubunova:run') return;
  const response={type:'tsubunova:export',id:request.id};
  try {
    setLanguage(request.language);
    const {project,engine,options,update,gameAudio,recordingMix}=request;
    const hits=memo?.stats().hits??0;
    const data=engine==='card'?await renderCard(project,options):
      engine==='flipbook'?(await flipbook(project,options)).bytes:archive([project],engine,options,update,{memo,gameAudio,recordingMix});
    const bytes=data.byteLength===data.buffer.byteLength?data:Uint8Array.from(data);
    const stats=memo?.stats();
    parentPort.postMessage({...response,bytes,stats,reused:(stats?.hits??0)-hits},[bytes.buffer]);
  } catch(e) {parentPort.postMessage({...response,error:e.message});}
});
