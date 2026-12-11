import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration,nextRecovery} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,openingGuide,guideVisible,renewGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

function start(n,seed,misses=3) {
  const stage=campaignStages[n-1], {game:g,tier,duration,openingLesson}=stage;
  const s=createRoundState(g,roundRandom(g.id,seed),{tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed});
  const r={g,s,guide:openingGuide(g,s,misses),last:null,p:0,clock:campaignDuration(stage,misses)};
  if(n<20) press(r,r.guide.at);
  return r;
}
function advance(r,p) {
  assert.ok(p>=r.p);
  r.p=p;
  const verdict=updateRound(r.g,p,r.s).verdict;
  if(!verdict) r.guide=renewGuide(r.g,r.s,r.guide,p);
  return verdict;
}
function press(r,p) {
  assert.equal(advance(r,p),null);
  const result=playTap(r.g,p,r.s,r.guide);
  r.last=p;
  r.guide=result.guide;
  return result.verdict;
}
function follow(r) {
  assert.ok(guideVisible(r.guide,r.p,r.last));
  const at=r.guide.at;
  for(const ms of [-50,0,50]) {
    const copy={...r,s:structuredClone(r.s)};
    const hit=press(copy,at+ms/r.s.duration);
    assert.equal(hit||advance(copy,1),'win',r.g.id);
  }
}

for(const n of [11,12,23,34]) test('level '+n+' waits for the real window to close, then offers a playable second chance',()=>{
  for(let seed=0;seed<128;seed++) {
    const r=start(n,seed), at=r.guide.at;
    advance(r,at+.001);
    assert.ok(!guideVisible(r.guide,r.p,r.last),'the original action still works, no premature wait cue');
    const late={...r,s:structuredClone(r.s)};
    assert.equal(press(late,late.p)||advance(late,1),'win');
    while(r.p<1 && !guideVisible(r.guide,r.p,r.last)) {
      const p=Math.min(1,r.p+33/r.clock);
      assert.equal(updateRound(r.g,p,r.s).verdict,null);
      const before=structuredClone(r.s);
      r.guide=renewGuide(r.g,r.s,r.guide,p);
      assert.deepEqual(r.s,before);
      r.p=p;
    }
    assert.ok(r.guide.at>at);
    follow(r);
    const third=start(n,seed,2);
    assert.ok(!third.guide?.repeat);
  }
});

test('extra touches preserve a useful cue or recompute it from the changed trajectory',()=>{
  for(const n of [11,12,23,34]) for(let seed=0;seed<128;seed++) {
    const r=start(n,seed);
    const before=r.guide.at;
    assert.equal(press(r,n<20?r.p+.01:.04),null);
    follow(r);
    if(n===23) assert.notEqual(r.guide.at,before);
  }
});

test('the last sweep expires without an impossible third cue',()=>{
  const r=start(34,7);
  advance(r,r.guide.at+.12);
  const last=r.guide.at;
  assert.equal(advance(r,last+.06),null);
  assert.equal(r.guide,null);
  assert.equal(advance(r,last+.09),'lose');
});

test('recovery keeps its own clock allowance across the campaign, never a synthetic loss',()=>{
  assert.deepEqual([0,1,2,3,7].map(m=>nextRecovery(m,0)),[0,0,20,30,30]);
  assert.equal(nextRecovery(0,20),10);
  assert.equal(nextRecovery(1,10),0);
  for(const [i,stage] of campaignStages.entries()) {
    for(const extra of [30,20,10]) for(const misses of [0,1,2,3,4]) {
      const warm=[18,12,6][i%20]||0;
      const expected=stage.game.endless?stage.duration:Math.round(stage.duration*(100+warm+Math.max(extra,Math.min(45,15*misses)))/100);
      assert.equal(campaignDuration(stage,misses,extra),expected);
    }
  }
});
