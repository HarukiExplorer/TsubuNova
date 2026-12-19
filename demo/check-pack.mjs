import assert from 'node:assert/strict';
import {storedEntries} from './check-library.mjs';
import {presets} from '../web/presets.mjs';
import {waveFile} from '../web/mix.mjs';
import {clipRack} from '../web/recording.mjs';
import {makePartPack,readPartPack} from '../web/part-pack.mjs';

// A synthetic take known only to the test. Exercise the real audio worker
// and download path without relying on any user files or provider keys.
export async function checkPartPack(page,download) {
  const samples=Float32Array.from({length:4800},(_,i)=>.21*Math.sin(i*.023));
  const bytes=waveFile({layout:'stereo',channels:[samples,samples]});
  const rack=clipRack(),{id}=await rack.link(bytes);
  const project=structuredClone(presets[0]);
  project.name='Pack trial';
  project.layers[0].sfx={voice:'sample',sample:id,trim:{start:.01,end:.04}};
  const info={title:'Pack <sample>',author:'Maker & Co.',license:'Trial use',credits:'Test recording'};
  const blob=await makePartPack([{project},{project:presets[1]}],info,{includeAudio:true,getOriginal:key=>rack.original(key)});
  const file={name:'trial.tsubunova-pack.zip',mimeType:'application/zip',buffer:Buffer.from(await blob.arrayBuffer())};
  const choose=async()=>{
    await page.setInputFiles('#pack-file',file);
    await page.waitForSelector('#pack-items label');
    assert.equal(await page.textContent('#pack-title'),info.title);
    assert.equal(await page.locator('#pack-title *').count(),0);
    assert.ok(await page.isHidden('#pack-sources'));
    await page.waitForSelector('#pack-items label:last-child canvas:visible');
    const covers=await page.locator('#pack-items canvas').evaluateAll(nodes=>nodes.map(canvas=>{
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      return data.some((value,i)=>i%4!==3&&value>80);
    }));
    assert.deepEqual(covers,[true,true]);
    assert.ok(!await page.isChecked('#pack-audio'));
    await page.locator('#pack-items input').last().uncheck();
  };
  const prepare=async()=>{
    await page.click('#pack-create');
    assert.ok(await page.isDisabled('#pack-go'));
    assert.match(await page.textContent('#pack-sources'),/Maker & Co\./);
    assert.equal(await page.locator('#pack-sources p').count(),1);
    await page.locator('#pack-items label').filter({hasText:'Pack trial'}).locator('input').check();
    await page.fill('#pack-title','My pack');
    await page.fill('#pack-author','Author');
    await page.fill('#pack-license','See credits');
    assert.ok(!await page.isChecked('#pack-audio'));
  };
  const shelf=()=>storedEntries(page);
  const previous=await shelf(),before=await download('#save');
  await page.setInputFiles('#file',file);
  await page.waitForSelector('#pack-items label');
  await page.click('#pack-close');
  assert.deepEqual(await shelf(),previous);
  await page.setInputFiles('#pack-file',{...file,buffer:file.buffer.subarray(0,256)});
  await page.waitForSelector('#reuse-status.error');
  assert.deepEqual(await shelf(),previous);
  await choose();
  await page.click('#pack-go');
  await page.waitForSelector('#part-pack',{state:'hidden'});
  const added=await shelf();
  assert.equal(added.length,previous.length+1);
  assert.deepEqual(added[0].credit,info);
  assert.deepEqual(added[0].project,project);
  await page.click('#pack-create');
  await page.waitForSelector('#pack-items label:first-child canvas:visible');
  // Reopen in the same turn, before the previous close event is delivered.
  await page.evaluate(()=>{
    document.getElementById('pack-close').click();
    document.getElementById('pack-create').click();
  });
  await page.waitForSelector('#pack-items label:first-child canvas:visible');
  await page.click('#pack-close');
  await prepare();
  const noAudio=await readPartPack(await download('#pack-go'));
  assert.equal(noAudio.entries.length,1);assert.equal(noAudio.audio.length,0);
  assert.equal(noAudio.referenced,1);
  assert.deepEqual(noAudio.entries[0].credit,info);
  await prepare();
  await page.check('#pack-audio');
  await page.click('#pack-go');
  await page.waitForSelector('#pack-status.error');
  await page.click('#pack-close');
  await choose();
  await page.check('#pack-audio');
  await page.click('#pack-go');
  await page.waitForSelector('#part-pack',{state:'hidden'});
  assert.deepEqual(await shelf(),added);
  await prepare();
  await page.check('#pack-audio');
  if(await page.locator('#pack-items input').count()>1) {
    await page.check('#pack-all');
    assert.ok(!await page.isChecked('#pack-audio'));
    await page.uncheck('#pack-all');
    await page.locator('#pack-items label').filter({hasText:'Pack trial'}).locator('input').check();
    await page.check('#pack-audio');
  }
  const linked=await readPartPack(await download('#pack-go'));
  assert.equal(linked.audio.length,1);
  assert.deepEqual(linked.audio[0].bytes,new Uint8Array(bytes));
  await page.click('#parts-cancel');
  assert.deepEqual(await download('#save'),before);
  console.log('Chrome verified pack selection, credit retention, missing WAV feedback, opt-in linking and exact WAV recovery.');
}
