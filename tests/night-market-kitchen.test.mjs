import test from 'node:test';
import assert from 'node:assert/strict';
import { kitchenFactories } from '../pages/index/night-market-kitchen.js';

const types = Object.keys(kitchenFactories);
function random(seed) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 2 ** 32; };
}
function gameFor(type) {
  return kitchenFactories[type]({ id: `market-${type}`, type, title: type,
    duration: ['bowl-stack', 'rain-shield'].includes(type) ? 7000 : ['rice-cut', 'straw-clear'].includes(type) ? 6200 : 6500, params: {} });
}

// Controllers use only the moving objects visible to the player and the same
// global single-tap action. They never mutate game state to force a victory.
function play(type, seed = 17) {
  const game = gameFor(type);
  const state = game.create(random(seed));
  const taps = [];
  for (let tick = 0; tick <= 1200 && !state.verdict; tick++) {
    const p = tick / 1200;
    const priorX = state.brushX;
    game.step(p, state);
    let tap = false;
    if (type === 'rice-cut') tap = !state.chopping && state.seams.some((x, i) => !state.cuts.includes(i) && Math.abs(x - state.knifeX) < 5);
    if (type === 'pan-scrub' && p > state.downUntil) {
      const direction = Math.sign(state.brushX-priorX);
      tap = state.stains.some(v => !v.clean && Math.abs(v.x-state.brushX)<6 &&
        !state.stains.some(w => !w.clean && direction*(w.x-v.x)<0 && Math.abs(w.x-v.x)<30));
    }
    if (type === 'straw-clear') tap = taps.length < 4 && p >= 0.06 + taps.length * 0.18;
    if (type === 'bag-inflate') tap = taps.length < 4 && p >= 0.08 + taps.length * 0.16;
    if (type === 'bowl-stack' && !state.falling) {
      const support = state.bowls.at(-1);
      const flight = Math.sqrt(2 * (support.y - 10 - state.bowl.y) / 320);
      tap = Math.abs(state.bowl.x + state.bowl.vx * flight - support.x) < 5;
    }
    if (type === 'rain-shield' && taps.length<2) {
      const drop = state.drops[taps.length];
      tap = drop.status==='shielded' && p-drop.hitAt>=0.04;
    }
    if (tap && !state.verdict) { taps.push(p); game.tap(p, state); }
  }
  return { game, state, taps };
}

for (const type of types) {
  test(`${type}: a player can win seeded layouts with at most four separated single taps`, () => {
    for (const seed of [1, 9, 17, 68, 123, 2026, 76423, 0xffffffff]) {
      const { game, state, taps } = play(type, seed);
      assert.equal(game.timeout(state), true, `${type} seed ${seed}: ${state.reason}`);
      assert.ok(taps.length > 0 && taps.length <= 4);
      for (let index = 1; index < taps.length; index++) {
        assert.ok((taps[index] - taps[index - 1]) * state.duration >= 400, `${type} must not require double taps`);
      }
    }
  });

  test(`${type}: seeds reproduce state and change the physical layout`, () => {
    const game = gameFor(type);
    assert.deepEqual(game.create(random(17)), game.create(random(17)));
    assert.notDeepEqual(game.create(random(17)), game.create(random(12345678)));
  });

  test(`${type}: sparse host frames and paused clocks preserve the same simulation`, () => {
    const { game, state, taps } = play(type);
    const sparse = game.create(random(17));
    for (const p of taps) game.tap(p, sparse);
    game.step(1, sparse);
    assert.deepEqual(sparse, state);
    const paused = structuredClone(sparse);
    game.step(0.2, sparse);
    game.step(0.1, sparse);
    assert.deepEqual(sparse, paused);
  });

  test(`${type}: drawing is a finite pure projection of state`, () => {
    const game = gameFor(type);
    const state = game.create(random(17));
    game.step(0.2, state);
    const saved = structuredClone(state);
    const ctx = new Proxy({}, { get(_object, key) {
      if (key === 'canvas') return { width: 344, height: 91 };
      return (...args) => { for (const arg of args) if (typeof arg === 'number') assert.ok(Number.isFinite(arg)); };
    }, set() { return true; } });
    game.draw(ctx, 0.2, state);
    game.draw(ctx, 0.9, state);
    game.draw(ctx, 0.2, state);
    assert.deepEqual(state, saved);
  });
}

