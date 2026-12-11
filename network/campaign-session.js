import { GAME_ID } from './config.js';
import { sessionStamp } from './client.js';
import { campaignMutationPrefix, decodeCampaignProgress, encodeCampaignProgress, newCampaignProgress,
  restoreCampaignProgress } from '../pages/index/campaign-state.js';

const route = `/games/${GAME_ID}/campaign`;
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const whole = value => Number.isSafeInteger(value) && value >= 0;
const copyProgress = progress => progress && { ...progress, scoring: { ...progress.scoring } };
const protocolError = () => Object.assign(new Error('战役存档无效，请稍后重试'), { code: 'INVALID_CAMPAIGN_RESPONSE' });
const mutationId = () => Array.from({ length: 4 }, () =>
  Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0')).join('');

export function campaignBound(session) {
  return Boolean(session?.accessToken && session.user?.id && session.user.phoneVerified === true
    && (session.deviceBound === true || session.rokidBound === true));
}

// Legacy compatibility only: the current game host never instantiates this
// session, reads campaign saves or sends queued campaign writes.
// Cloud campaign progress is separate from ranked runs. One exact pending
// mutation survives a lost response, while later rounds coalesce behind it.
export function createCampaignSession(client, { storage = globalThis.localStorage, onStatus = () => {},
  makeMutationId = mutationId } = {}) {
  let context = null;
  let generation = 0;
  const preloads = new WeakMap();
  let preloadEpoch = 0;
  let latestConfirmed = null;
  const normalize = restoreCampaignProgress;
  const course = (state, id) => {
    if (typeof id !== 'string' || !id.startsWith(campaignMutationPrefix)) return null;
    const progress = decodeCampaignProgress(state);
    if (!progress) throw protocolError();
    return copyProgress(progress);
  };
  function notify(status) { try { onStatus(status); } catch {} }
  function current(ctx) {
    return context === ctx && ctx.generation === generation
      && sessionStamp(client.session()) === ctx.owner;
  }
  function check(ctx) { if (!current(ctx)) throw new Error('账号已变化，请重新进入战役'); }
  function persist(ctx) {
    try { storage?.setItem(ctx.key, JSON.stringify({ revision: ctx.revision, state: ctx.state, mutationId: ctx.mutationId,
      pending: ctx.pending, desired: ctx.desired, blocked: ctx.blocked })); } catch {}
  }
  function read(key) { try { return JSON.parse(storage?.getItem(key)); } catch { return null; } }
  function response(raw) {
    const state = raw?.state === null ? null : normalize(raw?.state);
    if ((raw?.state !== null && !state) || !whole(raw?.revision) || (raw.revision === 0 ? state !== null : !state)
      || (raw.revision > 0 && (typeof raw.mutationId !== 'string' || !/^[0-9a-f]{32}$/.test(raw.mutationId)))) {
      throw protocolError();
    }
    const id = raw.revision === 0 ? null : raw.mutationId;
    course(state, id);
    return { revision: raw.revision, state, mutationId: id };
  }
  function remember(owner, saved) {
    if (latestConfirmed?.owner !== owner || saved.revision >= latestConfirmed.saved.revision) {
      latestConfirmed = { owner, saved };
    }
  }
  function playable(ctx) {
    return copyProgress(decodeCampaignProgress(ctx.desired || ctx.pending?.state))
      || course(ctx.state, ctx.mutationId) || newCampaignProgress(ctx.state?.seed);
  }
  function adopt(ctx, saved) {
    // The intro may already have observed the acknowledgement of a lost PUT.
    // Keep local work only when it was based on this exact server revision.
    const acknowledged = ctx.pending && saved.revision === ctx.pending.revision + 1
      && saved.mutationId === ctx.pending.mutationId && same(saved.state, ctx.pending.state);
    const sameBase = ctx.revision === saved.revision && ctx.mutationId === saved.mutationId;
    const resumeLocal = !ctx.blocked && (acknowledged || sameBase);
    if (!resumeLocal || acknowledged) ctx.pending = null;
    if (!resumeLocal) ctx.desired = null;
    ctx.revision = saved.revision;
    ctx.state = saved.state;
    ctx.mutationId = saved.mutationId;
    ctx.blocked = false;
    persist(ctx);
    notify(ctx.pending || ctx.desired ? 'pending' : 'saved');
    return playable(ctx);
  }
  function flush(ctx) {
    if (ctx.running) return ctx.running;
    if (ctx.blocked) return Promise.reject(Object.assign(new Error('其他设备已更新进度，请回首页重新进入战役'), { code: 'CAMPAIGN_CONFLICT' }));
    const run = async () => {
      while (ctx.pending || ctx.desired) {
        check(ctx);
        if (!ctx.pending) {
          if (ctx.mutationId?.startsWith(campaignMutationPrefix) && same(ctx.desired, ctx.state)) {
            ctx.desired = null;
            persist(ctx);
            break;
          }
          ctx.pending = { revision: ctx.revision,
            mutationId: campaignMutationPrefix + makeMutationId().slice(-16), state: ctx.desired };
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
          ctx.mutationId = saved.mutationId;
          ctx.pending = null;
          remember(ctx.owner, saved);
          persist(ctx);
        } catch (error) {
          if (current(ctx)) {
            ctx.blocked = error.code === 'CAMPAIGN_CONFLICT' || error.status === 409;
            if (ctx.blocked) {
              preloadEpoch++;
              latestConfirmed = null;
            }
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
      const epoch = preloadEpoch;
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
        const saved = response(raw);
        const snapshot = { ...saved, state: course(saved.state, saved.mutationId) };
        preloads.set(snapshot, { owner, epoch, saved });
        return snapshot;
      } catch (error) {
        checkOwner();
        throw error;
      } finally {
        if (abort) signal.removeEventListener('abort', abort);
      }
    },
    async start(options = {}) {
      const session = client.session();
      if (!campaignBound(session)) throw new Error('请先扫码绑定微信，再进入战役');
      const owner = sessionStamp(session);
      const usePreload = Object.hasOwn(options, 'preloaded');
      const prepared = usePreload ? preloads.get(options.preloaded) : null;
      if (usePreload && (prepared?.owner !== owner || prepared.epoch !== preloadEpoch)) {
        throw new Error('战役存档未就绪，请稍后重试');
      }
      const confirmed = latestConfirmed?.owner === owner ? latestConfirmed.saved : null;
      const ready = prepared && (confirmed?.revision > prepared.saved.revision ? confirmed : prepared.saved);
      if (ready && context && current(context) && !context.blocked && context.revision >= ready.revision) {
        return playable(context);
      }
      close();
      const key = `maya-campaign-19-v1:${client.origin || ''}:${session.user.id}`;
      const cached = read(key);
      const state = normalize(cached?.state);
      const desiredWire = normalize(cached?.desired);
      const desired = decodeCampaignProgress(desiredWire) ? desiredWire : null;
      const pendingState = normalize(cached?.pending?.state);
      const pending = decodeCampaignProgress(pendingState) && whole(cached.pending.revision)
        && typeof cached.pending.mutationId === 'string' && cached.pending.mutationId.startsWith(campaignMutationPrefix)
        && /^[0-9a-f]{32}$/.test(cached.pending.mutationId)
        ? { revision: cached.pending.revision, mutationId: cached.pending.mutationId, state: pendingState } : null;
      const ctx = { key, owner, token: session.accessToken, generation,
        controller: new AbortController(), revision: whole(cached?.revision) ? cached.revision : 0,
        state, mutationId: /^[0-9a-f]{32}$/.test(cached?.mutationId || '') ? cached.mutationId : null,
        pending, desired, blocked: Boolean(cached?.blocked), running: null };
      context = ctx;
      if (ready) {
        remember(owner, ready);
        return adopt(ctx, ready);
      }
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
        ctx.mutationId = saved.mutationId;
        ctx.pending = null;
        ctx.desired = null;
        ctx.blocked = false;
        remember(ctx.owner, saved);
        persist(ctx);
        notify('saved');
        return course(ctx.state, ctx.mutationId) || newCampaignProgress(ctx.state?.seed);
      } catch (error) {
        check(ctx);
        // A proven owner's cached progress can continue through a temporary
        // network failure. Conflicted progress must first reload from the cloud.
        const fallback = ctx.desired || ctx.pending?.state || ctx.state;
        const temporary = error.code !== 'INVALID_CAMPAIGN_RESPONSE'
          && (!error.status || error.status >= 500 || [408, 429].includes(error.status));
        if (!ctx.blocked && fallback && temporary) {
          notify('pending');
          return playable(ctx);
        }
        throw error;
      }
    },
    save(raw) {
      const ctx = context;
      if (!ctx || !current(ctx)) return Promise.resolve(null);
      const state = encodeCampaignProgress(raw);
      if (!state) return Promise.reject(new Error('战役进度无效'));
      ctx.desired = state;
      persist(ctx);
      return flush(ctx).then(() => course(ctx.state, ctx.mutationId));
    },
    sync() { return context && current(context) ? flush(context) : Promise.resolve(null); },
  };
}
