import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {playTap,updateRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[26],rice=stage.game;
const ranked=weekTwoGames.find(g=>g.id===rice.id);
const make=(g,seed)=>g.create(roundRandom(g.id,seed));

// Watch only the cutout on the fixed blade, including frames in which
// the first slice is falling or a previously cut seam passes underneath.
function star(p,s) {
  let seen=false;
  const pen=new Proxy({
    moveTo(x,y){if(x===172 && y===11 && this.strokeStyle==='#080808') seen=true;},
  },{get:(o,k)=>o[k]??(()=>{})});
  rice.draw(pen,p,s);
  return seen;
}

test('both rice stars allow a 200 ms reaction on 60 ms frames, including the return sweep',()=>{
  const duration=campaignDuration(stage);
  // Take both on the way out, defer the second, or wait for both to return.
  for(const openings of [[1,2],[1,3],[3,4]]) for(let seed=0;seed<128;seed++){
    const s=make(rice,seed);
    let previous=false,count=0;
    for(let ms=seed%60;ms<duration;ms+=60){
      const p=ms/duration;
      if(updateRound(rice,p,s).verdict) break;
      const visible=star(p,s);
      const appeared=visible && !previous;
      if(appeared) count++;
      if(appeared && openings.includes(count)){
        const at=(ms+200)/duration;
        updateRound(rice,at,s);
        playTap(rice,at,s,null);
        ms+=180; // The next sampled frame is 240 ms after the signal.
      }
      previous=visible;
    }
    const label='seed '+seed+' openings '+openings;
    assert.equal(updateRound(rice,1,s).verdict,'win',label);
    assert.equal(s.taps,2,label);
    assert.deepEqual(s.cutMarks.map(c=>c.centred),[true,true],label);
    assert.ok(rice.perfect(1,s),label);
  }
});

test('the rice star, hint, contact and review agree at both edges while ranked keeps its narrower centre',()=>{
  for(const game of [rice,ranked]) for(const side of [-1,1]) for(const fraction of [.5,.625,.75,.8125,1,1.0625]){
    const s=make(game,0);
    // Integer seams let the exact inclusive boundaries be drawn and
    // tapped without rounding the target to the nearest sweep tick.
    s.seams=[160,240];
    s.knifeX=160+side*fraction*s.tolerance;
    const legal=fraction<=1, precise=fraction<=(game===rice ? .75 : .5);
    if(game===rice){
      assert.equal(game.readyCue(0,s),legal);
      assert.equal(star(0,s),precise);
      assert.equal(game.hint(0,s)==='正中，切！',precise);
    }
    game.tap(0,s);
    game.step(.1,s);
    if(!legal){
      assert.equal(s.verdict,'lose');
      continue;
    }
    if(game===rice) assert.equal(s.cutMarks[0].centred,precise);
    s.knifeX=240;
    game.tap(.1,s);
    assert.equal(game.step(.2,s),'win');
    assert.equal(game.perfect(.2,s),precise);
    assert.equal(Boolean(game.precisionReview(.2,s)),!precise);
  }
});

test('the first cut rises from the actual contact between frames without moving the next cue',()=>{
  const s=make(rice,0), [a,b]=rice.demo(s);
  rice.tap(a,s);
  while(!s.cuts.length) rice.step((s.tick+1)/1200,s);
  const at=s.tick/1200;
  function tip(p,still=false) {
    rice.step(p,s);
    const before=structuredClone(s);
    let y;
    const c=new Proxy({moveTo(x,v){if(x===172 && this.strokeStyle==='#b8b8b8') y=v}},
      {get:(o,k)=>o[k]??(()=>{})});
    rice.draw(c,p,s,{reducedMotion:still});
    assert.deepEqual(s,before);
    return y;
  }
  assert.equal(tip(at),59);
  const p=at+50/s.duration, up=tip(p);
  assert.ok(up>29 && up<59);
  assert.equal(tip(p,true),29);
  assert.ok(tip(at+100/s.duration)<up);
  assert.equal(tip(at+160/s.duration),29);
  rice.step(b,s);
  assert.ok(star(b,s));
  rice.tap(b,s);
  assert.equal(rice.step(1,s),'win');
  assert.ok(rice.perfect(1,s));
});
