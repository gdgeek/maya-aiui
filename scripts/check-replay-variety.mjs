// Reuse the same wall-clock taps across unfamiliar layouts. These example
// plans are a repeatable comparison, not an optimum or a human success rate.
import assert from 'node:assert/strict';
import { campaignStages, campaignDuration } from '../pages/index/catalog.js';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, openingGuide, playTap, updateRound } from '../pages/index/round-runtime.js';

const plans = new Map([
  [3,[3872]], [8,[1026,1998,2970]], [11,[1054,2844]], [12,[924,1509]], [13,[1690,2350]], [14,[1545,4772]], [15,[1020,3886]], [22,[694,2018]], [23,[1259]], [25,[2432]], [26,[2789]],
  [28,[395,3182]], [29,[620,1690,2764]],
  [30,[520,1997,2884]], [31,[2100,3710]], [32,[1900,3800]], [33,[650,2184,3718]], [35,[496,3350,4268]], [37,[3270]],
]);

function replay(game, initial, duration, taps) {
  const state = structuredClone(initial);
  let frame=0, i=0, p=0, verdict;
  while (!verdict) {
    const next = Math.min(duration,frame*1000/60);
    if (i<taps.length && taps[i]<next) {
      p=taps[i++]/duration;
      verdict=playTap(game,p,state,null).verdict;
    } else {
      frame++;
      p=next/duration;
      verdict=updateRound(game,p,state).verdict;
    }
  }
  if (verdict!=='win') return 0;
  return game.perfect(p,state) ? 2 : 1;
}

// The unshifted demo is already checked separately.
function* timingOffsets(count, independent, prefix=[]) {
  if (!independent) {
    for (const ms of [-150,150]) {
      yield Array(count).fill(ms);
      for (let i=0;i<count;i++) {
        const single=Array(count).fill(0);
        single[i]=ms;
        yield single;
      }
    }
    return;
  }
  if (prefix.length===count) {
    if (prefix.some(Boolean)) yield prefix;
    return;
  }
  for (const ms of [-150,0,150]) yield* timingOffsets(count,true,[...prefix,ms]);
}

const rows=[];
for (const [number,fixed] of plans) {
  const stage=campaignStages[number-1];
  const {game,tier,duration,openingLesson}=stage;
  const clock=campaignDuration(stage);
  // Rebuild the old two ship routes with their original gate distances.
  // The market games previously used ranked rules on the campaign clock.
  const original=number===14 ? {...game,observeTap(p,s) {
    // The historical first gate never moved after a switch. Keep its
    // crossing fixed while still recording precision and the final leg.
    const gates=s.gates;
    game.observeTap(p,s);
    s.gates=gates;
    delete s.entry;
  },create(random,profile) {
    const s=stage.chapter.games.find(g=>g.id===game.id).create(random,profile);
    if(random()<.4) s.requests[1]=s.requests[0];
    s.repeatRoute=s.requests[0]===s.requests[1];
    s.campaignPrecision=true;
    return s;
  }} : [22,23,25,26,30,31,33,35].includes(number) ? weekTwoGames.find(g=>g.id===game.id) : null;
  let wins=0, precise=0, shifted=0, previous=0;
  for (let seed=128;seed<256;seed++) {
    const initial=g=>createRoundState(g,roundRandom(g.id,seed),
      {tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed});
    const s=initial(game);
    if (original) previous+=Number(replay(original,initial(original),clock,fixed)>0);
    const result=replay(game,s,clock,fixed);
    wins+=Number(result>0);
    precise+=Number(result===2);
    const demo=game.demo(s).map(p=>p*clock);
    assert.equal(replay(game,s,clock,demo),2,game.id+' seed '+seed);
    // Include opposite errors on consecutive taps for the new routes.
    for (const delta of timingOffsets(demo.length,Boolean(original) || [8,11,12,13,28].includes(number))) {
      const plan=demo.map((at,j)=>at+delta[j]);
      // An off-centre bowl moves the next target. Read that rim before
      // applying the second independent timing error.
      if(number===31) {
        const copy=structuredClone(s);
        const next=playTap(game,plan[0]/clock,copy,openingGuide(game,copy,3)).guide;
        plan[1]=next.at*clock+delta[1];
      }
      assert.ok(replay(game,s,clock,plan)>0,game.id+' seed '+seed+' '+plan);
      shifted++;
    }
  }
  // Stopping on the first correct angle is still easy. The optional
  // pressure beat should distinguish a timed repair from repeated turns.
  if (number===8) assert.ok(wins===128 && precise<wins);
  if (original) assert.ok(wins<previous,game.id+' should reward reading the new layout');
  rows.push({关卡:number,名称:game.title,固定点击毫秒:fixed.join(' / '),原版通过:original?previous:'—',固定通过:wins,固定精准:precise,示范精准:128,偏移通过:shifted});
}
console.table(rows);
