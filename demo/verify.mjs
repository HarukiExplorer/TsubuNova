// Run separately from deployment, without Cloudflare credentials. Each
// asset may propagate at a different time, including lazy-loaded samples.
import {readdirSync,readFileSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';

export async function verifyDemo(origin,dir,{request=fetch,retries=12,delay=5000}={}) {
  assert.match(origin??'',/^https:\/\/tsubunova-demo\.[a-z0-9-]+\.workers\.dev$/);
  const marker=readFileSync(join(dir,'_headers'),'utf8').match(/X-TsubuNova-Demo: (\S+)/)[1];
  const get=path=>request(origin+path,{redirect:'error',signal:AbortSignal.timeout(15000)});
  const pending=new Set();
  for(const entry of readdirSync(dir,{recursive:true,withFileTypes:true})) {
    if(!entry.isFile()) continue;
    const name=relative(dir,join(entry.parentPath,entry.name)).replaceAll('\\','/');
    if(name!=='_headers') pending.add(name);
  }
  assert.ok(pending.has('index.html'));
  const count=pending.size;
  for(let retry=0;;retry++) {
    try {
      for(const name of pending) {
        const home=name==='index.html';
        const response=await get(home?'/':'/'+name);
        assert.equal(response.status,200,name);
        if(home) {
          assert.equal(response.headers.get('x-tsubunova-demo'),marker);
          assert.match(response.headers.get('content-security-policy')??'',/wasm-unsafe-eval/);
        }
        if(!readFileSync(join(dir,name)).equals(Buffer.from(await response.arrayBuffer())))
          throw Error('Waiting for the new '+name);
        pending.delete(name);
      }
      assert.equal((await get('/api/config')).status,404);
      return count;
    } catch(e) {
      if(retry>=retries) throw e;
      await wait(delay);
    }
  }
}

if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url)) {
  const origin=process.env.DEMO_URL;
  const count=await verifyDemo(origin,'public');
  console.log('Verified '+count+' public files at '+origin+'/#weave');
}
