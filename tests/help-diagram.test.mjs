import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sequenceRound } from '../pages/index/sequence-round.js';

function canvasSpy(calls, surface) {
  const pending = [];
  return new Proxy({}, { get: (target, key) => target[key] ?? ((...args) => {
    const command = { method: key, args, fillStyle: target.fillStyle };
    calls.push(command);
    pending.push(command);
    if (key === 'flush' && surface) {
      surface.commands = [...pending];
      surface.presentations++;
      pending.length = 0;
    }
    return key === 'measureText' ? { width: 40 } : undefined;
  }), set(target, property, value) {
    const command = { method: 'set', property, value };
    calls.push(command);
    pending.push(command);
    target[property] = value;
    return true;
  } });
}

async function loadHelpGame({ bound = true, height = 200, CanvasType, asyncView = false } = {}) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const content = await readFile(file, 'utf8');
  const script = content.match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const entries = new Map(), canvasCalls = [], canvasIds = [], frames = [], canceledFrames = [];
  const viewCommits = [];
  const surface = { commands: [], presentations: 0, clears: 0 };
  let rankChanged;
  let time = 100;
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key) };
  const current = bound ? { accessToken: 'help-token', deviceBound: true,
    agentDeviceId: 'cid_help-device', user: { id: 'help-player', nickname: '玩法图玩家', phoneVerified: true } } : null;
  const currentTime = Date.now();
  const client = {
    session: () => current, storedSession: () => current, configured: () => true, lockLinkedSession() {},
    confirmDeviceSession: async () => current,
    leaderboard: async () => ({ period: 'week', me: null, window: {
      start: new Date(currentTime - 86_400_000).toISOString(),
      end: new Date(currentTime + 86_400_000).toISOString(),
    } }),
    async request(path) {
      assert.equal(path, '/games/leqi-manufacturing/campaign');
      return { revision: 0, state: null, mutationId: null };
    },
  };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking']
    .map(name => [name, () => {}]));
  const scores = { reset() {}, active: () => null, beginPrepared: () => true,
    preload: async () => true, finish: async () => null };
  const announcer = { say: async () => true, cancel() {}, destroy() {} };
  const names = [], values = [];
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const overrides = { gameClient: client, getAgentDeviceId: () => current?.agentDeviceId,
        createScoreSession: () => scores,
        createMusicPlayer: () => music, createAnnouncer: () => announcer,
        createWeeklyRankHeader: (gameClient, options) => {
          rankChanged = options.onChange;
          return module.createWeeklyRankHeader(gameClient, options);
        } };
      names.push(name);
      values.push(overrides[name] ?? module[name]);
    }
  }
  const context = canvasSpy(canvasCalls, surface);
  const viewport = { innerWidth: 448, innerHeight: height };
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const definition = new Function(...names, 'localStorage', 'wx', 'window', 'performance',
    'requestAnimationFrame', 'cancelAnimationFrame', 'Canvas', code)(...values, storage,
    { createCanvasContext(id) { canvasIds.push(id); return context; } },
    viewport, { now: () => time },
    callback => { frames.push(callback); return frames.length - 1; },
    id => { assert.ok(Number.isInteger(id)); canceledFrames.push(id); }, CanvasType);
  const page = { ...definition, data: { ...definition.data }, setData(value, callback) {
    Object.assign(this.data, value);
    if (asyncView) {
      // JS data is current immediately, but the native view can commit later
      // and erase a frame that was drawn before its canvas was reconciled.
      viewCommits.push(() => {
        surface.commands = [];
        surface.clears++;
        callback?.();
      });
    } else callback?.();
  } };
  page.onLoad({});
  page.visible = true;
  page.startupIntro.finished = true;
  await page.onReady();
  if (bound) await page.startSprint(time);
  else {
    page.startCampaign(time);
    while (page.phase === 'story') page.update(time = page.phaseAt + page.scene.ms);
  }
  function commitNextView() {
    const commit = viewCommits.shift();
    if (commit) commit();
    return Boolean(commit);
  }
  function commitAllViews() {
    let remaining = 100;
    while (viewCommits.length && remaining-- > 0) commitNextView();
    assert.equal(viewCommits.length, 0, 'native view commits must settle without an endless setData/paint cycle');
  }
  function renderNextFrame(nextTime = time) {
    const id = page.frame;
    assert.ok(Number.isInteger(id), 'a rendering frame must be scheduled');
    assert.ok(!canceledFrames.includes(id), 'a canceled frame must not be executed');
    const callback = frames[id];
    assert.equal(typeof callback, 'function');
    frames[id] = null;
    time = nextTime;
    callback();
    return id;
  }
  return { page, context, content, canvasCalls, canvasIds, frames, canceledFrames, viewport, surface,
    commitNextView, commitAllViews, renderNextFrame,
    rankChange(label) { assert.equal(typeof rankChanged, 'function'); rankChanged(label); },
    setTime(value) { time = value; } };
}

