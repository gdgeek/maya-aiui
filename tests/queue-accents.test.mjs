import assert from 'node:assert/strict';
import test from 'node:test';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=weekTwoStages.find(stage=>stage.game.id==='w2-queue').game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const make=(seed,g=game)=>g.create(roundRandom(g.id,seed));
const clearTick=s=>s.tick+Math.ceil(1200*s.gap/(s.speed*s.walkers.at(-1).pace));
function frame(s,end,g=game,p=s.tick/1200,view) {
  const marks=[], before=structuredClone(s);
  const ctx=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  if(end==null) g.draw(ctx,p,s,view);
  else g.outcome(ctx,end,s,s.verdict==='win',p,view);
  assert.deepEqual(s,before);
  return marks;
}
const has=(marks,...wanted)=>marks.some(m=>m.length===wanted.length && m.every((v,i)=>v===wanted[i]));
function counts(s,n,marks=frame(s)) {
  assert.equal(game.completedSteps(s),n);
  if(!s.verdict) {
    for(let x=28;x<=80;x+=26) {
      assert.ok(!has(marks,'fillRect',x-7,16,15,2));
      assert.ok(!marks.some(([op,a,b])=>op==='moveTo' && a===x-6 && b<=15));
    }
    return;
  }
  for(let i=0;i<3;i++) {
    const x=28+26*i;
    assert.equal(has(marks,'fillRect',x-7,16,15,2),i>=n);
    assert.equal(marks.some(([op,a,b],j)=>op==='moveTo' && a===x-6 && b<=15 &&
      marks[j+1][1]===x-1 && marks[j+2][1]===x+9),i<n);
  }
}

test('each crossing reopens the plaque and earns one result check',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=make(seed),plan=game.demo(s);
    counts(s,0);
    for(const [i,p] of plan.entries()) {
      game.tap(p,s);
      counts(s,i);
      const tick=clearTick(s);
      game.step((tick-1)/1200,s);
      counts(s,i);
      game.step(tick/1200,s);
      const marks=frame(s);
      counts(s,i+1,marks);
      assert.ok(!has(marks,'moveTo',178,18));
      if(i<2) {
        assert.ok(has(marks,'fillRect',130,2,40,22),'next arrow');
        assert.ok(has(marks,'moveTo',150,5),'precision star');
        game.step((tick+27)/1200,s);
        assert.ok(has(frame(s),'moveTo',150,5),'star stays on the plaque');
        assert.deepEqual(frame(JSON.parse(JSON.stringify(s))),frame(s));
      }
    }
    assert.equal(s.verdict,'win');
    for(const end of [0,.225,1]) counts(s,3,frame(s,end));
    assert.ok(has(frame(s,.225),'moveTo',74,10));
    assert.ok(!has(frame(s,1),'moveTo',178,18));
    assert.deepEqual(frame(s,1),frame(s,2));
  }
});

test('a release on the crossing tick cannot double count, and a collision keeps earned marks',()=>{
  const s=make(7);
  game.tap(.1,s);
  game.tap(clearTick(s)/1200,s);
  assert.equal(s.served,2);
  counts(s,1);
  assert.equal(game.tap((s.tick+1)/1200,s),null);
  assert.equal(game.tap((s.tick+1)/1200,s),'lose');
  counts(s,1,frame(s,0));
});

test('departed guests keep credit and ranked release marks stay on their original clock',()=>{
  const s=make(7);
  game.tap(.1,s);
  game.step(.95,s);
  assert.equal(s.walkers.length,0);
  counts(s,1);
  assert.equal(ranked.completedSteps,undefined);
  const original=make(7,ranked);
  ranked.tap(.1,original);
  assert.ok(has(frame(original,null,ranked),'moveTo',214,16));
});

const still={reducedMotion:true};
const receipt=weekTwoStages.find(stage=>stage.game.id==='w2-receipt').game;
const candles=weekTwoStages.find(stage=>stage.game.id==='w2-label').game;

