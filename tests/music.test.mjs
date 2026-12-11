import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMusicPlayer, musicTrackForState } from '../pages/index/music.js';
import { createMusicRatePlayer } from '../pages/index/music-rate-player.js';
import { sprintBlockSpeed } from '../pages/index/sprint-course.js';

class FakeAudioPlayer {
  constructor() {
    this.handlers = {};
    this.sources = [];
    this.plays = 0;
    this.pauses = 0;
    this.stops = 0;
    this.destroyed = 0;
  }
  set src(value) { this.source = value; this.sources.push(value); }
  get src() { return this.source; }
  onCanplay(callback) { this.handlers.Canplay = callback; }
  onError(callback) { this.handlers.Error = callback; }
  onEnded(callback) { this.handlers.Ended = callback; }
  offCanplay(callback) { if (this.handlers.Canplay === callback) delete this.handlers.Canplay; }
  offError(callback) { if (this.handlers.Error === callback) delete this.handlers.Error; }
  offEnded(callback) { if (this.handlers.Ended === callback) delete this.handlers.Ended; }
  play() { this.plays++; return this.nextPlay?.(); }
  pause() { this.pauses++; }
  stop() { this.stops++; }
  destroy() { this.destroyed++; }
  emit(name, value) { this.handlers[name]?.(value); }
}

function audioFixture() {
  const audio = new FakeAudioPlayer();
  const errors = [];
  let created = 0;
  const music = createMusicPlayer({ createPlayer: () => { created++; return audio; }, warn: (error) => errors.push(error) });
  return { audio, music, errors, created: () => created };
}

function acceleratedFixture({ decode, resume } = {}) {
  const audio = new FakeAudioPlayer();
  const gain = { gain: { value: 1 }, connect() {}, disconnect() {} };
  const contexts = [], sources = [], reads = [], errors = [];
  const context = {
    destination: {}, currentTime: 0, resumes: 0, suspends: 0, closes: 0,
    createGain: () => gain,
    decodeAudioData: decode ?? (async () => ({ duration: 20 })),
    createBufferSource() {
      const source = {
        playbackRate: { value: 1, maxValue: 1000 }, starts: [], stops: 0,
        connect() {}, disconnect() {}, start(...args) { this.starts.push(args); }, stop() { this.stops++; },
      };
      sources.push(source);
      return source;
    },
    resume() { this.resumes++; return resume?.(); },
    async suspend() { this.suspends++; },
    async close() { this.closes++; },
  };
  const music = createMusicPlayer({ createPlayer: () => audio, warn: error => errors.push(error),
    createRatePlayer: () => createMusicRatePlayer({ createContext: () => {
      const current = contexts.length ? { ...context, currentTime: 0, resumes: 0, suspends: 0, closes: 0 } : context;
      contexts.push(current);
      return current;
    },
      readBytes: async path => { reads.push(path); return new ArrayBuffer(4); } }),
  });
  return { audio, context, contexts, errors, gain, music, reads, sources };
}

const flushAudio = () => new Promise(resolve => setImmediate(resolve));

test('one lazy decoder keeps a round loop running through feedback and the next cue', () => {
  const { audio, music, created } = audioFixture();
  music.setTrack('workshop');
  assert.equal(created(), 0);
  music.resume();
  assert.equal(created(), 1);
  assert.equal(audio.loop, true);
  assert.equal(audio.plays, 0);
  audio.emit('Canplay');
  assert.equal(audio.plays, 1);
  const volume = audio.volume;
  music.setTrack('workshop', { ducked: true });
  assert.ok(audio.volume < volume / 2);
  music.setTrack('workshop');
  assert.equal(audio.volume, volume);
  assert.equal(audio.plays, 1);
  assert.equal(audio.stops, 0);
  assert.equal(audio.sources.length, 1);
  music.setTrack('boss');
  assert.equal(created(), 1);
  assert.equal(audio.stops, 1);
  assert.equal(audio.src, '/assets/music/boss.ogg');
  audio.emit('Canplay');
  assert.equal(audio.plays, 2);
});

