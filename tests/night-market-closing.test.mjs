import assert from 'node:assert/strict';
import test from 'node:test';
import { closingFactories } from '../pages/index/night-market-closing.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';

const seeds = [0, 1, 7, 42, 20261210, 0xffffffff];
const randomFor = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const make = (type, seed = 42, params = {}) => {
  const game = closingFactories[type]({ id: `week-two-${type}`, type, title: type, prompt: '试一试',
    duration: 6600, params, winLine: '成了', loseLine: '再试' });
  return { game, state: game.create(randomFor(seed)) };
};

function play(type, seed, taps, stride = 0.007) {
  const { game, state } = make(type, seed);
  let cursor = 0;
  for (const at of taps) {
    while (cursor + stride < at && !state.verdict) {
      cursor += stride;
      updateRound(game, cursor, state);
    }
    tapRound(game, at, state);
    cursor = at;
  }
  while (cursor + stride < 1 && !state.verdict) {
    cursor += stride;
    updateRound(game, cursor, state);
  }
  return { game, state, verdict: updateRound(game, 1, state).verdict };
}

// Follow visible cues, independently of the built-in demonstration. Fixed
// timings are no longer valid across different walking speeds and layouts.
function followCue(type, seed, cue) {
  const { game, state } = make(type,seed);
  const taps = [];
  for (let i=8; i<100 && !state.verdict; i++) {
    const p=i/100;
    game.step(p,state);
    if (state.verdict || p-(taps.at(-1)??-1)<0.08 || !cue.test(game.hint(p,state))) continue;
    taps.push(p);
    game.tap(p,state);
  }
  return taps;
}

const workflows = [
  ['queue-release', /放一位/, [0.03, 0.07]],
  ['bubble-squeegee', /刮出去/, [0.02]],
  ['receipt-reel', /双箭头，点/, [0.04]],
  ['plank-bridge', /点一下搭桥/, [0.06]],
];

for (const [type, cue, losingTaps] of workflows) {
  test(`${type}: a complete physical action wins across seeded layouts; a real mistake loses`, () => {
    for (const seed of seeds) {
      assert.equal(play(type, seed, followCue(type,seed,cue)).verdict, 'win', `winning action, seed ${seed}`);
      assert.equal(play(type, seed, losingTaps).verdict, 'lose', `mistaken action, seed ${seed}`);
      assert.equal(play(type, seed, []).verdict, 'lose', `inaction is not a free clear, seed ${seed}`);
    }
  });
}

test('queue-release: releasing a second customer into an occupied doorway visibly crowds it', () => {
  const { state } = play('queue-release', 42, [0.03, 0.07]);
  assert.equal(state.crowded, true);
  assert.equal(state.waiting, 2);
});

test('bubble-squeegee: trapped air moves after the wipe instead of disappearing at the tap', () => {
  const { game, state } = make('bubble-squeegee');
  const initial = state.bubble;
  assert.equal(game.tap(0.23, state), null);
  assert.equal(state.bubble, initial);
  assert.equal(state.escaped, false);
  game.step(0.4, state);
  assert.ok(state.bubble > initial + 25);
  assert.equal(state.escaped, false);
  assert.equal(updateRound(game, 0.95, state).verdict, 'win');
});

test('receipt-reel: an ill-timed pull hooks the paper during travel, rather than at input', () => {
  const { game, state } = make('receipt-reel');
  assert.equal(game.tap(0.04, state), null);
  assert.equal(game.tap(0.16, state), null);
  assert.equal(state.caught, false);
  assert.equal(game.step(0.3, state), 'lose');
  assert.equal(state.caught, true);
  assert.ok(state.length > 30, 'the ticket was snagged before reaching the hand');
});

test('the plank only connects once it lands on the opposite ledge', () => {
  const {game,state}=make('plank-bridge');
  assert.equal(game.tap(game.demo(state)[0],state),null);
  assert.equal(game.step(0.8,state),'win');
  assert.equal(play('plank-bridge',42,[0.81]).verdict,'lose');
});

test('the cat must be entirely clear before the lid closes',()=>{
  assert.equal(play('cat-carton',42,[0.04]).verdict,'lose');
  assert.equal(play('cat-carton',42,[0.97]).verdict,'lose');
});

test('a gust travels to one candle, and blowing the same way twice leaves one burning',()=>{
  const {game,state}=make('fan-candles');
  const [first]=game.demo(state);
  game.tap(first,state);
  assert.deepEqual(state.lit,[true,true]);
  game.step(first+0.12,state);
  assert.equal(state.lit.filter(Boolean).length,1);
  assert.equal(play('fan-candles',42,[first,first+state.period]).verdict,'lose');
});

for(const type of Object.keys(closingFactories)) {
  test(type+' demonstrates a real solution with separated taps and no hidden state edits',()=>{
    for(let i=0;i<128;i++){
      const seed=Math.imul(i,0x9e3779b9);
      const {game,state}=make(type,seed);
      const before=structuredClone(state);
      const taps=game.demo(state);
      assert.deepEqual(state,before);
      assert.ok(game.hint(0,state));
      assert.ok(taps.length && taps.every((p,j)=>p>=0 && p<1 && (!j || p-taps[j-1]>=0.07)));
      for(const stride of [0.013,0.19]) {
        assert.equal(play(type,seed,taps,stride).verdict,'win',type+' '+seed+' '+taps);
      }
      assert.equal(play(type,seed,[]).verdict,'lose');
    }
  });
}

