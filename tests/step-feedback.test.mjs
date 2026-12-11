import assert from 'node:assert/strict';
import test from 'node:test';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound,updateRound} from '../pages/index/round-runtime.js';
import {createRoundFeedback} from '../pages/index/round-feedback.js';

function round(id,seed=7) {
  const game=weekTwoStages.find(v=>v.game.id==='w2-'+id).game;
  const s=game.create(roundRandom(game.id,seed)), heard=[];
  const f=createRoundFeedback(game,s.duration,name=>heard.push(name));
  function input(p,tap=false) {
    const verdict=tap?tapRound(game,p,s):updateRound(game,p,s).verdict;
    if(tap) f.tap(p,s,verdict);
    else f.update(p,s,verdict,false);
    return verdict;
  }
  return {game,s,heard,f,input,notes:()=>heard.filter(n=>n.startsWith('step'))};
}

for(const [id,total] of Object.entries({rice:2,pan:2,bowls:2,rain:3,queue:3,receipt:3,label:2})) {
  test(id+' earns each note once and leaves the last note audible before the reward',()=>{
    assert.equal(weekTwoGames.find(g=>g.id==='w2-'+id).completedSteps,undefined);
    for(const fps of [20,60]) for(let seed=0;seed<32;seed++) {
      const {game,s,heard,f,input,notes}=round(id,seed), taps=game.demo(s);
      let p=0,i=0,verdict;
      assert.equal(game.completedSteps(s),0);
      while(!verdict) {
        p=Math.min(1,p+1000/(fps*s.duration),taps[i]??1);
        verdict=input(p);
        if(!verdict && p===taps[i]) { i++; verdict=input(p,true); }
        f.update(p,s,verdict,false);
        assert.equal(notes().length,game.completedSteps(s));
        if(p===1) break;
      }
      assert.equal(verdict,'win',id+' seed '+seed);
      assert.deepEqual(notes(),['step1','step2','step3'].slice(0,total));
      f.finish(true,true,5);
      f.resultFrame(109);
      assert.equal(heard.at(-1),'step'+total);
      f.resultFrame(110);
      f.resultFrame(200);
      assert.deepEqual(heard.slice(-2),['step'+total,'streak']);
    }
  });
}

test('brush contact, a partial patch and an ignored press cannot earn a note',()=>{
  const {game,s,heard,input}=round('pan');
  const p=game.demo(s)[0];
  input(p,true);
  input(p,true);
  assert.deepEqual(heard,['click']);
  for(let i=1;i<1200 && !game.completedSteps(s);i++) {
    input(p+i/1200);
    const left=s.stains.slice(0,s.patchSplit),right=s.stains.slice(s.patchSplit);
    const complete=[left,right].some(group=>group.every(v=>v.clean));
    assert.equal(heard.includes('step1'),complete);
  }
  assert.deepEqual(heard,['click','step1']);
});

test('a second gust on an extinguished side earns nothing, a miss has no deferred reward',()=>{
  const {game,s,heard,input,notes,f}=round('label');
  const first=game.demo(s)[0];
  input(first,true);
  input(first+.11);
  input(first+s.period,true);
  input(1);
  f.finish(false,false,0);
  f.resultFrame(200);
  assert.deepEqual(notes(),['step1']);
  assert.equal(heard.at(-1),'lose');
});

test('a tap can settle a falling bowl between frames and a late result frame stays silent',()=>{
  const {game,s,heard,input,f}=round('bowls');
  const [a,b]=game.demo(s);
  input(a,true);
  input(b);
  input(b,true);
  assert.equal(input(1,true),'win');
  f.finish(true,true,1);
  f.resultFrame(400);
  f.resultFrame(200);
  assert.deepEqual(heard,['tap','step1','step2']);
});

test('a restored snapshot plays just its newest completed note',()=>{
  const {game,s,heard,f}=round('queue');
  for(const p of game.demo(s)) game.tap(p,s);
  game.step(1,s);
  f.update(1,s,'win');
  f.update(1,s,'win');
  assert.deepEqual(heard,['step3']);
});

test('only remaining soot is visible after either side clears, without a separate side counter',()=>{
  const sides=new Set();
  for(let seed=0;seed<32;seed++) {
    const {game,s,input}=round('pan',seed);
    const p=game.demo(s)[0];
    input(p,true);
    input(p+s.stroke);
    assert.equal(game.completedSteps(s),1);
    const left=s.stains.filter(v=>v.clean).every(v=>v.x<196);
    sides.add(left);
    const moves=[],soot=[];
    const ctx=new Proxy({},{get:(_,op)=>(...args)=>{
      if(op==='moveTo') moves.push(args);
      if(op==='arc' && args[2]===5) soot.push(args.slice(0,2));
    }});
    game.draw(ctx,p+s.stroke,s,{reducedMotion:true});
    // At the last contact tick the pan is still raised under the fixed brush.
    assert.deepEqual(soot,s.stains.filter(v=>!v.clean).map(v=>[
      172+(v.x-s.brushX)*.56,52+(v.y-49)*.8,
    ]));
    assert.deepEqual(moves.filter(([x,y])=>x<70 && y===49),[]);
  }
  assert.equal(sides.size,2);
});

test('a last-pixel receipt plays the third note whether a frame or a press reaches the deadline',()=>{
  for(const tap of [false,true]) {
    const {s,heard,input,f,notes}=round('receipt',8);
    const p=755/1200;
    for(const at of [p,p+.14,p+.28]) input(at,true);
    assert.deepEqual(notes(),['step1','step2']);
    assert.equal(input(1,tap),'win');
    assert.ok(s.reeling);
    f.finish(true,false,1);
    f.resultFrame(110);
    assert.deepEqual(heard.slice(-2),['step3','win']);
  }
});
