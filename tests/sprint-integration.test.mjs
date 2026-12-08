import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { switchScan } from '../pages/index/switch-scan.js';
import { createGameClient } from '../network/client.js';
import { createScoreSession } from '../network/score-session.js';
import { getSprintBlock } from '../pages/index/sprint-course.js';

async function loadGame({ client, scores, identity, localStorage, wx }) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const content = await readFile(file, 'utf8');
  const script = content.match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [];
  const gameClient = { configured: () => false, storedSession: () => client.session(), lockLinkedSession() {}, ...client };
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const field of match[1].split(',').map(value => value.trim())) {
      names.push(field);
      const helpers = { gameClient, createScoreSession: () => scores,
        getAgentDeviceId: identity || module.getAgentDeviceId };
      values.push(helpers[field] ?? module[field]);
    }
  }
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const definition = new Function(...names, 'localStorage', 'wx', code)(...values, localStorage, wx);
  const page = { ...definition, data: { ...definition.data }, setData(value) { Object.assign(this.data, value); },
    paint() {}, queueFrame() {}, showScene() {}, prepareRound() { this.phase = 'cue'; } };
  page.onLoad({});
  page.visible = true;
  return page;
}

test('completed cloud sprints retain their score and successful upload when excluded from ranking', async t => {
  for (const rank of [null, 0, '3', 1.5, Number.MAX_SAFE_INTEGER + 1, 3]) {
    await t.test(`rank ${String(rank)} (${typeof rank})`, async () => {
      const entries = new Map();
      const requests = [];
      let time = Date.parse('2026-12-08');
      const origin = 'https://game.example.test';
      const client = createGameClient({ origin, clock: () => time,
        storage: { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
          removeItem: key => entries.delete(key) },
        fetcher: async (url, options) => {
          const route = new URL(url).pathname;
          if (route.endsWith('/result')) requests.push(JSON.parse(options.body));
          return { ok: true, status: 200, json: async () => route.endsWith('/result')
            ? { runId: 'completed-run', score: 10, bestScore: 20, rank } : { runId: 'completed-run' } };
        } });
      client.acceptSession({ origin, accessToken: 'test-token', expiresAt: '2035-01-01T00:00:00Z',
        user: { id: 'test-user', phoneVerified: true } });
      const scores = createScoreSession(client, () => time);
      const page = await loadGame({ client, scores });
      await page.startSprint(0);
      page.scoring = { points: 10, attempted: 12, cleared: 10, maxCombo: 6, perfects: 2 };
      page.sprintSplits = Array.from({ length: 12 }, (_, index) => Math.min(index + 1, 10));
      page.lives = 0;
      page.hit = false;
      page.isBoss = true;
      page.game = page.chapter.boss;
      time += 14000;
      page.endBlock(14000);
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(requests.length, 1);
      assert.equal(requests[0].score, 10);
      assert.equal(client.pending(), null);
      assert.equal(scores.active(), null);
      assert.equal(page.phase, 'sprintResult');
      assert.equal(page.sprintRecord.points, 10);
      assert.match(page.data.title, /^10 分/);
      assert.equal(page.data.right, rank === 3 ? '本局上榜 #3' : '本局已记录');
    });
  }
});

test('a device ID without a local bearer never restores a cloud account', async () => {
  const page = await loadGame({ client: { configured: () => true, session: () => null,
    confirmDeviceSession() { assert.fail('a public device ID cannot restore a login'); },
    restoreRokid() { assert.fail('Rokid authorization must never be requested'); } },
    scores: { reset() {} }, identity: () => 'cid_current-device' });
  page.context = {};
  await page.restoreDeviceSession();
  page.showHome(0);
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.accountAvailable, true);
});

