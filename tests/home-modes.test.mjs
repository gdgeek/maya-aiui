import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { campaignMutationPrefix, encodeCampaignProgress } from '../pages/index/campaign-state.js';

const verifiedSession = () => ({ accessToken: 'home-mode-test-token', deviceBound: true,
  agentDeviceId: 'cid_home-mode-test', expiresAt: '2035-01-01T00:00:00Z',
  user: { id: 'home-mode-test-user', nickname: '测试玩家', phoneVerified: true } });

async function loadGame({ session = null, stored = session, checkpoint, query = {}, failCampaignGet = false,
  width = 448, height = 150 } = {}) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [], entries = new Map(), navigations = [];
  let time = 100;
  let current = session;
  let saved = stored;
  let activeRun = null;
  let preparedToken = null;
  let campaignState = checkpoint ? encodeCampaignProgress(checkpoint) : null;
  let campaignRevision = checkpoint ? 1 : 0;
  let campaignMutationId = checkpoint ? campaignMutationPrefix + '0000000000000001' : null;
  let campaignFailure = failCampaignGet;
  const calls = { begin: 0, finish: 0, progressGet: 0, progressPut: 0, frames: 0 };
  const client = {
    session: () => current, storedSession: () => saved, configured: () => true,
    lockLinkedSession() {},
    clearSession() { current = null; saved = null; },
    async confirmDeviceSession(device, signal) {
      assert.equal(device, 'cid_home-mode-test');
      assert.ok(!signal?.aborted);
      return current;
    },
    async leaderboard(period) {
      assert.equal(period, 'week');
      return { period, window: { start: new Date(Date.now() - 86400000).toISOString(),
        end: new Date(Date.now() + 86400000).toISOString() }, me: null };
    },
    async request(path, { method = 'GET', body } = {}) {
      assert.equal(path, '/games/leqi-manufacturing/campaign');
      if (method === 'GET') {
        calls.progressGet++;
        if (campaignFailure) throw new Error('test progress unavailable');
      } else {
        assert.equal(method, 'PUT');
        calls.progressPut++;
        campaignState = body.state;
        campaignMutationId = body.mutationId;
        campaignRevision++;
      }
      return { gameId: 'leqi-manufacturing', revision: campaignRevision, state: campaignState,
        mutationId: campaignMutationId,
        updatedAt: campaignState ? '2026-12-09T00:00:00.000Z' : null };
    },
  };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  const announcer = { cancel() {}, destroy() {}, say: async () => true };
  const scores = {
    reset() { activeRun = null; preparedToken = null; },
    active: () => activeRun,
    async preload() {
      preparedToken = current?.accessToken ?? null;
      return preparedToken !== null;
    },
    beginPrepared() {
      if (!preparedToken || preparedToken !== current?.accessToken) return false;
      preparedToken = null;
      activeRun = { runId: `home-test-run-${++calls.begin}` };
      return true;
    },
    async finish() { calls.finish++; activeRun = null; return null; },
  };
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const overrides = { gameClient: client, createMusicPlayer: () => music, createAnnouncer: () => announcer,
        createScoreSession: () => scores, getAgentDeviceId: () => 'cid_home-mode-test' };
      names.push(name);
      values.push(overrides[name] ?? module[name]);
    }
  }
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const viewport = { innerWidth: width, innerHeight: height };
  const definition = new Function(...names, 'localStorage', 'performance', 'window', 'wx', 'requestAnimationFrame',
    'cancelAnimationFrame', code)(...values,
    { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) },
    { now: () => time }, viewport, { navigateTo: value => navigations.push(value.url) }, () => ++calls.frames, () => {});
  const page = { ...definition, data: { ...definition.data }, setData(value, callback) { Object.assign(this.data, value); callback?.(); },
    animate: definition.queueFrame, queueFrame() {} };
  page.onLoad(query);
  page.visible = true;
  page.context = new Proxy({}, { get: (target, key) => target[key] ?? (key === 'measureText'
    ? value => ({ width: String(value).length * 8 }) : () => {}) });

  function renderAt(nextTime) {
    time = nextTime;
    page.paint(time);
  }
  async function press() {
    const event = { code: 'GlobalHook', repeat: false, preventDefault() {} };
    page.onKeyDown(event);
    page.onKeyUp(event);
    await new Promise(resolve => setImmediate(resolve));
  }
  async function select(index) {
    renderAt(page.phaseAt + (index === 0 ? 0 : 2600));
    assert.equal(page.data.homeIndex, index);
    await press();
  }
  function updateAt(nextTime) {
    time = nextTime;
    page.update(time);
  }
  async function openHome() {
    page.startupManaged = true;
    page.startupIntro.finished = true;
    await page.loadStartup();
  }
  return { page, calls, navigations, client, viewport, openHome, renderAt, press, select, updateAt,
    now: () => time,
    campaignFailure(value) { campaignFailure = value; },
    identity(next, storedValue = next) { current = next; saved = storedValue; } };
}

