import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

function start(n,seed) {
  const {game,tier,duration}=campaignStages[n-1];
  return createRoundState(game,roundRandom(game.id,seed),{tier,duration,difficulty:tier/2,roundSeed:seed});
}

function play(game,initial,taps) {
  const s=structuredClone(initial);
  let p=0, verdict, i=0;
  while (!verdict) {
    p=Math.min(1,p+0.011,taps[i]??1);
    verdict=updateRound(game,p,s).verdict;
    if (!verdict && p===taps[i]) {
      verdict=tapRound(game,p,s);
      i++;
    }
  }
  return {verdict,precise:verdict==='win' && game.perfect(p,s),s};
}

test('all three moon targets and all six mirrored showers can be read and allow 150 ms of drift',()=>{
  const moons=new Set(), routes=new Set();
  for(const n of [15,32]) {
    const {game,duration}=campaignStages[n-1];
    for(let seed=0;seed<512;seed++) {
      const s=start(n,seed), plan=game.demo(s);
      if(n===15) {
        moons.add(s.phase);
        assert.ok(game.instruction(s).includes(['月牙','半月','满月'][s.phase]));
        assert.ok(s.target-s.width>0 && s.target+s.width<1);
      } else {
        routes.add([s.direction,...s.turns].join('/'));
        assert.equal(game.lessonSteps(s).length,plan.length);
        let direction=s.direction;
        for(let i=0;i<2;i++) {
          const dx=s.drops[i+1].x-s.drops[i].x;
          assert.ok(Math.abs(dx)>=31,'neighbouring clouds stay distinct');
          if(s.turns.includes(i)) direction*=-1;
          assert.equal(Math.sign(dx),direction);
        }
      }
      assert.ok(play(game,s,plan).precise,game.id+' '+seed);
      for(let i=0;i<plan.length;i++) for(const ms of [-150,150]) {
        const shifted=[...plan];
        shifted[i]+=ms/duration;
        assert.equal(play(game,s,shifted).verdict,'win',game.id+' '+seed);
      }
    }
  }
  assert.equal(moons.size,3);
  assert.equal(routes.size,6);
});

test('a moon stopped short can still be topped up, while starting too late gives useful advice',()=>{
  const {game}=campaignStages[14];
  for(const seed of [0,2,3]) {
    const s=start(15,seed), total=s.target/s.rate, short=total/4;
    const result=play(game,s,[0.06,0.06+short,0.18+short,0.18+total]);
    assert.equal(result.verdict,'win');
    assert.ok(result.precise);
    const late=play(game,s,[0.96]);
    assert.equal(late.verdict,'lose');
    assert.match(game.retryHint(late.s,1),/早点接通/);
  }
});

test('a missed shower names the drop and teaches the canopy signs even when the next route flips',()=>{
  const {game}=campaignStages[31];
  const left=start(32,3), right=start(32,0);
  assert.ok(left.drops[1].x<left.drops[0].x && right.drops[1].x>right.drops[0].x);
  assert.ok(left.turns.includes(0) && !right.turns.includes(0));
  for(const seed of [3,0,1,4]) {
    const s=start(32,seed);
    const wrong=s.turns.includes(0)?[]:[s.drops[0].born+25/180+0.043];
    const result=play(game,s,wrong);
    assert.equal(result.verdict,'lose');
    assert.equal(game.retryHint(result.s,1),'第二滴漏了。看伞，双竖线等，双箭头点一下');
    // Seed 3 calls for a turn after drop one. Repeating that tap on
    // seed 0 loses, although following the canopy wins both showers.
    const next=start(32,seed);
    for(let tick=0;tick<=1200&&!next.verdict;tick+=6) {
      const p=tick/1200;
      if(!game.step(p,next) && game.guideReady(p,next)) game.tap(p,next);
    }
    assert.equal(next.verdict,'win');
  }
});

test('ranked moon and umbrella keep their original charge range and two-turn pattern',()=>{
  const stage=campaignStages[14], base=stage.chapter.games.find(g=>g.id===stage.game.id);
  const moon=sprintGamePresentation(base,stage);
  const rain=weekTwoGames.find(g=>g.id==='w2-rain');
  for(let seed=0;seed<128;seed++) {
    const s=moon.create(roundRandom(moon.id,seed),stage);
    assert.equal(s.phase,undefined);
    assert.ok(Math.abs(s.target-0.54)<=0.037);
    const shower=rain.create(roundRandom(rain.id,seed));
    assert.equal(shower.turns,undefined);
    assert.equal(rain.demo(shower).length,2);
  }
});
