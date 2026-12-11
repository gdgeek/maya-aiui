import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const pan=campaignStages[27].game;
const fresh=(seed,g=pan)=>g.create(roundRandom(g.id,seed));

function frame(s,t,still=false,g=pan) {
  const before=structuredClone(s),marks=[];
  const c=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([k,...args]);
  })});
  g.outcome(c,t,s,true,1,{reducedMotion:still});
  assert.deepEqual(s,before);
  return marks;
}

test('polish order leads the reflection, even on the same layout played the other way round',()=>{
  for(const [plan,side] of [[pan.demo(fresh(0)),-1],[[.31,.63],1]]) {
    const s=fresh(0);
    pan.tap(plan[0],s);
    pan.step(plan[1],s);
    assert.ok(s.stains.every(v=>v.clean===(Math.sign(v.x-193)===side)));
    pan.tap(plan[1],s);
    assert.equal(pan.step(1,s),'win');
    assert.equal(pan.perfect(1,s),true);
    const early=frame(s,.35);
    const faces=early.filter(([op,x,y,r])=>op==='arc' && r>8);
    assert.deepEqual(faces.map(([,x])=>x),[193+48*side]);
    const eyes=t=>frame(s,t).filter(([op,x,y,r])=>op==='arc' && r===3).map(([,x])=>x);
    assert.deepEqual(eyes(.2),[185+4*side,201+4*side]);
    assert.deepEqual(eyes(.5),[185-4*side,201-4*side]);
  }
});

test('each brush motion earns a distinct hat above the duck, only on a precise campaign clear',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=fresh(seed), [a,b]=pan.demo(s);
    for(const p of [a,b]) pan.tap(p,s);
    assert.equal(pan.step(1,s),'win');
    const end=frame(s,1);
    assert.deepEqual(frame(s,.05,true),end);
    const foam=end.some(([op,x,y,r])=>op==='arc' && x===193 && y===17 && r===12);
    const crown=end.some(([op,x,y])=>op==='lineTo' && x===193 && y===7);
    const cap=end.some(([op,x,y,r])=>op==='arc' && Math.abs(x-193)===22 && y===24 && r===4);
    const variant=pan.replayVariant(s);
    assert.deepEqual([cap,crown,foam],[0,1,2].map(n=>variant===n));
    seen.add(variant);
    const ordinary=fresh(seed);
    for(const p of [a,a+.01,b]) pan.tap(p,ordinary);
    assert.equal(pan.step(1,ordinary),'win');
    assert.ok(!band(frame(ordinary,1)));
  }
  assert.equal(seen.size,3);
  const ranked=weekTwoGames.find(g=>g.id===pan.id),s=fresh(0,ranked);
  for(const p of ranked.demo(s)) ranked.tap(p,s);
  assert.equal(ranked.step(1,s),'win');
  assert.ok(!band(frame(s,1,false,ranked)));
});

function band(marks) {
  return marks.some(([op,x,y,w,h])=>op==='fillRect' && x===177 && y===31 && w===32 && h===4);
}

test('on an ordinary clear the last duck blows a kiss to the raised wing, including with borrowed shades',()=>{
  for(const [seed,d] of [[0,-1],[3,1]]) {
    const s=fresh(seed);
    for(const p of seed?[.015,...pan.demo(s)]:[.31,.32,.63]) pan.tap(p,s);
    assert.equal(pan.step(1,s),'win');
    assert.equal(pan.perfect(1,s),false);
    assert.equal(Math.sign(s.brushX-193),d);
    for(const shadesSide of [null,-1,1]) {
      const actor={...s,shadesSide};
      const final=frame(actor,1);
      assert.deepEqual(frame(actor,0,true),final);
      const wing=marks=>marks.some(([op,x,y])=>op==='lineTo' && x===193+d*29 && y===38);
      assert.ok(!wing(frame(actor,.5)) && wing(final));
      assert.ok(final.some(([op,x,y])=>op==='moveTo' && x===193+d*26 && y===34));
      assert.ok(final.some(([op,x,y,r])=>op==='arc' && x===193+d*43 && y===52 && r===2));
      if(!shadesSide) assert.ok(final.some(([op,x,y])=>op==='lineTo' && x===193+d*8 && y===44));
    }
  }
});
