import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessDescent as descent } from '../pages/index/endless-descent.js';
import { endlessFlight as flight } from '../pages/index/endless-flight.js';
import { createEndlessReplay } from '../pages/index/endless-replay.js';

const at=(s,t)=>t*1000/(120*s.duration);
const fresh=game=>game.create(()=>.19,{duration:1750});

function loss(game,taps=[],s=fresh(game),sparse=false) {
  const r=createEndlessReplay(game,s);
  for(let t=s.tick+1;t<=5000 && !s.ended;t++) {
    const tap=taps.includes(t);
    game[tap?'tap':'step'](at(s,t),s);
    if(tap || s.ended || (!sparse && t%7===0)) r.capture(s,tap);
  }
  assert.ok(s.ended);
  return r;
}

function verify(game,r,a) {
  assert.ok(a && a.tick>=r.start && a.tick<r.end);
  assert.ok(a.until>=r.end+60);
  assert.ok(a.hint.length<=9 && a.hint.startsWith('试试'));
  const first=r.frame(r.leadIn(a.tick));
  game.step(at(first,a.tick),first);
  assert.deepEqual(first,r.frame(a.tick));
  // Check even the ticks between the algorithm's reaction-time samples.
  for(let delay=0;delay<=(a.tap?15:0);delay++) {
    const s=r.frame(a.tick);
    if(a.tap) game.tap(at(s,a.tick+delay),s);
    for(let t=s.tick+1;t<=a.until+18;t++) {
      assert.equal(game.step(at(s,t),s),null);
      assert.ok(!s.invulnerable,'a shield must not pay for the recommendation');
    }
    if(game===descent) assert.ok(s.floor>first.floor);
  }
}

for(const game of [descent,flight]) {
  test(game.id+' proposes a playable turn or hold without changing the loss, forks or random stream',()=>{
    const wrong=game===descent?[70,130]:[150,278];
    for(const taps of [[],wrong]) {
      const s=fresh(game), r=loss(game,taps,s,true), original=structuredClone(s);
      const a=r.suggestion();
      assert.equal(a.tap,!taps.length);
      verify(game,r,a);
      const before=r.frame(a.tick);
      if(game===flight) assert.ok(a.hint.includes(before.lane===Number(a.tap)?'上路':'下路'));
      else if(a.tap) assert.ok(a.hint.includes(before.direction>0?'左':'右'));
      // The native demonstration and the web comparison must agree
      // even after rewinding, scrubbing past the end or editing a copy.
      assert.equal(r.exampleFrame(a.tick-1),null);
      const reference=r.frame(a.tick);
      if(a.tap) game.tap(at(reference,a.tick),reference);
      const branch=structuredClone(reference);
      game.step(at(reference,r.end),reference);
      assert.deepEqual(r.exampleFrame(r.end),reference);
      game.step(at(reference,a.until),reference);
      assert.deepEqual(r.exampleFrame(a.until+100),reference);
      assert.ok(!reference.ended);
      const rewind=r.exampleFrame(a.tick);
      assert.deepEqual(rewind,branch);
      rewind.ended='changed';
      assert.deepEqual(r.exampleFrame(a.tick),branch);
      assert.deepEqual(r.exampleFrame(a.until),reference);
      const fork=r.fork(a.tick);
      assert.equal(fork.suggestion(),null);
      const practice=fork.frame(a.tick);
      if(a.tap) game.tap(at(practice,a.tick),practice);
      game.step(at(practice,a.until),practice);
      fork.capture(practice);
      assert.equal(fork.suggestion(),null);
      assert.deepEqual(s,original);
      assert.deepEqual(r.frame(r.end),original);
      assert.deepEqual(r.frame(a.tick),before);
      a.hint='changed';
      assert.notEqual(r.suggestion().hint,a.hint);
    }
  });

  test(game.id+' seeks a one-second lead-in without crossing any recorded input, including a tap exactly at the target',()=>{
    const taps=game===descent?[70,130]:[150,278];
    const r=loss(game,taps);
    for(const t of [-Infinity,0,39,taps[0]-.51,taps[0]-.49,taps[1],r.end,Infinity,NaN]) {
      const target=r.frame(t).tick;
      const expected=Math.max(r.start,target-120,...taps.filter(x=>x<=target));
      assert.equal(r.leadIn(t),expected);
      const s=r.frame(expected);
      game.step(at(s,target),s);
      assert.deepEqual(s,r.frame(target));
    }
    const fork=r.fork(taps[0]+5);
    assert.equal(fork.leadIn(Infinity),taps[0]);
  });
}

