import assert from 'node:assert/strict';
import test from 'node:test';
import { weekTwoGames, weekTwoStages } from '../pages/index/night-market.js';
import { sprintDeck } from '../pages/index/sprint-course.js';
import { roundRandom } from '../pages/index/round-order.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';
import { createArcadeCues } from '../pages/index/arcade-cues.js';
import { campaignDuration, campaignStages } from '../pages/index/catalog.js';

const normal = weekTwoGames.find(g => g.id === 'w2-cap');
const fast = weekTwoStages.find(stage => stage.game.id === normal.id).game;
const start = (game, seed) => game.create(roundRandom(game.id,seed));
const physical = ({x,y,vx,vy,trail,bounced,tick}) => ({x,y,vx,vy,trail,bounced,tick});

test('the shared first sweep preserves the original aim, collisions, landing and precision', () => {
  assert.equal(sprintDeck.find(({ game }) => game.id === normal.id).game, fast);
  assert.notEqual(fast,normal);
  const reached = new Set();
  for (let seed=0;seed<32;seed++) {
    const [ideal] = normal.demo(start(normal,seed));
    assert.deepEqual(fast.demo(start(fast,seed)),[ideal]);
    for (const at of [0.02,ideal-0.05,ideal,ideal+0.05,start(fast,seed).restart-.001]) {
      const a=start(normal,seed), b=start(fast,seed);
      assert.equal(updateRound(fast,at,b).verdict,updateRound(normal,at,a).verdict);
      const {restart,...original}=b;
      assert.ok(at<restart && restart<=b.sweep);
      assert.deepEqual(a,original);
      assert.equal(tapRound(normal,at,a),null);
      assert.equal(tapRound(fast,at,b),null);
      assert.equal(a.launchedAt,undefined);
      assert.equal(b.launchedAt,at);
      // Compare at matching *physical* instants, including a jump straight
      // to the last legal simulation tick for a shot too late to land.
      let result;
      for (const fraction of [0.15,0.43,0.74,1]) {
        const p = at+(1-at)*fraction;
        const slow = updateRound(normal,p,a).verdict;
        const quick = updateRound(fast,at+(p-at)/6,b).verdict;
        assert.deepEqual(physical(b),physical(a));
        assert.equal(quick,slow);
        result=quick;
        if (result) break;
      }
      assert.ok(result);
      assert.ok(b.tick<=1200);
      assert.equal(fast.perfect(1,b),normal.perfect(1,a));
      if (at===ideal) assert.equal(fast.perfect(1,b),true);
      if (at>restart-.002) assert.equal(result,'lose');
      reached.add(result==='lose'?'miss':fast.perfect(1,b)?'precise':'ordinary');
    }
  }
  assert.deepEqual(reached,new Set(['miss','ordinary','precise']));
});

test('both sweeps play the same short arc, sounding the board once with time to see the return',()=>{
  const stage=campaignStages.find(({game})=>game.id===fast.id);
  for(let seed=0;seed<128;seed++) {
    const first=start(fast,seed), [aim]=fast.demo(first);
    const duration=campaignDuration(stage,0,0,first);
    const flights=[aim,aim+first.restart].map(at=>{
      const s=structuredClone(first), cues=createArcadeCues(fast);
      assert.equal(cues.tap(at,s,tapRound(fast,at,s)),'pop');
      let bounce=null;
      const frames=[];
      for(let i=1;i<=22;i++) {
        const p=at+i*1000/(30*duration), before=s.bounced;
        updateRound(fast,p,s);
        const sound=cues.update(p,s);
        if(!before && s.bounced) {
          assert.equal(sound,'click');
          assert.equal(cues.update(p,s),null);
          bounce=i;
        } else assert.equal(sound,null);
        frames.push({tick:s.tick,x:s.x,y:s.y,bounced:s.bounced});
        if(s.verdict) break;
      }
      assert.equal(s.verdict,'win');
      assert.ok(bounce>=10 && frames.length-bounce>=4);
      return frames;
    });
    assert.equal(flights[0].length,flights[1].length);
    flights[0].forEach((a,i)=>{
      const b=flights[1][i];
      assert.equal(a.tick,b.tick);
      assert.equal(a.bounced,b.bounced);
      // Subtracting restart from a fractional second aim can round by an ulp.
      assert.ok(Math.abs(a.x-b.x)<1e-8 && Math.abs(a.y-b.y)<1e-8);
    });
  }
});

