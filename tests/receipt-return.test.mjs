import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,playTap,renewGuide,updateRound} from '../pages/index/round-runtime.js';

const g=weekTwoStages[14].game,ranked=weekTwoGames.find(v=>v.id===g.id);
const start=seed=>g.create(roundRandom(g.id,seed));

function marks(p,s,end) {
  const before=structuredClone(s),lines=[];
  const ctx=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    lines.push([op,...args]);
  }});
  if(end==null) g.draw(ctx,p,s);
  else g.outcome(ctx,end,s,true,p);
  assert.deepEqual(s,before);
  return lines;
}

test('the reel agrees with the first and last safe ticks and never invites an impossible late pull',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=start(seed);
    if(s.hookPull===2) {s.length-=s.pullLength;s.taps=1;}
    for(const w of s.windows) for(const tick of [w.start-1,w.start,w.stop,w.stop+1]) {
      if(tick<0 || tick>1200) continue;
      const p=tick/1200,inside=tick>=w.start && tick<=w.stop;
      // Isolate the clock from the hook. Repeatedly pull on the first
      // available tick so intermediate rounding is included.
      const fast={...s,hookX:-999,tick};
      while(fast.tick<1200 && !fast.verdict) {
        if(!fast.reeling) g.tap(fast.tick/1200,fast);
        g.step((fast.tick+1)/1200,fast);
      }
      const possible=g.timeout(fast);
      assert.equal(g.hint(p,s).includes('双箭头，点'),inside && possible);
      assert.equal(marks(p,s).some(([op,x,y])=>op==='moveTo'&&x===171&&y===31),inside && possible);
      // Probe even the final partial swing by moving this angle to tick zero.
      const probe={...s,phase:s.phase+Math.PI*2*s.cycles*p};
      g.tap(0,probe);g.step(.11,probe);
      assert.equal(probe.closest>=probe.hookRadius+5,inside);
    }
  }
  assert.equal(ranked.retryPlan,undefined);
});

test('a skipped crossing can earn a later clean pass or a last grazing rescue, never a false promise',()=>{
  const outcomes=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=start(seed);
    let q=openingGuide(g,s,3);
    if(s.hookPull===2) q=playTap(g,q.at,s,q).guide;
    const first=q;
    for(let p=q.at+.004;q===first && p<1;p+=.004) {
      updateRound(g,p,s);
      q=renewGuide(g,s,q,p);
    }
    if(!q) {outcomes.add('too late');continue;}
    assert.ok(q.at>first.at);
    for(const drift of [-50,0,50]) {
      let next=q;
      const copy=structuredClone(s);
      while(next?.at!=null) {
        const p=next.at+drift/copy.duration;
        updateRound(g,p,copy);
        next=renewGuide(g,copy,next,p);
        next=playTap(g,p,copy,next).guide;
      }
      assert.equal(updateRound(g,1,copy).verdict,'win','seed '+seed+' drift '+drift);
      outcomes.add(g.perfect(1,copy)?'clean':'grazing');
    }
  }
  assert.equal(outcomes.size,3);
});

test('a late first free pull changes the crossing, and each route folds the paper differently',()=>{
  const endings=new Map();
  for(let seed=0;seed<256;seed++) {
    const s=start(seed);
    let q=openingGuide(g,s,3);
    if(s.hookPull===2) q=playTap(g,q.at+.24,s,q).guide;
    while(q?.at!=null) q=playTap(g,q.at,s,q).guide;
    assert.match(g.hint(s.tick/1200,s),/停手/);
    assert.equal(updateRound(g,1,s).verdict,'win');
    if(!g.perfect(1,s)) continue;
    for(const t of [0,.18,.48,.72]) marks(1,s,t);
    // The clerk stays at the reel centre. Exclude the longer wings
    // earned on a second pass while keeping the glasses and bow.
    const outfit=marks(1,s,1).filter(([,x])=>Math.abs(x-172)<=32);
    const key=g.replayVariant(s);
    if(endings.has(key)) assert.deepEqual(outfit,endings.get(key));
    endings.set(key,outfit);
  }
  assert.equal(new Set([...endings.values()].map(v=>JSON.stringify(v))).size,4);
});
