import assert from 'node:assert/strict';
import {entries} from '../lib/export.mjs';
import {manifestName} from '../lib/export-manifest.mjs';

// Start with the project currently in the downloaded editor.
export async function checkUpdate(page,download) {
  await page.click('#settings');
  const apply='#dialog .buttons .primary';
  await page.fill('#effect-id','Invalid ID');
  await page.click(apply);
  assert.ok(await page.locator('#effect-id:invalid').count());
  await page.fill('#effect-id','stone_test-2');
  await page.click(apply);
  const project=JSON.parse(await download('#save'));
  assert.equal(project.effectId,'stone_test-2');
  const buffer=entries([project],'godot').get(manifestName);
  await page.click('#export');
  await page.click('#export-update summary');
  assert.equal(await page.textContent('#export-key'),project.effectId);
  assert.ok(await page.isDisabled('#export-changes'));
  await page.setInputFiles('#export-base',{name:manifestName,mimeType:'application/json',buffer});
  await page.check('#export-changes');
  await page.click('.target[value=unreal]');
  await page.waitForSelector('#export-issue:not(:empty)');
  await page.waitForSelector('.target[value=godot]:enabled');
  const patch=await download('.target[value=godot]');
  assert.ok(patch.includes('TsubuNova.changes.json'));
  assert.ok(patch.includes(buffer));
  assert.equal(patch.readUInt16LE(patch.length-12),2);
  await page.click('#export');
  await page.check('#export-levels');
  assert.match(await page.textContent('#export-detail-note'),/stone_test-2-low/);
  const levels=await download('.target[value=godot]');
  const full=entries([project],'godot',undefined,{allLevels:true});
  assert.ok(levels.includes(full.get(manifestName)));
  assert.equal(levels.readUInt16LE(levels.length-12),full.size);
  assert.deepEqual(JSON.parse(await download('#save')),project);
  await page.click('#export');
  assert.ok(!await page.isChecked('#export-levels'));
  await page.check('#export-levels');
  await page.click('#export-update summary');
  await page.setInputFiles('#export-base',{name:manifestName,mimeType:'application/json',buffer:full.get(manifestName)});
  await page.check('#export-changes');
  const again=await download('.target[value=godot]');
  assert.equal(again.readUInt16LE(again.length-12),2);
  console.log('Chrome verified game IDs, cross-engine rejection, five quality levels and unchanged patches.');
}
