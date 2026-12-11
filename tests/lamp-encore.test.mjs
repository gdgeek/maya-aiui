import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[17], {game:g,tier,duration}=stage;
const make=(seed,game=g)=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});

function picture(s,draw) {
  const saved=structuredClone(s), marks=[];
  draw(new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }}));
  assert.deepEqual(s,saved);
  return (...args)=>marks.some(mark=>args.every((v,i)=>mark[i]===v));
}

test('only the lamps actually repaired take the stage, and a stray tap keeps the ordinary night shift',()=>{
  const layouts=new Set();
  for(let seed=0;seed<128;seed++) for(const clean of [true,false]) {
    const s=make(seed), taps=g.demo(s);
    const repaired=s.answer.map((v,i)=>v!==s.original[i]);
    layouts.add(repaired.join());
    if(!clean) tapRound(g,.01,s);
    for(const p of taps) {
      assert.equal(updateRound(g,p,s).verdict,null);
      tapRound(g,p,s);
    }
    const at=Math.min(1,taps.at(-1)+351/duration);
    assert.equal(updateRound(g,at,s).verdict,'win');
    assert.equal(g.perfect(at,s),clean);
    const has=picture(s,c=>g.outcome(c,1,s,true,at,{reducedMotion:true}));
    for(const [i,x] of [100,185,270].entries()) {
      const solo=clean && repaired[i];
      assert.equal(has('fillRect',x-12,37,24,2),solo,'sunglasses');
      assert.equal(has('fillRect',x-12,62,23,11),solo,'guitar');
      assert.ok(has('arc',x,43,s.answer[i]?6:12),'the copied light remains legible');
      assert.ok(has('arc',x,12,8),'the original falls asleep');
    }
  }
  assert.equal(layouts.size,6);
});

test('a bad touch shows undo while the same column is live, then its check leaves with the frame',()=>{
  const s=make(1);
  const p=s.open+.03;
  const view=t=>picture(s,c=>g.draw(c,t,s));
  const undo=['moveTo',94,81], correct=['moveTo',93,76];
  assert.equal(view(p)(...correct),false);
  tapRound(g,p,s);
  assert.ok(view(p)(...correct));
  tapRound(g,p+.02,s);
  assert.ok(view(p+.02)(...undo));
  assert.equal(view(p+.02)(...correct),false);
  tapRound(g,p+.04,s);
  assert.equal(view(p+.04)(...undo),false);
  assert.ok(view(p+.04)(...correct));
  assert.equal(view(.7)(...correct),false);
  assert.equal(view(.7)('moveTo',178,76),false,'no check on an untouched lamp');
  tapRound(g,.7,s);
  assert.equal(updateRound(g,.8,s).verdict,'win');
  assert.equal(g.perfect(.8,s),false);
});

test('ranked copies never collect performers',()=>{
  const original=stage.chapter.games.find(game=>game.id===g.id);
  const ranked=sprintGamePresentation(original,stage), s=make(0,ranked);
  for(const p of ranked.demo(s)) tapRound(ranked,p,s);
  assert.equal(s.touchedLamps,undefined);
  assert.equal(updateRound(ranked,1,s).verdict,'win');
  const has=picture(s,c=>ranked.outcome(c,1,s,true,1));
  for(const x of [100,185,270]) assert.equal(has('fillRect',x-12,62,23,11),false);
});
