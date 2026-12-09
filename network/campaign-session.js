import { GAME_ID } from './config.js';
import { sessionStamp } from './client.js';
import { chapters } from '../pages/index/catalog.js';
import { freshCampaign, restoreCampaignProgress } from '../pages/index/campaign-state.js';
import { freshScore } from '../pages/index/score-run.js';

const route = `/games/${GAME_ID}/campaign`;
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const whole = value => Number.isSafeInteger(value) && value >= 0;
const protocolError = () => Object.assign(new Error('战役存档无效，请稍后重试'), { code: 'INVALID_CAMPAIGN_RESPONSE' });
const mutationId = () => Array.from({ length: 4 }, () =>
  Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0')).join('');

export function campaignBound(session) {
  return Boolean(session?.accessToken && session.user?.id && session.user.phoneVerified === true
    && (session.deviceBound === true || session.rokidBound === true));
}

// Cloud campaign progress is separate from ranked runs. One exact pending
// mutation survives a lost response, while later rounds coalesce behind it.
export function createCampaignSession(client, { storage = globalThis.localStorage, onStatus = () => {},
  makeMutationId = mutationId } = {}) {
  let context = null;
  let generation = 0;
  const normalize = value => restoreCampaignProgress(value, chapters);
  function notify(status) { try { onStatus(status); } catch {} }
  function current(ctx) {
    return context === ctx && ctx.generation === generation
      && sessionStamp(client.session()) === ctx.owner;
  }
  function check(ctx) { if (!current(ctx)) throw new Error('账号已变化，请重新进入战役'); }
  function persist(ctx) {
    try { storage?.setItem(ctx.key, JSON.stringify({ revision: ctx.revision, state: ctx.state,
      pending: ctx.pending, desired: ctx.desired, blocked: ctx.blocked })); } catch {}
  }
  function read(key) { try { return JSON.parse(storage?.getItem(key)); } catch { return null; } }
  function response(raw) {
    const state = raw?.state === null ? null : normalize(raw?.state);
    if ((raw?.state !== null && !state) || !whole(raw?.revision) || (raw.revision === 0 ? state !== null : !state)
      || (raw.revision > 0 && !/^[0-9a-f]{32}$/.test(raw.mutationId || ''))) {
      throw protocolError();
    }
    return { revision: raw.revision, state, mutationId: raw.mutationId };
  }
  function flush(ctx) {
    if (ctx.running) return ctx.running;
    if (ctx.blocked) return Promise.reject(Object.assign(new Error('其他设备已更新进度，请回首页重新进入战役'), { code: 'CAMPAIGN_CONFLICT' }));
    const run = async () => {
      while (ctx.pending || ctx.desired) {
        check(ctx);
        if (!ctx.pending) {
          if (same(ctx.desired, ctx.state)) { ctx.desired = null; persist(ctx); break; }
          ctx.pending = { revision: ctx.revision, mutationId: makeMutationId(), state: ctx.desired };
          ctx.desired = null;
          persist(ctx);
        }
        const pending = ctx.pending;
        notify('saving');
        try {
          const raw = await client.request(route, { method: 'PUT', body: pending,
            token: ctx.token, signal: ctx.controller.signal });
          check(ctx);
          const saved = response(raw);
          if (saved.revision !== pending.revision + 1 || saved.mutationId !== pending.mutationId
            || !same(saved.state, pending.state)) throw protocolError();
          ctx.revision = saved.revision;
          ctx.state = saved.state;
          ctx.pending = null;
          persist(ctx);
        } catch (error) {
          if (current(ctx)) {
            ctx.blocked = error.code === 'CAMPAIGN_CONFLICT' || error.status === 409;
            persist(ctx);
            notify(ctx.blocked ? 'conflict' : 'pending');
          }
          throw error;
        }
      }
      if (current(ctx)) notify('saved');
      return ctx.state;
    };
    ctx.running = run().finally(() => { ctx.running = null; });
    return ctx.running;
  }
  function close() {
    generation++;
    context?.controller.abort();
    context = null;
  }
  return {
    close,
    async preload(signal) {
      const cancelled = () => Object.assign(new Error('操作已取消'), { name: 'AbortError' });
      if (signal?.aborted) throw cancelled();
      const session = client.session();
      if (!campaignBound(session)) throw new Error('请先扫码绑定微信，再进入战役');
      const owner = sessionStamp(session);
      const token = session.accessToken;
      const checkOwner = () => {
        if (signal?.aborted) throw cancelled();
        const currentSession = client.session();
        if (!campaignBound(currentSession) || sessionStamp(currentSession) !== owner) {
          throw new Error('账号已变化，请重新进入战役');
        }
      };
      let abort;
      const aborted = signal && new Promise((_, reject) => {
        abort = () => reject(cancelled());
        signal.addEventListener('abort', abort, { once: true });
      });
      try {
        // Startup only inspects the cloud snapshot. It must not replay pending
        // writes, initialize an empty campaign or replace an active save context.
        const request = client.request(route, { token, signal });
        const raw = await (aborted ? Promise.race([request, aborted]) : request);
        checkOwner();
        return response(raw);
      } catch (error) {
        checkOwner();
        throw error;
      } finally {
        if (abort) signal.removeEventListener('abort', abort);
      }
    },
    async start() {
      const session = client.session();
      if (!campaignBound(session)) throw new Error('请先扫码绑定微信，再进入战役');
      close();
      const key = `maya-campaign-v1:${client.origin || ''}:${session.user.id}`;
      const cached = read(key);
      const state = normalize(cached?.state);
      const desired = normalize(cached?.desired);
      const pendingState = normalize(cached?.pending?.state);
      const pending = pendingState && whole(cached.pending.revision)
        && /^[0-9a-f]{32}$/.test(cached.pending.mutationId || '')
        ? { revision: cached.pending.revision, mutationId: cached.pending.mutationId, state: pendingState } : null;
      const ctx = { key, owner: sessionStamp(session), token: session.accessToken, generation,
        controller: new AbortController(), revision: whole(cached?.revision) ? cached.revision : 0,
        state, pending, desired, blocked: Boolean(cached?.blocked), running: null };
      context = ctx;
      notify('loading');
      try {
        // Resolve an uncertain earlier write before asking for the authoritative
        // server state. Exact replay cannot turn a lost reply into lost progress.
        if (!ctx.blocked && (ctx.pending || ctx.desired)) {
          try { await flush(ctx); } catch (error) {
            if (error.code !== 'CAMPAIGN_CONFLICT' && error.status !== 409) throw error;
          }
        }
        const raw = await client.request(route, { token: ctx.token, signal: ctx.controller.signal });
        check(ctx);
        const saved = response(raw);
        ctx.revision = saved.revision;
        ctx.state = saved.state;
        ctx.pending = null;
        ctx.desired = null;
        ctx.blocked = false;
        persist(ctx);
        if (!ctx.state) {
          ctx.desired = { ...freshCampaign(), version: 1, scoreRule: 'cleared-boss-v1', scoring: freshScore() };
          // Canonical key order also makes exact mutation comparisons stable.
          ctx.desired = normalize(ctx.desired);
          persist(ctx);
          await flush(ctx);
        } else notify('saved');
        return ctx.state;
      } catch (error) {
        check(ctx);
        // A proven owner's cached progress can continue through a temporary
        // network failure. Conflicted progress must first reload from the cloud.
        const fallback = ctx.desired || ctx.pending?.state || ctx.state;
        const temporary = error.code !== 'INVALID_CAMPAIGN_RESPONSE'
          && (!error.status || error.status >= 500 || [408, 429].includes(error.status));
        if (!ctx.blocked && fallback && temporary) {
          notify('pending');
          return fallback;
        }
        throw error;
      }
    },
    save(raw) {
      const ctx = context;
      if (!ctx || !current(ctx)) return Promise.resolve(null);
      const state = normalize(raw);
      if (!state) return Promise.reject(new Error('战役进度无效'));
      ctx.desired = state;
      persist(ctx);
      return flush(ctx);
    },
    sync() { return context && current(context) ? flush(context) : Promise.resolve(null); },
  };
}
