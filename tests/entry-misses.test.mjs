import test from 'node:test';
import assert from 'node:assert/strict';
import {weekOneStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

function round(n,seed,ranked=false) {
  const stage=weekOneStages[n-1],{tier,duration}=stage;
  const g=ranked?sprintGamePresentation(stage.chapter.games.find(g=>g.id===stage.game.id),stage):stage.game;
  return [g,createRoundState(g,roundRandom(g.id,seed),{tier,duration,difficulty:tier/2,roundSeed:seed})];
}

function trace(paint) {
  const marks=[];
  const ctx=new Proxy({},{get:(_,name)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([name,...args]);
  }});
  paint(ctx);
  return marks;
}
const has=(marks,...prefix)=>marks.some(m=>prefix.every((v,i)=>m[i]===v));
const live=(g,s,at)=>trace(c=>g.draw(c,at,s));
const pose=(g,s,at,t,hit=false)=>trace(c=>g.outcome(c,t,s,hit,at));

function loss(g,s,at,timeout=false) {
  const verdict=timeout?updateRound(g,at,s).verdict:tapRound(g,at,s);
  assert.equal(verdict,'lose');
  const before=structuredClone(s),first=pose(g,s,at,0),mid=pose(g,s,at,.45),last=pose(g,s,at,1);
  // A matching pair holds its equals sign until the action replaces it.
  if(s.gateLesson && s.truth && at>=s.reveal) assert.deepEqual(first,mid);
  else assert.notDeepEqual(first,mid);
  assert.notDeepEqual(mid,last);
  assert.deepEqual(pose(g,s,at,1.5),last);
  assert.deepEqual(pose(g,s,at,.45),mid);
  assert.deepEqual(s,before);
  return {first,mid,last,hint:g.retryHint(s,at)};
}

test('the kettle preserves the spout, distinguishing a rush from an escape',()=>{
  for(let seed=0;seed<24;seed++) {
    const [g,s]=round(3,seed);
    const [first,second]=s.pulses;
    for(const [at,expected] of [[.05,/太早/],[first+.04,/第一颗/],[second-.025,/壶盖/],[second+.21,/飘走/]]) {
      const attempt=structuredClone(s);
      if (at<second) assert.equal(tapRound(g,0,attempt),null);
      const {first:contact,last,hint}=loss(g,attempt,at,at>second);
      assert.match(hint,expected);
      const actual=live(g,attempt,at);
      assert.deepEqual(contact.slice(0,actual.length),actual);
      assert.ok(has(last,'moveTo',164,50));
      assert.equal(has(contact,'arc',172,26,19),at===first+.04);
      assert.ok(has(last,'arc',172,26,20));
      assert.ok(!has(last,'moveTo',202,16));
    }
  }
});

test('pressing twice before the flip leaves both cards hidden even in the final correction',()=>{
  const early=seed=>{
    const [g,s]=round(4,seed);
    assert.equal(tapRound(g,0,s),null);
    return loss(g,s,s.reveal-.001);
  };
  const same=early(0),different=early(1);
  assert.deepEqual(same,different);
  assert.match(same.hint,/还没翻牌/);
  for(const x of [141,203]) assert.ok(has(same.last,'arc',x,48,2));
  for(const x of [166,174]) assert.ok(has(same.last,'fillRect',x,42,4,12));
});

test('the comparison gives way to the same action sign as assisted play',()=>{
  const seen=new Set();
  for(let seed=0;seed<32;seed++) {
    const [g,s]=round(4,seed);
    seen.add(s.truth);
    const {first,last,hint}=loss(g,s,s.truth?1:s.reveal+.1,s.truth);
    assert.match(hint,s.truth?/放行/:/等到结束/);
    assert.equal(has(first,'moveTo',178,36),!s.truth);
    assert.ok(!has(last,'moveTo',164,41));
    assert.equal(has(last,'lineTo',172,54),s.truth);
    assert.equal(has(last,'fillRect',166,42,4,12),!s.truth);
    const at=s.truth?1:s.reveal+.1;
    const still=trace(c=>g.outcome(c,0,s,false,at,{reducedMotion:true}));
    assert.deepEqual(still,last);
    assert.deepEqual(pose(g,s,at,449/650),last);
    const coached=trace(c=>g.draw(c,s.reveal+.2,s,{retryHelp:true,duration:s.duration}));
    const sign=last.slice(live(g,s,at).length);
    assert.deepEqual(coached.slice(-sign.length),sign);
  }
  assert.equal(seen.size,2);
});

test('the car holds the actual wink before showing both playable eyes in place',()=>{
  const [g,s]=round(5,0);
  for(const [at,expected] of [[.02,/都没亮/],[.16,/右灯/],[.41,/左灯/],[1,/灭了/]]) {
    const {first,last,hint}=loss(g,structuredClone(s),at,at===1);
    const actual=live(g,s,at);
    assert.deepEqual(first,actual);
    assert.match(hint,expected);
    assert.deepEqual(last,live(g,s,s.center));
    assert.deepEqual(pose(g,s,at,449/650),last);
    assert.deepEqual(trace(c=>g.outcome(c,0,s,false,at,{reducedMotion:true})),last);
    assert.equal(tapRound(g,s.center,structuredClone(s)),'win');
  }
});

test('campaign reactions do not enter ranked illustrations or alter ranked decisions',()=>{
  for(const n of [3,4,5]) {
    const stage=weekOneStages[n-1], raw=stage.chapter.games.find(g=>g.id===stage.game.id);
    const [g,s]=round(n,2,true);
    assert.equal(g.tap,raw.tap);
    assert.equal(g.timeout,raw.timeout);
    assert.equal(s.gateLesson,undefined);
    assert.equal(s.breath,undefined);
    assert.equal(s.winkRight,undefined);
    const last=pose(g,s,.1,1);
    assert.ok(!has(last,'moveTo',287,62));
    assert.ok(!has(last,'moveTo',161,33));
    assert.ok(!has(last,'arc',160,19,5));
  }
});

test('successful corrections settle on the bubble whiskers, revealed passenger and dangling ghost',()=>{
  for(const [n,seed,mark] of [[3,2,['arc',126,60,6]],[4,0,['arc',172,31,12]],[4,1,['arc',181,44,14]],[5,0,['arc',172,20,6]]]) {
    const [g,s]=round(n,seed);
    const [at]=g.demo(s);
    const verdict=at==null?updateRound(g,1,s).verdict:tapRound(g,at,s);
    assert.equal(verdict,'win');
    const before=structuredClone(s),last=pose(g,s,at??1,1,true);
    assert.ok(has(last,...mark));
    assert.deepEqual(last,pose(g,s,at??1,2,true));
    assert.deepEqual(s,before);
  }
});
