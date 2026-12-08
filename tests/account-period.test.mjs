import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bindingTicket, createGameClient, sessionStamp } from '../network/client.js';

const origin = 'https://game.example.test';
const bindingCode = `${origin}/bind?ticket=${'x'.repeat(43)}`;
const rokidProof = { accountId: 'rokid-fixture', accountCode: 'once-fixture' };

async function loadAccount(client, query, scan = () => {}, host = {}) {
  const text = await readFile(new URL('../pages/account/index.ink', import.meta.url), 'utf8');
  const script = text.match(/<script setup>([\s\S]*?)<\/script>/)[1]
    .replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '')
    .replace('export default', 'return');
  const definition = new Function(
    'gameClient', 'scanBindingCode', 'bindingTicket', 'getRokidCredentials', 'wx', 'window',
    'Date', 'Sound', 'setTimeout', 'clearTimeout', script,
  )(
    client, scan, bindingTicket, host.credentials || (async () => rokidProof),
    { navigateBack: host.navigateBack || (() => {}) }, { innerHeight: host.height ?? 352 },
    host.clock ? { now: host.clock } : Date, host.Sound,
    host.setTimeout || setTimeout, host.clearTimeout || clearTimeout,
  );
  const page = { ...definition, data: { ...definition.data }, setData(value) { Object.assign(this.data, value); } };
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