test('source changes and decoder readiness restore the mix on runtimes that reset volume', () => {
  const playedVolumes = [];
  class VolumeResetPlayer extends FakeAudioPlayer {
    set src(value) { super.src = value; this.volume = 1; }
    get src() { return super.src; }
    play() { playedVolumes.push(this.volume); return super.play(); }
  }
  const audio = new VolumeResetPlayer();
  const music = createMusicPlayer({ createPlayer: () => audio });
  music.setTrack('menu');
  music.resume();
  assert.equal(audio.volume, 0.20);
  audio.volume = 1;
  audio.emit('Canplay');
  assert.equal(audio.volume, 0.20);
  music.setTrack('boss', { ducked: true });
  assert.equal(audio.volume, 0.22 * 0.32);
  audio.volume = 1;
  audio.emit('Canplay');
  assert.deepEqual(playedVolumes, [0.20, 0.22 * 0.32]);
});

test('spoken rank feedback ducks the current music without restarting or unpausing it', () => {
  const { audio, music } = audioFixture();
  music.setTrack('menu');
  music.resume();
  audio.emit('Canplay');
  music.setSpeaking(true);
  assert.equal(audio.volume, 0.20 * 0.24);
  music.setTrack('result');
  audio.emit('Canplay');
  assert.equal(audio.volume, 0.18 * 0.24);
  music.pause();
  const plays = audio.plays;
  music.setSpeaking(false);
  assert.equal(audio.volume, 0.18);
  assert.equal(audio.plays, plays);
  music.resume();
  assert.equal(audio.sources.length, 2);
});

test('hiding pauses without resetting the source, showing resumes, and unloading releases it once', () => {
  const { audio, music } = audioFixture();
  music.setTrack('menu');
  music.resume();
  audio.emit('Canplay');
  music.pause();
  assert.equal(audio.pauses, 1);
  assert.equal(audio.stops, 0);
  audio.emit('Canplay');
  assert.equal(audio.plays, 1);
  music.resume();
  assert.equal(audio.plays, 2);
  assert.equal(audio.sources.length, 1);
  music.destroy();
  music.destroy();
  music.resume();
  music.unlock();
  assert.equal(audio.destroyed, 1);
  assert.equal(audio.stops, 1);
  assert.equal(audio.plays, 2);
  assert.deepEqual(audio.handlers, {});
});

test('a late readiness event cannot resurrect a replaced track or a destroyed player', () => {
  const { audio, music } = audioFixture();
  music.setTrack('menu');
  music.resume();
  const menuReady = audio.handlers.Canplay;
  music.setTrack('arcade');
  menuReady();
  assert.equal(audio.plays, 0);
  audio.emit('Canplay');
  assert.equal(audio.plays, 1);
  const arcadeReady = audio.handlers.Canplay;
  music.destroy();
  arcadeReady();
  assert.equal(audio.plays, 1);
});

test('autoplay rejection is handled and the next input retries the current source', async () => {
  const { audio, music, errors } = audioFixture();
  audio.nextPlay = () => Promise.reject(new Error('user activation required'));
  music.setTrack('menu');
  music.resume();
  audio.emit('Canplay');
  await Promise.resolve();
  assert.equal(errors.length, 1);
  music.setTrack('menu');
  audio.emit('Canplay');
  assert.equal(audio.plays, 1);
  audio.nextPlay = () => Promise.resolve();
  music.unlock();
  await Promise.resolve();
  assert.equal(audio.plays, 2);
  assert.equal(audio.sources.length, 1);
});

