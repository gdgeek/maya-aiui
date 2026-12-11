import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createGameClient } from '../network/client.js';
import { createScoreSession } from '../network/score-session.js';
import { campaignMutationPrefix, encodeCampaignProgress } from '../pages/index/campaign-state.js';

const origin = 'https://startup.example.test';
const minigameRoute = '/api/v1/games/leqi-manufacturing/minigames';
const campaignRoute = '/api/v1/games/leqi-manufacturing/campaign';
const scoreRunRoute = '/api/v1/games/leqi-manufacturing/runs';
const introFrameMs = 2600;
const introImages = Array.from({ length: 6 }, (_, index) => `/assets/intro/0${index + 1}.png`);
const weeklyWelcome = '欢迎回来，你目前在本周排行榜第3名。';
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
// Canvas/audio are inert; page-owned timers and frames use a virtual clock.
async function fixture(t, { credential = true, me, rank, savedCampaign, scoreRun, minigames, ignoreAbort = false, intro = false,
  input = 'GlobalHook' } = {}) {
  const entries = new Map(), calls = [], navigations = [], exits = [], spoken = [];
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key) };
  let cloud = campaign(), history = null, time = 100, nextTimer = 0, nextFrame = 0;
  const timers = new Map();
  const frames = new Map();
  const setTimer = (callback, delay = 0) => {
    const id = nextTimer++;
    timers.set(id, { callback, at: time + Number(delay) });
    return id;
  };
  function clearTimer(id) {
    assert.ok(Number.isInteger(id), 'Rokid Ink clearTimeout requires an integer timer ID');
    timers.delete(id);
  }
  function advance(ms) {
    time += ms;
    for (let count = 0; count < 100; count++) {
      const due = [...timers].find(([, job]) => job.at <= time);
      if (!due) {
        const requested = [...frames];
        frames.clear();
        for (const [, callback] of requested) callback(time);
        return;
      }
      timers.delete(due[0]); due[1].callback();
    }
    assert.fail('startup timer loop did not settle');
  }
  async function fetcher(url, options) {
    const target = new URL(url);
    const { pathname } = target;
    const call = { pathname, method: options.method || 'GET', signal: options.signal,
      authenticated: Boolean(options.headers?.Authorization), period: target.searchParams.get('period') };
    calls.push(call);
    let response;
    if (pathname === '/api/v1/me') response = me ? me(call) : { user: account('最新昵称'), deviceBound: true, bound: true, rokidBound: false };
    else if (pathname === '/api/v1/leaderboard') {
      response = rank ? rank(call) : call.authenticated ? board() : { ...board(), me: null };
    }
    else if (pathname === minigameRoute) response = minigames ? minigames(call) : { items: [{ id: 'endless-descent', title: '是码鸭就下100层', scoreUnit: '层', unlocked: false, bestScore: null, unlockedAt: null }] };
    else if (pathname === scoreRunRoute) {
      assert.equal(call.method, 'POST');
      response = scoreRun ? scoreRun(call) : { runId: 'startup-test-run' };
    }
    else if (pathname === campaignRoute + '-record') {
      if (call.method === 'GET') response = { record: history };
      else {
        const body = JSON.parse(options.body);
        history = { maxCleared: Math.max(history?.maxCleared || 0, body.maxCleared),
          maxStageReached: Math.max(history?.maxStageReached || 1, body.maxStageReached), updatedAt: new Date().toISOString() };
        response = history;
      }
    }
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
      if (!ignoreAbort && options.signal?.aborted) { abort(); return; }
      if (!ignoreAbort) options.signal?.addEventListener('abort', abort, { once: true });
      Promise.resolve(response).then(resolve, reject).finally(() => options.signal?.removeEventListener('abort', abort));
    });
    const status = data?.httpStatus || 200;
    return { ok: status >= 200 && status < 300, status, json: async () => data?.httpStatus ? data.body : structuredClone(data) };
  }
  const client = createGameClient({ origin, storage, fetcher });
  if (credential) client.acceptSession({ origin, accessToken: 'a'.repeat(64), deviceBound: true,
    agentDeviceId: 'startup-fixture-device', expiresAt: '2035-01-01T00:00:00Z', user: account('旧缓存昵称') });
  const scores = createScoreSession(client, () => time);
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  const announcer = { cancel() {}, destroy() {}, async say(line) { spoken.push(line); return true; } };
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
    { innerWidth: 448, innerHeight: 150 }, wx, callback => { frames.set(++nextFrame, callback); return nextFrame; },
    id => frames.delete(id), setTimer, clearTimer);
  const page = { ...definition, data: { ...definition.data },
    setData(value, callback) { Object.assign(this.data, value); callback?.(); }, paint() {},
    ...(intro ? {} : { queueFrame() {} }) };
  page.onLoad({ input });
  page.onShow();
  page.onReady();
  if (!intro) {
    page.pauseStartupIntro();
    page.startupIntro.finished = true;
    page.setData({ introImage: '', introContinue: false });
  }
  t.after(async () => { page.onUnload(); timers.clear(); frames.clear(); await flush();
    assert.equal(calls.filter(call => call.pathname === campaignRoute).length, 0, 'no lifecycle path accesses historical campaign endpoints'); });
  async function finishStartup() {
    await flush();
    for (let index = 0; index < 5 && page.data.networkTitle; index++) { advance(1000); await flush(); }
  }
  async function pressBlocked() {
    const snapshot = () => ({ activeRun: scores.active(), requests: calls.length, navigations: navigations.length,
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
  return { page, calls, client, entries, navigations, exits, spoken, advance, finishStartup, pressBlocked,
    now: () => time, requests: pathname => calls.filter(call => call.pathname === pathname) };
}

function keyGesture(page, code) {
  const event = { code, repeat: false, preventDefault() {} };
  page.onKeyDown(event);
  page.onKeyUp(event);
}

test('network startup overlaps the intro, and the verified welcome waits for the home screen', async t => {
  const identity = deferred(), checkpoint = deferred(), ranking = deferred();
  const f = await fixture(t, { intro: true, me: () => identity.promise,
    savedCampaign: () => checkpoint.promise, rank: () => ranking.promise });

  await flush();
  assert.equal(f.page.data.introImage, introImages[0]);
  assert.equal(f.page.data.introContinue, false);
  assert.equal(f.requests('/api/v1/me').length, 1);
  identity.resolve({ user: account('最新昵称'), deviceBound: true, bound: true, rokidBound: false });
  await flush();
  assert.equal(f.requests(campaignRoute).length, 0);
  assert.equal(f.requests('/api/v1/leaderboard').length, 1);
  f.advance(introFrameMs);
  assert.equal(f.page.data.introImage, introImages[1]);

  checkpoint.resolve(campaign());
  ranking.resolve(board());
  await flush();
  assert.equal(f.page.data.introImage, introImages[1]);
  assert.equal(f.page.data.introContinue, true);
  assert.equal(f.page.data.showChoices, false);
  assert.deepEqual(f.spoken, []);
  f.advance(introFrameMs);
  assert.equal(f.page.data.introImage, introImages[2], 'readiness does not stop the animation');
  assert.equal(f.page.data.introContinue, true);

  f.page.skipStartupIntro();
  await flush();
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.data.networkTitle, '');
  assert.equal(f.page.data.secondaryAction, 'challenge');
  assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.equal(f.page.data.playerNickname, '最新昵称');
  assert.deepEqual(f.spoken, [weeklyWelcome]);
  assert.equal(f.requests('/api/v1/leaderboard').length, 1);
  assert.equal(f.page.scores.active(), null);
});

test('a control gesture opens the ready home menu without starting a mode', async t => {
  for (const code of ['Enter', 'GlobalHook', 'ArrowUp', 'Backspace', 'KeyQ']) {
    await t.test(code, async child => {
      const f = await fixture(child, { intro: true, credential: false });
      await flush();
      assert.equal(f.page.data.introImage, introImages[0]);
      assert.equal(f.page.data.introContinue, true);
      keyGesture(f.page, code);
      await flush();
      assert.equal(f.page.data.introImage, '');
      assert.equal(f.page.data.action, '战役模式');
      assert.equal(f.page.data.secondaryLabel, '挑战模式');
      assert.equal(f.page.mode, undefined);
      assert.equal(f.page.scores.active(), null);
      assert.deepEqual(f.navigations, []);
      assert.deepEqual(f.exits, []);
    });
  }
});

test('the Enter event paired with a temple contact does not start a game, but the next tap can', async t => {
  const f = await fixture(t, { intro: true, credential: false, input: 'Enter' });
  await flush();
  keyGesture(f.page, 'GlobalHook');
  f.advance(575);
  keyGesture(f.page, 'Enter');
  await flush();
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.data.action, '战役模式');
  assert.equal(f.page.mode, undefined);

  f.advance(100);
  keyGesture(f.page, 'Enter');
  await flush();
  assert.equal(f.page.mode, 'campaign');
  assert.equal(f.page.scores.active(), null, 'an unbound launch stays local');
});

