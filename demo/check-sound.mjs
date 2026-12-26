// Exercise the downloaded editor separately from the static demo. Use
// synthetic audio and no user configuration, external provider or Python.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {checkUpdate,checkLinkedAudio} from './check-update.mjs';
import {checkQuality} from './check-quality.mjs';
import {checkStudio} from './check-studio.mjs';
import {checkLive} from './check-live.mjs';
import {server} from '../server.mjs';
import {parseProject} from '../web/project.mjs';
import {waveFile} from '../web/mix.mjs';

export async function checkSound(browser) {
  const requests=[],issues=[];
  const x=Float32Array.from({length:24000},(_,i)=>.1*Math.sin(i*.01));
  const wav=Buffer.from(waveFile({layout:'stereo',channels:[x,x]}));
  let source='none';
  const sounds=async(action,input)=>{
    requests.push({action,input});
    if(input.provider==='elevenlabs'&&action!=='generate') {
      if(action==='settings') source='session';
      if(action==='clear') source='none';
      return {body:{source,locked:false,canRemember:false}};
    }
    if(action==='status') return {body:{local:true}};
    if(action==='diagnose') return {body:{device:'cuda',gpu:'Example GPU',cuda:'12.6',free:1234,total:24576,
      python:'3.13',torch:'2.7.1',sdk:'0.1',cached:true}};
    if(action==='unload') return {body:{local:true}};
    if(action==='check') return {body:{ready:true}};
    if(action==='events') return {body:Buffer.concat(input.events.map(()=>wav)),type:'application/octet-stream'};
    if(input.count) return {body:Buffer.concat(Array(input.count).fill(wav)),type:'application/octet-stream'};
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
    await page.coverage.startJSCoverage();
    await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.goto(origin+'/');
    await page.waitForSelector('#cards .card');
    await page.clock.runFor(32);
    const download=async (selector,ending)=>{
      const [item]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
      if(ending) assert.ok(item.suggestedFilename().endsWith(ending),item.suggestedFilename());
      return readFileSync(await item.path());
    };
    await page.click('#mixer');
    await page.waitForSelector('#mix-save:enabled');
    await page.selectOption('#mix-layer','0');
    await page.click('#mix-generate');
    await page.waitForSelector('#sfx-run:enabled');
    assert.deepEqual(requests,[{action:'status',input:{}}]);
    const small='#sfx-models input[value="small-sfx"]',medium='#sfx-models input[value="medium"]';
    assert.ok(await page.isChecked(small));
    assert.ok(await page.isHidden('#sfx-steps'));
    await page.click('#sfx-guide');
    await page.selectOption('#sfx-platform','win-cuda');
    assert.match(await page.textContent('#sfx-install'),/whl\/cu126/);
    assert.match(await page.textContent('#sfx-cache'),/from_pretrained\('small-sfx'\)/);
    await page.check(medium);
    assert.equal(await page.getAttribute('#sfx-access','href'),'https://huggingface.co/stabilityai/stable-audio-3-medium');
    await page.selectOption('#sfx-platform','posix');
    assert.match(await page.textContent('#sfx-login'),/^\.venv\/bin\/hf auth login$/);
    assert.doesNotMatch(await page.textContent('#sfx-install'),/cu126/);
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{
      configurable:true,value:{writeText:async value=>{window.copied=value;}}
    }));
    await page.click('#sfx-cache + button');
    assert.match(await page.evaluate(()=>window.copied),/from_pretrained\('medium'\)/);
    await page.evaluate(()=>{delete navigator.clipboard;delete window.copied;});
    await page.check(small);
    assert.equal(await page.getAttribute('#sfx-access','href'),'https://huggingface.co/stabilityai/stable-audio-3-small-sfx');
    await page.click('#sfx-guide');
    assert.equal(requests.length,1);
    await page.click('#sfx-check');
    await page.waitForSelector('#sfx-run:enabled');
    assert.match(await page.textContent('#sfx-message'),/Small SFX/);
    await page.fill('#sfx-seconds','0.25');
    assert.ok(await page.isDisabled('#sfx-run'));
    await page.fill('#sfx-seconds','0.5');
    await page.fill('#sfx-seed','19');
    await page.fill('#sfx-prompt','fixture ice crack');
    await page.click('#sfx-run');
    await page.waitForSelector('#sfx-use:enabled');
    assert.deepEqual(requests.slice(1),[{action:'check',input:{provider:'stable',model:'small-sfx'}},
      {action:'generate',input:{provider:'stable',model:'small-sfx',prompt:'fixture ice crack',seed:19,seconds:.5}}]);
    assert.match(await page.textContent('#sfx-list button:first-child'),/Small SFX/);
    assert.ok(await page.isChecked('#sfx-balance'));
    await page.uncheck('#sfx-balance');
    assert.ok(wav.equals(await download('#sfx-save','-small-sfx.wav')));
    await page.check(medium);
    assert.equal(await page.textContent('#sfx-message'),'');
    await page.selectOption('#sfx-provider','elevenlabs');
    await page.waitForSelector('#sfx-key:enabled');
    assert.ok(await page.isHidden('#sfx-models'));
    assert.ok(await page.isHidden('#sfx-batch-row'));
    assert.ok(await page.isDisabled('#sfx-run'));
    assert.ok(await page.isHidden('#sfx-remember'));
    await page.fill('#sfx-key','fixture-audio-key');
    await page.click('#sfx-session');
    await page.waitForSelector('#sfx-run:enabled');
    assert.equal(await page.inputValue('#sfx-key'),'');
    assert.deepEqual(requests.slice(3),[{action:'status',input:{provider:'elevenlabs'}},
      {action:'settings',input:{provider:'elevenlabs',remember:false,key:'fixture-audio-key'}}]);
    await page.fill('#sfx-influence','0.6');
    await page.click('#sfx-run');
    await page.waitForSelector('#sfx-list button:nth-child(2)');
    await page.waitForSelector('#sfx-use:enabled');
    assert.deepEqual(requests.at(-1),{action:'generate',
      input:{provider:'elevenlabs',prompt:'fixture ice crack',seconds:.5,influence:.6}});
    await page.click('#sfx-list button:first-child');
    await page.waitForSelector('#sfx-use:enabled');
    await page.click('#sfx-reuse');
    assert.equal(await page.inputValue('#sfx-provider'),'stable');
    assert.ok(await page.isChecked(small));
    assert.equal(await page.inputValue('#sfx-seed'),'19');
    assert.equal(requests.length,6);
    await page.check(medium);
    await page.click('#sfx-check');
    await page.waitForSelector('#sfx-run:enabled');
    assert.deepEqual(requests.at(-1),{action:'check',input:{provider:'stable',model:'medium'}});
    assert.match(await page.textContent('#sfx-message'),/Medium/);
    await page.selectOption('#sfx-batch','2');
    await page.fill('#sfx-seconds','16');
    assert.ok(await page.isDisabled('#sfx-run'));
    await page.fill('#sfx-seconds','0.5');
    await page.fill('#sfx-seed','2147483647');
    await page.click('#sfx-run');
    await page.waitForSelector('#sfx-list button:nth-child(4)');
    assert.deepEqual(requests.at(-1).input,{provider:'stable',model:'medium',prompt:'fixture ice crack',seed:2147483647,seconds:.5,count:2});
    assert.equal(requests.length,8);
    await page.click('#sfx-diagnose');
    await page.waitForSelector('#sfx-report:visible');
    assert.match(await page.textContent('#sfx-report'),/Example GPU.*CUDA 12\.6.*1234.*24576.*Medium/s);
    assert.deepEqual(requests.at(-1),{action:'diagnose',input:{provider:'stable',model:'medium'}});
    await page.check('#sfx-warm');
    await page.click('#sfx-check');
    await page.waitForSelector('#sfx-memory:visible');
    assert.deepEqual(requests.at(-1),{action:'check',input:{provider:'stable',model:'medium',keep:true}});
    await page.click('#sfx-unload');
    await page.waitForSelector('#sfx-memory',{state:'hidden'});
    assert.deepEqual(requests.at(-1),{action:'unload',input:{provider:'stable'}});
    assert.ok(!(await page.isChecked('#sfx-warm')));
    assert.match(await page.textContent('#sfx-list button:nth-child(4)'),/Medium/);
    await page.check(small);
    await page.click('#sfx-list button:nth-child(4)');
    await page.waitForSelector('#sfx-use:enabled');
    await page.click('#sfx-reuse');
    assert.ok(await page.isChecked(medium));
    assert.equal(await page.inputValue('#sfx-seed'),'0');
    assert.ok(wav.equals(await download('#sfx-save','-medium.wav')));
    assert.ok(await page.isDisabled('#sfx-run'));
    await page.click('#sfx-back');
    await page.click('#mix-generate');
    await page.waitForSelector('#sfx-use:enabled');
    assert.ok(await page.isChecked(medium));
    await page.click('#sfx-use');
    await page.waitForSelector('#mix-loop:visible');
    await page.click('#clip-edit summary');
    await page.click('#trim-all');
    assert.equal(Number(await page.inputValue('#trim-end')),.5);
    await page.click('#clip-edit summary');
    await page.click('#tone-edit summary');
    assert.ok(await page.isEnabled('#tone-treble input[type=number]'));
    await page.click('#tone-edit summary');
    await page.waitForSelector('#mix-save:enabled');
    await page.click('#mix-apply');
    const json=(await download('#save')).toString();
    assert.doesNotMatch(json,/fixture ice crack|fixture-audio-key|TsubuNova-SFX/);
    const storage=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]));
    assert.doesNotMatch(storage,/fixture ice crack|fixture-audio-key/);
    assert.equal(parseProject(json).layers[0].sfx.voice,'sample');
    await checkLinkedAudio(page,download,parseProject(json));
    await checkLive(page,json);
    await checkQuality(page);
    await checkUpdate(page,download);
    await page.click('#variations');await page.waitForSelector('.var-card');
    await page.click('#var-levels');await page.click('#detail-measure');
    await page.waitForSelector('.var-card b');
    assert.equal(await page.locator('.var-card b').count(),5);
    await page.click('#var-cancel');
    // The storage test below intentionally reloads the page. Snapshot the
    // complete editor session before Chromium drops that document's ranges.
    const scripts=await page.coverage.stopJSCoverage();
    await checkStudio(page,requests);
    assert.deepEqual(issues,[]);
    console.log('Chrome verified private sound generation, original WAV download and linking with synthetic audio.');
    return {origin,scripts};
  } finally {
    await page.close();
    app.close();
  }
}
