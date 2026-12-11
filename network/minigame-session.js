import { GAME_ID } from './config.js';
import { sessionStamp } from './client.js';
import { minigameRegistry, minigameById } from '../pages/index/minigames.js';
import { createProgressOwnership } from './local-progress-owner.js';

const route = `/games/${GAME_ID}/minigames`;
const scoreValid = score => Number.isSafeInteger(score) && score >= 0 && score <= 1000000;
const timestamp = value => typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value));
function item(raw) {
  if (!raw || !minigameById(raw.id) || typeof raw.unlocked !== 'boolean'
    || (raw.unlocked ? !scoreValid(raw.bestScore) || !timestamp(raw.unlockedAt) : raw.bestScore !== null || raw.unlockedAt !== null)) return null;
  const entry = minigameById(raw.id);
  return { id: entry.id, title: entry.title, scoreUnit: entry.scoreUnit,
    unlocked: raw.unlocked, bestScore: raw.bestScore, unlockedAt: raw.unlockedAt };
}
const empty = entry => ({ id: entry.id, title: entry.title, scoreUnit: entry.scoreUnit,
  unlocked: false, bestScore: null, unlockedAt: null });
const fresh = () => ({ items: Object.fromEntries(minigameRegistry.map(entry => [entry.id, empty(entry)])), pending: {} });
const copies = state => minigameRegistry.map(entry => ({ ...state.items[entry.id] }));
function merge(state, incoming) {
  if (!incoming?.unlocked) return;
  const old = state.items[incoming.id];
  state.items[incoming.id] = { ...incoming, bestScore: Math.max(old?.bestScore ?? 0, incoming.bestScore),
    unlockedAt: old?.unlockedAt && Date.parse(old.unlockedAt) < Date.parse(incoming.unlockedAt) ? old.unlockedAt : incoming.unlockedAt };
}
function combine(target, incoming) {
  for (const entry of minigameRegistry) {
    merge(target, incoming.items[entry.id]);
    if (scoreValid(incoming.pending?.[entry.id])) target.pending[entry.id] = Math.max(target.pending[entry.id] ?? 0, incoming.pending[entry.id]);
  }
  return target;
}

