#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { arcadeNames, arcadeSamples } from '../pages/index/arcade-sounds.js';

const rate = 22050;
for (const name of arcadeNames) {
  const samples = arcadeSamples(name);
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // Mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    if (!Number.isFinite(value) || Math.abs(value) >= 1) throw new Error('Invalid or clipped cue: ' + name);
    wav.writeInt16LE(Math.round(value * 32767), 44 + 2 * i);
  }
  await writeFile(new URL('../assets/cue-' + name + '.wav', import.meta.url), wav);
}
