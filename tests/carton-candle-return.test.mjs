import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,renewGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

const cat=weekTwoStages[16].game,fan=weekTwoStages[17].game;
const fresh=(g,seed)=>g.create(roundRandom(g.id,seed));
function picture(g,p,s,end) {
  const before=structuredClone(s),ops=[];
  const c=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite)); ops.push([op,...args]);
  }});
  if(end==null) g.draw(c,p,s);
  else g.outcome(c,end,s,s.verdict==='win',p);
  assert.deepEqual(s,before);
  return ops;
}
function wait(g,s) {
  const q=openingGuide(g,s,3);
  for(let p=q.at+.003;p<1;p+=.003) {
    updateRound(g,p,s);
    const next=renewGuide(g,s,q,p);
    if(next!==q) return next;
  }
}
test('all three lures let the cat spring off the rim, giving a second centred close even after the first arrow expires',()=>{
  const variants=new Set(),ends=new Set();
  for(let seed=0;seed<512;seed++) {
    const s=fresh(cat,seed), q=wait(cat,s);
    assert.ok(q.at>cat.demo(s)[0]+.2);
    variants.add(cat.replayVariant(s));
    for(const ms of [-175,0,175]) {
      const r=structuredClone(s),p=q.at+ms/r.duration;
      assert.match(cat.hint(p,r),/盖箱/);
      playTap(cat,p,r,q);
      assert.ok(playTap(cat,p+.01,r,null).ignored);
      assert.equal(updateRound(cat,1,r).verdict,'win');
      assert.equal(cat.perfect(1,r),true);
      if(!ms) ends.add(JSON.stringify(picture(cat,1,r,1)));
    }
  }
  assert.equal(variants.size,3);
  assert.equal(ends.size,3);
});
test('a visible late arrow honours the close, including one too late for the usual lid animation',()=>{
  const s=fresh(cat,42);
  const p=.97;
  assert.match(cat.hint(p,s),/盖箱/);
  playTap(cat,p,s,null);
  assert.equal(updateRound(cat,1,s).verdict,'win');
  assert.equal(cat.perfect(1,s),false);
  assert.match(cat.precisionReview(1,s),/早/);
  picture(cat,1,s,1);
  const ranked=weekTwoGames.find(g=>g.id===cat.id);
  assert.equal(ranked.retryCue,undefined);
});
test('missed gusts can reverse the order, relighting only the cue for the remaining candle',()=>{
  const sides=new Set(),ends=new Set();
  let centred=0,ordinary=0;
  for(let seed=0;seed<512;seed++) {
    const s=fresh(fan,seed), q=wait(fan,s);
    sides.add(fan.replayVariant(s));
    if(!q) continue;
    for(const ms of [-50,0,50]) {
      const r=structuredClone(s),p=q.at+ms/r.duration;
      const next=playTap(fan,p,r,q).guide;
      assert.ok(next?.at>p+.1,'seed '+seed);
      const extra=playTap(fan,p+.03,r,next);
      assert.equal(extra.ignored,true);
      assert.equal(extra.guide.at,next.at);
      playTap(fan,next.at-ms/r.duration,r,extra.guide);
      assert.equal(updateRound(fan,1,r).verdict,'win');
      assert.equal(fan.completedSteps(r),2);
      if(fan.perfect(1,r)) centred++; else ordinary++;
      if(!ms) ends.add(JSON.stringify(picture(fan,1,r,1)));
    }
  }
  assert.equal(sides.size,2);
  assert.equal(ends.size,4,'the last candle chooses cat or rabbit, precision adds the cradle');
  assert.ok(centred>900 && ordinary>0);
  assert.ok(centred+ordinary>=3*430);
});
test('an early weak puff gets two actionable reminders, never a precision stamp',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=fresh(fan,seed);
    const zero=((1-s.phase/Math.PI)%1+1)%1*s.period/2;
    let q=playTap(fan,zero,s,openingGuide(fan,s,3)).guide;
    assert.ok(q?.at>zero);
    for(let i=0;i<2;i++) q=playTap(fan,q.at,s,q).guide;
    assert.equal(updateRound(fan,1,s).verdict,'win');
    assert.equal(fan.perfect(1,s),false);
  }
  assert.equal(weekTwoGames.find(g=>g.id===fan.id).retryPlan,undefined);
});

test('the final legal puff still travels all the way, but a motionless miss does not wait until timeout',()=>{
  const s=fresh(fan,0);
  s.phase=Math.PI/2-2*Math.PI*.9/s.period;
  s.lit[0]=false;
  s.snuffedAt[0]=.2;
  const late=structuredClone(s);
  playTap(fan,.9,s,null);
  assert.equal(updateRound(fan,.99,s).verdict,null);
  assert.equal(updateRound(fan,1,s).verdict,'win');
  assert.equal(updateRound(fan,.90001,late).verdict,'lose');
});
