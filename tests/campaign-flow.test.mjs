import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { campaignDuration, campaignStages, campaignProgressLimit } from '../pages/index/catalog.js';
import { encodeCampaignProgress, campaignMutationPrefix } from '../pages/index/campaign-state.js';
import { freshScore, scoreWin } from '../pages/index/score-run.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
const clone = value => structuredClone(value);
const origin = 'https://campaign-flow.example.test';
const historicalKey = key => /^(?:maya-|leqi-)campaign(?:-|:)/.test(key) && !/^maya-campaign-record(?:-|:)/.test(key);
const session = (id = 'campaign-flow-user') => ({ accessToken: 'campaign-flow-test-token-' + id, deviceBound: true,
  agentDeviceId: 'cid_campaign-flow-test', user: { id, nickname: '战役测试', phoneVerified: true } });
function historicalProgress(offset = 19) {
  let scoring = freshScore();
  for (let index = 0; index < offset; index++) scoring = scoreWin(scoring).state;
  return encodeCampaignProgress({ seed: 20261209, offset, lives: 1, score: scoring.points, scoring });
}

async function loadGame({ entries = new Map(), campaignRandomSource, campaignResponse, initialSession = session(), raf = false, telemetry } = {}) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [], calls = [], storageCalls = [];
  let time = 100, current = initialSession;
  const history = new Map();
  const client = { origin, session: () => current, storedSession: () => current,
    configured: () => false, lockLinkedSession() {},
    async request(path, options) {
      calls.push({ path, options });
      if (path.endsWith('/campaign-record')) {
        const old = history.get(options.token);
        if (options.method !== 'PUT') return { record: old || null };
        const value = { maxCleared: Math.max(old?.maxCleared || 0, options.body.maxCleared),
          maxStageReached: Math.max(old?.maxStageReached || 1, options.body.maxStageReached), updatedAt: new Date().toISOString() };
        history.set(options.token, value); return value;
      }
      if (campaignResponse instanceof Error) throw campaignResponse;
      return campaignResponse;
    } };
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
        createScoreSession: () => scores, getAgentDeviceId: () => current?.agentDeviceId, gameplayTelemetry: telemetry };
      if (name === 'randomRoundSeed' && campaignRandomSource) overrides[name] = () => module[name](campaignRandomSource);
      names.push(name); values.push(overrides[name] ?? module[name]);
    }
  }
  const storage = Object.fromEntries(['getItem', 'setItem', 'removeItem'].map(method => [method, (key, value) => {
    storageCalls.push({ method, key });
    assert.equal(historicalKey(key), false, 'the host must leave every historical campaign cache untouched');
    if (method === 'getItem') return entries.get(key);
    if (method === 'setItem') entries.set(key, value);
    if (method === 'removeItem') entries.delete(key);
  }]));
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  // Only supply the display clock. The page still owns the real animation
  // callback, layout callbacks, update order, painting and cancellation.
  const frames = new Map();
  let serial = 0;
  function request(callback) {
    if (!raf) return 1;
    frames.set(++serial,callback);
    return serial;
  }
  function frameAt(nextTime) {
    time = nextTime;
    for (const [id,callback] of [...frames]) if (frames.delete(id)) callback(time);
  }
  const definition = new Function(...names, 'localStorage', 'performance', 'requestAnimationFrame',
    'cancelAnimationFrame', code)(...values, storage, { now: () => time }, request, id=>frames.delete(id));
  const page = { ...definition, data: { ...definition.data }, setData(value, callback) { Object.assign(this.data, value); callback?.(); } };
  if (!raf) page.queueFrame = () => {};
  page.onLoad({}); page.visible = true;
  page.context = new Proxy({}, { get: (target, key) => target[key] ?? (key === 'measureText'
    ? value => ({ width: String(value).length * 8 }) : () => {}) });
  function updateAt(nextTime) { time = nextTime; page.update(time); }
  function clearStories() {
    for (let guard = 0; page.phase === 'story' && guard < 10; guard++) {
      updateAt(page.phaseAt + page.scene.ms);
      if (page.data.storyContinue) page.playPress(time);
    }
    assert.notEqual(page.phase, 'story');
  }
  function playing() {
    clearStories(); assert.equal(page.phase, 'cue');
    updateAt(page.phaseAt + page.cueDuration); assert.equal(page.phase, 'playing');
  }
  async function start() {
    page.showHome(time);
    await page.startCampaign(time);
    assert.equal(page.data.networkTitle, '');
    assert.equal(page.mode, 'campaign'); clearStories(); await flush();
  }
  async function completeRound(hit = true) {
    playing(); time = page.phaseAt + page.duration * 0.5; page.finishRound(hit, time);
    assert.equal(page.phase, page.game.endless ? 'campaignClear' : 'result'); await flush();
  }
  function continueRound() {
    assert.equal(page.phase, 'result'); updateAt(page.phaseAt + page.resultDuration);
    if (page.phase === 'defeat') page.playPress(time);
    clearStories();
  }
  async function completeStages(count) {
    for (let index = 0; index < count; index++) { await completeRound(); continueRound(); }
  }
  function noCampaignIO() {
    assert.deepEqual(calls.filter(call => call.path.endsWith('/campaign')), [], 'no campaign GET, PUT or pending upload is sent');
    assert.ok(storageCalls.every(({ key }) => !historicalKey(key)));
  }
  return { page, entries, calls, start, playing, updateAt, frameAt, pendingFrame:()=>frames.get(page.frame), completeRound, continueRound, completeStages, clearStories, noCampaignIO,
    now: () => time, setTime(value) { time = value; }, identity(value) { current = value; } };
}

function assertFresh(page) {
  assert.deepEqual(page.campaignMarks, []); assert.deepEqual(page.clearMisses, []); assert.equal(page.stampSheet, null);
  assert.equal(page.checkpoint.offset, 0); assert.equal(page.game.id, campaignStages[0].game.id);
  assert.equal(page.lives, 4); assert.deepEqual(page.scoring, freshScore()); assert.equal(page.isBoss, false);
}

test('gameplay telemetry separates campaign retries and excludes help and background from play time', async () => {
  const events = [];
  let play = false;
  const telemetry = {
    enabled: () => true,
    start(mode) { play = true; events.push(['play', mode]); },
    event(tuple) { if (play) events.push(tuple); },
    finish(reason) { if (play) events.push(['finish', reason]); play = false; },
    checkpoint() {}, flush() {}, suspend() {},
  };
  const host = await loadGame({ initialSession: null, telemetry });
  const { page } = host;
  await host.start();
  host.playing();
  const first = page.phaseAt;
  const gameId = page.game.id;
  const tier = page.roundState.tier;
  const seed = page.roundState.roundSeed;
  page.playPress(first + 100);
  assert.equal(page.phase, 'playing');
  host.setTime(first + 200);
  page.onHide();
  host.setTime(first + 1200);
  page.onShow();
  page.showHelp(first + 1300);
  page.resumeFromHelp(first + 2300);
  page.finishRound(false, first + 2500);
  host.continueRound();
  host.playing();
  const retrySeed = page.roundState.roundSeed;
  const deadline = Math.round(page.duration / 100);
  host.setTime(page.phaseAt + page.duration + 400);
  page.playPress(host.now());
  host.continueRound();
  host.playing();
  const lastSeed = page.roundState.roundSeed;
  page.showHelp(page.phaseAt + 600);
  host.setTime(page.phaseAt + 8000);
  page.returnToStart();

  assert.deepEqual(events, [
    ['play', 0], [1, 1, gameId, 1, tier, 1, seed], [3, 1], [2, 1, 0, 5, 1, 1, 0],
    [1, 2, gameId, 1, tier, 2, retrySeed], [2, 2, 4, deadline, 0, -1, 0],
    [1, 3, gameId, 1, tier, 3, lastSeed], [3, 3], [2, 3, 3, 6, 0, -1, 0], ['finish', 1],
  ]);
});

// These are deliberately realistic, incompatible and pending historical saves.
// Their existence must neither affect the new attempt nor cause cleanup writes.
test('old offset-19, malformed and pending campaign data are never read or changed', async t => {
  for (const response of [
    { revision: 20, state: historicalProgress(), mutationId: campaignMutationPrefix + '0'.repeat(16) },
    { revision: 1, state: { broken: true }, mutationId: 'broken' },
    Object.assign(new Error('missing historical campaign endpoint'), { status: 404 }),
  ]) await t.test(response instanceof Error ? '404' : response.state.offset === 19 ? 'offset19' : 'bad snapshot', async () => {
    const old = JSON.stringify({ confirmed: response, pending: { revision: 19, mutationId: 'a'.repeat(32), state: historicalProgress() } });
    const entries = new Map([
      ['maya-campaign-19-v1:' + origin + ':campaign-flow-user', old],
      ['maya-campaign-v1:' + origin + ':campaign-flow-user', '{bad json'],
      ['leqi-campaign-v2', JSON.stringify(historicalProgress(6))],
    ]);
    const before = [...entries];
    const game = await loadGame({ entries, campaignResponse: response });
    await game.start(); assertFresh(game.page);
    await game.completeRound(); game.continueRound();
    assert.equal(game.page.checkpoint.offset, 1); assert.equal(game.page.scoring.points, 1);
    game.page.onHide(); game.setTime(game.now() + 2000); game.page.onShow();
    game.page.showHelp(game.now()); game.page.returnToStart();
    await game.start(); assertFresh(game.page);
    game.page.onUnload(); await flush(); game.noCampaignIO();
    for (const [key, value] of before) assert.equal(entries.get(key), value, 'historical campaign snapshots stay untouched');
  });
});

test('a saved section resumes its pending story and then the next section after app restart',async()=>{
  const first=await loadGame(),p=first.page;
  await first.start();
  await first.completeStages(19);
  assert.equal(p.game.campaignMotor,true);
  await first.completeRound();
  first.updateAt(p.phaseAt+p.resultDuration);
  assert.equal(p.phase,'story');
  assert.equal(p.checkpoint.offset,20);
  p.onUnload();
  const same=await loadGame({entries:first.entries}),q=same.page;
  await same.start();
  assert.equal(q.phase,'cue');
  assert.equal(q.game.id,'w2-cart');
  assert.equal(q.checkpoint.offset,20);
  assert.equal(q.scoring.points,20);
  assert.equal(q.lives,4);
  assert.equal(q.campaignMarks.length,20);
  q.onUnload();
  const next=await loadGame({entries:first.entries});
  await next.start();
  assert.equal(next.page.phase,'cue');
  assert.equal(next.page.checkpoint.offset,20);
  next.page.onUnload();
});

test('leaving during a success result discards progress before the next entry or restart', async () => {
  const game = await loadGame(); await game.start(); await game.completeStages(5); await game.completeRound();
  assert.equal(game.page.checkpoint.offset, 6);
  game.page.showHelp(game.now() + 10);
  assert.match(game.page.data.title, /6\/120/);
  assert.equal(game.page.data.left, '精准 · ' + game.page.game.precisionTip);
  game.page.returnToStart(); await game.start(); assertFresh(game.page); game.page.onUnload();
  const reopened = await loadGame({ entries: game.entries }); await reopened.start(); assertFresh(reopened.page);
  reopened.page.onUnload(); game.noCampaignIO(); reopened.noCampaignIO();
});

test('failures retry the same stage until the fourth loss, then replay only that section',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start();
  await h.completeStages(25);
  for(let loss=1;loss<=4;loss++) {
    await h.completeRound(false);
    assert.equal(p.checkpoint.offset,25);
    assert.equal(p.lives,4-loss);
    h.continueRound();
    assert.equal(p.checkpoint.offset,loss<4?25:20);
  }
  assert.equal(p.scoring.points,20);
  assert.equal(p.game.id,'w2-cart');
  p.onUnload();
});

test('help and background preserve the same in-memory attempt and randomized layout', async () => {
  const game = await loadGame(); const { page } = game;
  await game.start(); await game.completeStages(6); game.playing();
  const round = page.roundState, layout = clone(round), progress = clone(page.checkpoint), scoring = clone(page.scoring);
  const started = page.phaseAt; game.setTime(started + 100); page.showHelp(game.now());
  page.resumeFromHelp(game.now() + 1000);
  assert.equal(page.phase, 'playing'); assert.equal(page.roundState, round); assert.deepEqual(round, layout);
  assert.equal(page.phaseAt, started + 1000);
  const resumedAt = page.phaseAt; game.setTime(resumedAt + 100); page.onHide();
  game.setTime(resumedAt + 5100); page.onShow();
  assert.equal(page.phase, 'playing'); assert.equal(page.phaseAt, resumedAt + 5000);
  assert.equal(page.roundState, round); assert.deepEqual(round, layout);
  assert.deepEqual(page.checkpoint, progress); assert.deepEqual(page.scoring, scoring);
  page.onUnload(); game.noCampaignIO();
});

test('the finite descent can pause and a fall spends a life without advancing the section',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start(); await h.completeStages(19); h.playing();
  const s=p.roundState,copy=clone(s);
  h.setTime(p.phaseAt+125);
  p.showHelp(h.now());
  assert.equal(p.phase,'help');
  h.setTime(h.now()+1000);
  p.resumeFromHelp(h.now());
  assert.equal(p.phase,'playing');
  assert.equal(p.roundState,s);
  assert.deepEqual(s,copy);
  h.updateAt(p.phaseAt+p.duration);
  assert.equal(p.hit,false);
  assert.equal(p.checkpoint.offset,19);
  assert.equal(p.scoring.points,19);
  assert.equal(p.lives,3);
  h.continueRound();
  assert.equal(p.game.id,'endless-descent');
  assert.equal(p.phase,'cue');
  p.onUnload();
});

test('the host keeps endless update and draw time unbounded without expiry or countdown beeps', async () => {
  const game = await loadGame(); const { page } = game; await game.start(); const id='endless-descent';
  await page.minigames.recordLocal(id,0,page.minigames.captureOwner());
  page.startCollectedMinigame(id,game.now()); game.playing();
  const steps = [], draws = [], rectangles = [];
  page.game = { ...page.game, step(progress) { steps.push(progress); return null; }, failed() { return false; },
    timeout() { assert.fail('the host must not time out an endless game'); }, draw(_ctx, progress) { draws.push(progress); } };
  page.playTone = () => assert.fail('an endless game has no expiring-time beeps');
  game.updateAt(page.phaseAt + 60000); assert.equal(page.phase, 'playing'); assert.deepEqual(steps, [60]);
  const ctx = new Proxy({ fillRect: (...args) => rectangles.push(args) }, { get: (target, key) => target[key] ?? (() => {}) });
  page.paintGame(ctx, page.phaseAt + 150000); assert.deepEqual(draws, [150]);
  assert.deepEqual(rectangles.filter(([, y]) => y >= 83), []); assert.equal(page.checkpoint.offset, 0);
  page.onUnload(); game.noCampaignIO();
});

test('new attempts reroll layouts while paused attempts consume no new random seed', async () => {
  let entropy = 0.05, calls = 0;
  const game = await loadGame({ campaignRandomSource: () => { calls++; return entropy; } });
  const { page } = game; await game.start(); game.playing();
  const first = page.roundState, initial = clone(first); assert.equal(calls, 1);
  const started = page.phaseAt; entropy = 0.95; game.setTime(started + 100); page.showHelp(game.now());
  page.resumeFromHelp(game.now() + 1000); assert.equal(page.roundState, first); assert.deepEqual(first, initial); assert.equal(calls, 1);
  entropy = 0.25; page.finishRound(false, game.now() + 100); game.continueRound();
  assert.notEqual(page.roundState.roundSeed, initial.roundSeed); assert.notEqual(page.roundState.center, initial.center);
  const retried = page.roundState; assert.equal(calls, 2);
  page.showHelp(game.now() + 10); page.returnToStart(); entropy = 0.55; await game.start();
  assertFresh(page); assert.notEqual(page.roundState.roundSeed, retried.roundSeed); assert.equal(calls, 3);
  page.onUnload(); game.noCampaignIO();
});

test('account changes, revocation and binding preserve the same local campaign without uploads', async t => {
  for (const transition of ['foreground frame', 'foreground input', 'background return']) await t.test(transition, async () => {
    const game = await loadGame({ initialSession: transition === 'background return' ? null : session() });
    const { page } = game; await game.start(); await game.completeStages(6); game.playing();
    const checkpoint = clone(page.checkpoint), round = page.roundState, scoring = clone(page.scoring), lives = page.lives;
    page.game = { ...page.game, tap() { return null; }, step() {}, failed() { return false; } };
    if (transition === 'background return') page.onHide();
    game.identity(transition === 'foreground input' ? null : session('another-user'));
    if (transition === 'foreground frame') game.updateAt(game.now() + 20);
    else if (transition === 'foreground input') page.playPress(game.now() + 20);
    else { game.setTime(game.now() + 2000); page.onShow(); }
    assert.equal(page.phase, 'playing'); assert.equal(page.campaignOwner, null);
    assert.deepEqual(page.checkpoint, checkpoint); assert.equal(page.roundState, round);
    assert.deepEqual(page.scoring, scoring); assert.equal(page.lives, lives);
    page.onUnload(); game.noCampaignIO();
    assert.ok(game.calls.every(call => call.path.endsWith('/campaign-record')), 'only independent historical aggregates may sync');
  });
});

test('each week eases into normal speed and retries stretch only the local clock', async () => {
  for (const offset of [0, 20]) {
    const week = campaignStages.slice(offset, offset + 20);
    assert.deepEqual(week.slice(0, 4).map(stage => campaignDuration(stage) / stage.duration), [1.18, 1.12, 1.06, 1]);
    assert.equal(campaignDuration(week[19], 4), 1000);
  }
  const game = await loadGame();
  await game.start();
  const { page } = game;
  const first = campaignStages[0];
  for (let misses = 0; misses <= 3; misses++) {
    assert.equal(page.duration, campaignDuration(first, Math.min(misses, 3)));
    assert.equal(page.roundState.duration, first.duration);
    if (misses === 1) assert.match(page.data.title, /放慢节奏/);
    if (misses >= 2) assert.equal(page.data.title, '准备 · 信封变白，轻点镜腿');
    if (misses === 3) break;
    await game.completeRound(false);
    assert.ok(page.failureHint);
    game.continueRound();
  }
  await game.completeRound();
  game.continueRound();
  assert.equal(page.scoring.points, 1);
  assert.equal(page.duration, campaignDuration(campaignStages[1],0,30));
  assert.equal(page.stageMisses, 0);
  assert.equal(page.openingGuide, null);
  assert.match(page.data.title,/稍慢一点/);
  await game.completeRound();
  game.continueRound();
  assert.equal(page.duration, campaignDuration(campaignStages[2],0,20));
  assert.match(page.data.title,/稍慢一点/);
  await game.completeRound();
  game.continueRound();
  assert.equal(page.duration, campaignDuration(campaignStages[3],0,10));
  assert.match(page.data.title,/渐回原速/);
  await game.completeRound();
  game.continueRound();
  assert.equal(page.duration,campaignDuration(campaignStages[4]));
  assert.equal(page.recovery,0);
  page.onUnload();
});

test('extra time follows clears, while help, a single retry and telemetry keep the real attempt count', async () => {
  const attempts=[];
  const telemetry={
    enabled:()=>true, start(){}, finish(){}, checkpoint(){}, flush(){}, suspend(){},
    event(row) { if(row[0]===1) attempts.push([row[3],row[5]]); },
  };
  const game=await loadGame({telemetry}), {page}=game;
  await game.start();
  for(const hit of [false,false,true]) {
    await game.completeRound(hit);
    game.continueRound();
  }
  const clock=page.duration;
  assert.equal(clock,Math.round(campaignStages[1].duration*1.32));
  page.showHelp(game.now());
  game.setTime(game.now()+1200);
  page.resumeFromHelp(game.now());
  assert.equal(page.duration,clock);
  await game.completeRound(false);
  game.continueRound();
  assert.equal(page.duration,clock,'retry and carried time must not stack');
  assert.equal(page.stageMisses,1);
  assert.equal(page.openingGuide,null);
  await game.completeRound();
  game.continueRound();
  assert.equal(page.duration,Math.round(campaignStages[2].duration*1.16));
  assert.deepEqual(attempts,[[1,1],[1,2],[1,3],[2,1],[2,2]]);
  await game.start();
  assert.equal(page.recovery,0);
  assert.equal(page.duration,campaignDuration(campaignStages[0]));
  page.onUnload();
});

test('a difficult last puzzle cannot leak recovery into a finite mission or beyond the story',async()=>{
  for(const offset of [18,38]) {
    const h=await loadGame(),p=h.page;
    await h.start(); await h.completeStages(offset);
    for(const hit of [false,false,true]) { await h.completeRound(hit); h.continueRound(); }
    assert.equal(p.game.campaignMotor,true);
    assert.equal(p.duration,p.game.minimumDuration);
    assert.equal(p.recovery,0);
    await h.completeRound(); h.continueRound();
    assert.equal(p.checkpoint.offset,offset+2);
    assert.equal(p.lives,4);
    assert.equal(p.recovery,0);
    p.onUnload();
  }
});

test('optional precision is discoverable in help, leaves the normal goal visible and never adds points', async () => {
  const game = await loadGame();
  await game.start();
  const { page } = game;
  game.playing();
  page.showHelp(game.now());
  assert.equal(page.data.title, page.game.title);
  assert.match(page.data.left, /精准/);
  page.resumeFromHelp(game.now());
  page.playPress(page.phaseAt + page.roundState.center * page.duration);
  assert.equal(page.scoring.perfects, 1);
  assert.equal(page.scoring.points, 1);
  game.continueRound();
  await game.completeStages(3);
  game.playing();
  assert.equal(page.data.title, '精准 · ' + page.game.precisionTip);
  assert.equal(page.data.prompt, page.instruction);
  page.onUnload();
});

test('a deliberate retry skips only the explanation and the third attempt marks this seed', async () => {
  const game = await loadGame();
  await game.start();
  const { page } = game;
  await game.completeRound(false);
  page.playPress(page.phaseAt + 300);
  assert.equal(page.phase, 'result');
  page.playPress(page.phaseAt + 500);
  assert.equal(page.phase, 'cue');
  assert.equal(page.lives, 3);
  assert.equal(page.openingGuide, null);
  await game.completeRound(false);
  game.continueRound();
  assert.equal(page.openingGuide.at, page.roundState.center);
  assert.equal(page.data.prompt, page.instruction);
  const state = structuredClone(page.roundState);
  const start = page.phaseAt + 200;
  page.playPress(start);
  assert.equal(page.phase, 'playing');
  assert.equal(page.phaseAt, start);
  assert.match(page.data.title, /信封变白/);
  assert.deepEqual(page.roundState, state, 'skipping the cue never plays an action');
  assert.equal(page.tappedAt, null);
  page.playPress(start + page.openingGuide.at * page.duration);
  assert.equal(page.phase, 'result');
  assert.equal(page.scoring.points, 1);
  game.continueRound();
  assert.equal(page.openingGuide, null);
  assert.equal(page.tappedAt, null);
  page.onUnload();
});

test('an ordinary hit shows the direction of improvement without changing the point or the victory line', async () => {
  for (const [offset, advice] of [[-0.09,/再晚/],[0.09,/再早/]]) {
    const game = await loadGame();
    await game.start();
    game.playing();
    const { page } = game;
    const at = page.phaseAt + (page.roundState.center + offset) * page.duration;
    page.playPress(at);
    assert.equal(page.phase, 'result');
    assert.match(page.data.title, advice);
    assert.equal(page.data.prompt, '谁答应包邮的？！');
    assert.equal(page.scoring.points, 1);
    assert.equal(page.scoring.perfects, 0);
    page.showHelp(at);
    assert.match(page.data.prompt, advice);
    page.resumeFromHelp(at + 100);
    game.continueRound();
    assert.equal(page.precisionNote, null);
    page.onUnload();
  }
});

test('a fractional frame timestamp advances exactly at the result deadline', async () => {
  const game = await loadGame();
  await game.start();
  game.playing();
  const { page } = game;
  // Subtracting this start from the deadline rounds down to 799.9999999999982.
  const at = 15800.123456789;
  page.phaseAt = at - page.roundState.center * page.duration;
  page.playPress(at);
  assert.equal(page.resultDuration, 800);
  reviewClick(game, at + 700);
  game.updateAt(at + 799.99);
  assert.equal(page.phase, 'result');
  game.updateAt(at + 800);
  assert.equal(page.phase, 'cue');
  assert.equal(page.checkpoint.offset, 1);
  page.onUnload();
});

test('glasses play the actual bell order once, pause quietly and leave room for the final echo', async () => {
  const game = await loadGame();
  await game.start();
  const { page } = game;
  await game.completeStages(18);
  const events = [], tracks = [];
  page.playTone = name => events.push(name);
  page.music.setTrack = (track,mix) => tracks.push([track,mix.ducked]);
  game.playing();
  const state = page.roundState;
  const notes = state.expected.map(value => value ? 'high' : 'low');
  assert.deepEqual(events,notes.slice(0,1));
  assert.deepEqual(tracks.at(-1),['workshop',true]);
  const first = page.phaseAt + 100;
  page.showHelp(first);
  page.resumeFromHelp(first+500);
  game.updateAt(page.phaseAt+150);
  assert.deepEqual(events,notes.slice(0,1));
  game.updateAt(page.phaseAt+page.duration*state.reveal*0.6);
  for (const at of page.game.demo(state)) page.playPress(page.phaseAt+at*page.duration);
  assert.equal(page.phase,'result');
  assert.deepEqual(events,[...notes,...notes]);
  game.updateAt(page.phaseAt+210);
  assert.deepEqual(events,[...notes,...notes,'perfect']);
  page.onUnload();
});

test('native sound failures and unavailable output cannot change campaign results', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,'Sound');
  t.after(()=> previous ? Object.defineProperty(globalThis,'Sound',previous) : delete globalThis.Sound);
  const paths = [];
  globalThis.Sound = class {
    constructor(path) { paths.push(path); }
    play() { return Promise.reject(new Error('speaker unavailable')); }
    stop() { throw new Error('speaker stopped'); }
    destroy() { throw new Error('speaker removed'); }
  };
  const game = await loadGame();
  await game.start();
  const { page } = game;
  game.playing();
  const center = page.roundState.center;
  game.updateAt(page.phaseAt+page.duration*(center-0.08));
  page.playPress(page.phaseAt+page.duration*center);
  assert.ok(paths.includes('/assets/cue-pop.wav'));
  assert.ok(paths.includes('/assets/cue-perfect.wav'));
  assert.equal(page.scoring.points,1);
  assert.equal(page.scoring.perfects,1);
  page.onHide();
  page.onUnload();
  await flush();
});

test('a local checkpoint retains earned marks and the attempts needed to earn them',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start();
  await h.completeRound(false); h.continueRound();
  await h.completeStages(20);
  assert.equal(p.campaignMarks.length,20);
  assert.equal(p.clearMisses[0],1);
  const values=clone([p.campaignMarks,p.clearMisses,p.scoring]);
  p.onUnload();
  const next=await loadGame({entries:h.entries}); await next.start();
  assert.deepEqual([next.page.campaignMarks,next.page.clearMisses,next.page.scoring],values);
  next.page.onUnload();
});

test('a market miss settles before the reading deadline and survives a help pause', async () => {
  const host = await loadGame();
  await host.start();
  const {page} = host;
  page.checkpoint = {...page.checkpoint, offset:20};
  page.enterCampaignStage(host.now());
  host.playing();
  const start = page.phaseAt;
  host.updateAt(start + page.duration);
  assert.equal(page.phase,'result');
  assert.equal(page.hit,false);
  assert.ok(page.resultDuration > 650);
  const frames = [];
  page.game = {...page.game, outcome(_ctx,t) { frames.push(t); }};
  const at = page.phaseAt;
  page.paint(at+325);
  assert.equal(frames.at(-1),0.5);
  page.showHelp(at+325);
  page.resumeFromHelp(at+2325);
  page.paint(at+2325);
  assert.equal(frames.at(-1),0.5);
  page.paint(at+2650);
  assert.equal(frames.at(-1),1);
  host.updateAt(page.phaseAt+page.resultDuration-1);
  assert.equal(page.phase,'result');
  page.playPress(host.now());
  assert.equal(page.phase,'cue');
  assert.equal(page.checkpoint.offset,20);
  page.onUnload();
});

