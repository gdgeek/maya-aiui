import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=campaignStages[34].game;
function play(seed,taps) {
  const s=game.create(roundRandom(game.id,seed));
  for(const p of taps) game.tap(p,s);
  assert.equal(game.step(1,s),'win');
  assert.equal(s.taps,3);
  assert.equal(game.perfect(1,s),true);
  return s;
}

function pose(s,t,reducedMotion=false) {
  const marks=[];
  const ctx=new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])});
  game.outcome(ctx,t,s,true,1,{reducedMotion});
  return marks;
}

test('the same reel opens into a clerk, then a different paper silhouette on the return swing',()=>{
  const first=play(4,[.05,.2,.35]),later=play(4,[.515,.665,.815]);
  const opening=pose(first,0);
  assert.deepEqual(opening,pose(later,0));
  assert.ok(opening.some(([op,x,y,w,h])=>op==='strokeRect' && x+w/2===172 && y===25 && h===30));
  const tails=s=>pose(s,1).filter(([op,x,y])=>op==='lineTo' && Math.abs(x-172)>68 && Math.abs(x-172)<70 && y>55);
  assert.equal(tails(first).length,0);
  assert.equal(tails(later).length,2);
  for(const s of [first,later]) assert.deepEqual(pose(s,0,true),pose(s,1));
});

test('a bright swing hidden behind a busy first pull does not count as a choice',()=>{
  const skipped=play(5,[.01,.62,.77]);
  const busy=play(5,[.16,.19,.62,.77]);
  assert.equal(skipped.returnPass,true);
  assert.equal(busy.returnPass,false);
  assert.notDeepEqual(pose(skipped,1),pose(busy,1));
});
