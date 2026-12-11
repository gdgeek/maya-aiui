import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,drawRound,openingGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

const stage=weekOneStages[3], {game,tier,duration}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});

function frame(s,p,reducedMotion=false) {
  const marks=[];
  const ctx=new Proxy({},{get:(o,k)=>o[k]??((...args)=>marks.push([k,...args,o.fillStyle,o.strokeStyle]))});
  drawRound(ctx,game,p,s,{duration,reducedMotion,focusPlay:true,quietTimer:true,centerTimer:true});
  return marks;
}

test('a first blind tap teaches waiting without choosing either answer or consuming the retry guide',()=>{
  const outcomes=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=make(seed), guide=openingGuide(game,s,3);
    outcomes.add(s.truth);
    const early=playTap(game,seed%2?s.reveal-1e-6:0,s,guide);
    assert.equal(early.verdict,null);
    assert.equal(early.ignored,true);
    assert.equal(early.guide.at,guide.at);
    const again=playTap(game,s.reveal-1e-7,structuredClone(s),early.guide);
    assert.equal(again.verdict,'lose');
    assert.equal(again.ignored,false);
    assert.match(game.retryHint(s,s.reveal-1e-7),/还没翻牌/);
    assert.equal(updateRound(game,1,structuredClone(s)).verdict,s.truth?'lose':'win');
    const decision=playTap(game,s.reveal,s,early.guide);
    assert.equal(decision.ignored,false);
    assert.equal(decision.verdict,s.truth?'win':'lose');
  }
  assert.equal(outcomes.size,2);
  assert.equal(game.perfect,undefined);
});

test('the wait sign sits between the cards, gives nothing away and vanishes exactly at the flip',()=>{
  const same=make(0),other=make(1);
  assert.notEqual(same.truth,other.truth);
  for(const still of [false,true]) {
    const at=.09, s=structuredClone(same), b=structuredClone(other);
    for(const v of [s,b]) playTap(game,at,v);
    assert.deepEqual(frame(s,at-.001,still),frame(same,at-.001,still));
    for(const p of [at,s.reveal-.0001]) {
      const marks=frame(s,p,still);
      assert.deepEqual(marks,frame(b,p,still));
      assert.deepEqual(marks.filter(([k,x,y,w,h])=>k==='fillRect'&&y===42&&w===4&&h===12)
        .map(([,x])=>x),[166,174]);
    }
    assert.deepEqual(frame(s,s.reveal,still),frame(same,s.reveal,still));
    assert.deepEqual(frame(b,b.reveal,still),frame(other,b.reveal,still));
  }
});

test('the ranked stamp comparison still rejects the first blind tap on either answer',()=>{
  const original=stage.chapter.games.find(g=>g.id===game.id);
  for(const g of [original,sprintGamePresentation(original,stage)]) for(const seed of [0,1]) {
    const s=make(seed,g), result=playTap(g,s.reveal-.001,s);
    assert.equal(result.verdict,'lose');
    assert.equal(result.ignored,false);
    assert.equal(s.gateWaitAt,undefined);
  }
});
