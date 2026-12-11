import test from 'node:test';
import assert from 'node:assert/strict';
import { createPreviewAudio, previewClips } from '../preview/arcade-audio.js';

function setup(t, { unsupported = false, rejectResume = false } = {}) {
  const requests = [], sources = [], contexts = [], downloads = [];
  const label = {};
  const toggle = {
    attrs: {}, querySelector: () => label,
    setAttribute(k,v) { this.attrs[k] = v; },
    addEventListener(type,fn) { this[type] = fn; },
    removeEventListener(type) { delete this[type]; },
  };
  class Context {
    state = 'suspended';
    constructor() { contexts.push(this); }
    async resume() {
      if (rejectResume) throw new Error('blocked');
      this.state = 'running';
    }
    async close() { this.state = 'closed'; }
    async decodeAudioData(bytes) { return bytes; }
    createBuffer(channels, length, rate) {
      assert.deepEqual([channels,length,rate],[1,88200,22050]);
      return { offsets: [], copyToChannel(samples, channel, offset) {
        assert.equal(samples.length,22050);
        assert.equal(channel,0);
        this.offsets.push(offset);
      }};
    }
    createGain() { return { gain:{}, connect(){}, disconnect(){ this.disconnected=true; } }; }
    createBufferSource() {
      const source = {
        connect(gain) { this.gain = gain; },
        start(time,offset) { this.offset = offset; },
        stop() { this.stopped = true; },
        disconnect() { this.disconnected = true; },
      };
      sources.push(source);
      return source;
    }
  }
  const originals = Object.getOwnPropertyDescriptors(globalThis);
  for (const key of ['window','document','fetch']) t.after(() => {
    if (originals[key]) Object.defineProperty(globalThis,key,originals[key]);
    else delete globalThis[key];
  });
  globalThis.window = { AudioContext: unsupported ? undefined : Context };
  globalThis.document = { getElementById: id => id === 'soundToggle' ? toggle : { focus() {} } };
  globalThis.fetch = url => new Promise(resolve => {
    requests.push(url);
    downloads.push(() => resolve({ ok: true, arrayBuffer: async () => url }));
  });
  const player = createPreviewAudio();
  t.after(() => player.destroy());
  return { player, contexts, requests, sources, toggle, label, async finishDownloads() {
    downloads.splice(0).forEach(resolve => resolve());
    await new Promise(resolve => setImmediate(resolve));
  } };
}

test('silent until opted in, never queues stale taps, disconnects clips on end, mute and disposal', async t => {
  const { player, contexts, requests, sources, toggle, finishDownloads } = setup(t);
  await player.unlock();
  player.play('tap');
  assert.equal(contexts.length,0);
  assert.deepEqual(requests,[]);
  toggle.click({ detail:1 });
  assert.equal(toggle.attrs['aria-pressed'],'true');
  assert.deepEqual(requests.sort(),Object.values(previewClips).map(f => '/assets/'+f).sort());
  player.play('tap');
  player.stop();
  await finishDownloads();
  assert.equal(sources.length,0);
  player.play('unlisted');
  player.play('win');
  assert.equal(sources[0].buffer,'/assets/repair.wav');
  sources[0].onended();
  assert.ok(sources[0].gain.disconnected && sources[0].disconnected);
  player.play('high');
  toggle.click({});
  assert.ok(sources[1].stopped);
  player.play('low');
  assert.equal(sources.length,2);
  toggle.click({});
  player.play('perfect');
  assert.equal(sources[2].buffer,'/assets/cue-perfect.wav');
  player.destroy();
  assert.ok(sources[2].stopped);
  assert.equal(contexts[0].state,'closed');
  assert.equal(toggle.click,undefined);
});

test('step notes use separate clips, stop together and never start while muted', async t => {
  const { player, sources, toggle, finishDownloads } = setup(t);
  toggle.click({});
  await finishDownloads();
  for (const note of ['step1','step2','step3']) player.play(note);
  assert.deepEqual(sources.map(s=>s.buffer),[1,2,3].map(i=>'/assets/cue-step'+i+'.wav'));
  toggle.click({});
  assert.ok(sources.every(s=>s.stopped && s.disconnected));
  player.play('step1');
  assert.equal(sources.length,3);
});

test('star music stays contiguous, seeks after a pause, and restarts only for a fresh pickup', async t => {
  const { player, sources, toggle } = setup(t);
  toggle.click({});
  // Let the same dynamic import complete before supplying the next frame.
  await import('../pages/index/star-music.js');
  await new Promise(resolve => setImmediate(resolve));
  player.syncStar(0,600,150);
  assert.deepEqual(sources[0].buffer.offsets,[0,22050,44100,66150]);
  assert.equal(sources[0].offset,0.25);
  player.syncStar(1,600,290);
  assert.equal(sources.length,1);
  player.stop();
  assert.ok(sources[0].stopped);
  player.syncStar(1,600,300);
  assert.equal(sources[1].offset,1.5);
  player.syncStar(0,800,320);
  assert.ok(sources[1].stopped);
  assert.equal(sources[2].offset,0);
  player.syncStar(null,800,800);
  assert.ok(sources[2].stopped);
  toggle.click({});
  player.syncStar(2,900,700);
  assert.equal(sources.length,3);
});

test('unsupported Web Audio keeps gameplay silent and disables the toggle', t => {
  const { player, toggle, sources } = setup(t,{unsupported:true});
  assert.ok(toggle.disabled);
  player.play('start');
  assert.deepEqual(sources,[]);
});

test('failed unlock returns to silent mode without an unhandled rejection', async t => {
  const { player, toggle, label, sources, finishDownloads } = setup(t,{rejectResume:true});
  toggle.click({});
  await finishDownloads();
  assert.equal(toggle.attrs['aria-pressed'],'false');
  assert.equal(label.textContent,'重试声音');
  player.play('start');
  assert.deepEqual(sources,[]);
});
