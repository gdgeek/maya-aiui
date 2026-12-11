import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { switchScan } from '../pages/index/switch-scan.js';
import { createGameClient } from '../network/client.js';
import { createScoreSession } from '../network/score-session.js';
import { getSprintBlock } from '../pages/index/sprint-course.js';

const challengeSession = (id = 'mechanism-player') => ({ accessToken: 'challenge-token-' + id, deviceBound: true,
  user: { id, phoneVerified: true } });
function challengeClient() { const current = challengeSession(); return { session: () => current }; }

async function loadGame({ client, scores, identity, localStorage, wx, clock, requestFrame, timers }) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const content = await readFile(file, 'utf8');
  const script = content.match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [];
  const gameClient = { configured: () => false, storedSession: () => client.session(), lockLinkedSession() {}, ...client };
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const field of match[1].split(',').map(value => value.trim())) {
      names.push(field);
      const helpers = { gameClient, createScoreSession: () => ({ beginPrepared: () => false, preload: async () => false, ...scores }),
        getAgentDeviceId: identity || module.getAgentDeviceId };
      values.push(helpers[field] ?? module[field]);
    }
  }
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const definition = new Function(...names, 'localStorage', 'wx', 'performance', 'requestAnimationFrame',
    'setTimeout', 'clearTimeout', code)(...values, localStorage, wx,
    clock ? { now: clock } : globalThis.performance, requestFrame || globalThis.requestAnimationFrame,
    timers?.setTimeout || globalThis.setTimeout, timers?.clearTimeout || globalThis.clearTimeout);
  const page = { ...definition, data: { ...definition.data }, setData(value) { Object.assign(this.data, value); },
    render: definition.paint, animate: definition.queueFrame, prepareLive: definition.prepareRound,
    paint() {}, queueFrame() {}, showScene(_scenes, time, proceed) { proceed(time); }, prepareRound() { this.phase = 'cue'; } };
  page.onLoad({});
  page.visible = true;
  return page;
}

async function startWithoutIntro(page) {
  // These fixtures exercise the game once startup data is available. Intro
  // timing and the Continue gate are tested independently. Set this before
  // onReady so that even a synchronous startup outcome reaches the menu.
  page.startupIntro.finished = true;
  await page.onReady();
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
            ? { runId: 'completed-run', score: 10, bestScore: 20, rank }
            : route.endsWith('/runs') ? { runId: 'completed-run' } : { items: [], me: null } };
        } });
      const scores = createScoreSession(client, () => time);
      const page = await loadGame({ client, scores });
      // This fixture starts after device confirmation and skips the intro.
      client.acceptSession({ origin, accessToken: 'test-token', expiresAt: '2035-01-01T00:00:00Z',
        deviceBound: true, agentDeviceId: 'cid_completed-cloud-sprint', user: { id: 'test-user', phoneVerified: true } });
      assert.equal(await scores.preload(), true);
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
  assert.equal(page.data.action, '战役模式');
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

test('starting a local campaign during device verification stays local when confirmation arrives', async () => {
  let finishCheck;
  let signal;
  const client = cachedDeviceClient((_url, options) => {
    signal = options.signal;
    return new Promise(resolve => { finishCheck = resolve; });
  });
  const page = await loadGame({ client, scores: { reset() {},
    beginPrepared() { assert.fail('the cached bearer is still being verified'); } }, identity: () => 'cid_old-device' });
  page.context = {};
  const recovery = page.restoreDeviceSession();
  page.showHome(0);
  assert.equal(page.data.showBinding, false);
  assert.equal(client.session(), null);
  await page.startSprint(0);
  assert.equal(page.phase, 'ready', 'unverified identity cannot enter challenge mode');
  await page.startCampaign(0);
  assert.equal(page.mode, 'campaign');
  assert.equal(page.lives, 4);
  assert.equal(signal.aborted, false);
  const scoring = page.scoring;
  finishCheck(confirmedDevice());
  await recovery;
  assert.equal(client.session().accessToken, 'old-token');
  assert.equal(client.storedSession().accessToken, 'old-token');
  assert.equal(page.mode, 'campaign');
  assert.equal(page.phase, 'cue');
  assert.equal(page.scoring, scoring);
});

test('switching to a different device ID clears the former local identity and queue', async () => {
  const client = cachedDeviceClient();
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_new-device' });
  page.context = {};
  await page.restoreDeviceSession();
  assert.equal(client.storedSession(), null);
  assert.equal(client.session(), null);
  assert.equal(client.pending(), null);
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.showBinding, true);
});

test('an unavailable device ID leaves the cached account private and permits an offline run', async () => {
  const client = cachedDeviceClient(confirmedDevice);
  const page = await loadGame({ client, scores: { reset() {}, beginPrepared() { assert.fail('cannot start a ranked run'); } },
    identity: () => { throw new Error('device identity unavailable'); } });
  page.context = {};
  await page.restoreDeviceSession();
  assert.equal(client.session(), null);
  assert.equal(client.storedSession().accessToken, 'old-token');
  assert.equal(client.pending(), null);
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.showBinding, false);
  assert.equal(page.data.accountAvailable, false);
  await page.startSprint(0);
  assert.equal(page.phase, 'ready', 'unverified identity cannot enter challenge mode');
  await page.startCampaign(0);
  assert.equal(page.lives, 4);
  assert.equal(page.mode, 'campaign');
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
  assert.equal(page.data.action, '战役模式');
  offline = false;
  await page.restoreDeviceSession();
  assert.equal(client.pending().runId, 'old-run');
  assert.equal(page.data.secondaryAction, 'challenge');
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
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.accountAvailable, true);
});