function observeDraw(page, events) {
  const calls = [];
  const game = page.game;
  const original = game.draw;
  page.game = { ...game, draw(ctx, progress, state) {
    calls.push({ ctx, progress, state });
    const result = original.call(game, ctx, progress, state);
    events?.push({ method: 'gameDrawComplete' });
    return result;
  } };
  return calls;
}

test('help draws the actual current game at a frozen progress using a separate state snapshot', async () => {
  const { page, context, canvasCalls } = await loadHelpGame();
  page.phase = 'playing';
  page.phaseAt = 1000;
  page.duration = 2000;
  const liveState = page.roundState;
  const originalState = structuredClone(liveState);
  const title = page.game.title, prompt = page.data.prompt;
  const draws = observeDraw(page, canvasCalls);
  canvasCalls.length = 0;
  page.showHelp(1500);
  assert.equal(page.phase, 'help');
  assert.equal(page.data.title, title);
  assert.equal(page.data.prompt, prompt);
  assert.equal(draws.length, 1, 'opening help invokes the current game draw function');
  assert.equal(draws[0].ctx, context);
  assert.equal(draws[0].progress, 0.25);
  assert.notEqual(draws[0].state, liveState);
  assert.deepEqual(liveState, originalState);
  const complete = canvasCalls.findIndex(call => call.method === 'gameDrawComplete');
  const heading = canvasCalls.findIndex((call, index) => index > complete
    && call.method === 'fillText' && call.args[0] === title);
  assert.ok(complete >= 0 && heading > complete, 'the current game finishes drawing before the header text is drawn');
  assert.ok(canvasCalls.findIndex(call => call.method === 'flush') > heading,
    'the complete game and header share the final submission');
  assert.equal(canvasCalls.filter(call => call.method === 'flush').length, 1);
  assert.deepEqual(canvasCalls.find(call => call.method === 'setTransform').args, [1, 0, 0, 1, 0, 0]);
  assert.ok(canvasCalls.some((call, index) => index < complete && call.method === 'set'
    && call.property === 'globalAlpha' && call.value === 1));
  assert.ok(canvasCalls.some((call, index) => index < complete && call.method === 'set'
    && call.property === 'globalCompositeOperation' && call.value === 'source-over'));
  const background = canvasCalls.find(call => call.method === 'fillRect'
    && call.args[2] === page.data.stageCanvasWidth && call.args[3] === page.data.stageCanvasHeight);
  assert.ok(background && background.fillStyle === '#000000');
  canvasCalls.length = 0;
  page.paint(9999);
  assert.equal(draws.length, 2);
  assert.equal(draws[1].progress, 0.25, 'repainting help does not advance its diagram');
  const nextBackground = canvasCalls.find(call => call.method === 'fillRect'
    && call.args[2] === page.data.stageCanvasWidth && call.args[3] === page.data.stageCanvasHeight);
  assert.ok(nextBackground && nextBackground.fillStyle === '#000000',
    'each complete frame retains an opaque black background');
  assert.equal(page.roundState, liveState);
  page.onUnload();
});

