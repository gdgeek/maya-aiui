import assert from 'node:assert/strict';
import test from 'node:test';
import { createCampaignSession } from '../network/campaign-session.js';
import { encodeCampaignProgress, campaignMutationPrefix } from '../pages/index/campaign-state.js';

const origin = 'https://campaign.example.test';
const route = '/games/leqi-manufacturing/campaign';
const clone = value => structuredClone(value);
const hexId = value => campaignMutationPrefix + value.toString(16).padStart(16, '0');
const legacyId = value => value.toString(16).padStart(32, '0');
const wire = state => encodeCampaignProgress(state);
const identity = user => ({ accessToken: `token-${user}`, deviceBound: true,
  user: { id: user, phoneVerified: true } });
const deferred = () => {
  let resolve;
  const promise = new Promise(yes => { resolve = yes; });
  return { promise, resolve };
};

function progress(offset = 0, seed = 7) {
  return { seed, offset, lives: 4, score: offset,
    scoring: { points: offset, combo: offset, maxCombo: offset,
      perfects: 0, cleared: offset, bossCleared: 0, attempted: offset } };
}

function harness(initial = { a: progress() }) {
  const records = new Map(Object.entries(initial).map(([user, state], index) => [user,
    { revision: state ? 1 : 0, state: state ? wire(state) : null, mutationId: state ? hexId(10_000 + index) : null }]));
  const entries = new Map(), requests = [], writes = [], statuses = [];
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key) };
  let session = identity('a');
  let intercept = null;
  let nextId = 100;
  const key = user => `maya-campaign-19-v1:${origin}:${user}`;

  function serve(call) {
    let record = records.get(call.user);
    if (!record) { record = { revision: 0, state: null, mutationId: null }; records.set(call.user, record); }
    if (call.method === 'GET') return clone(record);
    assert.equal(call.method, 'PUT');
    const body = call.body;
    assert.match(body.mutationId, /^[a-f0-9]{32}$/);
    assert.ok(body.mutationId.startsWith(campaignMutationPrefix), 'new writes identify the finite course');
    assert.deepEqual(Object.keys(body.state).sort(),
      ['version', 'seed', 'loop', 'chapter', 'offset', 'lives', 'score', 'scoreRule', 'scoring'].sort(),
      'the live API still receives only the exact V1 state fields');
    if (body.mutationId === record.mutationId) {
      assert.equal(body.revision, record.revision - 1, 'an idempotent retry keeps its original expected revision');
      assert.deepEqual(body.state, record.state, 'an idempotent retry must keep its exact state');
      return clone(record);
    }
    if (body.revision !== record.revision) {
      throw Object.assign(new Error('another device updated this campaign'), { status: 409, code: 'CAMPAIGN_CONFLICT' });
    }
    record = { revision: record.revision + 1, state: clone(body.state), mutationId: body.mutationId };
    records.set(call.user, record);
    writes.push({ user: call.user, ...clone(record) });
    return clone(record);
  }

  const client = {
    origin, session: () => session,
    async request(path, { method = 'GET', body, token, signal } = {}) {
      assert.equal(path, route, 'campaign traffic stays separate from ranked runs');
      assert.match(token, /^token-/);
      const call = { user: token.slice('token-'.length), method, body: body && clone(body), token, signal };
      requests.push(call);
      return intercept ? intercept(call, () => serve(call)) : serve(call);
    },
    startRun() { assert.fail('campaign storage must not create a ranked run'); },
    submit() { assert.fail('campaign storage must not submit a ranked score'); },
  };
  return { client, records, entries, requests, writes, statuses, key, storage,
    cache: user => JSON.parse(entries.get(key(user))),
    account(user) { session = identity(user); },
    hook(value) { intercept = value; },
    create() { return createCampaignSession(client, { storage, onStatus: value => statuses.push(value),
      makeMutationId: () => legacyId(nextId++) }); } };
}

test('the first new success tags an identical legacy snapshot as a new course save', async () => {
  const h = harness({ a: null });
  const firstWin = progress(1);
  h.records.set('a', { revision: 1, state: wire(firstWin), mutationId: legacyId(1) });
  const session = h.create();
  assert.deepEqual(await session.start(), progress());
  assert.deepEqual(await session.save(firstWin), firstWin);
  assert.equal(h.writes.length, 1);
  assert.deepEqual(await h.create().start(), firstWin);
});

