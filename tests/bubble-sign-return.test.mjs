import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=weekTwoStages[13].game;
function win(seed,pass) {
  const s=game.create(roundRandom(game.id,seed));
  game.tap(game.demo(s)[0]+pass*.5,s);
  assert.equal(game.step(1,s),'win');
  return s;
}
function picture(s,t,still=false) {
  const ops=[];
  const c=new Proxy({},{get:(_,name)=>(...args)=>ops.push([name,...args])});
  game.outcome(c,t,s,true,s.tick/1200,{reducedMotion:still});
  return ops;
}
const faces=ops=>ops.filter(([op,,,r])=>op==='arc' && r===17).map(([,x,y])=>[x,y]);

test('the escaping mascot keeps its ears through the rebound and crosses to centre before the sign opens',()=>{
  const homes=new Set();
  for(let seed=0;seed<128;seed++) for(const pass of [0,1]) {
    const s=win(seed,pass),before=structuredClone(s);
    homes.add(s.home);
    let previous=s.bubble;
    for(const t of [0,.09,.18,.27,.36,.46]) {
      const ops=picture(s,t),heads=faces(ops);
      assert.equal(heads.length,1);
      const [[x,y]]=heads;
      if(!t) assert.deepEqual([x,y],[s.bubble,44]);
      else if(t===.09) assert.ok(x>previous);
      else assert.ok(x<previous);
      previous=x;
      const [op,u,v]=[['moveTo',x+4,y-16],['moveTo',x+3,y-16],['arc',x+12,y-14]][s.home];
      assert.ok(ops.some(([k,a,b])=>k===op && a===u && b===v));
    }
    assert.equal(previous,174);
    assert.deepEqual(picture(s,.15,true),picture(s,1));
    assert.deepEqual(s,before);
  }
  assert.equal(homes.size,3);
});

test('each earned pair slides out symmetrically from the previous pair and settles before the automatic handoff',()=>{
  const s=win(1,0);
  const positions=t=>faces(picture(s,t)).map(([x])=>Math.abs(x-174));
  const inner=positions(.51),outer=positions(.73);
  assert.equal(inner.length,3);
  assert.ok(inner[0]>0 && inner[0]<43 && Math.abs(inner[0]-inner[1])<1e-8);
  assert.equal(outer.length,5);
  assert.ok(outer[0]>43 && outer[0]<86 && Math.abs(outer[0]-outer[1])<1e-8);
  assert.deepEqual(positions(.95),[86,86,43,43,0]);
  assert.deepEqual(picture(s,.95),picture(s,1));
  for(const t of [.51,.73,1]) assert.equal(faces(picture(win(1,1),t)).length,1);
});
