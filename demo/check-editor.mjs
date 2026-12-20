// Cross-platform checks for the unbundled desktop UI. Use a
// throwaway Chrome profile and an in-memory MCP listing. No user workspace.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {appendFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {server} from '../server.mjs';
import {checkPanels} from './check-panels.mjs';
import {checkSound} from './check-sound.mjs';
import {editorAssets} from '../lib/editor-assets.mjs';

let refreshes=0;
const store={list:()=>({
  saved:[{name:'Study <b>'+(++refreshes),id:'fx-0123456789abcdef0000'}],
  totalSaved:1,nextOffset:null
})};
const app=server(store,{status:()=>({providers:{},canRemember:false})},async()=>{throw Error('Unexpected audio call');});
app.listen(0,'127.0.0.1');
await once(app,'listening');
const origin='http://127.0.0.1:'+app.address().port;
let browser;
try {
  browser=await chromium.launch({channel:'chrome'});
  const page=await browser.newPage({viewport:{width:1366,height:820}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',res=>{if(!res.ok()) errors.push(res.status()+' '+new URL(res.url()).pathname);});
  await page.context().route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin) return route.continue();
    errors.push('Off-site request');
    return route.abort();
  });
  await page.coverage.startJSCoverage();
  await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.goto(origin+'/#weave');
  await page.waitForSelector('#cards .card');
  await page.clock.runFor(32);
  assert.equal(await page.inputValue('#name'),'Aurora Weave');
  await page.click('#mode-simple');
  assert.ok(await page.isHidden('#mcp'));
  await page.click('#mode-full');
  await page.click('#mcp');
  await page.getByText('Study <b>1',{exact:true}).waitFor();
  await page.click('#mcp-diagnostics summary');
  await page.fill('#mcp-code','TN1-312');
  assert.match(await page.textContent('#mcp-result'),/Different/);
  await page.fill('#mcp-code',await page.textContent('#mcp-diagnostics code'));
  assert.match(await page.textContent('#mcp-result'),/match/);
  await page.click('#mcp-diagnostics summary');
  await page.click('#refresh');
  await page.getByText('Study <b>2',{exact:true}).waitFor();
  assert.equal(await page.locator('#shared .shared-row').count(),1);
  assert.equal(await page.locator('#shared b').count(),0);
  await page.click('#close');

  await page.click('#cast');
  await page.waitForSelector('#cast-marks .hit');
  await page.click('#cast-cancel');
  await page.click('#export');
  for(const target of ['unreal','unity','godot']) assert.ok(await page.isVisible('.target[value='+target+']'));
  await page.selectOption('#game-mix','spatial');
  assert.ok(await page.isVisible('#game-distance'));
  await page.selectOption('#game-mix','');
  assert.ok(await page.isHidden('#game-distance'));
  await page.click('.target[value=flipbook]');
  await page.fill('#flip-end','0');
  assert.ok(await page.isDisabled('#flip-download'));
  await page.fill('#flip-end','1');
  assert.ok(await page.isEnabled('#flip-download'));
  await page.click('#close');
  assert.equal(await page.inputValue('#name'),'Aurora Weave');
  await checkPanels(page);
  assert.deepEqual(errors,[]);
  const editing=await page.coverage.stopJSCoverage();
  await page.close();
  const sound=await checkSound(browser);

  // Separate origins and profiles keep the two fixtures independent. Count
  // called functions within each session, skipping V8's module wrapper.
  function counts(scripts,base,name) {
    const functions=scripts.find(entry=>entry.url===base+'/'+name)?.functions.slice(1);
    if(!functions) return {calls:0,label:'not loaded'};
    const calls=functions.filter(fn=>fn.ranges[0].count>0).length;
    return {calls,label:calls+' / '+functions.length};
  }
  const rows=['### Desktop Chrome coverage','',
    'Functions called / reported in each session. Counts do not add across sessions.','',
    'Module | Editing and sharing | Sound, review and export','--- | --- | ---'];
  const missing=[];
  for(const name of editorAssets.filter(file=>file==='main.mjs'||file.endsWith('-panel.mjs'))) {
    const a=counts(editing,origin,name),b=counts(sound.scripts,sound.origin,name);
    if(!a.calls&&!b.calls) missing.push(name);
    rows.push(name+' | '+a.label+' | '+b.label);
  }
  const summary=rows.join('\n')+'\n';
  console.log(summary);
  mkdirSync('coverage',{recursive:true});
  writeFileSync('coverage/editor.md',summary);
  if(process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary);
  assert.deepEqual(missing,[],'Exercise the main module and every shipped panel');
} finally {
  await browser?.close();
  app.close();
}