test('a second temple tap cannot restart startup while the intro closes on the native view', async t => {
  const f = await fixture(t, { intro: true });
  await flush();
  assert.equal(f.page.data.introContinue, true);
  const requestCount = f.calls.length;
  const setData = f.page.setData;
  const dismissals = [];
  f.page.setData = function (value, callback) {
    if (value.introImage === '') dismissals.push(() => setData.call(this, value, callback));
    else setData.call(this, value, callback);
  };

  keyGesture(f.page, 'GlobalHook');
  keyGesture(f.page, 'GlobalHook');
  await flush();
  assert.equal(dismissals.length, 1);
  assert.equal(f.calls.length, requestCount);
  assert.equal(f.page.data.showChoices, false);
  assert.deepEqual(f.spoken, []);

  dismissals[0]();
  await flush();
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.data.introContinue, false);
  assert.equal(f.page.data.secondaryAction, 'challenge');
  assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.equal(f.page.mode, undefined);
  assert.deepEqual(f.spoken, [weeklyWelcome]);
  assert.equal(f.calls.length, requestCount);
});

test('keypress and tap during verification cannot skip the intro or interrupt the startup request', async t => {
  const identity = deferred();
  const f = await fixture(t, { intro: true, me: () => identity.promise });
  await flush();
  assert.equal(f.page.data.introImage, introImages[0]);
  const request = f.requests('/api/v1/me')[0];
  assert.ok(request);

  keyGesture(f.page, 'Backspace');
  f.page.skipStartupIntro();
  assert.equal(f.page.data.introImage, introImages[0]);
  assert.equal(f.page.data.introContinue, false);
  assert.ok(f.page.data.networkTitle);
  assert.equal(request.signal.aborted, false);
  assert.deepEqual(f.exits, []);
  assert.deepEqual(f.spoken, []);
  await f.pressBlocked();

  identity.resolve({ user: account('最新昵称'), deviceBound: true, bound: true, rokidBound: false });
  await flush();
  assert.equal(f.page.data.introImage, introImages[0]);
  assert.equal(f.page.data.introContinue, true);
  assert.deepEqual(f.spoken, []);
  f.advance(575);
  keyGesture(f.page, 'Enter');
  assert.equal(f.page.data.introImage, introImages[0], 'the asynchronous Enter belongs to the earlier blocked touch');
  keyGesture(f.page, 'Enter');
  await flush();
  assert.equal(f.requests('/api/v1/me').length, 1);
  assert.equal(f.page.data.secondaryAction, 'challenge');
  assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.deepEqual(f.spoken, [weeklyWelcome]);
  assert.equal(f.page.scores.active(), null);
});