function cachedDeviceClient(fetcher = () => { assert.fail('an unverified bearer must not be sent'); }) {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key) };
  const origin = 'https://game.example.test';
  const client = createGameClient({ origin, storage, fetcher });
  client.acceptSession({ origin, accessToken: 'old-token', deviceBound: true, agentDeviceId: 'cid_old-device',
    expiresAt: '2035-01-01T00:00:00Z', user: { id: 'old-wechat', phoneVerified: true } });
  client.savePending({ owner: 'old-wechat:old-token', runId: 'old-run' });
  return client;
}
const confirmedDevice = () => ({ ok: true, status: 200,
  json: async () => ({ deviceBound: true, bound: true, user: { id: 'old-wechat', phoneVerified: true } }) });

test('starting offline during a device bearer check ignores its late response', async () => {
  let finishCheck;
  let signal;
  const client = cachedDeviceClient((_url, options) => {
    signal = options.signal;
    return new Promise(resolve => { finishCheck = resolve; });
  });
  const page = await loadGame({ client, scores: { reset() {},
    begin() { assert.fail('the cached bearer is still being verified'); } }, identity: () => 'cid_old-device' });
  page.context = {};
  const recovery = page.restoreDeviceSession();
  page.showHome(0);
  assert.equal(page.data.showBinding, false);
  assert.equal(client.session(), null);
  await page.startSprint(0);
  assert.equal(page.mode, 'sprint');
  assert.equal(page.sprintUserId, null);
  assert.equal(signal.aborted, true);
  finishCheck(confirmedDevice());
  await recovery;
  assert.equal(client.session(), null);
  assert.equal(client.storedSession().accessToken, 'old-token');
});

test('switching to a different device ID clears the former local identity and queue', async () => {
  const client = cachedDeviceClient();
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_new-device' });
  page.context = {};
  await page.restoreDeviceSession();
  assert.equal(client.storedSession(), null);
  assert.equal(client.session(), null);
  assert.equal(client.pending(), null);
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.showBinding, true);
});

test('an unavailable device ID leaves the cached account private and permits an offline run', async () => {
  const client = cachedDeviceClient(confirmedDevice);
  const page = await loadGame({ client, scores: { reset() {}, begin() { assert.fail('cannot start a ranked run'); } },
    identity: () => { throw new Error('device identity unavailable'); } });
  page.context = {};
  await page.restoreDeviceSession();
  assert.equal(client.session(), null);
  assert.equal(client.storedSession().accessToken, 'old-token');
  assert.equal(client.pending(), null);
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.showBinding, false);
  assert.equal(page.data.accountAvailable, false);
  await page.startSprint(0);
  assert.equal(page.sprintUserId, null);
  assert.equal(page.mode, 'sprint');
  await client.confirmDeviceSession('cid_old-device');
  assert.equal(client.pending().runId, 'old-run');
});

test('an offline bearer check preserves the queue without trusting the cached identity', async () => {
  let offline = true;
  const client = cachedDeviceClient(async () => {
    if (offline) throw new TypeError('offline');
    return confirmedDevice();
  });
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_old-device' });
  page.context = {};
  await page.restoreDeviceSession();
  assert.equal(client.session(), null);
  assert.equal(client.storedSession().accessToken, 'old-token');
  assert.equal(client.pending(), null);
  assert.equal(page.data.action, '单机开局');
  offline = false;
  await page.restoreDeviceSession();
  assert.equal(client.pending().runId, 'old-run');
  assert.equal(page.data.action, '单击开局');
});

test('a remote WeChat unlink clears the cached binding and restores the scan entry at startup', async () => {
  const requests = [];
  const client = cachedDeviceClient(async (url, options) => {
    requests.push(new URL(url).pathname);
    assert.equal(options.headers.Authorization, 'Bearer old-token');
    return { ok: false, status: 401, json: async () => ({ error: { code: 'LOGIN_REQUIRED' } }) };
  });
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_old-device' });
  page.context = {};
  await page.restoreDeviceSession();
  assert.deepEqual(requests, ['/api/v1/me']);
  assert.equal(client.storedSession(), null);
  assert.equal(client.pending(), null);
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.accountAvailable, true);
});

