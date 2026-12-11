import { PUBLIC_ORIGIN, API_BASE, GAME_ID } from './config.js';
import { deviceSignatureHeaders, requireSigningCrypto, signingCredentials } from './request-signature.js';
import { getAgentDeviceId } from './device-identity.js';
import { canonicalAvatarUrl, clearAvatarCache } from './avatar-sprite.js';

const SESSION_KEY = 'leqi-device-session-v1';
const PENDING_KEY = 'leqi-pending-result-v1';
const PAIRING_KEY = 'leqi-pending-device-pairing-v1';

export function serviceOrigin(value) {
  if (!value) throw new Error('请先配置游戏服务域名');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.origin !== value) {
    throw new Error('游戏服务须配置为 HTTPS 域名');
  }
  return url.origin;
}

function bindingCode(raw, origin) {
  const expected = serviceOrigin(origin);
  let url;
  try { url = new URL(raw); } catch { throw new Error('请扫描小程序内的绑定二维码'); }
  const tickets = url.searchParams.getAll('ticket');
  const modes = url.searchParams.getAll('mode');
  const secure = modes[0] === 'secure';
  if (url.origin !== expected || url.pathname !== '/bind' || url.username || url.password ||
      url.hash || tickets.length !== 1 || modes.length > 1 || (modes.length && !secure) ||
      [...url.searchParams.keys()].some(key => key !== 'ticket' && key !== 'mode') ||
      !(secure ? /^[a-f0-9]{64}$/ : /^[A-Za-z0-9_-]{32,160}$/).test(tickets[0] || '')) {
    throw new Error('这不是本游戏的绑定二维码');
  }
  return { ticket: tickets[0], secure };
}

export function bindingTicket(raw, origin) { return bindingCode(raw, origin).ticket; }

export function sessionStamp(session) {
  return session ? `${session.user.id}:${session.accessToken}` : '';
}

function deviceIdentity(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 255 || /[\s\p{Cc}\p{Cf}]/u.test(value)) {
    throw new Error('眼镜设备标识无效，请重新打开游戏');
  }
  return value;
}

