import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game,tier,duration}=campaignStages[17];
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
function picture(s,p,view={},live=false) {
  const bulbs=[],lines=[];
  const ctx={
    beginPath(){},closePath(){},fill(){},stroke(){},fillRect(){},strokeRect(){},lineTo(){},
    arc(x,y,r){bulbs.push([x,y,r,this.strokeStyle])},
    moveTo(x,y){lines.push([x,y,this.strokeStyle])},
  };
  const before=structuredClone(s);
  if(live) game.draw(ctx,p,s,view);
  else game.outcome(ctx,p,s,false,1,view);
  assert.deepEqual(s,before);
  return {bulbs,lines};
}

test('only the first missed lamp switches in place and shows the live check',()=>{
  const covered=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), i=s.answer.findIndex((v,j)=>v!==s.expected[j]), x=100+85*i;
    assert.equal(updateRound(game,1,s).verdict,'lose');
    covered.add(i+':'+s.expected[i]);
    const start=picture(s,.1), mid=picture(s,.4), end=picture(s,1);
    assert.deepEqual(picture(s,0,{reducedMotion:true}),end);
    for(const [frame,on] of [[start,s.answer[i]],[mid,s.answer[i]],[end,s.expected[i]]]) {
      assert.deepEqual(frame.bulbs.filter(([a])=>a===x).map(b=>b.slice(0,3)),[[x,43,on?6:12]]);
    }
    assert.ok(mid.lines.some(([a,b])=>a===x-3 && b===69));
    assert.ok(end.lines.some(([a,b])=>a===x-7 && b===76));
    const others=end.bulbs.filter(([a])=>a!==x);
    assert.equal(others.length,2);
    assert.ok(others.every(([,y,,ink])=>y===43 && ink!=='#ffffff'));
  }
  assert.equal(covered.size,6);
});

test('a wrong toggle stays reversible and later hidden answers cannot change its correction',()=>{
  const s=make(3), p=s.open+(1-s.open)/6;
  tapRound(game,p,s);
  assert.equal(updateRound(game,p,s).verdict,null);
  const other=structuredClone(s);
  other.original[2]=other.expected[2]=!s.expected[2];
  assert.deepEqual(picture(s,p,{},true),picture(other,p,{},true));
  for(const state of [s,other]) assert.equal(updateRound(game,p+.1,state).verdict,'lose');
  for(const t of [0,.4,1]) assert.deepEqual(picture(s,t),picture(other,t));
});
