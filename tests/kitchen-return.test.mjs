import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,playTap,renewGuide,updateRound} from '../pages/index/round-runtime.js';

const rice=campaignStages[26], pan=campaignStages[27];
function fresh(stage,seed) {
  const g=stage.game;
  return g.create(roundRandom(g.id,seed),{duration:campaignDuration(stage,3)});
}
function waitForReturn(g,s,q) {
  for(let p=q.at+0.004;p<1;p+=0.004) {
    updateRound(g,p,s);
    const next=renewGuide(g,s,q,p);
    if(next!==q) return next;
  }
  return null;
}

for(const stage of [rice,pan]) {
  const g=stage.game;
  test(g.id+' lets the first opportunity pass, then completes both targets in the new order',()=>{
    const variants=new Set();
    for(let seed=0;seed<512;seed++) {
      const s=fresh(stage,seed), first=openingGuide(g,s,3);
      variants.add(g.replayVariant(s));
      const next=waitForReturn(g,s,first);
      assert.ok(next?.at>first.at,'seed '+seed);
      for(const ms of [-50,0,50]) {
        const copy=structuredClone(s);
        const final=playTap(g,next.at+ms/s.duration,copy,next).guide;
        assert.ok(final?.at>next.at);
        const restored=JSON.parse(JSON.stringify(copy));
        assert.deepEqual(playTap(g,final.at-ms/s.duration,restored,final).guide.at,null);
        assert.equal(updateRound(g,1,restored).verdict,'win');
        assert.equal(g.perfect(1,restored),true);
      }
      assert.equal(s.taps,0);
      assert.equal(openingGuide(g,fresh(stage,seed),2).repeat,undefined);
    }
    assert.equal(variants.size,stage===pan?3:2);
    const ranked=weekTwoGames.find(v=>v.id===g.id);
    assert.equal(ranked.retryPlan,undefined);
    assert.equal(ranked.replayVariant,undefined);
  });
}

test('the second rice seam is still cuttable on return, and an impossible final cut gets no marker',()=>{
  const g=rice.game;
  for(let seed=0;seed<128;seed++) {
    const s=fresh(rice,seed), first=openingGuide(g,s,3);
    const next=playTap(g,first.at,s,first).guide;
    const last=waitForReturn(g,s,next);
    assert.ok(last.at>next.at);
    const missed=structuredClone(s);
    updateRound(g,.98,missed);
    assert.equal(renewGuide(g,missed,last,.98),null);
    playTap(g,last.at,s,last);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.ok(g.perfect(1,s));
  }
});

test('a partial scrub projects the remaining soot before lift, then clears in three ordinary strokes',()=>{
  const g=pan.game;
  for(const [seed,p] of [[0,.27],[1,.16]]) {
    const s=fresh(pan,seed);
    const next=playTap(g,p,s,openingGuide(g,s,3)).guide;
    assert.ok(next.at>s.downUntil);
    assert.ok(s.stains.every(v=>!v.clean),'planning must not clean ahead of contact');
    updateRound(g,s.downUntil,s);
    assert.ok(s.stains.some(v=>v.clean));
    assert.equal(g.completedSteps(s),0);
    const last=playTap(g,next.at,s,next).guide;
    assert.ok(last.at>s.downUntil);
    playTap(g,last.at,s,last);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.equal(g.perfect(1,s),false);
    assert.equal(g.completedSteps(s),2);
  }
});

test('the knife or brush star predicts a centred cut or an entire clean patch',()=>{
  for(const stage of [rice,pan]) for(let seed=0;seed<24;seed++) {
    const g=stage.game;
    for(let i=0;i<60;i++) {
      const s=fresh(stage,seed),p=i/60;
      updateRound(g,p,s);
      const stars=[];
      const c=new Proxy({moveTo(x,y){
        if(stage===rice && x===172 && y===11 && this.strokeStyle==='#080808') stars.push(x);
      },fillRect(x,y,w,h){
        if(stage===pan && y===32 && w===13 && h===1) stars.push(x+6);
      }},
        {get:(o,k)=>o[k]??(()=>{})});
      const before=structuredClone(s);
      g.draw(c,p,s);
      assert.deepEqual(s,before);
      g.tap(p,s);
      updateRound(g,1,s);
      const expected=[];
      if(stage===rice && s.cutMarks[0]?.centred) expected.push(172);
      if(stage===pan) for(const left of [true,false]) {
        if(s.stains.filter(v=>(v.x<196)===left).every(v=>v.clean)) expected.push(172);
      }
      assert.deepEqual(stars,expected);
    }
  }
});
