import { spawnSync } from 'node:child_process';
import { renameSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Keep the generated WAV originals for composition and quality comparisons.
// FFMPEG=/path/to/ffmpeg node scripts/encode-music.mjs
// node scripts/encode-music.mjs --ffmpeg /path/to/ffmpeg
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--ffmpeg')) {
  throw new Error('Usage: node scripts/encode-music.mjs [--ffmpeg /path/to/ffmpeg]');
}
const encoder = args[1] || process.env.FFMPEG || 'ffmpeg';
const directory = new URL('../assets/music/', import.meta.url);
const tracks = ['menu', 'workshop', 'arcade', 'shuffle', 'rush', 'boss', 'challenge', 'result', 'clear'];
let sourceBytes = 0, encodedBytes = 0;
for (const track of tracks) {
  const input = fileURLToPath(new URL(`${track}.wav`, directory));
  const output = fileURLToPath(new URL(`${track}.ogg`, directory));
  const temporary = fileURLToPath(new URL(`.${track}.encoding.ogg`, directory));
  try {
    // The result mix can overshoot full scale during lossy decoding. Leave
    // 1 dB of encoding headroom for that track; never alter its WAV original.
    const headroom = track === 'result' ? ['-af', 'volume=-1dB'] : [];
    // The short fanfare has bright percussion above 8 kHz. Keep its
    // original bandwidth and spend more bits on the final chord.
    const rate = track === 'clear' ? '96k' : '32k';
    const result = spawnSync(encoder, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
      '-i', input, ...headroom, '-vn', '-map_metadata', '-1', '-ac', '1', '-ar', '48000',
      '-c:a', 'libopus', '-b:a', rate, '-vbr', 'constrained', '-application', 'audio',
      '-fflags', '+bitexact', '-flags:a', '+bitexact', temporary],
    { encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${track}: ${result.stderr.trim() || `encoder exited ${result.status}`}`);
    renameSync(temporary, output);
    const original = statSync(input).size, encoded = statSync(output).size;
    sourceBytes += original;
    encodedBytes += encoded;
    console.log(JSON.stringify({ track, sourceBytes: original, encodedBytes: encoded }));
  } finally { rmSync(temporary, { force: true }); }
}
console.log(JSON.stringify({ tracks: tracks.length, sourceBytes, encodedBytes,
  savedPercent: Number((100 * (1 - encodedBytes / sourceBytes)).toFixed(2)) }));