test('a valid cached device binding is checked online without rotating its token or losing its queue', async () => {
  const requests = [];
  const client = cachedDeviceClient(async url => {
    requests.push(new URL(url).pathname);
    return confirmedDevice();
  });
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_old-device' });
  page.context = {};
  await page.restoreDeviceSession();
  assert.deepEqual(requests, ['/api/v1/me', '/api/v1/leaderboard']);
  assert.equal(client.session().accessToken, 'old-token');
  assert.equal(client.pending().runId, 'old-run');
  assert.equal(page.data.action, '单击开局');
  assert.equal(page.data.showBinding, false);
});

test('returning to the home rechecks a confirmed device binding after a remote unlink', async () => {
  let bound = true;
  const client = cachedDeviceClient(async url => {
    if (new URL(url).pathname.endsWith('/me') && bound) return confirmedDevice();
    return { ok: false, status: 401, json: async () => ({ error: { code: 'LOGIN_REQUIRED' } }) };
  });
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_old-device' });
  page.context = {};
  await page.restoreDeviceSession();
  assert.equal(client.session().deviceBound, true);
  page.onHide();
  bound = false;
  page.onShow();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(client.session(), null);
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.accountAvailable, true);
});

test('second and third fresh launches keep the scan entry after a remote unlink instead of trusting a previous success', async () => {
  const entries = new Map(), requests = [];
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key) };
  const origin = 'https://game.example.test', agentDeviceId = 'cid_persistent-glasses';
  const user = { id: 'restart-player', phoneVerified: true, nickname: '重新开机玩家' };
  const credential = { accessToken: 'restart-device-token', expiresAt: '2035-01-01T00:00:00Z', user, deviceBound: true };
  let bound = false;
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname;
    requests.push({ path, method: options.method, bearer: options.headers.Authorization });
    if (path === '/api/v1/bindings/device/claim') {
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), { ticket: 'a'.repeat(64), agentDeviceId });
      bound = true;
      return { ok: true, status: 200, json: async () => credential };
    }
    assert.equal(options.headers.Authorization, 'Bearer ' + credential.accessToken);
    if (!bound) return { ok: false, status: 401,
      json: async () => ({ error: { code: 'LOGIN_REQUIRED', message: '该设备凭证已被小程序解绑撤销' } }) };
    assert.ok(['/api/v1/me', '/api/v1/leaderboard'].includes(path), 'a device ID must not call an anonymous login endpoint');
    return { ok: true, status: 200, json: async () => path === '/api/v1/me'
      ? { user, deviceBound: true, rokidBound: false, bound: true }
      : { period: 'week', items: [], me: null } };
  };
  const freshClient = () => createGameClient({ origin, storage, fetcher });
  const firstClient = freshClient();
  firstClient.acceptSession(await firstClient.claim(origin + '/bind?ticket=' + 'a'.repeat(64), agentDeviceId));
  const pending = { owner: user.id + ':' + credential.accessToken, runId: 'queued-before-restart',
    result: { score: 1, attempted: 1, cleared: 1, bossCleared: 0, maxCombo: 1, perfects: 0, durationMs: 1000 } };
  firstClient.savePending(pending);
  const boot = async client => {
    const page = await loadGame({ client, scores: createScoreSession(client), localStorage: storage,
      identity: () => agentDeviceId, wx: { createCanvasContext: () => ({}) } });
    assert.equal(client.session(), null, 'every Page.onLoad locks an existing device session');
    page.onReady();
    await new Promise(resolve => setImmediate(resolve));
    return page;
  };
  const checks = () => requests.filter(request => request.path === '/api/v1/me').length;

  const first = await boot(firstClient);
  assert.equal(first.data.showBinding, false);
  assert.equal(first.data.action, '单击开局');
  assert.equal(firstClient.session().accessToken, credential.accessToken);
  assert.deepEqual(firstClient.pending(), pending);
  assert.equal(checks(), 1);
  for (let resume = 0; resume < 2; resume++) {
    const before = checks();
    first.onHide(); first.onShow();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(checks(), before + 1, 'every return to the home validates the bearer again');
    assert.equal(first.data.showBinding, false);
    assert.deepEqual(firstClient.pending(), pending);
  }
  first.onUnload();

  // The mini program changes server state only. The next process still has
  // the old token and queue in the same persistent storage until /me rejects it.
  bound = false;
  assert.ok(entries.has('leqi-device-session-v1'));
  const secondClient = freshClient();
  const second = await boot(secondClient);
  assert.equal(checks(), 4);
  assert.equal(secondClient.storedSession(), null);
  assert.equal(secondClient.pending(), null);
  assert.equal(entries.has('leqi-pending-result-v1'), false);
  assert.equal(second.data.showBinding, true);
  assert.equal(second.data.accountAvailable, true);
  assert.equal(second.data.action, '单机开局');
  second.onUnload();

  const beforeThirdLaunch = requests.length;
  const thirdClient = freshClient();
  const third = await boot(thirdClient);
  assert.equal(requests.length, beforeThirdLaunch, 'the third launch has no bearer and cannot recover by device ID');
  assert.equal(thirdClient.session(), null);
  assert.equal(third.data.showBinding, true);
  assert.equal(third.data.accountAvailable, true);
  assert.equal(third.data.action, '单机开局');
  third.onUnload();
});

