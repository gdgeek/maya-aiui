import { sessionStamp } from '../../network/client.js';
import { startupWeeklyFeedback } from './weekly-feedback.js';

// Header ranking has its own lifecycle: starting a game must not cancel it.
export function createWeeklyRankHeader(client, { onChange = () => {}, clock = Date.now } = {}) {
  let label = '', owner = '', cache = null, pending = null;
  let generation = 0, suspended = false, destroyed = false;

  function identity() {
    try {
      const current = client.session();
      return current && (current.deviceBound === true || current.rokidBound === true)
        && typeof current.accessToken === 'string' && current.accessToken
        && typeof current.user?.id === 'string' && current.user.id && current.user.phoneVerified === true
        ? current : null;
    } catch { return null; }
  }
  function timestamp() {
    try { const value = clock(); return typeof value === 'number' && Number.isFinite(value) ? value : null; }
    catch { return null; }
  }
  function weekAt(time) {
    if (time === null) return null;
    const offset = 8 * 3_600_000;
    const local = new Date(time + offset);
    if (!Number.isFinite(local.getTime())) return null;
    return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - (local.getUTCDay() + 6) % 7) - offset;
  }
  function emit(next) {
    if (label === next) return;
    label = next;
    // Set the value before calling back: painting may call refresh() again.
    try { onChange(next); } catch { /* Optional display feedback must not interrupt game input. */ }
  }
  function abortPending() {
    generation++;
    const previous = pending;
    pending = null;
    previous?.controller.abort();
  }
  function active(job) {
    return !destroyed && !suspended && pending === job && generation === job.generation;
  }
  function sameContext(job) {
    return sessionStamp(identity()) === job.owner && weekAt(timestamp()) === job.week;
  }
  function refreshContext(job) {
    if (!active(job)) return Promise.resolve('');
    pending = null;
    cache = null;
    owner = '';
    return refresh();
  }
  async function load(job) {
    try {
      while (active(job)) {
        if (!sameContext(job)) return refreshContext(job);
        job.started = true;
        job.again = false;
        let board, failure = false;
        try { board = await client.leaderboard('week', job.controller.signal); }
        catch { failure = true; }
        if (!active(job)) return '';
        if (!sameContext(job)) return refreshContext(job);
        // A successful submission during an earlier read needs one newer read.
        // Coalesce force calls rather than issuing parallel leaderboard requests.
        if (job.again) continue;
        const feedback = failure ? null : startupWeeklyFeedback(board, () => timestamp());
        const wrongUser = board?.me?.userId !== undefined && board.me.userId !== job.userId;
        const next = feedback && !wrongUser ? feedback.label : '周榜暂不可用';
        cache = { owner: job.owner, week: job.week, label: next, board: feedback && !wrongUser ? board : null };
        emit(next);
        return next;
      }
      return '';
    } finally {
      if (pending === job) pending = null;
    }
  }
  function refresh({ force = false } = {}) {
    if (destroyed) return Promise.resolve('');
    suspended = false;
    const current = identity();
    const nextOwner = sessionStamp(current);
    if (!current) {
      abortPending(); cache = null; owner = '';
      emit('');
      return Promise.resolve('');
    }
    if (nextOwner !== owner) {
      abortPending(); cache = null; owner = nextOwner;
      emit('');
    }
    const time = timestamp(), week = weekAt(time);
    if (week === null) {
      abortPending(); cache = null;
      emit('周榜暂不可用');
      return Promise.resolve('周榜暂不可用');
    }
    if (cache && (cache.owner !== nextOwner || cache.week !== week ||
        (cache.board && !startupWeeklyFeedback(cache.board, () => time)))) {
      cache = null;
      emit('');
    }
    if (pending && (pending.owner !== nextOwner || pending.week !== week)) abortPending();
    if (pending) {
      if (force && pending.started) pending.again = true;
      return pending.promise;
    }
    if (cache && !force) { emit(cache.label); return Promise.resolve(cache.label); }
    const job = { owner: nextOwner, userId: current.user.id, week, generation: ++generation,
      controller: new AbortController(), started: false, again: false, promise: null };
    pending = job;
    job.promise = Promise.resolve().then(() => load(job));
    return job.promise;
  }
  function suspend() {
    if (destroyed) return;
    suspended = true;
    abortPending();
    // Retry a transient failure on the next appearance, retaining valid ranks.
    if (cache && !cache.board) cache = null;
  }
  return {
    refresh,
    suspend,
    prime(board) {
      const current = identity(), time = timestamp();
      const feedback = current && startupWeeklyFeedback(board, () => time);
      if (!feedback || (board?.me?.userId !== undefined && board.me.userId !== current.user.id)) return null;
      abortPending();
      suspended = false;
      owner = sessionStamp(current);
      cache = { owner, week: weekAt(time), label: feedback.label, board };
      emit(feedback.label);
      return feedback;
    },
    destroy() {
      if (destroyed) return;
      suspend(); destroyed = true;
      cache = null; owner = ''; label = '';
    },
  };
}
