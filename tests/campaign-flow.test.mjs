import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { campaignStages } from '../pages/index/catalog.js';
import { encodeCampaignProgress, campaignMutationPrefix } from '../pages/index/campaign-state.js';
import { freshScore, scoreWin } from '../pages/index/score-run.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
const clone = value => structuredClone(value);
const origin = 'https://campaign-flow.example.test';
const cacheKey = 'maya-campaign-19-v1:' + origin + ':campaign-flow-user';
const session = () => ({ accessToken: 'campaign-flow-test-token', deviceBound: true,
  agentDeviceId: 'cid_campaign-flow-test', user: { id: 'campaign-flow-user', nickname: '战役测试', phoneVerified: true } });

function checkpoint({ offset = 0, lives = 4 } = {}) {
  let scoring = freshScore();
  for (let index = 0; index < offset; index++) scoring = scoreWin(scoring).state;
  return { seed: 20261209, offset, lives, score: scoring.points, scoring };
}

function cloud(initial = null, initialMutationId = initial ? campaignMutationPrefix + '0'.repeat(16) : null) {
  let state = clone(initial), revision = state ? 1 : 0;
  let mutationId = initialMutationId;
  const calls = [], accepted = [];
  let failPut = false, loseReply = false;
  const response = () => ({ gameId: 'leqi-manufacturing', revision, state: clone(state), mutationId,
    updatedAt: state ? '2026-12-09T00:00:00.000Z' : null });
  return {
    calls, accepted, response,
    failWrites(value) { failPut = value; },
    loseNextReply() { loseReply = true; },
    async request(path, { method = 'GET', body, token, signal } = {}) {
      assert.equal(path, '/games/leqi-manufacturing/campaign', 'campaign only calls its private progress endpoint');
      assert.equal(token, session().accessToken);
      assert.ok(!signal?.aborted);
      calls.push({ method, body: body && clone(body) });
      if (method === 'GET') return response();
      assert.equal(method, 'PUT');
      if (failPut) throw new Error('test network unavailable');
      if (body.mutationId === mutationId && JSON.stringify(body.state) === JSON.stringify(state)) return response();
      if (body.revision !== revision) throw Object.assign(new Error('test revision conflict'), { status: 409, code: 'CAMPAIGN_CONFLICT' });
      assert.match(body.mutationId, /^[0-9a-f]{32}$/);
      assert.ok(body.mutationId.startsWith(campaignMutationPrefix), 'new campaign writes identify the finite route');
      state = clone(body.state);
      revision++;
      mutationId = body.mutationId;
      accepted.push(clone(body));
      if (loseReply) { loseReply = false; throw new Error('test response lost after commit'); }
      return response();
    },
  };
}

async function loadGame({ server = cloud(), entries = new Map(), campaignRandomSource } = {}) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [];
  let time = 100;
  let current = session();
  const client = { origin, session: () => current, storedSession: () => current,
    configured: () => false, lockLinkedSession() {}, request: (...args) => server.request(...args) };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  const announcer = { cancel() {}, destroy() {}, say: async () => true };
  const scores = {
    reset() {},
    active() { assert.fail('campaign must not inspect ranked scoring'); },
    preload() { assert.fail('campaign itself must not prepare a ranked run'); },
    beginPrepared() { assert.fail('campaign must not activate a ranked run'); },
    finish() { assert.fail('campaign must not submit ranked scoring'); },
  };
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const overrides = { gameClient: client, createMusicPlayer: () => music, createAnnouncer: () => announcer,
        createScoreSession: () => scores, getAgentDeviceId: () => current?.agentDeviceId };
      if (name === 'randomRoundSeed' && campaignRandomSource) {
        overrides[name] = () => module[name](campaignRandomSource);
      }
      names.push(name);
      values.push(overrides[name] ?? module[name]);
    }
  }
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const definition = new Function(...names, 'localStorage', 'performance', 'requestAnimationFrame',
    'cancelAnimationFrame', code)(...values,
    { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) },
    { now: () => time }, () => 1, () => {});
  const page = { ...definition, data: { ...definition.data }, setData(value, callback) { Object.assign(this.data, value); callback?.(); }, queueFrame() {} };
  page.onLoad({});
  page.visible = true;
  page.context = new Proxy({}, { get: (target, key) => target[key] ?? (key === 'measureText'
    ? value => ({ width: String(value).length * 8 }) : () => {}) });
  function updateAt(nextTime) { time = nextTime; page.update(time); }
  function clearStories() {
    for (let guard = 0; page.phase === 'story' && guard < 10; guard++) updateAt(page.phaseAt + page.scene.ms);
    assert.notEqual(page.phase, 'story');
  }
  function playing() {
    clearStories();
    assert.equal(page.phase, 'cue');
    updateAt(page.phaseAt + page.cueDuration);
    assert.equal(page.phase, 'playing');
  }
  function endResult() {
    assert.equal(page.phase, 'result');
    updateAt(page.phaseAt + page.resultDuration);
  }
  async function start() {
    page.campaignPreload = await page.campaigns.preload();
    page.showHome(time);
    const reads = server.calls.filter(call => call.method === 'GET').length;
    const entered = page.startCampaign(time);
    assert.equal(page.data.networkTitle, '', 'selecting a prepared campaign never shows a loading overlay');
    await entered;
    assert.equal(page.mode, 'campaign');
    assert.equal(server.calls.filter(call => call.method === 'GET').length, reads, 'entry uses the snapshot prepared on home');
    clearStories();
    await flush();
  }
  async function completeRound(hit = true) {
    playing();
    time = page.phaseAt + page.duration * 0.5;
    page.finishRound(hit, time);
    assert.equal(page.phase, 'result');
    await flush();
  }
  function continueRound() {
    endResult();
    if (['checkpoint', 'defeat'].includes(page.phase)) page.playPress(time);
    clearStories();
  }
  async function completeStages(count) {
    for (let index = 0; index < count; index++) {
      assert.equal(page.isBoss, false, 'the finite campaign has no boss rounds');
      await completeRound();
      continueRound();
    }
  }
  return { page, server, entries, start, playing, endResult, updateAt,
    completeRound, continueRound, completeStages,
    now: () => time, setTime(value) { time = value; }, revokeIdentity() { current = null; } };
}