test('campaign progress restores by verified account while an empty slot stays unwritten until progress', async () => {
  const a = progress(3, 11), b = progress(5, 22);
  const h = harness({ a, b });
  const session = h.create();
  assert.deepEqual(await session.start(), a);
  h.account('b');
  assert.deepEqual(await session.start(), b);
  assert.deepEqual(h.cache('a').state, wire(a));
  assert.deepEqual(h.cache('b').state, wire(b));
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.requests.map(call => call.token), ['token-a', 'token-b']);
  h.account('new-player');
  const created = await session.start();
  assert.equal(created.offset, 0);
  assert.equal(created.lives, 4);
  assert.equal(created.scoring.points, 0);
  assert.equal(h.records.get('new-player').state, null);
  assert.equal(h.writes.length, 0, 'entry never replaces a cloud slot with an empty course');
  assert.equal(await session.sync(), null);
  assert.equal(h.writes.length, 0);
  const checkpoint = progress(1, created.seed);
  assert.deepEqual(await session.save(checkpoint), checkpoint);
  assert.deepEqual(h.records.get('new-player').state, wire(checkpoint));
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].user, 'new-player');
});

test('an untagged legacy save is inspected without replacement, then starts the new course with the same seed', async () => {
  const h = harness({ a: null });
  const legacy = { version: 1, seed: 12345, loop: 3, chapter: 4, offset: 10, lives: 2, score: 22,
    scoreRule: 'cleared-boss-v1', scoring: { points: 22, combo: 4, maxCombo: 8, perfects: 4,
      cleared: 18, bossCleared: 2, attempted: 30 } };
  const record = { revision: 17, state: legacy, mutationId: legacyId(999) };
  h.records.set('a', clone(record));
  const oldCacheKey = `maya-campaign-v1:${origin}:a`;
  const oldCache = JSON.stringify({ revision: 16, state: legacy, desired: legacy,
    pending: { revision: 16, mutationId: legacyId(999), state: legacy }, blocked: false });
  h.entries.set(oldCacheKey, oldCache);
  const session = h.create();
  assert.deepEqual(await session.preload(), { ...record, state: null });
  assert.equal(h.entries.size, 1, 'a preload does not create the new course cache');
  assert.deepEqual(await session.start(), progress(0, legacy.seed));
  assert.deepEqual(h.requests.map(call => call.method), ['GET', 'GET']);
  assert.deepEqual(h.records.get('a'), record, 'entry preserves the historical cloud snapshot');
  assert.equal(h.entries.get(oldCacheKey), oldCache, 'legacy pending mutations are not rewritten or replayed as new content');
  assert.equal(h.writes.length, 0);
  await session.sync();
  assert.equal(h.writes.length, 0, 'an empty new attempt never initializes over the legacy save');
  const advanced = progress(1, legacy.seed);
  assert.deepEqual(await session.save(advanced), advanced);
  const put = h.requests.find(call => call.method === 'PUT');
  assert.equal(put.body.revision, record.revision);
  assert.ok(put.body.mutationId.startsWith(campaignMutationPrefix));
  assert.deepEqual(put.body.state, wire(advanced));
  assert.equal(h.records.get('a').revision, 18);
});

test('a saved nineteenth success remains a terminal checkpoint after reload without another write', async () => {
  const finished = progress(19, 11);
  const h = harness({ a: finished });
  const session = h.create();
  assert.deepEqual((await session.preload()).state, finished);
  assert.deepEqual(await session.start(), finished);
  assert.deepEqual(await session.sync(), wire(finished));
  assert.deepEqual(await session.save(finished), finished);
  assert.equal(h.writes.length, 0, 'a completed course does not initialize a next loop');
});

test('each completed round can save immediately and rapid later rounds coalesce behind the in-flight write', async () => {
  const h = harness();
  const session = h.create();
  await session.start();
  for (const offset of [1, 2, 3]) assert.deepEqual(await session.save(progress(offset)), progress(offset));
  assert.deepEqual(h.writes.map(write => write.state.offset), [1, 2, 3]);
  assert.deepEqual(h.writes.map(write => write.revision), [2, 3, 4]);

  const gate = deferred();
  let held = false;
  h.hook(async (call, serve) => {
    const response = serve();
    if (call.method === 'PUT' && !held) { held = true; await gate.promise; }
    return response;
  });
  const fourth = session.save(progress(4));
  const fifth = session.save(progress(5));
  const sixth = session.save(progress(6));
  assert.equal(h.writes.length, 4, 'later rounds wait behind the fourth-round request');
  gate.resolve();
  const saved = await Promise.all([fourth, fifth, sixth]);
  assert.ok(saved.every(state => state.offset === 6));
  assert.deepEqual(h.writes.map(write => write.state.offset), [1, 2, 3, 4, 6]);
  assert.deepEqual(h.records.get('a').state, wire(progress(6)));
  assert.equal(h.cache('a').pending, null);
  assert.equal(h.cache('a').desired, null);
});

