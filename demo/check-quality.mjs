import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

export async function checkQuality(page) {
  const buffer=readFileSync(new URL('../examples/Stone.tsubunova.json',import.meta.url));
  await page.setInputFiles('#file',{name:'Crystal.json',mimeType:'application/json',buffer});
  await page.waitForFunction(()=>document.getElementById('name').value==='Crystal Vein');
  await page.click('#quality');
  await page.click('#review-sweep');
  const times=page.locator('.sweep-times button'),views=page.locator('.sweep-grid button');
  await page.waitForSelector('.sweep-frame');
  assert.equal(await times.count(),6);
  assert.equal(await views.count(),6);
  assert.equal(await times.last().getAttribute('aria-pressed'),'true');
  assert.match(await views.nth(3).textContent(),/Left.*35\.7%/);
  await times.nth(1).click();
  assert.match(await times.nth(1).textContent(),/0\.88 s/);
  await page.check('.sweep-options input');
  await page.click('#review-sweep');
  assert.ok(await page.isVisible('#measures'));
  await page.click('#review-sweep');
  await page.click('.sweep-grid [data-direction=left]');
  await page.clock.runFor(32);
  assert.equal(await page.inputValue('#angle'),'left');
  assert.equal(Number(await page.inputValue('#scrub')),3.6);
  console.log('Chrome verified 36 local views, angle filters and exact camera and time navigation.');
}
