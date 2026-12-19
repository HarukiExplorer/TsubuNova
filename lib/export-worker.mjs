// Keep the loopback service responsive while a volume or a spritesheet bakes.
import {parentPort,workerData} from 'node:worker_threads';
import {renderCard} from './card.mjs';
import {archive} from './export.mjs';
import {flipbook} from './flipbook.mjs';

import {setLanguage} from '../web/i18n.mjs';

try {
  setLanguage(workerData.language);
  const {project,engine,options,update}=workerData;
  const data=engine==='card'?await renderCard(project,options):
    engine==='flipbook'?(await flipbook(project,options)).bytes:archive([project],engine,options,update);
  const bytes=data.byteLength===data.buffer.byteLength?data:Uint8Array.from(data);
  parentPort.postMessage({type:'tsubunova:export',bytes},[bytes.buffer]);
} catch(e) {parentPort.postMessage({type:'tsubunova:export',error:e.message});}
