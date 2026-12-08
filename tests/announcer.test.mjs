import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAnnouncer } from '../pages/index/announcer.js';

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

class Events {
  constructor() { this.listeners = new Map(); }
  addEventListener(name, callback) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(callback);
  }
  removeEventListener(name, callback) { this.listeners.get(name)?.delete(callback); }
  emit(name, value) { for (const callback of [...(this.listeners.get(name) || [])]) callback(value); }
}

function taskFixture() {
  const task = new Events();
  const completion = deferred();
  Object.assign(task, { state: 'running', finished: completion.promise, aborts: 0,
    abort() { this.aborts++; this.state = 'aborted'; completion.reject(new Error('aborted')); this.emit('abort'); } });
  return { task, completion };
}

function fixture(options = {}) {
  const requests = [], players = [], flags = [], errors = [];
  const runtime = {
    createUtterance: text => ({ text }),
    synthesize(utterance, settings) {
      const item = taskFixture();
      requests.push({ ...item, utterance, settings });
      return Promise.resolve(item.task);
    },
    createPlayer(task) {
      const player = { task, audioPlayer: new Events(), plays: 0, stops: 0, destroys: 0,
        play() { this.plays++; return this.nextPlay?.(); }, stop() { this.stops++; }, destroy() { this.destroys++; } };
      players.push(player);
      return player;
    },
  };
  let lookups = 0;
  const announcer = createAnnouncer({ getRuntime: () => { lookups++; return runtime; },
    onSpeakingChange: flag => flags.push(flag), warn: error => errors.push(error), ...options });
  return { announcer, runtime, requests, players, flags, errors, lookups: () => lookups };
}

test('speech is lazy, serialized, and ducks music only for actual playback', async () => {
  const { announcer, requests, players, flags, lookups } = fixture();
  assert.equal(lookups(), 0);
  const first = announcer.say('本周排第五，开工！');
  const second = announcer.say('本周排第五，开工！');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].utterance.voice, 'female-tianmei');
  assert.equal(requests[0].settings.subtitles, 'none');
  await Promise.resolve();
  assert.equal(players[0].plays, 1);
  assert.deepEqual(flags, []);
  players[0].audioPlayer.emit('play');
  assert.deepEqual(flags, [true]);
  requests[0].task.state = 'completed';
  requests[0].completion.resolve({ duration: 1 });
  await Promise.resolve();
  assert.equal(requests.length, 1, 'generation completion does not mean playback completion');
  players[0].audioPlayer.emit('ended');
  assert.equal(await first, true);
  assert.equal(requests.length, 2, 'identical business messages are not deduplicated');
  assert.equal(players[0].destroys, 1);
  players[1].audioPlayer.emit('play');
  players[1].audioPlayer.emit('ended');
  assert.equal(await second, true);
  assert.deepEqual(flags, [true, false, true, false]);
  announcer.destroy();
});

test('cancel aborts pending generation and queued messages, including tasks arriving late', async () => {
  const { announcer, runtime, requests, players } = fixture();
  const pending = deferred();
  let signal;
  runtime.synthesize = (_, options) => { signal = options.signal; return pending.promise; };
  const first = announcer.say('周榜名次');
  const queued = announcer.say('新的纪录');
  announcer.cancel();
  assert.equal(await first, false);
  assert.equal(await queued, false);
  assert.equal(signal.aborted, true);
  const late = taskFixture();
  pending.resolve(late.task);
  await Promise.resolve();
  assert.equal(late.task.aborts, 1);
  assert.equal(players.length, 0);
  assert.equal(requests.length, 0);
  announcer.destroy();
});

test('canceling playback releases only its own player and stale callbacks cannot affect the next line', async () => {
  const { announcer, players, flags } = fixture();
  const first = announcer.say('旧消息');
  await Promise.resolve();
  const old = players[0];
  const staleEnded = [...old.audioPlayer.listeners.get('ended')][0];
  old.audioPlayer.emit('play');
  announcer.cancel();
  assert.equal(await first, false);
  assert.equal(old.stops, 1);
  assert.equal(old.destroys, 1);
  const next = announcer.say('新消息');
  await Promise.resolve();
  players[1].audioPlayer.emit('play');
  staleEnded();
  assert.deepEqual(flags, [true, false, true]);
  players[1].audioPlayer.emit('ended');
  assert.equal(await next, true);
  announcer.destroy();
});

test('a late play promise after cancellation stays stopped and rejection never escapes', async () => {
  const { announcer, runtime, players, errors } = fixture();
  const play = deferred();
  const makePlayer = runtime.createPlayer;
  runtime.createPlayer = task => {
    const player = makePlayer(task);
    player.nextPlay = () => play.promise;
    return player;
  };
  const spoken = announcer.say('取消播报');
  await Promise.resolve();
  announcer.cancel();
  assert.equal(await spoken, false);
  play.resolve();
  await Promise.resolve();
  assert.equal(players[0].stops, 2);
  const rejected = deferred();
  play.promise = rejected.promise;
  const next = announcer.say('另一次取消');
  await Promise.resolve();
  announcer.cancel();
  rejected.reject(new Error('stale playback rejected'));
  await Promise.resolve();
  assert.equal(await next, false);
  assert.deepEqual(errors, []);
  announcer.destroy();
});

