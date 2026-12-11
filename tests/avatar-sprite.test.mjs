import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import vm from 'node:vm';
import { canonicalAvatarUrl, clearAvatarCache, createAvatarSprite } from '../network/avatar-sprite.js';
import { endlessDescent } from '../pages/index/endless-descent.js';
import { drawRound } from '../pages/index/round-runtime.js';

const origin = 'https://game.example.test';
const cos = 'https://maya-avatars-1251022382.cos.ap-nanjing.myqcloud.com';
const avatar = `${cos}/avatars/1/${'a'.repeat(64)}.webp`;
const identity = (id = '1', token = 'private-bearer', avatarUrl = avatar.replace('/1/', '/' + id + '/')) => ({
  accessToken: token, deviceBound: true, user: { id, phoneVerified: true, avatarUrl },
});
function memoryStorage() {
  const data = new Map();
  return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key) };
}
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
function imageResponse({ size = 8, type = 'image/webp', length = String(size), url = avatar, ok = true } = {}) {
  return { ok, url, headers: { get: name => name === 'content-type' ? type : name === 'content-length' ? length : null },
    blob: async () => ({ size, type }) };
}
function fixture({ fetcher, createBitmap, storage = memoryStorage(), ...dependencies } = {}) {
  let current = identity(), local = null;
  const calls = [], fetches = [], bitmaps = [], canvases = [], timers = new Map(), changes = [];
  const client = { origin, session: () => current, localAvatarSession: () => local,
    request(path) { calls.push(path); throw new Error('Avatar loading must use the existing verified profile'); } };
  class SpriteCanvas {
    constructor(width, height) {
      this.width = width; this.height = height; this.closed = 0; this.draws = [];
      this.pixels = new Uint8ClampedArray(width * height * 4);
      canvases.push(this);
    }
    getContext() {
      return { drawImage: (...args) => {
        this.draws.push(args);
        for (let index = 0; index < this.pixels.length; index += 4) this.pixels.set([100, 20, 240, 87], index);
        this.pixels.set([255, 255, 255, 0], this.pixels.length - 4);
      }, getImageData: () => ({ data: this.pixels.slice() }),
        putImageData: pixels => { this.pixels = new Uint8ClampedArray(pixels.data); } };
    }
    close() { this.closed++; }
  }
  const sprites = createAvatarSprite(client, {
    onChange: () => changes.push(true), CanvasClass: SpriteCanvas,
    fetcher: fetcher === null ? null : (url, options) => {
      fetches.push({ url, options });
      return fetcher ? fetcher(url, options) : Promise.resolve(imageResponse({ url }));
    },
    createBitmap: createBitmap === undefined ? (async () => { const result = { width: 256, height: 256, closed: 0, close() { this.closed++; } }; bitmaps.push(result); return result; }) : createBitmap,
    setTimer(callback) { const id = Symbol(); timers.set(id, callback); return id; }, clearTimer(id) { timers.delete(id); },
    storage, ...dependencies,
  });
  return { sprites, client, storage, calls, fetches, bitmaps, canvases, timers, changes, CanvasClass: SpriteCanvas,
    identity(next) { current = next; }, local(next) { local = next; }, expire() { for (const callback of [...timers.values()]) callback(); } };
}

test('avatar URLs accept only canonical own-user COS objects and the same-service compatibility route', () => {
  assert.equal(canonicalAvatarUrl(avatar, '1', origin), avatar);
  const legacy = `${origin}/api/v1/avatars/${'b'.repeat(64)}.webp`;
  assert.equal(canonicalAvatarUrl(legacy, '1', origin), legacy);
  for (const value of [null, avatar + '?token=secret', avatar + '#x', avatar + '\n', avatar.replace('/1/', '/2/'),
    avatar.replace('myqcloud.com', 'myqcloud.com.evil.test'), avatar.replace('https://', 'https://name:secret@'),
    `${cos}/avatar-uploads/1/${'a'.repeat(32)}`, legacy.replace(origin, 'https://other.test'), 'data:image/webp;base64,AA']) {
    assert.equal(canonicalAvatarUrl(value, '1', origin), null, String(value));
  }
});