test('a new account starts the fixed route without writing until its first successful stage', async () => {
  const game = await loadGame();
  const { page, server } = game;
  await game.start();
  assert.equal(campaignStages.length, 19);
  assert.equal(page.game.id, campaignStages[0].game.id);
  assert.equal(page.checkpoint.offset, 0);
  assert.equal(page.isBoss, false);
  assert.equal(server.accepted.length, 0);
  assert.equal(server.calls.filter(call => call.method === 'PUT').length, 0);
  await game.completeRound();
  assert.equal(page.phase, 'result');
  assert.equal(page.checkpoint.offset, 1);
  assert.equal(page.scoring.points, 1);
  assert.equal(page.scoring.bossCleared, 0);
  assert.equal(server.accepted.length, 1);
  assert.deepEqual(server.response().state, encodeCampaignProgress(page.checkpoint));
  page.onUnload();
});

test('revocation while saving returns to the scan home and preserves the former owner pending progress', async () => {
  const server = cloud();
  const request = server.request;
  let revoked = false, game;
  server.request = async (path, options) => {
    if (revoked && options?.method === 'PUT') {
      game.revokeIdentity();
      throw Object.assign(new Error('test revoked device'), { status: 401, code: 'LOGIN_REQUIRED' });
    }
    return request(path, options);
  };
  game = await loadGame({ server });
  await game.start();
  revoked = true;
  await game.completeRound();
  assert.equal(game.page.phase, 'ready');
  assert.equal(game.page.data.showChoices, true);
  assert.equal(game.page.data.secondaryLabel, '扫码绑定微信');
  assert.equal(game.page.campaignOwner, null);
  assert.match(game.page.data.prompt, /绑定|验证/);
  const pending = JSON.parse(game.entries.get(cacheKey)).pending;
  assert.ok(pending);
  assert.equal(pending.revision, 0);
  assert.equal(server.response().state, null, 'revoked writes never update the cloud');
  game.page.onUnload();
});

test('all nineteen stages play in fixed order and the final result ends at to be continue', async () => {
  const game = await loadGame();
  const { page, server, entries } = game;
  await game.start();
  const seen = [];
  for (let offset = 0; offset < campaignStages.length; offset++) {
    assert.equal(page.game.id, campaignStages[offset].game.id);
    assert.equal(page.isBoss, false);
    assert.equal(page.checkpoint.offset, offset);
    seen.push(page.game.id);
    await game.completeRound();
    assert.equal(page.checkpoint.offset, offset + 1, 'success persists before its result ends');
    assert.equal(page.scoring.bossCleared, 0);
    assert.equal(server.accepted.length, offset + 1);
    game.continueRound();
  }
  assert.deepEqual(seen, campaignStages.map(stage => stage.game.id));
  assert.equal(page.phase, 'campaignClear');
  assert.equal(page.data.title, 'to be continue～');
  assert.equal(page.checkpoint.offset, 19);
  assert.equal(page.scoring.points, 19);
  const saved = clone(server.response());
  page.playPress(game.now());
  await flush();
  assert.equal(page.phase, 'ready');
  await game.start();
  assert.equal(page.phase, 'campaignClear');
  assert.equal(page.data.title, 'to be continue～');
  assert.equal(page.checkpoint.offset, 19);
  assert.deepEqual(server.response(), saved, 'reentry neither loops nor rewrites completed progress');
  page.onUnload();
  const reopened = await loadGame({ server, entries });
  await reopened.start();
  assert.equal(reopened.page.phase, 'campaignClear');
  assert.equal(reopened.page.data.title, 'to be continue～');
  assert.equal(server.accepted.length, 19);
  reopened.page.onUnload();
});