test('generation, task, and playback failures settle safely and permit later announcements', async () => {
  const { announcer, runtime, requests, players, flags, errors } = fixture();
  const synthesize = runtime.synthesize;
  runtime.synthesize = () => Promise.reject(new Error('offline'));
  assert.equal(await announcer.say('离线时仍可游戏'), false);
  runtime.synthesize = synthesize;
  const taskFailure = announcer.say('任务失败');
  await Promise.resolve();
  requests[0].completion.reject(new Error('generation failed'));
  assert.equal(await taskFailure, false);
  const audioFailure = announcer.say('音频失败');
  await Promise.resolve();
  players[1].audioPlayer.emit('play');
  players[1].audioPlayer.emit('error', new Error('decoder failed'));
  assert.equal(await audioFailure, false);
  assert.deepEqual(flags, [true, false]);
  const createPlayer = runtime.createPlayer;
  runtime.createPlayer = task => {
    const player = createPlayer(task);
    player.nextPlay = () => Promise.reject(new Error('play failed'));
    return player;
  };
  assert.equal(await announcer.say('播放请求失败'), false);
  assert.equal(errors.length, 4);
  announcer.destroy();
});

test('native AudioPlayer listener methods are paired with cleanup and constructor-time cancellation cannot start speech', async () => {
  const { announcer, runtime, players, flags } = fixture();
  const makePlayer = runtime.createPlayer;
  const handlers = {};
  runtime.createPlayer = task => {
    const player = makePlayer(task);
    player.audioPlayer = {};
    for (const name of ['Play', 'Ended', 'Error']) {
      player.audioPlayer[`on${name}`] = handler => { handlers[name] = handler; };
      player.audioPlayer[`off${name}`] = handler => { if (handlers[name] === handler) delete handlers[name]; };
    }
    return player;
  };
  const spoken = announcer.say('原生播放器');
  await Promise.resolve();
  handlers.Play();
  handlers.Ended();
  assert.equal(await spoken, true);
  assert.deepEqual(flags, [true, false]);
  assert.deepEqual(handlers, {});
  runtime.createPlayer = task => { const player = makePlayer(task); announcer.cancel(); return player; };
  assert.equal(await announcer.say('创建时取消'), false);
  assert.equal(players[1].plays, 0);
  assert.equal(players[1].stops, 1);
  assert.equal(players[1].destroys, 1);
  announcer.destroy();
});

test('destroy cancels active and queued speech, clears ducking, and permanently rejects new lines', async () => {
  const { announcer, players, flags, requests } = fixture({ voice: 'male-qn-qingse' });
  const first = announcer.say('第一条');
  const second = announcer.say('第二条');
  await Promise.resolve();
  assert.equal(requests[0].utterance.voice, 'male-qn-qingse');
  players[0].audioPlayer.emit('play');
  announcer.destroy();
  announcer.destroy();
  assert.deepEqual(await Promise.all([first, second]), [false, false]);
  assert.deepEqual(flags, [true, false]);
  assert.equal(players[0].destroys, 1);
  assert.equal(await announcer.say('不再播报'), false);
  assert.equal(requests.length, 1);
});

test('missing speech support or blank text returns false without affecting the game or shared speech', async () => {
  let lookups = 0;
  const flags = [];
  const announcer = createAnnouncer({ getRuntime: () => { lookups++; return null; }, onSpeakingChange: flag => flags.push(flag) });
  assert.equal(await announcer.say('  '), false);
  assert.equal(lookups, 0);
  assert.equal(await announcer.say('文字仍正常显示'), false);
  assert.equal(lookups, 1);
  assert.deepEqual(flags, []);
  announcer.destroy();
});

test('missing or failed speech initialization never clears an uninitialized native timer', async t => {
  const nativeClearTimeout = globalThis.clearTimeout;
  const cleared = [];
  t.mock.method(globalThis, 'clearTimeout', id => {
    assert.ok(id != null, 'AIUI native clearTimeout requires an initialized timer ID');
    cleared.push(id);
    nativeClearTimeout(id);
  });
  for (const getRuntime of [() => null, () => { throw new Error('speech unavailable'); }]) {
    const announcer = createAnnouncer({ getRuntime, warn() {} });
    assert.equal(await announcer.say('文字仍正常显示'), false);
    announcer.cancel();
    announcer.destroy();
  }
  assert.deepEqual(cleared, []);
});

test('a stalled generation times out, aborts its request, and settles without hanging input', async () => {
  const { announcer, runtime } = fixture({ timeoutMs: 10 });
  let signal;
  runtime.synthesize = (_, options) => { signal = options.signal; return new Promise(() => {}); };
  assert.equal(await announcer.say('网络没有返回'), false);
  assert.equal(signal.aborted, true);
  announcer.destroy();
});

async function strictNativeAnnouncer() {
  const active = new Map(), cleared = [];
  let next = 0;
  const source = (await readFile(new URL('../pages/index/announcer.js', import.meta.url), 'utf8'))
    .replace('export function createAnnouncer', 'function createAnnouncer');
  const create = new Function('setTimeout', 'clearTimeout', source + '\nreturn createAnnouncer;')(
    (callback, delay) => { const id = next++; active.set(id, { callback, delay }); return id; },
    id => {
      if (!Number.isInteger(id)) throw new TypeError("Error converting from js '" + String(id) + "' into type 'i32'");
      cleared.push(id); active.delete(id);
    },
  );
  return { create, active, cleared };
}

test('canceling speech releases native timer zero and aborts a synthesis task that arrives later', async () => {
  const { create, active, cleared } = await strictNativeAnnouncer();
  const pending = deferred(); let aborted = 0;
  const announcer = create({ getRuntime: () => ({ createUtterance: text => ({ text }), synthesize: () => pending.promise,
    createPlayer() { assert.fail('a canceled generation must not start a player'); } }) });
  const speaking = announcer.say('立即取消'); assert.equal(active.size, 1);
  announcer.cancel(); assert.equal(await speaking, false);
  assert.deepEqual(cleared, [0]); assert.equal(active.size, 0);
  pending.resolve({ state: 'running', abort() { aborted++; } }); await Promise.resolve();
  assert.equal(aborted, 1); announcer.destroy(); assert.deepEqual(cleared, [0]);
});
