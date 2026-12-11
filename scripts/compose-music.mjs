#!/usr/bin/env node
// Original score for 码鸭制造. No external samples or third-party melodies.
// Rebuild: node scripts/compose-music.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const output = new URL('assets/music/', root);
const previews = new URL('../leqi-platform/artifacts/music/', root);
const rate = 32000;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const frequency = midi => 440 * 2 ** ((midi - 69) / 12);
const pitch = name => {
  if (typeof name === 'number') return name;
  const [, letter, accidental, octave] = name.match(/^([A-G])([#b]?)(-?\d+)$/) || [];
  if (!letter) throw new Error(`Unknown note ${name}`);
  return 12 * (Number(octave) + 1) + ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter])
    + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
};

function polyBlep(phase, dt) {
  if (phase < dt) { const t = phase / dt; return t + t - t * t - 1; }
  if (phase > 1 - dt) { const t = (phase - 1) / dt; return t * t + t + t + 1; }
  return 0;
}

// Bandlimited PSG-style pulse: the character of a chip without harsh aliasing.
function pulse(phase, dt, duty) {
  return (phase < duty ? 1 : -1) + polyBlep(phase, dt) - polyBlep((phase - duty + 1) % 1, dt);
}

class Score {
  constructor(id, title, bpm, bars, loop = true) {
    Object.assign(this, { id, title, bpm, bars, loop });
    this.beat = 60 / bpm;
    this.length = Math.round(bars * 4 * this.beat * rate);
    this.dry = new Float64Array(this.length);
    this.echo = new Float64Array(this.length);
    this.events = [];
  }

  add(start, duration, render, gain, echo = 0) {
    const offset = Math.round(start * this.beat * rate);
    const count = Math.ceil(duration * rate);
    let random = (offset + count + 0x1234abcd) >>> 0;
    const noise = () => {
      random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
      return (random >>> 0) / 2147483648 - 1;
    };
    for (let i = 0; i < count; i++) {
      const position = offset + i;
      if (!this.loop && position >= this.length) break;
      const sample = render(i / rate, i, noise) * gain;
      this.dry[position % this.length] += sample;
      if (echo) this.echo[position % this.length] += sample * echo;
    }
  }

  note(beat, name, beats = 0.4, instrument = 'lead', gain = 0.2, options = {}) {
    if (!name || name === '-') return;
    const midi = pitch(name) + (options.transpose || 0);
    const f = frequency(midi);
    const gate = beats * this.beat;
    const release = instrument === 'bass' ? 0.016 : 0.045;
    let phase = 0;
    this.events.push({ beat, midi, beats, instrument });
    this.add(beat, gate + release, (time) => {
      const attack = Math.min(1, time / 0.003);
      const tail = clamp((gate + release - time) / release, 0, 1);
      const sustain = Math.min(1, tail) * attack;
      const vibrato = time > 0.095 ? Math.sin(time * TAU * 5.4) * 0.0025 : 0;
      const scoop = options.scoop ? -0.035 * Math.exp(-time * 65) : 0;
      const dt = f * (1 + vibrato + scoop) / rate;
      phase = (phase + dt) % 1;
      const sin = Math.sin(TAU * phase);
      if (instrument === 'bass') {
        const triangle = 1 - 4 * Math.abs(phase - 0.5);
        return (triangle * 0.60 + sin * 0.34 + Math.sin(TAU * phase * 2) * 0.1)
          * sustain * (0.62 + 0.38 * Math.exp(-time * 18));
      }
      if (instrument === 'mallet') {
        const body = sin * Math.exp(-time * 9) + Math.sin(TAU * f * 2.76 * time) * 0.34 * Math.exp(-time * 32)
          + Math.sin(TAU * f * 5.4 * time) * 0.1 * Math.exp(-time * 55);
        return body * sustain;
      }
      if (instrument === 'reed') {
        return (sin + 0.32 * Math.sin(TAU * phase * 2) + 0.16 * Math.sin(TAU * phase * 3))
          * sustain * (0.55 + 0.45 * Math.exp(-time * 15));
      }
      if (instrument === 'stab') {
        return (sin * 0.65 + Math.sin(TAU * phase * 2) * 0.24 + Math.sin(TAU * phase * 4) * 0.14)
          * sustain * Math.exp(-time * 10);
      }
      const duty = instrument === 'arp' ? 0.125 : options.duty || 0.25;
      const wave = pulse(phase, dt, duty) - (2 * duty - 1);
      const envelope = instrument === 'arp' ? Math.exp(-time * 21) : 0.46 + 0.54 * Math.exp(-time * 22);
      return (wave * 0.61 + sin * 0.15) * sustain * envelope;
    }, gain, instrument === 'lead' || instrument === 'reed' ? 0.14 : instrument === 'mallet' ? 0.08 : 0);
  }

  drum(beat, kind, gain = 1) {
    let previous = 0;
    const duration = { kick: 0.19, snare: 0.17, hat: 0.045, open: 0.13, rim: 0.045, tom: 0.18, cow: 0.09 }[kind];
    this.add(beat, duration, (time, i, noise) => {
      const n = noise();
      const high = n - previous;
      previous = n;
      const attack = Math.min(1, i / 22);
      if (kind === 'kick') return (Math.sin(TAU * (49 * time + 2.5 * (1 - Math.exp(-time * 38))))
        * Math.exp(-time * 24) * 0.72 + n * Math.exp(-time * 260) * 0.12) * attack;
      if (kind === 'snare') return (high * Math.exp(-time * 29) * 0.26
        + Math.sin(TAU * 183 * time) * Math.exp(-time * 42) * 0.26) * attack;
      if (kind === 'hat' || kind === 'open') return high * Math.exp(-time * (kind === 'hat' ? 105 : 36)) * 0.13 * attack;
      if (kind === 'rim') return (Math.sin(TAU * 1630 * time) * 0.22 + n * 0.12) * Math.exp(-time * 160) * attack;
      if (kind === 'cow') return (Math.sin(TAU * 560 * time) + Math.sin(TAU * 845 * time) * 0.7)
        * Math.exp(-time * 48) * 0.17 * attack;
      return Math.sin(TAU * (93 * time + 0.9 * (1 - Math.exp(-time * 24)))) * Math.exp(-time * 28) * 0.43 * attack;
    }, gain);
  }

  melody(bar, pattern, voice = 'lead', gain = 0.23, transpose = 0) {
    for (const [step, name, length = 1, accent = 1] of pattern) {
      this.note(bar * 4 + step / 4, name, length / 4 * 0.83, voice, gain * accent,
        { transpose, scoop: voice === 'lead' && accent > 1 });
    }
  }

  finish() {
    const delay = Math.round(this.beat * 0.75 * rate);
    for (let i = 0; i < this.length; i++) {
      const j = i + delay;
      if (this.loop || j < this.length) this.dry[j % this.length] += this.echo[i];
    }
    const mean = this.dry.reduce((sum, value) => sum + value, 0) / this.length;
    const samples = Float64Array.from(this.dry, (sample, i) => Math.tanh((sample - mean) * 1.12)
      * (this.loop ? 1 : Math.min(1, (this.length - 1 - i) / (rate * 0.04))));
    const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
    const gain = Math.min(0.82 / peak, 0.185 / rms);
    this.pcm = Int16Array.from(samples, value => Math.round(clamp(value * gain, -0.96, 0.96) * 32767));
    this.stats = { id: this.id, title: this.title, bpm: this.bpm, bars: this.bars, loop: this.loop,
      duration: this.length / rate, sampleRate: rate, channels: 1,
      peakDb: +(20 * Math.log10(peak * gain)).toFixed(2), rmsDb: +(20 * Math.log10(rms * gain)).toFixed(2),
      seamDelta: Math.abs(this.pcm[0] - this.pcm.at(-1)) / 32768, notes: this.events.length };
    return this;
  }
}

// Steps are sixteenth notes. The little chromatic "duck" call is shared by the
// menu, arcade and fanfare; rests and answers are as important as fast notes.
const hook = [
  [[0,'G4',1,1.15],[2,'C5',1],[3,'Eb5',1],[4,'E5',2,1.2],[7,'G5',1],[10,'E5',1],[12,'D5',2],[15,'C5',1]],
  [[1,'E5',1],[3,'G5',1],[4,'A5',2,1.1],[7,'G5',1],[9,'E5',1],[10,'C5',2],[14,'Bb4',1]],
  [[0,'A4',1,1.1],[2,'D5',2],[5,'F5',1],[6,'E5',1],[8,'D5',2],[11,'A4',1],[12,'C5',1],[14,'E5',1]],
  [[0,'D5',2],[3,'B4',1],[6,'Ab4',1],[8,'G4',2],[11,'B4',1],[12,'D5',1],[14,'F5',1]],
  [[0,'A5',2,1.1],[3,'G5',1],[4,'F5',2],[7,'C5',1],[10,'D5',1],[12,'F5',2],[15,'G5',1]],
  [[0,'Ab5',2],[3,'G5',1],[4,'F5',1],[6,'Eb5',2],[10,'C5',2],[14,'B4',1]],
  [[0,'E5',2],[3,'G5',1],[4,'C6',2,1.1],[7,'B5',1],[8,'Bb5',1],[10,'G5',1],[12,'E5',2]],
  [[0,'D5',1],[2,'F5',1],[4,'Ab5',1],[6,'B5',1],[8,'G5',2],[12,'G4',1],[14,'B4',1],[15,'C5',1]],
];
const menuHarmony = [
  ['C3',['E4','G4','A4','C5']], ['A2',['C#4','E4','G4','B4']],
  ['D3',['F4','A4','C5','E5']], ['G2',['F4','B4','D5','E5']],
  ['F2',['A4','C5','D5','F5']], ['F2',['Ab4','C5','D5','F5']],
  ['E3',['G4','C5','E5','A5']], ['G2',['F4','Ab4','B4','D5']],
];

function harmony(score, bar, rootName, chord, style = 'funk') {
  const base = bar * 4;
  const r = pitch(rootName);
  const bassLine = style === 'boss'
    ? [[0,r,0.42],[0.75,r,0.18],[1.5,r+12,0.30],[2,r,0.4],[2.75,r+7,0.19],[3.25,r+12,0.18],[3.75,r+1,0.16]]
    : style === 'shuffle'
      ? [[0,r,0.46],[1,r+7,0.34],[1.66,r+12,0.18],[2,r+12,0.42],[3,r+7,0.3],[3.66,r+10,0.18]]
      : [[0,r,0.4],[0.75,r+12,0.18],[1.5,r+7,0.25],[2,r,0.39],[2.75,r+10,0.19],[3.5,r+7,0.22]];
  bassLine.forEach(([at,n,len]) => score.note(base+at,n,len,'bass',0.29));
  const stabs = style === 'shuffle' ? [0.66,1.66,2.66,3.66] : [0.5,1.75,2.5,3.5];
  for (const at of stabs) chord.slice(0,3).forEach(n => score.note(base+at,n,0.21,'stab',0.075));
  if (bar % 4 === 3 || style === 'boss') {
    for (let step=0; step<8; step++) score.note(base+step/2,chord[step%chord.length],0.16,'arp',0.065);
  }
}

function drums(score, bar, style = 'funk', busy = false) {
  const b = bar*4;
  const kicks = style === 'boss' ? [0,0.75,2,2.5,3.5] : style === 'shuffle' ? [0,2,2.66] : [0,1.5,2.75];
  kicks.forEach(at=>score.drum(b+at,'kick',0.82));
  [1,3].forEach(at=>score.drum(b+at,'snare',0.76));
  for (let i=0;i<8;i++) {
    const at = style === 'shuffle' ? Math.floor(i/2)+(i%2?0.66:0) : i/2;
    score.drum(b+at, i === 7 && bar%2 === 1 ? 'open':'hat',i%2 ? 0.66:0.43);
  }
  if (bar%2 === 0) score.drum(b+2.25,'rim',0.44);
  if (busy || bar%4 === 3) {
    score.drum(b+3.25,'snare',0.29);
    score.drum(b+3.75,bar%4 === 3?'tom':'snare',0.55);
  }
}

const tracks = [];
const menu = new Score('menu','码鸭的摸鱼开机曲',126,16);
for (let bar=0;bar<16;bar++) {
  harmony(menu,bar,...menuHarmony[bar%8]);
  drums(menu,bar,'funk',false);
  menu.melody(bar,hook[bar%8],bar<8?'lead':'reed',bar<8?0.23:0.25);
  if (bar%4===1 || bar%4===3) menu.melody(bar,[[5,'G4',1],[7,'C5',1],[9,'E5',1],[11,'G5',1]],'mallet',0.10);
}
tracks.push(menu.finish());

// Syncopated workshop groove: dry mallets, wah-like chip stabs, octave bass.
const workPatterns = [
  [[0,'E5',1,1.2],[3,'G5',1],[5,'A5',1],[6,'G5',1],[10,'E5',2],[13,'D5',1],[15,'C5',1]],
  [[2,'Eb5',1],[3,'E5',1],[6,'G5',1],[8,'Bb5',1],[10,'A5',2],[14,'G5',1]],
  [[0,'F5',2],[3,'A5',1],[6,'C6',1],[8,'A5',1],[11,'G5',1],[12,'F5',2]],
  [[0,'D5',1],[3,'F5',1],[6,'Ab5',1],[9,'G5',2],[12,'D5',1],[14,'B4',1]],
  [[0,'E5',1],[2,'G5',1],[5,'A5',2],[9,'C6',1],[10,'Bb5',1],[13,'G5',1]],
  [[1,'A5',1],[4,'G5',1],[6,'E5',1],[8,'D5',2],[12,'C5',2]],
  [[0,'F5',1],[3,'E5',1],[4,'D5',1],[7,'C5',1],[10,'A4',1],[12,'C5',1],[14,'D5',1]],
  [[0,'G5',1],[2,'F5',1],[4,'E5',1],[7,'D5',1],[10,'B4',1],[12,'D5',1],[14,'G5',1]],
];
const workHarmony = [menuHarmony[0],['Bb2',['D4','F4','A4','C5']],menuHarmony[4],menuHarmony[3],
  menuHarmony[0],menuHarmony[1],menuHarmony[2],menuHarmony[3]];
const workshop = new Score('workshop','工单弹弹乐',144,16);
for (let bar=0;bar<16;bar++) {
  harmony(workshop,bar,...workHarmony[bar%8]); drums(workshop,bar);
  workshop.melody(bar,workPatterns[bar%8],bar<8?'mallet':'lead',bar<8?0.37:0.23);
  if (bar%4===2) workshop.melody(bar,[[1,'C5',1],[5,'E5',1],[9,'G5',1],[13,'A5',1]],'reed',0.12);
  if (bar%4===3) workshop.drum(bar*4+2.5,'cow',0.6);
}
tracks.push(workshop.finish());

// Bright arcade A/B form. A rest in the hook leaves room for game cues.
const arcade = new Score('arcade','三秒钟大冒险',156,16);
for (let bar=0;bar<16;bar++) {
  harmony(arcade,bar,...menuHarmony[bar%8]); drums(arcade,bar,'funk',bar>11);
  const variant = bar>=8 && bar<12 ? workPatterns[bar%8] : hook[bar%8];
  arcade.melody(bar,variant,'lead',0.24);
  if (bar%2===1) arcade.melody(bar,[[1,'C5',1],[5,'G4',1],[9,'E5',1],[13,'D5',1]],'mallet',0.16);
  if (bar>=8) arcade.note(bar*4+2.25,menuHarmony[bar%8][1][2],0.15,'arp',0.10);
}
tracks.push(arcade.finish());

// Oddball swing: triplet answers, bluesy chromatic grace notes and cowbell.
const swingPatterns = [
  [[0,'G5',2],[2.66,'E5',1],[4,'Eb5',1],[6.66,'E5',1],[8,'C5',2],[12,'G4',2],[14.66,'Bb4',1]],
  [[0,'B4',1],[2.66,'C5',1],[4,'E5',2],[8,'G5',2],[10.66,'A5',1],[12,'G5',2]],
  [[0,'F5',2],[4,'D5',2],[6.66,'F5',1],[8,'A5',2],[12,'C6',2],[14.66,'A5',1]],
  [[0,'Ab5',1],[2.66,'G5',1],[4,'F5',2],[8,'D5',2],[12,'B4',2]],
  [[0,'A5',2],[4,'C6',2],[6.66,'A5',1],[8,'G5',2],[12,'F5',2]],
  [[0,'Ab5',2],[4,'G5',2],[6.66,'F5',1],[8,'Eb5',2],[12,'C5',2]],
  [[0,'E5',2],[4,'G5',2],[8,'Bb5',1],[10.66,'A5',1],[12,'G5',2]],
  [[0,'F5',2],[4,'D5',1],[6.66,'B4',1],[8,'G4',2],[12,'B4',1],[14.66,'D5',1]],
];
const shuffle = new Score('shuffle','需求突然会跳舞',148,16);
for (let bar=0;bar<16;bar++) {
  harmony(shuffle,bar,...menuHarmony[bar%8],'shuffle'); drums(shuffle,bar,'shuffle');
  shuffle.melody(bar,swingPatterns[bar%8],bar<8?'reed':'mallet',bar<8?0.26:0.38);
  if (bar%2===1) shuffle.drum(bar*4+1.66,'cow',0.48);
}
tracks.push(shuffle.finish());

const rush = new Score('rush','周五下班前一分钟',180,16);
for (let bar=0;bar<16;bar++) {
  harmony(rush,bar,...workHarmony[bar%8]); drums(rush,bar,'boss',true);
  rush.melody(bar,bar<8?workPatterns[bar%8]:hook[bar%8],'lead',0.24);
  for (const at of [0.5,1.5,2.5,3.5]) rush.note(bar*4+at,workHarmony[bar%8][1][Math.floor(at)%4],0.12,'arp',0.085);
}
tracks.push(rush.finish());

const bossHarmony = [
  ['A2',['C4','E4','G4','B4']], ['A2',['C4','E4','G4','B4']],
  ['F2',['A3','C4','E4','G4']], ['E2',['G#3','B3','D4','F4']],
  ['D3',['F4','A4','C5','E5']], ['F2',['A3','C4','D4','F4']],
  ['B2',['D4','F4','A4','C5']], ['E2',['G#4','B4','D5','F5']],
];
const bossPatterns = [
  [[0,'A4',1,1.2],[2,'A4',1],[3,'C5',1],[6,'E5',2],[9,'G5',1],[10,'E5',1],[12,'C5',2],[15,'B4',1]],
  [[0,'A4',1],[3,'C5',1],[4,'E5',1],[7,'A5',1],[8,'G5',2],[12,'E5',1],[14,'C5',1]],
  [[0,'F5',2],[3,'E5',1],[4,'C5',2],[7,'A4',1],[10,'C5',1],[12,'E5',2],[15,'F5',1]],
  [[0,'G#5',1],[2,'F5',1],[4,'E5',2],[8,'B4',1],[10,'G#4',1],[12,'E4',1],[14,'G#4',1]],
  [[0,'D5',1],[2,'F5',1],[4,'A5',2],[7,'C6',1],[8,'A5',2],[12,'F5',1],[14,'E5',1]],
  [[0,'F5',2],[3,'A5',1],[4,'C6',1],[7,'A5',1],[8,'G5',2],[12,'F5',2]],
  [[0,'B5',1],[2,'A5',1],[4,'F5',1],[6,'D5',1],[8,'B4',2],[12,'D5',1],[14,'F5',1]],
  [[0,'G#5',1],[2,'B5',1],[4,'D6',1],[6,'B5',1],[8,'G#5',2],[11,'E5',1],[12,'D5',1],[14,'B4',1]],
];
const boss = new Score('boss','上线按钮保卫战',168,16);
for (let bar=0;bar<16;bar++) {
  harmony(boss,bar,...bossHarmony[bar%8],'boss'); drums(boss,bar,'boss',bar%2===1);
  boss.melody(bar,bossPatterns[bar%8],'lead',0.25);
  if (bar>=8) boss.melody(bar,bossPatterns[bar%8].filter(([step])=>step%4===0),'reed',0.10,-12);
  if (bar%4===3) boss.drum(bar*4+3.5,'tom',0.65);
}
tracks.push(boss.finish());

// Challenge loop: 3+3+2 accents, a short minor-key call and a lower reed answer.
// Leave rests around the offbeats so input and countdown cues remain distinct.
const challengePhrases = [
  ['D3',['F4','A4','C5'],[[0,'D5',2],[3,'F5',1],[6,'A5',2],[9,'G5',1],[11,'F5',1],[14,'D5',1]]],
  ['Bb2',['D4','F4','A4'],[[0,'C5',2],[3,'D5',1],[6,'F5',2],[10,'A5',1],[12,'G5',2]]],
  ['G2',['Bb3','D4','F4'],[[0,'Bb4',1],[3,'D5',2],[6,'G5',1],[8,'F5',1],[11,'D5',2],[14,'Bb4',1]]],
  ['A2',['C#4','E4','G4'],[[0,'A4',2],[3,'C#5',1],[6,'E5',2],[9,'G5',1],[12,'E5',1],[14,'C#5',1]]],
  ['F3',['A4','C5','E5'],[[0,'F5',3],[4,'A5',1],[7,'C6',1],[10,'A5',1],[12,'G5',1]]],
  ['C3',['E4','G4','Bb4'],[[1,'E5',1],[3,'G5',2],[6,'Bb5',1],[9,'G5',1],[12,'E5',2]]],
  ['G2',['Bb3','D4','F4'],[[0,'D5',2],[3,'G5',1],[6,'Bb5',2],[9,'A5',1],[12,'G5',2]]],
  ['A2',['C#4','E4','G4'],[[0,'E5',2],[3,'C#5',1],[6,'A4',1],[9,'C#5',1],[12,'G5',1],[14,'A5',1]]],
  ['D3',['F4','A4','C5'],[[0,'D5',2],[3,'F5',1],[6,'A5',2],[9,'C6',1],[11,'A5',1],[14,'F5',1]]],
  ['Bb2',['D4','F4','A4'],[[0,'F5',2],[3,'D5',1],[6,'C5',2],[10,'D5',1],[12,'F5',2]]],
  ['G2',['Bb3','D4','F4'],[[0,'G5',2],[3,'F5',1],[6,'D5',2],[9,'Bb4',1],[12,'G4',2]]],
  ['A2',['C#4','E4','G4'],[[0,'A4',2],[3,'E5',1],[6,'G5',1],[9,'E5',1],[12,'C#5',2]]],
];
const challenge = new Score('challenge','最后一单抢拍',174,challengePhrases.length);
for (const [bar, [root, chord, phrase]] of challengePhrases.entries()) {
  const beat = bar * 4;
  const bass = pitch(root);
  for (const [at, interval] of [[0,0],[0.75,12],[1.5,0],[2.25,7],[3,0],[3.5,12]]) {
    challenge.note(beat + at, bass + interval, at % 1 ? 0.15 : 0.29, 'bass', 0.29);
  }
  for (const at of [0, 1.5, 3]) challenge.drum(beat + at, 'kick', at ? 0.57 : 0.72);
  for (const at of [1, 2.75]) challenge.drum(beat + at, 'snare', 0.49);
  for (const at of [0.5, 1.25, 2, 3.5]) challenge.drum(beat + at, 'hat', 0.40);
  if (bar % 4 === 3) challenge.drum(beat + 3.5, 'tom', 0.47);
  challenge.melody(bar, phrase, bar >= 4 && bar < 8 ? 'reed' : 'lead', 0.23);
  for (const [index, at] of [0.5, 1.75, 3.25].entries()) {
    challenge.note(beat + at, chord[index], 0.13, 'stab', 0.14);
  }
}
tracks.push(challenge.finish());

// One-shot fanfare fits the existing 1550 ms celebration, with a proper decay.
const clear = new Score('clear','验收通过！',160,1,false);
clear.length = Math.round(1.55*rate); clear.dry = new Float64Array(clear.length); clear.echo = new Float64Array(clear.length);
clear.melody(0,[[0,'C5',1],[1,'E5',1],[2,'G5',1],[3,'C6',2],[6,'G5',1],[7,'C6',1],[8,'E6',5]],'lead',0.25);
for (const n of ['C4','E4','G4','C5']) clear.note(2,n,1.3,'reed',0.12);
clear.note(0,'C3',0.7,'bass',0.3); clear.note(2,'C3',1.3,'bass',0.3);
clear.drum(0,'snare',0.6); clear.drum(1,'tom',0.6); clear.drum(2,'kick',0.85); clear.drum(2,'open',0.6);
tracks.push(clear.finish());

const result = new Score('result','翻车也要摇摆',112,8);
const resultPatterns = [
  [[2,'G4',2],[6,'E4',2],[10,'C4',2],[14,'D4',1]],
  [[0,'Eb4',1],[2,'E4',2],[6,'G4',2],[12,'A4',2]],
  [[0,'F4',2],[4,'A4',2],[8,'C5',2],[12,'A4',2]],
  [[0,'Ab4',2],[4,'F4',2],[8,'D4',2],[12,'B3',2]],
  [[0,'C4',2],[4,'E4',2],[8,'G4',2],[12,'A4',2]],
  [[2,'Ab4',2],[6,'G4',2],[10,'F4',2]],
  [[0,'E4',2],[4,'G4',2],[8,'C5',3],[14,'B4',1]],
  [[0,'Bb4',2],[4,'G4',2],[8,'D4',2],[12,'B3',2]],
];
for (let bar=0;bar<8;bar++) {
  harmony(result,bar,...menuHarmony[bar],'shuffle');
  drums(result,bar,'shuffle');
  result.melody(bar,resultPatterns[bar],'mallet',0.38);
}
tracks.push(result.finish());

function wav(samples) {
  const buffer = Buffer.alloc(44+samples.length*2);
  buffer.write('RIFF',0); buffer.writeUInt32LE(buffer.length-8,4); buffer.write('WAVEfmt ',8);
  buffer.writeUInt32LE(16,16); buffer.writeUInt16LE(1,20); buffer.writeUInt16LE(1,22);
  buffer.writeUInt32LE(rate,24); buffer.writeUInt32LE(rate*2,28); buffer.writeUInt16LE(2,32); buffer.writeUInt16LE(16,34);
  buffer.write('data',36); buffer.writeUInt32LE(samples.length*2,40);
  for(let i=0;i<samples.length;i++) buffer.writeInt16LE(samples[i],44+i*2);
  return buffer;
}

await mkdir(output,{recursive:true}); await mkdir(previews,{recursive:true});
for (const track of tracks) await writeFile(new URL(`${track.id}.wav`,output),wav(track.pcm));
await writeFile(new URL('score.json',previews),JSON.stringify({ composer:'码鸭制造原创程序化作曲', tracks:tracks.map(t=>t.stats) },null,2)+'\n');

// A short audition reel with fades between excerpts; game assets themselves loop.
const excerpts = [['menu',8],['workshop',7],['arcade',7],['shuffle',7],['rush',6],['boss',8],['challenge',8],['clear',1.55],['result',6]];
const reel = new Int16Array(Math.round(excerpts.reduce((sum,[,seconds])=>sum+seconds+0.18,0)*rate));
let cursor=0;
for(const [id,seconds] of excerpts) {
  const source=tracks.find(t=>t.id===id).pcm; const frames=Math.min(source.length,Math.round(seconds*rate));
  for(let i=0;i<frames;i++) {
    const fade=Math.min(1,i/(0.008*rate),(frames-1-i)/(0.08*rate));
    reel[cursor+i]=Math.round(source[i]*Math.max(0,fade));
  }
  cursor+=frames+Math.round(0.18*rate);
}
await writeFile(new URL('码鸭制造-BGM试听.wav',previews),wav(reel));
console.log(JSON.stringify({ output:fileURLToPath(output), tracks:tracks.map(t=>t.stats), preview:fileURLToPath(new URL('码鸭制造-BGM试听.wav',previews)) },null,2));