test('the glasses restore a second cue through help even if the first tap came after the ideal beat', async () => {
  const host = await loadGame();
  await host.start();
  await host.completeStages(1);
  for (let i=0;i<3;i++) {
    await host.completeRound(false);
    host.continueRound();
  }
  const {page} = host;
  host.playing();
  const [first,second] = page.game.demo(page.roundState);
  const at = page.phaseAt + first*page.duration + 90;
  host.updateAt(at);
  assert.match(page.data.title,/点一下[盖掀]被/);
  page.playPress(at);
  assert.match(page.data.title,/等灯再亮/);
  assert.equal(page.openingGuide.at,second);
  const before=structuredClone(page.roundState);
  page.showHelp(at+30);
  page.resumeFromHelp(at+2030);
  assert.deepEqual(page.roundState,before);
  assert.match(page.data.title,/等灯再亮/);
  const next=page.phaseAt+second*page.duration;
  host.updateAt(next);
  page.playPress(next);
  assert.equal(page.hit,true);
  assert.equal(page.scoring.points,2);
  page.onUnload();
});

test('a new rule gets extra reading time while an immediate retry stays quick', async () => {
  const host = await loadGame();
  await host.start();
  const {page} = host;
  assert.equal(page.cueDuration, 1500);
  await host.completeRound(false);
  host.continueRound();
  assert.equal(page.cueDuration, 520);
  await host.completeRound();
  host.continueRound();
  assert.equal(page.cueDuration, 1500);
  page.onUnload();
});

test('all four memory games keep their answer covered through help until the reveal clock starts', async () => {
  const host = await loadGame();
  await host.start();
  await host.completeStages(15);
  const {page} = host;
  for (let i = 15; i < 19; i++) {
    assert.equal(page.phase, 'cue');
    assert.equal(typeof page.game.prepare, 'function');
    const calls = [], original = page.game, state = structuredClone(page.roundState);
    page.game = {...original, prepare: (_, t) => calls.push(['cover',t]), draw: (_, t) => calls.push(['live',t])};
    const at = page.phaseAt + page.cueDuration / 2;
    page.paint(at);
    page.showHelp(at);
    page.paint(at + 3000);
    assert.deepEqual(calls.at(-1), ['cover',0.5]);
    page.resumeFromHelp(at + 4000);
    page.paint(at + 4000);
    assert.ok(calls.every(([kind]) => kind === 'cover'));
    page.playPress(at + 4010);
    assert.deepEqual(calls.at(-1), ['live',0]);
    assert.equal(page.phaseAt, at + 4010);
    assert.equal(page.tappedAt, null);
    assert.deepEqual(page.roundState, state);
    page.game = original;
    page.finishRound(true, page.phaseAt + page.duration / 2);
    await flush();
    host.continueRound();
  }
  page.onUnload();
});

test('a blocked second knife press keeps the next cut on glasses, including across help', async () => {
  const host = await loadGame();
  await host.start();
  const {page} = host;
  page.checkpoint = {...page.checkpoint, offset:26};
  page.enterCampaignStage(host.now());
  host.clearStories();
  for (let i=0;i<3;i++) {
    await host.completeRound(false);
    host.continueRound();
  }
  host.playing();
  const at = p => page.phaseAt + p * page.duration;
  const press = p => { host.updateAt(at(p)); page.playPress(host.now()); };
  const [first] = page.game.demo(page.roundState);
  press(first);
  // The first cut freezes the sweep until its actual landing tick.
  const second=page.openingGuide.at;
  assert.ok(second>first+0.01);
  press(first+0.01);
  assert.equal(page.ignoredTap,true);
  assert.equal(page.openingGuide.at,second);
  const pause=host.now();
  page.showHelp(pause);
  page.resumeFromHelp(pause+2000);
  assert.match(page.data.title,/等刀再亮/);
  assert.equal(page.openingGuide.at,second);
  press(second);
  assert.equal(page.ignoredTap,false);
  host.updateAt(at(1));
  assert.equal(page.phase,'result');
  assert.equal(page.hit,true);
  assert.equal(page.campaignMarks[26],true);
  page.onUnload();
});

test('a real fall unlocks the independent descent without granting the chapter clear',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start(); await h.completeStages(19); h.playing();
  h.updateAt(p.phaseAt+p.duration);
  assert.equal(p.hit,false);
  assert.equal(p.checkpoint.offset,19);
  assert.equal(p.lives,3);
  assert.ok(p.collectionEntries().some(entry=>entry.id==='endless-descent'));
  assert.equal(p.data.storyContinue,false);
  p.onUnload();
});

function reviewClick(host, time) {
  host.setTime(time);
  const event = { code:'Enter', preventDefault() {} };
  host.page.onKeyDown(event);
  host.page.onKeyUp(event);
}

test('advice length changes reading time while the victory animation finishes and holds at 650 ms', async t => {
  const durations = [];
  for (const length of [1, 15, 60]) {
    const host = await loadGame({ initialSession:null });
    const { page } = host;
    t.after(() => page.onUnload());
    await host.start();
    host.playing();
    const frames = [];
    page.game = { ...page.game, precisionReview:() => '字'.repeat(length), outcome:(_,p) => frames.push(p) };
    const at = page.phaseAt + (page.roundState.center + .09) * page.duration;
    page.playPress(at);
    assert.equal(page.phase, 'result');
    const duration = page.resultDuration;
    durations.push(duration);
    for (const [elapsed, progress] of [[325,.5],[650,1],[duration-1,1]]) {
      host.updateAt(at + elapsed);
      assert.equal(page.phase, 'result');
      page.paint(at + elapsed);
      assert.ok(Math.abs(frames.at(-1) - progress) < 1e-9);
    }
    host.updateAt(at + duration);
    assert.equal(page.phase, 'cue');
    assert.equal(page.checkpoint.offset, 1);
  }
  assert.equal(durations[0], 1600);
  assert.ok(durations[1] > durations[0] && durations[1] < durations[2]);
  assert.equal(durations[2], 2600);
});

test('help and background pause review, then one click advances only to the next cue without another reward', async t => {
  const host = await loadGame({ initialSession:null });
  const { page } = host;
  t.after(() => page.onUnload());
  await host.start();
  host.playing();
  const events = [];
  page.playTone = name => events.push(name);
  const at = 15800.123456789;
  page.phaseAt = at - (page.roundState.center + .09) * page.duration;
  reviewClick(host, at);
  assert.ok(page.precisionNote);
  const settled = () => clone([page.scoring,page.checkpoint,page.campaignMarks,page.lives]);
  const earned = settled();
  const title = page.data.title;
  host.setTime(at + 200);
  page.showHelp(host.now());
  assert.equal(page.data.prompt, page.precisionNote);
  host.setTime(at + 1200);
  page.resumeFromHelp(host.now());
  host.setTime(at + 1400);
  page.onHide();
  host.setTime(at + 6400);
  page.onShow();
  assert.equal(page.phaseAt, at + 6000);
  assert.equal(page.data.title, title);
  reviewClick(host, page.phaseAt + 649.99);
  assert.equal(page.phase, 'result');
  reviewClick(host, page.phaseAt + 650);
  assert.equal(page.phase, 'cue');
  assert.equal(page.game.id, campaignStages[1].game.id);
  assert.equal(page.tappedAt, null);
  assert.equal(page.precisionNote, null);
  assert.deepEqual(settled(), earned);
  assert.equal(events.filter(name => name === 'win').length, 1);
  assert.equal(events.filter(name => name === 'start').length, 1);
});

test('the last bell rings before one reward and keeps its full 900 ms before the descent cue', async t => {
  for (const precise of [true,false]) {
    const host = await loadGame({ initialSession:null });
    const { page } = host;
    t.after(() => page.onUnload());
    await host.start();
    page.checkpoint = { ...page.checkpoint, offset:18 };
    page.enterCampaignStage(host.now());
    host.playing();
    const events = [];
    page.playTone = name => events.push(name);
    const s = page.roundState, taps = page.game.demo(s);
    if (!precise) taps[0] -= .35 * (1-s.open) / (s.length*s.choices);
    for (const p of taps) reviewClick(host, page.phaseAt + p * page.duration);
    assert.equal(page.phase, 'result');
    assert.equal(Boolean(page.precisionNote), !precise);
    assert.equal(events.at(-1), s.expected.at(-1) ? 'high' : 'low');
    const at = page.phaseAt, before = events.length;
    host.updateAt(at + 189);
    assert.equal(events.length, before);
    host.updateAt(at + 210);
    host.updateAt(at + 390);
    reviewClick(host, at + 899.99);
    assert.equal(page.phase, 'result');
    assert.deepEqual(events.slice(before), [precise ? 'perfect' : 'win']);
    if (precise) {
      assert.equal(page.resultDuration, 900);
      host.updateAt(at + 900);
    } else {
      assert.ok(page.resultDuration >= 1600);
      reviewClick(host, at + 900);
    }
    assert.equal(page.phase, 'cue');
    assert.equal(page.game.id, campaignStages[19].game.id);
    assert.equal(page.tappedAt, null);
    assert.deepEqual(events.slice(before), [precise ? 'perfect' : 'win','start']);
  }
});

test('only a changed public instruction restores the long cue, even on guided retries', async () => {
  let seed = 0;
  const host = await loadGame({campaignRandomSource:()=>seed/0x100000000});
  await host.start();
  const {page} = host;
  for (const [number,changed,notice] of [[15,2,/月相/],[16,2,/换位/],[18,1,/灯数/],[27,2,/另一边/],[28,1,/速度/],[29,1,/次数/],[33,2,/领头/],[35,1,/绕钩/]]) {
    page.checkpoint = {...page.checkpoint,offset:number-1};
    page.stageMisses = 0;
    seed = 0;
    page.enterCampaignStage(host.now());
    assert.equal(page.cueDuration,1500);
    const initial = page.instruction;
    host.playing();
    page.prepareRound(host.now());
    assert.equal(page.cueDuration,520);
    seed = changed;
    page.stageMisses = 3;
    page.prepareRound(host.now());
    assert.notEqual(page.instruction,initial);
    assert.match(page.data.title,notice);
    assert.equal(page.cueDuration,1500);
    const state = clone(page.roundState);
    page.showHelp(host.now()+100);
    page.resumeFromHelp(host.now()+1100);
    assert.deepEqual(page.roundState,state);
    assert.match(page.data.title,notice);
    // Abandoning a cue before play does not teach it.
    page.prepareRound(host.now());
    assert.equal(page.cueDuration,1500);
    page.playPress(host.now()+100);
    assert.equal(page.phase,'playing');
    assert.equal(page.tappedAt,directStarts.includes(number)?0:null);
    const observe={16:'跟住藏王冠的盖子',18:'按顺序记住亮暗'};
    if(observe[number]) assert.equal(page.data.title,observe[number]);
    else assert.match(page.data.title,({15:/等整圈变白/,27:/刀|切/,28:/刷/,29:/等回弹/,33:/门牌|放/,35:/卷轴|收/})[number]);
    page.prepareRound(host.now()+101);
    assert.equal(page.cueDuration,1100);
    seed = 0;
    page.prepareRound(host.now()+102);
    assert.equal(page.cueDuration,1500,'returning to the earlier instruction is also a change');
  }
  page.onUnload();
});

function storyKey(page,code,up=false,repeat=false) {
  let consumed=false;
  page[up?'onKeyUp':'onKeyDown']({code,repeat,preventDefault(){consumed=true;}});
  assert.equal(consumed,true,code);
}

test('the opening can be skipped on either frame and only completed stories stay familiar on this page', async () => {
  for (const second of [false,true]) {
    const game=await loadGame(), {page}=game;
    const start=()=>{ page.showHome(game.now()); page.startCampaign(game.now()); };
    start();
    assert.equal(page.data.storyProgress,'1/2');
    assert.match(page.data.right,/单击跳过/);
    // Leaving partway is not the same as having read or skipped the story.
    start();
    assert.equal(page.phase,'story');
    if (second) {
      game.updateAt(page.phaseAt+page.scene.ms);
      assert.equal(page.data.storyProgress,'2/2');
    }
    game.setTime(game.now()+200);
    page.pressStoryCard();
    assert.equal(page.phase,'cue');
    assert.equal(page.phaseAt,game.now());
    assert.equal(page.data.storyProgress,'');
    assertFresh(page);
    start();
    assert.equal(page.phase,'cue');
    assertFresh(page);
    page.onUnload();
  }
});

test('the story contact and its delayed aliases cannot spend the first tap of a round', async () => {
  const game=await loadGame(), {page}=game;
  page.showHome(game.now());
  page.startCampaign(game.now());
  storyKey(page,'GlobalHook');
  assert.equal(page.phase,'cue');
  const initial=page.roundState;
  page.pressStoryCard();
  storyKey(page,'GlobalHook',false,true);
  storyKey(page,'GlobalHook',true);
  game.setTime(game.now()+620);
  storyKey(page,'Enter');
  storyKey(page,'Enter',true);
  storyKey(page,'Backspace');
  storyKey(page,'Backspace',true);
  assert.equal(page.phase,'cue');
  assert.equal(page.roundState,initial);
  assert.equal(page.inputCode,null);
  storyKey(page,'Enter');
  storyKey(page,'Enter',true);
  assert.equal(page.phase,'playing');
  assert.equal(page.tappedAt,null);
  page.onUnload();
});

test('the last story frame requires its own contact and cannot spend the next round input',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start(); await h.completeStages(19); await h.completeRound();
  h.updateAt(p.phaseAt+p.resultDuration);
  assert.equal(p.data.storyProgress,'1/3');
  p.pressStoryCard();
  assert.equal(p.data.storyProgress,'3/3');
  assert.equal(p.data.storyContinue,true);
  assert.match(p.data.storyCard.cta,/21/);
  p.pressStoryCard();
  assert.equal(p.phase,'cue');
  const current=p.roundState;
  p.pressStoryCard();
  assert.equal(p.roundState,current);
  assert.equal(p.tappedAt,null);
  p.onUnload();
});

test('releasing the review key after flight starts cannot steer the player', async t => {
  const host = await loadGame({ initialSession:null });
  const { page } = host;
  t.after(() => page.onUnload());
  await host.start();
  page.checkpoint = { ...page.checkpoint, offset:38 };
  page.enterCampaignStage(host.now());
  host.playing();
  // Find a legal off-centre swat in this layout using the real hit test.
  const start = page.phaseAt;
  let tap;
  for (let i = 1; i < 900; i++) {
    const probe = clone(page.roundState);
    const time = start + i/1000 * page.duration;
    page.game.tap((time-start)/page.duration, probe);
    if (page.game.timeout(probe) && !page.game.perfect(1,probe)) {
      tap = time;
      break;
    }
  }
  assert.ok(tap);
  page.playPress(tap);
  host.updateAt(start + page.duration);
  assert.ok(page.precisionNote);
  host.setTime(page.phaseAt + 650);
  const event = { code:'GlobalHook', preventDefault() {} };
  page.onKeyDown(event);
  assert.equal(page.phase, 'result');
  host.updateAt(host.now()+421);
  assert.equal(page.phase, 'cue');
  assert.equal(page.game.id, campaignStages[39].game.id);
  host.playing();
  const initial = clone(page.roundState);
  page.onKeyUp(event);
  assert.equal(page.phase, 'playing');
  assert.deepEqual(page.roundState, initial);
  assert.equal(page.tappedAt, null);
  assert.equal(page.keyHeld, false);
});

async function framedCampaign(t,offset) {
  const host=await loadGame({raf:true,campaignRandomSource:()=>0.42});
  const {page}=host;
  t.after(()=>page.onUnload());
  await host.start();
  page.checkpoint={...page.checkpoint,offset};
  page.enterCampaignStage(host.now());
  host.frameAt(page.phaseAt+page.cueDuration);
  assert.equal(page.phase,'playing');
  return host;
}

test('RAF keeps normal intervals and advances a stalled campaign by only one visible step', async t => {
  const host=await framedCampaign(t,2);
  const {page}=host;
  const start=host.now();
  host.frameAt(start+250);
  assert.equal(host.now()-page.phaseAt,250);
  host.frameAt(start+501);
  assert.equal(host.now()-page.phaseAt,282);
  host.frameAt(start+517);
  assert.equal(host.now()-page.phaseAt,298);
});

function renderFor(host,ms) {
  const end=host.now()+ms;
  while(host.now()<end) host.frameAt(Math.min(end,host.now()+80));
}

function closeTime(actual,expected) {
  assert.ok(Math.abs(actual-expected)<1e-6,'expected '+expected+', got '+actual);
}

function watchProgress(page) {
  const draw=page.game.draw;
  const painted=[];
  page.game={...page.game, draw(ctx,p,s,view) {
    if(page.phase==='playing') painted.push(p*page.duration);
    return draw.call(this,ctx,p,s,view);
  }};
  return painted;
}

function enterTap(page) {
  const event={code:'Enter',preventDefault(){}};
  page.onKeyDown(event);
  page.onKeyUp(event);
}

test('RAF bubble tap arriving before a delayed frame hits the bubble that was actually shown', async t => {
  const host=await framedCampaign(t,2), {page}=host;
  const painted=watchProgress(page);
  const at=page.game.demo(page.roundState)[0];
  renderFor(host,at*page.duration);
  closeTime(painted.at(-1),at*page.duration);
  host.setTime(host.now()+2500);
  enterTap(page);
  assert.equal(page.phase,'result');
  assert.equal(page.hit,true);
  closeTime(page.finalProgress,at);
  assert.equal(page.scoring.perfects,1);
});

test('RAF memory reveal, help and background resume share one visible clock', async t => {
  const host=await framedCampaign(t,15), {page}=host;
  const painted=watchProgress(page);
  const reveal=page.roundState.reveal*page.duration;
  renderFor(host,reveal-100);
  const before=clone(page.roundState);
  host.frameAt(host.now()+3500);
  assert.equal(page.phase,'playing');
  closeTime(painted.at(-1),reveal-68);
  host.setTime(host.now()+1900);
  page.onKeyUp({code:'Backspace',preventDefault(){}});
  assert.equal(page.phase,'help');
  closeTime(page.helpReturn.diagram.progress*page.duration,reveal-68);
  host.frameAt(host.now()+2700);
  host.setTime(host.now()+1000);
  page.resumeFromHelp(host.now());
  closeTime(painted.at(-1),reveal-68);
  host.frameAt(host.now()+16);
  closeTime(painted.at(-1),reveal-52);

  // Hide arrives first during a different stall. Stale callbacks must not
  // advance the puzzle, and returning must not repay either gap a second time.
  host.setTime(host.now()+1300);
  page.onHide();
  const count=painted.length;
  host.frameAt(host.now()+8000);
  assert.equal(painted.length,count);
  page.onShow();
  closeTime(painted.at(-1),reveal-52);
  host.frameAt(host.now()+16);
  closeTime(painted.at(-1),reveal-36);
  assert.deepEqual(page.roundState,before);
  host.frameAt(host.now()+50);
  closeTime(painted.at(-1),reveal+14);
  const target=page.game.demo(page.roundState)[0];
  renderFor(host,target*page.duration-(reveal+14));
  enterTap(page);
  assert.equal(page.hit,true);
  assert.equal(page.scoring.perfects,1);
});

test('RAF two-tap confirmation preserves ordinary subframe input and charges a stalled interval once', async t => {
  const host=await framedCampaign(t,10), {page}=host;
  const painted=watchProgress(page);
  const [first,second]=page.game.demo(page.roundState);
  renderFor(host,first*page.duration-20);
  host.setTime(host.now()+20);
  enterTap(page);
  assert.equal(page.phase,'playing');
  closeTime(page.tappedAt,first);
  closeTime(painted.at(-1),first*page.duration);
  host.frameAt(host.now()+1400);
  closeTime(painted.at(-1),first*page.duration+32);
  renderFor(host,(second-first)*page.duration-32);
  host.setTime(host.now()+1350);
  enterTap(page);
  closeTime(page.tappedAt,second);
  if(page.phase==='playing') renderFor(host,400);
  assert.equal(page.phase,'result');
  assert.equal(page.hit,true);
  assert.equal(page.scoring.perfects,1);
});

test('offline update still accepts an explicit campaign deadline without animation callbacks', async t => {
  const host=await loadGame(), {page}=host;
  t.after(()=>page.onUnload());
  await host.start();
  host.playing();
  host.updateAt(page.phaseAt+page.duration);
  assert.equal(page.phase,'result');
  assert.equal(page.hit,false);
  assert.equal(page.finalProgress,1);
});

test('RAF late cue starts memory at zero, and a late first live frame still gives the player the reveal', async t => {
  for(const skip of [false,true]) {
    const host=await loadGame({raf:true}), {page}=host;
    t.after(()=>page.onUnload());
    await host.start();
    page.checkpoint={...page.checkpoint,offset:18};
    page.enterCampaignStage(host.now());
    const painted=watchProgress(page);
    host.setTime(page.phaseAt+page.cueDuration+3700);
    if(skip) enterTap(page);
    else host.frameAt(host.now());
    assert.equal(page.phase,'playing');
    assert.equal(page.tappedAt,null);
    closeTime(painted.at(-1),0);
    host.frameAt(host.now()+4000);
    closeTime(painted.at(-1),32);
    assert.equal(page.roundState.completed,0);
    host.frameAt(host.now()+18);
    closeTime(painted.at(-1),50);
  }
});

test('RAF layout and incidental repaint between callbacks cannot expose a future memory pose', async t => {
  const host=await framedCampaign(t,15), {page}=host;
  const painted=watchProgress(page);
  host.frameAt(host.now()+96);
  // Queue the real HUD resize callback ahead of the next simulation frame.
  // A delayed layout callback must redraw the old pose, then the live frame
  // may advance once. Merely checking the last paint would miss a flash.
  page.stopFrame();
  page.data.stageCanvasWidth--;
  page.syncIdentityHeader(true);
  page.paint(host.now());
  assert.ok(page.hudLayoutFrame!=null);
  page.queueFrame();
  host.setTime(host.now()+3000);
  page.paint(host.now());
  closeTime(painted.at(-1),96);
  const n=painted.length;
  host.frameAt(host.now()+1000);
  assert.deepEqual(painted.slice(n).map(Math.round),[96,128]);
  host.frameAt(host.now()+16);
  closeTime(painted.at(-1),144);
});

test('RAF background time nested inside help is excluded once, even if the first resumed input arrives late', async t => {
  const host=await framedCampaign(t,2), {page}=host;
  const painted=watchProgress(page);
  const at=page.game.demo(page.roundState)[0];
  renderFor(host,at*page.duration);
  host.setTime(host.now()+650);
  page.showHelp(host.now());
  const frozen=page.helpReturn.diagram.progress;
  closeTime(frozen,at);
  host.frameAt(host.now()+80);
  page.onHide();
  host.frameAt(host.now()+6000);
  page.onShow();
  host.frameAt(host.now()+200);
  assert.equal(page.phase,'help');
  closeTime(page.helpReturn.diagram.progress,frozen);
  page.resumeFromHelp(host.now());
  closeTime(painted.at(-1),at*page.duration);
  host.setTime(host.now()+1600);
  enterTap(page);
  assert.equal(page.hit,true);
  closeTime(page.finalProgress,at);
});

test('all 38 ordinary stages keep the same verdict, technique, sounds and game state across delayed frames', async () => {
  async function run(stalled,seed) {
    const host=await loadGame({raf:true,campaignRandomSource:()=>seed/0x100000000});
    const {page}=host, results=[];
    try {
      await host.start();
      for (const [offset,stage] of campaignStages.entries()) {
        if (stage.game.endless) continue;
        page.checkpoint={...page.checkpoint,offset};
        page.enterCampaignStage(host.now());
        host.frameAt(page.phaseAt+page.cueDuration);
        const tones=[];
        page.playTone=name=>tones.push(name);
        const taps=page.game.demo(page.roundState).map(p=>Math.round(p*page.duration));
        // Both runs see identical pictures. Every seventh 32 ms frame
        // arrives late in one run, as does the input after a rendered cue.
        let played=0, frames=0;
        while (page.phase==='playing' && played<=page.duration) {
          const step=Math.min(32,(taps[0]??Infinity)-played);
          host.frameAt(host.now()+step+(stalled && step===32 && ++frames%7===0 ? 1800 : 0));
          // A bow or salute can advance the score faster than the wall
          // clock. Follow the displayed cue on both runs.
          played=Math.round(page.playElapsed);
          if (page.phase==='playing' && taps[0]===played) {
            taps.shift();
            if (stalled) host.setTime(host.now()+1300);
            enterTap(page);
          }
        }
        assert.equal(page.phase,'result',stage.game.id);
        assert.equal(page.hit,true,stage.game.id);
        host.frameAt(page.phaseAt+220);
        results.push(clone({id:page.game.id,tones,mark:page.campaignMarks[offset],
          state:page.roundState,progress:page.finalProgress,points:page.scoring.points}));
      }
      assert.equal(results.length,38);
      assert.equal(page.scoring.points,38);
      assert.equal(results.filter(row=>row.mark).length,35);
      return results;
    } finally { page.onUnload(); }
  }
  for (const seed of [2,10]) {
    const delayed=await run(true,seed), normal=await run(false,seed);
    for(const [i,{progress,...rest}] of delayed.entries()){
      const {progress:expected,...other}=normal[i];
      // Subtracting fractional idle time from a long host clock can
      // lose sub-nanoseconds. Compare only those timestamps with a
      // tolerance. All decisions, scores, sounds and layouts stay exact.
      assert.ok(Math.abs(progress-expected)<1e-11,rest.id);
      if(rest.id==='reality-02') {
        const {sockCaughtAt:a,pickOffsets:x,...left}=rest.state;
        const {sockCaughtAt:b,pickOffsets:y,...right}=other.state;
        assert.ok(Math.abs(a-b)<1e-11);
        assert.equal(x.length,y.length);
        x.forEach((v,j)=>v==null || y[j]==null ? assert.equal(v,y[j]) : assert.ok(Math.abs(v-y[j])<1e-11));
        assert.deepEqual({...rest,state:left},{...other,state:right});
      } else if(rest.id==='retro-04') {
        // The cartridge feed also subtracts fractional idle time. Only
        // compare the two clock readings approximately, in their own units.
        const pair=rest.state.pairTiming, expectedPair=other.state.pairTiming;
        assert.ok(Math.abs(pair.start-expectedPair.start)<1e-11);
        assert.ok(Math.abs(pair.elapsed-expectedPair.elapsed)<1e-7);
        const timing={...pair,start:expectedPair.start,elapsed:expectedPair.elapsed};
        assert.deepEqual({...rest,state:{...rest.state,pairTiming:timing}},other);
      } else if(rest.id==='w2-carton' || rest.id==='w2-receipt') {
        const key=rest.id==='w2-carton'?'closed':'pulledAt';
        const {[key]:a,...left}=rest.state,{[key]:b,...right}=other.state;
        assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<1e-11);
        assert.deepEqual({...rest,state:left},{...other,state:right});
      } else assert.deepEqual(rest,other);
    }
  }
});

test('duplicate hide and a cancelled callback delivered after show cannot move the new frame', async t => {
  const host=await framedCampaign(t,15), {page}=host;
  const painted=watchProgress(page);
  host.frameAt(host.now()+120);
  const cancelled=host.pendingFrame();
  host.setTime(host.now()+1700);
  page.onHide();
  host.setTime(host.now()+1500);
  page.onHide();
  host.setTime(host.now()+8000);
  // A synchronous refresh on resume must already see the restored clock.
  const clear=page.avatarSprite.clear;
  page.avatarSprite.clear=()=>{ clear.call(page.avatarSprite); page.paint(host.now()); };
  const before=painted.length;
  page.onShow();
  page.avatarSprite.clear=clear;
  assert.ok(painted.length>=before+2);
  for (const elapsed of painted.slice(before)) closeTime(elapsed,120);
  const current=host.pendingFrame(), count=painted.length;
  host.setTime(host.now()+1100);
  cancelled();
  assert.equal(host.pendingFrame(),current);
  assert.equal(painted.length,count);
  host.frameAt(host.now());
  closeTime(painted.at(-1),152);
});

