import test from 'node:test';
import assert from 'node:assert/strict';
import { startupWeeklyFeedback, resultWeeklyFeedback, resultChallengeLabel } from '../pages/index/weekly-feedback.js';

const window = { start: '2026-12-06T16:00:00.000Z', end: '2026-12-13T16:00:00.000Z' };
const clock = () => Date.parse('2026-12-08T06:00:00.000Z');
const board = overrides => ({ period: 'week', window, me: { rank: 7, score: 300, beatenUsers: 5 }, ...overrides });
const result = overrides => ({ rank: 2, score: 300, weekly: {
  period: 'week', ...window, rank: 7, score: 300, previousBestScore: 200,
  improved: true, beatenUsers: 5, ...overrides,
} });

test('startup reports the actual weekly rank, never the outer all-time rank', () => {
  assert.deepEqual(startupWeeklyFeedback(board({ rank: 1 }), clock), {
    text: '欢迎回来，你目前在本周排行榜第7名。', label: '本周第7名',
  });
  assert.deepEqual(startupWeeklyFeedback(board({ me: null }), clock), {
    text: '本周暂时没有公开名次。', label: '本周暂无名次',
  });
});

test('startup rejects other periods, absent fields and invalid public ranks', () => {
  for (const value of [undefined, null, {}, board({ period: 'all' }), board({ window: undefined }), board({ me: undefined })]) {
    assert.equal(startupWeeklyFeedback(value, clock), null);
  }
  for (const rank of [null, undefined, 0, -1, 1.5, '7', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(startupWeeklyFeedback(board({ me: { rank } }), clock), null);
  }
});

test('improving a score is congratulated even if the public rank did not change', () => {
  assert.deepEqual(resultWeeklyFeedback(result(), clock), {
    text: '恭喜！本周成绩提高了，你已经赢过了5位玩家。', label: '周最佳↑ · 胜过5人',
  });
  assert.equal(resultWeeklyFeedback(result({ previousBestScore: 299 }), clock)?.text,
    '恭喜！本周成绩提高了，你已经赢过了5位玩家。');
});

test('zero beaten users gets a best-score message without inventing users', () => {
  assert.deepEqual(resultWeeklyFeedback(result({ beatenUsers: 0 }), clock), {
    text: '恭喜，刷新本周最佳成绩！', label: '刷新周最佳',
  });
});

test('a first positive weekly score can improve from zero or an explicit absent previous best', () => {
  for (const previousBestScore of [0, null]) {
    assert.ok(resultWeeklyFeedback(result({ score: 100, previousBestScore }), clock));
    assert.equal(resultWeeklyFeedback(result({ score: 0, previousBestScore }), clock), null);
  }
});

test('legacy, mismatched-period, unchanged and duplicate-submit responses do not congratulate', () => {
  for (const value of [undefined, null, {}, { rank: 1, score: 300 }, { weekly: {} },
    result({ period: 'all' }), result({ improved: false }), result({ improved: 'true' }),
    result({ improved: undefined }), result({ score: 200 }), result({ score: 100 })]) {
    assert.equal(resultWeeklyFeedback(value, clock), null);
  }
});

test('excluded users and invalid count or score payloads never produce ranking claims', () => {
  for (const rank of [null, undefined, 0, -1, 1.1, '1', Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(resultWeeklyFeedback(result({ rank }), clock), null);
  }
  for (const value of [-1, 0.1, '5', null, undefined, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(resultWeeklyFeedback(result({ beatenUsers: value }), clock), null);
    assert.equal(resultWeeklyFeedback(result({ score: value }), clock), null);
    if (value !== null) assert.equal(resultWeeklyFeedback(result({ previousBestScore: value }), clock), null);
  }
});

test('weekly windows include the start and exclude the end to reject cross-week late responses', () => {
  for (const fn of [
    now => startupWeeklyFeedback(board(), () => now),
    now => resultWeeklyFeedback(result(), () => now),
  ]) {
    assert.ok(fn(Date.parse(window.start)));
    assert.equal(fn(Date.parse(window.start) - 1), null);
    assert.ok(fn(Date.parse(window.end) - 1));
    assert.equal(fn(Date.parse(window.end)), null);
    assert.equal(fn(Date.parse(window.end) + 1), null);
  }
});

test('invalid, inverted and noncanonical date windows are rejected before speaking', () => {
  for (const bounds of [
    {}, { start: window.start }, { ...window, end: window.start },
    { start: window.end, end: window.start }, { ...window, start: '2026-12-07' },
    { ...window, start: 'not-a-date' }, { ...window, end: 1797177600000 },
    { start: '2026-02-31T16:00:00.000Z', end: window.end },
  ]) {
    assert.equal(startupWeeklyFeedback(board({ window: bounds }), clock), null);
    assert.equal(resultWeeklyFeedback(result({ start: undefined, end: undefined, ...bounds }), clock), null);
  }
});

test('an invalid clock does not allow stale speech or interrupt the game', () => {
  for (const badClock of [() => NaN, () => Infinity, () => '2026-12-08', () => { throw Error('unavailable'); }, null]) {
    assert.equal(startupWeeklyFeedback(board(), badClock), null);
    assert.equal(resultWeeklyFeedback(result(), badClock), null);
  }
});

const challengeResult = overrides => ({
  ...result({ improved: false, rank: null }),
  challenge: { kind: 'score', goal: 15, value: 12, weekStartsAt: window.start, ...overrides },
});

test('weekly challenges use the supplied aggregate, independently of weekly improvement and public rank', () => {
  for (const [kind, gap, reached] of [
    ['score', '周目标差3分', '分数已达标'],
    ['combo', '连击还差3', '连击已达标'],
    ['boss', '首领还差3个', '首领已达标'],
  ]) {
    assert.equal(resultChallengeLabel(challengeResult({ kind }), clock), gap + ' · 总榜2');
    for (const value of [15, 16]) {
      assert.equal(resultChallengeLabel({ ...challengeResult({ kind, value }), rank: null }, clock), reached);
    }
  }
  assert.equal(resultChallengeLabel(challengeResult({ goal: 99999, value: 0 }), clock), '周目标差99999分 · 总榜2');
});

test('only a valid current Beijing week and strict challenge fields can replace the normal upload message', () => {
  const valid = challengeResult();
  assert.ok(resultChallengeLabel(valid, () => Date.parse(window.start)));
  assert.equal(resultChallengeLabel(valid, () => Date.parse(window.start) - 1), null);
  assert.equal(resultChallengeLabel(valid, () => Date.parse(window.end)), null);
  assert.equal(resultChallengeLabel(valid, () => NaN), null);
  for (const overrides of [
    { kind: 'constructor' }, { kind: 'likes' }, { goal: '15' }, { goal: 0 }, { goal: 100000 },
    { goal: 1.2 }, { value: -1 }, { value: '0' }, { value: Infinity }, { value: Number.MAX_SAFE_INTEGER + 1 },
    { weekStartsAt: window.end }, { weekStartsAt: undefined },
  ]) assert.equal(resultChallengeLabel(challengeResult(overrides), clock), null);
  const shifted = '2026-12-07T16:00:00.000Z';
  for (const invalid of [
    null, result(), { ...valid, weekly: null }, { ...valid, weekly: { ...valid.weekly, period: 'all' } },
    { ...valid, weekly: { ...valid.weekly, end: '2026-12-14T16:00:00.000Z' } },
    { ...challengeResult({ weekStartsAt: shifted }), weekly: { period: 'week', start: shifted, end: '2026-12-14T16:00:00.000Z' } },
  ]) assert.equal(resultChallengeLabel(invalid, clock), null);
});