test('runtime global bindings load avatars even when graphics and timer APIs are absent from globalThis', async () => {
  const f = fixture();
  let scheduled = 0, cleared = 0;
  const runtime = vm.createContext({
    RuntimeCanvas: f.CanvasClass, download: async () => imageResponse(),
    decode: async () => ({ width: 256, height: 256, close() {} }),
    schedule(callback) { scheduled++; const id = Symbol(); f.timers.set(id, callback); return id; },
    cancel(id) { cleared++; f.timers.delete(id); }, AbortController,
  });
  vm.runInContext('const Canvas = RuntimeCanvas; const fetch = download; const createImageBitmap = decode; const setTimeout = schedule; const clearTimeout = cancel;', runtime);
  for (const name of ['Canvas', 'fetch', 'createImageBitmap', 'setTimeout', 'clearTimeout']) {
    assert.equal(vm.runInContext(`typeof ${name}`, runtime), 'function');
    assert.equal(vm.runInContext(`typeof globalThis.${name}`, runtime), 'undefined');
  }
  const source = readFileSync(new URL('../network/avatar-sprite.js', import.meta.url), 'utf8');
  const createSprite = vm.runInContext(source.replace(/\bexport (?=function )/g, '') + '\ncreateAvatarSprite;', runtime);
  const sprites = createSprite(f.client);
  try {
    await sprites.load();
    assert.deepEqual(f.calls, []);
    assert.equal(sprites.current()?.width, 64);
    assert.deepEqual([...sprites.current().pixels.slice(0, 4)], [69, 69, 69, 87]);
    assert.equal(scheduled, 1); assert.equal(cleared, 1); assert.equal(f.timers.size, 0);
  } finally { sprites.destroy(); }
});

test('the verified profile supplies the avatar URL and the public download carries no credentials', async () => {
  const f = fixture();
  await f.sprites.load();
  const sprite = f.sprites.current();
  assert.equal(sprite.width, 64); assert.equal(sprite.height, 64);
  assert.deepEqual([...sprite.pixels.slice(0, 4)], [69, 69, 69, 87]);
  assert.deepEqual(f.calls, []);
  assert.equal(f.fetches[0].url, avatar);
  const options = f.fetches[0].options;
  assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error');
  assert.equal(options.referrerPolicy, 'no-referrer'); assert.equal(options.headers, undefined);
  assert.doesNotMatch(JSON.stringify(options), /private-bearer|Authorization|signingKey|bindingId/);
  assert.equal(f.bitmaps[0].closed, 1); assert.equal(f.timers.size, 0);
  assert.equal(f.changes.length, 1);
  f.sprites.clear(); assert.equal(f.sprites.current(), null); assert.equal(sprite.closed, 1);
});

test('a fresh instance restores the exact grayscale and alpha pixels without networking or decoding', async () => {
  const first = fixture();
  const sprite = await first.sprites.load();
  const expected = new Uint8ClampedArray(sprite.pixels);
  first.sprites.destroy();
  assert.equal(first.storage.data.size, 1);
  assert.doesNotMatch(JSON.stringify([...first.storage.data]), /private-bearer|accessToken|signingKey/);

  const next = fixture({ storage: first.storage, fetcher: null, createBitmap: null, setTimer: null, clearTimer: null });
  next.identity(identity('1', 'renewed-bearer'));
  await next.sprites.load();
  const restored = next.sprites.current();
  assert.ok(restored);
  assert.equal(restored.pixels.length, expected.length);
  assert.ok(restored.pixels.every((value, index) => value === expected[index]));
  assert.deepEqual(restored.draws, []);
  assert.deepEqual(next.calls, []);
});

