import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bindingTicket, createGameClient, sessionStamp } from '../network/client.js';
import { scanBindingCode } from '../network/scanner.js';

const origin = 'https://game.example.test';
const bindingCode = `${origin}/bind?ticket=${'x'.repeat(43)}`;
const agentDeviceId = 'agent-device-fixture';

async function loadAccount(client, query, scan = () => {}, host = {}) {
  const text = await readFile(new URL('../pages/account/index.ink', import.meta.url), 'utf8');
  const script = text.match(/<script setup>([\s\S]*?)<\/script>/)[1]
    .replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '')
    .replace('export default', 'return');
  const definition = new Function(
    'gameClient', 'gameplayTelemetry', 'scanBindingCode', 'bindingTicket', 'getAgentDeviceId', 'wx', 'window',
    'Date', 'Sound', 'setTimeout', 'clearTimeout', script,
  )(
    client, host.telemetry, scan, bindingTicket, host.deviceIdentity || (() => agentDeviceId),
    { navigateBack: host.navigateBack || (() => {}) }, { innerHeight: host.height ?? 352 },
    host.clock ? { now: host.clock } : Date, host.Sound,
    host.setTimeout || setTimeout, host.clearTimeout || clearTimeout,
  );
  const page = { ...definition, data: { ...definition.data }, setData(value) {
    Object.assign(this.data, value);
    host.onRender?.(value);
  } };
  page.onLoad(query);
  page.visible = true;
  return page;
}

function deferredClient() {
  const pending = [];
  return { pending, configured: () => true, session: () => null,
    leaderboard: (period, signal) => new Promise(resolve => pending.push({ period, signal, resolve })) };
}
const board = (period, name) => ({ period, items: [{ rank: 1, userId: '1', nickname: name, score: 100 }], me: null });

test('gameplay statistics requires an explicit choice and works offline', async () => {
  let enabled = false, navigations = 0;
  const changes = [];
  const page = await loadAccount({}, { entry: 'telemetry' }, undefined, {
    navigateBack() { navigations++; },
    telemetry: { enabled: () => enabled, setEnabled(value) { changes.push(value); return enabled = value; } },
  });
  page.onShow();
  assert.match(page.data.telemetryTitle, /已关闭/);
  assert.match(page.data.status, /用于改进玩法/);
  const enter = { code: 'GlobalHook', preventDefault() {} };
  page.onKeyDown(enter);
  page.onKeyUp(enter);
  assert.deepEqual(changes, []);
  assert.equal(navigations, 1);

  page.onKeyDown({ code: 'ArrowDown', preventDefault() {} });
  page.onKeyDown(enter);
  page.onKeyUp(enter);
  assert.match(page.data.telemetryTitle, /已开启/);
  page.tapSecond();
  assert.match(page.data.telemetryTitle, /已关闭/);
  assert.deepEqual(changes, [true, false]);
});

test('binding upgrade displays the six-digit comparison code without reopening the camera', async () => {
  let finish;
  const identity = { deviceBound: true, user: { nickname: '已绑定玩家' } };
  const client = { configured: () => true, session: () => identity,
    needsSigningUpgrade: () => !identity.signingKey,
    upgradeSigning(id, signal, displayCode) {
      assert.equal(id, agentDeviceId);
      assert.equal(signal.aborted, false);
      displayCode('042731');
      return new Promise(resolve => { finish = () => { identity.signingKey = 'fixture'; resolve(identity); }; });
    } };
  const page = await loadAccount(client, { entry: 'upgrade' }, () => assert.fail('upgrade needs no scan'));
  const showing = page.onShow();
  assert.equal(page.data.view, 'verify');
  assert.equal(page.data.confirmationCode, '042 731');
  assert.match(page.data.status, /在小程序|小程序中/);
  finish();
  await showing;
  assert.equal(page.data.view, 'account');
  assert.equal(page.data.fifthAction, '');
  assert.match(page.data.status, /已升级/);
  page.onHide();
});

