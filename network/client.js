import { PUBLIC_ORIGIN, API_BASE, GAME_ID } from './config.js';

const SESSION_KEY = 'leqi-device-session-v1';
const PENDING_KEY = 'leqi-pending-result-v1';

export function serviceOrigin(value) {
  if (!value) throw new Error('请先配置游戏服务域名');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.origin !== value) {
    throw new Error('游戏服务须配置为 HTTPS 域名');
  }
  return url.origin;
}

export function bindingTicket(raw, origin) {
  const expected = serviceOrigin(origin);
  let url;
  try { url = new URL(raw); } catch { throw new Error('请扫描小程序内的绑定二维码'); }
  const tickets = url.searchParams.getAll('ticket');
  if (url.origin !== expected || url.pathname !== '/bind' || url.username || url.password ||
      url.hash || tickets.length !== 1 || [...url.searchParams.keys()].some(key => key !== 'ticket') ||
      !/^[A-Za-z0-9_-]{32,160}$/.test(tickets[0] || '')) {
    throw new Error('这不是本游戏的绑定二维码');
  }
  return tickets[0];
}

export function sessionStamp(session) {
  return session ? `${session.user.id}:${session.accessToken}` : '';
}

function deviceIdentity(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 255 || /[\s\p{Cc}\p{Cf}]/u.test(value)) {
    throw new Error('眼镜设备标识无效，请重新打开游戏');
  }
  return value;
}

export function createGameClient({ origin = PUBLIC_ORIGIN, storage = globalThis.localStorage,
  fetcher = globalThis.fetch, clock = () => Date.now() } = {}) {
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
  function clearSession() {
    linkedConfirmationRevision++;
    confirmedDeviceToken = null;
    remove(SESSION_KEY);
    remove(PENDING_KEY);
  }

  function linkedSession(data, agentDeviceId) {
    if (data?.deviceBound !== true || typeof data.accessToken !== 'string' || !data.accessToken ||
        !data.user?.phoneVerified || typeof data.user.id !== 'string' ||
        !Number.isFinite(Date.parse(data.expiresAt)) || Date.parse(data.expiresAt) <= clock()) {
      throw new Error('绑定会话无效，请重新扫码绑定');
    }
    const { id, nickname, phoneVerified, phoneMasked } = data.user;
    return { origin, accessToken: data.accessToken, expiresAt: data.expiresAt, deviceBound: true,
      agentDeviceId, user: { id, nickname, phoneVerified, phoneMasked } };
  }
  async function request(path, { method = 'GET', body, token, signal } = {}) {
    const base = serviceOrigin(origin);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener('abort', abort, { once: true });
    try {
      const response = await fetcher(base + API_BASE + path, {
        method, signal: controller.signal, credentials: 'omit',
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      let data;
      try { data = await response.json(); } catch { throw new Error('服务返回异常，请稍后重试'); }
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
      if (controller.signal.aborted) throw new Error(signal?.aborted ? '操作已取消' : '网络超时，请稍后重试');
      if (error instanceof TypeError && !error.status) throw new Error('暂时无法连接游戏服务，请检查网络');
      throw error;
    } finally {
      if (timer != null) clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
  return {
    origin, session, storedSession, clearSession, request,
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
      write(SESSION_KEY, { ...current, user: { id: current.user.id, nickname, phoneVerified: true, phoneMasked } });
      confirmedDeviceToken = current.accessToken;
      return session();
    },
    configured() { try { serviceOrigin(origin); return true; } catch { return false; } },
    async claim(raw, agentDeviceId, signal) {
      const ticket = bindingTicket(raw, origin);
      const id = deviceIdentity(agentDeviceId);
      const data = await request('/bindings/device/claim', { method: 'POST', body: { ticket, agentDeviceId: id }, signal });
      return linkedSession(data, id);
    },
    acceptSession(value) {
      write(SESSION_KEY, value);
      linkedConfirmationRevision++;
      confirmedDeviceToken = value.deviceBound || value.rokidBound ? value.accessToken : null;
      remove(PENDING_KEY);
    },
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