test('a valid cached device binding is checked online without rotating its token or losing its queue', async () => {
  const requests = [];
  const client = cachedDeviceClient(async url => {
    const path = new URL(url).pathname;
    requests.push(path);
    if (path.endsWith('/minigames')) return { ok: true, status: 200, json: async () => ({ items: [] }) };
    if (path.endsWith('/campaign-record')) return { ok: true, status: 200, json: async () => ({ record: null }) };
    return confirmedDevice();
  });
  const page = await loadGame({ client, scores: { reset() {} }, identity: () => 'cid_old-device' });
  page.context = {};
  await page.restoreDeviceSession();
  // Restored ownership starts independent history/collection reads; the header
  // and cancellable welcome speech retain their separate week-board reads.
  assert.deepEqual(requests, ['/api/v1/me', '/api/v1/games/leqi-manufacturing/minigames',
    '/api/v1/games/leqi-manufacturing/campaign-record', '/api/v1/leaderboard', '/api/v1/leaderboard']);
  assert.equal(client.session().accessToken, 'old-token');
  assert.equal(client.pending().runId, 'old-run');
  assert.equal(page.data.secondaryAction, 'challenge');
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
    const window = { start: new Date(Date.now() - 86400000).toISOString(),
      end: new Date(Date.now() + 86400000).toISOString() };
    const board = { period: 'week', items: [], me: null, window };
    if (path === '/api/v1/leaderboard' && !options.headers.Authorization) {
      return { ok: true, status: 200, json: async () => board };
    }
    if (path === '/api/v1/bindings/device/claim') {
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), { ticket: 'a'.repeat(64), agentDeviceId });
      bound = true;
      return { ok: true, status: 200, json: async () => credential };
    }
    assert.equal(options.headers.Authorization, 'Bearer ' + credential.accessToken);
    if (!bound) return { ok: false, status: 401,
      json: async () => ({ error: { code: 'LOGIN_REQUIRED', message: '该设备凭证已被小程序解绑撤销' } }) };
    const responses = {
      '/api/v1/me': { user, deviceBound: true, rokidBound: false, bound: true },
      '/api/v1/leaderboard': board,
      '/api/v1/games/leqi-manufacturing/campaign': { revision: 0, state: null, mutationId: null },
      '/api/v1/games/leqi-manufacturing/runs': { runId: 'restart-prepared-run' },
    };
    assert.ok(Object.hasOwn(responses, path), 'a device ID must not call an anonymous login endpoint');
    return { ok: true, status: 200, json: async () => responses[path] };
  };
  const freshClient = () => createGameClient({ origin, storage, fetcher });
  const firstClient = freshClient();
  firstClient.acceptSession(await firstClient.claim(origin + '/bind?ticket=' + 'a'.repeat(64), agentDeviceId));
  const boot = async client => {
    const page = await loadGame({ client, scores: createScoreSession(client), localStorage: storage,
      identity: () => agentDeviceId, wx: { createCanvasContext: () => ({}) } });
    assert.equal(client.session(), null, 'every Page.onLoad locks an existing device session');
    await startWithoutIntro(page);
    return page;
  };
  const checks = () => requests.filter(request => request.path === '/api/v1/me').length;

  const first = await boot(firstClient);
  assert.equal(first.data.showBinding, false);
  assert.equal(first.data.secondaryAction, 'challenge');
  assert.equal(firstClient.session().accessToken, credential.accessToken);
  assert.equal(checks(), 1);
  for (let resume = 0; resume < 2; resume++) {
    const before = checks();
    first.onHide(); first.onShow();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(checks(), before + 1, 'every return to the home validates the bearer again');
    assert.equal(first.data.showBinding, false);
  }
  const pending = { owner: user.id + ':' + credential.accessToken, runId: 'queued-before-restart',
    result: { score: 1, attempted: 1, cleared: 1, bossCleared: 0, maxCombo: 1, perfects: 0, durationMs: 1000 } };
  firstClient.savePending(pending);
  first.onUnload();

  // The mini program changes server state only. The next process still has
  // the old token and queue in the same persistent storage until /me rejects it.
  bound = false;
  assert.ok(entries.has('leqi-device-session-v1'));
  assert.deepEqual(JSON.parse(entries.get('leqi-pending-result-v1')), pending);
  const beforeSecondLaunch = requests.length;
  const secondClient = freshClient();
  const second = await boot(secondClient);
  assert.equal(checks(), 4);
  assert.equal(secondClient.storedSession(), null);
  assert.equal(secondClient.pending(), null);
  assert.equal(entries.has('leqi-pending-result-v1'), false);
  assert.ok(requests.slice(beforeSecondLaunch).every(({ method }) => method === 'GET'),
    'a revoked credential must not upload the queued result or request a grant');
  assert.equal(second.data.showBinding, true);
  assert.equal(second.data.accountAvailable, true);
  assert.equal(second.data.action, '战役模式');
  second.onUnload();

  const beforeThirdLaunch = requests.length;
  const thirdClient = freshClient();
  const third = await boot(thirdClient);
  assert.deepEqual(requests.slice(beforeThirdLaunch),
    [{ path: '/api/v1/leaderboard', method: 'GET', bearer: undefined }],
    'the third launch only checks public connectivity and never restores the revoked account from the device ID');
  assert.equal(thirdClient.session(), null);
  assert.equal(third.data.showBinding, true);
  assert.equal(third.data.accountAvailable, true);
  assert.equal(third.data.action, '战役模式');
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
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.accountAvailable, true);
});

test('returning from binding hides the scan action and signing out shows it again', async () => {
  let user = null;
  const scores = { reset() {}, active: () => null };
  const page = await loadGame({ client: { session: () => user }, scores });
  page.context = {};
  page.showHome(0);
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.showBinding, true);

  user = { ...challengeSession('1'), user: { id: '1', phoneVerified: true, nickname: '码鸭玩家' } };
  page.onShow();
  assert.equal(page.data.secondaryAction, 'challenge');
  assert.equal(page.data.showBinding, false);
  assert.equal(page.data.playerNickname, '码鸭玩家');
  assert.equal(page.data.left, '三轮战役 · 每 20 关保存');

  user = null;
  page.onShow();
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.playerNickname, '');
  assert.equal(page.data.left, '三轮战役 · 每 20 关保存');
});

test('one press selects the displayed highlight at the two-option home', async () => {
  const page = await loadGame({ client: { session: () => null }, scores: { reset() {} } });
  const actions = [];
  page.openAccount = () => actions.push('scan');
  page.startCampaign = () => actions.push('play');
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

test('an unbound result cycles both choices and a single press selects the displayed option', async () => {
  let time = 1000, frame;
  const navigations = [];
  let current = challengeSession();
  const page = await loadGame({ client: { session: () => current }, scores: { reset() {}, active: () => null },
    clock: () => time, requestFrame(callback) { frame = callback; return 0; },
    wx: { navigateTo(options) { navigations.push(options.url); } } });
  await page.startSprint(0);
  current = null;
  page.context = new Proxy({}, { get: (target, key) => target[key] ?? (() => {}) });
  page.paint = page.render;
  page.queueFrame = page.animate;
  page.showSprintResult(time, 'defeat');
  assert.equal(page.data.action, '再来一局');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.homeIndex, 0);
  assert.equal(page.data.accountAvailable, true);
  assert.equal(typeof frame, 'function', 'the result menu must keep animating its highlight');
  for (const [elapsed, index] of [[2599, 0], [2600, 1], [4699, 1], [4700, 0], [6800, 1]]) {
    time = 1000 + elapsed;
    const callback = frame; frame = null;
    callback();
    assert.equal(page.data.homeIndex, index);
    assert.equal(typeof frame, 'function');
  }
  const restarts = [];
  page.startSprint = value => restarts.push(value);
  page.playPress(time);
  assert.deepEqual(navigations, ['/pages/account/index?entry=bind']);
  assert.equal(restarts.length, 0);
  page.data.homeIndex = 0;
  page.playPress(time);
  assert.equal(restarts.length, 1);
  page.data.homeIndex = 1;
  page.pressAction();
  assert.equal(restarts.length, 2, 'directly tapping the retry button always starts another run');
});

test('returning after result binding revocation discards the former result and resets the unbound home', async () => {
  let current = challengeSession();
  const page = await loadGame({ client: { session: () => current }, scores: { reset() {}, active: () => null } });
  await page.startSprint(0);
  current = null;
  page.context = {};
  page.scoring.points = 2;
  page.sprintSplits = [1, 2];
  page.showSprintResult(1000, 'defeat');
  const title = page.data.title;
  const record = page.sprintRecord;
  page.data.homeIndex = 1;
  page.onHide();
  page.onShow();
  assert.equal(page.phase, 'ready');
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.homeIndex, 0);
  assert.notEqual(page.data.title, title);
  assert.notEqual(page.sprintRecord, record);
  assert.equal(page.sprintRecord.points, 0, 'the former account record does not carry into the unbound menu');
});

test('a bound result keeps a single retry action', async () => {
  const current = challengeSession('1');
  const page = await loadGame({ client: { session: () => current }, scores: {
    reset() {}, active: () => null, beginPrepared: () => false, preload: async () => false,
  } });
  await page.startSprint(0);
  page.showSprintResult(1000, 'defeat');
  assert.equal(page.data.showBinding, false);
  assert.equal(page.data.action, '单击再来一局');
});