test('help preserves a late cloth cue and the second tug follows the actual first press',async t=>{
  const host=await loadGame({initialSession:null,campaignRandomSource:()=>0});
  const {page}=host;
  t.after(()=>page.onUnload());
  await host.start();
  page.checkpoint={...page.checkpoint,offset:21};
  page.stageMisses=3;
  page.enterCampaignStage(host.now());
  host.playing();
  const first=page.openingGuide.at;
  host.updateAt(page.phaseAt+first*page.duration+225);
  assert.equal(page.data.title,'点一下，抽布');
  assert.equal(page.openingGuide.at,first);
  const pause=host.now(),guide=clone(page.openingGuide),state=clone(page.roundState);
  page.showHelp(pause);
  page.resumeFromHelp(pause+2300);
  assert.deepEqual(page.openingGuide,guide);
  assert.deepEqual(page.roundState,state);
  assert.equal(page.data.title,'点一下，抽布');
  host.updateAt(page.phaseAt+first*page.duration+275);
  page.playPress(host.now());
  const second=page.openingGuide.at;
  assert.ok(second>first);
  host.updateAt(page.phaseAt+second*page.duration+225);
  page.playPress(host.now());
  host.updateAt(page.phaseAt+page.duration);
  assert.equal(page.hit,true);
  assert.equal(page.scoring.points,1);
});

test('glasses restore a missed action on the fourth attempt, hold it through help, and still require a tap',async t=>{
  for(const level of [11,12,13,23,34]) {
    const host=await loadGame({initialSession:null,campaignRandomSource:()=>7/0x100000000});
    const {page}=host;
    t.after(()=>page.onUnload());
    await host.start();
    page.checkpoint={...page.checkpoint,offset:level-1};
    page.stageMisses=3;
    page.enterCampaignStage(host.now());
    host.playing();
    const at=p=>page.phaseAt+p*page.duration;
    const press=p=>{ host.updateAt(at(p)); page.playPress(host.now()); };
    if(level<13) press(page.openingGuide.at);
    const first=page.openingGuide.at;
    host.updateAt(at(first+.001));
    assert.match(page.data.title,/点|锁住|确认/);
    assert.equal(page.openingGuide.at,first);
    for(let i=1;i<65 && page.openingGuide?.at===first;i++) host.updateAt(at(first+i*.005));
    const next=page.openingGuide.at;
    assert.ok(next>first);
    const nextLabel=page.data.title;
    assert.ok(nextLabel && nextLabel!==page.game.title);
    assert.doesNotMatch(nextLabel,/菱形|白条/);
    const snapshot=clone(page.roundState);
    const pause=host.now();
    page.showHelp(pause);
    page.resumeFromHelp(pause+2100);
    assert.deepEqual(page.roundState,snapshot);
    assert.equal(page.openingGuide.at,next);
    assert.equal(page.data.title,nextLabel);
    assert.equal(page.phase,'playing');
    press(next);
    if(level===13) {
      assert.equal(page.phase,'playing');
      assert.ok(page.openingGuide.at>next);
      press(page.openingGuide.at);
    }
    if(page.phase==='playing') host.updateAt(at(1));
    assert.equal(page.phase,'result');
    assert.equal(page.hit,true);
  }
});

test('failure help holds the complete correction for every ordinary stage without advancing the result', async () => {
  function trace(draw) {
    const commands = [];
    const ctx = new Proxy({}, {
      set(target,key,value) { commands.push([key,value]); target[key]=value; return true; },
      get(target,key) {
        return target[key] ?? ((...args) => {
          for (const n of args) if (typeof n === 'number') assert.ok(Number.isFinite(n),String(key));
          commands.push([key,...args]);
          if (key === 'measureText') return {width:String(args[0]).length*8};
        });
      },
    });
    draw(ctx);
    assert.ok(commands.length);
    return commands;
  }
  let checked = 0;
  for (const [offset,stage] of campaignStages.entries()) {
    if (stage.game.endless) continue;
    const host = await loadGame({initialSession:null,campaignRandomSource:()=>7/0x100000000});
    const {page} = host;
    try {
      await host.start();
      page.checkpoint = {...page.checkpoint,offset};
      page.enterCampaignStage(host.now());
      host.playing();
      const game = page.game;
      const mustWait = !game.demo(page.roundState).length;
      const start = page.phaseAt;
      for (let i=1;i<=101 && page.phase==='playing';i++) {
        host.updateAt(start+page.duration*i/100);
        if (mustWait && i===40 && page.phase==='playing') page.playPress(host.now());
      }
      assert.equal(page.phase,'result',game.id);
      assert.equal(page.hit,false,game.id);
      const saved = () => clone([page.roundState,page.scoring,page.lives,page.checkpoint,page.finalProgress]);
      const before = saved(), at = page.phaseAt, hint = page.failureHint;
      const expected = trace(ctx=>game.outcome(ctx,1,page.roundState,false,page.finalProgress,{reducedMotion:true,resultMarked:true}));
      let paints = 0;
      page.game = {...game,outcome(ctx,t,state,hit,p,view) {
        if (page.phase!=='help') return game.outcome(ctx,t,state,hit,p,view);
        assert.notEqual(state,page.roundState);
        assert.deepEqual([t,hit,p,view?.reducedMotion],[1,false,page.finalProgress,true]);
        assert.deepEqual(trace(canvas=>game.outcome(canvas,t,state,hit,p,view)),expected,game.id);
        paints++;
      }};
      page.showHelp(at+100);
      assert.equal(page.data.prompt,hint,game.id);
      page.paint(at+2200);
      assert.ok(paints>=2,game.id);
      page.resumeFromHelp(at+3100);
      assert.equal(page.phase,'result');
      assert.equal(page.phaseAt,at+3000);
      assert.deepEqual(saved(),before,game.id);
      checked++;
    } finally { page.onUnload(); }
  }
  assert.equal(checked,38);
});

test('early taps and help preserve both opening lessons and the moon precision stamp', async t => {
  for (const offset of [0,1]) {
    const host = await loadGame({initialSession:null,campaignRandomSource:()=>2/0x100000000});
    const {page} = host;
    t.after(()=>page.onUnload());
    await host.start();
    page.checkpoint = {...page.checkpoint,offset};
    page.stageMisses = 3;
    page.enterCampaignStage(host.now());
    host.playing();
    const press = p => {
      host.updateAt(page.phaseAt+p*page.duration);
      page.playPress(host.now());
    };
    const first = page.openingGuide.at;
    press(.02);
    assert.equal(page.ignoredTap,true);
    assert.equal(page.openingGuide.at,first);
    if (offset===1) {
      press(first);
      const second = page.openingGuide.at;
      press(first+.02);
      assert.equal(page.ignoredTap,true);
      assert.equal(page.openingGuide.at,second);
    }
    const next = page.openingGuide.at, pause = host.now();
    page.showHelp(pause);
    assert.equal(page.helpReturn.diagram.duration,page.duration);
    page.resumeFromHelp(pause+2500);
    assert.equal(page.openingGuide.at,next);
    press(next);
    if (page.phase==='playing') host.updateAt(page.phaseAt+page.duration);
    assert.equal(page.hit,true);
    assert.equal(page.lives,4);
    assert.equal(page.scoring.points,1);
    if (offset===0) assert.equal(page.campaignMarks[0],true);
  }
});

test('glasses rebuild a fourth-attempt pipe route after a confirmed connection is disturbed',async t=>{
  const host=await loadGame({initialSession:null,campaignRandomSource:()=>0});
  const {page}=host;
  t.after(()=>page.onUnload());
  await host.start();
  page.checkpoint={...page.checkpoint,offset:7};
  page.stageMisses=3;
  page.enterCampaignStage(host.now());
  host.playing();
  const press=p=>{host.updateAt(page.phaseAt+p*page.duration);page.playPress(host.now());};
  const first=page.openingGuide.at;
  press(first);
  assert.match(page.data.title,/停手/);
  press(first+.02);
  assert.match(page.data.title,/还差3格，点一下/);
  const next=page.openingGuide.at, pause=host.now();
  page.showHelp(pause);
  page.resumeFromHelp(pause+2100);
  assert.equal(page.openingGuide.at,next);
  for(let i=0;i<3;i++) press(page.openingGuide.at);
  host.updateAt(host.now()+700);
  assert.equal(page.phase,'result');
  assert.equal(page.hit,true);
  assert.equal(page.campaignMarks[7],false,'a repaired route clears without the precision stamp');
  assert.equal(page.scoring.points,1);
  assert.equal(page.lives,4);
});

test('glasses recover a premature ship switch and an interrupted charge through help',async t=>{
  for(const offset of [13,14]) {
    const host=await loadGame({initialSession:null,campaignRandomSource:()=>7/0x100000000});
    const {page}=host;
    t.after(()=>page.onUnload());
    await host.start();
    page.checkpoint={...page.checkpoint,offset};
    page.stageMisses=3;
    page.enterCampaignStage(host.now());
    host.playing();
    const press=p=>{host.updateAt(page.phaseAt+p*page.duration);page.playPress(host.now());};
    press(.15);
    if(offset===14) press(.20);
    const repair=page.openingGuide.at, pause=host.now(), title=page.data.title;
    assert.match(title,offset===13?/不同，点一下换/:/续充|接通/);
    page.showHelp(pause);
    page.resumeFromHelp(pause+3200);
    assert.equal(page.openingGuide.at,repair);
    assert.equal(page.data.title,title);
    press(repair);
    const last=page.openingGuide.at;
    assert.ok(last>repair);
    press(last);
    assert.equal(page.openingGuide.at,null);
    host.updateAt(page.phaseAt+page.duration);
    assert.equal(page.phase,'result');
    assert.equal(page.hit,true);
    assert.equal(page.campaignMarks[offset],offset===14);
    assert.equal(page.scoring.points,1);
    assert.equal(page.lives,4);
  }
});

test('glasses keep the third cart push through help and award an ordinary clear',async t=>{
  const host=await loadGame({initialSession:null,campaignRandomSource:()=>0});
  const {page}=host;
  t.after(()=>page.onUnload());
  await host.start();
  page.checkpoint={...page.checkpoint,offset:20};
  page.stageMisses=3;
  page.enterCampaignStage(host.now());
  host.playing();
  const press=p=>{host.updateAt(page.phaseAt+p*page.duration);page.playPress(host.now());};
  press(.01);
  press(.51);
  const next=page.openingGuide.at, pause=host.now();
  assert.ok(next>.51);
  page.showHelp(pause);
  page.resumeFromHelp(pause+2100);
  assert.equal(page.openingGuide.at,next);
  press(next);
  host.updateAt(page.phaseAt+page.duration);
  assert.equal(page.hit,true);
  assert.equal(page.scoring.points,1);
  assert.equal(page.lives,4);
  assert.equal(page.campaignMarks[20],false);
});

test('glasses keep coaching after a late dough rescue or a delayed first breath',async t=>{
  for(const offset of [25,29]) {
    const host=await loadGame({initialSession:null,campaignRandomSource:()=>7/0x100000000});
    const {page}=host;
    t.after(()=>page.onUnload());
    await host.start();
    page.checkpoint={...page.checkpoint,offset};
    page.stageMisses=3;
    page.enterCampaignStage(host.now());
    host.playing();
    const press=p=>{host.updateAt(page.phaseAt+p*page.duration);page.playPress(host.now());};
    press(offset===25?.24:page.openingGuide.at+300/page.duration);
    const next=page.openingGuide.at, pause=host.now();
    page.showHelp(pause);
    page.resumeFromHelp(pause+2100);
    assert.equal(page.openingGuide.at,next);
    press(next+45/page.duration);
    assert.ok(page.openingGuide.at>next);
    press(page.openingGuide.at);
    host.updateAt(page.phaseAt+page.duration);
    assert.equal(page.hit,true);
    assert.equal(page.scoring.points,1);
    assert.equal(page.lives,4);
    assert.equal(page.campaignMarks[offset],offset===29);
  }
});

test('late-market guides survive glasses help after missed passes, a wrong turn or a delayed release',async t=>{
  for(const [offset,seed,first,steps,precise] of [
    [30,0,null,2,true],[31,4,.03,3,false],[32,7,.18,2,true],[34,14,null,3,true],
  ]) {
    const host=await loadGame({initialSession:null,campaignRandomSource:()=>seed/0x100000000});
    const {page}=host;
    t.after(()=>page.onUnload());
    await host.start();
    page.checkpoint={...page.checkpoint,offset};
    page.stageMisses=3;
    page.enterCampaignStage(host.now());
    host.playing();
    const advance=p=>host.updateAt(page.phaseAt+p*page.duration);
    const press=p=>{advance(p);page.playPress(host.now());};
    if(first!=null) press(first);
    else {
      const missed=page.openingGuide.at;
      for(let p=missed+.01;p<1 && !(page.openingGuide?.at>missed);p+=.01) advance(p);
      assert.ok(page.openingGuide?.at>missed,'return '+offset);
    }
    const next=page.openingGuide.at, pause=host.now();
    page.showHelp(pause);
    page.resumeFromHelp(pause+2100);
    assert.equal(page.openingGuide.at,next);
    for(let i=0;i<steps;i++) {
      assert.ok(page.openingGuide?.at>0,'guide '+offset+' step '+i);
      press(page.openingGuide.at);
    }
    advance(1);
    assert.equal(page.hit,true);
    assert.equal(page.scoring.points,1);
    assert.equal(page.lives,4);
    assert.equal(page.campaignMarks[offset],precise);
  }
});

test('the last four real recoveries survive help, earn one stamp each and enter flight without a stray press',async t=>{
  for(const [offset,seed,count] of [[35,5,1],[36,42,1],[37,0,2],[38,0,1]]) {
    const host=await loadGame({initialSession:null,campaignRandomSource:()=>seed/0x100000000});
    const {page}=host;
    t.after(()=>page.onUnload());
    await host.start();
    page.checkpoint={...page.checkpoint,offset};
    page.stageMisses=3;
    page.enterCampaignStage(host.now());
    host.playing();
    const advance=p=>host.updateAt(page.phaseAt+p*page.duration);
    const press=p=>{advance(p);page.playPress(host.now());};
    const first=page.openingGuide.at;
    if(offset===38) {
      press(first+.10);
      press(first+.12);
      assert.equal(page.ignoredTap,true);
      assert.equal(page.roundState.taps,1);
    } else {
      for(let p=first+.01;p<1 && !(page.openingGuide?.at>first);p+=.01) advance(p);
    }
    const next=page.openingGuide.at, pause=host.now();
    assert.ok(next>first);
    page.showHelp(pause);
    page.resumeFromHelp(pause+3100);
    assert.equal(page.openingGuide.at,next);
    for(let i=0;i<count;i++) press(page.openingGuide.at);
    advance(1);
    assert.equal(page.hit,true);
    assert.equal(page.scoring.points,1);
    assert.equal(page.lives,4);
    assert.equal(page.campaignMarks[offset],true);
    if(offset===38) {
      host.continueRound();
      host.playing();
      assert.equal(page.game.id,'endless-flight');
      assert.equal(page.roundState.lane,0);
      assert.equal(page.tappedAt,null);
      assert.equal(page.scoring.points,1);
    }
  }
});

test('the next instruction first appears over its own board',async()=>{
  const host=await loadGame({initialSession:null,campaignRandomSource:()=>0});
  const {page}=host;
  await host.start();
  await host.completeStages(3);
  await host.completeRound();
  const lines=[];
  page.context.fillText=value=>lines.push(value);
  page.paint(host.now());
  assert.deepEqual(lines,[page.data.prompt]);
  lines.length=0;
  host.continueRound();
  assert.equal(page.cueDuration,600);
  assert.ok(lines.includes('双灯齐亮就点'));
  await host.completeRound(false);
  lines.length=0;
  page.paint(host.now()+449);
  assert.ok(!lines.some(x=>x.includes('单击重试')));
  page.paint(host.now()+450);
  assert.ok(lines.some(x=>x.includes('单击重试')));
  host.continueRound();
  assert.equal(page.cueDuration,520);
  page.onUnload();
});

test('glasses keep the same observation task through help for opposite badge answers',async t=>{
  for (const seed of [0,2]) {
    const host=await loadGame({initialSession:null,campaignRandomSource:()=>seed/0x100000000});
    const {page}=host;
    t.after(()=>page.onUnload());
    await host.start();
    page.checkpoint={...page.checkpoint,offset:16};
    page.stageMisses=3;
    page.enterCampaignStage(host.now());
    assert.deepEqual(reviewFrame(page,host.now()).lines,['记左右，选同一张或换过了']);
    assert.equal(page.cueDuration,850);
    host.playing();
    const s=page.roundState,reveal=s.checkAt*page.duration;
    assert.equal(s.badgeCorrect,seed===0?'same':'different');
    assert.deepEqual(s.badgeOrder,['different','same']);
    host.updateAt(page.phaseAt+reveal-1);
    const waiting=reviewFrame(page,host.now());
    assert.deepEqual(waiting.lines,['等下一张']);
    const pause=host.now();
    page.showHelp(pause);
    assert.equal(page.helpReturn.diagram.progress,(reveal-1)/page.duration);
    page.resumeFromHelp(pause+2100);
    assert.deepEqual(reviewFrame(page,host.now()+2100),waiting);
    host.updateAt(page.phaseAt+reveal+1);
    assert.deepEqual(reviewFrame(page,host.now()).lines,['换过了？符合就点']);
    host.updateAt(page.phaseAt+page.game.demo(s)[0]*page.duration);
    page.playPress(host.now());
    assert.equal(page.hit,true);
    assert.equal(s.badgePick,s.badgeCorrect);
  }
});

test('only a previously cleared stage gets extra draws on a fresh campaign visit',async t=>{
  const seeds=[0,1,2,3,4];
  const host=await loadGame({initialSession:null,campaignRandomSource:()=>seeds.shift()/0x100000000});
  const {page}=host;
  t.after(()=>page.onUnload());
  await host.start();
  assert.equal(page.roundState.roundSeed,0);
  await host.completeRound();
  page.showHome(host.now());
  await host.start();
  // Both candidates 1 and 2 repeat side 0. The last chance uses the other.
  assert.equal(page.roundState.roundSeed,3);
  assertFresh(page);
  await host.completeRound(false);
  host.continueRound();
  assert.equal(page.roundState.roundSeed,4,'retry keeps its independent draw');
  assert.deepEqual(seeds,[]);
  host.noCampaignIO();
});

test('the transition story waits in foreground time and stays at the departure card',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start(); await h.completeStages(19); await h.completeRound();
  h.updateAt(p.phaseAt+p.resultDuration);
  assert.equal(p.data.storyProgress,'1/3');
  h.setTime(p.phaseAt+800);
  p.onHide(); h.setTime(h.now()+10000); p.onShow();
  assert.equal(p.data.storyProgress,'1/3');
  h.updateAt(p.phaseAt+p.scene.ms);
  assert.equal(p.data.storyProgress,'2/3');
  p.pressStoryCard();
  assert.equal(p.data.storyProgress,'3/3');
  h.updateAt(h.now()+10000);
  assert.equal(p.phase,'story');
  p.pressStoryCard();
  assert.equal(p.phase,'cue');
  assert.equal(p.game.id,'w2-cart');
  p.onUnload();
});

test('a delayed firmware alias cannot skip the departure card after a story tap',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start(); await h.completeStages(19); await h.completeRound();
  h.updateAt(p.phaseAt+p.resultDuration);
  p.pressStoryCard();
  assert.equal(p.data.storyProgress,'3/3');
  p.onKeyDown({code:'Enter',preventDefault(){}});
  p.onKeyUp({code:'Enter',preventDefault(){}});
  assert.equal(p.phase,'story');
  h.setTime(h.now()+1000);
  p.pressStoryCard();
  assert.equal(p.phase,'cue');
  assert.equal(p.checkpoint.offset,20);
  p.onUnload();
});

test('market opening catches a rushed push through pause, preserves life and gives only an ordinary stamp',async t=>{
  const host=await loadGame({initialSession:null,campaignRandomSource:()=>0});
  const {page}=host;
  t.after(()=>page.onUnload());
  await host.start();
  page.checkpoint={...page.checkpoint,offset:20};
  page.enterCampaignStage(host.now());
  host.playing();
  const lives=page.lives, points=page.scoring.points;
  const [first,second]=page.game.demo(page.roundState);
  const at=p=>page.phaseAt+p*page.duration;
  const press=p=>{host.updateAt(at(p));reviewClick(host,host.now());};
  press(first);
  press(first+.1);
  assert.equal(page.phase,'playing');
  assert.equal(page.ignoredTap,true);
  host.updateAt(at(first+.12));
  assert.match(page.data.prompt,/再抢会洒/);
  const saved=clone(page.roundState), paused=host.now();
  page.showHelp(paused);
  page.resumeFromHelp(paused+4000);
  assert.deepEqual(clone(page.roundState),saved);
  press(second);
  host.updateAt(at(second+.15));
  assert.equal(page.phase,'result');
  assert.equal(page.hit,true);
  assert.equal(page.lives,lives);
  assert.equal(page.scoring.points,points+1);
  assert.equal(page.campaignMarks[20],false);
  assert.match(page.precisionNote,/抢早/);
  assert.equal(page.showAdvice,true);
  host.continueRound();
  assert.equal(page.game.id,'w2-cloth');
  assert.equal(page.cueDuration,1220);
});

test('glasses offer one follow-up only after reaching the previous sticking point, including across help',async()=>{
  const host=await loadGame(), {page}=host;
  await host.start();
  await host.completeStages(1);
  host.playing();
  page.playPress(page.phaseAt+page.game.demo(page.roundState)[0]*page.duration);
  host.updateAt(page.phaseAt+page.duration);
  assert.equal(page.hit,false);
  host.continueRound();
  assert.equal(page.openingGuide,null);
  host.playing();
  const [a,b]=page.game.demo(page.roundState);
  const first=page.phaseAt+a*page.duration;
  page.playPress(first);
  assert.equal(page.openingGuide.at,b);
  assert.match(page.data.title,/等灯再亮/);
  page.showHelp(first+20);
  page.resumeFromHelp(first+2020);
  assert.equal(page.openingGuide.at,b);
  page.playPress(page.phaseAt+b*page.duration);
  assert.equal(page.hit,true);
  host.continueRound();
  assert.equal(page.beatSupport,null);
  page.onUnload();
});

test('finishing the final ticket allows a clean new campaign',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start(); await h.completeStages(120);
  assert.equal(p.phase,'campaignClear');
  assert.equal(p.scoring.points,120);
  assert.equal(p.stampSheet.week,6);
  assert.match(p.data.title,/120 关/);
  p.playPress(h.now());
  assert.equal(p.phase,'ready');
  await h.start();
  assertFresh(p);
  p.onUnload();
});

test('same player can refresh credentials but switching players discards ticket comparisons',async()=>{
  const h=await loadGame(), {page:p}=h;
  await h.start(); await h.completeStages(19); await h.completeRound(false);
  const book=p.returnBook;
  p.onHide(); h.identity({...session(),accessToken:'rotated'}); p.onShow();
  assert.equal(p.returnBook,book);
  p.onHide(); h.identity(session('another-user')); p.onShow();
  assert.equal(p.returnBook,null); assert.equal(p.returnGoal,null);
  p.onUnload();
});

function reviewKey(page,code='Backspace') {
  const e={code,preventDefault(){}};
  page.onKeyDown(e); page.onKeyUp(e);
}

async function settledMail(t,kind) {
  const h=await framedCampaign(t,0), p=h.page;
  if(kind==='last') p.lives=1;
  h.setTime(p.phaseAt+p.duration*(p.roundState.center+(kind==='advice' ? .09 : 0)));
  p.finishRound(kind==='advice'||kind==='perfect',h.now());
  assert.equal(p.phase,'result');
  return h;
}

test('raw contact protects the ending across auto advance, including a perfect win and the last life',async t=>{
  for(const kind of ['perfect','advice','last']) for(const releaseOnly of [false,true]) {
    const h=await settledMail(t,kind),p=h.page;
    const snapshot=()=>clone([p.roundState,p.checkpoint,p.lives,p.scoring,p.campaignMarks]);
    const before=snapshot();
    h.setTime(p.phaseAt+p.resultDuration-12);
    reviewKey(p,'GlobalHook');
    h.frameAt(h.now()+180);
    assert.equal(p.phase,'result',kind);
    if(releaseOnly) p.onKeyUp({code:'Backspace',preventDefault(){}});
    else reviewKey(p);
    assert.equal(p.phase,'help');
    assert.equal(p.resultContact,null);
    reviewKey(p);
    assert.ok(p.helpReturn.example);
    reviewKey(p,'Enter');
    assert.equal(p.phase,'result');
    h.frameAt(h.now()+14);
    assert.equal(p.phase,kind==='last'?'defeat':'cue');
    assert.deepEqual(kind==='last'?snapshot():snapshot().slice(1),kind==='last'?before:before.slice(1));
    assert.equal(p.tappedAt,null);
  }
});

test('paired Enter cannot upgrade an early raw contact or skip the double-tap window',async t=>{
  for(const [kind,gate] of [['miss',450],['advice',650]]) for(const early of [false,true]) {
    const h=await settledMail(t,kind),p=h.page;
    p.inputCode='Enter';
    const at=p.phaseAt+gate-(early?1:0);
    h.setTime(at);
    reviewKey(p,'GlobalHook');
    h.setTime(at+20);
    reviewKey(p,'Enter');
    h.frameAt(at+419);
    assert.equal(p.phase,'result');
    h.frameAt(at+421);
    assert.equal(p.phase,early?'result':'cue',kind);
    assert.equal(p.inputCode,'Enter');
    if(!early) assert.equal(p.tappedAt,null);
  }
});

test('both raw contacts can precede the native double tap without moving the checkpoint twice',async t=>{
  const h=await settledMail(t,'advice'),p=h.page,stage=p.checkpoint.offset;
  h.setTime(p.phaseAt+p.resultDuration-10);
  reviewKey(p,'GlobalHook');
  reviewKey(p,'Enter');
  h.frameAt(h.now()+350);
  reviewKey(p,'GlobalHook');
  h.frameAt(h.now()+120);
  assert.equal(p.phase,'result');
  reviewKey(p);
  assert.equal(p.phase,'help');
  assert.equal(p.helpReturn.phase,'result');
  assert.equal(p.checkpoint.offset,stage);
});

test('a raw notification alone never skips for an Enter-only player, or turns hidden advice into a shortcut',async t=>{
  const h=await settledMail(t,'advice'),p=h.page;
  p.inputCode='Enter';
  h.setTime(p.phaseAt+660);
  reviewKey(p,'GlobalHook');
  h.frameAt(h.now()+421);
  assert.equal(p.phase,'result');
  assert.equal(p.inputCode,'Enter');
  assert.ok(p.resultSkipReady(h.now()));
  p.showAdvice=false;
  assert.ok(p.precisionNote);
  assert.equal(p.resultSkipReady(h.now()),false);
  reviewKey(p,'Enter');
  assert.equal(p.phase,'result');
  h.frameAt(p.phaseAt+p.resultDuration);
  assert.equal(p.phase,'cue');
});

test('sleep cancels a pending result click and ignores background time',async t=>{
  for(const kind of ['miss','advice']) {
    const h=await settledMail(t,kind),p=h.page;
    h.setTime(p.phaseAt+680);
    reviewKey(p,'GlobalHook');
    assert.ok(p.resultContact.skip);
    p.onHide(); h.setTime(h.now()+30000); p.onShow();
    assert.equal(p.resultContact,null);
    h.frameAt(h.now()+421);
    assert.equal(p.phase,'result');
    h.frameAt(p.phaseAt+p.resultDuration+1);
    assert.equal(p.phase,'cue');
  }
});

