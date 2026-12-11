import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGameClient } from '../network/client.js';

const flush = () => new Promise(resolve => setImmediate(resolve));

async function loadIdentityGame({ height = 200, width = 448, verify = true, nickname = '眼镜玩家' } = {}) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const content = await readFile(file, 'utf8');
  const script = content.match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const entries = new Map(), requests = [];
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key) };
  const origin = 'https://identity.example.test', agentDeviceId = 'cid_identity-hud-device';
  const server = { nickname, bound: true, campaignRecord: null };
  const client = createGameClient({ origin, storage, clock: () => Date.parse('2026-12-08'),
    fetcher: async (url, options) => {
      const path = new URL(url).pathname;
      const body = options.body ? JSON.parse(options.body) : undefined;
      requests.push({ path, method: options.method, ...(body ? { body } : {}) });
      if (!server.bound) return { ok: false, status: 401,
        json: async () => ({ error: { code: 'LOGIN_REQUIRED', message: '该设备已解绑' } }) };
      let data;
      if (path.endsWith('/me')) data = { bound: true, deviceBound: true,
        user: { id: 'identity-player', phoneVerified: true, nickname: server.nickname } };
      else if (path.endsWith('/leaderboard')) data = { period: 'week', me: null };
      else if (path.endsWith('/bindings/device') && options.method === 'DELETE') data = { ok: true };
      else if (path.endsWith('/campaign-record')) {
        if (options.method === 'PUT') server.campaignRecord = { ...body, updatedAt: '2026-12-10T00:00:00.000Z' };
        data = options.method === 'PUT' ? server.campaignRecord : { record: server.campaignRecord };
      }
      else if (path.endsWith('/runs')) data = { runId: 'identity-run' };
      else if (path.endsWith('/result')) data = { runId: 'identity-run', score: 1, rank: null };
      else assert.fail(`unexpected identity HUD request: ${path}`);
      return { ok: true, status: 200, json: async () => data };
    } });
  client.acceptSession({ origin, accessToken: 'identity-token', expiresAt: '2035-01-01T00:00:00Z',
    deviceBound: true, agentDeviceId,
    user: { id: 'identity-player', phoneVerified: true, nickname } });
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking']
    .map(name => [name, () => {}]));
  const announcer = { say: async () => true, cancel() {}, destroy() {} };
  const names = [], values = [];
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const overrides = { gameClient: client, getAgentDeviceId: () => agentDeviceId,
        createMusicPlayer: () => music, createAnnouncer: () => announcer };
      names.push(name);
      values.push(overrides[name] ?? module[name]);
    }
  }
  const viewport = { innerWidth: width, innerHeight: height };
  const context = new Proxy({}, { get: (target, key) => target[key]
    ?? (key === 'measureText' ? () => ({ width: 40 }) : () => {}) });
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const definition = new Function(...names, 'localStorage', 'wx', 'window', 'performance',
    'requestAnimationFrame', 'cancelAnimationFrame', code)(...values, storage,
    { createCanvasContext: () => context }, viewport, { now: () => 100 }, () => 0, () => {});
  const page = { ...definition, data: { ...definition.data },
    setData(value) { Object.assign(this.data, value); }, queueFrame() {} };
  page.onLoad({});
  page.visible = true;
  page.context = context;
  if (verify) {
    await page.restoreDeviceSession();
    await page.scores.preload();
  }
  page.showHome(0);
  return { page, client, server, viewport, requests };
}

function showCompletedResult(page) {
  page.scoring = { points: 1, attempted: 1, cleared: 1, bossCleared: 0, maxCombo: 1, combo: 1, perfects: 0 };
  page.sprintSplits = [1];
  page.lives = 0;
  page.showSprintResult(1000, 'defeat');
}

test('the verified nickname remains separate from progress, lives and score through a real sprint, help and result', async () => {
  const { page } = await loadIdentityGame();
  assert.equal(page.data.playerNickname, '眼镜玩家');
  assert.equal(page.data.left, '三轮战役 · 每 20 关保存', 'the home status explains section saves without duplicating the identity header');
  assert.equal(page.data.showScreenFrame, true);
  await page.startSprint(0);
  assert.equal(page.phase, 'cue');
  assert.equal(page.data.playerNickname, '眼镜玩家');
  assert.match(page.data.left, /轮.*关/);
  assert.match(page.data.right, /0 分/);
  assert.equal(page.data.hearts.length, 3);
  assert.equal(page.data.showScreenFrame, false);
  const gameplayHud = { left: page.data.left, right: page.data.right, hearts: page.data.hearts };
  page.showHelp(200);
  assert.equal(page.phase, 'help');
  assert.equal(page.data.playerNickname, '眼镜玩家');
  assert.equal(page.data.showScreenFrame, true);
  page.resumeFromHelp(400);
  assert.equal(page.phase, 'cue');
  assert.equal(page.data.playerNickname, '眼镜玩家');
  assert.equal(page.data.showScreenFrame, false);
  assert.equal(page.data.left, gameplayHud.left);
  assert.equal(page.data.right, gameplayHud.right);
  assert.deepEqual(page.data.hearts, gameplayHud.hearts);
  showCompletedResult(page);
  await flush();
  assert.equal(page.phase, 'sprintResult');
  assert.equal(page.data.playerNickname, '眼镜玩家');
  assert.match(page.data.title, /^1 分/);
  assert.equal(page.data.hearts.length, 3);
  assert.equal(page.data.showScreenFrame, true);
  page.onUnload();
});

