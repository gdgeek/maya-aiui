import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

function make({ game, tier, duration, openingLesson }, seed) {
  return createRoundState(game, roundRandom(game.id, seed),
    { tier, duration, openingLesson, difficulty: tier / 2, roundSeed: seed });
}

function play(game, initial, taps) {
  const state = structuredClone(initial);
  let p = 0, verdict;
  for (const at of taps) {
    if (at < p || at >= 1) return 'invalid';
    p = at;
    verdict = updateRound(game, p, state).verdict || tapRound(game, p, state);
    if (verdict) break;
  }
  while (!verdict && p < 1) {
    p = Math.min(1, p + 0.025);
    verdict = updateRound(game, p, state).verdict;
  }
  if (verdict !== 'win') return 'loss';
  if (game.perfect(p,state)) return 'precise';
  const review = game.precisionReview(p,state);
  assert.ok(review && !/undefined|NaN|第0|第-/.test(review), game.id + ' ' + review);
  return 'ordinary';
}

for (const stage of campaignStages.filter(stage => stage.game.precisionTip)) {
  const { game, duration } = stage;
  test(game.id + ' teaches a precise route with room for ordinary input jitter', () => {
    const patterns = new Set();
    for (let seed = 0; seed < 32; seed++) {
      const state = make(stage, seed);
      const taps = game.demo(state);
      patterns.add(taps.map(p => p.toFixed(2)).join(','));
      assert.equal(play(game, state, taps), 'precise', 'seed ' + seed);
      for (let i = 0; i < taps.length; i++) {
        for (const ms of [-60,60]) {
          const shifted = [...taps];
          shifted[i] += ms / duration;
          assert.match(play(game, state, shifted), /^(precise|ordinary)$/, 'seed ' + seed + ', tap ' + i + ', shift ' + ms);
        }
      }
    }
    assert.ok(patterns.size > 1, 'the demonstration adapts to the seed');
  });
}

test('the retro machines distinguish a clean pair from a late but valid confirmation', () => {
  for (const stage of campaignStages.slice(10,13)) {
    const {game,duration} = stage;
    for (let seed=0; seed<32; seed++) {
      const state = make(stage,seed);
      const [a,b] = game.demo(state);
      let late;
      if (game.id === 'retro-02') late = [a,b+500/duration];
      if (game.id === 'retro-03') late = [a,b+state.slots*state.dwell/duration];
      if (game.id === 'retro-04') {
        const lock = (state.slot+0.6)/state.order.length;
        late = [lock,lock+0.07];
      }
      assert.equal(play(game,state,late),'ordinary',game.id);
    }
  }
});

test('every melody uses the same short cue and names the current beat', () => {
  const stage = campaignStages[18];
  for (let seed=0; seed<64; seed++) {
    const state = make(stage,seed);
    assert.equal(stage.game.instruction(state),'记两声，白铃图案对就点');
    assert.equal(stage.game.hint(0,state),'记第一声');
    assert.equal(stage.game.hint(state.reveal/2,state),'记第二声');
    assert.equal(stage.game.hint(state.open,state),'第一声，一样就点');
  }
});