test('an offline home disables binding and opens a local campaign while direct challenge entry is guarded', async () => {
  const page = await loadGame({ client: { session: () => null }, scores: { reset() {},
    active() { assert.fail('offline campaign does not inspect a ranked run'); },
    beginPrepared() { assert.fail('offline campaign cannot begin a ranked run'); },
    finish() { assert.fail('offline campaign cannot upload a score'); } },
    wx: { navigateTo() { assert.fail('binding is unavailable while offline'); } } });
  page.context = {};
  page.offline = true;
  page.loadStartup = () => assert.fail('the disabled binding option must not trigger a network retry');
  page.showHome(0);
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.secondaryLabel, '挑战模式');
  assert.equal(page.data.secondaryAction, 'bind-disabled');
  assert.equal(page.data.secondaryDisabled, true);
  page.pressSecondary();
  await page.startSprint(0);
  assert.equal(page.phase, 'ready');
  assert.notEqual(page.mode, 'sprint');
  page.playPress(0);
  assert.equal(page.mode, 'campaign');
  assert.equal(page.phase, 'cue');
  assert.equal(page.lives, 4);
  assert.equal(page.scoring.points, 0);
  page.onUnload();
});

test('rapid start presses play locally without waiting for a pending grant, used only by the next run', async () => {
  let resolveGrant;
  const requests = [];
  const user = { user: { id: '1', phoneVerified: true }, deviceBound: true, accessToken: 'token' };
  const client = {
    session: () => user,
    flushPending: async () => null,
    request: (path, options) => {
      requests.push([path, options.method]);
      return new Promise(resolve => { resolveGrant = resolve; });
    },
  };
  const scores = createScoreSession(client);
  const page = await loadGame({ client, scores });
  page.context = {};
  page.showHome(0);
  const grant = scores.preload();
  await Promise.resolve();
  page.data.homeIndex = 1;
  page.playPress(0);
  assert.equal(page.phase, 'cue', 'pressing start enters the first round synchronously');
  assert.equal(page.cloudMessage, '本局仅保存本地');
  assert.equal(page.data.networkTitle, '');
  const serial = page.resultSerial;
  page.playPress(1);
  assert.equal(page.resultSerial, serial);
  assert.deepEqual(requests, [['/games/leqi-manufacturing/runs', 'POST']]);
  resolveGrant({ runId: 'next-run' });
  assert.equal(await grant, true);
  assert.equal(scores.active(), null);
  page.showSprintResult(1000, 'defeat');
  page.playPress(2000);
  assert.equal(scores.active().runId, 'next-run');
  assert.equal(page.order.length, 12);
  assert.equal(requests.length, 1);
});

test('double-click opens help, help requires a long hold to return home, and home keeps double-click exit', async () => {
  let exits = 0;
  let prevented = 0;
  const timers = exitTimers();
  const page = await loadGame({ client: challengeClient(), scores: { reset() {}, active: () => null },
    wx: { exitMiniProgram() { exits++; } }, clock: timers.clock, timers });
  await page.startSprint(0);
  page.context = {};
  const back = { code: 'Backspace', preventDefault() { prevented++; } };
  page.onKeyUp(back);
  assert.equal(page.phase, 'help');
  assert.equal(page.data.title, '操作说明');
  assert.equal(exits, 0);
  page.onKeyUp(back);
  assert.equal(page.phase, 'help', 'double-click within help no longer returns home');
  const confirm = { code: 'GlobalHook', repeat: false, preventDefault() { prevented++; } };
  page.onKeyDown(confirm);
  timers.advance(650);
  assert.equal(page.phase, 'ready');
  assert.equal(exits, 0);
  page.onKeyUp(confirm);
  page.onKeyUp(back);
  assert.equal(exits, 0, 'a trailing back from the help hold must not exit home');
  timers.advance(420);
  page.onKeyUp(back);
  page.onKeyUp(back);
  assert.equal(exits, 1);
  assert.equal(prevented, 6, 'raw GlobalHook down remains available to the native touch-wakeup recognizer');
  assert.doesNotThrow(() => page.onUnload());
});

test('single-click continuing from help preserves the game and pauses its countdown', async () => {
  const page = await loadGame({ client: challengeClient(), scores: { reset() {}, active: () => null } });
  await page.startSprint(0);
  page.phase = 'playing';
  page.phaseAt = 10;
  page.setData({ title: '当前小关', prompt: '原来的操作提示', action: '' });
  const scoring = page.scoring;
  page.showHelp(100);
  assert.equal(page.data.accountAvailable, false);
  page.playPress(1100);
  assert.equal(page.phase, 'playing');
  assert.equal(page.phaseAt, 1010);
  assert.equal(page.data.title, '当前小关');
  assert.equal(page.data.prompt, '原来的操作提示');
  assert.equal(page.scoring, scoring);
});

test('help can resume the same two-choice result without settling or recording it again', async () => {
  let current = challengeSession();
  const page = await loadGame({ client: { session: () => current }, scores: { reset() {}, active: () => null,
    finish() { assert.fail('help must not resettle a completed run'); } } });
  await page.startSprint(0);
  current = null;
  page.showSprintResult(1000, 'defeat');
  const record = page.sprintRecord, title = page.data.title;
  page.data.homeIndex = 1;
  page.showHelp(2000);
  page.playPress(3000);
  assert.equal(page.phase, 'sprintResult');
  assert.equal(page.data.showBinding, true);
  assert.equal(page.data.homeIndex, 0);
  assert.equal(page.data.title, title);
  assert.equal(page.sprintRecord, record);
});

function exitTimers() {
  let time = 0, next = 0;
  const active = new Map(), cleared = [];
  return {
    active, cleared, clock: () => time,
    setTimeout(callback, delay) {
      const id = next++;
      active.set(id, { callback, at: time + delay });
      return id;
    },
    clearTimeout(id) {
      assert.ok(Number.isInteger(id), 'native timer cleanup requires an initialized ID, including zero');
      cleared.push(id);
      active.delete(id);
    },
    advance(milliseconds) {
      const until = time + milliseconds;
      while (true) {
        const due = [...active].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        const [id, timer] = due;
        time = timer.at;
        active.delete(id);
        timer.callback();
      }
      time = until;
    },
  };
}

async function helpGesturePage(t) {
  const timers = exitTimers(), calls = { taps: 0, timeouts: 0, exits: 0 };
  const page = await loadGame({ client: challengeClient(),
    scores: { reset() {}, active: () => null }, clock: timers.clock, timers,
    wx: { exitMiniProgram(callbacks) { calls.exits++; callbacks.success?.(); callbacks.complete?.(); } } });
  await page.startSprint(timers.clock());
  page.context = {};
  page.phase = 'playing'; page.phaseAt = 100; page.duration = 4000;
  page.game = { id: 'help-gesture-round', title: '当前计时关', prompt: '原来的操作提示',
    tap() { calls.taps++; return null; }, timeout() { calls.timeouts++; return false; } };
  page.roundState = { unchanged: true };
  page.setData({ title: page.game.title, prompt: page.game.prompt, action: '' });
  timers.advance(1100);
  page.showHelp(timers.clock());
  const snapshot = page.helpReturn, roundState = page.roundState, scoring = page.scoring;
  const event = code => ({ code, repeat: false, preventDefault() {} });
  function confirm(code = 'Enter') {
    page.onKeyDown(event(code)); page.onKeyUp(event(code));
  }
  t.after(() => { if (!page.unloaded) page.onUnload(); });
  return { page, timers, calls, snapshot, roundState, scoring, event, confirm };
}

