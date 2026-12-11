import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

function round(level,seed,ranked=false) {
  const stage=campaignStages[level-1], {tier,duration}=stage;
  const game=ranked?sprintGamePresentation(stage.chapter.games.find(g=>g.id===stage.game.id),stage):stage.game;
  return {game,s:createRoundState(game,roundRandom(game.id,seed),{tier,duration,difficulty:tier/2,roundSeed:seed})};
}

function picture(s,draw) {
  const saved=structuredClone(s), marks=[];
  draw(new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }}));
  assert.deepEqual(s,saved);
  return (op,...args)=>marks.some(([key,...a])=>op===key && args.every((v,i)=>Math.abs(v-a[i])<1e-6));
}

function finish(level,seed,precise) {
  const {game,s}=round(level,seed), plan=game.demo(s);
  if (!precise && level===14) plan.unshift(.01,.03);
  if (!precise && level===15) plan[1]-=.06;
  for (const p of plan) {
    assert.equal(updateRound(game,p,s).verdict,null);
    assert.equal(tapRound(game,p,s),null);
  }
  assert.equal(updateRound(game,1,s).verdict,'win');
  assert.equal(game.perfect(1,s),precise);
  return {s,has:picture(s,c=>game.outcome(c,1,s,true,1))};
}

test('only an economical flight brings up a passenger with both lenses in crossing order',()=>{
  const pairs=new Set();
  for(let seed=0;seed<128;seed++) for(const precise of [true,false]) {
    const {s,has}=finish(14,seed,precise);
    if(precise && !s.switches) {
      assert.ok(s.startsAligned && s.repeatRoute);
      assert.ok(has('arc',242,38,14),'the sleeping pilot blows a moon bubble');
      continue;
    }
    pairs.add(s.requests.join(''));
    for(const [i,x] of [152,192].entries()) {
      assert.equal(has('arc',x,37,14),!s.requests[i]);
      assert.equal(has('strokeRect',x-13,24,26,26),!!s.requests[i]);
    }
    assert.equal(has('moveTo',131,75),precise);
    assert.equal(has('strokeRect',130,14,84,59),!precise,'the inspector greets repaired routes');
  }
  assert.equal(pairs.size,4);
});

test('matching eyes open together on a switch and go dark when cancelled',()=>{
  for(const seed of [0,1]) {
    const {game,s}=round(14,seed);
    for(const p of [.1,.17]) {
      tapRound(game,p,s);
      const has=picture(s,c=>game.draw(c,p,s)), lit=p===.1;
      for(const x of [152,192])assert.equal(has('fillRect',x,33,5,8),lit);
    }
  }
});

test('the moon stays central for ordinary stops and makes room for a duet only on precise stops',()=>{
  const phases=new Set();
  for(let seed=0;seed<128;seed++) for(const precise of [true,false]) {
    const {s,has}=finish(15,seed,precise);
    phases.add(s.phase);
    assert.ok(has('translate',precise?39:0,0));
    assert.ok(has('arc',172,42,26));
    assert.equal(has('strokeRect',13,62,46,10),precise && s.phase===0);
    assert.equal(has('arc',63,54,4),precise && s.phase===1);
    assert.equal(has('moveTo',60,24),precise && s.phase===2);
  }
  assert.equal(phases.size,3);
});

test('ranked endings have neither the passenger nor the new charge guide',()=>{
  for(const level of [14,15]) {
    const {game,s}=round(level,0,true);
    const has=picture(s,c=>game.outcome(c,1,s,true,1));
    assert.ok(!has('moveTo',131,75));
    assert.ok(!has('fillRect',8,10,62,70));
    if(level===15) {
      assert.ok(has('arc',294,42,26));
      assert.ok(!has('arc',172,42,26));
    }
  }
});

test('each lunar costume stays near centre after transforms and reduced motion opens on the finished joke',()=>{
  const seen=new Set();
  for(let seed=0;seed<128 && seen.size<6;seed++) for(const precise of [false,true]) {
    const {s}=finish(15,seed,precise), key=s.phase+'/'+precise;
    if(seen.has(key)) continue;
    seen.add(key);
    const {game}=campaignStages[14];
    function frame(t,reducedMotion=false) {
      const points=[], stack=[];
      let dx=0,dy=0;
      const xy=(x,y)=>points.push([x+dx,y+dy]);
      const area=(x,y,w,h)=>{xy(x,y);xy(x+w,y+h)};
      const c=new Proxy({
        save(){stack.push([dx,dy])},
        restore(){[dx,dy]=stack.pop()},
        translate(x,y){dx+=x;dy+=y},
        moveTo:xy,lineTo:xy,fillRect:area,strokeRect:area,
        arc(x,y,r){area(x-r,y-r,2*r,2*r)},
      },{get:(o,k)=>o[k]??(()=>{})});
      game.outcome(c,t,s,true,1,{reducedMotion});
      assert.deepEqual(stack,[]);
      for(const [x,y] of points) assert.ok(x>=75 && x<=275 && y>=0 && y<=90,key+' at '+t+' ('+x+','+y+')');
      return points;
    }
    const last=frame(1), xs=last.map(([x])=>x);
    assert.ok(Math.abs((Math.min(...xs)+Math.max(...xs))/2-172)<14);
    for(const t of [0,.52,.8]) assert.deepEqual(frame(t,true),last);
    for(let i=0;i<60;i++) frame(i/60);
  }
  assert.equal(seen.size,6);
});
