import { GAME_ID } from './config.js';
import { sessionStamp } from './client.js';

const isFresh = scoring => scoring?.attempted === 0 && scoring.points === 0;

// Submit a complete sprint when it ends. Campaign progress uses its own API.
// Existing local checkpoints are never imported into a new cloud attempt.
export function createScoreSession(client, clock = () => Date.now()) {
  let active = null;
  let prepared = null;
  let preparing = null;

  function activeRun() {
    if (active && active.owner !== sessionStamp(client.session())) active = null;
    return active;
  }

  function cancelPreparation() {
    const request = preparing;
    preparing = null;
    request?.controller.abort();
  }

  function prepare(current, signal) {
    if (signal?.aborted) return Promise.resolve(false);
    const owner = sessionStamp(current);
    if (prepared?.owner !== owner) prepared = null;
    if (preparing?.owner === owner && !preparing.controller.signal.aborted) return preparing.done;
    cancelPreparation();
    if (!current) return Promise.resolve(false);
    if (prepared && !client.pending?.()) return Promise.resolve(true);

    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const request = { owner, controller };
    preparing = request;
    const isCurrent = () => preparing === request && !controller.signal.aborted &&
      sessionStamp(client.session()) === owner;
    request.done = (async () => {
      try {
        // The client has one pending-result slot. Retry the previous run in
        // the background before offering another ranked run.
        await client.flushPending();
        if (!isCurrent()) return false;
        if (prepared) return true;
        const data = await client.request(`/games/${GAME_ID}/runs`, {
          method: 'POST', body: {}, token: current.accessToken, signal: controller.signal,
        });
        if (!isCurrent()) return false;
        if (typeof data?.runId !== 'string' || !data.runId) throw new Error('无法创建计分挑战');
        prepared = { runId: data.runId, owner };
        return true;
      } catch (error) {
        if (!isCurrent()) return false;
        throw error;
      } finally {
        signal?.removeEventListener('abort', abort);
        if (preparing === request) preparing = null;
      }
    })();
    return request.done;
  }

  function beginPrepared(scoring) {
    if (!isFresh(scoring)) return false;
    if (activeRun()) return true;
    const owner = sessionStamp(client.session());
    if (prepared?.owner !== owner) prepared = null;
    // Keeping an older queued result takes precedence over ranking this run.
    if (!prepared || client.pending?.()) return false;
    active = { ...prepared, startedAt: clock() };
    prepared = null;
    return true;
  }

  return {
    active: activeRun,
    reset() {
      active = null;
      prepared = null;
      cancelPreparation();
    },
    preload(signal) {
      const current = client.session();
      return prepare(current?.deviceBound === true || current?.rokidBound === true ? current : null, signal);
    },
    beginPrepared,
    async begin(scoring) {
      if (activeRun()) return true;
      const current = client.session();
      if (!current || !isFresh(scoring) || !await prepare(current)) return false;
      return sessionStamp(client.session()) === sessionStamp(current) && beginPrepared(scoring);
    },
    async finish(scoring) {
      const run = activeRun();
      active = null;
      if (!run || scoring.attempted < 1) return null;
      const result = {
        score: scoring.points, attempted: scoring.attempted, cleared: scoring.cleared, bossCleared: scoring.bossCleared ?? 0,
        maxCombo: scoring.maxCombo, perfects: scoring.perfects,
        durationMs: Math.max(1, Math.floor(clock() - run.startedAt)),
      };
      client.savePending({ owner: run.owner, runId: run.runId, result });
      return client.flushPending();
    },
  };
}