test('rice-cut: cutting the body leaves a visible damaged piece and loses', () => {
  const game = gameFor('rice-cut'); const state = game.create(random(17));
  assert.equal(game.tap(0.01, state), null);
  assert.equal(state.pieces.length, 1);
  assert.equal(game.step(0.1, state), 'lose');
  assert.equal(state.reason, 'body-cut');
  assert.equal(state.cuts.length, 0);
  assert.ok(Number.isFinite(state.cutX));
});

test('pan-scrub: a single stroke cannot remove all the soot', () => {
  const game = gameFor('pan-scrub'); const state = game.create(random(17));
  game.tap(0.065, state);
  assert.equal(game.timeout(state), false);
  assert.ok(state.stains.some(stain => stain.clean));
  assert.ok(state.stains.some(stain => !stain.clean));
  assert.equal(state.reason, 'soot-left');
});

test('straw-clear: a premature tap during recoil does not punish the player', () => {
  const game = gameFor('straw-clear'); const state = game.create(random(17));
  game.tap(0.06,state);
  game.step(0.13,state);
  assert.match(game.hint(0.13,state), /等/);
  const before=structuredClone(state);
  assert.equal(game.tap(0.13,state),null);
  assert.deepEqual(state,before);
  game.tap(0.30,state);
  assert.equal(game.timeout(state),true);
});

test('straw-clear: no force leaves a physical blockage in the straw', () => {
  const game = gameFor('straw-clear'); const state = game.create(random(17));
  assert.equal(game.timeout(state), false);
  assert.equal(state.reason, 'still-blocked');
  assert.ok(state.plug < 0.91);
});

test('bag-inflate: too many closely spaced puffs burst the bag', () => {
  const game = gameFor('bag-inflate'); const state = game.create(random(17));
  for (const p of [0.10, 0.17, 0.24, 0.31]) game.tap(p, state);
  assert.equal(state.verdict, 'lose');
  assert.equal(state.reason, 'bag-burst');
  assert.ok(state.pressure > 1.10);
});

test('bag-inflate: one puff leaks away while the bag mouth remains glued', () => {
  const game = gameFor('bag-inflate'); const state = game.create(random(17));
  game.tap(0.1, state);
  assert.equal(game.timeout(state), false);
  assert.ok(state.adhesion > 0.025);
  assert.equal(state.reason, 'mouth-stuck');
});

test('bowl-stack: releasing off-center loses only when the falling bowl lands', () => {
  const game = gameFor('bowl-stack'); const state = game.create(random(17));
  assert.equal(game.tap(0.01, state), null);
  assert.equal(state.falling, true);
  assert.equal(state.verdict, null);
  assert.equal(game.step(0.3, state), 'lose');
  assert.equal(state.reason, 'stack-tipped');
  assert.equal(state.placed, 0);
});

test('rain-shield: a missed rain line extinguishes the exposed charcoal', () => {
  const game = gameFor('rain-shield'); const state = game.create(random(17));
  assert.equal(game.step(1, state), 'lose');
  assert.equal(state.reason, 'coal-wet');
  assert.ok(state.drops.some(drop => drop.status === 'coal'));
});

test('all six demonstrations replay through ordinary inputs and leave the live round untouched', () => {
  for (const type of types) {
    const game = gameFor(type);
    for (let i=0; i<100; i++) {
      const state = game.create(random(Math.imul(i,0x9e3779b9)));
      const before = structuredClone(state);
      const taps = game.demo(state);
      assert.deepEqual(state,before);
      assert.ok(game.hint(0,state));
      for (const [index,p] of taps.entries()) {
        assert.ok(p>0 && p<1 && (!index || (p-taps[index-1])*state.duration>=400));
        game.tap(p,state);
      }
      assert.equal(game.timeout(state),true, type+' seed '+i);
    }
  }
});

test('each kitchen skill has a real ordinary win below its precision target', () => {
  // Same seed throughout. Brush a third time, push after the double arrow,
  // overfill a little, or catch off-centre. All must still be allowed to pass.
  const ordinary = {
    'rice-cut': [0.143,0.34],
    'pan-scrub': [0.16,0.4,0.76],
    'straw-clear': [0.06,0.35],
    'bag-inflate': [0.08,0.28,0.41],
    'bowl-stack': [0.283,0.558],
    'rain-shield': [0.36,0.63],
  };
  for (const type of types) {
    const game = gameFor(type), state = game.create(random(17));
    for (const at of ordinary[type]) game.tap(at,state);
    assert.equal(game.timeout(state),true,type);
    assert.equal(game.perfect(1,state),false,type);
  }
});