test('sprint paints three life slots during play and a hollow heart after a missed round', async () => {
  const { page } = await loadIdentityGame({ width: 318, height: 150 });
  await page.startSprint(0);
  const width = page.data.stageCanvasWidth;
  const pixels = [];
  const ctx = new Proxy({}, { get: (target, key) => target[key] ?? (
    key === 'fillRect' ? (x, y, w, h) => {
      if (w === 1 && h === 1 && x >= width - 39 && x < width - 8 && y >= 3 && y <= 10) {
        pixels.push({ x, color: target.fillStyle });
      }
    } : key === 'measureText' ? value => ({ width: String(value).length * 7 }) : () => {}
  ) });
  const heartColors = () => [0, 1, 2].map(slot => {
    const left = width - 39 + slot * 11;
    return [...new Set(pixels.filter(({ x }) => x >= left && x < left + 9).map(({ color }) => color))];
  });
  page.paintGame(ctx, 0);
  assert.deepEqual(heartColors(), [['#ffffff'], ['#ffffff'], ['#ffffff']]);

  pixels.length = 0;
  page.beginPlay(1000);
  page.paintGame(ctx, 1010);
  assert.deepEqual(heartColors(), [['#ffffff'], ['#ffffff'], ['#ffffff']]);

  pixels.length = 0;
  page.finishRound(false, 1100);
  assert.equal(page.lives, 2);
  page.paintGame(ctx, 1120);
  assert.deepEqual(heartColors(), [['#ffffff'], ['#ffffff'], ['#8c8c8c']]);
  page.onUnload();
});

test('a same-account nickname refresh updates the visible header in gameplay, help and result without changing phase', async t => {
  for (const phase of ['cue', 'help', 'sprintResult']) {
    await t.test(phase, async () => {
      const { page, client, server } = await loadIdentityGame({ nickname: '原昵称' });
      await page.startSprint(0);
      if (phase === 'help') page.showHelp(200);
      if (phase === 'sprintResult') { showCompletedResult(page); await flush(); }
      const title = page.data.title;
      server.nickname = '已更新昵称';
      client.lockLinkedSession();
      await page.restoreDeviceSession();
      assert.equal(page.phase, phase);
      assert.equal(page.data.title, title);
      assert.equal(page.data.playerNickname, '已更新昵称');
      page.onUnload();
    });
  }
});

test('resuming help recalculates the current nickname and viewport instead of restoring derived snapshot fields', async () => {
  const { page, client, server, viewport } = await loadIdentityGame({ nickname: '帮助前昵称' });
  await page.startSprint(0);
  page.showHelp(200);
  for (const derived of ['playerNickname', 'playerWeeklyRank', 'boardSize', 'headerSize', 'topInset',
    'headerWidth', 'headerHeight', 'screenFrameSize', 'stageCanvasWidth', 'stageCanvasHeight']) {
    assert.equal(Object.hasOwn(page.helpReturn.data, derived), false, `${derived} must be recalculated rather than restored from help`);
  }
  viewport.innerHeight = 150;
  server.nickname = '帮助期间新昵称';
  client.lockLinkedSession();
  await page.restoreDeviceSession();
  assert.equal(page.data.playerNickname, '帮助期间新昵称');
  const currentBoardSize = page.data.boardSize;
  page.resumeFromHelp(500);
  assert.equal(page.data.playerNickname, '帮助期间新昵称');
  assert.equal(page.data.boardSize, currentBoardSize);
  assert.ok(pixels(page.data.topInset, 'padding-top') + 78 + pixels(page.data.boardSize, 'height') <= 150,
    'continuing uses the current viewport dimensions after the help snapshot was created');
  assert.equal(page.phase, 'cue');
  page.onUnload();
});

test('signing out clears the header and a help snapshot cannot resurrect the former identity', async () => {
  const { page, client } = await loadIdentityGame();
  await page.startSprint(0);
  page.showHelp(200);
  await client.logout();
  page.paint(300);
  assert.equal(page.data.playerNickname, '');
  page.resumeFromHelp(500);
  assert.equal(page.data.playerNickname, '');
  page.onUnload();
});

test('a remote unlink during result upload removes the header and restores the binding action', async () => {
  const { page, client, server } = await loadIdentityGame();
  await page.startSprint(0);
  server.bound = false;
  showCompletedResult(page);
  await flush();
  assert.equal(client.session(), null);
  assert.equal(page.data.playerNickname, '');
  assert.equal(page.data.showBinding, true);
  assert.match(page.data.right, /登录失效/);
  page.onUnload();
});

