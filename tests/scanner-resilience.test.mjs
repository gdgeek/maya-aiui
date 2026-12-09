import test from 'node:test';
import assert from 'node:assert/strict';
import { bindingTicket } from '../network/client.js';
import { scanBindingCode } from '../network/scanner.js';

const origin = 'https://game.example.test';
const valid = `${origin}/bind?ticket=${'x'.repeat(43)}`;
const anotherValid = `${origin}/bind?ticket=${'y'.repeat(43)}`;
const unrelated = 'https://other.example.test/hello';
const codes = (...values) => values.map(rawValue => ({ rawValue }));

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function fixture(t, { grabFrame, takePhoto, detect, accept, photoAvailable = true } = {}) {
  const controller = new AbortController();
  t.after(() => controller.abort());
  const state = { grabs: 0, photos: 0, closed: [], settings: [], stops: 0, accepted: [] };
  const track = { readyState: 'live', stop() { state.stops++; this.readyState = 'ended'; } };
  const navigatorObject = { mediaDevices: { async getUserMedia() {
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  } } };
  class Capture {
    async grabFrame() {
      const index = ++state.grabs;
      if (grabFrame) await grabFrame(state);
      return { index, close() { state.closed.push(index); } };
    }
  }
  if (photoAvailable) Capture.prototype.takePhoto = async function(settings) {
    state.photos++;
    state.settings.push(settings);
    return takePhoto ? takePhoto(state) : new Blob(['synthetic photo']);
  };
  class Detector {
    async detect(frame) { return detect(frame, state); }
  }
  const scanning = scanBindingCode({ navigatorObject, Capture, Detector, signal: controller.signal,
    accept(raw) {
      state.accepted.push(raw);
      if (accept) return accept(raw);
      try { return Boolean(bindingTicket(raw, origin)); } catch { return false; }
    },
  });
  return { scanning, state, controller };
}

test('a high-quality photo can recognize a code missed by live frames', { timeout: 3000 }, async t => {
  const { scanning, state } = fixture(t, {
    detect: frame => frame instanceof Blob ? codes(valid) : [],
  });
  assert.equal(await scanning, valid);
  assert.ok(state.grabs > 0);
  assert.equal(state.photos, 1);
  assert.equal(state.closed.length, state.grabs);
  assert.deepEqual(state.settings, [{ quality: 'high', mode: 'wide', enableSystemPreview: false }]);
  assert.equal(state.stops, 1);
});

for (const stage of ['capture', 'detection']) {
  test(`a live ${stage} failure falls back to a photo`, { timeout: 3000 }, async t => {
    const { scanning, state } = fixture(t, {
      grabFrame: () => { if (stage === 'capture') throw new Error('live capture unavailable'); },
      detect(frame) {
        if (!(frame instanceof Blob)) throw new Error('bitmap detection unavailable');
        return codes(valid);
      },
    });
    assert.equal(await scanning, valid);
    assert.equal(state.grabs, 1);
    assert.equal(state.photos, 1);
    assert.deepEqual(state.closed, stage === 'detection' ? [1] : []);
    assert.equal(state.stops, 1);
  });
}

test('live scanning recovers after a failed frame and an unrecognized fallback photo', { timeout: 3000 }, async t => {
  const { scanning, state } = fixture(t, {
    grabFrame(state) { if (state.grabs === 1) throw new Error('temporary frame failure'); },
    detect: frame => frame instanceof Blob ? [] : codes(valid),
  });
  assert.equal(await scanning, valid);
  assert.equal(state.grabs, 2);
  assert.equal(state.photos, 1);
  assert.deepEqual(state.closed, [2]);
  assert.equal(state.stops, 1);
});

test('an optional photo failure leaves live scanning able to recover', { timeout: 3000 }, async t => {
  const { scanning, state } = fixture(t, {
    takePhoto() { throw new Error('temporary photo failure'); },
    detect: (_frame, state) => state.photos ? codes(valid) : [],
  });
  assert.equal(await scanning, valid);
  assert.equal(state.photos, 1);
  assert.equal(state.closed.length, state.grabs);
  assert.equal(state.stops, 1);
});

for (const stage of ['capture', 'detection']) {
  test(`cancelling during photo ${stage} ignores a late valid code`, { timeout: 3000 }, async t => {
    const started = deferred();
    const delivery = deferred();
    const { scanning, state, controller } = fixture(t, {
      grabFrame() { throw new Error('request photo fallback'); },
      takePhoto() {
        if (stage === 'capture') { started.resolve(); return delivery.promise; }
        return new Blob(['synthetic photo']);
      },
      detect() {
        if (stage === 'detection') { started.resolve(); return delivery.promise; }
        assert.fail('a cancelled capture must not be detected');
      },
      accept() { assert.fail('a late photo must not be accepted'); },
    });
    await started.promise;
    controller.abort();
    assert.equal(state.stops, 1);
    delivery.resolve(stage === 'capture' ? new Blob(['late photo']) : codes(valid));
    await assert.rejects(scanning, /取消/);
    assert.deepEqual(state.accepted, []);
    assert.equal(state.grabs, 1);
    assert.equal(state.photos, 1);
    assert.equal(state.stops, 1);
  });
}

test('failure of both capture paths ends scanning and releases the camera', { timeout: 3000 }, async t => {
  const { scanning, state } = fixture(t, {
    grabFrame() { throw new Error('video unavailable'); },
    takePhoto() { throw new Error('photo unavailable'); },
    detect() { assert.fail('failed captures must not be detected'); },
  });
  await assert.rejects(scanning, /photo unavailable/);
  assert.equal(state.grabs, 1);
  assert.equal(state.photos, 1);
  assert.equal(state.stops, 1);
});

test('photo fallback skips unrelated and ambiguous codes and deduplicates a valid code', { timeout: 3000 }, async t => {
  const outcomes = [codes(unrelated), codes(valid, anotherValid), codes(unrelated, valid, valid)];
  const { scanning, state } = fixture(t, {
    grabFrame() { throw new Error('use photo fallback'); },
    detect: (_frame, state) => outcomes[state.photos - 1],
  });
  assert.equal(await scanning, valid);
  assert.equal(state.photos, 3);
  assert.equal(state.stops, 1);
});

test('a runtime without photos keeps scanning live frames after repeated misses', { timeout: 3000 }, async t => {
  const { scanning, state } = fixture(t, {
    photoAvailable: false,
    detect: (_frame, state) => state.grabs >= 8 ? codes(valid) : [],
  });
  assert.equal(await scanning, valid);
  assert.equal(state.photos, 0);
  assert.equal(state.closed.length, state.grabs);
  assert.equal(state.stops, 1);
});
