import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,playTap} from '../pages/index/round-runtime.js';

const gate=weekTwoStages[12].game;
const ranked=weekTwoGames.find(g=>g.id===gate.id);
const make=(seed,g=gate)=>g.create(roundRandom(g.id,seed));
const oldSpans=s=>s.paces.map(pace=>Math.ceil(1200*s.gap/(s.speed*pace)));

test('the final dash keeps every old release and the sparkle boundary',()=>{
  const old=[],now=[];
  for(let seed=0;seed<256;seed++) {
    const initial=make(seed), [a,b,c]=oldSpans(initial);
    old.push(c);
    assert.equal(initial.lastCalls[1]-initial.lastCalls[0],a);
    assert.equal(initial.lastCalls[2]-initial.lastCalls[1],b);
    assert.ok(initial.lastCalls[2]>1200-c);
    for(const delay of [0,65,67]) {
      const s=structuredClone(initial);
      const last=1200-c, second=last-b-delay, first=second-a-delay;
      gate.tap(first/1200,s);
      gate.tap(second/1200,s);
      assert.equal(s.speed,initial.speed);
      gate.tap(last/1200,s);
      const resumed=JSON.parse(JSON.stringify(s));
      const receipt={};
      gate.tap((last+10)/1200,resumed,receipt);
      assert.ok(receipt.ignored);
      assert.equal(gate.step(1,s),'win');
      assert.equal(gate.step(1,resumed),'win');
      assert.deepEqual(resumed,s);
      assert.equal(gate.perfect(1,s),delay<66);
      if(!delay) now.push(s.tick-last);
      assert.equal(s.tick-last,1200-initial.lastCalls[2]);
    }
  }
  const median=xs=>xs.sort((a,b)=>a-b)[128]*gate.duration/1200;
  assert.ok(median(old)>700);
  assert.ok(median(now)<450);
});

test('the runner brings both shakers through the doorway into the ending, never into ranked play',()=>{
  function hands(g,s,ending) {
    const circles=[];
    const c=new Proxy({arc(x,y,r){if(r===5) circles.push(x);}},
      {get:(o,k)=>o[k]??(()=>{})});
    if(ending) g.outcome(c,0,s,true);
    else g.draw(c,s.tick/1200,s,{reducedMotion:true});
    return circles;
  }
  for(const g of [gate,ranked]) {
    const s=make(3,g), speed=s.speed;
    for(const p of g.demo(s)) g.tap(p,s);
    if(g===ranked) assert.equal(s.speed,speed);
    assert.equal(hands(g,s,false).length,g===gate?2:0);
    assert.equal(g.step(1,s),'win');
    assert.equal(hands(g,s,true).length,g===gate?2:0);
  }
});

test('even a last-call release leaves a full reaction beat on the plaque for both following guests',()=>{
  for(let seed=0;seed<256;seed++) for(const slack of [0,17,59,60,61]) {
    const s=make(seed);
    let at=s.lastCalls[0]-slack;
    for(let i=0;i<2;i++) {
      gate.tap(at/1200,s);
      const next=s.lastCalls[i+1], lit=next-Math.max(60,s.lastCalls[i]-at);
      gate.step((lit-1)/1200,s);
      assert.equal(gate.completedSteps(s),i);
      assert.equal(!!gate.guideReady((lit-1)/1200,s),false);
      const resumed=JSON.parse(JSON.stringify(s));
      gate.step(lit/1200,s);
      assert.equal(gate.completedSteps(s),i+1);
      assert.ok(gate.guideReady(lit/1200,s));
      assert.ok((next-lit)*s.duration/1200>=325);
      // A skipped frame or a pause must not change the original deadline.
      gate.step(next/1200,resumed);
      gate.step(next/1200,s);
      assert.deepEqual(resumed,s);
      assert.equal(s.verdict,null);
      assert.equal(gate.step((next+1)/1200,resumed),'lose');
      at=next;
    }
    gate.tap(at/1200,s);
    assert.equal(gate.step(1,s),'win');
    assert.equal(gate.perfect(1,s),true);
  }
});

test('coaching follows the shortened walk and still tolerates reaction drift at closing time',()=>{
  for(let seed=0;seed<64;seed++) for(const drift of [-50,50]) {
    const s=make(seed);
    let guide=playTap(gate,s.lastCalls[0]/1200,s,openingGuide(gate,s,3)).guide;
    for(let i=1;i<3;i++) {
      const p=guide.at+drift/s.duration;
      gate.step(p,s);
      assert.ok(gate.guideReady(p,s));
      guide=playTap(gate,p,s,guide).guide;
    }
    assert.equal(gate.step(1,s),'win');
    assert.equal(gate.perfect(1,s),true);
  }
});
