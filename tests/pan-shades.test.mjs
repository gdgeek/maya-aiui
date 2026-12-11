import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const pan=campaignStages[27].game;
const ranked=weekTwoGames.find(g=>g.id===pan.id);
const make=(g,seed)=>g.create(roundRandom(g.id,seed));

function frame(g,s,t,hit=true,reducedMotion=false) {
  const before=structuredClone(s),marks=[];
  const pen=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>marks.push([k,o.fillStyle,...args]))});
  if(t==null) g.draw(pen,0,s);
  else g.outcome(pen,t,s,hit,1,{reducedMotion});
  assert.deepEqual(s,before);
  return marks;
}

function centre(marks) {
  const lenses=marks.filter(([op,color,,,w,h])=>op==='fillRect' && color==='#080808' && w===12 && h===9);
  if(!lenses.length) return null;
  assert.equal(lenses.length,2);
  assert.equal(lenses[1][2]-lenses[0][2],16);
  assert.equal(lenses[1][3],lenses[0][3]);
  return lenses[0][2]+14;
}

test('the pan catches the shades from the paying side on either ending, with a settled still frame',()=>{
  for(const side of [-1,1]) for(const precise of [false,true]) for(let seed=0;seed<16;seed++){
    const s=make(pan,seed);
    s.shadesSide=side;
    const [a,b]=pan.demo(s);
    for(const p of precise?[a,b]:[a,a+.01,b]) pan.tap(p,s);
    assert.ok(pan.timeout(s));
    assert.equal(pan.perfect(1,s),precise);
    assert.equal(centre(frame(pan,s,0)),null);
    const offset=t=>side*(centre(frame(pan,s,t))-193);
    assert.ok(offset(.15)>offset(.3) && offset(.3)>0);
    assert.equal(centre(frame(pan,s,.52)),193);
    const final=frame(pan,s,1);
    assert.equal(centre(final),193);
    assert.deepEqual(frame(pan,s,0,true,true),final);
    delete s.shadesSide;
    assert.equal(centre(frame(pan,s,1)),null);
  }
});

test('the souvenir stays out of live play, failed corrections and ranked reflections',()=>{
  for(const g of [pan,ranked]){
    const s=make(g,1), gift={...s,shadesSide:-1};
    assert.deepEqual(frame(g,gift),frame(g,s));
    for(const t of [0,.5,1]) assert.deepEqual(frame(g,gift,t,false),frame(g,s,t,false));
  }
  const s=make(ranked,1);
  for(const p of ranked.demo(s)) ranked.tap(p,s);
  assert.ok(ranked.timeout(s));
  assert.deepEqual(frame(ranked,{...s,shadesSide:1},1),frame(ranked,s,1));
});
