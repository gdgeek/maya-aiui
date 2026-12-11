import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignDuration, campaignStages } from '../pages/index/catalog.js';
import { observationHint } from '../pages/index/guide-observation.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, drawRound, guideLabel, openingGuide, roundInstruction } from '../pages/index/round-runtime.js';

const boundaries = new Map([
  ['strange-01', 'reveal'], ['strange-12', 'reveal'], ['iq-01', 'open'], ['iq-04', 'checkAt'],
  ['iq-02', 'open'], ['iq-03', 'open'],
]);

test('retry observation ends with the public reveal, leaving time for the earliest target', () => {
  for (const [id, key] of boundaries) {
    const stage = campaignStages.find(entry => entry.game.id === id);
    const {game, tier, duration, openingLesson} = stage;
    const byInstruction = new Map(), answers = new Set();
    for (let seed = 1; seed <= 256; seed++) {
      const state = createRoundState(game, roundRandom(id, seed),
        {tier, duration, openingLesson, difficulty:tier/2, roundSeed:seed});
      const end = state[key], instruction = roundInstruction(game, state);
      const hint = observationHint(id, state, 0);
      assert.ok(hint && !hint.includes('菱形'), id);
      assert.equal(observationHint(id, state, 1, true), hint, id);
      assert.equal(observationHint(id, state, end - 1e-6), hint, id);
      assert.equal(observationHint(id, state, end), '', id);
      assert.equal(observationHint(id, state, 1), '', id);
      if (!byInstruction.has(instruction)) byInstruction.set(instruction, {end, hint});
      assert.deepEqual({end, hint}, byInstruction.get(instruction), id);
      const {at} = openingGuide(game, state, 2);
      answers.add(at);
      if (at != null) assert.ok((at - end) * campaignDuration(stage, 2, 0, state) >= 600, id);
    }
    assert.ok(answers.size > 1, id);
    if (key !== 'open') assert.ok(answers.has(null), 'also cover a no-tap answer');
  }
});

test('other games keep their existing guidance', () => {
  for (const {game} of campaignStages) if (!boundaries.has(game.id)) {
    assert.equal(observationHint(game.id, {}, 0, true), '');
    assert.equal(observationHint(game.id, {}, 0.1), '');
  }
});

test('all campaign retries keep timing and early-tap feedback off the countdown',()=>{
  for(const stage of campaignStages.filter(s=>!s.game.endless)) for(let seed=0;seed<8;seed++) {
    const {game,tier,duration,openingLesson}=stage;
    const state=createRoundState(game,roundRandom(game.id,seed),{tier,duration,openingLesson,roundSeed:seed});
    const guide=openingGuide(game,state,3);
    function strip(p,extras) {
      const marks=[];
      const ctx=new Proxy({},{get:(obj,key)=>obj[key] ?? ((...args)=>{
        if(key==='fillRect' && args[1]===86 && args[3]===2) marks.push([obj.fillStyle,...args]);
      })});
      drawRound(ctx,game,p,state,{duration,quietTimer:true,centerTimer:true,...extras});
      return marks;
    }
    for(const p of [.06,guide.at??.5]) {
      const plain=strip(p,{});
      assert.deepEqual(strip(p,{guide}),plain,game.id);
      assert.deepEqual(strip(p,{guide:{...guide,after:p},tappedAt:p,ignored:true}),plain,game.id);
      assert.doesNotMatch(guideLabel(game,state,guide,p,null),/菱形|白条/);
    }
    if(game.id==='strange-01') {
      assert.equal(guideLabel(game,state,guide,state.reveal-.001,null),'等翻牌，先比两个章');
      assert.equal(guideLabel(game,state,guide,state.reveal,null),state.truth?'同章，点一下':'不同，不用点');
    }
  }
});
