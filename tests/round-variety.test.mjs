import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState} from '../pages/index/round-runtime.js';
import {campaignWinLine} from '../pages/index/campaign-handoff.js';
import {layoutSample,rememberLayout,returningLayout,shuffleLayout} from '../pages/index/round-variety.js';

function fixture(number) {
  const {game,tier,duration,openingLesson}=campaignStages[number-1];
  const create=seed=>createRoundState(game,roundRandom(game.id,seed),
    {tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed});
  return {game,create,sample:seed=>layoutSample(game,create(seed))};
}

test('all ordinary stages offer multiple layouts and prefer a fresh one when it is offered',()=>{
  for (const [i,stage] of campaignStages.entries()) {
    if (stage.game.endless) continue;
    const {game,create,sample}=fixture(i+1);
    const recent=[sample(0)];
    const seeds=Array.from({length:64},(_,n)=>n);
    const other=seeds.find(seed=>sample(seed).key!==recent[0].key);
    assert.notEqual(other,undefined,game.id);
    const picked=returningLayout(game,recent,create(0),()=>create(other));
    assert.equal(picked.roundSeed,other);
    assert.equal(returningLayout(game,recent,picked,()=>assert.fail('no extra draw')),picked);
    assert.equal(shuffleLayout({...game,duration:stage.duration},recent,[0,other],create),other);
  }
});

test('recent kettle rhythms rotate, same-seed rehearsal does not displace them, and history is bounded',()=>{
  const {game,create,sample}=fixture(3);
  const history=new Map();
  for (const seed of [0,1,1,1]) rememberLayout(history,game.id,sample(seed));
  const recent=history.get(game.id);
  assert.equal(recent.length,2);
  assert.equal(shuffleLayout({...game,duration:5800},recent,[4,1,5,2],create),2);
  assert.equal(returningLayout(game,recent,create(4),()=>create(2)).roundSeed,2);
  assert.equal(returningLayout(game,recent,create(4),()=>create(1)).roundSeed,4);
  for (let i=2;i<20;i++) rememberLayout(history,game.id,sample(i));
  assert.deepEqual(history.get(game.id).map(s=>s.seed),[19,18,17,16]);
  assert.equal(shuffleLayout(game,[sample(0xffffffff)],[0xffffffff],create),0);
});

test('changing a comparison can give the same answer again and never consults a solution',()=>{
  for (const number of [4,7,17]) {
    const {game,create,sample}=fixture(number);
    const initial=game.demo(create(0)).length;
    const outcomes=new Set();
    const blind={...game,demo:()=>assert.fail('read the answer'),replayVariant:()=>assert.fail('read the answer')};
    for (let seed=1;seed<128;seed++) {
      if (sample(seed).key===sample(0).key) continue;
      const choice=shuffleLayout(blind,[sample(0)],[seed,0],create);
      outcomes.add(game.demo(create(choice)).length===initial);
    }
    assert.deepEqual(outcomes,new Set([true,false]),game.id);
  }
});

test('a direct repeat gets one last chance, except after alternating sides',()=>{
  const {game,create,sample}=fixture(1);
  const a=sample(0), b=sample(3);
  assert.equal(sample(1).key,a.key);
  assert.equal(sample(2).key,a.key);
  assert.notEqual(b.key,a.key);
  function pick(recent,seeds) {
    const first=create(1);
    const result=returningLayout(game,recent,first,()=>{
      assert.ok(seeds.length,'extra draw');
      return create(seeds.shift());
    });
    assert.equal(seeds.length,0);
    return result.roundSeed;
  }
  assert.equal(pick([a],[2,3]),3);
  assert.equal(pick([a],[2,0]),1);
  assert.equal(pick([a,b],[3]),3);
  assert.equal(pick([a,b,a],[2]),1);
  assert.equal(pick([a,a,a],[2,3]),3);
  assert.equal(pick([b,a],[1]),1,'a repeat of an older side needs no third draw');
});

test('mirroring a disc alone preserves the first opening, while the sweep speed matters',()=>{
  const {game,create}=fixture(12), s=create(0);
  const key=changes=>layoutSample(game,{...s,...changes}).key;
  assert.equal(key({fromRight:!s.fromRight}),key({}));
  assert.notEqual(key({dwell:s.dwell+90}),key({}));
  assert.notEqual(key({target:s.target+1}),key({}));
});

test('neither a third draw nor an explicit shuffle may inspect the hidden gate',()=>{
  const {game,create}=fixture(14);
  const blind={...game,demo:()=>assert.fail('read solution'),replayVariant:()=>assert.fail('read hidden route')};
  const state=seed=>({
    ...create(seed),mode:0,roundSeed:seed,
    requests:[Number(seed===3)],
  });
  const safe=seed=>{
    const s=state(seed);
    Object.defineProperty(s.requests,1,{get(){assert.fail('read second gate');}});
    return s;
  };
  const recent=[layoutSample(blind,safe(0))];
  let next=2;
  assert.equal(returningLayout(blind,recent,safe(1),()=>safe(next++)).roundSeed,3);
  assert.equal(shuffleLayout(blind,recent,[1,2,3],safe),3);
});

test('victory captions follow the actual disguise, admission and start',()=>{
  const kettle=fixture(3), ghost=fixture(4), car=fixture(5);
  for (const [seed,match] of [[0,/卷/],[1,/眼镜/],[2,/一把胡子/]]) {
    assert.match(campaignWinLine(kettle.game,kettle.create(seed),true),match);
  }
  assert.match(campaignWinLine(ghost.game,ghost.create(0),false),/后视镜/);
  assert.match(campaignWinLine(ghost.game,ghost.create(1),false),/鸭/);
  assert.match(campaignWinLine(car.game,car.create(0),true),/鞋/);
  assert.equal(campaignWinLine(car.game,car.create(0),false),'车也刚起床。');
});
