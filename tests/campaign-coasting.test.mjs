import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

const ship=campaignStages[13], cart=campaignStages[20];
function start({game,tier,duration,openingLesson},seed) {
  return createRoundState(game,roundRandom(game.id,seed),
    {tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed});
}

function ink(game,p,s) {
  const marks=[];
  const ctx=new Proxy({}, {get:(_,key)=>(...args)=>marks.push([key,...args])});
  const previous=structuredClone(s);
  game.draw(ctx,p,s);
  assert.deepEqual(s,previous);
  return marks;
}

test('only a correctly held repeat route keeps the smile through crossing, and the last crossing settles immediately',()=>{
  const {game}=ship;
  const counts=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(ship,seed), taps=game.demo(s);
    counts.add(game.replayVariant(s));
    if(!s.startsAligned) tapRound(game,taps[0],s);
    const [first,last]=s.gates;
    const linked=p=>ink(game,p,s).some(([op,x,y,w,h])=>op==='fillRect'&&x===166&&y===35&&w===12&&h===4);
    assert.ok(linked(first-0.01));
    const crossing=updateRound(game,first,s);
    assert.equal(crossing.verdict,null);
    assert.equal(linked(first),s.repeatRoute);
    if(s.repeatRoute) {
      assert.match(crossing.hint,/一样.*别点/);
      const saved=structuredClone(s);
      tapRound(game,first+0.01,s);
      assert.ok(!linked(first+0.01));
      assert.match(game.hint(first+0.01,s),/换/);
      assert.equal(updateRound(game,last,s).verdict,'lose');
      delete s.approach;
      Object.assign(s,saved);
    } else {
      assert.match(crossing.hint,/换/);
      tapRound(game,taps.at(-1),s);
    }
    const crossingAt=game.finishAt(s);
    assert.ok(crossingAt>first && crossingAt<last);
    assert.equal(updateRound(game,crossingAt-0.00001,s).verdict,null);
    const atGate=structuredClone(s), mode=s.mode;
    assert.equal(tapRound(game,crossingAt,atGate),'win');
    assert.equal(atGate.mode,mode);
    assert.equal(updateRound(game,crossingAt,s).verdict,'win');
    assert.equal(s.completed,2);
    assert.equal(updateRound(game,last,start(ship,seed)).verdict,taps.length?'lose':'win');
  }
  assert.deepEqual(counts,new Set([0,1,2,3]));
});

test('ranked ship still uses the original gate check and waits for timeout',()=>{
  const base=ship.chapter.games.find(g=>g.id===ship.game.id);
  const game=sprintGamePresentation(base,ship);
  assert.equal(game.step,base.step);
  assert.equal(game.tap,base.tap);
  assert.equal(game.failed,base.failed);
  const s=start({...ship,game},1);
  for(const p of game.demo(s)) tapRound(game,p,s);
  assert.equal(updateRound(game,s.gates.at(-1),s).verdict,null);
  assert.equal(updateRound(game,1,s).verdict,'win');
});

test('coasting is visible, reversible by an unsafe push, and independent of frame rate',()=>{
  const {game}=cart;
  for(let seed=0;seed<128;seed++) {
    const s=start(cart,seed);
    const taps=game.demo(s);
    for(const p of taps) tapRound(game,p,s);
    const reference=structuredClone(s);
    assert.ok(game.timeout(reference));
    let p=taps[1];
    while(p<1&&!game.hint(p,s).includes('别再推')) {
      p+=0.005;
      game.step(p,s);
    }
    assert.equal(s.verdict,null);
    assert.ok(s.x<290);
    const before=ink(game,p,s);
    assert.deepEqual(ink(game,p,JSON.parse(JSON.stringify(s))),before);
    assert.equal(tapRound(game,p,structuredClone(s)),'lose');
    game.step(p+0.02,s);
    assert.notDeepEqual(ink(game,p+0.02,s),before);
    assert.ok(game.timeout(s));
    assert.deepEqual(s,reference);
  }
});

