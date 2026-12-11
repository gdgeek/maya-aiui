import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {openingGuide,playTap} from '../pages/index/round-runtime.js';
import {campaignHandoff,campaignWinLine} from '../pages/index/campaign-handoff.js';

function round(n,seed) {
  const g=campaignStages[n-1].game;
  return {g,s:g.create(roundRandom(g.id,seed)),c:createArcadeCues(g)};
}

test('a paw blocks one false start, keeps both jumps and never awards precision',()=>{
  let peeks=0;
  for(let seed=0;seed<256;seed++) {
    const {g,s}=round(37,seed);
    if(s.peek==null) continue;
    peeks++;
    const p=s.peek+.08,q=openingGuide(g,s,3);
    const blocked=playTap(g,p,s,q);
    assert.ok(blocked.ignored);
    assert.equal(blocked.guide.at,q.at);
    assert.equal(s.closed,null);
    const repeat=structuredClone(s);
    g.tap(p+.01,repeat);
    assert.equal(g.step(1,repeat),'lose');
    let windows=0,was=false;
    for(let i=0;i<1200;i++) {
      const t=i/1200,ready=g.readyCue(t,s);
      if(ready&&!was) {
        const copy=JSON.parse(JSON.stringify(s));
        g.tap(t,copy);
        assert.equal(g.step(1,copy),'win');
        assert.equal(g.perfect(1,copy),false);
        assert.match(g.precisionReview(1,copy),/探头/);
        windows++;
      }
      was=ready;
    }
    assert.equal(windows,2);
  }
  assert.ok(peeks>100);
});

test('last ordinary wind stays playable on both sides, including in-flight gusts and sparse updates',()=>{
  const sides=new Set();
  for(let seed=0;seed<256;seed++) {
    const {g,s}=round(38,seed);
    const first=g.demo(s)[0];
    g.tap(first,s);
    g.step(first+.101,s);
    const side=Number(s.lit[1]);
    sides.add(side);
    // Search backwards with the ordinary physical threshold, independently
    // of the analytic cutoff and the stricter guide/precision threshold.
    let i=1080;
    while((side?1:-1)*Math.sin(2*Math.PI*i/1200/s.period+s.phase)<.55) i--;
    const sparse=structuredClone(s),fine=structuredClone(s);
    assert.equal(g.step(i/1200,s),null);
    assert.match(g.hint(i/1200,s),/最后一趟/);
    g.tap(i/1200,s);
    assert.equal(g.step(i/1200+.099,s),null);
    assert.equal(g.step(1,s),'win');
    assert.equal(g.tap((i+1)/1200,fine),'lose');
    assert.equal(g.step(1,sparse),'lose');
    assert.deepEqual(fine,sparse);
    assert.equal(sparse.missedSide,side);
    assert.match(g.retryHint(sparse),side?/右/:/左/);
  }
  assert.equal(sides.size,2);
});

test('closing chimes correspond to real opportunities, including both passes and unlit candles staying silent',()=>{
  for(const n of [36,37,38,39]) for(let seed=0;seed<64;seed++) {
    const {g,s,c}=round(n,seed);
    assert.equal(weekTwoGames.find(v=>v.id===g.id).readyCue,undefined);
    if(n===38) {
      const p=g.demo(s)[0];
      g.tap(p,s);
      c.tap(p,s);
    }
    let heard=0;
    for(let i=0;i<240;i++) {
      const p=i/240;
      if(n===38 && p<s.gust?.at) continue;
      if(g.step(p,s)) break;
      const sound=c.update(p,s);
      assert.equal(c.update(p,s),null);
      if(sound!=='chime') continue;
      heard++;
      const copy=structuredClone(s);
      g.tap(p,copy);
      assert.equal(g.step(1,copy),'win',n+' seed '+seed+' at '+p);
    }
    if(n===38) assert.ok(heard>=1);
    else assert.equal(heard,n===39?3:2);
  }
});

test('final captions follow this run and flight controls appear even after a short streak',()=>{
  for(let seed=0;seed<32;seed++) for(let n=36;n<=39;n++) {
    const {g,s}=round(n,seed);
    for(const p of g.demo(s)) g.tap(p,s);
    assert.equal(g.step(1,s),'win');
    assert.ok(g.perfect(1,s));
    const word=n===36?['鱼','饮料','汉堡'][g.replayVariant(s)]:n===37?'纸箱车':n===38?(s.snuffedAt[0]>s.snuffedAt[1]?'猫':'兔'):'两架';
    assert.ok(campaignWinLine(g,s,true).includes(word));
    assert.notEqual(campaignWinLine(g,s,true),campaignWinLine(g,s,false));
  }
  const flight=campaignStages[39].game;
  assert.match(campaignHandoff(flight,1).text,/双箭头.*双竖线/);
  assert.equal(campaignHandoff(flight,1,0,'再练'),null);
});
