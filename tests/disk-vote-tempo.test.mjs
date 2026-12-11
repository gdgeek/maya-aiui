import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';
import { roundRandom } from '../pages/index/round-order.js';

const stage = weekOneStages.find(({game}) => game.id === 'strange-12');
const { game, duration, tier } = stage;
const original = stage.chapter.games.find(entry => entry.id === game.id);
const ranked = sprintGamePresentation(original,stage);
const make = (seed, rules=game) => createRoundState(rules,roundRandom(game.id,seed),
  {duration,tier,roundSeed:seed});

test('disk demos confirm from a deliberate switch or after an untouched reading window', () => {
  const seen = new Set();
  for (let seed=0; seed<128; seed++) {
    const s=make(seed), actions=game.demo(s);
    seen.add(actions.length);
    const initial=s.decision;
    tapRound(game,s.reveal/2,s);
    assert.equal(s.decision,initial,'a tap before reveal cannot choose');
    for (const at of actions) tapRound(game,at,s);
    if (actions.length) {
      const [tap]=actions;
      assert.equal(s.solvedAt,tap);
      assert.equal(updateRound(game,tap+349/duration,s).verdict,null);
      assert.equal(updateRound(game,tap+351/duration,s).verdict,'win');
      continue;
    }
    const after = ms => s.reveal+ms/duration;
    assert.equal(updateRound(game,after(1599),s).verdict,null);
    assert.equal(s.solvedAt,null,'no answer hint during inspection');
    assert.equal(updateRound(game,after(1601),s).verdict,null);
    assert.equal(s.solvedAt,after(1601));
    assert.equal(updateRound(game,after(1950),s).verdict,null);
    assert.equal(updateRound(game,after(1952),s).verdict,'win');
  }
  assert.deepEqual(seen,new Set([0,1]));
});

test('changing a disk choice cancels confirmation, allows repair, and preserves last-second decisions', () => {
  const s=make(0);
  if (s.truth!==s.decision) tapRound(game,0.4,s);
  updateRound(game,0.56,s);
  assert.equal(s.solvedAt,0.56);
  tapRound(game,0.60,s);
  assert.equal(s.solvedAt,null);
  assert.equal(updateRound(game,0.86,s).verdict,null,'wrong selections stay editable');
  assert.equal(updateRound(game,1,structuredClone(s)).verdict,'lose');
  const late=structuredClone(s);
  tapRound(game,0.995,late);
  assert.equal(updateRound(game,1,late).verdict,'win');
  tapRound(game,0.87,s);
  updateRound(game,0.871,s);
  assert.equal(updateRound(game,0.90,s).verdict,null);
  assert.equal(updateRound(game,0.94,s).verdict,'win');
});

test('the same illustrated disk in sprint remains editable right through the deadline', () => {
  const s=make(0,ranked);
  if (s.truth!==s.decision) tapRound(ranked,0.4,s);
  for (const at of [0.5,0.6,0.7,0.99]) assert.equal(updateRound(ranked,at,s).verdict,null);
  assert.equal(s.solvedAt,undefined);
  assert.equal(updateRound(ranked,1,structuredClone(s)).verdict,'win');
  tapRound(ranked,0.995,s);
  assert.equal(updateRound(ranked,1,s).verdict,'lose');
});

// Decode the two actual outlines and the single switch between them.
// Never inspect truth, decision or the demo plan to choose an action.
function read(s,p) {
  const ops=[];
  const ctx=new Proxy({},{get:(_,key)=>(...args)=>ops.push([key,...args])});
  game.draw(ctx,p,s,{reducedMotion:true});
  const has=(...head)=>ops.some(row=>head.every((v,i)=>row[i]===v));
  const label=x=>has('arc',x,45,10)?'circle':has('strokeRect',x-9,36,18,18)?'square':
    has('moveTo',x,33)?'triangle':has('moveTo',x,32)?'diamond':null;
  const choice=has('moveTo',162,45)?true:has('moveTo',164,37)?false:null;
  return {left:label(129),right:label(215),choice};
}

test('a silent reader can compare the labels and switch once, or correct an extra flip',()=>{
  const patterns=new Set();
  for(let seed=0;seed<128;seed++) for(const extra of [false,true]) {
    const s=make(seed);
    let pending=null,misread=extra,verdict=null;
    for(let ms=0;ms<=duration && !verdict;ms+=90) {
      if(pending!=null && pending<=ms) {
        assert.equal(tapRound(game,pending/duration,s),null);
        pending=null;
      }
      verdict=updateRound(game,ms/duration,s).verdict;
      if(verdict)break;
      const {left,right,choice}=read(s,ms/duration);
      if(choice==null) {
        assert.ok(!left || !right);
        continue;
      }
      assert.ok(left && right);
      patterns.add(left+'/'+right);
      if(pending==null && (misread || choice!==(left===right))) {
        pending=ms+160;
        misread=false;
      }
    }
    assert.equal(verdict,'win');
    // An extra first flip can coincide with a necessary correction.
    assert.equal(game.perfect(1,s),(s.diskChanges||0)<=1);
    if(!extra)assert.ok(game.perfect(1,s));
  }
  assert.equal(patterns.size,16);
});

test('a wrong disk stays visible before its switch folds and reopens on the correction',()=>{
  for(const seed of [0,1,2,3,4,5,6,7]){
    const s=make(seed);
    if(s.decision===s.truth) tapRound(game,.98,s);
    const snapshot=structuredClone(s);
    const frame=(t,reducedMotion=false)=>{
      const ops=[];
      const c=new Proxy({},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))});
      if(t==null) game.draw(c,1,s);
      else game.outcome(c,t,s,false,1,{reducedMotion});
      return ops;
    };
    const vote=ops=>ops.some(([op,x,y])=>op==='moveTo' && x===162 && y===45)?true:
      ops.some(([op,x,y])=>op==='moveTo' && x===164 && y===37)?false:null;
    assert.deepEqual(frame(0),frame(null));
    assert.equal(vote(frame(.12)),s.decision);
    assert.equal(vote(frame(.32)),null);
    assert.equal(vote(frame(.49)),s.truth);
    assert.deepEqual(frame(0,true),frame(1));
    assert.deepEqual(s,snapshot);
  }
});

test('only a deliberate wrong switch gets one repair arrow, which disappears on repair and in the held correction',()=>{
  for(let seed=0;seed<64;seed++){
    const s=make(seed), at=s.reveal+.12;
    const arrows=(p,view={},end=false)=>{
      let n=0;
      const ctx=new Proxy({moveTo(x,y){if(x===172 && y===9)n++}},{get:(o,k)=>o[k]??(()=>{})});
      if(end) game.outcome(ctx,1,s,false,1,view);
      else game.draw(ctx,p,s,view);
      return n;
    };
    assert.equal(arrows(.8),0);
    if(s.decision!==s.truth) tapRound(game,at-.04,s);
    tapRound(game,at,s);
    assert.notEqual(s.decision,s.truth);
    assert.equal(arrows(at+599/duration),0);
    const after=at+601/duration;
    for(const reducedMotion of [true,false]){
      assert.equal(arrows(after,{reducedMotion}),1);
      assert.equal(arrows(after,{reducedMotion,retryHelp:true,duration}),1);
      assert.equal(arrows(1,{reducedMotion},true),0);
    }
    tapRound(game,after,s);
    assert.equal(arrows(after),0);
    assert.equal(updateRound(game,after+351/duration,s).verdict,'win');
  }
});