test('all 38 settled boards can show the selected layout again after the checkpoint moves',async()=>{
  let draws=0;
  const h=await loadGame({campaignRandomSource:()=>((++draws*37)%101)/101}), p=h.page;
  await h.start();
  for(const {game:originalGame} of campaignStages) {
    h.playing();
    const game=p.game;
    assert.equal(game.id,originalGame.id);
    if(game.campaignMotor) {
      p.finishRound(true,h.now());
      h.continueRound();
      continue;
    }
    const seed=p.roundState.roundSeed, plan=game.demo(clone(p.roundState));
    const duration=p.duration, logic=p.roundState.duration;
    p.finishRound(true,p.phaseAt+duration/2);
    const endingFrame=reviewFrame(p,h.now());
    const at=p.phaseAt, before=clone([p.checkpoint,p.scoring,p.campaignMarks,p.lives,p.roundState,p.showAdvice]);
    h.setTime(at+100);
    reviewKey(p);
    assert.equal(p.phase,'help');
    assert.match(p.data.helpSingleHint,/双击看示范/);
    assert.ok(!p.helpReturn.example);
    const original=p.helpReturn.diagram, entropy=draws;
    const frozen=reviewFrame(p,h.now());
    assert.deepEqual(frozen.geometry,endingFrame.geometry,game.id);
    assert.equal(frozen.lines.length,2,game.id);
    assert.match(frozen.lines[0],/双击看示范/);
    let seen=0;
    p.game={...game,demo(s){
      seen++;
      assert.equal(s.roundSeed,seed);
      assert.equal(s.duration,logic);
      assert.deepEqual(game.demo(s),plan);
      return [...plan];
    }};
    reviewKey(p);
    assert.equal(seen,1);
    const demoFrame=reviewFrame(p,h.now());
    assert.deepEqual(demoFrame.geometry,endingFrame.geometry,game.id);
    assert.equal(demoFrame.lines.length,2,game.id);
    assert.match(demoFrame.lines[0],/双击看原局/);
    assert.match(p.data.helpSingleHint,/双击看原局/);
    const e=p.helpReturn.example;
    for(let i=0;i<180&&!e.done;i++) {h.setTime(h.now()+150);p.paint(h.now());}
    assert.ok(e.done && e.won,game.id);
    assert.equal(draws,entropy);
    reviewKey(p);
    assert.equal(p.helpReturn.example,null);
    assert.equal(p.helpReturn.diagram,original);
    reviewKey(p,'Enter');
    assert.equal(p.phase,'result');
    assert.equal(h.now()-p.phaseAt,100);
    assert.deepEqual([p.checkpoint,p.scoring,p.campaignMarks,p.lives,p.roundState,p.showAdvice],before);
    h.continueRound();
  }
  h.noCampaignIO(); p.onUnload();
});

test('a failed result freezes on double-tap down, and its example excludes sleep, stalled and duplicate frames',async()=>{
  const h=await loadGame({raf:true}), p=h.page;
  await h.start(); h.playing();
  p.finishRound(false,h.now());
  const at=p.phaseAt, lives=p.lives, misses=p.stageMisses, delay=p.resultDuration;
  const event={code:'Backspace',preventDefault(){}};
  h.setTime(at+delay-10);
  p.onKeyDown(event);
  h.frameAt(h.now()+120);
  p.onKeyUp(event);
  assert.equal(p.phase,'help');
  assert.ok(!p.helpReturn.example);
  p.onKeyUp(event); // release-only firmware
  const e=p.helpReturn.example;
  h.frameAt(h.now()+60);
  const first=e.progress;
  assert.ok(first>0);
  p.paint(h.now());
  assert.equal(e.progress,first);
  p.onHide(); h.setTime(h.now()+24000); p.onShow();
  assert.equal(e.progress,first);
  h.frameAt(h.now()+60);
  assert.ok(e.progress>first);
  const second=e.progress;
  h.frameAt(h.now()+8000);
  assert.ok(e.progress>=second && e.progress-second<.02);
  reviewKey(p,'Enter');
  assert.equal(p.phase,'result');
  assert.equal(h.now()-p.phaseAt,delay-10);
  h.frameAt(h.now()+12);
  assert.equal(p.phase,'cue');
  assert.equal(p.lives,lives); assert.equal(p.stageMisses,misses);
  assert.deepEqual(p.exampleHistory,{count:0,taps:[]});
  p.onUnload();
});

test('help never previews a live answer, and only the current question keeps bounded contact times',async()=>{
  const h=await loadGame(), p=h.page;
  await h.start(); await h.completeStages(6);
  for(const phase of ['cue','playing']) {
    if(phase==='playing') h.playing();
    reviewKey(p); reviewKey(p);
    assert.equal(p.data.helpSingleHint,'单击继续本局');
    assert.ok(!p.helpReturn.example);
    reviewKey(p,'Enter');
    assert.equal(p.phase,phase);
  }
  for(let i=0;i<19;i++) p.playPress(p.phaseAt+i*4);
  assert.equal(p.exampleHistory.count,19);
  assert.equal(p.exampleHistory.taps.length,12);
  assert.equal(p.exampleHistory.taps[0].at,0);
  assert.equal(p.exampleHistory.taps[11].at,44/p.duration);
  p.finishRound(false,p.phaseAt+100);
  h.setTime(p.phaseAt+10); reviewKey(p); reviewKey(p);
  assert.ok(p.helpReturn.example);
  const e={code:'Enter',preventDefault(){}};
  p.onKeyDown(e); h.setTime(h.now()+800); p.onKeyUp(e);
  assert.equal(p.phase,'ready'); assert.equal(p.helpReturn,null); assert.equal(p.exampleHistory,null);
  h.noCampaignIO(); p.onUnload();
});

test('a raw contact before native double-tap cannot throw away the failed board, a lone raw tap still retries',async()=>{
  for(const double of [true,false]) {
    const h=await loadGame({raf:true}), p=h.page;
    await h.start(); h.playing(); p.finishRound(false,h.now());
    const at=p.phaseAt, state=p.roundState;
    h.setTime(at+(double?p.resultDuration-40:500));
    reviewKey(p,'GlobalHook');
    h.frameAt(h.now()+180);
    assert.equal(p.phase,'result');
    if(double) {
      reviewKey(p);
      assert.equal(p.phase,'help');
      reviewKey(p);
      assert.ok(p.helpReturn.example);
      h.frameAt(h.now()+450);
      assert.equal(p.roundState,state);
      reviewKey(p,'Enter');
    }
    h.frameAt(h.now()+241);
    assert.equal(p.phase,'cue');
    assert.notEqual(p.roundState,state);
    assert.equal(p.stageMisses,1);
    p.onUnload();
  }
});

test('steady clears keep precision advice in review across help and sleep',async()=>{
  for(const path of ['read','help','sleep']) {
    const h=await loadGame({campaignRandomSource:()=>0}), p=h.page;
    await h.start(); await h.completeStages(20);
    h.playing();
    assert.equal(p.game.id,'w2-cart');
    const [a,b]=p.game.demo(p.roundState), start=p.phaseAt, ms=p.duration;
    for(const at of [a*ms,a*ms+600,b*ms]) {
      h.updateAt(start+at); p.playPress(h.now());
    }
    for(let i=0;i<150 && p.phase==='playing';i++) h.updateAt(h.now()+20);
    assert.equal(p.hit,true);
    assert.match(p.precisionNote,/抢早/);
    assert.equal(p.showAdvice,false);
    assert.equal(p.resultDuration,800);
    const text=[];
    p.context.fillText=s=>text.push(s);
    h.setTime(p.phaseAt+790); p.paint(h.now());
    assert.equal(text.length,1);
    assert.ok(text.some(x=>x.endsWith(p.data.prompt)));
    assert.ok(!text.some(x=>/抢早|抽布|单击继续/.test(x)));
    if(path==='help'||path==='sleep') {
      if(path==='help') {
        p.showHelp(h.now());
        assert.equal(p.data.prompt,p.precisionNote);
      } else p.onHide();
      h.setTime(h.now()+9000);
      if(path==='help') p.resumeFromHelp(h.now()); else p.onShow();
    }
    const points=p.scoring.points;
    p.playPress(h.now());
    assert.equal(p.phase,'result');
    h.continueRound();
    assert.equal(p.scoring.points,points);
    assert.equal(p.game.id,'w2-cloth');
    assert.ok(p.cueDuration>=850 && p.cueDuration<1500,path);
    p.onUnload();
  }
});

test('opening props follow the actual glasses run through retry and review, never into the sixth stage',async()=>{
  const h=await loadGame({campaignRandomSource:()=>0}), p=h.page;
  await h.start();
  let props={};
  for(let n=1;n<=5;n++) {
    if(n===3) {
      await h.completeRound(false);
      h.continueRound();
    }
    h.playing();
    const s=p.roundState, start=p.phaseAt, duration=p.duration;
    for(const [key,value] of Object.entries(props)) assert.equal(s[key],value,key);
    function tap(at) {
      h.updateAt(start+duration*at);
      p.playPress(h.now());
    }
    if(n===3) {
      const lives=p.lives;
      tap(s.pulses[0]+.02);
      h.updateAt(h.now()+20);
      assert.equal(p.phase,'playing');
      assert.equal(p.lives,lives);
      assert.match(p.data.prompt,/还能补/);
    }
    for(const at of p.game.demo(clone(s))) tap(at);
    if(p.phase==='playing') h.updateAt(start+duration);
    assert.equal(p.phase,'result',p.game.id);
    assert.equal(p.checkpoint.offset,n);
    if(n===3) {
      assert.equal(p.campaignMarks[2],false);
      assert.match(p.precisionNote,/补中/);
      reviewKey(p);
      const game=p.game;
      let seen=false;
      p.game={...game,demo(sample){
        assert.equal(sample.nightShift,props.nightShift);
        assert.equal(sample.hiccupAt,undefined);
        seen=true;
        return game.demo(sample);
      }};
      reviewKey(p);
      assert.ok(seen);
      reviewKey(p,'Enter');
      p.game=game;
    }
    if(n===1) props={postmark:p.campaignMarks[0]?'star':'moon'};
    if(n===2) props={nightShift:!!s.covered};
    if(n===3) props={disguise:s.breathBeat};
    if(n===4) props.passenger=s.truth?'ghost':'duck';
    h.continueRound();
  }
  assert.equal(p.roundProps,null);
  assert.equal(p.openingCarry,null);
  h.noCampaignIO(); p.onUnload();
});

test('bell review plays the reading and the two actual strikes once, including repeats and reversed order',async()=>{
  for(const [seed,notes] of [[0,['low','low']],[2,['high','high']],[10,['low','high']]]) {
    const h=await loadGame({raf:true,campaignRandomSource:()=>seed/4294967296}), p=h.page;
    await h.start();
    await h.completeStages(18);
    await h.completeRound(false);
    assert.equal(p.game.id,'iq-03');
    assert.equal(p.roundState.reverse,seed===10);
    const before=clone([p.roundState,p.scoring,p.checkpoint,p.lives]);
    const heard=[];
    let stopped=0;
    p.sounds.low={stop(){stopped++;},destroy(){}};
    p.playTone=name=>heard.push(name);
    reviewKey(p);
    assert.deepEqual(heard,[]);
    reviewKey(p);
    const ex=p.helpReturn.example;
    assert.deepEqual(heard,[notes[0]]);
    h.frameAt(h.now()+100);
    p.paint(h.now());
    const frozen=ex.progress, stops=stopped;
    p.onHide();
    assert.equal(stopped,stops+1);
    h.setTime(h.now()+15000);
    p.onShow();
    assert.equal(ex.progress,frozen);
    assert.deepEqual(heard,[notes[0]]);
    const hits=p.game.demo(p.roundState);
    const held=new Set();
    for(let i=0;!ex.done && i<180;i++) {
      h.frameAt(h.now()+100);
      p.paint(h.now());
      const n=hits.indexOf(ex.progress);
      if(n>=0 && !held.has(n)) {
        // During the one-second reading pause this note has not been struck.
        assert.deepEqual(heard,[...notes,...notes.slice(0,n)]);
        held.add(n);
      }
    }
    assert.equal(held.size,2);
    assert.ok(ex.done && ex.won);
    assert.deepEqual(heard,[...notes,...notes]);
    assert.deepEqual([p.roundState,p.scoring,p.checkpoint,p.lives],before);
    const endStops=stopped;
    reviewKey(p); reviewKey(p);
    assert.equal(stopped,endStops+1);
    assert.deepEqual(heard,[...notes,...notes,notes[0]]);
    reviewKey(p,'Enter');
    assert.equal(stopped,endStops+2);
    assert.equal(p.phase,'result');
    reviewKey(p); reviewKey(p);
    const activeStops=stopped;
    p.returnFromHelpHold(h.now());
    assert.equal(p.phase,'ready');
    assert.equal(stopped,activeStops+1);
    h.noCampaignIO(); p.onUnload();
  }
});

test('non-musical result examples stay quiet, including their successful final tap',async()=>{
  const h=await loadGame(),p=h.page;
  await h.start();
  await h.completeRound(false);
  const heard=[];
  p.playTone=name=>heard.push(name);
  reviewKey(p); reviewKey(p);
  const ex=p.helpReturn.example;
  for(let i=0;!ex.done && i<180;i++) { h.setTime(h.now()+100); p.paint(h.now()); }
  assert.ok(ex.done && ex.won);
  assert.deepEqual(heard,[]);
  p.onUnload();
});

test('glasses time both lid exchanges, pause between them and preserve the precise selection window',async()=>{
  const h=await loadGame({campaignRandomSource:()=>13/4294967296}),p=h.page;
  await h.start();
  p.checkpoint={...p.checkpoint,offset:15};
  p.enterCampaignStage(h.now());
  assert.match(p.instruction,/两次/);
  assert.equal(p.duration,8000);
  assert.equal(p.roundState.duration,6400);
  h.playing();
  const heard=[];
  p.playTone=name=>heard.push(name);
  const s=p.roundState, at=x=>h.updateAt(p.phaseAt+x*p.duration);
  at(s.reveal+.001);
  at(s.swapEnd+.001);
  p.showHelp(h.now());
  h.setTime(h.now()+2600);
  p.resumeFromHelp(h.now());
  at(s.swapEnd2+.001);
  assert.deepEqual(heard.filter(name=>name==='click'),['click','click']);
  at(p.game.demo(s)[0]);
  reviewKey(p,'GlobalHook');
  assert.equal(p.phase,'result');
  assert.equal(p.campaignMarks[15],true);
  assert.equal(p.checkpoint.offset,16);
  reviewKey(p); reviewKey(p);
  assert.ok(p.helpReturn.example);
  assert.equal(p.duration,8000);
  p.onUnload();
});

test('a glasses pause across the shutter never carries the badge or lamp chant into recall',async()=>{
  const h=await loadGame({campaignRandomSource:()=>2/4294967296}),p=h.page;
  await h.start();
  for(const offset of [16,17]) {
    p.checkpoint={...p.checkpoint,offset};
    p.enterCampaignStage(h.now()); h.playing();
    const end=p.phaseAt+p.duration*p.roundState.reveal;
    h.updateAt(end-1);
    const chant=p.data.prompt;
    assert.match(chant,offset===16?/^(星星|鱼|月亮|猫) · (星星|鱼|月亮|猫)$/:/跟着念.*[亮灭] · [亮灭] · [亮灭]/);
    h.setTime(end+1);
    p.showHelp(h.now());
    assert.notEqual(p.data.prompt,chant);
    assert.match(p.data.prompt,offset===16?/等下一张/:/盖住/);
    const hidden=p.data.prompt;
    h.setTime(h.now()+1200);
    p.resumeFromHelp(h.now());
    assert.equal(p.data.prompt,hidden);
  }
  p.onUnload();
});

test('every glasses round keeps one centered action above the same full board through the ending',async()=>{
  for (const initialSession of [null,session()]) {
    const h=await loadGame({initialSession,campaignRandomSource:()=>.19}), p=h.page;
    await h.start();
    const calls=[];
    for(const key of ['translate','scale','fillText']) p.context[key]=(...args)=>calls.push([key,...args]);
    function inspect(ending=false) {
      calls.length=0;
      p.paintGame(p.context,h.now());
      const [,left,top]=calls[0], [,scale]=calls[1];
      assert.equal(scale,1,p.game.id);
      assert.equal(left+172,p.data.stageCanvasWidth/2);
      assert.ok(top+91<=p.data.stageCanvasHeight);
      const lines=calls.filter(([k])=>k==='fillText');
      assert.ok(!lines.some(([,s])=>s===p.data.playerNickname || s.includes('本周第')));
      if(!ending) {
        assert.equal(lines.length,1,p.game.id+' '+JSON.stringify(lines));
        const [,s,x,y]=lines[0];
        assert.ok(s && !s.includes('…'),p.game.id);
        assert.equal(x,left+172);
        assert.ok(y>0 && y<top);
      } else {
        assert.deepEqual(lines.map(([,s])=>s),[p.failureHint]);
        const later=reviewFrame(p,p.phaseAt+450);
        assert.equal(later.lines.at(-1),p.failureHint);
        if(p.game.campaignMotor) assert.equal(later.lines[0],'单击重试');
        else assert.match(later.lines[0],/单击.*重试.*双击复盘/);
      }
      return [left,top,scale];
    }
    for(const [i] of campaignStages.entries()) {
      p.checkpoint.offset=i;
      p.enterCampaignStage(h.now());
      const layout=inspect();
      h.playing();
      assert.deepEqual(inspect(),layout);
      h.updateAt(p.phaseAt+150);
      assert.deepEqual(inspect(),layout);
      if(!p.game.endless) {
        p.finishRound(false,h.now());
        assert.deepEqual(inspect(true),layout);
        p.lives=4;
      }
    }
    p.onUnload();
  }
});

test('a slipping cup immediately replaces the previous instruction on glasses',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>18/4294967296}),p=h.page;
  await h.start(); p.checkpoint.offset=21;p.enterCampaignStage(h.now());h.playing();
  const lines=[];
  p.context.fillText=s=>lines.push(s);
  function press(at) {
    h.setTime(p.phaseAt+at*p.duration);
    lines.length=0;
    p.playPress(h.now());
  }
  press(.1);
  const late=.1+p.roundState.reachTime+.24;
  press(late);
  assert.deepEqual(lines,['再点，扶住杯子']);
  press(late+.05);
  assert.ok(p.roundState.heldCup);
  assert.ok(!lines.includes('再点，扶住杯子'));
  p.onUnload();
});

test('a rescued rabbit rides in the next cockpit, never the collection or another campaign',async()=>{
  for(const ride of [true,false]) {
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>7/4294967296}),p=h.page;
    await h.start();
    p.checkpoint.offset=38;p.enterCampaignStage(h.now());h.playing();
    const s=p.roundState;
    h.updateAt(p.phaseAt+p.duration*s.passes[ride?s.guest:0]);
    p.playPress(h.now());h.updateAt(h.now()+500);
    assert.equal(p.phase,'result');
    assert.equal(s.boarded,ride);
    h.continueRound();
    assert.equal(p.game.id,'endless-flight');
    assert.equal(!!p.roundState.rabbitAboard,ride);
    assert.equal(p.phase,'cue');
    const cueLines=[];
    p.context.fillText=text=>cueLines.push(text);
    p.paintGame(p.context,h.now());
    assert.deepEqual(cueLines,['穿过 3 波白弹 · 单击换道']);
    const before=structuredClone(p.roundState);
    function passenger(cue,reducedMotion=false) {
      const ears=[];
      const ctx=Object.create(p.context);
      ctx.fillRect=(x,y,w,h)=>{if((w===2 && h===7) || (w===4 && h===11)) ears.push(x)};
      p.game.draw(ctx,0,p.roundState,{cue,reducedMotion});
      return ears;
    }
    const seated=passenger(null);
    assert.deepEqual(passenger(.9),seated);
    assert.deepEqual(passenger(.2,true),seated);
    if(ride) {
      assert.ok(passenger(0).includes(82));
      assert.ok(passenger(.4).includes(61));
      assert.ok(!passenger(.4).includes(43));
    } else assert.deepEqual(passenger(.4),seated);
    assert.deepEqual(p.roundState,before);
    h.playing();
    const ears=[];
    p.context.fillRect=(x,y,w,h)=>{if(w===2 && h===7 && y===p.roundState.y-15 && [43,47].includes(x)) ears.push(x)};
    p.paintGame(p.context,h.now());
    assert.deepEqual(ears,ride?[43,47]:[]);
    h.updateAt(h.now()+100);
    assert.equal(!!p.roundState.rabbitAboard,ride);
    await p.minigames.recordLocal('endless-flight',0,p.minigames.captureOwner());
    p.showMinigameGallery(h.now());p.startCollectedMinigame('endless-flight',h.now());
    assert.equal(p.roundState.rabbitAboard,undefined);
    await h.start();
    assert.equal(p.openingCarry,null);
    p.onUnload();
  }
});

test('memory retries show the correction, then a single short cue and a fresh observation',async()=>{
  for(const [number,seed] of [[16,13],[17,2],[18,8],[19,8]]) {
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
    await h.start();
    p.checkpoint.offset=number-1;
    p.enterCampaignStage(h.now());
    h.playing();
    if(number===17) {
      const s=p.roundState;
      const wrong=s.badgeOrder.findIndex(answer=>answer!==s.badgeCorrect);
      h.updateAt(p.phaseAt+(s.checkAt+(1-s.checkAt)*(wrong+.5)/s.badgeOrder.length)*p.duration);
      p.playPress(h.now());
    }
    for(let i=0;i<120 && p.phase==='playing';i++) h.updateAt(h.now()+100);
    assert.equal(p.phase,'result');
    assert.equal(p.hit,false);
    assert.ok(p.failureHint.length>0);
    const correction=p.failureHint,old=p.roundState;
    h.continueRound();
    assert.equal(p.phase,'cue');
    assert.notEqual(p.roundState,old);
    if(number===17) assert.equal(p.cueDuration,850);
    const lines=[];
    p.context.fillText=text=>lines.push(text);
    for(const phase of ['cue','playing']) {
      if(phase==='playing') h.playing();
      lines.length=0;
      p.paintGame(p.context,h.now());
      assert.equal(lines.length,1);
      assert.notEqual(lines[0],correction);
      assert.ok(lines[0].length<=18,lines[0]);
    }
    p.onUnload();
  }
});

test('the first optional tip teaches double tap once, and a miss brings coaching back',async t=>{
  const h=await loadGame({campaignRandomSource:()=>0,initialSession:null}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const press=at=>{h.updateAt(p.phaseAt+at*p.duration);p.playPress(h.now());};
  const text=[];
  p.context.fillText=s=>text.push(s);
  h.playing();
  press(p.roundState.center-.09);
  const first=p.data.prompt;
  text.length=0;
  p.paint(p.phaseAt+799);
  assert.deepEqual(text,[first]);
  text.length=0;
  p.paint(p.phaseAt+800);
  assert.ok(text.includes('已过关 · 单击继续'));
  assert.ok(text.some(x=>x.includes(p.precisionNote)));
  assert.ok(!text.includes(first));
  h.continueRound(); h.playing();
  for(const at of p.game.demo(p.roundState)) press(at);
  if(p.phase==='playing') h.updateAt(p.phaseAt+p.duration+1);
  h.continueRound(); h.playing();
  const kettle=()=>press(p.roundState.pulses[1]+.85*p.roundState.pulseWidth);
  text.length=0;
  kettle();
  assert.ok(p.hit && p.precisionNote && !p.showAdvice);
  assert.ok(text.includes('双击看精准提示'));
  assert.equal(p.resultDuration,1200);
  h.continueRound(); h.playing();
  p.finishRound(false,h.now());
  h.continueRound(); h.playing();
  for(const at of p.game.demo(p.roundState)) press(at);
  if(p.phase==='playing') h.updateAt(p.phaseAt+p.duration+1);
  h.continueRound(); h.playing();
  press(p.roundState.windowCenters[0]);
  assert.ok(p.hit && p.showAdvice && p.precisionNote);
});

test('measure reading and result time across both weeks with and without precision',async t=>{
  const {playTap,updateRound}=await import('../pages/index/round-runtime.js');
  // Find an ordinary clear on the same layout, keeping the actual press order.
  function shift(p,plan) {
    const g=p.game;
    for(const ms of [-240,240,160,-160,340,-340,400,-400,480,-480,540,-540,650,-650]) {
      const s=structuredClone(p.roundState);
      let verdict=null,at=0;
      for(const target of [...plan.map(x=>x+ms/p.duration),1]) {
        if(target<0 || target>1) break;
        at=target;
        verdict=updateRound(g,at,s).verdict;
        if(!verdict && at<1) verdict=playTap(g,at,s,null).verdict;
        if(verdict) break;
      }
      if(verdict==='win' && !g.perfect?.(at,s) && g.precisionReview?.(at,s)) return ms;
    }
    return 0;
  }
  for(const ordinary of [false,true]) {
    let waiting=0,active=0,count=0,optional=0;
    for(let seed=0;seed<16;seed++) for(const first of [1,21]) {
      const h=await loadGame({campaignRandomSource:()=>seed/2**32,initialSession:null}),p=h.page;
      await h.start();
      if(first===21) {
        p.checkpoint.offset=20;
        p.enterCampaignStage(h.now());
        h.clearStories();
      }
      for(let i=0;i<19;i++) {
        waiting+=p.cueDuration;
        const plan=p.game.demo(p.roundState), delay=ordinary?shift(p,plan):0;
        h.playing();
        const start=h.now(),end=start+p.duration;
        for(const at of plan) {
          h.updateAt(start+at*p.duration+delay);
          if(p.phase!=='playing') break;
          p.playPress(h.now());
        }
        while(p.phase==='playing' && h.now()<=end) h.updateAt(Math.min(h.now()+25,end+1));
        assert.equal(p.phase,'result',p.game.id);
        assert.equal(p.hit,true,p.game.id);
        active+=p.phaseAt-start;
        waiting+=p.resultDuration;
        if(p.precisionNote && !p.showAdvice) optional++;
        count++;
        h.continueRound();
      }
      p.onUnload();
    }
    assert.equal(count,608);
    if(ordinary) assert.ok(optional>0);
    assert.ok(waiting/16<(ordinary?72500:71000));
    t.diagnostic(JSON.stringify({ordinary,rounds:count,waitingMs:waiting/16,playMs:active/16}));
  }
});

test('a quiet flight earns one ordinary point and its own ending only if both gates pass untouched',async()=>{
  for(const repair of [false,true]) {
    const h=await loadGame({campaignRandomSource:()=>23/2**32,initialSession:null}),p=h.page;
    await h.start();
    p.checkpoint.offset=13;
    p.enterCampaignStage(h.now());
    h.playing();
    const g=p.game,s=p.roundState,start=p.phaseAt;
    assert.deepEqual(g.demo(s),[]);
    const at=t=>h.updateAt(start+t*p.duration);
    at(s.gates[0]+.01);
    assert.equal(s.completed,1);
    if(repair) {
      const deadline=g.finishAt(s);
      p.playPress(h.now());
      assert.equal(g.finishAt(s),s.gates[1]);
      at(deadline+.02);
      assert.equal(p.phase,'playing');
      p.playPress(h.now());
    }
    const end=g.finishAt(s);
    at(end-.001);
    assert.equal(p.phase,'playing');
    at(end+.001);
    assert.equal(p.phase,'result');
    assert.equal(p.hit,true);
    assert.equal(p.scoring.points,1);
    assert.equal(g.perfect(1,s),!repair);
    assert.equal(p.data.prompt.includes('梦里'),!repair);
    assert.equal(p.exampleHistory.count,repair?2:0);
    h.noCampaignIO();p.onUnload();
  }
});

test('glasses comparison help waits for inspection, stays at the choice and follows a changed vote',async()=>{
  for(const [number,seed,tap] of [[4,0,true],[4,1,false],[7,1,true],[7,4,false]]) {
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
    await h.start();
    p.checkpoint.offset=number-1;
    p.stageMisses=2;
    p.enterCampaignStage(h.now());
    h.playing();
    const s=p.roundState,stamp=number===4,y=stamp?48:15;
    const at=t=>h.updateAt(p.phaseAt+t*p.duration);
    function frame(){
      const lines=[],marks=[];
      p.context.fillText=text=>lines.push(text);
      p.context.moveTo=(x,v)=>{if(x===172 && v===y-6) marks.push('tap')};
      p.context.fillRect=(x,v,w,height)=>{
        if(x===166 && v===y-6 && w===4 && height===12) marks.push('wait');
      };
      p.paintGame(p.context,h.now());
      assert.equal(lines.length,1);
      return [lines[0],...marks];
    }
    at(s.reveal-.02);
    if(!stamp) p.playPress(h.now());
    assert.equal(frame().length,1);
    at(s.reveal+400/p.duration);
    assert.deepEqual(frame(),[stamp?'同章才点':'相同留勾，不同留叉']);
    at(s.reveal+500/p.duration);
    for(const misses of [0,1]) {
      p.stageMisses=misses;
      assert.equal(frame().length,1);
    }
    p.stageMisses=2;
    const expected=stamp?(tap?'同章，点一下':'不同，等到底'):(tap?'点一下，切到勾':'别点，留叉');
    assert.deepEqual(frame(),[expected,tap?'tap':'wait']);
    if(tap) {
      at(.78);
      assert.deepEqual(frame(),[expected,'tap']);
      p.playPress(h.now());
    } else if(!stamp) {
      p.playPress(h.now());
      assert.deepEqual(frame(),['点一下，切到叉','tap']);
      p.playPress(h.now());
    }
    if(!stamp) {
      at((h.now()-p.phaseAt+40)/p.duration);
      assert.deepEqual(frame(),['对了，停手！']);
    }
    for(let i=0;i<110 && p.phase==='playing';i++) h.updateAt(h.now()+60);
    assert.equal(p.hit,true);
    p.onUnload();
  }
});

test('night market keeps the standalone miss cross but omits the duplicate below the glasses verdict',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>3/4294967296}),p=h.page;
  await h.start();
  p.checkpoint.offset=31;
  p.enterCampaignStage(h.now());
  h.playing();
  for(let i=0;i<150 && p.phase==='playing';i++) h.updateAt(h.now()+80);
  assert.equal(p.phase,'result');
  assert.equal(p.hit,false);
  const corner=[];
  p.context.moveTo=(x,y)=>{if(x===5 && (y===4 || y===16)) corner.push(y)};
  p.paintGame(p.context,h.now());
  assert.deepEqual(corner,[]);
  p.game.outcome(p.context,0,p.roundState,false,p.finalProgress);
  assert.deepEqual(corner,[4,16]);
  p.onUnload();
});

