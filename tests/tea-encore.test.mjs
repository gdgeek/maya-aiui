import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

function marks(draw) {
  const boxes=[];
  draw(new Proxy({}, {get:(_,name)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    if(name==='fillRect') boxes.push(args);
  }}));
  return (w,h)=>boxes.filter(([, ,a,b])=>a===w && b===h).length;
}

for(const [index,seeds] of [[28,[0,1,4,6]],[29,[0,1,10,11]]]) {
  const {game}=campaignStages[index], pearl=index===28;
  const start=seed=>game.create(roundRandom(game.id,seed));
  test(game.id+' repeats the timing cue only while the next tap is precise',()=>{
    const s=start(1), [a,b]=game.demo(s);
    game.tap(a,s);
    for(const p of [a,b]) {
      game.step(p,s);
      const arrows=[],stars=[];
      const ctx=new Proxy({}, {get:(_,op)=>(x,y,w,h)=>{
        if(op==='moveTo' && y===34 && (x===164 || x===174)) arrows.push(x);
        if(op==='fillRect' && x===203 && y===57 && w===18 && h===1) stars.push(x);
      }});
      game.draw(ctx,p,s);
      assert.equal(pearl?arrows.length:stars.length,p===a?0:pearl?2:1);
      if(arrows.length) assert.equal(arrows[1]-arrows[0],10);
    }
  });
  test(game.id+' keeps the ordinary ending and plays back all four rhythms on precision',()=>{
    const variants=new Set();
    for(const seed of seeds) for(const clean of [false,true]) {
      const s=start(seed),[a,...rest]=game.demo(s);
      variants.add(game.replayVariant(s));
      game.tap(a,s);
      if(!clean) game.tap(a+.01,s);
      for(const p of rest) game.tap(p,s);
      assert.ok(game.timeout(s));
      assert.equal(game.perfect(1,s),clean);
      const before=structuredClone(s);
      const frames=[];
      for(let i=0;i<=60;i++) {
        const count=marks(c=>game.outcome(c,i/60,s,true,1));
        frames.push(pearl?count(26,3):count(7,5));
      }
      const expected=pearl?s.hits:2+s.leaks.filter(rate=>rate>.2).length;
      assert.equal(frames[0],0);
      assert.equal(frames.at(-1),clean?expected:0);
      assert.equal(Math.max(...frames),clean?expected:0);
      assert.deepEqual(s,before);
    }
    assert.equal(variants.size,4);
  });
}