test('nested mutations made while drawing help cannot change the live round state', async () => {
  const { page } = await loadHelpGame();
  page.phase = 'playing';
  page.phaseAt = 100;
  page.roundState.diagramProbe = { history: ['original'], nested: { value: 1 } };
  const originalDraw = page.game.draw, originalGame = page.game;
  page.game = { ...originalGame, draw(ctx, progress, state) {
    state.diagramProbe.history.push('drawn');
    state.diagramProbe.nested.value = 99;
    originalDraw.call(originalGame, ctx, progress, state);
  } };
  page.showHelp(200);
  page.paint(300);
  assert.deepEqual(page.roundState.diagramProbe, { history: ['original'], nested: { value: 1 } });
  page.onUnload();
});

test('cue diagrams start at zero and result diagrams retain the final gameplay progress', async t => {
  for (const phase of ['cue', 'result']) {
    await t.test(phase, async () => {
      const { page } = await loadHelpGame();
      page.phase = phase;
      page.phaseAt = 100;
      page.duration = 2000;
      page.finalProgress = 0.37;
      if (phase === 'result') {
        page.hit = false;
        page.failureHint = '失败后仍应按当前规则操作';
        page.setData({ title: '翻车！', prompt: '结算界面的文案' });
      }
      const draws = observeDraw(page);
      page.showHelp(9000);
      assert.equal(draws[0].progress, phase === 'cue' ? 0 : 0.37);
      assert.equal(page.data.title, page.game.title);
      if (phase === 'result') assert.equal(page.data.prompt, page.failureHint);
      page.onUnload();
    });
  }
});

test('opening and repainting help never runs gameplay events, and single-click resumes the paused countdown', async () => {
  const { page, frames, renderNextFrame } = await loadHelpGame();
  page.phase = 'playing';
  page.phaseAt = 100;
  page.duration = 4000;
  page.game = { ...page.game,
    step() { assert.fail('help must not step the live game'); },
    tap() { assert.fail('a help continuation press must not answer the game'); },
    timeout() { assert.fail('help must not settle a timeout'); },
    failed() { assert.fail('help must not evaluate a gameplay failure'); } };
  const liveState = page.roundState;
  const scoring = { ...page.scoring };
  const update = page.update;
  page.update = function (time) {
    assert.notEqual(this.phase, 'help', 'help rendering must never call the gameplay update method');
    return update.call(this, time);
  };
  const draws = observeDraw(page);
  const hud = { left: page.data.left, right: page.data.right, hearts: page.data.hearts };
  assert.equal(page.data.showScreenFrame, false);
  page.showHelp(1100);
  assert.equal(page.data.showScreenFrame, true);
  const scheduled = frames.length;
  page.queueFrame();
  assert.equal(frames.length, scheduled, 'a repeated scheduling request does not allocate a duplicate frame');
  renderNextFrame(5000);
  renderNextFrame(5050);
  assert.ok(frames.length > scheduled, 'help continually schedules rendering frames');
  assert.ok(draws.every(draw => draw.progress === 0.25));
  assert.deepEqual(page.scoring, scoring);
  assert.equal(page.phase, 'help');
  page.playPress(5100);
  assert.equal(page.phase, 'playing');
  assert.equal(page.data.showScreenFrame, false, 'continuing hides the non-game frame without changing identity');
  assert.equal(page.phaseAt, 4100);
  assert.equal((5100 - page.phaseAt) / page.duration, 0.25);
  assert.equal(page.roundState, liveState);
  assert.equal(page.data.left, hud.left);
  assert.equal(page.data.right, hud.right);
  assert.deepEqual(page.data.hearts, hud.hearts);
  assert.equal(page.data.helpSingleHint, '');
  page.onUnload();
});

function assertCampaignPause(page, commands) {
  const cue = page.helpReturn.phase === 'cue';
  const text = commands.filter(c => c.method === 'fillText').map(c => c.args);
  assert.deepEqual(text.map(row => row[0]), cue
    ? ['单击继续·双击看精准·长按回首页', '信封变白，点一下寄月牙']
    : ['单击继续·双击看规则·长按回首页', page.game.hint(0.25, page.roundState)]);
  assert.equal(text[0][1], text[1][1], 'controls and cue share the board center');
  assert.ok(text[0][2] >= 8 && text[1][2] - text[0][2] >= 17 && text[1][2] < 50);
}

