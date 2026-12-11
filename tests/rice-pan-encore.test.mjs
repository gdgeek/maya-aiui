import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const rice=campaignStages[26].game, pan=campaignStages[27].game;
const make=(g,seed)=>g.create(roundRandom(g.id,seed));

function frame(g,s,t,p=1) {
  const before=structuredClone(s), boxes=[];
  const c=new Proxy({}, {get:(_,key)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    if(key==='fillRect') boxes.push(args);
    if(key==='fill' && _.fillStyle==='#ffffff') boxes.push(['lit']);
  }});
  if(t==null) g.draw(c,p,s);
  else g.outcome(c,t,s,true,p);
  assert.deepEqual(s,before);
  return boxes;
}
const shades=boxes=>boxes.find(([,y,w,h])=>y===46 && w===24 && h===3);
const ducks=boxes=>boxes.filter(([,,w,h])=>w===14 && h===10);

test('only the first piece cut free picks up all three bills on a centred pair',()=>{
  const hosts=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(rice,seed), [a,b]=rice.demo(s);
    rice.step(a,s);
    const aim=frame(rice,s,null,a);
    assert.ok(aim.some(([op])=>op==='lit'),'the fixed blade lights at the first seam');
    assert.ok(!aim.some(([,y])=>y===76),'no second aiming ruler');
    rice.tap(a,s); rice.tap(b,s);
    assert.ok(rice.timeout(s) && rice.perfect(1,s));
    assert.equal(shades(frame(rice,s,.5)),undefined);
    const end=frame(rice,s,1);
    assert.deepEqual(frame(rice,s,2),end);
    assert.equal(shades(end)[0]<202,s.cuts[0]===0);
    hosts.add(s.cuts[0]);
    const ordinary=make(rice,seed);
    rice.tap(a,ordinary);
    // Take the first ordinary white frame after the far star fades.
    let late=Math.floor(b*1200);
    while(late<1200){
      rice.step(late/1200,ordinary);
      if(Math.abs(ordinary.knifeX-ordinary.seams[1-ordinary.cuts[0]])>ordinary.tolerance*.75) break;
      late++;
    }
    rice.tap(late/1200,ordinary);
    assert.ok(rice.timeout(ordinary) && !rice.perfect(1,ordinary));
    assert.equal(shades(frame(rice,ordinary,1)),undefined);
  }
  assert.equal(hosts.size,2);
});

test('skipping the near seam reverses who pays on the return sweep',()=>{
  for(const seed of [0,2]) {
    const s=make(rice,seed), [near,far]=rice.demo(s);
    rice.tap(far-.065,s);
    rice.tap(1-near-2*s.phase+.065,s);
    assert.ok(rice.timeout(s) && rice.perfect(1,s));
    assert.equal(shades(frame(rice,s,1))[0]<202,s.fromRight);
  }
});

test('a full stroke lights the star on the brush and a clean pair reveals one duck per real spot',()=>{
  const sizes=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(pan,seed), [a,b]=pan.demo(s);
    pan.step(a,s);
    assert.ok(frame(pan,s,null,a).some(([x,y,w,h])=>x===166 && y===32 && w===13 && h===1));
    pan.tap(a,s); pan.tap(b,s);
    assert.ok(pan.timeout(s) && pan.perfect(1,s));
    assert.equal(ducks(frame(pan,s,.5)).length,0);
    const end=frame(pan,s,1);
    assert.deepEqual(frame(pan,s,2),end);
    assert.deepEqual(ducks(end).map(([x,y])=>[x+7,y+5]),s.stains.map(v=>[Math.round(v.x),v.y]));
    sizes.add(s.stains.filter(v=>v.x<193).length);
    const ordinary=make(pan,seed);
    for(const p of [a,a+.01,b]) pan.tap(p,ordinary);
    assert.ok(pan.timeout(ordinary) && !pan.perfect(1,ordinary));
    assert.equal(ducks(frame(pan,ordinary,1)).length,0);
  }
  assert.equal(sizes.size,2);
});

test('ranked kitchens retain the original endings',()=>{
  for(const campaign of [rice,pan]) {
    const g=weekTwoGames.find(g=>g.id===campaign.id), s=make(g,3);
    for(const p of g.demo(s)) g.tap(p,s);
    assert.ok(g.timeout(s));
    const end=frame(g,s,1);
    assert.equal(shades(end),undefined);
    assert.equal(ducks(end).length,0);
  }
});