test('returning home during a result resumes the next stage without replaying or double saving success', async () => {
  const game = await loadGame();
  const { page, server } = game;
  await game.start();
  await game.completeRound();
  const saved = clone(server.response());
  page.showHelp(game.now() + 10);
  page.returnToStart();
  await flush();
  assert.equal(page.phase, 'ready');
  await game.start();
  assert.equal(page.game.id, campaignStages[1].game.id);
  assert.equal(page.checkpoint.offset, 1);
  assert.equal(page.scoring.points, 1);
  assert.deepEqual(server.response(), saved);
  await game.completeRound();
  assert.equal(page.checkpoint.offset, 2);
  assert.equal(server.accepted.length, 2);
  page.onUnload();
});

test('failure never skips a stage and exhausting four lives rearms the same stage', async () => {
  const initial = checkpoint({ offset: 5 });
  const server = cloud(encodeCampaignProgress(initial));
  const game = await loadGame({ server });
  const { page } = game;
  await game.start();
  assert.equal(page.game.id, campaignStages[5].game.id);
  for (let attempt = 0; attempt < 4; attempt++) {
    await game.completeRound(false);
    assert.equal(page.checkpoint.offset, 5);
    assert.equal(page.scoring.points, 5);
    assert.equal(page.lives, 3 - attempt);
    game.continueRound();
    assert.equal(page.game.id, campaignStages[5].game.id);
    assert.equal(page.checkpoint.offset, 5);
    assert.equal(page.isBoss, false);
  }
  assert.equal(page.lives, 4);
  assert.equal(server.accepted.length, 0, 'failed attempts do not manufacture cloud progression');
  await game.completeRound();
  assert.equal(page.checkpoint.offset, 6);
  assert.equal(server.accepted.length, 1);
  assert.deepEqual(server.response().state, encodeCampaignProgress(page.checkpoint));
  page.onUnload();
});

test('help and background preserve the current stage and reopening resumes the saved stage', async () => {
  const game = await loadGame();
  const { page, server, entries } = game;
  await game.start();
  await game.completeStages(6);
  assert.equal(page.checkpoint.offset, 6);
  game.playing();
  const round = page.roundState;
  const started = page.phaseAt;
  const saved = clone(page.checkpoint);
  const points = { ...page.scoring };
  game.setTime(started + 100);
  page.showHelp(game.now());
  page.resumeFromHelp(game.now() + 1000);
  assert.equal(page.phase, 'playing');
  assert.equal(page.roundState, round);
  assert.equal(page.phaseAt, started + 1000);
  assert.deepEqual(page.scoring, points);
  const resumedAt = page.phaseAt;
  game.setTime(resumedAt + 100);
  page.onHide();
  game.setTime(resumedAt + 5100);
  page.onShow();
  assert.equal(page.phase, 'playing');
  assert.equal(page.roundState, round);
  assert.equal(page.phaseAt, resumedAt + 5000);
  assert.deepEqual(page.checkpoint, saved);
  assert.equal(server.accepted.length, 6);
  page.onUnload();
  const reopened = await loadGame({ server, entries });
  await reopened.start();
  assert.equal(reopened.page.game.id, campaignStages[6].game.id);
  assert.equal(reopened.page.checkpoint.offset, 6);
  assert.equal(reopened.page.scoring.points, 6);
  assert.equal(server.accepted.length, 6);
  reopened.page.onUnload();
});