test('a completed semantic Enter short press resumes immediately and a later back reopens help', async t => {
  const f = await helpGesturePage(t);
  f.confirm('Enter');
  assert.equal(f.page.phase, 'playing', 'matching Enter release continues without a settle timer');
  assert.equal(f.page.helpReturn, null); assert.equal(f.timers.active.size, 0);
  f.timers.advance(200);
  f.page.onKeyDown(f.event('Backspace')); f.page.onKeyUp(f.event('Backspace'));
  assert.equal(f.page.phase, 'help', 'gameplay back keeps its existing open-help behavior after continuation');
  const reopened = f.page.helpReturn;
  f.timers.advance(1000);
  assert.equal(f.page.phase, 'help'); assert.equal(f.page.helpReturn, reopened);
  assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0); assert.equal(f.calls.exits, 0);
  assert.equal(f.page.scoring, f.scoring); assert.equal(f.page.roundState, f.roundState);
});

test('two distinct rapid raw help contacts and a trailing host back stay in help', async t => {
  const f = await helpGesturePage(t);
  f.confirm('GlobalHook'); f.timers.advance(160); f.confirm('GlobalHook');
  assert.equal(f.page.phase, 'help'); assert.equal(f.calls.exits, 0);
  assert.equal(f.timers.active.size, 0, 'raw contacts never schedule semantic short continuation');
  f.page.onKeyDown(f.event('Backspace')); f.page.onKeyUp(f.event('Backspace'));
  assert.equal(f.page.phase, 'help'); assert.equal(f.calls.exits, 0);
  f.timers.advance(1000);
  assert.equal(f.page.phase, 'help'); assert.equal(f.page.helpReturn, f.snapshot);
  assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
});

test('a physical help short press resumes on matching release with its full duration excluded from game time', async t => {
  const f = await helpGesturePage(t);
  const pausedElapsed = f.snapshot.openedAt - f.snapshot.phaseAt;
  f.page.onKeyDown(f.event('Enter'));
  f.timers.advance(100);
  assert.equal(f.page.phase, 'help', 'confirm down starts hold detection rather than immediately continuing');
  f.page.onKeyUp(f.event('Enter'));
  assert.equal(f.page.phase, 'playing'); assert.equal(f.page.helpReturn, null);
  assert.equal(f.timers.clock() - f.page.phaseAt, pausedElapsed,
    'resume must use the matching release time, not the original confirm press time');
  assert.equal((f.timers.clock() - f.page.phaseAt) / f.page.duration, 0.25);
  assert.equal(f.page.roundState, f.roundState); assert.equal(f.page.scoring, f.scoring);
  assert.equal(f.page.data.title, '当前计时关'); assert.equal(f.page.data.prompt, '原来的操作提示');
  assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0); assert.equal(f.timers.active.size, 0);
  f.timers.advance(420);
  assert.equal(f.page.phase, 'playing'); assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
});

test('a semantic Enter short press continues help independently of the gameplay GlobalHook input channel', async t => {
  const f = await helpGesturePage(t);
  f.page.inputCode = 'GlobalHook';
  f.confirm('GlobalHook');
  assert.equal(f.timers.active.size, 0, 'raw temple contact must not queue short continuation');
  f.confirm('Enter');
  assert.equal(f.page.phase, 'playing'); assert.equal(f.page.inputCode, 'GlobalHook');
  assert.equal(f.timers.active.size, 0);
  assert.equal(f.timers.clock() - f.page.phaseAt, 1000);
  assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
});

test('a help hold returns home once at 650 ms and cannot exit or start a game on release', async t => {
  for (const code of ['Enter', 'GlobalHook']) await t.test(code, async child => {
    const f = await helpGesturePage(child);
    f.page.onKeyDown(f.event(code));
    f.timers.advance(649);
    assert.equal(f.page.phase, 'help'); assert.equal(f.page.helpReturn, f.snapshot);
    assert.equal(f.calls.exits, 0); assert.equal(f.calls.taps, 0);
    f.page.onKeyDown({ ...f.event(code), repeat: true });
    f.timers.advance(1);
    assert.equal(f.page.phase, 'ready'); assert.equal(f.calls.exits, 0);
    assert.equal(f.page.helpReturn, null); assert.equal(f.timers.active.size, 0);
    assert.equal(f.page.scoring, f.scoring); assert.equal(f.page.roundState, f.roundState);
    // Keep holding beyond the suppression interval: no release means the
    // original long gesture still owns any host-generated back events.
    f.timers.advance(1000);
    f.page.onKeyDown({ ...f.event(code), repeat: true });
    f.page.onKeyUp(f.event('Backspace'));
    assert.equal(f.page.phase, 'ready'); assert.equal(f.calls.exits, 0);
    f.page.onKeyUp(f.event(code));
    f.page.onKeyUp(f.event('Backspace'));
    f.timers.advance(419);
    f.page.onKeyUp(f.event('Backspace'));
    assert.equal(f.calls.exits, 0, 'all trailing back events remain suppressed for 420 ms after matching release');
    assert.equal(f.page.phase, 'ready'); assert.equal(f.page.scoring, f.scoring);
    assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
    f.timers.advance(1);
    f.page.onKeyUp(f.event('Backspace'));
    assert.equal(f.calls.exits, 1, 'a later intentional home double-click still exits normally');
  });
});

test('native touch wakeup is intercepted synchronously in help and returns home only once', async t => {
  const f = await helpGesturePage(t);
  let intercepted = 0, returns = 0;
  const returnToStart = f.page.returnToStart;
  f.page.returnToStart = function (...args) {
    assert.equal(intercepted, 1, 'preventDefault must run before the host can process the wakeup');
    returns++;
    return returnToStart.apply(this, args);
  };
  const wakeup = { keyword: 'clickAiAssist', preventDefault() { intercepted++; } };
  f.page.onVoiceWakeup(wakeup);
  assert.equal(intercepted, 1); assert.equal(returns, 1);
  assert.equal(f.page.phase, 'ready'); assert.equal(f.page.helpReturn, null);
  f.page.onVoiceWakeup(wakeup);
  assert.equal(intercepted, 1, 'the completed help gesture must not capture wakeups on the home screen');
  assert.equal(returns, 1);
  assert.equal(f.calls.exits, 0); assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
});

test('the measured instantaneous GlobalHook pair followed 830 ms later by assistant returns help home without early continuation', async t => {
  const f = await helpGesturePage(t);
  let rawIntercepted = 0;
  const rawContact = { ...f.event('GlobalHook'), preventDefault() { rawIntercepted++; } };
  f.page.onKeyDown(rawContact); f.page.onKeyUp(rawContact);
  assert.equal(rawIntercepted, 0, 'raw contact must reach the firmware long-press recognizer');
  assert.equal(f.page.phase, 'help'); assert.equal(f.timers.active.size, 0);
  f.timers.advance(420);
  assert.equal(f.page.phase, 'help', 'raw contact release must not resume before the firmware recognizes a long press');
  f.timers.advance(410);
  assert.equal(f.page.phase, 'help'); assert.equal(f.page.helpReturn, f.snapshot);
  let intercepted = 0;
  f.page.onVoiceWakeup({ keyword: 'assistant', preventDefault() { intercepted++; } });
  assert.equal(intercepted, 1); assert.equal(f.page.phase, 'ready'); assert.equal(f.page.helpReturn, null);
  for (const code of ['Enter', 'GlobalHook']) {
    f.page.onKeyDown(f.event(code)); f.page.onKeyUp(f.event(code));
  }
  f.page.onKeyUp(f.event('Backspace'));
  assert.equal(f.page.phase, 'ready'); assert.equal(f.page.scoring, f.scoring); assert.equal(f.page.roundState, f.roundState);
  f.timers.advance(419);
  f.page.onKeyDown(f.event('Enter')); f.page.onKeyUp(f.event('Enter'));
  f.page.onKeyUp(f.event('Backspace'));
  assert.equal(f.page.phase, 'ready'); assert.equal(f.calls.exits, 0);
  assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
  f.timers.advance(1);
  f.page.onKeyUp(f.event('Backspace'));
  assert.equal(f.calls.exits, 1, 'the protection window must not disable later intentional home exit');
});

