import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { openingGuide, playTap, updateRound } from '../pages/index/round-runtime.js';

const stage=weekOneStages.find(({game})=>game.id==='reality-02');
const {game}=stage;
const start=(seed,g=game)=>({...g.create(roundRandom(g.id,seed),stage),duration:stage.duration});

function trace(draw) {
  const commands=[];
  const ctx=new Proxy({}, {get:(target,key)=>target[key] ?? ((...args)=>{
    for(const value of args) assert.ok(Number.isFinite(value));
    commands.push([key,...args]);
  })});
  draw(ctx);
  return commands;
}

test('empty taps keep both lesson markers and the original timing across all twelve layouts',()=>{
  const variants=new Set(), layouts=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), [a,b]=game.demo(s);
    layouts.add(s.batches.join(''));
    const variant=game.replayVariant(s);
    variants.add(variant);
    let action=playTap(game,.03,s,openingGuide(game,s,3));
    assert.ok(action.ignored);
    assert.equal(action.guide.at,a);
    action=playTap(game,a,s,action.guide);
    assert.equal(action.ignored,false);
    assert.equal(s.total,variant);
    const caught=structuredClone(s);
    action=playTap(game,a+.05,s,action.guide);
    assert.ok(action.ignored);
    assert.equal(action.guide.at,b);
    assert.deepEqual(s,caught);
    assert.equal(playTap(game,b,s,action.guide).verdict,'win');
    assert.ok(game.perfect(b,s));
    assert.equal(game.replayVariant(s),variant);
  }
  assert.deepEqual([...variants].sort(),[1,2,3]);
  assert.equal(layouts.size,12);
});

test('the white tag disappears, the socks bow on the host clock and reduced motion settles immediately',()=>{
  const s=start(3), [a,b]=game.demo(s);
  const frame=(p,view)=>trace(c=>game.draw(c,p,s,view));
  const boxes=commands=>commands.filter(([key,,,w,h])=>key==='fillRect'&&w===68&&h===55);
  assert.equal(boxes(frame(a)).length,1);
  playTap(game,a,s);
  const saved=structuredClone(s);
  assert.deepEqual(boxes(frame(a)),[]);
  assert.equal(boxes(frame(b)).length,1);
  const mid=a+160/6800;
  assert.notDeepEqual(frame(mid),frame(mid,{duration:9860}));
  assert.notDeepEqual(frame(mid),frame(mid,{reducedMotion:true}));
  assert.deepEqual(frame(a+.07),frame(a+.07,{reducedMotion:true}));
  assert.deepEqual(s,saved);
});

const tag=frame=>frame.some(([op,x,y,w,h])=>op==='fillRect' && x===138 && y===13 && w===68 && h===55);
const wait=frame=>frame.filter(([op,,y,w,h])=>op==='fillRect' && y===50 && w===4 && h===12).map(([,x])=>x);
const replay=(s,t,at=1,reducedMotion=false)=>trace(c=>game.outcome(c,t,s,false,at,{reducedMotion,resultMarked:true}));

test('a wrong pick shows wait, then the next real catch at the same centre with the original pegs',()=>{
  const orders=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), taps=game.demo(s);
    const bad=s.batches.findIndex((_,i)=>!taps.some(p=>Math.floor((p-.08)*3/.92)===i));
    if(bad===2) continue; // Correct play ends before this rack.
    orders.add(s.batches.join(''));
    if(bad) playTap(game,taps[0],s);
    const next=taps[bad], expected=trace(c=>game.draw(c,next,s));
    const at=.08+(bad+.5)*.92/3;
    playTap(game,at,s);
    assert.equal(updateRound(game,at,s).verdict,'lose');
    const saved=structuredClone(s);
    for(const t of [0,.31]) {
      const first=replay(s,t,at);
      assert.deepEqual(wait(first),[166,174]);
      assert.equal(tag(first),false);
    }
    assert.ok(tag(replay(s,.32,at)));
    for(const t of [449/650,1]) assert.deepEqual(replay(s,t,at),expected);
    assert.deepEqual(replay(s,0,at,true),expected);
    assert.deepEqual(s,saved);
  }
  assert.equal(orders.size,8);
});

test('a missed rack stays at the live centre even after a stall, and an earned hat never dances twice',()=>{
  const orders=new Set();
  for(let seed=0;seed<128;seed++) for(const caught of [false,true]) {
    const s=start(seed), taps=game.demo(s);
    orders.add(s.batches.join(''));
    if(caught) playTap(game,taps[0],s);
    const slot=Math.floor((taps[+caught]-.08)*3/.92);
    const cutoff=Math.min(1,.08+(slot+1)*.92/3+.0001);
    const live=trace(c=>game.draw(c,taps[+caught],s,{focusPlay:true}));
    assert.ok(tag(live));
    assert.equal(updateRound(game,cutoff,s).verdict,'lose');
    const before=structuredClone(s);
    for(const p of [0,.4,.55,449/650,1]) {
      const frame=replay(s,p,cutoff);
      assert.deepEqual(replay(s,p,1),frame);
      assert.ok(tag(frame));
      if(caught) {
        const hats=frame.filter(([op,x,y,w,h])=>op==='fillRect' && x<140 && y===18 && w===16 && h===3);
        assert.equal(hats.length,s.batches[s.taken.indexOf(true)]);
      }
      if(p>=449/650) assert.deepEqual(frame,live);
    }
    assert.deepEqual(replay(s,0,cutoff,true),live);
    assert.deepEqual(s,before);
  }
  assert.equal(orders.size,12);
});

test('ranked quota keeps its original input receipts and layout selection',()=>{
  const source=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(source,stage);
  const s=start(0,ranked);
  assert.equal(ranked.replayVariant,undefined);
  assert.equal(playTap(ranked,.03,s).ignored,false);
  assert.deepEqual(s,start(0,source));
});
