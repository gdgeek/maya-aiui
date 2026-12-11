import assert from 'node:assert/strict';
import test from 'node:test';
import { setupFactories } from '../pages/index/night-market-setup.js';

// Fixed examples for individual physics regressions, not universal solutions.
const winningTaps = {
  'cart-impulse': [0.05, 0.45],
  'cloth-pull': [0.05, 0.34],
  'lantern-damp': [0.16],
  'cap-ricochet': [0.22],
  'grill-flip': [0.36],
  'dough-roll': [0.46],
};

const mistakenTaps = {
  'cart-impulse': [0.05, 0.15],
  'cloth-pull': [0.05, 0.60],
  'lantern-damp': [0.02, 0.09, 0.16, 0.23],
  'cap-ricochet': [0.02],
  'grill-flip': [0.10],
  'dough-roll': [0.12, 0.24, 0.36],
};

function seededRandom(seed) {
  seed = Math.imul(seed, 0x9e3779b1) >>> 0;
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

function gameFor(type, params = {}) {
  return setupFactories[type]({ id: 'test-' + type, type, duration: 6500, params });
}

function play(type, taps, { seed = 1, dense = false } = {}) {
  const game = gameFor(type);
  const state = game.create(seededRandom(seed));
  let next = 0;
  if (dense) {
    for (let tick = 1; tick <= 240; tick++) {
      const progress = tick / 240;
      while (next < taps.length && taps[next] <= progress) game.tap(taps[next++], state);
      game.step(progress, state);
    }
  } else {
    for (const progress of taps) game.tap(progress, state);
  }
  return { game, state, won: game.timeout(state) };
}

for (const type of Object.keys(winningTaps)) {
  test(`${type}: following visible cues works across seeded layouts and both extrema`, () => {
    const game = gameFor(type);
    for (const random of [() => 0, () => 1 - Number.EPSILON, ...Array.from({ length: 80 }, (_, i) => seededRandom(i))]) {
      const state = game.create(random);
      let nextTap = null;
      for (let step = 0; step <= 240 && !state.verdict; step++) {
        const p = step / 240;
        game.step(p, state);
        if (state.verdict) break;
        const cue = game.hint(p, state);
        const react = {
          'cart-impulse': /点一下/.test(cue),
          'cloth-pull': /点一下/.test(cue),
          'lantern-damp': cue.includes('现在点'),
          'cap-ricochet': cue.includes('桶口亮'),
          'grill-flip': cue.includes('熟了！'),
          'dough-roll': cue.includes('到头了'),
        }[type];
        // Allow about 300 ms to see a cue and react.
        if (react && nextTap === null) nextTap = step + 11;
        if (step === nextTap) {
          game.tap(p, state);
          nextTap = null;
        }
      }
      assert.equal(game.timeout(state), true, type + ' ' + JSON.stringify(state));
      assert.equal(state.verdict, 'win');
    }
  });

  test(`${type}: waiting and a mistaken action fail`, () => {
    assert.equal(play(type, []).won, false, 'no-input attempts do not clear themselves');
    assert.equal(play(type, mistakenTaps[type]).won, false, 'a mechanically wrong attempt must fail');
  });

  test(`${type}: fixed ticks preserve the same result across frame rates`, () => {
    const sparse = play(type, winningTaps[type], { seed: 77 });
    const dense = play(type, winningTaps[type], { seed: 77, dense: true });
    assert.deepEqual(dense.state, sparse.state);
    assert.equal(dense.won, sparse.won);
  });

  test(`${type}: seeded creation is deterministic and drawing does not advance play`, () => {
    const game = gameFor(type);
    const state = game.create(seededRandom(34));
    assert.deepEqual(state, game.create(seededRandom(34)));
    assert.notDeepEqual(state, game.create(seededRandom(84)), 'the round seed changes its physical setup');
    game.tap(winningTaps[type][0], state);
    const before = structuredClone(state);
    const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
    for (const progress of [0, 0.17, 0.8, 1]) game.draw(ctx, progress, state);
    assert.deepEqual(state, before, 'help and preview rendering must not mutate game state');
  });
}

test('cart acceleration can spill cargo and an isolated push cannot reach the finish', () => {
  const fast = play('cart-impulse', mistakenTaps['cart-impulse']);
  assert.equal(fast.state.spilled, true);
  const stalled = play('cart-impulse', [0.05]);
  assert.equal(stalled.won, false);
  assert.equal(stalled.state.velocity, 0);
  assert.ok(stalled.state.x < 290);
});

test('slow cloth dragging pulls a glass off the table while brisk pulls leave all glasses supported', () => {
  const slow = play('cloth-pull', mistakenTaps['cloth-pull']);
  assert.equal(slow.state.spilled, true);
  assert.ok(slow.state.cups.some(cup => cup.x > 293));
  const brisk = play('cloth-pull', winningTaps['cloth-pull']);
  assert.ok(brisk.state.cups.every(cup => cup.x <= 293));
  assert.ok(brisk.state.cloth >= 265);
});

test('the cap must bounce off the slanted board before landing in the bucket', () => {
  const shot = play('cap-ricochet', winningTaps['cap-ricochet']);
  assert.equal(shot.state.bounced, true);
  assert.ok(Math.abs(shot.state.x - shot.state.bucketX) <= 21);
  const miss = play('cap-ricochet', mistakenTaps['cap-ricochet']);
  assert.equal(miss.state.bounced, false);
  assert.equal(miss.state.verdict, 'lose');
});

test('grilling tracks both faces and dough can tear locally despite other portions remaining thick', () => {
  const grilled = play('grill-flip', winningTaps['grill-flip']);
  assert.ok(grilled.state.heat.every(heat => heat >= 0.86 && heat < 1.45));
  const burnt = play('grill-flip', mistakenTaps['grill-flip']);
  assert.equal(burnt.state.burnt, true);
  const torn = play('dough-roll', mistakenTaps['dough-roll']);
  assert.ok(torn.state.torn >= 0);
  assert.ok(torn.state.thickness.some(thickness => thickness > 1));
});

test('opening demonstrations use real, separated taps and clear the configured games', async () => {
  const { readFile } = await import('node:fs/promises');
  const pack = JSON.parse(await readFile(new URL('../content/games/week-two.json', import.meta.url), 'utf8'));
  for (const spec of pack.games.slice(0, 6)) {
    const game = setupFactories[spec.type](spec);
    const rhythms = new Set();
    for (let seed = 1; seed <= 100; seed++) {
      const state = game.create(seededRandom(seed));
      const before = structuredClone(state);
      const taps = game.demo(state);
      rhythms.add(taps.at(-1).toFixed(2));
      assert.deepEqual(state, before);
      let previous = -1;
      for (const p of taps) {
        assert.ok((p - previous) * spec.duration >= 400, spec.id);
        game.step(p, state);
        assert.ok(game.hint(p, state));
        game.tap(p, state);
        previous = p;
      }
      assert.ok(game.timeout(state), spec.id + ' seed ' + seed);
      assert.ok(game.perfect(1, state), spec.id + ' seed ' + seed);
    }
    assert.ok(rhythms.size >= 6, spec.id + ' should vary more than its decoration');
  }
});

test('cart guidance distinguishes waiting, pushing again and coasting to the flag', () => {
  const game = gameFor('cart-impulse');
  const state = game.create(() => 0.5);
  game.tap(0.08, state);
  assert.match(game.hint(0.08, state), /等/);
  game.step(0.46, state);
  assert.match(game.hint(0.46, state), /再点/);
  game.tap(0.46, state);
  game.step(0.62, state);
  assert.match(game.hint(0.62, state), /别再推/);
});

test('a clean win is a narrower target than a normal win in each opening game', async () => {
  const { weekTwoGames } = await import('../pages/index/night-market.js');
  const lateBy = { 'cart-impulse': 0.07, 'cloth-pull': 0.08, 'lantern-damp': 0.03,
    'cap-ricochet': 0.05, 'grill-flip': 0.07, 'dough-roll': 0.10 };
  for (const game of weekTwoGames.slice(0, 6)) {
    const state = game.create(() => 0.5);
    const taps = game.demo(state);
    taps[taps.length - 1] += lateBy[game.type];
    for (const p of taps) game.tap(p, state);
    assert.equal(game.timeout(state), true, game.id);
    assert.equal(game.perfect(1, state), false, game.id);
  }
});

test('an early tug during the hand change gives feedback and allows a recovery', () => {
  const game = gameFor('cloth-pull');
  const state = game.create(() => 0.5);
  const [first, second] = game.demo(state);
  game.tap(first, state);
  game.tap(first + 0.08, state);
  assert.match(game.hint(first + 0.08, state), /太早/);
  game.tap(second, state);
  assert.equal(game.timeout(state), true);
  assert.equal(game.perfect(1, state), false);
});
