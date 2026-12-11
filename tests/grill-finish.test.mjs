import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

const game=weekTwoStages[4].game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const start=seed=>game.create(roundRandom(game.id,seed));
function image(s,t) {
  const before=structuredClone(s),marks=[];
  const ctx=new Proxy({},{get:(_,name)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([name,...args]);
  }});
  if(t==null) game.draw(ctx,s.tick/1200,s);
  else game.outcome(ctx,t,s,s.verdict==='win',s.tick/1200);
  assert.deepEqual(s,before);
  return marks;
}
const sparks=marks=>marks.filter(([op,x,y,w,h])=>op==='fillRect' && x===146 && y===42 && w===13 && h===1).length;

test('finishing the raw side is faster only after a cooked side has left the flame',()=>{
  const endings=new Map();
  for(let seed=0;seed<256;seed++) {
    const s=start(seed), [p]=game.demo(s);
    updateRound(game,p,s);
    assert.equal(sparks(image(s)),1);
    const g=playTap(game,p,s,openingGuide(game,s,3)).guide;
    assert.equal(g.at,null);
    const first=s.heat[0], flip=s.tick;
    updateRound(game,p+.06,s);
    assert.ok(image(s).some(([op,x,y,w,h])=>op==='lineTo' && x===112 && y>25 && y<=42));
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(s.heat[0],first);
    assert.equal(game.perfect(1,s),true);
    // The old constant back-side fire took 207 ticks at the shipped heat rate.
    let heat=0,old=0;
    while(heat<game.params.ready) {heat+=game.params.heatRate/1200*1.92;old++;}
    assert.equal((old-(s.tick-flip))*s.duration/1200,390);
    const pose=image(s,1);
    if(endings.has(s.fire)) assert.deepEqual(pose,endings.get(s.fire));
    endings.set(s.fire,pose);
  }
  assert.equal(new Set([...endings.values()].map(x=>JSON.stringify(x))).size,3);
  assert.equal(ranked.retryPlan,undefined);
  assert.equal(ranked.replanOnTap,undefined);
});

test('a premature flip gets a real second cue, with no false precision spark on either face',()=>{
  for(let seed=0;seed<128;seed++) for(const drift of [-50,0,50]) {
    const s=start(seed), [p]=game.demo(s), early=p*.4;
    const next=playTap(game,early,s,openingGuide(game,s,3)).guide;
    assert.ok(next.at>early);
    const at=next.at+drift/s.duration;
    assert.equal(updateRound(game,at,s).verdict,null);
    assert.ok(s.heat[1]>=game.params.ready);
    assert.equal(sparks(image(s)),0);
    const hold=playTap(game,at,s,next).guide;
    assert.equal(hold.at,null);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
  }
});

test('undoing a good turn restores the original burn window and leaves time to turn back',()=>{
  for(const seed of [0,1,2]) {
    const s=start(seed), [p]=game.demo(s);
    const hold=playTap(game,p,s,openingGuide(game,s,3)).guide;
    const next=playTap(game,p+.03,s,hold).guide;
    const lost=structuredClone(s);
    assert.equal(updateRound(game,1,lost).verdict,'lose');
    assert.match(game.retryHint(lost),/翻回了熟面/);
    assert.ok(image(lost,1).some(([op,x,y])=>op==='lineTo' && x===152 && y===42));
    assert.ok(next.at>p+.03);
    playTap(game,next.at,s,next);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
  }
});
