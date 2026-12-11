import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound,updateRound} from '../pages/index/round-runtime.js';

const game=weekTwoStages[4].game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const start=(seed,g=game)=>g.create(roundRandom(g.id,seed));
function frame(g,s,t) {
  const before=structuredClone(s), marks=[];
  const ctx=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  if(t==null) g.draw(ctx,s.tick/1200,s);
  else g.outcome(ctx,t,s,true,s.tick/1200);
  assert.deepEqual(s,before);
  return marks;
}
const sparks=m=>m.filter(([op,x,y,w,h])=>op==='fillRect' && x>=146 && x+w<=159 && y>=34 && y<=50 && h===1);
const plates=m=>m.filter(([op,x,,w,h])=>op==='fillRect' && (x<100 || x>=246) && w===4 && [12,16,20].includes(h));

test('the single star mouth shrinks until precision ends, leaving the ordinary safe flip window open',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), [at]=game.demo(s);
    updateRound(game,at-.02,s);
    const early=sparks(frame(game,s));
    updateRound(game,at+.02,s);
    const late=sparks(frame(game,s));
    assert.ok(early.length>late.length && late.length>=9);
    for(const rows of [early,late]) assert.ok(rows.some(([,x,y,w])=>x===146 && y===42 && w===13));
    const tapped=structuredClone(s);
    tapRound(game,at+.02,tapped);
    assert.deepEqual(sparks(frame(game,tapped)),[]);
    updateRound(game,at+.15,s);
    assert.deepEqual(sparks(frame(game,s)),[]);
    assert.match(game.hint(at+.15,s),/翻一下/);
  }
});

test('only a precise parade lifts the skewer, with one, two or three pairs from the actual fire',()=>{
  const weights=new Set();
  for(let seed=0;seed<128;seed++) for(const late of [true,false]) {
    const s=start(seed), p=game.demo(s)[0]+(late ? .15 : 0);
    tapRound(game,p,s);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),!late);
    assert.deepEqual(plates(frame(game,s,.4)),[]);
    const low=plates(frame(game,s,.62)), high=plates(frame(game,s,1));
    assert.equal(high.length,late?0:2*(3-s.fire));
    assert.equal(low.length,high.length);
    if(late) continue;
    weights.add(high.length);
    high.forEach(([,x,y,w,h],i)=>{
      assert.ok(y>0 && y<low[i][2] && low[i][2]+h<=91);
      assert.ok((x>=82 && x+w<=98) || (x>=246 && x+w<=262));
    });
  }
  assert.deepEqual([...weights].sort(),[2,4,6]);
});

test('ranked cooking keeps its original gauge and finish',()=>{
  const s=start(0,ranked), [p]=ranked.demo(s);
  updateRound(ranked,p,s);
  assert.ok(frame(ranked,s).some(([op,x,y,w,h])=>op==='strokeRect' && x===42 && y===13 && w===51 && h===16));
  tapRound(ranked,p,s);
  assert.equal(updateRound(ranked,1,s).verdict,'win');
  assert.deepEqual(plates(frame(ranked,s,1)),[]);
});