test('help keeps campaign controls on one line and sprint hints separate without a large action', async t => {
  for (const bound of [false, true]) {
    await t.test(bound ? 'bound' : 'unbound', async () => {
      const { page, content, canvasCalls, canvasIds } = await loadHelpGame({ bound, height: 150 });
      canvasCalls.length = 0;
      page.showHelp(200);
      assert.equal(page.data.helpSingleHint, '单击继续本局');
      assert.equal(page.data.right, '长按回开始页');
      assert.equal(page.data.action, '');
      assert.equal(page.data.showBinding, false);
      assert.equal(page.data.showScreenFrame, bound);
      assert.equal(page.data.playerNickname, bound ? '玩法图玩家' : '');
      const stageCanvas = content.match(/<canvas\b[^>]*id="repair-board"[^>]*>/)?.[0];
      assert.ok(stageCanvas, 'the top text and game share one native stage canvas');
      assert.match(stageCanvas, /width="\{\{\s*stageCanvasWidth\s*\}\}"/);
      assert.match(stageCanvas, /height="\{\{\s*stageCanvasHeight\s*\}\}"/);
      assert.doesNotMatch(content, /<canvas\b[^>]*id="repair-hud"/);
      assert.deepEqual(canvasIds, ['repair-board']);
      assert.equal(page.data.headerWidth, 344);
      assert.equal(page.data.headerHeight, bound ? 78 : 61);
      if (!bound) assertCampaignPause(page, canvasCalls);
      else {
        const drawnHints = canvasCalls.filter(call => call.method === 'fillText').map(call => call.args[0]);
        assert.ok(drawnHints.includes('单击继续本局'));
        assert.ok(drawnHints.includes('长按回开始页'));
      }
      assert.equal(canvasCalls.filter(call => call.method === 'flush').length, 1,
        'HUD and game are submitted atomically in one frame');
      for (const method of ['setTransform', 'save', 'restore', 'translate', 'scale']) {
        assert.ok(canvasCalls.some(call => call.method === method), `the stage applies its ${method} canvas operation`);
      }
      assert.equal(canvasCalls.some(call => call.method === 'clip'), false,
        'the shared canvas does not retain a board-only clip that could erase the next frame HUD');
      const pixels = (style, name) => Number(style.match(new RegExp(`${name}:([0-9]+)px`))[1]);
      const top = pixels(page.data.topInset, 'padding-top'), boardHeight = pixels(page.data.boardSize, 'height');
      assert.ok(top + page.data.headerHeight + boardHeight <= 150);
      assert.ok(page.data.stageCanvasHeight <= 150);
      if (bound) {
        const frameTop = pixels(page.data.screenFrameSize, 'top');
        assert.ok(frameTop >= 0 && frameTop + pixels(page.data.screenFrameSize, 'height') <= 150,
          'the sprint help frame stays inside the viewport');
      }
      page.onUnload();
    });
  }
});

function stagedGame(draws) {
  const stages = ['第一步：点开电源', '第二步：对准亮框', '第三步：确认目标'].map((prompt, index) => ({
    prompt,
    create() { return { index, nested: { checked: false } }; },
    instruction(state) { return `${prompt}（阶段${state.index + 1}）`; },
    draw(_ctx, progress, state) { draws.push({ index, progress, state }); },
    tap() { return null; }, timeout() { return true; },
  }));
  return sequenceRound({ id: 'help-sequence', title: '当前三步验收关', type: 'sequence',
    winLine: '验收成功的文案', loseLine: '验收失败的文案', stages });
}

function enterSecondStage(page, draws) {
  page.game = stagedGame(draws);
  page.roundState = page.game.create(() => 0.5);
  page.roundState.duration = 3000;
  page.duration = 3000;
  page.phase = 'playing';
  page.phaseAt = 0;
  page.isBoss = true;
  page.instruction = page.game.instruction(page.roundState);
  page.game.step(0.5, page.roundState);
  page.setData({ title: page.game.title, prompt: page.game.hint(0.5, page.roundState), action: '' });
}