test('assistant is recognized only inside the 1750 ms window following actual GlobalHook contact', async t => {
  for (const age of [0, 1750, 1751]) await t.test(`${age} ms`, async child => {
    const f = await helpGesturePage(child);
    f.confirm('GlobalHook'); f.timers.advance(age);
    let intercepted = 0;
    f.page.onVoiceWakeup({ keyword: 'assistant', preventDefault() { intercepted++; } });
    assert.equal(intercepted, age <= 1750 ? 1 : 0);
    assert.equal(f.page.phase, age <= 1750 ? 'ready' : 'help');
    assert.equal(f.calls.exits, 0); assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
  });
});

test('generic assistant without current help contact cannot navigate or cancel a held semantic Enter press', async t => {
  for (const contact of ['none', 'stale', 'previous-help']) await t.test(contact, async child => {
    const f = await helpGesturePage(child);
    if (contact !== 'none') f.confirm('GlobalHook');
    if (contact === 'stale') f.timers.advance(1751);
    if (contact === 'previous-help') {
      f.page.resumeFromHelp(f.timers.clock());
      f.page.showHelp(f.timers.clock());
    }
    const snapshot = f.page.helpReturn;
    let intercepted = 0;
    f.page.onVoiceWakeup({ keyword: 'assistant', preventDefault() { intercepted++; } });
    assert.equal(intercepted, 0); assert.equal(f.page.phase, 'help'); assert.equal(f.page.helpReturn, snapshot);
    f.page.onKeyDown(f.event('Enter'));
    f.page.onVoiceWakeup({ keyword: 'assistant', preventDefault() { intercepted++; } });
    assert.equal(intercepted, 0); assert.equal(f.timers.active.size, 1);
    assert.equal(f.page.phase, 'help'); assert.equal(f.page.helpReturn, snapshot);
    f.page.onKeyUp(f.event('Enter'));
    assert.equal(f.page.phase, 'playing'); assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
    assert.equal(f.timers.active.size, 0);
    f.page.onVoiceWakeup({ keyword: 'assistant', preventDefault() { intercepted++; } });
    assert.equal(intercepted, 0); assert.equal(f.page.phase, 'playing');
    assert.equal(f.calls.exits, 0);
  });
});

test('native touch wakeup cancels a held or released raw help contact without a later action', async t => {
  for (const stage of ['held', 'released']) await t.test(stage, async child => {
    const f = await helpGesturePage(child);
    const code = 'GlobalHook';
    f.page.onKeyDown(f.event(code));
    f.timers.advance(100);
    const stale = [...f.timers.active.values()].map(timer => timer.callback);
    assert.equal(stale.length, 1);
    if (stage === 'released') f.page.onKeyUp(f.event(code));
    assert.equal(f.timers.active.size, stage === 'held' ? 1 : 0);
    assert.equal(f.page.phase, 'help');
    let intercepted = 0;
    f.page.onVoiceWakeup({ keyword: 'clickAiAssist', preventDefault() { intercepted++; } });
    assert.equal(intercepted, 1); assert.equal(f.page.phase, 'ready');
    assert.equal(f.timers.active.size, 0); assert.equal(f.page.helpReturn, null);
    assert.equal(f.page.scoring, f.scoring); assert.equal(f.page.roundState, f.roundState);
    if (stage === 'held') f.page.onKeyUp(f.event(code));
    f.page.onKeyUp(f.event('Backspace'));
    assert.equal(f.calls.exits, 0, 'a trailing host back must not turn a help return into an app exit');
    stale.forEach(callback => callback()); f.timers.advance(1000);
    assert.equal(f.page.phase, 'ready'); assert.equal(f.timers.active.size, 0);
    assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0); assert.equal(f.calls.exits, 0);
    assert.equal(f.page.scoring, f.scoring); assert.equal(f.page.roundState, f.roundState);
  });
});

test('spoken wake words in help are not captured and do not cancel a held semantic Enter press', async t => {
  const f = await helpGesturePage(t);
  f.page.onKeyDown(f.event('Enter'));
  let intercepted = 0;
  for (const keyword of ['乐奇', 'Hi Rokid', 'other-test-wake-word', undefined]) {
    f.page.onVoiceWakeup({ keyword, preventDefault() { intercepted++; } });
    assert.equal(f.page.phase, 'help'); assert.equal(f.page.helpReturn, f.snapshot);
    assert.equal(f.timers.active.size, 1);
  }
  assert.equal(intercepted, 0);
  f.page.onKeyUp(f.event('Enter'));
  assert.equal(f.page.phase, 'playing'); assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
  assert.equal(f.timers.active.size, 0);
});

test('native touch wakeup is left to the host outside visible live help', async t => {
  for (const phase of ['ready', 'cue', 'playing', 'sprintResult', 'hidden', 'unloaded']) await t.test(phase, async child => {
    const f = await helpGesturePage(child);
    if (phase === 'hidden') f.page.onHide();
    else if (phase === 'unloaded') f.page.onUnload();
    else f.page.phase = phase;
    const expectedPhase = f.page.phase;
    let intercepted = 0;
    f.page.onVoiceWakeup({ keyword: 'clickAiAssist', preventDefault() { intercepted++; } });
    assert.equal(intercepted, 0); assert.equal(f.page.phase, expectedPhase);
    assert.equal(f.page.helpReturn, f.snapshot); assert.equal(f.timers.active.size, 0);
    assert.equal(f.calls.exits, 0); assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0);
  });
});

test('hiding or unloading help cancels held semantic or raw gestures and ignores callbacks already dispatched by the host', async t => {
  const gestures = [['Enter', 'held'], ['GlobalHook', 'held'], ['GlobalHook', 'released']];
  for (const action of ['hide', 'unload']) for (const [code, stage] of gestures) await t.test(`${action} ${code} ${stage}`, async child => {
    const f = await helpGesturePage(child);
    f.page.onKeyDown(f.event(code));
    const stale = [...f.timers.active.values()].map(timer => timer.callback);
    assert.equal(stale.length, 1);
    if (stage === 'released') {
      f.timers.advance(100);
      f.page.onKeyUp(f.event(code));
    }
    f.timers.advance(100);
    if (action === 'hide') f.page.onHide(); else f.page.onUnload();
    assert.equal(f.timers.active.size, 0); assert.ok(f.timers.cleared.includes(0));
    f.timers.advance(1000); stale.forEach(callback => callback());
    assert.equal(f.page.phase, 'help'); assert.equal(f.page.helpReturn, f.snapshot);
    assert.equal(f.calls.taps, 0); assert.equal(f.calls.timeouts, 0); assert.equal(f.calls.exits, 0);
    if (action === 'hide') {
      f.page.onKeyUp(f.event(code));
      f.page.onShow();
      assert.equal(f.page.phase, 'help', 'returning to the foreground requires a fresh gesture');
      stale.forEach(callback => callback());
      assert.equal(f.page.phase, 'help');
      f.confirm();
      assert.equal(f.page.phase, 'playing');
      assert.equal(f.timers.clock() - f.page.phaseAt, 1000);
    }
  });
});

