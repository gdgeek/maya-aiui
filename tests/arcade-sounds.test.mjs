import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { arcadeNames, arcadeSamples } from '../pages/index/arcade-sounds.js';

const rate = 22050;
const lengths = { tap:57, click:66, pop:92, chime:153, low:215, high:215, land:98, dash:78, step1:88, step2:88, step3:88, perfect:380, streak:460 };

test('the original bank fits in 80 KiB, step notes fit in 12 KiB and both hosts share exact PCM', async () => {
  assert.deepEqual(new Set(arcadeNames), new Set(Object.keys(lengths)));
  assert.throws(() => arcadeSamples('constructor'), RangeError);
  let bytes = 0, stepBytes = 0;
  for (const name of arcadeNames) {
    const samples = arcadeSamples(name);
    assert.ok(samples instanceof Float32Array);
    assert.equal(samples.length, Math.round(lengths[name] * rate / 1000), name);
    const wav = await readFile(new URL('../assets/cue-' + name + '.wav', import.meta.url));
    if (name.startsWith('step')) stepBytes += wav.length;
    else bytes += wav.length;
    assert.equal(wav.toString('ascii',0,4), 'RIFF');
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.toString('ascii',8,16), 'WAVEfmt ');
    assert.equal(wav.readUInt32LE(16), 16);
    assert.equal(wav.readUInt16LE(20), 1);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt32LE(24), rate);
    assert.equal(wav.readUInt32LE(28), rate * 2);
    assert.equal(wav.readUInt16LE(32), 2);
    assert.equal(wav.readUInt16LE(34), 16);
    assert.equal(wav.toString('ascii',36,40), 'data');
    assert.equal(wav.readUInt32LE(40), samples.length * 2);
    const expected = Buffer.alloc(samples.length * 2);
    samples.forEach((value, i) => expected.writeInt16LE(Math.round(value * 32767), i * 2));
    assert.ok(wav.subarray(44).equals(expected), name + ' is stale, run node scripts/compose-arcade.mjs');
  }
  assert.ok(bytes < 80 * 1024, bytes + ' bytes');
  assert.ok(stepBytes < 12 * 1024, stepBytes + ' step bytes');
});

test('short attacks and releases reach silence without clipping or appreciable DC', () => {
  for (const name of arcadeNames) {
    const samples = arcadeSamples(name);
    assert.equal(Math.abs(samples[0]), 0);
    assert.equal(Math.abs(samples.at(-1)), 0);
    assert.ok(Math.abs(samples[1]) < 0.001 && Math.abs(samples.at(-2)) < 0.001, name);
    let peak = 0, energy = 0, sum = 0;
    for (const v of samples) {
      peak = Math.max(peak, Math.abs(v));
      energy += v * v;
      sum += v;
    }
    const rms = Math.sqrt(energy / samples.length);
    assert.ok(peak <= 0.6 && rms > 0.09 && rms < 0.18, name);
    assert.ok(Math.abs(sum / samples.length) < 0.001, name);
  }
});

// Measure each target frequency directly, avoiding an FFT dependency and
// spectral-bin rounding on a short, non-integral number of periods.
function strength(samples, frequency) {
  let real = 0, imaginary = 0;
  for (let i = 0; i < samples.length; i++) {
    const angle = 2 * Math.PI * frequency * i / rate;
    real += samples[i] * Math.cos(angle);
    imaginary += samples[i] * Math.sin(angle);
  }
  return Math.hypot(real, imaginary) / samples.length;
}

test('each step has its own pitch, an audible octave and a consistent level', () => {
  const pitches = [523.25,659.26,783.99];
  const levels = pitches.map((f,i) => {
    const samples = arcadeSamples('step' + (i+1));
    const own = strength(samples,f);
    for (const other of pitches) {
      if (other !== f) assert.ok(own > 12 * strength(samples,other));
    }
    assert.ok(strength(samples,2*f) > own * 0.25);
    return own;
  });
  assert.ok(Math.max(...levels) < Math.min(...levels) * 1.12);
});

test('each memory bell carries its own pitch and octave at comparable strength', () => {
  const low = arcadeSamples('low'), high = arcadeSamples('high');
  const g = 392, d = 587.33;
  for (const [samples, own, other] of [[low,g,d],[high,d,g]]) {
    assert.ok(strength(samples, own) > 20 * strength(samples, other));
    assert.ok(strength(samples, own * 2) > 0.02);
  }
  const ratio = strength(low,g) / strength(high,d);
  assert.ok(ratio > 0.9 && ratio < 1.1);
});

test('glasses and browser both reference every composed cue by its event name', async () => {
  const { previewClips } = await import('../preview/arcade-audio.js');
  const native = await readFile(new URL('../pages/index/index.ink', import.meta.url), 'utf8');
  for (const name of arcadeNames) {
    const file = 'cue-' + name + '.wav';
    assert.equal(previewClips[name], file);
    assert.ok(native.includes(name + ": '/assets/" + file + "'"), name);
  }
});
