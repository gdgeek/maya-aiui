import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createGameClient } from '../network/client.js';

const origin = 'https://startup.example.test';
const campaignRoute = '/api/v1/games/leqi-manufacturing/campaign';
const flush = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function progress(offset = 6) {
  return { version: 1, seed: 1, loop: 1, chapter: 0, offset, lives: 3, score: offset,
    scoreRule: 'cleared-boss-v1', scoring: { points: offset, combo: offset, maxCombo: offset,
      perfects: 0, cleared: offset, bossCleared: 0, attempted: offset } };
}
function campaign(state = progress()) {
  return { revision: state ? 1 : 0, state, mutationId: state ? '00000000000000000000000000000001' : null,
    updatedAt: state ? '2026-12-09T00:00:00.000Z' : null };
}
function board() {
  return { period: 'week', window: { start: new Date(Date.now() - 86400000).toISOString(),
    end: new Date(Date.now() + 6 * 86400000).toISOString() },
  items: [], me: { userId: 'startup-owner', rank: 3, score: 40 } };
}
const account = nickname => ({ id: 'startup-owner', nickname, phoneVerified: true, phoneMasked: '138****0000' });

// Run the actual .ink lifecycle/input methods and real networking helpers.
// Canvas/audio are inert; only page-owned startup timers use a virtual clock.
async function fixture(t, { credential = true, me, rank, savedCampaign, ignoreAbort = false } = {}) {
  const entries = new Map(), calls = [], navigations = [], exits = [];
  const counts = { begin: 0, finish: 0 };
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key) };
  let cloud = campaign(), time = 100, nextTimer = 0, activeScore = null;
  const timers = new Map();
  const setTimer = (callback, delay = 0) => {
    const id = nextTimer++;
    timers.set(id, { callback, at: time + Number(delay) });
    return id;
  };
  function advance(ms) {
    time += ms;
    for (let count = 0; count < 100; count++) {
      const due = [...timers].find(([, job]) => job.at <= time);
      if (!due) return;
      timers.delete(due[0]); due[1].callback();
    }
    assert.fail('startup timer loop did not settle');
  }
  async function fetcher(url, options) {
    const pathname = new URL(url).pathname;
    const call = { pathname, method: options.method || 'GET', signal: options.signal };
    calls.push(call);
    let response;
    if (pathname === '/api/v1/me') response = me ? me(call) : { user: account('最新昵称'), deviceBound: true, bound: true, rokidBound: false };
    else if (pathname === '/api/v1/leaderboard') response = rank ? rank(call) : board();
    else if (pathname === campaignRoute) {
      if (call.method === 'GET') response = savedCampaign ? savedCampaign(call) : cloud;
      else {
        assert.equal(call.method, 'PUT');
        const body = JSON.parse(options.body);
        cloud = { revision: body.revision + 1, state: body.state, mutationId: body.mutationId, updatedAt: new Date().toISOString() };
        response = cloud;
      }
    } else assert.fail('unexpected startup route: ' + pathname);
    const data = await new Promise((resolve, reject) => {
      const abort = () => reject(Object.assign(new Error('aborted test request'), { name: 'AbortError' }));
      if (!ignoreAbort && options.signal.aborted) { abort(); return; }
      if (!ignoreAbort) options.signal.addEventListener('abort', abort, { once: true });
      Promise.resolve(response).then(resolve, reject).finally(() => options.signal.removeEventListener('abort', abort));
    });
    const status = data?.httpStatus || 200;
    return { ok: status >= 200 && status < 300, status, json: async () => data?.httpStatus ? data.body : structuredClone(data) };
  }
  const client = createGameClient({ origin, storage, fetcher });
  if (credential) client.acceptSession({ origin, accessToken: 'a'.repeat(64), deviceBound: true,
    agentDeviceId: 'startup-fixture-device', expiresAt: '2035-01-01T00:00:00Z', user: account('旧缓存昵称') });
  const scores = { reset() { activeScore = null; }, active: () => activeScore,
    async begin() { counts.begin++; activeScore = { runId: 'startup-test-run' }; return true; },
    async finish() { counts.finish++; activeScore = null; return null; } };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  const announcer = { cancel() {}, destroy() {}, say: async () => true };
  const canvas = new Proxy({}, { get: (target, key) => target[key] ?? (key === 'measureText'
    ? value => ({ width: String(value).length * 8 }) : () => {}) });
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [];
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const overrides = { gameClient: client, createScoreSession: () => scores,
        createMusicPlayer: () => music, createAnnouncer: () => announcer,
        getAgentDeviceId: () => 'startup-fixture-device' };
      names.push(name); values.push(overrides[name] ?? module[name]);
    }
  }
  const source = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const wx = { createCanvasContext: () => canvas, navigateTo: value => navigations.push(value.url),
    exitMiniProgram: value => exits.push(value) };
  const definition = new Function(...names, 'localStorage', 'performance', 'window', 'wx', 'requestAnimationFrame',
    'cancelAnimationFrame', 'setTimeout', 'clearTimeout', source)(...values, storage, { now: () => time },
    { innerWidth: 448, innerHeight: 150 }, wx, () => 1, () => {}, setTimer, id => timers.delete(id));
  const page = { ...definition, data: { ...definition.data },
    setData(value, callback) { Object.assign(this.data, value); callback?.(); }, paint() {}, queueFrame() {} };
  page.onLoad({ input: 'GlobalHook' });
  page.onShow();
  page.onReady();
  t.after(async () => { page.onUnload(); timers.clear(); await flush(); });
  async function finishStartup() {
    await flush();
    for (let index = 0; index < 5 && page.data.networkTitle; index++) { advance(1000); await flush(); }
  }
  async function pressBlocked() {
    const snapshot = () => ({ begin: counts.begin, requests: calls.length, navigations: navigations.length,
      exits: exits.length, mode: page.mode, phase: page.phase });
    const before = snapshot();
    page.pressAction(); page.pressSecondary();
    for (const code of ['GlobalHook', 'ArrowUp', 'Backspace']) {
      const event = { code, repeat: false, preventDefault() {} };
      page.onKeyDown(event); page.onKeyUp(event);
    }
    await flush();
    assert.deepEqual(snapshot(), before, 'startup overlay blocks touch, mirror-leg input, account shortcut and exit');
  }
  return { page, calls, counts, client, entries, navigations, advance, finishStartup, pressBlocked,
    setCloud(value) { cloud = value; }, requests: pathname => calls.filter(call => call.pathname === pathname) };
}

