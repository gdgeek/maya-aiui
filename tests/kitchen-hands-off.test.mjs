import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const games=weekTwoStages.slice(6,-1).map(stage=>stage.game);
const start=(game,seed)=>game.create(roundRandom(game.id,seed));

test('market clocks stay through intermediate presses and retire for the final animation',()=>{
  for(const g of games) {
    assert.equal(weekTwoGames.find(game=>game.id===g.id).handsOff,undefined);
    for(let seed=0;seed<32;seed++) {
      const s=start(g,seed), taps=g.demo(structuredClone(s)).slice();
      const label=g.id+' '+seed;
      let quiet=false;
      const check=p=>{
        const rainPending=g.id==='w2-rain' && s.drops.filter(d=>d.status==='shielded').length<2;
        const done=g.handsOff(p,s);
        assert.equal(done,!taps.length && !rainPending,label+' at '+p);
        if(quiet) assert.equal(done,true,label);
        quiet=done;
      };
      check(0);
      for(let i=1;i<=240 && !s.verdict;i++) {
        const p=i/240;
        while(taps.length && taps[0]<=p) {
          const at=taps.shift();
          g.tap(at,s);
          check(at);
        }
        if(!g.step(p,s)) check(p);
      }
      assert.equal(s.verdict,'win',label);
      assert.ok(quiet,label);
    }
  }
});

test('a recoverable miss keeps the clock, even while another press is temporarily blocked',()=>{
  for(const id of ['w2-mosquito','w2-bubble','w2-carton']) {
    const g=games.find(game=>game.id===id);
    let s;
    for(let seed=0;seed<32;seed++) {
      s=start(g,seed);
      if(id!=='w2-carton' || s.peek!=null) break;
    }
    const at=id==='w2-carton'?s.peek:0;
    g.tap(at,s);
    assert.equal(g.handsOff(at,s),false,id);
    const next=id==='w2-mosquito'?s.passes[1]:g.demo(structuredClone(s))[0];
    g.tap(next,s);
    assert.equal(g.handsOff(next,s),true,id);
    assert.equal(g.step(1,s),'win',id);
  }
});

test('a weak second gust still needs another press, even with only one candle left',()=>{
  const g=games.find(game=>game.id==='w2-label'), s=start(g,0);
  const [first,last]=g.demo(s), weak=(first+last)/2;
  g.tap(first,s);
  g.tap(weak,s);
  assert.equal(s.lit.filter(Boolean).length,1);
  assert.equal(g.handsOff(weak,s),false);
  g.tap(last,s);
  assert.equal(g.handsOff(last,s),true);
  assert.equal(g.step(1,s),'win');
});

test('rain keeps the timer on a wrong turn even after two centred catches',()=>{
  const g=games.find(game=>game.id==='w2-rain');
  for(let seed=0;seed<32;seed++) {
    const s=start(g,seed);
    if(!s.turns.includes(1)) continue;
    const taps=g.demo(s);
    for(const at of taps) g.tap(at,s);
    const p=taps.at(-1);
    assert.ok(g.handsOff(p,s));
    g.tap(p+.005,s);
    assert.equal(g.handsOff(p+.005,s),false);
    return;
  }
  assert.fail('expected a last-drop turn');
});
