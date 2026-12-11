import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { createRoundState } from '../pages/index/round-runtime.js';
import { roundRandom } from '../pages/index/round-order.js';

const stage=campaignStages[1], {game,tier,duration,openingLesson}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,openingLesson,roundSeed:seed});

function picture(s,paint) {
  const before=structuredClone(s), ops=[];
  paint(new Proxy({}, {get:(o,k)=>o[k]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([k,...args]);
  })}));
  assert.deepEqual(s,before);
  return ops;
}

const has=(ops,...prefix)=>ops.some(op=>prefix.every((x,i)=>op[i]===x));

test('mittens follow each change of quilt and the nightcap only lands on the sleeping finale',()=>{
  const hands=(ops,covered)=>{
    const [l,r,y]=covered?[140,194,47]:[126,208,33];
    return has(ops,'moveTo',l,y) && has(ops,'moveTo',r,y);
  };
  const shifts=new Set();
  for(const seed of [0,2]) {
    const s=make(seed), [a,b]=game.demo(s);
    const draw=(p,still=false)=>picture(s,c=>game.draw(c,p,s,{reducedMotion:still}));
    assert.ok(hands(draw(a),s.covered));
    game.tap(a,s);
    assert.ok(hands(draw(a),!s.covered));
    assert.ok(hands(draw(a,true),s.covered));
    assert.ok(hands(draw(b),s.covered));
    game.tap(b,s);
    const end=t=>picture(s,c=>game.outcome(c,t,s,true,b));
    assert.ok(hands(end(0),!s.covered));
    assert.ok(hands(end(1),s.covered));
    assert.ok(!has(end(.33),'arc',129,27,4));
    assert.equal(has(end(1),'arc',129,27,4),s.covered);
    shifts.add(s.covered);
  }
  assert.equal(shifts.size,2);
});

test('either seal can arrive on either shift, without changing the cues or taps',()=>{
  const shifts=new Set();
  for(let seed=0;seed<8;seed++) for(const mark of ['moon','star']) {
    const s=make(seed), [a,b]=game.demo(s);
    for(const p of [a,b]) {
      delete s.postmark;
      const plain=picture(s,c=>game.draw(c,p,s));
      const missed=picture(s,c=>game.outcome(c,.9,s,false,p));
      s.postmark=mark;
      const live=picture(s,c=>game.draw(c,p,s));
      assert.deepEqual(live,plain);
      assert.deepEqual(picture(s,c=>game.outcome(c,.9,s,false,p)),missed);
      assert.equal(game.tap(p,s),p===a?null:'win');
    }
    shifts.add(s.covered);
    const end=(t,view)=>picture(s,c=>game.outcome(c,t,s,true,b,view));
    const flight=end(.39), landed=end(1);
    assert.equal(has(landed,'moveTo',0,59),mark==='star');
    assert.equal(has(landed,'arc',0,66,6),mark==='moon');
    assert.ok(!end(.18).some(([op])=>op==='translate'));
    for(const pose of [flight,end(.65),end(.82)]) {
      const [,x,y]=pose.find(([op])=>op==='translate');
      assert.equal(x,172);
      assert.ok(y>=55 && y<=71);
    }
    assert.ok(has(landed,'translate',172,61));
    assert.equal(has(landed,'fillRect',25,-11,3,4),s.covered);
    assert.deepEqual(end(0,{reducedMotion:true}),landed);
  }
  assert.equal(shifts.size,2);
});

test('unknown seals and sprint play keep the original lamp',()=>{
  const original=stage.chapter.games.find(g=>g.id===game.id);
  for(const g of [game,sprintGamePresentation(original,stage)]) {
    const s=make(0,g), [a,b]=g.demo(s);
    const unchanged=paint=>{
      delete s.postmark;
      const plain=picture(s,paint);
      s.postmark=g===game?'unknown':'star';
      assert.deepEqual(picture(s,paint),plain);
    };
    unchanged(c=>g.draw(c,a,s));
    g.tap(a,s);
    g.tap(b,s);
    unchanged(c=>g.outcome(c,1,s,true,b));
  }
});
