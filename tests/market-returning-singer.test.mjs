import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

const cloth=campaignStages[21].game, lantern=campaignStages[22].game;
const make=(g,seed)=>g.create(roundRandom(g.id,seed));

function frame(g,s,t,hit=true) {
  const before=structuredClone(s), ops=[];
  const ctx=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([op,...args]);
  }});
  if(t==null) g.draw(ctx,0,s);
  else g.outcome(ctx,t,s,hit,1);
  assert.deepEqual(s,before);
  return ops;
}

test('the delivery and singer stay invisible during play and on a miss',()=>{
  for(const [g,prop] of [[cloth,{snackHat:0}],[lantern,{guestCup:1}]]) {
    const s=make(g,3), guest={...s,...prop};
    assert.deepEqual(frame(g,s),frame(g,guest));
    assert.deepEqual(frame(g,s,1,false),frame(g,guest,1,false));
  }
});

test('all three snacks fit the actual lead cup after its jump on both wins',()=>{
  for(const seed of [18,0,4]) for(const precise of [true,false]) {
    const s=make(cloth,seed), [a,b]=cloth.demo(s);
    for(const t of precise?[a,b]:[a,a+.01,b]) cloth.tap(t,s);
    assert.ok(cloth.timeout(s));
    assert.equal(cloth.perfect(1,s),precise);
    const x=s.cups[s.folds-1].x, hats=new Set();
    for(const snackHat of [0,1,2]) {
      const guest={...s,snackHat};
      assert.deepEqual(frame(cloth,guest,.6),frame(cloth,s,.6));
      const end=frame(cloth,guest,1);
      assert.ok(end.some(([op,a,b,w,h])=>op==='fillRect' && a===x-16 && b===26 && w===32 && h===4));
      hats.add(JSON.stringify(end));
      assert.deepEqual(frame(cloth,guest,2),end);
    }
    assert.equal(hats.size,3);
  }
});

test('each singer keeps its shades beside the lantern in all three winds',()=>{
  for(const seed of [3,0,1]) {
    const s=make(lantern,seed);
    lantern.tap(lantern.demo(s)[0],s);
    assert.ok(lantern.timeout(s));
    const poses=new Set();
    for(const guestCup of [1,2,3]) {
      const guest={...s,guestCup};
      assert.deepEqual(frame(lantern,guest,.3),frame(lantern,s,.3));
      const end=frame(lantern,guest,1);
      const lenses=end.filter(([op,,,w,h])=>op==='fillRect' && w===10 && h===8);
      assert.equal(lenses.length,2);
      assert.equal(lenses[0][1]<172,guestCup===1);
      poses.add(JSON.stringify(lenses));
      assert.deepEqual(frame(lantern,guest,2),end);
    }
    assert.equal(poses.size,3);
  }
});