test('campaign attempts reroll on retry, reentry and reopening while help and background preserve the active layout', async () => {
  const server = cloud(encodeCampaignProgress(checkpoint()));
  const entries = new Map();
  let entropy = 0.05;
  let sourceCalls = 0;
  const campaignRandomSource = () => { sourceCalls++; return entropy; };
  const game = await loadGame({ server, entries, campaignRandomSource });
  const { page } = game;
  await game.start();
  game.playing();
  const original = page.roundState;
  const initialLayout = clone(original);
  assert.equal(typeof original.center, 'number', 'the opening stage exposes its actual randomized target');
  assert.ok(Number.isInteger(original.roundSeed) && original.roundSeed >= 0 && original.roundSeed <= 0xffffffff,
    'the attempt stores one unsigned integer seed');
  assert.equal(sourceCalls, 1, 'preparing one campaign attempt uses one system random number');
  const callsBeforePause = sourceCalls;
  const firstStarted = page.phaseAt;
  entropy = 0.95;
  game.setTime(firstStarted + 100);
  page.showHelp(game.now());
  page.resumeFromHelp(game.now() + 1000);
  assert.equal(page.roundState, original);
  assert.deepEqual(page.roundState, initialLayout, 'help resumes the same concrete layout');
  const resumedAt = page.phaseAt;
  game.setTime(resumedAt + 100);
  page.onHide();
  game.setTime(resumedAt + 5100);
  page.onShow();
  assert.equal(page.roundState, original);
  assert.deepEqual(page.roundState, initialLayout, 'background suspension does not regenerate the attempt');
  assert.equal(sourceCalls, callsBeforePause, 'pausing never consumes fresh round entropy');

  entropy = 0.25;
  page.finishRound(false, game.now() + 100);
  await flush();
  game.continueRound();
  const retried = page.roundState;
  assert.equal(page.game.id, campaignStages[0].game.id);
  assert.equal(page.checkpoint.offset, 0);
  assert.notEqual(retried.center, initialLayout.center, 'retry changes the visible target at the same stage');
  assert.ok(Number.isInteger(retried.roundSeed));
  assert.notEqual(retried.roundSeed, initialLayout.roundSeed);
  assert.equal(sourceCalls, 2, 'retry consumes exactly one new system random number');

  entropy = 0.55;
  page.showHelp(game.now() + 10);
  page.returnToStart();
  await game.start();
  const reentered = page.roundState;
  assert.equal(page.game.id, campaignStages[0].game.id);
  assert.equal(page.checkpoint.offset, 0);
  assert.notEqual(reentered.center, retried.center, 'reentry cannot reuse the previous attempt layout');
  assert.ok(Number.isInteger(reentered.roundSeed));
  assert.notEqual(reentered.roundSeed, retried.roundSeed);
  assert.equal(sourceCalls, 3, 'reentry consumes exactly one new system random number');
  assert.equal(server.accepted.length, 0, 'rerolling a failed stage does not change saved progress');
  page.onUnload();

  entropy = 0.85;
  const reopened = await loadGame({ server, entries, campaignRandomSource });
  await reopened.start();
  assert.equal(reopened.page.game.id, campaignStages[0].game.id);
  assert.equal(reopened.page.checkpoint.offset, 0);
  assert.notEqual(reopened.page.roundState.center, reentered.center, 'a new process receives a fresh target at the same saved stage');
  assert.ok(Number.isInteger(reopened.page.roundState.roundSeed));
  assert.notEqual(reopened.page.roundState.roundSeed, reentered.roundSeed);
  assert.equal(sourceCalls, 4, 'reopening consumes exactly one new system random number');
  assert.equal(server.accepted.length, 0);
  reopened.page.onUnload();
});

test('failed cloud saves retain exact pending mutations and queue later successes until restart recovery', async () => {
  const game = await loadGame();
  const { page, server, entries } = game;
  await game.start();
  server.failWrites(true);
  await game.completeRound();
  assert.equal(page.checkpoint.offset, 1);
  assert.match(page.data.right, /待同步/);
  let cached = JSON.parse(entries.get(cacheKey));
  const pending = clone(cached.pending);
  assert.equal(pending.revision, 0);
  game.continueRound();
  await game.completeRound();
  cached = JSON.parse(entries.get(cacheKey));
  assert.deepEqual(cached.pending, pending, 'uncertain first mutation keeps its original identity and body');
  assert.ok(cached.desired, 'later successes queue behind the uncertain mutation');
  assert.match(page.data.right, /待同步/);
  page.onUnload();
  const offline = await loadGame({ server, entries });
  await offline.start();
  assert.equal(offline.page.checkpoint.offset, 2);
  assert.equal(offline.page.game.id, campaignStages[2].game.id);
  assert.equal(offline.page.scoring.points, 2);
  cached = JSON.parse(entries.get(cacheKey));
  assert.deepEqual(cached.pending, pending);
  offline.page.onUnload();
  server.failWrites(false);
  const recovered = await loadGame({ server, entries });
  await recovered.start();
  assert.equal(recovered.page.checkpoint.offset, 2);
  assert.equal(recovered.page.game.id, campaignStages[2].game.id);
  assert.equal(recovered.page.scoring.points, 2);
  assert.equal(server.response().revision, 2);
  assert.equal(server.accepted.length, 2);
  assert.deepEqual(server.accepted[0], pending);
  assert.equal(server.accepted[1].revision, 1);
  cached = JSON.parse(entries.get(cacheKey));
  assert.equal(cached.pending, null);
  assert.equal(cached.desired, null);
  recovered.page.onUnload();
});

