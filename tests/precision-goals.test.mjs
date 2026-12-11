import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages } from '../pages/index/catalog.js';
import { precisionGoal } from '../pages/index/precision-goals.js';

test('both weekly tickets fit every precision instruction and omit non-upgradable stages', () => {
  const counts = [0, 0];
  campaignStages.forEach(({game}, index) => {
    const goal = precisionGoal(game);
    if (!game.precisionTip) {
      assert.equal(goal, '', game.id);
      return;
    }
    assert.equal(typeof game.perfect, 'function', game.id);
    assert.match(goal, /^[\u4e00-\u9fff，、]{1,12}$/u, game.id);
    if (Array.from(game.precisionTip).length <= 12) assert.equal(goal, game.precisionTip, game.id);
    counts[index < 20 ? 0 : 1]++;
  });
  assert.deepEqual(counts, [16, 19]);
});

test('short cues retain first-pass, no-extra-tap and late visual distinctions', () => {
  for (const [number, cue] of [
    [7, /只.*错.*一次/], [8, /最后.*管心黑星/], [11, /首次睁眼/], [13, /初闪.*再点/],
    [22, /两下.*再亮/], [29, /双箭头.*最多三下/], [30, /后两口.*闪星/],
    [32, /只在双箭头亮星/], [37, /箱身.*星/], [39, /拍面.*黑星/],
  ]) assert.match(precisionGoal(campaignStages[number - 1].game), cue);
  assert.equal(precisionGoal({id:'w2-cart'}), '');
  assert.equal(precisionGoal(null), '');
});
