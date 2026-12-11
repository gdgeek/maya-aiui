import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const pan=weekTwoStages.find(({game})=>game.id==='w2-pan').game;
const sprint=weekTwoGames.find(game=>game.id===pan.id);
const start=seed=>pan.create(roundRandom(pan.id,seed));

test('a long final scrub eases around the rim and still clears the exact last spot',()=>{
  const s=start(122), [a,b]=pan.demo(s);
  pan.tap(a,s);
  pan.tap(b,s);
  const at=ms=>b+ms/s.duration;
  const ordinary=structuredClone(s);
  pan.step(at(220),s);
  sprint.step(at(220),ordinary);
  assert.deepEqual(s,ordinary);
  const restored=JSON.parse(JSON.stringify(s));
  assert.equal(pan.step(at(360),s),null);
  assert.ok(s.stains.some(v=>!v.clean));
  assert.equal(pan.step(at(420),s),'win');
  assert.equal(pan.step(at(420),restored),'win');
  assert.deepEqual(restored,s);
  assert.equal(sprint.step(at(900),ordinary),null);
  assert.equal(sprint.step(1,ordinary),'win');
  assert.deepEqual(s,ordinary);
  assert.ok(pan.perfect(at(420),s));
});

test('pressing again during the final scrub still costs precision',()=>{
  const s=start(122), [a,b]=pan.demo(s), receipt={};
  pan.tap(a,s);
  pan.tap(b,s);
  pan.tap(b+300/s.duration,s,receipt);
  assert.ok(receipt.ignored);
  assert.equal(pan.step(1,s),'win');
  assert.equal(s.taps,2);
  assert.equal(pan.perfect(1,s),false);
});

test('only a guaranteed last stroke changes pace, including partial and late presses',()=>{
  for(let seed=0;seed<64;seed++) {
    const initial=start(seed), [a,b]=pan.demo(initial);
    for(const p of [a,b-.065,b,b+.065,.94]) {
      const s=structuredClone(initial);
      if(p!==a) pan.tap(a,s);
      if(pan.tap(p,s)==='lose') {
        assert.equal(s.reason,'soot-left');
        assert.ok(s.tick<=p*1200);
        continue;
      }
      const ordinary=structuredClone(s);
      const end=Math.min(1,s.downUntil);
      const wins=sprint.step(end,ordinary)==='win';
      assert.equal(pan.handsOff(p,s),wins);
      assert.equal(pan.hint(p,s),wins?'停手，看锅底':'闭眼等亮星');
      if(!wins) {
        const midway=structuredClone(s), reference=structuredClone(s);
        pan.step((p+end)/2,midway);
        sprint.step((p+end)/2,reference);
        assert.deepEqual(midway,reference);
      }
      pan.step(end,s);
      if(s.verdict==='lose') {
        assert.equal(s.reason,'soot-left');
        assert.equal(ordinary.verdict,null);
        ordinary.verdict=s.verdict;
        ordinary.reason=s.reason;
      }
      assert.deepEqual(s,ordinary);
    }
  }
});

test('a missed scrub stops only after the last possible bristle contact, even across skipped frames',()=>{
  const layouts=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=start(seed);
    layouts.add(pan.replayVariant(s));
    // Use the original unshortened physics as an independent contact oracle.
    const probe=structuredClone(s), last=s.stains.map(()=>0);
    for(let tick=1;tick<=1200;tick++) {
      sprint.step(tick/1200,probe);
      probe.stains.forEach((v,i)=>{
        if(Math.abs(v.x-probe.brushX)<=probe.radius) last[i]=tick;
      });
    }
    for(const [i,v] of s.stains.entries())
      assert.ok(v.last>=last[i] && v.last<=last[i]+1,'seed '+seed);
    // Passing even one untouched spot for the last time rules out a
    // clean pan. Don't offer a later star over the other patch.
    const idle=structuredClone(s), firstLost=Math.min(...last);
    assert.equal(pan.step((firstLost-1)/1200,idle),null);
    assert.equal(pan.step(1,idle),'lose');
    assert.ok(idle.tick>=firstLost && idle.tick<=firstLost+1);
    const [first]=pan.demo(s);
    pan.tap(first,s);
    const skipped=structuredClone(s);
    for(let tick=s.tick+1;tick<=1200 && !s.verdict;tick++) pan.step(tick/1200,s);
    assert.equal(pan.step(1,skipped),'lose');
    assert.deepEqual(skipped,s);
    assert.equal(s.reason,'soot-left');
    const missed=Math.min(...last.filter((_,i)=>!s.stains[i].clean));
    assert.ok(s.tick>=missed && s.tick<=missed+1);
    if(!seed) assert.ok((1200-s.tick)*s.duration/1200>2200);
    // A single raw dot still takes a real brush tick. A press immediately
    // before that tick must work even at the very end of the rail.
    for(const [i,tick] of last.entries()) {
      const edge=start(seed);
      edge.stains.forEach((v,j)=>{v.clean=i!==j});
      pan.tap((tick-1)/1200,edge);
      assert.equal(pan.step(1,edge),'win','seed '+seed);
    }
  }
  assert.equal(layouts.size,3);
  assert.ok(sprint.create(roundRandom(sprint.id,0)).stains.every(v=>v.last==null));
});

test('every offered opening stroke leaves a second star and a precise finish',()=>{
  let offered=0;
  for(let seed=0;seed<256;seed++) {
    const s=pan.create(roundRandom(pan.id,seed));
    if(!pan.openingLit(s)) continue;
    offered++;
    assert.ok(pan.readyCue(0,s));
    pan.tap(0,s);
    for(let tick=1;tick<=1200 && !s.verdict;tick++) {
      const p=tick/1200;
      pan.step(p,s);
      if(pan.readyCue(p,s)) pan.tap(p,s);
    }
    assert.equal(s.verdict,'win',String(seed));
    assert.equal(s.taps,2);
    assert.ok(pan.perfect(1,s));
  }
  assert.ok(offered>0 && offered<256);
});
