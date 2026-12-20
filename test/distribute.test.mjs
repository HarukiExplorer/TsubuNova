import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {crc32,inflateRawSync} from 'node:zlib';
import {checkGuides,checkRelease} from '../scripts/check-release.mjs';
import {bundle,editorFiles,checkRuntime} from '../scripts/distribute.mjs';
import {partFiles} from '../scripts/catalog.mjs';
import {composeParts,parts,partAtlas} from '../web/parts.mjs';
import {parseProject} from '../web/project.mjs';

const release=checkRelease();
test('All localized guides keep the same tasks, working reference links and README shortcuts',()=>{
  const change=(file,from,to)=>()=>{
    checkGuides(name=>{
      const source=release.files.get(name).toString();
      return name===file?source.replace(from,to):source;
    });
  };
  assert.throws(change('docs/guide.ja.md','id="parts"','id="missing"'),/same topics/);
  assert.throws(change('docs/guide.ko.md','authoring.md#','authoring.md#missing-'),/matching technical references/);
  assert.throws(change('docs/guide.md','authoring.md#','authoring.md#missing-'),/Missing authoring section/);
  assert.throws(change('docs/README.zh-CN.md','guide.zh-CN.md#export','guide.zh-CN.md#other'),/lacks guide/);
  assert.throws(change('README.md','](#','](#missing-'),/README lacks/);
});

test('The offline catalog links every project and uses the same content as the editor',()=>{
  const pack=partFiles(release);
  const {version,projects}=JSON.parse(pack.get('manifest.json'));
  assert.equal(version,release.version);
  assert.equal(projects.length,parts.length);
  const paths=projects.map(item=>item.file).sort();
  assert.equal(new Set(paths).size,parts.length);
  assert.equal(pack.get('parts.png'),release.files.get('web/parts.png'));
  for(const p of projects) {
    assert.match(p.file,/^[a-z-]+\/[a-z0-9-]+\.tsubunova\.json$/);
    assert.deepEqual(parseProject(pack.get(p.file).toString()),composeParts([{id:p.id}],{name:p.names.en}));
    assert.equal(p.previewTime,parts.find(x=>x.id===p.id).at);
  }
  for(const page of ['index.html','index.ja.html','index.zh-CN.html','index.ko.html']) {
    const html=pack.get(page).toString();
    assert.doesNotMatch(html,/<script|https?:|undefined/);
    assert.deepEqual([...html.matchAll(/download href="([^"]+)"/g)].map(m=>m[1]).sort(),paths);
    assert.equal((html.match(/<section /g)??[]).length,new Set(parts.map(p=>p.group)).size);
    assert.ok(html.includes('background-size:'+partAtlas.size));
    for(const [i,{file}] of projects.entries())
      assert.ok(html.includes(`href="${file}"><span style="background-position:${partAtlas.position(i)}"`),file);
  }
});

test('A missing or different Windows runtime cannot be packaged',()=>{
  for(const name of ['node.exe','LICENSE','extra']) {
    assert.throws(()=>checkRuntime(name,Buffer.from('unexpected')),/SHA-256/);
  }
  assert.throws(()=>editorFiles(release,new Map()),/SHA-256/);
  const cmd=release.files.get('scripts/portable.cmd').toString();
  assert.ok(cmd.includes('"..\\runtime\\node.exe" "server.mjs"'));
  assert.doesNotMatch(cmd,/(?:^|\n)node |npm |https?:/i);
});

test('The compressed editor boots and exports outside a checkout with no package install',async t=>{
  const data=editorFiles(release);
  assert.ok(data.has('mcp/THIRD-PARTY.txt')&&data.has('mcp/sdk.mjs')&&data.has('LICENSE'));
  for(const name of data.keys()) assert.doesNotMatch(name,/(^|\/)(\.|docs\/|test\/|output\/|node_modules\/|package(-lock)?\.json)|\.dpapi$/);
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-release-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const archive=bundle(data,'editor');
  let offset=0;
  for(const [name,original] of data) {
    assert.match(name,/^[\w./-]+$/);
    assert.ok(!name.split('/').includes('..')&&!name.startsWith('/'));
    assert.equal(archive.readUInt32LE(offset),0x04034b50);
    assert.equal(archive.readUInt16LE(offset+8),8);
    const head=offset+30;
    const start=head+archive.readUInt16LE(offset+26);
    assert.equal(archive.toString('utf8',head,start),'editor/'+name);
    const end=start+archive.readUInt32LE(offset+18);
    const content=inflateRawSync(archive.subarray(start,end));
    assert.equal(crc32(content),archive.readUInt32LE(offset+14));
    assert.equal(content.length,archive.readUInt32LE(offset+22));
    assert.ok(content.equals(original));
    const file=join(dir,name);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,content);
    offset=end;
  }
  assert.equal(archive.readUInt32LE(offset),0x02014b50);
  assert.equal(archive.readUInt32LE(archive.length-6),offset);
  assert.equal(archive.readUInt16LE(archive.length-12),data.size);
  const {server}=await import(pathToFileURL(join(dir,'server.mjs')));
  const app=server({}, {status:()=>({})});
  try {
    app.listen(0,'127.0.0.1');
    await once(app,'listening');
    const origin='http://127.0.0.1:'+app.address().port;
    const status=await (await fetch(origin+'/api/config')).json();
    assert.equal(status.version,release.version);
    assert.ok(data.has('web/SOUND-CREDITS.md'));
    assert.ok(data.has('lib/stable_audio.py'));
    assert.ok(data.has('lib/elevenlabs.mjs'));
    for(const path of ['/','/views.mjs','/sound.mjs','/foley.wav','/examples/MoonGarden.tsubunova.json','/examples/MoonGarden.views.json','/parts.png','/part-reuse.mjs','/variations.mjs','/variant-panel.mjs','/geometry.mjs','/model-import.mjs','/action.mjs','/action-panel.mjs','/audio-worker.mjs','/foley.mjs','/mix.mjs','/score.mjs','/mixer-panel.mjs','/sfx-panel.mjs','/recording.mjs','/movie.mjs','/movie-mux.mjs','/movie-worker.mjs','/movie-panel.mjs','/instances.mjs','/model-panel.mjs','/texture.mjs','/image-import.mjs','/presets.png','/recipes.mjs','/tsubunova.wasm','/tsubunova-hd.wasm','/locales/ja.mjs']) {
      const r=await fetch(origin+path);
      assert.equal(r.status,200,path);
      await r.arrayBuffer();
    }
    const project=composeParts([{id:'moon-garden'}]);
    const response=await fetch(origin+'/api/export',{method:'POST',headers:{origin,'content-type':'application/json'},
      body:JSON.stringify({engine:'godot',project})});
    assert.equal(response.status,200);
    assert.ok(Buffer.from(await response.arrayBuffer()).includes('project.godot'));
  } finally {
    app.closeAllConnections();
    app.close();
  }
});
