import test from 'node:test';
import assert from 'node:assert/strict';
import { endlessDescent as game } from '../pages/index/endless-descent.js';

const create = (seed = 0.17) => game.create(() => seed, { duration: 1000 });

function landingFixture(type = 'normal') {
  const state = create();
  Object.assign(state, { x: 190, y: 30, vy: 100, grounded: null, nextY: 1e9,
    platforms: [{ id: 14, floor: 7, x: 150, y: 50, width: 100,
      spikes: type === 'spikes', type, ...(type === 'crumble' ? { age: 0 } : {}) }] });
  return state;
}

// This controller uses the same one-button action available to the player. It
// changes direction after a landing only when the next safe board lies behind
// it. A spring landing counts even while its automatic bounce is in the air.
function play(seed, targetFloor) {
  const state = create(seed);
  const taps = [];
  const types = new Set();
  const conveyors = new Set();
  let maxPlatforms = state.platforms.length;
  let time = 0;
  while (!state.ended && state.floor < targetFloor && time < 1000) {
    time = Math.round((time + 1 / 60) * 60) / 60;
    const support = state.platforms.find(platform => !platform.spikes && platform.floor === state.floor);
    const next = state.platforms.find(platform => !platform.spikes && platform.floor > state.floor);
    const desired = support && next
      ? Math.sign(next.x + next.width / 2 - support.x - support.width / 2) : state.direction;
    if (desired && desired !== state.direction) {
      taps.push(time);
      game.tap(time, state);
    } else game.step(time, state);
    maxPlatforms = Math.max(maxPlatforms, state.platforms.length);
    for (const platform of state.platforms) {
      types.add(platform.type);
      if (platform.type === 'conveyor') conveyors.add(platform.direction);
    }
  }
  return { state, time, taps, maxPlatforms, types, conveyors };
}

test('descent has a seeded opening and serializable, reproducible platform generation', () => {
  assert.deepEqual(create(), create());
  assert.notDeepEqual(create(0.2).platforms, create(0.3).platforms);
  const state = create();
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.equal(game.endless, true);
  assert.equal(game.id, 'endless-descent');
  assert.equal(game.title, '是码鸭就下100层');
  assert.equal(game.timeout(state), false);
});

test('one tap reverses automatic horizontal movement without resetting the descent', () => {
  const state = create();
  game.step(0.1, state);
  const firstX = state.x;
  assert.ok(firstX > 194);
  assert.equal(game.tap(0.1, state), null);
  assert.equal(state.direction, -1);
  game.step(0.2, state);
  assert.ok(state.x < firstX);
  assert.ok(Math.abs(state.x - 194) < 0.1);
  assert.equal(state.floor, 0);
});

test('repeated or older timestamps do not advance physics, matching a paused host clock', () => {
  const state = create();
  game.step(0.4, state);
  const saved = structuredClone(state);
  game.step(0.4, state);
  game.step(0.2, state);
  assert.deepEqual(state, saved);
  game.step(0.5, state);
  assert.equal(state.tick, 60);
});

test('a falling player lands on a safe board even across a long render interval', () => {
  const state = landingFixture();
  assert.equal(game.step(0.3, state), null);
  assert.equal(state.y, 50);
  assert.equal(state.vy, 0);
  assert.equal(state.grounded, 14);
  assert.equal(state.floor, 7);
});

test('crossing a spike board ends the attempt without awarding a descended floor', () => {
  const state = landingFixture('spikes');
  assert.equal(game.step(0.3, state), 'lose');
  assert.equal(state.ended, 'spikes');
  assert.equal(state.floor, 0);
  const saved = structuredClone(state);
  assert.equal(game.step(100, state), 'lose');
  assert.equal(game.tap(100, state), 'lose');
  assert.deepEqual(state, saved);
});

test('being carried to the ceiling or missing all boards ends the attempt', () => {
  const ceiling = create();
  Object.assign(ceiling, { x: 190, y: 24, nextY: 1e9,
    platforms: [{ id: 0, floor: 0, x: 85, y: 24, width: 245, spikes: false }] });
  assert.equal(game.step(0.2, ceiling), 'lose');
  assert.equal(ceiling.ended, 'ceiling');

  const fall = create();
  Object.assign(fall, { grounded: null, nextY: 1e9, platforms: [] });
  assert.equal(game.step(2, fall), 'lose');
  assert.equal(fall.ended, 'fall');
});

