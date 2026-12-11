import { sessionStamp } from './client.js';

const userId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export const progressBound = session => Boolean((session?.deviceBound || session?.rokidBound)
  && session.accessToken && userId(session.user?.id) && session.user.phoneVerified === true);

// The anonymous bucket is claimed once. Later offline attempts belong to the
// last proven account, while an attempt's captured scope never follows a switch.
export function createProgressOwnership(client, storage) {
  const memory = new Map();
  let detached = false;
  function read(origin) {
    const key = `maya-player-local-owner-v1:${origin}`;
    let saved;
    try { const raw = storage?.getItem(key); if (typeof raw === 'string' && raw.length < 1024) saved = JSON.parse(raw); } catch {}
    const remembered = memory.get(origin);
    const result = saved?.version === 1 && (saved.anonymousOwner === null || userId(saved.anonymousOwner))
      && (saved.currentOwner === null || userId(saved.currentOwner))
      ? { version: 1, anonymousOwner: saved.anonymousOwner, currentOwner: saved.currentOwner }
      : remembered || { version: 1, anonymousOwner: null, currentOwner: null };
    memory.set(origin, result);
    return { key, ...result };
  }
  function current() {
    let session;
    try { session = client.session(); } catch { return null; }
    return progressBound(session) ? { origin: client.origin || '', userId: session.user.id,
      token: session.accessToken, stamp: sessionStamp(session) } : null;
  }
  function observe() {
    const origin = client.origin || '', account = current(), saved = read(origin);
    if (!detached && account && (saved.currentOwner !== account.userId || !saved.anonymousOwner)) {
      const next = { version: 1, anonymousOwner: saved.anonymousOwner || account.userId, currentOwner: account.userId };
      memory.set(origin, next);
      try { storage?.setItem(saved.key, JSON.stringify(next)); } catch {}
      return { origin, account, ...next };
    }
    return { origin, account, ...saved };
  }
  function captureOwner() {
    const state = observe();
    return Object.freeze({ version: 1, origin: state.origin, userId: state.account?.userId || state.currentOwner || null });
  }
  function target(scope) {
    const state = observe();
    if (scope === undefined) scope = captureOwner();
    if (!scope || scope.version !== 1 || scope.origin !== state.origin || (scope.userId !== null && !userId(scope.userId))) return null;
    return { origin: state.origin, userId: scope.userId || state.anonymousOwner || null };
  }
  return { captureOwner, target, observe, current, detach() { detached = true; } };
}
