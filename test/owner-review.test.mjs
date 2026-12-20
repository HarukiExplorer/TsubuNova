import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ownerApproved} from '../scripts/check-owner-review.mjs';

const owner={id:51,type:'User'},other={id:99,type:'User'};
const head='a'.repeat(40),old='b'.repeat(40);
const event=(user=other)=>({repository:{owner},pull_request:{number:3,user,head:{sha:head}}});
const review=(user=owner,state='APPROVED',commit_id=head)=>({user,state,commit_id});

test('External PR opens cannot report a skipped or failed required review check',()=>{
  const yaml=readFileSync(new URL('../.github/workflows/owner-review.yml',import.meta.url),'utf8');
  const gate="(github.event_name == 'pull_request_review' || github.event.pull_request.user.id == github.event.repository.owner.id)";
  assert.ok(yaml.includes("name: ${{ "+gate+" && 'Owner approval' || 'Review instructions' }}"));
  assert.equal(yaml.split("if: env.OWNER_PR != 'true' && "+gate).length,3);
  assert.match(yaml,/types: \[submitted, dismissed, edited\]/);
  assert.match(yaml,/group: owner-review-.*github.event_name.*github.event.pull_request.head.sha/);
  assert.match(yaml,/ref: \$\{\{ github.event.pull_request.base.sha \}\}/);
  assert.doesNotMatch(yaml,/pull_request_target|: write|github.actor/);
});

test('Only owner-authored PRs qualify without reviews, independent of the run initiator',async()=>{
  assert.ok(await ownerApproved(event(owner),()=>assert.fail()));
  for(const user of [other,{id:51,type:'Bot'},{id:77,type:'Bot'},null]) {
    assert.equal(await ownerApproved({...event(user),sender:owner},async()=>[]),false);
  }
  assert.equal(await ownerApproved({},()=>assert.fail()),false);
});
test('External changes require the latest owner decision on the current head',async()=>{
  const check=(...reviews)=>ownerApproved(event(),async()=>reviews);
  assert.equal(await check(review(other)),false);
  assert.equal(await check(review(owner,'APPROVED',old)),false);
  assert.equal(await check(review(),review(owner,'DISMISSED')),false);
  assert.equal(await check(review(),review(owner,'CHANGES_REQUESTED')),false);
  assert.equal(await check(review(owner,'COMMENTED')),false);
  assert.ok(await check(review(),review(owner,'COMMENTED')));
  assert.ok(await check(review(owner,'CHANGES_REQUESTED'),review()));
  assert.ok(await ownerApproved(event({type:'Bot',id:7}),async()=>[review()]));
});
test('Owner review checks all pages and fails closed on API errors',async()=>{
  const full=Array.from({length:100},()=>review(other,'COMMENTED'));
  assert.ok(await ownerApproved(event(),async page=>page===1?full:[review()]));
  full[0]=review();
  assert.equal(await ownerApproved(event(),async page=>page===1?full:[review(owner,'DISMISSED')]),false);
  await assert.rejects(ownerApproved(event(),async()=>{throw Error('Offline');}),/Offline/);
  await assert.rejects(ownerApproved(event(),async()=>null),/Could not load/);
});
