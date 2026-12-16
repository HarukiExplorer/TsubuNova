// Run separately from deployment, without Cloudflare credentials. Allow for
// propagation of the new assets and the initial workers.dev certificate.
import {readFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';

const origin=process.env.DEMO_URL;
assert.match(origin??'',/^https:\/\/tsubunova-demo\.[a-z0-9-]+\.workers\.dev$/);
const marker=readFileSync('public/_headers','utf8').match(/X-TsubuNova-Demo: (\S+)/)[1];
const get=path=>fetch(origin+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
for(let retry=0;;retry++) {
  try {
    const page=await get('/');
    assert.equal(page.status,200);
    assert.equal(page.headers.get('x-tsubunova-demo'),marker);
    assert.match(page.headers.get('content-security-policy')??'',/wasm-unsafe-eval/);
    assert.match(await page.text(),/src="\/main.js"/);
    for(const path of ['main.js','card.js','tsubunova.wasm','examples/AuroraWeave.tsubunova.json']) {
      const response=await get('/'+path);
      assert.equal(response.status,200,path);
      if(!readFileSync('public/'+path).equals(Buffer.from(await response.arrayBuffer())))
        throw Error('Waiting for the new '+path);
    }
    assert.equal((await get('/api/config')).status,404);
    console.log('Verified '+origin+'/#weave');
    break;
  } catch(e) {
    if(retry>=12) throw e;
    await wait(5000);
  }
}
