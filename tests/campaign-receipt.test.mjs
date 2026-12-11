import assert from 'node:assert/strict';
import test from 'node:test';
import { gameData } from '../pages/index/game-data.generated.js';
import { campaignReceipt, closingFactories } from '../pages/index/night-market-closing.js';
import { roundRandom } from '../pages/index/round-order.js';
import { openingGuide, playTap, updateRound } from '../pages/index/round-runtime.js';

const spec = gameData['week-two'].games.find(g => g.id === 'w2-receipt');
const game = campaignReceipt(spec);
const create = seed => game.create(roundRandom(game.id,seed));

function run(initial,taps) {
  const s=structuredClone(initial);
  let p=0, i=0, verdict;
  while (!verdict) {
    p=Math.min(1,p+1/120,taps[i]??1);
    verdict=updateRound(game,p,s).verdict;
    if (!verdict && p===taps[i]) {
      i++;
      verdict=playTap(game,p,s).verdict;
    }
  }
  return {win:verdict==='win',perfect:game.perfect(p,s),state:s};
}

test('all four hook routes give the demonstration room for independent early and late pulls',()=>{
  const routes=new Set();
  let fixedWins=0;
  for(let seed=0;seed<128;seed++) {
    const s=create(seed), plan=game.demo(s);
    routes.add(s.hookPull+':'+s.hanging);
    assert.deepEqual(s,create(seed));
    assert.equal(game.lessonSteps(s).length,3);
    assert.equal(openingGuide(game,s,3).at,plan[0]);
    for(const ms of [0,60,150]) for(let mask=0;mask<(ms?8:1);mask++) {
      const taps=plan.map((p,i)=>p+(mask & (1<<i)?ms:-ms)/game.duration);
      const result=run(s,taps);
      assert.ok(result.win,'seed '+seed+' ±'+ms+' mask '+mask);
      if(ms<=60) assert.ok(result.perfect);
    }
    for(const ms of [-150,150]) for(let i=0;i<3;i++) {
      const taps=plan.map((p,j)=>p+(i===j?ms/game.duration:0));
      assert.ok(run(s,taps).win);
    }
    if(run(s,[496,3350,4268].map(ms=>ms/game.duration)).win) fixedWins++;
  }
  assert.equal(routes.size,4);
  assert.ok(fixedWins>0 && fixedWins<96,'one memorized rhythm should not solve every layout');
});

function arrows(s,p) {
  const strokes=[];
  let line,disc,white;
  const ctx={
    beginPath(){line=[];},moveTo(x,y){line.push(x,y);},lineTo(x,y){line.push(x,y);},
    stroke(){strokes.push(line);},strokeRect(){},fillRect(){},arc(x,y,r){disc=x===172 && y===39 && r===20;},
    fill(){if(disc) white=this.fillStyle==='#ffffff';},closePath(){},
  };
  game.draw(ctx,p,s);
  const count=strokes.filter(a=>a[1]===31 && a[2]===a[0]-8 && a[3]===39).length;
  assert.equal(white,count===2);
  if(!count && !s.reeling) assert.ok(strokes.some(a=>a.join()==='165,32,179,46'),'blocked pulls show a cross');
  return count;
}

test('the visible cross, single arrow and double arrow predict actual contact, grazing and clean passage',()=>{
  for(const seed of [0,1,8,11]) {
    const initial=create(seed), signals=new Set();
    if(initial.hookPull===2) game.tap(.03,initial);
    for(let tick=180;tick<=720;tick+=5) {
      const p=tick/1200, s=structuredClone(initial);
      game.step(p,s);
      const before=structuredClone(s);
      const signal=arrows(s,p);
      const hint=game.hint(p,s);
      assert.deepEqual(s,before,'help and repeated draws cannot move the reel');
      signals.add(signal);
      assert.match(hint,[/等卷轴亮/,/能擦边/,/点一下/][signal]);
      const rest=s.hookPull===1?[p+.14,p+.28]:[p+.14];
      const result=runFromCrossing(s,p,rest);
      assert.equal(result.win,signal>0);
      assert.equal(result.perfect,signal===2);
      if(signal===1) assert.ok(game.precisionReview(1,result.state));
      if(!signal) assert.match(game.retryHint(result.state),/挂住/);
    }
    assert.equal(signals.size,3);
  }
});

test('following the visible double arrows with a 150 ms reaction needs no knowledge of the route',()=>{
  let clean=0;
  for(let seed=0;seed<128;seed++) {
    const s=create(seed);
    for(let ms=0;ms<game.duration && !s.verdict;ms+=20) {
      const p=ms/game.duration;
      game.step(p,s);
      if(!s.verdict && arrows(s,p)===2) {
        ms+=150;
        game.tap(ms/game.duration,s);
      }
    }
    assert.equal(game.timeout(s),true,'seed '+seed);
    if(game.perfect(1,s)) clean++;
  }
  assert.ok(clean>=120,'a normal reaction should usually clear the hook cleanly');
});

test('the last pixel still counts at timeout and keeps the crossing review',()=>{
  const s=create(8), p=755/1200;
  const result=runFromCrossing(s,p,[p+.14,p+.28]);
  assert.ok(result.win);
  assert.ok(s.length>30 && s.length<=31);
  assert.ok(game.precisionReview(1,s));
});

function runFromCrossing(s,p,rest) {
  assert.equal(game.tap(p,s),null,'the hook catches during travel');
  for(const at of rest) if(game.tap(at,s)) break;
  return {win:game.timeout(s),perfect:game.perfect(1,s),state:s};
}

