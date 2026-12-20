import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {editorAssets} from '../lib/editor-assets.mjs';
import {version} from '../lib/version.mjs';
import {bundle} from '../scripts/distribute.mjs';
import {archiveName,checksumFile,downloadKinds,sha256,verifyDownloads} from '../scripts/verify-downloads.mjs';

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'tsubunova-downloads-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const save=(name,body)=>writeFileSync(join(dir,name),body);
  const editor=['server.mjs','mcp/server.mjs',...editorAssets.map(name=>'web/'+name)];
  const files={
    Node:['START.txt',...editor],
    Parts:['manifest.json','index.html','parts.png'],
    'Windows-x64':['TsubuNova.cmd','START.txt','runtime/node.exe','runtime/LICENSE.txt',...editor.map(name=>'app/'+name)],
    Flipbooks:['manifest.json','Preview.png','README.txt']
  };
  const lines=[];
  for(const kind of downloadKinds) {
    const name=archiveName(kind);
    const entries=['LICENSE',...files[kind]].map(file=>[file,Buffer.from('example')]);
    const zip=bundle(entries,'TsubuNova-'+version+'-'+kind);
    save(name,zip);
    lines.push(sha256(zip)+'  '+name);
  }
  const manifest=lines.join('\n')+'\n';
  save(checksumFile,manifest);
  return {dir,save,manifest};
}

test('Downloads have a fixed set of four filenames, versioned contents and canonical checksums',t=>{
  const {dir,save,manifest}=fixture(t);
  assert.deepEqual(downloadKinds.map(archiveName),[
    'TsubuNova-Node.zip','TsubuNova-Parts.zip','TsubuNova-Windows-x64.zip','TsubuNova-Flipbooks.zip'
  ]);
  verifyDownloads(dir);
  const first=manifest.split('\n')[0];
  for(const invalid of [manifest.slice(first.length+1),manifest+first+'\n',
    manifest.replace('TsubuNova-Node.zip','../outside.zip'),manifest.replace(/^\w{64}/,'0'.repeat(64))]) {
    save(checksumFile,invalid);
    assert.throws(()=>verifyDownloads(dir),/SHA-256/);
  }
  save(checksumFile,manifest);
  const bytes=readFileSync(join(dir,archiveName('Node')));
  bytes[bytes.indexOf(Buffer.from('LICENSE'))+'LICENSE'.length]^=1;
  save(archiveName('Node'),bytes);
  assert.throws(()=>verifyDownloads(dir),/SHA-256/);
});

test('A missing, extra or non-file download stops verification',t=>{
  const {dir,save}=fixture(t);
  const path=join(dir,archiveName('Parts'));
  renameSync(path,join(dir,'other.zip'));
  assert.throws(()=>verifyDownloads(dir),/exactly four/);
  save(archiveName('Parts'),'unexpected');
  assert.throws(()=>verifyDownloads(dir),/exactly four/);
  rmSync(path);
  rmSync(join(dir,'other.zip'));
  assert.throws(()=>verifyDownloads(dir),/exactly four/);
  mkdirSync(path);
  assert.throws(()=>verifyDownloads(dir),/regular file/);
});

test('Reject mismatched archives, unsafe entry names and a damaged ZIP directory',t=>{
  const {dir,save}=fixture(t);
  const name=archiveName('Node'),folder='TsubuNova-'+version+'-Node';
  const original=readFileSync(join(dir,name));
  const data=Buffer.from('a');
  for(const file of [readFileSync(join(dir,archiveName('Parts'))),
    bundle([['file',data]],'TsubuNova-0.0.0-Node'),
    bundle([['a',data],['../b',data]],folder),bundle([['a',data],['A',data]],folder)]) {
    save(name,file);
    assert.throws(()=>verifyDownloads(dir),/Expected entries|Duplicate ZIP/);
  }
  save(name,bundle([['server.mjs',data]],folder));
  assert.throws(()=>verifyDownloads(dir),/Incomplete Node ZIP.*web\/main\.mjs/);
  save(name,original.subarray(0,-1));
  assert.throws(()=>verifyDownloads(dir),/ZIP directory/);
  original[30]^=1;
  save(name,original);
  assert.throws(()=>verifyDownloads(dir),/Mismatched ZIP/);
});
