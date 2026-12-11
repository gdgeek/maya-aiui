import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages } from '../pages/index/catalog.js';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';

const fresh=(g,seed=0)=>g.create(roundRandom(g.id,seed));
function trace(draw) {
  const calls=[];
  draw(new Proxy({}, {get:(_,name)=>(...args)=>calls.push([name,...args])}));
  assert.ok(calls.flat().every(x=>typeof x!=='number'||Number.isFinite(x)));
  return calls;
}

function sparkle(frame,n,s,i=0,held=false) {
  if(n===31 && !s.bowls[i+1]) return false;
  const [x,y,r]=n===27?[held?s.seams[s.cuts[i]]:172+.82*(s.seams[s.cuts[i]]-s.knifeX),65,4]:n===31?
    [s.bowls[i+1].x+s.bowls[i+1].width/2+7,s.bowls[i+1].y-4-(held?8:0),4]:[[150,190,229][i]+8,held?78:60,3];
  return frame.some(([op,a,b,w,h])=>op==='fillRect'&&a===x-1&&b===y-r&&w===2&&h===2*r);
}

for(const n of [27,31,32]) {
  const {game:g}=campaignStages[n-1];
  test(g.id+' marks contacts once, survives skipped frames and keeps precision visible without motion',()=>{
    for(let seed=0;seed<32;seed++) {
      const s=fresh(g,seed), sparse=structuredClone(s), plan=g.demo(s);
      assert.deepEqual(s,sparse,'planning must leave the live contact history untouched');
      for(const p of plan) g.tap(p,sparse);
      g.step(1,sparse);
      let count=0;
      for(let tick=1;tick<=1200&&!s.verdict;tick++) {
        const p=tick/1200;
        while(plan.length&&plan[0]<=p) {
          g.tap(plan.shift(),s);
          assert.equal(g.completedSteps(s),count);
        }
        g.step(p,s);
        if(g.completedSteps(s)===count) continue;
        assert.equal(g.completedSteps(s),++count);
        const copy=structuredClone(s);
        const draw=reducedMotion=>trace(c=>g.draw(c,p,s,{reducedMotion}));
        const still=draw(true), moving=draw(false);
        assert.notDeepEqual(moving,still);
        assert.deepEqual(draw(false),moving,'paused frames stay identical');
        // During a shower only the canopy forecasts precision. The coals
        // show individual centred catches together after the final drop.
        assert.equal(sparkle(still,n,s,count-1),n!==32);
        assert.deepEqual(s,copy);
      }
      assert.equal(count,n===32?3:2);
      assert.deepEqual(s,sparse);
      assert.ok(g.perfect(1,s));
      const held=trace(c=>g.outcome(c,1,s,true,s.tick/1200));
      for(let i=0;i<count;i++) assert.ok(sparkle(held,n,s,i,true));
    }
  });

  test(g.id+' distinguishes centred, ordinary and missed contact',()=>{
    for(const extra of [0,1,100]) {
      const s=fresh(g);
      if(n===32) {
        const d=s.drops[0], tick=Math.ceil((d.born+25/180)*1200);
        g.step((tick-1)/1200,s);
        d.x=s.umbrellaX+s.direction*s.speed/1200+15+extra;
        const before=trace(c=>g.draw(c,s.tick/1200,s,{reducedMotion:true}));
        const star=before.some(([op,x,y])=>op==='moveTo'&&x===s.umbrellaX+16&&y===31);
        assert.equal(star,false,'a straight catch never invites another tap');
        g.step(tick/1200,s);
      } else {
        if(n===27) s.knifeX=s.seams[0]+s.tolerance*.75+extra;
        else Object.assign(s.bowl,{x:s.bowls[0].x+10+extra,vx:0});
        g.tap(0,s);
        g.step(0.11,s);
      }
      assert.equal(g.completedSteps(s),extra===100?0:1);
      const still=trace(c=>g.draw(c,s.tick/1200,s,{reducedMotion:true}));
      if(n!==32) assert.equal(sparkle(still,n,s),extra===0);
      else {
        assert.equal(sparkle(still,n,s),false);
        if(extra===100) {
          assert.equal(s.verdict,'lose');
          const miss=trace(c=>g.outcome(c,1,s,false,s.tick/1200));
          assert.equal(sparkle(miss,n,s,0,true),false);
          continue;
        }
        for(const p of g.demo(s)) g.tap(p,s);
        assert.equal(g.step(1,s),'win');
        assert.equal(g.perfect(1,s),extra===0);
        const held=trace(c=>g.outcome(c,1,s,true,s.tick/1200));
        assert.deepEqual([0,1,2].map(i=>sparkle(held,n,s,i,true)),[extra===0,true,true]);
      }
    }
  });
}

test('recutting the same seam does not replay its accent',()=>{
  const {game:g}=campaignStages[26], s=fresh(g);
  s.knifeX=s.seams[0];
  g.tap(0,s);
  g.step(0.1,s);
  const first=structuredClone(s.cutMarks);
  s.knifeX=s.seams[0];
  g.tap(0.1,s);
  g.step(0.2,s);
  assert.equal(g.completedSteps(s),1);
  assert.deepEqual(s.cutMarks,first);
});

test('rice and bowls retain ranked physics and keep contact history local to campaign',()=>{
  for(const [n,key] of [[27,'cutMarks'],[31,'landings']]) {
    const {game:g}=campaignStages[n-1], ranked=weekTwoGames.find(b=>b.id===g.id);
    const s=fresh(g), base=fresh(ranked);
    for(const p of g.demo(s)) {
      g.tap(p,s);
      ranked.tap(p,base);
    }
    g.step(1,s);
    ranked.step(1,base);
    delete s[key];
    if(n===31) { assert.equal(s.rhythm,0); delete s.rhythm; }
    assert.deepEqual(s,base);
  }
});
