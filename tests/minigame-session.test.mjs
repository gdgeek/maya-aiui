import test from 'node:test';
import assert from 'node:assert/strict';
import { createMinigameSession } from '../network/minigame-session.js';

const id = 'endless-descent';
const identity = (user = 'a', token = 'token-' + user) => ({ accessToken: token, deviceBound: true,
  user: { id: user, phoneVerified: true } });
const row = (score = null) => ({ id, title: '是码鸭就下100层', scoreUnit: '层', unlocked: score !== null,
  bestScore: score, unlockedAt: score === null ? null : '2026-12-10T00:00:00.000Z' });
const deferred = () => { let resolve; const promise = new Promise(ok => { resolve = ok; }); return { promise, resolve }; };
function fixture({ entries = new Map(), request, origin = 'https://mini.test', current = identity() } = {}) {
  const calls = [], client = { origin, session: () => current,
    async request(path, options) { calls.push({ path, ...options }); return request ? request(path, options) : path.endsWith('/record') ? row(options.body.score) : { items: [row()] }; } };
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const changes = [], state = createMinigameSession(client, { storage, onChange: items => changes.push(items), clock: () => 1000 });
  return { state, client, entries, calls, changes, identity(next) { current = next; }, storage };
}

test('the registry is locked until actual play records zero, then persists a separate bounded outbox and maximum', async () => {
  const f = fixture({ request: () => { throw new Error('offline'); } });
  assert.equal(f.state.entries()[0].unlocked, false);
  await f.state.record(id, 0); assert.equal(f.state.entries()[0].unlocked, true); assert.equal(f.state.entries()[0].bestScore, 0);
  await f.state.record(id, 42); await f.state.record(id, 9);
  assert.equal(f.state.entries()[0].bestScore, 42);
  const key = 'maya-minigames-v1:https://mini.test:a', raw = f.entries.get(key);
  const cached = JSON.parse(raw); assert.deepEqual(cached.pending, { [id]: 42 });
  assert.doesNotMatch(raw, /token-|accessToken|signingKey|bindingId|campaign/);
  const reopened = fixture({ entries: f.entries, request: () => { throw new Error('offline'); } });
  assert.equal(reopened.state.entries()[0].unlocked, true); assert.equal(reopened.state.entries()[0].bestScore, 42);
  assert.equal(f.calls.every(call => call.path.includes('/minigames/') && call.method === 'PUT'), true);
});

test('refresh and records merge server and local maxima, coalescing a new result behind an in-flight zero', async () => {
  const first = deferred(); let puts = 0;
  const f = fixture({ request: (path, options) => path.endsWith('/record')
    ? ++puts === 1 ? first.promise : row(Math.max(73, options.body.score)) : { items: [row(73)] } });
  const unlocking = f.state.record(id, 0); const ending = f.state.record(id, 51);
  assert.equal(f.state.entries()[0].bestScore, 51); first.resolve(row(0)); await Promise.all([unlocking, ending]);
  assert.deepEqual(f.calls.map(call => call.body?.score), [0, 51]);
  assert.equal(f.state.entries()[0].bestScore, 73); await f.state.refresh();
  assert.equal(f.state.entries()[0].bestScore, 73);
  assert.deepEqual(JSON.parse(f.entries.get('maya-minigames-v1:https://mini.test:a')).pending, {});
});

test('a late response cannot unlock another user and a later same-user login can retry its own outbox', async () => {
  const waiting = deferred();
  const f = fixture({ request: () => waiting.promise });
  const old = f.state.record(id, 12);
  f.identity(identity('b')); assert.equal(f.state.entries()[0].unlocked, false);
  waiting.resolve(row(99)); await old;
  assert.equal(f.state.entries()[0].bestScore, null); assert.equal(f.calls.length, 1);
  assert.deepEqual(JSON.parse(f.entries.get('maya-minigames-v1:https://mini.test:a')).pending, { [id]: 12 });
  f.identity(identity('a', 'fresh-a'));
  assert.equal(f.state.entries()[0].bestScore, 12);
  f.client.request = async (path, options) => { f.calls.push({ path, ...options }); return row(options.body.score); };
  await f.state.sync(); assert.equal(f.calls.at(-1).token, 'fresh-a');
  assert.deepEqual(JSON.parse(f.entries.get('maya-minigames-v1:https://mini.test:a')).pending, {});
});

