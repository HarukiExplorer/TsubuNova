import {tr} from './i18n.mjs';
import {readFrames} from './media-reader.mjs';
import {applyStudy,measureLight,studyChoices} from './light-study.mjs';
import {serializeProject} from './project.mjs';

const word=name=>tr('study.'+name);

// Render a small local strip. Nothing here updates the AI reference,
// library, network or project until the user chooses Apply.
async function sample(file,strip,active) {
  if(file.size>128*1024*1024) throw Error(word('size'));
  const canvas=document.createElement('canvas');
  const pixels=canvas.getContext('2d',{willReadFrequently:true});
  const frames=[];
  await readFrames(file,(source,w,h,i,video)=>{
    if(!active()) throw Error(word('stale'));
    if(w*h>40000000) throw Error(word('size'));
    const scale=128/Math.max(w,h);
    canvas.width=Math.max(1,Math.round(w*scale));
    canvas.height=Math.max(1,Math.round(h*scale));
    pixels.drawImage(source,0,0,canvas.width,canvas.height);
    frames.push(pixels.getImageData(0,0,canvas.width,canvas.height));
    const width=video?128:380,height=video?144:192;
    if(!i) {strip.width=video?9*width:width;strip.height=height;}
    const k=Math.min(width/w,height/h);
    strip.getContext('2d').drawImage(source,i*width+(width-w*k)/2,(height-h*k)/2,w*k,h*k);
  });
  return measureLight(frames);
}

function chart(canvas,study) {
  const ctx=canvas.getContext('2d');
  canvas.width=640;canvas.height=100;
  ctx.lineWidth=2;
  ctx.strokeStyle='#ffad69';
  for(const [i,v] of study.levels.entries()) ctx.lineTo(10+i*48,90-80*v);
  ctx.stroke();
  if(!study.path.length) return;
  ctx.beginPath();
  ctx.strokeStyle='#92d9e7';
  for(const {x,z} of study.path) ctx.lineTo(513+x*90,50-z*90);
  ctx.stroke();
}

export function studyControl({el,button,modal,current,commit}) {
  const file=el('input');
  file.id='study-file';file.hidden=true;file.type='file';
  file.accept='image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime';
  const launch=button(word('open'),()=>file.click(),'code-edit','open');
  launch.id='study';
  file.onchange=async()=>{
    const source=file.files[0];file.value='';
    if(!source||!file.isConnected) return;
    const {project,selected}=current(),stamp=serializeProject(project);
    const layer=project.layers[selected];
    modal(word('open'));
    const root=el('div','study');
    const strip=el('canvas','study-strip'),status=el('p','hint',tr('main.reading'));
    status.setAttribute('role','status');
    const dialog=document.getElementById('dialog');
    document.getElementById('body').append(root);
    root.append(el('strong','',layer.name),el('p','hint',word('privacy')),strip,status);
    const active=()=>root.isConnected&&dialog.open;
    const fail=error=>{status.className='study-error';status.textContent=error.message;};
    try {
      const study=await sample(source,strip,active);
      if(!active()) return;
      const allowed=studyChoices(project,selected,study);
      const controls=el('div','study-choices');
      const palette=[study.colors[0],study.colors[1]??study.colors[0]];
      const preview=el('div','study-ramp');
      function option(id,enabled,initial=false) {
        const label=el('label'),input=el('input');
        input.type='checkbox';input.id='study-'+id;
        input.disabled=!enabled;input.checked=initial;
        label.append(input,el('span','',word(id)));
        controls.append(label);
        return input;
      }
      const paint=option('colors',true,true);
      const selectors=[];
      const repaint=()=>{
        preview.style.background='linear-gradient(90deg,'+palette.join(',')+')';
        for(const [i,row] of selectors.entries())
          for(const swatch of row.querySelectorAll('button'))
            swatch.setAttribute('aria-pressed',swatch.title===palette[i]);
      };
      for(let i=0;i<2;i++) {
        const row=el('div','study-chips');
        row.append(el('span','',tr(i?'main.endColor':'main.color')));
        for(const color of study.colors) {
          const swatch=button('',()=>{palette[i]=color;paint.checked=true;repaint();sync();});
          swatch.title=color;swatch.setAttribute('aria-label',row.textContent+' '+color);
          swatch.style.backgroundColor=color;
          row.append(swatch);
        }
        selectors.push(row);controls.append(row);
      }
      repaint();controls.append(preview);
      const movie=study.levels.length>1;
      let glow,route;
      if(movie) {
        glow=option('glow',allowed.glow);
        route=option('route',allowed.route);
        const plot=el('canvas','study-chart');
        chart(plot,study);
        controls.append(plot,el('p','hint',word('plot')));
      }
      const apply=button(word('apply'),()=>{
        try {
          if(!active()||serializeProject(current().project)!==stamp||current().selected!==selected)
            throw Error(word('stale'));
          commit(applyStudy(project,selected,study,{
            palette:paint.checked?palette:null,glow:glow?.checked,route:route?.checked
          }),selected);
          dialog.close();
        } catch(e) {fail(e);}
      },'primary');
      apply.id='study-apply';
      function sync() {
        apply.disabled=!paint.checked&&!glow?.checked&&!route?.checked;
      }
      status.textContent=movie?word('movie'):word('still');
      controls.onchange=sync;
      root.append(controls,apply);
    } catch(e) {if(active()) {strip.hidden=true;fail(e);}}
  };
  return [file,launch];
}
