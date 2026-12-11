import assert from 'node:assert/strict';
import test from 'node:test';
import {endlessFlight as game} from '../pages/index/endless-flight.js';
import {roundRandom} from '../pages/index/round-order.js';

const fresh=seed=>game.create(roundRandom(game.id,seed));
function paint(s) {
  const marks=[];
  const ctx=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  game.draw(ctx,s.tick/120,s);
  return marks;
}
const lit=marks=>marks.some(([op,x,y,w,h])=>op==='fillRect' && (x===5.5||x===14.5)
  && (y===22.5||y===64.5) && w===3 && h===3);
const has=(marks,...wanted)=>marks.some(m=>m.length===wanted.length && m.every((v,i)=>v===wanted[i]));

test('the first two waves show a route, accept early switches and retire both teaching signs',()=>{
  const s=fresh(0);
  assert.ok(has(paint(s),'moveTo',15,18));
  assert.ok(!lit(paint(s)));
  game.tap(.5,s);
  assert.ok(has(paint(s),'fillRect',10,60,4,13));
  game.step(3.4,s);
  assert.ok(has(paint(s),'moveTo',15,72));
  game.tap(3.4,s);
  assert.ok(has(paint(s),'fillRect',10,18,4,13));
  game.step(5.3,s);
  assert.equal(s.totalDodges,undefined);
  assert.ok(!paint(s).some(([op,x,,w,h])=>op==='fillRect'&&x===1&&w===29&&h===17));
});

test('three visible openings award one real star, keep the survival clock and replay on coarse frames',()=>{
  const s=fresh(0), replay=fresh(0);
  for(const tick of [296,536,1456]) {
    game.step(tick/120,s);
    const saved=structuredClone(s);
    assert.ok(lit(paint(s)));
    assert.deepEqual(s,saved);
    for(const guarded of [{starUntil:s.tick+120},{invulnerable:1},{y:45},{ended:'hit'}])
      assert.ok(!lit(paint({...s,...guarded})));
    game.tap((tick+8)/120,s);
    game.tap((tick+8)/120,replay);
    assert.ok(!lit(paint(s)));
  }
  game.step(1504/120,s);
  assert.equal(s.totalDodges,3);
  assert.equal(s.dodges,0);
  assert.ok(s.stars.some(star=>star.earnedAt===s.dodgeAt));
  assert.notDeepEqual(paint(s),paint({...s,stars:s.stars.map(({x,y})=>({x,y}))}));
  game.step(14,s);
  game.step(14,replay);
  assert.deepEqual(s,replay);
  assert.ok(s.starUntil>s.tick);
  assert.equal(game.summary(s),'本次生存 14 秒');
  game.step(120,s);
  assert.equal(s.ended,'hit');
  assert.match(game.endHint(s),/险避3次/);
});

test('lit diamonds survive a 0–125 ms response across normal flight and all twelve boss drills',()=>{
  const noop=()=>{};
  let bright=false,count=0;
  const ctx=new Proxy({fillRect(x,y,w,h){
    if((x===5.5||x===14.5)&&(y===22.5||y===64.5)&&w===3&&h===3) bright=true;
  }},{get:(o,k)=>o[k]||noop});
  for(let seed=0;seed<16;seed++) {
    const s=fresh(seed);
    if(seed<12) game.practiceBoss(s,seed);
    for(let tick=0;tick<120*18&&!s.ended;tick+=6) {
      game.step(tick/120,s);
      bright=false;
      game.draw(ctx,tick/120,s);
      if(bright) {
        count++;
        for(let delay=0;delay<=15;delay++) {
          const trial=structuredClone(s), at=tick+delay;
          game.tap(at/120,trial);
          game.step((at+48)/120,trial);
          assert.equal(trial.ended,null);
          assert.equal(trial.invulnerable,0);
          assert.ok(trial.dodgeAt>at);
        }
      }
      const front=s.bullets.filter(p=>!p.spent&&p.x>=45).sort((a,b)=>a.x-b.x)[0];
      if(bright || (front?.lane===s.lane && front.x<52+front.rate*s.speed*.26)) game.tap(tick/120,s);
    }
  }
  assert.ok(count>30);
});
