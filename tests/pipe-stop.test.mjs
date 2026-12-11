import test from 'node:test';
import assert from 'node:assert/strict';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game,duration,tier}=weekOneStages[7];
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{duration,tier,difficulty:tier/2,roundSeed:seed});

function frame(s,t,reducedMotion=false) {
  const marks=[];
  const c=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>marks.push([k,...args]))});
  if(t==null) game.draw(c,1,s,{reducedMotion:true});
  else game.outcome(c,t,s,false,1,{reducedMotion});
  return marks;
}

const check=marks=>marks.some(([op,x,y])=>op==='lineTo' && x===181 && y===34);
const counter=([op,,y,w,h])=>(op==='fillRect'||op==='strokeRect') && y===9 && w===8 && h===8;
const ports=[[172,17],[195,40],[172,63],[149,40]];
function bend(marks) {
  const i=marks.findIndex(([op,x,y])=>op==='lineTo' && x===172 && y===40);
  const from=ports.findIndex(([x,y])=>marks[i-1][1]===x && marks[i-1][2]===y);
  assert.ok(from>=0);
  assert.deepEqual(marks[i+1].slice(1),ports[(from+1)%4]);
  return from;
}

test('an overshoot goes directly back to the real checked joint and never teaches an extra lap',()=>{
  const seen=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=make(seed);
    for(const p of game.demo(s)) tapRound(game,p,s);
    assert.ok(check(frame(s)));
    const joined=s.solvedAt;
    for(let extra=1;extra<=3;extra++) {
      tapRound(game,joined+extra*180/duration,s);
      assert.equal(updateRound(game,1,structuredClone(s)).verdict,'lose');
      assert.match(game.retryHint(s),/已经接通.*勾.*停/);
      if(extra<3) assert.match(game.hint(.9,s),new RegExp('再转'+(4-extra)+'下'));
      const before=structuredClone(s);
      assert.deepEqual(frame(s,0),frame(s));
      const route=new Set();
      for(let i=0;i<=20;i++) {
        const marks=frame(s,i/20),rotation=bend(marks);
        route.add(rotation);
        assert.equal(check(marks),rotation===s.target);
        assert.equal(marks.some(counter),false);
      }
      assert.deepEqual([...route],[s.rotation,s.target]);
      assert.deepEqual(frame(s,449/650),frame(s,1));
      assert.deepEqual(frame(s,0,true),frame(s,1));
      assert.deepEqual(s,before);
      seen.add(s.target+'/'+extra);
    }
  }
  assert.equal(seen.size,12);
});

test('a missed turn starts on the frozen joint, counts only the missing turns and finishes on the same check',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed),total=game.demo(s).length;
    seen.add(s.target+'/'+total);
    assert.match(game.retryHint(s),new RegExp('还差'+total+'下'));
    assert.deepEqual(frame(s,0),frame(s));
    const route=new Set();
    for(let i=0;i<=30;i++) {
      const marks=frame(s,i/30), rotation=bend(marks);
      route.add(rotation);
      assert.equal(marks.some(counter),false);
      assert.equal(check(marks),rotation===s.target);
    }
    assert.deepEqual([...route],Array.from({length:total+1},(_,i)=>(s.rotation+i)%4));
    assert.deepEqual(frame(s,449/650),frame(s,1));
    assert.ok(check(frame(s,1)));
    assert.deepEqual(frame(s,0,true),frame(s,1));
  }
  assert.equal(seen.size,12);
});

test('both intermediate arrows turn at the hub and the cup waits for the check',()=>{
  const s=make(3);
  assert.equal(game.demo(s).length,3);
  const before=structuredClone(s);
  const arrow=t=>frame(s,t).find(([op,x,y])=>op==='moveTo' && Math.abs(Math.hypot(x-172,y-40)-2)<1e-7);
  for(const start of [.19,.35]) {
    const [,x,y]=arrow(start+.001), [,u,v]=arrow(start+.15);
    assert.ok(Math.abs(x-172)<.1 && y<39);
    assert.ok(u>173 && Math.abs(v-40)<.1);
  }
  // Seed three feeds the upper cup on the right.
  const fill=t=>frame(s,t).find(([op,x,y,w])=>op==='fillRect' && x===226 && y<=31 && w===20);
  assert.equal(fill(.45),undefined);
  assert.ok(fill(.58)[4]>0 && fill(.58)[4]<23);
  assert.equal(fill(449/650)[4],23);
  assert.deepEqual(s,before);
});
