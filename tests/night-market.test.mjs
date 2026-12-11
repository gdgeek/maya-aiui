import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { weekTwo, weekTwoGames, weekTwoStages } from '../pages/index/night-market.js';
import { campaignStages } from '../pages/index/catalog.js';
import { createRoundState, drawRound, tapRound, updateRound } from '../pages/index/round-runtime.js';

function seeded(seed) {
  let value = seed >>> 0;
  return () => { value = Math.imul(1664525, value) + 1013904223 >>> 0; return value / 4294967296; };
}
const context = () => new Proxy({}, { get(target, key) { return key in target ? target[key] : () => {}; } });
function finite(value, label) {
  if (typeof value === 'number') assert.ok(Number.isFinite(value), label);
  else if (Array.isArray(value)) value.forEach((entry, index) => finite(entry, `${label}[${index}]`));
  else if (value && typeof value === 'object') Object.entries(value).forEach(([key, entry]) => finite(entry, `${label}.${key}`));
}

test('the second week is a JSON-backed pack of 19 distinct ordinary rules followed by endless flight', async () => {
  const source = JSON.parse(await readFile(new URL('../content/games/week-two.json', import.meta.url), 'utf8'));
  assert.equal(weekTwo.id, 'week-02');
  assert.equal(weekTwo.ordinaryCount, 19);
  assert.deepEqual(weekTwo.finale, { id: 'endless-flight', tier: 0, duration: 1000 });
  assert.equal(weekTwo.status, 'campaign');
  assert.deepEqual(weekTwoGames.map(game => game.id), source.games.map(game => game.id));
  assert.equal(new Set(weekTwoGames.map(game => game.type)).size, 19);
  assert.equal(new Set(weekTwoGames.map(game => game.mechanic)).size, 19);
  assert.equal(campaignStages.length, 40);
  assert.equal(campaignStages[19].game.id, 'endless-descent');
  assert.deepEqual(campaignStages.slice(20), weekTwoStages);
  assert.equal(campaignStages.at(-1).game.id, weekTwo.finale.id);
  assert.equal(campaignStages.at(-1).game.endless, true);
  assert.equal(campaignStages.at(-1).duration, 1000);
  const oldIds = new Set(campaignStages.slice(0, 20).map(stage => stage.game.id));
  const oldTypes = new Set(campaignStages.slice(0, 20).map(stage => stage.game.type));
  for (const [index, game] of weekTwoGames.entries()) {
    assert.equal(oldIds.has(game.id), false);
    assert.equal(oldTypes.has(game.type), false);
    assert.equal(Boolean(game.endless), false);
    assert.ok(game.duration >= 5000 && game.duration <= 8000);
    assert.deepEqual(game.params, source.games[index].params);
    const campaign = weekTwoStages[index].game;
    // All 19 stalls now have campaign variants with the same base identity.
    assert.notEqual(campaign, game);
    assert.equal(campaign.id, game.id);
    assert.deepEqual(campaign.params, game.params);
    assert.equal(campaign.duration, game.duration);
    for (const method of ['create', 'step', 'tap', 'timeout', 'draw']) assert.equal(typeof game[method], 'function');
  }
});

for (const game of weekTwoGames) {
  test(`${game.id}: the configured demonstration wins using only ordinary taps`, () => {
    for (const seed of [0, 5, 42, 20261210, 0xffffffff]) {
      const state = game.create(seeded(seed));
      const initial = structuredClone(state);
      const taps = game.demo(state);
      if (game.id === 'w2-straw') assert.ok(taps.length >= game.guide.steps.length);
      else assert.equal(game.guide.steps.length, taps.length, 'each demonstrated tap needs its own instruction');
      assert.deepEqual(state, initial, 'watching a demonstration must not change the starting layout');
      assert.ok(taps.length && game.hint(0, state));
      let previous = -1, verdict;
      for (const p of taps) {
        assert.ok(p >= 0 && p < 1 && (p - previous) * game.duration >= 400);
        assert.equal(verdict, undefined);
        assert.equal(updateRound(game, p, state).verdict, null);
        verdict = tapRound(game, p, state) || undefined;
        previous = p;
      }
      assert.equal(verdict || updateRound(game, 1, state).verdict, 'win');
    }
  });
  test(`${game.id}: replayable seeds, pure drawing, finite physics and ordinary expiry`, () => {
    const variants = new Set();
    for (let seed = 1; seed <= 24; seed++) {
      const profile = { duration: game.duration, tier: 0 };
      const state = createRoundState(game, seeded(seed), profile);
      assert.deepEqual(state, createRoundState(game, seeded(seed), profile));
      variants.add(JSON.stringify(state));
      const ctx = context();
      for (const progress of [0, 0.12, 0.31, 0.63, 0.87]) {
        const result = updateRound(game, progress, state);
        assert.ok([null, 'win', 'lose'].includes(result.verdict));
        const snapshot = structuredClone(state);
        drawRound(ctx, game, progress, state);
        drawRound(ctx, game, progress, state);
        assert.deepEqual(state, snapshot, 'help/pause drawing must not move the round');
        finite(state, game.id);
        if (result.verdict) break;
      }
      assert.equal(typeof game.timeout(state), 'boolean');
      assert.ok(['win', 'lose'].includes(updateRound(game, 1.1, state).verdict));
      assert.ok(['win', 'lose'].includes(tapRound(game, 1.1, state)));
    }
    assert.ok(variants.size > 1, 'new attempts must vary with the round seed');
  });
}