test('a cart short on time or discrete stopping distance never gets a false coast cue',()=>{
  const {game}=cart;
  for(const [tick,x,velocity] of [[1199,200,500],[600,280,100]]) {
    const s=Object.assign(start(cart,1),{tick,x,velocity});
    assert.doesNotMatch(game.hint(tick/1200,s),/别再推/);
    assert.equal(game.timeout(s),false);
  }
});

// Read the narrowing gate around the right lens. Undoing a boost
// must preserve its width as well as the remaining physical distance.
function post(game,p,s) {
  const marks=ink(game,p,s);
  const [top,bottom]=marks.filter(([op,,y,,h])=>op==='fillRect' && (y===17 || y===55) && h===3);
  assert.ok(top && bottom);
  assert.equal(top[3],bottom[3]);
  for(const [,x,,width] of [top,bottom]) {
    assert.equal(x+width/2,192);
    assert.ok(width>=4 && width<=34);
  }
  return top[3];
}

test('a last-moment wrong switch cancels the dash and preserves the original correction deadline',()=>{
  const {game}=ship;
  for(let seed=0;seed<128;seed++) {
    const s=start(ship,seed), [first,last]=s.gates;
    for(const p of game.demo(s)) tapRound(game,p,s);
    const end=game.finishAt(s), error=end-.001;
    assert.ok(end<last-.01);
    assert.equal(updateRound(game,error,s).verdict,null);
    const before=post(game,error,s);
    assert.ok(before>4 && before<4+56*(last-first));
    assert.equal(tapRound(game,error,s),null);
    assert.equal(post(game,error,s),before);
    assert.equal(game.finishAt(s),last);
    assert.equal(updateRound(game,last,structuredClone(s)).verdict,'lose');
    assert.equal(updateRound(game,end,s).verdict,null);
    const repair=last-.005, atRepair=post(game,repair,s);
    assert.ok(atRepair<=before);
    assert.equal(tapRound(game,repair,s),null);
    assert.equal(post(game,repair,s),atRepair);
    assert.equal(updateRound(game,last,s).verdict,'win');
    assert.equal(game.perfect(last,s),false);
  }
});

test('a single frame can cross both matching gates, and a failed leg shows the actual mismatch',()=>{
  const {game}=ship;
  for(let seed=0;seed<64;seed++) {
    const s=start(ship,seed), [a]=game.demo(s);
    const firstMiss=structuredClone(s);
    if(s.startsAligned) tapRound(game,.1,firstMiss);
    else tapRound(game,a,s);
    assert.equal(updateRound(game,firstMiss.gates[0],firstMiss).verdict,'lose');
    const failed=[firstMiss];
    if(s.repeatRoute) {
      const end=game.finishAt(s);
      assert.equal(updateRound(game,end,s).verdict,'win');
      assert.ok(game.perfect(end,s));
    } else {
      assert.equal(updateRound(game,s.gates[1],s).verdict,'lose');
      failed.push(s);
    }
    for(const miss of failed) {
      const marks=[], before=structuredClone(miss);
      const ctx=new Proxy({}, {get:(_,op)=>(...args)=>marks.push([op,...args])});
      game.outcome(ctx,.2,miss,false,1);
      assert.deepEqual(miss,before);
      const emblem=(x,id)=>marks.some(([op,a,b])=>id===0 ?
        op==='arc' && a===x && b===37 : op==='strokeRect' && a===x-13 && b===24);
      assert.ok(emblem(152,miss.mode));
      assert.ok(emblem(192,miss.requests[miss.completed]));
      marks.length=0;
      game.outcome(ctx,1,miss,false,1);
      for(const x of [152,192]) assert.ok(emblem(x,miss.requests[miss.completed]));
      assert.deepEqual(miss,before);
    }
  }
});