// Unlocks and maxima are monotonic. Anonymous data belongs to the first proven
// binding once; future offline records keep their captured account scope.
export function createMinigameSession(client, { storage = globalThis.localStorage, onChange = () => {}, clock = Date.now } = {}) {
  let context = null, detached = false;
  const ownership = createProgressOwnership(client, storage), memory = new Map();
  const localKeys = ['id', 'unlocked', 'bestScore', 'unlockedAt'];
  function read(key, anonymous = false) {
    const result = fresh();
    try {
      const raw = storage?.getItem(key);
      if (typeof raw === 'string' && raw.length < 16384) {
        const saved = JSON.parse(raw);
        if (saved?.version === 1 && saved.items && typeof saved.items === 'object' && !Array.isArray(saved.items)) {
          if (anonymous) {
            const received = Object.entries(saved.items);
            const accepted = received.map(([id, value]) => value && typeof value === 'object' && !Array.isArray(value)
              && Object.keys(value).length === localKeys.length && localKeys.every(key => Object.hasOwn(value, key))
              && value.id === id ? item(value) : null);
            if (Object.keys(saved).length === 2 && received.length <= minigameRegistry.length && accepted.every(Boolean)) {
              for (const value of accepted) merge(result, value);
            }
          } else for (const entry of minigameRegistry) {
            merge(result, item(saved.items[entry.id]));
            if (scoreValid(saved.pending?.[entry.id])) result.pending[entry.id] = saved.pending[entry.id];
          }
        }
      }
    } catch {}
    if (memory.has(key)) combine(result, memory.get(key));
    return { key, ...result };
  }
  const accountKey = (origin, userId) => `maya-minigames-v1:${origin}:${userId}`;
  const anonymousKey = origin => `maya-minigames-local-v1:${origin}`;
  function owned(target) {
    const data = read(target.userId ? accountKey(target.origin, target.userId) : anonymousKey(target.origin), !target.userId);
    if (target.userId && ownership.observe().anonymousOwner === target.userId) {
      const anonymous = read(anonymousKey(target.origin), true);
      for (const incoming of copies(anonymous)) if (incoming.unlocked) {
        const old = data.items[incoming.id];
        if (!old.unlocked || incoming.bestScore > old.bestScore) data.pending[incoming.id] = Math.max(data.pending[incoming.id] ?? 0, incoming.bestScore);
        merge(data, incoming);
      }
    }
    return { ...data, ...target };
  }
  function persist(data, accepted = null) {
    if (detached) return;
    const latest = read(data.key, !data.userId);
    combine(latest, data);
    if (accepted && latest.pending[accepted.id] <= accepted.bestScore) delete latest.pending[accepted.id];
    data.items = latest.items; data.pending = latest.pending;
    memory.set(data.key, data);
    const items = data.userId ? data.items : Object.fromEntries(copies(data).map(value =>
      [value.id, Object.fromEntries(localKeys.map(key => [key, value[key]]))]));
    try {
      const raw = JSON.stringify(data.userId ? { version: 1, items, pending: data.pending } : { version: 1, items });
      if (raw.length < 16384) storage?.setItem(data.key, raw);
    } catch {}
  }
  function current(ctx) {
    const account = ownership.current();
    return context === ctx && !ctx.controller.signal.aborted && account?.origin === ctx.origin && account.stamp === ctx.owner;
  }
  function close() { context?.controller.abort(); context = null; }
  function select() {
    const observed = ownership.observe(), account = observed.account;
    if (!account) { close(); return null; }
    if (context?.owner === account.stamp && context.origin === account.origin && !context.controller.signal.aborted) return context;
    close();
    context = { ...owned(account), owner: account.stamp, token: account.token,
      controller: new AbortController(), reading: null, running: null };
    persist(context);
    return context;
  }
  function entries() { const ctx = select(); return copies(ctx || fresh()); }
  function localEntries(scope) {
    const target = ownership.target(scope);
    return copies(target ? owned(target) : fresh());
  }
  function notify(ctx) { if (current(ctx) && !detached) { try { onChange(entries()); } catch {} } }
  function notifyLocal() { if (!detached) { try { onChange(localEntries()); } catch {} } }
  function flush(ctx) {
    if (!ctx || !current(ctx)) return Promise.resolve(null);
    if (ctx.running) return ctx.running;
    const run = async () => {
      for (const entry of minigameRegistry) while (Object.hasOwn(ctx.pending, entry.id)) {
        if (!current(ctx)) return null;
        const score = ctx.pending[entry.id];
        try {
          const raw = await client.request(`${route}/${encodeURIComponent(entry.id)}/record`,
            { method: 'PUT', body: { score }, token: ctx.token, signal: ctx.controller.signal });
          if (!current(ctx)) return null;
          const accepted = item(raw);
          if (!accepted || accepted.id !== entry.id || !accepted.unlocked || accepted.bestScore < score) throw new Error('小游戏纪录响应无效');
          merge(ctx, accepted);
          if (ctx.pending[entry.id] <= accepted.bestScore) delete ctx.pending[entry.id];
          persist(ctx, accepted); notify(ctx);
        } catch {
          // No login recovery or cross-account mutation replay after 401.
          if (current(ctx)) persist(ctx);
          return null;
        }
      }
      return entries();
    };
    ctx.running = run().finally(() => { ctx.running = null; if (detached) ctx.controller.abort(); });
    return ctx.running;
  }
  function write(id, score, scope, wait = false) {
    const target = ownership.target(scope);
    if (detached || !target || !minigameById(id) || !scoreValid(score)) return Promise.resolve(localEntries(scope));
    let data = owned(target);
    const old = data.items[id], date = new Date(clock());
    merge(data, { ...old, unlocked: true, bestScore: score,
      unlockedAt: old.unlockedAt || (Number.isFinite(date.getTime()) ? date : new Date(0)).toISOString() });
    if (target.userId) data.pending[id] = Math.max(data.pending[id] ?? 0, score);
    if (context?.userId === target.userId && context.origin === target.origin) {
      context.items = data.items; context.pending = data.pending; data = context;
    }
    persist(data); notifyLocal();
    const account = ownership.current();
    if (target.userId && account?.userId === target.userId && account.origin === target.origin) {
      const ctx = select();
      const sending = flush(ctx);
      if (wait) return sending.then(() => copies(data));
      sending.catch(() => {});
    }
    return Promise.resolve(copies(data));
  }
  return {
    captureOwner: ownership.captureOwner,
    localEntries,
    recordLocal: write,
    entries,
    close,
    detach() { detached = true; ownership.detach(); if (!context?.running) context?.controller.abort(); },
    sync() { return flush(select()); },
    refresh() {
      const ctx = select();
      if (!ctx) return Promise.resolve([]);
      if (ctx.reading) return ctx.reading;
      const readRemote = async () => {
        try {
          const raw = await client.request(route, { token: ctx.token, signal: ctx.controller.signal });
          if (!current(ctx)) return entries();
          if (!Array.isArray(raw?.items) || raw.items.length > 100) throw new Error('小游戏列表响应无效');
          const received = raw.items.filter(raw => minigameById(raw?.id)).map(item);
          if (received.some(value => !value) || new Set(received.map(value => value.id)).size !== received.length) throw new Error('小游戏列表响应无效');
          for (const accepted of received) {
            merge(ctx, accepted);
            if (accepted.unlocked && ctx.pending[accepted.id] <= accepted.bestScore) delete ctx.pending[accepted.id];
            persist(ctx, accepted.unlocked ? accepted : null);
          }
          notify(ctx);
        } catch {}
        if (current(ctx)) await flush(ctx);
        return entries();
      };
      ctx.reading = readRemote().finally(() => { ctx.reading = null; });
      return ctx.reading;
    },
    record(id, score) {
      if (!ownership.current()) return Promise.resolve(null);
      return write(id, score, ownership.captureOwner(), true);
    },
  };
}
