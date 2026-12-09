import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { chapters } from '../pages/index/catalog.js';
import { freshCampaign, getChapter, getChapterOrder } from '../pages/index/campaign-state.js';
import { freshScore, scoreWin } from '../pages/index/score-run.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
const clone = value => structuredClone(value);
const origin = 'https://campaign-flow.example.test';
const cacheKey = `maya-campaign-v1:${origin}:campaign-flow-user`;
const session = () => ({ accessToken: 'campaign-flow-test-token', deviceBound: true,
  agentDeviceId: 'cid_campaign-flow-test', user: { id: 'campaign-flow-user', nickname: '战役测试', phoneVerified: true } });
const introSeed = Array.from({ length: 100 }, (_, seed) => seed)
  .find(seed => getChapter(chapters, freshCampaign(seed)).id === 'intro');

function checkpoint({ chapter = 0, offset = 0, lives = 4, loop = 1 } = {}) {
  const run = { ...freshCampaign(introSeed), chapter, offset, lives, loop };
  const order = getChapterOrder(chapters, run);
  let scoring = freshScore();
  for (let index = 0; index < chapter; index++) {
    for (const _game of order[index].games) scoring = scoreWin(scoring).state;
    scoring = scoreWin(scoring, { boss: true }).state;
  }
  for (let index = 0; index < offset; index++) scoring = scoreWin(scoring).state;
  return { version: 1, ...run, score: scoring.points, scoreRule: 'cleared-boss-v1', scoring };
}

function cloud(initial = checkpoint()) {
  let state = clone(initial), revision = state ? 1 : 0;
  let mutationId = state ? 'a'.repeat(32) : null;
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
      state = clone(body.state);
      revision++;
      mutationId = body.mutationId;
      accepted.push(clone(body));
      if (loseReply) { loseReply = false; throw new Error('test response lost after commit'); }
      return response();
    },
  };
}

async function loadGame({ server = cloud(), entries = new Map() } = {}) {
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
    begin() { assert.fail('campaign must not allocate a ranked run'); },
    finish() { assert.fail('campaign must not submit ranked scoring'); },
  };
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const overrides = { gameClient: client, createMusicPlayer: () => music, createAnnouncer: () => announcer,
        createScoreSession: () => scores, getAgentDeviceId: () => current?.agentDeviceId };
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
    page.showHome(time);
    await page.startCampaign(time);
    assert.equal(page.mode, 'campaign');
    clearStories();
    await flush();
  }
  async function winMoon() {
    playing();
    assert.equal(page.game.id, 'moon');
    time = page.phaseAt + page.roundState.center * page.duration;
    page.playPress(time);
    assert.equal(page.phase, 'result');
    assert.equal(page.hit, true);
    await flush();
  }
  async function winCalendar() {
    playing();
    assert.equal(page.game.id, 'monday');
    time = page.phaseAt + page.duration * 0.6;
    page.playPress(time);
    assert.equal(page.phase, 'result');
    assert.equal(page.hit, true);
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
    if (page.phase === 'checkpoint') page.playPress(time);
    clearStories();
  }
  async function completeMicrogames(count) {
    for (let index = 0; index < count; index++) {
      assert.equal(page.isBoss, false);
      await completeRound();
      continueRound();
    }
  }
  async function reachBoss() {
    const count = page.chapter.games.length;
    await completeMicrogames(count);
    assert.equal(page.isBoss, true);
    assert.equal(page.game, page.chapter.boss);
    return count;
  }
  return { page, server, entries, start, playing, endResult, updateAt, winMoon, winCalendar,
    completeRound, continueRound, completeMicrogames, reachBoss,
    now: () => time, setTime(value) { time = value; }, revokeIdentity() { current = null; } };
}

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
  await game.winMoon();
  assert.equal(game.page.phase, 'ready');
  assert.equal(game.page.data.showChoices, true);
  assert.equal(game.page.data.secondaryLabel, '扫码绑定微信');
  assert.equal(game.page.campaignOwner, null);
  assert.match(game.page.data.prompt, /绑定|验证/);
  assert.equal(JSON.parse(game.entries.get(cacheKey)).pending.state.offset, 1);
  assert.equal(server.response().state.offset, 0, 'revoked writes never update the cloud');
});

