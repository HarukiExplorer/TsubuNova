// Cross-platform checks for the unbundled desktop UI. Use a
// throwaway Chrome profile and an in-memory MCP listing. No user workspace.
import assert from 'node:assert/strict';
import {checkPlaytest} from './check-playtest.mjs';
import {once} from 'node:events';
import {appendFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {skillSample} from '../web/skill-samples.mjs';
import {presets} from '../web/presets.mjs';
import {server} from '../server.mjs';
import {checkPanels} from './check-panels.mjs';
import {checkSound} from './check-sound.mjs';
import {editorAssets} from '../lib/editor-assets.mjs';

let refreshes=0;
const store={read:()=>({...presets[0],name:'Study <b>3'}),list:()=>({
  saved:[{name:'Study <b>'+(++refreshes),id:'fx-0123456789abcdef0000'}],
  totalSaved:1,nextOffset:null
})};
const start=port=>server(store,{status:()=>({providers:{},canRemember:false})},async()=>{throw Error('Unexpected audio call');}).listen(port,'127.0.0.1');
let app=start(0);
await once(app,'listening');
const origin='http://127.0.0.1:'+app.address().port;
// The one preview origin the editor page may frame, as named in its CSP.
async function framable() {
  const res=await fetch(origin+'/');
  await res.arrayBuffer();
  return res.headers.get('content-security-policy').match(/frame-src (http:\/\/127\.0\.0\.1:\d+);/)[1];
}
let browser;
try {
  browser=await chromium.launch({channel:'chrome'});
  const page=await browser.newPage({viewport:{width:1366,height:820}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',res=>{if(!res.ok()) errors.push(res.status()+' '+new URL(res.url()).pathname);});
  const framed=await framable();
  await page.context().route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    // Only the editor origin and the preview origin its CSP names. Any other
    // address, another local port or a CDN, is rejected.
    if(url.origin===origin||url.origin===framed) return route.continue();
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
  const focused=()=>page.evaluate(()=>document.activeElement.id);
  const expanded=()=>page.evaluate(()=>document.body.classList.contains('wide'));
  await page.keyboard.press('Tab');
  assert.equal(await focused(),'name');
  await page.focus('#save');
  await page.keyboard.press('Tab');
  assert.equal(await focused(),'export');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(),'save');
  await page.keyboard.press('Tab');
  assert.equal(await expanded(),false);
  const playLabel=await page.getAttribute('#play','aria-label');
  await page.keyboard.press('Space');
  assert.ok(await page.isVisible('#dialog[open] .target[value=pixi3d]'));
  await page.keyboard.press('Escape');
  assert.equal(await focused(),'export');
  assert.equal(await page.getAttribute('#play','aria-label'),playLabel);
  await page.click('#view');
  await page.keyboard.press('Space');
  assert.notEqual(await page.getAttribute('#play','aria-label'),playLabel);
  await page.keyboard.press('Space');
  await page.keyboard.press('Shift+f');
  assert.equal(await expanded(),true);
  await page.keyboard.press('Escape');
  assert.equal(await expanded(),false);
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
  assert.equal(await page.isChecked('#mcp-watch'),false);
  await page.check('#mcp-watch');
  await page.clock.fastForward(3600);
  await page.getByText('Study <b>3',{exact:true}).waitFor();
  await page.click('.mcp-inspect');
  await page.waitForSelector('#mcp-apply:enabled');
  assert.equal(await page.locator('#mcp-pair b').count(),0);
  assert.equal(await page.locator('#mcp-pair canvas').count(),2);
  assert.ok(await page.locator('#mcp-delta li').count());
  await page.fill('#mcp-time','0.5');
  await page.click('#mcp-turn');
  await page.clock.runFor(32);
  assert.equal(await page.textContent('#mcp-stamp'),'0.50 s');
  await page.clock.fastForward(4000);
  assert.equal(refreshes,3);
  await page.click('#mcp-back');
  assert.equal(await page.inputValue('#name'),'Aurora Weave');
  await page.click('.mcp-inspect');
  await page.click('#mcp-apply');
  assert.equal(await page.inputValue('#name'),'Study <b>3');
  await page.click('#undo');
  assert.equal(await page.inputValue('#name'),'Aurora Weave');
  await page.clock.fastForward(4000);
  assert.equal(refreshes,3);
  await page.click('#mcp');
  assert.equal(await page.isChecked('#mcp-watch'),false);
  await page.click('#close');

  await page.click('#cast');
  await page.waitForSelector('#cast-marks .hit');
  await page.click('#cast-cancel');
  await page.click('#export');
  for(const target of ['unreal','unity','godot','pixi3d']) assert.ok(await page.isVisible('.target[value='+target+']'));
  await page.selectOption('#game-mix','spatial');
  assert.ok(await page.isVisible('#game-distance'));
  await page.selectOption('#game-mix','');
  assert.ok(await page.isHidden('#game-distance'));
  await page.click('.target[value=flipbook]');
  assert.ok(!await page.isChecked('#flip-trim'));
  await page.check('#flip-trim');
  assert.match(await page.textContent('#flip-info'),/^≤ /);
  await page.fill('#flip-end','0');
  assert.ok(await page.isDisabled('#flip-download'));
  await page.fill('#flip-end','1');
  assert.ok(await page.isEnabled('#flip-download'));
  await page.click('#close');
  assert.equal(await page.inputValue('#name'),'Aurora Weave');
  await checkPlaytest(page,true);
  await checkPanels(page);
  const skill=skillSample('thunder-lance');
  skill.layers[0].sfx={voice:'sample',sample:'a'.repeat(64)};
  await page.setInputFiles('#file',{name:'Missing.tsubunova.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(skill))});
  await page.waitForFunction(name=>document.querySelector('#name').value===name,skill.name);
  await page.click('#export');
  await page.selectOption('#game-mix','spatial');
  await page.click('#compat summary');
  await page.waitForSelector('#compat-status.blocked');
  assert.match(await page.textContent('#compat-status'),/Relink the missing WAV/);
  assert.ok(await page.isDisabled('#compat-go'));
  // A standalone preview ignores audio and quality tiers, without clearing other targets' settings.
  await page.check('#export-levels');
  await page.selectOption('#compat-target','pixi3d');
  await page.waitForSelector('#compat-list [data-code=pixi3d-skills]');
  assert.match(await page.textContent('#compat-list'),/skill definitions × 1.*skills × 0/);
  assert.ok(await page.isHidden('#export-cast'));
  assert.ok(await page.isEnabled('#compat-go'));
  await page.click('#export-plan summary');
  await page.waitForFunction(()=>document.querySelector('#plan-content').textContent.includes('PixiJS 3D'));
  assert.match(await page.textContent('#plan-content'),/^Clips 1 ·/);
  await page.selectOption('#compat-target','unreal');
  await page.waitForSelector('#compat-status.blocked');
  assert.ok(await page.isVisible('#export-cast'));
  assert.ok(await page.isChecked('#export-levels'));
  assert.equal(await page.inputValue('#game-mix'),'spatial');
  assert.doesNotMatch(await page.textContent('#plan-content'),/PixiJS 3D/);
  await page.uncheck('#export-levels');
  await page.selectOption('#game-mix','');
  await page.waitForSelector('#compat-list [data-code=pool-unreal]');
  await page.waitForSelector('#compat-go:enabled');
  await page.click('#close');

  // PixiJS 3D opens an in-editor live preview panel (like Export Video) framed from an isolated loopback origin.
  // Resume the mocked clock so the iframe's rAF-driven rendering and FPS readout run in real time.
  await page.clock.resume();
  const stageTime=()=>page.inputValue('#scrub');
  const startTime=await stageTime();
  await page.waitForFunction(t=>document.querySelector('#scrub').value!==t,startTime);
  await page.click('#export');
  const heldTime=await stageTime();
  // Hold the preview request so the dialog can be checked before the preview answers.
  let openPreview;
  const previewHeld=new Promise(resolve=>{openPreview=resolve;});
  await page.route('**/api/pixi3d-preview',async route=>{await previewHeld;await route.continue();});
  await page.click('#compat summary');
  await page.selectOption('#compat-target','pixi3d');
  await page.getByRole('button',{name:'Open PixiJS 3D preview'}).click();
  await page.waitForSelector('#pixi3d-panel');
  assert.equal(await page.getAttribute('#pixi3d-frame','sandbox'),'allow-scripts allow-same-origin','preview iframe is sandboxed');
  assert.equal(await page.isDisabled('#px3-export'),false,'Export ZIP is enabled immediately without waiting for preview');
  const previewControls=['#px3-play','#px3-back','#px3-step','#pixi3d-time','#px3-gpu','#px3-mode','#px3-grid','#px3-fit'];
  for(const id of previewControls)
    assert.equal(await page.isDisabled(id),true,id+' stays disabled until the preview can take commands');
  openPreview();
  try {
    await page.waitForFunction(()=>{
      const b=document.getElementById('px3-export');
      const text=document.getElementById('pixi3d-summary')?.textContent||'';
      return !!(b&&!b.disabled&&/\d+\.\d+ \/ /.test(text)&&/WebGPU|WebGL 2/.test(text));
    },null,{timeout:60000});
  } catch { assert.fail('PixiJS 3D modal preview becomes ready'); }
  await page.unroute('**/api/pixi3d-preview');
  for(const id of previewControls)
    assert.equal(await page.isDisabled(id),false,id+' is enabled once the preview is ready');
  const previewSrc=await page.getAttribute('#pixi3d-frame','src')||'';
  assert.ok(previewSrc.startsWith('http://127.0.0.1:'),'PixiJS 3D preview iframe loads from local preview origin');
  assert.equal(new URL(previewSrc).searchParams.get('embed'),'1','dialog opts into the embed bridge with ?embed=1');
  const previewOrigin=new URL(previewSrc).origin;
  assert.notEqual(previewOrigin,origin,'preview iframe runs on an isolated local origin');
  assert.equal(previewOrigin,framed,'preview iframe uses the origin named in the editor CSP');
  // "Open in new tab" must use noopener and show the normal dat.GUI page (not embed mode).
  const popupPromise=page.context().waitForEvent('page');
  await page.click('#px3-tab');
  const popup=await popupPromise;
  await popup.waitForFunction(()=>window.tsubunova&&window.tsubunova.gui,{timeout:60000});
  assert.equal(await popup.evaluate(()=>window.opener),null,'opened preview tab has no window.opener handle');
  assert.equal(new URL(popup.url()).searchParams.get('embed'),null,'new tab URL does not enable embed mode');
  // Exercise the shipped dat.GUI, including the optional preset menu used by host pages.
  const label='Ice <em>Mirror</em> &amp; 雪';
  const labels=await popup.evaluate(name=>{
    const GUI=window.tsubunova.gui.constructor;
    const gui=new GUI({autoPlace:false});
    const state={mode:'ice'};
    gui.remember(state);
    const control=gui.add(state,'mode',{[name]:'ice',Fire:'fire'});
    const select=gui.domElement.querySelector('.save-row select');
    gui.saveAs(name);
    const option=select.options[select.selectedIndex];
    const added=option.textContent;
    control.setValue('fire');
    const changed=option.textContent;
    gui.save();
    const saved=option.textContent;
    gui.domElement.querySelector('.gears').click();
    const copy=JSON.parse(document.getElementById('dg-new-constructor').value);
    select.selectedIndex=0;
    select.dispatchEvent(new Event('change'));
    const result={choice:control.domElement.querySelector('option').textContent,added,changed,saved,
      switched:option.textContent,value:option.value,children:option.childElementCount,
      copied:copy.preset,restored:state.mode};
    gui.destroy();
    return result;
  },label);
  assert.deepEqual(labels,{choice:label,added:label,changed:label+'*',saved:label,
    switched:label,value:label,children:0,copied:label,restored:'ice'});
  await popup.close();
  await page.bringToFront();
  const initialGpu=await page.inputValue('#px3-gpu');
  assert.ok(initialGpu==='webgpu'||initialGpu==='webgl','preview reports an initial backend');
  // Switch GPU backend through the dialog (postMessage to the exact preview origin).
  // Headless CI may not expose a hardware WebGPU adapter on every VM, so test the
  // deterministic WebGL 2 switch plus round-trip to the backend that was running.
  await page.selectOption('#px3-gpu','webgl');
  await page.waitForFunction(()=>(document.getElementById('pixi3d-summary')?.textContent||'').includes('WebGL 2'),null,{timeout:30000});
  assert.ok((await page.textContent('#pixi3d-summary')).includes('WebGL 2'),'dialog postMessage switches cross-origin preview to WebGL 2');
  await page.selectOption('#px3-gpu',initialGpu);
  const backLabel=initialGpu==='webgpu'?'WebGPU':'WebGL 2';
  await page.waitForFunction(label=>(document.getElementById('pixi3d-summary')?.textContent||'').includes(label),backLabel,{timeout:30000});
  assert.equal(await page.inputValue('#px3-gpu'),initialGpu,'dialog dropdown reflects backend after round-trip switch');
  // Pause and scrub without restarting. Check the preview's response, not just the local slider.
  const waitFrame=t=>page.waitForFunction(stamp=>document.getElementById('pixi3d-summary').textContent.startsWith(stamp+' / '),t.toFixed(2));
  await page.click('#px3-play');
  await page.waitForFunction(()=>document.getElementById('px3-play').textContent==='Play');
  await page.fill('#pixi3d-time','0.25');
  await waitFrame(skill.duration/4);
  await page.click('#px3-step');
  await waitFrame(skill.duration/4+1/60);
  await page.click('#px3-back');
  await waitFrame(skill.duration/4);
  assert.equal(await page.textContent('#px3-play'),'Play');
  await page.click('#px3-play');
  await page.waitForFunction(()=>document.getElementById('px3-play').textContent==='Pause');
  // Seeking pauses the effect. Once the timeline is released the playhead has to move on.
  await page.fill('#pixi3d-time','0.5');
  try {
    await page.waitForFunction(()=>{
      const value=Number(document.getElementById('pixi3d-time').value);
      return value>0.5||value<0.45;
    },null,{timeout:30000});
  } catch { assert.fail('PixiJS 3D preview keeps playing after the timeline is released'); }
  assert.equal(await stageTime(),heldTime,'only the foreground PixiJS 3D timeline advances');
  const pixiDownload=page.waitForEvent('download');
  await page.click('#px3-export');
  const dl=await pixiDownload;
  assert.match(dl.suggestedFilename(),/Pixi3D\.zip$/);
  await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
  await page.waitForFunction(t=>document.querySelector('#scrub').value!==t,heldTime);
  assert.equal(readFileSync(await dl.path()).readUInt32LE(0),0x04034b50);
  console.log('Chrome verified PixiJS 3D ZIP download and missing WAV warnings.');
  assert.deepEqual(errors,[]);

  // A restarted server serves previews from another port, which the frame-src of this
  // already loaded page does not allow. The dialog names the cause instead of timing out.
  const port=app.address().port;
  app.closeAllConnections();
  app.close();
  await once(app,'close');
  app=start(port);
  await once(app,'listening');
  if(await framable()!==framed) {
    await page.click('#export');
    await page.click('.target[value=pixi3d]');
    await page.waitForSelector('#pixi3d-panel');
    try {
      await page.waitForFunction(()=>/Reload the editor page/.test(document.getElementById('pixi3d-message')?.textContent||''),null,{timeout:10000});
    } catch { assert.fail('PixiJS 3D dialog asks for a reload when the preview address has changed'); }
    assert.equal(await page.isDisabled('#px3-export'),false,'Export ZIP still works without the framed preview');
    assert.equal(await page.isDisabled('#px3-gpu'),true,'preview controls stay disabled');
    await page.click('#px3-cancel');
    await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
    console.log('Chrome verified the PixiJS 3D reload notice after a server restart.');
  }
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
