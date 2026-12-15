import {png} from '../mcp/preview.mjs';
import {catalogs} from '../web/i18n.mjs';
import {listParts,composeParts,parts} from '../web/parts.mjs';
import {serializeProject} from '../web/project.mjs';
import {flipbookFiles} from '../lib/flipbook.mjs';

const languages={en:'English',ja:'日本語','zh-CN':'简体中文',ko:'한국어'};
const descriptions={
  en:'Choose a project, then open the JSON file in TsubuNova. You can also drag the file from its folder into the editor.',
  ja:'好きな作品の JSON ファイルを TsubuNova で開きます。フォルダーからエディタへドラッグしても読み込めます。',
  'zh-CN':'选择一个作品，在 TsubuNova 中打开 JSON 文件。也可以从文件夹直接拖到编辑器。',
  ko:'원하는 작품의 JSON 파일을 TsubuNova에서 여세요. 폴더에서 편집기로 끌어 놓아도 됩니다.'
};
const index=code=>code==='en'?'index.html':'index.'+code+'.html';
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// Standalone, script-free pages share the editor's thumbnail atlas.
// No server, network access or installation is needed to browse the files.
function page(code,rows) {
  const c=catalogs[code];
  const groups=[...new Set(['recipes',...rows.map(p=>p.group)])];
  const count=Math.ceil(rows.length/4);
  const links=Object.entries(languages).map(([key,title])=>`<a lang="${key}" href="${index(key)}">${title}</a>`);
  const nav=groups.map(g=>`<a href="#${g}">${escape(c['parts.'+g])}</a>`);
  const sections=groups.map(g=>{
    const cards=rows.filter(p=>p.group===g).map(({id,file,i,layers,duration})=>{
      const x=(i%4)*100/3,y=Math.floor(i/4)*100/Math.max(1,count-1);
      return `<a download href="${file}"><span style="background-position:${x}% ${y}%"></span>
<b>${escape(c['part.'+id])}</b><small>${layers} ${escape(c['ui.layers'])} · ${+duration.toFixed(2)} s</small></a>`;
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
span{display:block;aspect-ratio:14/9;background:#08090b url(parts.png) no-repeat;background-size:400% ${count*100}%}
b,div small{display:block;padding:0 .85rem}b{margin-top:.6rem}
</style><body><header>${links.join(' ')}</header>
<h1>TsubuNova · ${escape(c['parts.title'])} <small>${rows.length}</small></h1>
<p>${descriptions[code]}</p><nav>${nav.join(' ')}</nav>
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
  for(const code of Object.keys(languages)) data.set(index(code),Buffer.from(page(code,projects)));
  data.set('manifest.json',Buffer.from(JSON.stringify({version,projects},null,2)+'\n'));
  return data;
}

// Sample the shipped sheet itself, using the same time as the parts menu.
// Atlas scanlines are unfiltered RGBA8 with a leading PNG filter byte.
function addPreview(result,at,grid,index,stride) {
  const {pixels,manifest:{tile,cells,width,padding}}=result;
  const cell=cells.reduce((a,b)=>Math.abs(a.time-at)<Math.abs(b.time-at)?a:b);
  for(let y=0;y<tile;y++) {
    let src=1+(cell.y-padding+y)*(4*width+1)+4*(cell.x-padding);
    let dest=1+(Math.floor(index/4)*tile+y)*stride+3*tile*(index%4);
    for(let x=0;x<tile;x++,src+=4) {
      const a=pixels[src+3];
      for(let c=0;c<3;c++) grid[dest++]=Math.round((pixels[src+c]*a+9*(255-a))/255);
    }
  }
}

export async function sheetFiles({files,version}) {
  const data=new Map([['LICENSE',files.get('LICENSE')]]);
  const recipes=listParts().filter(p=>p.recipe);
  const tile=256,width=4*tile,height=Math.ceil(recipes.length/4)*tile,stride=width*3+1;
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
