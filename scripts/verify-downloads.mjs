// Check only our four generated downloads. Never use the checksum file to
// select files to open, and never extract archive contents to the filesystem.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,readdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {styles} from '../web/skill-styles.mjs';
import {studyIds} from '../web/impact-catalog.mjs';
import {editorAssets} from '../lib/editor-assets.mjs';
import {version} from '../lib/version.mjs';

// Check the entry points as well as the folder names. A renamed parts ZIP
// or an editor missing even one served file should fail before attestation.
const editor=['server.mjs','mcp/server.mjs',...editorAssets.map(name=>'web/'+name)];
const required={
  Node:['START.txt',...editor],
  Parts:['index.html','index.ja.html','index.zh-CN.html','index.ko.html','manifest.json','parts.png','skills.png','impacts.png',
    ...Object.keys(styles).map(id=>'skills/'+id+'.tsubunova.json'),
    ...studyIds.flatMap(id=>['impacts/'+id+'.tsubunova.json','impacts/'+id+'.tsubunova.replay.json'])],
  'Windows-x64':['START.txt','TsubuNova.cmd','runtime/node.exe','runtime/LICENSE.txt',...editor.map(name=>'app/'+name)],
  Flipbooks:['Preview.png','manifest.json','README.txt']
};
export const downloadKinds=Object.freeze(Object.keys(required));
export const archiveName=kind=>'TsubuNova-'+kind+'.zip';
export const checksumFile='SHA256SUMS.txt';
export const sha256=body=>createHash('sha256').update(body).digest('hex');

// The project's ZIP writer uses one disk, no comments and a single versioned
// root. Check the directory and local names. The workflow also runs unzip -t.
function checkArchive(bytes,kind) {
  const folder='TsubuNova-'+version+'-'+kind+'/';
  const end=bytes.length-22;
  assert.ok(end>=0&&bytes.readUInt32LE(end)===0x06054b50,'Missing ZIP directory in '+kind);
  const count=bytes.readUInt16LE(end+10);
  const start=bytes.readUInt32LE(end+16);
  let i=start;
  assert.ok(count>0&&i+bytes.readUInt32LE(end+12)===end,'Empty or invalid ZIP directory in '+kind);
  const names=new Set(),missing=new Set(required[kind]);
  for(let entry=0;entry<count;entry++) {
    assert.ok(i+46<=end&&bytes.readUInt32LE(i)===0x02014b50,'Invalid directory entry in '+kind);
    const length=bytes.readUInt16LE(i+28);
    const path=bytes.toString('utf8',i+46,i+46+length);
    assert.ok(path.startsWith(folder)&&!/[\\:\0]/.test(path)&&
      path.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Expected entries under '+folder);
    assert.ok(!names.has(path.toLowerCase()),'Duplicate ZIP entry in '+kind);
    names.add(path.toLowerCase());
    missing.delete(path.slice(folder.length));
    const local=bytes.readUInt32LE(i+42);
    assert.ok(local+30+length<=start&&bytes.readUInt32LE(local)===0x04034b50&&
      bytes.readUInt16LE(local+26)===length&&bytes.toString('utf8',local+30,local+30+length)===path,
      'Mismatched ZIP entry in '+kind);
    i+=46+length+bytes.readUInt16LE(i+30)+bytes.readUInt16LE(i+32);
  }
  assert.equal(i,end,'Invalid ZIP directory length in '+kind);
  assert.equal(missing.size,0,'Incomplete '+kind+' ZIP, missing '+[...missing].join(', '));
}

export function verifyDownloads(dir) {
  assert.ok(lstatSync(dir).isDirectory(),'Expected a release directory');
  const entries=readdirSync(dir,{withFileTypes:true});
  const files=[...downloadKinds.map(archiveName),checksumFile];
  assert.deepEqual(entries.map(e=>e.name).sort(),files.sort(),'Expected exactly four ZIPs and '+checksumFile);
  for(const entry of entries) assert.ok(entry.isFile(),'Expected regular file '+entry.name);
  const lines=[];
  for(const kind of downloadKinds) {
    const name=archiveName(kind);
    const bytes=readFileSync(join(dir,name));
    checkArchive(bytes,kind);
    lines.push(sha256(bytes)+'  '+name);
  }
  assert.equal(readFileSync(join(dir,checksumFile),'utf8'),lines.join('\n')+'\n',
    'Incorrect names, order or SHA-256 values in '+checksumFile);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  verifyDownloads(fileURLToPath(new URL('../output/release/',import.meta.url)));
  console.log('Verified all four downloads and '+checksumFile+' for v'+version);
}
