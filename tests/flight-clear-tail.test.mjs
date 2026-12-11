import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessFlight as game} from '../pages/index/endless-flight.js';
import {roundRandom} from '../pages/index/round-order.js';

const start=()=>game.create(roundRandom(game.id,0));
function frame(s,view={focusPlay:true}) {
  const marks=[];
  const c=new Proxy({}, {get:(o,k)=>o[k]??((...a)=>marks.push([k,o.fillStyle,...a]))});
  const hint=game.draw(c,s.tick/120,s,view);
  return {marks,hint};
}
const grey=(f,x,y)=>f.marks.some(([op,color,a,b,w,h])=>op==='fillRect' && color==='#666666' && a===x-1 && b===y-1 && w===2 && h===2);
const dot=(f,x,y)=>f.marks.some(([op,,a,b,r])=>op==='arc' && a===x && b===y && r===2.5);
const star=(f,x,y)=>f.marks.some(([op,,a,b])=>op==='moveTo' && a===x && b===y-9);

test('a passed fan leaves the next switch alone on the real opening route',()=>{
  const s=start();
  game.tap(24/120,s);
  game.step(392/120,s);
  const passed=s.bullets.filter(p=>p.x<32);
  assert.ok(passed.length>=4);
  const before=structuredClone(s);
  for(const reducedMotion of [false,true]) {
    const view={focusPlay:true,reducedMotion};
    const f=frame(s,view);
    assert.match(f.hint,/点一下，换到上路/);
    assert.deepEqual(f,frame({...s,bullets:s.bullets.filter(p=>p.x>=32)},view));
    for(const p of passed) assert.ok(dot(frame(s,{}),p.x,p.y));
  }
  assert.deepEqual(s,before);
});

test('keep exact contact bright, retire only unreachable objects, and never light up a missed wing star at the tail',()=>{
  const s=start();
  const pellet={...s.bullets[0],y:24,rate:1,lane:0,wave:1};
  s.bullets=[{...pellet,x:45},{...pellet,x:44.99},{...pellet,x:24}];
  s.stars=[{x:40.01,y:66},{x:40,y:66},{x:16,y:66,earnedAt:0}];
  const f=frame(s);
  assert.ok(dot(f,45,24));
  assert.ok(grey(f,44.99,24) && !dot(f,44.99,24));
  assert.ok(!dot(f,24,24) && !grey(f,24,24));
  assert.ok(star(f,40.01,66));
  assert.ok(grey(f,40,66) && !star(f,40,66));
  assert.ok(!star(f,16,66) && !grey(f,16,66));
  s.ended='hit';s.impact={lane:0,wave:1};
  const impact=frame(s);
  assert.ok(dot(impact,24,24) && star(impact,16,66));
});
