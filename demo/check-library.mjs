import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {presets} from '../web/presets.mjs';
import {serializeProject} from '../web/project.mjs';

export async function storedEntries(page) {
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('tsubunova.library');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction(['items','meta']);
      const entries=tx.objectStore('items').getAll(),info=tx.objectStore('meta').get('shelf');
      tx.onabort=()=>{db.close();reject(tx.error);};
      tx.oncomplete=()=>{
        db.close();
        const byId=new Map(entries.result.map(e=>[e.id,e]));
        resolve(info.result.ids.map(id=>byId.get(id)));
      };
    };
  }));
}

export async function checkLibrary(page) {
  const tile='[data-part="solar-trails"]';
  const find=async()=>page.locator('.part-card:visible').count();
  const state=async()=>JSON.stringify(await storedEntries(page));
  await page.click('#parts');
  await page.hover(tile+' .part-tile');
  for(let i=0;i<12&&!await page.locator('.part-motion').count();i++) await page.clock.runFor(96);
  assert.equal(await page.locator(tile+' .part-motion').count(),1);
  const pixels=()=>page.locator('.part-motion').evaluate(c=>c.toDataURL());
  const before=await pixels();
  await page.clock.runFor(180);
  assert.notEqual(await pixels(),before);
  assert.equal(await page.textContent('#parts-number'),'0');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.clock.runFor(32);
  await page.hover('[data-part="silk-bloom"] .part-tile');
  await page.clock.runFor(240);
  assert.equal(await page.locator('.part-motion').count(),0);
  await page.click(tile+' .part-play');
  await page.clock.runFor(64);
  assert.equal(await page.locator('.part-motion').count(),1);
  await page.click(tile+' .part-play');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.click(tile+' .part-favorite');
  await page.waitForSelector(tile+' .part-favorite[aria-pressed=true]');
  await page.click('#parts-organize');
  await page.click(tile+' .part-organize');
  await page.fill('#library-name-folder','Spell & <dust>');
  await page.fill('#library-name-tags','Burst, 炎の試作、burst');
  await page.click('#library-save');
  await page.waitForSelector('#library-edit',{state:'hidden'});
  assert.equal(await page.locator('#library-tag option').count(),3);
  await page.selectOption('#library-folder','spell & <dust>');
  await page.selectOption('#library-tag','炎の試作');
  assert.equal(await find(),1);
  await page.click('#parts-cancel');
  await page.click('#parts');
  // A distinct user tag keeps this query independent of translated catalog names.
  await page.fill('#part-search','炎の試作 solar');
  assert.ok(await page.isVisible(tile));
  assert.equal(await find(),1);
  await page.click('#parts-saved');
  assert.equal(await find(),1);
  await page.click('#reuse-mine');
  const old=await state();
  const file=(p,i)=>({name:i+'.json',mimeType:'application/json',buffer:Buffer.from(serializeProject(p))});
  const inputs=[0,1].map(i=>file({...presets[0],name:'Trial part',seed:710+i},i));
  await page.setInputFiles('#reuse-file',[...inputs,{name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')}]);
  await page.waitForSelector('#reuse-status.error');
  assert.equal(await state(),old);
  await page.setInputFiles('#reuse-file',[...inputs,inputs[0]]);
  await page.waitForSelector('#reuse-status:not(.error):visible');
  assert.equal(JSON.parse(await state()).length,(JSON.parse(old)??[]).length+2);
  await page.fill('#part-search','Trial part');
  assert.equal(await find(),2);
  await page.locator('.my-part:visible .part-favorite').first().click();
  await page.waitForSelector('.my-part .part-favorite[aria-pressed=true]');
  await page.click('#parts-saved');
  assert.equal(await find(),1);
  await page.click('#parts-cancel');
  await page.click('#parts');await page.click('#parts-saved');
  assert.equal(await find(),2);
  await page.click('#parts-cancel');
  console.log('Chrome verified one moving thumbnail, reduced motion, mixed favorites, folders, tags and atomic multi-import.');
}

// Exercise migration via the shipped bundle. Use a separate origin storage
// partition so a test can never change the main example or a real library.
export async function checkMigration(browser,origin) {
  const context=await browser.newContext({viewport:{width:1366,height:780}});
  const errors=[];
  await context.route('**/*',route=>{
    const r=route.request(),u=new URL(r.url());
    if(u.origin===origin&&r.method()==='GET'&&!u.pathname.startsWith('/api/')) return route.continue();
    errors.push([r.method(),u.pathname]);return route.abort();
  });
  const start=async()=>{
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
    await page.goto(origin+'/#shader');
    await page.waitForSelector('#cards .card');
    return page;
  };
  try {
    const page=await start();
    const rows=Array.from({length:24},(_,i)=>({
      id:'mine-'+String(i+1).padStart(36,'0'),project:{...presets[0],seed:107+i,name:'Saved '+i},
      credit:{title:'Pack',author:'Artist',license:'MIT',credits:'Original pack'}
    }));
    await page.evaluate(entries=>{
      localStorage.setItem('tsubunova.myParts.v1',JSON.stringify(entries));
      localStorage.setItem('tsubunova.favoriteParts',JSON.stringify([entries[0].id]));
      localStorage.setItem('tsubunova.partLabels.v1',JSON.stringify([[entries[0].id,{folder:'Old',tags:['Flame']}]]));
    },rows);
    await page.click('#parts');await page.click('#reuse-mine');
    await page.fill('#part-search','Flame');
    assert.equal(await page.locator('.my-part').count(),1);
    assert.equal(await page.getAttribute('.my-part .part-favorite','aria-pressed'),'true');
    assert.deepEqual(await storedEntries(page),rows);
    const other=await start();
    await other.click('#parts');await other.click('#reuse-mine');
    const file={name:'extra.json',mimeType:'application/json',buffer:Buffer.from(serializeProject(presets[1]))};
    await page.setInputFiles('#reuse-file',file);
    await page.waitForSelector('#mine-next:enabled');
    await page.click('#mine-next');
    assert.equal(await page.locator('.my-part').count(),1);
    assert.equal(await page.textContent('.my-part .part-title'),'Saved 23');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsubunova.myParts.v1')).length),24);
    await other.locator('.my-part .part-favorite').first().click();
    await other.waitForSelector('#reuse-status.error');
    assert.equal((await storedEntries(other)).length,25);
    await page.click('#pack-create');await page.check('#pack-all');
    assert.equal(await page.locator('#pack-items input:checked').count(),24);
    assert.ok(await page.locator('#pack-items input').last().isDisabled());
    await page.click('#pack-close');
    await page.click('#parts-organize');
    const [copy]=await Promise.all([page.waitForEvent('download'),page.click('#library-backup')]);
    const buffer=readFileSync(await copy.path());
    const parsed=JSON.parse(buffer.toString());
    assert.equal(parsed.personal.length,25);
    assert.equal(parsed.personal[1].credit.author,'Artist');
    assert.ok(!buffer.toString().includes(rows[0].id));
    const input={name:copy.suggestedFilename(),mimeType:'application/json',buffer};
    await other.click('#parts-cancel');await other.click('#parts');
    await other.click('#parts-organize');
    await other.setInputFiles('#library-file',{...input,buffer:Buffer.from('{}')});
    await other.waitForSelector('#reuse-status.error');
    let preview;
    other.once('dialog',dialog=>{preview=dialog.message();return dialog.accept();});
    await other.setInputFiles('#library-file',input);
    await other.waitForSelector('#reuse-status:not(.error):visible');
    assert.match(preview,/25/);
    assert.equal((await storedEntries(other)).length,25);
    await other.selectOption('#library-usage','used');
    assert.equal(await other.locator('.my-part').count(),0);
    await other.selectOption('#library-usage','unused');
    assert.equal(await other.locator('.my-part').count(),24);
    await other.selectOption('#mine-sort','name');
    await other.fill('#part-search','Flame');
    await other.click('.my-part .part-tile');
    await other.click('#parts-mode [value="new"]');
    await other.click('#parts-apply');
    await other.click('#parts');await other.click('#reuse-mine');
    await other.click('#parts-organize');
    await other.selectOption('#library-usage','used');
    assert.equal(await other.locator('.my-part').count(),1);
    assert.equal(await other.textContent('.my-part .part-title'),'Saved 0');
    assert.deepEqual(errors,[]);
    console.log('Chrome verified local migration, stale-tab protection, paging and the 24-part pack limit.');
  } finally {await context.close();}
}
