import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const rice=weekTwoStages[6].game, ranked=weekTwoGames.find(g=>g.id===rice.id);
function cheers(g,s,t,still=false) {
  const eyes=[],hands=[];
  let points=[];
  const c=new Proxy({
    moveTo(x,y){points=[[x,y]]},
    lineTo(x,y){points.push([x,y])},
    fill(){if(this.fillStyle==='#080808' && points.length===9) eyes.push(points[0][0])},
    stroke(){if(this.strokeStyle==='#ffffff' && this.lineWidth===3 && points.length===3 &&
      points[0][1]===57 && points[2][1]===37) hands.push(Math.sign(points[1][0]-points[0][0]))},
  },{get:(o,k)=>o[k]??(()=>{})});
  g.outcome(c,t,s,true,1,{reducedMotion:still});
  return {eyes,hands};
}

test('only a two-star treat earns heart eyes and both guests raise the hand facing the actual payer',()=>{
  const directions=new Set(), none={eyes:[],hands:[]};
  for(let seed=0;seed<32;seed++) {
    const s=rice.create(roundRandom(rice.id,seed));
    for(const p of rice.demo(s)) rice.tap(p,s);
    assert.ok(rice.timeout(s) && rice.perfect(1,s));
    const d=s.cuts[0]===0?-1:1;
    directions.add(d);
    assert.deepEqual(cheers(rice,s,.6),none);
    assert.equal(cheers(rice,s,.8).eyes.length,2);
    const end=cheers(rice,s,1);
    assert.equal(end.eyes.length,4);
    assert.deepEqual(end.hands,[d,d]);
    assert.deepEqual(cheers(rice,s,0,true),end);
    assert.deepEqual(cheers(rice,{...s,taps:3},1),none);
    const r=ranked.create(roundRandom(ranked.id,seed));
    for(const p of ranked.demo(r)) ranked.tap(p,r);
    assert.ok(ranked.timeout(r));
    assert.deepEqual(cheers(ranked,r,1),none);
  }
  assert.equal(directions.size,2);
});