test('a real sequence diagram and help prompt retain the active second stage instead of its first instruction', async () => {
  const { page } = await loadHelpGame();
  const draws = [];
  enterSecondStage(page, draws);
  const currentState = page.roundState;
  assert.equal(currentState.cursor, 1);
  assert.match(page.instruction, /第一步/);
  page.showHelp(1500);
  assert.equal(page.data.title, '当前三步验收关');
  assert.match(page.data.prompt, /第二步/);
  assert.doesNotMatch(page.data.prompt, /第一步/);
  assert.equal(draws.length, 1);
  assert.equal(draws[0].index, 1);
  assert.equal(draws[0].progress, 0.5);
  assert.notEqual(draws[0].state, currentState.parts[1]);
  assert.equal(currentState.cursor, 1);
  page.onUnload();
});

test('a second-stage failure opens help with its retry rule and diagram instead of first-stage or result text', async () => {
  const { page } = await loadHelpGame();
  const draws = [];
  enterSecondStage(page, draws);
  page.finishRound(false, 1500);
  assert.equal(page.phase, 'result');
  assert.match(page.failureHint, /第二步/);
  page.setData({ prompt: '这里是成败结算文案' });
  draws.length = 0;
  page.showHelp(9000);
  assert.equal(page.data.title, '当前三步验收关');
  assert.equal(page.data.prompt, page.failureHint);
  assert.doesNotMatch(page.data.prompt, /第一步|成败结算/);
  assert.equal(draws.length, 1);
  assert.equal(draws[0].index, 1);
  assert.equal(draws[0].progress, 0.5);
  page.onUnload();
});

test('non-game phases use general help rather than drawing a stale round, then clear the small hint on return', async () => {
  const { page } = await loadHelpGame();
  page.phase = 'sprintResult';
  page.game = { ...page.game, draw() { assert.fail('result-menu help must not draw a previous round'); } };
  page.setData({ title: '本局结果', prompt: '本局纪录', action: '单击再来一局' });
  page.showHelp(200);
  assert.equal(page.data.title, '操作说明');
  assert.equal(page.data.action, '');
  assert.equal(page.data.helpSingleHint, '单击继续本局');
  await page.returnToStart();
  assert.equal(page.phase, 'ready');
  assert.equal(page.data.helpSingleHint, '');
  assert.equal(page.data.playerNickname, '玩法图玩家');
  assert.equal(page.data.secondaryAction, 'challenge');
  page.onUnload();
});

test('a native Canvas buffer composes the real game and HUD offscreen before one image submission per frame', async () => {
  const buffers = [], offscreenCalls = [];
  class FrameCanvas {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.context = canvasSpy(offscreenCalls);
      buffers.push(this);
    }
    getContext(kind) { assert.equal(kind, '2d'); return this.context; }
  }
  const { page, context, canvasCalls, viewport } = await loadHelpGame({ CanvasType: FrameCanvas });
  const buffer = buffers.at(-1);
  const allocations = buffers.length;
  assert.equal(page.frameCanvas, buffer);
  const draws = observeDraw(page, offscreenCalls);
  for (const time of [200, 500, 800]) {
    canvasCalls.length = 0;
    offscreenCalls.length = 0;
    page.paint(time);
    assert.equal(draws.at(-1).ctx, buffer.context, 'the real current game draws into the offscreen context');
    assert.equal(draws.at(-1).state, page.roundState);
    const finishedGame = offscreenCalls.findIndex(call => call.method === 'gameDrawComplete');
    assert.ok(offscreenCalls.some((call, index) => index > finishedGame
      && call.method === 'fillText' && call.args[0] === '信封变白，轻点镜腿'), 'the HUD follows the game in the same composed image');
    assert.equal(offscreenCalls.filter(call => call.method === 'flush').length, 0);
    assert.deepEqual(canvasCalls.filter(call => call.method !== 'set').map(call => call.method),
      ['setTransform', 'drawImage', 'flush']);
    const image = canvasCalls.find(call => call.method === 'drawImage');
    assert.deepEqual(image.args, [buffer, 0, 0]);
    assert.equal(buffers.length, allocations, 'frames of the same size reuse the existing buffer');
    assert.equal(context, page.context);
  }
  viewport.innerHeight = 150;
  page.syncIdentityHeader(true);
  canvasCalls.length = 0;
  page.paint(1000);
  const resizedBuffer = buffers.at(-1);
  assert.equal(buffers.length, allocations + 1, 'a changed viewport recreates the buffer at its actual pixel dimensions');
  assert.equal(resizedBuffer.width, page.data.stageCanvasWidth);
  assert.equal(resizedBuffer.height, page.data.stageCanvasHeight);
  assert.deepEqual(canvasCalls.find(call => call.method === 'drawImage').args, [resizedBuffer, 0, 0]);
  page.onUnload();
  assert.equal(page.frameCanvas, null);
  assert.equal(page.frameContext, null);
});