function assertMenu(page, bound, checking = false) {
  assert.equal(page.phase, 'ready');
  assert.equal(page.data.showChoices, true);
  assert.equal(page.data.action, bound ? '冲分模式' : '单机开局');
  assert.equal(page.data.secondaryLabel, bound ? '战役模式' : checking ? '正在验证绑定' : '扫码绑定微信');
  assert.equal(page.data.secondaryAction, bound ? 'campaign' : 'bind');
}

function assertHomeAnimates(game) {
  const before = game.calls.frames;
  game.page.frame = null;
  game.page.animate();
  assert.ok(game.calls.frames > before, 'a two-choice home schedules its next highlight frame');
}

function savedCampaign() {
  return {
    seed: 1, offset: 6, lives: 2, score: 6,
    scoring: { points: 6, combo: 3, maxCombo: 3, perfects: 2, cleared: 6, bossCleared: 0, attempted: 8 },
  };
}

test('unbound home rotates local play and scanning, and its second choice cannot enter campaign', async () => {
  const game = await loadGame();
  const { page, renderAt, select, calls, navigations } = game;
  page.showHome(game.now());
  assertMenu(page, false);
  assertHomeAnimates(game);
  const openedAt = page.phaseAt;
  for (const [elapsed, index] of [[0, 0], [2599, 0], [2600, 1], [4699, 1], [4700, 0], [6800, 1]]) {
    renderAt(openedAt + elapsed);
    assert.equal(page.data.homeIndex, index);
  }
  await select(1);
  assert.deepEqual(navigations, ['/pages/account/index?entry=bind']);
  assert.equal(page.phase, 'ready');
  assert.notEqual(page.mode, 'campaign');
  assert.equal(calls.begin, 0);
  assert.equal(calls.progressGet, 0);
  await select(0);
  assert.equal(page.mode, 'sprint');
  assert.equal(page.phase, 'cue');
  assert.equal(page.lives, 3);
  assert.equal(calls.begin, 0);
  assert.equal(calls.finish, 0);
});

test('verified home rotates both modes and its highlighted choice invokes the real selected mode', async t => {
  for (const index of [0, 1]) {
    await t.test(index === 0 ? 'first highlight starts ranked sprint' : 'second highlight starts a fresh four-life campaign', async () => {
      const game = await loadGame({ session: verifiedSession() });
      const { page, calls, renderAt, select } = game;
      await game.openHome();
      assertMenu(page, true);
      assertHomeAnimates(game);
      renderAt(page.phaseAt + 2600);
      assert.equal(page.data.homeIndex, 1);
      renderAt(page.phaseAt + 4700);
      assert.equal(page.data.homeIndex, 0);
      const reads = calls.progressGet;
      await select(index);
      assert.equal(page.mode, index === 0 ? 'sprint' : 'campaign');
      assert.equal(page.lives, index === 0 ? 3 : 4);
      assert.equal(page.scoring.points, 0);
      assert.equal(calls.begin, index === 0 ? 1 : 0);
      assert.equal(reads, 1);
      assert.equal(calls.progressGet, reads, 'choosing either mode does not reload campaign progress');
      assert.equal(calls.finish, 0);
      assert.deepEqual(game.navigations, []);
    });
  }
});

test('campaign selection resumes at the next stage from the cloud save', async () => {
  const checkpoint = savedCampaign();
  const game = await loadGame({ session: verifiedSession(), checkpoint });
  const { page, calls, select } = game;
  await game.openHome();
  await select(1);
  assert.equal(page.mode, 'campaign');
  assert.equal(page.phase, 'cue');
  assert.deepEqual(page.checkpoint, checkpoint);
  assert.equal(page.game.id, 'strange-12');
  assert.equal(page.lives, 2);
  assert.equal(page.data.hearts.length, 4);
  assert.deepEqual(page.scoring, checkpoint.scoring);
  assert.deepEqual(page.campaignRecord, checkpoint);
  assert.equal(page.campaignRecord.offset, 6);
  assert.equal(page.campaignRecord.lives, 2);
  assert.equal(page.campaignRecord.score, 6);
  assert.equal(calls.progressGet, 1);
  assert.equal(calls.progressPut, 0, 'opening a save does not write to the cloud');
  assert.equal(calls.begin, 0);
  assert.equal(calls.finish, 0);
  page.onUnload();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.begin, 0);
  assert.equal(calls.finish, 0);
});