test('night market signals light exactly when a tap can act, including manual starts and paused briefings',async()=>{
  const signal={
    21:([op,x,y])=>op==='move' && y===34 && (x===162 || x===173),
    22:([op,x,y])=>op==='move' && y===27 && (x===143 || x===154),
    28:([op,x,y,w,h])=>op==='rect' && y===32 && w===13 && h===1,
    29:([op,x,y])=>op==='move' && y===34 && [164,169,174].includes(x),
    30:([op,x,y,w,h])=>op==='rect' && x===197 && y===51 && w===30 && h===12,
    33:([op,x,y,w,h])=>op==='rect' && y===2 && w===40 && h===22,
  };
  for(const manual of [false,true]) for(const [number,ready] of Object.entries(signal)) {
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
    await h.start();
    p.checkpoint.offset=Number(number)-1;
    p.enterCampaignStage(h.now());
    h.clearStories();
    const marks=[];
    p.context.moveTo=(...v)=>marks.push(['move',...v]);
    p.context.fillRect=(...v)=>marks.push(['rect',...v]);
    function lit(){
      marks.length=0;
      p.paintGame(p.context,h.now());
      return marks.some(ready);
    }
    const immediate=directStarts.includes(Number(number)) || number==='28';
    assert.equal(lit(),immediate,number);
    h.updateAt(p.phaseAt+p.cueDuration-2);
    assert.equal(lit(),immediate,number);
    p.showHelp(h.now());
    assert.equal(p.phase,'help');
    assert.equal(lit(),immediate,number);
    p.resumeFromHelp(h.now());
    if(manual) p.playPress(h.now()); else h.playing();
    assert.equal(p.phase,'playing');
    assert.equal(p.tappedAt,manual && immediate?0:null);
    assert.equal(lit(),!(manual && immediate),number);
    p.onUnload();
  }
});

test('short streak captions stay on the current board and preserve the full rule for review and retries',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  await h.start();
  const lines=[];
  p.context.fillText=text=>lines.push(text);
  function cue(number,combo,recovery=0){
    p.checkpoint.offset=number-1;
    p.scoring.combo=combo;
    p.recovery=recovery;
    p.enterCampaignStage(h.now());
    h.clearStories();
    lines.length=0;
    p.paintGame(p.context,h.now());
    assert.equal(lines.length,1);
    return [lines[0],p.cueDuration];
  }
  const full='中间的碗亮就放，叠两只';
  assert.deepEqual(cue(31,2),['碗亮一次放一只',1500]);
  assert.deepEqual(cue(31,5,10),['碗亮一次放一只',1500]);
  assert.deepEqual(cue(31,3),['碗亮一次放一只',900]);
  assert.equal(p.instruction,full);
  h.playing();
  assert.equal(p.lastInstructions.get(p.game.id),full);
  assert.deepEqual(cue(31,0),['碗亮一次放一只',520]);
  for(const number of [7,10,16,17,18,19]) assert.deepEqual(cue(number,8),cue(number,0));
  p.onUnload();
});

function reviewFrame(p,time) {
  const d=p.data,geometry=[d.stageCanvasWidth,d.stageCanvasHeight,d.topInset],lines=[];
  const ctx=new Proxy({
    translate(x,y){if(geometry.length===3) geometry.push(x,y)},
    scale(x,y){if(geometry.length===5) geometry.push(x,y)},
    measureText(s){return {width:s.length*12}},
    fillText(s){lines.push(s)},
  },{get:(o,k)=>o[k]??(()=>{})});
  p.paintGame(ctx,time);
  assert.equal(geometry.length,7);
  return {geometry,lines};
}

test('a narrow anonymous or signed-in review preserves scale, controls and the original correction across toggles',async()=>{
  const old=globalThis.window;
  try {
    globalThis.window={innerWidth:280,innerHeight:132};
    for(const initialSession of [null,session()]) {
      const h=await loadGame({initialSession,campaignRandomSource:()=>1/4294967296}),p=h.page;
      await h.start();
      p.checkpoint.offset=3;
      p.enterCampaignStage(h.now());
      h.playing();
      h.updateAt(p.phaseAt+.36*p.duration);
      p.playPress(h.now());
      while(p.phase==='playing') h.updateAt(h.now()+60);
      assert.equal(p.hit,false);
      h.updateAt(p.phaseAt+710);
      const live=reviewFrame(p,h.now());
      p.showHelp(h.now());
      const frozen=reviewFrame(p,h.now());
      assert.deepEqual(frozen.geometry,live.geometry);
      assert.equal(frozen.lines.length,2);
      assert.equal(frozen.lines[1],p.failureHint);
      assert.match(frozen.lines[0],/单击继续.*双击看示范.*长按回首页/);
      p.toggleExample(h.now());
      let demo;
      for(let i=0;i<150;i++) {
        h.setTime(h.now()+100);
        demo=reviewFrame(p,h.now());
        assert.deepEqual(demo.geometry,live.geometry);
        assert.equal(demo.lines.length,2);
        if(demo.lines[0].includes('这里点了第一下')) break;
      }
      assert.match(demo.lines[0],/这里点了第一下/);
      p.toggleExample(h.now());
      assert.deepEqual(reviewFrame(p,h.now()),frozen);
      p.resumeFromHelp(h.now());
      assert.deepEqual(reviewFrame(p,h.now()),live);
      p.onUnload();
    }
  } finally {
    if(old===undefined) delete globalThis.window; else globalThis.window=old;
  }
});

// Record the board inside paintGame's outer save/restore, separate from
// captions. Include styles so a missing highlight fails even at the same scale.
function pauseFrame(p,time) {
  const board=[p.data.stageCanvasWidth,p.data.stageCanvasHeight,p.data.topInset],lines=[];
  let depth=0,caption=false;
  const number=v=>typeof v==='number'?Math.round(v*1e5)/1e5:v;
  const ctx=new Proxy({},{
    get(o,k) {
      if(k==='measureText') return s=>({width:s.length*12});
      return o[k]??((...args)=>{
        if(k==='save') depth++;
        if(!caption) board.push([k,...args.map(number)]);
        else if(k==='fillText') lines.push(args[0]);
        if(k==="restore" && --depth===0) caption=true;
      });
    },
    set(o,k,v){if(!caption) board.push([k,number(v)]);o[k]=v;return true},
  });
  p.paintGame(ctx,time);
  assert.equal(depth,0);
  return {board,lines};
}

test('all ordinary glasses stages hold the exact board through rule, precision and resume',async()=>{
  const old=globalThis.window;
  try {
    globalThis.window={innerWidth:280,innerHeight:132};
    for(const initialSession of [null,session()]) {
      const h=await loadGame({initialSession,campaignRandomSource:()=>.19}),p=h.page;
      await h.start();
      let count=0;
      for(const [offset,{game}] of campaignStages.entries()) {
        if(game.endless) continue;
        count++;
        p.checkpoint.offset=offset;
        p.stageMisses=3;
        p.enterCampaignStage(h.now());
        h.clearStories();
        for(const cue of [true,false]) {
          if(!cue) h.playing();
          h.updateAt(p.phaseAt+(cue?p.cueDuration*.4:p.duration*.09));
          const live=pauseFrame(p,h.now()),state=clone(p.roundState),score=clone(p.scoring);
          p.showHelp(h.now());
          const check=line=>{
            h.setTime(h.now()+1600);
            const frozen=pauseFrame(p,h.now());
            assert.deepEqual(frozen.board,live.board,game.id);
            assert.equal(frozen.lines.length,2);
            assert.match(frozen.lines[0],/^单击继续.*长按回首页$/);
            assert.ok(!frozen.lines.join('').includes('…'),game.id+' '+frozen.lines);
            assert.equal(frozen.lines[1],line,game.id);
          };
          if(!cue) {check(live.lines[0]);reviewKey(p)}
          check(p.instruction);
          if(game.precisionTip) {reviewKey(p);check('精准 · '+game.precisionTip)}
          reviewKey(p);
          check(cue?p.instruction:live.lines[0]);
          reviewKey(p,'Enter');
          assert.deepEqual(pauseFrame(p,h.now()),live,game.id);
          assert.deepEqual(p.roundState,state);
          assert.deepEqual(p.scoring,score);
        }
      }
      assert.equal(count,38);
      p.onUnload();
    }
  } finally {
    if(old===undefined) delete globalThis.window; else globalThis.window=old;
  }
});

test('pausing between badge frames keeps the last visible face and resumes into the shutter',async t=>{
  const h=await framedCampaign(t,16),p=h.page;
  renderFor(h,p.duration*p.roundState.reveal-20);
  const live=pauseFrame(p,h.now());
  h.setTime(h.now()+55);
  p.showHelp(h.now());
  assert.deepEqual(pauseFrame(p,h.now()).board,live.board);
  h.setTime(h.now()+5000);
  p.resumeFromHelp(h.now());
  assert.deepEqual(pauseFrame(p,h.now()),live);
  h.frameAt(h.now()+45);
  const hidden=pauseFrame(p,h.now());
  assert.notDeepEqual(hidden.board,live.board);
  p.showHelp(h.now());
  for(let i=0;i<4;i++) {
    const frozen=pauseFrame(p,h.now());
    assert.deepEqual(frozen.board,hidden.board);
    assert.ok(!frozen.lines.includes(live.lines[0]));
    reviewKey(p);
  }
});

const directStarts=[11,12,15,21,22,29,30,33];

test('the first glasses press acts once on either side of auto-start, including paired firmware events',async()=>{
  for(const code of ['Enter','GlobalHook']) {
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>.19}),p=h.page;
    await h.start();
    for(const number of directStarts) {
      const results=[];
      for(const early of [true,false]) {
        p.checkpoint.offset=number-1;
        p.stageMisses=0;
        p.enterCampaignStage(h.now());
        h.clearStories();
        const ready=pauseFrame(p,h.now());
        assert.match(ready.lines[0],/点一下/);
        p.showHelp(h.now());
        h.setTime(h.now()+3000);
        reviewKey(p,'Enter');
        assert.equal(p.phase,'cue');
        assert.deepEqual(pauseFrame(p,h.now()),ready);
        if(early) h.setTime(p.phaseAt+p.cueDuration-1);
        else {
          h.playing();
          assert.deepEqual(pauseFrame(p,h.now()),ready,number);
        }
        reviewKey(p,code);
        reviewKey(p,code==='Enter'?'GlobalHook':'Enter');
        assert.equal(p.phase,'playing',number);
        assert.equal(p.tappedAt,0);
        assert.deepEqual(p.exampleHistory,{count:1,taps:[{at:0,ignored:false}]});
        const acted=pauseFrame(p,h.now());
        if([21,22,29].includes(number)) assert.deepEqual(acted.lines,ready.lines);
        else assert.notEqual(acted.lines[0],ready.lines[0]);
        results.push({state:clone(p.roundState),acted});
      }
      assert.deepEqual(results[0],results[1],number);
    }
    p.onUnload();
  }
});

test('a time-zero launch preserves the full precision route on new and slowed layouts',async()=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
  await h.start();
  for(const number of directStarts) for(const misses of [0,3]) for(seed=0;seed<24;seed++) {
    p.checkpoint.offset=number-1;
    p.stageMisses=misses;
    p.enterCampaignStage(h.now());
    h.clearStories();
    const plan=p.game.demo(p.roundState),id=[number,misses,seed].join('/');
    h.setTime(p.phaseAt+60);
    p.playPress(h.now());
    assert.equal(p.tappedAt,0,id);
    for(const at of plan.slice(1)) {
      h.updateAt(p.phaseAt+(at-plan[0])*p.duration);
      p.playPress(h.now());
    }
    while(p.phase==='playing') h.updateAt(h.now()+50);
    assert.equal(p.hit,true,id);
    assert.equal(p.campaignMarks[number-1],true,id);
  }
  p.onUnload();
});

test('skipping a briefing never guesses an observation, comparison or timed first action',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>.41}),p=h.page;
  await h.start();
  for(const [offset,{game}] of campaignStages.entries()) {
    if(game.endless || directStarts.includes(offset+1)) continue;
    p.checkpoint.offset=offset;
    p.enterCampaignStage(h.now());
    h.clearStories();
    const lit=game.id==='reality-01' || ['w2-pan','w2-receipt','w2-label'].includes(game.id) && game.openingLit(p.roundState);
    p.playPress(h.now());
    assert.equal(p.phase,'playing',game.id);
    assert.equal(p.tappedAt,lit?0:null,game.id);
    assert.equal(p.exampleHistory.count,lit?1:0,game.id);
  }
  p.onUnload();
});

test('retry coaching follows a launch during the briefing all the way to a safe finish',async()=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
  await h.start();
  for(const number of directStarts) for(seed=0;seed<24;seed++) {
    p.checkpoint.offset=number-1;
    p.stageMisses=3;
    p.enterCampaignStage(h.now());
    h.clearStories();
    p.playPress(h.now());
    const id=number+'/'+seed;
    assert.equal(p.openingGuide?.after,0,id);
    for(let i=0;i<2 && p.phase==='playing' && p.openingGuide?.at!=null;i++) {
      const time=p.phaseAt+p.openingGuide.at*p.duration;
      assert.ok(time>h.now(),id);
      h.updateAt(time);
      p.playPress(h.now());
    }
    while(p.phase==='playing') h.updateAt(h.now()+60);
    assert.equal(p.hit,true,id);
    assert.equal(p.campaignMarks[number-1],true,id);
  }
  p.onUnload();
});

test('review reconstructs the actual early, late or third press on the same board before correcting it',async()=>{
  for(const [number,kind] of [[11,'early'],[11,'late'],[12,'early'],[15,'early'],[21,'early'],[22,'early'],[29,'early'],[29,'third'],[30,'early'],[33,'early']]) {
    let seed=0;
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
    await h.start();
    do {
      p.checkpoint.offset=number-1;
      p.enterCampaignStage(h.now());
      h.clearStories();
      seed++;
    } while(kind==='third' && !p.roundState.thick && seed<32);
    const [a,b,c]=p.game.demo(p.roundState);
    p.playPress(h.now());
    let at=(b-a)*.18,contact=2;
    if(kind==='late') at=b-a+650/p.duration;
    if(kind==='third') {
      assert.ok(c>b);
      const second=b-a+.008;
      h.updateAt(p.phaseAt+second*p.duration);
      p.playPress(h.now());
      at=second+(c-b)*.31;
      contact=3;
    }
    h.updateAt(p.phaseAt+at*p.duration);
    const actual=pauseFrame(p,h.now());
    p.playPress(h.now());
    while(p.phase==='playing') h.updateAt(h.now()+60);
    const score=clone(p.scoring),lives=p.lives,state=clone(p.roundState);
    reviewKey(p); reviewKey(p);
    const ex=p.helpReturn.example,seen=[];
    for(let i=0;i<200 && !ex.done;i++) {
      h.setTime(h.now()+113);
      const frame=pauseFrame(p,h.now());
      if(frame.lines[0]?.startsWith('原局 · 第'+contact+'下')) {
        if(!seen.length) {
          seen.push('original');
          assert.deepEqual(frame.board,actual.board,number+' '+kind);
          assert.deepEqual(pauseFrame(p,h.now()),frame);
        }
      } else if(frame.lines[0]==='示范 · 比刚才'+(kind==='late'?'早':'晚') && seen.length===1) {
        assert.match(frame.lines[1],new RegExp('第'+contact+'下'));
        seen.push('correction');
      }
    }
    assert.deepEqual(seen,['original','correction'],number+' '+kind);
    assert.ok(ex.done && ex.won);
    reviewKey(p);
    assert.deepEqual(p.scoring,score);
    assert.equal(p.lives,lives);
    assert.deepEqual(p.roundState,state);
    p.onUnload();
  }
});

test('endless pause holds the last visible board through both choices and resumes on the same tick',async t=>{
  for(const offset of [19,39]) {
    const h=await framedCampaign(t,offset),p=h.page;
    const id=p.game.id;
    await p.minigames.recordLocal(id,0,p.minigames.captureOwner());
    p.startCollectedMinigame(id,h.now());
    h.frameAt(p.phaseAt+p.cueDuration);
    renderFor(h,380);
    const live=pauseFrame(p,h.now()),state=clone(p.roundState);
    assert.equal(p.data.showScreenFrame,false);
    h.setTime(h.now()+95);
    p.askEndlessExit(h.now());
    assert.equal(p.phase,'endlessExit');
    assert.equal(p.data.pausedEndless,true);
    assert.equal(p.data.showScreenFrame,false);
    for(const [elapsed,index] of [[0,0],[2599,0],[2600,1],[4699,1],[4700,0]]) {
      h.setTime(p.phaseAt+elapsed);
      const frame=pauseFrame(p,h.now());
      assert.deepEqual(frame.board,live.board);
      assert.deepEqual(p.roundState,state);
      assert.equal(p.data.homeIndex,index);
      assert.deepEqual(frame.lines,index
        ? ['已暂停 · 稍后可继续','单击退出本关']
        : ['已暂停 · 稍后可退出','单击继续游戏']);
    }
    p.resolveEndlessExit(h.now(),0);
    assert.equal(p.data.pausedEndless,false);
    assert.deepEqual(pauseFrame(p,h.now()),live);
    h.frameAt(h.now()+100);
    assert.equal(p.roundState.tick,state.tick+12);
  }
});

