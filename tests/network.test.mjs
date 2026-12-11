import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { bindingTicket, createGameClient, sessionStamp } from '../network/client.js';
import { createScoreSession } from '../network/score-session.js';
import { scanBindingCode } from '../network/scanner.js';
import { getAgentDeviceId } from '../network/device-identity.js';

const origin = 'https://game.example.test';
const ticket = 'x'.repeat(43);
function storage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}
function saved(id = '1', token = 'token-1') {
  return { origin, accessToken: token, user: { id, nickname: '玩家', phoneVerified: true, phoneMasked: '138****1234', avatarUrl: null },
    expiresAt: '2030-01-01T00:00:00Z' };
}
const ok = data => ({ ok: true, status: 200, json: async () => data });

test('leaderboard requests have explicit all/week periods and reject unsupported periods', async () => {
  const urls = [];
  const client = createGameClient({ origin, storage: storage(), fetcher: async url => {
    urls.push(new URL(url));
    return ok({ period: new URL(url).searchParams.get('period'), items: [], me: null });
  } });
  assert.equal((await client.leaderboard()).period, 'all');
  assert.equal((await client.leaderboard('week')).period, 'week');
  await assert.rejects(() => client.leaderboard('month'), /周期无效/);
  assert.equal(urls.length, 2);
  assert.equal(urls[0].searchParams.get('limit'), '3');
  assert.equal(urls[1].searchParams.get('gameId'), 'leqi-manufacturing');
});

test('only accepts a single pairing ticket on the configured HTTPS origin', () => {
  assert.equal(bindingTicket(`${origin}/bind?ticket=${ticket}`, origin), ticket);
  for (const raw of [
    `https://attacker.test/bind?ticket=${ticket}`, `${origin}/other?ticket=${ticket}`,
    `${origin}/bind?ticket=${ticket}&ticket=${ticket}`, `${origin}/bind?ticket=${ticket}&redirect=https://attacker.test`,
    `${origin}/bind?ticket=${ticket}#fragment`, `${origin}/bind?ticket=short`,
    `https://name:secret@game.example.test/bind?ticket=${ticket}`, 'javascript:alert(1)',
  ]) assert.throws(() => bindingTicket(raw, origin));
});

test('session is scoped to service origin, verified phone and expiration', () => {
  const local = storage();
  const client = createGameClient({ origin, storage: local, clock: () => Date.parse('2026-12-08') });
  client.acceptSession(saved());
  assert.equal(client.session().user.id, '1');
  const another = createGameClient({ origin: 'https://another.test', storage: local });
  assert.equal(another.session(), null);
  client.acceptSession({ ...saved(), user: { id: '1', phoneVerified: false } });
  assert.equal(client.session(), null);
  client.acceptSession({ ...saved(), expiresAt: '2020-01-01T00:00:00Z' });
  assert.equal(client.session(), null);
});

test('the post-scan challenge intent is one-use, verified, and expires with time or a session replacement', async () => {
  const local = storage();
  let time = Date.parse('2026-12-08');
  const client = createGameClient({ origin, storage: local, clock: () => time });
  const device = { ...saved(), deviceBound: true, agentDeviceId: 'cid_fixture' };
  client.acceptSession(device);
  client.queueChallengeAfterBinding();
  const home = createGameClient({ origin, storage: local, clock: () => time,
    fetcher: async () => ok({ user: device.user, deviceBound: true }) });
  await home.confirmDeviceSession(device.agentDeviceId);
  assert.equal(home.consumeChallengeAfterBinding(), true);
  assert.equal(home.consumeChallengeAfterBinding(), false);
  client.queueChallengeAfterBinding();
  client.lockLinkedSession();
  assert.equal(client.consumeChallengeAfterBinding(), false);
  client.acceptSession(device);
  client.queueChallengeAfterBinding();
  time += 30_001;
  assert.equal(client.consumeChallengeAfterBinding(), false);
  client.queueChallengeAfterBinding();
  client.acceptSession({ ...device, ...saved('2', 'new-token') });
  assert.equal(client.consumeChallengeAfterBinding(), false);
});

test('device identity reads only navigator.id and does not request a Rokid account', () => {
  const navigatorObject = { id: 'cid_fixture-device', account: { getProfile() { assert.fail('no account authorization'); } } };
  assert.equal(getAgentDeviceId({ navigatorObject }), navigatorObject.id);
  for (const id of [undefined, '', ' ', 'cid_ bad', 'id\n', 'x'.repeat(256), 123]) {
    assert.throws(() => getAgentDeviceId({ navigatorObject: { id } }), { code: 'DEVICE_ID_UNAVAILABLE' });
  }
  assert.equal(getAgentDeviceId({ navigatorObject: { id: 'opaque-id-without-cid-prefix' } }), 'opaque-id-without-cid-prefix');
});

