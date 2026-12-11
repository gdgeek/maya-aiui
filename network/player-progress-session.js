import { GAME_ID } from './config.js';
import { createProgressOwnership } from './local-progress-owner.js';
import { campaignStageCount, campaignProgressLimit } from '../pages/index/catalog.js';

const route = `/games/${GAME_ID}/campaign-record`;
const whole = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const payload = value => value && typeof value === 'object' && !Array.isArray(value)
  && whole(value.maxStageReached, 1, campaignStageCount) && whole(value.maxCleared, 0, campaignProgressLimit)
  && value.maxStageReached === value.maxCleared + 1
  ? { maxStageReached: value.maxStageReached, maxCleared: value.maxCleared } : null;
const record = value => payload(value) && typeof value.updatedAt === 'string' && value.updatedAt.length <= 40
  && Number.isFinite(Date.parse(value.updatedAt)) ? { ...payload(value), updatedAt: value.updatedAt } : null;
const highest = (left, right) => !left ? right : !right || left.maxCleared >= right.maxCleared ? left : right;
const copy = value => value && { ...value };

// Historical maxima only: no seed, lives, score, checkpoint, run or leaderboard.
export function createPlayerProgressSession(client, { storage = globalThis.localStorage, onChange = () => {}, clock = Date.now } = {}) {
  const ownership = createProgressOwnership(client, storage), memory = new Map();
  let context = null, detached = false;
  const keyFor = target => target.userId ? `maya-campaign-record-v1:${target.origin}:${target.userId}` : `maya-campaign-record-local-v1:${target.origin}`;
  function read(key) {
    let result = { key, record: null, pending: null };
    try {
      const raw = storage?.getItem(key);
      if (typeof raw === 'string' && raw.length < 2048) {
        const saved = JSON.parse(raw);
        if (saved?.version === 1) result = { key, record: record(saved.record), pending: payload(saved.pending) };
      }
    } catch {}
    const old = memory.get(key);
    if (old) result = { key, record: highest(result.record, old.record), pending: highest(result.pending, old.pending) };
    return result;
  }
  function owned(target) {
    const data = { ...read(keyFor(target)), ...target };
    if (target.userId && ownership.observe().anonymousOwner === target.userId) {
      const anonymous = read(keyFor({ origin: target.origin, userId: null }));
      if (anonymous.record && (!data.record || anonymous.record.maxCleared > data.record.maxCleared)) {
        data.pending = highest(data.pending, payload(anonymous.record));
      }
      data.record = highest(data.record, anonymous.record);
    }
    return data;
  }
  function persist(data, accepted = null) {
    if (detached) return;
    const latest = read(data.key);
    data.record = highest(data.record, latest.record);
    data.pending = highest(data.pending, latest.pending);
    if (accepted && data.pending && data.pending.maxCleared <= accepted.maxCleared) data.pending = null;
    memory.set(data.key, data);
    try { storage?.setItem(data.key, JSON.stringify({ version: 1, record: data.record, ...(data.userId ? { pending: data.pending } : {}) })); } catch {}
  }
  function close() { context?.controller.abort(); context = null; }
  function current(ctx) {
    const account = ownership.current();
    return context === ctx && !ctx.controller.signal.aborted && account?.origin === ctx.origin && account.stamp === ctx.owner;
  }
  function select() {
    const account = ownership.observe().account;
    if (!account) { close(); return null; }
    if (context?.owner === account.stamp && context.origin === account.origin && !context.controller.signal.aborted) return context;
    close();
    context = { ...owned(account), owner: account.stamp, token: account.token,
      controller: new AbortController(), running: null, reading: null };
    persist(context);
    return context;
  }
  function localRecord(scope) {
    const target = ownership.target(scope);
    return target ? copy(owned(target).record) : null;
  }
  function notify() { if (!detached) { try { onChange(localRecord()); } catch {} } }
  function flush(ctx) {
    if (!ctx || !current(ctx)) return Promise.resolve(null);
    if (ctx.running) return ctx.running;
    const run = async () => {
      while (ctx.pending) {
        if (!current(ctx)) return null;
        const sent = payload(ctx.pending);
        try {
          const raw = await client.request(route, { method: 'PUT', body: sent, token: ctx.token, signal: ctx.controller.signal });
          if (!current(ctx)) return null;
          const accepted = record(raw);
          if (!accepted || accepted.maxCleared < sent.maxCleared) throw new Error('战役历史响应无效');
          ctx.record = highest(ctx.record, accepted);
          if (ctx.pending?.maxCleared <= accepted.maxCleared) ctx.pending = null;
          persist(ctx, accepted); notify();
        } catch { if (current(ctx)) persist(ctx); return null; }
      }
      return copy(ctx.record);
    };
    ctx.running = run().finally(() => { ctx.running = null; if (detached) ctx.controller.abort(); });
    return ctx.running;
  }
  return {
    captureOwner: ownership.captureOwner,
    localRecord,
    record(value, scope) {
      const target = ownership.target(scope), incoming = payload(value);
      if (detached || !target || !incoming || Object.keys(value).length !== 2) return Promise.resolve(localRecord(scope));
      let data = owned(target);
      const date = new Date(clock());
      data.record = highest(data.record, { ...incoming, updatedAt: (Number.isFinite(date.getTime()) ? date : new Date(0)).toISOString() });
      if (target.userId) data.pending = highest(data.pending, incoming);
      if (context?.userId === target.userId && context.origin === target.origin) {
        context.record = data.record; context.pending = data.pending; data = context;
      }
      persist(data); notify();
      const account = ownership.current();
      if (target.userId && account?.userId === target.userId && account.origin === target.origin) flush(select()).catch(() => {});
      return Promise.resolve(copy(data.record));
    },
    sync() { return flush(select()); },
    refresh() {
      const ctx = select();
      if (!ctx) return Promise.resolve(null);
      if (ctx.reading) return ctx.reading;
      const readRemote = async () => {
        try {
          const raw = await client.request(route, { token: ctx.token, signal: ctx.controller.signal });
          if (!current(ctx)) return null;
          const accepted = raw?.record === null ? null : record(raw?.record);
          if (raw?.record !== null && !accepted) throw new Error('战役历史响应无效');
          ctx.record = highest(ctx.record, accepted);
          if (accepted && ctx.pending?.maxCleared <= accepted.maxCleared) ctx.pending = null;
          persist(ctx, accepted); notify();
        } catch {}
        if (current(ctx)) await flush(ctx);
        return copy(ctx.record);
      };
      ctx.reading = readRemote().finally(() => { ctx.reading = null; });
      return ctx.reading;
    },
    close,
    detach() { detached = true; ownership.detach(); if (!context?.running) context?.controller.abort(); },
  };
}
