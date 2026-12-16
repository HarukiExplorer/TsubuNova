import {cardView} from '../web/card.mjs';
import {validate} from '../web/project.mjs';
import {camera,referenceFrame} from '../web/renderer.mjs';
import {getSimulation,png} from '../mcp/preview.mjs';

// Only the validated project and one camera mark travel with the picture.
// Re-render from project data, ignoring local overlays, solo and test distance.
export async function renderCard(project,shot) {
  validate(project);
  const view=cardView(shot,project.duration);
  const payload=Buffer.from(JSON.stringify({format:'tsubunova.card',version:1,project,view}));
  const width=1280,height=720;
  const core=await getSimulation(project);
  const cam=camera(view,project,width,height);
  core.set(project);
  const vertices=core.frame(project.seed,view.time,cam);
  return png(width,height,referenceFrame(vertices,cam,height,width,core),false,payload);
}