test('binding success stores the session, plays a sound and returns after showing the result', async () => {
  let session = null;
  let claims = 0;
  let scans = 0;
  let time = 0;
  let navigations = 0;
  let challenges = 0;
  const sounds = [];
  let destroyed = 0;
  const timers = new Map();
  const client = {
    origin,
    configured: () => true,
    session: () => session,
    async claim(qr, deviceId) {
      assert.equal(qr, bindingCode);
      assert.equal(deviceId, agentDeviceId);
      assert.deepEqual(sounds, ['/assets/start.wav']);
      claims++;
      return { deviceBound: true, agentDeviceId, user: { nickname: '测试玩家', phoneVerified: true } };
    },
    acceptSession(value) { session = value; },
    queueChallengeAfterBinding() { challenges++; },
  };
  const page = await loadAccount(client, { entry: 'bind' }, async ({ accept }) => {
    scans++;
    assert.equal(accept('https://unrelated.example.test/hello'), false);
    assert.equal(accept(`${origin}/bind?ticket=invalid`), false);
    assert.equal(accept(bindingCode), true);
    assert.equal(accept(bindingCode), true);
    assert.deepEqual(sounds, []);
    return bindingCode;
  }, {
    clock: () => time,
    navigateBack() { navigations++; },
    setTimeout(callback, delay) {
      timers.set(callback, delay);
      return callback;
    },
    clearTimeout(id) { timers.delete(id); },
    Sound: class {
      constructor(path) { this.path = path; }
      play() { assert.equal(this.volume, this.path === '/assets/start.wav' ? 0.16 : 0.24); sounds.push(this.path); }
      destroy() { destroyed++; }
    },
  });
  const shown = page.onShow();
  assert.equal(page.data.view, 'scan');
  assert.equal(page.data.busy, true);
  page.onTargetChanged('_blank');
  assert.deepEqual(page.data.actions.map(action => action.id), ['scan', 'back']);
  await shown;
  assert.equal(page.data.bound, true);
  assert.deepEqual(page.data.actions.map(action => action.id), ['back']);
  assert.equal(page.data.busy, false);
  assert.match(page.data.scanTitle, /绑定成功/);
  assert.equal(session.user.nickname, '测试玩家');
  assert.equal(session.deviceBound, true); assert.equal(session.agentDeviceId, agentDeviceId);
  assert.deepEqual(sounds, ['/assets/start.wav', '/assets/repair.wav']);
  assert.equal(navigations, 0);
  assert.equal(challenges, 0);
  assert.deepEqual([...timers.values()], [900]);
  time = 900;
  [...timers.keys()][0]();
  assert.equal(navigations, 1);
  assert.equal(challenges, 1);
  assert.equal(destroyed, 2);
  assert.equal(timers.size, 0);
  await page.onShow();
  assert.equal(scans, 1);
  assert.equal(claims, 1);
});

test('binding view waits in a card and starts automatically on full-screen target', async () => {
  let scans = 0;
  let session = null;
  const client = { origin, configured: () => true, session: () => session,
    acceptSession(value) { session = value; },
    async claim() { return { deviceBound: true, agentDeviceId, user: { nickname: '测试玩家', phoneVerified: true } }; } };
  const page = await loadAccount(client, { entry: 'bind' }, async () => {
    scans++;
    return bindingCode;
  }, { height: 150 });
  page.onTargetChanged('_current');
  await page.onShow();
  assert.equal(scans, 0);
  assert.match(page.data.status, /全屏/);
  page.onTargetChanged('_blank');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(scans, 1);
  assert.equal(page.data.bound, true);
});

test('the opening key does not exit the scanner, but a fresh Backspace cancels a pending claim', async () => {
  let time = 0;
  let navigations = 0;
  let commits = 0;
  let claimSignal;
  let respond;
  const client = { origin, configured: () => true, session: () => null,
    claim(_raw, _deviceId, signal) {
      claimSignal = signal;
      return new Promise(resolve => { respond = resolve; });
    },
    acceptSession() { commits++; },
  };
  const page = await loadAccount(client, { entry: 'bind' }, async () => bindingCode,
    { clock: () => time, navigateBack() { navigations++; } });
  const shown = page.onShow();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(claimSignal.aborted, false);
  assert.match(page.data.status, /正在绑定/);
  let prevented = false;
  const press = { code: 'Enter', preventDefault() { prevented = true; } };
  time = 500;
  page.onKeyDown(press);
  time = 800;
  page.onKeyUp(press);
  page.onKeyUp({ ...press, code: 'Backspace' });
  assert.equal(navigations, 0);
  assert.equal(claimSignal.aborted, false);

  const back = { ...press, code: 'Backspace' };
  page.onKeyDown(back);
  page.onKeyDown({ ...back, repeat: true });
  assert.equal(navigations, 0);
  page.onKeyUp(back);
  page.onKeyUp(back);
  assert.equal(prevented, true);
  assert.equal(navigations, 1);
  assert.equal(claimSignal.aborted, true);
  respond({ user: { nickname: '旧返回', phoneVerified: true } });
  await shown;
  assert.equal(page.data.bound, false);
  assert.equal(commits, 0);
});

test('an unavailable device identity never starts the camera, sounds or claims a ticket', async () => {
  let sounds = 0;
  const client = { origin, configured: () => true, session: () => null,
    claim() { assert.fail('a missing device identity must not claim'); } };
  const page = await loadAccount(client, { entry: 'bind' }, () => assert.fail('the camera must remain off'), {
    deviceIdentity() { throw new Error('无法读取眼镜身份，请重新打开游戏'); },
    Sound: class { constructor() { sounds++; } },
  });
  await page.onShow();
  assert.match(page.data.status, /眼镜身份/);
  assert.equal(page.data.scanTitle, '眼镜身份读取失败'); assert.equal(sounds, 0);
  assert.equal(page.data.busy, false);
});