test('returning home during a result keeps the farthest record but restarts that chapter from its first game', async () => {
  const game = await loadGame();
  const { page, server } = game;
  await game.start();
  await game.winMoon();
  assert.equal(page.checkpoint.offset, 1);
  assert.equal(page.checkpoint.scoring.attempted, 1);
  assert.equal(server.response().state.offset, 1);
  assert.equal(server.accepted.length, 1);
  page.showHelp(game.now() + 10);
  page.returnToStart();
  await flush();
  assert.equal(page.phase, 'ready');
  await game.start();
  assert.equal(page.run.offset, 0);
  assert.equal(page.game.id, 'moon');
  assert.equal(page.lives, 4);
  assert.deepEqual(page.scoring, freshScore());
  assert.equal(page.campaignRecord.offset, 1);
  assert.equal(page.campaignRecord.scoring.attempted, 1);
  assert.equal(server.accepted.length, 1, 'restarting does not overwrite the farthest record');
  await game.winMoon();
  assert.equal(server.accepted.length, 1, 'reaching the same record again does not rewrite it');
  game.continueRound();
  await game.winCalendar();
  assert.equal(server.accepted.length, 2);
  assert.equal(server.response().state.offset, 2);
  page.onUnload();
});

test('replaying below a saved high point cannot lower it and only a strictly farther result writes to the cloud', async () => {
  const initial = checkpoint({ offset: 8, lives: 2 });
  const game = await loadGame({ server: cloud(initial) });
  const { page, server } = game;
  await game.start();
  assert.equal(page.run.offset, 0);
  assert.equal(page.lives, 4);
  assert.deepEqual(page.scoring, freshScore());
  assert.deepEqual(page.campaignRecord, initial);
  await game.completeMicrogames(7);
  assert.equal(page.checkpoint.offset, 7);
  assert.equal(page.campaignRecord.offset, 8);
  assert.equal(server.accepted.length, 0);
  await game.completeMicrogames(1);
  assert.equal(page.checkpoint.offset, 8);
  assert.deepEqual(page.campaignRecord, initial, 'equal progress preserves the original score and lives snapshot');
  assert.equal(server.accepted.length, 0);
  await game.completeRound();
  assert.equal(page.checkpoint.offset, 9);
  assert.equal(page.campaignRecord.offset, 9);
  assert.equal(server.response().state.offset, 9);
  assert.equal(server.accepted.length, 1);
  assert.equal(server.response().state.scoring.attempted, 9, 'the new attempt does not inherit or duplicate prior scoring');
  page.onUnload();
});

test('ordinary failures advance within an attempt, then life exhaustion restarts the chapter without lowering the high point', async () => {
  const game = await loadGame();
  const { page, server } = game;
  await game.start();
  for (let index = 0; index < 4; index++) {
    game.playing();
    game.updateAt(page.phaseAt + page.duration);
    assert.equal(page.phase, 'result');
    assert.equal(page.hit, false);
    if (index < 3) assert.equal(page.checkpoint.offset, index + 1);
    await flush();
    game.endResult();
  }
  assert.equal(page.phase, 'defeat');
  assert.equal(server.response().state.offset, 3);
  assert.equal(server.accepted.length, 3, 'the exhausted attempt does not replace equal or farther history');
  page.playPress(game.now());
  assert.equal(page.phase, 'cue');
  assert.equal(page.game.id, page.chapter.games[0].id);
  assert.equal(page.run.offset, 0);
  assert.equal(page.lives, 4);
  assert.deepEqual(page.scoring, freshScore());
  assert.equal(page.campaignRecord.offset, 3);
  assert.equal(server.response().state.offset, 3);
  await game.completeMicrogames(3);
  assert.equal(server.accepted.length, 3);
  await game.completeRound();
  assert.equal(server.response().state.offset, 4);
  assert.equal(server.accepted.length, 4);
  page.onUnload();
});

test('a failed boss restarts its chapter from the first microgame and keeps the historical boss position', async () => {
  const initial = checkpoint({ offset: 12, lives: 2 });
  const game = await loadGame({ server: cloud(initial) });
  const { page, server } = game;
  await game.start();
  assert.equal(page.run.offset, 0);
  await game.reachBoss();
  assert.equal(server.accepted.length, 0, 'replaying toward the already-recorded boss is not new progress');
  await game.completeRound(false);
  game.endResult();
  assert.equal(page.phase, 'bossFailed');
  page.playPress(game.now());
  assert.equal(page.phase, 'cue');
  assert.equal(page.game.id, getChapter(chapters, initial).games[0].id);
  assert.equal(page.run.offset, 0);
  assert.equal(page.run.seed, initial.seed);
  assert.equal(page.run.loop, initial.loop);
  assert.equal(page.run.chapter, initial.chapter);
  assert.equal(page.lives, 4);
  assert.deepEqual(page.scoring, freshScore());
  assert.deepEqual(page.campaignRecord, initial);
  assert.equal(server.response().state.offset, 12);
  assert.equal(server.accepted.length, 0);
  page.onUnload();
});

