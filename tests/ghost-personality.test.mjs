import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound,updateRound} from '../pages/index/round-runtime.js';

const stage=weekOneStages[3], game=stage.game;
const deal=seed=>game.create(roundRandom(game.id,seed),stage);
function trace(paint) {
  const ink=[];
  const ctx=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ink.push([op,...args]);
  }});
  paint(ctx);
  return ink;
}
const has=(frame,...prefix)=>frame.some(mark=>prefix.every((value,i)=>mark[i]===value));
const win=(state,t)=>trace(ctx=>game.outcome(ctx,t,state,true));

test('the two replay variants share the same entrance and keep their original tap or wait rule',()=>{
  const entrance=trace(ctx=>game.draw(ctx,.2,deal(0)));
  const variants=new Set();
  for(let seed=0;seed<128;seed++) {
    const state=deal(seed);
    const match=state.left===state.right;
    variants.add(game.replayVariant(state));
    assert.equal(game.replayVariant(state),match);
    assert.equal(state.reveal*stage.duration,832);
    assert.deepEqual(trace(ctx=>game.draw(ctx,.2,state)),entrance);
    const early=structuredClone(state);
    assert.equal(tapRound(game,.2,early),null);
    assert.equal(tapRound(game,.21,early),'lose');
    assert.equal(tapRound(game,.6,structuredClone(state)),match?'win':'lose');
    assert.equal(updateRound(game,1,structuredClone(state)).verdict,match?'lose':'win');
  }
  assert.equal(variants.size,2);
});

test('the admitted ghost becomes a mirror charm, waiting separates the sheet from the duck',()=>{
  for(const seed of [0,1]) {
    const state=deal(seed), before=structuredClone(state);
    const start=win(state,0), middle=win(state,.46), last=win(state,1);
    assert.notDeepEqual(start,middle);
    assert.notDeepEqual(middle,last);
    assert.deepEqual(win(state,2),last);
    assert.deepEqual(win(state,.46),middle);
    assert.deepEqual(state,before);
    // First show why the decision worked without moving the cards.
    for(const x of [141,203]) assert.ok(has(start,'strokeRect',x-20,21,40,54));
    assert.ok(has(start,'moveTo',164,41));
    assert.equal(has(start,'moveTo',178,36),!state.truth);
    assert.ok(!has(last,'moveTo',164,41),'the comparison clears before the held pose');
    assert.ok(!has(last,'moveTo',273,41),'no second verdict on the right');
    if(state.truth) {
      assert.ok(has(last,'arc',172,31,12));
      assert.ok(has(last,'moveTo',172,12));
    } else {
      assert.ok(has(last,'arc',116,44,23),'empty sheet');
      assert.ok(has(last,'arc',181,44,14),'duck');
      assert.ok(has(last,'lineTo',215,45),'gate stays closed');
    }
  }
});

test('reading only the two visible stamps every 90 ms wins with a 180 ms reaction delay',()=>{
  const seen=new Set(), choices=new Set();
  function stamp(frame,x) {
    if(has(frame,'arc',x,48,14)) return 'circle';
    if(has(frame,'strokeRect',x-13,35,26,26)) return 'square';
    if(has(frame,'moveTo',x,33)) return 'triangle';
    if(has(frame,'moveTo',x,32)) return 'diamond';
  }
  for(let seed=0;seed<128;seed++) {
    const s=deal(seed);
    let result;
    for(let ms=seed%90;ms<stage.duration;ms+=90) {
      const frame=trace(ctx=>game.draw(ctx,ms/stage.duration,s));
      const [a,b]=[141,203].map(x=>stamp(frame,x));
      assert.equal(Boolean(a),ms>=832);
      assert.equal(Boolean(b),ms>=832);
      if(!a) continue;
      seen.add(a); seen.add(b); choices.add(a===b);
      result=a===b ? tapRound(game,(ms+180)/stage.duration,s) : updateRound(game,1,s).verdict;
      break;
    }
    assert.equal(result,'win');
  }
  assert.equal(choices.size,2);
  assert.equal(seen.size,4);
});

test('the ghost waits and blinks without hinting whether to admit it',()=>{
  const s=deal(0);
  const draw=(state,t,still=false)=>trace(c=>game.draw(c,s.reveal+t*(1-s.reveal),state,{reducedMotion:still}));
  for(const t of [0,.2,.46,.7,1])
    assert.deepEqual(draw(s,t),draw({...s,truth:!s.truth},t));
  assert.notDeepEqual(draw(s,0),draw(s,.46));
  assert.ok(has(draw(s,.46),'fillRect',164,21+3*.46-7,4,2));
  assert.deepEqual(draw(s,0,true),draw(s,.46,true));
  assert.deepEqual(draw(s,0,true),draw(s,1,true));
});

test('both stamps travel in order into the headlights or the empty sheet on every deal',()=>{
  const pairs=new Set();
  function read(frame,x,y,k) {
    const near=(...args)=>frame.some(row=>row[0]===args[0] &&
      args.slice(1).every((v,i)=>Math.abs(v-row[i+1])<1e-7));
    if(near('arc',x,y,14*k)) return 0;
    if(near('strokeRect',x-13*k,y-13*k,26*k,26*k)) return 1;
    if(near('moveTo',x,y-15*k)) return 2;
    if(near('moveTo',x,y-16*k)) return 3;
  }
  for(let seed=0;seed<512;seed++) {
    const s=deal(seed), before=structuredClone(s);
    const [x,y,gap,k]=s.truth?[172,58,36,.41]:[116,40,9,.35];
    const last=win(s,1), mid=win(s,.32);
    const still=trace(c=>game.outcome(c,0,s,true,1,{reducedMotion:true}));
    assert.deepEqual(still,last);
    for(const d of [-1,1]) {
      const mark=d<0?s.left:s.right;
      assert.equal(read(last,x+d*gap,y,k),mark);
      const startY=s.truth?58:35;
      assert.equal(read(mid,172+d*(31+gap)/2,(48+startY)/2,(1+k)/2),mark);
    }
    pairs.add(s.left+'/'+s.right);
    assert.deepEqual(s,before);
  }
  assert.equal(pairs.size,16);
});

test('the sheet grips both turning edges, then lifts its hands without moving the stamps',()=>{
  const s=deal(0);
  const frame=(p,reducedMotion=false)=>trace(ctx=>game.draw(ctx,p,s,{reducedMotion}));
  const lift=s.reveal+.105*(1-s.reveal);
  for(const side of [-1,1]) {
    const x=172+31*side;
    assert.ok(has(frame(.9*s.reveal),'arc',x+21.5*side,53,9));
    assert.ok(has(frame(lift),'arc',x+29*side,49,9));
    assert.ok(has(frame(lift,true),'arc',x+29*side,53,9));
    assert.ok(has(frame(lift),'strokeRect',x-20,21,40,54));
  }
});
