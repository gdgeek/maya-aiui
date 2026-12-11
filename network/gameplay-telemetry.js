import { API_BASE, GAME_BUILD, GAME_ID, PUBLIC_ORIGIN } from './config.js';
import { serviceOrigin } from './client.js';
import { gzipSync } from './telemetry-gzip.js';

const CHOICE_KEY = 'maya-gameplay-telemetry-choice-v1';
const QUEUE_KEY = 'maya-gameplay-telemetry-queue-v1';
const MAX_EVENTS = 40;
const MAX_BATCHES = 16;
const MAX_BATCH_AGE = 7 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT = 6500;
const MIN_RETRY_DELAY = 30_000;
const MAX_RETRY_DELAY = 300_000;
const HEX_ID = /^[0-9a-f]{32}$/;

function randomId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createGameplayTelemetry({ origin = PUBLIC_ORIGIN, build = GAME_BUILD,
  storage = globalThis.localStorage, fetcher = globalThis.fetch, clock = Date.now, makeId = randomId } = {}) {
  let endpoint;
  try { endpoint = serviceOrigin(origin) + `${API_BASE}/games/${GAME_ID}/telemetry/batches`; }
  catch { /* A build without a service can still play locally. */ }
  let choice = null;
  let queue = null;
  let play = null;
  let draft = null;
  let upload = null;
  let retryAt = 0;
  let retryDelay = MIN_RETRY_DELAY;
  let gzipAccepted = true;

  function storedChoice() {
    try {
      const saved = storage.getItem(CHOICE_KEY);
      return HEX_ID.test(saved) ? saved : null;
    } catch { return null; }
  }

  function enabled() {
    return storedChoice() !== null;
  }

  function stopUpload() {
    const running = upload;
    upload = null;
    running?.controller.abort();
  }

  function clearMemory() {
    stopUpload();
    queue = null;
    play = null;
    draft = null;
    retryAt = 0;
    retryDelay = MIN_RETRY_DELAY;
  }

  function setEnabled(value) {
    try {
      if (value === true) {
        if (!enabled()) storage.setItem(CHOICE_KEY, makeId());
      } else storage.removeItem(CHOICE_KEY);
    }
    catch {
      if (value === true) return enabled();
      try { storage.setItem(CHOICE_KEY, 'off'); } catch {}
    }
    if (value !== true) {
      clearMemory();
      try { storage.removeItem(QUEUE_KEY); } catch {}
    }
    return consented();
  }

  function consented() {
    const saved = storedChoice();
    if (saved !== choice) {
      // Pages can have separate module instances. A fresh local choice invalidates
      // drafts created before a disable and re-enable, even while the game is hidden.
      clearMemory();
      choice = saved;
    }
    return choice !== null;
  }

  function restore() {
    if (queue) return;
    queue = [];
    try {
      const saved = JSON.parse(storage.getItem(QUEUE_KEY));
      if (saved?.endpoint !== endpoint || saved.choice !== choice || !Array.isArray(saved.entries)) return;
      queue = saved.entries.filter(entry => {
        const batch = entry?.batch;
        return Number.isFinite(entry?.at) && batch?.v === 1 && HEX_ID.test(batch.id) && HEX_ID.test(batch.play)
          && [0, 1, 2].includes(batch.mode) && typeof batch.build === 'string'
          && Array.isArray(batch.events) && batch.events.length > 0 && batch.events.length <= MAX_EVENTS;
      });
    } catch {}
  }

  function persist() {
    const cutoff = clock() - MAX_BATCH_AGE;
    if (draft?.at < cutoff) draft = null;
    queue = queue.filter(entry => entry.at >= cutoff).slice(-(MAX_BATCHES - Number(Boolean(draft))));
    const entries = draft ? [...queue, draft] : queue;
    try {
      if (entries.length) storage.setItem(QUEUE_KEY, JSON.stringify({ endpoint, choice, entries }));
      else storage.removeItem(QUEUE_KEY);
    } catch { /* Upload may still succeed without local storage. */ }
  }

  function checkpoint() {
    if (!endpoint || !consented()) return;
    restore();
    persist();
  }

  function seal() {
    if (!draft) return;
    queue.push(draft);
    draft = null;
  }

  function event(tuple) {
    if (!consented() || !play) return;
    try {
      draft ??= { at: clock(), batch: { v: 1, id: makeId(), play: play.id, mode: play.mode, build, events: [] } };
      draft.batch.events.push(tuple);
      if (draft.batch.events.length === MAX_EVENTS) {
        seal();
        persist();
      }
    } catch { /* Analytics is optional even when the runtime lacks secure randomness. */ }
  }

  function finish(reason) {
    if (!play) return;
    event([5, reason]);
    play = null;
    checkpoint();
  }

  function start(mode) {
    if (!endpoint || ![0, 1, 2].includes(mode) || !consented()) return;
    if (play) finish(1);
    restore();
    seal();
    try { play = { id: makeId(), mode }; } catch { return; }
    event([0]);
    checkpoint();
  }

  async function send(batch, signal) {
    const json = JSON.stringify(batch);
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    const options = { method: 'POST', credentials: 'omit', redirect: 'error', signal };
    let response;
    if (gzipAccepted) {
      // The bundled encoder also works in AIUI builds without CompressionStream.
      let compressed;
      try { compressed = gzipSync(new TextEncoder().encode(json), { level: 3, mtime: 0 }); }
      catch { gzipAccepted = false; }
      if (compressed && compressed.byteLength < json.length) {
        try {
          response = await fetcher(endpoint, { ...options, headers: { ...headers, 'Content-Encoding': 'gzip' },
            body: compressed });
          if ([400, 415].includes(response.status)) response = null;
        } catch (error) {
          if (signal.aborted || !(error instanceof TypeError)) throw error;
        }
        if (!response) {
          if (signal.aborted) return false;
          response = await fetcher(endpoint, { ...options, headers, body: json });
          if (response.ok) gzipAccepted = false;
        }
      }
    }
    response ??= await fetcher(endpoint, { ...options, headers, body: json });
    if (response.ok) return (await response.json())?.ok === true;
    // An individually invalid or conflicting batch cannot block later plays.
    return [400, 409, 413, 415, 422].includes(response.status);
  }

  async function drain(task) {
    while (consented() && upload === task && queue.length) {
      const entry = queue[0];
      const timer = setTimeout(() => task.controller.abort(), REQUEST_TIMEOUT);
      let acknowledged = false;
      try { acknowledged = await send(entry.batch, task.controller.signal); }
      catch { /* Keep the batch and retry at the next safe opportunity. */ }
      finally { clearTimeout(timer); }
      if (!consented() || upload !== task) return;
      if (!acknowledged || task.controller.signal.aborted) {
        retryAt = clock() + retryDelay;
        retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY);
        return;
      }
      retryAt = 0;
      retryDelay = MIN_RETRY_DELAY;
      queue = queue.filter(item => item !== entry);
      persist();
    }
  }

  function flush() {
    if (!endpoint || !consented()) return;
    restore();
    seal();
    persist();
    if (upload || !queue.length || typeof fetcher !== 'function' || clock() < retryAt) return upload?.done;
    const task = { controller: new AbortController() };
    upload = task;
    task.done = Promise.resolve().then(() => drain(task)).finally(() => {
      if (upload === task) upload = null;
    });
    return task.done;
  }

  function suspend() {
    checkpoint();
    stopUpload();
  }

  return { enabled, setEnabled, start, event, finish, checkpoint, flush, suspend };
}

export const gameplayTelemetry = createGameplayTelemetry();
