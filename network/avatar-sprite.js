const COS_ORIGIN = 'https://maya-avatars-1251022382.cos.ap-nanjing.myqcloud.com';
const MAX_BYTES = 2 * 1024 * 1024;
const SPRITE_SIZE = 64;

export function canonicalAvatarUrl(value, userId, origin) {
  if (typeof value !== 'string' || value !== value.trim() || typeof userId !== 'string' || !/^[1-9][0-9]{0,19}$/.test(userId)) return null;
  const cos = new RegExp('^' + COS_ORIGIN.replaceAll('.', '\\.') + '/avatars/' + userId + '/[a-f0-9]{64}\\.webp$');
  if (cos.test(value)) return value;
  try {
    const service = new URL(origin);
    if (service.protocol === 'https:' && service.origin === origin && !service.username && !service.password
      && new RegExp('^' + origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/api/v1/avatars/[a-f0-9]{64}\\.webp$').test(value)) return value;
  } catch { /* A missing service origin never permits another host. */ }
  return null;
}

// This is the exact user-and-bearer identity represented by client.sessionStamp.
const owner = session => session?.user?.id && session.accessToken ? `${session.user.id}:${session.accessToken}` : '';
const usable = session => Boolean((session?.deviceBound === true || session?.rokidBound === true)
  && session.user?.phoneVerified === true && owner(session));
const released = new WeakSet();
function release(source) {
  if (!source || typeof source.close !== 'function' || released.has(source)) return;
  released.add(source);
  try { source.close(); } catch {}
}

function abortable(promise, signal) {
  if (signal.aborted) return Promise.reject(new Error('Avatar request cancelled'));
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(new Error('Avatar request cancelled')); };
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(promise).then(value => {
      signal.removeEventListener('abort', abort); resolve(value);
    }, error => {
      signal.removeEventListener('abort', abort); reject(error);
    });
  });
}

const CACHE_KEY = 'maya-avatar-v1';
export function clearAvatarCache(storage) {
  try { storage?.removeItem(CACHE_KEY); } catch {}
}

// AIUI stores strings. Each pixel needs just one gray byte and one alpha byte.
function saveAvatar(storage, origin, userId, url, data) {
  if (!storage) return;
  try {
    let pixels = '';
    for (let i = 0; i < data.length; i += 4) {
      pixels += (data[i] * 256 + data[i + 3]).toString(16).padStart(4, '0');
    }
    storage.setItem(CACHE_KEY, JSON.stringify({ origin, userId, url, pixels }));
    console.log('[signal] avatar cached');
  } catch { /* Storage limits should not prevent play. */ }
}