test('native menu labels and the decorative duck stay off focused boards',async()=>{
  const ink=await readFile(new URL('../pages/index/index.ink',import.meta.url),'utf8');
  assert.match(ink,/<image ink:if="\{\{showScreenFrame && !helpSingleHint && !galleryVisible\}\}" class="avatar /);
  assert.match(ink,/<view ink:if="\{\{!pausedEndless && !networkTitle[^>]*class="playfield"/);
  assert.match(ink,/<view ink:if="\{\{pausedEndless && !networkTitle\}\}"[^>]*bindtap="pressAction"/);
});

test('assisted glasses readings keep only visible words, including while paused and after the shutter',async()=>{
  for(const number of [17,18,19]) for(const seed of [0,2,10]) {
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
    await h.start();
    p.checkpoint.offset=number-1;
    p.stageMisses=3;
    p.enterCampaignStage(h.now());
    h.playing();
    const s=p.roundState,notes=[];
    const expected=at=>number!==19?p.game.hint(at,s):at>=s.reveal?'记好顺序，等白铃':
      (at<s.reveal/2?'第一声 · ':'第二声 · ')+(s.expected[Number(at>=s.reveal/2)]?'月亮':'星星');
    for(const at of [s.reveal*.12,s.reveal*.82,(s.reveal+(s.checkAt??s.open))/2]) {
      h.updateAt(p.phaseAt+at*p.duration);
      const live=pauseFrame(p,h.now());
      assert.deepEqual(live.lines,[expected(at)]);
      if(at<s.reveal) notes.push(live.lines[0]);
      else assert.doesNotMatch(live.lines[0],/星星|月亮|鱼|猫|亮 ·|灭 ·/);
      p.showHelp(h.now());
      h.setTime(h.now()+1200);
      const paused=pauseFrame(p,h.now());
      assert.equal(paused.lines[1],expected(at));
      assert.deepEqual(paused.board,live.board);
      p.resumeFromHelp(h.now());
      assert.deepEqual(pauseFrame(p,h.now()),live);
    }
    assert.notEqual(notes[0],notes[1]);
    p.onUnload();
  }
});

test('market souvenirs survive retry and review but never change the live board, taps or score',async()=>{
  const h=await loadGame({campaignRandomSource:()=>0}),p=h.page;
  await h.start();
  p.checkpoint.offset=20;
  p.enterCampaignStage(h.now());
  const gifts=[null,{snackHat:2},{guestCup:2},{fanWind:0},{crownStars:1}];
  const lines=[/包子/,/包子帽/,/合唱/,/桶王/,/单星冠/];
  for(const [i,props] of gifts.entries()) {
    if(i===1) {
      await h.completeRound(false);
      h.continueRound();
    }
    h.playing();
    assert.deepEqual(p.roundProps,props);
    const s=p.roundState,start=p.phaseAt,score=clone(p.scoring),lives=p.lives;
    const taps=p.game.demo(clone(s)),live=pauseFrame(p,start);
    for(const [key,value] of Object.entries(props||{})) {
      assert.equal(s[key],value);
      delete s[key];
    }
    assert.deepEqual(p.game.demo(clone(s)),taps);
    assert.deepEqual(pauseFrame(p,start),live);
    Object.assign(s,props);
    for(const at of taps) {
      h.updateAt(start+at*p.duration);
      p.playPress(h.now());
    }
    if(p.phase==='playing') h.updateAt(start+p.duration);
    assert.equal(p.hit,true,p.game.id);
    assert.equal(p.campaignMarks[20+i],true);
    assert.equal(p.lives,lives);
    assert.deepEqual(p.scoring,scoreWin(score,{perfect:true}).state);
    assert.match(p.data.prompt,lines[i]);
    if(props) {
      reviewKey(p);
      const game=p.game;
      let seen=false;
      p.game={...game,demo(sample) {
        for(const [key,value] of Object.entries(props)) assert.equal(sample[key],value);
        seen=true;
        return game.demo(sample);
      }};
      reviewKey(p);
      assert.ok(seen);
      reviewKey(p,'Enter');
      p.game=game;
    }
    h.continueRound();
  }
  assert.equal(p.game.id,'w2-dough');
  assert.equal(p.openingCarry,null);
  assert.equal(p.roundProps,null);
  h.noCampaignIO();
  p.onUnload();
});

test('market souvenirs follow what actually appeared, including zero wind and a second sweep',async()=>{
  const {nextOpening}=await import('../pages/index/opening-story.js');
  for(const perfect of [false,true]) {
    assert.deepEqual(nextOpening('w2-cart',{cargo:0},perfect),perfect?{snackHat:0}:null);
    assert.deepEqual(nextOpening('w2-cloth',{folds:3,snackHat:1},perfect),{guestCup:3});
    assert.deepEqual(nextOpening('w2-lantern',{wind:0},perfect),perfect?{fanWind:0}:null);
    assert.deepEqual(nextOpening('w2-cap',{restart:.5,launchedAt:.5},perfect),perfect?{crownStars:2}:null);
    assert.deepEqual(nextOpening('w2-cap',{restart:null,launchedAt:.6},perfect),perfect?{crownStars:1}:null);
    assert.equal(nextOpening('w2-grill',{crownStars:2},perfect),null);
  }
});

test('a late final gate match quiets the glasses clock immediately, even through pause, without silencing the reward',async()=>{
  for(const correctAgain of [false,true]) {
    const h=await loadGame({campaignRandomSource:()=>0}),p=h.page;
    await h.start();
    p.checkpoint.offset=13;
    p.enterCampaignStage(h.now());
    h.playing();
    const heard=[];
    p.playTone=name=>heard.push(name);
    const at=t=>h.updateAt(p.phaseAt+p.duration*t);
    const tap=t=>{at(t);p.playPress(h.now())};
    const frame=()=>pauseFrame(p,h.now());
    const clock=()=>frame().board.slice(3).some(([op,x,y,w,height])=>op==='fillRect' && y===86 && height===2 && 2*x+w===344);
    tap(.16);
    assert.ok(clock(),'the first match must not reveal the second request');
    at(.6);
    assert.ok(clock());
    tap(.801);
    assert.equal(clock(),false);
    assert.match(frame().lines.join(''),/别点/);
    const live=frame();
    p.showHelp(h.now());
    h.setTime(h.now()+1800);
    assert.deepEqual(frame().board,live.board);
    reviewKey(p,'Enter');
    assert.deepEqual(frame(),live);
    if(correctAgain) {
      tap(.82);
      assert.ok(clock(),'switching away restores the deadline on the same frame');
      tap(.84);
      assert.equal(clock(),false);
    }
    at(.875);
    assert.equal(p.phase,'playing');
    assert.equal(heard.includes('beat'),false);
    at(.91);
    assert.equal(p.hit,true);
    assert.ok(heard.includes('click'));
    assert.ok(heard.some(x=>x==='perfect' || x==='win'));
    p.onUnload();
  }
});

test('a dark disc knock keeps the glasses round alive and the recovered read earns only an ordinary clear',async()=>{
  const h=await loadGame({campaignRandomSource:()=>1/4294967296}),p=h.page;
  await h.start();
  p.checkpoint.offset=11;
  p.enterCampaignStage(h.now());
  h.playing();
  const s=p.roundState,lives=p.lives,start=p.phaseAt,heard=[];
  p.playTone=name=>heard.push(name);
  const [boot,read]=p.game.demo(clone(s));
  const tap=t=>{h.updateAt(start+t*p.duration);p.playPress(h.now())};
  tap(boot);
  tap(boot+400/s.duration);
  assert.equal(p.phase,'playing');
  assert.equal(p.lives,lives);
  assert.match(pauseFrame(p,h.now()).lines.join(''),/还能补/);
  tap(read);
  assert.equal(p.hit,true);
  assert.equal(p.campaignMarks[11],false);
  assert.equal(p.scoring.points,1);
  assert.equal(p.lives,lives);
  assert.match(p.data.prompt,/补读/);
  assert.match(p.precisionNote,/亮星/);
  assert.ok(heard.includes('land'));
  assert.ok(heard.includes('chime'));
  h.continueRound();
  assert.equal(p.game.id,'retro-04');
  p.onUnload();
});

test('only the last life and refill add a warning beside retry and review',async t=>{
  const h=await settledMail(t,'miss'),p=h.page;
  for(const [lives,retry] of [[3,'单击重试'],[2,'单击重试'],[1,'最后一命 · 单击重试'],[0,'单击重开本段']]) {
    p.lives=lives;
    assert.deepEqual(reviewFrame(p,p.phaseAt+449).lines,[p.failureHint]);
    assert.deepEqual(reviewFrame(p,p.phaseAt+450).lines,[retry+' · 双击复盘',p.failureHint]);
  }
});

test('last life can restart the section on one deliberate retry with the same guard and no first tap leaking through',async t=>{
  for(const source of ['Enter','GlobalHook','paired']) {
    const h=await settledMail(t,'last'),p=h.page;
    const at=p.phaseAt;
    p.inputCode=source==='paired'?'Enter':source;
    h.setTime(at+449);
    assert.doesNotMatch(pauseFrame(p,h.now()).lines.join(''),/重试/);
    reviewKey(p,source==='paired'?'GlobalHook':source);
    if(source==='paired') {
      h.setTime(at+460);
      reviewKey(p,'Enter');
    }
    h.frameAt(at+870);
    assert.equal(p.phase,'result');
    assert.equal(p.lives,0);
    assert.match(pauseFrame(p,h.now()).lines.join(''),/单击重开本段.*双击复盘/);
    reviewKey(p,source==='paired'?'GlobalHook':source);
    if(source==='paired') reviewKey(p,'Enter');
    if(source!=='Enter') {
      h.frameAt(at+1289);
      assert.equal(p.phase,'result');
      h.frameAt(at+1291);
    }
    assert.equal(p.phase,'cue',source);
    assert.equal(p.game.id,'moon');
    assert.equal(p.lives,4);
    assert.equal(p.stageMisses,0);
    assert.equal(p.tappedAt,null);
    assert.deepEqual(p.scoring,freshScore());
    assert.equal(p.checkpoint.offset,0);
    h.noCampaignIO();
  }
});

test('last-life correction holds without animation frames, stays reviewable and wakes only for a fresh retry',async t=>{
  for(const source of ['Enter','GlobalHook','paired']) {
    const h=await settledMail(t,'last'),p=h.page;
    const end=p.phaseAt+p.resultDuration;
    const live=pauseFrame(p,end);
    h.frameAt(end);
    assert.equal(p.phase,'defeat');
    assert.equal(p.lives,0);
    assert.equal(p.data.showScreenFrame,false);
    assert.equal(p.frame,null);
    h.setTime(end+60000);
    assert.deepEqual(pauseFrame(p,h.now()),live);
    p.inputCode=source==='paired'?'Enter':source;
    reviewKey(p,'GlobalHook');
    if(source==='paired') reviewKey(p,'Enter');
    reviewKey(p);
    assert.equal(p.phase,'help');
    assert.equal(p.resultContact,null);
    assert.equal(p.helpReturn.canExample,true);
    reviewKey(p);
    assert.ok(p.helpReturn.example);
    reviewKey(p,'Enter');
    assert.equal(p.phase,'defeat');
    assert.equal(p.frame,null);
    assert.deepEqual(pauseFrame(p,h.now()),live);
    h.setTime(h.now()+1000);
    if(source==='paired') {
      reviewKey(p,'GlobalHook');
      h.frameAt(h.now()+421);
      assert.equal(p.phase,'defeat','raw notification alone cannot refill on an Enter device');
      assert.equal(p.frame,null);
    }
    reviewKey(p,source==='paired'?'GlobalHook':source);
    if(source==='paired') reviewKey(p,'Enter');
    if(source!=='Enter') {
      h.frameAt(h.now()+419);
      assert.equal(p.phase,'defeat');
      h.frameAt(h.now()+2);
    }
    assert.equal(p.phase,'cue');
    assert.equal(p.lives,4);
    assert.equal(p.tappedAt,null);
  }
});

test('every ordinary stage holds its last correction and original example across a full-life retry',async()=>{
  const h=await loadGame({campaignRandomSource:()=>.19}),p=h.page;
  await h.start();
  let checked=0;
  for(const [offset,{game}] of campaignStages.entries()) {
    if(game.endless) continue;
    p.checkpoint.offset=offset;
    p.stageMisses=2;
    p.enterCampaignStage(h.now());
    h.playing();
    p.lives=1;
    // Miss a required action, or deliberately break a no-touch solution.
    if(!p.game.demo(clone(p.roundState)).length) {
      h.updateAt(p.phaseAt+.55*p.duration);
      if(p.phase==='playing') p.playPress(h.now());
    }
    if(p.phase==='playing') h.updateAt(p.phaseAt+p.duration);
    assert.equal(p.phase,'result',game.id);
    assert.equal(p.hit,false,game.id);
    const end=p.phaseAt+p.resultDuration,frame=pauseFrame(p,end);
    h.updateAt(end);
    assert.equal(p.phase,'defeat',game.id);
    assert.deepEqual(pauseFrame(p,end+20000),frame,game.id);
    reviewKey(p);
    reviewKey(p);
    assert.ok(p.helpReturn.example,game.id);
    reviewKey(p,'Enter');
    assert.deepEqual(pauseFrame(p,h.now()),frame,game.id);
    reviewKey(p,'Enter');
    assert.equal(p.phase,'cue',game.id);
    assert.equal(p.game.id,'moon');
    assert.equal(p.stageMisses,0);
    assert.equal(p.lives,4);
    assert.equal(p.tappedAt,null);
    assert.equal(p.checkpoint.offset,0);
    checked++;
  }
  assert.equal(checked,38);
  p.onUnload();
});

test('sleep cancels a queued refill on the stationary correction',async t=>{
  const h=await settledMail(t,'last'),p=h.page;
  h.frameAt(p.phaseAt+p.resultDuration);
  reviewKey(p,'GlobalHook');
  assert.ok(p.resultContact.skip);
  p.onHide();
  h.setTime(h.now()+30000);
  p.onShow();
  h.frameAt(h.now()+500);
  assert.equal(p.phase,'defeat');
  assert.equal(p.lives,0);
  assert.equal(p.resultContact,null);
  assert.equal(p.frame,null);
});

test('a second clean glasses run shortens only familiar public rules, preserving live timing, marks and memory reveals',async t=>{
  let faster=0,saved=0;
  for(const first of [0,20]) {
    const h=await loadGame({campaignRandomSource:()=>0,initialSession:null}),p=h.page;
    const original=[],marks=[];
    for(let pass=0;pass<2;pass++) {
      await h.start();
      if(first) {p.checkpoint.offset=first;p.enterCampaignStage(h.now());h.clearStories()}
      for(let i=0;i<19;i++) {
        const g=p.game, plan=g.demo(clone(p.roundState));
        const before=[p.instruction,p.duration,plan];
        if(!pass) {
          assert.ok(p.cueDuration>520,g.id);
          original.push(before);
        } else {
          const quick=i>=3 && !g.id.startsWith('iq-');
          assert.deepEqual(before,original[i],g.id);
          const silent=quick && [5,23,24,25,27,28,31,34,35,36,37,38,39].includes(first+i+1);
          assert.equal(p.cueDuration,g.campaignTier!=null?1250:silent?160:quick?320:520,g.id);
          if(quick) { faster++; saved+=520-p.cueDuration; }
        }
        h.playing();
        const start=p.phaseAt;
        for(const at of plan) {
          h.updateAt(start+at*p.duration);
          p.playPress(h.now());
        }
        while(p.phase==='playing' && h.now()<start+p.duration+1) h.updateAt(Math.min(start+p.duration+1,h.now()+25));
        assert.equal(p.hit,true,g.id);
        if(!pass) marks.push(p.campaignMarks[first+i]);
        else assert.equal(p.campaignMarks[first+i],marks[i],g.id);
        h.continueRound();
      }
      assert.equal(p.scoring.points,19);
    }
    h.noCampaignIO();p.onUnload();
  }
  assert.equal(faster,28);
  assert.equal(saved,7520);
  t.diagnostic('Two returning weeks with three fresh clears each saved '+saved+' ms');
});

test('a repeated tip moves to review only after real reading time, and a retry restores it',async()=>{
  for(const shown of [0,649,650]) {
    const h=await loadGame({campaignRandomSource:()=>0,initialSession:null}),p=h.page;
    const clear=()=>{
      h.playing();
      h.updateAt(p.phaseAt+p.duration*(p.roundState.center-.09));
      p.playPress(h.now());
      assert.ok(p.hit && p.precisionNote);
    };
    await h.start();clear();
    const tip=p.precisionNote,full=p.resultDuration;
    assert.ok(p.showAdvice);
    h.setTime(p.phaseAt+800);p.paint(h.now());
    h.setTime(h.now()+shown);p.paint(h.now());
    await h.start();clear();
    assert.equal(p.precisionNote,tip);
    assert.equal(p.showAdvice,shown<650);
    assert.equal(p.resultDuration,shown<650?full:1200);
    reviewKey(p);
    assert.equal(p.data.prompt,tip);
    reviewKey(p,'Enter');
    await h.start();
    await h.completeRound(false);h.continueRound();
    clear();
    assert.equal(p.showAdvice,true);
    h.noCampaignIO();p.onUnload();
  }
});

test('a familiar opening still respects new rules, recovery, ownership and the cue edge',async()=>{
  let seed=0;
  const h=await loadGame({campaignRandomSource:()=>seed/2**32}),p=h.page;
  await h.start();
  const enter=(offset,misses=0,recovery=0)=>{
    p.checkpoint.offset=offset;
    p.stageMisses=misses;
    p.recovery=recovery;
    p.scoring.combo=4;
    p.enterCampaignStage(h.now());
    h.clearStories();
    return p.cueDuration;
  };
  assert.ok(enter(28)>520);
  await h.completeRound();
  assert.equal(enter(28),320);
  assert.equal(enter(28,1),520);
  assert.equal(enter(28,0,10),520);
  assert.ok(enter(28,3)>520);
  seed=1;
  assert.equal(enter(28),1500);
  seed=0;
  for(const delay of [319,320]) {
    assert.equal(enter(28),320);
    h.updateAt(p.phaseAt+delay);
    p.playPress(h.now());
    assert.equal(p.phase,'playing');
    assert.equal(p.exampleHistory.count,1);
    assert.equal(p.tappedAt,0);
  }
  enter(28,1);
  await h.completeRound();
  assert.equal(enter(28),520,'a retry clear does not establish fluency');
  await h.completeRound();
  assert.equal(enter(28),320);
  p.onHide();h.identity(session('different-player'));p.onShow();
  assert.equal(enter(28),520);
  p.onUnload();
});

// Capture drawing commands too. Equal canvas geometry alone cannot detect
// a flashing caption, an expanding clock or a change of the lit object.
function openingPicture(p,time) {
  const marks=[];
  const ctx=new Proxy({measureText:s=>({width:s.length*12})},{
    set(o,k,v){marks.push([k,v]);o[k]=v;return true},
    get:(o,k)=>o[k]??((...args)=>marks.push([k,...args])),
  });
  p.paintGame(ctx,time);
  return marks;
}

test('fifteen mastered first signals keep the same pose without a second moving caption',async()=>{
  for(const n of [5,23,24,25,27,28,30,31,33,34,35,36,37,38,39]) {
    const h=await loadGame({campaignRandomSource:()=>0,initialSession:null}),p=h.page;
    await h.start();
    const enter=()=>{
      p.checkpoint.offset=n-1;p.scoring.combo=4;p.stageMisses=0;
      p.enterCampaignStage(h.now());h.clearStories();
    };
    enter();
    const frames=[];
    for(let pass=0;pass<2;pass++) {
      const cue=reviewFrame(p,h.now());
      const quiet=pass===1 && ![30,33].includes(n);
      if(quiet) {
        assert.deepEqual(cue.lines,[],n+' no rule flash');
        assert.equal(p.cueDuration,160);
      } else assert.ok(cue.lines.length,n+' keeps its rule or opening action');
      const plan=p.game.demo(clone(p.roundState));
      const still=quiet && openingPicture(p,h.now());
      if(quiet) assert.deepEqual(openingPicture(p,h.now()+159),still,n+' holds the same first frame');
      h.playing();
      if(quiet) assert.deepEqual(openingPicture(p,h.now()),still,n+' starts without a visual cut');
      const start=p.phaseAt;
      for(const at of [0,plan[0]]) {
        h.updateAt(start+at*p.duration);
        const f=reviewFrame(p,h.now());
        assert.deepEqual(f.geometry,cue.geometry);
        if(!pass) frames.push(f);
        else {
          const before=frames.shift();
          assert.deepEqual(f.geometry,before.geometry);
          assert.deepEqual(f.lines,before.lines.slice(0,-1),n+' hides only the play caption');
        }
      }
      const checkFollow=()=>{
        if(p.phase!=='playing') return;
        const f=reviewFrame(p,h.now());
        if(!pass) {
          if(n>=21 && p.game.handsOff((h.now()-start)/p.duration,p.roundState))
            assert.deepEqual(f.lines,[],n+' lets the object finish');
          else assert.ok(f.lines.length,n+' teaches on first play');
          frames.push(f);
        } else {
          const before=frames.shift();
          assert.deepEqual(f.geometry,before.geometry);
          const urgent=before.lines.at(-1)?.includes('最后一趟');
          const silent=n!==28 || p.roundState.finishing;
          assert.deepEqual(f.lines,silent && !urgent?before.lines.slice(0,-1):before.lines,n+' follow-up');
        }
      };
      for(const at of plan) {
        h.updateAt(start+at*p.duration);
        if(at!==plan[0]) checkFollow();
        p.playPress(h.now());
        checkFollow();
      }
      while(p.phase==='playing' && h.now()<start+p.duration+1) h.updateAt(Math.min(start+p.duration+1,h.now()+25));
      assert.equal(p.campaignMarks[n-1],true,n+' earns precision');
      enter();
    }
    p.onUnload();
  }
});

test('help restores live timing words for the rest of a mastered round, as does a retry',async()=>{
  const h=await loadGame({campaignRandomSource:()=>0,initialSession:null}),p=h.page;
  await h.start();
  const enter=(misses=0)=>{
    p.checkpoint.offset=23;p.scoring.combo=4;p.stageMisses=misses;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
    return reviewFrame(p,h.now()).lines;
  };
  const full=enter();
  h.updateAt(p.phaseAt+p.duration*p.game.demo(clone(p.roundState))[0]);
  p.playPress(h.now());
  while(p.phase==='playing') h.updateAt(h.now()+25);
  assert.equal(p.campaignMarks[23],true);
  assert.deepEqual(enter(),full.slice(0,-1));
  p.showHelp(h.now());
  assert.ok(reviewFrame(p,h.now()).lines.length);
  h.setTime(h.now()+900);
  p.resumeFromHelp(h.now());
  assert.deepEqual(reviewFrame(p,h.now()).lines,full);
  assert.deepEqual(enter(1),full);
  p.onUnload();
});

test('a clean ordinary clear keeps the headlights caption even after an earlier precise run',async()=>{
  const h=await loadGame({campaignRandomSource:()=>0,initialSession:null}),p=h.page;
  await h.start();
  const enter=()=>{
    p.checkpoint.offset=4;p.scoring.combo=4;p.stageMisses=0;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
    return reviewFrame(p,h.now()).lines;
  };
  const full=enter();
  for(const precise of [true,false]) {
    const at=p.roundState.windowCenters[0]-(precise ? .10 : 0);
    h.updateAt(p.phaseAt+at*p.duration);
    p.playPress(h.now());
    assert.equal(p.hit,true);
    assert.equal(p.campaignMarks[4],precise);
    assert.deepEqual(enter(),precise?full.slice(0,-1):full);
    assert.equal(p.cueDuration,precise?160:320);
  }
  p.onUnload();
});

test('guided cuts, bowls and guests keep one glasses caption per action even after a planned tap expires',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  await h.start();
  for(const [n,expected] of [
    [27,['等刀变白','点一下，切一刀','等刀再亮','点一下，切一刀','等刀抬起']],
    [31,['等碗亮','点一下，放碗','等碗再亮','点一下，放碗','等落稳']],
    [33,['点一下，放一位','等门牌亮','点一下，放一位','等门牌亮','点一下，放一位','放齐了，停手']],
  ]) {
    p.checkpoint.offset=n-1;p.stageMisses=3;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
    const start=p.phaseAt,d=p.duration,plan=p.game.demo(clone(p.roundState)),runs=[];
    for(let ms=0;ms<=d && p.phase==='playing';ms+=25) {
      if(plan[0]*d<=ms) {h.updateAt(start+d*plan.shift());p.playPress(h.now())}
      h.updateAt(start+ms);
      if(p.phase!=='playing') break;
      const [line]=reviewFrame(p,h.now()).lines;
      if(line!==runs.at(-1)) runs.push(line);
    }
    assert.deepEqual(runs,expected,'stage '+n);
    assert.equal(plan.length,0);
  }
  p.onUnload();
});

test('a stalled guided gate keeps the last call and warns on a premature second press',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  await h.start();
  const enter=()=>{
    p.checkpoint.offset=32;p.stageMisses=3;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
  };
  enter();
  h.updateAt(p.phaseAt+p.duration*(p.roundState.lastCalls[0]-1)/1200);
  assert.ok(reviewFrame(p,h.now()).lines.includes('快关门了，点一下'));
  enter();
  const [first,next]=p.game.demo(clone(p.roundState));
  h.updateAt(p.phaseAt+p.duration*first);p.playPress(h.now());
  for(let t=first+.005;t<next;t+=.005) {
    h.updateAt(p.phaseAt+p.duration*t);
    const s=p.roundState;
    if(s.walkers.at(-1)?.x>s.gate+s.gap*.74) break;
  }
  p.playPress(h.now());
  assert.ok(reviewFrame(p,h.now()).lines.includes('抢早了，等亮'));
  h.updateAt(p.phaseAt+p.duration*next);
  assert.ok(reviewFrame(p,h.now()).lines.includes('点一下，放一位'));
  p.onUnload();
});

async function masteredMarket(n,seed=0) {
  const h=await loadGame({campaignRandomSource:()=>seed/4294967296,initialSession:null}),p=h.page;
  await h.start();
  const enter=()=>{
    p.checkpoint.offset=n-1;p.stageMisses=0;p.scoring.combo=4;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
  };
  enter();
  const at=t=>h.updateAt(p.phaseAt+t*p.duration);
  const press=t=>{at(t);p.playPress(h.now())};
  for(const t of p.game.demo(clone(p.roundState))) press(t);
  while(p.phase==='playing') h.updateAt(h.now()+25);
  assert.equal(p.campaignMarks[n-1],true);
  enter();
  assert.ok(p.objectOnly);
  return {p,enter,at,press,lines:()=>reviewFrame(p,h.now()).lines};
}

test('familiar push and pull keep the first invitation, then let the sign lead until a mistake',async t=>{
  for(const n of [21,22]) {
    const {p,enter,at,press,lines}=await masteredMarket(n);
    t.after(()=>p.onUnload());
    const [a,b]=p.game.demo(p.roundState);
    assert.deepEqual(lines(),[p.openingAction]);
    press(a);
    assert.deepEqual(lines(),[]);
    at(b);
    assert.deepEqual(lines(),[]);
    press(b);
    assert.deepEqual(lines(),[]);
    enter();
    press(a);
    press(a+.025);
    at(b);
    assert.deepEqual(lines(),[n===21?'接住了，双箭头亮再推':'还能补，双箭头亮再抽']);
  }
});

test('a sliding cup still calls for a catch after mastering the two pulls',async t=>{
  const {p,press,lines}=await masteredMarket(22,18);
  t.after(()=>p.onUnload());
  press(.1);
  assert.deepEqual(lines(),[]);
  const late=.1+p.roundState.reachTime+.24;
  press(late);
  assert.deepEqual(lines(),['再点，扶住杯子']);
  press(late+.05);
  assert.ok(p.roundState.heldCup);
  assert.deepEqual(lines(),[]);
});

test('the gate keeps its last call and an ignored early press restores words through the next opening',async()=>{
  const {p,enter,at,press,lines}=await masteredMarket(33);
  assert.ok(!lines().includes('点一下放人'));
  at((p.roundState.lastCalls[0]-1)/1200);
  assert.ok(lines().includes('快关门了，点一下'));
  enter();
  const [a,b]=p.game.demo(clone(p.roundState));
  press(a);
  let early;
  for(let t=a+.005;t<b;t+=.005) {
    at(t);
    const s=p.roundState;
    if(s.walkers.at(-1)?.x>s.gate+s.gap*.74) {early=t;break}
  }
  assert.ok(early);
  press(early);
  assert.ok(lines().includes('抢早了，等亮'));
  at(b);
  assert.ok(lines().includes('点一下放人'));
  p.onUnload();
});

test('a missed breath and the final fan sweep still ask for the changed action',async()=>{
  for(const n of [30,38]) {
    const {p,at,press,lines}=await masteredMarket(n);
    const [first]=p.game.demo(clone(p.roundState));
    press(first);
    const warning=n===30?'补吹一口':'最后一趟，扇！';
    let seen=false;
    for(let t=first+.01;t<1 && p.phase==='playing';t+=.01) {
      at(t);
      if(lines().includes(warning)) {seen=true;break}
    }
    assert.ok(seen,warning);
    p.onUnload();
  }
});

test('a mastered pearl keeps the starting action, follows the eyes, then explains the slower fallback',async()=>{
  const {p,at,press,lines}=await masteredMarket(29);
  const [first,second]=p.game.demo(clone(p.roundState));
  assert.ok(lines().some(line=>line.includes('点一下')));
  press(first);
  assert.ok(!lines().includes('等回弹'));
  at(second);
  assert.equal(p.game.hint(second,p.roundState),'双箭头亮了，推！');
  assert.ok(!lines().includes('双箭头亮了，推！'));
  let seen=false;
  for(let t=second+.01;t<1 && p.phase==='playing';t+=.01) {
    at(t);
    if(lines().includes('单箭头也能推')) {seen=true;break}
  }
  assert.ok(seen);
  p.onUnload();
});

function watchCorrection(h) {
  const p=h.page, e=p.helpReturn.example;
  for(let i=0;i<350 && !e.done;i++) {
    h.setTime(h.now()+100);
    p.paint(h.now());
  }
  assert.ok(e.done && e.won,p.game.id);
  return reviewFrame(p,h.now()).lines;
}

test('all 38 finished failure examples offer one direct retry without replaying the loss or spending another life',async()=>{
  const h=await loadGame({campaignRandomSource:()=>.19}),p=h.page;
  await h.start();
  let checked=0;
  for(const [offset,{game}] of campaignStages.entries()) {
    if(game.endless) continue;
    p.checkpoint.offset=offset;p.stageMisses=1;
    p.enterCampaignStage(h.now());h.playing();
    const last=offset%2===0;
    p.lives=last?1:3;
    if(!p.game.demo(clone(p.roundState)).length) {
      h.updateAt(p.phaseAt+.55*p.duration);
      if(p.phase==='playing') p.playPress(h.now());
    }
    if(p.phase==='playing') h.updateAt(p.phaseAt+p.duration);
    assert.equal(p.hit,false,game.id);
    if(last) h.updateAt(p.phaseAt+p.resultDuration);
    const before=clone([p.checkpoint,p.scoring,p.campaignMarks]),state=p.roundState;
    reviewKey(p);reviewKey(p);
    const lines=watchCorrection(h);
    assert.ok(lines.includes((last?'单击重开本段':'单击重试')+'·双击看原局'),game.id);
    assert.equal(p.data.helpSingleHint.replace(' · ','·'),lines[0]);
    assert.doesNotMatch(lines.join('/'),/原局 · 刚才/);
    reviewKey(p,'GlobalHook');
    assert.equal(p.phase,'help');
    reviewKey(p,'Enter');
    assert.equal(p.phase,'cue',game.id);
    assert.equal(p.game.id,last?'moon':game.id);
    assert.notEqual(p.roundState,state);
    assert.equal(p.stageMisses,last?0:2);
    assert.equal(p.lives,last?4:2);
    assert.equal(p.tappedAt,null);
    assert.equal(p.helpReturn,null);
    if(last) assert.equal(p.checkpoint.offset,0);
    else assert.deepEqual([p.checkpoint,p.scoring,p.campaignMarks],before);
    checked++;
  }
  assert.equal(checked,38);
  h.noCampaignIO();p.onUnload();
});

test('a failed equal-count review recalls the actual mistake and double tap still restores the original',async t=>{
  const h=await framedCampaign(t,0),p=h.page;
  h.frameAt(p.phaseAt+100);
  p.playPress(h.now());
  if(p.phase==='playing') h.updateAt(p.phaseAt+p.duration);
  assert.equal(p.hit,false);
  reviewKey(p);reviewKey(p);
  const lines=watchCorrection(h);
  assert.ok(lines.includes('原局 · '+p.failureHint.replace(/^刚才/,'')),lines.join('/'));
  reviewKey(p);
  assert.equal(p.helpReturn.example,null);
  reviewKey(p,'Enter');
  assert.equal(p.phase,'result');
});

test('a press spanning the last demo frame keeps continue, including raw touch paired with later Enter',async t=>{
  for(const paired of [false,true]) {
    const h=await settledMail(t,'last'),p=h.page;
    reviewKey(p);reviewKey(p);
    const e=p.helpReturn.example, key={code:'Enter',preventDefault(){}};
    if(paired) reviewKey(p,'GlobalHook');
    else p.onKeyDown(key);
    // The final picture arrives between the contact and its confirmation.
    for(let i=0;i<350 && !e.done;i++) e.advance(100);
    p.paint(h.now());
    assert.ok(p.helpReturn.retryShown);
    if(paired) p.onKeyDown(key);
    p.onKeyUp(key);
    assert.equal(p.phase,'result');
    assert.equal(p.lives,0);
  }
});

test('a finished winning demo still continues the original result',async t=>{
  const h=await settledMail(t,'perfect'),p=h.page;
  reviewKey(p);reviewKey(p);
  assert.match(watchCorrection(h).join('/'),/单击继续/);
  reviewKey(p,'Enter');
  assert.equal(p.phase,'result');
  assert.equal(p.hit,true);
});

test('the first open mouth or gate acts during reading, and a new leader is named before release',async()=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
  const guests=new Set();
  await h.start();
  for(const n of [30,33]) for(seed=0;seed<16;seed++) {
    p.checkpoint.offset=n-1;p.stageMisses=0;
    p.enterCampaignStage(h.now());h.clearStories();
    const first=p.instruction.split('先走')[0];
    if(n===33) guests.add(first);
    const cue=reviewFrame(p,h.now()).lines;
    assert.deepEqual(cue,[n===30?'点一下吹气，等张嘴再吹':'点一下放'+first+'，等门牌再亮']);
    const plan=p.game.demo(clone(p.roundState));
    h.setTime(p.phaseAt+Math.min(420,p.cueDuration-1));
    reviewKey(p,'Enter');
    assert.equal(p.phase,'playing');
    assert.equal(p.roundState.taps,1);
    assert.deepEqual(reviewFrame(p,h.now()).lines,p.objectOnly?[]:[n===30?'张嘴吹一口，闭嘴等':'门牌亮，再放一位']);
    for(const at of plan.slice(1)) {
      h.updateAt(p.phaseAt+(at-plan[0])*p.duration);
      reviewKey(p,'Enter');
    }
    while(p.phase==='playing') h.updateAt(h.now()+25);
    assert.equal(p.campaignMarks[n-1],true);
    assert.equal(p.exampleHistory.count,3);
  }
  assert.equal(guests.size,3);
  h.noCampaignIO();p.onUnload();
});

test('a lit familiar first frame accepts one real press across the short opening boundary',async()=>{
  for(const [n,seed,lit] of [[28,0,true],[28,3,false],[35,1,true],[35,2,false],[38,3,true],[38,4,true],[38,0,false]]) {
    const h=await loadGame({campaignRandomSource:()=>seed/2**32,initialSession:null}),p=h.page;
    await h.start();
    const enter=()=>{
      p.checkpoint.offset=n-1;p.stageMisses=0;p.scoring.combo=4;
      p.enterCampaignStage(h.now());h.clearStories();
    };
    enter();
    assert.ok(reviewFrame(p,h.now()).lines.length);
    h.playing();
    const start=p.phaseAt;
    for(const at of p.game.demo(clone(p.roundState))) {
      h.updateAt(start+at*p.duration);p.playPress(h.now());
    }
    while(p.phase==='playing') h.updateAt(h.now()+25);
    assert.equal(p.campaignMarks[n-1],true);
    let first;
    for(const delay of [0,159,160]) {
      enter();
      assert.equal(p.cueDuration,160);
      assert.equal(p.game.openingLit(p.roundState),lit);
      assert.deepEqual(reviewFrame(p,h.now()).lines,[]);
      h.updateAt(p.phaseAt+delay);
      p.playPress(h.now());
      assert.equal(p.phase,'playing');
      if(!lit && delay<160) {
        assert.equal(p.exampleHistory.count,0);
        assert.ok(reviewFrame(p,h.now()).lines.length);
      } else if(lit) {
        assert.equal(p.exampleHistory.count,1);
        assert.equal(p.tappedAt,0);
        assert.ok(!p.ignoredTap);
        first??=clone(p.roundState);
        assert.deepEqual(clone(p.roundState),first);
      }
    }
    enter();
    p.showHelp(h.now());
    assert.ok(reviewFrame(p,h.now()).lines.length);
    p.resumeFromHelp(h.now());
    assert.ok(reviewFrame(p,h.now()).lines.length);
    p.onUnload();
  }
});

