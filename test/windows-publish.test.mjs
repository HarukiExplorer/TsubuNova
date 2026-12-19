import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {workspace,presetIds} from '../lib/workspace.mjs';

test('Windows publishes without hard links and never replaces a conflicting revision',
  {skip:process.platform!=='win32'},()=>{
  const root=fs.mkdtempSync(join(tmpdir(),"Tsubu's & $test "));
  const original=fs.linkSync;
  let code='EPERM';
  try {
    fs.linkSync=()=>{throw Object.assign(Error('blocked'),{code});};
    syncBuiltinESMExports();
    const store=workspace(root), project=store.read(presetIds[0]);
    const {id,path}=store.save(project);
    assert.equal(store.read(id).name,project.name);
    assert.equal(store.save(project).id,id);
    fs.writeFileSync(path,'other');
    assert.throws(()=>store.save(project),/different file/);
    assert.equal(fs.readFileSync(path,'utf8'),'other');
    code='EIO';
    assert.throws(()=>store.save(project),{code});
    assert.deepEqual(fs.readdirSync(dirname(path)),[basename(path)]);
  } finally {
    fs.linkSync=original;
    syncBuiltinESMExports();
    fs.rmSync(root,{recursive:true,force:true});
  }
});