test('a previous Rokid cache needs a fresh device scan rather than account authorization', async () => {
  const client = cachedDeviceClient();
  client.acceptSession({ ...client.storedSession(), deviceBound: false, agentDeviceId: undefined,
    rokidBound: true, rokidAccountId: 'previous-account' });
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_old-device' });
  page.context = {};
  await page.restoreDeviceSession();
  assert.equal(client.storedSession(), null);
  assert.equal(page.data.showBinding, true);
});

test('a stable device ID with an expired bearer still requires a fresh scan', async () => {
  const client = cachedDeviceClient();
  client.acceptSession({ ...client.storedSession(), expiresAt: '2020-01-01T00:00:00Z' });
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_old-device' });
  page.context = {};
  await page.restoreDeviceSession();
  page.showHome(0);
  assert.equal(client.session(), null);
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.accountAvailable, true);
});

test('returning from binding hides the scan action and signing out shows it again', async () => {
  let user = null;
  const scores = { reset() {}, active: () => null };
  const page = await loadGame({ client: { session: () => user }, scores });
  page.context = {};
  page.showHome(0);
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.showBinding, true);

  user = { user: { id: '1' }, accessToken: 'test-token' };
  page.onShow();
  assert.equal(page.data.action, '单击开局');
  assert.equal(page.data.showBinding, false);

  user = null;
  page.onShow();
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.showBinding, true);
});

test('one press selects the displayed highlight at the two-option home', async () => {
  const page = await loadGame({ client: { session: () => null }, scores: { reset() {} } });
  const actions = [];
  page.openAccount = () => actions.push('scan');
  page.startSprint = () => actions.push('play');
  page.context = {};
  page.showHome(0);
  const windows = [0, 2599, 2600, 4699, 4700, 6800];
  assert.deepEqual(windows.map(ms => switchScan(ms).index), [0, 0, 1, 1, 0, 1]);
  page.data.homeIndex = 0;
  page.playPress(2601);
  page.data.homeIndex = 1;
  page.playPress(4701);
  page.pressAction();
  assert.deepEqual(actions, ['play', 'scan', 'play']);
});

test('rapid repeated start presses allocate only one run while the network is pending', async () => {
  let resolveStart, started = 0;
  const user = { user: { id: '1' }, accessToken: 'token' };
  const scores = { reset() {}, active: () => null,
    begin: () => { started++; return new Promise(resolve => { resolveStart = resolve; }); } };
  const page = await loadGame({ client: { session: () => user }, scores });
  const first = page.startSprint(0);
  await page.startSprint(1);
  assert.equal(started, 1);
  resolveStart(true);
  await first;
  assert.equal(page.order.length, 12);
});

test('the offline game back key explicitly exits the agent once rather than navigating behind the root page', async () => {
  let exits = 0;
  let prevented = 0;
  const page = await loadGame({ client: { session: () => null }, scores: { reset() {}, active: () => null },
    wx: { exitMiniProgram() { exits++; } } });
  await page.startSprint(0);
  const back = { code: 'Backspace', preventDefault() { prevented++; } };
  page.onKeyUp(back);
  page.onKeyUp(back);
  assert.equal(exits, 1);
  assert.equal(prevented, 2);
  assert.doesNotThrow(() => page.onUnload());
});

