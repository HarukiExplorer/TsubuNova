import test from 'node:test';
import assert from 'node:assert/strict';
import {bindWorkspace,essentialSetting} from '../web/workspace-mode.mjs';

test('The editor starts in Full and expands for advanced editing without touching an effect',()=>{
  const controls=new Map(),classes=new Set();
  const element=id=>{
    if(!controls.has(id)) controls.set(id,{setAttribute(key,value){this[key]=value;}});
    return controls.get(id);
  };
  let count=0;
  const root={classList:{toggle(k,v){if(v) classes.add(k);else classes.delete(k);}}};
  const view=bindWorkspace(element,root,()=>count++);
  assert.equal(view.simple,false);
  element('mode-simple').onclick();
  assert.ok(view.simple&&classes.has('simple-view'));
  assert.equal(element('mode-full')['aria-pressed'],false);
  element('mode-simple').onclick();
  assert.equal(count,1);
  view.expand();
  assert.equal(count,2);assert.ok(!view.simple);
  assert.equal(essentialSetting('glow'),true);
  assert.equal(essentialSetting('tessellation'),false);
});
