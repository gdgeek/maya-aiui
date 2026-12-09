import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters } from '../pages/index/catalog.js';
import { getSprintBlock } from '../pages/index/sprint-course.js';
import { sprintPool } from '../pages/index/sprint.js';

const practiceSlots = new Set([3, 6, 9]);
const returnSlots = new Set([2, 5, 8]);
const allGames = chapters.flatMap(sprintPool);
const owner = new Map(chapters.flatMap(chapter => sprintPool(chapter).map(game => [game.id, chapter.id])));
const sampleBlocks = Math.max(90, 5 + Math.ceil(allGames.length * 3 / 8));
const seeds = [0, 1, 20261208, 0x80000000, 0xffffffff,
  ...Array.from({ length: 27 }, (_, index) => Math.imul(index + 11, 2654435761) >>> 0)];

function ordinaryGames(blockIndex, seed) {
  const block = getSprintBlock(blockIndex, seed);
  assert.equal(new Set(block.games.map(game => game.id)).size, 11, `seed ${seed}, block ${blockIndex}`);
  if (blockIndex === 0) return block.games;
  return block.games.filter((_game, roundIndex) => !practiceSlots.has(roundIndex)
    && !(blockIndex <= 3 && returnSlots.has(roundIndex)));
}

function ordinaryStream(firstBlock, blockCount, seed) {
  return Array.from({ length: blockCount }, (_, index) => ordinaryGames(firstBlock + index, seed)).flat();
}

test('ordinary cards separate families after the fixed opening, including bag boundaries', () => {
  for (const seed of seeds) {
    const stream = ordinaryStream(0, sampleBlocks, seed);
    for (let index = 11; index < stream.length; index++) {
      assert.notEqual(owner.get(stream[index].id), owner.get(stream[index - 1].id),
        `seed ${seed}, ordinary cards ${index - 1}/${index}`);
    }
    for (let index = 0; index + allGames.length <= stream.length; index += allGames.length) {
      assert.equal(new Set(stream.slice(index, index + allGames.length).map(game => game.id)).size, allGames.length,
        `seed ${seed}, bag ${index / allGames.length} keeps every card`);
    }
  }
});

test('the first eleven ordinary cards of a new bag avoid the previous eleven', () => {
  for (const seed of seeds) {
    const stream = ordinaryStream(0, sampleBlocks, seed);
    for (let boundary = allGames.length; boundary + 11 <= stream.length; boundary += allGames.length) {
      const recent = new Set(stream.slice(boundary - 11, boundary).map(game => game.id));
      assert.ok(stream.slice(boundary, boundary + 11).every(game => !recent.has(game.id)),
        `seed ${seed}, boundary ${boundary}`);
    }
  }
});

test('eight ordinary cards leave room in every boss lesson pool at distant progress', () => {
  for (const seed of seeds) {
    for (const firstBlock of [4, 1000000, 1000000000, Number.MAX_SAFE_INTEGER - 30]) {
      const stream = ordinaryStream(firstBlock, 30, seed);
      for (let index = 1; index < stream.length; index++) {
        assert.notEqual(owner.get(stream[index].id), owner.get(stream[index - 1].id),
          `seed ${seed}, block ${firstBlock}, ordinary position ${index}`);
      }
      for (let index = 0; index < stream.length; index += 8) {
        const counts = new Map();
        for (const game of stream.slice(index, index + 8)) counts.set(owner.get(game.id), (counts.get(owner.get(game.id)) || 0) + 1);
        assert.ok([...counts.values()].every(count => count <= 4),
          `seed ${seed}, block ${firstBlock}, group ${index / 8}`);
      }
    }
    assert.doesNotThrow(() => getSprintBlock(Number.MAX_SAFE_INTEGER, seed));
  }
});
