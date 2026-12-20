import {tr} from './i18n.mjs';
import {flowLimits,flowDefaults} from './texture.mjs';

export function flowPanel(root,project,index,{button,el,slider,sync,record,commit,notice}) {
  const flow=project.layers[index].flow;
  const toggle=button(tr(flow?'uv.clear':'uv.add'),()=>{
    const y=root.scrollTop;
    try {
      const next=structuredClone(project);
      if(flow) delete next.layers[index].flow;
      else next.layers[index].flow={...flowDefaults};
      commit(next);
      root.scrollTop=y;
    } catch(e) {notice(e.message);}
  },'code-edit',flow?'undo':'play');
  toggle.id='uv-flow-toggle';
  if(flow) {
    const title=el('strong','',tr('uv.title'));
    root.append(title);
    for(const [key,spec] of Object.entries(flowLimits)) {
      const row=slider(flow,key,[tr('uv.'+key),...spec],sync,record);
      row.id='uv-flow-'+key;
      root.append(row);
    }
    const label=el('label','field'),mirror=el('input');
    mirror.type='checkbox';mirror.checked=flow.mirror;mirror.id='uv-flow-mirror';
    mirror.onchange=()=>{flow.mirror=mirror.checked;sync();record();};
    label.append(el('span','',tr('uv.mirror')),mirror);
    root.append(label,el('div','spatial-help',tr('uv.help')));
  }
  root.append(toggle);
}