function assertOffline(page) {
  assert.equal(page.data.networkTitle || '', '');
  assert.equal(page.phase, 'ready');
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.secondaryLabel, '重试连接');
  assert.match(page.data.prompt, /连接失败/);
  assert.equal(page.data.playerNickname, '');
}

test('startup without a saved credential offers the normal local/bind choices without private requests', async t => {
  const f = await fixture(t, { credential: false }); await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', '');
  assert.equal(f.page.data.action, '单机开局'); assert.equal(f.page.data.secondaryLabel, '扫码绑定微信');
  assert.equal(f.page.data.showChoices, true); assert.equal(f.page.data.playerNickname, '');
  assert.equal(f.calls.length, 0); assert.equal(f.counts.begin, 0);
});

test('startup blocks input and nickname until verified identity, campaign and rank all finish', async t => {
  const identity = deferred(), checkpoint = deferred(), ranking = deferred();
  const f = await fixture(t, { me: () => identity.promise, savedCampaign: () => checkpoint.promise, rank: () => ranking.promise });
  await flush();
  assert.ok(f.page.data.networkTitle); assert.equal(f.page.data.playerNickname, '');
  assert.equal(f.requests('/api/v1/me').length, 1);
  assert.equal(f.requests(campaignRoute).length, 0); assert.equal(f.requests('/api/v1/leaderboard').length, 0);
  await f.pressBlocked();
  identity.resolve({ user: account('最新昵称'), deviceBound: true, bound: true, rokidBound: false });
  await flush();
  assert.ok(f.requests(campaignRoute).length > 0, 'campaign must start before rank completes');
  assert.ok(f.requests('/api/v1/leaderboard').length > 0, 'rank must start before campaign completes');
  assert.ok(f.page.data.networkTitle); assert.equal(f.page.data.playerNickname, '');
  await f.pressBlocked();
  ranking.resolve(board()); await flush();
  assert.ok(f.page.data.networkTitle, 'one successful secondary request cannot release the start menu');
  await f.pressBlocked();
  checkpoint.resolve(campaign()); await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', ''); assert.equal(f.page.data.playerNickname, '最新昵称');
  assert.equal(f.page.data.action, '冲分模式'); assert.equal(f.page.data.secondaryLabel, '战役模式');
  assert.equal(f.page.data.showChoices, true); assert.equal(f.counts.begin, 0);
  assert.equal(f.requests('/api/v1/leaderboard').length, 1, 'startup rank also feeds the HUD and welcome');
});

test('startup preload does not replace a fresh campaign read when the player chooses campaign', async t => {
  const f = await fixture(t); await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', '');
  const reads = f.requests(campaignRoute).filter(call => call.method === 'GET').length;
  assert.ok(reads > 0);
  f.setCloud(campaign(progress(10)));
  await f.page.startCampaign(10000); await flush();
  assert.ok(f.requests(campaignRoute).filter(call => call.method === 'GET').length > reads);
  assert.equal(f.page.mode, 'campaign'); assert.equal(f.page.campaignRecord.offset, 10);
  assert.equal(f.page.run.offset, 0, 'a reopened campaign starts at the saved chapter first game');
  assert.equal(f.page.lives, 4); assert.equal(f.counts.begin, 0);
});

