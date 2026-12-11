import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages, campaignDuration, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, openingGuide, guideVisible, playTap, updateRound } from '../pages/index/round-runtime.js';

const stage=campaignStages[1], {game,tier,duration,openingLesson}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,openingLesson,roundSeed:seed});
const ranked=stage.chapter.games.find(g=>g.id===game.id);

test('the lamp keeps both original windows playable and only shortens the wait after a real change',()=>{
  const layouts=new Set();
  let oldWait=0,newWait=0;
  for(let seed=0;seed<256;seed++) {
    const s=make(seed), base=make(seed,ranked);
    const [first,second]=s.phaseStarts;
    layouts.add(s.needsBlanket[0]+':'+game.replayVariant(s));
    assert.deepEqual(s.phaseStarts,base.phaseStarts);
    assert.deepEqual(s.needsBlanket,base.needsBlanket);
    assert.equal(updateRound(game,second,s).verdict,'lose');
    for(const at of [first,(first+second)/2,second-.001]) {
      const copy=structuredClone(s), initial=copy.phaseStarts;
      assert.equal(game.tap(at,copy),null);
      assert.deepEqual(initial,s.phaseStarts,'the original pair stays intact in a shallow snapshot');
      const next=copy.phaseStarts[1];
      assert.equal(next,Math.min(second,at+s.blanketGap));
      assert.equal(updateRound(game,second,copy).verdict,null);
      for(const ok of [next,second,.9999]) assert.equal(game.tap(ok,structuredClone(copy)),'win');
    }
    const [a,b]=game.demo(s);
    oldWait+=second-first-.14;
    newWait+=Math.min(second,a+s.blanketGap)-a;
    for(const da of [-150,0,150]) for(const db of [-150,0,150]) {
      const copy=structuredClone(s);
      assert.equal(game.tap(a+da/duration,copy),null);
      assert.equal(game.tap(b+db/duration,copy),'win');
    }
  }
  assert.equal(layouts.size,6);
  assert.ok((oldWait-newWait)*campaignDuration(stage)/256>450);
});

test('premature and repeat touches explain the wait and preserve both fourth-attempt cues',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed);
    let guide=openingGuide(game,s,3);
    for(let i=0;i<2;i++) {
      const at=guide.at, early=i?s.changedAt+.02:.02;
      const times=[...s.phaseStarts], covered=s.covered;
      const ignored=playTap(game,early,s,guide);
      assert.equal(ignored.verdict,null);
      assert.ok(ignored.ignored);
      assert.ok(guideVisible(ignored.guide,early,early));
      assert.equal(ignored.guide.at,at);
      assert.equal(s.completed,i);
      assert.equal(s.covered,covered);
      assert.deepEqual(s.phaseStarts,times);
      assert.match(game.hint(early,s),i?/等灯再亮/:/还没到/);
      const accepted=playTap(game,at,s,ignored.guide);
      assert.equal(accepted.ignored,false);
      assert.equal(accepted.verdict,i?'win':null);
      assert.equal(s.changedAt,at);
      assert.equal(s.waitTapAt,null);
      guide=accepted.guide;
    }
  }
});

function frame(s,p,still=false,end=null,hit=true,resultMarked=false) {
  const before=structuredClone(s), marks=[];
  const c=new Proxy({},{set:(_,key,value)=>{if(key==='fillStyle') marks.push([key,value]);return true;},get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite),op);
    marks.push([op,...args]);
  }});
  const view={duration:campaignDuration(stage),reducedMotion:still,resultMarked};
  if(end==null) game.draw(c,p,s,view);
  else game.outcome(c,end,s,hit,p,view);
  assert.deepEqual(s,before);
  return marks;
}

// Read the actual shade fill and central silhouette. The player never
// consults phaseStarts, demo times, hint text or the tap predicate.
function readShade(marks) {
  let ink,shape,lit=false;
  for(const [op,x,y,r] of marks) {
    if(op==='fillStyle') ink=x;
    if(op==='beginPath') shape=null;
    if(op==='moveTo' && x===140 && y===39) shape='shade';
    if(op==='arc' && x===172 && y===25) shape=r===11?'moon':r===7?'sun':null;
    if(op==='fill' && shape==='shade') lit=ink==='#ffffff';
    if(op==='fill' && lit && ink==='#080808' && (shape==='moon'||shape==='sun')) return shape;
  }
  assert.equal(lit,false,'a bright shade always carries a legible cue');
  return null;
}

