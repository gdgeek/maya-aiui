import test from 'node:test';
import assert from 'node:assert/strict';
import { pickSprintFocus } from '../pages/index/sprint-record.js';

const opening = Array.from({ length: 12 }, (_, index) => index + 1);

test('random stages flag a miss without comparing different games at the same split position', () => {
  const record = { points: 13, splits: [...opening, 13] };
  const splits = [...opening, 12];
  assert.deepEqual(pickSprintFocus(record, splits, 12), { index: 12, points: null, missed: true });
  assert.deepEqual(pickSprintFocus(record, splits), { index: 12, points: 1, missed: true });
});

test('a later miss in a random stage remains useful feedback without a cross-game deficit', () => {
  const record = { points: 14, splits: [...opening, 13, 14] };
  assert.deepEqual(pickSprintFocus(record, [...opening, 13, 13], 12),
    { index: 13, points: null, missed: true });
});

test('the fixed opening compares the same failed game against its one-point recorded pass', () => {
  const record = { points: 12, splits: opening };
  const splits = opening.map((points, index) => index < 3 ? points : points - 1);
  assert.deepEqual(pickSprintFocus(record, splits, 12),
    { index: 3, points: 1, missed: true });
});
