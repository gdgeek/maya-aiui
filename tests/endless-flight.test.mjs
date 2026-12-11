import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessFlight as game } from '../pages/index/endless-flight.js';

const create = (seed = 0.23) => game.create(() => seed, { duration: 1000 });

// Read only visible white pellets, check at 10 Hz and use normal taps.
// Wait for the preceding volley to pass before changing lanes.
function fly(seed, seconds) {
  const state = create(seed);
  const taps = [];
  const speeds = [];
  const shapes = new Set();
  let maxObjects = 0;
  let lastPhase = -1;
  for (let frame = 1; frame <= seconds * 10; frame++) {
    const time = frame / 10;
    const front = state.bullets.filter(p => p.x >= 45 && p.x <= 150)
      .sort((a, b) => a.x - b.x)[0];
    if (front?.lane === state.lane) {
      taps.push(time);
      game.tap(time, state);
    } else game.step(time, state);
    assert.equal(state.ended, null, `seed ${seed}, ${time}s`);
    assert.equal(state.invulnerable, 0, 'a clean route never needs the shield');
    if (state.phase !== lastPhase) {
      speeds.push(state.speed);
      lastPhase = state.phase;
    }
    for (const p of state.bullets) shapes.add(p.shape);
    maxObjects = Math.max(maxObjects, state.bullets.length + state.shots.length + state.drones.length + state.sparks.length);
  }
  return { state, taps, speeds, shapes, maxObjects };
}

test('first volley gives time to learn, idle play ends and the survival clock freezes', () => {
  const state = create();
  assert.equal(game.step(2, state), null);
  assert.equal(game.step(20, state), 'lose');
  assert.equal(state.seconds, 2);
  assert.equal(game.summary(state), '本次生存 2 秒');
  const saved = structuredClone(state);
  assert.equal(game.tap(21, state), 'lose');
  assert.deepEqual(state, saved);
});