test('401 does not recover login or replay a mutation under a different account', async () => {
  const f = fixture({ request: () => { throw Object.assign(new Error('expired'), { status: 401 }); } });
  await f.state.record(id, 8); assert.equal(f.calls.length, 1);
  f.identity(identity('b')); await f.state.sync(); assert.equal(f.calls.length, 1);
  assert.equal(f.state.entries()[0].unlocked, false);
  assert.deepEqual(JSON.parse(f.entries.get('maya-minigames-v1:https://mini.test:a')).pending, { [id]: 8 });
});

test('malformed lists and old campaign data do not unlock the collection or block local play', async () => {
  const f = fixture({ entries: new Map([['leqi-campaign-v2', '{bad old json']]),
    request: () => ({ items: [{ ...row(3), unlockedAt: 'not a date' }] }) });
  await f.state.refresh(); assert.equal(f.state.entries()[0].unlocked, false);
  for (const bad of [-1, 1000001, 1.5, NaN, '3']) await f.state.record(id, bad);
  await f.state.record('future-placeholder', 1); assert.equal(f.calls.length, 1);
  assert.equal(f.state.entries().length, 2);
  assert.equal(f.entries.get('leqi-campaign-v2'), '{bad old json');
  f.identity(null); assert.equal(f.state.entries()[0].unlocked, false); await f.state.record(id, 3);
  assert.equal(f.calls.length, 1);
});

test('the same user on a different service cannot inherit or acknowledge another origin cache', async () => {
  const f = fixture({ request: () => { throw new Error('offline'); } }); await f.state.record(id, 30);
  const other = fixture({ entries: f.entries, origin: 'https://other.test' });
  assert.equal(other.state.entries()[0].unlocked, false);
  assert.equal(other.state.entries()[0].bestScore, null);
});

test('a detached page late receipt cannot overwrite a replacement page higher unsent record', async () => {
  const oldReply = deferred();
  const first = fixture({ request: () => oldReply.promise });
  const oldWrite = first.state.record(id, 10);
  first.state.detach();
  const replacement = fixture({ entries: first.entries, request: () => { throw new Error('offline on the new page'); } });
  await replacement.state.record(id, 100);
  const key = 'maya-minigames-v1:https://mini.test:a';
  const pending = first.entries.get(key);
  oldReply.resolve(row(10)); await oldWrite;
  assert.equal(first.entries.get(key), pending);
  assert.deepEqual(JSON.parse(pending).pending, { [id]: 100 });
  assert.equal(JSON.parse(pending).items[id].bestScore, 100);
  assert.equal(replacement.state.entries()[0].bestScore, 100);
});

test('a verified legacy Rokid binding can collect locally while an upgrade-required write remains queued for its own account', async () => {
  const legacy = { ...identity(), deviceBound: false, rokidBound: true };
  const f = fixture({ current: legacy, request: () => { throw Object.assign(new Error('signing upgrade required'), { status: 403 }); } });
  await f.state.record(id, 0);
  assert.equal(f.state.entries()[0].unlocked, true);
  assert.equal(f.state.entries()[0].bestScore, 0);
  assert.deepEqual(JSON.parse(f.entries.get('maya-minigames-v1:https://mini.test:a')).pending, { [id]: 0 });
  f.identity({ ...legacy, user: { id: 'b', phoneVerified: true } });
  assert.equal(f.state.entries()[0].unlocked, false);
  f.identity({ ...legacy, user: { ...legacy.user, phoneVerified: false } });
  assert.equal(f.state.entries()[0].unlocked, false);
  assert.equal(f.calls.length, 1);
});