test('a lost PUT reply retries the same revision, mutation ID and snapshot exactly once at the server', async () => {
  const h = harness();
  const session = h.create();
  await session.start();
  let lost = false;
  h.hook((call, serve) => {
    const response = serve();
    if (call.method === 'PUT' && !lost) { lost = true; throw new Error('reply was lost'); }
    return response;
  });
  await assert.rejects(session.save(progress(1)), /reply was lost/);
  const first = h.requests.find(call => call.method === 'PUT').body;
  assert.deepEqual(h.cache('a').pending, first);
  assert.deepEqual(await session.sync(), wire(progress(1)));
  const puts = h.requests.filter(call => call.method === 'PUT');
  assert.equal(puts.length, 2);
  assert.deepEqual(puts[1].body, first);
  assert.equal(h.writes.length, 1);
  assert.equal(h.records.get('a').revision, 2);
  assert.equal(h.cache('a').pending, null);
  assert.deepEqual(await session.save(progress(2)), progress(2));
  assert.notEqual(h.requests.at(-1).body.mutationId, first.mutationId);
  assert.equal(h.records.get('a').revision, 3);
});

test('restarting resolves the persisted uncertain write before fetching authoritative progress', async () => {
  const h = harness();
  const firstSession = h.create();
  await firstSession.start();
  h.hook((call, serve) => {
    const response = serve();
    if (call.method === 'PUT') throw new Error('device lost its connection');
    return response;
  });
  await assert.rejects(firstSession.save(progress(1)), /lost its connection/);
  const pending = clone(h.cache('a').pending);
  firstSession.close();
  h.hook(null);
  const before = h.requests.length;
  const restored = await h.create().start();
  assert.deepEqual(restored, progress(1));
  const resumed = h.requests.slice(before);
  assert.deepEqual(resumed.map(call => call.method), ['PUT', 'GET']);
  assert.deepEqual(resumed[0].body, pending);
  assert.equal(h.writes.length, 1, 'replaying the lost acknowledgement does not create another write');
  assert.equal(h.cache('a').pending, null);
});

test('late responses from a previous account cannot replace the next account or its cache', async t => {
  for (const delayedMethod of ['GET', 'PUT']) {
    await t.test(`late ${delayedMethod}`, async () => {
      const a = progress(0, 11), b = progress(4, 22);
      const h = harness({ a, b });
      const session = h.create();
      if (delayedMethod === 'PUT') await session.start();
      const gate = deferred();
      h.hook(async (call, serve) => {
        const response = serve();
        if (call.user === 'a' && call.method === delayedMethod) await gate.promise;
        return response;
      });
      const old = delayedMethod === 'GET' ? session.start() : session.save(progress(1, 11));
      const oldRejected = assert.rejects(old, /账号已变化/);
      const oldCall = h.requests.at(-1);
      h.account('b');
      assert.deepEqual(await session.start(), b);
      assert.equal(oldCall.signal.aborted, true);
      assert.deepEqual(await session.save(progress(5, 22)), progress(5, 22));
      const statusCount = h.statuses.length;
      gate.resolve();
      await oldRejected;
      assert.equal(h.statuses.length, statusCount, 'a stale response emits no status for the current player');
      assert.deepEqual(h.cache('b').state, wire(progress(5, 22)));
      assert.deepEqual(await session.sync(), wire(progress(5, 22)));
      assert.deepEqual(h.records.get('b').state, wire(progress(5, 22)));
    });
  }
});

test('a CAS conflict blocks old-device writes until the newer cloud checkpoint is reloaded', async () => {
  const h = harness();
  const session = h.create();
  await session.start();
  h.records.set('a', { revision: 2, mutationId: hexId(99_999), state: wire(progress(5)) });
  await assert.rejects(session.save(progress(1)), error => error.status === 409);
  assert.equal(h.cache('a').blocked, true);
  assert.equal(h.statuses.at(-1), 'conflict');
  const requests = h.requests.length;
  await assert.rejects(session.save(progress(2)), error => error.code === 'CAMPAIGN_CONFLICT');
  await assert.rejects(session.sync(), error => error.code === 'CAMPAIGN_CONFLICT');
  assert.equal(h.requests.length, requests);
  assert.deepEqual(h.records.get('a').state, wire(progress(5)));
  assert.deepEqual(await session.start(), progress(5));
  assert.equal(h.cache('a').blocked, false);
  assert.deepEqual(await session.save(progress(6)), progress(6));
  assert.deepEqual(h.writes.map(write => write.state.offset), [6]);
  assert.equal(h.records.get('a').revision, 3);
});

