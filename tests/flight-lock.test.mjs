import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessFlight as game } from '../pages/index/endless-flight.js';
import { createEndlessReplay } from '../pages/index/endless-replay.js';

// Read the same two bars / two chevrons as the first two waves. Ignore
// unrelated marks, including the optional diamond beside the chevrons.
function signal(s,reducedMotion=false) {
  const y=s.lane?66:24, d=s.lane?-1:1, bars=[], arrows=[];
  const ctx=new Proxy({
    fillRect(x,v,w,h) {
      if ((x===10 || x===19) && v===y-6 && w===4 && h===13) bars.push(x);
    },
    moveTo(x,v) {
      if (x===15 && (v===y-6*d || v===y+d)) arrows.push(v);
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,0,s,{reducedMotion});
  if (bars.length===2) return 'hold';
  if (arrows.length===2) return 'switch';
  return null;
}

test('a new lock waits for the earlier fan, including its last edge, before calling a switch',()=>{
  const s=game.create(()=>0);
  game.practiceBoss(s,0);
  assert.equal(signal(s),'switch');
  assert.match(game.hint(0,s),/追踪炮.*点一下去下路/);
  game.tap(0,s);
  assert.equal(signal(s),'hold');
  game.step(2.2,s);
  assert.equal(s.warnLane,1);
  assert.equal(s.lane,1);
  assert.equal(signal(s),'hold');
  assert.match(game.hint(0,s),/留在下路/);
  const early=structuredClone(s);
  game.tap(2.2,early);
  game.step(4,early);
  assert.equal(early.ended,'hit');
  assert.equal(early.impact.lane,0);
  assert.match(game.endHint(early),/旧弹.*新锁定/);
  assert.match(game.endHint({...early,totalDodges:2}),/险避2次.*旧弹/);

  // Frame 340 still contains an off-centre edge. The following tick
  // clears it, with no new launch and no dependence on rendering cadence.
  game.step(340/120,s);
  assert.ok(s.bullets.some(p=>p.lane===0 && p.x>=45));
  assert.equal(signal(s),'hold');
  const replay=createEndlessReplay(game,s);
  game.step(341/120,s);
  assert.equal(signal(s),'switch');
  assert.match(game.hint(0,s),/点一下去上路/);
  game.tap(341/120,s);
  replay.capture(s,true);
  assert.equal(signal(s),'hold');
  game.step(6,s);
  replay.capture(s);
  assert.equal(s.ended,null);
  assert.equal(s.carriers,1);
  assert.equal(signal(s),null);
  assert.equal(signal(replay.frame(340),true),'hold');
  assert.equal(signal(replay.frame(341),true),'hold');
  assert.deepEqual(replay.frame(s.tick),s);
});

test('during ordinary approaches the first carrier signs alone suffice through the lock overlaps',()=>{
  let overlaps=0;
  for(let seed=0;seed<24;seed++) {
    const s=game.create(()=>seed/24);
    for(let frame=0;frame<500 && !s.carriers;frame++) {
      const t=frame/10;
      game.step(t,s);
      assert.equal(s.ended,null);
      if (!s.hp) {
        const front=s.bullets.find(p=>!p.spent && p.x>=45 && p.x<=145);
        if (front?.lane===s.lane) game.tap(t,s);
        continue;
      }
      const before=structuredClone(s), sign=signal(s,seed%2===0);
      assert.deepEqual(s,before);
      if(s.tick<s.starUntil) continue;
      const front=s.bullets.find(p=>!p.spent && p.x>=45);
      if(front && s.pending && front.lane!==s.pending.lane) overlaps++;
      const danger=(front||s.pending)?.lane;
      assert.equal(sign,danger==null?null:danger===s.lane?'switch':'hold');
      if(sign==='switch') game.tap(t,s);
      assert.equal(s.invulnerable,0);
    }
    assert.equal(s.carriers,1);
  }
  assert.ok(overlaps>0);
});
