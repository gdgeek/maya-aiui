import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound,updateRound} from '../pages/index/round-runtime.js';

const game=weekTwoStages[3].game, ranked=weekTwoGames.find(g=>g.id===game.id);
const start=(seed,g=game)=>g.create(roundRandom(g.id,seed));
function paint(draw) {
  const marks=[];
  draw(new Proxy({},{
    get:(o,k)=>o[k]??((...args)=>marks.push([k,...args])),
    set(o,k,v){marks.push([k,v]);o[k]=v;return true},
  }));
  return marks;
}
const lit=marks=>marks.some(([op,,y,w,h])=>op==='fillRect' && y===66 && w===30 && h===13);
const angle=marks=>{
  const i=marks.findIndex(([op,x,y])=>op==='moveTo' && x===43 && y===69);
  const [,x,y]=marks[i+1];
  return Math.atan2(y-65,x-52);
};
const round=marks=>marks.map(row=>row.map(v=>typeof v==='number'?Math.round(v*1e6)/1e6:v));

test('the cap correction is a real ordinary catch on the same layout, after a timeout or a bad launch',()=>{
  for(let seed=0;seed<64;seed++) {
    const initial=start(seed);
    const live=p=>paint(c=>game.draw(c,p,initial));
    const a=angle(live(0)), b=angle(live(initial.sweep/2));
    for(const at of [null,.04,initial.restart+.04]) {
      const s=structuredClone(initial);
      if(at!=null) tapRound(game,at,s);
      assert.equal(updateRound(game,1,s).verdict,'lose');
      const before=structuredClone(s);
      const result=(t,state=s,still=false)=>paint(c=>game.outcome(c,t,state,false,1,{resultMarked:true,reducedMotion:still}));
      assert.equal(lit(result(0)),false);
      const cue=result(1);
      assert.ok(lit(cue));
      assert.deepEqual(result(.5),cue);
      assert.deepEqual(result(0,JSON.parse(JSON.stringify(s)),true),cue);
      // Read the time back from the launcher, without knowing the lesson's search.
      const p=(angle(cue)-a)/(b-a)*initial.sweep/2;
      assert.deepEqual(round(cue),round(live(p)));
      const shot=structuredClone(initial);
      tapRound(game,p,shot);
      assert.equal(updateRound(game,1,shot).verdict,'win');
      assert.equal(game.perfect(1,shot),false);
      assert.deepEqual(s,before);
    }
  }
});

test('ranked cap misses keep their original trajectory',()=>{
  const s=start(0,ranked);
  tapRound(ranked,.04,s);
  assert.equal(updateRound(ranked,1,s).verdict,'lose');
  const live=paint(c=>ranked.draw(c,1,s));
  const end=paint(c=>ranked.outcome(c,1,s,false,1));
  assert.deepEqual(end.slice(0,live.length),live);
  assert.equal(lit(end),false);
});

test('a skipped opening keeps the sleeping bucket, a launched miss looks towards the cap',()=>{
  const sides=new Set();
  for(const at of [null,.02,.33]) {
    const s=start(0);
    if(at!=null) tapRound(game,at,s);
    assert.equal(updateRound(game,1,s).verdict,'lose');
    const frame=t=>paint(c=>game.outcome(c,t,s,false,1,{resultMarked:true}));
    const miss=frame(0);
    assert.deepEqual(frame(.3),miss);
    if(at==null) {
      assert.deepEqual(miss,paint(c=>game.draw(c,1,s)));
      continue;
    }
    const side=Math.sign(s.x-s.bucketX);
    sides.add(side);
    for(const d of [-1,1])
      assert.ok(miss.some(([op,x,y,w,h])=>op==='fillRect' && x===171+3*side+6*d && y===66 && w===3 && h===5));
  }
  assert.deepEqual(sides,new Set([-1,1]));
});
