import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recipes} from '../web/recipes.mjs';

export async function checkTimeline(browser,origin) {
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  page.on('response',r=>{if(!r.ok()&&r.status()!==304) issues.push([r.status(),r.url()]);});
  await page.context().route('**/*',route=>{
    const r=route.request(),url=new URL(r.url());
    if(url.origin===origin&&r.method()==='GET'&&!url.pathname.startsWith('/api/')) return route.continue();
    issues.push([r.method(),url.pathname]);return route.abort();
  });
  try {
    await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.goto(origin+'/#shader');
    await page.waitForSelector('#cards .card');
    await checkMode(page);
    await checkKeys(page);
    await checkTracks(page);
    assert.deepEqual(issues,[]);
    console.log('Chrome verified multi-key editing, Bézier easing, zoom, markers, review bounds and a silent waveform.');
  } finally {await page.close();}
}

async function checkKeys(page) {
  await page.locator('.param-tabs button').nth(1).click();
  await page.selectOption('#curve-channel','glow');
  await page.selectOption('#curve-preset','pulse');
  const nav=page.locator('#curve-nav button');
  assert.equal(await nav.count(),5);
  await nav.nth(1).click();
  await nav.nth(2).click({modifiers:['Shift']});
  assert.equal(await page.locator('#curve-nav [aria-pressed=true]').count(),2);
  await page.fill('#key-at','50');await page.locator('#key-at').press('Enter');await page.locator('#key-at').blur();
  assert.equal(await page.inputValue('#key-at'),'50');
  await page.selectOption('#key-ease','bezier');await page.waitForSelector('#curve-bezier canvas');
  const handles=page.locator('#curve-bezier input');
  assert.equal(await handles.count(),4);
  await handles.nth(2).fill('63');await handles.nth(2).blur();
  assert.equal(await handles.nth(2).inputValue(),'63');
  await nav.nth(1).click();await nav.nth(2).click({modifiers:['Shift']});
  assert.ok(await nav.nth(2).evaluate(el=>el===document.activeElement));
  await page.keyboard.press('Control+c');
  await page.selectOption('#curve-channel','scale');if(await nav.count())await page.click('#curve-clear');
  await page.locator('#scrub').evaluate(el=>{el.value=.2;el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.selectOption('#key-snap','30');
  await page.click('#key-paste');assert.equal(await nav.count(),2);
  assert.equal(await page.inputValue('#key-ease'),'bezier');
  await page.click('#key-paste');assert.equal(await nav.count(),2);

  await page.click('#key-drop');assert.equal(await nav.count(),0);
  for(const [c,preset] of [['glow','attack'],['color','cool']]) {
    await page.selectOption('#curve-channel',c);await page.selectOption('#curve-preset',preset);
    assert.equal(await nav.count(),4);
    assert.equal(await page.inputValue('#key-ease'),'bezier');
  }
}

async function checkTracks(page) {
  const soundRequests=[];page.on('request',r=>{if(/audio-worker|audio\.js|foley\.wav/.test(r.url())) soundRequests.push(r.url())});

  await page.click('#tracks');
  const seekTo=async t=>page.locator('#scrub').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input',{bubbles:true}))},t);
  // Each new frame is scheduled after the asynchronous shader pass completes.
  // Allow the renderer to catch up between ticks even on software-only runners.
  const expectPosition=async t=>{
    for(let i=0;i<50&&await page.inputValue('#scrub')!==t;i++) {
      await page.clock.runFor(64);
      await page.waitForTimeout(30);
    }
    assert.equal(await page.inputValue('#scrub'),t);
  };
  await seekTo(1.1);
  await page.fill('#marker-name','Impact <b>test</b>');await page.click('#marker-add');
  assert.equal(await page.locator('.strip-mark').count(),1);assert.equal(await page.locator('.strip-mark b').count(),0);
  await page.click('#marker-events');
  await page.fill('#cue-id','dash_hit');
  await page.fill('#cue-end','1.12');await page.click('#cue-save');
  assert.match(await page.locator('.event-editor [role=status]').textContent(),/0\.05/);
  await page.fill('#cue-end','1.3');await page.click('#cue-test');
  await page.waitForSelector('#dialog',{state:'hidden'});
  await expectPosition('1.3');
  assert.equal(await page.getAttribute('#play','aria-label'),'Play');
  assert.equal(await page.locator('.strip-mark.game-cue').count(),1);
  assert.equal(await page.locator('#marker-pick b').count(),0);
  await page.click('#marker-events');
  assert.equal(await page.inputValue('#cue-id'),'dash_hit');
  await page.click('#cue-clear');
  assert.ok(await page.isDisabled('#range-reset'));
  assert.equal(await page.locator('.strip-mark.game-cue').count(),0);
  await seekTo(1.1);
  await page.selectOption('#track-zoom','4');
  await page.clock.runFor(48);
  assert.ok(await page.locator('#track-scroll').evaluate(el=>el.scrollLeft>0));
  const dims=await page.evaluate(()=>['#time-strip','.track-lane','.track-head'].map(s=>{const e=document.querySelector(s);return [e.getBoundingClientRect().x,e.clientWidth]}));
  assert.deepEqual(dims[0],dims[1]);
  await page.click('#range-in');await seekTo(1.8);await page.click('#range-out');await page.click('#play');
  await page.clock.fastForward(100);await page.clock.runFor(160);await page.click('#play');
  const t=Number(await page.inputValue('#scrub'));
  assert.ok(t>=1.1&&t<=1.8,'time='+t);
  await page.click('#range-reset');assert.equal(await page.isVisible('#track-selection'),false);
  await seekTo(2.3);await page.locator('.strip-mark').click();await expectPosition('1.1');
  assert.equal(soundRequests.length,0);
  await page.click('#wave-show');await page.clock.runFor(192);await page.waitForSelector('#strip-wave',{timeout:25000});
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'false');
  assert.ok(soundRequests.length>=1);assert.equal(await page.locator('#strip-wave').evaluate(c=>c.width),2400);
  await page.click('#marker-drop');assert.equal(await page.locator('.strip-mark').count(),0);
  await page.keyboard.press('Control+z');assert.equal(await page.locator('.strip-mark').count(),1);
}

async function checkMode(page) {
  const exportProject=async()=>{
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
    return readFileSync(await download.path()).toString();
  };
  const before=await exportProject();
  assert.equal(await page.getAttribute('#mode-full','aria-pressed'),'true');
  await page.click('#mode-simple');
  assert.ok(await page.isHidden('.ai'));
  assert.equal(await page.locator('.param-tabs').count(),0);
  assert.equal(await page.locator('#inspector input[type=color]').count(),2);
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.isVisible('#start-combination span'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390));
  await page.setViewportSize({width:1366,height:768});
  await page.click('#start-combination');
  await page.waitForSelector('#parts-mode [value="new"][aria-pressed=true]');
  assert.equal(await page.inputValue('#parts-filters'),'recipes');
  assert.equal(await page.locator('.part-card:visible').count(),recipes.length);
  await page.click('[data-part="moon-garden"] .part-tile');
  assert.equal(await page.locator('.part-row').count(),3);
  await page.click('#parts-cancel');
  assert.equal(await exportProject(),before);
  await page.click('#more-controls');
  assert.equal(await page.locator('.param-tabs').count(),1);
  assert.equal(await exportProject(),before);
  await page.click('#mode-simple');await page.reload();await page.waitForSelector('#cards .card');
  assert.equal(await page.getAttribute('#mode-simple','aria-pressed'),'true');
  await page.click('#mode-full');await page.waitForSelector('.param-tabs');
  await page.click('#add-volume');
  const gas=page.getByRole('slider',{name:'Gas particles slider'});
  assert.equal(await gas.getAttribute('max'),'2048');
  await page.click('#mode-simple');
  assert.equal(await gas.getAttribute('max'),'2048');
  await page.click('#mode-full');
  await page.reload();await page.waitForSelector('#cards .card');
  console.log('Chrome verified Simple, the combination shortcut, cancellation and a lossless return to Full.');
}