test('all market precision goals are optional, described and reachable with real single taps', () => {
  for (const game of weekTwoGames) {
    assert.ok(game.precisionTip?.length, game.id);
    for (let seed = 0; seed < 64; seed++) {
      const state = game.create(seeded(Math.imul(seed, 0x9e3779b1)));
      assert.equal(game.perfect(0, state), false);
      assert.ok(game.retryHint(state), game.id);
      let previous = -1;
      for (const p of game.demo(state)) {
        assert.ok((p - previous) * game.duration >= 400, game.id);
        tapRound(game, p, state);
        previous = p;
      }
      assert.equal(updateRound(game, 1, state).verdict, 'win', game.id);
      assert.equal(game.perfect(1, state), true, game.id + ' seed ' + seed);
    }
  }
});

const marketGame = id => weekTwoGames.find(game => game.id === 'w2-' + id);

test('ordinary bridge wins survive off-centre placement, and misses explain short versus long', () => {
  const game = marketGame('shim');
  const play = delta => {
    const state = game.create(seeded(42));
    tapRound(game, game.demo(state)[0] + delta, state);
    updateRound(game, 1, state);
    return state;
  };
  const offCentre = play(0.075);
  assert.equal(offCentre.verdict, 'win');
  assert.equal(game.perfect(1, offCentre), false);
  assert.match(game.retryHint(play(-0.15)), /短/);
  assert.match(game.retryHint(play(0.15)), /长/);
});

test('the lit bucket predicts the actual bounce, including insufficient remaining time', () => {
  const game = marketGame('cap');
  const results = new Set();
  for (let tick = 0; tick < 1200; tick += 13) {
    const p = tick / 1200;
    const state = game.create(seeded(17));
    const canLand = updateRound(game, p, state).hint.includes('桶口亮');
    tapRound(game, p, state);
    assert.equal(updateRound(game, 1, state).verdict === 'win', canLand);
    results.add(canLand);
  }
  assert.equal(results.size, 2);
});

test('rice resumes near the first cut instead of skipping ahead during the downward stroke', () => {
  const game = marketGame('rice');
  const state = game.create(seeded(17));
  const first = game.demo(state)[0];
  tapRound(game, first, state);
  updateRound(game, first + 0.07, state);
  assert.equal(state.cuts.length, 1);
  assert.ok(Math.abs(state.knifeX - state.cutX) < 5);
});

test('rain can start on either side, with the next lane alternating', () => {
  const game = marketGame('rain');
  const sides = new Set();
  for (const value of [0, 0.999]) {
    const state = game.create(() => value);
    sides.add(state.direction);
    assert.equal(Math.sign(state.drops[0].x - state.drops[1].x), state.direction);
    for (const p of game.demo(state)) tapRound(game, p, state);
    assert.equal(updateRound(game, 1, state).verdict, 'win');
  }
  assert.equal(sides.size, 2);
});

test('the gate rewards clearing the doorway, and a missed first sweep still has a winning return', () => {
  const queue = marketGame('queue');
  const line = queue.create(seeded(4));
  for (const p of [0.25, 0.50, 0.75]) tapRound(queue, p, line);
  assert.equal(updateRound(queue, 1, line).verdict, 'win');
  assert.equal(queue.perfect(1, line), false);

  const bubble = marketGame('bubble');
  for (const value of [0, 0.999]) {
    const state = bubble.create(() => value);
    tapRound(bubble, bubble.demo(state)[0] + 0.5, state);
    assert.equal(updateRound(bubble, 1, state).verdict, 'win');
    assert.equal(bubble.perfect(1, state), false);
  }
});