test('an open first gate rewards waiting, but a mistaken early switch can be repaired',()=>{
  const {game}=ship;
  const routes=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(ship,seed), [first,last]=s.gates, taps=game.demo(s);
    routes.add(taps.map(p=>p<first?'before':'after').join('/'));
    assert.equal(game.lessonSteps(s).length,taps.length);
    if(!s.startsAligned) continue;
    assert.equal(s.mode,s.requests[0]);
    assert.equal(s.mode===s.requests[1],s.repeatRoute);
    assert.match(game.hint(0,s),/一样.*别点/);
    const limit=s.entry.limit;
    assert.ok(Math.abs((limit-first)*s.duration-400)<1e-6);
    assert.ok(limit*s.duration>2000 && limit*s.duration<2600);
    // The smile disappears immediately on a mismatch.
    const lit=()=>ink(game,0,s).some(([op,x,y])=>op==='moveTo'&&x===163&&y===56);
    assert.ok(lit());
    tapRound(game,.08,s);
    assert.ok(!lit());
    const miss=structuredClone(s);
    assert.equal(updateRound(game,first,miss).verdict,null);
    assert.equal(updateRound(game,limit,miss).verdict,'lose');
    assert.match(game.retryHint(miss),/出发就对上/);
    tapRound(game,.18,s);
    assert.equal(updateRound(game,s.gates[0],s).verdict,null);
    assert.equal(s.completed,1);
    if(taps.length) tapRound(game,taps[0],s);
    assert.equal(updateRound(game,last,s).verdict,'win');
    assert.equal(game.perfect(last,s),false);
    assert.match(game.precisionReview(last,s),/第一道/);
  }
  assert.deepEqual(routes,new Set(['','before','after','before/after']));
});

test('the first boost follows the visible match, preserves the post on undo and leaves both old deadlines playable',()=>{
  const {game,duration}=ship;
  const routes=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=start(ship,seed), oldFirst=s.entry?.limit??s.gates[0], last=s.gates[1];
    routes.add(game.replayVariant(s));
    // Every previously demonstrated time still works, including the
    // second switch at the old midpoint on a split route.
    const legacy=structuredClone(s);
    const taps=s.startsAligned?(s.repeatRoute?[]:[oldFirst+.14]):s.repeatRoute?[oldFirst/2]:[oldFirst/2,(oldFirst+last)/2];
    for(const p of taps) assert.equal(tapRound(game,p,legacy),null);
    assert.equal(updateRound(game,1,legacy).verdict,'win');
    assert.ok(game.perfect(1,legacy));

    if(!s.startsAligned) {
      const p=.08, x=post(game,p,s);
      tapRound(game,p,s);
      assert.equal(post(game,p,s),x);
      assert.ok(Math.abs((s.gates[0]-p)*duration-680)<1e-6);
      const hidden={...s,requests:[s.requests[0],1-s.requests[1]],repeatRoute:!s.repeatRoute};
      assert.deepEqual(ink(game,p+.04,s),ink(game,p+.04,hidden));
    }
    const first=s.gates[0], undo=first-.002, x=post(game,undo,s);
    assert.ok(first<oldFirst);
    const early=structuredClone(s);
    assert.equal(updateRound(game,first,early).verdict,null);
    assert.equal(early.completed,1);
    assert.ok(post(game,first,early)>4);
    tapRound(game,undo,s);
    assert.equal(s.gates[0],oldFirst);
    assert.equal(post(game,undo,s),x);
    assert.equal(updateRound(game,first,s).verdict,null);
    const repair=oldFirst-.001, close=post(game,repair,s);
    assert.ok(close<=x);
    tapRound(game,repair,s);
    assert.equal(post(game,repair,s),close);
    assert.equal(s.gates[1],last);
    if(!s.repeatRoute) tapRound(game,last-.001,s);
    assert.equal(updateRound(game,last,s).verdict,'win');
    assert.equal(game.perfect(last,s),false);
  }
  assert.equal(routes.size,4);
});