test('network cleanup accepts native numeric timer IDs including zero', async t => {
  const cleared = [];
  t.mock.method(globalThis, 'setTimeout', () => 0);
  t.mock.method(globalThis, 'clearTimeout', id => {
    assert.ok(Number.isInteger(id), 'AIUI native clearTimeout requires an integer timer ID');
    cleared.push(id);
  });
  const client = createGameClient({ origin, storage: storage(), fetcher: async () => ok({ items: [] }) });
  await client.leaderboard();
  assert.deepEqual(cleared, [0]);
});

test('QR pairing sends the device identifier and one-use ticket without requesting Rokid credentials', async () => {
  const agentDeviceId = 'cid_original-opaque-device';
  const requests = [];
  const local = storage();
  const client = createGameClient({ origin, storage: local, fetcher: async (url, options) => {
    requests.push({ path: new URL(url).pathname, body: JSON.parse(options.body) });
    return ok({ ...saved(), deviceBound: true, accountCode: 'unexpected', user: { ...saved().user, rokidPhone: 'unneeded' } });
  } });
  await assert.rejects(() => client.claim(origin + '/bind?ticket=' + ticket, ''), /设备标识/);
  assert.equal(requests.length, 0);
  client.acceptSession(await client.claim(origin + '/bind?ticket=' + ticket, agentDeviceId));
  assert.equal(client.session().deviceBound, true);
  assert.equal(client.session().agentDeviceId, agentDeviceId);
  assert.doesNotMatch(local.getItem('leqi-device-session-v1'), /accountCode|rokidPhone|unexpected/);
  assert.equal(client.restoreRokid, undefined);
  assert.deepEqual(requests, [
    { path: '/api/v1/bindings/device/claim', body: { ticket, agentDeviceId } },
  ]);
});

const secureQr = `${origin}/bind?ticket=${'a'.repeat(64)}&mode=secure`;
const pairing = { requestId: '1'.repeat(32), claimSecret: '2'.repeat(64), confirmationCode: '042731',
  expiresAt: '2030-01-01T00:00:00Z' };
const signatureCredential = { bindingId: '3'.repeat(32), signingKey: '4'.repeat(64) };

test('secure QR displays the candidate code and resumes redemption after the account page closes', async () => {
  const local = storage();
  const calls = [];
  const first = createGameClient({ origin, storage: local, fetcher: async (url, options) => {
    calls.push([new URL(url).pathname, JSON.parse(options.body)]);
    return ok(pairing);
  } });
  assert.equal(bindingTicket(secureQr, origin), 'a'.repeat(64));
  assert.throws(() => bindingTicket(`${secureQr}&mode=secure`, origin));
  assert.throws(() => bindingTicket(secureQr.replace('mode=secure', 'mode=legacy'), origin));
  const controller = new AbortController();
  await assert.rejects(() => first.claim(secureQr, 'cid_fixture', controller.signal, code => {
    assert.equal(code, '042731');
    controller.abort();
  }), /已取消/);
  assert.deepEqual(calls, [['/api/v1/bindings/device/pending', { agentDeviceId: 'cid_fixture', ticket: 'a'.repeat(64) }]]);
  assert.equal(first.session(), null);

  const next = createGameClient({ origin, storage: local, pairingDelay: async () => {}, fetcher: async (url, options) => {
    assert.equal(new URL(url).pathname, `/api/v1/bindings/device/pending/${pairing.requestId}/redeem`);
    assert.deepEqual(JSON.parse(options.body), { claimSecret: pairing.claimSecret });
    calls.push('redeemed');
    if (calls.length === 2) return ok({ status: 'pending' });
    return ok({ ...saved(), status: 'confirmed', deviceBound: true, ...signatureCredential });
  } });
  assert.equal(next.resumePairing('other-device'), null);
  next.acceptSession(await next.resumePairing('cid_fixture', undefined, code => assert.equal(code, '042731')));
  assert.equal(next.session().bindingId, signatureCredential.bindingId);
  assert.equal(next.resumePairing('cid_fixture'), null);
  assert.equal(calls.length, 3);
});

