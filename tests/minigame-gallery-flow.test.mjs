import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const flush = () => new Promise(resolve => setImmediate(resolve));
const who = (id = 'a') => ({ accessToken: 'token-' + id, deviceBound: true,
  user: { id, nickname: '玩家' + id, phoneVerified: true } });
const row = (score = null) => ({ id: 'endless-descent', title: '是码鸭就下100层', scoreUnit: '层',
  unlocked: score !== null, bestScore: score, unlockedAt: score === null ? null : '2026-12-10T00:00:00.000Z' });
function cache(score = 8) {
  return new Map([['maya-minigames-v1:https://gallery.test:a', JSON.stringify({ version: 1,
    items: { 'endless-descent': row(score) }, pending: {} })]]);
}
async function fixture(t, { entries = new Map(), request, configured = false, avatar = null, initialSession = who(),
  cloudRecords = new Map(), historyRecords = new Map(), animate = false } = {}) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [], requests = [], historyRequests = [], timers = new Map(), calls = { reset: 0, begin: 0, finish: 0, exit: 0 };
  const avatarCalls = { load: 0, clear: 0, destroy: 0 };
  let avatarChange, liveAvatar = null;
  let current = initialSession, time = 100, nextTimer = 0;
  const client = { origin: 'https://gallery.test', session: () => current, storedSession: () => current,
    configured: () => configured, lockLinkedSession() {}, confirmDeviceSession: async () => current,
    leaderboard: async () => ({ period: 'week', window: { start: new Date(Date.now() - 1000).toISOString(), end: new Date(Date.now() + 100000).toISOString() }, me: null }),
    async request(path, options = {}) {
      const owner = options.token || current?.accessToken;
      if (path.endsWith('/campaign-record')) {
        historyRequests.push({ path, ...options });
        const old = historyRecords.get(owner);
        if (options.method !== 'PUT') return { record: old || null };
        const record = { maxCleared: Math.max(old?.maxCleared || 0, options.body.maxCleared),
          maxStageReached: Math.max(old?.maxStageReached || 1, options.body.maxStageReached), updatedAt: new Date().toISOString() };
        historyRecords.set(owner, record); return record;
      }
      requests.push({ path, ...options });
      assert.ok(path.includes('/minigames'), 'gallery never touches campaign or sprint APIs');
      if (request) return request(path, options);
      if (options.method === 'PUT') { const best = Math.max(cloudRecords.get(owner) ?? 0, options.body.score); cloudRecords.set(owner, best); return row(best); }
      return { items: [row(cloudRecords.get(owner) ?? null)] };
    } };
  const scores = { reset() { calls.reset++; }, active: () => ({ untouched: true }), preload: async () => true,
    beginPrepared() { calls.begin++; return false; }, finish: async () => { calls.finish++; } };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  const announcer = { cancel() {}, destroy() {}, say: async () => true };
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const overrides = { gameClient: client, createScoreSession: () => scores, createMusicPlayer: () => music,
        createAnnouncer: () => announcer,
        createAvatarSprite: (_client, { onChange }) => { avatarChange = onChange; return {
          load: async () => { avatarCalls.load++; liveAvatar = avatar; },
          current: () => liveAvatar,
          clear() { avatarCalls.clear++; liveAvatar = null; },
          destroy() { avatarCalls.destroy++; liveAvatar = null; },
        }; }, getAgentDeviceId: () => current?.agentDeviceId };
      names.push(name); values.push(overrides[name] ?? module[name]);
    }
  }
  const setTimer = (callback, delay) => { const id = ++nextTimer; timers.set(id, { callback, at: time + delay }); return id; };
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) };
  const frames = new Map();
  let nextFrame = 0;
  const requestFrame = callback => { const id = ++nextFrame; frames.set(id,callback); return id; };
  const definition = new Function(...names, 'localStorage', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'wx', code)(
    ...values, storage, { now: () => time }, requestFrame, id => frames.delete(id), setTimer, id => timers.delete(id),
    { exitMiniProgram(value) { calls.exit++; value.success?.(); value.complete?.(); } });
  const page = { ...definition, data: { ...definition.data }, setData(value, callback) { Object.assign(this.data, value); callback?.(); } };
  if (!animate) page.queueFrame = () => {};
  page.onLoad({ input: 'GlobalHook' }); page.visible = true;
  page.context = new Proxy({}, { get: (_target, key) => key === 'measureText' ? value => ({ width: String(value).length * 8 }) : () => {} });
  page.showHome(time);
  function advance(ms) {
    time += ms;
    for (let guard = 0; guard < 20; guard++) {
      const next = [...timers].filter(([, job]) => job.at <= time).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) return;
      timers.delete(next[0]); next[1].callback();
    }
    assert.fail('menu timers did not settle');
  }
  const event = code => ({ code, repeat: false, preventDefault() {} });
  const down = (code = 'Enter') => page.onKeyDown(event(code));
  const up = (code = 'Enter') => page.onKeyUp(event(code));
  function frame(ms = 0) {
    advance(ms);
    const id = page.frame, draw = frames.get(id);
    assert.ok(draw,'the visible page should have scheduled a gameplay frame');
    frames.delete(id);
    draw(time);
  }
  async function nextStage(hit = true) {
    while (page.phase === 'story') {
      page.update(time = page.phaseAt + page.scene.ms);
      if (page.data.storyContinue) page.playPress(time);
    }
    assert.equal(page.phase, 'cue'); page.update(time = page.phaseAt + page.cueDuration);
    page.finishRound(hit, time += 100);
    if (page.phase === 'result') page.update(time = page.phaseAt + page.resultDuration);
    await flush();
  }
  t.after(async () => { if (!page.unloaded) page.onUnload(); timers.clear(); await flush(); });
  return { page, calls, requests, historyRequests, cloudRecords, historyRecords, entries, timers, avatarCalls, avatarChange: () => avatarChange?.(), advance, frame, down, up, event, nextStage, now: () => time,
    identity(next) { current = next; }, wake(keyword = 'clickAiAssist') { let intercepted = false;
      page.onVoiceWakeup({ keyword, preventDefault() { intercepted = true; } }); return intercepted; } };
}

test('the first timed finale unlocks collection, then binding claims and restores an independent best', async t => {
  const f = await fixture(t, { initialSession: null }); assert.doesNotMatch(f.page.data.prompt, /小游戏收集/);
  f.page.startCampaign(f.now()); for (let index = 0; index < 19; index++) await f.nextStage();
  assert.equal(f.page.phase, 'cue'); assert.equal(f.page.game.id, 'endless-descent');
  assert.equal(f.page.hasUnlockedMinigames(), false); assert.equal(f.requests.length, 0);
  f.page.update(f.page.phaseAt + f.page.cueDuration); await flush();
  assert.equal(f.page.hasUnlockedMinigames(), true); assert.deepEqual(f.requests, []);
  const checkpoint = structuredClone(f.page.checkpoint), scoring = structuredClone(f.page.scoring), lives = f.page.lives;
  f.page.roundState.floor = 6; f.page.finishRound(true, f.page.phaseAt + 100); await flush();
  assert.deepEqual(f.requests, []);
  assert.equal(f.page.checkpoint.offset,checkpoint.offset+1);
  assert.equal(f.page.scoring.points,scoring.points+1);
  assert.equal(f.page.lives,lives);
  assert.equal(f.page.phase,'result');
  assert.equal(f.page.pendingCollectionReward,null);
  f.page.update(f.page.phaseAt + f.page.resultDuration);
  assert.equal(f.page.phase,'story');
  assert.equal(f.page.checkpoint.offset, 20); f.page.returnToStart();
  assert.equal(f.page.phase, 'ready'); assert.equal(f.page.data.prompt, '长按镜腿进入小游戏收集');
  const reopened = await fixture(t, { entries: f.entries, initialSession: null, configured: true }); assert.equal(reopened.page.hasUnlockedMinigames(), true);
  assert.equal(reopened.page.collectionEntries()[0].bestScore, 6);
  reopened.page.showMinigameGallery(reopened.now()); reopened.page.startCollectedMinigame('endless-descent', reopened.now());
  reopened.page.update(reopened.page.phaseAt + reopened.page.cueDuration); await flush();
  reopened.page.roundState.floor = 35; reopened.identity(who()); reopened.page.onHide(); reopened.page.onShow();
  assert.equal(reopened.page.mode, 'minigame'); assert.equal(reopened.page.phase, 'playing');
  reopened.page.finishRound(false, reopened.now() + 100); await flush();
  assert.ok(reopened.requests.some(call => call.method === 'PUT' && call.body.score === 35));
  assert.equal(reopened.page.minigames.localEntries()[0].bestScore, 35);
  reopened.page.playPress(reopened.now() + 500); assert.equal(reopened.page.phase, 'gallery');
  assert.equal(reopened.page.galleryEntries[0].bestScore, 35, 'first verified account owns the anonymous best');
  const restored = await fixture(t, { configured: true, cloudRecords: reopened.cloudRecords, historyRecords: reopened.historyRecords });
  restored.page.refreshMinigames(); await flush();
  assert.equal(restored.page.hasUnlockedMinigames(), true); assert.equal(restored.page.collectionEntries()[0].bestScore, 35);
  assert.equal(restored.page.data.left, '原战役最高到第21关');
  restored.page.showMinigameGallery(restored.now()); restored.page.startCollectedMinigame('endless-descent', restored.now());
  restored.page.update(restored.page.phaseAt + restored.page.cueDuration); restored.page.finishRound(false, restored.now() + 100);
  restored.page.playPress(restored.now() + 500); assert.equal(restored.page.phase, 'gallery', 'a restored collection never repeats its reward');
  restored.page.showHome(restored.now());
  restored.page.startCampaign(restored.now()); assert.equal(restored.page.checkpoint.offset, 0); assert.equal(restored.page.lives, 4);
});

