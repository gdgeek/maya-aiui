function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function signingCredentials(bindingId, signingKey) {
  return typeof bindingId === 'string' && /^[a-f0-9]{32}$/.test(bindingId)
    && typeof signingKey === 'string' && /^[a-f0-9]{64}$/.test(signingKey);
}

export function requireSigningCrypto() {
  const webCrypto = globalThis.crypto;
  if (!webCrypto?.subtle || !webCrypto.getRandomValues) {
    throw Object.assign(new Error('当前眼镜系统不支持安全连接，请更新眼镜系统'), { code: 'DEVICE_CRYPTO_UNAVAILABLE' });
  }
  return webCrypto;
}

export async function deviceSignatureHeaders({ origin, method, target, json, bindingId, signingKey, now }) {
  const webCrypto = requireSigningCrypto();
  const encoder = new TextEncoder();
  const keyBytes = Uint8Array.from(signingKey.match(/../g), byte => Number.parseInt(byte, 16));
  const timestamp = String(Math.floor(now / 1000));
  const nonce = hex(webCrypto.getRandomValues(new Uint8Array(16)));
  const bodyHash = hex(new Uint8Array(await webCrypto.subtle.digest('SHA-256', encoder.encode(json ?? ''))));
  const key = await webCrypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const input = JSON.stringify(['leqi-device-v1', origin, method.toUpperCase(), target, bodyHash, bindingId, timestamp, nonce]);
  const signature = hex(new Uint8Array(await webCrypto.subtle.sign('HMAC', key, encoder.encode(input))));
  return { 'X-Device-Timestamp': timestamp, 'X-Device-Nonce': nonce, 'X-Device-Signature': signature };
}
