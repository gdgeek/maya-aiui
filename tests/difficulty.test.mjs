import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters, stageCount } from '../pages/index/catalog.js';
import { campaignStages } from '../pages/index/campaign-route.js';
import { roundRandom } from '../pages/index/round-order.js';
import { sprintBlockProfile, sprintBlockProgress, sprintBlockSpeed } from '../pages/index/sprint-course.js';

const catalog = chapters.flatMap(chapter => [...chapter.games, chapter.boss]);
const extended = chapters.flatMap(chapter => chapter.sprintOnly || []);

test('every microgame has three different setups before timing is applied', () => {
  assert.equal(stageCount, 213);
  assert.equal(new Set(catalog.map(game => game.id)).size, stageCount);
  for (const game of [...catalog, ...extended]) {
    const forms = [0, 1, 2].map(tier => {
      const state = game.create(roundRandom(game.id, 'form-check'), { tier, difficulty: tier / 2, duration: 4600 });
      return JSON.stringify(state, (key, value) =>
        ['tier', 'difficulty', 'duration'].includes(key) ? undefined : value);
    });
    assert.equal(new Set(forms).size, 3, game.id);
  }
});

test('challenge speed grows after every block while preserving the campaign simulation duration', () => {
  const blocks = [0, 1, 2, 5, 6, 80, Number.MAX_SAFE_INTEGER];
  for (const stage of campaignStages) {
    const { game, tier, openingLesson } = stage;
    let previousDeadline = Infinity;
    for (const index of blocks) {
      const profile = sprintBlockProfile(index, stage);
      const speed = sprintBlockSpeed(index);
      const duration = Math.max(stage.duration, game.minimumDuration ?? 0);
      const deadline = profile.duration / speed;
      const label = `${game.id}, form ${stage.difficulty}, block ${index}`;
      assert.equal(speed, 1 + 0.04 * index, label);
      assert.equal(profile.speed, speed, label);
      assert.equal(profile.duration, duration, label);
      assert.ok(deadline > 0 && deadline < previousDeadline, label);
      previousDeadline = deadline;
      assert.equal(profile.tier, tier, label);
      assert.equal(profile.difficulty, tier / 2, label);
      assert.equal(profile.openingLesson, openingLesson, label);
    }
  }
  for (let index = 0; index <= 80; index++) {
    assert.deepEqual(sprintBlockProgress(index), { lap: Math.floor(index / 2) + 1, stage: index % 2 + 1 });
  }
});
