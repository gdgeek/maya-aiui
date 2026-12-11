import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {openingGuide,playTap} from '../pages/index/round-runtime.js';
import {campaignWinLine} from '../pages/index/campaign-handoff.js';

function round(n,seed) {
  const g=campaignStages[n-1].game;
  return {g,s:g.create(roundRandom(g.id,seed)),c:createArcadeCues(g)};
}

test('one raised-hand warning keeps the next marker and the original gate beat',()=>{
  for(let seed=0;seed<128;seed++) for(const guest of [1,2]) {
    const {g,s}=round(33,seed);
    let q=openingGuide(g,s,3);
    for(let i=0;i<3;i++) {
      if(i===guest) {
        const tick=s.tick+Math.ceil(1200*s.gap/(s.speed*s.paces[i-1]))-2;
        const old=q.at, result=playTap(g,tick/1200,s,q);
        assert.ok(result.ignored);
        q=result.guide;
        assert.equal(q.at,old);
        assert.equal(s.served,i);
        assert.match(g.hint(tick/1200,s),/抢早/);
        const again=JSON.parse(JSON.stringify(s));
        assert.equal(g.tap(tick/1200,again),'lose');
      }
      q=playTap(g,q.at,s,q).guide;
    }
    assert.equal(g.step(1,s),'win');
    assert.equal(g.perfect(1,s),false);
    assert.match(g.precisionReview(1,s),/点早了/);
  }
});

test('the final possible call works for every guest, one tick later closes even on a stalled frame',()=>{
  for(let seed=0;seed<256;seed++) {
    const {g,s}=round(33,seed);
    // Measure the real crossing lengths by walking, independently of the planner.
    const probe=structuredClone(s), starts=[];
    for(let i=0;i<3;i++) {
      starts.push(probe.tick);
      g.tap(probe.tick/1200,probe);
      while(g.completedSteps(probe)===i && !probe.verdict) g.step((probe.tick+1)/1200,probe);
    }
    for(const start of starts) {
      const tick=1200-probe.tick+start;
      assert.equal(g.step(tick/1200,s),null);
      assert.match(g.hint(tick/1200,s),/快关门/);
      const late=structuredClone(s);
      assert.equal(g.tap(1,late),'lose');
      assert.equal(late.tick,tick+1);
      assert.ok(late.closedEarly);
      g.tap(tick/1200,s);
    }
    assert.equal(g.step(1,s),'win');
    assert.equal(g.perfect(1,s),true);
  }
  const ranked=weekTwoGames.find(g=>g.id==='w2-queue');
  const s=ranked.create(()=>.5);
  assert.equal(s.lastCalls,undefined);
  ranked.tap(.1,s);
  assert.equal(ranked.tap(.1+.9*s.gap/(s.speed*s.paces[0]),s),'lose');
});

test('action sounds follow real openings, never double a landing or repeat a held frame',()=>{
  for(const n of [31,32,35]) for(let seed=0;seed<128;seed++) {
    const {g,s,c}=round(n,seed);
    const taps=g.demo(s), steps=[];
    let heard=0;
    for(let i=0;i<=360 && !s.verdict;i++) {
      const p=i/360;
      while(taps[0]<=p) {
        const t=taps.shift();
        g.tap(t,s);
        c.tap(t,s);
      }
      g.step(p,s);
      const sound=c.update(p,s);
      assert.equal(c.update(p,s),null);
      if(sound?.startsWith('step')) steps.push(sound);
      if(sound!=='chime') continue;
      heard++;
      assert.match(g.hint(p,s),n===31?/碗亮了|亮星/:n===32?/伞亮了，掉头/:/双箭头/);
      if(n===35) {
        const copy=structuredClone(s);
        g.tap(p,copy);
        for(let t=copy.tick+1;t<=1200&&!copy.verdict;t++) {
          g.step(t/1200,copy);
          if(!copy.reeling && !copy.verdict && copy.taps<3) g.tap(t/1200,copy);
        }
        assert.ok(g.timeout(copy));
      }
    }
    assert.deepEqual(steps,n===31?['step1','step2']:['step1','step2','step3']);
    if(n===31) assert.equal(heard,2);
    if(n===32) assert.equal(heard,s.turns.length);
    if(n===35) assert.ok(heard>=1);
  }
});

test('the five precision captions follow the actual delivery, garden, band, sign and receipt',()=>{
  for(let seed=0;seed<64;seed++) for(let n=31;n<=35;n++) {
    const {g,s}=round(n,seed);
    for(const p of g.demo(s)) g.tap(p,s);
    assert.equal(g.step(1,s),'win');
    assert.ok(g.perfect(1,s));
    const word=[s.amplitude>0?'面':'鱼',s.turns?.length===2?'花':s.turns?.[0]===0?'蘑菇':'嫩芽','指挥',['猫','兔','熊'][s.home],'蝴蝶'][n-31];
    assert.ok(campaignWinLine(g,s,true).includes(word));
    assert.notEqual(campaignWinLine(g,s,true),campaignWinLine(g,s,false));
  }
});
