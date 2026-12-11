import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

const cloth=campaignStages[21].game;
function rescue(s,reducedMotion=false) {
  const before=structuredClone(s), arrows=[], bars=[];
  let plate=false;
  const ctx=new Proxy({
    fillRect(x,y,w,h) {
      if(x!==139 || this.fillStyle!=='#ffffff') return;
      if(y===23 && w===28 && h===24) plate=true;
      if(y===17 && h===3) bars.push(w);
    },
    moveTo(x,y) {
      if(y===27 && this.strokeStyle==='#000000') arrows.push(x);
    }
  }, {get:(o,k)=>o[k]??(()=>{})});
  cloth.draw(ctx,s.tick/1200,s,{reducedMotion});
  assert.deepEqual(s,before);
  assert.deepEqual(arrows,plate?[143,154]:[]);
  assert.equal(bars.length,Number(plate));
  return bars[0];
}

test('only a recoverable pull inverts the arrows, counting down to the actual spill even across a held pose',()=>{
  let held=0,moving=0,safe=0,late=0;
  for(let seed=0;seed<48;seed++) for(const delay of [.055,.12,.20,.24,.26,.31,.38,.61]) {
    const s=cloth.create(roundRandom(cloth.id,seed));
    cloth.tap(.1,s);
    const p=.1+s.reachTime+delay;
    cloth.step(p,s);
    if(s.verdict) continue;
    assert.equal(rescue(s),undefined);
    cloth.tap(p,s);
    const miss=structuredClone(s);
    cloth.timeout(miss);
    if(!s.catchCup) {
      assert.equal(rescue(s),undefined);
      if(s.tooLate) late++;
      if(miss.verdict==='win') safe++;
      continue;
    }
    assert.ok(miss.spilled);
    assert.equal(rescue(miss),undefined);
    const start=s.tick,end=miss.tick;
    if(s.holdUntil>start) held++; else moving++;
    for(const tick of [start,Math.floor((start+end)/2),end-1]) {
      const t=JSON.parse(JSON.stringify(s));
      cloth.step(tick/1200,t);
      const width=Math.ceil(28*(end-tick)/(end-start));
      assert.equal(rescue(t),width);
      assert.equal(rescue(t,true),width);
      cloth.tap(tick/1200,t);
      assert.equal(rescue(t),undefined);
      assert.ok(cloth.timeout(t));
    }
  }
  assert.ok(held && moving && safe && late,JSON.stringify({held,moving,safe,late}));
});

test('a missed rescue returns to the actual playable white card before retry, even after an extra tug',()=>{
  const draw=fn=>{
    const marks=[];
    fn(new Proxy({}, {get:(o,k)=>o[k]??((...xy)=>marks.push([k,...xy]))}));
    return marks;
  };
  let checked=0;
  for(let seed=0;seed<32;seed++) for(const extra of [false,true]){
    const s=cloth.create(roundRandom(cloth.id,seed));
    cloth.tap(.1,s);
    cloth.tap(.1+s.reachTime+(extra ? .43 : .31),s);
    if(extra && !s.catchCup) cloth.tap((s.tick+40)/1200,s);
    if(!s.catchCup) continue;
    const opening=JSON.parse(JSON.stringify(s)), at=s.tick/1200;
    const playable=draw(c=>cloth.draw(c,at,opening));
    cloth.tap(at,opening);
    assert.ok(cloth.timeout(opening));
    assert.equal(cloth.timeout(s),false);
    const before=structuredClone(s);
    const frame=(t,reducedMotion=false)=>draw(c=>cloth.outcome(c,t,s,false,s.tick/1200,{resultMarked:true,reducedMotion}));
    assert.notDeepEqual(frame(0),playable);
    for(const pose of [frame(.65),frame(1),frame(0,true)]) assert.deepEqual(pose,playable);
    assert.deepEqual(s,before);
    checked++;
  }
  assert.ok(checked>=32);
});