test('reduced motion keeps the gate signal and earned checks without the bounce or rays',()=>{
  const s=make(7);
  for(const [i,p] of game.demo(s).entries()) {
    game.tap(p,s);
    game.step((clearTick(s)+27)/1200,s);
    const marks=frame(s,s.verdict ? .225 : null,game,undefined,still);
    counts(s,i+1,marks);
    if(s.verdict) assert.ok(has(marks,'moveTo',22+26*i,15));
    assert.ok(!has(marks,'moveTo',178,18));
    if(i<2) assert.ok(has(marks,'fillRect',130,2,40,22));
  }
});

test('receipt progress is earned on settling, without a second focus beside the clerk',()=>{
  for(let seed=0;seed<16;seed++) {
    const s=make(seed,receipt);
    for(const [i,p] of receipt.demo(s).entries()) {
      receipt.tap(p,s);
      assert.equal(receipt.completedSteps(s),i);
      const ticks=Math.ceil((s.length-s.targetLength)*1200/s.pullSpeed);
      receipt.step((s.tick+ticks+1)/1200,s);
      assert.equal(receipt.completedSteps(s),i+1);
      const end=i===2 ? .2 : null;
      for(const view of [undefined,still]) {
        const marks=frame(s,end,receipt,undefined,view);
        assert.ok(!has(marks,'strokeRect',311,49,19,17));
        for(const x of [272,293,314]) assert.ok(!has(marks,'moveTo',x,58));
      }
    }
  }
});

test('a last-pixel deadline win credits the full receipt even while reeling',()=>{
  const s=make(8,receipt),p=755/1200;
  for(const t of [p,p+.14,p+.28]) receipt.tap(t,s);
  assert.equal(receipt.timeout(s),true);
  assert.ok(s.reeling);
  assert.equal(receipt.completedSteps(s),3);
  assert.ok(frame(s,1,receipt).some(([op,x,y,w,h])=>op==='strokeRect' && w===48 && h===30));
});

test('only arriving gusts put candles to sleep, with a still pose available throughout',()=>{
  for(let seed=0;seed<16;seed++) {
    const s=make(seed,candles);
    for(const [i,p] of candles.demo(s).entries()) {
      candles.tap(p,s);
      const side=s.gust.d>0?1:0, x=side?285:59;
      candles.step(p+.09999,s);
      assert.equal(candles.completedSteps(s),i);
      candles.step(p+.10,s);
      assert.equal(candles.completedSteps(s),i+1);
      assert.equal(s.snuffedAt[side],p+.10);
      const end=i===1 ? 0 : null;
      const puff=frame(s,end,candles,p+.10), asleep=frame(s,end,candles,p+.10,still);
      for(const marks of [puff,asleep]) assert.ok(has(marks,'arc',x,64,2,0,Math.PI*2));
      assert.ok(!has(puff,'moveTo',x-15,17));
      assert.ok(has(asleep,'moveTo',x-15,17));
    }
    assert.equal(s.verdict,'win');
    const settled=frame(s,1,candles,1);
    for(const x of [59,285]) assert.ok(has(settled,'moveTo',x-15,17));
  }
});

test('blowing again on an extinguished candle earns no step and cannot restart its smoke',()=>{
  const s=make(7,candles), [p]=candles.demo(s);
  candles.tap(p,s);
  candles.step(p+.1,s);
  const times=[...s.snuffedAt];
  candles.tap(p+s.period,s);
  candles.step(p+s.period+.1,s);
  assert.equal(candles.completedSteps(s),1);
  assert.deepEqual(s.snuffedAt,times);
});

test('ranked candles and receipts retain their original state and scoring',()=>{
  for(const campaign of [candles,receipt]) {
    const g=weekTwoGames.find(g=>g.id===campaign.id), s=make(7,g);
    for(const p of g.demo(s)) g.tap(p,s);
    assert.ok(g.timeout(s));
    assert.equal(g.completedSteps,undefined);
    assert.equal(s.snuffedAt,undefined);
    assert.equal(s.stampedAt,undefined);
  }
});