test('signed upgrade keeps the exact bearer and queued result, signing each upload retry independently', async () => {
  const local = storage();
  const initial = { ...saved(), agentDeviceId: 'cid_fixture', deviceBound: true };
  const queued = { owner: sessionStamp(initial), runId: 'previous-run',
    result: { score: 1, cleared: 1, bossCleared: 0 } };
  const nonces = new Set();
  const client = createGameClient({ origin, storage: local, fetcher: async (url, options) => {
    const path = new URL(url).pathname;
    assert.equal(options.headers.Authorization, 'Bearer token-1');
    if (path === '/api/v1/bindings/device/pending') {
      assert.deepEqual(JSON.parse(options.body), { agentDeviceId: 'cid_fixture' });
      return ok(pairing);
    }
    if (path.endsWith('/redeem')) return ok({ ...initial, status: 'confirmed', ...signatureCredential });
    assert.equal(path, '/api/v1/runs/previous-run/result');
    assert.deepEqual(JSON.parse(options.body), queued.result);
    const { 'X-Device-Timestamp': ts, 'X-Device-Nonce': nonce, 'X-Device-Signature': signature } = options.headers;
    assert.match(nonce, /^[a-f0-9]{32}$/);
    assert.equal(nonces.has(nonce), false);
    nonces.add(nonce);
    const bytes = createHash('sha256').update(options.body).digest('hex');
    const input = JSON.stringify(['leqi-device-v1', origin, 'POST', path, bytes, signatureCredential.bindingId, ts, nonce]);
    assert.equal(signature, createHmac('sha256', Buffer.from(signatureCredential.signingKey, 'hex')).update(input).digest('hex'));
    if (nonces.size === 1) return { ok: false, status: 503, json: async () => ({ error: { code: 'UNAVAILABLE' } }) };
    return ok({ rank: 1 });
  } });
  client.acceptSession(initial);
  client.savePending(queued);
  assert.equal(client.needsSigningUpgrade(), true);
  await client.upgradeSigning('cid_fixture', undefined, code => assert.equal(code, '042731'));
  assert.equal(client.needsSigningUpgrade(), false);
  assert.equal(sessionStamp(client.session()), queued.owner);
  assert.deepEqual(client.pending(), queued);
  await assert.rejects(() => client.flushPending(), { status: 503 });
  assert.deepEqual(client.pending(), queued);
  assert.deepEqual(await client.flushPending(), { rank: 1 });
  assert.equal(client.pending(), null);
});

test('knowing a device ID without its saved token cannot recover a login', async () => {
  let requests = 0;
  const client = createGameClient({ origin, storage: storage(), fetcher: async () => { requests++; return ok({}); } });
  assert.equal(await client.confirmDeviceSession('cid_known-device'), null);
  assert.equal(client.session(), null);
  assert.equal(requests, 0);
});

test('a saved device session unlocks only after the server confirms the same bound account, keeping its token and queued score', async () => {
  const local = storage();
  const identity = { ...saved(), deviceBound: true, agentDeviceId: 'rokid-1' };
  const first = createGameClient({ origin, storage: local });
  first.acceptSession(identity);
  const pending = { owner: sessionStamp(identity), runId: 'saved-run' };
  first.savePending(pending);
  let respond;
  const client = createGameClient({ origin, storage: local, fetcher: (url, options) => {
    assert.equal(url, origin + '/api/v1/me');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer token-1');
    assert.equal(options.body, undefined);
    return new Promise(resolve => { respond = resolve; });
  } });
  const checking = client.confirmDeviceSession('rokid-1');
  assert.equal(client.session(), null);
  assert.equal(client.pending(), null);
  assert.deepEqual(JSON.parse(local.getItem('leqi-pending-result-v1')), pending);
  respond(ok({ user: identity.user, deviceBound: true }));
  assert.deepEqual(await checking, identity);
  assert.deepEqual(client.session(), identity);
  assert.deepEqual(client.pending(), pending);
});

test('startup confirmation refreshes public profile fields while keeping the device credential and pending score unchanged', async () => {
  const local = storage();
  const identity = { ...saved(), deviceBound: true, agentDeviceId: 'cid_profile-device' };
  const initial = createGameClient({ origin, storage: local });
  initial.acceptSession(identity);
  const owner = sessionStamp(identity);
  const pending = { owner, runId: 'profile-refresh-run', result: { score: 2, cleared: 2, bossCleared: 0 } };
  initial.savePending(pending);
  const pendingRaw = local.getItem('leqi-pending-result-v1');
  const client = createGameClient({ origin, storage: local, fetcher: async () => ok({
    deviceBound: true, accessToken: 'untrusted-replacement', expiresAt: '2099-01-01T00:00:00Z',
    user: { id: identity.user.id, nickname: '新的微信昵称', phoneVerified: true, phoneMasked: '139****5678',
      phone: 'private-full-phone', accountCode: 'private-account-code', avatarUrl: 'private-avatar' },
  }) });
  assert.equal(client.session(), null);
  const refreshed = await client.confirmDeviceSession(identity.agentDeviceId);
  assert.deepEqual(refreshed, { ...identity,
    user: { id: identity.user.id, nickname: '新的微信昵称', phoneVerified: true, phoneMasked: '139****5678', avatarUrl: null } });
  assert.deepEqual(client.storedSession(), refreshed);
  assert.equal(sessionStamp(refreshed), owner);
  assert.equal(local.getItem('leqi-pending-result-v1'), pendingRaw);
  assert.deepEqual(client.pending(), pending);
  assert.doesNotMatch(local.getItem('leqi-device-session-v1'), /private-|untrusted-replacement|2099/);
});

