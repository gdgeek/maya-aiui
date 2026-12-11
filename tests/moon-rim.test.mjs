import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';
import {chargeSpan} from '../pages/index/chapter-machines.js';

const stage=campaignStages[14], {game,duration,tier}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,difficulty:tier/2,roundSeed:seed});
function signal(s,p,g=game) {
  let ring=false,star=false;
  const ctx=new Proxy({}, {get(o,key){
    if(key in o)return o[key];
    if(key==='arc')return (x,y,r)=>{if(x===172&&y===42&&r===29&&o.lineWidth===6&&o.strokeStyle==='#ffffff')ring=true};
    if(key==='moveTo')return (x,y)=>{if(x===172&&y===21)star=true};
    return ()=>{};
  }});
  g.draw(ctx,p,s,{reducedMotion:true});
  return {ring,star};
}

test('the moon rim and black star agree with actual stop taps on both sides of every boundary',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed), [start,centre]=game.demo(s);
    tapRound(game,start,s);
    for(const sign of [-1,1]) for(const distance of [.2999,.3001,.9999,1.0001]) {
      const p=centre+sign*distance*chargeSpan(s)/s.rate;
      const before=structuredClone(s), shown=signal(s,p);
      assert.deepEqual(s,before);
      tapRound(game,p,before);
      assert.equal(shown.ring,game.solved(p,before));
      assert.equal(shown.star,game.perfect(p,before));
      assert.deepEqual(shown,{ring:distance<1,star:distance<.3});
    }
  }
});

test('watch only the moon every 85 ms, then take 170 ms to stop, including after an early unplug',()=>{
  const phases=new Set();
  for(let seed=0;seed<96;seed++) for(const mode of ['ring','star','resume']) {
    const s=make(seed);
    phases.add(s.phase);
    tapRound(game,.07,s);
    let ms=.07*duration;
    if(mode==='resume') {
      tapRound(game,.094,s);
      assert.match(game.hint(.1,s),/续充/);
      assert.equal(signal(s,.1).ring,false);
      tapRound(game,.16,s);
      ms=.16*duration;
    }
    let won=false;
    for(;ms<duration;ms+=85) {
      const p=ms/duration;
      assert.equal(updateRound(game,p,s).verdict,null);
      if(!signal(s,p)[mode==='ring'?'ring':'star'])continue;
      const stop=(ms+170)/duration;
      tapRound(game,stop,s);
      assert.equal(game.perfect(stop,s),mode!=='ring');
      assert.equal(updateRound(game,stop+.07,s).verdict,'win');
      won=true;
      break;
    }
    assert.ok(won);
  }
  assert.equal(phases.size,3);
});

test('ranked battery keeps its gauge and never offers the campaign stop signals',()=>{
  const g=sprintGamePresentation(stage.chapter.games.find(v=>v.id===game.id),stage);
  const s=make(4,g),[a,b]=g.demo(s);
  tapRound(g,a,s);
  assert.deepEqual(signal(s,b,g),{ring:false,star:false});
  assert.match(g.retryHint(s,b),/白框/);
});

test('a valid stop replaces the tap signal with a smile for the whole confirmation',()=>{
  const phases=new Set();
  for(let seed=0;seed<32;seed++) for(const offset of [-.99,0,.99]) {
    const s=make(seed),[start,center]=game.demo(s);
    phases.add(s.phase);
    const at=center+offset*chargeSpan(s)/s.rate;
    tapRound(game,start,s);
    assert.deepEqual(signal(s,at),{ring:true,star:offset===0});
    tapRound(game,at,s);
    for(const ms of [0,160,349]) {
      const p=at+ms/duration;
      assert.equal(updateRound(game,p,s).verdict,null);
      assert.deepEqual(signal(s,p),{ring:false,star:false});
      const mouth=[];
      const c=new Proxy({fillRect(x,y,w,h){
        if(w===1.2 && h===3 && y>=46) mouth.push(y);
      }},{get:(o,k)=>o[k]??(()=>{})});
      game.draw(c,p,s,{focusPlay:true});
      assert.equal(mouth.length,13);
      assert.ok(mouth[0]<mouth[6] && mouth[12]<mouth[6]);
    }
    assert.equal(updateRound(game,at+350/duration,s).verdict,'win');
    assert.equal(game.perfect(at,s),offset===0);
  }
  assert.equal(phases.size,3);
});