function pausePairing(signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('操作已取消')); return; }
    const cancel = () => { clearTimeout(timer); reject(new Error('操作已取消')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', cancel); resolve(); }, 1800);
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

export function createGameClient({ origin = PUBLIC_ORIGIN, storage = globalThis.localStorage,
  fetcher = globalThis.fetch, clock = () => Date.now(), pairingDelay = pausePairing } = {}) {
  let confirmedDeviceToken = null;
  let linkedConfirmationRevision = 0;
  function read(key) {
    try { return JSON.parse(storage.getItem(key)); } catch { return null; }
  }
  function write(key, value) {
    // Login and a queued result must survive a Page navigation / normal restart.
    if (!storage) throw new Error('当前环境无法保存登录，请稍后重试');
    storage.setItem(key, JSON.stringify(value));
  }
  function remove(key) {
    try { storage.removeItem(key); } catch { /* Local play remains available. */ }
  }
  function storedSession() {
    const saved = read(SESSION_KEY);
    if (!saved || saved.origin !== origin || typeof saved.accessToken !== 'string' ||
        !saved.accessToken || !saved.user || typeof saved.user.id !== 'string' ||
        !saved.user.phoneVerified || !Number.isFinite(Date.parse(saved.expiresAt)) ||
        Date.parse(saved.expiresAt) <= clock()) return null;
    return saved;
  }
  function session() {
    const saved = storedSession();
    if ((saved?.deviceBound || saved?.rokidBound) && saved.accessToken !== confirmedDeviceToken) return null;
    return saved;
  }
  function localAvatarSession() {
    const saved = storedSession();
    if (!saved?.deviceBound) return null;
    try { return saved.agentDeviceId === getAgentDeviceId() ? saved : null; } catch { return null; }
  }
  function saveSession(next) {
    const previous = storedSession();
    write(SESSION_KEY, next);
    if (previous?.user.id !== next.user.id || previous?.user.avatarUrl !== next.user.avatarUrl
      || previous?.agentDeviceId !== next.agentDeviceId) clearAvatarCache(storage);
  }
  function clearSession() {
    clearAvatarCache(storage);
    linkedConfirmationRevision++;
    confirmedDeviceToken = null;
    remove(SESSION_KEY);
    remove(PENDING_KEY);
    remove(PAIRING_KEY);
  }

  function linkedSession(data, agentDeviceId, signed = false) {
    if (data?.deviceBound !== true || typeof data.accessToken !== 'string' || !data.accessToken ||
        !data.user?.phoneVerified || typeof data.user.id !== 'string' ||
        !Number.isFinite(Date.parse(data.expiresAt)) || Date.parse(data.expiresAt) <= clock() ||
        (signed && !signingCredentials(data.bindingId, data.signingKey))) {
      throw new Error('绑定会话无效，请重新扫码绑定');
    }
    const { id, nickname, phoneVerified, phoneMasked } = data.user;
    return { origin, accessToken: data.accessToken, expiresAt: data.expiresAt, deviceBound: true,
      ...(signed ? { bindingId: data.bindingId, signingKey: data.signingKey } : {}),
      agentDeviceId, user: { id, nickname, phoneVerified, phoneMasked, avatarUrl: canonicalAvatarUrl(data.user.avatarUrl, id, origin) } };
  }
  async function request(path, { method = 'GET', body, token, signal } = {}) {
    const base = serviceOrigin(origin);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener('abort', abort, { once: true });
    try {
      if (controller.signal.aborted) throw new Error('操作已取消');
      const target = API_BASE + path;
      const json = body === undefined ? undefined : JSON.stringify(body);
      const current = token && !['GET', 'HEAD'].includes(method) ? session() : null;
      const signed = current?.accessToken === token && signingCredentials(current?.bindingId, current?.signingKey)
        ? await deviceSignatureHeaders({ origin: base, method, target, json, bindingId: current.bindingId,
          signingKey: current.signingKey, now: clock() }) : {};
      if (controller.signal.aborted) throw new Error('操作已取消');
      const response = await fetcher(base + target, {
        method, signal: controller.signal, credentials: 'omit',
        headers: { Accept: 'application/json', ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}), ...signed },
        ...(json === undefined ? {} : { body: json }),
      });
      let data;
      try { data = await response.json(); }
      catch { throw Object.assign(new Error('服务返回异常，请稍后重试'), { status: response.ok ? 502 : response.status }); }
      // Some runtimes can finish an already-cancelled fetch. Ignore that reply
      // before a late 401 can discard the saved account and its queued score.
      if (controller.signal.aborted) throw new Error('操作已取消');
      if (!response.ok) {
        if (response.status === 401 && token && storedSession()?.accessToken === token) clearSession();
        const error = new Error(data?.error?.message || '请求失败，请稍后重试');
        error.status = response.status;
        error.code = data?.error?.code;
        throw error;
      }
      return data;
    } catch (error) {
      if (controller.signal.aborted) {
        if (signal?.aborted) throw new Error('操作已取消');
        throw Object.assign(new Error('网络超时，请稍后重试'), { code: 'NETWORK_TIMEOUT' });
      }
      if (error instanceof TypeError && !error.status) {
        throw Object.assign(new Error('暂时无法连接游戏服务，请检查网络'), { code: 'NETWORK_UNAVAILABLE' });
      }
      throw error;
    } finally {
      if (timer != null) clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  function pairingResponse(data) {
    if (!/^[a-f0-9]{32}$/.test(data?.requestId || '') || !/^[a-f0-9]{64}$/.test(data?.claimSecret || '')
        || !/^\d{6}$/.test(data?.confirmationCode || '') || !Number.isFinite(Date.parse(data?.expiresAt))) {
      throw new Error('绑定申请无效，请重新尝试');
    }
    const { requestId, claimSecret, confirmationCode, expiresAt } = data;
    return { requestId, claimSecret, confirmationCode, expiresAt };
  }

  function pendingPairing(agentDeviceId, owner) {
    const saved = read(PAIRING_KEY);
    if (saved?.origin !== origin || saved.agentDeviceId !== agentDeviceId || saved.owner !== owner) return null;
    try {
      const pending = pairingResponse(saved);
      // A confirmed claim can be redeemed for two minutes after confirmation.
      if (Date.parse(pending.expiresAt) + 120_000 > clock()) return pending;
    } catch { /* Discard malformed local data. */ }
    remove(PAIRING_KEY);
    return null;
  }

  async function startPairing(agentDeviceId, ticket, current, signal) {
    requireSigningCrypto();
    const owner = sessionStamp(current);
    const pending = pairingResponse(await request('/bindings/device/pending', { method: 'POST',
      token: current?.accessToken, body: { agentDeviceId, ...(ticket ? { ticket } : {}) }, signal }));
    if (sessionStamp(storedSession()) !== owner) throw new Error('账号已变化，请重新尝试');
    write(PAIRING_KEY, { ...pending, origin, agentDeviceId, owner });
    return pending;
  }

  async function redeemPairing(pending, agentDeviceId, current, signal, onPending) {
    requireSigningCrypto();
    const owner = sessionStamp(current);
    const cutoff = Date.parse(pending.expiresAt) + 120_000;
    onPending?.(pending.confirmationCode);
    while (clock() < cutoff) {
      if (sessionStamp(storedSession()) !== owner) throw new Error('账号已变化，请重新尝试');
      let data;
      try {
        data = await request(`/bindings/device/pending/${pending.requestId}/redeem`, { method: 'POST',
          token: current?.accessToken, body: { claimSecret: pending.claimSecret }, signal });
      } catch (error) {
        const retryable = ['NETWORK_TIMEOUT', 'NETWORK_UNAVAILABLE'].includes(error.code) || error.status === 429 || error.status >= 500;
        if (signal?.aborted || !retryable) {
          if (!signal?.aborted && [401, 403, 404, 409, 410].includes(error.status)
            && read(PAIRING_KEY)?.requestId === pending.requestId) remove(PAIRING_KEY);
          throw error;
        }
      }
      if (data?.status === 'confirmed') {
        if (sessionStamp(storedSession()) !== owner || read(PAIRING_KEY)?.requestId !== pending.requestId) {
          throw new Error('绑定申请已变化，请重新尝试');
        }
        const linked = linkedSession(data, agentDeviceId, true);
        if (current && sessionStamp(linked) !== owner) throw new Error('账号已变化，请重新尝试');
        return linked;
      }
      if (data && data.status !== 'pending') throw new Error('绑定状态无效，请稍后重试');
      if (data?.status === 'pending' && clock() >= Date.parse(pending.expiresAt)) break;
      await pairingDelay(signal);
    }
    if (read(PAIRING_KEY)?.requestId === pending.requestId) remove(PAIRING_KEY);
    throw Object.assign(new Error('确认码已过期，请重新尝试'), { code: 'TICKET_EXPIRED' });
  }

  function acceptSession(value, preservePending = false) {
    saveSession(value);
    linkedConfirmationRevision++;
    confirmedDeviceToken = value.deviceBound || value.rokidBound ? value.accessToken : null;
    if (!preservePending) remove(PENDING_KEY);
    remove(PAIRING_KEY);
  }

  function queueChallengeAfterBinding() {
    const bound = session();
    if (!bound?.deviceBound) return;
    // Keep this one-use navigation intent with the just-verified session.
    try { saveSession({ ...bound, challengeAfterBindingUntil: clock() + 30_000 }); }
    catch { /* The player can still choose Challenge on the home page. */ }
  }

  function consumeChallengeAfterBinding() {
    const saved = storedSession();
    if (!saved?.challengeAfterBindingUntil) return false;
    const { challengeAfterBindingUntil, ...bound } = saved;
    try { saveSession(bound); } catch { return false; }
    return Boolean(session()?.deviceBound && challengeAfterBindingUntil >= clock());
  }

  return {
    origin, session, storedSession, localAvatarSession, clearSession, request,
    queueChallengeAfterBinding, consumeChallengeAfterBinding,
    lockLinkedSession() { linkedConfirmationRevision++; confirmedDeviceToken = null; },
    async confirmDeviceSession(agentDeviceId, signal) {
      const revision = ++linkedConfirmationRevision;
      confirmedDeviceToken = null;
      const current = storedSession();
      if (!current?.deviceBound || current.agentDeviceId !== deviceIdentity(agentDeviceId)) return null;
      const owner = sessionStamp(current);
      if (signal?.aborted) throw new Error('操作已取消');
      let data;
      try {
        data = await request('/me', { token: current.accessToken, signal });
      } catch (error) {
        if (error.status === 401) return null;
        throw error;
      }
      if (signal?.aborted) throw new Error('操作已取消');
      if (revision !== linkedConfirmationRevision || sessionStamp(storedSession()) !== owner) return null;
      if (data?.deviceBound === false) {
        clearSession();
        return null;
      }
      if (data?.deviceBound !== true || data.user?.id !== current.user.id || data.user?.phoneVerified !== true) {
        throw new Error('绑定状态无效，请稍后重试');
      }
      const displayNickname = value => typeof value === 'string' && value.trim()
        && [...value].length <= 24 && !/[\p{Cc}\p{Cf}]/u.test(value) ? value : null;
      const nickname = displayNickname(data.user.nickname) || displayNickname(current.user.nickname) || '微信玩家';
      const phoneMasked = data.user.phoneMasked === null || typeof data.user.phoneMasked === 'string'
        ? data.user.phoneMasked
        : current.user.phoneMasked === null || typeof current.user.phoneMasked === 'string' ? current.user.phoneMasked : null;
      // Refresh display fields without rotating the bearer or calling
      // acceptSession(), which would discard this owner's queued result.
      saveSession({ ...current, user: { id: current.user.id, nickname, phoneVerified: true, phoneMasked,
        avatarUrl: canonicalAvatarUrl(data.user.avatarUrl, current.user.id, origin) } });
      confirmedDeviceToken = current.accessToken;
      return session();
    },
    configured() { try { serviceOrigin(origin); return true; } catch { return false; } },
    async claim(raw, agentDeviceId, signal, onPending) {
      const { ticket, secure } = bindingCode(raw, origin);
      const id = deviceIdentity(agentDeviceId);
      if (secure) {
        return redeemPairing(await startPairing(id, ticket, null, signal), id, null, signal, onPending);
      }
      const data = await request('/bindings/device/claim', { method: 'POST', body: { ticket, agentDeviceId: id }, signal });
      return linkedSession(data, id);
    },
    resumePairing(agentDeviceId, signal, onPending) {
      const id = deviceIdentity(agentDeviceId);
      const pending = !storedSession() && pendingPairing(id, '');
      return pending ? redeemPairing(pending, id, null, signal, onPending) : null;
    },
    needsSigningUpgrade() {
      const current = session();
      return Boolean(current?.deviceBound && !signingCredentials(current.bindingId, current.signingKey));
    },
    async upgradeSigning(agentDeviceId, signal, onPending) {
      const current = session();
      const id = deviceIdentity(agentDeviceId);
      if (!current?.deviceBound || current.agentDeviceId !== id) throw new Error('请先恢复眼镜绑定');
      if (signingCredentials(current.bindingId, current.signingKey)) return current;
      const pending = pendingPairing(id, sessionStamp(current)) || await startPairing(id, null, current, signal);
      const linked = await redeemPairing(pending, id, current, signal, onPending);
      if (signal?.aborted || sessionStamp(storedSession()) !== sessionStamp(current)) throw new Error('账号已变化，请重新尝试');
      acceptSession(linked, true);
      return linked;
    },
    acceptSession,
    async logout() {
      const current = session();
      if (!current) return false;
      const token = current.accessToken;
      const result = current.deviceBound || current.rokidBound
        ? await request(current.deviceBound ? '/bindings/device' : '/bindings/rokid', { method: 'DELETE', token })
        : await request('/auth/logout', { method: 'POST', body: {}, token });
      if (result?.ok !== true) throw new Error('服务未确认，请稍后重试');
      if (storedSession()?.accessToken === token) clearSession();
      return true;
    },
    async leaderboard(period = 'all', signal) {
      if (!['all', 'week'].includes(period)) throw new Error('排行榜周期无效');
      return request(`/leaderboard?gameId=${encodeURIComponent(GAME_ID)}&limit=3&period=${period}`, {
        token: session()?.accessToken, signal,
      });
    },
    pending() {
      const saved = read(PENDING_KEY);
      if (!saved || saved.owner !== sessionStamp(storedSession())) { remove(PENDING_KEY); return null; }
      if (saved.owner !== sessionStamp(session())) return null;
      // Older queues did not count bosses separately. Preserve their known
      // clears without inventing a boss bonus; new-rule payloads stay exact.
      const result = saved.result;
      return result && Number.isSafeInteger(result.score) && result.score >= 0 &&
        Number.isSafeInteger(result.cleared) && result.cleared >= 0 && result.bossCleared === undefined
        ? { ...saved, result: { ...result, score: result.cleared, bossCleared: 0 } } : saved;
    },
    savePending(value) { write(PENDING_KEY, value); },
    clearPending() { remove(PENDING_KEY); },
    async flushPending() {
      const saved = this.pending();
      if (!saved) return null;
      const current = session();
      const data = await request(`/runs/${encodeURIComponent(saved.runId)}/result`, {
        method: 'POST', body: saved.result, token: current.accessToken,
      });
      // An old response must not delete a newer account's queued result.
      if (this.pending()?.runId === saved.runId && sessionStamp(session()) === saved.owner) remove(PENDING_KEY);
      return data;
    },
  };
}

export const gameClient = createGameClient();
