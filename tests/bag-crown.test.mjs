import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const bag=campaignStages[29].game;
const ranked=weekTwoGames.find(g=>g.id===bag.id);
const make=g=>g.create(roundRandom(g.id,0));

function frame(g,s,end,still=false){
  const before=structuredClone(s),ops=[];
  const c=new Proxy({},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))});
  if(end==null) g.draw(c,0,s);
  else g.outcome(c,end,s,s.verdict==='win',1,{reducedMotion:still});
  assert.deepEqual(s,before);
  return ops;
}

test('the three pearls unfold on the bag after the paper hat leaves, on both ordinary and musical endings',()=>{
  for(const precise of [false,true]) {
    const s=make(bag),[a,b,c]=bag.demo(s);
    for(const at of [a,b+(precise?0:.06),c]) bag.tap(at,s);
    assert.equal(bag.step(1,s),'win');
    assert.equal(bag.perfect(1,s),precise);
    for(const pearlCrown of ['long','short']) {
      const dressed={...s,pearlCrown};
      assert.deepEqual(frame(bag,dressed,.46),frame(bag,s,.46));
      const final=frame(bag,dressed,1);
      assert.deepEqual(frame(bag,dressed,0,true),final);
      const beads=final.filter(([op,,,r])=>op==='arc' && r===4.5).map(([,x,y])=>[x,y]);
      const side=pearlCrown==='long'?9:15;
      assert.deepEqual(beads,[[196,side],[212,6],[228,side]]);
      for(let i=49;i<=78;i++) {
        const u=(i/100-.48)/.30;
        const rising=frame(bag,dressed,i/100).filter(([op,x,y,r])=>op==='arc' && Math.abs(x-212)<=17 && y<25 && Math.abs(r-4.5*u)<1e-8);
        assert.equal(rising.length,3);
        for(const [,,y,r] of rising) assert.ok(y-r>=0 && y+r<25);
      }
    }
  }
});

test('a crown cannot give a clue during play, appear on a miss or enter ranked play',()=>{
  for(const g of [bag,ranked]) {
    const s=make(g);
    assert.deepEqual(frame(g,{...s,pearlCrown:'long'}),frame(g,s));
    g.step(1,s);
    for(const t of [0,.55,1]) assert.deepEqual(frame(g,{...s,pearlCrown:'short'},t),frame(g,s,t));
  }
  const s=make(ranked);
  for(const p of ranked.demo(s)) ranked.tap(p,s);
  assert.equal(ranked.step(1,s),'win');
  assert.deepEqual(frame(ranked,{...s,pearlCrown:'long'},1),frame(ranked,s,1));
});

test('the same folded slip opens into four animal hats on ordinary and precise wins',()=>{
  for(const precise of [false,true]) {
    const hats=new Set();
    for(const seed of [0,1,10,11]) {
      const s=bag.create(roundRandom(bag.id,seed)),[a,b,c]=bag.demo(s);
      bag.tap(a,s);
      if(!precise) bag.tap(a+.01,s);
      bag.tap(b,s);
      bag.tap(c,s);
      assert.equal(bag.step(1,s),'win');
      assert.equal(bag.perfect(1,s),precise);
      const result=frame(bag,s,1);
      assert.deepEqual(frame(bag,s,.25,true),result);
      const hat=ops=>{
        const i=ops.findIndex(([op,,,w,h])=>op==='fillRect' && w===38 && h===12);
        assert.ok(i>=0);
        // Keep only the hat. The musical notes also vary with the folds.
        return ops.slice(i).filter(([op,x,y])=>['moveTo','lineTo','arc','fillRect'].includes(op) && x<68 && y<21);
      };
      const shape=hat(result);
      assert.ok(shape.length>5);
      assert.ok(shape.every(([,x,y])=>x>0 && y>=1));
      hats.add(JSON.stringify(shape));
      const moving=hat(frame(bag,s,.81));
      if(s.leaks.some(rate=>rate>.2)) assert.notDeepEqual(moving,shape);
    }
    assert.equal(hats.size,4);
  }
});
