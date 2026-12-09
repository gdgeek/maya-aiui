import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters } from '../pages/index/catalog.js';
import { randomRoundSeed, roundRandom } from '../pages/index/round-order.js';
import { sprint, sprintPool } from '../pages/index/sprint.js';
import { getSprintBlock, sprintBlockProfile, sprintBlockProgress } from '../pages/index/sprint-course.js';

const seeds = [0, 1, 20261208, 0x80000000, 0xffffffff];
const microgames = chapters.flatMap(sprintPool);
const sampleBlocks = Math.max(85, 5 + Math.ceil(microgames.length * 3 / 8));
const bossIds = chapters.map(chapter => chapter.boss.id).sort();
const ids = block => block.rounds.map(game => game.id);
const returnSlots = [2, 5, 8];
const practiceSlots = [3, 6, 9];
const isEarlyReturn = (blockIndex, roundIndex) => blockIndex >= 1 && blockIndex <= 3 && returnSlots.includes(roundIndex);
const isPractice = (blockIndex, roundIndex) => blockIndex > 0 && practiceSlots.includes(roundIndex);

test('every seed preserves the ranked opening while the second block already varies', () => {
  const opening = ids(sprint);
  const secondBlocks = [];
  for (const seed of seeds) {
    assert.deepEqual(ids(getSprintBlock(0, seed)), opening);
    secondBlocks.push(ids(getSprintBlock(1, seed)).join(','));
  }
  assert.equal(new Set(secondBlocks).size, seeds.length);
});

test('a seeded route is reproducible regardless of query order and other runs', () => {
  const order = [1, 2, 3, 18, 19, 20, 37, 38, 64];
  for (const seed of seeds) {
    const expected = new Map(order.map(index => [index, ids(getSprintBlock(index, seed))]));
    for (const index of [...order].reverse()) {
      getSprintBlock(index, `${seed}:another-run`);
      assert.deepEqual(ids(getSprintBlock(index, seed)), expected.get(index), `seed ${seed}, block ${index}`);
    }
  }
});

test('each block contains eleven distinct microgames and one boss', () => {
  const gameIds = new Set(microgames.map(game => game.id));
  for (const seed of seeds) {
    for (let index = 0; index < sampleBlocks; index++) {
      const block = getSprintBlock(index, seed);
      assert.equal(block.games.length, 11);
      assert.equal(block.rounds.length, 12);
      assert.equal(new Set(ids(block)).size, 12, `seed ${seed}, block ${index}`);
      assert.ok(block.games.every(game => gameIds.has(game.id)));
      assert.equal(block.rounds.at(-1), block.boss);
    }
  }
});

test('shuffle bags cover every microgame once before recycling and teach all three forms', () => {
  const expected = microgames.map(game => game.id).sort();
  for (const seed of seeds) {
    const normalStream = [];
    const played = new Map(microgames.map(game => [game.id, new Set()]));
    for (let blockIndex = 0; blockIndex < sampleBlocks; blockIndex++) {
      const block = getSprintBlock(blockIndex, seed);
      block.games.forEach((game, roundIndex) => {
        const profile = sprintBlockProfile(blockIndex, roundIndex, game, false);
        played.get(game.id).add(profile.tier);
        if (!isEarlyReturn(blockIndex, roundIndex) && !isPractice(blockIndex, roundIndex)) normalStream.push(game.id);
      });
    }
    for (let bag = 0; bag < 3; bag++) {
      assert.deepEqual(normalStream.slice(bag * expected.length, (bag + 1) * expected.length).sort(), expected,
        `seed ${seed}, microgame bag ${bag}`);
    }
    for (const [id, tiers] of played) assert.deepEqual([...tiers].sort(), [0, 1, 2], `seed ${seed}, ${id}`);
  }
});

