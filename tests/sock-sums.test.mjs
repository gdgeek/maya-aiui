import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';

const stage = weekOneStages.find(({game}) => game.id === 'reality-02');
const { game } = stage;
const make = (seed, source = game) => source.create(roundRandom(game.id, seed), stage);
const center = i => 0.08 + (i + 0.5) * 0.92 / 3;

test('the clothesline offers all twelve orders, each with exactly one way to fill four spaces', () => {
  const layouts = new Set();
  for (let seed = 0; seed < 128; seed++) {
    const state = make(seed);
    assert.deepEqual(state, make(seed));
    const sizes = state.batches;
    layouts.add(sizes.join(''));
    const solutions = [];
    for (let mask = 0; mask < 8; mask++) {
      const selected = [0,1,2].filter(i => mask & (1 << i));
      if (selected.reduce((sum,i) => sum + sizes[i], 0) === 4) solutions.push(selected);
    }
    assert.equal(solutions.length, 1);
    const [pair] = solutions;
    assert.deepEqual(game.demo(state).map(p=>Math.floor((p-.08)*3/.92)),pair);
    for (const shift of [-0.09,0,0.09]) {
      const round = make(seed);
      const [first, second] = pair.map(i => center(i) + shift);
      assert.equal(updateRound(game,first,round).verdict,null);
      assert.equal(tapRound(game,first,round),null);
      assert.equal(tapRound(game,first,round),null, 'the same group cannot be collected twice');
      assert.equal(round.total,sizes[pair[0]]);
      assert.match(game.hint(first,round),new RegExp('还差'+sizes[pair[1]]+'只'));
      assert.equal(updateRound(game,second,round).verdict,null);
      assert.equal(tapRound(game,second,round),'win');
      assert.equal(round.total,4);
    }
  }
  assert.deepEqual([...layouts].sort(), ['122','123','132','212','213','221','223','231','232','312','321','322']);
});

test('an impossible basket closes promptly and explains the actual two groups', () => {
  for (let seed = 0; seed < 32; seed++) {
    const state = make(seed);
    const taps = game.demo(state);
    const skip = [0,1,2].find(i => !taps.some(p=>Math.abs(p-center(i))<.92/6));
    const pair = state.batches.filter((_,i) => i !== skip);
    const advice = '刚才是'+pair[0]+'＋'+pair[1];
    // If the decoy comes last, correct play has already ended the round.
    if (skip < 2) {
      if (skip === 1) assert.equal(tapRound(game,taps[0],state),null);
      const p = center(skip);
      const result = tapRound(game,p,state) || updateRound(game,p,state).verdict;
      assert.equal(result,'lose');
      assert.equal(game.retryHint(state),'收错了，'+advice);
    }
    const missed = make(seed);
    assert.equal(updateRound(game,taps[1],missed).verdict,'lose');
    assert.equal(game.retryHint(missed),'漏了，'+advice);
  }
});

test('ranked laundry keeps the original two pairs and one decoy', () => {
  const source = stage.chapter.games.find(entry => entry.id === game.id);
  const ranked = sprintGamePresentation(source,stage);
  for (let seed = 0; seed < 48; seed++) {
    const state = make(seed,ranked);
    assert.deepEqual(state,make(seed,source));
    assert.deepEqual([...state.batches].sort(),[2,2,3]);
  }
});
