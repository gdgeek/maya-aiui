import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {confirmDelay,activeSlot} from '../pages/index/chapter-machines.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

function make(level,seed) {
  const {game,tier,duration}=campaignStages[level-1];
  return [game,createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed})];
}
function frame(draw) {
  const marks=[];
  draw(new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }}));
  return marks;
}

test('the disc never retires a playable pass, including a final one-millisecond sliver',()=>{
  for(let seed=0;seed<128;seed++) {
    const [g,s]=make(12,seed);
    const first=confirmDelay+s.target*s.dwell, lap=s.slots*s.dwell;
    for(const remaining of [first-1,first+1,first+lap+1,first+lap+s.dwell+50]) {
      const start=1-remaining/s.duration, copy=structuredClone(s);
      tapRound(g,start,copy);
      if(remaining<first) {
        assert.equal(updateRound(g,start+.00001,copy).verdict,'lose');
        assert.match(g.retryHint(copy,start+.00001),/早点/);
        continue;
      }
      const finalStart=first+Math.floor((remaining-first)/lap)*lap;
      const end=Math.min(remaining,finalStart+s.dwell);
      const p=start+(end-.5)/s.duration;
      assert.equal(updateRound(g,p,copy).verdict,null);
      assert.equal(tapRound(g,p,structuredClone(copy)),'win');
      if(end<remaining) assert.equal(updateRound(g,p+1/s.duration,copy).verdict,'lose');
    }
  }
});

test('the disc goes white on every valid visit, with a star only on the first pass',()=>{
  for(let seed=0;seed<64;seed++) {
    const [g,s]=make(12,seed), x=172;
    tapRound(g,.05,s);
    for(let i=0;i<2*s.slots;i++) {
      const elapsed=confirmDelay+(i+.5)*s.dwell, at=.05+elapsed/s.duration;
      const ready=activeSlot(elapsed,s.slots,s.dwell)===s.target;
      const marks=frame(c=>g.draw(c,at,s));
      assert.equal(marks.some(([op,a,b,r])=>op==='arc'&&a===x&&b===40&&r===11),ready);
      assert.equal(marks.some(([op,a,y,w])=>op==='fillRect'&&a===x-6&&y===40&&w===13),i===s.target);
      assert.equal(tapRound(g,at,structuredClone(s))==='win',ready);
    }
  }
});

test('all six decoy orders appear on each route, and the next label stays hidden until its lock window',()=>{
  const variants=new Set();
  for(let seed=0;seed<512;seed++) {
    const [g,s]=make(13,seed);
    const other=s.order.slice(0,4).filter(m=>m!==s.target).map(m=>(m-s.target+4)%4);
    assert.deepEqual([...other].sort(),[1,2,3]);
    variants.add([g.replayVariant(s),...other].join('/'));
    const p=s.slot/s.order.length, before=p-80/s.duration;
    const changed={...s,order:s.order.map((v,i)=>i===s.slot?(v+1)%4:v)};
    for(const reducedMotion of [true,false]) {
      const draw=(at,state)=>frame(c=>g.draw(c,at,state,{duration:s.duration,reducedMotion}));
      const early=p-481/s.duration;
      assert.deepEqual(draw(early,s),draw(early,changed));
      assert.deepEqual(draw(before,s),draw(before,changed));
      assert.notDeepEqual(draw(p,s),draw(p,changed));
    }
    assert.equal(tapRound(g,before,s),null);
    assert.equal(s.locked,null);
    assert.equal(s.bouncedAt,before);
    tapRound(g,p,s);
    assert.equal(s.locked,s.target);
    assert.equal(tapRound(g,p+s.confirmDelay/s.duration,s),'win');
  }
  assert.equal(variants.size,24);
});

test('missed confirmation starts with the actual deadline and ends on an actionable symbol',()=>{
  const [g,s]=make(13,3);
  for(const ms of [s.confirmDelay-1,s.confirmDelay,s.confirmDelay+1,550]) {
    const state=structuredClone(s);
    tapRound(g,1-ms/s.duration,state);
    const before=structuredClone(state);
    const clock=([op,x,y,r])=>op==='arc'&&x===172&&y===39&&r===10;
    assert.equal(frame(c=>g.outcome(c,0,state,false,1)).some(clock),ms<=s.confirmDelay);
    const final=frame(c=>g.outcome(c,1,state,false,1));
    assert.equal(final.some(clock),false);
    assert.ok(final.some(([op,x,y,w,h])=>op==='fillRect' && x===156 && y===21 && w===32 && h===36));
    assert.equal(g.retryHint(state,1).includes('太晚'),ms<=s.confirmDelay);
    assert.deepEqual(state,before);
  }
});

test('an idle drive keeps the last viable start and retires only after that start passes',()=>{
  for(let seed=0;seed<128;seed++) {
    const [g,s]=make(12,seed);
    const delay=confirmDelay+s.target*s.dwell, last=1-delay/s.duration;
    assert.equal(updateRound(g,last+1/s.duration,s).verdict,'lose');
    const start=last-1/s.duration, select=1-.5/s.duration;
    assert.equal(updateRound(g,start,s).verdict,null);
    tapRound(g,start,s);
    assert.equal(updateRound(g,select,s).verdict,null);
    assert.equal(tapRound(g,select,s),'win');
  }
});