test('the first five live captions stay still when the object signals a press',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>4/4294967296}),p=h.page;
  await h.start();
  for(const [offset,rule] of ['信封变白，轻点镜腿','灯亮一次，点一次','只点第二颗白泡','同章就点，不同等到底','双灯齐亮就点'].entries()){
    p.checkpoint.offset=offset;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
    const taps=p.game.demo(p.roundState);
    const at=t=>p.phaseAt+t*p.duration;
    for(const t of [0,...taps]){
      const {lines}=reviewFrame(p,at(t));
      assert.ok(lines.includes(rule),p.game.id+' '+JSON.stringify(lines));
      if(t>0 && offset===1 && t===taps[0]){
        h.updateAt(at(t));
        p.playPress(h.now());
      }
    }
  }
  p.onUnload();
});

test('the second five keep the rule beside the object through the first decision',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>1/4294967296}),p=h.page;
  await h.start();
  for(const [i,rule] of ['伞下有黑影才点','同留勾，异留叉，点一下切换',null,'白框亮，上下不同才点','选两组凑四只，变白才收'].entries()){
    p.checkpoint.offset=i+5;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
    const tap=p.game.demo(p.roundState)[0];
    for(const t of [0,tap/2,tap]){
      const {lines}=reviewFrame(p,p.phaseAt+t*p.duration);
      assert.ok(lines.includes(rule ?? p.openingAction),p.game.id+' '+JSON.stringify(lines));
    }
  }
  p.onUnload();
});

test('the third five keep their live rule steady as the object becomes actionable',async()=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  await h.start();
  for(const [i,rule] of ['睁眼再点一下','整张变白再点','打勾再点一下','两片不同才点，笑了别点','外圈变白就点停'].entries()){
    p.checkpoint.offset=i+10;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
    const [a,b]=p.game.demo(p.roundState);
    const at=t=>p.phaseAt+t*p.duration;
    h.updateAt(at(a));
    p.playPress(h.now());
    for(const t of [a+.001,b]){
      h.updateAt(at(t));
      const {lines}=reviewFrame(p,h.now());
      assert.ok(lines.includes(rule),p.game.id+' '+JSON.stringify(lines));
    }
  }
  p.onUnload();
});

test('only the idle salute shortens on glasses, with both second choices and the score clock intact',async t=>{
  for(const seed of [1,3,7,8]){
    const h=await loadGame({raf:true,initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
    t.after(()=>p.onUnload());
    await h.start();
    p.checkpoint.offset=18;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.frameAt(p.phaseAt+p.cueDuration);
    const s=p.roundState, [a,b]=p.game.demo(s), duration=p.duration;
    const next=(1+s.open)/2, normal=(next-a)*duration;
    renderFor(h,a*duration);
    p.playPress(h.now());
    assert.equal(s.completed,1);
    const wait=Math.min(normal,Math.max(620,normal/3));
    renderFor(h,wait/2);
    const halfway=(a+next)*duration/2;
    closeTime(p.playElapsed,halfway);
    const saved=p.restSaved;
    p.showHelp(h.now());
    h.setTime(h.now()+8000);
    reviewKey(p,'Enter');
    closeTime(h.now()-p.phaseAt,halfway);
    closeTime(p.restSaved,saved);
    h.frameAt(h.now()+3000);
    // A stalled frame contributes only 32 real milliseconds.
    closeTime(p.playElapsed,halfway+32*normal/wait);
    // Cross the boundary mid-frame. Only the part before it can speed up.
    renderFor(h,wait/2-32+47);
    closeTime(p.playElapsed,next*duration+47);
    closeTime(p.restSaved,normal-wait);
    renderFor(h,(b-next)*duration-47);
    closeTime(p.playElapsed,b*duration);
    p.playPress(h.now());
    assert.equal(p.hit,true);
    assert.equal(p.campaignMarks[18],true);
    closeTime(p.restSaved,normal-wait);
  }
});

test('memory captions hold their public rule from preparation through recall without revealing the answer',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const captions=[];
  p.context.fillText=function(text,x,y){captions.push([text,x,y,this.font,this.fillStyle]);};
  const read=at=>{
    captions.length=0;
    p.paintGame(p.context,p.phaseAt+at*p.duration);
    assert.equal(captions.length,1,p.game.id);
    return captions[0];
  };
  for(const n of [16,17,18,19]){
    for(seed=0;seed<32;seed++){
      p.checkpoint.offset=n-1;
      p.enterCampaignStage(h.now());
      h.clearStories();
      const s=p.roundState,open=s.checkAt??s.open;
      const rule=read(0);
      const expected=n===16?(s.swap==null?'记位置':s.swap2!=null?'换两次':'换一次')+'，王冠盖全白就点'
        : n===17?'记左右，选同一张或换过了'
        : n===18?'白框里亮暗变了就点，共'+(s.changes===2?'两':'一')+'处'
        : '记顺序，白铃同图就点';
      assert.equal(rule[0],expected);
      h.playing();
      if(n===17) {
        // Reading reveals the first card, then a blank back. The second
        // card cycles the public options in order, independently of truth.
        assert.match(read(0)[0],/^先记/);
        const blank=read((s.reveal+open)/2);
        assert.equal(blank[0],'等下一张');
        assert.deepEqual(blank.slice(1,3),rule.slice(1,3));
        for(const [i,choice] of s.badgeOrder.entries()) {
          const at=open+(1-open)*(i+.5)/s.badgeOrder.length;
          const caption=read(at);
          assert.equal(caption[0],(choice==='same'?'同一张':'换过了')+'？符合就点');
          assert.deepEqual(caption.slice(1,3),rule.slice(1,3));
        }
        continue;
      }
      for(const at of [0,s.reveal*.6,s.reveal-.001,s.reveal+.001,(s.reveal+open)/2,open-.001,open,open+.001])
        assert.deepEqual(read(at),rule,p.game.id);
      if(n===19){
        const [first]=p.game.demo(s);
        h.updateAt(p.phaseAt+first*p.duration);
        p.playPress(h.now());
        assert.equal(s.completed,1);
        const next=(1+s.open)/2,salute=read(first+.001);
        assert.deepEqual(salute,rule);
        for(const at of [next-.001,next,next+.001]) assert.deepEqual(read(at),salute);
      }
    }
  }
});

test('the first five stalls hold one caption through the timing window and release it after the action',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  for(const [i,rule] of ['双箭头亮一次，点一下','双箭头亮一次，点一下','脸亮就扶','桶亮就弹','脸变白就翻面'].entries()){
    p.checkpoint.offset=i+20;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
    const taps=p.game.demo(p.roundState),at=t=>p.phaseAt+t*p.duration;
    const first=taps.length>1?taps[0]:0, last=taps.at(-1);
    if(first) p.playPress(at(first));
    for(const time of [first+.001,last]){
      h.updateAt(at(time));
      assert.deepEqual(reviewFrame(p,h.now()).lines,[rule],p.game.id);
    }
    p.playPress(h.now());
    assert.deepEqual(reviewFrame(p,h.now()).lines,[],p.game.id);
  }
});

test('stall captions stay through a reversal and yield to recovery or a missed last chance',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const enter=(n,misses=0)=>{
    p.checkpoint.offset=n-1;
    p.stageMisses=misses;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
  };
  const read=(time,press=false)=>{
    h.updateAt(p.phaseAt+time*p.duration);
    if(press) p.playPress(h.now());
    return reviewFrame(p,h.now()).lines;
  };
  for(const [n,line] of [[21,'接住了，双箭头亮再推'],[22,'还能补，双箭头亮再抽']]){
    enter(n);
    const [a,b]=p.game.demo(p.roundState);
    read(a,true);
    read(a+.025,true);
    assert.deepEqual(read(b),[line]);
  }
  enter(23);
  assert.ok(!read(.90).includes('灯亮就扶'));
  assert.equal(p.phase,'result');
  assert.equal(p.hit,false);
  enter(24);
  assert.equal(p.game.hint(p.roundState.restart-.01,p.roundState),'等下一趟');
  assert.deepEqual(read(p.roundState.restart-.01),['桶亮就弹']);
  assert.deepEqual(read(p.roundState.restart+.01),['桶亮就弹']);
  // Skip the dark interval altogether on a coached attempt.
  enter(24,3);
  const aim=p.openingGuide.at, again=p.roundState.restart+aim;
  read(aim);
  read(p.roundState.restart+.01);
  assert.equal(p.openingGuide.at,again);
  read(again,true);
  while(p.phase==='playing') h.updateAt(h.now()+40);
  assert.equal(p.hit,true);
  enter(36);
  const [first]=p.game.demo(p.roundState);
  const back=p.game.retryCue(first+.12,p.roundState).at;
  assert.equal(p.game.hint(first+.12,p.roundState),'等它缩回');
  for(const at of [first,first+.12,back]) assert.deepEqual(read(at),['桥台亮就放']);
  assert.deepEqual(read(back+.095),['错过回程了']);
  enter(25);
  const [flip]=p.game.demo(p.roundState);
  assert.deepEqual(read(flip,true),[]);
  assert.deepEqual(read(flip+.02,true),['快翻回去']);
  assert.deepEqual(read(flip+.05,true),[]);
  p.showHelp(h.now());
  h.setTime(h.now()+900);
  p.resumeFromHelp(h.now());
  assert.deepEqual(reviewFrame(p,h.now()).lines,['等出炉']);
  enter(25,1);
  assert.deepEqual(read(p.game.demo(p.roundState)[0],true),['等出炉']);
});

test('kitchen rules stay still across repeated strokes and leave the finish to the object',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  for(const [n,rule] of [[26,'双箭头亮就点'],[27,'刀亮就切，共两刀'],[28,'刷头亮星就点'],[29,'见箭头点一下，共两次'],[30,'张嘴吹一口，闭嘴等']]){
    p.checkpoint.offset=n-1;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
    const taps=p.game.demo(p.roundState),at=t=>p.phaseAt+t*p.duration;
    const first=n>=29?taps[0]:0, next=taps[n>=29?1:0];
    if(first) p.playPress(at(first));
    for(const time of [first+.012,next]){
      h.updateAt(at(time));
      assert.deepEqual(reviewFrame(p,h.now()).lines,[n===27?'左缝先到，刀亮就切':rule],p.game.id);
    }
    for(const press of taps.filter(t=>t>=next)) {
      h.updateAt(at(press));
      p.playPress(h.now());
      const final=press===taps.at(-1);
      if(p.phase==='playing') assert.deepEqual(reviewFrame(p,h.now()).lines,final?[]:[rule],p.game.id);
      if(!final && n<29) {
        h.updateAt(at(press)+120);
        assert.deepEqual(reviewFrame(p,h.now()).lines,[rule],p.game.id);
      }
    }
  }
});

test('the late stalls hold a single line at the action and preserve the gate warning and return sweep',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const enter=n=>{
    p.checkpoint.offset=n-1;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
    return p.game.demo(clone(p.roundState));
  };
  const read=(time,press=false)=>{
    h.updateAt(p.phaseAt+time*p.duration);
    if(press) p.playPress(h.now());
    return reviewFrame(p,h.now()).lines;
  };
  for(const [n,rule] of [[31,'碗亮一次放一只'],[32,'双竖线等，双箭头点'],[34,'气泡变白就刮'],[35,'第一截绕钩，双箭头亮就收']]){
    const [a]=enter(n);
    for(const at of [a-.005,a]) assert.deepEqual(read(at),[rule],p.game.id);
  }
  const [a,b]=enter(33);
  assert.deepEqual(read(a,true),['门牌亮，再放一位']);
  assert.deepEqual(read(a+.02,true),['抢早了，等亮']);
  assert.deepEqual(read(b),['点一下放人']);
  assert.equal(p.roundState.served,1);
  const [sweep]=enter(34);
  assert.deepEqual(read(sweep+.5),['最后一趟，变白就刮']);
  assert.deepEqual(read(sweep+.5,true),[]);
});

test('the last stalls keep one action line and the rabbit reaches a stationary flight signal',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>2/4294967296}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const enter=n=>{
    p.checkpoint.offset=n-1;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
    return p.game.demo(clone(p.roundState));
  };
  const read=time=>{
    h.updateAt(p.phaseAt+time*p.duration);
    return reviewFrame(p,h.now()).lines;
  };
  for(const [n,line] of [[36,'桥台亮就放'],[37,'箱身亮就盖'],[38,'扇面亮就点']]){
    const [a]=enter(n);
    for(const at of [a-.005,a]) assert.deepEqual(read(at),[line],p.game.id);
  }
  enter(39);
  const s=p.roundState;
  assert.deepEqual(read(s.passes[0]),[p.instruction]);
  assert.deepEqual(read(s.passes[s.guest]),['拍子变白，点一下接兔子']);
  p.playPress(h.now());
  h.updateAt(h.now()+500);
  assert.equal(p.hit,true);
  h.continueRound();
  h.clearStories();
  h.playing();
  assert.ok(p.roundState.rabbitAboard);
  const lines=reviewFrame(p,h.now()).lines;
  assert.equal(lines.length,1);
  assert.match(lines[0],/^0\/3波.*换到下路/);
  p.playPress(h.now()+200);
  h.updateAt(p.phaseAt+360);
  const after=reviewFrame(p,h.now()).lines;
  assert.equal(after.length,1);
  assert.match(after[0],/^0\/3波/);
  assert.equal(p.phase,'playing');
});

test('a streak carries the same single instruction across the start on fourteen boards',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const targets=[5,6,23,24,25,26,27,28,32,34,35,36,37,38];
  const enter=(n,combo=3,recovery=0)=>{
    p.checkpoint.offset=n-1;
    p.scoring.combo=combo;
    p.recovery=recovery;
    p.stageMisses=0;
    p.lastInstructions?.clear();
    p.enterCampaignStage(h.now());
    h.clearStories();
  };
  for(const n of targets) {
    enter(n,2);
    assert.equal(p.continuousCue,!p.openingAction);
    assert.equal(p.cueDuration,1500);
    enter(n,4,10);
    assert.equal(p.continuousCue,!p.openingAction);
    assert.equal(p.cueDuration,1500);
    for(seed=0;seed<32;seed++) {
      enter(n);
      assert.equal(p.cueDuration,600,p.game.id);
      const rule=p.cueInstruction, original=p.instruction, start=p.phaseAt;
      const at=p.game.demo(p.roundState)[0];
      if(n!==35 && n!==38 && !(n===28 && p.game.openingLit(p.roundState)))
        assert.ok(at*p.duration>=(n===27?700:750),p.game.id);
      const captions=[];
      let first;
      p.context.fillText=function(text,x,y){captions.push([text,x,y,this.fillStyle,this.font])};
      for(const time of [start,start+599,start+600,start+601]) {
        h.updateAt(time);
        captions.length=0;
        p.paintGame(p.context,h.now());
        assert.deepEqual(captions.map(c=>c[0]),[rule],p.game.id);
        if(time===start) first=captions[0];
        else assert.deepEqual(captions[0],first,p.game.id);
      }
      assert.equal(p.phase,'playing');
      assert.equal(p.tappedAt,null);
      assert.equal(p.lastInstructions.get(p.game.id),original);
    }
    enter(n);
    h.setTime(p.phaseAt+599);
    p.playPress(h.now());
    assert.equal(p.phase,'playing');
    assert.equal(p.tappedAt,[28,35,38].includes(n) && p.game.openingLit(p.roundState)?0:null,'only a visible opening signal accepts a press');
  }
  for(let n=1;n<=40;n++) if(!targets.includes(n)) {
    enter(n);
    assert.equal(p.continuousCue,p.game.campaignTier==null && !p.game.endless && !p.openingAction,p.game.id);
    if(n>=16 && n<=19) assert.equal(p.cueDuration,n===17?1250:1500,'memory always keeps its own preview');
  }
});

test('eight timing boards teach precision on demand and resume at the same single action',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>2/4294967296}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  for(const n of [15,23,24,31,36,37,38,39]){
    p.checkpoint.offset=n-1;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.playing();
    const [a,b]=p.game.demo(clone(p.roundState));
    if(n===15){
      h.updateAt(p.phaseAt+a*p.duration);
      p.playPress(h.now());
    }
    const at=n===15?b:n===39?p.roundState.passes[0]:a;
    h.updateAt(p.phaseAt+at*p.duration);
    const frame=reviewFrame(p,h.now());
    assert.equal(frame.lines.length,1,p.game.id);
    if(n===39) assert.equal(frame.lines[0],p.instruction,'the optional passenger must be announced before the first pass');
    else assert.doesNotMatch(frame.lines[0],/，|最准|精准|黑星/);
    const elapsed=h.now()-p.phaseAt;
    reviewKey(p);
    reviewKey(p);
    reviewKey(p);
    assert.equal(p.helpReturn.page,'precision',p.game.id);
    assert.match(p.game.precisionTip,n===38?/双箭头/:/星/);
    assert.ok(reviewFrame(p,h.now()).lines.includes('精准 · '+p.game.precisionTip));
    h.setTime(h.now()+2000);
    p.resumeFromHelp(h.now());
    assert.ok(Math.abs(h.now()-p.phaseAt-elapsed)<.01);
    assert.deepEqual(reviewFrame(p,h.now()),frame,p.game.id);
  }
});

test('the kitchen passes only the last earned prop through retry, review and the next win',async t=>{
  let seed=1;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=25;
  p.enterCampaignStage(h.now());
  const gifts=[null,{dumplingCurl:'flying'},{shadesSide:-1},{duckSide:-1},{pearlCrown:'long'}];
  const captions=[/饺子/,/胡子/,/墨镜/,/小鸭/,/戴冠/];
  for(const [i,gift] of gifts.entries()){
    h.clearStories();
    if(i===1){
      await h.completeRound(false);
      h.continueRound();
    }
    h.playing();
    assert.deepEqual(p.roundProps,gift);
    const s=p.roundState,start=p.phaseAt,score=clone(p.scoring);
    const taps=p.game.demo(clone(s)),live=pauseFrame(p,start);
    for(const key of Object.keys(gift||{})) delete s[key];
    assert.deepEqual(p.game.demo(clone(s)),taps);
    assert.deepEqual(pauseFrame(p,start),live);
    Object.assign(s,gift);
    for(const at of taps){
      h.updateAt(start+at*p.duration);
      p.playPress(h.now());
    }
    if(p.phase==='playing') h.updateAt(start+p.duration);
    assert.equal(p.hit,true,p.game.id);
    assert.deepEqual(p.scoring,scoreWin(score,{perfect:true}).state);
    assert.match(p.data.prompt,captions[i]);
    if(gift){
      const end=p.phaseAt+650,withGift=pauseFrame(p,end);
      for(const key of Object.keys(gift)) delete s[key];
      assert.notDeepEqual(pauseFrame(p,end).board,withGift.board);
      Object.assign(s,gift);
      reviewKey(p);
      const game=p.game;
      let seen=false;
      p.game={...game,demo(sample){
        for(const [key,value] of Object.entries(gift)) assert.equal(sample[key],value);
        seen=true;
        return game.demo(sample);
      }};
      reviewKey(p);
      assert.ok(seen);
      reviewKey(p,'Enter');
      p.game=game;
    }
    seed=[0,3,1,0,0][i];
    h.continueRound();
  }
  assert.equal(p.game.id,'w2-bowls');
  assert.equal(p.openingCarry,null);
  assert.equal(p.roundProps,null);
  h.noCampaignIO();
});

test('a contact after confirmation settles exactly once without a replay tap or an extra telemetry click',async t=>{
  const events=[];
  const telemetry={enabled:()=>true,start(){},event:e=>events.push(e),finish(){},checkpoint(){},flush(){},suspend(){}};
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>1/4294967296,telemetry}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=6;
  p.enterCampaignStage(h.now());
  h.playing();
  const [at]=p.game.demo(p.roundState);
  p.playPress(p.phaseAt+at*p.duration);
  const start=p.phaseAt+p.roundState.solvedAt*p.duration;
  h.updateAt(start+340);
  assert.equal(p.phase,'playing');
  const history=clone(p.exampleHistory), answer=clone(p.roundState), last=p.tappedAt;
  const tapSounds=[];
  p.roundFeedback.tap=(...args)=>tapSounds.push(args);
  h.setTime(start+350);
  const key={code:'GlobalHook',preventDefault(){}};
  p.onKeyDown(key);
  p.onKeyUp(key);
  assert.equal(p.phase,'result');
  assert.ok(p.hit && p.campaignMarks[6]);
  assert.deepEqual(p.roundState,answer);
  assert.deepEqual(p.exampleHistory,history);
  assert.equal(p.tappedAt,last);
  assert.deepEqual(tapSounds,[]);
  h.updateAt(start+360);
  assert.equal(p.scoring.points,1);
  assert.deepEqual(events.filter(e=>e[0]===2).map(e=>[e[2],e[4]]),[[2,1]]);
});

test('a stalled display does not spend the last editable milliseconds before a temple contact',async t=>{
  const h=await loadGame({raf:true,initialSession:null,campaignRandomSource:()=>1/4294967296}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=6;
  p.enterCampaignStage(h.now());
  h.clearStories();
  h.frameAt(p.phaseAt+p.cueDuration);
  const [at]=p.game.demo(p.roundState);
  renderFor(h,at*p.duration);
  p.playPress(h.now());
  renderFor(h,340);
  assert.ok(p.roundState.solvedAt!=null);
  h.setTime(h.now()+1000);
  p.onKeyDown({code:'Enter',preventDefault(){}});
  assert.equal(p.phase,'playing');
  assert.equal(p.roundState.solvedAt,null);
  assert.equal(p.exampleHistory.count,2);
});

test('glasses keep the whole sock bow, trim only idle time and preserve the next hat across pause and stalls',async t=>{
  for(const seed of [0,2,3,10]) {
    const h=await loadGame({raf:true,initialSession:null,campaignRandomSource:()=>seed/4294967296}),p=h.page;
    t.after(()=>p.onUnload());
    await h.start();
    p.checkpoint.offset=9;
    p.enterCampaignStage(h.now());
    h.clearStories();
    h.frameAt(p.phaseAt+p.cueDuration);
    const s=p.roundState,[a,b]=p.game.demo(s),ms=p.duration;
    const slot=.92/3,end=(.08+slot*(1+Math.floor((a-.08)/slot)))*ms;
    renderFor(h,a*ms);
    p.playPress(h.now());
    assert.ok(s.total>0 && s.total<4);
    renderFor(h,310);
    closeTime(p.restSaved,0);
    const idle=end-a*ms-320, wait=Math.min(idle,Math.max(300,idle/4));
    // This one frame straddles the last ten milliseconds of the bow.
    h.frameAt(h.now()+90);
    closeTime(p.playElapsed,a*ms+320+80*idle/wait);
    const saved=p.restSaved;
    p.showHelp(h.now());
    h.setTime(h.now()+6000);
    reviewKey(p,'Enter');
    closeTime(p.restSaved,saved);
    h.frameAt(h.now()+2000);
    closeTime(p.playElapsed,a*ms+320+112*idle/wait);
    renderFor(h,wait-112+29);
    closeTime(p.playElapsed,end+29);
    closeTime(p.restSaved,idle-wait);
    renderFor(h,b*ms-end-29);
    closeTime(p.playElapsed,b*ms);
    p.playPress(h.now());
    assert.equal(p.hit,true);
    assert.equal(p.campaignMarks[9],true);
    closeTime(p.restSaved,idle-wait);
  }
});

test('after an early crown tap the paused precision page no longer asks for a missing jewel',async t=>{
  const h=await loadGame({raf:true,initialSession:null,campaignRandomSource:()=>32/4294967296}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=15;
  p.enterCampaignStage(h.now());
  h.clearStories();
  h.frameAt(p.phaseAt+p.cueDuration);
  renderFor(h,220);
  p.playPress(h.now());
  assert.equal(p.phase,'playing');
  reviewKey(p);
  reviewKey(p);
  reviewKey(p);
  assert.equal(p.helpReturn.page,'precision');
  const line=reviewFrame(p,h.now()).lines.join(' ');
  assert.match(line,/白盖/);
  assert.doesNotMatch(line,/宝石/);
});

test('glasses lamp review sings the first note once and stops it on return without spending a life',async t=>{
  const h=await loadGame({raf:true,initialSession:null,campaignRandomSource:()=>3/4294967296}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=17;
  p.enterCampaignStage(h.now());
  h.clearStories();
  const notes=[];
  p.playTone=n=>notes.push(n);
  h.frameAt(p.phaseAt+p.cueDuration);
  const first=p.roundState.original[0]?'high':'low';
  assert.deepEqual(notes,[first]);
  renderFor(h,p.duration);
  assert.equal(p.hit,false);
  const lives=p.lives;
  reviewKey(p);
  notes.length=0;
  let stops=0;
  p.sounds[first]={stop(){stops++},destroy(){}};
  reviewKey(p);
  p.paint(h.now());
  p.paint(h.now());
  assert.deepEqual(notes,[first]);
  reviewKey(p);
  assert.equal(stops,1);
  assert.equal(p.lives,lives);
});

test('a first-visit brush star accepts the same stroke before and after reading ends',async t=>{
  for(const seed of [0,3]) {
    const h=await loadGame({campaignRandomSource:()=>seed/2**32,initialSession:null}),p=h.page;
    t.after(()=>p.onUnload());
    await h.start();
    for(const offset of [-400,-1,0]) {
      p.checkpoint.offset=27;p.stageMisses=0;p.scoring.combo=5;
      p.lastInstructions?.clear();
      p.enterCampaignStage(h.now());h.clearStories();
      assert.equal(p.phase,'cue');
      assert.equal(p.cueDuration,600);
      assert.deepEqual(reviewFrame(p,h.now()).lines,['刷头亮星就点']);
      const lit=p.game.openingLit(p.roundState);
      assert.equal(lit,seed===0);
      assert.equal(!!p.openingAction,lit);
      const start=p.phaseAt+p.cueDuration;
      h.updateAt(start+offset);
      if(!lit && !offset) continue;
      reviewKey(p,'Enter');
      assert.equal(p.phase,'playing');
      assert.equal(p.roundState.taps,lit?1:0);
      assert.equal(p.exampleHistory.count,lit?1:0);
      if(!lit) continue;
      assert.equal(p.roundState.lastTap,0);
      for(let ms=20;p.phase==='playing' && ms<=p.duration;ms+=20) {
        h.updateAt(p.phaseAt+ms);
        if(p.phase==='playing' && p.game.readyCue(ms/p.duration,p.roundState)) reviewKey(p,'Enter');
      }
      assert.equal(p.hit,true);
      assert.equal(p.campaignMarks[27],true);
    }
  }
});

test('only a visible opening double arrow winds the reel, including across help and the start boundary',async t=>{
  for(const [seed,misses,lit] of [[1,0,true],[4,0,true],[0,0,false],[1,3,false]]) {
    for(const delay of [-1,0]) {
      const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
      t.after(()=>p.onUnload());
      await h.start();
      p.checkpoint.offset=34;p.stageMisses=misses;p.scoring.combo=4;
      p.enterCampaignStage(h.now());h.clearStories();
      const arrows=()=>{
        const lines=[];
        p.context.moveTo=(x,y)=>{if(y===31 && [171,181].includes(x)) lines.push(x)};
        p.paintGame(p.context,h.now());
        return lines.length;
      };
      assert.equal(arrows(),lit?2:0);
      p.showHelp(h.now());h.setTime(h.now()+710);p.resumeFromHelp(h.now());
      assert.equal(arrows(),lit?2:0);
      h.updateAt(p.phaseAt+p.cueDuration+delay);
      if(!lit && delay===0) continue;
      reviewKey(p,'Enter');
      assert.equal(p.phase,'playing');
      assert.equal(p.exampleHistory.count,Number(lit));
      assert.equal(p.roundState.taps,Number(lit));
      if(!lit) continue;
      assert.equal(p.roundState.pulledAt,0);
      assert.equal(arrows(),0);
      for(let ms=40;p.phase==='playing' && ms<=p.duration;ms+=40) {
        h.updateAt(p.phaseAt+ms);
        if(p.phase==='playing' && p.game.guideReady(ms/p.duration,p.roundState)) reviewKey(p,'Enter');
      }
      assert.equal(p.campaignMarks[34],true);
    }
  }
});

test('the last five service actions finish on the object and leave the grazing rescue readable',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const enter=n=>{
    p.checkpoint.offset=n-1;p.stageMisses=0;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
  };
  for(let n=31;n<=35;n++) {
    enter(n);
    const taps=p.game.demo(p.roundState),start=p.phaseAt;
    let silent=false;
    for(let ms=0;ms<=p.duration && p.phase==='playing';ms+=15) {
      while(taps.length && taps[0]*p.duration<=ms) {
        h.updateAt(start+taps.shift()*p.duration);
        p.playPress(h.now());
      }
      h.updateAt(start+ms);
      if(p.phase==='playing' && p.game.handsOff(ms/p.duration,p.roundState)) {
        assert.deepEqual(reviewFrame(p,h.now()).lines,[],p.game.id);
        silent=true;
      }
    }
    assert.ok(silent,n+' has a quiet finish');
    assert.equal(p.hit,true);
  }
  seed=8;enter(35);
  h.updateAt(p.phaseAt+755/1200*p.duration);
  assert.deepEqual(reviewFrame(p,h.now()).lines,['能擦边，点一下']);
});

test('the opening fan only lights when a press will launch wind, including guided retries',async t=>{
  for(const [seed,misses,lit] of [[3,0,true],[0,0,false],[3,3,false]]) {
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
    t.after(()=>p.onUnload());
    await h.start();
    p.checkpoint.offset=37;p.stageMisses=misses;p.scoring.combo=5;
    p.enterCampaignStage(h.now());h.clearStories();
    const arrows=[];
    p.context.lineTo=(x,y)=>{if(y===31 && Math.abs(x-172)<=10) arrows.push(x)};
    p.paintGame(p.context,h.now());
    assert.equal(arrows.length>0,lit);
    h.updateAt(p.phaseAt+p.cueDuration-1);
    reviewKey(p,'Enter');
    assert.equal(p.phase,'playing');
    assert.equal(!!p.roundState.gust,lit);
    assert.equal(p.exampleHistory.count,Number(lit));
    if(lit) {
      assert.equal(p.roundState.gust.at,0);
      assert.deepEqual(reviewFrame(p,h.now()).lines,['扇面亮就点']);
    }
  }
});

test('the final four stalls let the action finish in place, but retain the two cat rescues',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  for(const n of [36,37,38,39]){
    p.checkpoint.offset=n-1;p.stageMisses=0;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
    const press=at=>{
      h.updateAt(p.phaseAt+at*p.duration);
      p.playPress(h.now());
      return reviewFrame(p,h.now()).lines;
    };
    if(n===36) {
      assert.deepEqual(press(.5604078078647903),['托住了，等再亮']);
      press(.6763387906104766);
    } else if(n===37) {
      assert.deepEqual(press(.6568489702915215),['顶开了，等再亮']);
      press(.8326944851457607);
    } else for(const at of p.game.demo(p.roundState)) press(at);
    assert.equal(p.phase,'playing');
    assert.deepEqual(reviewFrame(p,h.now()).lines,[],p.game.id);
    h.updateAt(p.phaseAt+p.duration);
    assert.equal(p.hit,true);
  }
});

test('a deliberate first retry holds the live rule and clock still, without spending the first press',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const quick=new Set();
  for(const [offset,{game}] of campaignStages.entries()) {
    if(game.endless) continue;
    for(seed=0;seed<4;seed++) {
      p.stageMisses=0;p.lives=4;p.checkpoint.offset=offset;
      p.enterCampaignStage(h.now());h.clearStories();h.playing();
      p.finishRound(false,h.now());
      const old=p.roundState,loss=p.phaseAt;
      const before=reviewFrame(p,loss+449);
      assert.deepEqual(before.lines,[p.failureHint]);
      assert.deepEqual(reviewFrame(p,loss+450).geometry,before.geometry);
      h.setTime(loss+500);reviewKey(p,'Enter');
      assert.equal(p.phase,'cue',game.id);
      assert.notEqual(p.roundState,old);
      assert.equal(p.exampleHistory.count,0);
      if(p.openingAction || game.id.startsWith('iq-')) assert.equal(p.cueDuration,p.game.campaignTier!=null?850:520,game.id);
      if(p.cueDuration!==240) continue;
      quick.add(offset+1);
      const start=p.phaseAt,first=reviewFrame(p,start);
      assert.equal(first.lines.length,1);
      for(const ms of [0,239,240]) {
        h.updateAt(start+ms);
        assert.deepEqual(reviewFrame(p,h.now()),first,game.id);
        const bars=[];
        const ctx=Object.create(p.context);
        ctx.fillRect=(x,y,w,height)=>{if(y===86 && height===2) bars.push([x,w,ctx.fillStyle])};
        p.paintGame(ctx,h.now());
        assert.ok(bars.some(([x,w,ink])=>x===22 && w===300 && ink==='#777777'),game.id);
      }
      assert.equal(p.phase,'playing');
      assert.equal(p.tappedAt,null);
    }
  }
  assert.ok(quick.has(1) && quick.has(36));
});

