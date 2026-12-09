import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters } from '../pages/index/catalog.js';
import { sprint, sprintPool } from '../pages/index/sprint.js';
import { getSprintBlock, sprintBlockProfile, sprintBlockProgress } from '../pages/index/sprint-course.js';
import { roundRandom } from '../pages/index/round-order.js';

const practiceSlots = [3, 6, 9];
const returnSlots = [2, 5, 8];
const owner = new Map(chapters.map(chapter => [chapter.boss.id, chapter]));
const seeds = [0, 1, 20261209, 0x80000000, 0xffffffff];
const bagsSize = chapters.flatMap(sprintPool).length * 3;
const sampleBlocks = Math.max(85, 5 + Math.ceil(bagsSize / 8));
const mechanisms = {
  sports: ['move-jump', 'move-lanes', 'move-dash'],
  strange: ['strange-seal', 'strange-steady', 'strange-vote'],
  sciFi: ['reflection', 'routing', 'stabilizer'],
  retro: ['wake', 'selector', 'confirm'],
  reality: ['elbow', 'quota', 'stencil'],
  nature: ['beat-answer', 'beat-duet', 'beat-follow'],
  iq: ['iq-position', 'iq-sequence', 'iq-compare'],
};

test('each boss is preceded by its three mechanics at the same learned tier', () => {
  const covered = new Set();
  for (const seed of seeds) {
    for (let blockIndex = 1; blockIndex < sampleBlocks; blockIndex++) {
      const block = getSprintBlock(blockIndex, seed);
      const chapter = owner.get(block.boss.id);
      const bossProfile = sprintBlockProfile(blockIndex, 11, block.boss, true);
      const practice = practiceSlots.map(index => block.games[index]);
      assert.equal(new Set(block.rounds.map(game => game.id)).size, 12);
      assert.ok(practice.every(game => sprintPool(chapter).includes(game)), chapter.id);
      if (mechanisms[chapter.id]) {
        assert.deepEqual(practice.map(game => game.type).sort(), [...mechanisms[chapter.id]].sort(), chapter.id);
      }
      for (const index of practiceSlots) {
        const game = block.games[index];
        const profile = sprintBlockProfile(blockIndex, index, game, false);
        assert.equal(profile.tier, bossProfile.tier);
        // Exercise the real factory with the profile players will receive.
        const state = game.create(roundRandom(game.id, `${seed}:${blockIndex}`), profile);
        assert.ok(state && typeof state === 'object');
        assert.ok(game.instruction?.(state) || game.prompt);
      }
      if (chapter.id === 'mixed') {
        const states = practice.map(game => game.create(() => 0.5, { tier: 0, duration: 4500 }));
        assert.ok(states[0].parts[0].direction !== undefined, 'first relay teaches catching');
        assert.ok(states[1].parts[0].reverse !== undefined, 'second relay teaches the dial');
        assert.ok(Array.isArray(states[2].parts[0].order), 'third relay teaches matching');
      }
      // The first ordinary card establishes this block's tier; a boss may not
      // jump ahead while its microgames still teach a lower form.
      assert.equal(bossProfile.tier, sprintBlockProfile(blockIndex, 0, block.games[0], false).tier);
      covered.add(`${chapter.id}:${bossProfile.tier}`);
    }
  }
  assert.equal(covered.size, chapters.length * 3);
});

test('difficult returns always follow distinct intermediate lessons earlier in the same seeded run', () => {
  for (let seed = 0; seed < 100; seed++) {
    const intermediate = [1, 2].flatMap(index => {
      const block = getSprintBlock(index, seed);
      return returnSlots.map(slot => block.games[slot].id);
    });
    assert.equal(new Set(intermediate).size, 6);
    const difficult = getSprintBlock(3, seed);
    for (const slot of returnSlots) {
      assert.ok(intermediate.includes(difficult.games[slot].id));
      assert.equal(sprintBlockProfile(3, slot, difficult.games[slot], false).tier, 2);
    }
  }
});

test('maximum-speed mode starts only after all three ordinary bags have been consumed', () => {
  for (const seed of seeds) {
    let ordinaryCount = 0;
    const seen = new Set();
    for (let blockIndex = 0; blockIndex < sampleBlocks; blockIndex++) {
      const progress = sprintBlockProgress(blockIndex);
      if (progress.maxSpeed) {
        assert.ok(ordinaryCount >= bagsSize);
        assert.equal(seen.size, bagsSize);
        assert.equal(progress.speedLevel, 1);
        assert.equal(sprintBlockProgress(blockIndex - 1).maxSpeed, false);
        break;
      }
      assert.ok(ordinaryCount < bagsSize);
      const block = getSprintBlock(blockIndex, seed);
      block.games.forEach((game, index) => {
        const lesson = blockIndex > 0 && practiceSlots.includes(index);
        const returning = blockIndex >= 1 && blockIndex <= 3 && returnSlots.includes(index);
        if (lesson || returning) return;
        const { tier } = sprintBlockProfile(blockIndex, index, game, false);
        seen.add(`${game.id}:${tier}`);
        ordinaryCount++;
      });
    }
    assert.ok(ordinaryCount >= bagsSize, 'the speed threshold must be reachable');
  }
});

test('guided stages are deterministic, complete and bounded even at a distant safe-integer index', () => {
  for (const index of [1, 26, 27, 51, 52, 77, 78, Number.MAX_SAFE_INTEGER]) {
    const block = getSprintBlock(index, 0xffffffff);
    assert.equal(block.games.length, 11);
    assert.equal(block.rounds.length, 12);
    assert.equal(new Set(block.rounds.map(game => game.id)).size, 12);
    assert.deepEqual(getSprintBlock(index, 0xffffffff).rounds.map(game => game.id), block.rounds.map(game => game.id));
    for (const [roundIndex, game] of block.rounds.entries()) {
      const profile = sprintBlockProfile(index, roundIndex, game, game === block.boss);
      assert.ok(Number.isFinite(profile.duration) && profile.duration > 0);
    }
  }
  assert.equal(sprint.rounds.length, 12);
});
