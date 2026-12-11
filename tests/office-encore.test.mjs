import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';

function round(n,seed) {
  const {game,tier,duration}=campaignStages[n-1];
  const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
  return {game,s};
}
function trace(game,s,hit,at,t=1,view={}) {
  const ops=[];
  const ctx=new Proxy({}, {get:(obj,k)=>obj[k]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([k,...args]);
  })});
  const before=structuredClone(s);
  game.outcome(ctx,t,s,hit,at,view);
  assert.deepEqual(s,before);
  return ops;
}
const has=(ops,...prefix)=>ops.some(op=>prefix.every((v,i)=>op[i]===v));

test('only a double-star shadow carries the briefcase, on either scan and at all three stops',()=>{
  const positions=new Set();
  for (let seed=0;seed<32;seed++) {
    const {game,s}=round(6,seed);
    const x=172;
    positions.add(s.target);
    for (const precise of [true,false]) {
      const state=structuredClone(s);
      const at=game.demo(s)[0]-(precise?0:450/s.duration);
      assert.equal(tapRound(game,at,state),'win');
      assert.equal(game.perfect(at,state),precise);
      const marks=trace(game,state,true,at);
      assert.ok(has(marks,'fillRect',x+25,33,20,18),'badge stays visible');
      assert.equal(has(marks,'fillRect',x-51,49,28,18),precise);
      assert.equal(has(marks,'arc',124,44,6),!precise,'only an ordinary shift lifts the mug');
      assert.deepEqual(trace(game,state,true,at,.3,{reducedMotion:true}),marks);
      assert.ok(!has(trace(game,state,true,at,.4),'arc',124,44,6),'the badge appears first');
      assert.equal(has(trace(game,{...state,campaignPrecision:false},true,at),'fillRect',x-51,49,28,18),false);
      assert.equal(has(trace(game,state,false,at),'fillRect',x-51,49,28,18),false);
    }
  }
  assert.equal(positions.size,3);
});

test('the shortest correct vote gives matching disks wings or pushes different disks apart with boxing gloves',()=>{
  for (const seed of [0,1,3,4]) {
    const {game,s}=round(7,seed);
    const reward=s.truth ? ['moveTo',161,75] : ['fillRect',154,33,4,15];
    for (const precise of [true,false]) {
      const state=structuredClone(s);
      const count=Number(s.decision!==s.truth)+(precise?0:2);
      for(let i=0;i<count;i++) tapRound(game,s.reveal+.01+i*.02,state);
      assert.equal(game.perfect(1,state),precise);
      const marks=trace(game,state,true,1);
      assert.equal(has(marks,...reward),precise);
      const palms=s.truth ? [[182,60],[162,66]] : [[152,40],[192,40]];
      for(const [x,y] of palms) assert.equal(has(marks,'arc',x,y,6),!precise);
      assert.deepEqual(trace(game,state,true,1,.3,{reducedMotion:true}),marks);
      assert.ok(has(marks,'moveTo',s.truth?172:174,s.truth?91:20));
      assert.equal(has(trace(game,{...state,campaignPrecision:false},true,1),...reward),false);
      assert.equal(has(trace(game,state,false,1),...reward),false);
      assert.deepEqual(trace(game,state,true,1,.6),trace(game,state,true,1,.6));
    }
  }
});
