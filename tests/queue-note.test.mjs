import assert from 'node:assert/strict';
import test from 'node:test';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=weekTwoStages.find(stage=>stage.game.id==='w2-queue').game;
const make=seed=>game.create(roundRandom(game.id,seed));
const exitTick=s=>s.tick+Math.ceil(1200*s.gap/(s.speed*s.walkers.at(-1).pace));

function sign(s,view) {
  const marks=[];
  const c=new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])});
  game.draw(c,s.tick/1200,s,view);
  const has=(...args)=>marks.some(m=>m.length===args.length && m.every((v,i)=>v===args[i]));
  return {
    lit:has('fillRect',130,2,40,22),
    note:marks.find(([op,x,y,w,h])=>op==='fillRect' && x>=131 && x<=161 && y===17 && w===7 && h===5)?.[1],
    warning:marks.some(([op,x,y,w,h])=>op==='fillRect' && x>=133 && x<=163 && y===5 && w===4 && h===10),
    check:has('moveTo',144,13),
  };
}

test('the same note travels with each actual crossing, including the last runner',()=>{
  for(let seed=0;seed<16;seed++) {
    const s=make(seed);
    for(const [i,p] of game.demo(s).entries()) {
      game.step(p,s);
      assert.equal(sign(s).lit,true);
      game.tap(p,s);
      const end=exitTick(s),mid=Math.floor((s.tick+end)/2);
      for(const [tick,left] of [[s.tick,131],[mid,146],[end-1,161]]) {
        game.step(tick/1200,s);
        const image=sign(s);
        assert.deepEqual(image,{lit:false,note:left,warning:false,check:false});
        assert.deepEqual(sign(structuredClone(s),{reducedMotion:true}),image);
        assert.equal(game.completedSteps(s),i);
      }
      game.step(end/1200,s);
      assert.deepEqual(sign(s),{lit:i<2,note:undefined,warning:false,check:i===2});
    }
    assert.equal(s.verdict,'win');
    assert.equal(game.perfect(1,s),true);
  }
});

test('an early warning replaces the note until the doorway actually clears',()=>{
  const s=make(7);
  game.tap(.1,s);
  const end=exitTick(s);
  game.tap((end-1)/1200,s);
  assert.deepEqual(sign(s),{lit:false,note:undefined,warning:true,check:false});
  game.step(end/1200,s);
  assert.deepEqual(sign(s),{lit:true,note:undefined,warning:false,check:false});
  game.tap(end/1200,s);
  assert.equal(sign(s).note,131);
});
