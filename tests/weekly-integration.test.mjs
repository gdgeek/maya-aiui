import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

function boundUser(id = '1') {
  return { user: { id, nickname: `玩家${id}`, phoneVerified: true }, accessToken: `token-${id}`,
    deviceBound: true, agentDeviceId: 'cid_fixture-device' };
}

function weekWindow() {
  const time = Date.now();
  return { start: new Date(time - 86400000).toISOString(), end: new Date(time + 6 * 86400000).toISOString() };
}

function weeklyBoard(rank = 5) {
  return { period: 'week', window: weekWindow(), me: { rank } };
}

function improvedResult(overrides = {}) {
  return { rank: 3, weekly: { period: 'week', ...weekWindow(), rank: 3, beatenUsers: 7,
    score: 14, previousBestScore: 10, improved: true, ...overrides } };
}

async function loadGame({ initialSession = boundUser(), configured = true, leaderboard, identity, confirmDeviceSession, initiallyLocked = false } = {}) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const state = { current: initiallyLocked ? null : initialSession, saved: initialSession };
  const boardRequests = [], uploads = [], spoken = [], events = [];
  let preparedOwner = null, activeOwner = null;
  let pendingUpload = null;
  let announcerDestroyed = false;
  const client = {
    configured: () => configured, session: () => state.current, storedSession: () => state.saved,
    pending: () => pendingUpload,
    lockLinkedSession() {},
    acceptSession(value) { state.current = value; state.saved = value; },
    clearSession() { state.current = null; state.saved = null; },
    async confirmDeviceSession(id, signal) {
      const saved = state.saved;
      const result = confirmDeviceSession ? await confirmDeviceSession(id, signal) : saved;
      if (!signal?.aborted && state.saved === saved && result) state.current = result;
      return state.current;
    },
    leaderboard(period, signal) {
      const request = { period, signal, owner: state.current?.user?.id ?? null };
      boardRequests.push(request);
      return leaderboard ? leaderboard(request) : Promise.resolve(weeklyBoard());
    },
  };
  const scores = {
    reset() { preparedOwner = null; activeOwner = null; },
    active: () => activeOwner && activeOwner === state.current?.accessToken ? { runId: 'current-run' } : null,
    async preload(signal) {
      if (signal?.aborted || pendingUpload || !state.current?.deviceBound) return false;
      preparedOwner = state.current.accessToken;
      return true;
    },
    beginPrepared() {
      if (!preparedOwner || preparedOwner !== state.current?.accessToken) return false;
      activeOwner = preparedOwner;
      preparedOwner = null;
      return true;
    },
    finish(scoring) {
      activeOwner = null;
      const upload = { scoring, ...deferred() };
      pendingUpload = upload;
      uploads.push(upload);
      return upload.promise.finally(() => {
        if (pendingUpload === upload) pendingUpload = null;
      });
    },
  };
  const announcer = {
    say(text) { if (announcerDestroyed) return Promise.resolve(false); spoken.push(text); return Promise.resolve(true); },
    cancel() { events.push('speech:cancel'); },
    destroy() { announcerDestroyed = true; events.push('speech:destroy'); },
  };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking']
    .map(name => [name, (...args) => events.push([`music:${name}`, ...args])]));
  const names = [], values = [];
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const helpers = { gameClient: client, createScoreSession: () => scores,
        createMusicPlayer: () => music, createAnnouncer: () => announcer,
        getAgentDeviceId: identity || (() => 'cid_fixture-device') };
      names.push(name);
      values.push(helpers[name] ?? module[name]);
    }
  }
  const source = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const definition = new Function(...names, 'wx', source)(...values, { createCanvasContext: () => ({}) });
  const page = { ...definition, data: { ...definition.data }, setData(value) { Object.assign(this.data, value); },
    paint() {}, queueFrame() {}, prepareRound() { this.phase = 'cue'; } };
  page.onLoad({});
  page.visible = true;
  page.context = {};
  await scores.preload();
  return { page, state, boardRequests, uploads, spoken, events };
}

function completeOpening(page, time = 1000) {
  page.scoring = { points: 14, attempted: 12, cleared: 12, bossCleared: 1, maxCombo: 12, combo: 12, perfects: 0 };
  page.sprintSplits = Array.from({ length: 12 }, (_, index) => index === 11 ? 14 : index + 1);
  page.lives = 2;
  page.isBoss = true;
  page.hit = true;
  page.game = page.chapter.boss;
  page.endBlock(time);
}