test('the opening safely demonstrates the first drop before an unattended attempt ends', () => {
  const state = create();
  assert.equal(game.step(1, state), null);
  assert.equal(state.floor, 1);
  assert.equal(game.step(3, state), 'lose');
});

test('normal one-button play can pass 100 floors and continue on different seeded courses', () => {
  for (const seed of [0.1, 0.2, 0.3, 0.4, 0.5]) {
    const { state, taps, time } = play(seed, 130);
    assert.equal(state.floor, 130, `seed ${seed}`);
    assert.equal(state.ended, null, `seed ${seed}`);
    assert.equal(game.step(time, state), null);
    assert.match(game.hint(time, state), /100层后继续/);
    assert.equal(game.summary(state), '本次下到第 130 层');
    // The first hundred floors need at most one direction change per landing,
    // while the faster pace progressively shortens the time available to act.
    assert.ok(taps.length <= 130);
    assert.ok(taps.every((time, index) => !index || time - taps[index - 1] > 0.25));
  }
});

test('identical input times yield identical physics at different render rates', () => {
  const recorded = play(0.2, 30);
  for (const fps of [24, 30, 144]) {
    const state = create(0.2);
    let tapIndex = 0;
    const frames = Math.floor(recorded.time * fps);
    for (let frame = 1; frame <= frames; frame++) {
      const time = frame / fps;
      while (tapIndex < recorded.taps.length && recorded.taps[tapIndex] <= time)
        game.tap(recorded.taps[tapIndex++], state);
      game.step(time, state);
    }
    while (tapIndex < recorded.taps.length) game.tap(recorded.taps[tapIndex++], state);
    game.step(recorded.time, state);
    assert.deepEqual(state, recorded.state, `${fps} fps`);
  }
});

test('long runs recycle platforms and keep collision geometry inside the shaft', () => {
  const { state, maxPlatforms } = play(0.37, 400);
  assert.equal(state.floor, 400);
  assert.equal(state.ended, null);
  assert.ok(maxPlatforms <= 12, `retained ${maxPlatforms} boards`);
  for (const platform of state.platforms) {
    assert.ok(platform.x >= 82);
    assert.ok(platform.x + platform.width <= 332);
    assert.ok(platform.y >= state.scroll - 10);
  }
});

test('the course introduces five board types and both conveyor directions', () => {
  const { state, types, conveyors } = play(0.2, 130);
  assert.equal(state.ended, null);
  assert.deepEqual([...types].sort(), ['conveyor', 'crumble', 'normal', 'spikes', 'spring']);
  assert.deepEqual([...conveyors].sort(), [-1, 1]);
  assert.ok(create().platforms.filter(platform => platform.floor < 3)
    .every(platform => platform.type === 'normal'));
});

test('a crumble board counts from first contact, pauses with the game, then stops supporting the player', () => {
  const state = landingFixture('crumble');
  Object.assign(state.platforms[0], { x: 90, width: 230 });
  game.step(0.2, state);
  const board = state.platforms[0];
  assert.equal(board.cracking, true);
  assert.ok(board.age > 0 && board.age < 0.1);
  const age = board.age;
  game.step(0.2, state);
  assert.equal(board.age, age);
  game.step(0.7, state);
  assert.equal(board.broken, undefined);
  game.step(1, state);
  assert.equal(board.broken, true);
  assert.equal(state.grounded, null);
  assert.ok(state.y > board.y);

  const untouched = create();
  Object.assign(untouched, { nextY: 1e9,
    platforms: [{ id: 0, floor: 0, x: 90, y: 44, width: 230, type: 'normal' },
      { id: 2, floor: 1, x: 90, y: 500, width: 230, type: 'crumble', age: 0 }] });
  game.step(1, untouched);
  assert.equal(untouched.platforms[1].age, 0);
  assert.equal(untouched.platforms[1].broken, undefined);
});

