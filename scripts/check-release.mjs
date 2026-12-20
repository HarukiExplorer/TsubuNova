// Validate exactly the files shipped in a source ZIP, even outside a Git clone.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {join,posix,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {archiveName,checksumFile,downloadKinds} from './verify-downloads.mjs';
import {editorAssets} from '../lib/editor-assets.mjs';
import {version} from '../lib/version.mjs';
import {presets} from '../web/presets.mjs';
import {recipes} from '../web/recipes.mjs';
import {parseCard} from '../web/card.mjs';
import {parseProject} from '../web/project.mjs';
import {catalogs} from '../web/i18n.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const inventory='scripts/release-files.txt';
const lines=text=>text.split(/\r?\n/).filter(Boolean);

function readSource(name) {
  const parts=name.split('/');
  let dir=root;
  for(const part of parts) {
    assert.match(part,/^[.a-zA-Z0-9_-]+$/);
    assert.ok(!['.','..','.git','.build','node_modules','output'].includes(part),name);
    assert.ok(!part.startsWith('.')||['.github','.env.example','.gitignore','.gitattributes'].includes(part),name);
    dir=join(dir,part);
    assert.ok(!lstatSync(dir).isSymbolicLink(),'Unexpected symbolic link in '+name);
  }
  assert.ok(lstatSync(dir).isFile(),name);
  const data=readFileSync(dir);
  assert.ok(data.length>0,'Empty file '+name);
  if(name==='web/foley.wav') {
    assert.equal(createHash('sha256').update(data).digest('hex'),'f64188475c3d81298b65e1c9f2fba209083535477a26343ba6989120429bfda2','Unexpected preview audio');
    return data;
  }
  if(name.endsWith('.gif')||name.endsWith('.png')||name.endsWith('.wasm')) return data;
  const text=data.toString('utf8').replaceAll('\r\n','\n');
  assert.doesNotMatch(text,/(?:[A-Z]:[\\/]Users[\\/]|\/(?:home|Users)\/[\w.-]+\/)/i,'Personal path in '+name);
  assert.doesNotMatch(text,/(?:sk-(?:proj-|ant-)?[\w-]{30,}|AIza[\w-]{35}|gh[pousr]_[\w]{36,}|-----BEGIN (?:RSA |OPENSSH )?PRIVATE KEY-----)/,'Possible secret in '+name);
  if(name.endsWith('.cmd')) return Buffer.from(text.replaceAll('\n','\r\n'));
  return Buffer.from(text);
}

function checkAnimation(data) {
  assert.equal(data.toString('ascii',0,6),'GIF89a');
  assert.ok(data.readUInt16LE(6)>=256&&data.readUInt16LE(8)>=180);
  assert.ok(data.includes('NETSCAPE2.0'),'Missing loop information');
  // Count image descriptors, skipping color tables and compressed sub-blocks.
  const table=flags=>flags&128?3*(2<<(flags&7)):0;
  let offset=13+table(data[10]),frames=0;
  while(data[offset]!==0x3b) {
    const type=data.readUInt8(offset++);
    if(type===0x21) offset++;
    else {
      assert.equal(type,0x2c);
      frames++;
      offset+=9+table(data.readUInt8(offset+8))+1;
    }
    while(data.readUInt8(offset)!==0) offset+=1+data[offset];
    offset++;
  }
  assert.ok(frames>1,'Expected an animated GIF');
  assert.equal(offset+1,data.length,'Unexpected GIF trailer');
  return frames;
}

