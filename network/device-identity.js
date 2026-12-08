export function getAgentDeviceId({ navigatorObject = globalThis.navigator } = {}) {
  const id = navigatorObject?.id;
  if (typeof id !== 'string' || !id.trim() || id.length > 255 || /[\s\p{Cc}\p{Cf}]/u.test(id)) {
    const error = new Error('无法读取眼镜设备标识，请退出后重新打开游戏');
    error.code = 'DEVICE_ID_UNAVAILABLE';
    throw error;
  }
  return id;
}