test('a binding conflict directs the player to unlink with the original WeChat account', async () => {
  const client = { origin, configured: () => true, session: () => null,
    claim() { throw Object.assign(new Error('conflict'), { code: 'DEVICE_ALREADY_BOUND' }); },
    acceptSession() { assert.fail('a conflict must not alter sign in'); } };
  const page = await loadAccount(client, { entry: 'bind' }, async () => bindingCode);
  await page.onShow();
  assert.match(page.data.status, /原微信账号的小程序解除绑定/);
  assert.equal(page.data.bound, false);
});

test('new device bindings and cached legacy bindings retain unlink retry guidance while offline', async t => {
  for (const binding of [{ deviceBound: true, agentDeviceId }, { rokidBound: true }]) await t.test(Object.keys(binding)[0], async () => {
    const client = { origin, configured: () => true, session: () => ({ ...binding, user: { nickname: '原玩家' } }),
      logout() { throw new TypeError('offline'); } };
    const page = await loadAccount(client);
    page.onShow();
    assert.equal(page.data.thirdAction, '解除绑定');
    await page.logout();
    assert.equal(page.data.bound, true);
    assert.match(page.data.status, /未能解除绑定/);
  });
});

test('late all-time response cannot overwrite a newer weekly selection', async () => {
  const client = deferredClient();
  const page = await loadAccount(client);
  const allRequest = page.showLeaderboard();
  const weekRequest = page.togglePeriod();
  assert.equal(client.pending[0].period, 'all');
  assert.equal(client.pending[0].signal.aborted, true);
  assert.equal(client.pending[1].period, 'week');
  client.pending[1].resolve(board('week', '本周玩家'));
  await weekRequest;
  client.pending[0].resolve(board('all', '总榜玩家'));
  await allRequest;
  assert.equal(page.data.period, 'week');
  assert.equal(page.data.firstRank.name, '本周玩家');
  assert.equal(page.data.busy, false);
});

test('leaving the board invalidates pending responses and keeps account status', async () => {
  const client = deferredClient();
  const page = await loadAccount(client);
  const request = page.showLeaderboard();
  page.showAccount();
  const accountStatus = page.data.status;
  client.pending[0].resolve(board('all', '旧返回'));
  await request;
  assert.equal(client.pending[0].signal.aborted, true);
  assert.equal(page.data.view, 'account');
  assert.equal(page.data.status, accountStatus);
  assert.equal(page.data.firstRank.score, '');
});

test('weekly page rejects a mismatched period response', async () => {
  const client = { configured: () => true, session: () => null,
    leaderboard: async () => board('all', '错误周期') };
  const page = await loadAccount(client);
  page.setData({ period: 'week' });
  await page.showLeaderboard();
  assert.equal(page.data.firstRank.score, '');
  assert.match(page.data.status, /暂不可用/);
});

