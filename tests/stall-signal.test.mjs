import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignDuration,campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {weekTwoGames} from '../pages/index/night-market.js';

const cart=campaignStages[20].game, cloth=campaignStages[21].game;
const make=(g,n)=>g.create(roundRandom(g.id,n));
function picture(g,s) {
  const ops=[], before=structuredClone(s);
  const c=new Proxy({}, {get:(_,op)=>(...args)=>ops.push([op,...args])});
  g.draw(c,s.tick/1200,s,{reducedMotion:true});
  assert.deepEqual(s,before);
  return ops;
}
function signal(g,s,x,y) {
  const marks=picture(g,s), result=[];
  if(marks.some(([op,a,b,w,h])=>op==='strokeRect' && a===x-14 && b===y-6 && w===28 && h===12)) result.push('wait');
  if([-10,1].every(dx=>marks.some(([op,a,b])=>op==='moveTo' && a===x+dx && b===y-8))) result.push('tap');
  if([-7,3].every(dx=>marks.some(([op,a,b,w,h])=>op==='fillRect' && a===x+dx && b===y-8 && w===4 && h===16))) result.push('stop');
  return result;
}

test('one signal changes in place from push to wait, push and stop at the nose of the cart',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(cart,seed),read=()=>signal(cart,s,172,42);
    assert.deepEqual(read(),['tap']);
    cart.tap(.1,s);
    cart.step((s.readyTick-1)/1200,s);
    assert.deepEqual(read(),['wait']);
    cart.step(s.readyTick/1200,s);
    assert.deepEqual(read(),['tap']);
    cart.tap(s.tick/1200,s);
    assert.deepEqual(read(),['stop']);
    assert.ok(cart.timeout(s) && cart.perfect(1,s));
  }
});

test('watching only the two centre arrows with reaction delay earns a clean delivery',()=>{
  const clock=campaignDuration(campaignStages[20]);
  for(let seed=0;seed<128;seed++) {
    const s=make(cart,seed);
    for(let ms=0;ms<clock;ms+=95) {
      cart.step(ms/clock,s);
      if(s.verdict) break;
      if(signal(cart,s,172,42).includes('tap')) {
        ms+=180;
        cart.tap(ms/clock,s);
      }
    }
    assert.equal(s.verdict,'win');
    assert.equal(s.taps,2);
    assert.ok(cart.perfect(1,s));
  }
});

test('the gap between cups uses the same signal, and only a real spill that can be caught asks for a third tap',()=>{
  let saves=0,stops=0;
  for(let seed=0;seed<48;seed++) for(const delay of [.055,.12,.20,.26,.31,.38]) {
    const s=make(cloth,seed),read=()=>signal(cloth,s,153,35);
    assert.deepEqual(read(),['tap']);
    cloth.tap(.1,s);
    assert.deepEqual(read(),['wait']);
    cloth.step(.1+s.reachTime+delay,s);
    if(s.verdict) continue;
    assert.deepEqual(read(),['tap']);
    cloth.tap(s.tick/1200,s);
    const miss=structuredClone(s);
    if(cloth.timeout(miss)) {
      assert.ok(!s.catchCup);
      assert.deepEqual(read(),['stop']);
      stops++;
      continue;
    }
    if(!s.catchCup) continue;
    assert.ok(miss.spilled);
    assert.deepEqual(read(),['tap']);
    assert.match(cloth.hint(0,s),/扶住/);
    for(const tick of [s.tick,miss.tick-1]) {
      const t=JSON.parse(JSON.stringify(s));
      cloth.step(tick/1200,t);
      const x=t.cups[2].x;
      cloth.tap(tick/1200,t);
      assert.deepEqual(signal(cloth,t,153,35),['stop']);
      const receipt={};
      cloth.tap(tick/1200,t,receipt);
      assert.ok(receipt.ignored);
      assert.ok(cloth.timeout(t));
      assert.equal(t.cups[2].x,x);
      assert.equal(t.taps,3);
      assert.equal(cloth.perfect(1,t),false);
      assert.match(cloth.precisionReview(1,t),/接住/);
    }
    assert.equal(cloth.tap(miss.tick/1200,s),'lose','a cup already off the edge cannot be caught');
    saves++;
  }
  assert.ok(saves>20 && stops>20);
});