test('valid empty campaign and no public weekly rank still complete startup without creating a save', async t => {
  const f = await fixture(t, { savedCampaign: () => campaign(null), rank: () => ({ ...board(), me: null }) });
  await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', ''); assert.equal(f.page.data.playerNickname, '最新昵称');
  assert.equal(f.page.data.action, '冲分模式'); assert.equal(f.page.data.secondaryLabel, '战役模式');
  assert.equal(f.requests(campaignRoute).filter(call => call.method === 'PUT').length, 0,
    'startup preloading must not allocate a new campaign for a player who has not selected it');
  assert.equal(f.counts.begin, 0);
});

test('a revoked credential returns to binding instead of retrying a cleared bearer or loading private data', async t => {
  const f = await fixture(t, { me: () => ({ httpStatus: 401,
    body: { error: { code: 'LOGIN_REQUIRED', message: 'expired test credential' } } }) });
  await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', ''); assert.equal(f.page.data.playerNickname, '');
  assert.equal(f.page.data.action, '单机开局'); assert.equal(f.page.data.secondaryLabel, '扫码绑定微信');
  assert.equal(f.client.storedSession(), null);
  assert.equal(f.requests(campaignRoute).length, 0); assert.equal(f.requests('/api/v1/leaderboard').length, 0);
  f.page.pressAction(); await flush();
  assert.equal(f.page.mode, 'sprint'); assert.equal(f.counts.begin, 0);
});

test('startup API and protocol failures require explicit local play without creating a ranked run', async t => {
  const cases = [
    ['identity offline', { me: () => { throw new Error('test network unavailable'); } }],
    ['campaign endpoint missing', { savedCampaign: () => ({ httpStatus: 404, body: { error: { code: 'NOT_FOUND', message: 'missing test route' } } }) }],
    ['rank offline after successful identity', { rank: () => { throw new Error('test rank unavailable'); } }],
    ['invalid campaign snapshot', { savedCampaign: () => ({ revision: 1, state: null, mutationId: '00000000000000000000000000000001' }) }],
    ['invalid weekly result', { rank: () => ({ period: 'all', items: [], me: null }) }],
  ];
  for (const [label, options] of cases) await t.test(label, async child => {
    const f = await fixture(child, options); await f.finishStartup(); assertOffline(f.page);
    assert.equal(f.counts.begin, 0); assert.equal(f.page.mode, undefined, 'failure must not auto-start a game');
    f.page.pressAction(); await flush();
    assert.equal(f.page.mode, 'sprint'); assert.equal(f.counts.begin, 0, 'manual offline play must ignore any partially confirmed account');
    assert.equal(f.page.scores.active(), null);
  });
});

test('startup timeout aborts pending requests and exposes the explicit offline menu', async t => {
  const hanging = deferred();
  const f = await fixture(t, { me: () => hanging.promise }); await flush();
  assert.ok(f.page.data.networkTitle);
  f.advance(6501); await flush();
  assertOffline(f.page); assert.equal(f.requests('/api/v1/me')[0].signal.aborted, true);
  assert.equal(f.counts.begin, 0);
  hanging.resolve({ user: account('迟到昵称'), deviceBound: true, bound: true }); await flush();
  assertOffline(f.page);
});

test('retry in the offline menu restores the verified account and both online choices', async t => {
  let fetches = 0;
  const f = await fixture(t, { rank: () => {
    if (++fetches === 1) throw new Error('test connection lost');
    return board();
  } });
  await f.finishStartup();
  assertOffline(f.page);
  assert.ok(f.client.storedSession(), 'a temporary outage preserves the binding for the retry');
  f.page.pressSecondary();
  assert.ok(f.page.data.networkTitle);
  await f.finishStartup();
  assert.equal(f.page.data.playerNickname, '最新昵称');
  assert.equal(f.page.data.playerWeeklyRank, '本周第3名');
  assert.equal(f.page.data.secondaryLabel, '战役模式');
  assert.equal(f.counts.begin, 0);
});

test('hiding startup aborts it and showing the page starts a new verification without accepting late replies', async t => {
  const old = deferred(); let checks = 0;
  const f = await fixture(t, { ignoreAbort: true, me: () => ++checks === 1 ? old.promise
    : { user: account('最新昵称'), deviceBound: true, bound: true, rokidBound: false } });
  await flush(); assert.ok(f.page.data.networkTitle);
  const first = f.requests('/api/v1/me')[0];
  f.page.onHide(); assert.equal(first.signal.aborted, true);
  f.page.onShow(); await f.finishStartup();
  assert.ok(checks >= 2); assert.equal(f.page.data.networkTitle || '', '');
  assert.equal(f.page.data.playerNickname, '最新昵称');
  old.resolve({ user: account('迟到旧昵称'), deviceBound: true, bound: true, rokidBound: false }); await flush();
  assert.equal(f.page.data.playerNickname, '最新昵称'); assert.equal(f.counts.begin, 0);
});