test('lead-in respects a mid-run origin, a rolling cutoff and coalesced presses',()=>{
  const s=fresh(flight);
  flight.step(at(s,80),s);
  const r=createEndlessReplay(flight,s);
  assert.equal(r.leadIn(100),80);
  for(let t=81;t<=150;t++) {
    for(let i=0;i<2;i++) {
      flight.tap(at(s,t),s);
      r.capture(s,true);
    }
  }
  assert.ok(r.start>80);
  assert.equal(r.leadIn(0),r.start);
  assert.equal(r.leadIn(150),150);
  flight.tap(at(s,220),s);
  r.capture(s,true);
  flight.step(at(s,365),s);
  r.capture(s);
  assert.equal(r.leadIn(365),245);
  const start=r.frame(245);
  flight.step(at(start,365),start);
  assert.deepEqual(start,r.frame(365));
});

function instrument(game) {
  let work=0;
  const measured={...game,step(p,s) {
    const start=s.tick, result=game.step(p,s);
    work+=s.tick-start;
    return result;
  }};
  return {measured,work:()=>work};
}

test('search is lazy, bounded and cached, including null, and only runs after a natural loss',()=>{
  const {measured,work}=instrument(flight);
  const s=fresh(flight), r=createEndlessReplay(measured,s);
  assert.equal(r.suggestion(),null);
  flight.step(at(s,200),s);
  r.capture(s);
  assert.equal(r.suggestion(),null);
  const quit=createEndlessReplay(measured,{...s,ended:'quit'});
  assert.equal(quit.suggestion(),null);
  flight.tap(at(s,999),s);
  r.capture(s,true);
  assert.equal(work(),0);
  const a=r.suggestion(), once=work();
  assert.ok(a && once>0 && once<=12000);
  assert.deepEqual(r.suggestion(),a);
  assert.equal(work(),once);
  // An origin far behind a lone terminal paint cannot force a costly seek.
  const sparse=createEndlessReplay(measured,fresh(flight));
  sparse.capture({...s,tick:1000000});
  assert.equal(sparse.suggestion(),null);
  assert.equal(work(),once);
});

function crossing(bullets,charge=0) {
  const s=fresh(flight);
  Object.assign(s,{next:Infinity,stars:[],drones:[],charge,
    bullets:bullets.map(([lane,x],wave)=>({lane,x,rate:1,wave,spread:0}))});
  return s;
}

test('rejects an isolated one-tick opening, and caches the unsuccessful search',()=>{
  const {measured,work}=instrument(flight);
  const s=crossing([[0,160],[1,159]]), r=loss(measured,[],structuredClone(s));
  const safe=[];
  for(let t=0;t<r.end;t++) {
    const b=structuredClone(s);
    flight.tap(at(b,t),b);
    if(!flight.step(at(b,r.end+78),b)) safe.push(t);
  }
  assert.deepEqual(safe,[125]);
  const before=work();
  assert.equal(r.suggestion(),null);
  const after=work();
  assert.ok(after>before && after-before<=12000);
  assert.equal(r.suggestion(),null);
  assert.equal(work(),after);
});

test('a shield consumed and already invisible at the target cannot count as a safe escape',()=>{
  const s=crossing([[0,130],[1,130],[0,180]],6);
  const r=loss(flight,[],structuredClone(s),true);
  flight.tap(at(s,56),s);
  assert.equal(flight.step(at(s,r.end+78),s),null);
  assert.equal(s.invulnerable,0);
  assert.equal(s.charge,0);
  assert.equal(r.suggestion(),null);
});

test('the last few ticks of a fall are not enough to offer practice',()=>{
  const s=fresh(descent);
  descent.step(at(s,240),s);
  const r=loss(descent,[],s);
  assert.equal(r.start,240);
  assert.equal(r.suggestion(),null);
});

test('a fast shaft can still offer a real landing after a spike collision outside the opening layout',()=>{
  const s=descent.create(()=>(Math.imul(2,1664525)+1013904223)/4294967296);
  const r=createEndlessReplay(descent,s);
  for(let t=1;t<5000 && !s.ended;t++) {
    let tap=false;
    if(t<31*120 && t%2===0) {
      const [here,next]=s.platforms.filter(p=>!p.spikes && p.floor>=s.floor);
      tap=Math.sign(next.x+next.width/2-here.x-here.width/2)!==s.direction;
    }
    descent[tap?'tap':'step'](at(s,t),s);
    if(tap || t%4===0 || s.ended) r.capture(s,tap);
  }
  assert.equal(s.ended,'spikes');
  assert.ok(s.floor>=40 && r.start>0);
  verify(descent,r,r.suggestion());
});
