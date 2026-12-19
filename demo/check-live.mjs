import assert from 'node:assert/strict';

export async function checkLive(page,json) {
  // Only the browser-internal temporary file is writable. No system picker,
  // user directory, previously granted handle or external service is involved.
  await page.evaluate(async text=>{
    const {liveFrame,liveName,liveKey,receiptName,receiptBytes}=await import('./live.mjs');
    const project=JSON.parse(text);
    const root=await navigator.storage.getDirectory();
    const file=await root.getFileHandle(liveName,{create:true});
    const stream=await file.createWritable();
    await stream.write(liveFrame(project,await liveKey(project),{active:false}));
    await stream.close();
    window.readLink=async()=>{
      const b=new DataView(await (await file.getFile()).arrayBuffer());
      return [b.getUint32(20,true),b.getFloat32(28,true)];
    };
    const id=await liveKey(project);
    const ack=await root.getFileHandle(receiptName,{create:true});
    window.sendReceipt=async(active=true)=>{
      const bytes=active?new Uint8Array(await (await file.getFile()).arrayBuffer()):null;
      const reply=receiptBytes(id,bytes);
      if(!reply) return false;
      const out=await ack.createWritable();await out.write(reply);await out.close();return true;
    };
    await window.sendReceipt(false);
    window.permissions=0;
    window.showOpenFilePicker=async({types})=>types[0].description===receiptName?
      [{kind:'file',name:receiptName,getFile:()=>ack.getFile()}]:[{
      kind:'file',name:liveName,getFile:()=>file.getFile(),
      requestPermission:async({mode})=>{window.permissions++;return mode==='readwrite'?'granted':'denied';},
      createWritable:opts=>file.createWritable(opts)
    }];
  },json);
  await page.click('#export');
  await page.click('.target[value=live]');
  await page.click('#live-choose');
  await page.waitForSelector('#live-start:enabled');
  assert.equal(await page.evaluate(()=>window.permissions),0);
  assert.deepEqual(await page.evaluate(()=>window.readLink()),[0,-1]);
  await page.click('#live-start');
  await page.waitForSelector('#live-badge:visible');
  await page.waitForSelector('#live-badge:is([data-state=sent],[data-state=held])');
  assert.equal((await page.evaluate(()=>window.readLink()))[0],1);
  assert.equal(await page.evaluate(()=>window.permissions),1);
  await page.evaluate(()=>{
    const slider=document.getElementById('scrub');
    slider.value='.375';slider.dispatchEvent(new Event('input'));
  });
  await page.clock.runFor(170);
  await page.waitForSelector('#live-badge[data-state=held][title*="0.375"]');
  assert.deepEqual(await page.evaluate(()=>window.readLink()),[1,.375]);
  await page.fill('#name','Other layout');
  await page.press('#name','Enter');
  await page.clock.runFor(180);
  await page.waitForSelector('#live-badge[data-state=different]');
  assert.deepEqual(await page.evaluate(()=>window.readLink()),[0,.375]);
  await page.click('#undo');
  await page.clock.runFor(180);
  await page.waitForSelector('#live-badge[data-state=held]');
  assert.deepEqual(await page.evaluate(()=>window.readLink()),[1,.375]);
  assert.equal(await page.evaluate(()=>window.permissions),1);
  await page.click('#live-badge');
  await page.click('#live-confirm');
  await page.waitForSelector('#live-badge[data-receipt=waiting]');
  await page.clock.runFor(240);
  await page.waitForFunction(()=>window.sendReceipt(),null,{polling:50});
  await page.clock.runFor(750);
  await page.waitForSelector('#live-badge[data-receipt=received]');
  assert.equal(await page.evaluate(()=>window.permissions),1);
  await page.click('#live-stop');
  await page.waitForSelector('#live-badge',{state:'hidden'});
  assert.deepEqual(await page.evaluate(()=>window.readLink()),[0,.375]);
  await page.click('#close');
  console.log('Chrome verified local Live Link updates, held frames and disconnect.');
}
