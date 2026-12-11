import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,renewGuide,playTap,updateRound} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';

const g=weekTwoStages[18].game,ranked=weekTwoGames[18];
const fresh=(seed,game=g)=>game.create(roundRandom(game.id,seed));
function frame(s,p,end) {
  const before=structuredClone(s),ops=[];
  const ctx=new Proxy({},{get:(obj,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push(op==='fillRect'?[op,...args,obj.fillStyle]:[op,...args]);
  }});
  if(end==null) g.draw(ctx,p,s);
  else g.outcome(ctx,end,s,s.verdict==='win',p);
  assert.deepEqual(s,before);
  return ops;
}

test('three centred passes tolerate 150 ms either way, with varied rhythms and passengers and unchanged ranked play',()=>{
  const routes=new Set();
  for(let seed=0;seed<512;seed++) {
    const s=fresh(seed);
    routes.add(g.replayVariant(s));
    for(const at of s.passes) for(const ms of [-150,0,150]) {
      const t=structuredClone(s),p=at+ms/t.duration;
      assert.equal(playTap(g,p,t,null).verdict,null);
      assert.equal(updateRound(g,p+t.delay-.001,t).verdict,null);
      assert.equal(updateRound(g,p+t.delay,t).verdict,'win');
      assert.equal(g.perfect(1,t),true);
    }
  }
  assert.equal(routes.size,24);
  const r=fresh(0,ranked);
  assert.equal(r.passes,undefined);
  assert.equal(ranked.retryPlan,undefined);
  assert.equal(ranked.timeout(r),false);
});

function signal(ops) {
  return {
    ready:ops.some(([op,x,y,w,h,color])=>op==='fillRect' && w===54 && h===22 && color==='#ffffff'),
    star:ops.some(([op,x,y,w,h,color])=>op==='fillRect' && w===20 && h===1 && color==='#080808'),
    rabbit:ops.some(([op,x,y,w,h])=>op==='fillRect' && w===4 && h===11),
  };
}

test('the net predicts the actual insect at impact and marks precision on every playable tick',()=>{
  let checks=0;
  for(const seed of [0,1,2,3,13,77,91,250]) {
    const s=fresh(seed);
    for(let tick=0;tick/1200<s.last;tick++) {
      const p=tick/1200, t={...s};
      const ops=frame(t,p);
      const {ready,star}=signal(ops);
      const lit=g.contactLit(p,t);
      assert.equal(ready,lit);
      playTap(g,p,t,null);
      const future=frame(s,p+s.delay).find(([op,x,y,r])=>op==='arc'&&r===4);
      assert.ok(Math.abs(future[1]-t.swattedAt.x)<1e-8 && Math.abs(future[2]-t.swattedAt.y)<1e-8);
      updateRound(g,p+s.delay,t);
      assert.equal(t.hit,lit);
      assert.equal(g.perfect(p+s.delay,t),star);
      checks++;
    }
  }
  assert.ok(checks>7800);
});

test('one missed swing leaves a real second marker, including through a redundant press and a stalled frame',()=>{
  for(let seed=0;seed<256;seed++) {
    const s=fresh(seed), p=s.passes[0]+.1;
    let q=openingGuide(g,s,3);
    updateRound(g,p,s);
    q=renewGuide(g,s,q,p);
    q=playTap(g,p,s,q).guide;
    assert.ok(q.at>p+s.delay);
    const extra=playTap(g,p+.02,s,q);
    assert.ok(extra.ignored);
    assert.equal(extra.guide.at,q.at);
    assert.equal(s.taps,1);
    const fine=structuredClone(s);
    for(let t=p+.001;t<q.at;t+=.001) updateRound(g,t,fine);
    for(const r of [s,fine]) {
      playTap(g,q.at,r,extra.guide);
      assert.equal(updateRound(g,1,r).verdict,'win');
      assert.ok(g.perfect(1,r));
      frame(r,1,1);
    }
    assert.deepEqual(fine,s);
  }
});

test('the last edge can still land, two misses end immediately, and fast hits keep their sound',()=>{
  const s=fresh(3),last=s.last;
  playTap(g,last-1e-7,s,null);
  assert.equal(updateRound(g,1,s).verdict,'win');
  assert.equal(g.perfect(1,s),false);
  const late=fresh(3);
  assert.equal(playTap(g,last+.001,late,null).verdict,'lose');
  assert.equal(late.taps,0);
  const miss=fresh(3);
  for(const p of miss.passes.slice(0,2)) playTap(g,p+.1,miss,null);
  assert.equal(updateRound(g,1,miss).verdict,'lose');
  assert.ok(miss.tick<1100);
  frame(miss,1,1);
  const cue=createArcadeCues(g), t=fresh(3), p=t.passes[0];
  assert.equal(cue.update(p,t,null),'chime');
  assert.equal(cue.update(p+.001,t,null),null);
  playTap(g,p+.002,t,null);
  assert.equal(cue.tap(p+.002,t,null),'dash');
});

