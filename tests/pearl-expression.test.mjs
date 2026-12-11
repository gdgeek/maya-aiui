import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const g=weekTwoStages[8].game;
const make=(seed,game=g)=>game.create(roundRandom(game.id,seed));

function eyes(s,p,still=false,game=g) {
  const x=172, lids=[], arrows=[], checks=[];
  const before=structuredClone(s);
  const c=new Proxy({
    fillRect(left,y,w,h) {
      if(w===6 && y+h===39 && Math.abs(left-x)<9) lids.push(h);
    },
    moveTo(left,y) {
      if(y===34 && this.lineWidth===3.5) arrows.push(Math.round(left-x));
      if(y===40 && this.lineWidth===3) checks.push(Math.round(left-x));
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(c,p,s,{reducedMotion:still});
  assert.deepEqual(s,before);
  return {lids,arrows,checks};
}

test('both pearl eyes anticipate actual release, point together only on the quick beat and yield to a check on the final push',()=>{
  let beats=0;
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    for(const p of g.demo(s)) {
      g.tap(p,s);
      if(s.rollingIn) {
        assert.deepEqual(eyes(s,p).checks,[-6]);
        continue;
      }
      beats++;
      const ready=s.release;
      for(const [ms,h] of [[360,2],[180,4],[10,6]]) {
        const at=ready-ms/s.duration;
        g.step(at,s);
        assert.deepEqual(eyes(s,at),{lids:[h,h],arrows:[],checks:[]});
        assert.deepEqual(eyes(s,at,true).lids,[2,2]);
      }
      g.step(ready,s);
      assert.equal(s.readyAt,ready);
      for(const still of [false,true]) assert.deepEqual(eyes(s,ready,still).arrows,[-8,2]);
      const late=structuredClone(s);
      g.step(ready+.086,late);
      assert.deepEqual(eyes(late,ready+.086).arrows,[-3]);
    }
    assert.equal(g.step(1,s),'win');
    assert.ok(g.perfect(1,s));
  }
  assert.ok(beats>128);
});

test('no false wake-up when the spring cannot reset in time, or in ranked play',()=>{
  const s=make(1);
  g.tap(.87,s);
  assert.equal(s.release,null);
  g.step(.99,s);
  assert.deepEqual(eyes(s,.99),{lids:[2,2],arrows:[],checks:[]});
  const ranked=weekTwoGames.find(game=>game.id===g.id), r=make(1,ranked);
  ranked.tap(.1,r);
  ranked.step(.2,r);
  assert.deepEqual(eyes(r,.2,false,ranked),{lids:[],arrows:[],checks:[]});
});

test('the fluent push has just one large arrow pair, on the pearl, while the recoil line drains',()=>{
  const s=make(1), [first,second]=g.demo(s);
  g.tap(first,s);
  const sample=(p,objectOnly)=>{
    g.step(p,s);
    const arrows=[],bars=[];
    const c=new Proxy({
      moveTo(x,y){if(this.lineWidth===3.5 || this.lineWidth===4) arrows.push(y)},
      fillRect(x,y,w,h){if(y===59 && h===4) bars.push(w)},
    },{get:(o,k)=>o[k]??(()=>{})});
    g.draw(c,p,s,{objectOnly});
    return {arrows:arrows.filter(y=>y===5 || y===34),bars};
  };
  const a=sample(s.release+.002,true), b=sample(second,true);
  for(const f of [a,b]) {
    assert.deepEqual(f.arrows,[34,34]);
    assert.equal(f.bars[0],32);
  }
  assert.ok(a.bars[1]>b.bars[1] && b.bars[1]>0);
  assert.deepEqual(sample(second,false).arrows,[34,34]);
});
