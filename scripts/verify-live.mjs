// Cross-runtime check of the exact data players read from disk. The reader
// must reject a damaged patch without changing the previous frame or library.
import {strict as assert} from 'node:assert';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {compile} from './build.mjs';
import {entries} from '../lib/export.mjs';
import {liveFrame,liveKey,liveName,receiptName,receiptBytes} from '../web/live.mjs';
import {checksum} from '../web/card.mjs';
import {colliderFixture} from '../test/fixtures.mjs';

const dir=resolve('.build/live-test');
mkdirSync(dir,{recursive:true});
const write=(name,data)=>writeFileSync(resolve(dir,name),data);
const p=colliderFixture(),id=await liveKey(p);
const q=structuredClone(p);
Object.assign(q.layers[0],{color:'#ff0080',glow:5.5,life:2.25,trail:.2,gravity:-348});
q.layers[0].physics.windX=226;
Object.assign(q.layers[1],{trigger:0,event:'cue',cueAt:.8,delay:.09});
assert.deepEqual(await liveKey(q),id);
// A second, separately compiled clip is the numerical reference for the patch.
const projects=[p,{...q,name:'Reference'}];
const ue=entries(projects),cs=entries(projects,'unity');
for(const file of ['TsubuNovaLive.h','TsubuNovaLibrary.h'])
  write(file,ue.get('TsubuNova/Source/TsubuNova/Private/'+file));
for(const file of ['TsubuNovaLive.cs','TsubuNovaLibrary.cs'])
  write(file,cs.get('Assets/TsubuNova/'+file));
const standby='Live/0/'+liveName;
assert.deepEqual(ue.get(standby),cs.get(standby));
write('idle.bin',ue.get(standby));
const packet=liveFrame(q,id,{time:1.125});
write(liveName,packet);
write('running.bin',liveFrame(q,id));
const request=Uint8Array.of(251,255,255,255,2,3,4,5);
const tracked=liveFrame(q,id,{time:1.125,request});
write('tracked.bin',tracked);
write(receiptName,receiptBytes(id));
write('ack.bin',receiptBytes(id,tracked));
const broken=packet.slice();
broken[20]^=1;write('crc.bin',broken);
function invalid(name,field,value) {
  const b=packet.slice(),v=new DataView(b.buffer);
  v.setFloat32(32+field*4,value,true);
  v.setUint32(b.length-4,checksum(b,0,b.length-4),true);
  write(name+'.bin',b);
}
invalid('nan',2,NaN);
invalid('tail',13,0);
invalid('range',25,0);
invalid('excess',2*34+16,1201);
const other=await liveKey({...q,seed:q.seed+1});
write('other.bin',liveFrame(q,other));
const exe=resolve(dir,process.platform==='win32'?'live.exe':'live');
compile(['-I'+dir,'test/live.cpp','-o',exe]);
const run=file=>execFileSync(file,[],{cwd:dir,stdio:'inherit'});
run(exe);
if(process.platform==='win32') {
  const managed=resolve(dir,'live-managed.exe');
  execFileSync(resolve(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),[
    '/nologo','/define:UNITY_EDITOR','/optimize+','/platform:x64','/out:'+managed,resolve('test/live.cs'),
    resolve('unity/TsubuNovaSimulation.cs'),resolve('unity/TsubuNovaSpatial.cs'),
    resolve(dir,'TsubuNovaLive.cs'),resolve(dir,'TsubuNovaLibrary.cs')
  ],{stdio:'inherit'});
  run(managed);
  assert.deepEqual(readFileSync(resolve(dir,receiptName)),Buffer.from(receiptBytes(id,tracked)));
}
