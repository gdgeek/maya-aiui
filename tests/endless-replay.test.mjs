import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessDescent as descent } from '../pages/index/endless-descent.js';
import { endlessFlight as flight } from '../pages/index/endless-flight.js';
import { createEndlessReplay } from '../pages/index/endless-replay.js';

const progress = (s,tick) => tick*1000/(120*s.duration);
const fresh = (game,duration=1000) => game.create(()=>.19,{duration});

// Read back in reverse, including non-checkpoint ticks. Comparing the full
// state catches mismatched generators, timers, effects and collision causes.
function checkWindow(replay,expected) {
  for (let t=replay.end;t>=replay.start;t--) {
    assert.deepEqual(replay.frame(t),expected.get(t),'seek to tick '+t);
  }
}

function steer(game,s,t) {
  if (game===descent) {
    if (t%2) return false;
    const [here,next]=s.platforms.filter(p=>!p.spikes && p.floor>=s.floor);
    return Math.sign(next.x+next.width/2-here.x-here.width/2)!==s.direction;
  }
  if (t%12) return false;
  const front=s.bullets.filter(p=>!p.spent && p.x>=45 && p.x<=150)
    .sort((a,b)=>a.x-b.x)[0];
  return front?.lane===s.lane;
}

for (const game of [descent,flight]) {
  test(game.id+' replays every tick through a fatal input after a stalled frame',()=>{
    // A nonstandard duration catches accidental use of progress as seconds.
    const s=fresh(game,1750), replay=createEndlessReplay(game,s);
    const baseline=structuredClone(s), expected=new Map([[0,structuredClone(s)]]);
    while (!baseline.ended && baseline.tick<600) {
      game.step(progress(baseline,baseline.tick+1),baseline);
      expected.set(baseline.tick,structuredClone(baseline));
    }
    assert.ok(baseline.ended);
    assert.equal(game.tap(progress(s,600),s),'lose');
    replay.capture(s,true);
    assert.equal(replay.start,0);
    assert.equal(replay.end,baseline.tick,'the replay ends at collision, not the delayed input');
    assert.equal(replay.recentTap(replay.end),false,'the delayed press never acted before impact');
    checkWindow(replay,expected);
    assert.deepEqual(replay.frame(-1),expected.get(0));
    assert.deepEqual(replay.frame(Infinity),baseline);
    assert.deepEqual(replay.frame(NaN),baseline);
    assert.equal(replay.fork(NaN).end,baseline.tick);
    assert.deepEqual(replay.frame(19.49),expected.get(19));
    assert.deepEqual(replay.frame(19.5),expected.get(20));
    replay.capture(expected.get(10),true);
    assert.equal(replay.end,baseline.tick,'old callbacks cannot rewind the recorder');
    assert.equal(replay.recentTap(10),false);
  });

  test(game.id+' keeps the final four seconds exact across long runs, sparse paints and death',()=>{
    const s=fresh(game), replay=createEndlessReplay(game,s);
    const expected=new Map();
    // Play for 90 seconds, then let go. Record at irregular display times
    // plus every actual press. The reference still simulates every tick.
    const stop=90*120;
    for (let t=1;t<=stop+120*60 && !s.ended;t++) {
      const tap=t<=stop && steer(game,s,t);
      game[tap?'tap':'step'](progress(s,t),s);
      if (tap || t%7===0 || t%13===0 || s.ended) replay.capture(s,tap);
      if (t>=stop-480) {
        expected.set(t,structuredClone(s));
        expected.delete(t-481);
      }
      if (t===stop) {
        replay.capture(s);
        assert.equal(s.ended,null);
        assert.ok(game===descent ? s.floor>50 : s.carriers>0);
        assert.equal(replay.start,t-480);
        checkWindow(replay,expected);
      }
    }
    assert.ok(s.tick>stop && s.ended);
    assert.equal(replay.end,s.tick);
    assert.equal(replay.start,s.tick-480);
    checkWindow(replay,expected);
    assert.deepEqual(replay.fork(-100).frame(-100),expected.get(replay.start));
    assert.equal(replay.fork(replay.end+1).start,replay.start);
  });

  test(game.id+' coalesces same-tick presses and bounds dense histories without inventing inputs',()=>{
    const s=fresh(game), replay=createEndlessReplay(game,s);
    const expected=new Map();
    for (let t=0;t<96;t++) {
      game.step(progress(s,t),s);
      replay.capture(s);
      for (let i=0;i<(t%2?3:2);i++) {
        game.tap(progress(s,t),s);
        replay.capture(s,true);
        assert.deepEqual(replay.frame(t),s);
      }
      expected.set(t,structuredClone(s));
    }
    assert.equal(replay.end,95);
    assert.equal(replay.start,48,'the most recent 48 distinct input ticks fit');
    for (let t=replay.start;t<=replay.end;t++) assert.equal(replay.recentTap(t),true);
    checkWindow(replay,expected);
    assert.deepEqual(replay.frame(0),expected.get(48));
  });

  test(game.id+' branches from between checkpoints, survives the original mistake and isolates nested state',()=>{
    const s=fresh(game), replay=createEndlessReplay(game,s);
    for (let t=11;!s.ended;t+=11) {
      game.step(progress(s,t),s);
      replay.capture(s);
    }
    const death=structuredClone(s);
    const turn=game===descent ? 123 : 271;
    const original=replay.frame(turn);
    const branch=replay.fork(turn);
    const sibling=replay.fork(turn);
    assert.equal(branch.start,replay.start);
    assert.equal(branch.end,turn);
    assert.deepEqual(branch.frame(Infinity),original);
    const practice=branch.frame(turn);
    game.tap(progress(practice,turn),practice);
    branch.capture(practice,true);
    assert.notDeepEqual(branch.frame(turn),original);
    assert.equal(game.step(progress(practice,death.tick+5),practice),null);
    branch.capture(practice);
    assert.deepEqual(branch.frame(branch.end),practice);
    assert.deepEqual(branch.frame(turn-1),replay.frame(turn-1));

    // Mutate both a returned sample and the live practice objects. Neither
    // may leak into a second seek, the failed run or another practice fork.
    const nested=game===descent?'platforms':'bullets';
    const sample=branch.frame(turn);
    assert.ok(sample[nested].length);
    sample[nested][0].x=-999;
    practice[nested].length=0;
    assert.notEqual(branch.frame(turn)[nested][0].x,-999);
    assert.ok(branch.frame(branch.end)[nested].length);
    assert.deepEqual(sibling.frame(turn),original);
    assert.deepEqual(replay.frame(turn),original);
    assert.deepEqual(replay.frame(replay.end),death);
    assert.deepEqual(s,death);
    const retry=branch.fork(turn);
    assert.equal(retry.end,turn);
    assert.deepEqual(retry.frame(turn),branch.frame(turn));
  });
}

