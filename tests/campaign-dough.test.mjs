import test from 'node:test';
import assert from 'node:assert/strict';
import { weekTwoGames, weekTwoStages } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { openingGuide, playTap, tapRound, updateRound } from '../pages/index/round-runtime.js';

const game=weekTwoStages.find(s=>s.game.id==='w2-dough').game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const start=(seed,g=game)=>g.create(roundRandom(g.id,seed));

function turn(initial,at,g=game) {
  const s=structuredClone(initial);
  tapRound(g,at,s);
  const verdict=updateRound(g,1,s).verdict;
  return {s,verdict,precise:g.perfect(1,s)};
}

function frame(p,s,end,view) {
  const paths=[],rects=[];
  let line;
  function bounds(x,y) {
    assert.ok(Number.isFinite(x+y) && x>=0 && x<=344 && y>=0 && y<=91,x+','+y);
  }
  const ctx={
    beginPath(){line=[];}, moveTo(x,y){bounds(x,y);line.push(x,y);},
    lineTo(x,y){bounds(x,y);line.push(x,y);}, stroke(){paths.push(line);},
    fillRect(x,y,w,h){bounds(x,y);bounds(x+w,y+h);rects.push([x,y,w,h,this.fillStyle]);},
    strokeRect(x,y,w,h){bounds(x,y);bounds(x+w,y+h);},
  };
  if(end==null) game.draw(ctx,p,s);
  else game.outcome(ctx,end,s,s.verdict==='win',p,view);
  return {paths,rects};
}

test('each dough batch teaches one turn with room for reaction and a later ordinary clear',()=>{
  const lengths=new Set(), times=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=start(seed), [at]=game.demo(s);
    assert.deepEqual(s,start(seed));
    assert.equal(game.demo(s).length,1);
    assert.equal(openingGuide(game,s,2).at,at);
    lengths.add(s.thickness.length);
    times.add(Math.floor(at*game.duration/500));
    for(const ms of [-300,-150,-60,0,60,150,300,1000]) {
      const result=turn(s,at+ms/game.duration);
      assert.equal(result.verdict,'win','seed '+seed+', offset '+ms);
      assert.equal(result.precise,ms!==1000);
      if(!result.precise) assert.match(game.precisionReview(1,result.s),/星/);
    }
  }
  assert.equal(lengths.size,3);
  assert.ok(times.size>=3);
});

test('the same fixed turn no longer clears every sheet, and the ranked factory stays unchanged',()=>{
  assert.notEqual(game,ranked);
  let wins=0, rankedWins=0, rankedPrecise=0;
  for(let seed=0;seed<64;seed++) {
    const at=2789/game.duration;
    wins+=Number(turn(start(seed),at).verdict==='win');
    const original=start(seed,ranked);
    assert.equal(original.thickness.length,13);
    const result=turn(original,at,ranked);
    rankedWins+=Number(result.verdict==='win');
    rankedPrecise+=Number(result.precise);
  }
  assert.ok(wins>0 && wins<32);
  assert.equal(rankedWins,64);
  assert.equal(rankedPrecise,49); // Exact 2789 ms, roundRandom seeds 0 through 63.
});

test('follow the visible double arrow, even on coarse frames, and turn only once',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=start(seed);
    let ready;
    for(let ms=0;ms<game.duration;ms+=113) {
      const p=ms/game.duration;
      const {hint,verdict}=updateRound(game,p,s);
      if(verdict) break;
      if(!ready && hint.includes('到头了')) {
        const {paths,rects}=frame(p,s);
        assert.equal(paths.filter(a=>a.length===6 && a[1]===34 && a[3]===41).length,2);
        assert.ok(paths.some(a=>a.length===18),'star visible');
        ready={p,bar:rects.findLast(r=>r[1]===59)[2]};
      }
      if(ready && !s.taps && p-ready.p>=0.035) {
        const bar=frame(p,s).rects.findLast(r=>r[1]===59)[2];
        assert.ok(bar<ready.bar);
        tapRound(game,p,s);
        assert.match(game.hint(p,s),/停手/);
      }
    }
    assert.equal(s.taps,1);
    assert.ok(game.perfect(1,s));
  }
});

