import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages } from '../pages/index/catalog.js';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { openingGuide, playTap, renewGuide, updateRound } from '../pages/index/round-runtime.js';

const game=campaignStages[29].game;
const start=seed=>game.create(roundRandom(game.id,seed));
const ms=t=>t/game.duration;
const press=(s,g,p)=>playTap(game,p,s,g).guide;
function finish(s,guide,precise) {
  assert.equal(guide.at,null);
  assert.equal(updateRound(game,1,s).verdict,'win');
  assert.equal(game.perfect(1,s),precise);
}

test('a late first breath and a drifting second still earn precision on the live diamonds',()=>{
  for(let seed=0;seed<256;seed++) for(const drift of [-60,0,60]) {
    const s=start(seed), opening=openingGuide(game,s,3), first=opening.at+ms(300);
    const second=press(s,renewGuide(game,s,opening,first),first);
    const third=press(s,second,second.at+ms(drift));
    finish(s,press(s,third,third.at),true);
  }
});

test('a weak third breath gets a fourth marker with room for error',()=>{
  for(let seed=0;seed<256;seed++) for(const drift of [-50,50]) {
    const s=start(seed), first=openingGuide(game,s,3);
    const second=press(s,first,first.at), third=press(s,second,second.at);
    const late=third.at+.118/s.leak/(s.duration/1000);
    const fourth=press(s,third,late);
    assert.match(fourth.text,/补气/);
    const at=fourth.at+ms(drift);
    assert.match(updateRound(game,at,s).hint,/补吹/);
    finish(s,press(s,fourth,at),false);
    assert.equal(s.taps,4);
  }
});

test('a very weak second breath can be rebuilt even near the seal threshold',()=>{
  for(let seed=0;seed<64;seed++) for(const delay of [.13,.14,.3]) {
    const s=start(seed), first=openingGuide(game,s,3);
    const second=press(s,first,first.at);
    let next=press(s,second,second.at+delay);
    while(next?.at!=null) next=press(s,next,next.at);
    finish(s,next,false);
  }
  const late=start(1);
  assert.equal(press(late,openingGuide(game,late,3),.96),null);
  assert.equal(weekTwoGames.find(g=>g.id===game.id).retryPlan,undefined);
});

test('four leak patterns give four paper hats without mutating the completed round',()=>{
  const poses=new Set();
  for(const seed of [0,1,10,11]) {
    const s=start(seed);
    for(const p of game.demo(s)) game.tap(p,s);
    updateRound(game,1,s);
    const before=structuredClone(s), marks=[];
    const ctx=new Proxy({}, {get:(_,op)=>(...args)=>{
      assert.ok(args.every(Number.isFinite));
      marks.push([op,...args]);
    }});
    game.outcome(ctx,1,s,true);
    assert.deepEqual(s,before);
    poses.add(JSON.stringify(marks));
  }
  assert.equal(poses.size,4);
});

test('near the deadline, use the leakier fold and preserve a reliable ordinary win',()=>{
  for(const seed of [10,11]) for(const startAt of [.61,.72]) {
    const s=start(seed);
    const second=press(s,openingGuide(game,s,3),startAt);
    const guide=startAt===.72 ? press(s,second,startAt+ms(75)) : second;
    assert.equal(guide.at,second.at);
    const third=press(s,guide,guide.at);
    finish(s,press(s,third,third.at),startAt===.61);
  }
});