test('anonymous zero unlocks locally without a session, any request, or an account pending record', async () => {
  const f = fixture({ current: null });
  f.client.session = () => { assert.fail('anonymous methods must not select an account context'); };
  assert.equal(f.state.localEntries()[0].unlocked, false);
  const writing = f.state.recordLocal(id, 0);
  assert.ok(writing instanceof Promise);
  const result = await writing;
  assert.equal(result[0].unlocked, true); assert.equal(result[0].bestScore, 0);
  assert.deepEqual(f.calls, []);
  const [[key, raw]] = [...f.entries];
  assert.equal(key, 'maya-minigames-local-v1:https://mini.test');
  assert.doesNotMatch(raw, /pending|accessToken|token-|userId|deviceId|bindingId|signingKey/);
  assert.deepEqual(Object.keys(JSON.parse(raw)), ['version', 'items']);
  const reopened = fixture({ current: null, entries: f.entries });
  assert.equal(reopened.state.localEntries()[0].unlocked, true);
  assert.equal(reopened.state.localEntries()[0].bestScore, 0);
  assert.equal(reopened.state.entries()[0].unlocked, false);
});

test('anonymous maxima are origin-isolated and returned arrays never expose mutable internal records', async () => {
  const f = fixture({ current: null });
  await f.state.recordLocal(id, 42); await f.state.recordLocal(id, 7);
  const result = f.state.localEntries();
  assert.equal(result[0].bestScore, 42);
  result[0].bestScore = 999; result[0].unlocked = false; result.push(row(5));
  f.changes[0][0].bestScore = 1000;
  assert.equal(f.state.localEntries()[0].bestScore, 42);
  assert.equal(f.state.localEntries().length, 2);
  f.client.origin = 'https://another.test';
  assert.equal(f.state.localEntries()[0].unlocked, false);
  await f.state.recordLocal(id, 0);
  assert.equal(f.state.localEntries()[0].bestScore, 0);
  f.client.origin = 'https://mini.test';
  assert.equal(f.state.localEntries()[0].bestScore, 42);
  assert.equal(f.calls.length, 0);
});

test('the first proven account claims anonymous unlocks once while later accounts cannot import them', async () => {
  const f = fixture({ current: null });
  const anonymous = f.state.captureOwner();
  await f.state.recordLocal(id, 100, anonymous);
  assert.equal(f.calls.length, 0);
  f.identity(identity()); await f.state.refresh();
  assert.equal(f.state.entries()[0].bestScore, 100);
  assert.deepEqual(f.calls.filter(call => call.method === 'PUT').map(call => call.body), [{ score: 100 }]);
  f.identity(identity('b')); await f.state.refresh();
  assert.equal(f.state.entries()[0].unlocked, false); assert.equal(f.state.localEntries()[0].unlocked, false);
  assert.equal(f.calls.filter(call => call.method === 'PUT').length, 1);
  const count = f.calls.length;
  await f.state.recordLocal(id, 120, anonymous);
  assert.equal(f.calls.length, count, 'the original anonymous attempt remains owned by A after B binds');
  f.identity(identity('a', 'new-a')); await f.state.sync();
  assert.equal(f.calls.at(-1).token, 'new-a'); assert.equal(f.calls.at(-1).body.score, 120);
  assert.equal(f.state.localEntries()[0].bestScore, 120);
});

test('owned local recording coalesces a higher result without aborting the same account write', async () => {
  const reply = deferred();
  const f = fixture({ request: (_path, options) => options.body.score === 8 ? reply.promise : row(options.body.score) });
  const accountWrite = f.state.record(id, 8);
  const signal = f.calls[0].signal;
  await f.state.recordLocal(id, 500);
  assert.equal(signal.aborted, false);
  assert.equal(f.calls.length, 1);
  assert.equal(f.state.entries()[0].bestScore, 500);
  reply.resolve(row(8)); await accountWrite;
  assert.deepEqual(JSON.parse(f.entries.get('maya-minigames-v1:https://mini.test:a')).pending, {});
  assert.equal(f.state.localEntries()[0].bestScore, 500);
});

test('anonymous writers re-read a shared maximum and detached old pages cannot overwrite it', async () => {
  const first = fixture({ current: null });
  await first.state.recordLocal(id, 0);
  const second = fixture({ current: null, entries: first.entries });
  await second.state.recordLocal(id, 100);
  await first.state.recordLocal(id, 5);
  const key = 'maya-minigames-local-v1:https://mini.test';
  assert.equal(JSON.parse(first.entries.get(key)).items[id].bestScore, 100);
  first.state.detach();
  await second.state.recordLocal(id, 200);
  const saved = first.entries.get(key), changes = first.changes.length;
  await first.state.recordLocal(id, 999);
  assert.equal(first.entries.get(key), saved);
  assert.equal(first.changes.length, changes);
  assert.equal(fixture({ current: null, entries: first.entries }).state.localEntries()[0].bestScore, 200);
  assert.equal(first.calls.length + second.calls.length, 0);
});

