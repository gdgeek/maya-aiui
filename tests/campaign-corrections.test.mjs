import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {chargeSpan} from '../pages/index/chapter-machines.js';
import {createRoundState,updateRound,tapRound,outcomeProgress,campaignResultTime} from '../pages/index/round-runtime.js';

function start(n,seed) {
  const {game,tier,duration,openingLesson}=weekOneStages[n-1];
  const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,openingLesson,difficulty:tier/2});
  return {game,s};
}

function capture(draw) {
  const marks=[];
  draw(new Proxy({},{get:(o,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args.map(x=>+x.toFixed(6)),o.strokeStyle,o.lineWidth,o.fillStyle]);
  }}));
  return marks;
}

function loss({game,s},taps) {
  let p=0,v;
  while(!v) {
    p=Math.min(1,p+.01,taps[0]??1);
    v=updateRound(game,p,s).verdict;
    if(!v && p===taps[0]) v=tapRound(game,taps.shift(),s);
    assert.ok(v || p<1);
  }
  assert.equal(v,'lose');
  const before=structuredClone(s);
  function picture(t,view) {
    return capture(c=>t==null?game.draw(c,p,s):game.outcome(c,t,s,false,p,view));
  }
  const live=picture(null), last=picture(1);
  assert.deepEqual(picture(0),live);
  assert.notDeepEqual(picture(0),picture(.4));
  assert.deepEqual(picture(2),last);
  assert.deepEqual(s,before);
  return {marks:last,hint:game.retryHint(s,p),picture};
}

test('coffee follows the first missed order even when the frame has moved on',()=>{
  const cases=new Set();
  for(let seed=0;seed<32;seed++) {
    const r=start(9,seed);
    if(r.s.plan.every((v,j)=>v===r.s.lamps[j])) continue;
    const i=r.s.plan[0]===r.s.lamps[0]?1:0;
    const {marks,hint}=loss(r,[]);
    const expected=(i?'第二':'第一')+'杯该倒'+(r.s.plan[i]?'满':'空');
    assert.ok(hint.includes(expected));
    const tip=r.s.plan[i]?53:63;
    assert.ok(marks.some(([op,x,y])=>op==='lineTo' && x===172 && y===tip));
    assert.ok(!marks.some(([op,x,y])=>op==='lineTo' && x===216 && y===58));
    cases.add(expected);
  }
  assert.equal(cases.size,4);
});

test('every moon miss teaches the playable white rim in place before retry opens',()=>{
  const phases=new Set();
  for(const seed of [0,2,3]) {
    const {s,game}=start(15,seed);
    phases.add(s.phase);
    const stop=.1+(s.target-.9*chargeSpan(s))/s.rate;
    tapRound(game,.1,s);
    const live=capture(c=>game.draw(c,stop,s));
    tapRound(game,stop,s);
    assert.ok(game.solved(stop,s) && !game.perfect(stop,s));
    for(const [taps,reason] of [[[],/早点接通/],[[.1,.12],/续充/],[[.1],/过头/],[[.99],/早点接通/],[[1-s.target/s.rate],/再点一下/]]) {
      const {marks,hint,picture}=loss(start(15,seed),taps);
      assert.match(hint,reason);
      assert.match(hint,/白圈/);
      assert.deepEqual(picture(0,{reducedMotion:true}),marks);
      assert.deepEqual(picture(outcomeProgress(game,false,400),{resultMarked:true}),marks);
      assert.notDeepEqual(picture(.4),marks);
      assert.deepEqual(marks,live);
    }
  }
  assert.equal(phases.size,3);
});

test('the correction settles before a long hint disappears without changing ranked clocks',()=>{
  for(const stage of weekOneStages.slice(0,19)) {
    const base=stage.chapter.games.find(g=>g.id===stage.game.id);
    const ranked=sprintGamePresentation(base,stage);
    assert.equal(outcomeProgress(stage.game,false,325,2800),.5);
    assert.equal(outcomeProgress(stage.game,false,650,2800),1);
    assert.equal(outcomeProgress(ranked,false,650,1250),650/1250);
  }
});

test('the second five endings hold their pose for 300 ms without extending the round or changing ranked timing',()=>{
  for(const stage of weekOneStages.slice(5,10)) {
    const {game}=stage;
    assert.equal(campaignResultTime(game,null),800);
    assert.equal(outcomeProgress(game,true,250),.5);
    assert.equal(outcomeProgress(game,true,500),1);
    assert.equal(outcomeProgress(game,true,799),1);
    const ranked=sprintGamePresentation(stage.chapter.games.find(g=>g.id===game.id),stage);
    assert.equal(outcomeProgress(ranked,true,180,360),.5);
    assert.equal(outcomeProgress(ranked,true,325),.5);
  }
});