test('without the native Canvas constructor the real game and HUD still share one direct submission', async () => {
  const { page, canvasCalls } = await loadHelpGame();
  canvasCalls.length = 0;
  const draws = observeDraw(page, canvasCalls);
  page.paint(300);
  assert.equal(draws[0].ctx, page.context);
  assert.equal(canvasCalls.some(call => call.method === 'drawImage'), false);
  const finishedGame = canvasCalls.findIndex(call => call.method === 'gameDrawComplete');
  assert.ok(canvasCalls.some((call, index) => index > finishedGame
    && call.method === 'fillText' && call.args[0] === '信封变白，轻点镜腿'));
  assert.equal(canvasCalls.filter(call => call.method === 'flush').length, 1);
  page.onUnload();
});

test('help waits for native view commits before drawing its frozen diagram and both return hints', async t => {
  for (const bound of [false, true]) {
    for (const height of [150, 200]) {
      await t.test(`${bound ? 'bound' : 'unbound'} at ${height}px`, async () => {
        const game = await loadHelpGame({ bound, height, asyncView: true });
        const { page, surface, commitNextView, commitAllViews } = game;
        commitAllViews();
        page.phase = 'playing';
        page.phaseAt = 1000;
        page.duration = 2000;
        page.paint(1400);
        const liveState = page.roundState;
        const beforeState = structuredClone(liveState);
        const title = page.game.title, prompt = page.data.prompt;
        const draws = observeDraw(page);
        page.update = () => assert.fail('help view commits must never advance gameplay');
        const canvasBefore = [page.data.stageCanvasWidth, page.data.stageCanvasHeight];
        page.showHelp(1500);
        assert.equal(page.phase, 'help');
        assert.equal(page.data.title, title, 'JS data changes before the native view commit');
        assert.equal(draws.length, 0, 'the help canvas must not be submitted ahead of the view');
        const helpCanvas = [page.data.stageCanvasWidth, page.data.stageCanvasHeight];
        if (bound || height === 150) assert.deepEqual(helpCanvas, canvasBefore, 'same-size transitions still need a post-commit draw');
        assert.equal(commitNextView(), true);
        assert.deepEqual(surface.commands, [], 'the delayed native commit erases the previously visible canvas');
        assert.equal(draws.length, 0);
        commitAllViews();
        assert.equal(draws.length, 1);
        assert.equal(draws[0].progress, 0.25);
        assert.notEqual(draws[0].state, liveState);
        assert.deepEqual(liveState, beforeState);
        if (!bound) assertCampaignPause(page, surface.commands);
        else {
          const text = surface.commands.filter(command => command.method === 'fillText');
          assert.ok(text.some(command => command.args[0] === title));
          assert.ok(text.some(command => command.args[0] === prompt));
          const single = text.find(command => command.args[0] === '单击继续本局');
          const back = text.find(command => command.args[0] === '长按回开始页');
          assert.ok(single && back, 'both help actions are present in the submitted native frame');
          assert.ok(single.args[2] < back.args[2], 'the two actions occupy separate rows');
        }
        assert.ok(surface.commands.some(command => command.method === 'arc'), 'the actual moon diagram survives the view commit');
        assert.ok(Number.isInteger(page.frame), 'help schedules rendering without advancing gameplay');
        page.onUnload();
      });
    }
  }
});