test('a pending play completion after hide stays paused and an old rejection cannot block a new source', async () => {
  const { audio, music, errors } = audioFixture();
  let finishPlay, failOldPlay;
  audio.nextPlay = () => new Promise(resolve => { finishPlay = resolve; });
  music.setTrack('menu');
  music.resume();
  audio.emit('Canplay');
  music.pause();
  finishPlay();
  await Promise.resolve();
  assert.equal(audio.pauses, 2);
  audio.nextPlay = () => new Promise((_, reject) => { failOldPlay = reject; });
  music.resume();
  music.setTrack('boss');
  audio.nextPlay = undefined;
  audio.emit('Canplay');
  failOldPlay(new Error('old source failed'));
  await Promise.resolve();
  music.setTrack('boss');
  assert.equal(audio.plays, 3);
  assert.deepEqual(errors, []);
});

test('the clear fanfare plays once, remains ended after resume, and later music loops again', () => {
  const { audio, music } = audioFixture();
  music.setTrack('clear');
  music.resume();
  assert.equal(audio.src, '/assets/music/clear.ogg');
  audio.emit('Canplay');
  assert.equal(audio.loop, false);
  audio.emit('Ended');
  music.pause();
  music.resume();
  music.setTrack('clear');
  assert.equal(audio.plays, 1);
  music.setTrack('result');
  assert.equal(audio.src, '/assets/music/result.ogg');
  assert.equal(audio.loop, true);
  audio.emit('Canplay');
  assert.equal(audio.plays, 2);
});

test('changing challenge speed preserves the loop position and updates the playing source without replacing it', async () => {
  const { audio, context, errors, gain, music, reads, sources } = acceleratedFixture();
  music.setTrack('challenge');
  music.resume();
  audio.emit('Canplay');
  audio.currentTime = 7;
  music.setTrack('challenge', { rate: 1.25 });
  await flushAudio();
  const source = sources[0];
  assert.deepEqual(reads, ['/assets/music/challenge.ogg']);
  assert.equal(audio.destroyed, 1);
  assert.equal(source.loop, true);
  assert.deepEqual(source.starts, [[0, 7]]);
  assert.equal(source.playbackRate.value, 1.25);
  context.currentTime += 2;
  music.setTrack('challenge', { rate: 8.75, ducked: true });
  assert.equal(source.playbackRate.value, 8.75);
  assert.equal(gain.gain.value, 0.21 * 0.32);
  assert.equal(sources.length, 1);
  assert.equal(context.resumes, 1);

  music.pause();
  assert.equal(context.suspends, 1);
  music.setTrack('challenge', { rate: 9 });
  assert.equal(context.resumes, 1);
  music.resume();
  await flushAudio();
  assert.equal(source.playbackRate.value, 9);
  assert.equal(sources.length, 1);
  assert.equal(context.resumes, 2);
  context.currentTime += 0.5;
  music.pause();
  music.setTrack('challenge');
  assert.equal(context.resumes, 2);
  assert.equal(context.closes, 0);
  assert.equal(audio.sources.length, 1);
  music.resume();
  assert.equal(context.closes, 1);
  assert.equal(audio.sources.length, 2);
  audio.emit('Canplay');
  assert.equal(audio.currentTime, 14, 'ordinary playback takes over at the same position');
  music.destroy();
  assert.equal(context.closes, 1);
  assert.equal(source.stops, 1);
  assert.deepEqual(errors, []);
});

test('accelerated fanfare still plays once and decoding after a track change cannot resurrect it', async () => {
  let finishOldTrack;
  const { music, sources } = acceleratedFixture({
    decode() {
      if (!finishOldTrack) return new Promise(resolve => { finishOldTrack = resolve; });
      return Promise.resolve({ duration: 10 });
    },
  });
  music.setTrack('workshop', { rate: 2 });
  music.resume();
  await flushAudio();
  music.setTrack('clear', { rate: 2 });
  await flushAudio();
  assert.equal(sources.length, 1);
  assert.equal(sources[0].loop, false);
  assert.equal(sources[0].playbackRate.value, 2);
  finishOldTrack({ duration: 10 });
  await flushAudio();
  sources[0].onended();
  music.pause();
  music.resume();
  music.setTrack('clear', { rate: 4 });
  music.setTrack('clear');
  assert.equal(sources.length, 1);
  music.pause();
  music.setTrack('rush', { rate: 4 });
  await flushAudio();
  assert.equal(sources.length, 1);
  music.resume();
  await flushAudio();
  assert.equal(sources.length, 2);
  assert.equal(sources[1].loop, true);
  assert.equal(sources[1].playbackRate.value, 4);
  music.destroy();
});