test('binding and profile refresh retain only canonical avatar URLs for the current account', async () => {
  const cos = 'https://maya-avatars-1251022382.cos.ap-nanjing.myqcloud.com';
  const first = `${cos}/avatars/1/${'a'.repeat(64)}.webp`;
  const latest = `${cos}/avatars/1/${'b'.repeat(64)}.webp`;
  let incoming = latest;
  const client = createGameClient({ origin, storage: storage(), fetcher: async url => ok({ ...saved(), deviceBound: true,
    user: { ...saved().user, avatarUrl: new URL(url).pathname.endsWith('/claim') ? first : incoming } }) });
  client.acceptSession(await client.claim(origin + '/bind?ticket=' + ticket, 'cid_avatar-device'));
  assert.equal(client.session().user.avatarUrl, first);
  assert.equal((await client.confirmDeviceSession('cid_avatar-device')).user.avatarUrl, latest);
  for (const avatarUrl of [null, latest + '?signature=secret', latest.replace('/1/', '/2/'), 'https://evil.test/avatar.webp']) {
    incoming = avatarUrl;
    assert.equal((await client.confirmDeviceSession('cid_avatar-device')).user.avatarUrl, null);
  }
});

test('malformed public profile fields retain safe cached values or a display default', async () => {
  for (const nickname of [undefined, null, {}, [], 123, '', ' ', 'x'.repeat(25), 'bad\nname']) {
    const client = createGameClient({ origin, storage: storage(), fetcher: async () => ok({
      deviceBound: true, user: { id: '1', phoneVerified: true, nickname, phoneMasked: { private: 'do-not-render' } },
    }) });
    const identity = { ...saved(), deviceBound: true, agentDeviceId: 'cid_profile-device' };
    client.acceptSession(identity);
    assert.deepEqual((await client.confirmDeviceSession(identity.agentDeviceId)).user, identity.user);
  }
  const client = createGameClient({ origin, storage: storage(), fetcher: async () => ok({
    deviceBound: true, user: { id: '1', phoneVerified: true, nickname: {}, phoneMasked: null },
  }) });
  client.acceptSession({ ...saved(), deviceBound: true, agentDeviceId: 'cid_profile-device',
    user: { id: '1', phoneVerified: true, nickname: [] } });
  assert.deepEqual((await client.confirmDeviceSession('cid_profile-device')).user,
    { id: '1', nickname: '微信玩家', phoneVerified: true, phoneMasked: null, avatarUrl: null });
});

test('a failed profile cache write leaves the device session locked and its queued score intact', async () => {
  const local = storage();
  const identity = { ...saved(), deviceBound: true, agentDeviceId: 'cid_profile-device' };
  const client = createGameClient({ origin, storage: local, fetcher: async () => ok({
    deviceBound: true, user: { ...identity.user, nickname: '最新昵称' },
  }) });
  client.acceptSession(identity);
  const pending = { owner: sessionStamp(identity), runId: 'profile-write-failure' };
  client.savePending(pending);
  local.setItem = () => { throw new Error('storage is full'); };
  await assert.rejects(() => client.confirmDeviceSession(identity.agentDeviceId), /storage is full/);
  assert.equal(client.session(), null);
  assert.deepEqual(client.storedSession(), identity);
  assert.deepEqual(JSON.parse(local.getItem('leqi-pending-result-v1')), pending);
});

test('revoked and explicitly unbound device sessions clear the saved identity and queued upload', async () => {
  for (const response of [
    { ok: false, status: 401, json: async () => ({ error: { code: 'LOGIN_REQUIRED' } }) },
    ok({ user: saved().user, deviceBound: false }),
  ]) {
    const local = storage();
    const client = createGameClient({ origin, storage: local, fetcher: async () => response });
    client.acceptSession({ ...saved(), deviceBound: true, agentDeviceId: 'rokid-1' });
    client.savePending({ owner: sessionStamp(client.session()), runId: 'revoked-run' });
    assert.equal(await client.confirmDeviceSession('rokid-1'), null);
    assert.equal(client.session(), null);
    assert.equal(client.storedSession(), null);
    assert.equal(local.getItem('leqi-pending-result-v1'), null);
  }
});

