import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

function picture(g,s,p,end) {
  const before=structuredClone(s), marks=[];
  const c=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  if(end==null) g.draw(c,p,s);
  else g.outcome(c,end,s,true,p);
  assert.deepEqual(s,before);
  return marks;
}
const has=(marks,...args)=>marks.some(row=>args.every((a,i)=>a===row[i]));
const fresh=(g,seed)=>g.create(roundRandom(g.id,seed));

test('the double-arrow fan and crescent cradle follow the gust and the last sleeper',()=>{
  const g=campaignStages[37].game, sides=new Set();
  for(let seed=0;seed<128;seed++) for(const strong of [false,true]) {
    const s=fresh(g,seed),t=g.demo(s);
    if(!strong)t[0]+=.07;
    for(const [i,p] of t.entries()) {
      g.step(p,s);
      const marks=picture(g,s,p);
      g.tap(p,s);
      const dir=Math.sign(s.gust.d);
      for(const dx of [-6,0,6])
        assert.equal(has(marks,'lineTo',172+dx+4*dir,31),(strong||i===1)===(dx!==0));
    }
    assert.equal(g.step(1,s),'win');
    assert.equal(g.perfect(1,s),strong);
    const marks=picture(g,s,1,1);
    assert.equal(has(marks,'arc',172,41,12),strong);
    if(strong) {
      const cat=s.snuffedAt[0]>s.snuffedAt[1];
      sides.add(cat);
      assert.ok(has(marks,'lineTo',179,cat?23:15));
      picture(g,s,1,.41);
    }
  }
  assert.equal(sides.size,2);
  const ranked=weekTwoGames.find(v=>v.id===g.id),s=fresh(ranked,0);
  for(const p of ranked.demo(s)) ranked.tap(p,s);
  assert.ok(ranked.timeout(s));
  assert.ok(!has(picture(ranked,s,1,1),'arc',172,41,12));
});

test('a centred departure earns an escort plus one for the unused swing, even after a missed pass',()=>{
  const g=campaignStages[38].game;
  for(let seed=0;seed<128;seed++) for(const n of [0,1,2]) {
    const s=fresh(g,seed),[a,b]=s.passes;
    if(n===1) g.tap(a+.1,s);
    const p=n===1?b:n===2?a:a+.044;
    g.step(p,s);
    assert.equal(has(picture(g,s,p),'fillRect',s.targetX-10,26,20,1),n>0);
    g.tap(p,s);
    assert.equal(g.step(1,s),'win');
    assert.equal(g.perfect(1,s),n>0);
    const count=t=>picture(g,s,1,t).filter(([op,x,y,r])=>op==='arc'&&r===10).length;
    assert.equal(count(.3),0);
    assert.equal(count(1),n);
  }
});