test('binding recovery welcomes with the current week rank once per owner and once on each fresh launch', async () => {
  const restored = boundUser();
  const check = deferred();
  const game = await loadGame({ initialSession: restored, initiallyLocked: true,
    identity: () => restored.agentDeviceId,
    confirmDeviceSession: () => check.promise });
  const { page, spoken, boardRequests } = game;
  const recovery = page.restoreDeviceSession();
  page.showHome(0);
  assert.equal(boardRequests.length, 0, 'a pending bearer check does not query the public rank');
  check.resolve(restored);
  await recovery;
  await flush();
  assert.equal(boardRequests.length, 2);
  assert.equal(boardRequests[0].period, 'week');
  assert.deepEqual(spoken, ['欢迎回来，你目前在本周排行榜第5名。']);
  assert.equal(page.data.right, '本周第5名');
  page.showHome(100);
  page.onShow();
  page.onHide();
  page.onShow();
  await flush();
  assert.equal(boardRequests.length, 2);
  assert.equal(spoken.length, 1);
  page.onUnload();
  const relaunched = await loadGame({ initialSession: restored });
  relaunched.page.onShow();
  await flush();
  assert.equal(relaunched.boardRequests.length, 2);
  assert.equal(relaunched.spoken.length, 1);
  relaunched.page.onUnload();
});

test('unbound startup checks connectivity through the public week board without speaking a welcome', async () => {
  for (const initialSession of [null, { ...boundUser(), deviceBound: false }]) {
    const publicBoard = deferred();
    const { page, boardRequests, spoken } = await loadGame({ initialSession, leaderboard: () => publicBoard.promise });
    page.startupIntro.finished = true;
    const startup = page.onReady();
    await flush();
    assert.equal(boardRequests.length, 1);
    assert.equal(boardRequests[0].period, 'week');
    assert.equal(boardRequests[0].owner, null);
    publicBoard.resolve({ ...weeklyBoard(), me: null });
    await startup;
    assert.equal(page.data.action, '战役模式');
    assert.equal(page.data.secondaryAction, 'bind');
    assert.equal(page.data.secondaryDisabled, false);
    assert.deepEqual(spoken, []);
    page.onUnload();
  }
});

test('welcome ignores nonweekly, expired, or malformed rank responses', async () => {
  const old = { start: new Date(Date.now() - 8 * 86400000).toISOString(), end: new Date(Date.now() - 86400000).toISOString() };
  for (const board of [{ ...weeklyBoard(), period: 'all' }, { ...weeklyBoard(), window: old }, weeklyBoard('5')]) {
    const { page, spoken } = await loadGame({ leaderboard: () => Promise.resolve(board) });
    page.showHome(0);
    await flush();
    assert.deepEqual(spoken, []);
    assert.notEqual(page.data.right, '本周第5名');
    page.onUnload();
  }
});

test('starting a game cancels the welcome request and a late response cannot interrupt gameplay', async () => {
  const board = deferred();
  const { page, boardRequests, spoken, events } = await loadGame({ leaderboard: () => board.promise });
  page.showHome(0);
  assert.equal(boardRequests.length, 1);
  await page.startSprint(10);
  assert.equal(boardRequests[0].signal.aborted, true);
  assert.ok(events.includes('speech:cancel'));
  board.resolve(weeklyBoard(2));
  await flush();
  assert.equal(page.phase, 'cue');
  assert.deepEqual(spoken, []);
  assert.notEqual(page.data.right, '本周第2名');
  page.onUnload();
});

test('hide aborts a welcome and responses from a replaced owner cannot speak or overwrite the new rank', async () => {
  const pending = [];
  const { page, state, boardRequests, spoken, events } = await loadGame({ leaderboard: () => {
    const request = deferred(); pending.push(request); return request.promise;
  } });
  page.showHome(0);
  page.onHide();
  assert.equal(boardRequests[0].signal.aborted, true);
  assert.ok(events.includes('speech:cancel'));
  pending[0].resolve(weeklyBoard(1));
  await flush();
  assert.deepEqual(spoken, []);
  page.onShow();
  assert.equal(boardRequests.length, 2);
  state.current = boundUser('2');
  state.saved = state.current;
  page.onShow();
  assert.equal(boardRequests[1].signal.aborted, true);
  assert.equal(boardRequests.length, 3);
  pending[1].resolve(weeklyBoard(2));
  pending[2].resolve(weeklyBoard(9));
  await flush();
  assert.deepEqual(spoken, ['欢迎回来，你目前在本周排行榜第9名。']);
  assert.equal(page.data.right, '本周第9名');
  page.onUnload();
  assert.ok(events.includes('speech:destroy'));
});