test('a decoder failure uses ordinary playback and the next run can retry variable speed', async () => {
  let fail = true;
  const { audio, context, contexts, music, reads, sources, errors } = acceleratedFixture({
    decode: async () => {
      if (fail) throw new Error('unsupported codec');
      return { duration: 20 };
    },
  });
  music.setTrack('workshop', { rate: 1.25 });
  music.resume();
  await flushAudio();
  assert.equal(context.closes, 1);
  assert.equal(audio.src, '/assets/music/workshop.ogg');
  assert.equal(errors[0].message, 'unsupported codec');
  audio.emit('Canplay');
  assert.equal(audio.plays, 1);
  music.setTrack('arcade', { rate: 2 });
  audio.emit('Canplay');
  assert.equal(audio.plays, 2);
  assert.equal(reads.length, 1);
  music.setTrack('menu');
  audio.emit('Canplay');
  fail = false;
  music.setTrack('rush', { rate: 1.04 });
  await flushAudio();
  assert.equal(contexts.length, 2);
  assert.deepEqual(reads, ['/assets/music/workshop.ogg', '/assets/music/rush.ogg']);
  assert.equal(sources[0].playbackRate.value, 1.04);
  music.destroy();
});

test('an unavailable AudioContext output falls back to ordinary file playback', async () => {
  const unavailable = new Error('AudioContext.resume is unavailable');
  for (const resume of [() => { throw unavailable; }, async () => { throw unavailable; }]) {
    const { audio, context, errors, music, sources } = acceleratedFixture({ resume });
    music.setTrack('rush', { rate: 1.4 });
    music.resume();
    await flushAudio();
    assert.equal(context.closes, 1);
    assert.equal(sources[0].stops, 1);
    assert.equal(audio.src, '/assets/music/rush.ogg');
    audio.emit('Canplay');
    assert.equal(audio.plays, 1);
    assert.deepEqual(errors, [unavailable]);
    music.destroy();
  }
});

test('accelerated playback retries a user activation error on input without falling back', async () => {
  let allowed = false;
  const blocked = new DOMException('Playback requires a user gesture', 'NotAllowedError');
  const { audio, context, errors, music, sources } = acceleratedFixture({
    resume: async () => { if (!allowed) throw blocked; },
  });
  music.setTrack('rush', { rate: 1.4 });
  music.resume();
  await flushAudio();
  assert.equal(context.closes, 0);
  assert.equal(context.resumes, 1);
  assert.deepEqual(errors, [blocked]);
  assert.equal(audio.plays, 0);
  allowed = true;
  music.unlock();
  await flushAudio();
  assert.equal(context.resumes, 2);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].playbackRate.value, 1.4);
  music.destroy();
});