test('binding success stores the session, plays a sound and returns after showing the result', async () => {
  let session = null;
  let claims = 0;
  let scans = 0;
  let time = 0;
  let navigations = 0;
  let sounds = 0;
  let destroyed = 0;
  const timers = new Map();
  const client = {
    origin,
    configured: () => true,
    session: () => session,
    async claim(qr, credentials) {
      assert.equal(qr, bindingCode);
      assert.deepEqual(credentials, rokidProof);
      claims++;
      return { user: { nickname: '测试玩家', phoneVerified: true } };
    },
    acceptSession(value) { session = value; },
  };
  const page = await loadAccount(client, { entry: 'bind' }, async ({ accept }) => {
    scans++;
    assert.equal(accept('https://unrelated.example.test/hello'), false);
    assert.equal(accept(`${origin}/bind?ticket=invalid`), false);
    assert.equal(accept(bindingCode), true);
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
      constructor(path) { assert.equal(path, '/assets/repair.wav'); }
      play() { sounds++; }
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
  assert.match(page.data.status, /绑定成功/);
  assert.equal(session.user.nickname, '测试玩家');
  assert.equal(sounds, 1);
  assert.equal(navigations, 0);
  assert.deepEqual([...timers.values()], [900]);
  time = 900;
  [...timers.keys()][0]();
  assert.equal(navigations, 1);
  assert.equal(destroyed, 1);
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
    async claim() { return { user: { nickname: '测试玩家', phoneVerified: true } }; } };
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

test('the opening key does not exit the scanner, but a fresh press cancels a pending claim', async () => {
  let time = 0;
  let navigations = 0;
  let commits = 0;
  let claimSignal;
  let respond;
  const client = { origin, configured: () => true, session: () => null,
    claim(_raw, _credentials, signal) {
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

  page.onKeyDown(press);
  page.onKeyDown({ ...press, repeat: true });
  assert.equal(navigations, 0);
  page.onKeyUp(press);
  page.onKeyUp(press);
  assert.equal(prevented, true);
  assert.equal(navigations, 1);
  assert.equal(claimSignal.aborted, true);
  respond({ user: { nickname: '旧返回', phoneVerified: true } });
  await shown;
  assert.equal(page.data.bound, false);
  assert.equal(commits, 0);
});

test('missing Rokid authorization never starts the camera or claims a ticket', async () => {
  const client = { origin, configured: () => true, session: () => null,
    claim() { assert.fail('an unauthorized account must not claim'); } };
  const page = await loadAccount(client, { entry: 'bind' }, () => assert.fail('the camera must remain off'), {
    credentials() { throw new Error('请在 Rokid AI App 的三方服务授权中授权账号'); },
  });
  await page.onShow();
  assert.match(page.data.status, /三方服务授权/);
  assert.equal(page.data.busy, false);
});

test('a binding conflict directs the player to unlink with the original WeChat account', async () => {
  const client = { origin, configured: () => true, session: () => null,
    claim() { throw Object.assign(new Error('conflict'), { code: 'ROKID_ALREADY_BOUND' }); },
    acceptSession() { assert.fail('a conflict must not alter sign in'); } };
  const page = await loadAccount(client, { entry: 'bind' }, async () => bindingCode);
  await page.onShow();
  assert.match(page.data.status, /原微信账号的小程序解除绑定/);
  assert.equal(page.data.bound, false);
});

test('an offline unlink keeps the bound account and presents retry guidance', async () => {
  const client = { origin, configured: () => true, session: () => ({ rokidBound: true, user: { nickname: '原玩家' } }),
    logout() { throw new TypeError('offline'); } };
  const page = await loadAccount(client);
  page.onShow();
  assert.equal(page.data.thirdAction, '解除绑定');
  await page.logout();
  assert.equal(page.data.bound, true);
  assert.match(page.data.status, /未能解除绑定/);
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

test('native timer cleanup preserves the real missing-account-authorization error before a scan hint exists', async () => {
  const timers = strictNativeTimers();
  const page = await loadAccount({ configured: () => true, session: () => null }, { entry: 'bind' },
    () => assert.fail('an unauthorized account must not open the camera'), {
      ...timers, credentials: async () => { throw new Error('请在 Rokid AI App 的三方服务授权中授权账号'); },
    });
  await assert.doesNotReject(() => page.onShow());
  assert.match(page.data.status, /三方服务授权/); assert.equal(page.data.busy, false);
  assert.doesNotThrow(() => page.onHide()); assert.doesNotThrow(() => page.onUnload());
  assert.deepEqual(timers.cleared, []);
});

test('native timer cleanup accepts timer zero and releases scan hints and binding feedback exactly once', async () => {
  const timers = strictNativeTimers();
  let identity = null;
  const page = await loadAccount({ origin, configured: () => true, session: () => identity,
    claim: async () => ({ user: { nickname: '原生计时器测试', phoneVerified: true } }), acceptSession: value => { identity = value; } },
    { entry: 'bind' }, async () => bindingCode, timers);
  await page.onShow();
  assert.equal(page.data.bound, true); assert.equal(page.data.busy, false);
  assert.deepEqual(timers.cleared, [0]);
  assert.equal(timers.active.size, 1);
  assert.doesNotThrow(() => page.onHide()); assert.doesNotThrow(() => page.onUnload());
  assert.deepEqual(timers.cleared, [0, 1]); assert.equal(timers.active.size, 0);
});

test('hiding before account credentials resolve never clears an absent native timer or starts a camera later', async () => {
  const timers = strictNativeTimers(); let resolve;
  const page = await loadAccount({ configured: () => true, session: () => null }, { entry: 'bind' },
    () => assert.fail('hidden scan must not start a camera'), { ...timers, credentials: () => new Promise(value => { resolve = value; }) });
  const pending = page.onShow();
  assert.doesNotThrow(() => page.onHide()); resolve(rokidProof);
  await assert.doesNotReject(() => pending);
  assert.deepEqual(timers.cleared, []); assert.equal(timers.active.size, 0);
});

test('a fresh glasses press exits after missing account authorization with native timers', async () => {
  const timers = strictNativeTimers(); let time = 0, navigations = 0;
  const page = await loadAccount({ configured: () => true, session: () => null }, { entry: 'bind' },
    () => assert.fail('an unauthorized account must not open the camera'), {
      ...timers, clock: () => time, navigateBack() { navigations++; },
      credentials: async () => { throw new Error('请在 Rokid AI App 的三方服务授权中授权账号'); },
    });
  await page.onShow();
  time = 800;
  const press = { code: 'GlobalHook', preventDefault() {} };
  assert.doesNotThrow(() => page.onKeyDown(press));
  assert.doesNotThrow(() => page.onKeyUp(press));
  assert.equal(navigations, 1); assert.equal(page.data.busy, false);
  assert.equal(page.operation.signal.aborted, true);
});

test('Backspace cancels a busy scanner before credentials arrive and ignores the late result', async () => {
  const timers = strictNativeTimers(); let time = 0, navigations = 0, resolve;
  const page = await loadAccount({ configured: () => true, session: () => null }, { entry: 'bind' },
    () => assert.fail('an exited scanner must not start a camera'), {
      ...timers, clock: () => time, navigateBack() { navigations++; },
      credentials: () => new Promise(value => { resolve = value; }),
    });
  const pending = page.onShow();
  assert.equal(page.data.busy, true);
  time = 800;
  const press = { code: 'Backspace', preventDefault() {} };
  page.onKeyDown(press); page.onKeyUp(press);
  assert.equal(navigations, 1); assert.equal(page.data.busy, false);
  assert.equal(page.operation.signal.aborted, true);
  resolve(rokidProof); await pending;
  assert.equal(navigations, 1); assert.equal(page.data.bound, false);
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