test('a temporary GET failure can use only this account cache, while auth and conflicted caches require a reload', async () => {
  const a = progress(3, 11);
  const h = harness({ a });
  await h.create().start();
  h.hook(() => { throw new Error('temporary network failure'); });
  assert.deepEqual(await h.create().start(), a);
  assert.equal(h.statuses.at(-1), 'pending');
  h.account('b');
  await assert.rejects(h.create().start(), /temporary network failure/);
  assert.equal(h.entries.has(h.key('b')), false, 'another account cannot acquire the existing player cache');
  h.account('a');
  h.hook(() => { throw Object.assign(new Error('token expired'), { status: 401 }); });
  await assert.rejects(h.create().start(), /token expired/);
  const cache = h.cache('a');
  h.entries.set(h.key('a'), JSON.stringify({ ...cache, blocked: true }));
  h.hook(() => { throw new Error('cannot fetch the newer device state'); });
  await assert.rejects(h.create().start(), /cannot fetch/);
});

test('invalid cloud progress responses are rejected rather than manufacturing a new campaign', async t => {
  const valid = wire(progress(2));
  const malformed = [
    { revision: -1, state: null },
    { revision: 0, state: valid },
    { revision: 1, state: null, mutationId: hexId(1) },
    { revision: 1, state: valid, mutationId: 'not-an-id' },
    { revision: 1, state: { ...valid, score: 999 }, mutationId: hexId(1) },
    { revision: 1, state: { ...valid, scoring: { ...valid.scoring, bossCleared: undefined } }, mutationId: hexId(1) },
    { revision: 1, state: { ...valid, loop: 2 }, mutationId: hexId(1) },
    { revision: 1, state: { ...valid, chapter: (valid.chapter + 1) % 9 }, mutationId: hexId(1) },
  ];
  for (const [index, response] of malformed.entries()) {
    await t.test(`malformed response ${index + 1}`, async () => {
      const h = harness();
      h.hook(() => clone(response));
      await assert.rejects(h.create().start(), /存档无效/);
      assert.equal(h.writes.length, 0);
      assert.equal(h.entries.has(h.key('a')), false);
    });
  }
});

test('a malformed GET remains a protocol error even when a valid owner cache exists', async () => {
  const h = harness({ a: progress(2) });
  await h.create().start();
  h.hook(() => ({ revision: 1, state: wire(progress(3)), mutationId: 'damaged' }));
  await assert.rejects(h.create().start(), /存档无效/);
  assert.deepEqual(h.cache('a').state, wire(progress(2)));
  assert.equal(h.writes.length, 0);
});

test('an unconfirmed PUT response retains the exact pending state for a later successful retry', async () => {
  const h = harness();
  const session = h.create();
  await session.start();
  let corrupted = false;
  h.hook((call, serve) => {
    const response = serve();
    if (call.method === 'PUT' && !corrupted) { corrupted = true; return { ...response, state: wire(progress(2)) }; }
    return response;
  });
  await assert.rejects(session.save(progress(1)), error => error.code === 'INVALID_CAMPAIGN_RESPONSE');
  const pending = clone(h.cache('a').pending);
  assert.deepEqual(pending.state, wire(progress(1)));
  assert.deepEqual(await session.sync(), wire(progress(1)));
  const puts = h.requests.filter(call => call.method === 'PUT');
  assert.deepEqual(puts[1].body, puts[0].body);
  assert.equal(h.writes.length, 1);
});

test('preloading validates and returns a cloud snapshot without starting a campaign or writing a cache', async () => {
  const h = harness({ a: progress(3, 11) });
  const session = h.create();
  const snapshot = await session.preload();
  assert.deepEqual(snapshot, { ...h.records.get('a'), state: progress(3, 11) });
  assert.deepEqual(h.requests.map(call => call.method), ['GET']);
  assert.equal(h.entries.size, 0);
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.statuses, []);
  assert.equal(await session.save(progress(4, 11)), null, 'preloading does not create an active save context');
});