test('offline or malformed binding checks preserve the saved session and score while leaving it locked', async () => {
  for (const fetcher of [
    async () => { throw new TypeError('offline'); },
    ...[{}, { deviceBound: true }, { deviceBound: true, user: { id: 'another', phoneVerified: true } },
      { deviceBound: true, user: { id: '1', phoneVerified: false } }].map(data => async () => ok(data)),
  ]) {
    const local = storage();
    const client = createGameClient({ origin, storage: local, fetcher });
    const identity = { ...saved(), deviceBound: true, agentDeviceId: 'rokid-1' };
    client.acceptSession(identity);
    client.savePending({ owner: sessionStamp(identity), runId: 'offline-run' });
    await assert.rejects(() => client.confirmDeviceSession('rokid-1'), /无法连接|绑定状态无效/);
    assert.equal(client.session(), null);
    assert.deepEqual(client.storedSession(), identity);
    assert.equal(JSON.parse(local.getItem('leqi-pending-result-v1')).runId, 'offline-run');
  }
});

test('cancelled binding checks ignore late success and unauthorized replies without changing the saved account', async () => {
  for (const response of [
    ok({ user: saved().user, deviceBound: true }),
    { ok: false, status: 401, json: async () => ({ error: { code: 'LOGIN_REQUIRED' } }) },
  ]) {
    const local = storage();
    let respond;
    const client = createGameClient({ origin, storage: local, fetcher: () => new Promise(resolve => { respond = resolve; }) });
    const identity = { ...saved(), deviceBound: true, agentDeviceId: 'rokid-1' };
    client.acceptSession(identity);
    client.savePending({ owner: sessionStamp(identity), runId: 'cancelled-run' });
    const controller = new AbortController();
    const checking = client.confirmDeviceSession('rokid-1', controller.signal);
    controller.abort();
    respond(response);
    await assert.rejects(checking, /取消/);
    assert.equal(client.session(), null);
    assert.deepEqual(client.storedSession(), identity);
    assert.equal(JSON.parse(local.getItem('leqi-pending-result-v1')).runId, 'cancelled-run');
  }
});

test('late binding replies cannot clear or unlock a newly selected account or discard its score', async () => {
  for (const response of [
    ok({ user: saved().user, deviceBound: true }),
    ok({ user: saved().user, deviceBound: false }),
    { ok: false, status: 401, json: async () => ({ error: { code: 'LOGIN_REQUIRED' } }) },
  ]) {
    const local = storage();
    let respond;
    const client = createGameClient({ origin, storage: local, fetcher: () => new Promise(resolve => { respond = resolve; }) });
    client.acceptSession({ ...saved(), deviceBound: true, agentDeviceId: 'rokid-1' });
    const checking = client.confirmDeviceSession('rokid-1');
    const next = { ...saved('2', 'token-2'), deviceBound: true, agentDeviceId: 'rokid-2' };
    client.acceptSession(next);
    client.savePending({ owner: sessionStamp(next), runId: 'new-run' });
    client.lockLinkedSession();
    respond(response);
    assert.equal(await checking, null);
    assert.equal(client.session(), null);
    assert.deepEqual(client.storedSession(), next);
    assert.equal(JSON.parse(local.getItem('leqi-pending-result-v1')).runId, 'new-run');
  }
});

test('locking a linked session invalidates an in-flight check even when its account and token remain the same', async () => {
  let respond;
  const client = createGameClient({ origin, storage: storage(), fetcher: () => new Promise(resolve => { respond = resolve; }) });
  client.acceptSession({ ...saved(), deviceBound: true, agentDeviceId: 'rokid-1' });
  const checking = client.confirmDeviceSession('rokid-1');
  client.lockLinkedSession();
  respond(ok({ user: saved().user, deviceBound: true }));
  assert.equal(await checking, null);
  assert.equal(client.session(), null);
  assert.equal(client.storedSession().accessToken, 'token-1');
});

