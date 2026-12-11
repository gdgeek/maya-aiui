import assert from 'node:assert/strict';
import test from 'node:test';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';

function frame(draw) {
  const commands = [];
  const ctx = {};
  for (const op of ['beginPath', 'closePath', 'moveTo', 'lineTo', 'fillRect', 'strokeRect', 'arc', 'fill', 'stroke']) {
    ctx[op] = (...args) => {
      assert.ok(args.every(Number.isFinite), op + ' needs finite coordinates');
      commands.push([op, ...args]);
    };
  }
  draw(ctx);
  return commands;
}

function play(game, state, taps) {
  let p = 0, verdict;
  while (!verdict) {
    p = Math.min(1, p + 1 / 60, taps[0] ?? 1);
    verdict = updateRound(game, p, state).verdict;
    if (!verdict && taps[0] === p) verdict = tapRound(game, taps.shift(), state);
    assert.ok(verdict || p < 1);
  }
  return {p, verdict};
}

for (const game of weekTwoGames) {
  test(game.id + ' animates both outcomes over the actual attempt without changing the round', () => {
    for (const seed of [0, 7, 42, 20261210]) {
      let losses = 0;
      for (const taps of [[], [0.04], [0.23,0.41,0.53], [0.49,0.51,0.79], [0.91]]) {
        const state = game.create(roundRandom(game.id, seed));
        const {p:at, verdict} = play(game,state,taps);
        if (verdict !== 'lose') continue;
        losses++;
        const frozen = structuredClone(state);
        const live = frame(ctx => game.draw(ctx, at, state));
        const failure = t => frame(ctx => game.outcome(ctx, t, state, false, at));
        const first = failure(0), halfway = failure(0.48), last = failure(1);
        for (const pose of [first,halfway,last]) {
          assert.deepEqual(pose.slice(0,live.length),live,'preserve the actual miss');
          assert.ok(pose.length > live.length);
        }
        assert.notDeepEqual(first,halfway,'visible reaction');
        assert.notDeepEqual(halfway,last,'settled pose');
        assert.deepEqual(failure(2),last);
        assert.deepEqual(failure(0.48),halfway);
        assert.deepEqual(state,frozen);
      }
      assert.ok(losses >= 2);

      const won = game.create(roundRandom(game.id, seed));
      const {p:finalProgress,verdict} = play(game,won,[...game.demo(won)]);
      assert.equal(verdict,'win');
      const before = structuredClone(won);
      const victory = t => frame(ctx => game.outcome(ctx, t, won, true, finalProgress));
      const middle = victory(0.48);
      assert.notDeepEqual(victory(0), middle);
      assert.notDeepEqual(victory(1), middle);
      assert.deepEqual(victory(0.48), middle, 'the preview and resumed frame must agree');
      assert.deepEqual(won, before);
    }
  });
}
