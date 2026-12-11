import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const bridge=weekTwoStages[15].game, carton=weekTwoStages[16].game;
const fresh=(g,seed)=>g.create(roundRandom(g.id,seed));
function frame(g,s,end,p=1) {
  const saved=structuredClone(s), ops=[];
  const c=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([op,...args]);
  }});
  if(end==null) g.draw(c,p,s);
  else g.outcome(c,end,s,true,p);
  assert.deepEqual(s,saved);
  return ops;
}
function win(g,s,p,precise) {
  const copy=structuredClone(s);
  g.tap(p,copy);
  assert.equal(g.step(1,copy),'win');
  assert.equal(g.perfect(1,copy),precise);
  return copy;
}

test('a centred landing on either pass gives all four cats the same order',()=>{
  const orders=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=fresh(bridge,seed), [out]=bridge.demo(s);
    orders.add(bridge.replayVariant(s));
    const back=bridge.retryCue(out+.12,s).at;
    for(const p of [out,back]) {
      for(const precise of [false,true]) {
        const done=win(bridge,s,p+(precise?0:.06),precise);
        const hats=frame(bridge,done,1).filter(([op])=>op==='closePath');
        // drawProp closes one outline per cat and one per meal.
        assert.equal(hats.length,precise?8:3);
        assert.equal(frame(bridge,done,.3).filter(([op])=>op==='closePath').length,2);
      }
    }
  }
  assert.equal(orders.size,3);
});

test('the parcel star marks both jumps, wheels and exhaust reward only centred closes',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=fresh(carton,seed), [first]=carton.demo(s);
    const second=(1+s.start+.77*s.period)/2;
    for(const [jump,p] of [first,second].entries()) {
      const flashes=frame(carton,s,null,p).filter(([op,x,y])=>op==='moveTo'&&x===157&&y===53);
      assert.equal(flashes.length,1);
      const done=win(carton,s,p,true);
      const circles=frame(carton,done,1).filter(([op])=>op==='arc');
      assert.equal(circles.filter(([,x,y,r])=>y===74&&r===11).length,2);
      assert.equal(circles.filter(([,x])=>x<100).length,jump+1);
    }
    const ordinary=win(carton,s,first+.07,false);
    assert.ok(!frame(carton,ordinary,1).some(([op,x,y,r])=>op==='arc'&&r===11));
  }
});

test('ranked deliveries keep the parcel and the stationary carton',()=>{
  for(const campaign of [bridge,carton]) {
    const g=weekTwoGames.find(game=>game.id===campaign.id);
    const s=fresh(g,0), done=win(g,s,g.demo(s)[0],true);
    const ops=frame(g,done,1);
    assert.equal(ops.filter(([op])=>op==='closePath').length,g.id===bridge.id?2:1);
    assert.ok(!ops.some(([op,x,y,r])=>op==='arc'&&r===11));
  }
});

test('a rescued peek keeps the ordinary paw stamp even when the later close is centred',()=>{
  const s=fresh(carton,1);
  carton.tap(s.peek+.08,s);
  const done=win(carton,s,carton.demo(s)[0],false);
  const ops=frame(carton,done,1);
  assert.ok(ops.some(([op,x,y,r])=>op==='arc'&&x===174&&y===65&&r===4));
  assert.ok(!ops.some(([op,x,y,r])=>op==='arc'&&r===11));
});