test('boss completion advances once before its result animation and does not advance again at chapter boundaries', async () => {
  const initial = checkpoint({ offset: 6, lives: 2 });
  const game = await loadGame({ server: cloud(initial) });
  const { page, server } = game;
  await game.start();
  const normals = await game.reachBoss();
  const writesBeforeBoss = server.accepted.length;
  await game.completeRound();
  assert.equal(page.checkpoint.chapter, 1);
  assert.equal(page.checkpoint.offset, 0);
  assert.equal(page.checkpoint.lives, 4);
  assert.equal(page.checkpoint.score, normals + 3);
  const saved = clone(page.checkpoint);
  game.endResult();
  assert.equal(page.phase, 'celebrate');
  game.updateAt(page.phaseAt + 1550);
  assert.equal(page.phase, 'chapterClear');
  page.playPress(game.now());
  game.playing();
  assert.deepEqual(page.checkpoint, saved);
  assert.equal(page.run.chapter, 1);
  assert.equal(page.scoring.points, normals + 3);
  assert.equal(server.accepted.length, writesBeforeBoss + 1);
  assert.equal(server.response().state.chapter, 1);
  page.onUnload();
});

test('the ninth boss persists the next tour with fresh counters before celebrating, without double progression', async () => {
  const initial = checkpoint({ chapter: chapters.length - 1, offset: 10, lives: 1 });
  const game = await loadGame({ server: cloud(initial) });
  const { page, server } = game;
  await game.start();
  assert.equal(page.run.chapter, chapters.length - 1);
  assert.equal(page.run.offset, 0);
  await game.reachBoss();
  const writesBeforeBoss = server.accepted.length;
  await game.completeRound();
  assert.equal(page.checkpoint.loop, 2);
  assert.equal(page.checkpoint.chapter, 0);
  assert.equal(page.checkpoint.offset, 0);
  assert.equal(page.checkpoint.lives, 4);
  assert.equal(page.checkpoint.score, 0);
  assert.deepEqual(page.checkpoint.scoring, freshScore());
  game.endResult();
  game.updateAt(page.phaseAt + 1550);
  assert.equal(page.phase, 'campaignClear');
  page.playPress(game.now());
  game.playing();
  assert.equal(page.run.loop, 2);
  assert.equal(page.run.chapter, 0);
  assert.deepEqual(page.scoring, freshScore());
  assert.equal(server.response().state.loop, 2);
  assert.equal(server.response().state.score, 0);
  assert.equal(server.accepted.length, writesBeforeBoss + 1);
  page.onUnload();
});

test('six-round checkpoints and help continue the same attempt, background pauses it, and reopening restarts its chapter', async () => {
  const game = await loadGame();
  const { page, server, entries } = game;
  await game.start();
  await game.completeMicrogames(6);
  assert.equal(page.run.offset, 6, 'the normal checkpoint continues beyond the first group');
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
  assert.equal(reopened.page.game.id, 'moon');
  assert.equal(reopened.page.run.offset, 0);
  assert.equal(reopened.page.lives, 4);
  assert.deepEqual(reopened.page.scoring, freshScore());
  assert.equal(reopened.page.campaignRecord.offset, 6);
  assert.equal(server.accepted.length, 6);
  reopened.page.onUnload();
});

