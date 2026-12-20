import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {meshFixture} from '../test/fixtures.mjs';
import {readBundle} from '../web/bundle.mjs';
import {parseCard} from '../web/card.mjs';
import {parseProject} from '../web/project.mjs';

// Inspect the files a user actually saves. Leave the editor's state private to
// this temporary browser context, including the part written to IndexedDB.
export async function checkPanels(page) {
  const download=async selector=>{
    const [item]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
    return readFileSync(await item.path());
  };
  const save=async()=>parseProject((await download('#save')).toString());
  const original=await save();
  await page.click('#mode-simple');
  await page.click('#add-blade');
  assert.equal(await page.inputValue('#blade-profile'),'spark');
  await page.selectOption('#blade-profile','star');
  const blade=(await save()).layers.at(-1);
  assert.equal(blade.motion,'blade');
  assert.equal(blade.shape,'star');
  assert.equal(blade.count,1);
  await page.click('#undo');
  await page.click('#undo');
  await page.click('#add-beam');
  assert.equal(await page.inputValue('#beam-profile'),'spark');
  await page.selectOption('#beam-profile','star');
  await page.click('#mode-full');
  const centered=(await save()).layers.at(-1);
  assert.equal(centered.motion,'beam');
  assert.equal(centered.shape,'star');
  assert.equal(centered.count,1);
  await page.click('#gizmo');
  const advance=()=>page.clock.runFor(64);
  await advance();
  const knob=page.locator('[data-knob=axis0]');
  await knob.waitFor({state:'visible'});
  const dragX=async(cancel=false)=>{
    const b=await knob.boundingBox();
    const x=b.x+b.width/2,y=b.y+b.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+27,y,{steps:3});await advance();
    if(cancel) await page.keyboard.press('Escape');
    await page.mouse.up();await advance();
  };
  await dragX(true);
  assert.deepEqual((await save()).layers.at(-1),centered);
  await page.click('#gizmo-snap');
  await dragX();
  const shifted=(await save()).layers.at(-1);
  assert.ok(shifted.pose.x!==0&&shifted.pose.x%10===0);
  await page.click('#undo');await advance();
  assert.deepEqual((await save()).layers.at(-1),centered);
  // Multiple transforms must keep the same marked subset until an undo.
  const base=await save();
  await page.click('#tracks');await advance();
  const rows=page.locator('#track-rows input[type=checkbox]');
  await rows.first().check();await rows.last().check();
  await page.click('#gizmo-group');await advance();
  await page.click('#gizmo-rotate');await advance();
  await page.locator('[data-knob=axis2]').press('ArrowRight');await advance();
  await page.click('#gizmo-scale');await advance();
  await page.locator('[data-knob=size]').press('ArrowRight');await advance();
  const grouped=await save();
  for(const i of [0,-1]) {
    assert.equal(grouped.layers.at(i).pose.rz,15);
    assert.equal(grouped.layers.at(i).pose.scale,1.1);
  }
  assert.deepEqual(grouped.layers.slice(1,-1),base.layers.slice(1,-1));
  await page.click('#undo');await page.click('#undo');await advance();
  assert.deepEqual(await save(),base);
  await page.click('#gizmo-group');await page.click('#tracks');await advance();
  await page.click('#gizmo-path');await advance();
  await page.selectOption('#gizmo-point','1');await advance();
  await knob.press('ArrowRight');await advance();
  assert.equal((await save()).layers.at(-1).travel.outX,10);
  await page.click('#undo');await advance();
  await page.click('#gizmo');
  assert.ok(await page.isHidden('#gizmo-overlay'));
  await page.click('#beam-aim');
  const inputs=page.locator('#beam-endpoints > .params input[type=number]');
  assert.equal(await inputs.count(),7);
  assert.equal(await page.locator('#path-handles input[type=number]').count(),6);
  await page.click('#path-handles summary');
  const outgoing=page.locator('[data-handle=outY] input[type=number]');
  await outgoing.fill('60');
  await outgoing.press('Enter');
  assert.equal((await save()).layers.at(-1).travel.outY,60);
  await page.click('#path-clear');
  assert.equal((await save()).layers.at(-1).travel.outY,undefined);
  assert.equal(Number(await inputs.first().inputValue()),-centered.radius/2);
  await inputs.nth(4).fill('98');
  await inputs.nth(4).press('Enter');
  await page.clock.runFor(96);
  assert.equal((await save()).layers.at(-1).travel.toY,98);
  await page.click('#undo');
  assert.equal((await save()).layers.at(-1).travel.toY,0);
  await page.click('#beam-endpoints > button');
  assert.deepEqual((await save()).layers.at(-1),centered);
  await page.click('#remove');
  assert.deepEqual(await save(),original);
  await page.click('#add-shader');
  await page.waitForSelector('#apply-shader:enabled');
  const before=await page.inputValue('#source');
  await page.click('.material-sample[value=liquid]');
  assert.notEqual(await page.inputValue('#source'),before);
  await page.click('#cancel-shader');
  assert.deepEqual(await save(),original);

  await page.click('#export');
  await page.click('.target[value=card]');
  await page.clock.runFor(32);
  await page.waitForSelector('#card-download:enabled');
  const png=await download('#card-download');
  assert.deepEqual(parseCard(png).project,original);

  await page.click('#export');
  await page.click('.target[value=bundle]');
  assert.equal(await page.textContent('#bundle-project'),original.name);
  const bundle=readBundle(await download('#bundle-go'));
  assert.deepEqual(bundle.project,original);
  assert.equal(bundle.audio.length,0);

  await page.click('#export');
  await page.click('.target[value=movie]');
  await page.selectOption('#film-format','webm');
  await page.selectOption('#film-ratio','vertical');
  await page.fill('#film-end','0.5');
  await page.waitForSelector('#film-start:enabled');
  assert.ok(!await page.isChecked('#film-sound'));
  await page.fill('#film-startTime','1');
  assert.ok(await page.isDisabled('#film-start'));
  await page.click('#film-cancel');

  await page.setInputFiles('#file',meshFixture());
  await page.click('#model-styles button[value=prism]');
  assert.ok(await page.isEnabled('#model-apply'));
  await page.locator('#model-actions').getByRole('button',{name:'Cancel'}).click();
  assert.deepEqual(await save(),original);

  const open=async name=>{
    const buffer=readFileSync(new URL('../examples/'+name+'.tsubunova.json',import.meta.url));
    await page.setInputFiles('#file',{name:name+'.json',mimeType:'application/json',buffer});
    await page.waitForFunction(title=>document.getElementById('name').value===title,parseProject(buffer.toString()).name);
  };
  await open('EmberCascade');
  await page.locator('#layers').getByText('Cinders',{exact:true}).click();
  const inspector=page.locator('#inspector');
  await inspector.getByRole('button',{name:'Forces',exact:true}).click();
  await inspector.getByRole('button',{name:'Ramp',exact:true}).click();
  const pitch=inspector.getByRole('spinbutton',{name:'Pitch (Y)'});
  await pitch.fill('-45');
  await pitch.press('Enter');
  assert.equal((await save()).layers.find(l=>l.name==='Cinders').physics.collider.pitch,-45);

  await open('PulseRelay');
  await page.click('#effect-graph');
  const relay=await save();
  await page.locator('.flow-title').filter({hasText:'Crown'}).click();
  assert.equal(await page.inputValue('#flow-at'),'75');
  await page.click('#flow-save');
  assert.equal(await page.locator('.branch-list input:checked').count(),2);
  await page.fill('#branch-name','Saved branch');
  await page.click('#branch-save');
  await page.waitForSelector('#parts-apply:enabled');
  await page.click('#parts-organize');
  assert.ok(await page.isVisible('#library-tools'));
  await page.click('#pack-create');
  await page.waitForSelector('#pack-items label');
  assert.match(await page.textContent('#pack-items'),/Saved branch/);
  await page.click('#pack-close');
  await page.click('#parts-cancel');
  assert.deepEqual(await save(),relay);
}