test('returning from the background redraws help after the new native view commit without advancing its diagram', async () => {
  const game = await loadHelpGame({ bound: false, height: 150, asyncView: true });
  const { page, surface, commitAllViews, canceledFrames, renderNextFrame } = game;
  commitAllViews();
  page.phase = 'playing';
  page.phaseAt = 1000;
  page.duration = 2000;
  const draws = observeDraw(page);
  const liveState = structuredClone(page.roundState);
  page.showHelp(1500);
  commitAllViews();
  assert.equal(draws.length, 1);
  const initialSubmissions = surface.presentations;
  page.update = () => assert.fail('resuming a help view must not update gameplay');
  const helpFrame = page.frame;
  game.setTime(2000);
  page.onHide();
  assert.equal(page.frame, null);
  assert.ok(canceledFrames.includes(helpFrame), 'backgrounding cancels the help rendering frame');
  surface.commands = [];
  game.setTime(5000);
  page.onShow();
  commitAllViews();
  renderNextFrame(5050);
  assert.equal(page.phase, 'help');
  assert.ok(surface.presentations > initialSubmissions);
  assertCampaignPause(page, surface.commands);
  assert.ok(draws.every(draw => draw.progress === 0.25));
  assert.deepEqual(page.roundState, liveState);
  page.onUnload();
});

test('help rendering restores a frame erased after the commit callback while keeping game state frozen', async () => {
  const game = await loadHelpGame({ bound: false, height: 150, asyncView: true });
  const { page, surface, commitAllViews, renderNextFrame } = game;
  commitAllViews();
  page.phase = 'playing';
  page.phaseAt = 1000;
  page.duration = 2000;
  page.game = { ...page.game,
    step() { assert.fail('help frames must not step the live game'); },
    tap() { assert.fail('help frames must not answer the live game'); },
    failed() { assert.fail('help frames must not evaluate failure'); },
    timeout() { assert.fail('help frames must not settle a timeout'); } };
  const liveState = structuredClone(page.roundState);
  const scoring = { ...page.scoring };
  const lives = page.lives, roundIndex = page.roundIndex;
  const draws = observeDraw(page);
  page.update = () => assert.fail('help rendering must never call gameplay update');
  page.showHelp(1500);
  commitAllViews();
  assert.equal(draws.length, 1);
  const snapshot = page.helpReturn;
  for (const time of [9000, 900000]) {
    // A native canvas reconciliation can happen after setData's callback as
    // well. One post-commit draw alone cannot keep this paused surface visible.
    page.setData({ title: page.data.title });
    commitAllViews();
    assert.deepEqual(surface.commands, []);
    renderNextFrame(time);
    assert.equal(page.phase, 'help');
    assert.equal(page.helpReturn, snapshot);
    assert.equal(draws.at(-1).state, snapshot.diagram.state);
    assert.equal(draws.at(-1).progress, 0.25);
    assert.deepEqual(page.roundState, liveState);
    assert.deepEqual(page.scoring, scoring);
    assert.equal(page.lives, lives);
    assert.equal(page.roundIndex, roundIndex);
    assertCampaignPause(page, surface.commands);
    assert.ok(surface.commands.some(command => command.method === 'arc'));
    assert.ok(Number.isInteger(page.frame), 'the next frozen help frame is still scheduled');
  }
  const helpFrame = page.frame;
  page.onUnload();
  assert.equal(page.frame, null);
  assert.ok(game.canceledFrames.includes(helpFrame));
});

test('returning home cancels the help render loop and its next frame no longer draws the paused diagram', async () => {
  const game = await loadHelpGame({ bound: true, height: 150, asyncView: true });
  const { page, canceledFrames, commitAllViews, renderNextFrame } = game;
  commitAllViews();
  page.phase = 'playing';
  page.phaseAt = 1000;
  page.duration = 2000;
  const draws = observeDraw(page);
  page.showHelp(1500);
  commitAllViews();
  const helpFrame = page.frame;
  assert.ok(Number.isInteger(helpFrame));
  const helpDraws = draws.length;
  await page.returnToStart();
  commitAllViews();
  assert.equal(page.phase, 'ready');
  assert.equal(page.helpReturn, null);
  assert.ok(canceledFrames.includes(helpFrame), 'returning home cancels the old help frame');
  renderNextFrame(5000);
  assert.equal(draws.length, helpDraws, 'the home menu never reuses the old help diagram');
  page.onUnload();
});

