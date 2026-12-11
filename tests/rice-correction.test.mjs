import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const rice=weekTwoStages[6].game;
const start=(seed,g=rice)=>g.create(roundRandom(g.id,seed));

function frame(g,s,t,still=false) {
  const rects=[];
  const c=new Proxy({moveTo(x,y){if(x===172 && y===11 && this.strokeStyle==="#080808") rects.push(["star"])},fillRect(x,y,w,h) { rects.push([x,y,w,h,this.fillStyle]); }},
    {get:(o,k)=>o[k]??(()=>{})});
  const view={resultMarked:true,reducedMotion:still};
  if(t==null) g.draw(c,s.tick/1200,s,view);
  else g.outcome(c,t,s,false,s.tick/1200,view);
  return rects;
}

const seams=rs=>rs.filter(([,y,w,h])=>y===47 && w===18 && h===14).map(([x])=>x+9);
const blade=rs=>rs.find(([x,,w,h])=>x===169 && w===6 && h===10);
const star=rs=>rs.some(([op])=>op==="star");

test('a bad cut stays visible before the knife lifts and the nearest uncut seam slides under it',()=>{
  const sides=new Set();
  for(let seed=0;seed<128;seed++) {
    const initial=start(seed);
    sides.add(initial.fromRight);
    const [first]=rice.demo(initial);
    for(const taps of [[],[.025],[first],[first,.25-initial.phase+.065]]) {
      const s=structuredClone(initial);
      for(const p of taps) rice.tap(p,s);
      assert.equal(rice.step(1,s),'lose');
      assert.equal(s.cuts.length,Number(taps[0]===first));
      const before=structuredClone(s), contact=frame(rice,s), up=frame(rice,s,.35), end=frame(rice,s,1);
      assert.deepEqual(frame(rice,s,.20),contact);
      assert.deepEqual(seams(up),seams(contact));
      assert.equal(blade(up)[1],3);
      if(s.reason==='body-cut') assert.equal(blade(contact)[1],33);
      const nearest=seams(contact).reduce((a,b)=>Math.abs(a-172)<=Math.abs(b-172)?a:b);
      const i=seams(contact).indexOf(nearest);
      assert.ok(Math.abs(seams(end)[i]-172)<1e-6);
      assert.equal(seams(end).length,2-s.cuts.length);
      assert.equal(blade(end)[4],'#ffffff');
      assert.ok(star(end));
      assert.deepEqual(frame(rice,s,.62),end);
      assert.deepEqual(frame(rice,JSON.parse(JSON.stringify(s)),0,true),end);
      assert.deepEqual(s,before);
    }
  }
  assert.equal(sides.size,2);
});

test('ranked rice keeps the actual missed contact throughout its reaction',()=>{
  const g=weekTwoGames.find(g=>g.id===rice.id), s=start(0,g);
  g.tap(.025,s);
  assert.equal(g.step(1,s),'lose');
  const live=frame(g,s);
  assert.deepEqual(frame(g,s,1).slice(0,live.length),live);
});