test('conveyors push in both directions while a tap can still walk against either belt', () => {
  const distance = (type, beltDirection = 0, playerDirection = 1) => {
    const state = landingFixture(type);
    Object.assign(state, { y: 50, vy: 0, grounded: 14, floor: 7, direction: playerDirection });
    Object.assign(state.platforms[0], { x: 90, width: 230, direction: beltDirection });
    game.step(0.2, state);
    return state.x - 190;
  };
  assert.ok(distance('conveyor', 1) > distance('normal'));
  assert.ok(distance('conveyor', -1) < distance('normal'));
  assert.ok(distance('conveyor', 1, -1) < 0);
  assert.ok(distance('conveyor', -1, 1) > 0);
});

test('a spring produces one light bounce then permits an ordinary landing on the same board', () => {
  const state = landingFixture('spring');
  game.step(0.2, state);
  assert.equal(state.platforms[0].bounced, true);
  assert.equal(state.grounded, null);
  assert.ok(state.vy < 0);
  assert.ok(state.y < 50);
  game.step(0.6, state);
  assert.equal(state.ended, null);
  assert.equal(state.y, 50);
  assert.equal(state.vy, 0);
  assert.equal(state.grounded, 14);
});

test('a spring immediately below the ceiling does not force a lethal bounce', () => {
  const state = landingFixture('spring');
  Object.assign(state, { y: 29, vy: 10, scroll: 5 });
  state.platforms[0].y = 30;
  game.step(0.08, state);
  assert.equal(state.ended, null);
  assert.equal(state.platforms[0].bounced, true);
  assert.equal(state.grounded, 14);
  assert.equal(state.vy, 0);
});

test('pace keeps growing with elapsed time and floors beyond the old speed ceilings', () => {
  const state = create();
  game.step(0.1, state);
  const firstPace = state.pace;
  game.step(0.2, state);
  assert.equal(state.floor, 0);
  assert.ok(state.pace > firstPace);
  assert.equal(game.pace(state), state.pace);

  const fast = create();
  const faster = create();
  fast.floor = 1000;
  faster.floor = 10000;
  game.step(1 / 120, fast);
  game.step(1 / 120, faster);
  assert.ok(fast.pace > 7);
  assert.ok(faster.pace > 60);
  assert.ok(faster.x - 194 > (fast.x - 194) * 8);
  assert.ok(faster.scroll > fast.scroll * 8);

  const slowFall = landingFixture();
  const fastFall = landingFixture();
  Object.assign(slowFall, { vy: 0 });
  Object.assign(fastFall, { vy: 0, floor: 1000 });
  game.step(1 / 120, slowFall);
  game.step(1 / 120, fastFall);
  assert.ok(fastFall.y - 30 > (slowFall.y - 30) * 20);
});