test('the optional passenger boards on the advertised pass, including a recovered or off-centre hit',async()=>{
  const {campaignWinLine}=await import('../pages/index/campaign-handoff.js');
  const first=new Set(), guests=new Set();
  for(let seed=0;seed<192;seed++) {
    const s=fresh(seed);
    first.add(Math.round(g.demo(s)[0]*10));
    guests.add(s.guest);
    assert.ok(g.instruction(s).includes('第'+(s.guest+1)+'趟'));
    for(const [index,delta,miss] of [[0,0,false],[3-s.guest,0,false],[s.guest,.045,false],[s.guest,0,true]]) {
      const t=structuredClone(s),p=t.passes[index]+delta;
      if(miss) playTap(g,t.passes[0]+.1,t,null);
      assert.equal(g.contactLit(p,t),true);
      assert.equal(signal(frameAfterRecovery(t,p)).rabbit,index===s.guest);
      playTap(g,p,t,null);
      assert.equal(updateRound(g,1,t).verdict,'win');
      assert.equal(t.boarded,index===s.guest);
      assert.equal(g.perfect(1,t),delta===0);
      assert.equal(campaignWinLine(g,t,!delta).includes('兔子'),t.boarded);
      assert.equal(frame(t,1,1).some(([op,x,y])=>op==='lineTo'&&x===112&&y===50),t.boarded);
    }
  }
  assert.equal(first.size,3);
  assert.deepEqual(guests,new Set([1,2]));
  function frameAfterRecovery(t,p) { updateRound(g,p,t); return frame(t,p); }
});

test('watching only the net works with a delayed tap, including waiting for the passenger or recovering a miss',()=>{
  for(let seed=0;seed<96;seed++) for(const route of ['first','passenger','recover']) {
    const s=fresh(seed);
    let due=null, missed=false, sawFirst=false;
    for(let ms=0;ms<s.duration&&!s.verdict;ms+=60) {
      const p=ms/s.duration;
      g.step(p,s);
      if(s.verdict) break;
      const sign=signal(frame(s,p));
      if(sign.ready) sawFirst=true;
      if(route==='recover'&&!missed && sawFirst && !sign.ready) {
        g.tap(p,s);
        missed=true;
        continue;
      }
      if(route==='recover'&&!missed) continue;
      if(sign.ready && (route==='first'||(sign.rabbit&&sign.star))) due??=ms+180;
      if(due!=null && ms>=due && !s.strikeAt) g.tap(p,s);
    }
    assert.equal(s.verdict,'win',seed+' '+route);
    assert.equal(s.boarded,route!=='first');
    if(route!=='first') assert.ok(g.perfect(1,s));
    assert.equal(s.taps,route==='recover'?2:1);
  }
});

test('the same centred net shows the miss and a legal ordinary catch on all routes',()=>{
  const routes=new Set();
  function read(s,t,still=false) {
    const stack=[];
    let dx=0,dy=0,lit=false,star=false;
    const c=new Proxy({
      save(){stack.push([dx,dy])},restore(){[dx,dy]=stack.pop()},
      translate(x,y){dx+=x;dy+=y},
      fillRect(x,y,w,h){
        if(w===54 && h===22) {
          assert.equal(x+dx+27,172);
          assert.equal(y+dy+11,34);
          lit=this.fillStyle==='#ffffff';
        }
        if(w===20 && h===1 && this.fillStyle==='#080808') star=true;
      },
    },{get:(o,k)=>o[k]??(()=>{})});
    g.outcome(c,t,s,false,1,{resultMarked:true,reducedMotion:still});
    assert.deepEqual([dx,dy,stack.length],[0,0,0]);
    return {lit,star};
  }
  for(let seed=0;seed<256;seed++) for(const swings of [0,1,2]) {
    const s=fresh(seed);
    routes.add(g.replayVariant(s));
    for(const at of s.passes.slice(0,swings)) g.tap(at+.1,s);
    assert.equal(g.step(1,s),'lose');
    const before=structuredClone(s);
    assert.equal(read(s,0).lit,false);
    assert.deepEqual(read(s,1),{lit:true,star:false});
    assert.deepEqual(read(JSON.parse(JSON.stringify(s)),0,true),{lit:true,star:false});
    assert.deepEqual(s,before);
  }
  assert.equal(routes.size,24);
});

test('a first miss just before the last pass leaves a visible second swing and a usable guide',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=fresh(seed);
    let p=s.passes[2];
    while(g.contactLit(p,s)) p-=1/12000;
    const q=playTap(g,p,s,openingGuide(g,s,3)).guide;
    assert.equal(s.strikeAt,p+s.delay);
    assert.ok((s.last-s.readyAt)*s.duration>=319.99);
    assert.ok(q?.at>s.readyAt && q.at<s.last);
    const skip=structuredClone(s);
    const impact=s.strikeAt;
    updateRound(g,impact,s);
    assert.equal(s.missAt,impact);
    assert.equal(signal(frame(s,impact)).ready,false);
    const mid=(s.missAt+s.readyAt)/2;
    updateRound(g,mid,s);
    assert.ok(frame(s,mid).some(([op,x,y,w,h])=>op==='fillRect' && w===54 && h===22 && Math.abs(y-25)<1e-6));
    for(const copy of [s,skip]) {
      updateRound(g,copy.readyAt,copy);
      assert.equal(signal(frame(copy,copy.readyAt)).ready,true);
      for(const ms of [-50,0,50]) {
        const next=structuredClone(copy);
        const at=q.at+ms/s.duration;
        assert.ok(g.contactLit(at,next));
        playTap(g,at,next,q);
        assert.equal(updateRound(g,1,next).verdict,'win');
        assert.equal(next.taps,2);
      }
    }
    assert.deepEqual(skip,s);
  }
});
