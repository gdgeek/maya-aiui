import test from 'node:test';
import assert from 'node:assert/strict';
import { weekTwoGames, weekTwoStages } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { openingGuide, tapRound, updateRound } from '../pages/index/round-runtime.js';

const game=weekTwoStages.find(s=>s.game.id==='w2-grill').game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const start=(seed,g=game)=>g.create(roundRandom(g.id,seed));

test('three readable fires, a shared reaction window and a later ordinary flip',()=>{
  const windows=new Map();
  for(let seed=0;seed<256;seed++) {
    const initial=start(seed), [at]=game.demo(initial);
    assert.deepEqual(initial,start(seed));
    assert.equal(openingGuide(game,initial,2).at,at);
    const fire=game.replayVariant(initial);
    assert.match(game.lessonSteps(initial)[0],[/旺火/,/很匀/,/慢慢/][fire]);
    const times=windows.get(fire) || [];
    times.push(at*game.duration);
    windows.set(fire,times);
    for(const ms of [-150,-60,0,60,150,1000]) {
      const s=start(seed), p=at+ms/game.duration;
      updateRound(game,p,s);
      assert.match(game.hint(p,s),/翻一下/);
      tapRound(game,p,s);
      assert.match(game.hint(p,s),/等出炉/);
      assert.equal(updateRound(game,1,s).verdict,'win');
      assert.equal(game.perfect(1,s),ms!==1000);
      if(ms===1000) assert.match(game.precisionReview(1,s),/翻晚/);
    }
  }
  assert.equal(windows.size,3);
  for(const fire of [0,1]) {
    assert.ok(Math.min(...windows.get(fire+1))-Math.max(...windows.get(fire))>800);
  }
  assert.notEqual(game,ranked);
  assert.deepEqual(game.params,ranked.params);
  assert.equal(game.duration,ranked.duration);
  const original=start(0,ranked);
  assert.equal(original.fire,undefined);
  assert.deepEqual(ranked.demo(original),[(ranked.params.ready+.10)/(ranked.params.heatRate*original.rate)]);
});

test('early flips can be saved by watching the other check, burns still explain the missed turn',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=start(seed), [at]=game.demo(s);
    tapRound(game,at*.5,s);
    assert.match(game.hint(at*.5,s),/等脸变白/);
    const abandoned=structuredClone(s);
    assert.equal(updateRound(game,1,abandoned).verdict,'lose');
    assert.match(game.retryHint(abandoned),/第一面还生/);
    for(let p=at*.5;p<1;p+=.012) {
      if(updateRound(game,p,s).hint.includes('翻一下')) { tapRound(game,p,s); break; }
    }
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
    assert.match(game.precisionReview(1,s),/只翻一次/);
    const burnt=start(seed);
    assert.equal(updateRound(game,1,burnt).verdict,'lose');
    assert.match(game.retryHint(burnt),/烤焦/);
  }
});

function stars(p,s,end) {
  const before=structuredClone(s);
  let count=0;
  function point(x,y) {
    // The original burnt ending lets smoke drift through the top edge.
    const smoke=s.burnt && end!=null && x>=140 && x<=260;
    assert.ok(x>=0 && x<=344 && y>=(smoke ? -2 : 0) && y<=91);
  }
  const ctx={
    beginPath(){},stroke(){},moveTo:point,lineTo:point,
    strokeRect(x,y,w,h){point(x,y);point(x+w,y+h);},
    fillRect(x,y,w,h){
      point(x,y);point(x+w,y+h);
      if(x===146 && y===42 && w===13 && h===1 && this.fillStyle==='#111111') count++;
    },
  };
  if(end==null) game.draw(ctx,p,s);
  else game.outcome(ctx,end,s,s.verdict==='win',p);
  assert.deepEqual(s,before);
  return count;
}

test('the single star mouth matches the precise window even with uneven frames',()=>{
  for(const seed of [0,1,2]) {
    const s=start(seed);
    let first=null;
    for(let ms=0;ms<game.duration;ms+=101) {
      const p=ms/game.duration;
      if(updateRound(game,p,s).verdict) break;
      const direct=start(seed);
      updateRound(game,p,direct);
      assert.deepEqual(s,direct);
      const active=s.heat[0]>=game.params.ready && s.heat[0]<=game.params.ready+.18;
      assert.equal(stars(p,s),active ? 1 : 0);
      if(active && first==null) first=p;
    }
    assert.ok(first>0);
    const win=start(seed);
    tapRound(game,first+.04,win);
    for(let i=0;i<20;i++) {
      const p=first+.04+i*.005;
      updateRound(game,p,win);
      stars(p,win);
    }
    updateRound(game,1,win);
    assert.ok(game.perfect(1,win));
    for(let i=0;i<=24;i++) {
      stars(1,win,i/24);
      stars(1,s,i/24);
    }
  }
});
