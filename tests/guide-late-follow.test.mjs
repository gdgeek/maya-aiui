import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignDuration, campaignStages } from '../pages/index/catalog.js';
import { observationHint } from '../pages/index/guide-observation.js';
import { roundRandom } from '../pages/index/round-order.js';
import {
  createRoundState, extendGuide, guideVisible, openingGuide, playTap, renewGuide, updateRound,
} from '../pages/index/round-runtime.js';

// Follow only the target that was actually shown. A new visible diamond
// redirects the planned tap. Hiding the old one cannot cancel a tap in flight.
function follow(stage, seed, host, lagMs) {
  const { game, tier, duration, openingLesson } = stage;
  const state = createRoundState(game, roundRandom(game.id, seed),
    { tier, duration, openingLesson, difficulty:tier/2, roundSeed:seed });
  const misses = 3, clock = campaignDuration(stage, misses);
  const extend = (guide, p) => extendGuide(game, state, guide, p, misses, clock);
  let guide = extend(openingGuide(game, state, misses), 0);
  let tappedAt = null, target = null, due = Infinity, redirects = 0;
  function observe(p) {
    if (!guideVisible(guide, p, tappedAt) || guide.at == null || guide.at === target) return;
    if (observationHint(game.id, state, p)) return;
    if (due !== Infinity) redirects++;
    target = guide.at;
    due = lagMs === 'last' ? guide.until : target + lagMs / clock;
    assert.ok(due > p, 'only act on future targets');
  }
  function frame(p) {
    const { verdict } = updateRound(game, p, state);
    if (!verdict && guide?.repeat && (host === 'web' || !guideVisible(guide, p, tappedAt))) {
      const next = renewGuide(game, state, guide, p);
      if (next !== guide) guide = extend(next, p);
    }
    return verdict;
  }
  observe(0);
  for (let p = 0; p < 1;) {
    p = Math.min(1, p + 32 / clock, due);
    const press = p === due;
    // The browser advances the scene on contact. The glasses deliver the
    // press directly between draws. A contact cannot see the next paint yet.
    if (!press || host === 'web') {
      const verdict = frame(p);
      if (verdict) return { verdict, redirects };
    }
    if (press) {
      const result = playTap(game, p, state, guide);
      if (result.verdict) return { verdict:result.verdict, redirects };
      tappedAt = p;
      due = Infinity;
      target = null;
      guide = extend(result.guide, p);
    }
    observe(p);
  }
  return { verdict:null, redirects };
}

test('a 50 ms reaction does not send players chasing the pipe, gates, charge, lamps or cloth', () => {
  for (const n of [8,14,15,18,22]) for (const host of ['web','glasses']) {
    for (let seed = 1; seed <= 64; seed++) {
      assert.deepEqual(follow(campaignStages[n-1], seed, host, 50),
        { verdict:'win', redirects:0 }, host+' level '+n+' seed '+seed);
    }
  }
});

test('a slower response can finish the same moving plans without chasing replacement diamonds',()=>{
  for(const n of [8,14,15,18,22]) for(const host of ['web','glasses']) {
    for(let seed=0;seed<128;seed++) for(const lag of [225,320]) {
      assert.deepEqual(follow(campaignStages[n-1],seed,host,lag),
        {verdict:'win',redirects:0},host+' level '+n+' seed '+seed+' lag '+lag);
    }
  }
});

test('the extra reaction beat stops at an unsafe sample even when a later opening is reachable',()=>{
  const state={duration:5000},guide={at:.2,repeat:true};
  const pressed=[];
  const g={
    retryPlan:()=>({at:.6}),
    tap(p){pressed.push(p);return p>.247 && p<.257?'lose':'win';},
  };
  const timed=extendGuide(g,state,guide,0,3,5000);
  assert.equal(timed.until,.2+200/5000);
  assert.equal(pressed.length,6);
  assert.equal(guideVisible(timed,.25,null),false);
  assert.equal(guideVisible(timed,.26,null),false);
  // A planner that leaves the current window alone needs no extra
  // rehearsals. The same applies to single-window games without a planner.
  for(const retryPlan of [()=>undefined,undefined]) {
    pressed.length=0;
    assert.equal(extendGuide({...g,retryPlan},state,guide,0,3,5000).until,.2+160/5000);
    assert.equal(pressed.length,4);
  }
});

test('both hosts can finish every ordinary fourth attempt one frame early, late or at the promised limit', () => {
  for (const stage of campaignStages) {
    if (stage.game.endless) continue;
    for (const host of ['web','glasses']) for (let seed = 1; seed <= 12; seed++) {
      for (const lag of [-32,32,'last']) {
        assert.equal(follow(stage, seed, host, lag).verdict, 'win',
          host+' '+stage.game.id+' seed '+seed+' lag '+lag);
      }
    }
  }
});

test('stop at the first unsafe delay, never test on the live state or repeat probes on redraw',()=>{
  const state={duration:4000,presses:0}, guide={at:.5};
  let probes=0;
  const game={tap(p,copy) {
    probes++;
    copy.presses++;
    // A later crossing must not bridge the unsafe gap at +120 ms.
    return p>.52 && p<.53 ? 'lose' : 'win';
  }};
  assert.equal(extendGuide(game,state,guide,0,2,5000),guide);
  assert.equal(probes,0);
  const extended=extendGuide(game,state,guide,0,3,5000);
  assert.equal(extended.until,.516);
  assert.equal(guideVisible(extended,.516,null),true);
  assert.equal(guideVisible(extended,.517,null),false);
  assert.equal(extendGuide(game,state,extended,.1,3,5000),extended);
  assert.equal(probes,3);
  assert.equal(state.presses,0);
  assert.deepEqual(guide,{at:.5});
});
