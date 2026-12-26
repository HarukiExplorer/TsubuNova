import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// A paused clock jumps between frames, including across the end of a
// projectile. No polling for a particular frame on software-only runners.
export async function checkPlaytest(page,full=false) {
  const advance=n=>page.clock.fastForward(n);
  const phase=async (next,n=42)=>{
    await advance(n);
    assert.equal(await page.getAttribute('#playtest-panel','data-phase'),next);
  };
  const ready=()=>page.waitForSelector('#try-apply:enabled');
  const original=await page.inputValue('#name');
  await page.click('#playtest');
  await ready();
  await phase('idle');
  assert.equal(await page.getAttribute('#try-sound','aria-pressed'),'false');
  assert.equal(await page.locator('#try-samples [data-skill]').count(),10);
  assert.equal(await page.locator('#try-routes select').count(),6);
  await page.click('[data-skill="thunder-lance"]');
  await page.keyboard.down('Space');
  await phase('charge',1150);
  assert.equal(await page.textContent('#try-power'),'100%');
  await page.keyboard.up('Space');
  await phase('release');
  await phase('hit',460);
  assert.match(await page.textContent('#try-path output'),/2\.98 s/);
  await page.click('#try-guard');
  assert.match(await page.textContent('#try-path output'),/2\.48 s/);
  await page.selectOption('#try-route-guard','ground');
  assert.match(await page.textContent('#try-path output'),/2\.99 s/);
  await page.selectOption('#try-route-guard','guard');
  await page.click('#try-auto');
  await phase('guard',1690);
  await page.click('#take-tools summary');
  assert.match(await page.textContent('#take-info'),/1\.10 s/);
  const save=page.waitForEvent('download');
  await page.click('#take-save');
  const file=await save;
  assert.match(file.suggestedFilename(),/\.tsubunova\.replay\.json$/);
  const raw=await readFile(await file.path());
  const record=JSON.parse(raw);
  assert.equal(record.branch,'guard');
  assert.ok(Math.abs(record.hold-1.1)<1e-6);
  assert.ok(!('layers' in record));
  await page.click('#take-play');
  await phase('release',1160);
  await phase('guard',460);
  await page.click('#take-play');
  const t=Number(await page.inputValue('#take-time'));
  await page.click('#take-back');
  assert.ok(Number(await page.inputValue('#take-time'))<t);
  await page.click('#take-next');
  await page.fill('#try-volume','0.45');
  await page.click('#take-original');
  assert.equal(await page.getAttribute('#take-original','aria-pressed'),'true');
  await page.click('#take-original');
  await page.click('#try-right');
  await page.selectOption('#take-speed','.5');
  await page.click('#take-movie');
  assert.equal(await page.locator('#film-mode option').count(),2);
  assert.ok(Math.abs(Number(await page.inputValue('#film-end'))-4.96)<1e-6);
  await page.click('#film-cancel');
  await page.waitForSelector('#film-cancel',{state:'detached'});
  await page.selectOption('#take-speed','1');
  await page.setInputFiles('#take-file',{name:'test.json',mimeType:'application/json',buffer:raw});
  await page.waitForFunction(()=>document.getElementById('take-time').value==='0',null,{polling:50});
  await page.click('#take-tools summary');
  await advance(40);
  await page.click('#try-ground');
  const area=await page.locator('#try-guides').boundingBox();
  const {x,y,width,height}=area;
  await page.mouse.move(x+width*.63,y+height*.55);
  await page.mouse.down();
  await page.mouse.move(x+width*.83,y+height*.41);
  await phase('charge',550);
  await page.mouse.up();
  await phase('ground',500);
  await page.keyboard.down('Space');
  await phase('charge');
  await page.keyboard.up('Space');
  await phase('release');
  await page.keyboard.press('Escape');
  await phase('cancel');
  await phase('idle',1100);
  if(full) {
    for(const sample of await page.locator('#try-samples button').all()) {
      await sample.click();
      await advance(70);
      assert.equal(await sample.getAttribute('aria-pressed'),'true');
      assert.equal(await page.textContent('#try-error'),'');
    }
    // Only the aiming surface consumes touch scrolling. Leave the
    // horizontal sample list available to a swipe in narrow layouts.
    assert.deepEqual(await page.evaluate(()=>['#try-guides','#try-samples'].map(selector=>
      document.querySelector(selector).dispatchEvent(new Event('touchstart',{bubbles:true,cancelable:true})))),[false,true]);
    await page.click('#try-right');
    await page.click('#try-orbit');
    await page.mouse.move(x+width*.62,y+height*.61);
    await page.mouse.down();
    await page.mouse.move(x+width*.72,y+height*.51);
    await page.mouse.up();
    await phase('idle');
    await page.click('#try-reset');
    await page.click('#try-orbit');
    await page.click('#try-sound');
    await page.waitForSelector('#try-sound[aria-pressed=true][aria-busy=false]');
    await phase('charge');
  }
  await page.click('#close');
  await advance(80);
  assert.equal(await page.inputValue('#name'),original);
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  await page.click('#playtest');
  await ready();
  await page.click('[data-skill="tide-bell"]');
  await page.selectOption('#try-route-guard','ground');
  await page.fill('#try-seconds','0.75');
  await page.click('[data-skill="lotus-bloom"]');
  await page.click('[data-skill="tide-bell"]');
  assert.equal(await page.inputValue('#try-seconds'),'0.75');
  await page.click('#try-apply');
  await advance(80);
  assert.notEqual(await page.inputValue('#name'),original);
  if(!full) {
    await page.click('#export');
    assert.match(await page.textContent('#handoff-note'),/5\.0\.0/);
    await page.click('#close');
  }
  await page.click('#playtest');
  await ready();
  assert.equal(await page.getAttribute('#try-current','aria-pressed'),'true');
  assert.equal(await page.inputValue('#try-route-guard'),'ground');
  await page.click('#close');
  if(full) {
    const tracks=await page.getAttribute('#tracks','aria-expanded')==='true';
    if(!tracks) await page.click('#tracks');
    await advance(80);
    await page.click('#marker-events');
    await page.selectOption('#cue-marker','4');
    await page.fill('#cue-id','splash');
    await page.click('#cue-save');
    await page.click('#playtest');
    await ready();
    for(const key of ['guard','ground']) assert.equal(await page.inputValue('#try-route-'+key),'splash');
    await page.click('#close');
    await page.click('#marker-events');
    await page.click('#cue-detach');
    await page.click('#marker-events');
    assert.equal(await page.locator('#cue-detach').count(),0);
    assert.equal(await page.locator('#cue-marker option').count(),7);
    await page.click('#close');
    await page.click('#undo');
    await page.click('#undo');
    if(!tracks) await page.click('#tracks');
  }
  await page.click('#undo');
  assert.equal(await page.inputValue('#name'),original);
  console.log('Chrome verified skill branches, manual and automatic shots, cancellation, bindings and undo.');
}