test('a replay started mid-round never seeks before its actual origin',()=>{
  const s=fresh(flight);
  flight.practiceBoss(s,5);
  flight.step(.5,s);
  const initial=structuredClone(s);
  const replay=createEndlessReplay(flight,s);
  assert.equal(replay.start,60);
  assert.equal(replay.end,60);
  flight.step(.6,s);
  replay.capture(s);
  assert.deepEqual(replay.frame(-Infinity),initial);
  assert.deepEqual(replay.frame(replay.end),s);
  const fork=replay.fork(0);
  assert.equal(fork.start,60);
  assert.equal(fork.end,60);
  assert.deepEqual(fork.frame(0),initial);
});

test('a tap lights exactly ticks 0–29 after input and never leaks across a fork',()=>{
  const s=fresh(flight), replay=createEndlessReplay(flight,s);
  for (const t of [31,100]) {
    flight.tap(progress(s,t),s);
    replay.capture(s,true);
    replay.capture(s); // another paint at the same tick must not erase the tap
  }
  flight.step(progress(s,155),s);
  replay.capture(s);
  for (let t=0;t<=155;t++) {
    assert.equal(replay.recentTap(t),(t>=31 && t<61) || (t>=100 && t<130),'tick '+t);
  }
  const branch=replay.fork(31);
  const practice=branch.frame(31);
  flight.tap(progress(practice,72),practice);
  branch.capture(practice,true);
  flight.step(progress(practice,155),practice);
  branch.capture(practice);
  assert.equal(branch.recentTap(31),true,'include a press exactly at the branch point');
  assert.equal(branch.recentTap(72),true);
  assert.equal(replay.recentTap(72),false);
  assert.equal(branch.recentTap(102),false,'the original press at 100 was discarded');
  assert.equal(replay.recentTap(102),true);
});

test('a press just outside the four-second window can still be visible in its first frames',()=>{
  const s=fresh(flight), replay=createEndlessReplay(flight,s);
  // Switch before the first volley, well away from the next required tap.
  flight.tap(progress(s,220),s);
  replay.capture(s,true);
  // Survive to tick 710 so the window starts ten ticks after the press.
  for (let t=221;t<=710;t++) {
    const tap=steer(flight,s,t);
    flight[tap?'tap':'step'](progress(s,t),s);
    replay.capture(s,tap);
  }
  assert.equal(replay.start,230);
  assert.equal(replay.recentTap(230),true);
  assert.equal(replay.recentTap(249),true);
  assert.equal(replay.recentTap(250),false);
  const branch=replay.fork(replay.start);
  assert.equal(branch.recentTap(branch.start),true);
});

test('a real turn just before a fall remains visible through the last frame',()=>{
  const s=fresh(descent), replay=createEndlessReplay(descent,s);
  const idle=structuredClone(s);
  descent.step(4,idle);
  const tap=idle.tick-3;
  assert.equal(descent.tap(progress(s,tap),s),null);
  replay.capture(s,true);
  assert.equal(descent.step(4,s),'lose');
  replay.capture(s);
  assert.equal(replay.recentTap(tap-1),false);
  assert.equal(replay.recentTap(replay.end),true);
  assert.equal(replay.frame(replay.end).direction,-idle.direction);
});