test('a refused exit can be retried and does not leave the local game stuck', async () => {
  let exits = 0;
  const page = await loadGame({ client: { session: () => null }, scores: { reset() {}, active: () => null },
    wx: { exitMiniProgram({ fail }) { exits++; if (exits === 1) fail(); } } });
  await page.startSprint(0);
  page.exitGame();
  assert.equal(page.exitRequested, false);
  assert.match(page.data.prompt, /再次返回/);
  page.exitGame();
  assert.equal(exits, 2);
  assert.equal(page.exitRequested, true);
});

test('returning after a different identity clears active score context and returns to a fresh menu', async () => {
  let user = { user: { id: '1' }, accessToken: 'token-1' };
  let resets = 0;
  const scores = { reset() { resets++; }, active: () => null };
  const page = await loadGame({ client: { session: () => user }, scores });
  page.phase = 'sprintResult';
  page.context = {};
  const campaign = page.checkpoint;
  user = { user: { id: '2', nickname: '新玩家' }, accessToken: 'token-2' };
  page.onShow();
  assert.equal(resets, 1);
  assert.equal(page.phase, 'ready');
  assert.equal(page.sprintRecord.points, 0);
  assert.equal(page.checkpoint, campaign);
  assert.equal(page.data.accountAvailable, true);
});

test('one run keeps its shuffled route and starting again creates a fresh route seed', async () => {
  const page = await loadGame({ client: { session: () => null }, scores: { reset() {}, active: () => null } });
  await page.startSprint(0);
  const firstSeed = page.sprintSeed;
  assert.ok(Number.isInteger(firstSeed));
  page.enterSprintBlock(1, 1000);
  const expected = getSprintBlock(1, firstSeed).rounds.map(game => game.id);
  assert.deepEqual(page.order.map(game => game.id), expected);
  page.onHide();
  page.onShow();
  page.enterSprintBlock(1, 2000);
  assert.equal(page.sprintSeed, firstSeed);
  assert.deepEqual(page.order.map(game => game.id), expected);
  await page.startSprint(3000);
  assert.notEqual(page.sprintSeed, firstSeed);
  assert.deepEqual(page.order.map(game => game.id), getSprintBlock(0).rounds.map(game => game.id));
});

test('coaching identifies the missed game from this run rather than the default shuffled route', async () => {
  const page = await loadGame({ client: { session: () => null }, scores: { reset() {}, active: () => null } });
  await page.startSprint(0);
  page.sprintSeed = 20261208;
  page.enterSprintBlock(1, 1000);
  const missed = page.order[0];
  page.sprintSplits = [...Array.from({ length: 12 }, (_, index) => index + 1), 12];
  page.scoring = { points: 12, maxCombo: 12 };
  page.showSprintResult(2000, 'defeat');
  assert.equal(page.data.prompt, `失手 · ${missed.title}`);
});