test('drawing is read-only and uses grayscale without requiring text fonts', () => {
  const state = create();
  game.step(0.5, state);
  const saved = structuredClone(state);
  const colors = [];
  const ctx = new Proxy({}, {
    get(_target, key) { return ['fillStyle', 'strokeStyle', 'lineWidth'].includes(key) ? null : () => {}; },
    set(_target, key, value) { if (key.endsWith('Style')) colors.push(value); return true; },
  });
  game.draw(ctx, 0.5, state);
  game.draw(ctx, 0.5, state);
  assert.deepEqual(state, saved);
  assert.ok(colors.length > 0);
  assert.ok(colors.every(color => /^#([0-9a-f]{2})\1\1$/i.test(color)));
});

test('the illustrated first turn follows the actual landings and leaves play open', () => {
  assert.equal(game.guide.steps.length, 2);
  const state = create();
  assert.match(game.hint(0, state), /右/);
  for (let tick = 1; tick <= 360 && state.floor < 2; tick++) {
    const t = tick / 120;
    assert.equal(game.step(t, state), null);
    if (state.floor === 1 && state.direction === 1) {
      assert.match(game.hint(t, state), /左/);
      game.tap(t, state);
    }
  }
  assert.equal(state.floor, 2);
  assert.equal(state.ended, null);
  assert.equal(game.timeout(state), false);
});

test('shaft art distinguishes all boards, reverses belts and hides broken ledges', () => {
  function frame(type, extras = {}) {
    const state = landingFixture(type);
    Object.assign(state.platforms[0], extras);
    const before = structuredClone(state), calls = [];
    const ctx = new Proxy({}, { get: (_, name) => (...args) => {
      assert.ok(args.every(Number.isFinite), String(name));
      calls.push([name, ...args]);
    } });
    game.draw(ctx, 0, state);
    assert.deepEqual(state, before);
    return JSON.stringify(calls);
  }
  const pictures = ['normal','crumble','conveyor','spring','spikes'].map(type => frame(type, {direction:1}));
  assert.equal(new Set(pictures).size, 5);
  assert.notEqual(frame('conveyor', {direction:-1}), pictures[2]);
  assert.notEqual(frame('crumble', {cracking:true, age:0.4}), pictures[1]);
  assert.equal(frame('crumble', {broken:true}), frame('normal', {y:95}));
});

test('first turn allows a half-second reaction after touchdown and still reaches floor two', () => {
  const s = create();
  while (!s.floor && !s.ended) game.step((s.tick + 1) / 120, s);
  assert.equal(s.floor, 1);
  const turn = s.tick / 120 + 0.5;
  assert.equal(game.step(turn, s), null);
  assert.equal(s.grounded, 2);
  game.tap(turn, s);
  while (s.floor < 2 && !s.ended) game.step((s.tick + 1) / 120, s);
  assert.equal(s.floor, 2);
});

test('every ten floors gives a plain landing, a full row of lamps and a new short goal', () => {
  for (const floor of [10, 20, 30, 60]) {
    const { state } = play(0.19, floor);
    const boards = state.platforms.filter(p => p.floor === floor);
    assert.deepEqual(boards.map(p => p.type), ['normal']);
    assert.match(game.hint(0, state), /十盏灯/);
    const lamps = [];
    const ctx = new Proxy({}, { get(target, key) {
      if (key === 'fillRect') return (x,y,w,h) => {
        if (x < 70 && w === 4 && y + h === 52) lamps.push(target.fillStyle);
      };
      return () => {};
    } });
    game.draw(ctx, 0, state);
    assert.equal(lamps.filter(c => c === '#ffffff').length, 10);
  }
});

test('a landing leaves one fixed impact point while the player turns and moves away', () => {
  const s = create();
  while (!s.floor && !s.ended) game.step((s.tick+1)/120,s);
  const board = s.platforms.find(p=>p.id===s.grounded);
  const impact = s.landingX;
  assert.ok(impact>=board.x && impact<=board.x+board.width);
  game.tap(s.tick/120,s);
  game.step((s.tick+14)/120,s);
  assert.equal(s.landingX,impact);
  assert.notEqual(s.x,impact);
  function blocks(state) {
    const xs = [];
    const ctx = new Proxy({}, { get: (_,key) => key==='fillRect' ? x=>xs.push(x) : ()=>{} });
    game.draw(ctx,0,state);
    return xs;
  }
  const before = structuredClone(s);
  const base = new Set(blocks({...s,landingX:null}));
  const dust = blocks(s).filter(x=>!base.has(x));
  assert.deepEqual(s,before);
  assert.ok(dust.some(x=>x<impact) && dust.some(x=>x>impact));
});

test('special board cues still work beyond the hundredth floor', () => {
  const s = landingFixture('crumble');
  Object.assign(s,{floor:103,grounded:14});
  assert.match(game.hint(0,s),/碎/);
  Object.assign(s,{grounded:null,vy:-30});
  assert.match(game.hint(0,s),/空中/);
});

test('recap distinguishes early turns, missed boards and both kinds of spikes', () => {
  const s = create();
  assert.equal(game.endHint(s),'');
  game.tap(0,s);
  game.step(4,s);
  assert.equal(s.floor,0);
  assert.match(game.endHint(s),/先别点/);
  assert.match(game.endHint({ended:'fall',floor:12}),/空中/);
  assert.match(game.endHint({ended:'ceiling',floor:1}),/顶刺/);
  assert.match(game.endHint({ended:'spikes',floor:6}),/踩到尖刺/);
});
