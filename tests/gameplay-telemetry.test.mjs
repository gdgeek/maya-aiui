import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { GAME_BUILD } from '../network/config.js';
import { createGameplayTelemetry } from '../network/gameplay-telemetry.js';

const origin = 'https://maya.example';
const day = 24 * 60 * 60 * 1000;
const atStart = [1, 1, 'endless-flight', 40, 0, 1, 412759103];
const atEnd = [2, 1, 0, 206, 18, 12, 20];
const ack = () => ({ ok: true, status: 200, json: async () => ({ ok: true }) });

function fixture() {
  let serial = 0;
  let now = day * 100;
  const records = new Map();
  const storage = {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: key => records.delete(key),
  };
  return {
    records,
    advance: elapsed => { now += elapsed; },
    client: fetcher => createGameplayTelemetry({ origin, storage, fetcher, clock: () => now,
      makeId: () => (++serial).toString(16).padStart(32, '0') }),
  };
}

function payload(options) {
  const value = options.headers['Content-Encoding'] === 'gzip' ? gunzipSync(options.body).toString() : options.body;
  return JSON.parse(value);
}

test('opt-in gates collection and an enabled play uploads a smaller valid gzip without credentials', async () => {
  const { records, client } = fixture();
  const requests = [];
  const telemetry = client(async (url, options) => { requests.push({ url, options }); return ack(); });
  telemetry.start(2);
  telemetry.event(atStart);
  await telemetry.flush();
  assert.equal(requests.length, 0);
  assert.equal(records.size, 0);

  assert.equal(telemetry.setEnabled(true), true);
  telemetry.start(2);
  telemetry.event(atStart);
  telemetry.event(atEnd);
  telemetry.event([4, 1]);
  telemetry.finish(0);
  await telemetry.flush();
  assert.equal(requests.length, 1);
  const { url, options } = requests[0];
  const batch = payload(options);
  assert.equal(url, origin + '/api/v1/games/leqi-manufacturing/telemetry/batches');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'error');
  assert.deepEqual(options.headers, { Accept: 'application/json', 'Content-Type': 'application/json',
    'Content-Encoding': 'gzip' });
  assert.ok(options.body.byteLength < Buffer.byteLength(JSON.stringify(batch)));
  assert.deepEqual(Object.keys(batch), ['v', 'id', 'play', 'mode', 'build', 'events']);
  assert.match(batch.id, /^[0-9a-f]{32}$/);
  assert.match(batch.play, /^[0-9a-f]{32}$/);
  assert.notEqual(batch.id, batch.play);
  assert.deepEqual(batch.events, [[0], atStart, atEnd, [4, 1], [5, 0]]);
  assert.equal(batch.build, GAME_BUILD);
  assert.equal(GAME_BUILD, JSON.parse(readFileSync(new URL('../app.json', import.meta.url))).nativeVersion);
  assert.equal(records.size, 1);
});

test('sealed batches retry with identical IDs and content after errors and a game restart', async () => {
  const { advance, client } = fixture();
  const requests = [];
  const telemetry = client(async (_url, options) => { requests.push(payload(options)); return { status: 503 }; });
  telemetry.setEnabled(true);
  telemetry.start(0);
  telemetry.event(atStart);
  await telemetry.flush();
  advance(10_000);
  await telemetry.flush();
  assert.equal(requests.length, 1);
  telemetry.event(atEnd);
  telemetry.finish(0);
  telemetry.suspend();

  const reopened = client(async (_url, options) => { requests.push(payload(options)); return ack(); });
  await reopened.flush();
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[0], requests[1]);
  assert.notEqual(requests[2].id, requests[1].id);
  assert.equal(requests[2].play, requests[1].play);
  assert.deepEqual(requests[2].events, [atEnd, [5, 0]]);
  await reopened.flush();
  assert.equal(requests.length, 3);
});

test('a settings page can revoke a pending upload and a new opt-in does not restore its queue', async () => {
  const { client } = fixture();
  const sent = [];
  let complete;
  let signal;
  const game = client(async (_url, options) => {
    signal = options.signal;
    sent.push(payload(options));
    if (sent.length === 1) return new Promise(resolve => { complete = resolve; });
    return ack();
  });
  game.setEnabled(true);
  game.start(1);
  game.event(atStart);
  const active = game.flush();
  await Promise.resolve();
  game.suspend();
  assert.equal(signal.aborted, true);

  const settings = client();
  assert.equal(settings.setEnabled(false), false);
  assert.equal(settings.setEnabled(true), true);
  await game.flush();
  complete(ack());
  await active;
  game.start(0);
  game.finish(1);
  await game.flush();
  assert.equal(sent.length, 2);
  assert.notEqual(sent[0].play, sent[1].play);
  assert.deepEqual(sent[1].events, [[0], [5, 1]]);
});

test('unsupported gzip transport retries the same batch as compact JSON', async () => {
  const { client } = fixture();
  const sent = [];
  const telemetry = client(async (_url, options) => {
    sent.push(options);
    return options.headers['Content-Encoding'] ? { status: 415 } : ack();
  });
  telemetry.setEnabled(true);
  telemetry.start(2);
  telemetry.event(atStart);
  telemetry.event(atEnd);
  telemetry.finish(1);
  await telemetry.flush();
  assert.equal(sent.length, 2);
  assert.deepEqual(payload(sent[0]), payload(sent[1]));
  assert.equal(typeof sent[1].body, 'string');
});

test('each batch stays within 40 events, dropping older batches at capacity and expiry', async () => {
  const { client, advance } = fixture();
  const sent = [];
  const telemetry = client(async (_url, options) => { sent.push(payload(options)); return ack(); });
  telemetry.setEnabled(true);
  telemetry.start(1);
  for (let i = 1; i <= 900; i++) telemetry.event([3, i]);
  telemetry.finish(1);
  await telemetry.flush();
  assert.equal(sent.length, 16);
  assert.ok(sent.every(batch => batch.events.length > 0 && batch.events.length <= 40));
  assert.equal(new Set(sent.map(batch => batch.id)).size, 16);
  assert.equal(new Set(sent.map(batch => batch.play)).size, 1);
  assert.deepEqual(sent[0].events[0], [3, 279 + 1]);

  telemetry.start(2);
  telemetry.event(atStart);
  telemetry.finish(1);
  advance(7 * day + 1);
  await telemetry.flush();
  assert.equal(sent.length, 16);
});
