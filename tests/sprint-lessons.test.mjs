import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages } from '../pages/index/campaign-route.js';
import { getSprintBlock, sprintBlockProfile } from '../pages/index/sprint-course.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';
import { visibleFinaleTap } from './helpers/campaign-finale-bot.mjs';

const bosses = campaignStages.filter(({ game }) => game.campaignMotor);

test('the challenge alternates the campaign Bosses, visits every variant and then keeps the hardest goals', () => {
  for (const seed of [0, 1, 20261209, 0xffffffff]) {
    for (let index = 0; index < 12; index++) {
      const block = getSprintBlock(index, seed);
      const expected = bosses[2 * Math.min(2, Math.floor(index / 2)) + index % 2];
      assert.equal(block.stages.at(-1), expected, `seed ${seed}, block ${index}`);
      assert.equal(block.boss, expected.game);
      assert.equal(block.boss.endless, undefined);
    }
  }
});

test('all six Boss variants use their original simulation duration and the challenge speed', () => {
  for (let blockIndex = 0; blockIndex < bosses.length; blockIndex++) {
    const block = getSprintBlock(blockIndex);
    const stage = block.stages.at(-1);
    const { game } = stage;
    const { speed, ...profile } = sprintBlockProfile(blockIndex, stage);
    const deadline = profile.duration / speed;
    for (const seed of [0, 65, 423799260]) {
      const state = createRoundState(game, roundRandom(game.id, seed), profile);
      assert.equal(state.duration, stage.duration);
      let since = null, lastTap = -Infinity, verdict = null, taps = 0;
      const frame = 25 / speed;
      for (let ms = 0; ms <= deadline && !verdict; ms += frame) {
        const progress = ms / deadline;
        verdict = updateRound(game, progress, state).verdict;
        if (verdict) break;
        if (!visibleFinaleTap(game, progress, state)) {
          since = null;
          continue;
        }
        since ??= ms;
        if (ms - since < 240 / speed || ms - lastTap < 180 / speed) continue;
        verdict = tapRound(game, progress, state);
        since = null;
        lastTap = ms;
        taps++;
      }
      const info = `${game.id}, variant ${stage.difficulty}, seed ${seed}`;
      assert.equal(verdict, 'win', info);
      assert.ok(taps > 0, info);
      assert.equal(state.ended, null, info);
    }
  }
});
