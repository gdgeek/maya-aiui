import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters, stageCount } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { sprint, sprintProfile } from '../pages/index/sprint.js';
import { getSprintBlock, sprintBlockProfile, sprintBlockVariant } from '../pages/index/sprint-course.js';

const openingRound = id => {
  const index = sprint.rounds.findIndex(game => game.id === id);
  assert.notEqual(index, -1, id);
  const game = sprint.rounds[index];
  const profile = sprintProfile(index, game === sprint.boss);
  const state = game.create(roundRandom(game.id, sprint.id), profile);
  Object.assign(state, profile);
  return { game, profile, state };
};

test('the revised opening adds a judgment and prepares two taps before the boss without growing the catalog', () => {
  assert.equal(sprint.id, 'sprint-03');
  assert.equal(sprint.games.length, 11);
  assert.equal(sprint.rounds.at(-1), sprint.boss);
  assert.equal(new Set(sprint.rounds.map(game => game.id)).size, 12);
  assert.equal(stageCount, 213);
  assert.equal(chapters.reduce((sum, chapter) => sum + chapter.games.length, 0), 204);
  assert.deepEqual(sprint.games.slice(0, 4).map(game => game.id), ['moon', 'monday', 'bill-pop', 'tune']);
  assert.equal(sprint.games[6].id, 'lamp-blanket');
  assert.equal(sprint.games[7].id, 'strange-01');
  assert.equal(sprint.games.at(-1).id, 'recall');
});

test('the first three games still ignore premature taps and accept their real success windows', () => {
  for (const id of ['moon', 'monday', 'bill-pop']) {
    const { game, profile, state } = openingRound(id);
    assert.equal(profile.tier, 0);
    assert.equal(game.tap(0.01, state), null, `${id}: first early tap`);
    assert.equal(game.tap(0.05, state), null, `${id}: another early tap`);
    assert.equal(game.tap(state.center ?? state.reveal, state), 'win', id);
  }
});

test('the opening lamp teaches two distinct taps with forgiving, broad phases at tier zero', () => {
  for (const firstTap of [0.18, 0.32, 0.50]) {
    for (const secondTap of [0.58, 0.74, 0.96]) {
      const { game, profile, state } = openingRound('lamp-blanket');
      assert.equal(profile.tier, 0);
      assert.equal(profile.difficulty, 0);
      assert.equal(profile.openingLesson, 'two-tap');
      assert.ok(profile.duration >= 4500);
      assert.equal(game.instruction(state), '右边每亮一格点一次，共2次');
      assert.equal(game.tap(0.01, state), null, 'premature taps are safe');
      assert.equal(game.tap(firstTap, state), null, 'one tap does not clear both phases');
      assert.equal(game.timeout(state), false);
      assert.equal(game.tap(firstTap + 0.01, state), null, 'a duplicate tap cannot consume the next phase');
      assert.equal(state.completed, 1);
      assert.equal(game.tap(secondTap, state), 'win');
      assert.equal(game.timeout(state), true);
    }
  }
  const { game, state } = openingRound('lamp-blanket');
  assert.equal(game.timeout(state), false, 'doing nothing cannot clear the lesson');
  assert.equal(game.tap(0.75, state), 'lose', 'the second phase cannot substitute for a missed first tap');
});

test('the lamp lesson is confined to the opening rather than changing ordinary tier rules', () => {
  const lamp = openingRound('lamp-blanket').game;
  for (const tier of [0, 1, 2]) {
    const state = lamp.create(roundRandom(lamp.id, 'ordinary'), { tier, difficulty: tier / 2 });
    assert.equal(state.phaseStarts.length, tier + 1);
    assert.equal(state.practice, undefined);
    assert.equal(lamp.tap(0.01, state), 'lose');
  }
  for (let index = 0; index < sprint.rounds.length; index++) {
    if (sprint.rounds[index] === lamp) continue;
    assert.equal(sprintProfile(index, sprint.rounds[index] === sprint.boss).openingLesson, undefined);
  }
  for (let blockIndex = 1; blockIndex <= 12; blockIndex++) {
    const block = getSprintBlock(blockIndex, 12345);
    for (const [index, game] of block.rounds.entries()) {
      assert.equal(sprintBlockProfile(blockIndex, index, game, game === block.boss).openingLesson, undefined);
    }
  }
});

test('the introductory judgment rewards comparing stamps and waiting when they differ', () => {
  const { game, profile } = openingRound('strange-01');
  assert.equal(profile.tier, 0);
  assert.equal(game.instruction(game.create(() => 0, profile)), '两个印章一样才点');
  const matching = game.create(() => 0, profile);
  assert.equal(matching.left, matching.right);
  assert.equal(game.tap(matching.reveal - 0.01, matching), 'lose');
  assert.equal(game.tap(matching.reveal + 0.10, matching), 'win');
  assert.equal(game.timeout(matching), false, 'matching stamps require a tap');
  const different = game.create(() => 0.99, profile);
  assert.notEqual(different.left, different.right);
  assert.equal(game.tap(different.reveal + 0.10, different), 'lose');
  assert.equal(game.timeout(different), true, 'different stamps must be left alone');
});

test('opening layouts and lessons remain identical across new-run seeds and replay queries', () => {
  const snapshot = seed => {
    const block = getSprintBlock(0, seed);
    return block.rounds.map((game, index) => {
      const profile = sprintBlockProfile(0, index, game, game === block.boss);
      const state = game.create(roundRandom(game.id, sprintBlockVariant(0, seed)), profile);
      Object.assign(state, profile);
      return { id: game.id, instruction: game.instruction?.(state) || game.prompt, state };
    });
  };
  const expected = snapshot(0);
  for (const seed of [1, 20261209, 0x80000000, 0xffffffff]) {
    getSprintBlock(3, seed);
    assert.deepEqual(snapshot(seed), expected);
  }
  const { game, state } = openingRound(sprint.boss.id);
  assert.equal(game.tap(state.centers[0], state), null);
  assert.equal(game.timeout(state), false);
  assert.equal(game.tap(state.centers[1], state), 'win');
});
