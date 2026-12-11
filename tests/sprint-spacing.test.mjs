import assert from 'node:assert/strict';
import test from 'node:test';
import { getSprintBlock, sprintDeck } from '../pages/index/sprint-course.js';

const bagSize = sprintDeck.length;
const sampleBlocks = 90;
const seeds = [0, 1, 20261208, 0x80000000, 0xffffffff,
  ...Array.from({ length: 27 }, (_, index) => Math.imul(index + 11, 2654435761) >>> 0)];

function ordinaryStream(firstBlock, blockCount, seed) {
  return Array.from({ length: blockCount }, (_, index) => getSprintBlock(firstBlock + index, seed).games)
    .flat().map(game => game.id);
}

test('the first eleven ordinary cards of a new bag avoid the previous eleven', () => {
  for (const seed of seeds) {
    const stream = ordinaryStream(0, sampleBlocks, seed);
    for (let boundary = bagSize; boundary + 11 <= stream.length; boundary += bagSize) {
      const recent = new Set(stream.slice(boundary - 11, boundary));
      assert.ok(stream.slice(boundary, boundary + 11).every(id => !recent.has(id)),
        `seed ${seed}, boundary ${boundary}`);
    }
  }
});

test('distant safe-integer blocks respect bag boundaries without losing card positions', () => {
  for (const seed of seeds) {
    for (const firstBlock of [4, 1_000_000, 1_000_000_000, Number.MAX_SAFE_INTEGER - 30]) {
      const stream = ordinaryStream(firstBlock, 31, seed);
      const start = Number((BigInt(firstBlock) * 11n) % BigInt(bagSize));
      const firstBoundary = bagSize - start;
      const label = `seed ${seed}, starting block ${firstBlock}`;
      for (let boundary = firstBoundary; boundary + 11 <= stream.length; boundary += bagSize) {
        if (boundary >= 11) {
          const recent = new Set(stream.slice(boundary - 11, boundary));
          assert.ok(stream.slice(boundary, boundary + 11).every(id => !recent.has(id)), label);
        }
        if (boundary + bagSize <= stream.length) {
          assert.equal(new Set(stream.slice(boundary, boundary + bagSize)).size, bagSize, label);
        }
      }
      for (let offset = 0; offset < stream.length; offset += 11) {
        assert.equal(new Set(stream.slice(offset, offset + 11)).size, 11, label);
      }
    }
  }
});
