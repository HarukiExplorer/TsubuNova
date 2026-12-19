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
  console.log('Chrome verified game IDs, cross-engine rejection and an unchanged two-file patch.');
}
