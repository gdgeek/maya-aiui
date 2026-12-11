import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {campaignWinLine} from '../pages/index/campaign-handoff.js';

function round(n,seed) {
  const g=campaignStages[n-1].game;
  return {g,s:g.create(roundRandom(g.id,seed)),c:createArcadeCues(g)};
}

test('each lantern or cap chime marks a real opportunity, including the return sweep',()=>{
  for(const n of [23,24]) {
    assert.equal(weekTwoGames[n-21].readyCue,undefined);
    for(let seed=0;seed<128;seed++) {
      const {g,s,c}=round(n,seed);
      let count=0;
      for(let i=0;i<240;i++) {
        const p=i/240;
        if(g.step(p,s)) break;
        const cue=c.update(p,s);
        assert.equal(c.update(p,s),null);
        if(cue!=='chime') continue;
        count++;
        const copy=structuredClone(s);
        assert.match(g.hint(p,s),n===23?/现在点/:/现在弹/);
        g.tap(p,copy);
        assert.equal(g.step(1,copy),'win',n+' seed '+seed+' at '+p);
      }
      assert.ok(count>0);
      if(n===24 && s.restart!=null) assert.equal(count,2);
    }
  }
});

test('a cloth regrip uses the same ready sound as the cart, exactly once',()=>{
  for(let seed=0;seed<32;seed++) {
    const {g,s,c}=round(22,seed);
    const [a,b]=g.demo(s);
    g.tap(a,s);
    assert.equal(c.tap(a,s),'dash');
    g.step(b,s);
    assert.equal(c.update(b,s),'chime');
    assert.equal(c.update(b,s),null);
  }
});

test('the five stall punchlines follow the actual layout and launch, with distinct ordinary endings',()=>{
  for(let n=21;n<=25;n++) {
    const lines=new Set();
    for(let seed=0;seed<128;seed++) {
      const {g,s}=round(n,seed);
      for(const p of g.demo(s)) g.tap(p,s);
      assert.equal(g.step(1,s),'win');
      assert.equal(g.perfect(1,s),true);
      assert.match(campaignWinLine(g,s,false),[/客人是自己/,/餐叉吉他/,/踢踏舞/,/兔子/,[/墨镜/,/胡子/,/睡着/][s.fire]][n-21]);
      const line=campaignWinLine(g,s,true);
      assert.ok(!line.includes('undefined'));
      lines.add(line);
      if(n===24 && s.restart!=null) {
        const again=round(n,seed).s;
        g.tap(g.demo(again)[0]+again.restart,again);
        assert.equal(g.step(1,again),'win');
        assert.match(campaignWinLine(g,again,true),/两颗/);
        lines.add(campaignWinLine(g,again,true));
      }
    }
    assert.equal(lines.size,n===24?2:3);
  }
});
