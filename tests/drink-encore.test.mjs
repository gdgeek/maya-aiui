import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const pipe=weekOneStages[7], coffee=weekOneStages[8];
function start({game,tier,duration},seed) {
  return createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed,difficulty:tier/2});
}
function finish(game,s,plan) {
  for(const p of plan) {
    assert.equal(updateRound(game,p,s).verdict,null);
    assert.equal(tapRound(game,p,s) ?? null,null);
  }
  if(s.serveAt!=null && !s.pours?.[1]) updateRound(game,s.serveAt+.18,s);
  assert.equal(updateRound(game,s.solvedAt+.1,s).verdict,'win');
}
function trace(draw) {
  const ops=[];
  const ctx=new Proxy({}, {get:(target,k)=>target[k] ?? ((...args)=>{
    assert.ok(args.every(Number.isFinite),String(k));
    ops.push([k,...args]);
  })});
  draw(ctx);
  return ops;
}
function stars(stage,state) {
  const before=structuredClone(state);
  let marks;
  for (const t of [0,.19,.48,.63,.78,1]) {
    marks=trace(c=>stage.game.outcome(c,t,state,true,state.solvedAt));
    assert.deepEqual(state,before);
    assert.deepEqual(trace(c=>stage.game.outcome(c,t,state,true,state.solvedAt)),marks);
  }
  return marks.filter(([op,,,w,h])=>op==='fillRect' && w===13 && h===1).map(([,x])=>x+6);
}

test('the magician counts real pipe turns on either side and a dim last turn still earns an ordinary clear',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(pipe,seed), plan=pipe.game.demo(s);
    finish(pipe.game,s,plan);
    assert.ok(pipe.game.perfect(1,s));
    const trail=stars(pipe,s);
    assert.equal(trail.length,plan.length);
    seen.add(Math.sign(trail[0]-172)*plan.length);
    const ordinary=start(pipe,seed);
    // Half a pressure period later the connection is legal but no longer starred.
    finish(pipe.game,ordinary,[...plan.slice(0,-1),plan.at(-1)+950/s.duration]);
    assert.equal(pipe.game.perfect(1,ordinary),false);
    assert.deepEqual(stars(pipe,ordinary),[]);
  }
  assert.equal(seen.size,6);
});

test('chef raises only the wings corresponding to actual pours, including empty orders',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(coffee,seed), plan=coffee.game.demo(s);
    const expected=s.plan.flatMap((v,i)=>v!==s.lamps[i]?[i]:[]);
    finish(coffee.game,s,plan);
    const marks=stars(coffee,s);
    if(!expected.length) assert.deepEqual(marks,[172]);
    const wings=marks.filter(x=>x!==172).map(x=>Number(x>172));
    assert.deepEqual(wings,expected);
    seen.add(wings.join('/'));
    const ordinary=start(coffee,seed);
    finish(coffee.game,ordinary,[.01,...plan]);
    assert.deepEqual(stars(coffee,ordinary),[]);
  }
  assert.deepEqual(seen,new Set(['','0','1','0/1']));
});

test('the turn echo respects actual time, reduced motion and the ranked renderer',()=>{
  const s=start(pipe,3), p=.12;
  tapRound(pipe.game,p,s);
  const frame=(age,duration,reducedMotion)=>trace(c=>pipe.game.draw(c,p+age/duration,s,{duration,reducedMotion}));
  const ticks=ops=>ops.filter(([op,x,y])=>op==='moveTo' && Math.abs(x-172)===20 && Math.abs(y-40)===20);
  for(const duration of [s.duration,2*s.duration]) {
    assert.equal(ticks(frame(110,duration,false)).length,4);
    assert.equal(ticks(frame(110,duration,true)).length,0);
    assert.equal(ticks(frame(230,duration,false)).length,0);
  }
  for(const stage of [pipe,coffee]) {
    const base=stage.chapter.games.find(g=>g.id===stage.game.id);
    const game=sprintGamePresentation(base,stage);
    const ranked={...stage,game}, state=start(ranked,7);
    assert.equal(game.observeTap,undefined);
    assert.equal(state.campaignPrecision,undefined);
    assert.deepEqual(stars(ranked,state),[]);
  }
});

test('both guests pop up on ordinary and clean orders, only the full drinks grow curls, and reduced motion keeps the whole reveal',()=>{
  const pairs=new Set();
  for(let seed=0;seed<32;seed++) for(const clean of [false,true]) {
    const s=start(coffee,seed), plan=coffee.game.demo(s);
    finish(coffee.game,s,clean?plan:[.01,...plan]);
    const before=structuredClone(s);
    const frame=(t,reducedMotion=false)=>trace(c=>coffee.game.outcome(c,t,s,true,s.solvedAt,{reducedMotion}));
    const last=frame(1);
    assert.deepEqual(frame(0),trace(c=>coffee.game.draw(c,s.solvedAt,s)));
    for(const t of [0,.41,.62,.81,1]) assert.deepEqual(frame(t,true),last);
    const heads=ops=>ops.filter(([op,,,r])=>op==='arc' && r===19);
    assert.equal(heads(frame(.41)).length,0);
    assert.equal(heads(last).length,clean?3:2);
    const whiskers=last.filter(([op,,,r])=>op==='arc' && r===6);
    for(let i=0;i<2;i++) {
      assert.equal(whiskers.filter(([,x])=>Number(x>172)===i).length,s.lamps[i]?2:0);
    }
    pairs.add(s.lamps.join());
    assert.deepEqual(s,before);
  }
  assert.equal(pairs.size,4);
});

test('the bath faces the joint on both layouts, stays out of play and settles in still mode',()=>{
  const sides=new Set();
  for(let seed=0;seed<32;seed++) {
    const s=start(pipe,seed), plan=pipe.game.demo(s);
    plan[plan.length-1]+=950/s.duration;
    finish(pipe.game,s,plan);
    const before=structuredClone(s);
    const frame=(p,still=false)=>trace(c=>pipe.game.outcome(c,p,s,true,s.solvedAt,{reducedMotion:still}));
    const duck=ops=>ops.some(([op,x,y,r])=>op==='arc' && x===6 && y===26 && r===15);
    assert.equal(duck(trace(c=>pipe.game.draw(c,s.solvedAt,s))),false);
    assert.equal(duck(frame(0)),false);
    const last=frame(1);
    assert.ok(duck(last));
    assert.deepEqual(frame(0,true),last);
    const side=s.target<2?1:-1;
    assert.ok(last.some(([op,x,y])=>op==='translate' && x===172+side*68 && y===0));
    assert.ok(last.some(([op,x,y])=>op==='scale' && x===-side && y===1));
    sides.add(side);
    assert.deepEqual(s,before);
  }
  assert.equal(sides.size,2);
});
