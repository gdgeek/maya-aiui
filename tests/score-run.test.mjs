import assert from 'node:assert/strict';
import test from 'node:test';
import { freshScore, restoreScore, scoreWin, scoreLoss } from '../pages/index/score-run.js';

test('microgames award one point and bosses three points without precision or combo bonuses', () => {
  let state = freshScore();
  for (let index = 0; index < 4000; index++) {
    const boss = index % 12 === 11, perfect = !boss && index % 2 === 0;
    const reward = scoreWin(state, { boss, perfect }); state = reward.state;
    assert.equal(reward.gained, boss ? 3 : 1); assert.equal(reward.multiplier, undefined);
    assert.equal(state.bossCleared, Math.floor((index + 1) / 12));
    assert.equal(state.points, index + 1 + 2 * state.bossCleared);
    assert.equal(state.points, state.cleared + 2 * state.bossCleared);
    assert.equal(state.combo, index + 1); assert.equal(state.maxCombo, index + 1);
  }
  assert.equal(state.perfects, 2000); assert.equal(state.attempted, 4000); assert.ok(state.points > 2880);
  assert.deepEqual(restoreScore(state), state);
});

test('a failure gains zero points and resets the streak while a boss pass adds exactly three', () => {
  let state = freshScore();
  state = scoreWin(state, { perfect: true }).state;
  const boss = scoreWin(state, { boss: true, perfect: true }); assert.equal(boss.gained, 3); state = boss.state;
  const lost = scoreLoss(state);
  assert.deepEqual(lost, { points: 4, cleared: 2, bossCleared: 1, attempted: 3, combo: 0, maxCombo: 2, perfects: 1 });
  const recovered = scoreWin(lost, { perfect: true });
  assert.equal(recovered.gained, 1); assert.equal(recovered.state.points, 5);
  assert.equal(recovered.state.combo, 1); assert.equal(recovered.state.maxCombo, 2);
  assert.equal(recovered.state.perfects, 2); assert.equal(recovered.state.bossCleared, 1);
  assert.deepEqual(restoreScore(recovered.state), recovered.state);
});

test('restored scoring validates proven boss counts and treats a missing historical boss count as zero', () => {
  const valid = { points: 5, cleared: 3, bossCleared: 1, attempted: 5, combo: 1, maxCombo: 2, perfects: 2 };
  assert.deepEqual(restoreScore(valid), valid);
  const legacy = { points: 3, cleared: 3, attempted: 5, combo: 1, maxCombo: 2, perfects: 2 };
  assert.deepEqual(restoreScore(legacy), { ...legacy, bossCleared: 0 });
  for (const raw of [null, [], 10, { ...valid, points: 330 }, { ...valid, points: 3 },
    { ...valid, points: 3.5 }, { ...valid, bossCleared: -1 }, { ...valid, bossCleared: 4 },
    { ...valid, bossCleared: 0.5 }, { ...valid, combo: 3 }, { ...valid, maxCombo: 4 },
    { ...valid, maxCombo: 0 }, { ...valid, perfects: 3 }, { ...valid, attempted: 2 },
    { ...valid, attempted: 3 }, { ...valid, attempted: -1 }, { ...valid, points: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.deepEqual(restoreScore(raw), freshScore());
  }
});