test('switching to an already collected account keeps the finale unlock and record with the running owner', async t => {
  const entries = new Map([['maya-minigames-v1:https://gallery.test:b', JSON.stringify({ version: 1,
    items: { 'endless-descent': row(8) }, pending: {} })]]);
  const f = await fixture(t, { entries }); f.page.startCampaign(f.now());
  for (let index = 0; index < 19; index++) await f.nextStage();
  const owner=f.page.minigameDataOwner;
  f.identity(who('b')); f.page.update(f.page.phaseAt + f.page.cueDuration);
  f.page.roundState.floor = 6; f.page.finishRound(true, f.page.phaseAt + 100); await flush();
  assert.equal(f.page.phase,'result');
  assert.equal(f.page.pendingCollectionReward,null);
  assert.equal(f.page.minigames.localEntries(owner)[0].bestScore,6);
  assert.equal(f.page.collectionEntries()[0].bestScore,8);
  assert.equal(f.cloudRecords.has('token-b'),false);
});

test('a bound campaign uploads historical aggregates and best floor without entering the challenge scoreboard', async t => {
  const f = await fixture(t); f.page.startCampaign(f.now());
  for (let index = 0; index < 19; index++) await f.nextStage();
  f.page.update(f.page.phaseAt + f.page.cueDuration); f.page.roundState.floor = 6;
  f.page.finishRound(true, f.page.phaseAt + 100); await flush(); assert.equal(f.cloudRecords.get('token-a'), 6);
  assert.equal(f.page.minigames.localEntries()[0].bestScore, 6);
  f.page.update(f.page.phaseAt + f.page.resultDuration);
  assert.equal(f.page.phase,'story');
  f.page.returnToStart(); f.page.showMinigameGallery(f.now());
  assert.equal(f.page.galleryEntries[0].bestScore,6);
  f.page.startCollectedMinigame('endless-descent', f.now()); f.page.update(f.page.phaseAt + f.page.cueDuration); await flush();
  f.page.roundState.floor = 5; f.page.finishRound(false, f.page.phaseAt + 100); await flush();
  assert.equal(f.page.minigames.localEntries()[0].bestScore, 6); assert.equal(f.page.minigames.entries()[0].bestScore, 6);
  assert.equal(f.historyRecords.get('token-a').maxCleared, 20); assert.equal(f.calls.begin, 0); assert.equal(f.calls.finish, 0);
  f.page.playPress(f.now() + 500); assert.equal(f.page.phase, 'gallery', 'repeat play does not show another collection reward');
});

test('an unavailable service keeps cached collection unlocks and owned best playable locally', async t => {
  const f = await fixture(t, { entries: cache(28), request() { throw new Error('offline'); } }); const { page } = f;
  page.offline = true; page.showHome(f.now());
  assert.equal(page.data.action, '战役模式'); assert.equal(page.hasUnlockedMinigames(), true);
  page.showMinigameGallery(f.now()); assert.equal(page.phase, 'gallery');
  assert.equal(page.galleryEntries[0].bestScore, 28);
  page.startCollectedMinigame('endless-descent', f.now()); assert.equal(page.minigameRecordScope, 'local');
  page.update(page.phaseAt + page.cueDuration); page.roundState.floor = 12;
  page.finishRound(false, f.now() + 100); await flush();
  assert.equal(page.minigames.entries()[0].bestScore, 28);
  assert.equal(page.minigames.localEntries()[0].bestScore, 28);
  assert.equal(page.data.prompt, '本次下到第 12 层 · 差16层追平');
});

test('home Enter hold opens the real one-item gallery, release plays independently, and ending returns there', async t => {
  const f = await fixture(t, { entries: cache() }); const { page } = f;
  const checkpoint = page.checkpoint, scoring = { points: 7, combo: 1 }; page.scoring = scoring; page.lives = 2;
  const resets = f.calls.reset; f.down(); assert.equal(page.phase, 'ready'); f.advance(650);
  assert.equal(page.phase, 'gallery'); assert.equal(page.galleryEntries.length, 1); assert.equal(page.galleryEntries[0].id, 'endless-descent');
  f.up(); f.advance(421); f.down(); assert.equal(page.phase, 'gallery'); f.up();
  assert.equal(page.mode, 'minigame'); assert.equal(page.phase, 'cue');
  page.update(page.phaseAt + page.cueDuration); await flush(); page.roundState.floor = 19;
  page.finishRound(false, f.now() + 100); await flush(); assert.equal(page.data.title, '挑战结束');
  assert.equal(page.data.prompt, '本次下到第 19 层 · 新纪录 +11层');
  assert.equal(page.checkpoint, checkpoint); assert.equal(page.scoring, scoring); assert.equal(page.lives, 2);
  assert.equal(f.calls.reset, resets); assert.equal(f.calls.begin, 0); assert.equal(f.calls.finish, 0);
  page.playPress(f.now() + 500); assert.equal(page.phase, 'gallery'); assert.equal(page.galleryEntries[0].bestScore, 19);
  f.down(); f.advance(650); assert.equal(page.phase, 'ready'); f.up(); f.advance(421);
  assert.equal(page.checkpoint, checkpoint); assert.equal(page.scoring, scoring); assert.equal(page.lives, 2);
});

test('instantaneous GlobalHook waits for the measured touch wakeup instead of starting a game', async t => {
  const f = await fixture(t, { entries: cache() }); f.down('GlobalHook'); f.up('GlobalHook');
  assert.equal(f.page.phase, 'ready'); f.advance(830); assert.equal(f.wake('assistant'), true);
  assert.equal(f.page.phase, 'gallery'); f.advance(500); assert.equal(f.page.phase, 'gallery');
  assert.equal(f.calls.begin, 0); assert.equal(f.page.menuPending, null);
});

test('a raw short contact eventually selects home, while a double-click back cancels the pending selection and exits', async t => {
  const short = await fixture(t, { entries: cache() }); short.down('GlobalHook'); short.up('GlobalHook');
  short.advance(1751); assert.equal(short.page.mode, 'campaign'); assert.equal(short.page.phase, 'story');
  const exit = await fixture(t, { entries: cache() }); exit.down('GlobalHook'); exit.up('GlobalHook');
  exit.up('Backspace'); assert.equal(exit.calls.exit, 1); exit.advance(2000);
  assert.equal(exit.page.phase, 'ready'); assert.equal(exit.calls.begin, 0);
});

test('held GlobalHook, semantic release and native wakeup tails cannot play or bounce back out of the gallery', async t => {
  const f = await fixture(t, { entries: cache() }); f.down('GlobalHook'); f.advance(650);
  assert.equal(f.page.phase, 'gallery'); f.up('GlobalHook'); f.down(); f.up(); f.up('Backspace');
  f.advance(180); assert.equal(f.wake(), true); assert.equal(f.page.phase, 'gallery');
  assert.equal(f.calls.begin, 0); f.advance(421);
  f.down(); f.advance(650); assert.equal(f.page.phase, 'ready'); f.up(); f.up('Backspace');
  assert.equal(f.calls.exit, 0); assert.equal(f.page.phase, 'ready');
});

test('hiding cancels pending inputs and a running attempt keeps account A ownership after switching to B', async t => {
  const f = await fixture(t, { entries: cache() }); f.down('GlobalHook'); f.up('GlobalHook'); f.page.onHide(); f.advance(2000);
  assert.equal(f.page.phase, 'ready'); f.page.onShow(); f.advance(421);
  f.down(); f.advance(650); f.up(); f.advance(421); f.down(); f.up();
  assert.equal(f.page.mode, 'minigame'); f.page.update(f.page.phaseAt + f.page.cueDuration); await flush();
  f.page.roundState.floor = 80; const before = f.requests.length; f.identity(who('b'));
  f.page.finishRound(false, f.now() + 20); await flush();
  assert.equal(f.page.phase, 'campaignClear'); assert.equal(f.page.hasUnlockedMinigames(), false);
  assert.equal(f.page.data.prompt, '本次下到第 80 层', 'a different account cannot see the previous personal best');
  assert.equal(f.requests.length, before); assert.equal(f.page.minigames.entries()[0].bestScore, null);
  f.identity(who()); await f.page.minigames.refresh(); await flush();
  assert.equal(f.cloudRecords.get('token-a'), 80); assert.equal(f.cloudRecords.has('token-b'), false);
});