async function exitPage() {
  const timers = exitTimers(), requests = [], navigations = [];
  const page = await loadGame({ client: { session: () => null, storedSession: () => null },
    scores: { reset() {}, active: () => null },
    wx: { exitMiniProgram(callbacks) { requests.push(callbacks); }, navigateTo(options) { navigations.push(options); } },
    clock: timers.clock, timers });
  page.showHome(timers.clock());
  return { page, timers, requests, navigations };
}

test('a refused full-screen exit retries once after completion and the card target in either event order', async t => {
  for (const order of ['failure-first', 'target-first']) {
    await t.test(order, async () => {
      const { page, timers, requests } = await exitPage();
      page.exitGame();
      page.exitGame();
      assert.equal(requests.length, 1, 'a pending exit cannot be reentered');
      if (order === 'target-first') page.onTargetChanged('_current', '_blank');
      requests[0].fail();
      timers.advance(50);
      assert.equal(requests.length, 1, 'fail alone cannot start another native request');
      requests[0].complete();
      if (order === 'failure-first') {
        timers.advance(50);
        assert.equal(requests.length, 1, 'a failure without the card target is not retried');
        page.onTargetChanged('_current', '_blank');
      }
      page.onTargetChanged('_current', '_current');
      page.onHide();
      timers.advance(49);
      assert.equal(requests.length, 1);
      timers.advance(1);
      assert.equal(requests.length, 2, 'hiding during the target transition is not evidence of closure');
      requests[1].success();
      requests[1].complete();
      assert.equal(page.exitRequested, false);
      assert.equal(page.exitIntent, null);
      assert.equal(timers.active.size, 0);
      assert.ok(timers.cleared.includes(0), 'the expiry timer may have native ID zero');
      page.onUnload();
    });
  }
});

test('a second refused exit stops automatic retries and permits a fresh manual request', async () => {
  const { page, timers, requests } = await exitPage();
  page.exitGame();
  page.onTargetChanged('_current', '_blank');
  requests[0].fail(); requests[0].complete();
  timers.advance(50);
  requests[1].fail();
  page.exitGame();
  assert.equal(requests.length, 2, 'the second request remains pending until complete');
  requests[1].complete();
  assert.equal(page.exitRequested, false);
  assert.match(page.data.prompt, /再次返回/);
  page.onTargetChanged('_current', '_current');
  timers.advance(2000);
  assert.equal(requests.length, 2);
  page.exitGame();
  assert.equal(requests.length, 3);
  requests[2].success(); requests[2].complete();
  assert.equal(timers.active.size, 0);
});

test('an accepted exit and unrelated card target changes never trigger a retry', async () => {
  const { page, timers, requests } = await exitPage();
  page.onTargetChanged('_current', '_blank');
  assert.equal(requests.length, 0);
  page.exitGame();
  requests[0].success(); requests[0].complete();
  page.onTargetChanged('_current', '_blank');
  timers.advance(2000);
  assert.equal(requests.length, 1);
  assert.equal(timers.active.size, 0);
});

test('an exit intent expires without a target transition and ignores a late card event', async () => {
  const { page, timers, requests } = await exitPage();
  page.exitGame();
  requests[0].fail(); requests[0].complete();
  timers.advance(2000);
  assert.equal(page.exitRequested, false);
  assert.match(page.data.prompt, /再次返回/);
  page.onTargetChanged('_current', '_blank');
  timers.advance(50);
  assert.equal(requests.length, 1);
  page.exitGame();
  requests[1].success(); requests[1].complete();
});

test('an expired or canceled intent cannot reenter an outstanding native request', async () => {
  const { page, timers, requests } = await exitPage();
  page.exitGame();
  timers.advance(2000);
  page.exitGame();
  assert.equal(requests.length, 1);
  requests[0].fail(); requests[0].complete();
  page.exitGame();
  assert.equal(requests.length, 2);
  page.cancelExitIntent();
  page.exitGame();
  assert.equal(requests.length, 2);
  requests[1].fail(); requests[1].complete();
  assert.equal(timers.active.size, 0);
});

test('starting another flow or unloading cancels the queued exit retry and ignores late callbacks', async t => {
  for (const action of ['startCampaign', 'enterCampaignStage', 'openAccount', 'showHelp', 'onUnload']) {
    await t.test(action, async () => {
      const { page, timers, requests } = await exitPage();
      page.exitGame();
      requests[0].fail(); requests[0].complete();
      page.onTargetChanged('_current', '_blank');
      const staleTimers = [...timers.active.values()].map(timer => timer.callback);
      if (action === 'showHelp') page.phase = 'playing';
      await page[action](100);
      const phase = page.phase, prompt = page.data.prompt;
      assert.equal(page.exitIntent, null);
      assert.equal(page.exitRequested, false);
      assert.equal(timers.active.size, 0);
      for (const callback of staleTimers) callback();
      requests[0].fail(); requests[0].complete();
      page.onTargetChanged('_current', '_blank');
      timers.advance(2000);
      assert.equal(requests.length, 1);
      assert.equal(page.phase, phase);
      assert.equal(page.data.prompt, prompt);
      page.onUnload();
    });
  }
});

test('exit requests are limited to a visible start page, even when called directly', async () => {
  const { page, timers, requests } = await exitPage();
  page.visible = false;
  page.exitGame();
  page.visible = true;
  for (const phase of ['cue', 'playing', 'help', 'sprintResult']) {
    page.phase = phase;
    page.exitGame();
  }
  assert.equal(requests.length, 0);
  assert.equal(timers.active.size, 0);
  page.onUnload();
  page.phase = 'ready';
  page.exitGame();
  assert.equal(requests.length, 0);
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
  const page = await loadGame({ client: challengeClient(), scores: { reset() {}, active: () => null } });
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
  const page = await loadGame({ client: challengeClient(), scores: { reset() {}, active: () => null } });
  await page.startSprint(0);
  page.sprintSeed = 20261208;
  page.enterSprintBlock(1, 1000);
  const missed = page.order[0];
  page.sprintSplits = [...Array.from({ length: 12 }, (_, index) => index + 1), 12];
  page.scoring = { points: 12, maxCombo: 12 };
  page.showSprintResult(2000, 'defeat');
  assert.equal(page.data.prompt, `失手 · ${missed.title}`);
});