test('a successful score retry clears its queue and keeps the real best without requiring a rank', async t => {
  for (const [label, rank] of [
    ['not participating', null], ['zero', 0], ['numeric string', '3'],
    ['fraction', 1.5], ['unsafe integer', Number.MAX_SAFE_INTEGER + 1], ['ranked player', 3],
  ]) await t.test(label, async () => {
    const data = new Map();
    const storage = { getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
    let respond;
    const result = { score: 2, attempted: 3, cleared: 2, bossCleared: 0, maxCombo: 2, perfects: 1, durationMs: 14000 };
    const client = createGameClient({ origin, storage, clock: () => Date.parse('2026-12-08'),
      fetcher(url, options) {
        assert.equal(new URL(url).pathname, '/api/v1/runs/run-1/result');
        assert.equal(options.method, 'POST');
        assert.equal(options.headers.Authorization, 'Bearer upload-token');
        assert.deepEqual(JSON.parse(options.body), result);
        return new Promise(resolve => { respond = resolve; });
      } });
    client.acceptSession({ origin, accessToken: 'upload-token', expiresAt: '2030-01-01T00:00:00Z',
      user: { id: 'player-1', nickname: '测试玩家', phoneVerified: true } });
    client.savePending({ owner: sessionStamp(client.session()), runId: 'run-1', result });
    const page = await loadAccount(client);
    const upload = page.retryResult();
    assert.equal(page.data.busy, true);
    assert.equal(client.pending().runId, 'run-1');
    respond({ ok: true, status: 200,
      json: async () => ({ runId: 'run-1', score: 2, bestScore: 432, rank }) });
    await upload;
    assert.equal(client.pending(), null);
    assert.equal(page.data.busy, false);
    assert.match(page.data.status, /上传成功/);
    assert.match(page.data.status, /最佳 432 分/);
    if (rank === 3) assert.match(page.data.status, /第 3 名/);
    else assert.doesNotMatch(page.data.status, /第.*名/);
    assert.doesNotMatch(page.data.status, /null|undefined|待上传|未完成/);
  });
});

test('both boards keep a nonparticipating player neutral while preserving valid personal ranks', async t => {
  for (const period of ['all', 'week']) {
    for (const [label, me] of [
      ['no personal row', null],
      ['ranked player', { rank: 2, score: 432 }],
      ['unranked row', { rank: null, score: 432 }],
      ['zero rank', { rank: 0, score: 432 }],
      ['numeric string', { rank: '2', score: 432 }],
      ['fraction', { rank: 1.5, score: 432 }],
      ['unsafe integer', { rank: Number.MAX_SAFE_INTEGER + 1, score: 432 }],
    ]) await t.test(`${period}: ${label}`, async () => {
      const client = { configured: () => true, session: () => null,
        async leaderboard(requested) {
          assert.equal(requested, period);
          return { ...board(period, '参赛玩家'), me };
        } };
      const page = await loadAccount(client);
      page.setData({ period });
      await page.showLeaderboard();
      assert.equal(page.data.firstRank.name, '参赛玩家');
      assert.equal(page.data.busy, false);
      if (label === 'ranked player') {
        assert.match(page.data.mine, /第 2 名/);
        assert.match(page.data.mine, /432 分/);
      } else {
        assert.equal(page.data.mine, '暂无个人榜单成绩');
        assert.doesNotMatch(page.data.mine, /完成一局|第.*名/);
      }
    });
  }
});

function strictNativeTimers() {
  const active = new Map(), cleared = [];
  let next = 0;
  return {
    active, cleared,
    setTimeout(callback, delay) { const id = next++; active.set(id, { callback, delay }); return id; },
    clearTimeout(id) {
      if (!Number.isInteger(id)) throw new TypeError("Error converting from js '" + String(id) + "' into type 'i32'");
      cleared.push(id); active.delete(id);
    },
  };
}

function tutorialCamera() {
  const state = { opens: 0, grabs: 0, closes: 0, stops: 0, signal: null };
  let deliver;
  const track = { stop() { state.stops++; } };
  const navigatorObject = { mediaDevices: { async getUserMedia(options) {
    assert.deepEqual(options, { video: true, audio: false });
    state.opens++;
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  } } };
  class Capture {
    async grabFrame() {
      state.grabs++;
      return { close() { state.closes++; } };
    }
  }
  class Detector {
    detect() { return new Promise(resolve => { deliver = resolve; }); }
  }
  return {
    state,
    scan(options) {
      state.signal = options.signal;
      return scanBindingCode({ ...options, navigatorObject, Capture, Detector });
    },
    detect(...values) { deliver(values.map(rawValue => ({ rawValue }))); },
  };
}

function tapScanner(page, code = 'Enter') {
  const press = { code, preventDefault() {} };
  page.onKeyDown(press);
  page.onKeyUp(press);
}

test('the single-page binding guide keeps one live camera without changing the page on a short press', async () => {
  const timers = strictNativeTimers();
  const camera = tutorialCamera();
  const secureCode = `${origin}/bind?mode=secure&ticket=${'a'.repeat(64)}`;
  let time = 0, renders = 0, identity = null, completeBinding;
  const saved = { deviceBound: true, agentDeviceId, user: { nickname: '试玩玩家', phoneVerified: true } };
  const page = await loadAccount({
    origin, configured: () => true, session: () => identity, acceptSession(value) { identity = value; },
    claim(raw, deviceId, signal, confirm) {
      assert.equal(raw, secureCode);
      assert.equal(deviceId, agentDeviceId);
      assert.equal(signal, camera.state.signal);
      assert.equal(camera.state.stops, 1, 'the camera closes before showing comparison digits');
      confirm('042731');
      return new Promise(resolve => { completeBinding = resolve; });
    },
  }, { entry: 'bind' }, camera.scan, { ...timers, clock: () => time, onRender() { renders++; } });

  page.onTargetChanged('_current');
  await page.onShow();
  assert.equal(page.data.scanPhase, 'waiting');
  assert.equal(timers.active.size, 0);
  assert.equal(camera.state.opens, 0);

  page.onTargetChanged('_blank');
  await new Promise(resolve => setImmediate(resolve));
  const scanSignal = camera.state.signal;
  const scanRenders = renders;
  assert.equal(page.data.scanPhase, 'camera');
  assert.equal(camera.state.opens, 1, 'scanning starts without waiting for a tap');
  assert.equal(camera.state.grabs, 1);
  assert.equal(timers.active.size, 0);
  time = 800;
  for (const code of ['Enter', 'GlobalHook', 'Enter']) {
    time += 200;
    tapScanner(page, code);
    assert.equal(renders, scanRenders, 'short presses do not change the guide');
    assert.equal(page.data.scanPhase, 'camera');
    assert.equal(camera.state.opens, 1);
    assert.equal(camera.state.signal, scanSignal);
    assert.equal(scanSignal.aborted, false);
  }
  assert.equal(timers.active.size, 0, 'short presses leave no hold timer while the QR detector waits');

  camera.detect('https://other.example.test/unrelated', secureCode);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(camera.state.closes, 1);
  assert.equal(page.data.scanPhase, 'confirm');
  assert.equal(page.data.confirmationCode, '042 731');
  assert.equal(timers.active.size, 0);
  completeBinding(saved);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(identity, saved);
  assert.equal(page.data.scanPhase, 'success');
  assert.equal(timers.active.size, 1, 'only the original binding success return timer remains');
  page.onHide();
  assert.equal(timers.active.size, 0);
});

test('a QR read goes straight to the comparison code without prior input', async () => {
  const timers = strictNativeTimers();
  const camera = tutorialCamera();
  let time = 0, completeBinding;
  const page = await loadAccount({
    origin, configured: () => true, session: () => null,
    claim(_raw, _device, _signal, confirm) {
      assert.equal(timers.active.size, 0);
      confirm('042731');
      return new Promise(resolve => { completeBinding = resolve; });
    },
    acceptSession() { assert.fail('a hidden confirmation cannot replace the binding'); },
  }, { entry: 'bind' }, camera.scan, { ...timers, clock: () => time });
  const pending = page.onShow();
  await new Promise(resolve => setImmediate(resolve));

  camera.detect(bindingCode);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(camera.state.stops, 1);
  assert.equal(page.data.scanPhase, 'confirm');
  assert.equal(page.data.confirmationCode, '042 731');
  time = 800;
  tapScanner(page);
  assert.equal(page.data.scanPhase, 'confirm');
  assert.equal(page.data.confirmationCode, '042 731');
  assert.equal(timers.active.size, 0);
  page.onHide();
  completeBinding({});
  await pending;
});

test('leaving the camera cancels a held exit and ignores any queued hold or detection', async t => {
  for (const [event, stop] of [
    ['hide', page => page.onHide()],
    ['unload', page => page.onUnload()],
    ['leave full screen', page => page.onTargetChanged('_current')],
  ]) await t.test(event, async () => {
    const timers = strictNativeTimers();
    const camera = tutorialCamera();
    let time = 0, navigations = 0;
    const page = await loadAccount({
      origin, configured: () => true, session: () => null,
      claim() { assert.fail('a cancelled scan cannot claim a late QR code'); },
    }, { entry: 'bind' }, camera.scan, {
      ...timers, clock: () => time, navigateBack() { navigations++; },
    });
    const pending = page.onShow();
    await new Promise(resolve => setImmediate(resolve));
    time = 800;
    page.onKeyDown({ code: 'Enter', preventDefault() {} });
    assert.equal(timers.active.size, 1);
    const [{ callback: lateTick }] = timers.active.values();
    stop(page);
    assert.equal(timers.active.size, 0);
    assert.equal(camera.state.signal.aborted, true);
    assert.equal(camera.state.stops, 1);
    const scanPhase = page.data.scanPhase;
    time = 1450;
    lateTick();
    camera.detect(bindingCode);
    await pending;
    assert.equal(page.data.scanPhase, scanPhase);
    assert.equal(timers.active.size, 0);
    assert.equal(camera.state.closes, 1);
    assert.equal(camera.state.stops, 1);
    assert.equal(navigations, 0);
  });
});

test('a fresh long press returns to the game exactly once while an opening or short press keeps scanning', async t => {
  for (const [entry, code, query] of [['binding', 'Enter', { entry: 'bind' }], ['account', 'GlobalHook', {}]]) {
    await t.test(entry, async () => {
      const timers = strictNativeTimers();
      const camera = tutorialCamera();
      let time = 0, navigations = 0;
      const page = await loadAccount({
        origin, configured: () => true, session: () => null,
        claim() { assert.fail('an exited scan cannot claim a late QR code'); },
      }, query, camera.scan, {
        ...timers, clock: () => time, navigateBack() { navigations++; },
      });
      let pending = page.onShow();
      if (entry === 'account') pending = page.openScanner();
      await new Promise(resolve => setImmediate(resolve));
      const press = { code, preventDefault() {} };
      const holds = () => [...timers.active].filter(([, job]) => job.delay === 650);

      time = 100;
      page.onKeyDown(press);
      assert.equal(holds().length, 0, 'the opening key falls within the scanner guard');
      time = 800;
      page.onKeyUp(press);
      assert.equal(navigations, 0);

      page.onKeyDown(press);
      assert.equal(holds().length, 1);
      time = 900;
      page.onKeyUp(press);
      assert.equal(holds().length, 0);
      assert.equal(navigations, 0);
      assert.equal(page.data.scanPhase, 'camera');
      assert.equal(camera.state.signal.aborted, false);

      time = 950;
      page.onKeyDown(press);
      page.onKeyDown({ ...press, repeat: true });
      assert.equal(holds().length, 1);
      const [[id, { callback }]] = holds();
      time = 950 + 650;
      timers.active.delete(id);
      callback();
      page.onKeyUp(press);
      page.onKeyUp(press);
      assert.equal(navigations, 1);
      assert.equal(page.data.busy, false);
      assert.equal(camera.state.signal.aborted, true);
      assert.equal(camera.state.stops, 1);
      assert.equal(timers.active.size, 0);
      camera.detect(bindingCode);
      await pending;
      assert.equal(page.data.bound, false);
      assert.equal(navigations, 1);
    });
  }
});

test('native timer cleanup preserves a missing-device-identity error before a scan hint exists', async () => {
  const timers = strictNativeTimers();
  const page = await loadAccount({ configured: () => true, session: () => null }, { entry: 'bind' },
    () => assert.fail('a missing device identity must not open the camera'), {
      ...timers, deviceIdentity: () => { throw new Error('无法读取眼镜身份，请重新打开游戏'); },
    });
  await assert.doesNotReject(() => page.onShow());
  assert.match(page.data.status, /眼镜身份/); assert.equal(page.data.busy, false);
  assert.doesNotThrow(() => page.onHide()); assert.doesNotThrow(() => page.onUnload());
  assert.deepEqual(timers.cleared, []);
});

test('native timer cleanup accepts timer zero and releases the binding success timer exactly once', async () => {
  const timers = strictNativeTimers();
  let identity = null;
  const page = await loadAccount({ origin, configured: () => true, session: () => identity,
    claim: async () => ({ deviceBound: true, agentDeviceId, user: { nickname: '原生计时器测试', phoneVerified: true } }), acceptSession: value => { identity = value; } },
    { entry: 'bind' }, async () => bindingCode, timers);
  await page.onShow();
  assert.equal(page.data.bound, true); assert.equal(page.data.busy, false);
  assert.deepEqual(timers.cleared, []);
  assert.equal(timers.active.size, 1);
  assert.doesNotThrow(() => page.onHide()); assert.doesNotThrow(() => page.onUnload());
  assert.deepEqual(timers.cleared, [0]); assert.equal(timers.active.size, 0);
});

test('hiding during camera capture ignores a late code without clearing an absent timer', async () => {
  const timers = strictNativeTimers(); let resolve;
  const page = await loadAccount({ configured: () => true, session: () => null,
    claim() { assert.fail('a hidden scan must not claim'); } }, { entry: 'bind' },
    () => new Promise(value => { resolve = value; }), timers);
  const pending = page.onShow();
  assert.doesNotThrow(() => page.onHide()); resolve(bindingCode);
  await assert.doesNotReject(() => pending);
  assert.deepEqual(timers.cleared, []); assert.equal(timers.active.size, 0);
});

test('Backspace exits after missing device identity with native timers', async () => {
  const timers = strictNativeTimers(); let time = 0, navigations = 0;
  const page = await loadAccount({ configured: () => true, session: () => null }, { entry: 'bind' },
    () => assert.fail('a missing device identity must not open the camera'), {
      ...timers, clock: () => time, navigateBack() { navigations++; },
      deviceIdentity: () => { throw new Error('无法读取眼镜身份，请重新打开游戏'); },
    });
  await page.onShow();
  time = 800;
  const press = { code: 'Backspace', preventDefault() {} };
  assert.doesNotThrow(() => page.onKeyDown(press));
  assert.doesNotThrow(() => page.onKeyUp(press));
  assert.equal(navigations, 1); assert.equal(page.data.busy, false);
  assert.equal(page.operation.signal.aborted, true);
});

test('Backspace cancels a busy camera and ignores a late detected code', async () => {
  const timers = strictNativeTimers(); let time = 0, navigations = 0, resolve;
  const page = await loadAccount({ configured: () => true, session: () => null,
    claim() { assert.fail('an exited scanner must not claim'); } }, { entry: 'bind' },
    () => new Promise(value => { resolve = value; }), {
      ...timers, clock: () => time, navigateBack() { navigations++; },
    });
  const pending = page.onShow();
  assert.equal(page.data.busy, true);
  time = 800;
  let prevented = 0;
  const press = { code: 'Backspace', preventDefault() { prevented++; } };
  page.onKeyDown(press);
  assert.equal(navigations, 0); assert.equal(page.operation.signal.aborted, false);
  page.onKeyDown({ ...press, repeat: true }); assert.equal(navigations, 0);
  page.onKeyUp(press); page.onKeyUp(press);
  assert.equal(navigations, 1); assert.equal(page.data.busy, false);
  assert.equal(prevented, 4);
  assert.equal(page.operation.signal.aborted, true);
  resolve(bindingCode); await pending;
  assert.equal(navigations, 1); assert.equal(page.data.bound, false);
});

test('Backspace on account and leaderboard pages navigates only on its consumed keyup', async t => {
  for (const view of ['account', 'board']) await t.test(view, async () => {
    let navigations = 0, prevented = 0;
    const page = await loadAccount({ configured: () => true, session: () => null }, {}, undefined,
      { navigateBack() { navigations++; } });
    page.setData({ view, busy: true });
    const press = { code: 'Backspace', preventDefault() { prevented++; } };
    page.onKeyUp(press); assert.equal(navigations, 0);
    page.onKeyDown({ ...press, repeat: true }); page.onKeyUp(press); assert.equal(navigations, 0);
    page.onKeyDown(press); assert.equal(navigations, 0);
    page.onKeyDown({ ...press, repeat: true }); assert.equal(navigations, 0);
    page.onKeyUp(press); assert.equal(navigations, 1); assert.equal(page.data.busy, false);
    page.onKeyUp(press); assert.equal(navigations, 1);
    assert.equal(prevented, 7);
  });
});

test('hiding or changing host target discards a pending Backspace exit', async t => {
  for (const view of ['account', 'scan']) for (const interrupt of ['hide', 'target']) await t.test(`${view}: ${interrupt}`, async () => {
    const timers = strictNativeTimers(); let navigations = 0, time = 0;
    const page = await loadAccount({ configured: () => true, session: () => null },
      view === 'scan' ? { entry: 'bind' } : {}, undefined, {
        ...timers, clock: () => time, navigateBack() { navigations++; },
        deviceIdentity() { throw new Error('device unavailable'); },
      });
    await page.onShow(); time = 800;
    const press = { code: 'Backspace', preventDefault() {} };
    page.onKeyDown(press); assert.equal(navigations, 0);
    if (interrupt === 'hide') page.onHide();
    else page.onTargetChanged('_current');
    page.onKeyUp(press); page.onKeyUp(press); assert.equal(navigations, 0);
    if (interrupt === 'hide') {
      page.onKeyDown(press); page.onKeyUp(press); assert.equal(navigations, 0);
      await page.onShow(); page.onKeyUp(press); assert.equal(navigations, 0);
    }
    page.onHide(); assert.equal(timers.active.size, 0);
  });
});

test('busy account operations keep the return action usable and reject their late UI update', async () => {
  let resolve, navigations = 0;
  const page = await loadAccount({ configured: () => true,
    session: () => ({ user: { nickname: '原玩家' } }),
    pending: () => ({ runId: 'old-run' }), flushPending: () => new Promise(value => { resolve = value; }),
  }, {}, undefined, { navigateBack() { navigations++; } });
  page.onShow(); const pending = page.retryResult();
  assert.equal(page.data.busy, true);
  const down = { code: 'ArrowDown', preventDefault() {} };
  for (let index = 0; index < 3; index++) page.onKeyDown(down);
  assert.equal(page.data.actions[page.data.selected].id, 'back');
  page.onKeyDown({ code: 'GlobalHook', preventDefault() {} });
  assert.equal(navigations, 1); assert.equal(page.data.busy, false);
  const status = page.data.status;
  resolve({ bestScore: 5, rank: 1 }); await pending;
  assert.equal(page.data.status, status);
});

test('scan errors distinguish device identity, camera and binding failures', async t => {
  const cases = [
    { name: 'device identity unavailable', title: '眼镜身份读取失败', stage: 'device' },
    { name: 'camera unavailable', title: '扫码未完成', stage: 'camera' },
    { name: 'claim unavailable', title: '眼镜绑定失败', stage: 'binding' },
  ];
  for (const fixture of cases) await t.test(fixture.name, async () => {
    const timers = strictNativeTimers(); let cameras = 0, claims = 0, navigations = 0;
    const failure = () => { throw Object.assign(new Error(fixture.name), fixture.code ? { code: fixture.code } : {}); };
    const page = await loadAccount({ origin, configured: () => true, session: () => null,
      async claim() { claims++; if (fixture.stage === 'binding') failure(); assert.fail('an earlier failure must stop binding'); },
    }, { entry: 'bind' }, async () => {
      cameras++; if (fixture.stage === 'camera') failure(); return bindingCode;
    }, { ...timers, navigateBack() { navigations++; },
      deviceIdentity: () => { if (fixture.stage === 'device') failure(); return agentDeviceId; },
    });
    await page.onShow();
    assert.equal(page.data.scanPhase, 'error'); assert.equal(page.data.scanTitle, fixture.title);
    assert.equal(page.data.busy, false); assert.equal(page.data.bound, false);
    assert.equal(cameras, fixture.stage === 'device' ? 0 : 1);
    assert.equal(claims, fixture.stage === 'binding' ? 1 : 0);
    assert.doesNotMatch(page.data.scanHint, /授权/);
    assert.doesNotMatch(page.data.status, /对准|取景框/);
    page.returnToGame(); assert.equal(navigations, 1);
    assert.equal(timers.active.size, 0);
  });
});

test('the camera opens immediately with the device ID and binds without refreshing an account proof', async () => {
  const timers = strictNativeTimers(); let reads = 0, time = 0, readCode, bindAccount, identity = null;
  const page = await loadAccount({ origin, configured: () => true, session: () => identity,
    claim(_raw, deviceId) { assert.equal(deviceId, agentDeviceId); return new Promise(resolve => { bindAccount = resolve; }); },
    acceptSession(value) { identity = value; },
  }, { entry: 'bind' }, () => new Promise(resolve => { readCode = resolve; }), {
    ...timers, clock: () => time, deviceIdentity: () => { reads++; return agentDeviceId; },
  });
  const pending = page.onShow();
  assert.equal(page.data.scanPhase, 'camera'); assert.match(page.data.status, /对准/);
  assert.equal(reads, 1); time = 5 * 60 * 1000;
  readCode(bindingCode); await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.scanPhase, 'binding'); assert.match(page.data.status, /正在绑定/);
  bindAccount({ deviceBound: true, agentDeviceId, user: { nickname: '测试玩家', phoneVerified: true } }); await pending;
  assert.equal(page.data.scanPhase, 'success'); assert.equal(page.data.bound, true);
  assert.equal(page.data.busy, false); assert.equal(reads, 1); page.onHide(); assert.equal(timers.active.size, 0);
});