test('failed unlink keeps the old identity and pending upload, successful unlink and legacy logout use the right endpoints', async () => {
  let offline = true;
  const routes = [];
  const client = createGameClient({ origin, storage: storage(), fetcher: async (url, options) => {
    routes.push([options.method, new URL(url).pathname]);
    if (offline) throw new TypeError('offline');
    return ok({ ok: true });
  } });
  client.acceptSession({ ...saved(), deviceBound: true, agentDeviceId: 'old-rokid' });
  client.savePending({ owner: sessionStamp(client.session()), runId: 'old-run' });
  await assert.rejects(() => client.logout(), /无法连接/);
  assert.equal(client.session().user.id, '1');
  assert.equal(client.pending().runId, 'old-run');
  offline = false;
  await client.logout();
  assert.equal(client.session(), null);
  assert.equal(client.pending(), null);
  client.acceptSession(saved('2'));
  await client.logout();
  assert.deepEqual(routes, [
    ['DELETE', '/api/v1/bindings/device'], ['DELETE', '/api/v1/bindings/device'], ['POST', '/api/v1/auth/logout'],
  ]);
});

test('queued whole-run score retries exact run and payload after a lost response', async () => {
  let time = Date.parse('2026-12-08');
  const requests = [];
  let fail = true;
  const client = createGameClient({ origin, storage: storage(), clock: () => time, fetcher: async (url, options) => {
    requests.push({ url, token: options.headers.Authorization, body: JSON.parse(options.body) });
    if (url.endsWith('/runs')) return ok({ runId: 'run-1' });
    if (fail) { fail = false; throw new Error('connection lost'); }
    return ok({ runId: 'run-1', score: 42, bestScore: 42, rank: 1 });
  } });
  client.acceptSession(saved());
  const scores = createScoreSession(client, () => time);
  assert.equal(await scores.begin({ points: 0, attempted: 0 }), true);
  time += 14000;
  await assert.rejects(() => scores.finish({ points: 42, attempted: 37, cleared: 36, bossCleared: 3, maxCombo: 36, perfects: 33 }));
  const pending = client.pending();
  assert.equal(pending.runId, 'run-1');
  assert.deepEqual(pending.result, { score: 42, attempted: 37, cleared: 36, bossCleared: 3, maxCombo: 36, perfects: 33, durationMs: 14000 });
  assert.equal(scores.active(), null);
  time += 80000;
  await client.flushPending();
  assert.deepEqual(requests[1], requests[2]);
  assert.equal(client.pending(), null);
});

test('a different account cannot upload a previous account queued score or active run', async () => {
  let requests = 0;
  const client = createGameClient({ origin, storage: storage(), fetcher: async () => { requests++; return ok({ runId: 'run-old' }); } });
  client.acceptSession(saved());
  const scores = createScoreSession(client);
  await scores.begin({ points: 0, attempted: 0 });
  client.savePending({ owner: sessionStamp(client.session()), runId: 'run-old', result: { score: 1 } });
  client.acceptSession(saved('2', 'token-2'));
  assert.equal(client.pending(), null);
  assert.equal(scores.active(), null);
  assert.equal(await client.flushPending(), null);
  assert.equal(await scores.finish({ points: 1, attempted: 1 }), null);
  assert.equal(requests, 1);
});

test('restored local score cannot create a new cloud attempt', async () => {
  const client = createGameClient({ origin, storage: storage(), fetcher: async () => { throw new Error('must not fetch'); } });
  client.acceptSession(saved());
  const scores = createScoreSession(client);
  assert.equal(await scores.begin({ points: 12, attempted: 12 }), false);
});

test('preload reserves one ranked run without starting play and uses the actual play duration', async () => {
  let time = 0;
  let pending = null;
  let starts = 0;
  const client = {
    session: () => ({ ...saved(), deviceBound: true }),
    request: async () => ({ runId: 'prepared-' + ++starts }),
    pending: () => pending,
    savePending: result => { pending = result; },
    flushPending: async () => { const result = pending; pending = null; return result; },
  };
  const scores = createScoreSession(client, () => time);
  const fresh = { attempted: 0, points: 0 };
  assert.deepEqual(await Promise.all([scores.preload(), scores.preload()]), [true, true]);
  assert.equal(starts, 1);
  assert.equal(scores.active(), null);
  assert.equal(scores.beginPrepared({ attempted: 1, points: 0 }), false);
  time = 7_000;
  assert.equal(scores.beginPrepared(fresh), true);
  time = 10_500;
  const settled = await scores.finish({ attempted: 1, points: 1, cleared: 1, maxCombo: 1, perfects: 0 });
  assert.equal(settled.runId, 'prepared-1');
  assert.equal(settled.result.durationMs, 3_500);
  assert.equal(scores.beginPrepared(fresh), false);
  assert.equal(starts, 1);
});

