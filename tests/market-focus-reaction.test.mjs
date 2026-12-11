import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {playTap,updateRound} from '../pages/index/round-runtime.js';

// Watch the rendered cutout, without using demo times or reading the
// simulation's angle, landing point or plank length.
function react(game,seed,starY,pass,clock) {
  const state=game.create(roundRandom(game.id,seed));
  let visible=false,previous=false,openings=0;
  const pen=new Proxy({
    fillRect(x,y,w,h) {
      if(this.fillStyle==='#080808' && y===starY && w===20 && h===1) visible=true;
    },
  },{get:(obj,key)=>obj[key]??(()=>{})});
  for(let ms=seed%60;ms<clock;ms+=60) {
    const p=ms/clock;
    if(updateRound(game,p,state).verdict) break;
    visible=false;
    game.draw(pen,p,state);
    if(visible && !previous) openings++;
    previous=visible;
    if(!visible || openings!==pass) continue;
    const at=(ms+200)/clock;
    updateRound(game,at,state);
    const verdict=playTap(game,at,state,null).verdict || updateRound(game,1,state).verdict;
    assert.equal(verdict,'win',game.id+' seed '+seed+' pass '+pass);
    return game.perfect(1,state);
  }
  assert.fail(game.id+' missing opening '+pass+' seed '+seed);
}

test('one fixed star is enough to catch either pass with 60 ms frames and a 200 ms reaction',()=>{
  for(const [stage,y] of [[23,45],[24,72],[36,71]]) {
    const entry=campaignStages[stage-1],game=entry.game;
    // The lantern gets a little more time at the start of week two.
    for(const clock of new Set([game.duration,campaignDuration(entry)])) {
      for(let seed=0;seed<128;seed++) {
        assert.ok(react(game,seed,y,1,clock));
        assert.ok(react(game,seed,y,2,clock));
      }
    }
  }
});
