import assert from 'node:assert/strict';
import test from 'node:test';
import { weekTwoGames, weekTwoStages } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { openingGuide, playTap, tapRound, updateRound } from '../pages/index/round-runtime.js';

const pan=weekTwoStages[7].game, straw=weekTwoStages[8].game;
const start=(game,seed)=>game.create(roundRandom(game.id,seed));
function play(game,s,taps) {
  let p=0,i=0,v;
  while(!v) {
    p=Math.min(1,p+1/120,taps[i]??1);
    v=updateRound(game,p,s).verdict;
    if(!v && p===taps[i]) {
      i++;
      v=tapRound(game,p,s);
    }
  }
  return v;
}

for(const game of [pan,straw]) {
  test(game.id+' follows visible cues, reaches precision and tolerates early and late taps',()=>{
    const timings=new Set();
    for(let seed=0;seed<128;seed++) {
      const initial=start(game,seed), taps=game.demo(initial);
      assert.deepEqual(initial,start(game,seed));
      assert.ok(game.lessonSteps(initial).length>=taps.length);
      timings.add(Math.round(taps[1]*game.duration/500));
      const exact=structuredClone(initial);
      for(const [i,p] of taps.entries()) {
        const {hint,verdict}=updateRound(game,p,exact);
        assert.equal(verdict,null);
        if(game===pan) assert.match(hint,/亮星了/);
        else if(i) assert.match(hint,/双箭头亮/);
        tapRound(game,p,exact);
      }
      assert.equal(updateRound(game,1,exact).verdict,'win');
      assert.ok(game.perfect(1,exact));
      for(let i=-1;i<taps.length;i++) for(const ms of [-150,150]) {
        const plan=taps.map((p,j)=>i===-1||i===j?p+ms/game.duration:p);
        assert.equal(play(game,structuredClone(initial),plan),'win',game.id+' seed '+seed);
      }
    }
    assert.ok(timings.size>=2);
  });

  test(game.id+' an extra press costs only the campaign precision stamp and keeps the next marker',()=>{
    for(const seed of [0,1,4,6]) {
      const s=start(game,seed), [first,...rest]=game.demo(s);
      const next=playTap(game,first,s,openingGuide(game,s,3)).guide;
      assert.ok(next?.at!=null);
      const extra=playTap(game,first+0.05,s,next);
      assert.equal(extra.ignored,true);
      assert.equal(extra.guide.at,next.at);
      assert.equal(s.taps,1);
      for(const p of rest) tapRound(game,p,s);
      assert.equal(updateRound(game,1,s).verdict,'win');
      assert.equal(game.perfect(1,s),false);
      assert.match(game.precisionReview(1,s),/多点/);
    }
    const ranked=weekTwoGames.find(g=>g.id===game.id), r=start(ranked,1);
    assert.notEqual(ranked,game);
    const [first,...rest]=ranked.demo(r);
    tapRound(ranked,first,r);
    assert.ok(playTap(ranked,first+0.05,r,null).ignored);
    for(const p of rest) tapRound(ranked,p,r);
    assert.equal(updateRound(ranked,1,r).verdict,'win');
    assert.ok(ranked.perfect(1,r));
  });
}

test('one stationary star predicts a whole clean, including reversals and the last partial stroke',()=>{
  for(let seed=0;seed<20;seed++) for(let frame=0;frame<80;frame++) {
    const s=start(pan,seed),p=frame/80;
    updateRound(pan,p,s);
    const stars=[],spots=[];
    const ctx=new Proxy({
      fillRect(x,y,w,h){if(w===13&&h===1) stars.push([x+6,y])},
      arc(x,y,r){if(r===5) spots.push(x)},
    },{get:(obj,key)=>obj[key]??(()=>{})});
    pan.draw(ctx,p,s);
    assert.deepEqual(spots,s.stains.map(v=>172+(v.x-s.brushX)*.56));
    tapRound(pan,p,s);
    assert.equal(updateRound(pan,1,s).verdict,'lose','one stroke cannot clear both patches');
    assert.deepEqual(stars,pan.completedSteps(s)?[[172,32]]:[]);
  }
});

test('the pearl alternates recovery lengths and a late single arrow still works',()=>{
  for(const seed of [1,6]) {
    const s=start(straw,seed), taps=straw.demo(s);
    assert.equal(taps.length,3);
    tapRound(straw,taps[0],s);
    const first=s.resetTime;
    const late=taps[1]+0.055;
    assert.match(updateRound(straw,late,s).hint,/也能推/);
    tapRound(straw,late,s);
    assert.ok(Math.abs(first-s.resetTime)>0.08);
    tapRound(straw,taps[2]+0.055,s);
    assert.equal(updateRound(straw,1,s).verdict,'win');
    assert.equal(straw.perfect(1,s),false);
  }
});

test('the old blind rhythms no longer earn every stamp',()=>{
  for(const [game,ms] of [[pan,[395,3182]],[straw,[620,1690,2764]]]) {
    const outcomes=new Set();
    for(let seed=0;seed<128;seed++) {
      const s=start(game,seed);
      play(game,s,ms.map(t=>t/game.duration));
      outcomes.add(game.perfect(1,s));
    }
    assert.deepEqual(outcomes,new Set([false,true]));
  }
});

// Play by watching just one object, without the text, clock, help
// marker or sound. Sample every 100 ms and allow 150 ms to respond.
test('watching only the brush star or the arrow on the pearl earns both stamps',()=>{
  for(const g of [pan,straw]) for(let seed=0;seed<128;seed++) {
    const s=start(g,seed);
    let scheduled=null, presses=0;
    for(let ms=0;ms<g.duration && !s.verdict;ms+=50) {
      const p=ms/g.duration;
      g.step(p,s);
      if(s.verdict) break;
      if(ms===scheduled) {
        g.tap(p,s);
        presses++;
        scheduled=null;
        continue;
      }
      if(ms%100 || scheduled!=null) continue;
      let lit=false;
      const ctx=new Proxy({
        fillRect(x,y,w,h) {
          if(g===pan && x===166 && y===32 && w===13 && h===1) lit=true;
        },
        lineTo(x,y) {
          if(g===straw && y===40 && this.lineWidth===3.5 && Math.abs(x-172)<10) lit=true;
        },
      },{get:(o,k)=>o[k]??(()=>{})});
      g.draw(ctx,p,s);
      if(lit) scheduled=ms+150;
    }
    assert.equal(g.step(1,s),'win',g.id+' '+seed);
    assert.equal(presses,g===straw && s.thick?3:2);
    assert.ok(g.perfect(1,s),g.id+' '+seed);
  }
});