function restoreAvatar(storage, origin, userId, url, CanvasClass) {
  let canvas;
  try {
    const saved = JSON.parse(storage?.getItem(CACHE_KEY) || 'null');
    if (!saved || saved.origin !== origin || saved.userId !== userId || saved.url !== url) return null;
    const { pixels } = saved;
    if (typeof pixels !== 'string' || pixels.length !== SPRITE_SIZE * SPRITE_SIZE * 4 || /[^0-9a-f]/.test(pixels)) return null;
    canvas = new CanvasClass(SPRITE_SIZE, SPRITE_SIZE);
    const drawing = canvas.getContext('2d');
    const image = drawing.getImageData(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    if (image.data.length !== pixels.length) throw new Error('Invalid avatar dimensions');
    for (let i = 0; i < pixels.length; i += 4) {
      const pair = parseInt(pixels.slice(i, i + 4), 16);
      image.data[i] = image.data[i + 1] = image.data[i + 2] = pair >> 8;
      image.data[i + 3] = pair & 255;
    }
    drawing.putImageData(image, 0, 0);
    console.log('[signal] avatar cache hit');
    return canvas;
  } catch { release(canvas); return null; }
}

export function createAvatarSprite(client, {
  storage = typeof localStorage === 'undefined' ? undefined : localStorage,
  // AIUI exposes some APIs as global bindings without globalThis properties.
  onChange = () => {}, fetcher = typeof fetch === 'function' ? fetch : undefined,
  createBitmap = typeof createImageBitmap === 'function' ? createImageBitmap : undefined,
  CanvasClass = typeof Canvas === 'function' ? Canvas : undefined,
  timeoutMs = 6000, setTimer = typeof setTimeout === 'function' ? setTimeout : undefined,
  clearTimer = typeof clearTimeout === 'function' ? clearTimeout : undefined,
} = {}) {
  let generation = 0, task = null, sprite = null, spriteOwner = '', destroyed = false;
  const notify = () => { try { onChange(); } catch {} };
  function sameOwner(stamp, allowLocal = false) {
    try {
      const session = client.session() || (allowLocal && client.localAvatarSession?.());
      return usable(session) && owner(session) === stamp.owner && session.user.avatarUrl === stamp.url;
    } catch { return false; }
  }
  function active(ctx) { return !destroyed && task === ctx && ctx.generation === generation && !ctx.controller.signal.aborted && sameOwner(ctx); }
  function clear() {
    generation++;
    task?.controller.abort();
    task = null;
    const previous = sprite;
    sprite = null; spriteOwner = '';
    release(previous);
    if (previous) notify();
  }
  function current() {
    if (sprite && (!sameOwner(spriteOwner, true) || destroyed)) clear();
    return sprite;
  }
  async function load() {
    clear();
    if (destroyed || typeof CanvasClass !== 'function') return null;
    let verified, session;
    try {
      verified = client.session();
      session = verified || client.localAvatarSession?.();
    } catch { return null; }
    if (!usable(session)) return null;
    const userId = session.user.id;
    const url = canonicalAvatarUrl(session.user.avatarUrl, userId, client.origin);
    if (!url) return null;
    const stamp = { owner: owner(session), url };
    const cached = restoreAvatar(storage, client.origin, userId, url, CanvasClass);
    if (cached) {
      sprite = cached; spriteOwner = stamp;
      notify();
      return sprite;
    }
    if (!verified || typeof fetcher !== 'function' || typeof createBitmap !== 'function'
      || typeof setTimer !== 'function' || typeof clearTimer !== 'function') return null;
    const ctx = { generation, ...stamp, controller: new AbortController() };
    task = ctx;
    const timer = setTimer(() => ctx.controller.abort(), Math.max(1, timeoutMs));
    let bitmap = null;
    try {
      // Public avatar images receive no API headers or browser credentials.
      const response = await abortable(fetcher(url, { method: 'GET', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: ctx.controller.signal }), ctx.controller.signal);
      if (!active(ctx) || !response?.ok || (response.url && response.url !== url)) return null;
      const type = response.headers?.get('content-type')?.split(';')[0].trim().toLowerCase();
      const length = response.headers?.get('content-length');
      if (type !== 'image/webp' || length == null || !/^[0-9]+$/.test(length) || Number(length) < 1 || Number(length) > MAX_BYTES) return null;
      const blob = await abortable(response.blob(), ctx.controller.signal);
      if (!active(ctx) || !Number.isSafeInteger(blob?.size) || blob.size < 1 || blob.size > MAX_BYTES || blob.type !== 'image/webp') return null;
      const decoding = Promise.resolve(createBitmap(blob));
      // Decoding itself is not abortable. Close a bitmap that finishes after a
      // timeout, account change or a newer load has replaced this request.
      decoding.then(value => { if (!active(ctx)) release(value); }, () => {});
      bitmap = await abortable(decoding, ctx.controller.signal);
      if (!active(ctx) || !Number.isSafeInteger(bitmap?.width) || !Number.isSafeInteger(bitmap?.height)
        || bitmap.width < 1 || bitmap.height < 1 || bitmap.width > 4096 || bitmap.height > 4096
        || bitmap.width * bitmap.height > 4194304) return null;
      const canvas = new CanvasClass(SPRITE_SIZE, SPRITE_SIZE);
      const drawing = canvas.getContext('2d');
      if (!drawing || typeof drawing.getImageData !== 'function' || typeof drawing.putImageData !== 'function') return null;
      drawing.drawImage(bitmap, 0, 0, SPRITE_SIZE, SPRITE_SIZE);
      const pixels = drawing.getImageData(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      if (!pixels?.data || pixels.data.length !== SPRITE_SIZE * SPRITE_SIZE * 4) return null;
      for (let index = 0; index < pixels.data.length; index += 4) {
        const gray = Math.round(pixels.data[index] * 0.299 + pixels.data[index + 1] * 0.587 + pixels.data[index + 2] * 0.114);
        pixels.data[index] = gray; pixels.data[index + 1] = gray; pixels.data[index + 2] = gray;
      }
      drawing.putImageData(pixels, 0, 0);
      if (!active(ctx)) return null;
      sprite = canvas; spriteOwner = stamp;
      saveAvatar(storage, client.origin, userId, url, pixels.data);
      notify();
      return sprite;
    } catch { return null; }
    finally {
      release(bitmap);
      ctx.controller.abort();
      clearTimer(timer);
      if (task === ctx) task = null;
    }
  }
  return { load, current, clear, destroy() { destroyed = true; clear(); } };
}
