import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessFlight as game } from '../pages/index/endless-flight.js';
import { drawApproach } from '../pages/index/flight-art.js';
import { bright, middle, quiet } from '../pages/index/catalog-art.js';

function paint(state, draw = drawApproach) {
  const ops = [];
  const ctx = new Proxy({}, { get(obj, key) {
    return (...args) => {
      assert.ok(args.every(Number.isFinite), String(key));
      ops.push([key, obj.fillStyle, obj.strokeStyle, ...args]);
    };
  } });
  const before = structuredClone(state);
  draw(ctx, state);
  assert.deepEqual(state, before);
  return ops;
}

test('the eight approach cells follow real beats through rest, carrier, breakup and the next sector', () => {
  const s = game.create(() => 0.23);
  const phases = new Set();
  let previous;
  for (let frame = 0; frame < 900; frame++) {
    const key = [s.sector, s.phase, s.beat].join('/');
    if (key !== previous) {
      previous = key;
      const ops = paint(s);
      if (s.hp) {
        assert.deepEqual(ops, []);
        phases.add('carrier');
      } else {
        const cells = ops.filter(([op, color,, x, y, w, h]) => op === 'fillRect' && x < 322 && w === 9);
        assert.equal(cells.length, 8);
        const passed = s.phase === 3 ? 8 : s.beat - 1;
        assert.deepEqual(cells.map(op => op[1]), cells.map((_,i) => i < passed ? middle : i === passed ? bright : quiet));
        if (s.phase === 3) {
          assert.ok(ops.some(([op]) => op === 'stroke'));
          phases.add('cleared');
        } else {
          const face = ops.find(([op,,,x,y,w]) => op === 'fillRect' && x === 325 && y === 1 && w === 15);
          assert.equal(face[1], s.beat === 8 ? bright : quiet);
          phases.add(s.sector ? 'reset' : s.beat);
        }
      }
      if (s.sector) break;
    }
    const front = s.bullets.filter(p => p.x >= 45 && p.x <= 150).sort((a,b) => a.x-b.x)[0];
    if (front?.lane === s.lane) game.tap((frame+1)/10,s);
    else game.step((frame+1)/10,s);
    assert.equal(s.ended,null);
  }
  assert.deepEqual(phases,new Set([1,2,3,4,5,6,7,8,'carrier','cleared','reset']));
});

test('practice starts directly on health and live movement advice outranks the final approach', () => {
  for (let sector=0; sector<12; sector++) {
    const s = game.create(() => 0.31);
    game.practiceBoss(s,sector);
    assert.deepEqual(paint(s),[]);
    assert.ok(paint(s,(ctx,state)=>game.draw(ctx,0,state)).some(([op,,,x,y,w]) =>
      op === 'fillRect' && x === 233 && y === 3 && w === 107));
  }
  const s = game.create(() => 0.23);
  Object.assign(s,{beat:8,phase:1,bullets:[],stars:[],noticeUntil:0,charge:6});
  assert.match(game.hint(0,s),/母舰将至.*护盾就绪/);
  s.warnLane = 1;
  assert.match(game.hint(0,s),/锁定下路/);
  s.warnLane = -1;
  s.bullets.push({shape:3,x:170});
  assert.match(game.hint(0,s),/尾弹/);
  s.starUntil = s.tick+120;
  assert.match(game.hint(0,s),/无敌/);
});

test('a high pellet stays visible in front of the strip, even if it overlaps the active cell', () => {
  const s = game.create(() => 0.23);
  s.bullets = [{x:238,y:10,shape:2,rate:1.26,wave:1}];
  const ops = paint(s,(ctx,state)=>game.draw(ctx,0,state));
  const frame = ops.findIndex(([op,color,,x,y,w])=>op==='fillRect' && color===bright && x===234 && y===3 && w===9);
  const gap = ops.findIndex(([op,color,,x,y,w])=>op==='fillRect' && color==='#080808' && x===232 && y===4 && w===18);
  const pellet = ops.findIndex(([op,,,x,y,r])=>op==='arc' && x===238 && y===10 && r===2.5);
  assert.ok(frame>=0 && gap>frame && pellet>gap);
});