test('a stale or aborted rank grant cannot attach to a run for another session', async () => {
  let current = { ...saved(), deviceBound: true };
  const replies = [];
  const client = {
    session: () => current,
    flushPending: async () => null,
    request: (_path, options) => new Promise(resolve => replies.push({ resolve, ...options })),
  };
  const scores = createScoreSession(client);
  const fresh = { attempted: 0, points: 0 };
  const old = scores.preload();
  await Promise.resolve();
  assert.equal(scores.beginPrepared(fresh), false);
  current = { ...saved('2', 'token-2'), deviceBound: true };
  const controller = new AbortController();
  const canceled = scores.preload(controller.signal);
  await Promise.resolve();
  assert.equal(replies[0].signal.aborted, true);
  controller.abort();
  const latest = scores.preload();
  await Promise.resolve();
  replies[2].resolve({ runId: 'current-grant' });
  assert.equal(await latest, true);
  replies[0].resolve({ runId: 'old-grant' });
  replies[1].resolve({ runId: 'canceled-grant' });
  assert.equal(await old, false);
  assert.equal(await canceled, false);
  assert.equal(scores.beginPrepared(fresh), true);
  assert.equal(scores.active().runId, 'current-grant');
});

test('a prepared run waits for an older queued result without blocking local play', async () => {
  let pending = false;
  let starts = 0;
  const client = {
    session: () => ({ ...saved(), deviceBound: true }),
    pending: () => pending,
    flushPending: async () => { pending = false; },
    request: async () => ({ runId: 'prepared-' + ++starts }),
  };
  const scores = createScoreSession(client);
  assert.equal(await scores.preload(), true);
  pending = true;
  assert.equal(scores.beginPrepared({ attempted: 0, points: 0 }), false);
  assert.equal(await scores.finish({ attempted: 1, points: 1 }), null);
  assert.equal(pending, true);
  assert.equal(await scores.preload(), true);
  assert.equal(starts, 1);
  assert.equal(scores.beginPrepared({ attempted: 0, points: 0 }), true);
  assert.equal(scores.active().runId, 'prepared-1');
});

test('late unauthorized response from old token cannot clear newly bound identity', async () => {
  let respond;
  const client = createGameClient({ origin, storage: storage(), fetcher: () => new Promise(resolve => { respond = resolve; }) });
  client.acceptSession(saved());
  const request = client.request('/me', { token: 'token-1' });
  client.acceptSession(saved('2', 'token-2'));
  respond({ ok: false, status: 401, json: async () => ({ error: { message: 'expired' } }) });
  await assert.rejects(() => request);
  assert.equal(client.session().user.id, '2');
});

test('camera tracks stop after detection failure and cancellation', async () => {
  let stops = 0;
  const track = { stop: () => { stops++; } };
  const navigatorObject = { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }) } };
  class Capture { async takePhoto() { return new Blob(['image']); } }
  class Detector { async detect() { return []; } }
  await assert.rejects(() => scanBindingCode({ navigatorObject, Capture, Detector }), /对准/);
  assert.ok(stops >= 1);
  stops = 0;
  const controller = new AbortController();
  class CancelledCapture { async takePhoto() { controller.abort(); return new Blob(['image']); } }
  await assert.rejects(() => scanBindingCode({ navigatorObject, Capture: CancelledCapture, Detector, signal: controller.signal }), /取消/);
  assert.ok(stops >= 1);
});

test('live binding scan skips unknown and ambiguous codes, releases each frame, and leaves the mic off', async () => {
  const valid = `${origin}/bind?ticket=${ticket}`;
  const secondValid = `${origin}/bind?ticket=${'y'.repeat(43)}`;
  const unrelated = 'https://unrelated.example.test/hello';
  const outcomes = [[unrelated], [valid, secondValid], [unrelated, valid, valid]];
  const closed = [];
  const constraints = [];
  let captures = 0;
  let stops = 0;
  const track = { stop() { stops++; } };
  const navigatorObject = { mediaDevices: { async getUserMedia(options) {
    constraints.push(options);
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  } } };
  class Capture {
    constructor(videoTrack) { assert.equal(videoTrack, track); }
    async grabFrame() {
      const index = captures++;
      return { index, close() { closed.push(index); } };
    }
    async takePhoto() { assert.fail('live scanning should not take a photo on this runtime'); }
  }
  class Detector {
    constructor(options) { assert.deepEqual(options, { formats: ['qr_code'] }); }
    async detect(frame) { return outcomes[frame.index].map(rawValue => ({ rawValue })); }
  }
  const selected = await scanBindingCode({ navigatorObject, Capture, Detector, accept(value) {
    try { return Boolean(bindingTicket(value, origin)); } catch { return false; }
  } });
  assert.equal(selected, valid);
  assert.equal(captures, 3);
  assert.deepEqual(closed, [0, 1, 2]);
  assert.equal(stops, 1);
  assert.deepEqual(constraints, [{ video: true, audio: false }]);
});

