import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

const [pipe,coffee,socks,ship]=[7,8,9,13].map(i=>weekOneStages[i]);
function start({game,tier,duration,openingLesson},seed) {
  return createRoundState(game,roundRandom(game.id,seed),{
    tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed,
  });
}
function finish(game,s,times) {
  assert.ok(times.every(Number.isFinite));
  let verdict,p=0,i=0;
  while(!verdict) {
    p=Math.min(1,p+1/120,times[i]??1);
    verdict=updateRound(game,p,s).verdict;
    if(!verdict && p===times[i]) {
      i++;
      verdict=tapRound(game,p,s);
    }
  }
  assert.equal(verdict,'win');
  assert.equal(i,times.length);
  return {precise:game.perfect(p,s),review:game.perfect(p,s)?null:game.precisionReview(p,s)};
}

for(const stage of [pipe,coffee,socks,ship]) {
  const {game}=stage;
  test(game.id+' demonstration earns a stamp, with no extra ranked rule or state',()=>{
    const base=stage.chapter.games.find(g=>g.id===game.id);
    const ranked=sprintGamePresentation(base,stage);
    assert.equal(ranked.tap,base.tap);
    assert.equal(ranked.perfect,base.perfect);
    assert.equal(ranked.precisionTip,undefined);
    for(let seed=0;seed<128;seed++) {
      const s=start(stage,seed);
      assert.equal(s.campaignPrecision,true);
      const r=start({...stage,game:ranked},seed);
      assert.deepEqual(r,start({...stage,game:base},seed));
      assert.equal(r.campaignPrecision,undefined);
      assert.ok(finish(game,s,game.demo(s)).precise,'seed '+seed);
      assert.ok(game.perfect(1,JSON.parse(JSON.stringify(s))));
    }
  });
}

test('one extra revolution, corrected pours and unnecessary switches still win with specific advice',()=>{
  for(let seed=0;seed<64;seed++) {
    const a=start(pipe,seed), turns=pipe.game.demo(a).length;
    // Pass the solution once and undo it before the confirmation settles.
    const extra=Array.from({length:turns+4},(_,i)=>0.12+i*0.05);
    assert.match(finish(pipe.game,a,extra).review,new RegExp('转'+turns+'下'));

    const b=start(coffee,seed), pours=coffee.game.demo(b);
    const left=b.plan[0]!==b.lamps[0];
    const corrected=pours.length?[pours[0]-0.1,pours[0]-0.05,...pours]:[.38,.44];
    assert.match(finish(coffee.game,b,corrected).review,left?/第一杯/:/第二杯/);
    assert.match(finish(coffee.game,start(coffee,seed),[0.01,...pours]).review,/白框/);

    const c=start(ship,seed), switches=ship.game.demo(c);
    const cycle=Array.from({length:c.modeCount},(_,i)=>0.05+i*0.04);
    assert.match(finish(ship.game,c,[...cycle,...switches]).review,/第一道/);
    const d=start(ship,seed);
    // Make the extra switches while the ship is still approaching the
    // second gate, even when the matching emblems shorten that leg.
    const probe=structuredClone(d);
    if(switches.length) tapRound(ship.game,switches[0],probe);
    const aligned=Math.max(probe.gates[0],switches.at(-1)??0);
    assert.match(finish(ship.game,d,[...switches,...cycle.map(p=>p+aligned)]).review,
      d.repeatRoute?/两道相同/:/第二道/);
  }
});

test('a switch at gate one counts towards the next leg and a press at the finish cannot spend a stamp',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=start(ship,seed), [first]=ship.game.demo(s);
    if(!s.startsAligned) tapRound(ship.game,first,s);
    if(s.requests[0]!==s.requests[1]) tapRound(ship.game,s.gates[0],s);
    assert.equal(tapRound(ship.game,ship.game.finishAt(s),s),'win');
    assert.ok(ship.game.perfect(s.gates[1],s));
  }
});

const slot=0.92/3;
const center=i=>0.08+(i+0.5)*slot;
function lit(s,i,offset) {
  const x=172, before=structuredClone(s);
  let sparkle=false;
  const ctx=new Proxy({
    fillRect(left,y,w,h) {
      if(left===x-6 && y===56 && w===13 && h===1) sparkle=true;
    },
  },{get:(obj,key)=>obj[key]??(()=>{})});
  socks.game.draw(ctx,center(i)+((s.beats?.[i]??0)+offset)*slot,s);
  assert.deepEqual(s,before);
  return sparkle;
}

test('all three groups including the decoy keep the same beat width at their own tempo, exactly matching the collection window',()=>{
  const {game}=socks;
  for(let seed=0;seed<32;seed++) {
    const s=start(socks,seed), taps=game.demo(s);
    for(const offset of [-0.26,-0.201,-0.2,0,0.2,0.201,0.26]) {
      const expected=Math.abs(offset)<=0.2;
      for(let i=0;i<3;i++) assert.equal(lit(s,i,offset),expected);
      for(let j=0;j<2;j++) {
        const plan=[...taps];
        plan[j]+=offset*slot;
        const result=finish(game,structuredClone(s),plan);
        assert.equal(result.precise,expected);
        if(!expected) {
          const index=Math.floor((taps[j]-0.08)/slot);
          assert.ok(result.review.includes(['左组','中组','右组'][index]));
          assert.match(result.review,offset<0?/早/:/晚/);
        }
      }
    }
    // A duplicate contact cannot collect the same group or rewrite its beat.
    const [a,b]=taps;
    assert.ok(finish(game,structuredClone(s),[a,a+0.07,b]).precise);
    assert.equal(finish(game,structuredClone(s),[a-0.07,a,b]).precise,false);
    const ranked=sprintGamePresentation(socks.chapter.games.find(g=>g.id===game.id),socks);
    assert.equal(lit(start({...socks,game:ranked},seed),0,0),false);
  }
});
