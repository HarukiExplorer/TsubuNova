// Exercise the actual public bundle in an isolated Chrome profile on CI.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname} from 'node:path';
import {chromium} from 'playwright-core';
import {demoFiles} from '../scripts/build-demo.mjs';
import {checkRelease} from '../scripts/check-release.mjs';
import {parseCard} from '../web/card.mjs';
import {parseProject} from '../web/project.mjs';

const files=await demoFiles(checkRelease().files);
const headers=Object.fromEntries(files.get('_headers').toString().trim().split('\n').slice(1)
  .map(line=>[line.slice(0,line.indexOf(':')).trim(),line.slice(line.indexOf(':')+1).trim()]));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.wasm':'application/wasm',
  '.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.wav':'audio/wav','.json':'application/json'};
const site=createServer((req,res)=>{
  const path=req.url==='/'?'index.html':req.url.slice(1);
  if(!files.has(path)||path==='_headers') return res.writeHead(404).end();
  res.writeHead(200,{...headers,'Content-Type':types[extname(path)]??'text/plain'});
  res.end(files.get(path));
});
site.listen(0,'127.0.0.1');
await once(site,'listening');
const origin='http://127.0.0.1:'+site.address().port;
let browser;
try {
  browser=await chromium.launch({channel:'chrome'});
  const page=await browser.newPage({viewport:{width:1080,height:720}});
  const issues=[],audioRequests=[];
  page.on('response',res=>{const file=new URL(res.url()).pathname;if(['/audio.js','/foley.wav'].includes(file)) audioRequests.push(file);});
  page.on('pageerror',e=>{console.error(e.message);issues.push(e.message);});
  page.on('console',m=>{if(m.type()==='error') {console.error(m.text());issues.push(m.text());}});
  page.on('response',r=>{if(!r.ok()&&r.status()!==304) issues.push([r.status(),r.url()]);});
  await page.context().route('**/*',route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin===origin&&request.method()==='GET'&&!url.pathname.startsWith('/api/')) return route.continue();
    issues.push([request.method(),url.pathname]);return route.abort();
  });
  // Advance real editor frames deterministically on runners without a GPU.
  // Continuous software rendering can otherwise starve pointer events.
  await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.goto(origin+'/#weave');
  await page.waitForSelector('#cards .card');
  await page.clock.runFor(32);
  const time=await page.inputValue('#scrub');
  await page.clock.runFor(32);
  assert.ok(Number(await page.inputValue('#scrub'))>Number(time));
  assert.equal(await page.inputValue('#name'),'Aurora Weave');
  assert.equal(await page.locator('#provider,#quality,#mcp,#iterations,#reference').count(),0);
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  assert.deepEqual(audioRequests,[]);
  await page.click('#sound');
  await page.waitForSelector('#sound[aria-busy="false"][aria-pressed="true"]',{timeout:15000});
  await page.clock.runFor(48);
  assert.deepEqual(audioRequests,['/audio.js','/foley.wav']);
  await page.click('#sound');
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  await page.click('#play');
  assert.equal(await page.getAttribute('#play','aria-label'),'Play');
  assert.equal(await page.getAttribute('#orbit-view','aria-pressed'),'true');
  await page.click('#view');
  assert.equal(await page.getAttribute('#orbit-view','aria-pressed'),'false');
  const paused=await page.inputValue('#scrub');
  await page.clock.runFor(32);
  assert.equal(await page.inputValue('#scrub'),paused);
  await page.selectOption('#angle','right');
  await page.selectOption('#sample','shader');
  await page.waitForFunction(()=>document.querySelector('#name').value==='Astral Bloom');
  await page.clock.runFor(32);
  await page.click('#play');
  assert.equal(await page.getAttribute('#play','aria-label'),'Play');
  await page.clock.resume();
  await page.click('#parts');
  await page.waitForSelector('.part-tile');
  assert.equal(await page.locator('.part-tile').count(),312);
  await page.selectOption('#parts-filters','recipes');
  await page.fill('#part-search','silk-bloom');
  await page.click('[data-part="moon-garden"] .part-tile');
  assert.equal(await page.locator('.part-row').count(),3);
  assert.ok(await page.isEnabled('#parts-apply'));
  await page.click('#parts-cancel');
  await page.click('#parts');
  await page.click('#parts-mode [value="new"]');
  await page.selectOption('#parts-filters','ocean');
  assert.equal(await page.locator('.part-tile:visible').count(),15);
  await page.selectOption('#parts-filters','recipes');
  await page.fill('#part-search','クラゲの傘 plankton');
  assert.equal(await page.locator('.part-tile:visible').count(),1);
  await page.click('[data-part="lantern-jelly"] .part-tile');
  assert.deepEqual(await page.locator('.part-label').allTextContents(),['Jelly Bell','Silk Tentacles','Blue Plankton']);
  assert.ok(await page.isEnabled('#parts-apply'));
  await page.click('#parts-cancel');
  assert.equal(await page.inputValue('#name'),'Astral Bloom');
  await page.click('.ai summary');
  await page.fill('#prompt','More sparks ✦');
  for(const lang of ['ja','ko','zh-CN','en']) {
    await page.selectOption('#language',lang);
    assert.equal(await page.getAttribute('html','lang'),lang);
    assert.equal(await page.inputValue('#prompt'),'More sparks ✦');
  }
  await page.click('#generate');
  await page.waitForSelector('#answer');
  await page.click('#close');
  const download=async selector=>{
    const [item]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
    return readFileSync(await item.path());
  };
  const project=parseProject((await download('#save')).toString());
  assert.equal(project.name,'Astral Bloom');
  await page.click('#export');
  await page.click('.target[value=card]');
  const png=await download('#card-download');
  assert.deepEqual(parseCard(png).project,project);
  await page.selectOption('#sample','garden');
  await page.waitForFunction(()=>document.querySelector('#name').value==='Moon Garden');
  await page.setInputFiles('#file',{name:'saved.tsubunova.png',mimeType:'image/png',buffer:png});
  await page.waitForFunction(()=>document.querySelector('#name').value==='Astral Bloom');
  // Save a complete edited part, preview its replacement, then undo in one step.
  await page.click('#parts');
  await page.click('#parts-mode [value="new"]');
  await page.click('[data-part="lantern-jelly"] .part-tile');
  await page.click('#reuse-stack');
  await page.click('#reuse-confirm');
  const combined=parseProject((await download('.my-part .save-part')).toString());
  assert.equal(combined.layers.length,5);
  await page.click('#parts-apply');
  const jelly=parseProject((await download('#save')).toString());
  assert.equal(jelly.layers.length,5);
  await page.click('#parts');
  await page.click('#reuse-save');
  await page.fill('#reuse-name','Bell & <light>');
  await page.click('#reuse-confirm');
  const exported=parseProject((await download('.my-part .save-part[aria-label*="Bell & <light>"]')).toString());
  assert.equal(exported.name,'Bell & <light>');
  assert.deepEqual(exported.layers,jelly.layers.filter(l=>l.group==='Jelly Bell'));
  await page.click('#parts-cancel');
  await page.click('#parts');
  await page.click('#reuse-mine');
  await page.click('#parts-mode [value="replace"]');
  await page.click('.my-part .part-tile');
  await page.locator('#parts-controls [aria-label="Hue"]').press('ArrowRight');
  await page.click('#parts-apply');
  const swapped=parseProject((await download('#save')).toString());
  assert.equal(swapped.layers[0].group,exported.name);
  assert.deepEqual(swapped.layers.slice(1),jelly.layers.slice(1));
  await page.click('#undo');
  assert.deepEqual(parseProject((await download('#save')).toString()),jelly);
  // Compare the same project without saving or modifying the editor until Apply.
  await page.click('#variations');
  await page.waitForSelector('.var-card');
  assert.equal(await page.locator('.var-card').count(),9);
  await page.click('#var-hold summary');
  await page.locator('#var-groups input').first().check();
  await page.fill('#var-seed','-1');
  assert.ok(await page.isDisabled('#var-apply'));
  await page.fill('#var-seed','246');
  await page.click('.var-card:nth-child(4)');
  await page.click('#var-original');
  assert.ok(await page.isDisabled('#var-apply'));
  await page.click('#var-original');
  await page.click('#var-derive');
  await page.click('#var-apply');
  const variant=parseProject((await download('#save')).toString());
  assert.deepEqual(variant.layers[0],jelly.layers[0]);
  assert.notDeepEqual(variant,jelly);
  await page.click('#undo');
  assert.deepEqual(parseProject((await download('#save')).toString()),jelly);
  // Opening a model adds an editable layer only after preview and confirmation.
  const meshFile={name:'example.obj',mimeType:'text/plain',
    buffer:Buffer.from('v 0 0 1\nv 0 -1 0\nv 1 0 0\nv -1 1 0\nf 1 2 3\nf 1 3 4\nf 1 4 2\nf 2 4 3')};
  await page.setInputFiles('#file',meshFile);
  await page.waitForSelector('#model-view');
  await page.check('#model-y');
  for(const style of ['lava','prism','alloy']) {
    await page.click('#model-styles button[value='+style+']');
    assert.ok(await page.isEnabled('#model-apply'));
  }
  await page.click('#model-apply');
  const imported=parseProject((await download('#save')).toString());
  assert.equal(imported.layers.length,jelly.layers.length+1);
  assert.ok(imported.layers.at(-1).mesh);
  assert.ok(imported.layers.at(-1).shader);
  await page.click('#undo');
  assert.deepEqual(parseProject((await download('#save')).toString()),jelly);
  // Opening an ordinary PNG adds light, while the card test above restores a project.
  const art={name:'ring.svg',mimeType:'image/svg+xml'};
  await page.selectOption('#language','en');
  await page.setInputFiles('#file',{...art,buffer:Buffer.from('<svg width="32" height="32"><image href="https://invalid.example/x"/></svg>')});
  await page.getByText(/simple SVG with plain/).first().waitFor();
  assert.equal(await page.isVisible('#model-panel'),false);
  await page.setInputFiles('#file',{...art,buffer:Buffer.from(
    '<svg viewBox="0 0 100 100"><g stroke="#fff"><circle cx="50" cy="50" r="38" fill="none" stroke-width="8"/><path d="M30 40 L65 40 L50 63Z" fill="#ffa340"/></g></svg>')});
  await page.waitForSelector('#texture-surface');
  await page.selectOption('#texture-surface','petals');
  await page.check('#model-y');
  await page.click('#model-styles button[value=scan]');
  await page.click('#model-apply');
  const image=parseProject((await download('#save')).toString());
  assert.equal(image.layers.at(-1).surface,'petals');
  assert.ok(image.layers.at(-1).texture);
  await page.click('#undo');
  for(const format of ['png','webp']) {
    const data=await page.evaluate(format=>{
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='orange';ctx.fillRect(28,28,128,90);
      return canvas.toDataURL('image/'+format).split(',')[1];
    },format);
    await page.setInputFiles('#file',{name:'flare.'+format,mimeType:'image/'+format,buffer:Buffer.from(data,'base64')});
    await page.waitForSelector('#texture-surface');
    await page.click('#model-apply');
    assert.ok(parseProject((await download('#save')).toString()).layers.at(-1).texture);
    await page.click('#undo');
  }
  assert.deepEqual(parseProject((await download('#save')).toString()),jelly);
  await page.click('#cast');
  await page.waitForSelector('#cast-marks .hit');
  await page.click('#cast-options button[value=frost]');
  await page.click('#cast-marks .flight');
  const setOffset=async v=>{
    const input=page.locator('#cast-lateral input[type=number]');
    await input.fill(String(v));await input.press('Enter');
  };
  await setOffset(78);
  assert.ok(await page.isVisible('#cast-marks .miss'));
  await page.check('#cast-attach');
  assert.ok(await page.isDisabled('#cast-apply'));
  await setOffset(3);
  assert.ok(await page.isEnabled('#cast-apply'));
  await page.click('#cast-marks .hit');
  await page.clock.runFor(32);
  await page.click('#cast-apply');
  const cast=parseProject((await download('#save')).toString());
  assert.equal(cast.layers.length,5+jelly.layers.length);
  assert.ok(cast.layers[2].travel.x<0);
  assert.equal(cast.layers[5].trigger,2);
  await page.click('#undo');
  assert.deepEqual(parseProject((await download('#save')).toString()),jelly);
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('#cast');
  await page.waitForSelector('#cast-marks .hit');
  assert.ok(await page.locator('#dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await page.click('#cast-cancel');
  await page.click('#parts');
  await page.click('#reuse-adjust');
  assert.ok(await page.isEnabled('#parts-apply'));
  assert.ok(await page.locator('#dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await page.click('#parts-cancel');
  await page.click('#variations');
  await page.waitForSelector('.var-card');
  assert.ok(await page.locator('#dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await page.click('#var-cancel');
  assert.deepEqual(issues,[]);
  console.log('Chrome verified samples, camera controls, parts, variations, mesh and texture import, projectile hits and misses, chat handoff, languages and editable files.');
} finally {
  await browser?.close();
  site.close();
}