test('a lost successful save reply is reconciled during preload without a duplicate write on reopening', async () => {
  const game = await loadGame();
  const { page, server, entries } = game;
  await game.start();
  server.loseNextReply();
  await game.completeRound();
  assert.match(page.data.right, /待同步/);
  const pending = clone(JSON.parse(entries.get(cacheKey)).pending);
  assert.deepEqual(server.response().state, pending.state);
  page.onUnload();
  const reopened = await loadGame({ server, entries });
  await reopened.start();
  const writes = server.calls.filter(call => call.method === 'PUT');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].body, pending);
  assert.equal(JSON.parse(entries.get(cacheKey)).pending, null);
  assert.equal(server.accepted.length, 1);
  assert.equal(server.response().revision, 1);
  assert.equal(reopened.page.checkpoint.offset, 1);
  assert.equal(reopened.page.game.id, campaignStages[1].game.id);
  assert.equal(reopened.page.scoring.points, 1);
  reopened.page.onUnload();
});

test('a same-account device with empty storage resumes recognized cloud progress at the current stage', async () => {
  const initial = checkpoint({ offset: 9, lives: 2 });
  const server = cloud(encodeCampaignProgress(initial));
  const newDevice = await loadGame({ server, entries: new Map() });
  await newDevice.start();
  const { page } = newDevice;
  assert.equal(page.checkpoint.seed, initial.seed);
  assert.equal(page.checkpoint.offset, 9);
  assert.equal(page.game.id, campaignStages[9].game.id);
  assert.equal(page.scoring.points, initial.score);
  assert.equal(server.calls.filter(call => call.method === 'GET').length, 1);
  assert.equal(server.accepted.length, 0);
  page.onUnload();
});

test('legacy chapter progress starts the new route at stage one without overwriting history until success', async () => {
  const scoring = checkpoint({ offset: 9 }).scoring;
  const legacy = { version: 1, seed: 42, loop: 3, chapter: 4, offset: 9, lives: 1,
    score: scoring.points, scoreRule: 'cleared-boss-v1', scoring };
  const server = cloud(legacy, 'a'.repeat(32));
  const game = await loadGame({ server });
  await game.start();
  assert.equal(game.page.checkpoint.offset, 0);
  assert.equal(game.page.game.id, campaignStages[0].game.id);
  assert.deepEqual(game.page.scoring, freshScore());
  assert.deepEqual(server.response().state, legacy);
  assert.equal(server.accepted.length, 0);
  await game.completeRound();
  assert.equal(game.page.checkpoint.offset, 1);
  assert.equal(server.accepted.length, 1);
  assert.ok(server.response().mutationId.startsWith(campaignMutationPrefix));
  assert.deepEqual(server.response().state, encodeCampaignProgress(game.page.checkpoint));
  game.page.onUnload();
});

test('leaving during the nineteenth success result retains the ending on another device', async () => {
  const initial = checkpoint({ offset: 18 });
  const server = cloud(encodeCampaignProgress(initial));
  const game = await loadGame({ server });
  await game.start();
  assert.equal(game.page.game.id, campaignStages[18].game.id);
  await game.completeRound();
  assert.equal(game.page.phase, 'result');
  assert.equal(game.page.checkpoint.offset, 19);
  assert.equal(server.accepted.length, 1);
  game.page.showHelp(game.now() + 10);
  game.page.returnToStart();
  await flush();
  game.page.onUnload();
  const otherDevice = await loadGame({ server, entries: new Map() });
  await otherDevice.start();
  assert.equal(otherDevice.page.phase, 'campaignClear');
  assert.equal(otherDevice.page.data.title, 'to be continue～');
  assert.equal(otherDevice.page.checkpoint.offset, 19);
  assert.equal(server.accepted.length, 1, 'reentry cannot process terminal success twice');
  otherDevice.page.onUnload();
});