test('retrying after a temporary device identity failure reads the ID again and binds successfully', async () => {
  const timers = strictNativeTimers(); let reads = 0, cameras = 0, claims = 0, identity = null;
  const page = await loadAccount({ origin, configured: () => true, session: () => identity,
    async claim() { claims++; return { deviceBound: true, agentDeviceId, user: { nickname: '重试玩家', phoneVerified: true } }; },
    acceptSession(value) { identity = value; },
  }, { entry: 'bind' }, async () => { cameras++; return bindingCode; }, {
    ...timers, deviceIdentity: () => {
      if (++reads === 1) throw new Error('暂时无法读取眼镜身份');
      return agentDeviceId;
    },
  });
  await page.onShow(); assert.equal(page.data.scanTitle, '眼镜身份读取失败');
  await page.retryScan();
  assert.equal(reads, 2); assert.equal(cameras, 1); assert.equal(claims, 1);
  assert.equal(page.data.scanPhase, 'success'); assert.equal(page.data.bound, true);
  page.onHide(); assert.equal(timers.active.size, 0);
});

test('an exited scan ignores its late detected code without playing the prompt sound', async () => {
  const timers = strictNativeTimers(); let deliver, sounds = 0;
  const page = await loadAccount({ origin, configured: () => true, session: () => null,
    claim() { assert.fail('an exited scan must not claim'); },
  }, { entry: 'bind' }, ({ accept }) => {
    assert.equal(accept('https://unrelated.example.test/hello'), false);
    return new Promise(resolve => { deliver = resolve; });
  }, { ...timers, Sound: class { constructor() { sounds++; } } });
  const pending = page.onShow(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(sounds, 0); page.onHide(); deliver(bindingCode); await pending;
  assert.equal(sounds, 0); assert.equal(timers.active.size, 0);
});

test('prompt audio loading and playback failures never block a valid binding', async t => {
  for (const mode of ['unavailable', 'constructor fails', 'play throws', 'play rejects', 'success play rejects']) await t.test(mode, async () => {
    const timers = strictNativeTimers(); let claims = 0, identity = null;
    const Sound = mode === 'unavailable' ? undefined : class {
      constructor(path) {
        this.path = path;
        if (path === '/assets/start.wav' && mode === 'constructor fails') throw new Error('sound unavailable');
      }
      play() {
        if (this.path === '/assets/repair.wav' && mode === 'success play rejects') return Promise.reject(new Error('success play failed'));
        if (this.path !== '/assets/start.wav') return;
        if (mode === 'play throws') throw new Error('play failed');
        if (mode === 'play rejects') return Promise.reject(new Error('play failed'));
      }
      destroy() {}
    };
    const page = await loadAccount({ origin, configured: () => true, session: () => identity,
      async claim() { claims++; return { deviceBound: true, agentDeviceId, user: { nickname: '音频容错测试', phoneVerified: true } }; },
      acceptSession(value) { identity = value; },
    }, { entry: 'bind' }, async () => bindingCode, { ...timers, Sound });
    await page.onShow();
    assert.equal(claims, 1); assert.equal(page.data.bound, true); assert.equal(page.data.scanPhase, 'success');
    page.onHide(); assert.equal(timers.active.size, 0);
  });
});

test('retrying a detected code plays one quiet prompt per scan and releases each sound', async () => {
  const timers = strictNativeTimers(); let sounds = 0, destroyed = 0, claims = 0;
  const page = await loadAccount({ origin, configured: () => true, session: () => null,
    async claim() { claims++; throw new Error('temporary connection failure'); },
  }, { entry: 'bind' }, async () => bindingCode, { ...timers,
    Sound: class {
      constructor(path) { assert.equal(path, '/assets/start.wav'); }
      play() { assert.equal(this.volume, 0.16); sounds++; }
      destroy() { destroyed++; }
    },
  });
  await page.onShow(); assert.equal(sounds, 1); assert.equal(claims, 1);
  await page.retryScan(); assert.equal(sounds, 2); assert.equal(claims, 2); assert.equal(destroyed, 1);
  page.onHide(); page.onUnload(); assert.equal(destroyed, 2); assert.equal(timers.active.size, 0);
});