test('aborting in an in-flight live frame releases it and ignores its eventual result', async () => {
  const controller = new AbortController();
  let stops = 0;
  let closed = 0;
  let resolveDetection;
  let started;
  const detecting = new Promise(resolve => { started = resolve; });
  const track = { stop() { stops++; } };
  const navigatorObject = { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }) } };
  class Capture { async grabFrame() { return { close() { closed++; } }; } }
  class Detector {
    detect() {
      started();
      return new Promise(resolve => { resolveDetection = resolve; });
    }
  }
  const scan = scanBindingCode({ signal: controller.signal, navigatorObject, Capture, Detector, accept() {
    assert.fail('the cancelled frame must not be accepted');
  } });
  await detecting;
  controller.abort();
  assert.equal(stops, 1);
  resolveDetection([{ rawValue: `${origin}/bind?ticket=${ticket}` }]);
  await assert.rejects(scan, /取消/);
  assert.equal(closed, 1);
  assert.equal(stops, 1);
});

test('older capture runtimes do not open a system photo preview during automatic QR scanning', async () => {
  const valid = `${origin}/bind?ticket=${ticket}`;
  const settings = [];
  let stops = 0;
  const track = { stop() { stops++; } };
  const navigatorObject = { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }) } };
  class Capture { async takePhoto(options) { settings.push(options); return new Blob(['image']); } }
  class Detector { async detect() { return [{ rawValue: valid }]; } }
  assert.equal(await scanBindingCode({ navigatorObject, Capture, Detector, accept: value => value === valid }), valid);
  assert.deepEqual(settings, [{ quality: 'high', mode: 'wide', enableSystemPreview: false }]);
  assert.equal(stops, 1);
});

test('an endless run keeps its complete score snapshot and elapsed time beyond a week until final submission', async () => {
  let time = Date.parse('2026-12-08');
  const requests = [];
  const client = createGameClient({ origin, storage: storage(), clock: () => time, fetcher: async (url, options) => {
    requests.push({ path: new URL(url).pathname, body: JSON.parse(options.body) });
    return ok(url.endsWith('/runs') ? { runId: 'endless-run' } : { runId: 'endless-run', rank: null });
  } });
  client.acceptSession(saved());
  const scores = createScoreSession(client, () => time);
  await scores.begin({ points: 0, attempted: 0 });
  time += 8 * 86400000;
  assert.equal(scores.active().runId, 'endless-run'); assert.equal(requests.length, 1);
  const scoring = { points: 478, attempted: 420, cleared: 418, bossCleared: 30, maxCombo: 300, perfects: 250 };
  const finish = scores.finish(scoring);
  scoring.points = 0; scoring.attempted = 0;
  await finish;
  assert.deepEqual(requests[1].body, { score: 478, attempted: 420, cleared: 418, bossCleared: 30, maxCombo: 300, perfects: 250,
    durationMs: 8 * 86400000 });
  assert.equal(await scores.finish({ points: 900, attempted: 900 }), null);
  assert.equal(requests.length, 2);
});

test('offline avatar access stays on the bound glasses and profile changes or unlink discard local pixels', async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const device = { id: 'test-glasses' };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: device });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
    else delete globalThis.navigator;
  });
  const store = storage();
  const identity = { ...saved(), deviceBound: true, agentDeviceId: device.id };
  identity.user.avatarUrl = origin + '/api/v1/avatars/' + 'a'.repeat(64) + '.webp';
  let user = identity.user;
  const client = createGameClient({ origin, storage: store, fetcher: async () => ok({ deviceBound: true, user }) });
  client.acceptSession(identity);
  store.setItem('maya-avatar-v1', 'pixels');
  client.lockLinkedSession();
  assert.equal(client.session(), null);
  assert.equal(client.localAvatarSession().user.avatarUrl, user.avatarUrl);
  device.id = 'other-glasses';
  assert.equal(client.localAvatarSession(), null);
  device.id = identity.agentDeviceId;
  await client.confirmDeviceSession(device.id);
  assert.equal(store.getItem('maya-avatar-v1'), 'pixels');
  user = { ...user, avatarUrl: null };
  await client.confirmDeviceSession(device.id);
  assert.equal(store.getItem('maya-avatar-v1'), null);
  store.setItem('maya-avatar-v1', 'pixels');
  client.clearSession();
  assert.equal(client.localAvatarSession(), null);
  assert.equal(store.getItem('maya-avatar-v1'), null);
});