test('two delayed taps guided only by the shade work in every rhythm, even after extra touches',()=>{
  const layouts=new Set(), ms=campaignDuration(stage);
  for(let seed=0;seed<128;seed++) for(const impatient of [false,true]) {
    const s=make(seed), seen=[];
    const still=seed%2===0;
    let verdict=null;
    if(impatient) assert.ok(playTap(game,0,s).ignored);
    for(let clock=0;clock<ms && !verdict;clock+=95) {
      const cue=readShade(frame(s,clock/ms,still));
      if(!cue) continue;
      seen.push(cue);
      clock+=180;
      const p=clock/ms;
      assert.equal(readShade(frame(s,p,still)),cue);
      verdict=playTap(game,p,s).verdict;
      assert.equal(s.covered,cue==='moon');
      if(!verdict) {
        assert.equal(readShade(frame(s,p,still)),null);
        if(impatient) assert.ok(playTap(game,p+.01,s).ignored);
      }
    }
    assert.equal(verdict,'win');
    assert.deepEqual(seen.slice().sort(),['moon','sun']);
    layouts.add(seen[0]+game.replayVariant(s));
  }
  assert.equal(layouts.size,6);
});

test('cloth reacts to each accepted tap, settles before the next light and holds still on request',()=>{
  for(const seed of [0,2]) {
    const s=make(seed), [a,b]=game.demo(s);
    game.tap(a,s);
    const first=frame(s,a+.02);
    assert.notDeepEqual(first,frame(s,a+.02,true));
    assert.deepEqual(first,frame(JSON.parse(JSON.stringify(s)),a+.02));
    assert.deepEqual(frame(s,a+.08),frame(s,a+.08,true));
    game.tap(b,s);
    assert.notDeepEqual(frame(s,b,false,.15),frame(s,b,false,1));
    assert.deepEqual(frame(s,b,true,.15),frame(s,b,false,1));
    const late=make(seed), second=late.phaseStarts[1];
    game.tap(second-.001,late);
    assert.deepEqual(frame(late,second),frame(late,second,true));
  }
});

test('a failed lesson marks the missed sky, even when the second one has already arrived',()=>{
  for(const seed of [0,2]) {
    const s=make(seed);
    for(let i=0;i<2;i++) {
      if(i) game.tap(game.demo(s)[0],s);
      const night=s.needsBlanket[i], p=i?1:s.phaseStarts[1];
      assert.equal(game.retryHint(s,p),i?'漏了第二下，灯亮就点':'漏了第一下，灯亮就点');
      const marks=frame(s,p,false,1,false);
      assert.equal(readShade(marks),night?'moon':'sun');
      assert.ok(marks.some(([op,x,y])=>op==='moveTo' && x===230 && y===22));
    }
  }
});

test('the glasses correction replays the light in place before retry, without a second cross',()=>{
  const seen=new Set();
  for(let seed=0;seed<32;seed++) {
    const s=make(seed);
    for(const i of [0,1]) {
      if(i) game.tap(seed%2?s.phaseStarts[1]-.001:game.demo(s)[0],s);
      const p=i?1:s.phaseStarts[1], sky=s.needsBlanket[i]?'moon':'sun';
      seen.add(i+sky);
      const miss=(t,still=false)=>frame(s,p,still,t,false,true);
      assert.equal(readShade(miss(0)),null);
      assert.equal(readShade(miss(.44)),null);
      assert.notDeepEqual(miss(0),miss(.44));
      const held=miss(1);
      assert.equal(readShade(held),sky);
      assert.deepEqual(miss(400/game.failureAnimationMs),held);
      assert.deepEqual(miss(0,true),held);
      assert.ok(!held.some(([op,x,y])=>op==='moveTo' && x===230 && y===22));
      assert.deepEqual(held,frame(s,s.phaseStarts[i]));
    }
  }
  assert.equal(seen.size,4);
});