test('preloading an empty cloud slot never creates or saves a replacement campaign', async () => {
  const h = harness({ a: null });
  assert.deepEqual(await h.create().preload(), { revision: 0, state: null, mutationId: null });
  assert.deepEqual(h.requests.map(call => call.method), ['GET']);
  assert.equal(h.records.get('a').revision, 0);
  assert.equal(h.entries.size, 0);
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.statuses, []);
});

test('preloading leaves an uncertain pending write and the active save context untouched', async () => {
  const h = harness();
  const session = h.create();
  await session.start();
  let lost = false;
  h.hook((call, serve) => {
    const response = serve();
    if (call.method === 'PUT' && !lost) { lost = true; throw new Error('lost reply'); }
    return response;
  });
  await assert.rejects(session.save(progress(1)), /lost reply/);
  const cache = h.entries.get(h.key('a'));
  const statusCount = h.statuses.length;
  const requestCount = h.requests.length;
  assert.deepEqual((await session.preload()).state, progress(1));
  assert.deepEqual(h.requests.slice(requestCount).map(call => call.method), ['GET']);
  assert.equal(h.entries.get(h.key('a')), cache, 'a successful inspection cannot acknowledge or discard the pending mutation');
  assert.equal(h.statuses.length, statusCount);
  assert.deepEqual(await session.sync(), wire(progress(1)));
  assert.equal(h.writes.length, 1, 'the original save context still retries the exact mutation');
  assert.equal(h.cache('a').pending, null);
});

test('campaign entry fetches again after a preload so a newer device checkpoint wins', async () => {
  const h = harness();
  const session = h.create();
  assert.deepEqual((await session.preload()).state, progress());
  h.records.set('a', { revision: 2, state: wire(progress(5)), mutationId: hexId(55_555) });
  assert.deepEqual(await session.start(), progress(5));
  assert.deepEqual(h.requests.map(call => call.method), ['GET', 'GET']);
  assert.equal(h.writes.length, 0);
});

test('preload cancellation rejects promptly even when the transport delivers a late response', { timeout: 1000 }, async () => {
  const h = harness();
  const session = h.create();
  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  await assert.rejects(session.preload(alreadyAborted.signal), error => error.name === 'AbortError');
  assert.equal(h.requests.length, 0);
  const gate = deferred();
  h.hook(async (_call, serve) => { const response = serve(); await gate.promise; return response; });
  const controller = new AbortController();
  const preload = session.preload(controller.signal);
  assert.equal(h.requests[0].signal, controller.signal);
  controller.abort();
  await assert.rejects(preload, error => error.name === 'AbortError');
  gate.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.entries.size, 0);
  assert.deepEqual(h.statuses, []);
  assert.equal(h.writes.length, 0);
});

test('preloading rejects an account, credential or binding change before the response arrives', async t => {
  for (const change of ['account', 'credential', 'binding']) {
    await t.test(change, async () => {
      const h = harness({ a: progress(1, 11), b: progress(2, 22) });
      const session = h.create();
      const gate = deferred();
      h.hook(async (_call, serve) => { const response = serve(); await gate.promise; return response; });
      const preload = session.preload();
      const rejected = assert.rejects(preload, /账号已变化/);
      if (change === 'account') h.account('b');
      else {
        const current = h.client.session();
        h.client.session = () => change === 'credential'
          ? { ...current, accessToken: 'replacement-credential' } : { ...current, deviceBound: false };
      }
      gate.resolve();
      await rejected;
      assert.equal(h.requests[0].token, 'token-a');
      assert.equal(h.entries.size, 0);
      assert.equal(h.writes.length, 0);
      assert.deepEqual(h.statuses, []);
    });
  }
});

test('preload refuses unbound access, malformed responses and network fallback to a local cache', async () => {
  const h = harness({ a: progress(2) });
  const session = h.create();
  await session.start();
  const cache = h.entries.get(h.key('a'));
  h.hook(() => ({ revision: 1, state: wire(progress(3)), mutationId: 'damaged' }));
  await assert.rejects(session.preload(), error => error.code === 'INVALID_CAMPAIGN_RESPONSE');
  h.hook(() => { throw new Error('network unavailable'); });
  await assert.rejects(session.preload(), /network unavailable/);
  assert.equal(h.entries.get(h.key('a')), cache);
  assert.equal(h.writes.length, 0);
  const before = h.requests.length;
  h.client.session = () => null;
  await assert.rejects(session.preload(), /请先扫码绑定微信/);
  assert.equal(h.requests.length, before);
});
