import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

function round(number,seed) {
  const {game:g,tier,duration,openingLesson}=campaignStages[number-1];
  const s=createRoundState(g,roundRandom(g.id,seed),{tier,duration,openingLesson,roundSeed:seed});
  return {g,s};
}

test('ordinary clears name the visible star and distinguish early mail from a late press',()=>{
  for(let seed=0;seed<32;seed++) for(const [number,early] of [[1,true],[1,false],[3,false],[5,false]]) {
    const {g,s}=round(number,seed);
    const p=number===1?s.center+(early?-.1:.1):number===3?s.pulses[1]+.1:s.windowCenters[0];
    assert.equal(tapRound(g,p,s),'win');
    assert.equal(g.perfect(p,s),false);
    assert.match(g.precisionReview(p,s),early?/再晚.*黑星/:number===1?/再早.*黑星/:/晚.*星/);
  }
});

test('the failed layout is identified as past when a fresh deal may give a different answer',()=>{
  for(const n of [6,9,10,16,18,19]) {
    const lines=new Set();
    for(let seed=0;seed<64;seed++) {
      const {g,s}=round(n,seed);
      let p=0,verdict=null;
      for(let frame=0;frame<=120 && !verdict;frame++) {
        p=frame/120;
        verdict=updateRound(g,p,s).verdict;
      }
      if(verdict==='win') continue;
      assert.equal(verdict,'lose');
      const line=g.retryHint(s,p);
      assert.match(line,/刚才/,n+' '+line);
      assert.ok(line.length<=24,n+' '+line);
      lines.add(line);
    }
    assert.ok(lines.size>1,'different deals should explain different misses in '+n);
  }
});