test('ranked opening keeps the fixed sky schedule and no campaign wait markers',()=>{
  const g=sprintGamePresentation(ranked,{tier,openingLesson}),s=make(2,g);
  const times=[...s.phaseStarts];
  assert.equal(s.blanketGap,undefined);
  assert.equal(g.replayVariant,undefined);
  const receipt={ignored:false};
  g.tap(.01,s,receipt);
  assert.equal(receipt.ignored,false);
  assert.equal(s.waitTapAt,undefined);
  assert.equal(g.tap(times[0],s),null);
  assert.deepEqual(s.phaseStarts,times);
  assert.equal(g.tap(times[1],s),'win');
});

// Look only inside the shade. The eyes open before dawn and droop before
// dusk. Neither expression, including an ignored press, may light the fill.
function waitingFace(s,p,ms,still=false) {
  const pose=[];
  game.draw(new Proxy({}, {get:(o,k)=>o[k]??((...a)=>pose.push([k,...a]))}),
    p,s,{duration:ms,reducedMotion:still});
  const eyes=pose.find(([op,x,y,w])=>op==='fillRect' && x===161 && y>=18 && y<27 && w===5);
  const blink=pose.some(([op,x,y,w,h])=>op==='fillRect' && x===168 && y===34 && w===8 && h===2);
  return {height:eyes?.[4],blink};
}

test('the face anticipates both actual lights on the player clock, even after a delayed change',()=>{
  for(const misses of [0,3]) for(let seed=0;seed<64;seed++) {
    const s=make(seed), ms=campaignDuration(stage,misses);
    for(const i of [0,1]) {
      const at=s.phaseStarts[i], before=delta=>at-delta/ms;
      assert.equal(waitingFace(s,before(310),ms).height,undefined);
      const a=before(250), b=before(45);
      for(const p of [a,b]) {
        assert.equal(readShade(frame(s,p)),null);
        assert.equal(waitingFace(s,p,ms).blink,false);
      }
      const h=p=>waitingFace(s,p,ms).height;
      assert.ok(s.covered ? h(a)<h(b) : h(a)>h(b));
      assert.deepEqual(waitingFace(s,a,ms,true),waitingFace(s,b,ms,true));
      assert.equal(readShade(frame(s,at)),s.covered?'sun':'moon');
      const tap=i?at:at+(seed%2 ? .09 : .175);
      assert.equal(playTap(game,tap,s).verdict,i?'win':null);
    }
  }
});

test('a premature tap gets a short squint, but a real light always takes priority',()=>{
  for(const still of [false,true]) for(const seed of [0,2]) {
    const s=make(seed), ms=campaignDuration(stage);
    for(let i=0;i<2;i++) {
      const at=s.phaseStarts[i], early=at-250/ms;
      assert.ok(playTap(game,early,s).ignored);
      assert.ok(waitingFace(s,early,ms,still).blink);
      assert.ok(!waitingFace(s,early+170/ms,ms,still).blink);
      assert.equal(readShade(frame(s,early,still)),null);
      assert.ok(playTap(game,at-5/ms,s).ignored);
      assert.ok(!waitingFace(s,at,ms,still).blink);
      assert.equal(readShade(frame(s,at,still)),s.covered?'sun':'moon');
      assert.equal(playTap(game,at,s).verdict,i?'win':null);
    }
  }
});

test('adjacent lit frames still have distinct silhouettes without moving the second tap',()=>{
  const rays=marks=>marks.filter(([op,x,y])=>op==='lineTo' && y===32 && Math.abs(x-172)===45).length;
  const ms=campaignDuration(stage),skies=new Set();
  for(let seed=0;seed<16;seed++) for(const gap of [1,30,350,370]) {
    const s=make(seed),next=s.phaseStarts[1],first=next-gap/ms;
    assert.equal(rays(frame(s,first)),0);
    const before=readShade(frame(s,first));
    assert.equal(game.tap(first,s),null);
    assert.equal(rays(frame(s,next-.5/ms)),0);
    for(const still of [true,false]) for(const p of [next,next+.02,.99]) {
      const marks=frame(s,p,still),sky=readShade(marks);
      assert.notEqual(sky,before);
      skies.add(sky);
      assert.equal(rays(marks),gap<360?2:0);
    }
    assert.equal(game.tap(next,s),'win');
  }
  assert.deepEqual(skies,new Set(['sun','moon']));
});