test('a connection timeout enables continue mid-intro and binding stays disabled until startup rechecks', async t => {
  const hanging = deferred();
  let attempts = 0;
  const f = await fixture(t, { intro: true, me: () => ++attempts === 1 ? hanging.promise
    : { user: account('最新昵称'), deviceBound: true, bound: true, rokidBound: false } });
  f.advance(introFrameMs);
  f.advance(introFrameMs);
  f.advance(1301);
  await flush();
  assert.equal(f.page.data.introImage, introImages[2]);
  assert.equal(f.page.data.introContinue, true);
  assert.equal(f.page.data.showChoices, false);
  assert.deepEqual(f.spoken, []);

  f.page.skipStartupIntro();
  assertOffline(f.page);
  f.page.pressSecondary();
  keyGesture(f.page, 'ArrowUp');
  await flush();
  assert.equal(attempts, 1);
  assert.deepEqual(f.navigations, []);
  f.page.onHide();
  f.page.onShow();
  await f.finishStartup();
  assert.equal(attempts, 2);
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.data.secondaryAction, 'challenge');
  assert.deepEqual(f.spoken, [weeklyWelcome]);
  assert.equal(f.page.scores.active(), null);
});

test('the six intro images each play for 2.6 seconds, then a temple tap leaves the final image', async t => {
  const f = await fixture(t, { intro: true, credential: false });
  await flush();
  assert.equal(f.page.data.introContinue, true);
  assert.equal(f.requests('/api/v1/leaderboard').length, 1);
  for (const image of introImages) {
    assert.equal(f.page.data.introImage, image);
    const asset = await readFile(new URL(`..${image}`, import.meta.url));
    assert.equal(asset.subarray(1, 4).toString(), 'PNG');
    f.advance(introFrameMs - 1);
    assert.equal(f.page.data.introImage, image);
    f.advance(1);
  }
  await flush();
  assert.equal(f.page.data.introImage, introImages.at(-1));
  assert.equal(f.page.data.introContinue, true);
  assert.equal(f.page.mode, undefined);
  assert.equal(f.page.data.showChoices, false);
  assert.deepEqual(f.spoken, []);
  f.page.onHide();
  f.page.onShow();
  await flush();
  f.advance(introFrameMs * introImages.length);
  assert.equal(f.page.data.introImage, introImages.at(-1));
  assert.equal(f.page.data.introContinue, true);

  keyGesture(f.page, 'GlobalHook');
  await flush();
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.data.introContinue, false);
  assert.equal(f.page.data.action, '战役模式');
  assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.equal(f.page.mode, undefined);
  assert.deepEqual(f.spoken, []);
  assert.equal(f.page.scores.active(), null);
  assert.ok(f.calls.every(call => call.pathname === '/api/v1/leaderboard' && !call.authenticated));
});