test('a live run uploads only after the entire game ends and announces its improvement once', async () => {
  const { page, uploads, spoken } = await loadGame({ configured: false });
  await page.startSprint(0);
  completeOpening(page);
  assert.equal(page.phase, 'celebrate');
  assert.equal(uploads.length, 0, 'clearing the opening block must not settle a live run');
  assert.deepEqual(spoken, []);
  page.update(2550);
  assert.equal(page.sprintBlockIndex, 1);
  assert.deepEqual(spoken, []);
  page.scoring = { points: 31, attempted: 30, cleared: 27, bossCleared: 2, maxCombo: 18, combo: 0, perfects: 15 };
  page.sprintSplits = Array.from({ length: 30 }, (_, index) => {
    const cleared = Math.min(index + 1, 27);
    return cleared + 2 * Math.floor(cleared / 12);
  });
  page.showSprintResult(4000, 'defeat');
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].scoring.points, 31);
  assert.equal(uploads[0].scoring.attempted, 30);
  assert.deepEqual(spoken, [], 'the result must come from the server before speaking');
  const result = { ...improvedResult({ score: 31 }), runId: 'current-run', cartridgeSaved: true };
  const title = page.data.title, action = page.data.action;
  let painted;
  page.paint = () => { painted = { right: page.data.right, prompt: page.data.prompt }; };
  uploads[0].resolve(result);
  await flush();
  assert.equal(page.weeklyOutcome, result);
  assert.deepEqual(spoken, ['恭喜！本周成绩提高了，你已经赢过了7位玩家。']);
  assert.equal(page.data.prompt, '周最佳↑ · 胜过7人');
  assert.deepEqual(painted, { right: '小程序看周卡带 · 总榜3', prompt: page.data.prompt });
  assert.equal(page.data.title, title);
  assert.equal(page.data.action, action);
  page.announceWeeklyResult();
  page.onShow();
  page.onHide();
  page.onShow();
  assert.equal(spoken.length, 1);
  page.onUnload();
});

test('unchanged or lower weekly scores do not announce a congratulation', async () => {
  for (const weekly of [{ improved: false }, { previousBestScore: 14 }, { previousBestScore: 20 }]) {
    const { page, uploads, spoken } = await loadGame({ configured: false });
    await page.startSprint(0);
    completeOpening(page);
    assert.equal(uploads.length, 0);
    page.showSprintResult(4000, 'defeat');
    uploads[0].resolve(improvedResult(weekly));
    await flush();
    page.announceWeeklyResult();
    assert.deepEqual(spoken, []);
    page.onUnload();
  }
});

test('a result received while hidden is retained and announced when the result page becomes visible', async () => {
  const { page, uploads, spoken } = await loadGame({ configured: false });
  await page.startSprint(0);
  completeOpening(page);
  page.showSprintResult(4000, 'defeat');
  page.onHide();
  uploads[0].resolve(improvedResult());
  await flush();
  assert.deepEqual(spoken, []);
  assert.ok(page.weeklyOutcome);
  page.onShow();
  assert.equal(spoken.length, 1);
  page.onShow();
  assert.equal(spoken.length, 1);
  page.onUnload();
});

test('immediate replay plays locally and ignores an old upload response even after the replay ends', async t => {
  const receipt = challengeReceipt();
  t.mock.method(Date, 'now', () => Date.parse(receipt.weekly.start));
  const initialSession = boundUser();
  initialSession.user.phoneVerified = true;
  const { page, uploads, spoken } = await loadGame({ configured: false, initialSession });
  await page.startSprint(0);
  completeOpening(page);
  page.showSprintResult(4000, 'defeat');
  await page.startSprint(5000);
  assert.equal(page.phase, 'cue');
  assert.equal(page.cloudMessage, '本局仅保存本地');
  completeOpening(page, 6000);
  page.showSprintResult(8000, 'defeat');
  assert.equal(uploads.length, 1, 'replaying before settlement must not upload the local replay');
  uploads[0].resolve(receipt);
  await flush();
  assert.equal(page.phase, 'sprintResult');
  assert.doesNotMatch(page.data.right, /周卡带|连击还差/);
  assert.equal(page.weeklyOutcome, null);
  assert.deepEqual(spoken, []);
  await page.startSprint(9000);
  assert.equal(page.cloudMessage, '本局计入排行榜', 'the result screen prepares a new grant after settlement');
  completeOpening(page, 10000);
  page.showSprintResult(12000, 'defeat');
  assert.equal(uploads.length, 2);
  uploads[1].resolve(improvedResult({ beatenUsers: 3 }));
  await flush();
  assert.deepEqual(spoken, ['恭喜！本周成绩提高了，你已经赢过了3位玩家。']);
  page.onUnload();
});

