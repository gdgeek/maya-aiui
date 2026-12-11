import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayerProgressSession } from '../network/player-progress-session.js';
import { createMinigameSession } from '../network/minigame-session.js';

const identity = (id = 'a', token = 'token-' + id) => ({ accessToken: token, deviceBound: true,
  user: { id, phoneVerified: true } });
const value = stage => ({ maxStageReached: stage, maxCleared: stage - 1 });
const row = stage => ({ ...value(stage), updatedAt: '2026-12-10T00:00:00.000Z' });
const mini = score => ({ id: 'endless-descent', title: '是码鸭就下100层', scoreUnit: '层', unlocked: score !== null,
  bestScore: score, unlockedAt: score === null ? null : '2026-12-10T00:00:00.000Z' });
const deferred = () => { let resolve; const promise = new Promise(ok => { resolve = ok; }); return { promise, resolve }; };
function fixture({ entries = new Map(), current = null, request, origin = 'https://record.test' } = {}) {
  const calls = [], changes = [], remote = new Map();
  const client = { origin, session: () => current, async request(path, options = {}) {
    calls.push({ path, ...options });
    assert.ok(path.endsWith('/campaign-record') || path.includes('/minigames'), 'only separate historical APIs are allowed');
    if (request) return request(path, options);
    if (path.includes('/minigames')) return options.method === 'PUT' ? mini(options.body.score) : { items: [mini(null)] };
    if (options.method === 'PUT') {
      const old = remote.get(options.token);
      const accepted = old && old.maxStageReached >= options.body.maxStageReached ? old : row(options.body.maxStageReached);
      remote.set(options.token, accepted); return accepted;
    }
    return { record: remote.get(options.token) || null };
  } };
  const storage = { getItem: key => entries.get(key), setItem: (key, raw) => entries.set(key, raw) };
  const state = createPlayerProgressSession(client, { storage, onChange: item => changes.push(item), clock: () => 1000 });
  return { state, client, storage, entries, calls, changes, remote, identity(next) { current = next; } };
}

test('anonymous campaign history records maxima without a checkpoint, ranked run or network dependency', async () => {
  const entries = new Map([['leqi-campaign-v2', '{old ignored progress']]);
  const f = fixture({ entries }); const scope = f.state.captureOwner();
  assert.ok(scope); assert.equal(scope.userId, null); assert.equal(f.state.localRecord(), null);
  await f.state.record(value(1), scope); await f.state.record(value(20), scope); await f.state.record(value(4), scope);
  assert.equal(f.state.localRecord().maxStageReached, 20); assert.equal(f.state.localRecord().maxCleared, 19);
  assert.equal(f.calls.length, 0); assert.equal(entries.get('leqi-campaign-v2'), '{old ignored progress');
  const saved = entries.get('maya-campaign-record-local-v1:https://record.test');
  assert.doesNotMatch(saved, /score|seed|lives|runId|token|pending/);
  const recreated = fixture({ entries }); assert.equal(recreated.state.localRecord().maxStageReached, 20);
});

test('both history and collections share the first anonymous claim even when different modules observe later accounts', async () => {
  const f = fixture(); const games = createMinigameSession(f.client, { storage: f.storage });
  const historyScope = f.state.captureOwner(), gameScope = games.captureOwner();
  await f.state.record(value(7), historyScope); await games.recordLocal('endless-descent', 12, gameScope);
  f.identity(identity()); await f.state.refresh();
  assert.equal(f.calls.at(-1).token, 'token-a'); assert.deepEqual(f.calls.at(-1).body, value(7));
  f.identity(identity('b')); await games.refresh();
  assert.equal(games.localEntries()[0].unlocked, false);
  assert.equal(f.calls.filter(call => call.path.includes('/minigames/') && call.method === 'PUT').length, 0);
  f.identity(identity('a', 'fresh-a')); await games.refresh();
  assert.equal(games.localEntries()[0].bestScore, 12); assert.equal(f.calls.at(-1).token, 'fresh-a');
  f.identity(identity('b')); const before = f.calls.length; await f.state.record(value(15), historyScope);
  assert.equal(f.calls.length, before); assert.equal(f.state.localRecord(), null);
  f.identity(identity('a', 'third-a')); await f.state.sync();
  assert.deepEqual(f.calls.at(-1).body, value(15)); assert.equal(f.calls.at(-1).token, 'third-a');
});

