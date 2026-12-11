import assert from 'node:assert/strict';
import test from 'node:test';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const fan=weekTwoStages[17].game;
const fresh=seed=>fan.create(roundRandom(fan.id,seed));

// Read only the white strokes inside the folded fan, never a side candle.
function mark(s,p,reducedMotion) {
  const marks=[];
  const ctx=new Proxy({
    moveTo(x,y) {
      if(x<151 || x>193 || this.strokeStyle!=='#ffffff') return;
      if(y===22 && this.lineWidth===2) marks.push('star');
      if(y===30 && this.lineWidth===3) marks.push('check');
      if(y===23 && this.lineWidth===3) marks.push('slash');
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  fan.draw(ctx,p,s,{reducedMotion});
  return marks.join()==='slash,slash' ? ['miss'] : marks;
}

function blow(s,p,expected) {
  fan.tap(p,s);
  const before=fan.completedSteps(s);
  for(const dt of [0,.04,.0999]) {
    fan.step(p+dt,s);
    assert.equal(fan.completedSteps(s),before);
    for(const still of [true,false]) assert.deepEqual(mark(s,p+dt,still),[expected]);
  }
  fan.step(p+.1,s);
  assert.equal(fan.completedSteps(s),before+Number(expected!=='miss'));
}

test('both fan strokes acknowledge precision during flight, even after a skipped frame',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=fresh(seed);
    for(const p of fan.demo(s)) blow(s,p,'star');
    assert.ok(fan.perfect(1,s));
  }
});

test('single-arrow wind works, but the next strong gust no longer promises a streak',()=>{
  const s=fresh(0),[a,b]=fan.demo(s);
  blow(s,a-.08,'check');
  blow(s,b,'check');
  assert.equal(s.verdict,'win');
  assert.equal(fan.perfect(1,s),false);
});

test('weak and repeated gusts show a miss at the fan and still allow an ordinary finish',()=>{
  const s=fresh(0),[a,b]=fan.demo(s);
  blow(s,a+.155,'miss');
  blow(s,b,'check');
  blow(s,a+s.period,'check');
  assert.equal(s.verdict,'win');
  assert.equal(fan.perfect(1,s),false);

  const other=fresh(0);
  blow(other,a-.04,'star');
  // The same side remains in reach just after the first gust lands.
  blow(other,a+.061,'miss');
  blow(other,b,'check');
  assert.equal(other.verdict,'win');
  assert.equal(fan.perfect(1,other),false);
});

// Measure the actual fan, including any scene transforms. The same
// central patch must hold the live arrow, its response and the lesson.
function frame(s,p,end,still=false) {
  let dx=0,dy=0,k=1;
  const stack=[],arrows=[],sleep=[];
  let eye,feedback;
  const c=new Proxy({
    save(){stack.push([dx,dy,k]);},
    restore(){[dx,dy,k]=stack.pop();},
    translate(x,y){dx+=k*x;dy+=k*y;},
    scale(x,y){assert.equal(x,y);k*=x;},
    arc(x,y,r){if(y===64 && r===2) sleep.push(dx+k*x<172?0:1);},
    fillRect(x,y,w,h){if(dx+x*k===163 && w===4 && y+h/2===28) eye=h;},
    moveTo(x,y){
      if(this.lineWidth===4 && this.strokeStyle==='#080808' && y===23) arrows.push(dx+k*x);
      if(this.lineWidth===2 && this.strokeStyle==='#ffffff' && y===22) feedback=dx+k*x;
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  const view={resultMarked:true,reducedMotion:still};
  if(end==null) fan.draw(c,p,s,view);
  else fan.outcome(c,end,s,false,p,view);
  assert.deepEqual([dx,dy,k,stack.length],[0,0,1,0]);
  return {arrows,sleep,eye,feedback};
}

test('eyes open before either usable sweep and both centred gusts answer in place',()=>{
  const sides=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=fresh(seed);
    for(const p of fan.demo(s)) {
      const edge=p-s.period*Math.acos(.55)/(2*Math.PI);
      fan.step(edge-.01,s);
      if(edge>.01) {
        const before=frame(s,edge-.01);
        assert.deepEqual(before.arrows,[]);
        assert.ok(before.eye>2);
      }
      fan.step(p,s);
      const {arrows}=frame(s,p);
      assert.equal(arrows.length,2);
      assert.ok(arrows.every(x=>Math.abs(x-172)<=10));
      fan.tap(p,s);
      sides.add(Math.sign(s.gust.d));
      for(const still of [false,true]) assert.equal(frame(s,p,null,still).feedback,172);
      fan.step(p+.1,s);
    }
    assert.equal(s.verdict,'win');
  }
  assert.equal(sides.size,2);
});

test('the last-sweep lesson holds one ordinary arrow on the missed side and preserves sleeping candles',()=>{
  for(let seed=0;seed<128;seed++) for(const first of [false,true]) {
    const s=fresh(seed);
    if(first) fan.tap(fan.demo(s)[0],s);
    assert.equal(fan.step(1,s),'lose');
    const before=structuredClone(s);
    assert.deepEqual(frame(s,1,0),frame(s,1));
    const lesson=frame(s,1,1);
    assert.deepEqual(lesson.arrows,[s.missedSide?168:176]);
    assert.deepEqual(lesson.sleep,first?[1-s.missedSide]:[]);
    assert.deepEqual(frame(JSON.parse(JSON.stringify(s)),1,0,true).arrows,lesson.arrows);
    assert.deepEqual(s,before);
  }
});

test('an empty puff cannot hide the last short sweep behind its full flight',()=>{
  const s=fresh(52);
  fan.tap(fan.demo(s)[1],s);
  fan.step(.8,s);
  assert.deepEqual(s.lit,[true,false]);
  fan.tap(.806,s);
  assert.deepEqual(mark(s,.82),['miss']);
  const guide=fan.retryPlan(.806,s);
  for(const ms of [-50,0,50]) {
    const copy=structuredClone(s);
    fan.tap(guide.at+ms/copy.duration,copy);
    assert.equal(fan.step(1,copy),'win');
    assert.equal(fan.perfect(1,copy),false);
  }
  const skip=structuredClone(s);
  fan.step(.85,s);
  assert.equal(s.gust,null);
  assert.equal(fan.completedSteps(s),1);
  assert.ok(frame(s,.85).arrows.length);
  for(const r of [s,skip]) {
    fan.tap(.89,r);
    assert.equal(fan.step(.98999,r),null);
    assert.equal(fan.step(.99,r),'win');
    assert.equal(fan.perfect(1,r),false);
  }
  assert.deepEqual(skip,s);
});

test('a reading that cannot take a press hides even a bright opening fan',()=>{
  let lit=0;
  for(let seed=0;seed<64;seed++) {
    const s=fresh(seed);
    if(!fan.openingLit(s)) continue;
    lit++;
    assert.ok(frame(s,0).arrows.length);
    const arrows=[];
    const c=new Proxy({moveTo(x,y){
      if(y===23 && Math.abs(x-172)<=10 && this.strokeStyle==='#080808' && this.lineWidth===4) arrows.push(x);
    }},{get:(o,k)=>o[k]??(()=>{})});
    fan.draw(c,0,s,{cue:.75});
    assert.deepEqual(arrows,[]);
  }
  assert.ok(lit>0);
});