test('all nine local tracks use mono Ogg/Opus assets while original WAV composition sources remain available', async () => {
  const tracks = ['menu', 'workshop', 'arcade', 'shuffle', 'rush', 'boss', 'challenge', 'result', 'clear'];
  const { audio, music } = audioFixture();
  music.resume();
  let encodedBytes = 0, originalBytes = 0;
  for (const track of tracks) {
    music.setTrack(track);
    assert.equal(audio.src, `/assets/music/${track}.ogg`);
    assert.equal(audio.loop, track !== 'clear');
    const encoded = await readFile(new URL(`../assets/music/${track}.ogg`, import.meta.url));
    const original = await readFile(new URL(`../assets/music/${track}.wav`, import.meta.url));
    assert.equal(encoded.toString('ascii', 0, 4), 'OggS');
    const header = encoded.indexOf('OpusHead');
    assert.ok(header >= 0 && header < 64, `${track} begins with an Opus identification header`);
    assert.equal(encoded[header + 9], 1, `${track} retains one audio channel`);
    assert.equal(encoded.readUInt32LE(header + 12), 48000, `${track} uses a supported Opus input sample rate`);
    assert.equal(original.toString('ascii', 0, 4), 'RIFF');
    assert.ok(encoded.length < original.length / (track === 'clear' ? 5 : 8), `${track} replaces PCM with compact offline audio`);
    encodedBytes += encoded.length;
    originalBytes += original.length;
  }
  assert.ok(encodedBytes < 1024 * 1024, 'all music leaves room for code and effects within the package budget');
  assert.ok(encodedBytes < originalBytes / 8);
  music.destroy();
});

test('music remains optional when the runtime has no audio player or cannot create one', () => {
  for (const createPlayer of [() => null, () => { throw new Error('unavailable'); }]) {
    const music = createMusicPlayer({ createPlayer, warn() {} });
    assert.doesNotThrow(() => {
      music.setTrack('menu'); music.resume(); music.unlock(); music.pause(); music.destroy();
    });
  }
});

test('phase selection separates stories, chapter motifs, bosses, speed rounds, and endings', () => {
  const base = { phase: 'cue', mode: 'campaign', run: { chapter: 0, loop: 1 }, roundState: { tier: 0 } };
  assert.equal(musicTrackForState({ ...base, phase: 'story' }), 'menu');
  assert.equal(musicTrackForState({ ...base, phase: 'checkpoint' }), 'menu');
  assert.deepEqual([0, 1, 2, 3].map(chapter => musicTrackForState({ ...base, run: { chapter, loop: 1 } })),
    ['workshop', 'arcade', 'shuffle', 'workshop']);
  assert.equal(musicTrackForState({ ...base, phase: 'result' }), 'workshop');
  assert.equal(musicTrackForState({ ...base, isBoss: true }), 'boss');
  assert.equal(musicTrackForState({ ...base, run: { chapter: 0, loop: 2 } }), 'rush');
  assert.equal(musicTrackForState({ ...base, roundState: { tier: 2 } }), 'rush');
  assert.equal(musicTrackForState({ ...base, phase: 'celebrate' }), 'clear');
  for (const phase of ['sprintResult', 'defeat', 'bossFailed', 'chapterClear', 'campaignClear']) {
    assert.equal(musicTrackForState({ ...base, phase }), 'result');
  }
});

test('challenge rounds and Bosses share one loop through play, help and round feedback', () => {
  for (const sprintBlockIndex of [0, 1, 2, 100]) {
    const sprint = { mode: 'sprint', sprintBlockIndex, roundState: { tier: 2 } };
    for (const phase of ['cue', 'playing', 'result']) {
      assert.equal(musicTrackForState({ ...sprint, phase }), 'challenge');
      assert.equal(musicTrackForState({ ...sprint, phase, isBoss: true, game: { musicTrack: 'boss' } }), 'challenge');
    }
    assert.equal(musicTrackForState({ ...sprint, phase: 'help', helpReturn: { phase: 'playing' } }), 'challenge');
    assert.equal(musicTrackForState({ ...sprint, phase: 'celebrate' }), 'clear');
    assert.equal(musicTrackForState({ ...sprint, phase: 'sprintResult' }), 'result');
  }
});