function blockBack(f, phase) {
  for (const method of ['onKeyDown', 'onKeyUp', 'onKeyDown', 'onKeyUp']) {
    let prevented = false;
    f.page[method]({ code: 'Backspace', preventDefault() { prevented = true; } });
    assert.ok(prevented);
    assert.equal(f.page.phase, phase);
    assert.equal(f.calls.exit, 0);
  }
}

function confirmExit(f) {
  assert.equal(f.page.phase, 'endlessExit');
  const crossing = f.page.canContinueCampaign();
  assert.equal(f.page.data.title, crossing ? '结束下落，去夜市？' : '是否退出？');
  assert.equal(f.page.data.action, '继续游戏');
  assert.equal(f.page.data.secondaryLabel, crossing ? '结算去夜市' : '退出本关');
  assert.equal(f.page.data.homeIndex, 0);
  f.advance(2600);
  f.page.paint(f.now());
  assert.equal(f.page.data.homeIndex, 1);
  f.down('GlobalHook'); f.up('GlobalHook');
  f.advance(421);
  assert.equal(f.page.phase, 'campaignClear');
  blockBack(f, 'campaignClear');
}

test('confirmed exit and normal unload submit floor zero or a positive independent result exactly once', async t => {
  const help = await fixture(t, { entries: cache() }); help.page.showMinigameGallery(help.now()); help.page.startCollectedMinigame('endless-descent', help.now());
  help.page.update(help.page.phaseAt + help.page.cueDuration); await flush(); help.page.roundState.floor = 14;
  help.down(); help.advance(650); help.up();
  confirmExit(help); await flush();
  assert.equal(help.page.phase, 'campaignClear'); assert.equal(help.requests.at(-1).body.score, 14);
  help.page.playPress(help.now() + 2000); assert.equal(help.page.phase, 'gallery'); const count = help.requests.length;
  help.page.onUnload(); await flush(); assert.equal(help.requests.length, count);
  const quit = await fixture(t, { entries: cache() }); quit.page.showMinigameGallery(quit.now()); quit.page.startCollectedMinigame('endless-descent', quit.now());
  quit.page.update(quit.page.phaseAt + quit.page.cueDuration); await flush(); quit.page.roundState.floor = 33;
  quit.page.onUnload(); await flush(); assert.equal(quit.requests.at(-1).body.score, 33);
});


test('each collected attempt reloads the avatar and presents it without serializing it into live physics', async t => {
  const avatar = { nativeCanvas: true };
  const f = await fixture(t, { entries: cache(), avatar }); const { page } = f;
  page.showMinigameGallery(f.now()); page.startCollectedMinigame('endless-descent', f.now());
  assert.equal(f.avatarCalls.load, 1); const layout = JSON.stringify(page.roundState);
  const presentations = [];
  page.game = { ...page.game, draw(_ctx, _progress, _state, presentation) { presentations.push(presentation); } };
  page.paintGame(page.context, f.now()); assert.equal(presentations.at(-1).avatar, avatar);
  page.update(page.phaseAt + page.cueDuration); blockBack(f, 'playing');
  page.paintGame(page.context, f.now()); assert.equal(presentations.at(-1).avatar, avatar);
  assert.equal(JSON.stringify(page.roundState), layout); assert.doesNotMatch(layout, /nativeCanvas/);
  page.finishRound(false, f.now() + 1000); page.playPress(f.now() + 2000);
  page.startCollectedMinigame('endless-descent', f.now()); assert.equal(f.avatarCalls.load, 2);
  page.onUnload(); assert.equal(f.avatarCalls.destroy, 1);
});

test('the stage 20 portrait survives foregrounding and remains on the campaign result', async t => {
  const avatar = { nativeCanvas: true };
  const f = await fixture(t, { avatar });
  const { page } = f;
  page.startCampaign(f.now());
  for (let i = 0; i < 19; i++) await f.nextStage();
  assert.equal(page.game.id, 'endless-descent');
  assert.equal(f.avatarCalls.load, 1);
  assert.equal(page.avatarSprite.current(), avatar);
  f.advance(page.cueDuration);
  page.update(f.now());
  const round = page.roundState;
  page.onHide();
  f.advance(5000);
  page.onShow();
  assert.equal(page.phase, 'playing');
  assert.equal(page.roundState, round);
  assert.equal(f.avatarCalls.load, 2);
  assert.equal(page.avatarSprite.current(), avatar);

  round.floor = 6;
  page.finishRound(true, f.now() + 1000);
  assert.equal(page.phase, 'result');
  const images = [];
  const context = new Proxy({}, { get: (_, key) => key === 'drawImage' ? image => images.push(image) : () => {} });
  page.paintGame(context, f.now() + 1100);
  assert.ok(images.includes(avatar));
});

test('flight unlocks at play, keeps seconds separate, rotates into view and shows the avatar only on the enemy carrier', async t => {
  const avatar = { pilot: true };
  const f = await fixture(t, { initialSession: null, avatar });
  const { page } = f;
  page.startCampaign(f.now());
  for (let i = 0; i < 19; i++) await f.nextStage();
  await f.nextStage(true);
  for (let i = 0; i < 19; i++) await f.nextStage();
  assert.equal(page.game.id, 'endless-flight');
  assert.ok(page.game.campaignMotor);
  assert.equal(page.phase,'cue');
  assert.equal(page.collectionEntries().length, 1);
  page.update(page.phaseAt + page.cueDuration);
  assert.deepEqual(page.collectionEntries().map(e => [e.bestScore, e.scoreUnit]), [[0, '层'], [0, '秒']]);
  const checkpoint = structuredClone(page.checkpoint);
  page.update(page.phaseAt + 1100);
  const images = [];
  const ctx = new Proxy({}, { get: (_, key) => key === 'drawImage' ? (...args) => images.push(args) : () => {} });
  const avatarDraws = () => images.filter(([source]) => source === avatar).map(([, ...box]) => box);
  assert.equal(page.roundState.hp, 0, 'the three-wave stage has no active boss');
  page.paintGame(ctx, f.now());
  assert.deepEqual(avatarDraws(), [[311, 32, 26, 26]], 'the distant carrier holds the avatar, not the duck pilot');
  images.length = 0;
  Object.assign(page.roundState, { hp: 12, maxHp: 12 });
  page.paintGame(ctx, f.now());
  assert.deepEqual(avatarDraws(), [[311, 32, 26, 26]], 'the active carrier retains the same portrait placement');
  page.finishRound(true,page.phaseAt+1100);
  assert.equal(page.checkpoint.offset,checkpoint.offset+1);
  assert.equal(page.pendingCollectionReward,null);
  page.update(page.phaseAt+page.resultDuration);
  assert.equal(page.phase,'story');
  page.returnToStart();
  assert.equal(page.phase, 'ready');
  const next = await fixture(t, { entries: f.entries, initialSession: null });
  next.page.showMinigameGallery(next.now());
  next.page.paintGame(next.page.context, next.now() + 2700);
  next.page.playPress(next.now() + 2700);
  assert.equal(next.page.game.id, 'endless-flight');
  assert.equal(next.page.data.right, '最佳 1 秒');
  blockBack(next, 'cue');
  next.page.update(next.page.phaseAt + next.page.cueDuration);
  blockBack(next, 'playing');
  next.down('GlobalHook'); next.advance(650); next.up('GlobalHook');
  confirmExit(next);
  assert.match(next.page.data.prompt,/0 秒/);
  next.page.playPress(next.now()+500);
  assert.equal(next.page.phase, 'gallery');
  assert.equal(next.page.galleryEntries[1].bestScore, 1);
  assert.equal(next.page.playerProgress.localRecord().maxStageReached, 40);
});

test('a measured hold pauses without steering, ignores release tails and resumes the same clock after backgrounding', async t => {
  const f = await fixture(t, { entries: cache() });
  const { page } = f;
  page.showMinigameGallery(f.now());
  page.startCollectedMinigame('endless-descent', f.now());
  blockBack(f, 'cue');
  f.advance(page.cueDuration);
  page.update(f.now());
  const round = page.roundState;
  const initial = round.direction;
  f.down('GlobalHook'); f.up('GlobalHook');
  assert.equal(round.direction, -initial, 'instant contact steers without waiting for a timer');
  f.down('GlobalHook'); f.advance(649);
  assert.equal(page.phase, 'playing');
  f.advance(1);
  assert.equal(page.phase, 'endlessExit');
  assert.equal(round.direction, -initial);
  const paused = structuredClone(round);
  const elapsed = page.endlessReturn.elapsed;
  f.advance(550);
  f.down(); f.up(); f.up('GlobalHook');
  f.down('GlobalHook'); f.up('GlobalHook');
  assert.equal(f.wake(), true);
  f.advance(421);
  assert.equal(page.phase, 'endlessExit', 'release tails cannot select continue');
  page.onHide(); f.advance(6000); page.onShow();
  page.update(f.now()); page.paint(f.now());
  assert.equal(page.data.homeIndex, 0);
  assert.deepEqual(round, paused);
  f.down(); f.up(); f.advance(421);
  assert.equal(page.phase, 'playing');
  assert.equal(page.roundState, round);
  assert.equal(f.now() - page.phaseAt, elapsed);
  assert.equal(page.data.showChoices, false);
  assert.equal(page.minigameAttempt.submitted, false);
  f.down('GlobalHook'); page.onHide(); f.advance(2000); page.onShow(); f.up('GlobalHook');
  assert.equal(page.phase, 'playing', 'hiding cancels a pending hold');
  assert.equal(f.wake('assistant'), false, 'old contact no longer authorizes generic wakeup');
});

