import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameClient, sessionStamp } from '../network/client.js';

const origin = 'https://score.test';
const storage = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
};
const identity = (id = '1') => ({ origin, accessToken: 'token-' + id,
  user: { id, phoneVerified: true }, expiresAt: '2099-01-01T00:00:00.000Z' });

test('legacy weighted pending scores retry the same run using known clears without inventing a boss bonus', async () => {
  const calls = [];
  let online = false;
  const client = createGameClient({ origin, storage: storage(), fetcher: async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), token: options.headers.Authorization });
    if (!online) throw new Error('offline');
    return { ok: true, json: async () => ({ score: 24, bestScore: 24, rank: 1 }) };
  } });
  client.acceptSession(identity());
  const legacy = { score: 7035, cleared: 24, attempted: 25, maxCombo: 24, perfects: 22, durationMs: 120000 };
  client.savePending({ owner: sessionStamp(client.session()), runId: 'original-run', result: legacy });
  assert.deepEqual(client.pending().result, { ...legacy, score: 24, bossCleared: 0 });
  await assert.rejects(() => client.flushPending(), /offline/);
  assert.equal(client.pending().runId, 'original-run');
  online = true;
  await client.flushPending();
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[0].url, origin + '/api/v1/runs/original-run/result');
  assert.deepEqual(calls[0].body, { ...legacy, score: 24, bossCleared: 0 });
  assert.equal(client.pending(), null);
});

test('normal-and-boss pending results remain exact and another account cannot inherit an old pending run', async () => {
  let requests = 0;
  const client = createGameClient({ origin, storage: storage(), fetcher: async () => { requests++; throw new Error('must not fetch'); } });
  client.acceptSession(identity());
  const result = { score: 20, cleared: 18, bossCleared: 1, attempted: 20, maxCombo: 12, perfects: 8, durationMs: 80000 };
  client.savePending({ owner: sessionStamp(client.session()), runId: 'one-point-run', result });
  assert.deepEqual(client.pending().result, result);
  client.acceptSession(identity('2'));
  assert.equal(await client.flushPending(), null);
  assert.equal(requests, 0);
});
