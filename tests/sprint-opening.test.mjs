import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters, stageCount } from '../pages/index/catalog.js';
import { campaignStages } from '../pages/index/campaign-route.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, playTap } from '../pages/index/round-runtime.js';
import { sprint } from '../pages/index/sprint.js';
import { getSprintBlock, sprintBlockProfile } from '../pages/index/sprint-course.js';

const opening = getSprintBlock(0);
const openingRound = (id, roundSeed = 0) => {
  const stage = opening.stages.find(stage => stage.game.id === id);
  assert.ok(stage, id);
  const { game } = stage;
  const profile = { ...sprintBlockProfile(0, stage), roundSeed };
  const state = createRoundState(game, roundRandom(game.id, roundSeed), profile);
  return { game, profile, state };
};

test('the ranked opening uses the first eleven campaign stages and the first campaign Boss for every seed', () => {
  assert.equal(sprint.id, 'sprint-04');
  assert.equal(sprint.lives, 3);
  for (const seed of [0, 1, 20261208, 0xffffffff]) {
    const block = getSprintBlock(0, seed);
    const stages = [...campaignStages.slice(0, 11), campaignStages[19]];
    block.stages.forEach((stage, index) => assert.equal(stage, stages[index]));
    assert.equal(block.stages.length, stages.length);
  }
  assert.equal(stageCount, 213);
  assert.equal(chapters.reduce((sum, chapter) => sum + chapter.games.length, 0), 204);
});

test('the opening uses the campaign mail layout and the same successful press', () => {
  const { game, profile, state } = openingRound('moon');
  assert.equal(profile.tier, 0);
  assert.equal(game.tap(0.05, state), null);
  assert.equal(game.tap(state.center, state), 'win');
  assert.match(game.instruction(state), /信封变白/);
});

test('the opening lamp uses the campaign cue, requires two taps and shortens the wait after the first', () => {
  for (const roundSeed of [0, 1, 32768, 0xffffffff]) {
    const { game, profile, state } = openingRound('lamp-blanket', roundSeed);
    const [firstTap, secondTap] = game.demo(state);
    const before = state.phaseStarts[1];
    assert.equal(profile.openingLesson, 'two-tap');
    assert.equal(game.instruction(state), '灯亮一次，点一次');
    assert.equal(game.timeout(state), false);
    assert.equal(playTap(game, 0.01, state).ignored, true);
    assert.equal(playTap(game, firstTap, state).verdict, null);
    assert.equal(state.completed, 1);
    assert.equal(state.phaseStarts[1], Math.min(before, firstTap + state.blanketGap));
    assert.equal(playTap(game, firstTap + 0.01, state).ignored, true);
    assert.equal(playTap(game, secondTap, state).verdict, 'win');
  }
});

test('the campaign stamp gate in the opening teaches waiting through the first early press', () => {
  const { game, profile } = openingRound('strange-01');
  const match = createRoundState(game, () => 0, profile);
  assert.equal(match.left, match.right);
  assert.match(game.instruction(match), /一样就点/);
  assert.equal(playTap(game, match.reveal - 0.01, match).ignored, true);
  assert.equal(playTap(game, match.reveal + 0.10, match).verdict, 'win');
  assert.equal(game.timeout(match), false);
  const different = createRoundState(game, () => 0.99, profile);
  assert.notEqual(different.left, different.right);
  assert.equal(game.timeout(different), true);
  assert.equal(game.tap(different.reveal + 0.10, different), 'lose');
});

test('each opening game and its Boss vary their seeded layouts', () => {
  const seeds = Array.from({ length: 32 }, (_, index) => index);
  for (const game of opening.rounds) {
    const layouts = seeds.map(seed => {
      const { state, profile } = openingRound(game.id, seed);
      assert.equal(state.duration, profile.duration);
      const { roundSeed: _roundSeed, ...layout } = state;
      return JSON.stringify(layout);
    });
    assert.ok(new Set(layouts).size > 1, game.id);
    assert.deepEqual(openingRound(game.id, 1).state, openingRound(game.id, 1).state, game.id);
  }
});

test('fast matching rounds leave time for confirmation after the match', () => {
  const game = chapters.find(chapter => chapter.id === 'retro').games.find(game => game.id === 'retro-04');
  let lastSlotUsed = false;
  for (let roundSeed = 0; roundSeed < 32; roundSeed++) {
    const layout = duration => game.create(roundRandom(game.id, roundSeed), { tier: 2, duration, roundSeed });
    assert.ok(layout(2650).checks.every(task => task.slot < task.order.length - 1));
    lastSlotUsed ||= layout(7200).checks.some(task => task.slot === task.order.length - 1);
  }
  assert.ok(lastSlotUsed);
});
