import {png} from '../mcp/preview.mjs';
import {catalogs} from '../web/i18n.mjs';
import {studyIds,factoryProject,studyReplay} from '../web/impact-studies.mjs';
import {skillIds,skillSample} from '../web/skill-samples.mjs';
import {listParts,composeParts,parts,partAtlas} from '../web/parts.mjs';
import {serializeProject} from '../web/project.mjs';
import {flipbookFiles} from '../lib/flipbook.mjs';

const languages={en:'English',ja:'日本語','zh-CN':'简体中文',ko:'한국어'};
const descriptions={
  en:'Select a card to save a copy and open it in TsubuNova. You can also drag the original JSON file from its folder into the editor.',
  ja:'カードを選ぶと作品のコピーを保存できます。保存したファイルを TsubuNova で開くか、フォルダー内の元の JSON をエディタにドラッグしてください。',
  'zh-CN':'点击卡片保存作品副本，然后在 TsubuNova 中打开。也可以将文件夹中的原始 JSON 文件拖到编辑器。',
  ko:'카드를 선택해 사본을 저장한 뒤 TsubuNova에서 여세요. 폴더에 있는 원본 JSON 파일을 편집기로 끌어 놓아도 됩니다.'
};
const index=code=>code==='en'?'index.html':'index.'+code+'.html';
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// Standalone, script-free pages share the editor's thumbnail atlas.
// No server, network access or installation is needed to browse the files.
function page(code,rows,skills,impacts,files) {
  const c=catalogs[code];
  // From file:// some browsers ignore download on a sibling file and
  // replace the catalog with raw JSON. Embed the exact bytes of each copy.
  const url=file=>'data:application/json;base64,'+files.get(file).toString('base64');
  function card(file,position,name,detail) {
    const filename=escape(file.split('/').at(-1));
    return `<a title="${escape(file)}" download="${filename}" href="${url(file)}"><span style="background-position:${position}"></span>
<b>${escape(name)}</b><small>${escape(detail)}</small></a>`;
  }
  const groups=[...new Set(['recipes',...rows.map(p=>p.group)])];
  const links=Object.entries(languages).map(([key,title])=>`<a lang="${key}" href="${index(key)}">${title}</a>`);
  const nav=groups.map(g=>`<a href="#${g}">${escape(c['parts.'+g])}</a>`);
  const skillName=escape(c['try.shots']);
  nav.unshift('<a href="#skills">'+skillName+'</a>');
  const playable=skills.map(({id,file},i)=>{
    const pos=(i%5)*25+'% '+Math.floor(i/5)*100+'%';
    return card(file,pos,c['skill.name.'+id],c['skill.detail.'+id]);
  });
  const impactName=escape(c['try.scenes']);
  nav.unshift('<a href="#impacts">'+impactName+'</a>');
  const examples=impacts.map(({id,file,replay},i)=>{
    const pos=(i%5)*25+'% '+Math.floor(i/5)*100+'%';
    const shot=card(file,pos,c['skill.name.'+id],c['skill.detail.'+id]);
    const label=c['replay.save']+' · '+c['skill.name.'+id];
    return `<article>${shot}
<a data-replay="${escape(replay)}" download="${escape(replay.split('/').at(-1))}" href="${url(replay)}"
  aria-label="${escape(label)}">${escape(c['replay.save'])} ↓</a></article>`;
  });
  const sections=groups.map(g=>{
    const cards=rows.filter(p=>p.group===g).map(({id,file,i,layers,duration})=>{
      return card(file,partAtlas.position(i),c['part.'+id],`${layers} ${c['ui.layers']} · ${+duration.toFixed(2)} s`);
    });
    return `<section id="${g}"><h2>${escape(c['parts.'+g])} <small>${cards.length}</small></h2><div>${cards.join('\n')}</div></section>`;
  });
  return `<!doctype html>
<html lang="${code}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' file:; base-uri 'none'">
<title>TsubuNova · ${escape(c['parts.title'])}</title>
<style>
*{box-sizing:border-box}body{background:#101115;color:#f4f4f6;font:15px/1.45 system-ui,sans-serif;max-width:1220px;margin:auto;padding:3vw}
a{color:inherit;text-decoration:none}a:hover,a:focus-visible{color:#ffb177;outline:2px solid #ff9b57;outline-offset:3px}
header,nav{display:flex;gap:.75rem 1.3rem;flex-wrap:wrap}header{color:#ffb177}h1{margin:.65em 0 0}h2{margin:1.75em 0 .6em}
p,small{color:#b7bccd}small{font-weight:400}nav{padding:1rem;background:#1c1e25;border-radius:12px}
div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:14px}
div a{display:block;border-radius:12px;overflow:hidden;border:1px solid #343844;background:#20222b;padding-bottom:.75rem}
span{display:block;aspect-ratio:14/9;background:#08090b url(parts.png) no-repeat;background-size:${partAtlas.size}}
#skills span,#impacts span{aspect-ratio:1.44;background-size:500% 200%}
#skills span{background-image:url(skills.png)}
#impacts span{background-image:url(impacts.png)}
article{display:grid;grid-template-rows:1fr auto;gap:4px}
a[data-replay]{color:#ffbe93;background:none;padding:.55em .85rem}
b,div small{display:block;padding:0 .85rem}b{margin-top:.6rem}
</style><body><header>${links.join(' ')}</header>
<h1>TsubuNova · ${escape(c['parts.title'])} <small>${rows.length+skills.length+impacts.length}</small></h1>
<p>${descriptions[code]}</p><nav>${nav.join(' ')}</nav>
<section id="impacts"><h2>${impactName} <small>${impacts.length}</small></h2>
<p>${escape(c['try.openPair'])}</p><div>${examples.join('\n')}</div></section>
<section id="skills"><h2>${skillName} <small>${skills.length}</small></h2>
<p>${escape(c['try.enter'])} · ${escape(c['try.hint'])}</p><div>${playable.join('\n')}</div></section>
${sections.join('\n')}
</body></html>\n`;
}

