import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import child from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {workspace,presetIds} from '../lib/workspace.mjs';
import {exportPackage,zip} from '../lib/export.mjs';
import {manifestName} from '../lib/export-manifest.mjs';

const windows={skip:process.platform!=='win32'};
function fixture(t,exec=child.execFile) {
  const root=fs.mkdtempSync(join(tmpdir(),"Tsubu's & $test "));
  const original=fs.linkSync,originalExec=child.execFile;
  t.after(()=>{
    fs.linkSync=original;
    child.execFile=originalExec;
    syncBuiltinESMExports();
    fs.rmSync(root,{recursive:true,force:true});
  });
  const blocked={code:'EPERM'};
  fs.linkSync=()=>{throw Object.assign(Error('blocked'),blocked);};
  child.execFile=exec;
  syncBuiltinESMExports();
  const store=workspace(root);
  return {root,store,project:store.read(presetIds[0]),blocked};
}

test('Windows publishes without hard links and never replaces a conflicting revision',windows,async t=>{
  const {store,project,blocked}=fixture(t);
  const [{id,path},other]=await Promise.all([store.save(project),store.save(project)]);
  assert.equal(other.id,id);
  assert.equal(store.read(id).name,project.name);
  fs.writeFileSync(path,'other');
  await assert.rejects(store.save(project),/different file/);
  assert.equal(fs.readFileSync(path,'utf8'),'other');
  blocked.code='EIO';
  await assert.rejects(store.save(project),{code:'EIO'});
  assert.deepEqual(fs.readdirSync(dirname(path)),[basename(path)]);
});

for(const failure of ['startup','timeout']) {
  test('Windows cleans up after PowerShell '+failure+' failure',windows,async t=>{
    const run=child.execFile;
    let observed;
    const {store,project,root}=fixture(t,(_exe,_args,options,done)=>{
      assert.equal(options.timeout,10000);
      assert.ok(fs.existsSync(options.env.TSUBU_FROM));
      const callback=err=>{observed=err;done(err);};
      if(failure==='startup') return run(join(root,'missing.exe'),[],options,callback);
      // Exercise a real timeout without waiting ten seconds or changing system policy.
      return run(process.execPath,['-e','setInterval(()=>{},1000)'],{...options,timeout:150},callback);
    });
    await assert.rejects(store.save(project),{code:'EPERM'});
    if(failure==='startup') assert.equal(observed.code,'ENOENT');
    else assert.equal(observed.killed,true);
    assert.deepEqual(fs.readdirSync(join(root,'projects')),[]);
  });
}

test('Windows saves the game ZIP and its matching reusable manifest without links',windows,async t=>{
  const {store,root,project}=fixture(t);
  const ids=[presetIds[0]],dir=join(root,'exports');
  const {files}=exportPackage([project],'godot');
  const result=await store.exportGodot(ids);
  const manifest=result.manifestId+'.manifest.json';
  assert.deepEqual(fs.readFileSync(result.path),zip(files));
  assert.deepEqual(fs.readFileSync(join(dir,manifest)),files.get(manifestName));
  assert.deepEqual(fs.readdirSync(dir).sort(),[basename(result.path),manifest].sort());
  const update=await store.exportGodot(ids,{previousManifestId:result.manifestId,changesOnly:true});
  assert.deepEqual(update.changed,[]);
  assert.ok(!fs.readdirSync(dir).some(name=>name.endsWith('.tmp')));
});

test('Windows queues fallback moves while reads stay responsive and survives a late timeout',windows,async t=>{
  let calls=0,finish;
  const {store,project,root}=fixture(t,(_exe,_args,{env},done)=>{
    calls++;
    if(calls===1) {
      finish=()=>{
        // Simulate a completed move whose process timed out before reporting success.
        fs.renameSync(env.TSUBU_FROM,env.TSUBU_TO);
        done(Object.assign(Error('timed out'),{killed:true}));
      };
    } else done(Object.assign(Error('exists'),{code:17}));
  });
  const first=assert.rejects(store.save(project),{code:'EPERM'});
  const second=store.save(project);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,1);
  assert.equal(store.list().totalSaved,0);
  finish();
  await first;
  const saved=await second;
  assert.equal(calls,2);
  assert.equal(store.read(saved.id).name,project.name);
  assert.deepEqual(fs.readdirSync(join(root,'projects')),[basename(saved.path)]);
});