test('clearing the avatar cache removes only the stored portrait', async () => {
  const f = fixture();
  f.storage.setItem('unrelated', 'keep');
  await f.sprites.load();
  assert.equal(f.storage.data.size, 2);
  clearAvatarCache(f.storage);
  assert.deepEqual([...f.storage.data], [['unrelated', 'keep']]);
});

test('only a matching local identity can restore an offline avatar and a cache miss never downloads', async () => {
  const first = fixture();
  await first.sprites.load();
  const stored = [...first.storage.data];
  for (const [local, service, match] of [
    [identity(), origin, true], [null, origin, false], [identity('2'), origin, false],
    [identity(), 'https://other.example.test', false],
    [identity('1', 'token', avatar.replace('a'.repeat(64), 'b'.repeat(64))), origin, false],
    [identity('1', 'token', null), origin, false],
  ]) {
    const storage = memoryStorage();
    for (const [key, value] of stored) storage.setItem(key, value);
    const f = fixture({ storage });
    f.client.origin = service; f.identity(null); f.local(local);
    await f.sprites.load();
    assert.equal(Boolean(f.sprites.current()), match);
    assert.deepEqual(f.fetches, []); assert.deepEqual(f.calls, []);
    f.local(null);
    assert.equal(f.sprites.current(), null);
  }
});

test('even an identical compatibility URL cannot share cached pixels across accounts', async () => {
  const url = `${origin}/api/v1/avatars/${'b'.repeat(64)}.webp`;
  const first = fixture();
  first.identity(identity('1', 'first', url));
  await first.sprites.load();
  assert.ok(first.sprites.current());
  const next = fixture({ storage: first.storage });
  next.identity(null);
  next.local(identity('2', 'second', url));
  await next.sprites.load();
  assert.equal(next.sprites.current(), null);
  assert.deepEqual(next.fetches, []);
  next.identity(identity('2', 'second', url));
  await next.sprites.load();
  assert.ok(next.sprites.current());
  assert.equal(next.fetches.length, 1);
  assert.equal(next.storage.data.size, 1);
});

test('changing or removing the verified avatar invalidates the old sprite and only one image stays cached', async () => {
  const f = fixture();
  await f.sprites.load();
  const updated = avatar.replace('a'.repeat(64), 'b'.repeat(64));
  f.identity(identity('1', 'private-bearer', updated));
  assert.equal(f.sprites.current(), null);
  await f.sprites.load();
  assert.deepEqual(f.fetches.map(entry => entry.url), [avatar, updated]);
  assert.ok(f.sprites.current());
  assert.equal(f.storage.data.size, 1);
  const offline = fixture({ storage: f.storage });
  offline.identity(null); offline.local(identity());
  await offline.sprites.load();
  assert.equal(offline.sprites.current(), null);
  f.identity(identity('1', 'private-bearer', null));
  f.local(identity('1', 'private-bearer', updated));
  await f.sprites.load();
  assert.equal(f.sprites.current(), null);
  assert.equal(f.fetches.length, 2);
});

test('broken cache data is replaced by a verified download and storage errors do not block play', async () => {
  const f = fixture();
  await f.sprites.load();
  const [key] = f.storage.data.keys();
  const saved = JSON.parse(f.storage.getItem(key));
  for (const malformed of ['{', '{}', 'null',
    JSON.stringify({ ...saved, pixels: saved.pixels.slice(4) }),
    JSON.stringify({ ...saved, pixels: '????' + saved.pixels.slice(4) })]) {
    f.storage.setItem(key, malformed);
    const next = fixture({ storage: f.storage });
    await next.sprites.load();
    assert.equal(next.fetches.length, 1);
    assert.ok(next.sprites.current());
    assert.notEqual(f.storage.getItem(key), malformed);
  }
  const fail = () => { throw new Error('Storage disabled'); };
  const blocked = fixture({ storage: { getItem: fail, setItem: fail, removeItem: fail } });
  await blocked.sprites.load();
  assert.ok(blocked.sprites.current());
});