test('automatic retries, new instructions and coaching keep their reading time',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();h.playing();
  p.finishRound(false,h.now());
  h.continueRound();
  assert.equal(p.cueDuration,520);
  h.playing();p.finishRound(false,h.now());
  h.setTime(p.phaseAt+500);reviewKey(p,'Enter');
  assert.equal(p.cueDuration,1100);
  assert.ok(p.openingGuide);
  p.checkpoint.offset=27;p.stageMisses=0;p.lives=4;
  p.enterCampaignStage(h.now());h.clearStories();h.playing();
  const rule=p.instruction;
  p.finishRound(false,h.now());seed=3;
  h.setTime(p.phaseAt+500);reviewKey(p,'Enter');
  assert.notEqual(p.instruction,rule);
  assert.equal(p.cueDuration,1500);
});

test('a mistaken lamp overrides the stable memory rule until the same switch is repaired',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=17;
  p.enterCampaignStage(h.now());h.clearStories();
  const rule=reviewFrame(p,h.now()).lines;
  h.playing();
  const s=p.roundState;
  const at=p.phaseAt+(s.open+.25*(1-s.open)/s.size)*p.duration;
  h.updateAt(at);
  assert.equal(s.answer[0],s.expected[0]);
  const tap=time=>{h.updateAt(time);p.playPress(time);};
  tap(at);
  assert.deepEqual(reviewFrame(p,h.now()).lines,['再点改回']);
  tap(at+410);
  assert.deepEqual(reviewFrame(p,h.now()).lines,rule);
});

test('the visible pipe turns once across auto-start, even when the first turn connects the cup',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const seen=new Set();
  for(const misses of [0,3]) for(seed=0;seed<48;seed++) {
    let before;
    for(const early of [true,false]) {
      p.checkpoint.offset=7;p.stageMisses=misses;p.lives=4;
      p.enterCampaignStage(h.now());h.clearStories();
      const s=p.roundState, plan=p.game.demo(s),turns=plan.length;
      seen.add(turns);
      const initial=s.rotation;
      assert.match(reviewFrame(p,h.now()).lines[0],turns===1?/黑星时更准/:/转管/);
      if(early) h.setTime(p.phaseAt+p.cueDuration-1);
      else h.playing();
      reviewKey(p,'GlobalHook');reviewKey(p,'Enter');
      assert.equal(s.rotation,(initial+1)%4);
      assert.deepEqual(p.exampleHistory,{count:1,taps:[{at:0,ignored:false}]});
      if(early) before=clone(s);
      else assert.deepEqual(s,before);
      if(turns===1) {
        assert.equal(s.solvedAt,0);
        assert.deepEqual(reviewFrame(p,h.now()).lines,['对了，停手！']);
      }
      for(const at of plan.slice(1)) {
        h.updateAt(p.phaseAt+at*p.duration);p.playPress(h.now());
      }
      h.updateAt(h.now()+600);
      assert.equal(p.hit,true);
      assert.equal(p.campaignMarks[7],turns>1 || !!s.onBeat);
    }
  }
  assert.deepEqual([...seen].sort(),[1,2,3]);
});

test('mastered machines keep the first instruction and let the object carry the second press',async t=>{
  for(const n of [11,12,13,15]) {
    const h=await loadGame({initialSession:null,campaignRandomSource:()=>0}),p=h.page;
    t.after(()=>p.onUnload());
    await h.start();
    const enter=misses=>{
      p.checkpoint.offset=n-1;p.stageMisses=misses;p.scoring.combo=4;p.recovery=0;p.lives=4;
      p.enterCampaignStage(h.now());h.clearStories();
      assert.equal(reviewFrame(p,h.now()).lines.length,1);
      h.playing();
      return p.game.demo(p.roundState);
    };
    for(const mastered of [false,true]) {
      const [a,b]=enter(0), start=p.phaseAt;
      h.updateAt(start+a*p.duration);p.playPress(h.now());
      for(const at of [a,b]) {
        h.updateAt(start+at*p.duration);
        assert.equal(reviewFrame(p,h.now()).lines.length,mastered?0:1,n+' after launch');
      }
      p.playPress(h.now());h.updateAt(h.now()+450);
      assert.equal(p.campaignMarks[n-1],true);
    }
    const [a]=enter(0);
    h.updateAt(p.phaseAt+a*p.duration);p.playPress(h.now());
    p.showHelp(h.now());p.resumeFromHelp(h.now()+500);
    assert.equal(reviewFrame(p,h.now()+500).lines.length,1);
    const [retry]=enter(1);
    h.updateAt(p.phaseAt+retry*p.duration);p.playPress(h.now());
    assert.equal(reviewFrame(p,h.now()).lines.length,1);
  }
});

test('first-time players keep a single caption in place across preparation and play',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const lines=[];
  p.context.fillText=function(text,x,y){lines.push([text,x,y,this.fillStyle,this.font]);};
  const caption=()=>{
    lines.length=0;
    p.paintGame(p.context,h.now());
    assert.equal(lines.length,1,p.game.id);
    return lines[0];
  };
  for(let n=1;n<=40;n++) for(seed=0;seed<16;seed++) {
    p.checkpoint.offset=n-1;p.scoring.combo=0;p.stageMisses=0;p.lastInstructions?.clear();
    p.enterCampaignStage(h.now());h.clearStories();
    const first=caption();
    h.updateAt(p.phaseAt+p.cueDuration-1);
    assert.deepEqual(caption(),first);
    h.updateAt(h.now()+1);
    assert.equal(p.phase,'playing');
    const live=caption();
    if(p.game.campaignTier==null) assert.deepEqual(live,first,p.game.id);
    else {
      assert.equal(first[0],p.instruction,p.game.id);
      assert.deepEqual(live.slice(1,3),first.slice(1,3),p.game.id);
      assert.ok(live[0],p.game.id);
    }
  }
});

test('market waits skip only idle time, including across pause, a stalled frame and the first recorded press',async t=>{
  for(const [n,seed] of [[34,0],[37,0],[37,2],[37,42]]) {
    const events=[];
    const telemetry={enabled:()=>true,start(){},event:e=>events.push(e),finish(){},checkpoint(){},flush(){},suspend(){}};
    const h=await loadGame({raf:true,initialSession:null,campaignRandomSource:()=>seed/2**32,telemetry}),p=h.page;
    t.after(()=>p.onUnload());
    await h.start();
    p.checkpoint.offset=n-1;p.enterCampaignStage(h.now());h.clearStories();
    h.frameAt(p.phaseAt+p.cueDuration);
    const s=p.roundState,d=p.duration;
    const [start,end,rate]=p.game.restWindow(s,d,0);
    const saved=(end-start)*(1-1/rate),half=(end-start)/rate/2;
    assert.ok(saved>0);
    renderFor(h,start+half);
    closeTime(p.playElapsed,start+half*rate);
    p.showHelp(h.now());h.setTime(h.now()+7000);reviewKey(p,'Enter');
    h.frameAt(h.now()+1800);
    closeTime(p.playElapsed,start+(half+32)*rate);
    renderFor(h,half-32+51);
    closeTime(p.playElapsed,end+51);
    closeTime(p.restSaved,saved);
    const at=(p.game.demo(s)[0]+(n===34?.5:0))*d;
    renderFor(h,at-p.playElapsed);
    closeTime(p.playElapsed,at);
    p.playPress(h.now());
    while(p.phase==='playing') h.frameAt(h.now()+40);
    assert.equal(p.hit,true);
    assert.equal(p.campaignMarks[n-1],n===37);
    closeTime(p.restSaved,saved);
    const event=events.filter(e=>e[0]===2).at(-1);
    assert.equal(event[5],Math.round((at-saved)/100));
    assert.ok(event[3]>=event[5]);
  }
});

test('pressing the opening arrows keeps the same rule and board through the next clean release',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  for(const n of [21,22,29]) for(seed=0;seed<16;seed++) {
    p.checkpoint.offset=n-1;p.scoring.combo=0;p.stageMisses=0;p.lastInstructions.clear();
    p.enterCampaignStage(h.now());h.clearStories();
    const initial=reviewFrame(p,h.now());
    const taps=p.game.demo(p.roundState);
    assert.equal(initial.lines.length,1);
    if(n===29) assert.ok(initial.lines[0].includes(taps.length===2?'两次':'三次'));
    p.playPress(h.now());
    assert.equal(p.phase,'playing');
    assert.equal(p.roundState.taps,1);
    assert.deepEqual(reviewFrame(p,h.now()),initial);
    for(const tap of taps.slice(1)) {
      h.updateAt(p.phaseAt+(tap-taps[0])*p.duration);
      assert.deepEqual(reviewFrame(p,h.now()),initial);
      p.playPress(h.now());
    }
    while(p.phase==='playing') h.updateAt(h.now()+40);
    assert.ok(p.hit);
  }
});

test('the receipt saves only blocked travel between presses, including across pause and a stalled frame',async t=>{
  const h=await loadGame({raf:true,initialSession:null,campaignRandomSource:()=>5/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=34;p.enterCampaignStage(h.now());h.clearStories();
  h.frameAt(p.phaseAt+p.cueDuration);
  const [a,b,c]=p.game.demo(p.roundState).map(x=>x*p.duration);
  renderFor(h,a);
  p.playPress(h.now());
  while(p.playElapsed<a+550) h.frameAt(h.now()+40);
  while(!p.restSaved && p.playElapsed<b) h.frameAt(h.now()+40);
  assert.ok(p.restSaved>0);
  const before=p.playElapsed;
  p.showHelp(h.now());h.setTime(h.now()+7000);reviewKey(p,'Enter');
  h.frameAt(h.now()+1800);
  closeTime(p.playElapsed,before+32*2.2);
  for(const at of [b,c]) {
    while(p.playElapsed<at-.001) h.frameAt(h.now()+Math.min(40,at-p.playElapsed));
    closeTime(p.playElapsed,at);
    p.playPress(h.now());
  }
  while(p.phase==='playing') h.frameAt(h.now()+40);
  assert.ok(p.campaignMarks[34]);
  assert.ok(p.restSaved>900 && p.restSaved<950);
});

test('mastered arrow sequences stay wordless between clean presses, including fractional recoil frames',async()=>{
  for(const n of [21,22,29]) for(let seed=0;seed<32;seed++) {
    const {p,at,press,lines}=await masteredMarket(n,seed);
    try {
      const taps=p.game.demo(p.roundState);
      for(const [i,tap] of taps.entries()) {
        press(tap);
        const next=taps[i+1];
        if(next==null) break;
        assert.deepEqual(lines(),[]);
        for(let ms=50;ms<(next-tap)*p.duration;ms+=50) {
          at(tap+ms/p.duration);
          assert.deepEqual(lines(),[],n+' seed '+seed+' after '+ms+' ms');
        }
      }
    } finally {p.onUnload()}
  }
});

test('the first five corrections settle before retry appears and keep the same board while controls arrive',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  for(let n=1;n<=5;n++) for(seed=0;seed<16;seed++) {
    p.checkpoint.offset=n-1;p.stageMisses=0;p.lives=4;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
    const s=p.roundState;
    const taps=n===2 && seed%2 ? [p.game.demo(s)[0]] :
      n===3 && seed%2 ? [.20,.30] :
      n===4 ? (seed%3===0?[.01,.04]:s.truth?[]:[s.reveal+.1]) :
      n===5 && seed%2 ? [s.decoys[0]] : [];
    for(const at of taps) {
      h.updateAt(p.phaseAt+p.duration*at);
      p.playPress(h.now());
    }
    while(p.phase==='playing') h.updateAt(h.now()+80);
    assert.equal(p.phase,'result');
    assert.equal(p.hit,false,n+' seed '+seed);
    const frame=ms=>pauseFrame(p,p.phaseAt+ms);
    const before=frame(449),ready=frame(450),held=frame(900);
    assert.deepEqual(before.lines,[p.failureHint]);
    assert.deepEqual(ready.lines,['单击重试 · 双击复盘',p.failureHint]);
    assert.deepEqual(ready.board,before.board);
    assert.deepEqual(held,ready,n+' seed '+seed);
  }
});

test('a premature umbrella tap survives help without losing a life, queuing a catch or granting precision',async t=>{
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>3/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=5;p.enterCampaignStage(h.now());h.clearStories();h.playing();
  const lives=p.lives,points=p.scoring.points;
  const press=at=>{h.updateAt(p.phaseAt+p.duration*at);p.playPress(h.now())};
  press(.23);
  assert.equal(p.phase,'playing');
  assert.equal(p.exampleHistory.taps[0].ignored,true);
  const wait=pauseFrame(p,h.now());
  assert.deepEqual(wait.lines,['还能补，见黑影再点']);
  assert.ok(wait.board.filter(Array.isArray).some(([op,x,y,w,h])=>op==='fillRect' && x===166 && y===61 && w===4 && h===12));
  p.showHelp(h.now());h.setTime(h.now()+3500);reviewKey(p,'Enter');
  assert.deepEqual(pauseFrame(p,h.now()),wait);
  const [at]=p.game.demo(p.roundState);
  h.updateAt(p.phaseAt+at*p.duration);
  assert.equal(p.phase,'playing');
  assert.equal(p.roundState.completed,0);
  p.playPress(h.now());
  assert.equal(p.hit,true);
  assert.equal(p.lives,lives);
  assert.equal(p.scoring.points,points+1);
  assert.equal(p.campaignMarks[5],false);
  assert.match(p.precisionNote,/补中/);
});

test('corrections through the paper bag hold their final drawing when retry appears',async t=>{
  let seed=0;
  const h=await loadGame({initialSession:null,campaignRandomSource:()=>seed/2**32}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  for(let n=6;n<=30;n++) for(seed=0;seed<32;seed++) {
    if(n===20) continue; // Endless descent has its own landing replay.
    p.checkpoint.offset=n-1;p.stageMisses=0;p.lives=4;
    p.enterCampaignStage(h.now());h.clearStories();h.playing();
    const s=p.roundState;
    const taps=n>=26 ? (seed%2 ? (n===26?[.02,.09]:p.game.demo(s).slice(0,1)) : []) :
      n>=21 ? (seed%2 ? [[.08,.13,.18],[.10],[],[.04],[.05]][n-21] : []) :
      n===6 && seed%2 ? [.02,.04] :
      n===7 && s.decision===s.truth ? [s.reveal+.1] :
      n===9 && s.plan[0]===s.lamps[0] ? [.15] :
      n===14 ? (seed%2 ? (s.startsAligned?[.05]:[]) :
        (s.startsAligned?[]:[.05])) :
      n===17 ? [s.checkAt+(1-s.checkAt)*(s.badgeOrder.findIndex(answer=>answer!==s.badgeCorrect)+.5)/s.badgeOrder.length] :
      (n>=11 && n<=15 || n===19) && seed%2 ? p.game.demo(s).slice(0,1) : [];
    for(const at of taps) {
      h.updateAt(p.phaseAt+p.duration*at);
      p.playPress(h.now());
    }
    // Matching the first gate can bring both crossings forward.
    if(n===14 && !(seed%2) && s.repeatRoute) {
      h.updateAt(p.phaseAt+p.duration*s.gates[0]+80);
      p.playPress(h.now());
    }
    while(p.phase==='playing') h.updateAt(h.now()+80);
    assert.equal(p.phase,'result');
    assert.equal(p.hit,false,n+' seed '+seed);
    const frame=ms=>pauseFrame(p,p.phaseAt+ms);
    const before=frame(449),ready=frame(450);
    assert.deepEqual(before.lines,[p.failureHint]);
    assert.deepEqual(ready.lines,['单击重试 · 双击复盘',p.failureHint]);
    assert.deepEqual(ready.board,before.board,n+' seed '+seed);
    assert.deepEqual(frame(900),ready,n+' seed '+seed);
  }
});

test('the glasses feed pauses between matches and resumes at full speed for the wedding lock',async t=>{
  const h=await loadGame({raf:true,initialSession:null,campaignRandomSource:()=>0}),p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  p.checkpoint.offset=12;p.enterCampaignStage(h.now());h.clearStories();
  h.frameAt(p.phaseAt+p.cueDuration);
  const s=p.roundState,d=p.duration,slot=d/s.order.length;
  assert.equal(s.slot,3);
  renderFor(h,slot+2*720+120);
  closeTime(p.playElapsed,3*slot+120);
  renderFor(h,slot-120+200);
  closeTime(p.playElapsed,4*slot+200*slot/540);
  p.showHelp(h.now());h.setTime(h.now()+6000);reviewKey(p,'Enter');
  h.frameAt(h.now()+1700);
  renderFor(h,540-200-32+180);
  closeTime(p.playElapsed,5*slot+180);
  const saved=p.restSaved;
  p.playPress(h.now());
  renderFor(h,s.confirmDelay+120);
  closeTime(p.restSaved,saved);
  p.playPress(h.now());
  assert.equal(p.hit,true);
  assert.equal(p.campaignMarks[12],false);
  assert.match(p.data.prompt,/婚礼/);
});

test('Rokid page plays all 120 campaign stages through temple input and the six section stories',async t=>{
  const [{campaignStages:route},{visibleFinaleTap}]=await Promise.all([
    import('../pages/index/campaign-route.js'),
    import('./helpers/campaign-finale-bot.mjs'),
  ]);
  let seed=31;
  const h=await loadGame({raf:true,campaignRandomSource:()=>((seed=1664525*seed+1013904223>>>0)/0x100000000)});
  const p=h.page;
  t.after(()=>p.onUnload());
  await h.start();
  const boundaries=[];

  function playAttempt({idle=false}={}) {
    const label='stage '+(p.checkpoint.offset+1)+' '+p.game.id;
    assert.equal(p.phase,'cue',label);
    const start=h.now();
    h.frameAt(p.phaseAt+p.cueDuration+.01);
    assert.equal(p.phase,'playing',label);
    const taps=idle || p.game.campaignMotor?[]:p.game.demo(p.roundState);
    let next=0,lastPress=-Infinity;
    const motorContacts=[];
    while(p.phase==='playing' && h.now()-start<p.duration+p.cueDuration+500) {
      const until=(taps[next]??Infinity)*p.duration-p.playElapsed;
      h.frameAt(h.now()+Math.max(.01,Math.min(25,until+.001)));
      if(p.phase!=='playing' || idle) continue;
      if(!p.game.campaignMotor && p.playElapsed+1e-6>=taps[next]*p.duration) {
        p.playPress(h.now());
        next++;
      } else if(p.game.campaignMotor && h.now()-lastPress>180) {
        const state=p.roundState;
        if(visibleFinaleTap(p.game,p.playElapsed/p.duration,state)) {
          motorContacts.push([p.playElapsed,state.tick,state.direction??state.lane]);
          p.playPress(h.now());
          lastPress=h.now();
        }
      }
    }
    assert.equal(p.phase,'result',label);
    assert.equal(p.hit,!idle,label+' · '+p.failureHint+' '+JSON.stringify(motorContacts));
    if(!idle && !p.game.campaignMotor) assert.equal(next,taps.length,label+' contacts');
  }

  for(let offset=0;offset<120;offset++) {
    const stage=route[offset],number=offset+1;
    assert.equal(p.checkpoint.offset,offset);
    assert.equal(p.game.id,stage.game.id);
    assert.equal(p.campaignStage.difficulty,Math.floor(offset/40));
    if(number===21) {
      // Spend four hearts on the second night-market stall. Restarting
      // must discard the partial clear and take us back to the first stall.
      playAttempt();
      h.frameAt(p.phaseAt+p.resultDuration+1);
      assert.equal(p.game.id,'w2-cloth');
      for(let remaining=3;remaining>=0;remaining--) {
        playAttempt({idle:true});
        assert.equal(p.lives,remaining);
        assert.equal(p.checkpoint.offset,21);
        h.frameAt(p.phaseAt+p.resultDuration+1);
      }
      assert.equal(p.phase,'defeat');
      p.playPress(h.now());
      assert.equal(p.checkpoint.offset,20);
      assert.equal(p.phase,'cue');
      assert.equal(p.game.id,'w2-cart');
      assert.equal(p.scoring.points,20);
      assert.equal(p.campaignMarks.length,20);
    }
    if(offset%20===0) {
      assert.equal(p.lives,4);
      // A real timeout spends one heart in each section. Successful
      // stages must preserve the loss until the next section opens.
      playAttempt({idle:true});
      assert.equal(p.lives,3);
      assert.equal(p.checkpoint.offset,offset);
      h.frameAt(p.phaseAt+p.resultDuration+1);
      assert.equal(p.phase,'cue');
    }
    playAttempt();
    assert.equal(p.checkpoint.offset,number);
    assert.equal(p.scoring.points,number);
    assert.equal(p.lives,3);
    h.frameAt(p.phaseAt+p.resultDuration+1);
    if(number%20===0) {
      assert.equal(p.phase,'story',String(number));
      assert.equal(p.sectionCheckpoint.pendingStory,true);
      assert.equal(p.lives,3);
      const scene=p.scene.id;
      const persistence=[...h.entries].find(([key])=>key.startsWith('maya.campaign-sections.v1:'));
      assert.ok(persistence);
      assert.equal(JSON.parse(persistence[1]).offset,number);
      assert.equal(JSON.parse(persistence[1]).pendingStory,true);
      let cards=0;
      while(p.phase==='story' && cards++<8) {
        h.frameAt(p.phaseAt+p.scene.ms+1);
        if(p.data.storyContinue) p.playPress(h.now());
      }
      assert.ok(cards<8);
      assert.equal(JSON.parse(h.entries.get(persistence[0])).pendingStory,false);
      assert.equal(p.lives,4);
      boundaries.push([number,scene]);
    }
  }
  await flush();
  assert.equal(new Set(boundaries.map(([,scene])=>scene)).size,6);
  assert.deepEqual(boundaries.map(([offset])=>offset),[20,40,60,80,100,120]);
  assert.equal(p.phase,'campaignClear');
  assert.equal(p.scoring.points,120);
  assert.equal(p.scoring.cleared,120);
  assert.equal(p.scoring.bossCleared,0);
  assert.equal(p.campaignMarks.length,120);
  assert.match(p.data.title,/120 关通关/);
  const uploads=h.calls.filter(call=>call.path.endsWith('/campaign-record') && call.options.method==='PUT');
  assert.ok(uploads.length>0);
  assert.ok(uploads.every(({options})=>options.body.maxCleared<=39 && options.body.maxStageReached<=40));
  assert.ok(uploads.some(({options})=>options.body.maxCleared===39 && options.body.maxStageReached===40));
  h.noCampaignIO();
});