test('kitchen demonstrations adapt to visible layouts and stay precise at random extremes', () => {
  for (const type of types) {
    const game = gameFor(type), plans = new Set();
    for (let mask=0; mask<64; mask++) {
      let bit=0;
      const state=game.create(() => mask & (1<<bit++) ? 0.999999 : 0);
      const plan=game.demo(state);
      plans.add(plan.map(p=>p.toFixed(2)).join(','));
      for (const [i,at] of plan.entries()) {
        assert.ok(at>0 && at<1 && (!i || (at-plan[i-1])*state.duration>=400),type);
        assert.equal(game.step(at,state),null,type);
        game.tap(at,state);
      }
      assert.equal(game.timeout(state),true,type);
      assert.equal(game.perfect(1,state),true,type+' mask '+mask);
    }
    assert.ok(plans.size>=2,type);
  }
});

test('the double arrow expires without locking out a slower pearl push', () => {
  const game=gameFor('straw-clear'), state=game.create(random(17));
  game.tap(0.06,state);
  game.step(0.23,state);
  assert.match(game.hint(0.23,state),/双箭头/);
  game.step(0.35,state);
  assert.doesNotMatch(game.hint(0.35,state),/双箭头/);
  game.tap(0.35,state);
  assert.equal(game.timeout(state),true);
  assert.equal(game.perfect(1,state),false);
});

test('sugar rims predict the required push count even with alternating 80 ms timing errors', () => {
  const game = gameFor('straw-clear');
  const counts = new Set();
  for (let i=0; i<128; i++) {
    const seed = Math.imul(i,0x9e3779b9);
    const original = game.create(random(seed));
    const plan = game.demo(original);
    assert.equal(plan.length,original.crust>0.65 ? 3 : 2);
    counts.add(plan.length);
    for (const sign of [-1,1]) {
      const state = game.create(random(seed));
      for (const [index,at] of plan.entries()) {
        game.tap(at+sign*(index%2 ? -80 : 80)/state.duration,state);
      }
      assert.equal(game.timeout(state),true,'seed '+seed);
    }
  }
  assert.deepEqual(counts,new Set([2,3]));
});

test('bowl rim marks track the support and clip to the real balance limit', () => {
  const game=gameFor('bowl-stack');
  function paths(s) {
    const lines=[];
    const ctx=new Proxy({
      moveTo(x,y){lines.push([x,y]);},
      lineTo(x,y){lines.at(-1).push(x,y);},
    },{get:(obj,key)=>obj[key]??(()=>{})});
    const before=structuredClone(s);
    game.draw(ctx,0,s);
    assert.deepEqual(s,before);
    return lines;
  }
  const s=game.create(random(17)), base=s.bowls[0].x;
  assert.ok(paths(s).some(p=>p.length===8 && p[0]===base-23 && p[4]===base+23));
  // At +22 the second bowl can land at most 6 px farther right:
  // (22 + 28) / 2 is the maximum legal centre-of-mass offset.
  s.bowls.push({x:base+22,y:65,width:60});
  s.placed=1;
  s.bowl.width=51;
  const marks=paths(s);
  assert.ok(marks.some(p=>p.length===8 && p[0]===base+22-18.525 && p[4]===base+28));
  assert.ok(marks.some(p=>p.length===4 && p[0]===base+12 && p[2]===base+28));
  for (const [offset,expected] of [[27.9,'win'],[28.1,'lose'],[3.6,'win'],[3.4,'lose']]) {
    const shot=structuredClone(s);
    Object.assign(shot.bowl,{x:base+offset,vx:0,vy:0});
    game.tap(0,shot);
    assert.equal(game.step(0.2,shot),expected);
    assert.ok(!paths(shot).some(p=>p.length===8 && p[4]===base+28));
  }
});

test('the bowl arrow predicts the actual contact tick and disappears during the fall', () => {
  const game=gameFor('bowl-stack');
  for (let seed=0;seed<32;seed++) {
    const s=game.create(random(seed));
    for (const at of game.demo(s)) {
      game.step(at,s);
      const y=s.bowls.at(-1).y-36;
      const arrows=[];
      const ctx=new Proxy({moveTo(x,v){if(v===y) arrows.push(x);}},
        {get:(obj,key)=>obj[key]??(()=>{})});
      game.draw(ctx,at,s);
      const [landing]=arrows.splice(0);
      game.tap(at,s);
      game.draw(ctx,at,s);
      assert.deepEqual(arrows,[]);
      game.step(at+0.1,s);
      assert.ok(Math.abs(s.bowls.at(-1).x-landing)<1e-6);
    }
  }
});