async function loadPage() {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const calls = [];
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy']
    .map(name => [name, (...args) => calls.push([name, ...args])]));
  const current = { accessToken: 'mechanism-test-token', deviceBound: true,
    user: { id: 'mechanism-player', phoneVerified: true } };
  const client = { session: () => current, storedSession: () => current, configured: () => false, lockLinkedSession() {} };
  const names = [], values = [];
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const helpers = { gameClient: client, createMusicPlayer: () => music,
        createScoreSession: () => ({ reset() {}, active: () => false, beginPrepared: () => false }) };
      names.push(name);
      values.push(helpers[name] ?? module[name]);
    }
  }
  const source = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const definition = new Function(...names, source)(...values);
  const page = { ...definition, data: { ...definition.data }, setData(value) { Object.assign(this.data, value); }, paint() {}, queueFrame() {} };
  page.onLoad({});
  return { page, calls, latest: () => calls.findLast(call => call[0] === 'setTrack') };
}

test('the actual game updates music for rounds and feedback and forwards page lifecycle and input', async () => {
  const { page, calls, latest } = await loadPage();
  page.onShow();
  assert.deepEqual(calls.slice(-2), [['setTrack', 'menu', { ducked: false }], ['resume']]);
  await page.startSprint(0);
  assert.equal(page.phase, 'cue');
  assert.deepEqual(latest(), ['setTrack', 'challenge', { ducked: false }]);
  // A fractional performance.now() can round elapsed time just below the cue boundary.
  page.update(page.phaseAt + page.cueDuration + 1);
  assert.equal(page.phase, 'playing');
  page.finishRound(true, page.phaseAt + 100);
  assert.deepEqual(latest(), ['setTrack', 'challenge', { ducked: true }]);
  page.roundIndex++;
  page.prepareRound(1000);
  assert.deepEqual(latest(), ['setTrack', 'challenge', { ducked: false }]);
  page.roundIndex = page.order.length - 1;
  page.prepareRound(2000);
  assert.deepEqual(latest(), ['setTrack', 'challenge', { ducked: false }]);
  page.celebrate(3000);
  const rate = sprintBlockSpeed(1);
  assert.deepEqual(latest(), ['setTrack', 'clear', { ducked: false, rate }]);
  page.enterSprintBlock(1, 4550);
  assert.deepEqual(latest(), ['setTrack', 'challenge', { ducked: false, rate }]);
  page.roundIndex = page.order.length - 1;
  page.prepareRound(4550);
  assert.deepEqual(latest(), ['setTrack', 'challenge', { ducked: false, rate }]);
  page.mode = 'campaign';
  page.run = page.checkpoint;
  page.showBoundary('chapterClear', 5000);
  assert.deepEqual(latest(), ['setTrack', 'result', { ducked: false }]);
  // Return to the challenge context before checking input and audio unlock.
  page.mode = 'sprint';
  page.phase = 'story';
  page.playPress(5500);
  assert.equal(calls.at(-1)[0], 'unlock');
  page.onHide();
  assert.equal(calls.at(-1)[0], 'pause');
  page.onShow();
  assert.equal(calls.at(-1)[0], 'resume');
  page.onUnload();
  assert.equal(calls.at(-1)[0], 'destroy');
});

test('campaign music follows the actual stage, keeping the outgoing loop through results and help', () => {
  const groups = ['workshop','shuffle','arcade','workshop','arcade','shuffle','arcade','rush','boss'];
  const limits = [5,10,15,19,20,26,32,39,40];
  for (let offset=0; offset<40; offset++) {
    const game = offset === 39 ? { musicTrack:'boss' } : {};
    const state = { mode:'campaign', game, checkpoint:{offset}, roundState:{tier:2} };
    const expected = groups[limits.findIndex(limit => offset<limit)];
    for (const phase of ['cue','playing','result']) {
      assert.equal(musicTrackForState({...state,phase,hit:false}),expected);
    }
    if (offset===19 || offset===39) {
      assert.equal(musicTrackForState({...state,phase:'endlessExit'}),expected);
      continue;
    }
    const won = {...state,phase:'result',hit:true,checkpoint:{offset:offset+1}};
    assert.equal(musicTrackForState(won),expected);
    assert.equal(musicTrackForState({...won,phase:'help',helpReturn:{phase:'result'}}),expected);
  }
});