// Keep translated task sections aligned using stable IDs. The technical
// reference uses simple English headings, but quick-start links are localized.
export function checkGuides(text) {
  const anchors=doc=>Array.from(doc.matchAll(/<a id="([\w-]+)"><\/a>/g),m=>m[1]);
  const references=doc=>Array.from(doc.matchAll(/\]\(authoring\.md#([^)]+)\)/g),m=>m[1]).sort();
  const headings=doc=>new Set(Array.from(doc.matchAll(/^#+ (.+)$/gm),
    m=>m[1].toLowerCase().replace(/[^\p{L}\p{M}\p{N}_ -]/gu,'').replaceAll(' ','-')));
  const reference=headings(text('docs/authoring.md'));
  const english=text('docs/guide.md'),topics=anchors(english),links=references(english);
  assert.ok(topics.length&&new Set(topics).size===topics.length,'Missing or duplicate guide section');
  assert.ok(links.length,'Link to the detailed reference from the task guide');
  for(const link of links) assert.ok(reference.has(link),'Missing authoring section '+link);
  for(const code of Object.keys(catalogs)) {
    const name=code==='en'?'guide.md':'guide.'+code+'.md';
    const guide=text('docs/'+name);
    const intro=text(code==='en'?'README.md':'docs/README.'+code+'.md');
    assert.deepEqual(anchors(guide),topics,name+' needs the same topics as the English guide');
    assert.deepEqual(references(guide),links,name+' needs matching technical references');
    for(const id of topics) {
      assert.ok(guide.includes('](#'+id+')'),name+' needs a contents link for '+id);
      assert.ok(intro.includes(']('+(code==='en'?'docs/':'')+name+'#'+id+')'),code+' lacks '+name+'#'+id);
    }
    const prefix=(code==='en'?'docs/':'')+name+'#';
    for(const [,path] of intro.matchAll(/\]\(([^)\s]+)\)/g)) {
      if(path.startsWith(prefix)) assert.ok(topics.includes(path.slice(prefix.length)),name+' lacks guide section '+path);
    }
    for(const [,id] of guide.matchAll(/\]\(#([^)]+)\)/g))
      assert.ok(topics.includes(id),name+' lacks section '+id);
    const sections=headings(intro);
    for(const [,id] of intro.matchAll(/\]\(#([^)]+)\)/g))
      assert.ok(sections.has(id),code+' README lacks #'+id);
    assert.ok(intro.includes(']('+(code==='en'?'':'../')+'CHANGELOG.md)'),code+' needs a changelog link');
  }
}

export function checkRelease() {
  // Keep the server's explicit allowlist as the only list of public web files.
  // Other source files (including non-served shaders) stay in the inventory.
  const paths=lines(readSource(inventory).toString());
  for(const name of editorAssets) {
    assert.match(name,/^(?:locales\/)?[\w-]+\.(?:mjs|css|html|svg|png|wav|wasm|wgsl)$/);
    paths.push('web/'+name);
  }
  assert.equal(new Set(paths.map(p=>p.toLowerCase())).size,paths.length,'Duplicate release path');
  const files=new Map(paths.sort().map(path=>[path,readSource(path)]));
  const text=name=>{
    assert.ok(files.has(name),'Missing from release inventory: '+name);
    return files.get(name).toString();
  };
  checkGuides(text);
  const pkg=JSON.parse(text('package.json'));
  const lock=JSON.parse(text('package-lock.json'));
  assert.equal(pkg.name,'tsubunova');
  assert.match(pkg.version,/^\d+\.\d+\.\d+$/);
  assert.equal(pkg.version,version);
  assert.equal(lock.version,version);
  assert.equal(pkg.license,'MIT');
  assert.equal(lock.packages[''].name,pkg.name);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.equal(lock.packages[''].license,pkg.license);
  assert.equal(JSON.parse(text('unreal/TsubuNova/TsubuNova.uplugin')).VersionName,pkg.version);
  assert.match(text('LICENSE'),/^MIT License/);
  assert.match(text('mcp/THIRD-PARTY.txt'),/@modelcontextprotocol\/server/);
  for(const line of lines(text('.env.example'))) {
    if(line.includes('_API_KEY=')) assert.match(line,/^[A-Z_]+_API_KEY=$/);
  }
  for(const name of ['web/tsubunova.wasm','web/tsubunova-hd.wasm']) {
    assert.ok(WebAssembly.validate(files.get(name)),name);
  }
  const images=new Map();
  for(const [file,data] of files) {
    if(file.endsWith('.gif')) images.set(file,checkAnimation(data));
    if(file.endsWith('.tsubunova.json')) parseProject(data.toString());
    if(file.endsWith('.md')) {
      for(const [,url] of data.toString().matchAll(/\]\(([^)\s]+)\)/g)) {
        if(/^(?:https?:|mailto:|#)/.test(url)) continue;
        const path=posix.join(posix.dirname(file),url.split('#')[0]);
        assert.ok(files.has(path),'Broken link in '+file+' to '+url);
      }
    }
  }
  for(const name of ['AstralBloom','AuroraWeave']) {
    const path='examples/'+name+'.tsubunova.';
    assert.deepEqual(parseCard(files.get(path+'png')).project,
      parseProject(text(path+'json')),'Update the editable PNG for '+name);
  }
  const sheet=files.get('docs/media/combinations.png');
  assert.equal(sheet.readUInt32BE(16),8*256);
  assert.equal(sheet.readUInt32BE(20),Math.ceil(recipes.length/8)*256);
  const views=files.get('docs/media/astral-views.png');
  assert.equal(views.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(views.readUInt32BE(16),1156);
  assert.equal(views.readUInt32BE(20),434);
  assert.ok(images.get('docs/media/studio.gif')>=60,'Missing editor walkthrough');
  assert.ok(images.get('docs/media/showcase.gif')>=75,'Missing multi-effect gallery');
  assert.equal(images.size,6);
  for(const code of Object.keys(catalogs)) {
    const doc=code==='en'?'README.md':'docs/README.'+code+'.md';
    const markup=text(doc);
    assert.ok(markup.includes('v'+version),doc+' needs release notes for v'+version);
    for(const file of [...downloadKinds.map(archiveName),checksumFile]) {
      const asset='https://github.com/HarukiExplorer/tsubunova/releases/latest/download/'+file;
      assert.ok(markup.includes(']('+asset+')'),doc+' lacks a current download for '+file);
    }
    for(const path of images.keys()) {
      const relative=posix.relative(posix.dirname(doc),path);
      assert.ok(markup.includes(']('+relative+')'),doc+' lacks '+relative);
    }
    text('web/locales/'+code+'.mjs');
  }
  for(const preset of presets) {
    const file='docs/media/'+preset.name.toLowerCase().replaceAll(' ','-')+'.tsubunova.json';
    if(files.has(file)) assert.deepEqual(parseProject(text(file)),preset,'Regenerate gallery downloads');
  }
  console.log('Checked',files.size,'files and',images.size,'animations with',[...images.values()].reduce((a,b)=>a+b,0),'frames');
  return {files,version:pkg.version};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) checkRelease();
