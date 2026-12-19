import {formats} from './formats.mjs';
import {cardView} from './card.mjs';
import {validate} from './project.mjs';
import {camera,referenceFrame} from './renderer.mjs';

// Only the validated project and one camera mark travel with the picture.
// Render without overlays, solo or test distance in both editions.
export async function cardFrame(project,shot,getSimulation) {
  validate(project);
  const view=cardView(shot,project.duration);
  const payload=JSON.stringify({...formats.card,project,view});
  const width=1280,height=720;
  const core=await getSimulation(project);
  const cam=camera(view,project,width,height);
  core.set(project);
  const vertices=core.frame(project.seed,view.time,cam);
  const scanlines=referenceFrame(vertices,cam,height,width,core);
  return {width,height,scanlines,payload};
}