async function rankedGame({ failResults = 0 } = {}) {
  const entries = new Map(), requests = [];
  let time = Date.parse('2026-12-08'), runs = 0;
  const origin = 'https://game.example.test';
  const client = createGameClient({ origin, clock: () => time,
    storage: { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) },
    fetcher: async (url, options) => {
      const path = new URL(url).pathname, body = options.body ? JSON.parse(options.body) : null;
      requests.push({ path, body });
      if (path.endsWith('/result') && failResults-- > 0) throw new TypeError('network lost');
      return { ok: true, status: 200, json: async () => path.endsWith('/result')
        ? { runId: path.split('/').at(-2), score: body.score, bestScore: body.score, rank: 1 }
        : { runId: 'run-' + ++runs } };
    } });
  client.acceptSession({ origin, accessToken: 'full-run-token', expiresAt: '2035-01-01T00:00:00Z', user: { id: 'full-run-user', phoneVerified: true } });
  const scores = createScoreSession(client, () => time);
  const page = await loadGame({ client, scores });
  await page.startSprint(0);
  function round(hit = true, { boss = page.roundIndex === 11, mastery = true, legacyPerfect = false } = {}) {
    time += 2000;
    page.phase = 'playing'; page.phaseAt = time - 500; page.duration = 1000;
    page.isBoss = boss; page.roundState = { tier: 0 };
    page.game = { id: 'test-' + page.scoring.attempted, title: '计分测试', winLine: '通过',
      mastery: () => mastery, perfect: () => legacyPerfect };
    page.finishRound(hit, time);
    const hud = page.data.right;
    time += page.resultDuration + 1; page.update(time);
    if (page.phase === 'celebrate') { time += 1550; page.update(time); }
    return hud;
  }
  return { page, scores, client, requests, round, advance: ms => { time += ms; } };
}
const resultRequests = game => game.requests.filter(request => request.path.endsWith('/result'));
const payload = scoring => ({ score: scoring.points, attempted: scoring.attempted, cleared: scoring.cleared, bossCleared: scoring.bossCleared ?? 0,
  maxCombo: scoring.maxCombo, perfects: scoring.perfects });
const flushScore = () => new Promise(resolve => setImmediate(resolve));

test('all 12/24/36-round milestones stay in the same cloud run and only the final HUD total is submitted', async () => {
  const game = await rankedGame(); const { page, scores, round } = game;
  for (let index = 1; index <= 36; index++) {
    const hud = round(); assert.match(hud, new RegExp('^' + page.scoring.points + ' 分'));
    assert.equal(page.scoring.points, index + 2 * Math.floor(index / 12)); assert.doesNotMatch(page.data.title, /×/);
    if (index % 12 === 0) {
      assert.equal(page.sprintBlockIndex, index / 12);
      assert.equal(page.scoring.attempted, index);
      assert.equal(resultRequests(game).length, 0);
      assert.equal(scores.active().runId, 'run-1');
    }
  }
  assert.equal(page.scoring.points, 42); assert.equal(page.scoring.bossCleared, 3); assert.equal(page.scoring.perfects, 33);
  assert.equal(page.scoring.maxCombo, 36);
  page.lives = 1;
  const hud = round(false, { boss: false }); const expected = payload(page.scoring);
  assert.match(hud, new RegExp('^' + expected.score + ' 分'));
  assert.equal(page.phase, 'sprintResult'); assert.equal(expected.attempted, 37);
  await flushScore();
  const sent = resultRequests(game); assert.equal(sent.length, 1);
  const { durationMs, ...body } = sent[0].body; assert.deepEqual(body, expected); assert.ok(durationMs > 0);
  assert.equal(scores.active(), null); assert.equal(page.data.right, '本局上榜 #1');
  page.showSprintResult(100000, 'defeat'); await flushScore(); assert.equal(resultRequests(game).length, 1);
  page.onUnload(); assert.equal(resultRequests(game).length, 1);
});

test('mastery on the HUD is the uploaded perfect count even when the legacy perfect detector disagrees', async () => {
  const game = await rankedGame();
  const firstHud = game.round(true, { boss: false, mastery: true, legacyPerfect: false });
  assert.equal(game.page.scoring.perfects, 1); assert.equal(game.page.scoring.points, 1); assert.match(firstHud, /^1 分/);
  assert.equal(game.page.data.title, '精准 +1 分');
  game.round(true, { boss: false, mastery: false, legacyPerfect: true });
  assert.equal(game.page.scoring.perfects, 1); assert.equal(game.page.scoring.points, 2);
  assert.equal(game.page.data.title, '+1 分');
  game.round(false, { boss: true }); await flushScore();
  assert.equal(game.page.phase, 'sprintResult'); assert.equal(game.page.lives, 2);
  assert.equal(resultRequests(game).length, 1); assert.equal(resultRequests(game)[0].body.perfects, 1);
  assert.equal(resultRequests(game)[0].body.attempted, 3); assert.equal(resultRequests(game)[0].body.score, 2);
});

