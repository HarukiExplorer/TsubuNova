import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {mkdtempSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

const entry=fileURLToPath(new URL('../mcp/server.mjs',import.meta.url));
export const temp=()=>mkdtempSync(join(tmpdir(),'tsubunova-mcp-'));
export const azure=JSON.parse(readFileSync(new URL('../examples/AzureHelix.tsubunova.json',import.meta.url),'utf8'));

// Exercise the wire format using a real child, including the handshake used
// by pre-2026 clients. Test the release without any external packages.
export async function connect(t,dir,version='2025-06-18',env={}) {
  const proc=spawn(process.execPath,[entry],{cwd:dir,windowsHide:true,env:{...process.env,...env,TSUBUNOVA_MCP_DIR:dir}});
  const lines=createInterface({input:proc.stdout});
  let sequence=0,stderr='';
  proc.stderr.on('data',chunk=>stderr+=chunk);
  const pending=new Map();
  lines.on('line',line=>{
    const msg=JSON.parse(line);
    if(msg.id==null) return;
    const cb=pending.get(msg.id);
    pending.delete(msg.id);
    cb(msg);
  });
  const done=once(proc,'exit');
  proc.once('exit',()=>pending.forEach(cb=>cb({error:{message:stderr||'Closed'}})));
  t.after(async()=>{
    proc.stdin.end();
    const timeout=setTimeout(()=>proc.kill(),2500);
    const [code]=await done;
    clearTimeout(timeout);
    assert.equal(code,0,stderr);
    assert.equal(stderr,'');
  });
  const send=msg=>proc.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n');
  function rpc(method,params={}) {
    return new Promise((resolve,reject)=>{
      const id=++sequence;
      // V8 also instruments the child renderer. Multi-angle contact sheets
      // can exceed the usual RPC budget on a shared coverage runner.
      const budget=process.env.NODE_V8_COVERAGE&&method==='tools/call'?30000:6500;
      const timer=setTimeout(()=>{
        pending.delete(id);
        reject(Error('MCP timeout '+(params.name??method)+': '+stderr));
      },budget);
      pending.set(id,msg=>{
        clearTimeout(timer);
        if(msg.error) reject(Error(msg.error.message));
        else resolve(msg.result);
      });
      send({id,method,params});
    });
  }
  const init=await rpc('initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'test',version:'1.1'}});
  assert.equal(init.protocolVersion,version);
  assert.equal(init.serverInfo.name,'tsubunova');
  send({method:'notifications/initialized'});
  const raw=(name,args={})=>rpc('tools/call',{name:'tsubunova_'+name,arguments:args});
  async function call(name,args) {
    const res=await raw(name,args);
    assert.ok(!res.isError,res.content[0].text);
    assert.deepEqual(res.structuredContent,JSON.parse(res.content[0].text));
    return res.structuredContent;
  }
  return {rpc,call,raw};
}