test('touch wakeup opens confirmation and repeated double taps cannot confirm exit or dismiss the result', async t => {
  const f = await fixture(t, { entries: cache() });
  const { page } = f;
  page.showMinigameGallery(f.now());
  page.startCollectedMinigame('endless-descent', f.now());
  f.advance(page.cueDuration); page.update(f.now());
  assert.equal(f.wake('assistant'), false);
  f.down('GlobalHook'); f.up('GlobalHook'); f.advance(830);
  assert.equal(f.wake('assistant'), true);
  assert.equal(page.phase, 'endlessExit');
  f.advance(2600); page.paint(f.now());
  assert.equal(page.data.homeIndex, 1);
  f.down('GlobalHook'); f.up('GlobalHook'); blockBack(f, 'endlessExit');
  f.advance(450);
  f.down(); f.up(); f.down(); f.up(); blockBack(f, 'endlessExit');
  f.advance(450);
  assert.equal(page.phase, 'endlessExit');
  assert.equal(page.minigameAttempt.submitted, false);
  f.down(); f.up(); page.onHide(); f.advance(1000); page.onShow();
  assert.equal(page.phase, 'endlessExit', 'background cancels unconfirmed exit');
  f.advance(1100); page.paint(f.now());
  assert.equal(page.data.homeIndex, 1);
  f.down(); f.up(); f.advance(150); page.paint(f.now());
  assert.equal(page.data.homeIndex, 1, 'a tap locks the displayed option across a scan boundary');
  f.advance(271);
  assert.equal(page.phase, 'campaignClear');
  f.down('GlobalHook'); f.up('GlobalHook'); blockBack(f, 'campaignClear');
  f.advance(450); assert.equal(page.phase, 'campaignClear');
  f.down('GlobalHook'); f.up('GlobalHook'); f.advance(421);
  assert.equal(page.phase, 'gallery');
});

test('flight star music follows gameplay, stops in the exit dialog and resumes the remaining bars', async t => {
  const f = await fixture(t, { initialSession: null });
  const { page } = f;
  await page.minigames.recordLocal('endless-flight', 0, page.minigames.captureOwner());
  page.showMinigameGallery(f.now());
  page.startCollectedMinigame('endless-flight', f.now());
  f.advance(page.cueDuration);
  page.update(f.now());
  const events = [];
  page.playTone = name => {
    events.push(name);
    page.sounds[name] = { stop: () => events.push('-' + name), destroy() {} };
  };
  Object.assign(page.roundState, { next: 1e9, drones: [], bullets: [], stars: [{ x: 52, y: 24 }] });
  f.advance(20); page.update(f.now()); page.update(f.now());
  assert.deepEqual(events, ['star0']);
  f.down('GlobalHook'); f.advance(650); f.up('GlobalHook');
  assert.equal(page.phase, 'endlessExit');
  assert.deepEqual(events, ['star0', '-star0']);
  f.advance(500); f.down('GlobalHook'); f.up('GlobalHook'); f.advance(421);
  assert.equal(page.phase, 'playing');
  for (let second = 1; second <= 4; second++) {
    f.advance(1000);
    page.update(f.now());
  }
  assert.deepEqual(events, ['star0', '-star0', 'star0', '-star0', 'star1', '-star1', 'star2', '-star2', 'star3', '-star3']);
});

test('flight comparisons keep carrier counts, distinguish a real zero, and never lower the best', async t => {
  const f = await fixture(t, { initialSession: null });
  const { page } = f;
  await page.minigames.recordLocal('endless-flight', 0, page.minigames.captureOwner());
  for (const [seconds, carriers, expected] of [
    [0, 0, '本次生存 0 秒 · 追平纪录'],
    [45, 2, '45 秒 · 击破2艘母舰 · 新纪录 +45秒'],
    [42, 1, '42 秒 · 击破1艘母舰 · 差3秒追平'],
  ]) {
    page.showMinigameGallery(f.now());
    page.startCollectedMinigame('endless-flight', f.now());
    page.update(page.phaseAt + page.cueDuration);
    Object.assign(page.roundState, { seconds, carriers });
    page.finishRound(false, page.phaseAt + 100);
    assert.equal(page.data.prompt, expected);
    assert.equal(page.data.right, '单击返回收集');
  }
  assert.equal(page.minigames.localEntries().find(e => e.id === 'endless-flight').bestScore, 45);
});

test('a better same-account record synced mid-run takes priority over the opening best', async t => {
  const f = await fixture(t, { entries: cache(10) });
  const { page } = f;
  page.showMinigameGallery(f.now());
  page.startCollectedMinigame('endless-descent', f.now());
  page.update(page.phaseAt + page.cueDuration);
  await flush();
  f.cloudRecords.set('token-a', 30);
  await page.minigames.refresh();
  page.roundState.floor = 25;
  page.finishRound(false, page.phaseAt + 100);
  assert.equal(page.data.prompt, '本次下到第 25 层 · 差5层追平');
});

test('live targets follow the last settled floor, pause without drifting and hide another account’s best', async t => {
  const f = await fixture(t, {entries:cache(8)});
  const {page} = f;
  page.showMinigameGallery(f.now());
  page.startCollectedMinigame('endless-descent',f.now());
  page.update(page.phaseAt + page.cueDuration);
  assert.equal(page.data.left,'先到第2层');
  assert.equal(page.data.right,'长按暂停');
  // Isolate the host from physics. The existing movement tests drive real landings.
  let drawn;
  page.game = {...page.game, step:()=>null, failed:()=>false,
    draw(_ctx,_p,state,view) {
      assert.equal(state.chase,undefined,'personal records stay out of replay frames');
      drawn=view.chase;
    }};
  const displayed=()=>{page.paintGame(page.context,f.now());return drawn;};
  page.roundState.floor = 7;
  page.update(page.phaseAt+100);
  assert.equal(page.data.left,'还差1层追平纪录');
  const approaching=displayed();
  assert.equal(approaching.kind,'tie');
  assert.equal(approaching.target,8);
  const paused = page.phaseAt+150;
  page.askEndlessExit(paused);
  assert.equal(page.data.right,'已暂停');
  page.resolveEndlessExit(paused+5000,0);
  assert.equal(page.data.left,'还差1层追平纪录');
  assert.equal(displayed(),approaching,'pause preserves the original event clock');
  page.roundState.floor = 8;
  page.update(page.phaseAt+200);
  assert.equal(displayed().event,'tie');
  assert.match(page.data.left,/已追平/);
  page.roundState.floor = 9;
  page.update(page.phaseAt+300);
  assert.equal(page.data.left,'新纪录！9层');
  assert.equal(displayed().event,'record');
  assert.ok(displayed().record);
  page.onHide();
  f.identity(who('b'));
  page.onShow();
  assert.equal(page.data.left,'距第10层还差1层');
  assert.equal(displayed().best,null);
  assert.equal(displayed().event,null);
  assert.equal(displayed().record,false);
  page.finishRound(false,page.phaseAt+400);
  assert.equal(page.data.prompt,'本次下到第 9 层');
});

test('a higher synced best updates a live goal without waiting for another landing', async t => {
  const f = await fixture(t, {entries:cache(8)});
  const {page} = f;
  page.showMinigameGallery(f.now());
  page.startCollectedMinigame('endless-descent',f.now());
  page.update(page.phaseAt+page.cueDuration);
  await flush();
  page.roundState.floor = 7;
  page.updateEndlessTarget();
  assert.equal(page.data.left,'还差1层追平纪录');
  f.cloudRecords.set('token-a',30);
  await page.minigames.refresh();
  page.updateEndlessTarget();
  assert.equal(page.data.left,'距第10层还差3层');
  assert.equal(page.minigameAttempt.chase.kind,'landmark');
  assert.equal(page.minigameAttempt.chase.event,null);
});