test('losing before completing the first block submits the actual attempted rounds including a zero-score run', async () => {
  for (const wins of [0, 2]) {
    const game = await rankedGame();
    for (let index = 0; index < wins; index++) game.round(true, { boss: false });
    game.page.lives = 1; game.round(false, { boss: false }); await flushScore();
    const sent = resultRequests(game); assert.equal(sent.length, 1); assert.equal(sent[0].body.attempted, wins + 1);
    assert.equal(sent[0].body.cleared, wins); assert.equal(sent[0].body.score, game.page.scoring.points);
  }
});

test('hiding and resuming pauses the same run while a normal exit submits all completed rounds once', async () => {
  for (const rounds of [17, 29]) {
    const game = await rankedGame();
    for (let index = 0; index < rounds; index++) game.round();
    const before = { ...game.page.scoring }, runId = game.scores.active().runId;
    game.page.onHide(); assert.equal(resultRequests(game).length, 0); assert.equal(game.scores.active().runId, runId);
    game.page.onShow(); assert.equal(game.scores.active().runId, runId); assert.deepEqual(game.page.scoring, before);
    game.page.onUnload(); await flushScore();
    const sent = resultRequests(game); assert.equal(sent.length, 1);
    const { durationMs, ...body } = sent[0].body; assert.deepEqual(body, payload(before)); assert.ok(durationMs > 0);
    assert.equal(game.scores.active(), null); assert.notEqual(game.page.phase, 'sprintResult');
    game.page.onUnload(); assert.equal(resultRequests(game).length, 1);
  }
});

test('normal exit queues an exact whole-run retry on upload failure without creating a local-only cloud run', async () => {
  const game = await rankedGame({ failResults: 1 });
  for (let index = 0; index < 25; index++) game.round();
  const expected = payload(game.page.scoring);
  game.page.onUnload(); await flushScore();
  assert.deepEqual(game.client.pending().result, resultRequests(game)[0].body);
  game.advance(90000); await game.client.flushPending();
  const sent = resultRequests(game); assert.equal(sent.length, 2); assert.deepEqual(sent[0], sent[1]);
  const { durationMs, ...body } = sent[1].body; assert.deepEqual(body, expected); assert.equal(game.client.pending(), null);
  const local = await loadGame({ client: { session: () => null }, scores: { reset() {}, active: () => null,
    begin() { assert.fail('an offline run must not create cloud history'); }, finish() { assert.fail('an offline run must not upload'); } } });
  await local.startSprint(0); local.scoring = { ...game.page.scoring }; local.onUnload();
});

test('a new run starts from zero with a fresh ID rather than accumulating the preceding run', async () => {
  const game = await rankedGame();
  for (let index = 0; index < 13; index++) game.round();
  game.page.lives = 1; game.round(false, { boss: false }); await flushScore();
  const old = resultRequests(game)[0]; assert.ok(old.body.score > 0);
  await game.page.startSprint(20000);
  assert.equal(game.scores.active().runId, 'run-2'); assert.equal(game.page.scoring.points, 0); assert.equal(game.page.scoring.attempted, 0);
  game.page.lives = 1; game.round(false, { boss: false }); await flushScore();
  const sent = resultRequests(game); assert.equal(sent.length, 2);
  assert.match(sent[0].path, /run-1\/result$/); assert.match(sent[1].path, /run-2\/result$/);
  assert.equal(sent[1].body.score, 0); assert.equal(sent[1].body.attempted, 1); assert.equal(sent[0].body.score, old.body.score);
});

test('an empty cloud start has no submitted score and campaign progress stays entirely local', async () => {
  const game = await rankedGame(); game.page.onUnload(); await flushScore();
  assert.equal(resultRequests(game).length, 0);
  const localCampaign = await loadGame({ client: { session: () => ({ accessToken: 'campaign-token', user: { id: 'campaign-user' } }) },
    scores: { reset() {}, active() { assert.fail('campaign must not inspect a ranked attempt'); },
      begin() { assert.fail('campaign must not start a cloud attempt'); }, finish() { assert.fail('campaign must not submit a score'); } } });
  localCampaign.enterBlock(0); assert.equal(localCampaign.mode, 'campaign');
  localCampaign.scoring = { points: 45, attempted: 50, cleared: 45, perfects: 20, maxCombo: 30 };
  localCampaign.onUnload();
});