test('a new scan binding starts exactly one ranked challenge after startup verifies and prepares the run', async t => {
  const f = await fixture(t, { credential: false });
  await f.finishStartup();
  f.page.pressSecondary();
  assert.deepEqual(f.navigations, ['/pages/account/index?entry=bind']);
  f.page.onHide();
  f.client.acceptSession({ origin, accessToken: 'a'.repeat(64), deviceBound: true,
    agentDeviceId: 'startup-fixture-device', expiresAt: '2035-01-01T00:00:00Z', user: account('刚绑定') });
  f.client.queueChallengeAfterBinding();

  f.page.onShow();
  await f.finishStartup();
  assert.equal(f.page.mode, 'sprint');
  assert.equal(f.page.phase, 'cue');
  assert.equal(f.page.game.id, 'moon');
  assert.equal(f.page.scores.active()?.runId, 'startup-test-run');
  assert.equal(f.client.consumeChallengeAfterBinding(), false);
  assert.equal(f.requests('/api/v1/me').length, 1);
  assert.equal(f.requests(scoreRunRoute).length, 1);
});

test('a verified account waits at the continue prompt, then its first ranked selection opens without another request', async t => {
  const f = await fixture(t, { intro: true });
  await flush();
  assert.equal(f.requests('/api/v1/me').length, 1);
  assert.equal(f.requests('/api/v1/leaderboard').length, 1);
  assert.equal(f.client.session()?.user.nickname, '最新昵称');

  f.advance(introFrameMs * introImages.length - 1);
  assert.equal(f.page.data.introImage, introImages.at(-1));
  assert.equal(f.page.scores.active(), null);
  assert.deepEqual(f.spoken, []);
  f.advance(1);
  await flush();
  assert.equal(f.page.data.introImage, introImages.at(-1));
  assert.equal(f.page.data.introContinue, true);
  assert.equal(f.page.mode, undefined);
  assert.deepEqual(f.spoken, []);

  keyGesture(f.page, 'Backspace');
  await flush();
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.data.introContinue, false);
  assert.equal(f.page.data.secondaryAction, 'challenge');
  assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.deepEqual(f.exits, []);
  assert.deepEqual(f.spoken, [weeklyWelcome]);

  const beforeSelection = f.calls.length;
  const selectedAt = f.now();
  f.page.pressSecondary();
  assert.equal(f.page.data.networkTitle, '');
  await flush();
  assert.equal(f.page.mode, 'sprint');
  assert.equal(f.page.phase, 'cue');
  assert.equal(f.page.game.id, 'moon');
  assert.equal(f.requests(scoreRunRoute).length, 1);
  assert.equal(f.page.scores.active()?.runId, 'startup-test-run');
  assert.equal(f.page.scores.active()?.startedAt, selectedAt, 'run time starts at selection');
  assert.equal(f.calls.length, beforeSelection);
  assert.deepEqual(f.spoken, [weeklyWelcome]);

  f.page.onHide();
  f.advance(introFrameMs);
  f.page.onShow();
  await flush();
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.game.id, 'moon');
  assert.equal(f.requests(scoreRunRoute).length, 1);
  assert.deepEqual(f.spoken, [weeklyWelcome]);
});

test('the continue prompt waits for the ranked grant, then scoring opens immediately on selection', async t => {
  const run = deferred();
  const f = await fixture(t, { intro: true, scoreRun: () => run.promise });
  await flush();
  assert.equal(f.requests(scoreRunRoute).length, 1);
  assert.equal(f.page.scores.active(), null);
  keyGesture(f.page, 'Enter');
  assert.ok(f.page.data.networkTitle);
  assert.equal(f.page.data.introImage, introImages[0]);
  assert.equal(f.page.data.introContinue, false);
  assert.equal(f.page.mode, undefined);
  await f.pressBlocked();

  run.resolve({ runId: 'prepared-run' });
  await flush();
  assert.equal(f.page.data.introContinue, true);
  f.advance(901);
  keyGesture(f.page, 'Enter');
  await flush();
  assert.equal(f.page.data.secondaryAction, 'challenge');
  const beforeSelection = f.calls.length;
  f.page.pressSecondary();
  assert.equal(f.page.data.networkTitle, '');
  await flush();
  assert.equal(f.page.phase, 'cue');
  assert.equal(f.page.scores.active()?.runId, 'prepared-run');
  assert.equal(f.calls.length, beforeSelection);
});

