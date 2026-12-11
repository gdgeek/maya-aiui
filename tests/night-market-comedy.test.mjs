import assert from 'node:assert/strict';
import test from 'node:test';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';

function win(id, seed, shift = 0) {
  const game = weekTwoGames.find(g => g.id === id);
  const state = game.create(roundRandom(id, seed));
  const taps = game.demo(state).map(p => p + shift);
  let p = 0, verdict;
  while (!verdict && p < 1) {
    p = Math.min(1, p + 1/120, taps[0] ?? 1);
    verdict = updateRound(game,p,state).verdict;
    if (!verdict && p === taps[0]) verdict = tapRound(game,taps.shift(),state);
  }
  assert.equal(verdict,'win');
  function pose(t) {
    const circles = [], lines = [];
    let line;
    game.outcome({
      beginPath() { line = []; },
      moveTo(x,y) { line.push(x,y); }, lineTo(x,y) { line.push(x,y); },
      arc(x,y,r) { circles.push({x,y,r}); },
      stroke() { if (line.length) lines.push(line); },
      fill() {}, fillRect() {}, strokeRect() {},
    },t,state,true,p);
    return { circles, lines };
  }
  return { state, pose };
}

test('the hat starts at the actual impact on either side and settles on the bucket', () => {
  const sides = new Set();
  for (const shift of [-0.024,0.024]) {
    const { state:s, pose } = win('w2-cap',42,shift);
    sides.add(Math.sign(s.x-s.bucketX));
    const cap = t => pose(t).circles.find(c => c.r === 4);
    assert.deepEqual(cap(0),{x:s.x,y:s.y,r:4});
    assert.ok(cap(0.36).y < cap(1).y);
    assert.equal(cap(1).x,s.bucketX);
    assert.ok(cap(1).y < 64);
    assert.deepEqual(pose(2),pose(1));
  }
  assert.deepEqual(sides,new Set([-1,1]));
});

test('the last push reaches the cup before its three small pearls jump and crown the newcomer', () => {
  for (const seed of [0,42,20261210]) {
    const { state:s, pose } = win('w2-straw',seed);
    const large = t => pose(t).circles.find(c => c.r === 13);
    const small = t => pose(t).circles.filter(c => c.r === 4);
    assert.equal(large(0).x,72+s.plug*210);
    assert.ok(large(0.32).x > large(0).x);
    assert.deepEqual(small(0.32),small(0));
    const crown = small(1);
    assert.equal(crown.length,3);
    assert.ok(crown.every(c => c.y < large(1).y));
    assert.ok(crown[1].y < crown[0].y && crown[1].y < crown[2].y);
    assert.ok(small(0.59).every((c,i) => c.y < crown[i].y && c.y >= c.r));
  }
});

test('the bag returns the puff before the cheek swells, recoils and holds its new size', () => {
  const { pose } = win('w2-bag',42);
  const cheek = t => pose(t).circles.find(c => c.r >= 9);
  assert.deepEqual(cheek(0.25),cheek(0));
  assert.ok(cheek(0.7).x < cheek(1).x && cheek(1).x < cheek(0).x);
  assert.ok(cheek(0.7).r > cheek(1).r && cheek(1).r > cheek(0).r);
  assert.ok(cheek(0.7).x > cheek(0.7).r);
  const winks = t => pose(t).lines.some(line => line.length === 4 && line[0] === 215 && line[2] === 221);
  assert.equal(winks(0.25),false);
  assert.equal(winks(1),true);
  assert.deepEqual(pose(2),pose(1));
});