test('a cached nickname is not displayed before its bearer has been verified', async () => {
  const { page, client, requests } = await loadIdentityGame({ verify: false, nickname: '尚未验证的缓存昵称' });
  assert.equal(client.storedSession().user.nickname, '尚未验证的缓存昵称');
  assert.equal(client.session(), null);
  assert.equal(page.data.playerNickname, '');
  page.paint(0);
  assert.equal(page.data.playerNickname, '');
  await page.startSprint(0);
  assert.equal(page.phase, 'ready', 'cached identity cannot open challenge mode');
  page.startCampaign(0);
  assert.equal(page.mode, 'campaign');
  assert.equal(page.data.playerNickname, '');
  assert.deepEqual(requests, [], 'a cached display name cannot start authenticated requests');
  page.onUnload();
});

test('the offline HUD hides identity and blocks challenges while campaign history stays separate from ranked scores', async () => {
  const { page, requests } = await loadIdentityGame();
  page.offline = true;
  page.showHome(0);
  const before = requests.length;
  const assertBindingDisabled = () => {
    assert.equal(page.data.playerNickname, '');
    assert.equal(page.data.action, '战役模式');
    assert.equal(page.data.secondaryLabel, '挑战模式');
    assert.equal(page.data.secondaryAction, 'bind-disabled');
    assert.equal(page.data.secondaryDisabled, true);
    assert.equal(page.data.accountAvailable, false);
    page.pressSecondary();
    assert.equal(requests.length, before);
  };
  assertBindingDisabled();
  await page.startSprint(0);
  assert.equal(page.phase, 'ready', 'offline identity cannot enter challenge mode');
  page.startCampaign(0);
  assert.equal(page.mode, 'campaign');
  assert.equal(page.phase, 'story');
  assert.equal(page.lives, 4);
  assert.equal(page.scoring.points, 0);
  assert.equal(page.data.playerNickname, '');
  page.onUnload();
  await flush();
  assert.deepEqual(requests.slice(before), [{
    path: '/api/v1/games/leqi-manufacturing/campaign-record', method: 'PUT',
    body: { maxStageReached: 1, maxCleared: 0 },
  }], 'the campaign synchronizes only its historical maximum and creates no ranked run or score upload');
});

function pixels(style, field) {
  const match = style.match(new RegExp(`(?:^|;)${field}:([0-9]+)px(?:;|$)`));
  assert.ok(match, `${field} is explicitly sized in ${style}`);
  return Number(match[1]);
}

test('the identity row fits 150px and 200px viewports while HUD width remains usable', async t => {
  for (const height of [150, 200]) {
    for (const bound of [false, true]) {
      await t.test(`${height}px ${bound ? 'bound' : 'unbound'}`, async () => {
        const nickname = '长'.repeat(24);
        const { page, client } = await loadIdentityGame({ height, nickname });
        if (!bound) { client.clearSession(); page.showHome(0); }
        page.syncIdentityHeader(true);
        const boardWidth = pixels(page.data.boardSize, 'width');
        const boardHeight = pixels(page.data.boardSize, 'height');
        const hudWidth = pixels(page.data.hudSize, 'width');
        const top = pixels(page.data.topInset, 'padding-top');
        const frameWidth = pixels(page.data.screenFrameSize, 'width');
        const frameHeight = pixels(page.data.screenFrameSize, 'height');
        const frameTop = pixels(page.data.screenFrameSize, 'top');
        const visibleHeaderHeight = 17 + 24 + 20 + (bound ? 17 : 0);
        assert.ok(top + visibleHeaderHeight + boardHeight <= height, 'all visible rows and the canvas fit the native viewport');
        assert.ok(boardWidth > 0 && boardHeight > 0);
        assert.ok(Math.abs(boardHeight - boardWidth * 91 / 344) <= 1, 'shrinking preserves the game canvas proportions');
        assert.equal(hudWidth, 344, 'a height-limited canvas does not squeeze the nickname or score HUD');
        assert.ok(boardWidth <= hudWidth);
        assert.equal(page.data.showScreenFrame, true);
        assert.ok(frameWidth >= hudWidth && frameWidth <= 448, 'the centered white frame encloses the HUD without leaving the viewport');
        assert.ok(frameTop >= 0 && frameTop + frameHeight <= height, 'the entire white frame stays inside the native viewport');
        assert.equal(page.data.playerNickname, bound ? nickname : '');
        if (height === 200) assert.equal(boardHeight, 91, 'the 200px viewport retains the full canvas height');
        page.onUnload();
      });
    }
  }
});

test('a short viewport refits the action label when entering result without changing identity', async () => {
  const { page } = await loadIdentityGame({ height: 150 });
  const nickname = page.data.playerNickname;
  const assertActionFits = () => {
    const fontSize = pixels(page.data.actionLabelStyle, 'font-size');
    const availableWidth = pixels(page.data.boardSize, 'width') / 2;
    assert.ok(fontSize > 0 && fontSize <= 17);
    assert.ok([...page.data.action].length * fontSize <= availableWidth,
      'the visible single-line action fits its half-width canvas label');
  };
  assertActionFits();
  await page.startSprint(0);
  showCompletedResult(page);
  await flush();
  assert.equal(page.data.playerNickname, nickname);
  assert.equal(page.data.action, '单击再来一局');
  assertActionFits();
  page.onUnload();
});
