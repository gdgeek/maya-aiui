function requireActive(signal) {
  if (signal?.aborted) throw new Error('扫码已取消');
}

function waitForFrame(signal) {
  return new Promise(resolve => {
    let timer;
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    timer = setTimeout(done, 280);
    if (signal?.aborted) done();
    else signal?.addEventListener('abort', done, { once: true });
  });
}

export async function scanBindingCode({ signal, accept, navigatorObject = globalThis.navigator,
  Capture = typeof ImageCapture === 'function' ? ImageCapture : undefined,
  Detector = typeof BarcodeDetector === 'function' ? BarcodeDetector : undefined } = {}) {
  if (!navigatorObject?.mediaDevices?.getUserMedia || typeof Capture !== 'function' || typeof Detector !== 'function') {
    throw new Error('当前版本无法扫码，请更新眼镜 AIUI 资源');
  }
  let stream;
  const stop = () => {
    if (!stream) return;
    const active = stream;
    stream = undefined;
    active.getTracks().forEach(track => track.stop());
  };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    requireActive(signal);
    stream = await navigatorObject.mediaDevices.getUserMedia({ video: true, audio: false });
    requireActive(signal);
    const [track] = stream.getVideoTracks();
    if (!track) throw new Error('相机未返回画面，请重新进入扫码页');
    const capture = new Capture(track);
    const detector = new Detector({ formats: ['qr_code'] });
    const useVideo = Boolean(accept && typeof capture.grabFrame === 'function');
    for (;;) {
      requireActive(signal);
      const frame = useVideo ? await capture.grabFrame()
        : await capture.takePhoto({ quality: 'high', mode: 'wide', enableSystemPreview: !accept });
      try {
        requireActive(signal);
        const found = await detector.detect(frame);
        requireActive(signal);
        const values = [...new Set(found.map(code => code.rawValue)
          .filter(raw => typeof raw === 'string' && (!accept || accept(raw))))];
        if (values.length === 1) return values[0];
        if (!accept) throw new Error('请对准一个绑定二维码，再试一次');
      } finally {
        if (useVideo) frame.close();
      }
      await waitForFrame(signal);
    }
  } finally {
    stop();
    signal?.removeEventListener('abort', stop);
  }
}