test('delayed-swat: a predicted interception wins, while aiming at the current position misses', () => {
  // This seed starts near the right of the screen, then crosses the paddle again.
  const predicted = play('delayed-swat', 42, [0.31]);
  assert.equal(predicted.verdict, 'win');
  assert.equal(predicted.state.hit, true);
  const { game, state } = make('delayed-swat');
  assert.equal(game.tap(0, state), null);
  assert.equal(state.landed, false);
  assert.equal(updateRound(game, state.delay - 0.001, state).verdict, null);
  assert.equal(updateRound(game, state.delay + 0.001, state).verdict, 'lose');
  assert.equal(state.landed, true);
  assert.equal(state.hit, false);
});

test('delayed-swat: each sampled seed has a visible future interception using one separated tap', () => {
  for (const seed of seeds) {
    let possible = false;
    for (let time = 0.04; time < 0.85; time += 0.02) {
      if (play('delayed-swat', seed, [time]).verdict === 'win') { possible = true; break; }
    }
    assert.equal(possible, true, `no interception for seed ${seed}`);
    assert.equal(play('delayed-swat', seed, []).verdict, 'lose');
  }
});

test('closing rules have reproducible randomness and the same simulation result at different frame rates', () => {
  for (const type of Object.keys(closingFactories)) {
    assert.deepEqual(make(type, 42).state, make(type, 42).state, `${type} is reproducible`);
    assert.notDeepEqual(make(type, 42).state, make(type, 7).state, `${type} uses its supplied random source`);
  }
  for (const [type, cue] of workflows) {
    const taps = followCue(type,42,cue);
    const slow = play(type, 42, taps, 0.047);
    const fast = play(type, 42, taps, 0.0017);
    assert.equal(slow.verdict, fast.verdict, type);
    assert.deepEqual(slow.state, fast.state, `${type}: fixed ticks remain independent of drawing rate`);
  }
});

test('closing rendering is pure and emits finite Canvas coordinates in initial, playing and result states', () => {
  const methods = new Set(['beginPath', 'moveTo', 'lineTo', 'stroke', 'strokeRect', 'fillRect', 'arc', 'closePath', 'fill']);
  const ctx = new Proxy({}, {
    get(_target, name) {
      if (methods.has(name)) return (...args) => {
        for (const arg of args) if (typeof arg === 'number') assert.ok(Number.isFinite(arg), `${String(name)} received ${arg}`);
      };
    },
    set() { return true; },
  });
  for (const type of Object.keys(closingFactories)) {
    const { game, state } = make(type);
    for (const progress of [0, 0.2, 0.6, 0.99]) {
      game.step(progress, state);
      const snapshot = structuredClone(state);
      game.draw(ctx, progress, state);
      game.draw(ctx, progress, state);
      assert.deepEqual(state, snapshot, `${type} drawing advanced or rerandomized the state`);
    }
  }
});

test('all seven demonstrations vary with layout, earn precision and tolerate ordinary input jitter', () => {
  for (const type of Object.keys(closingFactories)) {
    const patterns = new Set();
    const ordinary = new Set();
    for (let i=0; i<96; i++) {
      const seed=Math.imul(i,0x9e3779b9);
      const {game,state}=make(type,seed);
      const taps=game.demo(state);
      patterns.add(taps.map(p=>p.toFixed(2)).join(','));
      const exact=play(type,seed,taps);
      assert.equal(exact.verdict,'win',type);
      assert.ok(game.perfect(1,exact.state),type);
      for (const sign of [-1,1]) {
        const jitter=taps.map((p,j)=>p + sign*(j%2?1:-1)*0.012);
        assert.equal(play(type,seed,jitter).verdict,'win',type+' jitter '+seed);
      }

      // Also prove there is a real gap between clearing and earning precision.
      const alternatives = {
        'queue-release': [0.08,0.36,0.65],
        'bubble-squeegee': [taps[0]+0.5],
        'receipt-reel': [taps[0],0.42,0.75],
        'plank-bridge': [taps[0]+0.075],
        'cat-carton': [taps[0]+0.09],
        'fan-candles': taps.map(p=>p+0.07),
        'delayed-swat': [taps[0]+0.015],
      };
      const alternate=play(type,seed,alternatives[type]);
      if (alternate.verdict==='win' && !game.perfect(1,alternate.state)) ordinary.add(seed);
    }
    assert.ok(patterns.size>=10,type+' needs recognisably different timings');
    assert.ok(ordinary.size>0,type+' should also permit non-precise wins');
  }
});

test('a heavy pack and a headband change when the gate clears, without changing its cue', () => {
  const {game}=make('queue-release');
  const slow=game.create(()=>0), fast=game.create(()=>0.999);
  for (const s of [slow,fast]) {
    game.tap(0.1,s);
    game.step(0.25,s);
  }
  assert.match(game.hint(0.25,slow),/背包/);
  assert.match(game.hint(0.25,fast),/放一位/);
  assert.equal(game.tap(0.25,slow),'lose');
  assert.equal(game.tap(0.25,fast),null);
});

test('moving the swing phase reverses which receipt pull is safe', () => {
  const {game}=make('receipt-reel');
  const early=game.create(()=>0.999), late=game.create(()=>0);
  const at=game.demo(early)[1];
  for (const s of [early,late]) {
    game.tap(0.073,s);
    game.step(at,s);
  }
  assert.match(game.hint(at,early),/双箭头，点/);
  assert.match(game.hint(at,late),/先等/);
  for (const s of [early,late]) {
    game.tap(at,s);
    game.step(at+0.12,s);
  }
  assert.equal(early.caught,false);
  assert.equal(late.caught,true);
});