test('failed cloud saves expose pending status, queue exact mutations and later rounds, then recover on restart', async () => {
  const game = await loadGame();
  const { page, server, entries } = game;
  await game.start();
  server.failWrites(true);
  await game.winMoon();
  assert.equal(page.checkpoint.offset, 1);
  assert.match(page.data.right, /待同步/);
  let cached = JSON.parse(entries.get(cacheKey));
  const pending = clone(cached.pending);
  assert.equal(pending.state.offset, 1);
  assert.equal(pending.revision, 1);
  game.endResult();
  await game.winCalendar();
  cached = JSON.parse(entries.get(cacheKey));
  assert.deepEqual(cached.pending, pending, 'the uncertain first mutation retains its original identity and body');
  assert.equal(cached.desired.offset, 2, 'later progress waits behind the uncertain write');
  assert.match(page.data.right, /待同步/);
  page.showHelp(game.now() + 10);
  page.returnToStart();
  await game.start();
  assert.equal(page.run.offset, 0);
  assert.equal(page.campaignRecord.offset, 2, 'offline restart uses the highest pending position as its record');
  assert.deepEqual(page.scoring, freshScore());
  await game.winMoon();
  cached = JSON.parse(entries.get(cacheKey));
  assert.deepEqual(cached.pending, pending);
  assert.equal(cached.desired.offset, 2, 'replaying an earlier round cannot replace queued farther progress');
  page.onUnload();
  server.failWrites(false);
  const recovered = await loadGame({ server, entries });
  await recovered.start();
  assert.equal(recovered.page.run.offset, 0);
  assert.equal(recovered.page.campaignRecord.offset, 2);
  assert.deepEqual(recovered.page.scoring, freshScore());
  assert.equal(server.response().revision, 3);
  assert.equal(server.accepted.length, 2);
  assert.deepEqual(server.accepted[0], pending);
  assert.equal(server.accepted[1].revision, 2);
  cached = JSON.parse(entries.get(cacheKey));
  assert.equal(cached.pending, null);
  assert.equal(cached.desired, null);
  assert.equal(cached.state.offset, 2);
  recovered.page.onUnload();
});

test('a lost save reply is retried exactly on reopening and cannot advance progress twice', async () => {
  const game = await loadGame();
  const { page, server, entries } = game;
  await game.start();
  server.loseNextReply();
  await game.winMoon();
  assert.equal(server.response().state.offset, 1);
  assert.match(page.data.right, /待同步/);
  const pending = clone(JSON.parse(entries.get(cacheKey)).pending);
  page.onUnload();
  const reopened = await loadGame({ server, entries });
  await reopened.start();
  const writes = server.calls.filter(call => call.method === 'PUT');
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0].body, pending);
  assert.deepEqual(writes[1].body, pending);
  assert.equal(server.accepted.length, 1);
  assert.equal(server.response().revision, 2);
  assert.equal(reopened.page.run.offset, 0);
  assert.equal(reopened.page.campaignRecord.offset, 1);
  assert.deepEqual(reopened.page.scoring, freshScore());
  await reopened.winMoon();
  assert.equal(server.accepted.length, 1, 'replaying the acknowledged high point is not a new mutation');
  reopened.page.onUnload();
});

test('a same-account device with empty local storage gets the farthest cloud chapter and starts that chapter afresh', async () => {
  const initial = checkpoint({ loop: 2, chapter: 4, offset: 9, lives: 1 });
  const server = cloud(initial);
  const newDevice = await loadGame({ server, entries: new Map() });
  await newDevice.start();
  const { page } = newDevice;
  assert.equal(page.run.seed, initial.seed);
  assert.equal(page.run.loop, initial.loop);
  assert.equal(page.run.chapter, initial.chapter);
  assert.equal(page.run.offset, 0);
  assert.equal(page.game.id, getChapter(chapters, initial).games[0].id);
  assert.equal(page.lives, 4);
  assert.deepEqual(page.scoring, freshScore());
  assert.deepEqual(page.campaignRecord, initial);
  assert.equal(server.calls.filter(call => call.method === 'GET').length, 1);
  assert.equal(server.accepted.length, 0);
  page.onUnload();
});

test('leaving during a successful boss result restarts the newly unlocked chapter rather than the completed one', async () => {
  const game = await loadGame();
  const { page, server } = game;
  await game.start();
  await game.reachBoss();
  const before = server.accepted.length;
  await game.completeRound();
  assert.equal(page.phase, 'result');
  assert.equal(page.campaignRecord.chapter, 1);
  assert.equal(server.accepted.length, before + 1);
  page.showHelp(game.now() + 10);
  page.returnToStart();
  await game.start();
  assert.equal(page.run.chapter, 1);
  assert.equal(page.run.offset, 0);
  assert.equal(page.game.id, page.chapter.games[0].id);
  assert.equal(page.lives, 4);
  assert.deepEqual(page.scoring, freshScore());
  assert.equal(server.accepted.length, before + 1, 'neither help nor restart processes the old boss twice');
  page.onUnload();
});