test('boss bags cover all nine bosses and do not repeat across bag boundaries', () => {
  for (const seed of seeds) {
    const bosses = Array.from({ length: 45 }, (_, index) => getSprintBlock(index, seed).boss.id);
    assert.equal(bosses[0], sprint.boss.id);
    for (let bag = 0; bag < 5; bag++) {
      assert.deepEqual(bosses.slice(bag * 9, (bag + 1) * 9).sort(), bossIds, `seed ${seed}, boss bag ${bag}`);
    }
    for (let index = 1; index < bosses.length; index++) {
      assert.notEqual(bosses[index], bosses[index - 1], `seed ${seed}, adjacent bosses ${index - 1}/${index}`);
    }
  }
});

test('form upgrades stay at fixed progress slots across shuffled routes', () => {
  const reference = [];
  for (const [seedIndex, seed] of seeds.entries()) {
    let ordinarySlot = 0;
    const tiers = [];
    for (let blockIndex = 0; blockIndex < sampleBlocks; blockIndex++) {
      const block = getSprintBlock(blockIndex, seed);
      const blockTier = Math.min(2, Math.floor(ordinarySlot / microgames.length));
      block.rounds.forEach((game, roundIndex) => {
        const boss = roundIndex === block.games.length;
        const profile = sprintBlockProfile(blockIndex, roundIndex, game, boss);
        const expected = boss || isPractice(blockIndex, roundIndex) ? blockTier
          : isEarlyReturn(blockIndex, roundIndex) ? blockIndex === 3 ? 2 : 1
            : Math.min(2, Math.floor(ordinarySlot++ / microgames.length));
        assert.equal(profile.tier, expected, `seed ${seed}, block ${blockIndex}, round ${roundIndex}`);
        assert.equal(profile.difficulty, expected / 2);
        tiers.push(profile.tier);
      });
    }
    if (seedIndex === 0) reference.push(...tiers);
    else assert.deepEqual(tiers, reference);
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

test('completed forms stay at the highest tier while later blocks keep shortening every game', () => {
  const peak = Array.from({ length: sampleBlocks }, (_, index) => index).find(index => sprintBlockProgress(index).maxSpeed);
  for (const chapter of chapters) {
    for (const game of [...sprintPool(chapter), chapter.boss]) {
      const boss = game === chapter.boss;
      const profiles = [peak - 1, peak + 1, peak + 45].map(blockIndex => sprintBlockProfile(blockIndex, 0, game, boss));
      assert.deepEqual(profiles.map(profile => profile.tier), [2, 2, 2], game.id);
      assert.deepEqual(profiles.map(profile => profile.difficulty), [1, 1, 1], game.id);
      assert.ok(profiles[0].duration > profiles[1].duration, `${game.id}: block 60 to 80`);
      assert.ok(profiles[1].duration > profiles[2].duration, `${game.id}: block 80 to 120`);
      assert.ok(profiles[2].duration < (boss ? 8700 : 2650), `${game.id}: speed phase crosses the former time floor`);
      const distant = sprintBlockProfile(Number.MAX_SAFE_INTEGER, 0, game, boss);
      assert.equal(distant.tier, 2);
      assert.ok(Number.isFinite(distant.duration) && distant.duration > 0, `${game.id}: distant block duration`);
    }
  }
});

test('form-learning blocks keep each game family’s minimum reading and assembly time', () => {
  for (const chapter of chapters) {
    for (const blockIndex of [1, 8, 27, 56].filter(index => !sprintBlockProgress(index).maxSpeed)) {
      for (const game of sprintPool(chapter)) {
        const profile = sprintBlockProfile(blockIndex, 0, game, false);
        assert.ok(profile.duration >= (chapter.minDuration || 2650), `${game.id}, block ${blockIndex}`);
      }
      const bossFloor = Math.max(chapter.bossMinDuration || 8700,
        chapter.id === 'reality' ? 3 * chapter.minDuration : 8700);
      assert.ok(sprintBlockProfile(blockIndex, 11, chapter.boss, true).duration >= bossFloor,
        `${chapter.boss.id}, block ${blockIndex}`);
    }
  }
});
