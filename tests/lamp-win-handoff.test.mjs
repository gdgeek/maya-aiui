import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game:g,tier,duration}=campaignStages[17];
const make=seed=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});

function frame(s,p,still=false) {
  const before=structuredClone(s), moves=[], glasses=[];
  const ctx=new Proxy({
    moveTo(x,y){moves.push([x,y])},
    fillRect(x,y,w,h){if(w===24 && h===2) glasses.push([x+12,y])},
  },{get:(o,k)=>o[k]??(()=>{})});
  if(p==null) g.draw(ctx,s.solvedAt,s);
  else g.outcome(ctx,p,s,true,1,{reducedMotion:still});
  assert.deepEqual(s,before);
  return {moves,glasses};
}

test('the last repaired lamp keeps its smile and check through the win without offering another tap',()=>{
  const covered=new Set();
  for(let seed=0;seed<128;seed++) for(const precise of [false,true]) {
    const s=make(seed);
    if(!precise) tapRound(g,.01,s);
    for(const at of g.demo(s)) {
      assert.equal(updateRound(g,at,s).verdict,null);
      tapRound(g,at,s);
    }
    const i=s.lampIndex,x=100+85*i;
    covered.add(i+':'+s.answer[i]);
    const live=frame(s,null);
    assert.equal(updateRound(g,s.solvedAt+351/duration,s).verdict,'win');
    for(const {moves} of [live,frame(s,0),frame(s,.1),frame(s,.26)]) {
      assert.ok(moves.some(([a,b])=>a===x-7 && b===76),'check');
      assert.ok(moves.some(([a,b])=>a===x-4 && b===46),'smile');
      assert.ok(!moves.some(([a,b])=>a===x-9 && b>=69 && b<=73),'no play arrow');
    }
    assert.deepEqual(frame(s,.08).glasses,precise?[[x,25]]:[]);
    assert.deepEqual(frame(s,.25).glasses,precise?[[x,37]]:[]);
    // Reduced motion skips straight to the full band, including a second repair.
    assert.deepEqual(frame(s,.08,true),frame(s,1));
  }
  assert.equal(covered.size,6);
});

test('undo during the live confirmation never puts performance glasses on an unfinished repair',()=>{
  const s=make(1), [a,b]=g.demo(s);
  tapRound(g,a,s);
  tapRound(g,b,s);
  assert.equal(s.solvedAt,b);
  assert.deepEqual(frame(s,null).glasses,[]);
  tapRound(g,b+.01,s);
  assert.equal(s.solvedAt,null);
  assert.equal(updateRound(g,b+.03,s).verdict,null);
});

test('the sleeping row recedes and only the watch carries a sleep sign',()=>{
  const s=make(1);
  for(const p of g.demo(s)) tapRound(g,p,s);
  updateRound(g,s.solvedAt+351/duration,s);
  const rims=[],signs=[];
  const c=new Proxy({
    arc(x,y,r){if(y===12 && r===8) rims.push(this.strokeStyle)},
    moveTo(x,y){if((x===26 && y===57) || (y===6 && [119,204,289].includes(x))) signs.push(x)},
  },{get:(o,k)=>o[k]??(()=>{})});
  g.outcome(c,1,s,true,1);
  assert.deepEqual(rims,Array(3).fill('#666666'));
  assert.deepEqual(signs,[26]);
});

test('after the comparison the ordinary night shift centres all three beds and serves only the last replacement',()=>{
  const seen=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=make(seed);
    tapRound(g,.01,s);
    for(const p of g.demo(s)) tapRound(g,p,s);
    assert.equal(updateRound(g,s.solvedAt+351/duration,s).verdict,'win');
    const draw=(p,reducedMotion=false)=>{
      const marks=[];
      const c=new Proxy({},{get:(_,k)=>(...a)=>marks.push([k,...a])});
      g.outcome(c,p,s,true,1,{focusPlay:true,reducedMotion});
      return marks;
    };
    const final=draw(1), cup=rows=>rows.filter(([op,,,w,h])=>op==='fillRect' && w===22 && h===2);
    assert.deepEqual(cup(draw(.26)),[]);
    assert.deepEqual(cup(final),[['fillRect',161+58*(s.lampIndex-1),63,22,2]]);
    assert.deepEqual(final.filter(([op,,y,r])=>op==='arc' && y===12 && r===8).map(([,x])=>x),[114,172,230]);
    assert.deepEqual(draw(.12,true),final);
    seen.add(s.lampIndex);
  }
  assert.equal(seen.size,3);
});
