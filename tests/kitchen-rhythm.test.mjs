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

test('recutting an open seam costs precision without moving the next beat',()=>{
  for(let seed=0;seed<128;seed++) {
    const {g,s}=round(27,seed);
    const [a,b]=g.demo(s);
    const next=playTap(g,a,s,openingGuide(g,s,3)).guide;
    g.step(a+.067,s);
    const pause=s.pausedSweep;
    const repeat=playTap(g,a+.067,s,next);
    assert.equal(repeat.ignored,true);
    assert.ok(next.at>a);
    assert.equal(repeat.guide.at,next.at);
    assert.match(g.hint(a+.067,s),/另一条/);
    assert.equal(s.chopping,false);
    g.tap(b,s);
    assert.equal(s.pausedSweep,pause);
    assert.equal(g.step(1,s),'win');
    assert.equal(g.perfect(1,s),false);
  }
});

test('last return tick is playable, the very next tick ends the wait, even on sparse frames',()=>{
  for(let seed=0;seed<128;seed++) {
    const {g,s}=round(27,seed);
    // Take the farther seam first. Independently find the last legal frame
    // on the way back, including a press that lands right at the deadline.
    g.tap(g.demo(s)[1]-.065,s);
    g.step(.55,s);
    const x=s.seams[1-s.cuts[0]];
    let i=1122;
    while(i>660 && Math.abs(202+(s.fromRight?94:-94)*Math.cos((i/1200-s.pausedSweep+s.phase)*2*Math.PI)-x)>s.tolerance) i--;
    const hit=structuredClone(s);
    g.tap(i/1200,hit);
    assert.equal(g.step(1,hit),'win');
    assert.equal(g.step(i/1200,s),null);
    assert.equal(g.step(1,s),'lose');
    assert.equal(s.tick,i+1);
    assert.match(g.retryHint(s),/回程/);
  }
});

test('every kitchen alignment chime gives a usable cut or a whole patch, once per opening',()=>{
  for(const n of [27,28]) {
    assert.equal(weekTwoGames[n-21].readyCue,undefined);
    for(let seed=0;seed<128;seed++) {
      const {g,s,c}=round(n,seed);
      let heard=0;
      for(let i=0;i<240;i++) {
        const p=i/240;
        if(g.step(p,s)) break;
        const note=c.update(p,s);
        assert.equal(c.update(p,s),null);
        if(note!=='chime') continue;
        const copy=structuredClone(s);
        g.tap(p,copy);
        g.step(1,copy);
        assert.ok(g.completedSteps(copy)>g.completedSteps(s));
        if(!heard++) {
          g.tap(p,s);
          c.tap(p,s);
        }
      }
      assert.ok(heard>=2,n+' seed '+seed);
    }
  }
});

test('five kitchen punchlines follow the played layout and require precision',()=>{
  for(let seed=0;seed<64;seed++) for(let n=26;n<=30;n++) {
    const {g,s}=round(n,seed);
    for(const p of g.demo(s)) g.tap(p,s);
    assert.equal(g.step(1,s),'win');
    assert.ok(g.perfect(1,s));
    const key=['两三四'[Math.floor(s.thickness?.length/3)-2]+'只饺子',s.cuts?.[0]?'右边':'左边','五只小鸭',s.thick?'三杯':'两杯','小号'][n-26];
    assert.ok(campaignWinLine(g,s,true).includes(key));
    assert.notEqual(campaignWinLine(g,s,true),campaignWinLine(g,s,false));
  }
});