test('a delayed last intro tick presents the final image and still offers local play after a connection failure', async t => {
  const f = await fixture(t, { intro: true, me: () => { throw new Error('connection lost'); } });
  await flush();
  assert.equal(f.page.data.introImage, introImages[0]);
  f.advance(introFrameMs * introImages.length);
  await flush();
  assert.equal(f.page.data.introImage, introImages.at(-1));
  assert.equal(f.page.data.introContinue, true);
  assert.equal(f.page.mode, undefined);
  keyGesture(f.page, 'Enter');
  assertOffline(f.page);
  assert.equal(f.page.mode, undefined);

  f.page.pressAction();
  assert.equal(f.page.data.networkTitle, '');
  await flush();
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.mode, 'campaign');
  assert.equal(f.page.phase, 'story');
  assert.equal(f.page.campaignStage.game.id, 'moon');
  assert.equal(f.page.lives, 4); assert.equal(f.page.scoring.points, 0);
  assert.equal(f.page.data.showChoices, false);
  assert.equal(f.page.scores.active(), null);
  assert.deepEqual(f.spoken, []);
});

test('the last intro image keeps the continue gate closed until a pending startup reaches a decision', async t => {
  const ranking = deferred();
  const f = await fixture(t, { intro: true, ignoreAbort: true, rank: () => ranking.promise });
  await flush();
  assert.equal(f.page.data.introContinue, false);

  f.advance(introFrameMs * introImages.length);
  assert.equal(f.page.data.introImage, introImages.at(-1));
  assert.equal(f.page.data.introContinue, false);
  assert.match(f.page.data.networkStatus, /同步游戏资料/);
  keyGesture(f.page, 'KeyQ');
  assert.equal(f.page.data.introImage, introImages.at(-1));
  assert.equal(f.page.data.showChoices, false);

  await flush();
  assert.equal(f.page.data.introContinue, true, 'the timeout decision releases the gate');
  assert.equal(f.page.data.introImage, introImages.at(-1));
  f.page.skipStartupIntro();
  assertOffline(f.page);
  ranking.resolve(board());
  await flush();
  assertOffline(f.page);
  assert.deepEqual(f.spoken, []);
});

test('a failed required ranked grant falls back entirely to offline mode', async t => {
  const f = await fixture(t, { scoreRun: () => { throw new Error('run preparation unavailable'); } });
  await f.finishStartup();
  assertOffline(f.page);
  assert.equal(f.requests(scoreRunRoute).length, 1);
  const beforeSelection = f.calls.length;
  f.page.pressAction();
  assert.equal(f.page.data.networkTitle, '');
  await flush();
  assert.equal(f.page.mode, 'campaign');
  assert.equal(f.page.phase, 'story');
  assert.equal(f.page.scores.active(), null);
  assert.equal(f.calls.length, beforeSelection);
});

test('a hanging required ranked grant opens the offline gate and a late reply cannot rank a local game', async t => {
  const run = deferred(), ranking = deferred();
  const saved = { ...campaign(encodeCampaignProgress({ ...progress(6), lives: 4 })),
    mutationId: `${campaignMutationPrefix}0000000000000001` };
  const f = await fixture(t, { intro: true, ignoreAbort: true,
    scoreRun: () => run.promise, savedCampaign: () => saved, rank: () => ranking.promise });
  await flush();
  const request = f.requests(scoreRunRoute)[0];
  assert.ok(request);
  assert.equal(request.signal.aborted, false);
  assert.equal(f.requests(campaignRoute).length, 0);
  assert.equal(f.requests('/api/v1/leaderboard').length, 1);

  ranking.resolve(board());
  await flush();
  assert.equal(f.page.data.introContinue, false, 'rank cannot open the gate while the grant is missing');
  f.advance(6501);
  await flush();
  assert.equal(request.signal.aborted, true, 'the required run request is canceled by the startup timeout');
  assert.equal(f.page.data.introImage, introImages[2]);
  assert.equal(f.page.data.introContinue, true, 'offline readiness enables continue before the final image');
  assert.deepEqual(f.spoken, []);
  f.advance(introFrameMs * introImages.length - 6501);
  assert.equal(f.page.data.introImage, introImages.at(-1));
  assert.equal(f.page.data.introContinue, true);

  keyGesture(f.page, 'Enter');
  await flush();
  assertOffline(f.page);
  assert.deepEqual(f.spoken, []);

  run.resolve({ runId: 'late-run' });
  await flush();
  const beforeSelection = f.calls.length;
  f.page.pressAction();
  assert.equal(f.page.data.networkTitle, '');
  await flush();
  assert.equal(f.page.mode, 'campaign');
  assert.equal(f.page.phase, 'story');
  assert.equal(f.page.scores.active(), null, 'the late grant must not rank the local run');
  assert.equal(f.calls.length, beforeSelection);
});