test('a late weekly rank update redraws paused help after the native commit without showing rank or advancing gameplay', async () => {
  const game = await loadHelpGame({ bound: true, height: 150, asyncView: true });
  const { page, surface, commitNextView, commitAllViews, rankChange } = game;
  commitAllViews();
  page.phase = 'playing';
  page.phaseAt = 1000;
  page.duration = 2000;
  const liveState = structuredClone(page.roundState);
  const draws = observeDraw(page);
  page.showHelp(1500);
  commitAllViews();
  assert.equal(draws.length, 1);
  const snapshot = page.helpReturn;
  const title = page.data.title;
  page.update = () => assert.fail('a weekly rank callback must not update paused gameplay');
  rankChange('本周第3名');
  assert.equal(page.data.playerWeeklyRank, '本周第3名');
  assert.equal(draws.length, 1, 'a late rank response must wait for its own native view commit');
  assert.equal(commitNextView(), true);
  commitAllViews();
  assert.equal(page.phase, 'help');
  assert.equal(page.helpReturn, snapshot);
  assert.equal(draws.length, 2);
  assert.equal(draws.at(-1).state, snapshot.diagram.state);
  assert.equal(draws.at(-1).progress, 0.25);
  assert.deepEqual(page.roundState, liveState);
  const text = surface.commands.filter(command => command.method === 'fillText').map(command => command.args[0]);
  assert.ok(text.includes(title));
  assert.ok(text.includes('单击继续本局'));
  assert.ok(text.includes('长按回开始页'));
  assert.ok(!text.includes('本周第3名'), 'help keeps its return hint in the rank row');
  assert.ok(surface.commands.some(command => command.method === 'arc'));
  page.onUnload();
});

test('a queued help commit cannot redraw an old snapshot after help closes or a different help opens', async () => {
  const game = await loadHelpGame({ bound: true, height: 150, asyncView: true });
  const { page, commitNextView, commitAllViews } = game;
  commitAllViews();
  page.phase = 'playing';
  page.phaseAt = 1000;
  page.duration = 2000;
  const draws = observeDraw(page);
  page.showHelp(1500);
  const old = page.helpReturn;
  page.resumeFromHelp(1600);
  const resumedDraws = draws.length;
  assert.equal(page.phase, 'playing');
  assert.equal(page.helpReturn, null);
  assert.ok(resumedDraws > 0);
  commitAllViews();
  assert.equal(draws.length, resumedDraws, 'a completed old help commit cannot paint after help is closed');

  page.showHelp(1700);
  const next = page.helpReturn;
  assert.notEqual(next, old);
  page.resumeFromHelp(1800);
  page.showHelp(1900);
  const newest = page.helpReturn;
  assert.notEqual(newest, next);
  const beforeOldCommits = draws.length;
  assert.equal(commitNextView(), true);
  assert.equal(commitNextView(), true);
  assert.equal(draws.length, beforeOldCommits, 'an earlier help callback must not draw a newer help snapshot');
  commitAllViews();
  assert.equal(draws.length, beforeOldCommits + 1);
  assert.equal(draws.at(-1).state, newest.diagram.state);
  page.onUnload();
});

test('queued help callbacks stay inert after hiding or unloading the page', async t => {
  for (const action of ['onHide', 'onUnload']) {
    await t.test(action, async () => {
      const { page, canceledFrames, commitAllViews } = await loadHelpGame({ asyncView: true });
      commitAllViews();
      const draws = observeDraw(page);
      page.showHelp(200);
      const helpFrame = page.frame;
      page[action]();
      assert.equal(page.frame, null);
      assert.ok(canceledFrames.includes(helpFrame));
      assert.doesNotThrow(commitAllViews);
      assert.equal(draws.length, 0);
      if (action !== 'onUnload') page.onUnload();
    });
  }
});
