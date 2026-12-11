// Original invincibility cue. Each one-second bar has eight sixteenth notes
// at 120 BPM. The browser and the glasses use the same synthesis.
const rate = 22050;
const turn = 2 * Math.PI;

// [start, length, MIDI pitch]. A rising pickup, an answering phrase, a
// higher repeat, then three spaced warning chirps and a falling cadence.
const lead = [
  [[0, 0.5, 74], [0.5, 0.5, 78], [1, 1, 81], [2, 1.6, 88], [4, 0.7, 83], [5, 2, 86], [7, 1, 81]],
  [[0, 1.5, 83], [1.5, 0.5, 81], [2, 1, 78], [3, 1.7, 86], [5, 1, 83], [6, 1, 81], [7, 1, 85]],
  [[0, 0.5, 78], [0.5, 0.5, 81], [1, 1, 86], [2, 1.6, 90], [4, 0.7, 88], [5, 2, 86], [7, 1, 83]],
  [[0, 1.1, 88], [2, 1.1, 88], [4, 1.1, 88], [5.5, 0.5, 86], [6, 0.5, 81], [6.5, 1.5, 74]],
];
const bass = [[50, 57, 62, 57], [47, 54, 45, 52], [43, 50, 45, 57], [57, 57, 57, 50]];

function note(output, start, length, pitch, gain, low = false) {
  const offset = Math.round(start * rate / 8);
  const count = Math.round(length * rate / 8);
  const step = turn * 440 * 2 ** ((pitch - 69) / 12) / rate;
  for (let i = 0; i < count && offset + i < rate; i++) {
    const phase = i * step;
    // A few harmonics give the lead its pulse quality while staying below
    // Nyquist even on the highest notes. The bass has a rounder attack.
    const tone = low
      ? Math.sin(phase) + 0.26 * Math.sin(2 * phase) - 0.1 * Math.sin(3 * phase)
      : Math.sin(phase) + 0.32 * Math.sin(2 * phase) + 0.23 * Math.sin(3 * phase) + 0.12 * Math.sin(5 * phase);
    const edge = Math.min(1, i / 70, (count - 1 - i) / 220);
    output[offset + i] += gain * tone * edge * (1 - 0.48 * i / count);
  }
}

export function starSamples(part) {
  if (!Number.isInteger(part) || part < 0 || part >= lead.length) throw new RangeError('Expected star bar 0–3');
  const output = new Float32Array(rate);
  for (const [start, length, pitch] of lead[part]) {
    note(output, start, length, pitch, 0.41);
    if (length >= 1.5) note(output, start, length, pitch - 12, 0.12, true);
  }
  for (let beat = 0; beat < 4; beat++) {
    note(output, beat * 2, part === 3 ? 1.3 : 1.7, bass[part][beat], 0.21, true);
    if (part !== 3) note(output, beat * 2 + 1, 0.45, bass[part][beat] + 24, 0.11);
  }
  return output;
}
