import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const cart=campaignStages[20].game, cloth=campaignStages[21].game;
const make=(g,seed)=>g.create(roundRandom(g.id,seed));

function frame(g,s,end) {
  const before=structuredClone(s), ops=[];
  const c=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([op,...args]);
  }});
  if(end==null) g.draw(c,s.tick/1200,s);
  else g.outcome(c,end,s,true,1);
  assert.deepEqual(s,before);
  return ops;
}
const brim=ops=>ops.find(([op,,y,w,h])=>op==='fillRect' && y===24 && w===32 && h===4);
const mic=ops=>ops.find(([op,,,w,h])=>op==='fillRect' && w===14 && h===2);

test('the actual snack becomes a distinct hat only on a precise campaign delivery',()=>{
  const hats=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(cart,seed);
    for(const p of cart.demo(s)) cart.tap(p,s);
    assert.ok(cart.timeout(s) && cart.perfect(1,s));
    const end=frame(cart,s,1);
    const [,left]=brim(end);
    const canopy=end.find(([op,,,w,h])=>op==='strokeRect' && w===48 && h===11);
    assert.equal(left+16,canopy[1]+24-56);
    assert.deepEqual(frame(cart,s,2),end);
    assert.equal(brim(frame(cart,s,.5)),undefined);
    const pixels=end.slice(end.indexOf(brim(end))+1)
      .filter(([,x,y])=>x>left+1 && x<left+31 && y<22)
      .map(([op,x,y])=>[op,Math.round((x-left)*100),y]);
    hats.add(JSON.stringify(pixels));
  }
  assert.equal(hats.size,3);
  for(const seed of [1,8,0]) {
    const s=make(cart,seed),[a,b]=cart.demo(s);
    cart.tap(a,s); cart.tap(b+.065,s);
    assert.ok(cart.timeout(s) && !cart.perfect(1,s));
    assert.equal(brim(frame(cart,s,1)),undefined);
  }
});

test('the cloth puppet accompanies the actual soloist, keeping the mic clear of the handle',()=>{
  const solo=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(cloth,seed), [a,b]=cloth.demo(s);
    cloth.tap(a,s); cloth.tap(b,s);
    assert.ok(cloth.timeout(s) && cloth.perfect(1,s));
    const end=frame(cloth,s,1);
    assert.deepEqual(frame(cloth,s,2),end);
    assert.equal(mic(frame(cloth,s,.2)),undefined);
    assert.equal(mic(end)[1]+7,s.cups[s.folds-1].x+(s.folds===3?34:-34));
    solo.add(s.folds);
    const ordinary=make(cloth,seed);
    for(const p of [a,a+.01,b]) cloth.tap(p,ordinary);
    assert.ok(cloth.timeout(ordinary) && !cloth.perfect(1,ordinary));
    assert.equal(mic(frame(cloth,ordinary,1)),undefined);
  }
  assert.equal(solo.size,3);
});

test('the campaign cloth shows wait during the regrip and stop bars when it can slide out',()=>{
  const s=make(cloth,0), [a,b]=cloth.demo(s);
  cloth.tap(a,s);
  assert.ok(frame(cloth,s).some(([op,x,y,w,h])=>op==='strokeRect' && x===139 && y===29 && w===28 && h===12));
  cloth.tap(b,s);
  assert.ok(frame(cloth,s).some(([op,x,y,w,h])=>op==='fillRect' && x===146 && y===27 && w===4 && h===16));
});

test('ranked carts and tables retain the original endings',()=>{
  for(const campaign of [cart,cloth]) {
    const g=weekTwoGames.find(g=>g.id===campaign.id);
    const s=make(g,3);
    for(const p of g.demo(s)) g.tap(p,s);
    assert.ok(g.timeout(s));
    const ops=frame(g,s,1);
    assert.equal(brim(ops),undefined);
    assert.equal(mic(ops),undefined);
  }
});
