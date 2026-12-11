import test from 'node:test';
import assert from 'node:assert/strict';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

function round(n,seed) {
  const {game:g,tier,duration}=weekOneStages[n-1];
  return [g,createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed})];
}
function trace(draw) {
  const ops=[];
  draw(new Proxy({},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))}));
  return ops;
}

test('a missed cassette freezes the real clock before pointing to a playable lock or confirmation',()=>{
  const routes=new Set();
  for(let seed=0;seed<64;seed++) for(const kind of ['miss','late','confirm','bounce']) {
    const [g,s]=round(13,seed);
    routes.add(!!s.rewind);
    const playable=structuredClone(s);
    if(kind==='bounce') {
      assert.equal(tapRound(g,.01,s),null);
      assert.equal(tapRound(g,.01,playable),null);
    }
    if(kind==='late') assert.equal(tapRound(g,.99,s),null);
    if(kind==='confirm') assert.equal(tapRound(g,g.demo(s)[0],s),null);
    assert.equal(updateRound(g,1,s).verdict,'lose');
    const saved=structuredClone(s);
    const result=(t,reducedMotion=false)=>trace(c=>g.outcome(c,t,s,false,1,{reducedMotion}));
    const live=trace(c=>g.draw(c,1,s));
    assert.deepEqual(result(0),live);
    assert.deepEqual(result(.24),live);
    const final=result(1);
    assert.deepEqual(result(.6),final);
    assert.deepEqual(result(0,true),final);
    assert.ok(final.some(([op,x])=>op==='moveTo' && x===163),'hand under the centre window');
    let cue=live;
    if(kind!=='confirm') {
      assert.ok(live.some(([op,x,y,r])=>op==='arc' && x===172 && y===39 && r===10));
      const p=1-.72/s.order.length;
      cue=trace(c=>g.draw(c,p,playable));
      assert.equal(tapRound(g,p,playable),null);
      assert.equal(tapRound(g,p+.10,playable),'win');
    } else {
      assert.ok(live.some(([op,x,y])=>op==='moveTo' && x===161 && y===39));
    }
    assert.deepEqual(final.slice(0,cue.length),cue);
    assert.deepEqual(s,saved);
  }
  assert.deepEqual(routes,new Set([false,true]));
});

test('a kettle rush names the tilted lid only once it actually lifts',()=>{
  for(let seed=0;seed<32;seed++) {
    const [g,s]=round(3,seed);
    const [first,second]=s.pulses;
    const cases=[[first+.02,/第一颗/],[second-.02,/壶盖/]];
    const hold=(first+s.pulseWidth+second-.095)/2;
    if(hold>first+s.pulseWidth) cases.push([hold,/憋气/]);
    for(const [at,expected] of cases) {
      const a=structuredClone(s);
      assert.equal(tapRound(g,0,a),null);
      assert.equal(tapRound(g,at,a),'lose');
      assert.match(g.retryHint(a,at),expected);
    }
  }
});
