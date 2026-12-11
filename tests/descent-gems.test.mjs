import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';
import {roundRandom} from '../pages/index/round-order.js';

function crossing(gems,x,floor=3,type='normal') {
  const p={id:floor*2,x:170,y:50,width:60,floor,type,spikes:type==='spikes'};
  const s={...game.create(()=>0),x:200+x,y:50,vy:80,grounded:null,floor:floor-1,
    nextY:1e8,platforms:[p],gems};
  game.step(1/120,s);
  return s;
}

test('only the first safe contact earns a crystal, including either exact edge before movement',()=>{
  for(const [n,r] of [[0,19],[2,19],[3,15],[5,15],[6,12],[30,12]]) {
    for(const d of [-1,1]) {
      const hit=crossing(n,d*r);
      assert.equal(hit.gems,n+1);
      assert.equal(hit.gemAt,0);
      const miss=crossing(n,d*(r+.01));
      assert.equal(miss.gems,n);
      assert.equal(miss.floor,3);
      // Walking into the line afterwards cannot collect it.
      if(d<0) game.step(.24,miss);
      assert.equal(miss.gems,n);
    }
  }
  assert.equal(crossing(0,0,2).gems,0);
  assert.equal(crossing(0,0,3,'spikes').gems,0);
  const spring=crossing(0,0,9,'spring');
  assert.ok(spring.vy<0);
  game.step(.4,spring);
  assert.equal(spring.gems,1);
});

test('the first nine crystals are reachable by real turns, also with coarse updates and a restored run',()=>{
  const taps=[64,224,332,436,560,656,748,844,940,1032];
  const fresh=()=>game.create(roundRandom(game.id,52));
  const a=fresh();
  let b=fresh();
  for(let tick=0;tick<=1048;tick++) {
    game.step(tick/120,a);
    if(taps.includes(tick)) {
      game.tap(tick/120,a);
      game.tap(tick/120,b);
      b=JSON.parse(JSON.stringify(b));
    }
  }
  game.step(1048/120,b);
  assert.equal(a.floor,11);
  assert.equal(a.gems,9);
  assert.deepEqual(a,b);
});

test('the visible brackets tighten at the same thresholds and the hat never replaces the portrait',()=>{
  const s=game.create(()=>0);
  game.tap(64/120,s);
  while(s.floor<2 && !s.ended) game.step((s.tick+1)/120,s);
  assert.equal(s.floor,2);
  const next=s.platforms.find(p=>p.floor===3);
  const x=next.x+next.width/2,y=next.y-s.scroll;
  for(const [gems,r] of [[0,19],[3,15],[6,12],[9,12]]) {
    const state={...s,gems},before=structuredClone(state);
    const marks=[],avatar={};
    const c=new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])});
    game.draw(c,0,state,{avatar,reducedMotion:true});
    for(const d of [-1,1]) assert.ok(marks.some(([op,a,b])=>op==='moveTo'&&a===x+d*r&&b===y-5));
    const i=marks.findIndex(([op,img])=>op==='drawImage'&&img===avatar);
    assert.ok(i>=0);
    const [, ,left,top,w]=marks[i];
    assert.equal(marks.slice(i).some(([op,a,b])=>op==='moveTo'&&a===left+w/2-5&&b===top-5),gems>=3);
    assert.deepEqual(state,before);
  }
});
