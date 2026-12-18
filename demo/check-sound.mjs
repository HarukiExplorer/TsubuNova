// Exercise the downloaded editor separately from the static demo. Use
// synthetic audio and no user configuration, external provider or Python.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {server} from '../server.mjs';
import {parseProject} from '../web/project.mjs';
import {waveFile} from '../web/mix.mjs';

export async function checkSound(browser) {
  const requests=[],issues=[];
  const x=Float32Array.from({length:24000},(_,i)=>.1*Math.sin(i*.01));
  const wav=Buffer.from(waveFile({layout:'stereo',channels:[x,x]}));
  const sounds=async(action,input)=>{
    requests.push({action,input});
    if(action==='status') return {body:{local:true}};
    if(action==='check') return {body:{ready:true}};
    return {body:wav,type:'audio/wav'};
  };
  const app=server({}, {status:()=>({providers:{},canRemember:false})},sounds);
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  const page=await browser.newPage({viewport:{width:1366,height:820}});
  try {
    page.on('pageerror',e=>issues.push(e.message));
    await page.context().route('**/*',route=>{
      if(new URL(route.request().url()).origin===origin) return route.continue();
      issues.push('Unexpected network request');return route.abort();
    });
    await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.goto(origin+'/');
    await page.waitForSelector('#cards .card');
    await page.clock.runFor(32);
    const download=async selector=>{
      const [item]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
      return readFileSync(await item.path());
    };
    await page.click('#mixer');
    await page.waitForSelector('#mix-save:enabled');
    await page.selectOption('#mix-layer','0');
    await page.click('#mix-generate');
    await page.waitForSelector('#sfx-run:enabled');
    assert.deepEqual(requests,[{action:'status',input:{}}]);
    await page.click('#sfx-check');
    await page.waitForSelector('#sfx-run:enabled');
    await page.fill('#sfx-seconds','0.25');
    assert.ok(await page.isDisabled('#sfx-run'));
    await page.fill('#sfx-seconds','0.5');
    await page.fill('#sfx-seed','19');
    await page.fill('#sfx-prompt','fixture ice crack');
    await page.click('#sfx-run');
    await page.waitForSelector('#sfx-use:enabled');
    assert.deepEqual(requests.slice(1),[{action:'check',input:{provider:'stable'}},
      {action:'generate',input:{provider:'stable',prompt:'fixture ice crack',seed:19,seconds:.5}}]);
    assert.ok(wav.equals(await download('#sfx-save')));
    await page.click('#sfx-use');
    await page.waitForSelector('#mix-loop:visible');
    await page.waitForSelector('#mix-save:enabled');
    await page.click('#mix-apply');
    const json=(await download('#save')).toString();
    assert.doesNotMatch(json,/fixture ice crack|TsubuNova-SFX/);
    assert.equal(parseProject(json).layers[0].sfx.voice,'sample');
    assert.deepEqual(issues,[]);
    console.log('Chrome verified private sound generation, original WAV download and linking with synthetic audio.');
  } finally {
    await page.close();
    app.close();
  }
}