test('anonymous cache schema, bounds and registry validation reject corrupt or oversized data', async () => {
  const key = 'maya-minigames-local-v1:https://mini.test';
  const valid = { id, unlocked: true, bestScore: 12, unlockedAt: '2026-12-10T00:00:00.000Z' };
  const malformed = ['{invalid', ' '.repeat(16384),
    JSON.stringify({ version: 2, items: { [id]: valid } }),
    JSON.stringify({ version: 1, items: [valid] }),
    JSON.stringify({ version: 1, items: { [id]: valid }, pending: { [id]: 12 } }),
    JSON.stringify({ version: 1, items: { unknown: { ...valid, id: 'unknown' } } }),
    ...[{ bestScore: -1 }, { bestScore: 1000001 }, { bestScore: 1.2 }, { bestScore: '12' },
      { unlocked: false }, { unlockedAt: null }, { unlockedAt: 'invalid' }, { extra: 'untrusted' }]
      .map(change => JSON.stringify({ version: 1, items: { [id]: { ...valid, ...change } } })),
  ];
  for (const raw of malformed) {
    const f = fixture({ current: null, entries: new Map([[key, raw]]) });
    assert.equal(f.state.localEntries()[0].unlocked, false, raw.slice(0, 200));
    assert.equal(f.calls.length, 0);
  }
  const f = fixture({ current: null });
  for (const score of [-1, 1000001, 0.5, NaN, Infinity, '3']) await f.state.recordLocal(id, score);
  await f.state.recordLocal('future-placeholder', 3);
  assert.equal(f.entries.size, 0); assert.equal(f.state.localEntries()[0].unlocked, false);
  await f.state.recordLocal(id, 1000000);
  assert.equal(f.state.localEntries()[0].bestScore, 1000000);
  assert.equal(f.calls.length, 0);
});

test('anonymous in-memory unlocks survive unavailable storage without touching a user context', async () => {
  const client = { origin: 'https://storage-offline.test', session() { assert.fail('no account selection'); },
    request() { assert.fail('no network'); } };
  const state = createMinigameSession(client, { storage: {
    getItem() { throw new Error('read unavailable'); }, setItem() { throw new Error('write unavailable'); },
  } });
  await state.recordLocal(id, 0); await state.recordLocal(id, 19);
  assert.equal(state.localEntries()[0].unlocked, true);
  assert.equal(state.localEntries()[0].bestScore, 19);
});


test('offline records after binding stay with the last proven account and never upload under a replacement identity', async () => {
  const f = fixture({ request: () => { throw new Error('offline'); } });
  const a = f.state.captureOwner(); await f.state.recordLocal(id, 9, a);
  f.identity(null); const offline = f.state.captureOwner(); await f.state.recordLocal(id, 33, offline);
  const puts = f.calls.length; f.identity(identity('b')); await f.state.sync();
  assert.equal(f.calls.length, puts); assert.equal(f.state.localEntries()[0].unlocked, false);
  f.identity(identity('a', 'replacement-a'));
  f.client.request = async (path, options) => { f.calls.push({ path, ...options }); return row(options.body.score); };
  await f.state.sync(); assert.equal(f.calls.at(-1).token, 'replacement-a'); assert.equal(f.calls.at(-1).body.score, 33);
  assert.equal(f.state.localEntries()[0].bestScore, 33);
});

test('a fresh device restores the same account cloud collection and maximum without restoring a campaign checkpoint', async () => {
  const f = fixture({ request: () => ({ items: [row(88)] }) });
  await f.state.refresh(); assert.equal(f.state.localEntries()[0].bestScore, 88);
  assert.equal(f.state.entries()[0].unlocked, true); assert.equal(f.calls.length, 1);
  assert.ok(f.calls.every(call => call.path.includes('/minigames')));
  const restarted = fixture({ entries: f.entries }); assert.equal(restarted.state.localEntries()[0].bestScore, 88);
  assert.ok(![...f.entries.keys()].some(key => key.includes('campaign')));
});