async function rankedGame({ failResults = 0, revoked = false, resultGate = null } = {}) {
  const entries = new Map(), requests = [];
  let time = Date.parse('2026-12-08'), runs = 0;
  const origin = 'https://game.example.test';
  const client = createGameClient({ origin, clock: () => time,
    storage: { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) },
    fetcher: async (url, options) => {
      const path = new URL(url).pathname, body = options.body ? JSON.parse(options.body) : null;
      requests.push({ path, body });
      if (path.endsWith('/leaderboard')) return { ok: true, status: 200, json: async () => ({ items: [], me: null }) };
      if (path.endsWith('/result') && revoked) return { ok: false, status: 401,
        json: async () => ({ error: { code: 'LOGIN_REQUIRED', message: '请重新扫码绑定' } }) };
      if (path.endsWith('/result') && failResults-- > 0) throw new TypeError('network lost');
      if (path.endsWith('/result') && resultGate) await resultGate;
      return { ok: true, status: 200, json: async () => path.endsWith('/result')
        ? { runId: path.split('/').at(-2), score: body.score, bestScore: body.score, rank: 1 }
        : { runId: 'run-' + ++runs } };
    } });
  const scores = createScoreSession(client, () => time);
  const page = await loadGame({ client, scores });
  client.acceptSession({ origin, accessToken: 'full-run-token', expiresAt: '2035-01-01T00:00:00Z',
    deviceBound: true, agentDeviceId: 'cid_full-run', user: { id: 'full-run-user', phoneVerified: true } });
  assert.equal(await scores.preload(), true);
  await page.startSprint(0);
  function round(hit = true, { boss = page.roundIndex === 11, perfect = true, sprintMastery = false } = {}) {
    time += 2000;
    page.phase = 'playing'; page.phaseAt = time - 500; page.duration = 1000;
    page.isBoss = boss; page.roundState = { tier: 0 };
    page.game = { id: 'test-' + page.scoring.attempted, title: '计分测试', winLine: '通过',
      mastery: () => sprintMastery, perfect: () => perfect };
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

test('returning from help to start settles an active cloud run once before leaving it', async () => {
  const game = await rankedGame();
  game.round(true, { boss: false });
  game.page.showHelp(1000);
  game.page.returnToStart();
  await flushScore();
  assert.equal(game.page.phase, 'ready');
  assert.equal(game.scores.active(), null);
  assert.equal(resultRequests(game).length, 1);
  assert.equal(resultRequests(game)[0].body.score, 1);
  game.page.onUnload();
  assert.equal(resultRequests(game).length, 1);
});

test('a revoked upload restores the two-option result menu after the server clears the device session', async () => {
  const game = await rankedGame({ revoked: true });
  game.page.lives = 1;
  game.round(false, { boss: false });
  const title = game.page.data.title;
  await flushScore();
  assert.equal(game.client.session(), null);
  assert.equal(game.page.phase, 'sprintResult');
  assert.equal(game.page.data.title, title);
  assert.equal(game.page.data.showBinding, true);
  assert.equal(game.page.data.action, '再来一局');
  assert.equal(game.page.data.homeIndex, 0);
  assert.equal(game.page.data.accountAvailable, true);
});

test('binding during a local campaign preserves it and only ranks the next fresh challenge', async () => {
  const entries = new Map(), requests = [];
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key) };
  const origin = 'https://game.example.test', agentDeviceId = 'cid_new-binding';
  const user = { id: 'new-user', phoneVerified: true };
  const runRoute = '/api/v1/games/leqi-manufacturing/runs';
  const client = createGameClient({ origin, storage, fetcher: async (url, options) => {
    const path = new URL(url).pathname;
    requests.push(path);
    assert.equal(options.headers.Authorization,
      path === '/api/v1/leaderboard' && !client.storedSession() ? undefined : 'Bearer new-token');
    const window = { start: new Date(Date.now() - 86_400_000).toISOString(),
      end: new Date(Date.now() + 86_400_000).toISOString() };
    const response = {
      '/api/v1/me': { user, deviceBound: true },
      '/api/v1/games/leqi-manufacturing/campaign': { revision: 0, state: null, mutationId: null },
      '/api/v1/leaderboard': { period: 'week', items: [], me: null, window },
      [runRoute]: { runId: 'first-bound-run' },
    }[path];
    assert.ok(response, 'the completed local run must never be uploaded');
    return { ok: true, status: 200, json: async () => response };
  } });
  const scores = createScoreSession(client);
  const page = await loadGame({ client, scores, localStorage: storage,
    identity: () => agentDeviceId, wx: { createCanvasContext: () => ({}) } });
  await startWithoutIntro(page);
  const unboundStartupReads = requests.slice();
  assert.deepEqual(unboundStartupReads, ['/api/v1/leaderboard']);
  page.playPress(0);
  page.scoring.points = 2;
  assert.equal(page.mode, 'campaign');
  const localScoring = page.scoring;
  assert.equal(page.phase, 'cue');
  assert.deepEqual(requests, unboundStartupReads, 'starting the local campaign causes no server write');
  page.onHide();
  client.acceptSession({ origin, accessToken: 'new-token', deviceBound: true, agentDeviceId,
    expiresAt: '2035-01-01T00:00:00Z', user });
  page.onShow();
  await flushScore();
  assert.equal(page.mode, 'campaign');
  assert.equal(page.phase, 'cue');
  assert.equal(page.scoring, localScoring);
  assert.equal(page.scoring.points, 2);
  assert.equal(scores.active(), null);
  assert.equal(requests.filter(path => path === runRoute).length, 0);
  await page.returnToStart();
  await flushScore();
  assert.equal(page.phase, 'ready');
  assert.equal(page.data.secondaryAction, 'challenge');
  assert.equal(page.data.showBinding, false);
  assert.equal(requests.filter(path => path === runRoute).length, 1);
  page.data.homeIndex = 1;
  page.playPress(2000);
  assert.equal(scores.active().runId, 'first-bound-run');
  assert.equal(page.cloudMessage, '本局计入排行榜');
  assert.equal(page.scoring.points, 0);
  assert.equal(page.scoring.attempted, 0);
  assert.equal(page.sprintUserId, 'new-user');
  page.onUnload();
  assert.equal(requests.filter(path => path.endsWith('/result')).length, 0);
});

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

test('challenge precision on the HUD and in the uploaded result uses the campaign detector', async () => {
  const game = await rankedGame();
  const firstHud = game.round(true, { boss: false, perfect: true, sprintMastery: false });
  assert.equal(game.page.scoring.perfects, 1); assert.equal(game.page.scoring.points, 1); assert.match(firstHud, /^1 分/);
  assert.equal(game.page.data.title, '精准 +1 分');
  game.round(true, { boss: false, perfect: false, sprintMastery: true });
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
    beginPrepared() { assert.fail('an offline run must not create cloud history'); },
    finish() { assert.fail('an offline run must not upload'); } } });
  await local.startCampaign(0); local.scoring = { ...game.page.scoring }; local.onUnload();
});

test('a new run starts from zero with a fresh ID rather than accumulating the preceding run', async () => {
  const game = await rankedGame();
  for (let index = 0; index < 13; index++) game.round();
  game.page.lives = 1; game.round(false, { boss: false }); await flushScore();
  const old = resultRequests(game)[0]; assert.ok(old.body.score > 0);
  game.page.playPress(20000);
  assert.equal(game.scores.active().runId, 'run-2'); assert.equal(game.page.scoring.points, 0); assert.equal(game.page.scoring.attempted, 0);
  game.page.lives = 1; game.round(false, { boss: false }); await flushScore();
  const sent = resultRequests(game); assert.equal(sent.length, 2);
  assert.match(sent[0].path, /run-1\/result$/); assert.match(sent[1].path, /run-2\/result$/);
  assert.equal(sent[1].body.score, 0); assert.equal(sent[1].body.attempted, 1); assert.equal(sent[0].body.score, old.body.score);
});