test('returning from campaign help restores both home choices and sprint can start normally', async () => {
  const game = await loadGame({ session: verifiedSession(), checkpoint: savedCampaign() });
  const { page, calls, select } = game;
  await game.openHome();
  await select(1);
  const checkpoint = page.checkpoint;
  const record = structuredClone(page.campaignRecord);
  page.showHelp(game.now() + 10);
  assert.equal(page.phase, 'help');
  await page.returnToStart();
  assertMenu(page, true);
  assert.equal(page.data.homeIndex, 0);
  assert.deepEqual(page.checkpoint.scoring, checkpoint.scoring);
  assert.equal(page.checkpoint.offset, checkpoint.offset);
  assert.deepEqual(page.campaignRecord, record);
  assert.equal(calls.progressPut, 0);
  assert.equal(calls.begin, 0);
  assert.equal(calls.finish, 0);
  await select(0);
  assert.equal(page.mode, 'sprint');
  assert.equal(page.phase, 'cue');
  assert.equal(page.scoring.points, 0);
  assert.equal(page.lives, 3);
  assert.equal(calls.begin, 1);
  assert.equal(calls.finish, 0);
});

test('direct primary and secondary controls select their own actions regardless of the cycling highlight', async () => {
  const scan = await loadGame();
  scan.page.showHome(scan.now());
  scan.renderAt(scan.page.phaseAt);
  scan.page.pressSecondary();
  assert.deepEqual(scan.navigations, ['/pages/account/index?entry=bind']);

  const campaign = await loadGame({ session: verifiedSession() });
  await campaign.openHome();
  campaign.renderAt(campaign.page.phaseAt);
  campaign.page.pressSecondary();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(campaign.page.mode, 'campaign');
  assert.equal(campaign.calls.begin, 0);

  const sprintGame = await loadGame({ session: verifiedSession() });
  await sprintGame.openHome();
  sprintGame.renderAt(sprintGame.page.phaseAt + 2600);
  sprintGame.page.pressAction();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sprintGame.page.mode, 'sprint');
  assert.equal(sprintGame.calls.begin, 1);
  assert.equal(sprintGame.calls.progressGet, 1);
});

test('revoked or unverified identity cannot use a stale campaign highlight', async t => {
  const cases = [
    ['unbound', null, null, false],
    ['cached bearer awaiting verification', null, verifiedSession(), false],
    ['verification in flight', verifiedSession(), verifiedSession(), true],
    ['phone not verified', { ...verifiedSession(), user: { ...verifiedSession().user, phoneVerified: false } }, null, false],
    ['session without a glasses binding', { ...verifiedSession(), deviceBound: false }, null, false],
  ];
  for (const [name, current, stored, recovering] of cases) {
    await t.test(name, async () => {
      const game = await loadGame({ session: verifiedSession() });
      const { page, calls } = game;
      await game.openHome();
      game.renderAt(page.phaseAt + 2600);
      assert.equal(page.data.homeIndex, 1);
      game.identity(current, stored);
      if (recovering) page.deviceRecovery = new AbortController();
      await game.press();
      assert.notEqual(page.mode, 'campaign');
      assert.equal(calls.progressGet, 1, 'stale campaign selection does not make another private request');
      assert.equal(calls.begin, 0);
      assert.equal(calls.finish, 0);
    });
  }
});

test('a legacy campaign query still opens the two-choice home and cannot bypass binding or verification', async t => {
  for (const stored of [null, verifiedSession()]) {
    await t.test(stored ? 'cached identity still needs verification' : 'unbound query offers scanning', async () => {
      const game = await loadGame({ query: { mode: 'campaign' }, stored });
      game.page.showHome(game.now());
      assertMenu(game.page, false, Boolean(stored));
      if (stored) assert.equal(game.page.data.accountAvailable, false);
      await game.select(1);
      assert.notEqual(game.page.mode, 'campaign');
      assert.equal(game.calls.progressGet, 0);
      assert.equal(game.calls.begin, 0);
      assert.equal(game.calls.finish, 0);
    });
  }
});

