import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundFeedback} from '../pages/index/round-feedback.js';
import {createRoundState,guideLabel,openingGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

function setup(number,seed) {
  const stage=campaignStages[number-1], {game,tier,duration}=stage;
  const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
  const heard=[], f=createRoundFeedback(game,duration,n=>heard.push(n));
  const tap=p=>{
    const {verdict}=playTap(game,p,s);
    f.tap(p,s,verdict);
    return verdict;
  };
  const frame=p=>{
    const {verdict}=updateRound(game,p,s);
    f.update(p,s,verdict,false);
    return verdict;
  };
  return {stage,game,s,heard,f,tap,frame,notes:()=>heard.filter(n=>n.startsWith('step'))};
}

test('a deliberate matching switch starts a reversible 350 ms hold, an untouched disk still gets reading time',()=>{
  for(let seed=0;seed<128;seed++) {
    const {game,s,tap,frame}=setup(7,seed);
    const at=ms=>s.reveal+ms/s.duration;
    const guide=openingGuide(game,s,3);
    assert.equal(guideLabel(game,s,guide,0,null,true),'先认一个，等两张都亮');
    assert.equal(guideLabel(game,s,guide,s.reveal-.001,null),'先认一个，等两张都亮');
    assert.equal(guideLabel(game,s,guide,s.reveal,null),s.decision===s.truth
      ? (s.truth?'留勾，不用点':'留叉，不用点')
      : (s.truth?'相同，点一下换勾':'不同，点一下换叉'));
    tap(at(-1));
    assert.equal(s.diskChanges,undefined);
    if(s.decision===s.truth) {
      frame(at(1599));
      assert.equal(s.solvedAt,null);
      frame(at(1601));
      assert.equal(frame(at(1950)),null);
      assert.equal(frame(at(1952)),'win');
    } else {
      tap(at(80));
      assert.equal(s.solvedAt,at(80));
      assert.equal(frame(at(429)),null);
      tap(at(429));
      assert.equal(s.solvedAt,null);
      assert.equal(frame(at(440)),null);
      tap(at(460));
      assert.equal(frame(at(809)),null);
      assert.equal(frame(at(811)),'win');
      assert.equal(game.perfect(1,s),false);
    }
  }
});

test('workshop notes rise on useful steps and leave room for the actual reward',()=>{
  for(const n of [8,9,10]) for(let seed=0;seed<64;seed++) {
    const {game,s,tap,frame,heard,notes,f}=setup(n,seed);
    const plan=game.demo(s);
    let result;
    for(const p of plan) {
      assert.equal(frame(p),null);
      result=tap(p);
    }
    if(n===9) {
      if(!s.pours?.[1]) {
        assert.deepEqual(notes(),s.pours?['step1']:[]);
        assert.equal(frame(s.serveAt),null);
        assert.equal(heard.at(-1),'chime');
        assert.equal(frame(s.serveAt+1101/s.duration),null);
      }
      result=frame(s.solvedAt+351/s.duration);
    } else if(!result) result=frame(plan.at(-1)+351/s.duration);
    assert.equal(result,'win');
    assert.deepEqual(notes(),(n===9?!s.pours?.[0]:plan.length===1)?['step2']:['step1','step2']);
    f.finish(true,true,5);
    if(n===10) {
      f.resultFrame(109);
      assert.equal(heard.at(-1),'step2');
    }
    f.resultFrame(110);
    assert.deepEqual(heard.slice(-2),['step2','streak']);
    assert.equal(heard.filter(n=>n==='streak').length,1);
  }
});

test('no extra notes for cycling past a pipe, redoing a cup, or double collecting socks',()=>{
  const pipe=setup(8,0);
  for(let i=0;i<5;i++) pipe.tap(.1+i*.04);
  assert.deepEqual(pipe.notes(),['step2']);
  const restored=setup(9,0);
  restored.tap(.13); restored.tap(.2);
  assert.deepEqual(restored.notes(),[]);
  const coffee=setup(9,1);
  for(let i=0;i<3;i++) coffee.tap(.12+i*.04);
  for(let i=0;i<3;i++) coffee.tap(.56+i*.04);
  assert.deepEqual(coffee.notes(),['step1','step2']);
  const socks=setup(10,0);
  socks.tap(.01);
  socks.tap(.23);
  socks.tap(.28);
  socks.tap(.54);
  assert.deepEqual(socks.heard,['step1']);
  assert.equal(socks.frame(.55),'lose');
  const wrong=setup(10,1);
  wrong.tap(.24);
  assert.deepEqual(wrong.notes(),[]);
});

test('a timeout just after the last pipe turn leaves the rest of its note audible',()=>{
  for(const end of ['tap','frame']) {
    const run=setup(8,0);
    run.tap(1-40/run.s.duration);
    assert.equal(run[end](1),'win');
    run.f.finish(true,false,1);
    run.f.resultFrame(69);
    assert.deepEqual(run.heard,['step2']);
    run.f.resultFrame(71);
    assert.deepEqual(run.heard,['step2','win']);
  }
});

test('ranked copies cannot earn campaign step notes',()=>{
  for(const n of [7,8,9,10]) {
    const {stage,game}=setup(n,0);
    const source=stage.chapter.games.find(g=>g.id===game.id);
    const ranked=sprintGamePresentation(source,stage);
    assert.equal(ranked.solved,undefined);
    const state=createRoundState(ranked,roundRandom(game.id,0),stage);
    const heard=[],f=createRoundFeedback(ranked,stage.duration,n=>heard.push(n));
    for(const p of [.2,.5,.8]) f.tap(p,state,playTap(ranked,p,state).verdict);
    assert.ok(!heard.some(n=>n.startsWith('step')));
  }
});
