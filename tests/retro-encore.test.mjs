import test from 'node:test';
import assert from 'node:assert/strict';
import {weekOneStages} from '../pages/index/catalog.js';
import {confirmDelay} from '../pages/index/chapter-machines.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';

function open(stage,seed) {
  const {game,tier,duration}=weekOneStages[stage-1];
  const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
  const [start,finish]=game.demo(s);
  assert.equal(tapRound(game,start,s),null);
  return {game,s,start,finish};
}

function picture(draw) {
  const ops=[];
  draw(new Proxy({}, {get:(o,k)=>o[k]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([k,...args]);
  })}));
  return ops;
}

function ending(game,s,at,precise) {
  const copy=structuredClone(s);
  assert.equal(tapRound(game,at,copy),'win');
  assert.equal(game.perfect(at,copy),precise);
  const saved=structuredClone(copy);
  const frame=p=>picture(c=>game.outcome(c,p,copy,true,at));
  const end=frame(1);
  assert.deepEqual(picture(c=>game.outcome(c,.25,copy,true,at,{reducedMotion:true})),end);
  frame(.55);
  assert.deepEqual(frame(1),end);
  assert.deepEqual(copy,saved);
  return end;
}

test('star eyes expire before the screen closes and each sleep depth hatches its own battery ducks',()=>{
  const depths=new Set();
  for(let seed=0;seed<128;seed++) {
    const {game,s,start,finish}=open(11,seed);
    const stars=ms=>picture(c=>game.draw(c,start+(s.confirmDelay+ms)/s.duration,s))
      .filter(([op,x,y,w,h])=>op==='fillRect' && y===31 && w===13 && h===1).map(([,x])=>x);
    assert.deepEqual(stars(250),[152,180]);
    assert.deepEqual(stars(501),[]);
    const bills=ops=>ops.filter(([op,,,w,h])=>op==='fillRect' && w===8 && h===5).length;
    const precise=ending(game,s,finish,true);
    const count=bills(precise);
    assert.equal(count,[540,1250,1960].indexOf(s.confirmDelay)+1);
    const ordinary=ending(game,s,finish+500/s.duration,false);
    assert.equal(bills(ordinary),0);
    const masks=ops=>ops.filter(([op,,y,w,h])=>op==='fillRect' && y===64 && w===14 && h===7);
    assert.equal(masks(ordinary).length,3);
    assert.equal(masks(precise).length,0);
    depths.add(count);
  }
  assert.equal(depths.size,3);
});

test('only the selected disc turns white, and only a first-pass detective reveals the print and any third-tray suspect',()=>{
  const layouts=new Set();
  for(let seed=0;seed<128;seed++) {
    const {game,s,start,finish}=open(12,seed);
    const print=172+(s.fromRight?-68:68);
    layouts.add([s.slots,s.fromRight,s.target].join('/'));
    for(let i=0;i<s.slots;i++) {
      const p=start+(confirmDelay+(i+.5)*s.dwell)/s.duration;
      const discs=picture(c=>game.draw(c,p,s))
        .filter(([op,,y,r])=>op==='arc' && y===40 && r===11);
      assert.deepEqual(discs.map(([,pos])=>pos),i===s.target?[172]:[]);
      assert.equal(tapRound(game,p,structuredClone(s)),i===s.target?'win':null);
    }
    const solved=ending(game,s,finish,true);
    const ordinary=ending(game,s,finish+s.slots*s.dwell/s.duration,false);
    const lenses=ops=>ops.filter(([op,,y,r])=>op==='arc' && y===40 && r===25).map(([,pos])=>pos);
    assert.deepEqual(lenses(solved),[print]);
    assert.deepEqual(lenses(ordinary),[]);
    const cuffs=ops=>ops.filter(([op,,y,w,h])=>op==='fillRect' && y===39 && w===12 && h===29).map(([,x])=>x+6);
    assert.deepEqual(cuffs(ordinary),[print+(s.fromRight?-41:41)]);
    assert.deepEqual(cuffs(solved),[]);
    const ducks=ops=>ops.filter(([op,,y,w,h])=>op==='fillRect' && y===33 && w===28 && h===33).map(([,pos])=>pos+14);
    assert.deepEqual(ducks(solved),s.slots===3?[344-print]:[]);
    assert.deepEqual(ducks(ordinary),[]);
  }
  assert.equal(layouts.size,10);
});
