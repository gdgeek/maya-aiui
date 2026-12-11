import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[15],g=stage.game;
const make=seed=>g.create(roundRandom(g.id,seed),stage);
function paint(draw) {
  const ops=[];
  draw(new Proxy({},{
    get:(o,k)=>o[k]??((...args)=>ops.push([k,...args])),
    set(o,k,v){ops.push([k,v]);o[k]=v;return true},
  }));
  return ops;
}

test('the real contact survives the reveal and only a precise crown wears its jewel',()=>{
  const layouts=new Set();
  for(let seed=0;seed<256;seed++){
    const s=make(seed), key=[s.displayed[0],s.swap,s.swap2].join('/');
    if(layouts.has(key)) continue;
    layouts.add(key);
    for(const precise of [true,false]){
      const r=structuredClone(s),x=100+85*s.target;
      const at=g.demo(r)[0]+(precise?0:.3*(1-r.open)/3);
      const live=paint(c=>g.draw(c,at,r));
      assert.equal(tapRound(g,at,r),'win');
      const saved=structuredClone(r);
      const result=(t,reducedMotion=false)=>paint(c=>g.outcome(c,t,r,true,at,{reducedMotion}));
      assert.deepEqual(result(0),live);
      assert.deepEqual(result(.04),live);
      assert.deepEqual(result(0,true),result(1));
      assert.equal(result(1).some(([op,a,b])=>op==='moveTo' && a===x && b===30),precise);
      let last=59;
      for(const t of [.08,.15,.22,.29,.36]) {
        const edge=result(t).find(([op,a])=>op==='moveTo' && a===x-29);
        assert.ok(edge[2]<last);
        last=edge[2];
      }
      assert.deepEqual(r,saved);
    }
  }
  assert.equal(layouts.size,21);
});

test('a wrong choice stays on the actual white lid before the correction',()=>{
  const s=make(32), at=s.open+.01;
  const live=paint(c=>g.draw(c,at,s));
  assert.equal(tapRound(g,at,s),'lose');
  assert.deepEqual(paint(c=>g.outcome(c,0,s,false,at)),live);
  assert.deepEqual(paint(c=>g.outcome(c,0,s,false,at,{reducedMotion:true})),
    paint(c=>g.outcome(c,1,s,false,at)));
});

test('glasses replay the playable white lid, then hold only its reveal before retry on all routes',()=>{
  const routes=new Set();
  for(let seed=0;seed<256;seed++) {
    const layout=make(seed),key=[layout.displayed[0],layout.swap,layout.swap2].join('/');
    if(routes.has(key)) continue;
    routes.add(key);
    for(const early of [false,true]) for(const wrong of [false,true]) {
      if(wrong && !layout.target) continue;
      const s=structuredClone(layout);
      if(early) s.memoryWaitAt=.1;
      const at=wrong?s.open+.01:1;
      const live=paint(c=>g.draw(c,at,s));
      if(wrong) assert.equal(tapRound(g,at,s),'lose');
      const saved=structuredClone(s),x=100+85*s.target;
      const result=(t,reducedMotion=false)=>paint(c=>g.outcome(c,t,s,false,at,{resultMarked:true,reducedMotion}));
      if(wrong) assert.deepEqual(result(.21),live);
      else assert.ok(result(.21).some(([op,a,b,r])=>op==='arc' && a===x && b===39 && r===10));
      const playable=structuredClone(layout);
      if(early) playable.memoryWaitAt=.1;
      const press=g.demo(playable)[0];
      assert.deepEqual(result(.3),paint(c=>g.draw(c,press,playable)));
      assert.equal(tapRound(g,press,playable),'win');
      const end=result(1);
      assert.deepEqual(result(.65),end);
      assert.deepEqual(result(0,true),end);
      assert.ok(end.some(([op,a,b])=>op==='moveTo' && a===x-29 && b===16));
      assert.ok(!end.some(([op,a,b])=>op==='moveTo' && b>=66),'no route arrows');
      if(wrong) assert.ok(!end.some(([op,a,b])=>op==='moveTo' && a===94 && b===38),'no second cross');
      assert.deepEqual(s,saved);
    }
  }
  assert.equal(routes.size,21);
});