test('verified legacy bindings work, but unbound or malformed profiles cannot download', async () => {
  const valid = fixture();
  valid.identity({ ...identity(), deviceBound: false, rokidBound: true });
  await valid.sprites.load();
  assert.ok(valid.sprites.current()); assert.equal(valid.fetches.length, 1);
  for (const session of [{ ...identity(), deviceBound: false }, identity('1', 'token', null),
    identity('1', 'token', avatar.replace('/1/', '/2/')), identity('1', 'token', 'https://evil.test/a.webp')]) {
    const f = fixture(); f.identity(session); await f.sprites.load();
    assert.equal(f.sprites.current(), null);
    assert.deepEqual(f.fetches, []); assert.deepEqual(f.calls, []);
  }
});

test('missing avatars, unsupported runtimes, invalid images and network errors all quietly keep the duck', async t => {
  const cases = [
    ['failed image fetch', { fetcher: async () => { throw new Error('offline'); } }],
    ['HTTP error', { fetcher: async () => imageResponse({ ok: false }) }],
    ['unbounded image', { fetcher: async () => imageResponse({ length: null }) }],
    ['too large', { fetcher: async () => imageResponse({ size: 2097153 }) }],
    ['wrong MIME', { fetcher: async () => imageResponse({ type: 'text/html' }) }],
    ['redirected image', { fetcher: async () => imageResponse({ url: 'https://other.test/a.webp' }) }],
    ['oversized dimensions', { createBitmap: async () => ({ width: 4096, height: 4096, close() {} }) }],
    ['missing bitmap API', { createBitmap: null }],
    ['missing Canvas API', { CanvasClass: null }],
    ['missing timer API', { setTimer: null }],
    ['missing timer cleanup API', { clearTimer: null }],
  ];
  for (const [name, options] of cases) await t.test(name, async () => {
    const f = fixture(options); await f.sprites.load();
    assert.equal(f.sprites.current(), null); assert.equal(f.changes.length, 0); assert.equal(f.timers.size, 0);
  });
});

test('timeout resolves even when a fetch ignores abort and late bitmaps are closed without being adopted', async () => {
  const fetching = deferred(), f = fixture({ fetcher: () => fetching.promise });
  const loading = f.sprites.load(); await setImmediate();
  f.expire(); await loading;
  assert.equal(f.sprites.current(), null); assert.equal(f.fetches[0].options.signal.aborted, true);
  fetching.resolve(imageResponse()); await setImmediate();
  assert.equal(f.canvases.length, 0); assert.equal(f.changes.length, 0);

  const decoding = deferred(), second = fixture({ createBitmap: () => decoding.promise });
  const pending = second.sprites.load(); await setImmediate();
  second.expire(); await pending;
  const bitmap = { width: 256, height: 256, closed: 0, close() { this.closed++; } };
  decoding.resolve(bitmap); await setImmediate();
  assert.equal(bitmap.closed, 1); assert.equal(second.sprites.current(), null); assert.equal(second.changes.length, 0);
});

test('late images cannot cross users, bearer revisions, changed avatars or cleared/destroyed rounds', async () => {
  for (const next of [identity('2'), identity('1', 'replacement-bearer'), null,
    identity('1', 'private-bearer', avatar.replace('a'.repeat(64), 'b'.repeat(64)))]) {
    const reply = deferred(), f = fixture({ fetcher: () => reply.promise });
    const loading = f.sprites.load(); await setImmediate(); f.identity(next); reply.resolve(imageResponse()); await loading;
    assert.equal(f.sprites.current(), null); assert.equal(f.bitmaps.length, 0); assert.equal(f.storage.data.size, 0);
  }
  for (const action of ['clear', 'destroy']) {
    const reply = deferred(), f = fixture({ fetcher: () => reply.promise });
    const loading = f.sprites.load(); await setImmediate(); f.sprites[action](); await loading;
    reply.resolve(imageResponse()); await setImmediate();
    assert.equal(f.sprites.current(), null); assert.equal(f.changes.length, 0); assert.equal(f.storage.data.size, 0);
    if (action === 'destroy') { await f.sprites.load(); assert.equal(f.fetches.length, 1); }
  }
  const f = fixture(); await f.sprites.load(); const previous = f.sprites.current();
  f.identity(identity('2')); assert.equal(f.sprites.current(), null); assert.equal(previous.closed, 1);
  const decoding = deferred(), changed = fixture({ createBitmap: () => decoding.promise });
  const pending = changed.sprites.load(); await setImmediate(); changed.identity(identity('2'));
  const bitmap = { width: 256, height: 256, closed: 0, close() { this.closed++; } };
  decoding.resolve(bitmap); await pending;
  assert.equal(bitmap.closed, 1); assert.equal(changed.sprites.current(), null);
});

