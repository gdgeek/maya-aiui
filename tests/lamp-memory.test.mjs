import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

const stage = campaignStages.find(({ game }) => game.id === 'iq-02');
const { game } = stage;
const make = (seed, rules = game) => createRoundState(rules, roundRandom(game.id,seed),
  { tier:stage.tier, duration:stage.duration, roundSeed:seed });

test('memory lamps cover every single and paired repair, with time to react and settle', () => {
  const layouts = new Set();
  for (let seed=0; seed<96; seed++) {
    const initial = make(seed);
    assert.deepEqual(make(seed), initial);
    const changed = initial.answer.flatMap((v,i) => v===initial.original[i] ? [] : [i]);
    layouts.add(changed.join(''));
    assert.match(game.instruction(initial), changed.length===1 ? /一盏/ : /两盏/);
    assert.equal(game.hint(0,initial),'跟着念　'+(initial.original[0]?'亮':'灭'));
    for (const drift of [-240,0,240]) {
      const s = structuredClone(initial);
      const taps = game.demo(s);
      assert.equal(taps.length, changed.length);
      assert.equal(game.hint(s.open,s),'框里变了才点');
      let at;
      for (const [i,p] of taps.entries()) {
        at = p + drift/stage.duration;
        assert.equal(updateRound(game,at,s).verdict, null);
        assert.equal(tapRound(game,at,s), null);
        const feedback = updateRound(game,at,s);
        assert.equal(feedback.verdict, null);
        assert.match(feedback.hint, i===taps.length-1 ? /停手/ : /还要改一盏/);
      }
      assert.deepEqual(s.answer, s.original);
      assert.equal(updateRound(game,at+355/stage.duration,s).verdict,'win');
    }
  }
  assert.deepEqual([...layouts].sort(), ['0','01','02','1','12','2']);
});

test('a mistaken toggle is reversible until the frame leaves, then the hint names only the first missed lamp', () => {
  const s = make(3); // middle and right
  const first = s.open + (1-s.open)/6;
  tapRound(game,first,s);
  assert.equal(game.hint(first,s),'再点改回');
  assert.equal(updateRound(game,first+0.02,s).verdict,null);
  tapRound(game,first+0.04,s);
  assert.match(game.hint(first,s),/两盏/);
  const [middle,right] = game.demo(s);
  assert.equal(updateRound(game,middle,s).verdict,null);
  assert.equal(updateRound(game,right,s).verdict,'lose');
  assert.match(game.retryHint(s),/^刚才第二盏要[亮灭]，框到时点$/);
});

test('the illustrated sprint stencil retains the ranked single toggle and original timing', () => {
  const raw = stage.chapter.games.find(g => g.id === game.id);
  const ranked = sprintGamePresentation(raw,stage);
  for (let seed=0; seed<32; seed++) {
    const s = make(seed,ranked);
    assert.deepEqual(s,make(seed,raw));
    assert.equal(ranked.demo(s).length,1);
    assert.equal(s.hideAnswer,undefined);
    assert.equal(ranked.solved,undefined);
    assert.equal(ranked.failed,raw.failed);
  }
});
