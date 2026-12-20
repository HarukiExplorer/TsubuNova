import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {catalogs} from '../web/i18n.mjs';
import {parts,partAtlas,listParts,composeParts} from '../web/parts.mjs';
import {presets} from '../web/presets.mjs';
import {hasSurface,parseProject,serializeProject} from '../web/project.mjs';
import {curve,fadeShape,smoothKeys,phase,timeline} from '../web/timing.mjs';
import {entries} from '../lib/export.mjs';
import {inspect} from '../lib/quality.mjs';

function decodeGallery(png) {
  const stride=1+png.readUInt32BE(16)*3;
  const pixels=inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
  assert.equal(pixels.length,stride*png.readUInt32BE(20));
  for(let row=0;row<pixels.length;row+=stride) {
    assert.equal(pixels[row],1,'PNG Sub filter');
    for(let i=row+4;i<row+stride;i++) pixels[i]+=pixels[i-3];
  }
  return pixels;
}

test('The preset strip contains a distinct visible tile for every card',()=>{
  const png=readFileSync(new URL('../web/presets.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),270);
  assert.equal(png.readUInt32BE(20),250*presets.length);
  const pixels=decodeGallery(png);
  const bytes=(1+270*3)*250,tiles=new Set();
  for(const [i,preset] of presets.entries()) {
    const tile=pixels.subarray(i*bytes,(i+1)*bytes);
    assert.ok(tile.some(c=>c>140),preset.name);
    tiles.add(tile.toString('base64'));
  }
  assert.equal(tiles.size,presets.length);
});

test('All local parts have unique editable data, translations, rendered tiles and 3D surface defaults',()=>{
  assert.equal(parts.length,344);
  assert.equal(new Set(parts.map(p=>p.id)).size,parts.length);
  assert.equal(new Set(parts.map(p=>p.group)).size,25);
  const unique=new Set();
  const png=readFileSync(new URL('../web/parts.png',import.meta.url));
  const {columns,rows,width,height}=partAtlas;
  assert.equal(png.readUInt32BE(16),width*columns);
  assert.equal(png.readUInt32BE(20),height*Math.ceil(parts.length/columns));
  assert.equal(partAtlas.size,`${columns*100}% ${rows*100}%`);
  assert.equal(partAtlas.position(0),'0% 0%');
  assert.equal(partAtlas.position(columns*rows-1),'100% 100%');
  const stride=1+width*columns*3;
  const pixels=decodeGallery(png);
  for(const [i,part] of parts.entries()) {
    const {id,group,at}=part;
    assert.match(id,/^[a-z0-9-]+$/);
    for(const catalog of Object.values(catalogs)) {
      assert.ok(catalog['part.'+id],id);assert.ok(catalog['parts.'+group],group);
    }
    const p=composeParts([{id}]);
    assert.equal(p.layers.length,part.layers);
    assert.equal(p.duration,part.duration,id);
    assert.ok(at>0&&at<p.duration,id);
    assert.deepEqual(parseProject(serializeProject(p)),p);
    assert.ok(p.layers.filter(hasSurface).every(l=>l.surface==='shell'||l.surface==='petals'));
    unique.add(JSON.stringify(p.layers.map(({name,...layer})=>layer)));
    let peak=0;
    for(let y=0;y<height;y++) {
      const start=(Math.floor(i/columns)*height+y)*stride+1+width*3*(i%columns);
      for(let x=0;x<width*3;x++) peak=Math.max(peak,pixels[start+x]);
    }
    assert.ok(peak>40,'Missing thumbnail for '+id);
  }
  assert.equal(unique.size,parts.length);
  assert.equal(listParts().length,parts.length);
});

test('Every new part has an editable example, with distinct shapes or motion beyond a palette swap',()=>{
  const examples=new Set(parts.flatMap(p=>p.recipe?.map(item=>item.id)??[]));
  const designs=new Set();
  for(const group of ['healing','status','travel','tech','ocean','festival','alchemy','rhythm','beams','blades']) {
    const elements=parts.filter(p=>p.group===group);
    assert.equal(elements.length,['beams','blades'].includes(group)?8:15,group);
    for(const {id} of elements) assert.ok(examples.has(id),id);
  }
  for(const {id,recipe} of parts) {
    if(recipe) continue;
    const {layers}=composeParts([{id}]);
    const design=JSON.stringify(layers.map(({name,color,endColor,glow,...layer})=>layer));
    assert.ok(!designs.has(design),id);
    designs.add(design);
  }
});

test('Each recipe can be rebuilt from its independently editable parts',()=>{
  const catalog=listParts();
  const recipes=catalog.filter(p=>p.group==='recipes');
  assert.equal(recipes.length,88);
  for(const {id,recipe,name} of recipes) {
    assert.ok(recipe.length>=3&&recipe.every(item=>catalog.some(p=>p.id===item.id&&!p.recipe)));
    const grouped=composeParts([{id}],{name});
    assert.deepEqual(grouped,composeParts(recipe,{name}));
    if(id==='moon-garden') assert.deepEqual(grouped,parseProject(
      readFileSync(new URL('../examples/MoonGarden.tsubunova.json',import.meta.url),'utf8')));
    recipe[0].id='changed';
    assert.deepEqual(composeParts(listParts().find(p=>p.id===id).recipe,{name}),grouped);
  }
});

test('Moon Garden loops cleanly in both the download and the first tutorial edit',async()=>{
  const {recipe}=listParts().find(p=>p.id==='moon-garden');
  const alternate=recipe.map(part=>part.id==='stardust'?{...part,start:.8,intensity:.4}:part);
  for(const items of [recipe,alternate]) {
    const {meta}=await inspect(composeParts(items),{width:144});
    assert.ok(!meta.warnings.some(w=>w.code==='loop'));
    assert.ok(meta.summary.loopDelta<=.025);
  }
});

test('Fade in and out keeps its plateau and gives each layer independent keys',()=>{
  for(const channel of ['glow','scale','heat']) {
    const keys=smoothKeys(channel,...fadeShape);
    assert.equal(keys.length,4);
    for(const [at,value] of [[0,0],[.05,.5],[.1,1],[.54,1],[.84,1],[.92,.5],[1,0]])
      assert.ok(Math.abs(curve(keys,channel,at)-value)<1e-8,channel+' at '+at);
  }
  const {layers}=composeParts([{id:'aurora-drape'}]);
  assert.deepEqual(layers[0].keys,smoothKeys('glow',...fadeShape));
  layers[0].keys[0].value=2;
  assert.equal(layers[1].keys[0].value,0);
  assert.equal(composeParts([{id:'aurora-drape'}]).layers[0].keys[0].value,0);
});

test('Fault Line carries the stone up and down without losing the final frame',()=>{
  const p=composeParts([{id:'fault-line'}]);
  const stone=p.layers.find(l=>l.motion==='rock');
  assert.equal(stone.life,p.duration);
  assert.equal(stone.height,0);
  assert.ok(stone.gravity<0);
  const scale=t=>curve(stone.keys,'scale',t);
  assert.equal(scale(0),scale(1));
  assert.ok(scale(.5)>scale(.95)&&scale(.95)>scale(1)&&scale(1)>0);
  assert.equal(phase(stone,p.duration*.5),.5);
  assert.ok(phase(stone,p.duration*.1)<.1);
  assert.ok(phase(stone,p.duration*.9)>.9);
});

test('Combined layers enter and leave without a visible cut in the quality check',async()=>{
  for(const id of ['first-light','sun-crown','storm-engine','sky-temple','fault-line',
    'first-aid','soft-landing','lantern-jelly','opal-crown','bass-drop']) {
    const {meta}=await inspect(composeParts([{id}]),{width:144});
    assert.deepEqual(meta.warnings.map(w=>w.code),[],id);
  }
});

test('Every component can be added to a preset and transformed without editing the catalog',()=>{
  const base=presets[0],before=serializeProject(base);
  for(const {id,maxScale,layers} of parts) {
    const p=composeParts([{id,start:12,scale:maxScale,intensity:2,lift:150}],{base});
    assert.equal(p.layers.length,base.layers.length+layers);
    assert.ok(p.duration>12);
    assert.deepEqual(p.layers.slice(0,base.layers.length),base.layers);
    const q=composeParts([{id,scale:.5,intensity:.25,lift:-150}]);
    assert.equal(q.layers.length,layers);
    assert.deepEqual(p.layers.filter(l=>l.trigger>=0).map(l=>l.trigger),
      q.layers.filter(l=>l.trigger>=0).map(l=>l.trigger+base.layers.length));
    const original=composeParts([{id}]);
    const again=composeParts([{id}]);
    original.layers[0].name='Changed';
    assert.notDeepEqual(original.layers,again.layers);
  }
  assert.equal(serializeProject(base),before);
});

test('Delays affect roots once and the new timeline respects start, end and follow links',()=>{
  const p=composeParts([{id:'crystal-core'},{id:'spark-finale',start:1.25},{id:'mist-trail',start:3.5,lift:44}]);
  const track=timeline(p.layers);
  assert.deepEqual(track.map(l=>l.delay??0),[0,1.25,2.05,2.21,3.5,3.5,3.5]);
  assert.equal(track[4].offset,track[5].offset);
  assert.equal(track[5].obstacle,track[4].size);
  assert.ok(p.duration>=Math.max(...track.map(l=>(l.delay??0)+l.life+(l.linger??0))));
  assert.equal(p.look.quality,'medium');
  const single=composeParts([{id:'arc-pulse',start:2}],{name:'New arc'});
  assert.equal(single.name,'New arc');
  assert.equal(single.duration,4.2);
  const data=entries([single],'godot');
  assert.deepEqual(parseProject(data.get('Projects/0.tsubunova.json').toString()),single);
});

test('Composition rejects invalid IDs, transforms and combined budgets while keeping the original intact',()=>{
  const base=presets[0];
  const before=serializeProject(base);
  for(const items of [[],null,[{}],[{id:'constructor'}],[{id:'broken'}],[{id:'stardust',start:NaN}],
    [{id:'stardust',scale:Infinity}],[{id:'stardust',lift:.7}],[{id:'stardust',extra:true}],
    [{id:'stardust',intensity:2.1}],[{id:'stardust',start:-2}],[{id:'geyser',scale:1.5}],
    Array(20).fill({id:'silk-bloom'}),Array(8).fill({id:'stardust'}),Array(7).fill({id:'crystal-core'})]) {
    assert.throws(()=>composeParts(items,{base}));
    assert.equal(serializeProject(base),before);
  }
});