test('hiding during the intro pauses the current image and preserves its remaining time', async t => {
  const f = await fixture(t, { intro: true, credential: false });
  f.advance(introFrameMs);
  f.advance(introFrameMs / 2);
  assert.equal(f.page.data.introImage, introImages[1]);
  f.page.onHide();
  f.advance(introFrameMs * introImages.length);
  f.page.onShow();
  assert.equal(f.page.data.introImage, introImages[1]);
  f.advance(introFrameMs / 2 - 1);
  assert.equal(f.page.data.introImage, introImages[1]);
  f.advance(1);
  assert.equal(f.page.data.introImage, introImages[2]);
  assert.deepEqual(f.spoken, []);
});

function assertOffline(page) {
  assert.equal(page.data.networkTitle || '', '');
  assert.equal(page.phase, 'ready');
  assert.equal(page.data.action, '战役模式');
  assert.equal(page.data.secondaryLabel, '挑战模式');
  assert.equal(page.data.secondaryAction, 'bind-disabled');
  assert.equal(page.data.secondaryDisabled, true);
  assert.equal(page.data.accountAvailable, false);
  assert.match(page.data.prompt, /离线模式/);
  assert.equal(page.data.playerNickname, '');
  assert.equal(page.data.playerWeeklyRank, '');
  assert.equal(page.campaignOwner, null);
}

test('startup without a saved credential offers the normal local/bind choices without private requests', async t => {
  const f = await fixture(t, { credential: false }); await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', '');
  assert.equal(f.page.data.action, '战役模式'); assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.equal(f.page.data.showChoices, true); assert.equal(f.page.data.playerNickname, '');
  assert.equal(f.page.data.secondaryDisabled, false);
  assert.deepEqual(f.calls.map(({ pathname, method, period, authenticated }) => ({ pathname, method, period, authenticated })),
    [{ pathname: '/api/v1/leaderboard', method: 'GET', period: 'week', authenticated: false }]);
  f.page.pressSecondary();
  assert.deepEqual(f.navigations, ['/pages/account/index?entry=bind']);
  assert.equal(f.page.scores.active(), null);
});

test('an unsigned existing binding can open the upgrade confirmation even after ranked writes require a signature', async t => {
  const f = await fixture(t, { scoreRun: () => ({ httpStatus: 403,
    body: { error: { code: 'DEVICE_SIGNATURE_REQUIRED', message: '请升级绑定' } } }) });
  await f.finishStartup();
  assert.equal(f.page.offline, false);
  assert.equal(f.page.data.action, '战役模式');
  assert.equal(f.page.data.secondaryAction, 'upgrade');
  assert.equal(f.page.data.accountAvailable, true);
  f.page.pressSecondary();
  assert.deepEqual(f.navigations, ['/pages/account/index?entry=upgrade']);
});

test('an unbound device waits for its public network probe before showing the continue prompt', async t => {
  const publicRank = deferred();
  const f = await fixture(t, { credential: false, intro: true, rank: () => publicRank.promise });
  await flush();
  assert.equal(f.page.data.introImage, introImages[0]);
  assert.equal(f.page.data.introContinue, false);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].pathname, '/api/v1/leaderboard');
  assert.equal(f.calls[0].authenticated, false);
  keyGesture(f.page, 'KeyQ');
  assert.equal(f.page.data.introImage, introImages[0]);

  publicRank.resolve({ ...board(), me: null });
  await flush();
  assert.equal(f.page.data.introContinue, true);
  assert.equal(f.page.data.introImage, introImages[0]);
  keyGesture(f.page, 'KeyQ');
  assert.equal(f.page.data.introImage, '');
  assert.equal(f.page.data.secondaryAction, 'bind');
  assert.equal(f.page.data.secondaryDisabled, false);
  assert.deepEqual(f.spoken, []);
});