test('a catch cannot create extra time, and the ranked cloth keeps its original action',()=>{
  const late=make(cloth,18);
  cloth.tap(.60,late);
  cloth.tap(.60+late.reachTime+.24,late);
  assert.ok(!late.catchCup);
  assert.equal(cloth.timeout(late),false);
  const ranked=weekTwoGames.find(g=>g.id===cloth.id),s=make(ranked,18);
  ranked.tap(.1,s); ranked.tap(.65,s);
  assert.equal(s.catchCup,undefined);
  assert.equal(s.heldCup,undefined);
});

test('a short catch holds the actual cup, resumes from the same pose, and never shows a false stop on a doomed pull',()=>{
  const s=make(cloth,16);
  cloth.tap(.1,s); cloth.tap(.1+s.reachTime+.31,s);
  const start=s.tick, end=s.holdUntil, original=structuredClone(s.cups);
  assert.ok(end>start+50);
  cloth.step(end/1200,s);
  assert.deepEqual(s.cups,original);
  const miss=structuredClone(s);
  assert.equal(cloth.timeout(miss),false);
  assert.ok(miss.tick-start>=110);
  const paused=JSON.parse(JSON.stringify(s));
  for(let tick=end;tick<miss.tick;tick++) cloth.step(tick/1200,paused);
  cloth.step((miss.tick-1)/1200,s);
  assert.deepEqual(paused,s);
  cloth.tap(s.tick/1200,s);
  assert.ok(cloth.timeout(s));
  const late=make(cloth,0);
  cloth.tap(.1,late); cloth.tap(.1+late.reachTime+.61,late);
  assert.ok(late.tooLate);
  assert.deepEqual(signal(cloth,late,153,35),[]);
  assert.match(cloth.hint(0,late),/早/);
});

test('a locked miss ends at the last touch with a clock in the same gap, never another action',()=>{
  for(const [g,a,b,x,y] of [[cart,600,994,172,42],[cloth,944,1170,153,35]]) {
    const s=make(g,1);
    g.tap(a/1200,s);
    assert.equal(g.tap(b/1200,s),'lose');
    assert.match(g.retryHint(s),/第一下|起手/);
    assert.equal(g.guideReady(b/1200,s),false);
    assert.deepEqual(signal(g,s,x,y),[]);
    const arcs=[];
    const ctx=new Proxy({arc:(...args)=>arcs.push(args)},{get:(o,k)=>o[k]??(()=>{})});
    g.outcome(ctx,.5,s,false,b/1200);
    assert.ok(arcs.some(([cx,cy,r])=>cx===x && cy===y && r===10));
  }
});

test('a slow pull that will time out still asks for the extra tug that gets it home',()=>{
  const s=make(cloth,0);
  cloth.tap(380/1200,s);
  cloth.tap(925/1200,s);
  assert.equal(cloth.timeout(structuredClone(s)),false);
  assert.deepEqual(signal(cloth,s,153,35),['tap']);
  assert.ok(cloth.guideReady(0,s) && !cloth.handsOff(0,s));
  assert.match(cloth.hint(0,s),/再抽/);
  cloth.tap(955/1200,s);
  assert.deepEqual(signal(cloth,s,153,35),['stop']);
  assert.ok(cloth.timeout(s));
});

test('an extra tug can buy time to catch a cup even when a catch alone would time out',()=>{
  const s=make(cloth,0);
  cloth.tap(.1,s);
  cloth.tap(.1+s.reachTime+.43,s);
  assert.equal(cloth.timeout(structuredClone(s)),false);
  assert.deepEqual(signal(cloth,s,153,35),['tap']);
  assert.ok(!s.catchCup);
  cloth.tap((s.tick+40)/1200,s);
  assert.ok(s.catchCup);
  cloth.tap((s.tick+40)/1200,s);
  assert.ok(cloth.timeout(s));
});
