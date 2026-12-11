import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const stage=campaignStages[21],game=stage.game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const make=seed=>game.create(roundRandom(game.id,seed));
function tug(s,a,b) {
  game.tap(a,s);
  game.tap(b,s);
  return s;
}
// The original integrator is shared with ranked play. Feed it the campaign
// state after the second tug to retain the same folds and grip.
function original(s) {
  const copy=structuredClone(s);
  delete copy.zip;
  return copy;
}

test('all three hems zip out along the original path, with unchanged cups and precision',()=>{
  const folds=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    tug(s,...game.demo(s));
    assert.equal(s.zip,s.tick);
    folds.add(s.folds);
    const slow=original(s),direct=structuredClone(s),receipt={};
    assert.match(game.hint(s.tick/1200,s),/收手/);
    game.tap((s.zip+6)/1200,s,receipt);
    assert.equal(receipt.ignored,true);
    assert.equal(s.taps,2);
    for(let n=6;!s.verdict && n<=1200-s.zip;n+=4) {
      game.step((s.zip+n)/1200,s);
      ranked.step((s.zip+n*3)/1200,slow);
      assert.equal(s.verdict,slow.verdict);
      assert.equal(s.cloth,slow.cloth);
      assert.deepEqual(s.cups,slow.cups);
    }
    assert.equal(s.verdict,'win');
    assert.equal(s.tick-s.zip,Math.ceil((slow.tick-s.zip)/3));
    assert.ok((s.tick-s.zip)*campaignDuration(stage)/1200<520);
    assert.equal(game.perfect(1,s),true);
    assert.equal(game.perfect(1,s),ranked.perfect(1,slow));
    assert.equal(game.timeout(direct),true);
    assert.deepEqual(direct,s);
  }
  assert.equal(folds.size,3);
});

test('the last possible pull works and a single tick later still runs out of time',()=>{
  for(const seed of [18,0,4]) {
    const s=make(seed),[a,b]=game.demo(s);
    const first=Math.floor(a*1200),second=Math.floor(b*1200);
    const slow=original(tug(s,a,b));
    ranked.step(1,slow);
    for(const late of [0,1]) {
      const shift=1200-slow.tick+late;
      const last=tug(make(seed),(first+shift)/1200,(second+shift)/1200);
      assert.equal(last.quickPull,true);
      assert.equal(last.zip!=null,!late);
      assert.equal(game.timeout(last),!late);
    }
  }
});

test('ranked and ordinary exits keep their speed, and the campaign stop sign protects the cups',()=>{
  const s=ranked.create(()=>.5);
  const [a,b]=ranked.demo(s);
  ranked.tap(a,s);
  ranked.tap(b,s);
  assert.equal(s.zip,undefined);
  assert.equal(ranked.step(b+.09,s),null);
  assert.equal(ranked.timeout(s),true);
  const ordinary=make(0);
  tug(ordinary,.1,.1+ordinary.reachTime+.11);
  assert.equal(ordinary.zip,undefined);
  assert.ok(ordinary.gliding);
  const fragile=tug(make(3),.1,675/1200);
  for(const initial of [ordinary,fragile]) {
    const finish=structuredClone(initial);
    assert.ok(game.timeout(finish));
    for(const tick of [initial.tick,finish.tick-1]) {
      const copy=structuredClone(initial),receipt={};
      game.tap(tick/1200,copy,receipt);
      assert.equal(receipt.ignored,true);
      assert.ok(game.timeout(copy));
      assert.deepEqual(copy,finish);
    }
  }
});

test('paused cloth, fringe and landing marks repaint identically without moving cups',()=>{
  const s=make(4);
  tug(s,...game.demo(s));
  while(42+s.cloth-s.cups[1].x<35 && !s.verdict) game.step((s.tick+1)/1200,s);
  assert.equal(s.verdict,null);
  const before=structuredClone(s);
  function draw() {
    const segments=[];
    const ctx=new Proxy({}, {get:(_,key)=>(...args)=>segments.push([key,...args])});
    game.draw(ctx,s.tick/1200,s);
    return segments;
  }
  const frame=draw();
  assert.deepEqual(draw(),frame);
  assert.deepEqual(s,before);
  assert.ok(frame.some(([op,x,y])=>op==='moveTo' && x===s.cups[1].x-17 && y===62));
  assert.ok(frame.some(([op,x,y])=>op==='lineTo' && x===39+s.cloth && y===55));
});
