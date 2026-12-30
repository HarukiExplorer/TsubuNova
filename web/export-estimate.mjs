import {detailLevels} from './detail.mjs';
import {exportCosts} from './export-cost.mjs';
import {language,tr} from './i18n.mjs';

const number=n=>n.toLocaleString(language());
const mb=n=>(n/1048576).toLocaleString(language(),{maximumFractionDigits:1});
export function exportSummary(root,p,allLevels,engine) {
  root.replaceChildren();
  function line(key,values,style='') {
    const row=document.createElement('div');
    row.textContent=tr(key,values);row.className=style;
    root.append(row);
  }
  try {
    const levels=allLevels&&engine!=='pixi3d';
    const rows=levels?detailLevels(p):[{project:p}];
    const result=exportCosts(rows.map(r=>r.project),engine);
    line('plan.peak',{n:result.clips.length,particles:number(result.peakParticles),quads:number(result.peakQuads)});
    line('plan.files',{meshes:result.meshes,shaders:result.shaderSlots});
    if(result.volumeFrames) {
      line('plan.volume',{n:result.volumeFrames,mb:mb(result.rawVolumeBytes)});
      line('plan.actual',{mb:mb(result.compressedLimit)},result.rawVolumeBytes>result.compressedLimit?'accent':'');
    }
    if(engine==='pixi3d') line('plan.pixi3d');
    if(levels) {
      for(const clip of result.clips) {
        const level=tr('detail.'+rows[clip.index].id);
        const stats=tr('detail.stats',{n:number(clip.particles),q:number(clip.quads)});
        const extra=clip.grid?' · '+tr('detail.volume',{grid:clip.grid,mb:mb(clip.cacheBytes)}):'';
        const row=document.createElement('div');row.textContent=level+' · '+stats+extra;
        root.append(row);
      }
    }
  } catch(error) {
    const row=document.createElement('div');row.className='error';
    row.textContent=error.message;root.append(row);
  }
}