test('A started attempts and later offline attempts remain A owned after B binds', async () => {
  const f = fixture({ current: identity(), request: () => { throw new Error('offline'); } });
  const scope = f.state.captureOwner(); await f.state.record(value(6), scope);
  f.identity(null); const offline = f.state.captureOwner(); assert.equal(offline.userId, 'a');
  await f.state.record(value(10), offline); const before = f.calls.length;
  f.identity(identity('b')); await f.state.sync(); assert.equal(f.state.localRecord(), null);
  await f.state.record(value(20), scope); assert.equal(f.calls.length, before);
  assert.equal(f.state.localRecord(), null, 'B must not see A maximum');
});

test('cloud history restores on a new device or new token while remaining independent of any playable save', async () => {
  const f = fixture({ current: identity(), request: () => ({ record: row(20) }) });
  await f.state.refresh(); assert.equal(f.state.localRecord().maxStageReached, 20);
  assert.deepEqual(Object.keys(f.state.localRecord()).sort(), ['maxCleared', 'maxStageReached', 'updatedAt']);
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].method, undefined);
  f.identity(identity('a', 'replacement')); await f.state.refresh(); assert.equal(f.calls.at(-1).token, 'replacement');
  assert.equal(f.state.localRecord().maxCleared, 19);
  assert.ok(![...f.entries.keys()].some(key => /maya-campaign-19|leqi-campaign/.test(key)));
});

test('401 writes stay pending for their own account and do not replay under a switched account', async () => {
  const f = fixture({ current: identity(), request: () => { throw Object.assign(new Error('expired'), { status: 401 }); } });
  const scope = f.state.captureOwner(); await f.state.record(value(20), scope); await f.state.sync();
  const before = f.calls.length; f.identity(identity('b')); await f.state.sync(); assert.equal(f.calls.length, before);
  f.identity(identity('a', 'new-a'));
  f.client.request = async (path, options) => { f.calls.push({ path, ...options }); return row(options.body.maxStageReached); };
  await f.state.sync(); assert.deepEqual(f.calls.at(-1).body, value(20)); assert.equal(f.calls.at(-1).token, 'new-a');
  assert.equal(JSON.parse(f.entries.get('maya-campaign-record-v1:https://record.test:a')).pending, null);
});

test('an in-flight first stage coalesces later progression and older timestamps never lower the maximum', async () => {
  const reply = deferred(); let puts = 0;
  const f = fixture({ current: identity(), request: (_path, options) => ++puts === 1 ? reply.promise : row(Math.max(10, options.body.maxStageReached)) });
  const scope = f.state.captureOwner(); await f.state.record(value(1), scope); await f.state.record(value(10), scope);
  assert.equal(f.state.localRecord().maxStageReached, 10); reply.resolve(row(1)); await f.state.sync();
  assert.deepEqual(f.calls.map(call => call.body), [value(1), value(10)]);
  await f.state.record(value(2), scope); await f.state.sync(); assert.equal(f.state.localRecord().maxStageReached, 10);
});

test('a detached page late receipt cannot erase a replacement page higher pending history', async () => {
  const reply = deferred(); const old = fixture({ current: identity(), request: () => reply.promise });
  await old.state.record(value(2), old.state.captureOwner()); const writing = old.state.sync(); old.state.detach();
  const next = fixture({ entries: old.entries, current: identity(), request: () => { throw new Error('offline'); } });
  await next.state.record(value(19), next.state.captureOwner());
  const key = 'maya-campaign-record-v1:https://record.test:a', saved = old.entries.get(key);
  reply.resolve(row(2)); await writing;
  assert.equal(old.entries.get(key), saved); assert.deepEqual(JSON.parse(saved).pending, value(19));
});

test('history input validation and returned copies do not expose or restore malformed progress', async () => {
  const f = fixture();
  for (const invalid of [null, {}, { ...value(1), score: 0 }, value(0), value(41), { maxStageReached: 20, maxCleared: 0 },
    { maxStageReached: '1', maxCleared: 0 }, { maxStageReached: 1.5, maxCleared: 0.5 }]) await f.state.record(invalid);
  assert.equal(f.state.localRecord(), null); assert.equal(f.calls.length, 0);
  await f.state.record(value(5)); const returned = f.state.localRecord(); returned.maxStageReached = 99;
  assert.equal(f.state.localRecord().maxStageReached, 5);
  f.client.origin = 'https://other.test'; assert.equal(f.state.localRecord(), null);
  f.client.origin = 'https://record.test'; assert.equal(f.state.localRecord().maxStageReached, 5);
});
