import test from 'node:test';
import assert from 'node:assert/strict';
import { weekTwoGames, weekTwoStages } from '../pages/index/night-market.js';
import { marketTierGame } from '../pages/index/campaign-tier-market.js';
import { campaignStages } from '../pages/index/campaign-route.js';
import { campaignDuration } from '../pages/index/catalog.js';
import { campaignWinLine } from '../pages/index/campaign-handoff.js';
import { createArcadeCues } from '../pages/index/arcade-cues.js';
import { campaignStories } from '../pages/index/campaign-scenes.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, playTap, updateRound } from '../pages/index/round-runtime.js';
import { readFile } from 'node:fs/promises';

const canvas=new Proxy({},{get:(target,key)=>target[key]??(()=>{})});

function market(n,tier,seed) {
  const stage=campaignStages[40*tier+n-1],g=stage.game,ms=campaignDuration(stage);
  const s=createRoundState(g,roundRandom(g.id,seed),{duration:ms});
  return {g,ms,s};
}

function finish(g,s,taps,step=33/s.duration,observer) {
  let next=0;
  for(let p=0;;p=Math.min(1,p+step,taps[next]??1)) {
    const outcome=updateRound(g,p,s).verdict;
    observer?.update(p,s,outcome);
    if(outcome || p===1) return outcome;
    if(p===taps[next]) {
      const result=playTap(g,p,s).verdict;
      observer?.tap(p,s,result);
      next++;
      if(result) return result;
    }
  }
}

test('night market has 19 original and 38 harder playable forms with seeded precise routes',()=>{
  for(let n=21;n<=39;n++) {
    const stage=weekTwoStages[n-21];
    assert.equal(marketTierGame(stage.game,0),stage.game);
    assert.equal(weekTwoGames[n-21].campaignTier,undefined);
    for(const tier of [0,1,2]) for(let seed=0;seed<128;seed++) {
      const {g,s}=market(n,tier,seed), label=[n,tier,seed].join('/');
      assert.equal(g.id,stage.game.id);
      assert.equal(g.campaignTier,tier||undefined);
      const taps=g.demo(s);
      assert.ok(taps.length && taps.every((p,i)=>p>=0 && p<1 &&
        (i===0 || p>taps[i-1])),label+' demonstration order');
      if(seed===0) g.draw(canvas,0,s,{cue:0,reducedMotion:true});
      assert.equal(finish(g,s,taps,33/s.duration,createArcadeCues(g)),'win',label);
      assert.equal(g.perfect(1,s),true,label+' precision');
      const idle=market(n,tier,seed).s;
      assert.equal(finish(g,idle,[]),'lose',label+' idle');
      if(seed===0) {
        g.outcome(canvas,1,s,true,1,{reducedMotion:true,resultMarked:true});
        g.outcome(canvas,1,idle,false,1,{reducedMotion:true,resultMarked:true});
        assert.ok(campaignWinLine(g,g.carryState?.(s) ?? s,true),label+' caption');
      }
    }
  }
});

test('new act-ending illustrations are deployed PNGs at the native card aspect ratio',async()=>{
  for(const story of campaignStories.slice(1)) {
    const image=story.at(-1).image;
    assert.match(image,/^\/assets\/story\/act-\d+-[a-z]+\.png$/);
    const bytes=await readFile(new URL('../'+image.slice(1),import.meta.url));
    assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16),216);
    assert.equal(bytes.readUInt32BE(20),144);
  }
});

function blindClears(n,tier) {
  let wins=0;
  for(let seed=0;seed<128;seed++) {
    const start=roundRandom('blind-market',seed)();
    for(const interval of [200,400,600,850]) {
      const {g,s,ms}=market(n,tier,seed);
      const taps=[];
      for(let at=start*interval;at<ms;at+=interval) taps.push(at/ms);
      if(finish(g,s,taps)==='win') wins++;
    }
  }
  return wins;
}

test('fixed-tempo tapping stops being a reliable route on the six formerly easy stalls',()=>{
  for(const n of [22,25,28,29,34,38]) {
    const easy=blindClears(n,0), middle=blindClears(n,1), hard=blindClears(n,2);
    assert.ok(easy>=470,`${n}: ${easy}`);
    assert.ok(middle<easy*.80,`${n}: ${easy} -> ${middle}`);
    assert.ok(hard<=middle && hard<easy*.5,`${n}: ${middle} -> ${hard}`);
  }
});

test('two-object challenges settle the first at the same gaze point and consume its trailing contact',()=>{
  for(const n of [23,24,25,26,34,36,37,39]) {
    const {g,s}=market(n,2,1),taps=g.demo(s);
    s.guestCup=1;
    s.crownStars=2;
    let next=0;
    for(let p=0;s.marketDone==null;p=Math.min(1,p+.004,taps[next]??1)) {
      assert.ok(p<1);
      assert.equal(updateRound(g,p,s).verdict,null,[n,p,s.marketPart].join('/'));
      if(taps[next]===p) {
        assert.equal(playTap(g,p,s).verdict,null);
        next++;
      }
    }
    const before=JSON.stringify(s);
    g.draw(canvas,s.marketDone-.005,s,{reducedMotion:false});
    assert.equal(JSON.stringify(s),before);
    assert.equal(g.tierFrame(s.marketDone-.005,s).index,0);
    assert.equal(g.handsOff(s.marketDone-.005,s),true);
    const ignored=playTap(g,s.marketDone,s);
    assert.ok(ignored.ignored);
    assert.equal(s.marketPart,1);
    assert.equal(g.tierFrame(s.marketDone ?? s.marketStart,s).index,1);
    for(const p of taps.slice(next)) assert.equal(playTap(g,p,s).verdict,null);
    assert.equal(updateRound(g,1,s).verdict,'win');
    g.outcome(canvas,1,s,true,1,{reducedMotion:true});
    assert.equal(g.carryState(s).crownStars,2);
  }
});