test('a busy pull preserves the next lesson marker and ranked play keeps its original reel',()=>{
  const ranked=closingFactories[spec.type](spec);
  for(const seed of [0,1,8,11]) {
    const old=ranked.create(roundRandom(spec.id,seed));
    assert.equal(old.hookPull,undefined);
    assert.equal(old.hookX,spec.params.hookX);
    assert.equal(ranked.demo(old)[0],.073);
    const s=create(seed), [first,...rest]=game.demo(s);
    const next=playTap(game,first,s,openingGuide(game,s,3)).guide;
    const extra=playTap(game,first+.04,s,next);
    assert.ok(extra.ignored);
    assert.equal(extra.guide.at,next.at);
    for(const p of rest) game.tap(p,s);
    assert.equal(game.timeout(s),true);
    assert.equal(game.perfect(1,s),true);
  }
});

test('each last usable reel tick leaves exactly enough time including intermediate stops',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=create(seed);
    for(const [i,t] of game.demo(s).entries()) {
      game.step(t,s);
      // Isolate the mechanical deadline from the swinging obstacle.
      for(const late of [0,1]) {
        const copy={...s,hookX:-999};
        const at=(s.deadlines[i]+late)/1200;
        game.step(at,copy);
        assert.equal(arrows(copy,at),late?0:2);
        if(late) assert.equal(copy.verdict,'lose');
        while(!copy.verdict && copy.taps<3 && copy.tick<1200) {
          game.tap(copy.tick/1200,copy);
          while(!copy.verdict && copy.reeling && copy.tick<1200) game.step((copy.tick+1)/1200,copy);
        }
        assert.equal(game.timeout(copy),!late);
      }
      game.tap(t,s);
    }
  }
});

function picture(draw) {
  const marks=[];
  draw(new Proxy({}, {get:(o,k)=>o[k]??((...args)=>marks.push([k,o.fillStyle,o.strokeStyle,...args]))}));
  return marks;
}

test('a miss holds the impact, then demonstrates the missed strip at a real white opening',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++) {
    const initial=create(seed), plan=game.demo(initial);
    for(const missed of [0,1,2]) {
      const s=structuredClone(initial);
      for(const t of plan.slice(0,missed)) game.tap(t,s);
      const model=structuredClone(s);
      game.step(plan[missed],model);
      assert.equal(arrows(model,plan[missed]),2);
      if(missed===s.hookPull-1) {
        for(let tick=s.tick;tick<900&&!s.caught;tick+=12) {
          const p=tick/1200;
          game.step(p,s);
          if(!s.reeling && !arrows(s,p)) {
            game.tap(p,s);
            game.step(1,s);
          }
        }
        assert.ok(s.caught);
        routes.add(s.hookPull+':'+s.hanging);
      } else assert.equal(game.timeout(s),false);
      const before=structuredClone(s);
      const show=(t,reducedMotion=false)=>picture(c=>game.outcome(c,t,s,false,s.tick/1200,{resultMarked:true,reducedMotion}));
      assert.deepEqual(show(0),picture(c=>game.draw(c,s.tick/1200,s)));
      const goal=picture(c=>game.draw(c,plan[missed],model));
      assert.deepEqual(show(1),goal);
      assert.deepEqual(show(0,true),goal);
      assert.deepEqual(s,before);
    }
  }
  assert.equal(routes.size,4);
});

test('the two grey tabs close in on the same reel only before a usable crossing',()=>{
  let seen=0;
  for(let seed=0;seed<64;seed++) {
    const s=create(seed);
    if(s.hookPull===2) game.tap(.03,s);
    const ticks=Math.floor(360*1200/s.duration);
    for(const {start} of s.windows) {
      if(start-ticks<s.tick) continue;
      let prev=Infinity;
      for(let tick=start-ticks;tick<=start;tick+=3) {
        const p=tick/1200;
        game.step(p,s);
        const tabs=still=>picture(c=>game.draw(c,p,s,{reducedMotion:still}))
          .filter(([op,,,x,y])=>op==='moveTo' && y===33 && x>198 && x<210);
        assert.equal(tabs(true).length,0);
        const visible=tabs(false);
        if(s.reeling || tick===start || start>s.deadlines[s.taps]) {
          assert.equal(visible.length,0);
          continue;
        }
        assert.equal(visible.length,1);
        assert.ok(visible[0][3]<prev);
        prev=visible[0][3];
        seen++;
      }
    }
  }
  assert.ok(seen>500);
});

test('idle and skipped frames stop on the same first impossible tick at each strip',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=create(seed);
    for(const p of game.demo(s)) {
      const fine=structuredClone(s), skip=structuredClone(s), last=s.deadlines[s.taps];
      assert.equal(game.step(last/1200,fine),null);
      assert.equal(game.step((last+1)/1200,fine),'lose');
      assert.equal(game.step(1,skip),'lose');
      assert.equal(skip.tick,last+1);
      assert.deepEqual(skip,fine);
      game.tap(p,s);
    }
    assert.equal(game.step(1,s),'win');
  }
});

test('the last single arrow still saves the ticket, even on a mastered return',()=>{
  const s=create(8),p=755/1200;
  game.step(p,s);
  assert.equal(arrows(s,p),1);
  assert.equal(game.hint(p,s),'能擦边，点一下');
  assert.equal(game.objectLed(p,s),false);
  const result=runFromCrossing(s,p,[p+.14,p+.28]);
  assert.ok(result.win && !result.perfect);
});
