import test from 'node:test';
import assert from 'node:assert/strict';
import { createWeeklyRankHeader } from '../pages/index/weekly-rank-header.js';

const window = { start: '2026-12-06T16:00:00.000Z', end: '2026-12-13T16:00:00.000Z' };
const nextWindow = { start: window.end, end: '2026-12-20T16:00:00.000Z' };
const board = (rank = 5, bounds = window, userId = 'user-1') => ({ period: 'week', window: bounds,
  me: rank === null ? null : { userId, rank, score: 25 } });
const identity = (id = 'user-1', token = 'fixture-token-1') => ({ accessToken: token,
  deviceBound: true, user: { id, phoneVerified: true } });
const deferred = () => { let resolve, reject; const promise = new Promise((ok, no) => { resolve = ok; reject = no; }); return { promise, resolve, reject }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture(options = {}) {
  let current = options.identity === undefined ? identity() : options.identity;
  let time = Date.parse('2026-12-08T06:00:00.000Z');
  const calls = [], changes = [];
  const client = { session: () => current, leaderboard(period, signal) {
    calls.push({ period, signal });
    return options.fetch ? options.fetch(period, signal, calls.length) : Promise.resolve(board());
  } };
  const header = createWeeklyRankHeader(client, { onChange: value => changes.push(value), clock: () => time });
  return { header, client, calls, changes, setIdentity(value) { current = value; }, setTime(value) { time = value; } };
}

test('ranking requests are queued, deduplicated and cached while repeated paints cannot repeat onChange', async () => {
  const response = deferred(), f = fixture({ fetch: () => response.promise });
  const first = f.header.refresh(), second = f.header.refresh();
  assert.equal(first, second); assert.equal(f.calls.length, 0, 'refresh does not block the input handler with a synchronous read');
  await flush(); assert.equal(f.calls.length, 1); assert.equal(f.calls[0].period, 'week');
  for (let frame = 0; frame < 60; frame++) assert.equal(f.header.refresh(), first);
  response.resolve(board()); assert.equal(await first, '本周第5名');
  for (let frame = 0; frame < 60; frame++) assert.equal(await f.header.refresh(), '本周第5名');
  assert.equal(f.calls.length, 1); assert.deepEqual(f.changes, ['本周第5名']);
});

test('the header has no page-phase dependency and an onChange-triggered paint cannot recurse or request again', async () => {
  let calls = 0, header;
  const changes = [];
  header = createWeeklyRankHeader({ session: () => identity(), async leaderboard() { calls++; return board(); } }, {
    clock: () => Date.parse('2026-12-08T06:00:00.000Z'),
    onChange(label) { changes.push(label); header.refresh(); },
  });
  await header.refresh();
  assert.equal(calls, 1); assert.deepEqual(changes, ['本周第5名']);
  assert.equal(await header.refresh(), '本周第5名');
  assert.equal(calls, 1);
});

test('a valid empty weekly row is an accurate no-rank label rather than a failure', async () => {
  const f = fixture({ fetch: async () => board(null) });
  assert.equal(await f.header.refresh(), '本周暂无名次');
  assert.deepEqual(f.changes, ['本周暂无名次']);
  assert.equal(await f.header.refresh(), '本周暂无名次'); assert.equal(f.calls.length, 1);
});

test('unverified, unbound and missing identities never query a public identifier or emit a ranking claim', async () => {
  for (const current of [null, { ...identity(), deviceBound: false }, { ...identity(), user: { id: 'user-1', phoneVerified: false } },
    { ...identity(), accessToken: '' }]) {
    const f = fixture({ identity: current });
    assert.equal(await f.header.refresh(), ''); assert.equal(f.calls.length, 0); assert.deepEqual(f.changes, []);
  }
  const f = fixture({ identity: { ...identity(), deviceBound: false, rokidBound: true } });
  assert.equal(await f.header.refresh(), '本周第5名', 'a confirmed legacy binding is still an authenticated owner');
});

test('logging out clears an existing label and discards an in-flight reply', async () => {
  const late = deferred(); let read = 0;
  const f = fixture({ fetch: () => ++read === 1 ? Promise.resolve(board()) : late.promise });
  await f.header.refresh();
  const loading = f.header.refresh({ force: true }); await flush();
  f.setIdentity(null); assert.equal(await f.header.refresh(), '');
  assert.equal(f.calls[1].signal.aborted, true);
  late.resolve(board(1)); await loading;
  assert.deepEqual(f.changes, ['本周第5名', '']); assert.equal(f.calls.length, 2);
});

test('another account and a new bearer cannot inherit a prior owner cache or a late ranking response', async () => {
  const replies = [];
  const f = fixture({ fetch: () => { const task = deferred(); replies.push(task); return task.promise; } });
  const old = f.header.refresh(); await flush();
  f.setIdentity(identity('user-2', 'fixture-token-2'));
  const latest = f.header.refresh(); await flush();
  assert.equal(f.calls[0].signal.aborted, true);
  replies[0].resolve(board(1)); await old; assert.deepEqual(f.changes, []);
  replies[1].resolve(board(7, window, 'user-2')); await latest;
  assert.deepEqual(f.changes, ['本周第7名']);
  f.setIdentity(identity('user-2', 'fixture-token-3'));
  const renewed = f.header.refresh(); await flush();
  assert.deepEqual(f.changes, ['本周第7名', '']);
  replies[2].resolve(board(8, window, 'user-2')); await renewed;
  assert.deepEqual(f.changes, ['本周第7名', '', '本周第8名']);
});

test('an identity change discovered when a reply arrives clears the old context and queues the new owner read', async () => {
  const replies = [];
  const f = fixture({ fetch: () => { const task = deferred(); replies.push(task); return task.promise; } });
  const reading = f.header.refresh(); await flush();
  f.setIdentity(identity('user-2', 'fixture-token-2'));
  replies[0].resolve(board(1)); await flush();
  assert.equal(f.calls.length, 2); assert.deepEqual(f.changes, []);
  replies[1].resolve(board(9, window, 'user-2')); await reading;
  assert.deepEqual(f.changes, ['本周第9名']);
});

test('Monday in Beijing invalidates last week even at the exact end boundary', async () => {
  const f = fixture({ fetch: async (_period, _signal, count) => count === 1 ? board() : board(2, nextWindow) });
  await f.header.refresh();
  f.setTime(Date.parse(window.end) - 1); await f.header.refresh(); assert.equal(f.calls.length, 1);
  f.setTime(Date.parse(window.end));
  const next = f.header.refresh(); assert.deepEqual(f.changes, ['本周第5名', '']);
  assert.equal(await next, '本周第2名'); assert.equal(f.calls.length, 2);
});

test('a cross-week late response cannot publish last week and is replaced with a current-week read', async () => {
  const replies = [];
  const f = fixture({ fetch: () => { const task = deferred(); replies.push(task); return task.promise; } });
  const reading = f.header.refresh(); await flush();
  f.setTime(Date.parse(window.end)); replies[0].resolve(board(1)); await flush();
  assert.equal(f.calls.length, 2); assert.deepEqual(f.changes, []);
  replies[1].resolve(board(3, nextWindow)); await reading;
  assert.deepEqual(f.changes, ['本周第3名']);
});

test('suspending aborts pending work and ignored native late replies never alter a hidden header', async () => {
  const late = deferred(), f = fixture({ fetch: () => late.promise });
  const reading = f.header.refresh(); await flush();
  f.header.suspend(); assert.equal(f.calls[0].signal.aborted, true);
  late.resolve(board()); await reading; assert.deepEqual(f.changes, []);
  await f.header.refresh(); assert.equal(f.calls.length, 2); assert.deepEqual(f.changes, ['本周第5名']);
  f.header.suspend(); await f.header.refresh(); assert.equal(f.calls.length, 2, 'a successful same-week cache survives hide and show');
});

test('a queued read suspended before its microtask never contacts the network, and destroy is permanent', async () => {
  const f = fixture();
  const queued = f.header.refresh(); f.header.suspend(); await queued;
  assert.equal(f.calls.length, 0); assert.deepEqual(f.changes, []);
  await f.header.refresh(); assert.equal(f.calls.length, 1);
  f.header.destroy(); f.header.destroy();
  assert.equal(await f.header.refresh({ force: true }), ''); assert.equal(f.calls.length, 1);
  assert.deepEqual(f.changes, ['本周第5名']);
});

test('destroy during a native request ignores both its late success and failure', async () => {
  for (const failed of [false, true]) {
    const late = deferred(), f = fixture({ fetch: () => late.promise });
    const reading = f.header.refresh(); await flush(); f.header.destroy();
    assert.equal(f.calls[0].signal.aborted, true);
    if (failed) late.reject(new Error('late offline')); else late.resolve(board());
    await reading; assert.deepEqual(f.changes, []);
    await f.header.refresh(); assert.equal(f.calls.length, 1);
  }
});

test('invalid windows, rank claims and other users never become displayed rankings', async () => {
  for (const invalid of [{ ...board(), period: 'all' }, { ...board(), window: {} }, board('5'), board(0), board(-1),
    board(1.5), board(Number.MAX_SAFE_INTEGER + 1), board(2, window, 'another-user')]) {
    const f = fixture({ fetch: async () => invalid });
    assert.equal(await f.header.refresh(), '周榜暂不可用');
    for (let frame = 0; frame < 10; frame++) await f.header.refresh();
    assert.equal(f.calls.length, 1); assert.deepEqual(f.changes, ['周榜暂不可用']);
  }
});

test('network failures do not retry every animation frame but may retry on explicit force or the next appearance', async () => {
  let failing = true;
  const f = fixture({ fetch: async () => { if (failing) throw new Error('offline'); return board(6); } });
  await f.header.refresh();
  for (let frame = 0; frame < 60; frame++) await f.header.refresh();
  assert.equal(f.calls.length, 1); assert.deepEqual(f.changes, ['周榜暂不可用']);
  await f.header.refresh({ force: true }); assert.equal(f.calls.length, 2);
  f.header.suspend(); failing = false;
  assert.equal(await f.header.refresh(), '本周第6名'); assert.equal(f.calls.length, 3);
});

test('force after score submission replaces the cached rank, while ordinary refresh stays cached', async () => {
  const f = fixture({ fetch: async (_period, _signal, count) => board(count === 1 ? 5 : 2) });
  await f.header.refresh(); await f.header.refresh(); assert.equal(f.calls.length, 1);
  assert.equal(await f.header.refresh({ force: true }), '本周第2名');
  assert.equal(f.calls.length, 2); assert.deepEqual(f.changes, ['本周第5名', '本周第2名']);
});

test('force during an earlier read coalesces one serial follow-up and never displays the stale pre-submission rank', async () => {
  const replies = []; let active = 0, peak = 0;
  const f = fixture({ fetch: () => {
    active++; peak = Math.max(peak, active); const task = deferred(); replies.push(task);
    return task.promise.finally(() => active--);
  } });
  const first = f.header.refresh(); await flush();
  const forced = f.header.refresh({ force: true });
  assert.equal(forced, first); f.header.refresh({ force: true }); f.header.refresh();
  assert.equal(f.calls.length, 1);
  replies[0].resolve(board(8)); await flush();
  assert.equal(f.calls.length, 2); assert.deepEqual(f.changes, []);
  replies[1].resolve(board(2)); await first;
  assert.equal(peak, 1); assert.deepEqual(f.changes, ['本周第2名']);
});

test('forcing a read still in its initial queue needs no redundant follow-up', async () => {
  const f = fixture(); const reading = f.header.refresh();
  assert.equal(f.header.refresh({ force: true }), reading);
  await reading; assert.equal(f.calls.length, 1);
});

test('invalid clocks and display callback failures cannot interrupt input or create a request loop', async () => {
  const f = fixture(); f.setTime(NaN);
  assert.equal(await f.header.refresh(), '周榜暂不可用'); assert.equal(f.calls.length, 0);
  let calls = 0;
  const header = createWeeklyRankHeader({ session: () => identity(), async leaderboard() { calls++; return board(); } }, {
    clock: () => Date.parse('2026-12-08T06:00:00.000Z'), onChange() { throw new Error('unavailable display'); },
  });
  assert.equal(await header.refresh(), '本周第5名'); await header.refresh(); assert.equal(calls, 1);
});