test('startup without a saved credential disables binding when its public weekly check fails', async t => {
  const f = await fixture(t, { credential: false, rank: () => { throw new Error('public service unavailable'); } });
  await f.finishStartup();
  assertOffline(f.page);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].pathname, '/api/v1/leaderboard');
  assert.equal(f.calls[0].authenticated, false);
  f.page.pressSecondary();
  keyGesture(f.page, 'ArrowUp');
  await flush();
  assert.deepEqual(f.navigations, []);
  assert.equal(f.calls.length, 1);
  f.page.pressAction();
  await flush();
  assert.equal(f.page.mode, 'campaign');
  assert.equal(f.page.scores.active(), null);
});

test('startup waits for verified identity, rank and ranked grant without reading campaign progress', async t => {
  const identity = deferred(), ranking = deferred(), grant = deferred();
  const f = await fixture(t, { me: () => identity.promise,
    savedCampaign: () => { assert.fail('startup does not read historical campaign progress'); },
    rank: () => ranking.promise, scoreRun: () => grant.promise });
  await flush();
  assert.ok(f.page.data.networkTitle); assert.equal(f.page.data.playerNickname, '');
  assert.equal(f.requests('/api/v1/me').length, 1);
  assert.equal(f.requests(campaignRoute).length, 0); assert.equal(f.requests('/api/v1/leaderboard').length, 0);
  assert.equal(f.requests(scoreRunRoute).length, 0); await f.pressBlocked();
  identity.resolve({ user: account('最新昵称'), deviceBound: true, bound: true, rokidBound: false }); await flush();
  assert.equal(f.requests(campaignRoute).length, 0);
  assert.equal(f.requests('/api/v1/leaderboard').length, 1); assert.equal(f.requests(scoreRunRoute).length, 1);
  assert.ok(f.page.data.networkTitle); assert.equal(f.page.data.playerNickname, ''); await f.pressBlocked();
  ranking.resolve(board()); await flush();
  assert.ok(f.page.data.networkTitle, 'rank alone cannot release the menu without its ranked grant'); await f.pressBlocked();
  grant.resolve({ runId: 'startup-test-run' }); await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', ''); assert.equal(f.page.data.playerNickname, '最新昵称');
  assert.equal(f.page.data.secondaryAction, 'challenge'); assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.equal(f.page.data.showChoices, true); assert.equal(f.page.scores.active(), null);
  assert.equal(f.requests('/api/v1/leaderboard').length, 1);
});

test('choosing campaign always opens stage one without reading the historical startup save', async t => {
  const saved = { ...campaign(encodeCampaignProgress({ ...progress(10), lives: 4 })),
    revision: 2, mutationId: `${campaignMutationPrefix}0000000000000002` };
  const f = await fixture(t, { savedCampaign: () => saved });
  await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', '');
  assert.equal(f.requests(campaignRoute).length, 0);
  const beforeSelection = f.calls.length;
  f.page.pressAction();
  assert.equal(f.page.data.networkTitle, '');
  await flush();
  assert.deepEqual(f.calls.slice(beforeSelection).map(call => call.pathname), [campaignRoute + '-record'],
    'starting a fresh campaign queues only its independent historical record');
  assert.equal(f.page.mode, 'campaign');
  assert.equal(f.page.checkpoint.offset, 0, 'each entry begins at the first stage');
  assert.equal(f.page.scoring.points, 0);
  assert.equal(f.page.lives, 4); assert.equal(f.page.scores.active(), null);
});

test('valid empty campaign and no public weekly rank still complete startup without creating a save', async t => {
  const f = await fixture(t, { savedCampaign: () => campaign(null), rank: () => ({ ...board(), me: null }) });
  await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', ''); assert.equal(f.page.data.playerNickname, '最新昵称');
  assert.equal(f.page.data.secondaryAction, 'challenge'); assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.equal(f.requests(campaignRoute).filter(call => call.method === 'PUT').length, 0,
    'startup does not create a campaign cloud save');
  assert.equal(f.page.scores.active(), null);
});

test('a revoked credential returns to binding instead of retrying a cleared bearer or loading private data', async t => {
  const f = await fixture(t, { me: () => ({ httpStatus: 401,
    body: { error: { code: 'LOGIN_REQUIRED', message: 'expired test credential' } } }) });
  await f.finishStartup();
  assert.equal(f.page.data.networkTitle || '', ''); assert.equal(f.page.data.playerNickname, '');
  assert.equal(f.page.data.action, '战役模式'); assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.equal(f.client.storedSession(), null);
  assert.equal(f.requests(campaignRoute).length, 0);
  const publicReads = f.requests('/api/v1/leaderboard');
  assert.equal(publicReads.length, 1);
  assert.equal(publicReads[0].authenticated, false);
  assert.equal(f.requests(scoreRunRoute).length, 0);
  f.page.pressAction(); await flush();
  assert.equal(f.page.mode, 'campaign'); assert.equal(f.page.scores.active(), null);
});

