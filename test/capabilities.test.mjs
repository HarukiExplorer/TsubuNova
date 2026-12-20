import test from 'node:test';
import assert from 'node:assert/strict';
import {capabilities,diagnose,handoffHint,projectFeatures} from '../web/capabilities.mjs';
import {composeParts,listParts,parts} from '../web/parts.mjs';
import {catalogs} from '../web/i18n.mjs';
import {parseProject,serializeProject} from '../web/project.mjs';

test('The desktop handoff flags all beam and blade entries and includes hidden layers',()=>{
  let beams=0,blades=0;
  for(const {id} of parts) {
    const p=composeParts([{id}]),text=serializeProject(p);
    assert.equal(serializeProject(parseProject(text)),text);
    if(p.layers.some(l=>l.motion==='beam')) {
      assert.match(handoffHint(p),/4\.7\.0/);
      beams++;
    }
    if(p.layers.some(l=>l.motion==='blade')) {
      assert.ok(projectFeatures(p).some(f=>f.key==='blade'));
      blades++;
    }
    assert.equal(serializeProject(p),text);
  }
  assert.equal(beams,16);
  assert.equal(blades,16);
  const gate=composeParts([{id:'ion-gate'}]);
  for(const l of gate.layers) l.enabled=false;
  assert.ok(projectFeatures(gate).some(f=>f.key==='beam'));
  assert.equal(handoffHint(composeParts([{id:'moon-garden'}])),'');
});

test('MCP distinguishes source builds with the same release number',()=>{
  const info=capabilities();
  assert.equal(info.parts+info.combinations,parts.length);
  assert.equal(diagnose('  '+info.code+' '),diagnose(info.code));
  assert.match(diagnose(info.code),/match/);
  assert.match(diagnose('TN1-312'),/Different/);
  assert.match(diagnose('<script>'),/Paste/);
  assert.equal(diagnose(''),'');
  info.features.length=0;
  assert.ok(capabilities().features.includes('beam'));
});

test('Exact IDs and titles outrank matching words in recipe ingredients',()=>{
  for(const {id} of parts) assert.equal(listParts({query:' '+id.toUpperCase()+' '})[0].id,id);
  for(const c of Object.values(catalogs)) {
    const name=c['part.ion-gate'];
    assert.equal(listParts({query:name})[0].id,'ion-gate');
  }
  assert.equal(listParts({query:'ion-gate',group:'recipes'})[0].id,'ion-gate');
  assert.deepEqual(listParts({query:'ion-gate',group:'beams'}),[]);
  assert.equal(listParts({query:'helix-beam',group:'recipes'})[0].id,'ion-gate');
});
