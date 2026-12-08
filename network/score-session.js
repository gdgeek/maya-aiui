import { GAME_ID } from './config.js';
import { sessionStamp } from './client.js';

// Submit the complete newly started sprint once it ends; campaign stays local.
// Existing local checkpoints are never imported into a new cloud attempt.
export function createScoreSession(client, clock = () => Date.now()) {
  let active = null;
  return {
    active() { return active && active.owner === sessionStamp(client.session()) ? active : null; },
    reset() { active = null; },
    async begin(scoring) {
      if (this.active()) return true;
      active = null;
      const current = client.session();
      if (!current || scoring.attempted !== 0 || scoring.points !== 0) return false;
      await client.flushPending();
      const owner = sessionStamp(current);
      const data = await client.request(`/games/${GAME_ID}/runs`, {
        method: 'POST', body: {}, token: current.accessToken,
      });
      if (sessionStamp(client.session()) !== owner) return false;
      if (typeof data.runId !== 'string' || !data.runId) throw new Error('无法创建计分挑战');
      active = { runId: data.runId, owner, startedAt: clock() };
      return true;
    },
    async finish(scoring) {
      const run = this.active();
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