test('startup API and protocol failures require explicit local play without creating a ranked run', async t => {
  const cases = [
    ['identity offline', { me: () => { throw new Error('test network unavailable'); } }],
    ['rank offline after successful identity', { rank: () => { throw new Error('test rank unavailable'); } }],
    ['invalid weekly result', { rank: () => ({ period: 'all', items: [], me: null }) }],
  ];
  for (const [label, options] of cases) await t.test(label, async child => {
    const f = await fixture(child, options); await f.finishStartup(); assertOffline(f.page);
    assert.equal(f.page.scores.active(), null); assert.equal(f.page.mode, undefined, 'failure must not auto-start a game');
    f.page.pressAction(); await flush();
    assert.equal(f.page.mode, 'campaign'); assert.equal(f.page.scores.active(), null, 'manual offline play must ignore any partially confirmed account');
  });
});

test('historical campaign 404, bad data and hanging requests cannot delay or fail startup', async t => {
  const cases = [
    ['missing endpoint', () => ({ httpStatus: 404, body: { error: { code: 'NOT_FOUND', message: 'missing old route' } } })],
    ['invalid snapshot', () => ({ revision: 1, state: { broken: true }, mutationId: 'broken' })],
    ['hanging old endpoint', () => new Promise(() => {})],
  ];
  for (const [label, savedCampaign] of cases) await t.test(label, async child => {
    const f = await fixture(child, { savedCampaign }); await f.finishStartup();
    assert.equal(f.page.data.networkTitle, ''); assert.equal(f.page.offline, false);
    assert.equal(f.page.data.secondaryLabel, '挑战模式'); assert.equal(f.requests(campaignRoute).length, 0);
    f.page.pressAction(); await flush();
    assert.equal(f.page.mode, 'campaign'); assert.equal(f.page.checkpoint.offset, 0);
    assert.equal(f.page.lives, 4); assert.equal(f.page.scoring.points, 0);
    f.page.onHide(); f.advance(1000); f.page.onShow(); await flush();
    assert.equal(f.requests(campaignRoute).length, 0);
  });
});

test('the collection list starts independently and never delays startup when unavailable or hanging', async t => {
  for (const kind of ['404', 'hanging']) await t.test(kind, async child => {
    const wait = deferred();
    const f = await fixture(child, { minigames: () => kind === '404'
      ? { httpStatus: 404, body: { error: { code: 'NOT_FOUND', message: 'collection not deployed' } } } : wait.promise });
    await f.finishStartup();
    assert.equal(f.page.data.networkTitle, ''); assert.equal(f.page.offline, false);
    assert.equal(f.page.data.secondaryLabel, '挑战模式'); assert.equal(f.requests(minigameRoute).length, 1);
    assert.equal(f.requests(campaignRoute).length, 0);
    f.page.pressAction(); await flush(); assert.equal(f.page.mode, 'campaign'); assert.equal(f.page.checkpoint.offset, 0);
    wait.resolve({ items: [] });
  });
});

test('startup timeout aborts pending requests and exposes the explicit offline menu', async t => {
  const hanging = deferred();
  const f = await fixture(t, { me: () => hanging.promise }); await flush();
  assert.ok(f.page.data.networkTitle);
  f.advance(6501); await flush();
  assertOffline(f.page); assert.equal(f.requests('/api/v1/me')[0].signal.aborted, true);
  assert.equal(f.page.scores.active(), null);
  hanging.resolve({ user: account('迟到昵称'), deviceBound: true, bound: true }); await flush();
  assertOffline(f.page);
});

test('showing the offline page again restores the verified account after a successful recheck', async t => {
  let fetches = 0;
  const f = await fixture(t, { rank: () => {
    if (++fetches === 1) throw new Error('test connection lost');
    return board();
  } });
  await f.finishStartup();
  assertOffline(f.page);
  assert.ok(f.client.storedSession(), 'a temporary outage preserves the binding for the retry');
  f.page.pressSecondary();
  await flush();
  assert.equal(fetches, 1, 'the disabled binding option does not retry startup');
  assert.deepEqual(f.navigations, []);
  f.page.onHide();
  f.page.onShow();
  assert.ok(f.page.data.networkTitle);
  await f.finishStartup();
  assert.equal(f.page.data.playerNickname, '最新昵称');
  assert.equal(f.page.data.playerWeeklyRank, '本周第3名');
  assert.equal(f.page.data.secondaryLabel, '挑战模式');
  assert.equal(f.page.data.secondaryDisabled, false);
  assert.equal(f.page.scores.active(), null);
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
  assert.equal(f.page.data.playerNickname, '最新昵称'); assert.equal(f.page.scores.active(), null);
});
