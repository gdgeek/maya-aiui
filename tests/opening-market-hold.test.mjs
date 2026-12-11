import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,chapters,sprintGamePresentation} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound,updateRound} from '../pages/index/round-runtime.js';

const gate=campaignStages[13].game;
const market=campaignStages.slice(20,26).map(stage=>stage.game);
const make=(g,seed=0)=>g.create(roundRandom(g.id,seed));

test('the first match never reveals whether the second gate repeats',()=>{
  for(let seed=0;seed<24;seed++) {
    const t=make(gate,seed);
    if(!t.startsAligned) tapRound(gate,.1,t);
    assert.equal(gate.handsOff(.1,t),false);
    updateRound(gate,t.gates[0],t);
    assert.equal(gate.handsOff(t.gates[0],t),t.repeatRoute);
  }
});

test('ranked gates and the full ranked market keep their own clocks',()=>{
  const base=chapters.flatMap(c=>c.games).find(g=>g.id===gate.id);
  assert.equal(sprintGamePresentation(base,campaignStages[13]).handsOff,undefined);
  for(const game of weekTwoGames) assert.equal(game.handsOff,undefined,game.id);
});

test('all six market openings keep the deadline through intermediate taps and rest through the final motion',()=>{
  for(const g of market) for(let seed=0;seed<32;seed++) {
    const s=make(g,seed), taps=g.demo(s);
    assert.equal(g.handsOff(0,s),false,g.id);
    for(const [i,p] of taps.entries()) {
      assert.equal(updateRound(g,p,s).verdict,null);
      assert.equal(tapRound(g,p,s),null);
      assert.equal(g.handsOff(p,s),i===taps.length-1,g.id);
    }
    for(let p=taps.at(-1)+.005;p<1;p+=.005) {
      if(updateRound(g,p,s).verdict) break;
      assert.equal(g.handsOff(p,s),true,g.id);
    }
    assert.equal(s.verdict,'win',g.id);
  }
});

test('keep the deadline for the slipping cup, missed swing, wrong grill face and short dough turn',()=>{
  const [,cloth,lamp,,grill,dough]=market;
  const cup=make(cloth);
  cloth.tap(.1,cup);
  const slip=.1+cup.reachTime+.31;
  cloth.tap(slip,cup);
  assert.ok(cup.catchCup);
  assert.equal(cloth.handsOff(slip,cup),false);
  cloth.tap(slip,cup);
  assert.equal(cloth.handsOff(slip,cup),true);

  const swing=make(lamp);
  lamp.tap(.05,swing);
  assert.equal(lamp.handsOff(.05,swing),false);

  const meat=make(grill),[flip]=grill.demo(meat);
  grill.tap(flip,meat);
  assert.equal(grill.handsOff(flip,meat),true);
  grill.tap(flip+.01,meat);
  assert.equal(grill.handsOff(flip+.01,meat),false);

  const pin=make(dough);
  dough.tap(.04,pin);
  assert.ok(pin.brake!=null);
  assert.equal(dough.handsOff(.04,pin),false);
});
