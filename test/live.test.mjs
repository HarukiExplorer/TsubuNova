import test from 'node:test';
import assert from 'node:assert/strict';
import {entries} from '../lib/export.mjs';
import {liveBytes,liveFrame,liveKey,liveIdentity,liveName,keyString,liveStride,receiptName,receiptBytes,receiptIdentity,liveLimit,validLiveSize} from '../web/live.mjs';
import {inspectLive} from '../web/live-session.mjs';
import {forceFixture,spatialFixture} from './fixtures.mjs';

const view=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
const number=(bytes,n)=>view(bytes).getFloat32(32+n*4,true);
const armed=bytes=>view(bytes).getUint32(20,true);
const held=bytes=>view(bytes).getFloat32(28,true);

test('Export one inactive file per clip, with matching keys across all three targets', async()=>{
  const p=forceFixture(),q=spatialFixture();
  const id=await liveKey(p),other=await liveKey(q);
  const idle=liveFrame(p,id,{active:false});
  assert.equal(idle.length,liveBytes(p.layers.length));
  assert.equal(liveBytes(24),3300);
  assert.equal(liveIdentity(idle),keyString(id));
  const padded=new Uint8Array(4+idle.length);padded.set(idle,2);
  assert.equal(liveIdentity(padded.subarray(2,-2)),keyString(id));
  for(const target of ['unity','godot','unreal']) {
    const one=entries([p],target);
    assert.deepEqual(one.get(liveName),Buffer.from(idle));
    assert.deepEqual(one.get(receiptName),Buffer.from(receiptBytes(id)));
    const data=entries([p,q],target);
    assert.ok(!data.has(liveName));
    assert.deepEqual(data.get('Live/0/'+liveName),Buffer.from(idle));
    assert.equal(liveIdentity(data.get('Live/1/'+liveName)),keyString(other));
    const reader=[...data].find(([name])=>name.endsWith('TsubuNovaLive.cs')||name.endsWith('TsubuNovaLive.h'));
    if(target!=='unreal') assert.ok(reader[1].toString().startsWith('#if '+(target==='unity'?'UNITY_EDITOR':'TOOLS')));
    assert.doesNotMatch(reader[1].toString(),/LIVE_EDITOR|LIVE_STRIDE|LIVE_LIMIT|\/\* RULES|\/\* KEYS|Force study/);
  }
});

test('Live data follows linked timing and existing force fields without transmitting names or assets',async()=>{
  const p=forceFixture(),id=await liveKey(p);
  Object.assign(p.layers[1],{trigger:0,event:'end',delay:.125});
  Object.assign(p.layers[0],{size:4.25,life:3,glow:.5,color:'#ff0077',gravity:184,trail:.08});
  p.layers[0].physics.windZ=-8;
  assert.deepEqual(await liveKey(p),id);
  const data=liveFrame(p,id,{time:1.75});
  assert.equal(armed(data),1);
  assert.equal(held(data),1.75);
  assert.equal(number(data,0),1);
  assert.equal(number(data,1),0);
  assert.equal(number(data,6),4.25);
  assert.equal(number(data,20),-8);
  assert.equal(number(data,liveStride+16),Math.fround(3.285));
  assert.equal(Buffer.from(data).indexOf(p.name),-1);
  for(const change of [{count:132},{trail:0},{enabled:false},{physics:null},{shape:'star'}]) {
    const copy=structuredClone(p);
    Object.assign(copy.layers[0],change);
    assert.notDeepEqual(await liveKey(copy),id);
  }
  for(const time of [-2,-.2,p.duration+.001,Infinity,NaN]) assert.throws(()=>liveFrame(p,id,{time}));
});

async function fixture() {
  const p=forceFixture(),id=await liveKey(p);
  const f={kind:'file',name:liveName,data:liveFrame(p,id,{active:false}),requests:0,opens:0,aborts:0,
    writes:[],getFile(){return new Blob([this.data]);},
    async requestPermission({mode}) {
      this.requests++;assert.equal(mode,'readwrite');return this.permission??'granted';
    },
    async createWritable({mode}) {
      this.opens++;
      assert.equal(mode,'exclusive');
      this.onOpen?.();
      let next;
      return {
        write:async bytes=>{next=bytes;await this.onWrite?.();},
        close:async()=>{this.writes.push(next);this.data=next;},
        abort:async()=>{this.aborts++;}
      };
    }};
  return {p,id,f};
}