test('a near-edge return can finish; a short pass and a crushed edge have different advice',()=>{
  for(const seed of [0,1,2]) {
    const initial=start(seed), early=structuredClone(initial);
    tapRound(game,early.travel-.002,early);
    assert.match(game.hint(early.travel,early),/停手/);
    assert.equal(updateRound(game,1,early).verdict,'win');
    assert.equal(game.perfect(1,early),false);
    assert.match(game.precisionReview(1,early),/晚/);
    const short=turn(initial,initial.travel/2);
    assert.equal(short.verdict,'lose');
    assert.match(game.retryHint(short.s),/没擀到头/);
    const late=structuredClone(initial);
    assert.equal(updateRound(game,1,late).verdict,'lose');
    assert.equal(late.torn,late.thickness.length-1);
    assert.match(game.retryHint(late),/压破/);
    for(const s of [short.s,late,turn(initial,game.demo(initial)[0]).s]) {
      const before=structuredClone(s);
      for(let i=0;i<=30;i++) frame(1,s,i/30);
      assert.deepEqual(s,before);
    }
  }
});

test('first short reversal catches the pin, then two live reminders repair without a star',()=>{
  for(let seed=0;seed<256;seed++) {
    const s=start(seed), p=s.travel*(.08+.77*(seed%7)/6);
    const repair=playTap(game,p,s,openingGuide(game,s,3)).guide;
    assert.match(game.hint(p,s),/往右/);
    assert.ok(repair.at>p+.06);
    const x=s.x, at=repair.at+(seed%3-1)*.025;
    updateRound(game,at,s);
    assert.equal(s.x,x);
    const last=playTap(game,at,s,repair).guide;
    assert.ok(last.at>at);
    updateRound(game,last.at,s);
    assert.ok(s.arrived!=null);
    assert.ok(!frame(last.at,s).paths.some(path=>path.length===18));
    const hold=playTap(game,last.at,s,last).guide;
    assert.equal(hold.at,null);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
  }
  assert.equal(ranked.retryPlan,undefined);
});

test('an ordinary clean turn rolls the same patches at double speed',()=>{
  const saved=[];
  for(let seed=0;seed<256;seed++) {
    const s=start(seed), [p]=game.demo(s);
    tapRound(game,p,s);
    assert.equal(s.fast,true);
    const normal=structuredClone(s), startTick=s.tick;
    normal.fast=false;
    for(const r of [normal,s]) assert.equal(updateRound(game,1,r).verdict,'win');
    assert.deepEqual(s.thickness,normal.thickness);
    assert.equal(s.x,normal.x);
    assert.equal(s.tick-startTick,Math.ceil((normal.tick-startTick)/2));
    saved.push((normal.tick-s.tick)*game.duration/1200);
    const near=start(seed);
    tapRound(game,near.travel-.002,near);
    assert.equal(near.brake,undefined);
    assert.equal(near.fast,true);
    assert.equal(updateRound(game,1,near).verdict,'win');
  }
  assert.ok(saved.sort((a,b)=>a-b)[128]>400);
});

test('watching one fixed pin at 10 Hz with 220 ms reaction finds every clean turn and every brake rescue',()=>{
  const pin=r=>r[0]===158 && r[1]===15 && r[2]===28 && r[3]===52;
  const eye=r=>r[0]===166 && r[2]===4 && r[1]+r[3]/2===36;
  for(let seed=0;seed<128;seed++) for(const brake of [false,true]) {
    const s=start(seed);
    if(brake) game.tap(s.travel*.4,s);
    let woke=false,turns=0;
    for(let ms=Math.ceil(s.tick*s.duration/1200);ms<s.duration;ms+=100) {
      const p=ms/s.duration;
      if(game.step(p,s)) break;
      const {rects,paths}=frame(p,s);
      const wood=rects.find(pin);
      assert.ok(wood);
      if(wood[4]!=='#ffffff') {
        if(rects.find(eye)?.[3]>3) woke=true;
        continue;
      }
      const arrows=paths.filter(a=>a.length===6 && a[1]===34 && a[3]===41);
      assert.equal(arrows.length,2);
      assert.ok(arrows.every(a=>Math.sign(a[2]-a[0])===(s.brake!=null?1:-1)));
      if(s.brake==null) assert.ok(woke);
      ms+=220;
      game.tap(ms/s.duration,s);
      turns++;
    }
    assert.equal(turns,brake?2:1);
    assert.equal(s.verdict,'win');
    assert.equal(game.perfect(1,s),!brake);
  }
});

