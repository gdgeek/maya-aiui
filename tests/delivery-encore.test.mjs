import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

function finish(g,seed,late=0) {
  const s=g.create(roundRandom(g.id,seed));
  const taps=g.demo(s);
  taps[taps.length-1]+=late;
  for(const p of taps) g.tap(p,s);
  assert.ok(g.timeout(s));
  return s;
}

function picture(g,s,t) {
  const marks=[], before=structuredClone(s);
  const c=new Proxy({},{get:(_,key)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([key,...args]);
  }});
  g.outcome(c,t,s,true,s.tick/1200);
  assert.deepEqual(s,before);
  return marks;
}

const exhaust=(marks,x)=>marks.some(([op,u,v])=>op==='lineTo' && u===x+10 && v===87);
const shoots=marks=>marks.filter(([op,x,y,w,h])=>op==='fillRect' && y>=59 && y<66 && w===3 && h===4).length;

test('both specials lift the real stack only on two centred landings',()=>{
  const g=campaignStages[30].game;
  for(let seed=0;seed<128;seed++) {
    const s=finish(g,seed), x=s.bowls[0].x;
    assert.ok(g.perfect(1,s));
    assert.equal(exhaust(picture(g,s,.55),x),false);
    assert.ok(exhaust(picture(g,s,1),x));
  }
  for(const seed of [0,1]) {
    const s=finish(g,seed,.03);
    assert.equal(g.perfect(1,s),false);
    assert.equal(exhaust(picture(g,s,1),s.bowls[0].x),false);
  }
});

test('the umbrella reaches the duck on either side and all three coals wake up in order',()=>{
  const g=campaignStages[31].game;
  for(let seed=0;seed<128;seed++) {
    const s=finish(g,seed), duck=s.umbrellaX>172?94:287;
    assert.ok(g.perfect(1,s));
    const marks=picture(g,s,1);
    assert.ok(marks.some(([op,x,y])=>op==='moveTo' && x===duck-25 && y===34));
    assert.equal(shoots(marks),6);
    assert.equal(shoots(picture(g,s,.69)),2);
  }
  for(const seed of [0,1,4]) {
    const s=finish(g,seed,.045);
    assert.equal(g.perfect(1,s),false);
    assert.equal(shoots(picture(g,s,1)),0);
  }
});

test('ranked bowls and rain keep their original outcomes',()=>{
  for(const id of ['w2-bowls','w2-rain']) {
    const g=weekTwoGames.find(v=>v.id===id), s=finish(g,0), marks=picture(g,s,1);
    if(s.bowls) assert.equal(exhaust(marks,s.bowls[0].x),false);
    else assert.equal(shoots(marks),0);
  }
});
