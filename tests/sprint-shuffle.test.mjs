import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages } from '../pages/index/campaign-route.js';
import { randomRoundSeed, roundRandom } from '../pages/index/round-order.js';
import { getSprintBlock, sprintBlockProfile, sprintDeck } from '../pages/index/sprint-course.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

const seeds = [0, 1, 20261208, 0x80000000, 0xffffffff];
const campaignRounds = new Set(campaignStages);
const sampleBlocks = 18;
const ids = stages => stages.map(({ game }) => game.id);
const route = block => block.stages.map(stage => campaignStages.indexOf(stage));

test('a seeded route is reproducible regardless of query order and other runs', () => {
  const order = [1, 2, 3, 18, 19, 20, 37, 38, 64];
  for (const seed of seeds) {
    const expected = new Map(order.map(index => [index, route(getSprintBlock(index, seed))]));
    for (const index of [...order].reverse()) {
      getSprintBlock(index, `${seed}:another-run`);
      assert.deepEqual(route(getSprintBlock(index, seed)), expected.get(index), `seed ${seed}, block ${index}`);
    }
  }
  assert.equal(new Set(seeds.map(seed => route(getSprintBlock(1, seed)).join(','))).size, seeds.length);
});

test('each block points to eleven distinct campaign microgames and one campaign Boss', () => {
  for (const seed of seeds) {
    for (let index = 0; index < sampleBlocks; index++) {
      const block = getSprintBlock(index, seed);
      assert.equal(block.games.length, 11);
      assert.equal(block.rounds.length, 12);
      assert.equal(block.stages.length, 12);
      assert.equal(new Set(ids(block.stages)).size, 12, `seed ${seed}, block ${index}`);
      assert.ok(block.stages.slice(0, 11).every(stage => campaignRounds.has(stage) && !stage.game.campaignMotor));
      assert.ok(campaignRounds.has(block.stages.at(-1)) && block.stages.at(-1).game.campaignMotor);
      assert.deepEqual(block.rounds, [...block.games, block.boss]);
      block.stages.forEach(({ game }, roundIndex) => assert.equal(block.rounds[roundIndex], game));
    }
  }
});

test('each ordinary bag reaches every campaign microgame in the correct form before recycling', () => {
  const ordinary = campaignStages.filter(({ game }) => !game.campaignMotor);
  const firstBag = ordinary.filter(stage => stage.difficulty === 0);
  assert.equal(firstBag.length, 38);
  assert.deepEqual(sprintDeck, firstBag);
  const expected = ids(firstBag).sort();
  for (const seed of seeds) {
    const stream = Array.from({ length: sampleBlocks }, (_, index) => getSprintBlock(index, seed).stages.slice(0, 11)).flat();
    for (let bag = 0; (bag + 1) * firstBag.length <= stream.length; bag++) {
      const stages = stream.slice(bag * firstBag.length, (bag + 1) * firstBag.length);
      assert.deepEqual(ids(stages).sort(), expected, `seed ${seed}, microgame bag ${bag}`);
      assert.ok(stages.every(stage => stage.difficulty === Math.min(bag, 2)));
    }
    assert.deepEqual(new Set(stream.slice(0, ordinary.length)), new Set(ordinary));
  }
});

test('round layout seeds use the full unsigned range and reproduce their random stream', () => {
  const variantSeeds = [0, 1, 0x7fffffff, 0x80000000, 0x80000001, 0xffffffff];
  const seeds = variantSeeds.map(value => randomRoundSeed(() => value / 0x100000000));
  assert.deepEqual(seeds, variantSeeds);
  const sample = seed => {
    const random = roundRandom('moon', seed);
    return Array.from({ length: 4 }, () => random());
  };
  const samples = seeds.map(sample);
  assert.equal(new Set(samples.map(sample => JSON.stringify(sample))).size, variantSeeds.length);
  assert.deepEqual(seeds.map(sample), samples);
});

test('every ordinary campaign form keeps its seeded solution when the challenge clock accelerates', () => {
  for (const stage of campaignStages.filter(({ game }) => !game.campaignMotor)) {
    const { game } = stage;
    const { speed, ...profile } = sprintBlockProfile(80, stage);
    const deadline = profile.duration / speed;
    for (let seed = 0; seed < 128; seed++) {
      const state = createRoundState(game, roundRandom(game.id, seed), profile);
      const taps = game.demo(state);
      const presses = taps.map(progress => progress * deadline);
      let verdict = null, next = 0;
      for (let elapsed = 0; !verdict; elapsed = Math.min(deadline, elapsed + 17 / speed, presses[next] ?? deadline)) {
        const progress = elapsed / deadline;
        verdict = updateRound(game, progress, state).verdict;
        if (verdict || elapsed === deadline) break;
        if (elapsed === presses[next]) {
          verdict = tapRound(game, progress, state);
          next++;
        }
      }
      assert.equal(verdict, 'win', `${game.id}, form ${stage.difficulty}, seed ${seed}`);
    }
  }
});