test('an uploaded result from a previous owner cannot congratulate the replacement account', async t => {
  const receipt = challengeReceipt();
  t.mock.method(Date, 'now', () => Date.parse(receipt.weekly.start));
  const { page, state, uploads, spoken } = await loadGame({ configured: false });
  await page.startSprint(0);
  completeOpening(page);
  page.showSprintResult(4000, 'defeat');
  state.current = boundUser('2');
  state.saved = state.current;
  page.onShow();
  uploads[0].resolve(receipt);
  await flush();
  assert.doesNotMatch(page.data.right, /周卡带|连击还差/);
  assert.equal(page.phase, 'ready');
  assert.equal(page.weeklyOutcome, null);
  assert.deepEqual(spoken, []);
  page.onUnload();
});

test('archive hint needs a matching confirmed run, works without rank and adds no speech', async () => {
  for (const [response, expected] of [
    [{ cartridgeSaved: true, rank: null }, '小程序看周卡带'],
    [{ rank: 5 }, '本局上榜 #5'],
    [{ cartridgeSaved: false }, '本局已记录'],
    [{ cartridgeSaved: 'true' }, '本局已记录'],
    [{ cartridgeSaved: true, runId: 'different' }, '本局已记录'],
    [null, '待上传 · 上滑重试'],
  ]) {
    const { page, uploads, spoken } = await loadGame({ configured: false });
    await page.startSprint(0);
    completeOpening(page);
    page.showSprintResult(4000, 'defeat');
    const prompt = page.data.prompt;
    assert.doesNotMatch(page.data.right, /周卡带/);
    if (response) uploads[0].resolve({ runId: 'current-run', ...response });
    else uploads[0].reject(new Error('offline'));
    await flush();
    assert.equal(page.data.right, expected);
    assert.equal(page.data.prompt, prompt);
    assert.deepEqual(spoken, []);
    page.onUnload();
  }
});

function challengeReceipt() {
  const start = '2026-12-06T16:00:00.000Z', end = '2026-12-13T16:00:00.000Z';
  return { ...improvedResult({ start, end }), runId: 'current-run', cartridgeSaved: true,
    challenge: { kind: 'combo', goal: 15, value: 12, weekStartsAt: start } };
}

test('the current challenge and rank repaint together, preserve weekly speech and expire on a static result', async t => {
  const receipt = challengeReceipt();
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse(receipt.weekly.end) - 1000 });
  const { page, uploads, spoken } = await loadGame({ configured: false });
  t.after(() => page.onUnload());
  await page.startSprint(0);
  completeOpening(page);
  page.showSprintResult(4000, 'defeat');
  const action = page.data.action;
  let painted;
  page.paint = () => { painted = page.data.right; };
  uploads[0].resolve(receipt);
  await flush();
  assert.equal(painted, '连击还差3 · 总榜3');
  assert.equal(page.data.prompt, '周最佳↑ · 胜过7人');
  assert.equal(page.data.action, action);
  assert.equal(spoken.length, 1);
  t.mock.timers.tick(1000);
  assert.equal(painted, '小程序看周卡带 · 总榜3');
  assert.equal(spoken.length, 1);
});

test('hidden challenge receipts recheck the current week on resume and do not need a public rank', async t => {
  const receipt = challengeReceipt();
  receipt.rank = null;
  receipt.weekly.improved = false;
  receipt.challenge = { ...receipt.challenge, kind: 'boss', goal: 2, value: 2 };
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse(receipt.weekly.end) - 1000 });
  const { page, uploads, spoken } = await loadGame({ configured: false });
  t.after(() => page.onUnload());
  await page.startSprint(0);
  completeOpening(page);
  page.showSprintResult(4000, 'defeat');
  page.onHide();
  uploads[0].resolve(receipt);
  await flush();
  page.onShow();
  assert.equal(page.data.right, '首领已达标');
  page.onHide();
  t.mock.timers.tick(1000);
  page.onShow();
  assert.equal(page.data.right, '小程序看周卡带');
  assert.deepEqual(spoken, []);
});

test('a mismatched run cannot display the selected challenge even in the correct week', async t => {
  const receipt = challengeReceipt();
  t.mock.method(Date, 'now', () => Date.parse(receipt.weekly.start));
  const { page, uploads } = await loadGame({ configured: false });
  t.after(() => page.onUnload());
  await page.startSprint(0);
  completeOpening(page);
  page.showSprintResult(4000, 'defeat');
  uploads[0].resolve({ ...receipt, runId: 'other-run' });
  await flush();
  assert.equal(page.data.right, '本局上榜 #3');
});