test('legacy campaign checkpoints convert weighted points to cleared rounds while preserving position and counters', async () => {
  const raw = { seed: 1, loop: 1, chapter: 0, offset: 6, lives: 3, score: 1280,
    scoring: { points: 1280, attempted: 12, cleared: 10, combo: 0, maxCombo: 6, perfects: 2 } };
  const entries = new Map([['leqi-campaign-v2', JSON.stringify(raw)]]);
  const localStorage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const options = { client: { session: () => null }, scores: { reset() {} }, localStorage };
  const page = await loadGame(options);
  assert.equal(page.checkpoint.offset, 6); assert.equal(page.checkpoint.lives, 3); assert.equal(page.checkpoint.score, 10);
  assert.deepEqual(page.checkpoint.scoring, { ...raw.scoring, points: 10, bossCleared: 0 });
  assert.equal(page.checkpoint.scoreRule, 'cleared-boss-v1');
  const reloaded = await loadGame(options); assert.deepEqual(reloaded.checkpoint, page.checkpoint);
  const malformed = { ...raw, scoreRule: 'cleared-boss-v1', score: 500, scoring: { ...raw.scoring, points: 500 } };
  entries.set('leqi-campaign-v2', JSON.stringify(malformed));
  const invalid = await loadGame(options); assert.equal(invalid.checkpoint.score, 0); assert.equal(invalid.checkpoint.scoring.attempted, 0);
});

test('passing a real 11-microgame block shows one point per microgame and three for the boss in HUD and payload', async () => {
  const game = await rankedGame(); const titles = [];
  const setData = game.page.setData;
  game.page.setData = function(value) { if (value.title) titles.push(value.title); setData.call(this, value); };
  for (let index = 0; index < 11; index++) game.round();
  assert.equal(game.page.scoring.points, 11); assert.equal(game.page.scoring.bossCleared, 0);
  const hud = game.round(true, { boss: true, mastery: true, legacyPerfect: true });
  assert.match(hud, /^14 分/); assert.ok(titles.includes('+3 分')); assert.ok(!titles.some(title => title.includes('×')));
  assert.equal(game.page.scoring.points, 14); assert.equal(game.page.scoring.cleared, 12); assert.equal(game.page.scoring.bossCleared, 1);
  assert.equal(game.page.scoring.perfects, 11);
  game.page.lives = 1; game.round(false, { boss: false }); await flushScore();
  const body = resultRequests(game)[0].body;
  assert.equal(body.score, 14); assert.equal(body.cleared, 12); assert.equal(body.bossCleared, 1); assert.equal(body.attempted, 13);
});

test('new local records use a separate namespace and retain old weighted storage without comparing scores', async () => {
  const oldBest = 'leqi-score-best-v2', oldSprint = 'leqi-sprint-02-endless-best';
  const weighted = JSON.stringify({ points: 7035, splits: [100, 230, 7035] });
  const entries = new Map([[oldBest, '9999'], [oldSprint, weighted]]);
  const localStorage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const page = await loadGame({ client: { session: () => null }, scores: { reset() {}, active: () => null }, localStorage });
  assert.equal(page.best, 0); assert.equal(page.sprintRecord.points, 0);
  await page.startSprint(0);
  page.scoring = { points: 2, attempted: 2, cleared: 2, bossCleared: 0, combo: 2, maxCombo: 2, perfects: 0 };
  page.sprintSplits = [1, 2]; page.showSprintResult(1000, 'defeat');
  assert.equal(JSON.parse(entries.get('leqi-sprint-02-endless-best-cleared-boss-v1')).points, 2);
  assert.equal(entries.get(oldSprint), weighted); assert.equal(entries.get(oldBest), '9999');
});