test('failed startup progress disables binding until a foreground check preloads the campaign', async () => {
  const game = await loadGame({ session: verifiedSession(), failCampaignGet: true });
  const { page, calls } = game;
  await game.openHome();
  assert.equal(page.data.action, '单机开局');
  assert.equal(page.data.secondaryLabel, '绑定微信');
  assert.equal(page.data.secondaryDisabled, true);
  assert.equal(page.data.secondaryAction, 'bind-disabled');
  assert.notEqual(page.mode, 'campaign');
  assert.equal(calls.progressGet, 1);
  assert.equal(calls.begin, 0);
  assert.equal(calls.finish, 0);
  assert.match(page.data.prompt, /离线模式/);
  game.renderAt(page.phaseAt + 2600);
  assert.equal(page.data.homeIndex, 0);
  page.pressSecondary();
  assert.deepEqual(game.navigations, []);
  assert.equal(calls.progressGet, 1);
  game.campaignFailure(false);
  page.onHide();
  page.onShow();
  await new Promise(resolve => setImmediate(resolve));
  assertMenu(page, true);
  assert.notEqual(page.mode, 'campaign');
  assert.equal(calls.progressGet, 2);
  await game.select(1);
  assert.equal(page.mode, 'campaign');
  assert.equal(calls.progressGet, 2);
  assert.equal(calls.begin, 0);
  assert.equal(calls.finish, 0);
});

function pixels(style, field) {
  const match = String(style).match(new RegExp(`(?:^|;)${field}:([0-9.]+)px(?:;|$)`));
  assert.ok(match, `${field} must have an explicit pixel size in ${style}`);
  return Number(match[1]);
}

function assertChoiceLabelsFit(page) {
  assert.equal(page.data.showChoices, true);
  assert.ok(page.data.action);
  assert.ok(page.data.secondaryLabel);
  const boardWidth = pixels(page.data.boardSize, 'width');
  for (const [label, style, fraction] of [
    [page.data.action, page.data.actionLabelStyle, 0.32],
    [page.data.secondaryLabel, page.data.secondaryLabelStyle, 0.37],
  ]) {
    const fontSize = pixels(style, 'font-size');
    assert.ok(fontSize > 0 && fontSize <= 15);
    assert.ok(Array.from(label).length * fontSize <= boardWidth * fraction,
      `${label} at ${fontSize}px must fit its ${Math.round(fraction * 100)}% slot in the ${boardWidth}px board`);
  }
}

test('both real home labels fit narrow and native widths with and without the identity row', async t => {
  for (const width of [150, 200, 448]) {
    for (const bound of [false, true]) {
      await t.test(`${width}px ${bound ? 'bound' : 'unbound'}`, async () => {
        const game = await loadGame({ width, session: bound ? verifiedSession() : null });
        game.page.showHome(game.now());
        assertMenu(game.page, bound);
        assert.equal(Boolean(game.page.data.playerNickname), bound);
        assertChoiceLabelsFit(game.page);
        game.renderAt(game.page.phaseAt + 2600);
        assert.equal(game.page.data.homeIndex, 1);
        assertChoiceLabelsFit(game.page);
      });
    }
  }
});

test('a secondary label change refits its style even when the primary label and visible identity stay the same', async t => {
  for (const width of [150, 200, 448]) {
    await t.test(`${width}px with an unchanged identity row`, async () => {
      const current = verifiedSession();
      const game = await loadGame({ width, session: current });
      const { page } = game;
      page.showHome(game.now());
      assertChoiceLabelsFit(page);
      const nickname = page.data.playerNickname;
      const primary = page.data.action;
      const previousFont = pixels(page.data.secondaryLabelStyle, 'font-size');
      // A non-bound legacy session can still play sprint, but must be offered
      // scanning. This changes only the secondary label, leaving the identity
      // row and primary action intact so header caching cannot hide a resize.
      game.identity({ ...current, deviceBound: false });
      page.showHome(game.now() + 1);
      assert.equal(page.data.playerNickname, nickname);
      assert.equal(page.data.action, primary);
      assert.equal(page.data.secondaryLabel, '扫码绑定微信');
      assertChoiceLabelsFit(page);
      assert.ok(pixels(page.data.secondaryLabelStyle, 'font-size') < previousFont,
        'the longer scanning label gets a new smaller size despite unchanged identity and primary action');
      game.identity(current);
      page.showHome(game.now() + 2);
      assert.equal(page.data.secondaryLabel, '战役模式');
      assertChoiceLabelsFit(page);
      assert.equal(pixels(page.data.secondaryLabelStyle, 'font-size'), previousFont);
    });
  }
});
