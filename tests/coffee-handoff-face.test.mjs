import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game:g,tier,duration}=weekOneStages[8];
const start=seed=>createRoundState(g,roundRandom(g.id,seed),{tier,duration});
function frame(p,s,ms=duration,reducedMotion=false,ending=null) {
  const before=structuredClone(s),marks=[];
  const c=new Proxy({},{
    get:(o,k)=>o[k]??((...args)=>marks.push([k,...args])),
    set(o,k,v){marks.push([k,v]);o[k]=v;return true}
  });
  if(ending==null) g.draw(c,p,s,{duration:ms,reducedMotion});
  else g.outcome(c,ending,s,true,p,{duration:ms,reducedMotion});
  assert.deepEqual(s,before);
  return marks;
}
const eyes=marks=>marks.filter(([op,x,y,w,h])=>op==='fillRect' && y===54 && w===3 && h===4).map(m=>m[1]);

test('the first smile looks towards the next handles on the real clock without revealing either order',()=>{
  const fills=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=start(seed),[first]=g.demo(s);
    if(s.lamps[0]===s.plan[0]) continue;
    fills.add(s.plan[0]);
    tapRound(g,first,s);
    assert.match(g.hint(first,s),/把手换边/);
    const other=structuredClone(s);
    other.plan[1]=!s.plan[1];other.lamps[1]=!s.lamps[1];
    for(const ms of [duration,duration*1.45]) {
      const at=remaining=>s.serveAt-remaining/ms;
      assert.deepEqual(eyes(frame(at(470),s,ms)),[]);
      assert.deepEqual(eyes(frame(at(440),s,ms)),[164,178]);
      assert.deepEqual(eyes(frame(at(150),s,ms)),[162,176]);
      assert.deepEqual(eyes(frame(at(150),s,ms,true)),[]);
      assert.deepEqual(frame(at(150),s,ms),frame(at(150),other,ms));
      assert.deepEqual(eyes(frame(s.serveAt,s,ms)),[]);
    }
    if(s.plan[1]!==s.lamps[1]) tapRound(g,s.serveAt,s);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.ok(g.perfect(1,s));
  }
  assert.equal(fills.size,2);
});

test('a spoiled first cup cancels the glance and a late repair keeps the splash; no third handoff is promised',()=>{
  const s=start(2);
  tapRound(g,.31,s);
  tapRound(g,.43,s);
  assert.deepEqual(eyes(frame(.53,s)),[]);
  tapRound(g,.52,s);
  assert.deepEqual(eyes(frame(.539,s)),[]);
  assert.ok(s.serveAt>.55);
  tapRound(g,s.serveAt,s);
  assert.match(g.retryHint(s,1),/第二杯.*结束前/);
});

test('an untouched second cup checks the order without giving the answer away, then smiles on confirmation',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed);
    if(s.plan[0]!==s.lamps[0]) tapRound(g,.31,s);
    const same=s.plan[1]===s.lamps[1];
    routes.add([same,s.lamps[1]].join('/'));
    const at=ms=>s.serveAt+ms/duration;
    const pupils=marks=>marks.filter(([op,x,y,w,h])=>op==='fillRect' && w===3 && h===3 && (x===164 || x===178)).map(m=>m[2]);
    const smile=marks=>marks.some(([op,x,y])=>op==='lineTo' && x===174 && y===64);
    const other=structuredClone(s);
    other.plan[1]=!s.plan[1];
    // Ignore the order itself. The entire editable cup must be identical.
    const lower=marks=>marks.slice(marks.findIndex(([op])=>op==='strokeRect'));
    assert.deepEqual(pupils(frame(at(420),s)),[]);
    assert.deepEqual(pupils(frame(at(440),s)),[58,58]);
    assert.deepEqual(pupils(frame(at(440),s,duration,true)),[55,55]);
    assert.deepEqual(pupils(frame(s.serveAt+440/(2*duration),s,2*duration)),[58,58]);
    assert.deepEqual(pupils(frame(at(760),s)),[55,55]);
    for(const age of [440,760,1090]) {
      const p=at(age);
      updateRound(g,p,s);
      assert.deepEqual(lower(frame(p,s)),lower(frame(p,other)));
      assert.ok(!smile(frame(p,s)));
    }
    const p=at(1110);
    updateRound(g,p,s);
    assert.equal(smile(frame(p,s)),same);
    tapRound(g,p+.01,s);
    assert.deepEqual(pupils(frame(p+.01,s)),[]);
    assert.equal(smile(frame(p+.01,s)),!same);
    if(same) tapRound(g,p+.02,s);
    assert.equal(updateRound(g,p+.1,s).verdict,'win');
    assert.equal(g.perfect(1,s),!same);
  }
  assert.equal(routes.size,4);
});

test('the toast starts at the second cup, splits and clinks before the chef appears',()=>{
  const s=start(2);
  tapRound(g,.31,s);
  updateRound(g,s.serveAt+.18,s);
  assert.equal(updateRound(g,1,s).verdict,'win');
  const pose=t=>frame(1,s,duration,false,t);
  assert.deepEqual(pose(0),frame(1,s));
  // Read the actual rim ends. The two handles now point outwards.
  function gap(t) {
    const ops=pose(t);
    const rims=ops.flatMap(([op,x,y],i)=>{
      const [next,right,top]=ops[i+1] || [];
      return op==='moveTo' && next==='lineTo' && y===top && right-x===46 ? [[x,right]] : [];
    });
    assert.equal(rims.length,2);
    return rims[1][0]-rims[0][1];
  }
  assert.ok(gap(.24)>0);
  assert.equal(gap(.41),0);
  assert.ok(gap(.65)>0);
});

test('the slip warns on the real handoff clock and the saucer still identifies a repeated order after a blink',()=>{
  for(const seed of [0,1,2,3,4,5,6,7]){
    const s=start(seed);
    if(s.plan[0]!==s.lamps[0]) tapRound(g,.24,s);
    s.plan[1]=s.plan[0];
    s.lamps[1]=s.lamps[0];
    const edge=ops=>ops.find(([op,,y])=>op==='moveTo' && y===33)[1];
    const saucers=ops=>ops.filter(([op,x])=>op==='moveTo' && x===147).length;
    for(const ms of [duration,duration*1.35]){
      const at=left=>s.serveAt-left/ms;
      assert.equal(edge(frame(at(500),s,ms)),135);
      assert.ok(edge(frame(at(150),s,ms))>135);
      assert.equal(edge(frame(at(150),s,ms,true)),135);
      assert.equal(saucers(frame(at(1),s,ms)),0);
      assert.equal(saucers(frame(at(0),s,ms)),2);
      assert.equal(saucers(frame(at(-680),s,ms,true)),2);
    }
  }
});