test('reconnecting during confirmation restores the live ring and star until stopped again',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=make(seed),[start,at]=game.demo(s);
    tapRound(game,start,s);
    tapRound(game,at,s);
    const resume=at+320/duration, stop=resume+90/duration;
    assert.equal(tapRound(game,resume,s),null);
    assert.equal(s.solvedAt,null);
    assert.deepEqual(signal(s,resume),{ring:true,star:true});
    assert.equal(updateRound(game,stop,s).verdict,null);
    tapRound(game,stop,s);
    assert.deepEqual(signal(s,stop),{ring:false,star:false});
    assert.equal(updateRound(game,stop+350/duration,s).verdict,'win');
    assert.ok(game.perfect(stop,s));
  }
});

test('even an edge stop reads as the requested phase once the face returns',()=>{
  const bands=[[.14,.30],[.40,.60],[.88,1]];
  for(let seed=0;seed<48;seed++) for(const side of [-1,1]) {
    const s=make(seed),[start,centre]=game.demo(s);
    tapRound(game,start,s);
    const p=centre+side*.999*chargeSpan(s)/s.rate;
    tapRound(game,p,s);
    assert.ok(game.solved(p,s));
    let fraction;
    const ctx=new Proxy({fillRect(x,y,w){if(x===150 && y===42) fraction=w/44}},
      {get:(o,key)=>o[key]??(()=>{})});
    game.draw(ctx,p,s);
    const [low,high]=bands[s.phase];
    assert.ok(low<=fraction && fraction<=high);
  }
});

function expression(s,p) {
  const heights=[], lids=[], strokes=[], mouth=[];
  const c=new Proxy({
    fillRect(x,y,w,h){
      if(w!==1)return;
      if(x===162 && y+h===41 && h>=6) heights.push(h);
      if(x>=160 && x<=168 && y>=36 && y<=40 && h===3) lids.push(y);
      if(y>=43 && y<57) mouth.push(y);
    },
    moveTo(x,y){strokes.push(x)},
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(c,p,s,{reducedMotion:true});
  assert.ok(strokes.every(x=>Math.abs(x-172)<=32),'no arrows beyond the rim');
  return {height:heights[0],squint:new Set(lids).size>1,mouth};
}

test('the face takes a breath before the star and squints after it, with both ordinary stops still usable',()=>{
  for(let seed=0;seed<64;seed++){
    const s=make(seed),[a,b]=game.demo(s),r=chargeSpan(s)/s.rate;
    tapRound(game,a,s);
    const saved=structuredClone(s);
    assert.equal(expression(s,b-1.01*r).height,6);
    const early=expression(s,b-.99*r),near=expression(s,b-.31*r);
    assert.ok(early.height>6 && near.height>early.height);
    assert.ok(Math.min(...near.mouth)<Math.min(...early.mouth));
    assert.equal(expression(s,b+.31*r).squint,true);
    for(const at of [b-.99*r,b+.99*r]){
      const stop=structuredClone(s);
      tapRound(game,at,stop);
      assert.ok(game.solved(at,stop));
      assert.equal(game.perfect(at,stop),false);
      assert.equal(expression(stop,at).squint,false);
    }
    assert.deepEqual(s,saved);
  }
});

test('watching just the widening eyes predicts a precise stop even before the star appears',()=>{
  for(let seed=0;seed<512;seed++){
    const s=make(seed);
    tapRound(game,.08,s);
    let ms=.08*duration;
    while(ms<duration && !(expression(s,ms/duration).height>=9)) ms+=95;
    const at=(ms+285)/duration;
    assert.ok(at<1);
    tapRound(game,at,s);
    assert.ok(game.perfect(at,s),String(seed));
  }
});
