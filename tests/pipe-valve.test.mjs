import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {bright} from '../pages/index/catalog-art.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game,duration,tier}=weekOneStages[7];
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{duration,tier,roundSeed:seed});

function valve(s,ms,view) {
  const marks=[];
  const c=new Proxy({
    moveTo(x,y){
      if(this.lineWidth!==2.5 || Math.abs(Math.hypot(x-172,y-40)-2)>1e-8) return;
      const angle=Math.atan2(y-40,x-172);
      if(angle) marks.push(angle);
      marks.push(this.strokeStyle===bright?'turn':'last');
    },
    lineTo(x,y){
      if(x===181 && y===34) marks.push('stop');
    },
    fillRect(x,y,w,h){
      if(x===172-w/2 && y===40 && h===1) marks.push(w===18?'star':'tail');
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(c,ms/duration,s,view);
  return marks;
}

test('the dark valve follows a quarter turn in place, with no delayed or reduced-motion spin',()=>{
  const s=make(3);
  assert.deepEqual(valve(s,0),['turn']);
  tapRound(game,600/duration,s);
  const before=structuredClone(s);
  for(const ms of [0,55,110,165]) {
    const [angle,action]=valve(s,600+ms);
    assert.equal(action,'turn');
    assert.ok(Math.abs(angle+Math.PI/2*(1-ms/220)**2)<1e-8);
    assert.deepEqual(valve(s,600+ms,{reducedMotion:true}),['turn']);
  }
  assert.deepEqual(valve(s,840),['turn']);
  assert.deepEqual(s,before);
});

test('watching just the arrow, full star and check suffices on all twelve bends',()=>{
  const routes=new Set(),seen=new Set();
  for(let seed=0;seed<512;seed++) {
    const s=make(seed);
    routes.add(game.replayVariant(s));
    for(let ms=0;ms<duration;ms+=95) {
      const actions=valve(s,ms).filter(m=>typeof m==='string');
      assert.equal(actions.length,1);
      const [action]=actions;
      seen.add(action);
      if(action==='stop') break;
      if(action==='turn' || action==='star') {
        ms+=180;
        tapRound(game,ms/duration,s);
      }
    }
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.ok(game.perfect(1,s));
  }
  assert.equal(routes.size,12);
  assert.deepEqual([...seen].sort(),['last','star','stop','tail','turn']);
});