test('a newer round can adopt its avatar while the old decoder completes without replacing it', async () => {
  const old = deferred(); let calls = 0;
  const f = fixture({ createBitmap: () => ++calls === 1 ? old.promise : Promise.resolve({ width: 256, height: 256, close() {} }) });
  const former = f.sprites.load(); await setImmediate();
  await f.sprites.load(); const latest = f.sprites.current();
  assert.ok(latest);
  const bitmap = { width: 256, height: 256, closed: 0, close() { this.closed++; } };
  old.resolve(bitmap); await former; await setImmediate();
  assert.equal(bitmap.closed, 1); assert.equal(f.sprites.current(), latest); assert.equal(f.canvases.length, 1);
});

function renderPlayer(state, avatarImage, fail = false) {
  const images = [], rectangles = [];
  const context = new Proxy({}, { get: (target, key) => target[key] ?? (key === 'drawImage'
    ? (...args) => { if (fail) throw new Error('closed image'); images.push(args); }
    : key === 'fillRect' ? (...args) => rectangles.push(args) : () => {}) });
  drawRound(context, endlessDescent, 4, state, { avatar: avatarImage });
  return { images, rectangles };
}

test('only the moving player uses the avatar and the floor stays in its original position', () => {
  const state = endlessDescent.create(() => 0.5, { duration: 1000 });
  const original = structuredClone(state), avatarImage = { width: 64, height: 64 };
  const { images, rectangles } = renderPlayer(state, avatarImage);
  const feet = state.y - state.scroll;
  assert.equal(images.filter(([image]) => image === avatarImage).length, 1);
  const leftPanel = shapes => shapes.filter(([x]) => x < 82);
  assert.deepEqual(leftPanel(rectangles), leftPanel(renderPlayer(state, null).rectangles));
  assert.ok(rectangles.some(([x, y, w, h]) => x === 34 && y === 25 && w === 4 && h === 4));
  assert.ok(images.some(([image, x, y, w, h]) =>
    image === avatarImage && w === 20 && h === w && x + w / 2 === state.x && y + h === feet - 2));
  assert.ok(rectangles.some(([x, y, w, h]) => x === state.x - 4 && w === 8 && y + h === feet));
  assert.deepEqual(state, original);
});

test('the moving avatar stays inside the shaft near walls and clears the ceiling spikes', () => {
  const state = endlessDescent.create(() => 0.5, { duration: 1000 });
  for (const x of [87, 327]) {
    for (const feet of [24, 64]) {
      Object.assign(state, { x, y: 100 + feet, scroll: 100 });
      const { images } = renderPlayer(state, { width: 64, height: 64 });
      const player = images.find(([, left]) => left >= 82);
      assert.ok(player);
      const [, left, top, width, height] = player;
      assert.ok(width > 0 && width === height && left + width <= 332);
      assert.ok(top >= 13 && top + height <= feet);
    }
  }
});

test('a failed avatar draw restores the original duck without changing physics', () => {
  const state = endlessDescent.create(() => 0.5, { duration: 1000 });
  const original = structuredClone(state);
  assert.deepEqual(renderPlayer(state, { width: 64, height: 64 }, true).rectangles,
    renderPlayer(state, null).rectangles);
  assert.deepEqual(state, original);
});
