import test from 'node:test';
import assert from 'node:assert/strict';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game:g,tier,duration}=weekOneStages[8];
const start=seed=>createRoundState(g,roundRandom(g.id,seed),{tier,duration});
function correction(s,at,t,still=false,ms=duration) {
  const arrows=[],fills=[];
  const c=new Proxy({
    moveTo(x,y){this.start=[x,y]},
    lineTo(x,y){
      if(this.start[0]===172 && x===172 && this.lineWidth===2.5)
        arrows.push([this.strokeStyle,this.start[1],y]);
    },
    fillRect(x,y,w,h){
      if(x===157 && y===52 && w===30 && h===15) fills.push(this.fillStyle);
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  const view={reducedMotion:still,resultMarked:true,duration:ms};
  if(t==null) g.draw(c,at,s,view);
  else g.outcome(c,t,s,false,at,view);
  return {arrows,fills};
}

function check(s,i) {
  const at=i===0?s.serveAt:1;
  assert.equal(updateRound(g,at,s).verdict,'lose');
  const before=structuredClone(s);
  const full=s.lamps[i],d=full?1:-1;
  assert.notEqual(full,s.plan[i]);
  const fills=full?['#ffffff']:[];
  const expected=length=>({
    arrows:[[full?'#080808':'#ffffff',58-5*d,58+length*d]],
    fills,
  });
  const shown=!!s.pours?.[i] && (at-s.pourAt)*s.duration>=220;
  assert.deepEqual(correction(s,at,0),shown?expected(5):{arrows:[],fills});
  assert.deepEqual(correction(s,at,.08),expected(shown?5:2));
  assert.deepEqual(correction(s,at,1),expected(5));
  assert.deepEqual(correction(s,at,0,true),expected(5));
  assert.deepEqual(s,before);
}

test('the first unserved cup keeps its real fill while the arrow moves toward the ordered level',()=>{
  const cases=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=start(seed),i=s.plan.findIndex((v,j)=>v!==s.lamps[j]);
    if(i<0) continue;
    cases.add(i+':'+s.plan[i]);
    check(s,i);
  }
  assert.equal(cases.size,4);
});

test('an unnecessary pour points back to the original order on either side of handoff',()=>{
  for(const [seed,i,p] of [[3,0,.15],[11,1,.45]]) {
    const s=start(seed);
    tapRound(g,p,s);
    assert.equal(s.extraPour,i);
    check(s,i);
  }
});

test('guided play points the same way as the correction, including a fresh order of the other kind',()=>{
  for(const seed of [1,5]) {
    const s=start(seed),tips=[];
    const c=new Proxy({
      moveTo(x,y){this.head=x===167 && y===58},
      lineTo(x,y){if(this.head && x===172) tips.push(y)},
    },{get:(o,k)=>o[k]??(()=>{})});
    const label=g.draw(c,.23,s,{retryHelp:true,duration});
    assert.deepEqual(tips,[s.plan[0]?53:63]);
    assert.equal(label,s.plan[0]?'点一下倒满':'点一下倒空');
  }
});

test('after an unnecessary pour the cup itself teaches the repair before lock, then clears the arrow on the fixing tap',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) for(const i of [0,1]) for(const speed of [1,1.4]) {
    const s=start(seed);
    s.duration=duration*speed;
    if(i && s.plan[0]!==s.lamps[0]) tapRound(g,.2,s);
    if(s.plan[i]!==s.lamps[i]) continue;
    const at=i?s.serveAt+.06:.16, read=(p,still=false)=>correction(s,p,null,still,s.duration).arrows;
    assert.deepEqual(read(at),[]);
    tapRound(g,at,s);
    const before=structuredClone(s),d=s.lamps[i]?1:-1;
    seen.add(i+':'+d);
    const expected=[[d===1?'#080808':'#ffffff',58-5*d,58+5*d]];
    assert.deepEqual(read(at+219/s.duration),[]);
    assert.deepEqual(read(at+221/s.duration),expected);
    assert.deepEqual(read(at,true),expected);
    const repair=at+455/s.duration;
    assert.deepEqual(read(repair),expected);
    assert.deepEqual(s,before);
    tapRound(g,repair,s);
    assert.deepEqual(read(repair),[]);
    if(!i && s.plan[1]!==s.lamps[1]) tapRound(g,s.serveAt+.12,s);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.equal(g.perfect(1,s),false);
  }
  assert.equal(seen.size,4);
});
