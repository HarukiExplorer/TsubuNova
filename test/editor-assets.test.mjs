import assert from 'node:assert/strict';
import {once} from 'node:events';
import {posix} from 'node:path';
import test from 'node:test';
import {build} from 'esbuild';
import {editorAssets} from '../lib/editor-assets.mjs';
import {server} from '../server.mjs';
import {checkRelease} from '../scripts/check-release.mjs';
import {editorFiles} from '../scripts/distribute.mjs';

// Resolve the desktop entry points against shipped bytes only. Let the existing
// bundler parse imports, re-exports, literal import(), @import and CSS URLs.
async function trace(files,entryPoints) {
  const seen=new Set();
  await build({
    entryPoints,bundle:true,format:'esm',outdir:'out',write:false,logLevel:'silent',
    define:{'import.meta.webDemo':'false'},
    plugins:[{name:'local-editor',setup(builder) {
      builder.onResolve({filter:/.*/},({path,importer})=>{
        const name=path.startsWith('/')?path.slice(1):posix.join(posix.dirname(importer),path);
        return {path:name,namespace:'editor'};
      });
      builder.onLoad({filter:/.*/,namespace:'editor'},({path})=>{
        const contents=files.get('web/'+path);
        assert.ok(contents,'Missing from editor ZIP: web/'+path);
        seen.add(path);
        const loader=path.endsWith('.mjs')?'js':path.endsWith('.css')?'css':'file';
        return {contents,loader};
      });
    }}]
  });
  return seen;
}

test('the local editor serves the complete browser and worker graphs from its ZIP',async t=>{
  const files=editorFiles(checkRelease());
  const html=files.get('web/index.html').toString();
  const roots=Array.from(html.matchAll(/\b(?:src|href)="\/([^"]+)"/g),match=>match[1]);
  assert.ok(roots.includes('main.mjs')&&roots.includes('studio.css'));
  const workers=editorAssets.filter(name=>name.endsWith('-worker.mjs'));
  assert.ok(workers.includes('audio-worker.mjs')&&workers.includes('movie-worker.mjs'));
  const seen=await trace(files,[...new Set([...roots,...workers])]);
  assert.ok(seen.has('locales/en.mjs')&&seen.has('mesh.mjs')&&seen.has('parts.css'));
  for(const name of seen) assert.ok(editorAssets.includes(name),'Not served by editor: '+name);

  const app=server({},{}).listen(0,'127.0.0.1');
  t.after(()=>app.close());
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  for(const name of editorAssets) {
    const response=await fetch(origin+'/'+name);
    assert.equal(response.status,200,name);
    if(name.endsWith('.mjs')) assert.match(response.headers.get('content-type'),/^text\/javascript/,name);
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(files.get('web/'+name)),name);
  }
  // Being shipped as source is not permission to serve a file.
  for(const path of ['SOUND-CREDITS.md','card-frame.mjs','rays.wgsl']) {
    assert.ok(files.has('web/'+path));
    assert.equal((await fetch(origin+'/'+path)).status,404,path);
  }
  t.diagnostic(seen.size+' dependencies and '+editorAssets.length+' HTTP assets checked');
});

test('a missing dynamic import fails the graph check even when it is never called',async()=>{
  const files=new Map([
    ['web/main.mjs',"export * from './lib.mjs'"],
    ['web/lib.mjs',"export const load=()=>import('./missing.mjs')"]
  ]);
  await assert.rejects(trace(files,['main.mjs']),/Missing from editor ZIP: web\/missing\.mjs/);
});