test('a stall replays its right arrow and a crushed sheet replays its actual clean left turn',()=>{
  for(let seed=0;seed<24;seed++) for(const brake of [false,true]) {
    const s=start(seed), expected=start(seed);
    const p=brake?s.travel*.39:game.demo(s)[0];
    if(brake) {
      game.tap(p,s);
      game.tap(p,expected);
    } else game.step(p,expected);
    assert.equal(game.step(1,s),'lose');
    const before=structuredClone(s);
    const lesson=frame(brake?expected.brake:p,expected);
    const omitCross=f=>({...f,paths:f.paths.slice(0,-2)});
    assert.deepEqual(omitCross(frame(1,s,0)),frame(1,s));
    assert.deepEqual(omitCross(frame(1,s,1)),lesson);
    assert.deepEqual(s,before);
  }
});

test('a repaired sheet that tears at the edge rehearses its playable plain turn without restoring the star',()=>{
  const lengths=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=start(seed);
    lengths.add(s.thickness.length);
    game.tap(.02,s);
    game.tap(.09,s);
    const live=structuredClone(s);
    assert.equal(game.step(1,s),'lose');
    assert.equal(s.torn,s.thickness.length-1);
    const at=s.arrived+.05;
    game.step(at,live);
    const expected=frame(at,live);
    const replay=(t,reducedMotion=false)=>frame(1,s,t,{resultMarked:true,reducedMotion});
    assert.notDeepEqual(replay(.27),expected);
    assert.deepEqual(replay(.61),expected);
    assert.deepEqual(replay(1),expected);
    assert.deepEqual(replay(0,true),expected);
    const result=turn(live,at);
    assert.equal(result.verdict,'win');
    assert.equal(result.precise,false);
  }
  assert.equal(lengths.size,3);
});

test('the smiling pin ignores trailing presses without changing the sheet or the earned grade',()=>{
  for(let seed=0;seed<128;seed++) for(const delay of [.05,.16]) {
    const s=start(seed), at=s.travel+delay;
    const guide=playTap(game,at,s,openingGuide(game,s,3)).guide;
    const untouched=structuredClone(s);
    for(const offset of [0,.025,.04]) {
      const hit=playTap(game,at+offset,s,guide);
      assert.equal(hit.ignored,true);
      assert.equal(game.handsOff(at+offset,s),true);
    }
    assert.equal(updateRound(game,1,s).verdict,'win');
    updateRound(game,1,untouched);
    assert.deepEqual(s,untouched);
    assert.equal(game.perfect(1,s),delay===.05);
  }
});

test('a last-second brake rescue rolls the same dough as an earlier turn, without a precision star',()=>{
  let squeezed=0;
  for(let seed=0;seed<256;seed++) {
    const s=start(seed);
    tapRound(game,.01,s);
    assert.equal(game.handsOff(.01,s),false);
    tapRound(game,.165,s);
    const ordinary=structuredClone(s);
    tapRound(game,s.travel+.21,ordinary);
    const at=s.travel+.355;
    tapRound(game,at,s);
    if(s.stride>2) squeezed++;
    assert.equal(game.handsOff(at,s),true);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(updateRound(game,1,ordinary).verdict,'win');
    assert.equal(s.x,ordinary.x);
    assert.deepEqual(s.thickness,ordinary.thickness);
    assert.equal(game.perfect(1,s),false);
  }
  assert.ok(squeezed>0);
});