test('timed finales charge a life while independent endless losses show a lesson by the score', async t => {
  const f = await fixture(t, { initialSession:null });
  const { page } = f;
  page.startCampaign(f.now());
  for (let i=0;i<19;i++) await f.nextStage();

  function idleLoss(title,score,action) {
    page.update(page.phaseAt + page.cueDuration);
    page.update(page.phaseAt + 4000);
    assert.equal(page.phase,'campaignClear');
    assert.match(page.data.title,title);
    assert.match(page.data.prompt,score);
    assert.match(page.data.right,action);
    const lines = [];
    const ctx = new Proxy({}, {get:(_,key) => key === 'fillText' ? value => lines.push(value) : () => {}});
    page.paintGame(ctx,f.now());
    assert.ok(lines.includes(page.game.endHint(page.roundState)),'the fitted HUD must keep the entire lesson');
    assert.ok(lines.includes(page.data.prompt));
  }
  for(const [offset,lesson] of [[19,/回转牌一亮就点/],[39,/上路来弹/]]) {
    if(page.checkpoint.offset!==offset) {
      page.checkpoint.offset=offset;
      page.enterCampaignStage(f.now());
    }
    const lives=page.lives;
    page.update(page.phaseAt+page.cueDuration);
    page.update(page.phaseAt+4000);
    assert.equal(page.phase,'result');
    assert.equal(page.hit,false);
    assert.equal(page.lives,lives-1);
    assert.equal(page.checkpoint.offset,offset);
    assert.match(page.data.prompt,lesson);
    assert.equal(page.pendingCollectionReward,null);
  }
  page.returnToStart();
  for (const [id,tip,score] of [['endless-descent',/挑战结束.*往左/,/第 1 层.*追平/],
    ['endless-flight',/挑战结束.*去下路/,/2 秒.*追平/]]) {
    page.startCollectedMinigame(id,f.now());
    idleLoss(tip,score,/返回收集/);
    page.playPress(f.now());
    assert.equal(page.phase,'gallery');
    page.startCollectedMinigame(id,f.now());
    page.update(page.phaseAt + page.cueDuration);
    page.askEndlessExit(page.phaseAt + 100);
    page.resolveEndlessExit(page.phaseAt + 200,1);
    assert.equal(page.data.title,'挑战结束','a voluntary exit must not repeat a previous collision');
    page.playPress(f.now());
  }
});

// Drive the native scheduler and inspect the text actually painted. The
// replay labels deliberately never overwrite the saved result in page.data.
function watchReplay(f) {
  const {page}=f, lines=[], pictures=[], writes=[];
  page.context=new Proxy({}, {get:(_,key)=>key==='fillText'?value=>lines.push(value):()=>{}});
  const game=page.game;
  page.game={...game,draw(ctx,p,state,presentation) {
    pictures.push({tick:state.tick,ended:state.ended});
    return game.draw(ctx,p,state,presentation);
  }};
  const record=page.minigames.recordLocal.bind(page.minigames);
  page.minigames.recordLocal=(id,score,owner)=>{
    writes.push([id,score]);
    return record(id,score,owner);
  };
  return {writes,pictures,lines,clear(){lines.length=0;pictures.length=0;}};
}

async function collectedMotor(t,id) {
  const f=await fixture(t,{initialSession:null,animate:true});
  const {page}=f;
  await page.minigames.recordLocal(id,0,page.minigames.captureOwner());
  page.showMinigameGallery(f.now());
  page.startCollectedMinigame(id,f.now());
  f.frame(page.cueDuration);
  assert.equal(page.phase,'playing');
  return f;
}

const collectedFlight=t=>collectedMotor(t,'endless-flight');
const collectedDescent=t=>collectedMotor(t,'endless-descent');

function loseFlight(f) {
  const view=watchReplay(f);
  // The opening volley hits an idle fighter. Seek from real checkpoints.
  playFrames(f,4000);
  assert.equal(f.page.phase,'campaignClear');
  assert.ok(view.lines.some(s=>s.includes('长按回看')));
  assert.deepEqual(view.writes,[['endless-flight',2]]);
  view.clear();
  return view;
}

