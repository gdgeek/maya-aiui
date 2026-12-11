import assert from 'node:assert/strict';
import test from 'node:test';
import {endlessFlight as game} from '../pages/index/endless-flight.js';
import {roundRandom} from '../pages/index/round-order.js';
import {drawRound} from '../pages/index/round-runtime.js';

function exit(seed) {
  const s=game.create(roundRandom(game.id,seed));
  game.tap(2,s);
  game.tap(3.5,s);
  game.step(7.75,s);
  return s;
}

function read(s,reducedMotion=false) {
  let bars=0,arrows=0;
  const d=s.lane?-1:1;
  const ctx=new Proxy({
    fillRect(x,y,w,h) {
      if((x===10 || x===19) && y===45-6 && w===4 && h===13) bars++;
    },
    moveTo(x,y) {
      if(x===15 && (y===45-6*d || y===45+d)) arrows++;
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  const hint=drawRound(ctx,game,s.tick/120,s,{focusPlay:true,reducedMotion});
  assert.equal(hint,game.focusHint(s));
  assert.ok(!bars || !arrows);
  if(bars) assert.match(hint,/保持/);
  if(arrows) assert.match(hint,/点一下/);
  return bars===2?'hold':arrows===2?'switch':null;
}

function exposed(s,delay) {
  const trial=structuredClone(s);
  if(delay!=null) game.tap((s.tick+delay)/120,trial);
  for(let t=trial.tick+1;t<=s.starUntil+48;t++) {
    game.step(t/120,trial);
    if(trial.ended || trial.invulnerable) return true;
  }
  return false;
}

test('the exit arrows become hold bars on the actual tap, through the bank and up to expiry',()=>{
  const s=exit(65);
  assert.equal(read(s),'switch');
  game.tap(7.75,s);
  const replay=structuredClone(s);
  for(const tick of [930,939,955,994]) {
    game.step(tick/120,s);
    for(const still of [true,false]) assert.equal(read(s,still),'hold');
    assert.equal(exposed(s,null),false);
    assert.equal(exposed(s,0),true);
    assert.equal(exposed(s,15),true);
  }
  game.step(9,s);
  game.step(9,replay);
  assert.equal(s.ended,null);
  assert.deepEqual(s,replay);
});

test('both safe paths stay quiet, including a rescue star on the same frame',()=>{
  const s=exit(65);
  game.tap(7.75,s);
  game.step(7.95,s);
  assert.equal(read(s),'hold');
  s.stars.push({x:58,y:s.y});
  assert.equal(exposed(s,0),false);
  assert.equal(read(s),null);
});

test('hold bars protect the run or shield only where a reversal really risks contact',()=>{
  let holds=0,quiet=0;
  for(let seed=0;seed<64;seed++) {
    const s=exit(seed);
    if(read(s)==='switch') game.tap(7.75,s);
    for(let t=930;t<995;t+=14) {
      game.step(t/120,s);
      const before=structuredClone(s);
      const hold=read(s)==='hold';
      assert.deepEqual(s,before);
      assert.equal(hold,!exposed(s,null) && exposed(s,0) && exposed(s,15));
      if(hold) holds++; else quiet++;
    }
  }
  assert.ok(holds && quiet);
});
