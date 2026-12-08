export async function getRokidCredentials({ signal, requireCode = true, loadOpen = () => import('open') } = {}) {
  const cancelled = new Error('账号验证已取消');
  if (signal?.aborted) throw cancelled;
  let timer;
  let cancel;
  const interrupted = new Promise((_, reject) => {
    cancel = () => reject(cancelled);
    timer = setTimeout(() => reject(new Error('Rokid 账号读取超时，请稍后重试')), 3500);
    signal?.addEventListener('abort', cancel, { once: true });
  });
  const profile = async () => {
    try {
      const { createOpenAPI } = await loadOpen();
      const api = await createOpenAPI();
      return await api.account.getProfile();
    } catch {
      throw new Error('无法读取 Rokid 账号，请检查登录和眼镜资源');
    }
  };
  try {
    const data = await Promise.race([profile(), interrupted]);
    const { accountId, code } = data || {};
    const accountCode = typeof code === 'string' && code.trim() ? code : undefined;
    if (typeof accountId !== 'string' || !accountId.trim() || (requireCode && !accountCode)) {
      throw new Error('请在 Rokid AI App 的三方服务授权中授权账号');
    }
    return { accountId, accountCode };
  } finally {
    if (timer != null) clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