test('a measured result hold plays at half speed, freezes in background and returns to the same settled result',async t=>{
  const f=await collectedFlight(t), {page}=f, view=loseFlight(f);
  page.replay.suggestion=()=>null; // No safe alternative keeps the continuous half-speed timeline.
  const final=structuredClone(page.roundState), result=page.data.prompt;
  f.down('GlobalHook'); f.advance(649);
  assert.equal(view.pictures.length,0);
  f.advance(1);
  assert.equal(view.pictures.at(-1).tick,page.replay.start);
  assert.ok(view.lines.some(s=>s.includes('失误慢放')));
  f.up('GlobalHook'); f.down(); f.up();
  assert.ok(f.wake(),'the native wakeup tail must not select the gallery');
  view.clear();
  f.frame(1000);
  assert.equal(view.pictures.at(-1).tick,page.replay.start+60);
  const frozen=view.pictures.at(-1).tick;
  page.onHide();
  assert.equal(page.frame,null);
  f.advance(12000);
  assert.equal(f.wake(),false);
  page.onShow();
  assert.equal(view.pictures.at(-1).tick,frozen);
  f.frame(1000);
  assert.equal(view.pictures.at(-1).tick,frozen+60);
  f.frame(Math.ceil((final.tick-view.pictures.at(-1).tick)*1000/60));
  assert.deepEqual(view.pictures.at(-1),{tick:final.tick,ended:final.ended});
  view.clear();
  f.frame(550);
  assert.equal(page.frame,null,'a finished gallery replay stops requesting frames');
  assert.deepEqual(view.pictures,[{tick:final.tick,ended:final.ended}],'return to the frozen collision');
  assert.ok(view.lines.includes(result));
  assert.ok(view.lines.some(s=>s.includes('长按回看')));
  assert.ok(!view.lines.some(s=>s.includes('失误慢放')));
  assert.deepEqual(page.roundState,final);
  assert.equal(page.phase,'campaignClear');
  // Rewatching and leaving midway still return just once.
  assert.ok(f.wake());
  assert.equal(view.pictures.at(-1).tick,page.replay.start);
  f.advance(421); f.down(); f.up(); f.advance(421);
  assert.equal(page.phase,'gallery');
  page.onUnload();
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('a delayed touch wakeup takes precedence over an instantaneous replay contact',async t=>{
  const f=await collectedFlight(t), view=loseFlight(f);
  assert.equal(f.wake('assistant'),false,'unrelated voice commands pass through');
  f.down('GlobalHook'); f.up('GlobalHook');
  f.advance(830);
  assert.equal(f.page.phase,'campaignClear');
  assert.equal(f.wake('assistant'),true);
  assert.ok(view.lines.some(s=>s.includes('失误慢放')));
  f.frame(1100);
  assert.equal(f.page.phase,'campaignClear','the pending result selection was cancelled');
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('only instantaneous raw contacts wait for the voice window on a replayable result',async t=>{
  for(const [code,held,delay] of [['GlobalHook',25,1750],['GlobalHook',26,420],['Enter',0,420]]) {
    const f=await collectedFlight(t), view=loseFlight(f);
    f.down(code); f.advance(held); f.up(code);
    f.advance(delay-1);
    assert.equal(f.page.phase,'campaignClear');
    f.advance(1);
    assert.equal(f.page.phase,'gallery');
    assert.deepEqual(view.writes,[['endless-flight',2]]);
  }
});

test('hide and native double tap cancel pending result input without starting a replay or leaving',async t=>{
  const f=await collectedFlight(t), view=loseFlight(f);
  f.down('GlobalHook'); f.advance(300); f.page.onHide();
  f.advance(3000); f.page.onShow(); f.up('GlobalHook');
  assert.equal(f.wake('assistant'),false);
  f.down('GlobalHook'); f.up('GlobalHook'); blockBack(f,'campaignClear');
  f.advance(2000);
  assert.equal(f.page.phase,'campaignClear');
  assert.deepEqual(view.pictures,[{tick:f.page.roundState.tick,ended:'hit'}],'redraw only the final collision');
  assert.equal(f.page.replayOffset,null);
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('a voluntary exit after actual play offers no replay and still accepts an ordinary raw tap',async t=>{
  const f=await collectedFlight(t), {page}=f, view=watchReplay(f);
  playFrames(f,800);
  assert.ok(f.wake());
  confirmExit(f);
  view.clear();
  page.paint(f.now());
  assert.ok(view.lines.some(s=>s.includes('单击返回收集')));
  assert.ok(!view.lines.some(s=>/回看|慢放/.test(s)));
  f.down(); f.advance(700); f.up();
  assert.ok(f.wake());
  assert.equal(page.phase,'campaignClear');
  assert.equal(view.pictures.length,0);
  f.advance(421); f.down('GlobalHook'); f.up('GlobalHook'); f.advance(421);
  assert.equal(page.phase,'gallery');
  assert.deepEqual(view.writes,[['endless-flight',0]]);
});

test('collected descent replay preserves campaign state and submits its one independent result',async t=>{
  const f=await collectedDescent(t), {page}=f;
  assert.equal(page.game.id,'endless-descent');
  const view=watchReplay(f);
  playFrames(f,4000);
  assert.equal(page.phase,'campaignClear');
  assert.ok(view.lines.some(s=>s.includes('长按回看')));
  const snapshot=()=>structuredClone([page.scoring,page.lives,page.checkpoint,page.campaignMarks,page.stampSheet,page.roundState]);
  const before=snapshot();
  f.down(); f.advance(650); f.up();
  assert.ok(view.lines.some(s=>s.includes('失误慢放')));
  if(page.replayAdvice) {
    f.frame(Math.ceil((page.replayAdvice.tick-page.replay.start)*1000/60));
    assert.ok(view.lines.includes('下次在这里向左转'));
    const plan=page.replayAdvice;
    f.frame(1200+Math.ceil((page.replay.end-plan.tick)*1000/60));
    assert.equal(view.pictures.at(-1).ended,'fall');
    assert.ok(view.lines.includes('原局 · 没接住下一层'));
    f.frame(510);
    assert.ok(view.lines.includes('示范 · 已掉头'));
    f.frame(600+Math.ceil((plan.until-plan.tick)*1000/120));
    assert.equal(view.pictures.at(-1).tick,plan.until);
    assert.ok(!view.pictures.at(-1).ended);
    assert.ok(view.lines.includes('已避开这次失误 · 长按练这段'));
    assert.ok(page.replay.exampleFrame(plan.until).floor>page.roundState.floor);
  }
  view.clear();
  f.frame(10000);
  assert.equal(page.replayOffset,null);
  assert.deepEqual(view.pictures,[{tick:page.roundState.tick,ended:'fall'}]);
  assert.ok(view.lines.some(s=>s.includes('返回收集')));
  assert.deepEqual(snapshot(),before);
  f.down(); f.up(); f.advance(421);
  assert.equal(page.phase,'gallery');
  assert.deepEqual(page.checkpoint,before[2]);
  assert.deepEqual(view.writes,[['endless-descent',1]]);
});

test('a late wakeup from the same still-held temple contact neither escapes nor rewinds the replay',async t=>{
  const f=await collectedFlight(t), view=loseFlight(f);
  f.page.replay.suggestion=()=>null;
  f.down('GlobalHook'); f.advance(650);
  // Still holding after the ordinary release-tail guard has elapsed.
  f.frame(600);
  const tick=view.pictures.at(-1).tick;
  assert.ok(tick>f.page.replay.start);
  assert.equal(f.wake('assistant'),true);
  assert.equal(f.wake('clickAiAssist'),true);
  f.up('GlobalHook');
  f.frame(500);
  assert.equal(view.pictures.at(-1).tick,tick+30);
  assert.equal(f.wake('assistant'),false,'an unrelated later wakeup belongs to the system');
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('the replay HUD shows actual changes of direction only at their recorded times',async t=>{
  const f=await collectedFlight(t), {page}=f;
  const view=watchReplay(f);
  // Switch twice before the first volley so the idle collision is unchanged.
  for(let i=0;i<2;i++) {
    playFrames(f,500); f.down('GlobalHook'); f.up('GlobalHook');
  }
  playFrames(f,3000);
  assert.equal(page.phase,'campaignClear');
  page.replay.suggestion=()=>null;
  assert.ok(f.wake());
  for(const [ms,clicked] of [[980,false],[20,true],[500,false],[500,true],[500,false]]) {
    view.clear();
    f.frame(ms);
    assert.equal(view.lines.some(s=>s.includes('刚才单击')),clicked);
    assert.equal(view.lines.some(s=>s.includes('失误慢放')),!clicked);
  }
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

// Deliver real callbacks registered by queueFrame. Only the wall clock and
// display cadence are controlled. Direct update(time) remains a separate API.
function playFrames(f,ms) {
  while (ms>0 && f.page.phase==='playing') {
    const dt=Math.min(ms,250);
    f.frame(dt);
    ms-=dt;
  }
}

test('RAF campaign descent preserves the first turn across consecutive stalls and input before paint',async t=>{
  const f=await fixture(t,{initialSession:null,animate:true}), {page}=f;
  page.startCampaign(f.now());
  for(let i=0;i<19;i++) await f.nextStage();
  f.frame(page.cueDuration);
  assert.equal(page.game.id,'endless-descent');
  const reference=structuredClone(page.roundState);
  playFrames(f,800);
  assert.equal(page.roundState.tick,96,'250 ms frames still count in full');
  f.frame(1400);
  assert.equal(page.phase,'playing','do not jump from before touchdown to the result');
  assert.equal(page.roundState.tick,99);
  f.frame(251);
  f.frame(136);
  page.game.step(1000/page.duration,reference);
  assert.deepEqual(page.roundState,reference,'each long frame advances 32 ms once');
  assert.match(page.data.prompt,/掉头|回转|往左/);
  f.advance(4500);
  f.down('GlobalHook'); f.up('GlobalHook');
  page.game.tap(1000/page.duration,reference);
  assert.equal(page.phase,'playing');
  assert.deepEqual(page.roundState,reference,'the first event after a stall is a turn at the displayed position');
  assert.equal(page.replay,null,'the standalone replay belongs to the infinite mode');
  playFrames(f,1600);
  page.game.step(2600/page.duration,reference);
  assert.deepEqual(page.roundState,reference);
  assert.ok(page.roundState.floor>=2);
});

test('RAF collected flight keeps a delayed switch, replay and exit score on playable time',async t=>{
  const f=await collectedFlight(t), {page}=f, view=watchReplay(f);
  const reference=structuredClone(page.roundState);
  playFrames(f,2300);
  f.advance(6200);
  f.down('GlobalHook'); f.up('GlobalHook');
  page.game.tap(2.3,reference);
  assert.equal(page.phase,'playing');
  assert.deepEqual(page.roundState,reference);
  assert.equal(page.replay.end,276);
  assert.equal(page.replay.recentTap(276),true);
  playFrames(f,800);
  page.game.step(3.1,reference);
  assert.deepEqual(page.roundState,reference);
  assert.equal(view.pictures.at(-1).tick,372);
  f.advance(10000);
  assert.ok(f.wake());
  assert.equal(page.phase,'endlessExit');
  assert.deepEqual(page.roundState,reference,'opening the exit menu cannot consume an unseen volley');
  assert.equal(page.replay.end,372);
  confirmExit(f);
  assert.deepEqual(view.writes,[['endless-flight',3]]);
  assert.match(page.data.prompt,/3 秒/);
  assert.equal(page.replay,null,'voluntary exits discard the recorder');
});

test('RAF hide and measured hold freeze a stalled flight without losing the first resumed frame',async t=>{
  const f=await collectedFlight(t), {page}=f, view=watchReplay(f);
  playFrames(f,2100);
  const visible=structuredClone(page.roundState);
  f.advance(6000);
  page.onHide();
  assert.equal(page.frame,null);
  f.advance(15000);
  page.onShow();
  assert.deepEqual(page.roundState,visible);
  f.frame(100);
  assert.equal(page.phase,'playing');
  assert.equal(page.roundState.tick,264,'first frame after returning counts exactly 100 ms');
  f.down('GlobalHook');
  f.advance(650);
  f.up('GlobalHook');
  assert.equal(page.phase,'endlessExit');
  assert.equal(page.roundState.tick,264);
  f.advance(9000);
  page.resolveEndlessExit(f.now(),0);
  f.frame(100);
  assert.equal(page.roundState.tick,276,'menu time is excluded exactly once');
  playFrames(f,1500);
  assert.equal(page.phase,'campaignClear');
  assert.deepEqual(view.writes,[['endless-flight',2]]);
  assert.equal(page.replay.end,page.roundState.tick);
  assert.deepEqual(page.replay.frame(page.replay.end),page.roundState);
  assert.ok(page.replay.end>320 && page.replay.end<360);
});

test('RAF short input gaps still advance and direct offline updates retain their full duration',async t=>{
  const f=await collectedFlight(t), {page}=f;
  f.frame(100);
  f.advance(150);
  f.down('GlobalHook'); f.up('GlobalHook');
  assert.equal(page.roundState.tick,30);
  assert.equal(page.replay.recentTap(30),true);
  f.frame(200);
  assert.equal(page.roundState.tick,54,'the input repainted between two otherwise distant frames');

  const offline=await fixture(t,{entries:cache()});
  offline.page.startCollectedMinigame('endless-descent',offline.now());
  offline.page.update(offline.page.phaseAt+offline.page.cueDuration);
  offline.page.update(offline.page.phaseAt+4000);
  assert.equal(offline.page.phase,'campaignClear');
  assert.equal(offline.page.roundState.ended,'fall');
  assert.equal(offline.page.roundState.floor,1);
});

test('review asks for advice only on demand and holds the exact original picture through a dropped frame and sleep',async t=>{
  const f=await collectedFlight(t), {page}=f;
  let queries=0;
  page.replay.suggestion=()=>{ queries++; return {tick:90,tap:true,hint:'试试这时向左转',until:400}; };
  const view=loseFlight(f), final=structuredClone(page.roundState), result=page.data.prompt;
  assert.equal(queries,0);
  f.down(); f.advance(650); f.up();
  assert.equal(queries,1);
  f.frame(1400);
  assert.equal(view.pictures.at(-1).tick,84);
  assert.ok(!view.lines.some(s=>s.includes('下次在这里')));
  view.clear();
  f.frame(1700); // Cross the entire reading window in one callback.
  assert.equal(view.pictures.at(-1).tick,90);
  assert.deepEqual(view.lines,['下次在这里换到下路']);
  assert.ok(!view.lines.some(s=>s.includes('刚才单击')));
  assert.equal(page.data.prompt,result);
  f.frame(600);
  page.onHide(); f.advance(12000); page.onShow();
  f.frame(599);
  assert.equal(view.pictures.at(-1).tick,90);
  view.clear();
  f.frame(501);
  assert.equal(view.pictures.at(-1).tick,120);
  assert.ok(!view.lines.some(s=>s.includes('下次在这里')));
  assert.equal(queries,1);
  // A very late paint must still show the impact, changed action and escape.
  f.frame(10000);
  assert.equal(view.pictures.at(-1).ended,'hit');
  f.frame(10000);
  assert.equal(view.pictures.at(-1).tick,90);
  f.frame(10000);
  assert.equal(view.pictures.at(-1).tick,400);
  f.frame(10000);
  assert.equal(page.replayOffset,null);
  assert.deepEqual(page.roundState,final);
  assert.deepEqual(view.writes,[['endless-flight',2]]);
  // Repeat playback, then dismiss from the still using the normal result key.
  assert.ok(f.wake());
  f.frame(1500);
  assert.equal(view.pictures.at(-1).tick,90);
  f.down(); f.up(); f.advance(421);
  assert.equal(page.phase,'gallery');
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('a hold suggestion and a real recent tap have separate labels',async t=>{
  const f=await collectedFlight(t), {page}=f, view=watchReplay(f);
  for(let i=0;i<2;i++) {
    playFrames(f,500); f.down('GlobalHook'); f.up('GlobalHook');
  }
  playFrames(f,3000);
  assert.equal(page.phase,'campaignClear');
  assert.ok(page.replay.recentTap(120));
  page.replay.suggestion=()=>({tick:120,tap:false,hint:'保持方向',until:page.replay.end+60});
  assert.ok(f.wake());
  view.clear();
  f.frame(2000);
  assert.equal(view.pictures.at(-1).tick,120);
  assert.ok(view.lines.some(s=>s.includes('刚才单击')));
  assert.deepEqual(view.lines,['刚才单击 · 下次在这里先别点']);
  f.frame(1700);
  assert.equal(view.pictures.at(-1).tick,150);
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('the real flight recorder supplies the decision shown on glasses without changing the recorded crash',async t=>{
  const f=await collectedFlight(t), {page}=f, view=loseFlight(f);
  const final=structuredClone(page.roundState);
  assert.ok(f.wake());
  const advice=page.replayAdvice;
  assert.ok(advice);
  f.frame(Math.ceil((advice.tick-page.replay.start)*1000/60));
  assert.equal(view.pictures.at(-1).tick,advice.tick);
  assert.ok(view.lines.includes('下次在这里换到下路'));
  f.frame(1200+Math.ceil((page.replay.end-advice.tick)*1000/60));
  assert.deepEqual(view.pictures.at(-1),{tick:final.tick,ended:final.ended});
  view.clear();
  f.frame(650);
  assert.equal(view.pictures.at(-1).tick,advice.tick);
  assert.ok(view.lines.includes('示范 · 已换道'));
  page.onHide(); f.advance(7000); page.onShow();
  f.frame(100);
  assert.equal(view.pictures.at(-1).tick,advice.tick);
  f.frame(500+Math.ceil((advice.until-advice.tick)*1000/120));
  assert.equal(view.pictures.at(-1).tick,advice.until);
  assert.ok(!view.pictures.at(-1).ended);
  assert.ok(view.lines.includes('已避开这次失误 · 长按练这段'));
  f.frame(1000);
  assert.equal(page.replayOffset,null);
  assert.deepEqual(page.roundState,final);
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

function runTrial(f, act=true) {
  const {page:p}=f, plan=p.replayAdvice;
  let acted=false;
  for(let i=0;i<400 && !p.practice.done;i++) {
    if(act && plan.tap && !acted && p.practice.tick===plan.tick) {
      f.down('GlobalHook'); f.up('GlobalHook');
      f.down(); f.up(); // paired keyboard event for the same contact
      acted=true;
    }
    f.frame(50);
  }
  assert.ok(p.practice.done);
  assert.equal(p.frame,null,'finished practice goes idle');
}

test('flight replay becomes playable, retries the same decision and returns to one unchanged result',async t=>{
  const f=await collectedFlight(t), {page:p}=f, view=loseFlight(f);
  const result=structuredClone(p.roundState), prompt=p.data.prompt;
  assert.ok(f.wake());
  assert.ok(view.lines.some(x=>x.includes('长按练这段')));
  f.frame(500);
  f.down('GlobalHook'); f.advance(650);
  const first=p.practice.tick;
  f.frame(180); f.frame(230); f.frame(210); f.frame(240); f.frame(230);
  assert.equal(p.practice.tick,first,'still holding to enter');
  assert.ok(f.wake('assistant'));
  f.up('GlobalHook'); f.frame(421);
  f.frame(6000);
  assert.equal(p.practice.tick,first,'a stalled frame cannot spend the reading window');
  p.onHide(); f.advance(20000); p.onShow(); f.frame(50);
  assert.equal(p.practice.tick,first);
  runTrial(f,false);
  assert.equal(p.practice.won,false);
  assert.ok(view.lines.some(x=>x.includes('长按再练')));
  f.down(); f.advance(650); f.up(); f.frame(421);
  assert.equal(p.practice.tick,first);
  runTrial(f);
  assert.equal(p.practice.won,true);
  f.down(); f.up(); f.advance(421);
  assert.equal(p.practice,null);
  assert.equal(p.phase,'campaignClear');
  assert.equal(p.data.prompt,prompt);
  assert.deepEqual(p.roundState,result);
  assert.deepEqual(view.writes,[['endless-flight',2]]);
  f.advance(421); f.down(); f.up(); f.advance(421);
  assert.equal(p.phase,'gallery');
});

test('collected descent practice can earn a landing without recording a second score or advancing the campaign',async t=>{
  const f=await collectedDescent(t), {page:p}=f;
  const view=watchReplay(f);
  playFrames(f,4000);
  const result=()=>structuredClone([p.roundState,p.stampSheet,p.scoring,p.lives,p.checkpoint,p.pendingCollectionReward?.id]);
  const before=result();
  f.wake(); f.frame(500);
  f.down('GlobalHook'); f.up('GlobalHook'); f.advance(830);
  assert.ok(f.wake('assistant'));
  f.frame(421);
  runTrial(f);
  assert.ok(p.practice.won);
  assert.ok(view.lines.some(x=>/^接住了第\d+层！$/.test(x)));
  assert.deepEqual(result(),before);
  f.down(); f.up(); f.advance(421);
  assert.equal(p.phase,'campaignClear');
  assert.deepEqual(result(),before);
  f.advance(421); f.down(); f.up(); f.advance(421);
  assert.equal(p.phase,'gallery');
  assert.deepEqual(p.checkpoint,before[4]);
  assert.deepEqual(view.writes,[['endless-descent',1]]);
});

test('holding through the final replay frame still enters practice, holding through a missed turn exits it',async t=>{
  const f=await collectedFlight(t), {page:p}=f, view=loseFlight(f);
  f.wake(); f.frame(500);
  f.frame(10000); // first late paint stops on the advice
  const plan=p.replayAdvice;
  f.frame(1200+Math.ceil((p.replay.end-plan.tick)/.06));
  f.frame(500);
  f.frame(600+Math.ceil((plan.until-plan.tick)/.12));
  f.frame(720);
  f.down(); f.frame(230); assert.equal(p.replayOffset,null);
  f.advance(420); f.up(); f.frame(421);
  for(let i=0;i<200 && p.practice.tick<p.replay.end-12;i++) f.frame(40);
  f.down(); f.frame(200);
  assert.ok(p.practice.done);
  f.advance(450); f.up();
  assert.equal(p.practice,null);
  assert.equal(p.phase,'campaignClear');
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('a successful guided flight offers normal speed, a miss offers guidance again',async t=>{
  const f=await collectedFlight(t), {page:p}=f, view=loseFlight(f);
  f.wake(); f.frame(500); f.wake(); f.frame(421);
  runTrial(f);
  assert.equal(p.practice.nextSpeed,1);
  view.clear();
  f.down(); f.advance(650); f.up(); f.frame(421);
  assert.ok(view.lines.includes('原速练习 · 长按退出'));
  runTrial(f,false);
  assert.ok(!p.practice.won);
  assert.ok(view.lines.some(x=>x.includes('长按练0.75倍速')));
  assert.ok(view.lines.includes('漏了，这里换到下路'));
  assert.equal(view.pictures.at(-1).tick,p.replayAdvice.tick);
  assert.equal(p.practice.tick,p.replay.end,'only the picture returns to the decision');
  view.clear();
  f.down(); f.advance(650); f.up(); f.frame(421);
  assert.ok(view.lines.includes('0.75 倍速 · 圈变白就点'));
  runTrial(f);
  assert.ok(p.practice.won);
  assert.equal(p.practice.nextSpeed,1);
  f.down(); f.advance(650); f.up(); f.frame(421);
  assert.ok(view.lines.includes('原速练习 · 长按退出'));
  assert.equal(f.wake(),true);
  assert.equal(p.practice,null);
  assert.equal(p.phase,'campaignClear');
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('a delayed native wakeup from the last steering contact exits instead of restarting',async t=>{
  const f=await collectedFlight(t), {page:p}=f, view=loseFlight(f);
  f.wake(); f.frame(500); f.wake(); f.frame(421);
  for(let i=0;i<200 && p.practice.tick<p.replay.end-4;i++) f.frame(30);
  f.down('GlobalHook'); f.advance(90); f.up('GlobalHook');
  assert.ok(p.practice.done);
  f.down(); f.up();
  f.advance(830); assert.ok(f.wake('assistant'));
  assert.equal(p.practice,null);
  assert.equal(p.phase,'campaignClear');
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('collection keeps reward totals off the live route, shows them on pause and submits only depth or seconds',async t=>{
  for(const [id,seed,taps,end,score,title,bonus] of [
    ['endless-descent',52,[64,224,332,436,560,656,748,844,940,1032],1048,11,/三尖冠/,'晶石9颗'],
    ['endless-flight',9,[312,540,776],1020,8,/翼星收藏/,'翼星1颗'],
  ]) {
    const f=await fixture(t,{initialSession:null,animate:true}), p=f.page;
    await p.minigames.recordLocal(id,0,p.minigames.captureOwner());
    p.showMinigameGallery(f.now());
    const random=Math.random;
    try {
      Math.random=()=>seed/4294967296;
      p.startCollectedMinigame(id,f.now());
    } finally { Math.random=random; }
    f.frame(p.cueDuration);
    const view=watchReplay(f);
    let last=0;
    for(const tick of [...taps,end]) {
      playFrames(f,(tick-last)*1000/120);
      assert.equal(p.roundState.tick,tick,'fractional frame times must not trigger a false stall');
      last=tick;
      if(tick!==end) p.playPress(f.now());
    }
    assert.equal(p.phase,'playing');
    assert.ok(!view.lines.some(line=>title.test(line)), 'optional rewards must not interrupt steering');
    p.askEndlessExit(f.now());
    assert.match(p.data.left,id==='endless-descent'?/晶石 9/:/翼星 1/);
    const frozen=structuredClone(p.roundState);
    f.advance(3000);
    p.resolveEndlessExit(f.now(),0);
    assert.deepEqual(p.roundState,frozen);
    p.askEndlessExit(f.now());
    p.resolveEndlessExit(f.now(),1);
    assert.equal(p.phase,'campaignClear');
    assert.ok(p.data.prompt.includes(bonus),p.data.prompt);
    assert.match(p.data.prompt,/新纪录/);
    assert.deepEqual(view.writes,[[id,score]]);
    p.onUnload();
  }
});

test('glasses sound a guided turn once, acknowledge one physical tap and celebrate only a safe escape',async t=>{
  const f=await collectedFlight(t), {page:p}=f, view=loseFlight(f);
  const tones=[];
  p.playTone=name=>tones.push(name);
  f.wake(); f.frame(500); f.wake(); f.frame(421);
  for(let i=0;i<150 && p.practice.tick<p.replayAdvice.tick;i++) f.frame(40);
  assert.deepEqual(tones,['step2']);
  p.paint(f.now());
  p.onHide(); f.advance(7000); p.onShow();
  f.frame(40);
  runTrial(f);
  assert.deepEqual(tones,['step2','dash','chime']);
  assert.ok(view.lines.includes('半速 · 圈变白就点'));
  assert.ok(!view.lines.some(x=>/现在点|正在下路|越过上次失误/.test(x)));
  assert.ok(view.lines.includes('飞过了上次撞到的地方！'));
  p.paint(f.now());
  f.down(); f.advance(650); f.up(); f.frame(421);
  runTrial(f,false);
  assert.deepEqual(tones,['step2','dash','chime'],'no coached turn or celebration on a missed full-speed run');
  assert.deepEqual(view.writes,[['endless-flight',2]]);
});

test('returning from flight shows its actual card for a full turn and an immediate tap plays it again',async t=>{
  const f=await collectedFlight(t), {page:p}=f;
  await p.minigames.recordLocal('endless-descent',4,p.minigames.captureOwner());
  const view=loseFlight(f);
  f.down(); f.up(); f.advance(421);
  assert.equal(p.phase,'gallery');
  const card=()=>{
    view.clear();
    p.paint(f.now());
    const visible=p.galleryEntries[p.galleryIndex];
    assert.ok(view.lines.includes(visible.title));
    return visible.id;
  };
  assert.equal(card(),'endless-flight');
  f.advance(2599);
  assert.equal(card(),'endless-flight');
  f.advance(1);
  assert.equal(card(),'endless-descent');
  f.advance(2600);
  assert.equal(card(),'endless-flight');
  f.down(); f.up();
  assert.equal(p.phase,'cue');
  assert.equal(p.game.id,'endless-flight');
  f.frame(p.cueDuration);
  f.down(); f.advance(650); f.up();
  confirmExit(f);
  f.down(); f.up(); f.advance(421);
  assert.equal(p.phase,'gallery');
  assert.equal(card(),'endless-flight');
  f.down(); f.up();
  assert.equal(p.phase,'cue');
  assert.equal(p.game.id,'endless-flight');
  assert.equal(f.calls.begin,0);
});

test('a newly unlocked earlier card cannot steal the press, and a fresh visit keeps collection order',async t=>{
  const f=await fixture(t,{initialSession:null}), p=f.page, owner=p.minigames.captureOwner();
  await p.minigames.recordLocal('endless-flight',2,owner);
  p.showMinigameGallery(f.now());
  assert.equal(p.galleryEntries[p.galleryIndex].id,'endless-flight');
  f.down('GlobalHook'); f.up('GlobalHook');
  f.advance(300);
  await p.minigames.recordLocal('endless-descent',1,owner);
  assert.equal(p.data.left,'已收集 2 个小游戏');
  assert.equal(p.galleryEntries[p.galleryIndex].id,'endless-flight');
  f.advance(1751);
  assert.equal(p.phase,'cue');
  assert.equal(p.game.id,'endless-flight');
  p.showMinigameGallery(f.now());
  assert.equal(p.galleryEntries[p.galleryIndex].id,'endless-descent');
  f.advance(2590);
  p.paint(f.now());
  f.down('GlobalHook');
  f.advance(60);
  p.paint(f.now());
  assert.equal(p.galleryEntries[p.galleryIndex].id,'endless-descent');
  f.up('GlobalHook');
  assert.equal(p.game.id,'endless-descent');
});

test('both collected games draw the full preparation and ignore a contact spanning the start',async t=>{
  for(const [id,caption] of [['endless-descent','等鸭旁白牌亮，再点一下掉头'],['endless-flight','看左侧，双箭头点，双竖线等']]) {
    const f=await fixture(t,{initialSession:null}),p=f.page;
    await p.minigames.recordLocal(id,1,p.minigames.captureOwner());
    p.showMinigameGallery(f.now());
    p.startCollectedMinigame(id,f.now());
    assert.equal(p.phase,'cue');
    const cues=[],lines=[],game=p.game;
    p.game={...game,draw(ctx,progress,state,view){
      cues.push(view.cue);
      return game.draw(ctx,progress,state,view);
    }};
    const ctx=new Proxy({fillText:s=>lines.push(s),measureText:s=>({width:s.length*12})},
      {get:(o,k)=>o[k]??(()=>{})});
    for(const fraction of [0,.5,.99]) {
      lines.length=0;
      p.paintGame(ctx,p.phaseAt+fraction*p.cueDuration);
      assert.deepEqual(lines,[caption]);
      assert.ok(Math.abs(cues.at(-1)-fraction)<1e-6);
    }
    f.down('GlobalHook');
    f.advance(p.cueDuration);
    p.update(f.now());
    p.paintGame(ctx,f.now());
    assert.equal(p.phase,'playing');
    assert.equal(cues.at(-1),null);
    f.up('GlobalHook');
    assert.equal(p.tappedAt,null);
    f.down('GlobalHook'); f.up('GlobalHook');
    assert.equal(p.tappedAt,0);
  }
});

test('live endless boards teach once, acknowledge the safe turn, then leave the sign alone',async t=>{
  for(const id of ['endless-descent','endless-flight']) {
    const f=await fixture(t,{initialSession:null}),p=f.page;
    await p.minigames.recordLocal(id,1,p.minigames.captureOwner());
    p.showMinigameGallery(f.now());
    p.startCollectedMinigame(id,f.now());
    f.advance(p.cueDuration);
    p.update(f.now());
    const descent=id==='endless-descent', lines=[], changes=[];
    const ctx=new Proxy({fillText:s=>lines.push(s),measureText:s=>({width:s.length*12})},
      {get:(o,k)=>o[k]??(()=>{})});
    const s=p.roundState=p.game.create(()=>0);
    for(let tick=0;tick<=(descent?250:850);tick+=5) {
      const at=tick/120;
      p.game.step(at,s);
      if(tick===90 || (descent && tick===170) || (!descent && tick===460)) p.game.tap(at,s);
      assert.ok(!s.ended,id+' '+tick);
      lines.length=0;
      p.paintGame(ctx,p.phaseAt+1000*at);
      assert.ok(lines.length<=1);
      if(changes.at(-1)!==(lines[0]||'')) changes.push(lines[0]||'');
    }
    assert.deepEqual(changes,descent
      ? ['等鸭旁白牌亮，再点一下掉头','保持向左 · 长按可暂停','']
      : ['双箭头点，双竖线等','保持 · 长按可暂停','']);
  }
});
