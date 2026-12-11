// Original mono cues. Both hosts play the PCM files rendered by
// node scripts/compose-arcade.mjs from these notes.
const rate = 22050;
const turn = 2 * Math.PI;
const frames = ms => Math.round(ms * rate / 1000);
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

// One resonant partial. Integrate the pitch ramp so a glide never resets its
// phase. The short raised-cosine edges keep repeated notes free of clicks.
function voice(out, start, length, pitch, gain, decay, endPitch = pitch) {
  const offset = frames(start);
  const count = Math.min(frames(start + length) - offset, out.length - offset);
  const attack = frames(1.6);
  const release = frames(Math.min(14, length * 0.32));
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const edge = Math.min(1, i / attack, (count - 1 - i) / release);
    const envelope = (0.5 - 0.5 * Math.cos(Math.PI * edge)) * Math.exp(-decay * t);
    const phase = turn * i / rate * (pitch + 0.5 * (endPitch - pitch) * t);
    out[offset + i] += gain * envelope * Math.sin(phase);
  }
}

function bell(out, at, length, midi, gain = 1) {
  const f = hz(midi);
  // A sustained octave carries the pitch on a small speaker. The slightly
  // inharmonic strike drops away quickly, leaving space for the next bell.
  voice(out, at, length, f, gain, 2.2);
  voice(out, at, length, f * 2, gain * 0.39, 3);
  voice(out, at, length * 0.45, f * 3.04, gain * 0.23, 4);
}

function pluck(out, at, length, midi, gain = 1) {
  const f = hz(midi);
  voice(out, at, length, f, gain, 1.55);
  voice(out, at, length, 2 * f, gain * 0.32, 3.6);
  voice(out, at, length, 3 * f, gain * 0.14, 4);
}

// The same springy mallet climbs a C major triad as a task fills up.
// A short upward scoop ends under the steady octave, which keeps the
// pitch audible on small speakers without lengthening the tail.
function stepNote(midi, peak) {
  return [88, peak, out => {
    const f = hz(midi);
    voice(out, 0, 17, 0.74*f, 0.43, 2.1, f);
    voice(out, 2, 86, f, 1, 1.85);
    voice(out, 2, 80, 2*f, 0.43, 2.15);
    voice(out, 0, 29, 3.08*f, 0.2, 3.5);
  }];
}

// [duration in ms, peak before host volume, score]. The low/high bells are
// the same instrument a fifth apart so either order reads as a short tune.
const scores = {
  tap: [57, 0.46, out => {
    voice(out, 0, 57, 690, 1, 4.2, 490);
    voice(out, 0, 24, 1580, 0.48, 3.4);
  }],
  click: [66, 0.47, out => {
    // Spring lifts, then the latch seats a little lower.
    voice(out, 0, 22, 1590, 0.68, 3.2, 1250);
    voice(out, 19, 47, 810, 1, 3.3, 755);
    voice(out, 19, 21, 2170, 0.31, 3);
  }],
  pop: [92, 0.45, out => {
    voice(out, 0, 92, 395, 1, 2.2, 1730);
    voice(out, 0, 92, 790, 0.24, 4, 3460);
  }],
  chime: [153, 0.48, out => {
    pluck(out, 0, 83, 76);
    pluck(out, 43, 110, 81);
  }],
  low: [215, 0.54, out => bell(out, 0, 215, 67)],
  high: [215, 0.54, out => bell(out, 0, 215, 74)],
  land: [98, 0.43, out => {
    voice(out, 0, 98, 345, 1, 3.2, 168);
    voice(out, 0, 98, 690, 0.62, 3.7, 336);
    voice(out, 28, 42, 475, 0.3, 3.8, 330);
  }],
  dash: [78, 0.37, out => {
    voice(out, 0, 78, 1230, 1, 1.6, 405);
    voice(out, 0, 78, 1510, 0.34, 2.5, 510);
  }],
  // Balance the ringing portion after peak normalization of the strikes.
  step1: stepNote(72, 0.44),
  step2: stepNote(76, 0.51),
  step3: stepNote(79, 0.50),
  perfect: [380, 0.55, out => {
    pluck(out, 0, 104, 76);
    pluck(out, 76, 106, 79);
    bell(out, 154, 226, 84);
    pluck(out, 154, 190, 72, 0.52);
  }],
  streak: [460, 0.56, out => {
    pluck(out, 0, 98, 67);
    pluck(out, 66, 96, 72);
    pluck(out, 130, 102, 79);
    pluck(out, 209, 80, 76);
    bell(out, 274, 186, 84);
    pluck(out, 274, 178, 67, 0.57);
  }],
};

export const arcadeNames = Object.keys(scores);

export function arcadeSamples(name) {
  if (!arcadeNames.includes(name)) throw new RangeError('Unknown arcade cue: ' + name);
  const [duration, peak, render] = scores[name];
  const out = new Float32Array(frames(duration));
  render(out);
  let maximum = 0;
  for (const value of out) maximum = Math.max(maximum, Math.abs(value));
  const scale = peak / maximum;
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  return out;
}
