import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters, stageCount } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { sprint, sprintPool } from '../pages/index/sprint.js';
import { getSprintBlock, sprintBlockProfile } from '../pages/index/sprint-course.js';

const catalog = chapters.flatMap(chapter => [...chapter.games, chapter.boss]);
const sprintCatalog = chapters.flatMap(sprintPool);

test('the first score round teaches familiar games at the beginner tier', () => {
  assert.deepEqual(sprint.rounds.slice(0, 4).map(game => game.id), ['moon', 'monday', 'bill-pop', 'tune']);
  assert.equal(sprint.rounds.length, 12);
  assert.equal(sprint.boss.id, 'boss');
  for (const [index, game] of sprint.rounds.entries()) {
    const profile = sprintBlockProfile(0, index, game, game === sprint.boss);
    assert.equal(profile.tier, 0);
    assert(profile.duration >= 3600);
  }
  const moonState = sprint.games[0].create(roundRandom('moon', sprint.id), { tier: 0 });
  assert.equal(sprint.games[0].tap(0.05, moonState), null);
  assert.equal(sprint.games[0].tap(moonState.center, moonState), 'win');
});

test('every microgame has three different setups before timing is applied', () => {
  assert.equal(stageCount, 213);
  assert.equal(new Set(catalog.map(game => game.id)).size, stageCount);
  for (const game of [...new Set([...catalog, ...sprintCatalog])]) {
    const forms = [0, 1, 2].map(tier => {
      const state = game.create(roundRandom(game.id, 'form-check'), { tier, difficulty: tier / 2, duration: 4600 });
      return JSON.stringify(state, (key, value) =>
        ['tier', 'difficulty', 'duration'].includes(key) ? undefined : value);
    });
    assert.equal(new Set(forms).size, 3, game.id);
  }
});

test('early returns teach the next forms and the endless route reaches every tier', () => {
  const returnSlots = [2, 5, 8];
  const played = new Map([...sprintCatalog, ...chapters.map(chapter => chapter.boss)].map(game => [game.id, new Set()]));
  const intermediateReturns = new Set();
  const sampleBlocks = Math.max(85, 5 + Math.ceil(sprintCatalog.length * 3 / 8));
  for (let blockIndex = 0; blockIndex < sampleBlocks; blockIndex++) {
    const block = getSprintBlock(blockIndex, 0x8abc1234);
    assert.equal(block.rounds.length, 12);
    assert.equal(new Set(block.rounds.map(game => game.id)).size, 12);
    if (blockIndex >= 1 && blockIndex <= 3) {
      for (const index of returnSlots) {
        assert.ok(sprint.games.some(game => game.id === block.games[index].id));
        if (blockIndex < 3) intermediateReturns.add(block.games[index].id);
        else assert.ok(intermediateReturns.has(block.games[index].id), 'hard returns must have an intermediate lesson first');
        const profile = sprintBlockProfile(blockIndex, index, block.games[index], false);
        assert.equal(profile.tier, blockIndex === 3 ? 2 : 1);
      }
    }
    for (const [index, game] of block.rounds.entries()) {
      const profile = sprintBlockProfile(blockIndex, index, game, game === block.boss);
      assert.equal(profile.difficulty, profile.tier / 2);
      played.get(game.id).add(profile.tier);
    }
  }
  for (const [id, tiers] of played) assert.equal(tiers.size, 3, id);
});
