import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,renewGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

const bridge=weekTwoStages[15].game;
const ranked=weekTwoGames.find(g=>g.id===bridge.id);
const fresh=(seed,g=bridge)=>g.create(roundRandom(g.id,seed));
const finish=(s,p)=>{
  assert.equal(playTap(bridge,p,s,null).verdict,null);
  return updateRound(bridge,1,s).verdict;
};
function draw(s,p,end) {
  const before=structuredClone(s), marks=[];
  const c=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  if(end==null) bridge.draw(c,p,s);
  else bridge.outcome(c,end,s,s.verdict==='win',p);
  assert.deepEqual(s,before);
  return marks;
}

test('all outward bridge landings survive, and the return centre stays hittable after a coarse frame',()=>{
  assert.equal(ranked.retryCue,undefined);
  const meals=new Set();
  for(let seed=0;seed<512;seed++) {
    const s=fresh(seed), plain=fresh(seed,ranked);
    assert.deepEqual(s,plain);
    const [first]=bridge.demo(s);
    assert.deepEqual(ranked.demo(plain),[first]);
    meals.add(bridge.replayVariant(s));
    const cue=openingGuide(bridge,s,3);
    // Even at the outer lip the first pass still works. Don't move
    // the marker to the return pass until the player actually misses.
    const lip=first+30*.78/215-1e-7;
    assert.equal(renewGuide(bridge,s,cue,lip),cue);
    const missed=first+.15;
    const next=renewGuide(bridge,s,cue,missed);
    assert.ok(next.at>missed+.05);
    assert.equal(renewGuide(bridge,s,cue,lip+.001).at,next.at);
    assert.equal(openingGuide(bridge,s,2).repeat,undefined);
    for(const offset of [-.1088,-.06,0,.06,.1088]) {
      const p=first+offset, old=structuredClone(plain), now=structuredClone(s);
      ranked.tap(p,old);
      assert.equal(ranked.timeout(old),true);
      assert.equal(finish(now,p),'win');
      assert.equal(now.reach,old.reach);
      assert.equal(bridge.perfect(1,now),ranked.perfect(1,old));
    }
    for(const ms of [-500,-150,0,150,500]) {
      const p=next.at+ms/bridge.duration, copy=structuredClone(s);
      assert.equal(finish(copy,p),'win');
      assert.equal(bridge.perfect(1,copy),Math.abs(ms)<=150);
      if(ms===-500) assert.match(bridge.precisionReview(1,copy),/晚/);
      if(ms===500) assert.match(bridge.precisionReview(1,copy),/早/);
    }
    const idle=structuredClone(s);
    assert.equal(updateRound(bridge,next.at+.075,idle).verdict,null);
    assert.equal(renewGuide(bridge,idle,next,next.at+.09),null);
    assert.equal(updateRound(bridge,next.at+.107,idle).verdict,'lose');
    assert.match(bridge.retryHint(idle),/两趟/);
  }
  assert.equal(meals.size,3);
});

test('the white landing block and its star agree with the actual drop on both passes; the landing cannot be tapped away',()=>{
  for(const seed of [2,0,5]) {
    const initial=fresh(seed), [first]=bridge.demo(initial);
    const next=bridge.retryCue(first+.12,initial).at;
    for(let p=.01;p<next+.1;p+=.002) {
      const marks=draw(initial,p);
      const lit=marks.some(([op,x,y,w,h])=>op==='fillRect' && y===62 && w===initial.width && h===18);
      const star=marks.some(([op,x,y,w,h])=>op==='fillRect' && x>70 && y===71 && w===20 && h===1);
      const copy=structuredClone(initial);
      assert.equal(finish(copy,p)==='win',lit);
      assert.equal(bridge.perfect(1,copy),star);
    }
    const s=fresh(seed);
    playTap(bridge,next,s,null);
    assert.ok(playTap(bridge,next+.03,s,null).ignored);
    assert.equal(s.taps,1);
    assert.equal(updateRound(bridge,next+.059,s).verdict,null);
    assert.equal(updateRound(bridge,next+.061,s).verdict,'win');
    assert.equal(bridge.perfect(1,s),true);
    for(const t of [0,.35,.75,1]) draw(s,next+.061,t);
    const short=fresh(seed);
    assert.equal(finish(short,next+.095),'lose');
    assert.match(bridge.retryHint(short),/缩得太短/);
    draw(short,1,1);
  }
});

test('watching just the landing at 60 ms intervals leaves time to react on either pass',()=>{
  for(let seed=0;seed<128;seed++) for(const wait of [false,true]) for(const aim of ['white','star']) {
    const s=fresh(seed);
    let seen=false, returned=false, landed=false;
    for(let ms=seed%60;ms<bridge.duration;ms+=60) {
      const p=ms/bridge.duration;
      if(updateRound(bridge,p,s).verdict) break;
      let white=false, star=false;
      const c=new Proxy({fillRect(x,y,w,h){
        if(x>70 && y===62 && h===18) white=true;
        if(x>70 && y===71 && w===20 && h===1) star=true;
      }},{get:(obj,k)=>obj[k]??(()=>{})});
      bridge.draw(c,p,s);
      if(!white && seen) returned=true;
      if(white) seen=true;
      if((wait && !returned) || !(aim==='star'?star:white)) continue;
      assert.equal(finish(s,(ms+140)/bridge.duration),'win');
      if(aim==='star') assert.ok(bridge.perfect(1,s));
      landed=true;
      break;
    }
    assert.ok(landed,'seed '+seed);
  }
});

test('the diner saves one late outward press but still needs a real return drop',()=>{
  for(let seed=0;seed<128;seed++){
    const s=fresh(seed),[first]=bridge.demo(s),at=first+.12;
    const q=openingGuide(bridge,s,3),action=playTap(bridge,at,s,q);
    assert.ok(action.ignored);
    assert.equal(s.drop,null);
    assert.equal(s.blockedAt,at);
    assert.match(bridge.hint(at,s),/托住/);
    assert.equal(bridge.readyCue(at,s),false);
    const back=bridge.retryCue(at,s).at;
    assert.equal(action.guide.at,back);
    assert.ok(draw(s,at).some(([op,x,y])=>op==='lineTo' && y===61 && x>61+s.gap+s.width));
    const idle=structuredClone(s);
    assert.equal(updateRound(bridge,1,idle).verdict,'lose');
    assert.match(bridge.retryHint(idle),/托住/);
    assert.equal(finish(structuredClone(s),at+.003),'lose');
    assert.ok(bridge.readyCue(back,s));
    assert.doesNotMatch(bridge.hint(back,s),/星/);
    assert.ok(!draw(s,back).some(([op,,y,w,h])=>op==='fillRect' && y===71 && w===20 && h===1));
    assert.equal(finish(s,back),'win');
    assert.equal(bridge.perfect(1,s),false);
    assert.match(bridge.precisionReview(1,s),/托住/);
    const old=fresh(seed,ranked);
    ranked.tap(at,old);
    assert.equal(old.blockedAt,undefined);
    assert.equal(ranked.timeout(old),false);
  }
});