test('extra taps, paused frames and a JSON restore cannot move the launcher or restart the accelerated clock', () => {
  const s=start(fast,7), [at]=fast.demo(s);
  const lines=[];
  const ctx=new Proxy({lineTo:(x,y)=>lines.push([x,y])},{get:(obj,k)=>obj[k]??(()=>{})});
  function tip(p,state) {
    lines.length=0;
    fast.draw(ctx,p,state);
    return lines.find(([x])=>x>60&&x<80);
  }
  const aimed=tip(at,s);
  assert.ok(aimed);
  tapRound(fast,at,s);
  const copy=JSON.parse(JSON.stringify(s));
  tapRound(fast,at+0.04,copy);
  assert.equal(copy.launchedAt,at);
  updateRound(fast,at+0.04,s);
  assert.deepEqual(physical(copy),physical(s));
  const frozen=structuredClone(copy);
  updateRound(fast,at+0.04,copy);
  assert.deepEqual(tip(at+0.04,copy),aimed);
  assert.deepEqual(copy,frozen);
  assert.equal(updateRound(fast,1,copy).verdict,'win');
  assert.deepEqual(tip(1,copy),aimed);
});

test('the cap demonstration stays precise and leaves time for a late ricochet', () => {
  for (let seed=0;seed<512;seed++) {
    const original=start(fast,seed), [at]=fast.demo(original);
    assert.deepEqual(original,start(fast,seed));
    for (const ms of [-150,-80,0,80,150]) {
      const s=structuredClone(original);
      tapRound(fast,at+ms/s.duration,s);
      assert.equal(updateRound(fast,1,s).verdict,'win','seed '+seed+' offset '+ms);
      if (!ms) assert.ok(fast.perfect(1,s));
    }
  }
});

test('a cap still in flight at the deadline gets timing advice, unlike a landed miss', () => {
  for (const game of [normal,fast]) {
    const late=start(game,41);
    tapRound(game,0.3394054030410173,late);
    assert.equal(updateRound(game,1,late).verdict,'lose');
    assert.ok(late.bounced && late.y<72);
    assert.match(game.retryHint(late),/早点弹/);
    const miss=start(game,41);
    tapRound(game,0.02,miss);
    assert.equal(updateRound(game,1,miss).verdict,'lose');
    assert.doesNotMatch(game.retryHint(miss),/早点弹/);
  }
});

test('a skipped frame still bends the wake at the audible collision on both sweeps',()=>{
  function lines(s,p,reducedMotion=false) {
    const marks=[], before=structuredClone(s);
    fast.draw(new Proxy({}, {get:(_,op)=>(...args)=>{
      if(op==='lineTo'||op==='moveTo') marks.push(args);
    }}),p,s,{reducedMotion});
    assert.deepEqual(s,before);
    return marks;
  }
  for(const again of [false,true]) {
    const s=start(fast,0), [aim]=fast.demo(s), at=aim+(again?s.restart:0);
    tapRound(fast,at,s);
    const replay=structuredClone(s);
    let p=at;
    while(!s.bounced && p<1) updateRound(fast,p+=.001,s);
    const hit=s.impact;
    assert.ok(hit);
    assert.ok(Math.abs(hit.x-174-(hit.y-15)*20/42)<.4);
    p+=.008;
    updateRound(fast,p,replay);
    assert.deepEqual(replay.impact,hit);
    const marks=lines(replay,p);
    assert.ok(marks.some(([x,y])=>x===hit.x && y===hit.y));
    assert.deepEqual(lines(JSON.parse(JSON.stringify(replay)),p),marks);
    const rays=marks=>marks.filter(([x,y])=>x>hit.x+10 && x<213 && Math.abs(y-hit.y)<=11);
    assert.equal(rays(marks).length,6);
    const still=rays(lines(replay,p,true));
    updateRound(fast,p+.004,replay);
    assert.deepEqual(rays(lines(replay,p+.004,true)),still);
    const later=p+.024;
    updateRound(fast,later,replay);
    assert.equal(rays(lines(replay,later)).length,0);
  }
  const ranked=start(normal,0);
  tapRound(normal,normal.demo(ranked)[0],ranked);
  assert.equal(updateRound(normal,1,ranked).verdict,'win');
  assert.equal(ranked.impact,undefined);
});

test('contrast follows the cap from the launcher to the rebound and then the bucket',()=>{
  const s=start(fast,7),[at]=fast.demo(s);
  function inks(p) {
    const marks=[];
    const c=new Proxy({moveTo(x,y){
      if((x===43 && y===69) || (x===174 && y===15)) marks.push(this.strokeStyle);
    }},{get:(o,k)=>o[k]??(()=>{})});
    fast.draw(c,p,s);
    return marks;
  }
  assert.deepEqual(inks(at),['#b8b8b8','#b8b8b8']);
  tapRound(fast,at,s);
  assert.deepEqual(inks(at),['#b8b8b8','#666666']);
  let p=at;
  while(!s.bounced && p<1) updateRound(fast,p+=.001,s);
  assert.ok(s.bounced);
  assert.deepEqual(inks(p),['#666666','#666666']);
});
