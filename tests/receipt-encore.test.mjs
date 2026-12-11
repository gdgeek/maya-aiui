import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const g=campaignStages[34].game;
function render(game,s,t,live=false) {
  const marks=[];
  const c=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  const before=structuredClone(s);
  if(live) game.draw(c,t,s);
  else game.outcome(c,t,s,true,1);
  assert.deepEqual(s,before);
  return marks;
}
const spots=marks=>marks.filter(([op,x,y,w,h])=>op==='fillRect' && w===6 && h===6 && x>105 && x<240);

test('the paper butterfly unfolds after the bow and repeats the crossing number on each wing',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=g.create(roundRandom(g.id,seed));
    routes.add(s.hookPull+':'+s.hanging);
    for(const p of g.demo(s)) g.tap(p,s);
    assert.equal(g.step(1,s),'win');
    assert.ok(g.perfect(1,s));
    const pose=render(g,s,1);
    assert.equal(spots(render(g,s,.46)).length,0);
    assert.equal(spots(pose).length,s.hookPull*2);
    assert.deepEqual(render(g,s,1),pose);
  }
  assert.equal(routes.size,4);
});

test('a real grazing pass and ranked receipts never sprout wings',()=>{
  const ranked=weekTwoGames.find(game=>game.id===g.id);
  for(const game of [g,ranked]) {
    const s=game.create(roundRandom(game.id,11)), taps=game.demo(s);
    if(game===g) taps[1]-=.09;
    for(const p of taps) game.tap(p,s);
    assert.equal(game.step(1,s),'win');
    if(game===g) assert.equal(game.perfect(1,s),false);
    assert.equal(spots(render(game,s,1)).length,0);
  }
});

test('each pull uses the same reel and hides the arrows while it winds',()=>{
  for(const seed of [0,1,8,11]) {
    const s=g.create(roundRandom(g.id,seed));
    for(const p of g.demo(s)) {
      g.step(p,s);
      const count=()=>render(g,s,p,true).filter(([op,x,y])=>op==='moveTo' && y===31 && (x===171 || x===181)).length;
      assert.equal(count(),2);
      g.tap(p,s);
      assert.equal(count(),0);
      const marks=render(g,s,p,true);
      assert.equal(marks.some(([op,x,y,r])=>op==='arc' && x===172 && y===39 && r===4),s.taps<3);
      assert.equal(marks.some(([op,x,y])=>op==='lineTo' && x===172 && y===49),s.taps===3);
    }
  }
});
