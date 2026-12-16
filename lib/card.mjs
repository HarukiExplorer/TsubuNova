import {cardFrame} from '../web/card-frame.mjs';
import {getSimulation,png} from '../mcp/preview.mjs';

export async function renderCard(project,shot) {
  const {width,height,scanlines,payload}=await cardFrame(project,shot,getSimulation);
  return png(width,height,scanlines,false,Buffer.from(payload));
}