test('restarting while an upload is in flight starts locally and leaves the previous score intact', async () => {
  let finishUpload;
  const resultGate = new Promise(resolve => { finishUpload = resolve; });
  const game = await rankedGame({ resultGate });
  try {
    game.round();
    game.page.lives = 1;
    game.round(false, { boss: false });
    const pending = game.client.pending();
    assert.equal(pending.runId, 'run-1');
    assert.equal(pending.result.score, 1);
    game.page.playPress(20_000);
    assert.equal(game.page.phase, 'cue');
    assert.equal(game.page.cloudMessage, '本局仅保存本地');
    assert.equal(game.scores.active(), null);
    assert.deepEqual(game.client.pending(), pending);
  } finally {
    finishUpload();
    await flushScore();
  }
  assert.equal(resultRequests(game).length, 1);
  assert.equal(game.client.pending(), null);
  assert.equal(game.scores.active(), null, 'a late success must not promote the local run');
  assert.equal(game.page.cloudMessage, '本局仅保存本地', 'the receipt belongs to the previous run');
});

test('an empty cloud start has no submitted score and a campaign stage does not use a ranked run', async () => {
  const game = await rankedGame(); game.page.onUnload(); await flushScore();
  assert.equal(resultRequests(game).length, 0);
  const localCampaign = await loadGame({ client: { session: () => ({ accessToken: 'campaign-token', user: { id: 'campaign-user' } }) },
    scores: { reset() {}, active() { assert.fail('campaign must not inspect a ranked attempt'); },
      beginPrepared() { assert.fail('campaign must not start a cloud attempt'); },
      finish() { assert.fail('campaign must not submit a score'); } } });
  localCampaign.enterCampaignStage(0); assert.equal(localCampaign.mode, 'campaign');
  localCampaign.scoring = { points: 45, attempted: 50, cleared: 45, perfects: 20, maxCombo: 30 };
  localCampaign.onUnload();
});

test('the campaign leaves anonymous legacy progress untouched and starts the new course at its first stage', async () => {
  const raw = { seed: 1, loop: 1, chapter: 0, offset: 6, lives: 3, score: 1280,
    scoring: { points: 1280, attempted: 12, cleared: 10, combo: 0, maxCombo: 6, perfects: 2 } };
  const entries = new Map([['leqi-campaign-v2', JSON.stringify(raw)]]);
  const localStorage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const options = { client: { session: () => null }, scores: { reset() {} }, localStorage };
  const page = await loadGame(options);
  assert.equal(page.checkpoint.offset, 0);
  assert.equal(page.checkpoint.lives, 4);
  assert.equal(page.checkpoint.scoring.attempted, 0);
  assert.deepEqual(JSON.parse(entries.get('leqi-campaign-v2')), raw);
});

test('passing a real 11-microgame block shows one point per microgame and three for the boss in HUD and payload', async () => {
  const game = await rankedGame(); const titles = [];
  const setData = game.page.setData;
  game.page.setData = function(value) { if (value.title) titles.push(value.title); setData.call(this, value); };
  for (let index = 0; index < 11; index++) game.round();
  assert.equal(game.page.scoring.points, 11); assert.equal(game.page.scoring.bossCleared, 0);
  const hud = game.round(true, { boss: true, perfect: true });
  assert.match(hud, /^14 分/); assert.ok(titles.includes('+3 分')); assert.ok(!titles.some(title => title.includes('×')));
  assert.equal(game.page.scoring.points, 14); assert.equal(game.page.scoring.cleared, 12); assert.equal(game.page.scoring.bossCleared, 1);
  assert.equal(game.page.scoring.perfects, 11);
  game.page.lives = 1; game.round(false, { boss: false }); await flushScore();
  const body = resultRequests(game)[0].body;
  assert.equal(body.score, 14); assert.equal(body.cleared, 12); assert.equal(body.bossCleared, 1); assert.equal(body.attempted, 13);
});

test('starting, clearing and leaving the campaign boss games in challenge mode leaves the collection alone', async t => {
  const bosses = [
    { id: 'endless-descent', field: 'floor', target: 6 },
    { id: 'endless-flight', field: 'campaignWaves', target: 3 },
  ];
  for (const [index, { id, field, target }] of bosses.entries()) await t.test(id, async () => {
    const page = await loadGame({ client: challengeClient(), scores: { reset() {}, active: () => null } });
    const collectionWrites = [];
    page.minigames.recordLocal = async (...args) => { collectionWrites.push(args); };
    page.prepareRound = page.prepareLive;
    await page.startSprint(0);
    page.enterSprintBlock(index, 1000);
    page.roundIndex = 11;
    page.prepareRound(1000);
    assert.equal(page.game.id, id);
    assert.equal(page.isBoss, true);
    page.update(page.phaseAt + page.cueDuration + 1);
    assert.equal(page.phase, 'playing');
    assert.ok(!page.minigameAttempt);
    page.roundState[field] = target;
    page.update(page.phaseAt + 30);
    assert.equal(page.phase, 'result');
    assert.equal(page.hit, true);
    assert.equal(page.scoring.bossCleared, 1);
    page.onUnload();
    assert.deepEqual(collectionWrites, []);
    assert.ok(!page.pendingCollectionReward);
  });
});

test('new local records retain older routes and weighted storage without comparing different openings', async () => {
  const oldBest = 'leqi-score-best-v2', oldSprint = 'leqi-sprint-02-endless-best';
  const oldRouteKey = 'leqi-sprint-02-endless-best-cleared-boss-v1';
  const previousRouteKey = 'leqi-sprint-03-endless-best-cleared-boss-v1:mechanism-player';
  const oldRoute = JSON.stringify({ points: 14, splits: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14] });
  const weighted = JSON.stringify({ points: 7035, splits: [100, 230, 7035] });
  const entries = new Map([[oldBest, '9999'], [oldSprint, weighted], [oldRouteKey, oldRoute], [previousRouteKey, oldRoute]]);
  const localStorage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const page = await loadGame({ client: challengeClient(), scores: { reset() {}, active: () => null }, localStorage });
  assert.equal(page.sprintRecord.points, 0);
  await page.startSprint(0);
  page.scoring = { points: 2, attempted: 2, cleared: 2, bossCleared: 0, combo: 2, maxCombo: 2, perfects: 0 };
  page.sprintSplits = [1, 2]; page.showSprintResult(1000, 'defeat');
  assert.equal(JSON.parse(entries.get('leqi-sprint-04-endless-best-cleared-boss-v1:mechanism-player')).points, 2);
  assert.equal(entries.get(oldSprint), weighted); assert.equal(entries.get(oldBest), '9999');
  assert.equal(entries.get(oldRouteKey), oldRoute);
  assert.equal(entries.get(previousRouteKey), oldRoute);
});

test('ranked play keeps the full deadline on a stalled display, including when input arrives first', async () => {
  for (const inputFirst of [false,true]) {
    let time=100, frame;
    const page=await loadGame({
      client:challengeClient(), scores:{reset(){},active:()=>null},
      clock:()=>time, requestFrame(callback) { frame=callback; return 0; },
    });
    page.prepareRound=page.prepareLive;
    page.queueFrame=page.animate;
    await page.startSprint(time);
    assert.equal(page.mode,'sprint');
    assert.equal(page.game.id,'moon');
    time+=page.cueDuration;
    frame();
    const start=page.phaseAt;
    time=start+page.duration*page.roundState.center;
    frame();
    assert.equal(page.phase,'playing');
    assert.equal(page.phaseAt,start,'a slow frame does not move the ranked clock');
    time=start+page.duration+5000;
    if (inputFirst) page.playPress(time);
    else frame();
    assert.equal(page.phase,'result');
    assert.equal(page.hit,false);
    assert.equal(page.finalProgress,1);
    assert.equal(page.scoring.points,0);
    assert.equal(page.scoring.attempted,1);
  }
});
