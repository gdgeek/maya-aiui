import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';

const {game,tier,duration}=weekOneStages[10];
function boot(seed,late=0) {
  const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
  const [a,b]=game.demo(s), at=b+late/duration;
  tapRound(game,a,s);
  assert.equal(tapRound(game,at,s),'win');
  return {s,at};
}

function frame({s,at},p,reducedMotion=false) {
  const bars=[],cells=[],bills=[];
  const c=new Proxy({fillRect(x,y,w,h) {
    if(w===9 && h===14) bars.push([x+w/2,y+h/2]);
    if(w===14 && h===18) cells.push([x+w/2,y+h/2]);
    if(w===8 && h===5) bills.push([x,y]);
  }},{get:(o,k)=>o[k]??(()=>{})});
  game.outcome(c,p,s,true,at,{reducedMotion});
  return {bars,cells,bills};
}

test('each missing charge starts in its own slot, hatches on contact and bounces under the screen',()=>{
  const run=boot(0), before=structuredClone(run);
  for(const [i,t] of [.31,.47,.63].entries()) {
    const source=frame(run,t-.001).bars.at(-1);
    assert.deepEqual(frame(run,t).cells[i],source);
    const falling=frame(run,t+.12);
    assert.ok(falling.cells[i][1]>source[1]);
    assert.equal(falling.bills.length,i);
    assert.equal(frame(run,t+.18).bills.length,i+1);
    assert.ok(frame(run,t+.235).cells[i][1]<frame(run,1).cells[i][1]);
  }
  assert.deepEqual(frame(run,1).cells,[[203,70],[172,70],[141,70]]);
  assert.deepEqual(run,before);
});

test('still review shows the settled family and ordinary wins keep all three plain batteries',()=>{
  for(const seed of [0,1,3]) for(const late of [0,500]) {
    const run=boot(seed,late), end=frame(run,1);
    assert.deepEqual(frame(run,.04,true),end);
    assert.equal(end.bills.length,late?0:[540,1250,1960].indexOf(run.s.confirmDelay)+1);
  }
});