test('Receipt tracking is opt-in and confirms only the latest accepted request',async()=>{
  const {p,id,f}=await fixture(),session=await (await inspectLive(f,p))();
  const ack={kind:'file',name:receiptName,data:receiptBytes(id),getFile(){return new Blob([this.data]);}};
  assert.equal(receiptIdentity(ack.data),keyString(id));
  assert.ok(validLiveSize(liveLimit));
  await session.send(p,1);
  assert.equal(receiptBytes(id,f.data),null);
  assert.equal(await session.received(),false);
  await assert.rejects(session.monitor(f),{code:'receipt'});
  await assert.rejects(session.monitor({...ack,data:receiptBytes(await liveKey({...p,seed:p.seed+1}))}),{code:'receipt'});
  await assert.rejects(session.monitor({...ack,getFile:()=>({size:37,arrayBuffer:assert.fail})}),{code:'receipt'});
  await session.monitor(ack);
  assert.equal(session.monitoring,true);
  await session.send(p,1);
  assert.equal(f.data.length,liveBytes(p.layers.length)+8);
  assert.equal(await session.received(),false);
  const first=receiptBytes(id,f.data);
  ack.data=first.slice();
  assert.equal(await session.received(),true);
  await session.send(p,1);
  assert.equal(await session.received(),false);
  ack.data=receiptBytes(id,f.data);
  assert.notDeepEqual(ack.data,first);
  assert.equal(await session.received(),true);
  ack.data[24]^=1;
  await assert.rejects(session.received(),{code:'receipt'});
  await session.stop();
  assert.equal(f.data.length,liveBytes(p.layers.length));
  assert.equal(armed(f.data),0);
  assert.equal(await session.received(),false);
  assert.equal(f.requests,1);
  assert.throws(()=>liveFrame(p,id,{request:new Uint8Array(9)}));
});

test('Reject unknown targets before permission and bound reads before allocating a buffer',async()=>{
  const {p,f}=await fixture();
  for(const name of ['other.tnlive','TsubuNova.tnlive.js','../'+liveName])
    await assert.rejects(inspectLive({...f,name},p),{code:'invalid'});
  for(const size of [0,liveBytes(1)-1,liveBytes(24)+1,2**32])
    await assert.rejects(inspectLive({...f,getFile:()=>({size,arrayBuffer:assert.fail})},p),{code:'invalid'});
  const original=f.data;
  for(const length of [original.length-1,original.length+1]) {
    f.data=new Uint8Array(length);f.data.set(original.subarray(0,length));
    await assert.rejects(inspectLive(f,p),{code:'invalid'});
  }
  f.data=original;
  await assert.rejects(inspectLive(f,{...p,seed:p.seed+1}),{code:'different'});
  const start=await inspectLive(f,p);
  assert.equal(f.requests,0);
  f.permission='denied';
  await assert.rejects(start(),{code:'denied'});
  await assert.rejects(start(),{code:'closed'});
  f.data[33]^=128;
  await assert.rejects(inspectLive(f,p),{code:'invalid'});
  assert.equal(f.requests,1);
  assert.equal(f.opens,0);
});

test('Cope with undo, re-export and stop, and leave the active frame intact on competing writes',async()=>{
  const {p,id,f}=await fixture();
  const writer=await (await inspectLive(f,p))();
  assert.equal(await writer.send(p,-1),'sent');
  assert.equal(armed(f.data),1);
  assert.equal(writer.writes,1);
  assert.equal(await writer.send(p,-1),'sent');
  assert.equal(writer.writes,1);
  assert.equal(f.opens,1);
  const q={...p,duration:7};
  assert.equal(await writer.send(q,.1),'different');
  assert.equal(armed(f.data),0);
  assert.equal(await writer.send(p,.25),'sent');
  assert.equal(held(f.data),.25);
  await writer.stop();await writer.stop();
  assert.equal(writer.writes,4);
  assert.equal(armed(f.data),0);
  assert.equal(liveIdentity(f.data),keyString(id));
  await assert.rejects(writer.send(p,1),{code:'closed'});
  const second=await (await inspectLive(f,p))();
  const other=liveFrame(p,id,{time:.75});
  f.data=other;
  await assert.rejects(second.send(p,.125),{code:'changed'});
  await assert.rejects(second.stop(),{code:'changed'});
  assert.equal(f.data,other);
  const third=await (await inspectLive(f,p))();
  f.onOpen=()=>{f.data=liveFrame(p,id,{time:1.5});};
  await assert.rejects(third.send(p,.5),{code:'changed'});
  assert.equal(f.aborts,1);
  assert.equal(held(f.data),1.5);
});

test('Serialize updates and let Stop win over in-flight and queued edits',async()=>{
  const {p,f}=await fixture();
  const writer=await (await inspectLive(f,p))();
  let unblock,ready;
  const started=new Promise(resolve=>{ready=resolve;});
  f.onWrite=()=>new Promise(resolve=>{unblock=resolve;ready();});
  const first=writer.send(p,1);
  await started;
  const second=writer.send(p,2);
  const stopping=writer.stop();
  assert.equal(f.opens,1);
  f.onWrite=null;unblock();
  await Promise.all([first,second,stopping]);
  assert.deepEqual(f.writes.map(x=>[armed(x),held(x)]),[[1,1],[0,1]]);
});
