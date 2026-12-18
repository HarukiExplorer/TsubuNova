import test from 'node:test';
import assert from 'node:assert/strict';
import {createHistory} from '../web/history.mjs';
import {validatedSnapshot,validate,serializeProject} from '../web/project.mjs';
import {presets} from '../web/presets.mjs';

test('one canonical save per edit or navigation, including after an unchanged apply',()=>{
  const [a,b,c]=presets.map(validatedSnapshot);
  const saves=[],h=createHistory(a,s=>saves.push(s),assert.fail);
  assert.equal(h.previous(),undefined);
  assert.equal(h.undo(),undefined);
  assert.equal(h.push(a),false);
  assert.ok(h.push(b));
  const copy=h.previous();
  copy.name='Edited outside history';
  assert.deepEqual(h.undo(),presets[0]);
  assert.equal(h.push(a),false);
  assert.ok(h.canRedo);
  assert.deepEqual(h.redo(),presets[1]);
  assert.equal(h.redo(),undefined);
  h.undo();
  h.push(c);
  assert.equal(h.canRedo,false);
  assert.equal(h.current,c);
  assert.deepEqual(saves,[b,a,b,a,c]);
});

test('a storage failure leaves the last 70 in-memory steps available',()=>{
  let failures=0;
  const h=createHistory('0',()=>{throw Error('quota');},()=>failures++);
  for(let i=1;i<=75;i++) h.push(String(i));
  for(let i=74;i>=5;i--) assert.equal(h.undo(),i);
  assert.equal(h.canUndo,false);
  assert.equal(h.redo(),6);
  assert.equal(failures,146);
});

test('validation and snapshots enforce the same project limits',()=>{
  for(const p of presets) assert.equal(validatedSnapshot(p),serializeProject(validate(p)));
  const p=structuredClone(presets[0]);
  p.layers[0].count=99999;
  assert.throws(()=>validatedSnapshot(p));
});
