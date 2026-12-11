import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

function deal(index,seed) {
  const stage=weekOneStages[index], game=stage.game;
  return [game,game.create(roundRandom(game.id,seed),stage)];
}
function frame(game,state,t,hit) {
  const marks=[];
  const ctx=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  if(hit==null) game.draw(ctx,t,state);
  else game.outcome(ctx,t,state,hit,game.demo(state)[0]);
  return JSON.stringify(marks);
}

test('foam waits for the gate reveal and stays out of both decisions and retry cues',()=>{
  for(const seed of [0,1]) {
    const [gate,g]=deal(3,seed), [car,c]=deal(4,seed);
    const passenger=g.truth?'ghost':'duck';
    for(const disguise of [0,1,2]) {
      for(const [game,s] of [[gate,g],[car,c]]) {
        const dressed={...s,disguise,passenger};
        for(const t of [0,.2,.6,1]) {
          assert.equal(frame(game,dressed,t),frame(game,s,t));
          assert.equal(frame(game,dressed,t,false),frame(game,s,t,false));
        }
      }
      assert.equal(frame(gate,{...g,disguise},0,true),frame(gate,g,0,true));
      assert.equal(frame(car,{...c,disguise},1,true),frame(car,c,1,true));
    }
  }
});

test('all six gate endings and matching mirror passengers stay distinct on replay',()=>{
  const gates=new Set(), cars=new Set();
  const [car,c]=deal(4,0);
  for(const seed of [0,1]) {
    const [gate,g]=deal(3,seed);
    for(const disguise of [0,1,2]) {
      for(const [game,s,frames] of [[gate,g,gates],[car,c,cars]]) {
        const state=Object.freeze({...s,passenger:g.truth?'ghost':'duck',disguise});
        const held=frame(game,state,1,true);
        assert.notEqual(held,frame(game,s,1,true));
        assert.notEqual(held,frame(game,state,.45,true));
        assert.equal(held,frame(game,state,2,true));
        frames.add(held);
      }
    }
  }
  assert.equal(gates.size,6);
  assert.equal(cars.size,6);
});