export function partFiles({files,version}) {
  const data=new Map([['LICENSE',files.get('LICENSE')],['parts.png',files.get('web/parts.png')]]);
  const projects=listParts().map((part,i)=>{
    const {id,group}=part;
    const file=group+'/'+id+'.tsubunova.json';
    const names=Object.fromEntries(Object.entries(catalogs).map(([code,c])=>[code,c['part.'+id]]));
    const project=composeParts([{id}],{name:names.en});
    data.set(file,Buffer.from(serializeProject(project)));
    return {...part,i,file,names,previewTime:parts[i].at};
  });
  // Keep the existing projects list stable for tools that index parts.
  data.set('skills.png',files.get('web/skills.png'));
  const skills=skillIds.map(id=>{
    const file='skills/'+id+'.tsubunova.json',project=skillSample(id);
    const names=Object.fromEntries(Object.entries(catalogs).map(([key,c])=>[key,c['skill.name.'+id]]));
    data.set(file,Buffer.from(serializeProject(project)));
    return {id,file,names,duration:project.duration,layers:project.layers.length,chargeSeconds:project.skill.seconds};
  });
  data.set('impacts.png',files.get('web/impacts.png'));
  const impacts=studyIds.map(id=>{
    const file='impacts/'+id+'.tsubunova.json',replay='impacts/'+id+'.tsubunova.replay.json';
    const project=factoryProject(id),input=studyReplay(id,project);
    const names=Object.fromEntries(Object.entries(catalogs).map(([key,c])=>[key,c['skill.name.'+id]]));
    data.set(file,Buffer.from(serializeProject(project)));
    data.set(replay,Buffer.from(JSON.stringify(input)));
    return {id,file,replay,names,branch:input.branch,duration:project.duration,layers:project.layers.length,
      chargeSeconds:project.skill.seconds};
  });
  for(const code of Object.keys(languages)) data.set(index(code),Buffer.from(page(code,projects,skills,impacts,data)));
  data.set('manifest.json',Buffer.from(JSON.stringify({version,projects,skills,impacts},null,2)+'\n'));
  return data;
}

// Sample the shipped sheet itself, using the same time as the parts menu.
// Atlas scanlines are unfiltered RGBA8 with a leading PNG filter byte.
const previewColumns=8;
function addPreview(result,at,grid,index,stride) {
  const {pixels,manifest:{tile,cells,width,padding}}=result;
  const cell=cells.reduce((a,b)=>Math.abs(a.time-at)<Math.abs(b.time-at)?a:b);
  for(let y=0;y<tile;y++) {
    let src=1+(cell.y-padding+y)*(4*width+1)+4*(cell.x-padding);
    let dest=1+(Math.floor(index/previewColumns)*tile+y)*stride+3*tile*(index%previewColumns);
    for(let x=0;x<tile;x++,src+=4) {
      const a=pixels[src+3];
      for(let c=0;c<3;c++) grid[dest++]=Math.round((pixels[src+c]*a+9*(255-a))/255);
    }
  }
}

export async function sheetFiles({files,version}) {
  const data=new Map([['LICENSE',files.get('LICENSE')]]);
  const recipes=listParts().filter(p=>p.recipe);
  const tile=256,width=previewColumns*tile,height=Math.ceil(recipes.length/previewColumns)*tile,stride=width*3+1;
  const grid=Buffer.alloc(height*stride);
  const sheets=[];
  for(const {id,name} of recipes) {
    const p=composeParts([{id}],{name});
    const result=await flipbookFiles(p,{frames:64,tile});
    addPreview(result,parts.find(item=>item.id===id).at,grid,sheets.length,stride);
    for(const [file,body] of result.data) data.set(id+'/'+file,body);
    const {frames,columns,rows,secondsPerFrame}=result.manifest;
    sheets.push({id,name,file:id+'/Atlas.png',frames,columns,rows,tile,secondsPerFrame});
    console.log('Rendered',id);
  }
  data.set('Preview.png',png(width,height,grid));
  data.set('manifest.json',Buffer.from(JSON.stringify({version,sheets},null,2)+'\n'));
  data.set('README.txt',Buffer.from(
    'TsubuNova '+version+' | '+sheets.length+' transparent flipbooks\n\n'+
    'Preview.png shows the effects in manifest order from left to right.\n'+
    'Each folder has an 8 x 8 RGBA atlas with 64 frames, timing and UV bounds.\n'+
    'Use straight alpha and read left to right, top to bottom. See each README.txt for duration.\n'+
    'For a different view, open Project.tsubunova.json in the editor and export again.\n'));
  return data;
}