test('a tap changes lanes smoothly, repeated timestamps and draws do not advance play', () => {
  const state = create();
  game.tap(0, state);
  game.step(0.08, state);
  assert.ok(state.y > 24 && state.y < 66);
  game.step(0.2, state);
  assert.equal(state.y, 66);
  const saved = structuredClone(state);
  game.step(0.2, state);
  game.step(0, state);
  assert.deepEqual(state, saved);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('ten minutes remain dodgeable with ordinary taps, rising crests, real breaks and bounded objects', () => {
  for (const seed of [0.11, 0.43, 0.95]) {
    const { state, taps, speeds, shapes, maxObjects } = fly(seed, 600);
    assert.equal(state.seconds, 600);
    assert.equal(game.timeout(state), false);
    assert.equal(state.charge, 6);
    assert.ok(state.kills > 20);
    assert.ok(state.carriers >= 10 && state.sector >= 9);
    assert.ok(state.maxHp > 36);
    assert.ok(taps.every((t, i) => !i || t - taps[i - 1] >= 0.49));
    assert.equal(shapes.size, 4);
    assert.ok(maxObjects < 40);
    assert.ok(speeds.length > 40);
    // Samples are taken at transitions, so the crest is measured on entry
    // to the break and the trough on return to cruise.
    assert.ok(speeds[3] > speeds[4]);
    assert.ok(speeds[7] > speeds[3]);
    assert.ok(Math.max(...speeds.slice(-8)) > speeds[3] * 1.5);
    assert.ok(game.pace(state) > 1.5);
  }
});

test('the sixth kill charges one shield and one entire volley consumes it', () => {
  const state = create();
  state.charge = 5;
  state.drones = [{ x: 100, y: 24, lane: 0 }];
  game.step(0.1, state);
  assert.equal(state.kills, 1);
  assert.equal(state.charge, 6);
  assert.equal(game.step(3.2, state), null);
  assert.equal(state.charge, 0);
  assert.equal(game.step(20, state), 'lose');
});

test('seed and tap times reproduce the same result across render cadences', () => {
  const { state, taps } = fly(0.55, 65);
  for (const fps of [13, 60]) {
    const replay = create(0.55);
    let index = 0;
    for (let i = 1; i <= 65 * fps; i++) {
      while (taps[index] <= i / fps) game.tap(taps[index++], replay);
      game.step(i / fps, replay);
    }
    assert.deepEqual(replay, state);
  }
});


test('the duck stays in the cockpit and only the live boss uses the avatar', () => {
  const state = create(), avatar = {};
  function render(image, fail = false) {
    const calls = [];
    const ctx = new Proxy({}, { get: (_, key) => (...args) => {
      if (key === 'drawImage' && fail) throw Error('closed');
      calls.push([key, ...args]);
    } });
    game.draw(ctx, 0, state, { avatar: image });
    return calls;
  }
  assert.deepEqual(render(avatar), render(null));
  Object.assign(state, { hp: 18, maxHp: 36 });
  const saved = structuredClone(state);
  assert.deepEqual(render(avatar, true), render(null));
  const calls = render(avatar);
  assert.deepEqual(calls.filter(([op]) => op === 'drawImage'), [['drawImage', avatar, 311, 32, 26, 26]]);
  assert.ok(calls.some(([op,x,y,w,h]) => op === 'fillRect' && x === 235 && y === 5 && w === 52 && h === 3));
  assert.deepEqual(state, saved);
});

test('boss stays until defeated, takes double damage at its weak port and gates the next round', () => {
  const s = create();
  Object.assign(s, { phase: 2, beat: 24, hp: 5, maxHp: 36, weak: 1, next: 0, bullets: [], drones: [] });
  game.step(0.01, s);
  assert.equal(s.hp, 5);
  assert.equal(s.sector, 0);
  const fire = y => {
    s.shots = [{ x: 299, y }];
    game.step((s.tick + 1) / 120, s);
  };
  fire(24); assert.equal(s.hp, 4);
  fire(66); assert.equal(s.hp, 2);
  fire(66); assert.equal(s.hp, 0);
  assert.equal(s.carriers, 1);
  assert.equal(s.pending, null);
  assert.equal(s.phase, 3);
  assert.equal(s.charge, 6);
  assert.match(game.summary(s), /母舰 1 艘/);
  game.step(3, s);
  assert.equal(s.sector, 1);
  assert.ok(s.speed > 96);
  assert.equal(s.ended, null);
});

test('stars charge two segments and clear live volleys when already shielded', () => {
  const s = create();
  s.stars.push({ x: 53, y: 24 });
  game.step(0.01, s);
  assert.equal(s.charge, 2);
  assert.ok(s.bullets.length);
  s.charge = 6;
  s.stars.push({ x: 53, y: 24 });
  game.step(0.02, s);
  assert.equal(s.charge, 6);
  assert.equal(s.bullets.length, 0);
});

test('an aimed warning stays on the original lane after the player dodges', () => {
  const s = create();
  Object.assign(s, { beat: 4, next: 0, tail: 0, bullets: [], drones: [] });
  game.step(0.01, s);
  assert.equal(s.warnLane, 0);
  assert.equal(s.bullets.length, 0);
  game.tap(0.01, s);
  game.step(0.7, s);
  assert.equal(s.lane, 1);
  assert.equal(s.warnLane, -1);
  assert.ok(s.bullets.length && s.bullets.every(p => p.lane === 0));
});

test('a star protects for exactly four seconds and its four musical bars follow the simulation clock', () => {
  const s = create();
  Object.assign(s, { next: 1e9, bullets: [], drones: [], stars: [{ x: 52, y: 24 }] });
  const hit = () => s.bullets.push({ x: 53, y: 24, lane: 0, shape: 0, spread: 0, rate: 1, wave: 9 });
  assert.equal(game.starPart(s), null);
  for (let second = 0; second < 4; second++) {
    hit();
    assert.equal(game.step(second + 1 / 120, s), null);
    assert.equal(game.starPart(s), second);
    assert.equal(s.charge, 2);
    assert.match(game.hint(second, s), /无敌/);
  }
  game.step(4, s);
  assert.equal(game.starPart(s), 3);
  hit();
  assert.equal(game.step(4 + 1 / 120, s), 'lose');
  assert.equal(game.starPart(s), null);
});

test('mixed speeds leave a real gap at the cockpit, even without stars or shields', () => {
  const rates = new Set(), drones = new Set();
  for (let seed = 0; seed < 12; seed++) {
    const s = create(seed / 12);
    let lastWave = 0, tail = -Infinity;
    for (let frame = 1; frame <= 18000; frame++) {
      // Remove pickups before contact. A shield hit would leave a flash
      // even if the charge was earned between two controller samples.
      s.stars.length = 0;
      s.charge = 0;
      const front = s.bullets.filter(p => p.x >= 45 && p.x <= 170).sort((a,b) => a.x - b.x)[0];
      // Infer danger from rendered height, including after a crossing.
      if (front && Number(front.y > 45) === s.lane) game.tap(frame / 10, s);
      else game.step(frame / 10, s);
      assert.equal(s.ended, null, 'seed ' + seed + ', frame ' + frame);
      assert.equal(s.invulnerable, 0);
      assert.equal(s.starUntil, 0);
      for (const d of s.drones) drones.add(d.rate);
      if (s.phase === 3) tail = -Infinity;
      if (s.wave === lastWave) continue;
      lastWave = s.wave;
      const wave = s.bullets.filter(p => p.wave === lastWave);
      if (!wave.length) continue;
      rates.add(wave[0].rate);
      const first = Math.min(...wave.map(p => s.distance + (p.x - 59) / p.rate));
      // Up to one 120 Hz integration tick of rounding at launch.
      assert.ok((first - tail) / 258 >= 0.58);
      tail = Math.max(...wave.map(p => s.distance + (p.x - 45) / p.rate));
    }
    assert.ok(s.carriers > 40);
  }
  assert.deepEqual([...rates].sort(), [0.74, 0.91, 1, 1.08, 1.26]);
  assert.equal(drones.size, 3);
});

function encounter(sector) {
  const s = create();
  game.practiceBoss(s, sector);
  return s;
}

function fireFirst(s) {
  for (let i = 0; i < 240 && s.pending; i++) game.step((s.tick + 1) / 120, s);
  assert.ok(s.bullets.length);
  return s.bullets;
}

test('six opening attacks have distinct warnings, trajectories and timing', () => {
  const rounds = Array.from({ length: 6 }, (_, i) => encounter(i));
  assert.deepEqual(rounds.map(s => s.bossKind), ['lock', 'beam', 'cross', 'echo', 'switch', 'mine']);
  assert.equal(new Set(rounds.map(s => game.bossTip(s))).size, 6);
  for (const [i, s] of rounds.entries()) assert.ok(game.hint(0, s).includes(game.bossNames[i]));
  const [lock, beam, cross, echo, swap] = rounds;
  const locked = lock.warnLane;
  game.tap(0, lock);
  assert.ok(fireFirst(lock).every(p => p.lane === locked && p.lane !== lock.lane));

  const ray = fireFirst(beam);
  assert.ok(ray.at(-1).x - ray[0].x >= 100);
  assert.ok(ray.slice(1).every((p, i) => p.link && p.x - ray[i].x <= 14));

  const target = cross.warnLane ? 66 : 24;
  const middle = fireFirst(cross).find(p => p.spread === 0);
  assert.ok(Math.abs(middle.y - target) > 40, 'crossing fire starts in the opposite lane');
  while (middle.x > 185) game.step((cross.tick + 1) / 120, cross);
  assert.equal(middle.y, target, 'the warning predicts the final lane');

  const pair = fireFirst(echo).filter(p => p.spread === 0);
  assert.equal(pair.length, 2);
  assert.equal(pair[0].lane, pair[1].lane);
  assert.ok(pair[1].x - pair[0].x >= 75);
  const firstLane = swap.warnLane;
  fireFirst(swap);
  while (swap.beat === 9 && !swap.ended) game.step((swap.tick + 1) / 120, swap);
  assert.equal(swap.warnLane, 1 - firstLane);
});

test('a mine takes two hits, and destroying it removes the hazard', () => {
  const s = encounter(5);
  const mine = fireFirst(s)[0];
  mine.x = 132;
  s.shots = [{ x: 129, y: mine.y }];
  game.step((s.tick + 1) / 120, s);
  assert.equal(mine.armor, 1);
  assert.ok(s.bullets.includes(mine));
  s.shots = [{ x: 128, y: mine.y }];
  game.step((s.tick + 1) / 120, s);
  assert.ok(!s.bullets.includes(mine));
  assert.equal(s.ended, null);
});

test('later bosses switch at half health, rotate pairings and never repeat across a round boundary', () => {
  const pairs = new Set();
  for (let sector = 0; sector < 30; sector++) {
    const s = encounter(sector);
    const opening = s.bossKind;
    s.hp = Math.floor(s.maxHp / 2);
    s.next = 0;
    s.pending = null;
    game.step(1 / 120, s);
    if (sector < 6) assert.equal(s.bossKind, opening);
    else {
      assert.notEqual(s.bossKind, opening);
      pairs.add(opening + '/' + s.bossKind);
    }
    assert.notEqual(s.bossKind, encounter(sector + 1).bossKind);
  }
  assert.equal(pairs.size, 24);
});

test('opening cues change from switch to hold, and wait for the first tail', () => {
  const s = create();
  assert.match(game.hint(0, s), /点一下去下路/);
  game.tap(1, s);
  game.step(2.8, s);
  assert.match(game.hint(2.8, s), /留在下路/);
  game.step(3.2, s);
  assert.match(game.hint(3.2, s), /点一下去上路/);
});

function closePass(s, wave, distance = 24) {
  s.next = 1e8;
  s.drones.length = 0;
  s.bullets = [distance, distance + 7].map(dx => ({
    x: 52 + dx, lane: s.lane, y: s.y, rate: 1, shape: 3, spread: 0, wave,
  }));
  game.tap(s.tick / 120, s);
  game.step(s.tick / 120 + 0.8, s);
  assert.equal(s.ended, null);
}

test('three close dodges earn a catchable star, once per volley, without changing score or shield', () => {
  const s = create();
  closePass(s, 1);
  assert.equal(s.dodges, 1);
  assert.match(game.hint(0, s), /险避/);
  closePass(s, 2);
  assert.equal(s.dodges, 2);
  closePass(s, 3);
  assert.equal(s.dodges, 0);
  assert.equal(s.stars.length, 1);
  assert.equal(s.stars[0].y, s.y);
  assert.equal(s.charge, 0);
  assert.equal(s.starUntil, 0);
  game.step(s.tick / 120 + 1.5, s);
  assert.equal(s.charge, 2);
  assert.ok(s.starUntil > s.tick);
});

test('early switches, protected passes and mid-turn input spam cannot farm dodge diamonds', () => {
  const s = create();
  closePass(s, 1, 60);
  assert.equal(s.dodges, 0);
  s.starUntil = s.tick + 120;
  closePass(s, 2);
  assert.equal(s.dodges, 0);
  s.starUntil = 0;
  const now = s.tick / 120;
  game.tap(now, s);
  game.tap(now + 0.05, s);
  closePass(s, 3);
  assert.equal(s.dodges, 0);
});

function picture(s) {
  const calls = [];
  const before = structuredClone(s);
  const ctx = new Proxy({}, { get(target,key) {
    return (...args)=>{
      assert.ok(args.every(Number.isFinite),String(key));
      calls.push([key,target.strokeStyle,target.fillStyle,...args]);
    };
  } });
  game.draw(ctx,0,s);
  assert.deepEqual(s,before);
  return calls;
}

test('a tap lights the intended lane before the first motion tick, including a rapid reversal', () => {
  const s = create();
  const before = picture(s);
  game.tap(0,s);
  assert.equal(s.y,24);
  assert.notDeepEqual(picture(s),before);
  game.tap(0,s);
  assert.deepEqual(picture(s),before);
});

test('an actual close pass sends a short-lived diamond from the vacated lane', () => {
  const s = create();
  Object.assign(s, { next:1e8, drones:[], bullets:[{x:76,lane:0,y:24,rate:1,shape:3,spread:0,wave:1}] });
  game.tap(0,s);
  game.step(0.36,s);
  assert.equal(s.dodgeLane,0);
  assert.notDeepEqual(picture(s),picture({...s,dodgeLane:null}));
  game.step(0.8,s);
  assert.deepEqual(picture(s),picture({...s,dodgeLane:null}));
});

test('weak hits shed two chips and the escape pod animates only during the quiet interval', () => {
  const s = create();
  Object.assign(s,{phase:2,beat:24,hp:3,maxHp:36,weak:1,next:1e8,bullets:[],drones:[],shots:[{x:299,y:66}]});
  game.step(0.05,s);
  assert.equal(s.lastDamage,2);
  assert.notDeepEqual(picture(s),picture({...s,lastDamage:1}));
  s.shots=[{x:299,y:24}];
  game.step(0.55,s);
  assert.equal(s.phase,3);
  assert.equal(s.lastDamage,1);
  assert.notDeepEqual(picture(s),picture({...s,breakupAt:-120}));
  game.step(1.1,s);
  assert.deepEqual(picture(s),picture({...s,breakupAt:-120}));
});

test('recap uses the fatal pellet even during a reversal and ignores a shielded hit', () => {
  const s = create();
  assert.equal(game.endHint(s),'');
  game.step(4,s);
  assert.equal(s.impact.wave,1);
  assert.ok(s.wave > s.impact.wave);
  assert.match(game.endHint(s),/去下路/);

  // Reach the first train without taking damage. Put a trailing pellet at
  // the cockpit while the destination and the latest warning disagree.
  const train = create();
  train.starUntil = 2000;
  while (train.wave<4 && train.tick<2000) game.step((train.tick+1)/120,train);
  const pellet = train.bullets.find(p => p.shape===3 && p.trailer);
  assert.ok(pellet);
  train.starUntil = 0;
  train.charge = 0;
  train.bullets = [pellet];
  train.y = pellet.lane ? 66 : 24;
  train.lane = train.warnLane = 1-pellet.lane;
  pellet.x = 53;
  const protectedRun = structuredClone(train);
  protectedRun.charge = 6;
  game.step((protectedRun.tick+1)/120,protectedRun);
  assert.ok(protectedRun.invulnerable > 0);
  assert.equal(game.endHint(protectedRun),'');
  assert.equal(game.step((train.tick+1)/120,train),'lose');
  assert.equal(train.impact.lane,pellet.lane);
  assert.match(game.endHint(train),/尾弹/);
  for (const [kind,tip] of [['beam',/光束/],['echo',/第二波/],['mine',/雷/],['cross',/弯弹/],['lock',/锁定/]]) {
    assert.match(game.endHint({ended:'hit',impact:{kind}}),tip);
  }
});
