import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages, campaignDuration } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, openingGuide, guideAfterTap, guideVisible, playTap, tapRound, updateRound } from '../pages/index/round-runtime.js';

function start(stage, seed) {
  const {game,tier,duration,openingLesson} = stage;
  const state = createRoundState(game,roundRandom(game.id,seed),
    {tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed});
  return {game,state,ms:campaignDuration(stage,3),guide:openingGuide(game,state,3)};
}

test('fourth-attempt cues survive early and late first taps across both weeks, at a different live frame rate', () => {
  const seen = new Set();
  for (const stage of campaignStages.filter(stage=>!stage.game.endless)) {
    for (let seed=0;seed<24;seed++) for (const drift of [-120,0,120]) {
      const run = start(stage,seed);
      const {game,state,ms} = run;
      let guide = run.guide;
      if (!guide.remaining) continue;
      seen.add(game.id);
      let p=0, at=guide.at+drift/ms, verdict, tappedAt=null;
      while (!verdict) {
        p=Math.min(1,p+33/ms,at??1);
        verdict=updateRound(game,p,state).verdict;
        if (verdict || p!==at) continue;
        tappedAt=p;
        verdict=tapRound(game,p,state);
        const before=structuredClone(state);
        guide=guideAfterTap(game,state,guide,p,verdict);
        assert.deepEqual(state,before);
        if (!verdict) assert.ok(guideVisible(guide,p,tappedAt),game.id);
        at=guide?.at;
        if (at!=null) {
          assert.ok(at>p);
          assert.ok(!guideVisible(guide,at+0.01,tappedAt));
        }
      }
      assert.equal(verdict,'win',game.id+' seed '+seed+' drift '+drift);
    }
  }
  assert.equal(seen.size,22);
});

test('a late handheld start shifts confirmation, but a missed bowl drops the unsafe cue', () => {
  for (const [id,drift] of [['retro-02',400],['w2-bowls',-1200]]) {
    const {game,state,ms,guide}=start(campaignStages.find(s=>s.game.id===id),7);
    const at=guide.at+drift/ms;
    assert.equal(updateRound(game,at,state).verdict,null);
    const verdict=tapRound(game,at,state);
    assert.equal(verdict,null);
    const next=guideAfterTap(game,state,guide,at,verdict);
    if (id==='w2-bowls') assert.equal(next,null);
    else {
      assert.ok(Math.abs(next.at-guide.remaining[0]-drift/ms)<1e-8);
      assert.equal(updateRound(game,next.at,state).verdict,null);
      assert.equal(tapRound(game,next.at,state),'win');
    }
  }
});

test('the third attempt still gives only the opening action, and terminal taps never issue another cue', () => {
  const {game,state,guide}=start(campaignStages[1],7);
  const first=openingGuide(game,state,2);
  assert.equal(guideAfterTap(game,state,first,first.at,null),null);
  for (const verdict of ['win','lose']) assert.equal(guideAfterTap(game,state,guide,guide.at,verdict),null);
});

test('an extra contact during recovery keeps the next usable cue and the round can still be won', () => {
  for (const n of [27,28,29,30,31,35,38]) {
    for (let seed=0; seed<32; seed++) {
      const {game,state,guide} = start(campaignStages[n-1],seed);
      updateRound(game,guide.at,state);
      const first = playTap(game,guide.at,state,guide);
      assert.equal(first.ignored,false);
      assert.ok(first.guide?.at,game.id);
      const extra = guide.at + 0.01;
      updateRound(game,extra,state);
      const second = playTap(game,extra,state,first.guide);
      assert.equal(second.ignored,true,game.id);
      assert.deepEqual(second.guide,{...first.guide,after:extra});
      assert.ok(guideVisible(second.guide,extra,extra));
      let p=extra, next=second.guide, verdict;
      while (!verdict && p<1) {
        p=Math.min(1,p+0.01,next?.at??1);
        verdict=updateRound(game,p,state).verdict;
        if (!verdict && p===next?.at) {
          const action=playTap(game,p,state,next);
          verdict=action.verdict;
          next=action.guide;
        }
      }
      assert.equal(verdict,'win',game.id+' seed '+seed);
    }
  }
});
