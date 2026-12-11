import assert from 'node:assert/strict';
import test from 'node:test';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {restBoost} from '../pages/index/round-runtime.js';

const game=weekTwoStages[14].game;
const start=seed=>game.create(roundRandom(game.id,seed));

test('only actual hook collisions run faster, never a graze, winding, final chance or rim warning',()=>{
  assert.equal(weekTwoGames.find(g=>g.id===game.id).restWindow,undefined);
  const routes=new Set();
  let checked=0,escapes=0;
  for(let seed=0;seed<256;seed++) {
    const s=start(seed),d=s.duration;
    if(s.hookPull===2) {
      assert.equal(game.restWindow(s,d,0),null);
      game.tap(game.demo(s)[0],s);
      assert.equal(game.restWindow(s,d,s.tick*d/1200),null);
      game.step((s.tick+121)/1200,s);
    }
    for(let tick=s.tick;tick<=s.deadlines[s.taps];tick++) {
      const ms=tick*d/1200;
      const w=game.restWindow(s,d,ms);
      if(!w || w[0]>ms) {
        if(s.hookPull===1 && game.hint(tick/1200,s)==='能擦边') escapes++;
        continue;
      }
      assert.ok(w[1]>ms);
      assert.ok(w[0]>=(s.crossReady||0)*d/1200+260);
      assert.ok(s.windows.some(x=>x.start<=s.deadlines[s.taps] && x.start*d/1200-w[1]>=399.999));
      const probe={...s,tick};
      game.tap(tick/1200,probe);
      game.step(1,probe);
      assert.ok(probe.caught,'playable pull compressed at seed '+seed+' tick '+tick);
      routes.add(game.replayVariant(s));
      checked++;
    }
  }
  assert.equal(routes.size,4);
  assert.ok(checked>20000 && escapes>500);
});

test('a slow frame saves the same idle time and leaves all three precise pulls intact',()=>{
  for(let seed=0;seed<128;seed++) for(const d of [5100,6800]) {
    const results=[16,75,250].map(frame=>{
      const s=start(seed);
      s.duration=d;
      let elapsed=0,saved=0;
      for(const tap of game.demo(s)) {
        while(elapsed<tap*d) {
          const step=Math.min(frame,tap*d-elapsed);
          const extra=restBoost(s,d,elapsed,step,game);
          saved+=extra;
          elapsed+=step+extra;
          assert.ok(elapsed<=tap*d+1e-6);
          game.step(elapsed/d,s);
        }
        game.tap(tap,s);
        assert.equal(game.restWindow(s,d,elapsed),null);
      }
      assert.equal(game.step(1,s),'win');
      assert.ok(game.perfect(1,s));
      return Math.round(saved);
    });
    assert.deepEqual(results,[results[0],results[0],results[0]],'seed '+seed);
    if(seed===5 && d===6800) assert.ok(results[0]>900);
  }
});
