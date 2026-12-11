import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {bright,middle} from '../pages/index/night-market-common.js';

const game=weekTwoStages[8].game;
function badge(g,s,p,view) {
  const x=172, widths=[], arrows=[];
  const ctx=new Proxy({
    fillRect(left,y,width,height) {
      if(y!==59 || height!==4 || this.fillStyle!==middle) return;
      assert.ok(Math.abs(left+16-x)<1e-8);
      assert.ok(width>0 && width<=32);
      widths.push(width);
    },
    moveTo(left,y) {
      if(y===34 && this.lineWidth===3.5 && Math.abs(left-x)<11) arrows.push(this.strokeStyle);
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(ctx,p,s,view);
  assert.ok(widths.length<=1);
  if(arrows.length!==2) return;
  if(widths.length) {
    assert.equal(arrows.length,2);
    assert.ok(arrows.every(color=>color!==bright));
  }
  return widths[0];
}

test('the pearl line contracts over each real precision window, even after a frame skip',()=>{
  const variants=new Set();
  for(let seed=0;seed<32;seed++) for(const duration of [game.duration,8100]) {
    const s=game.create(roundRandom(game.id,seed),{duration});
    variants.add(game.replayVariant(s));
    assert.equal(badge(game,s,0,{cue:null}),undefined);
    game.tap(0,s);
    for(let i=1;i<(s.thick?3:2);i++) {
      const start=s.release;
      game.step(start-.002,s);
      assert.equal(badge(game,s,start-.002),undefined);
      for(const [delay,width] of [[0,32],[.0425,16],[.084999,32*.000001/.085],[.085001,undefined]]) {
        const copy=structuredClone(s),p=start+delay;
        game.step(p,copy);
        const before=structuredClone(copy),actual=badge(game,copy,p);
        assert.deepEqual(copy,before);
        if(width) assert.ok(Math.abs(actual-width)<.001);
        else assert.equal(actual,undefined);
        // Complete each branch. The single arrow still clears the cup,
        // but only a push inside the bright window keeps the precision stamp.
        game.tap(p,copy);
        if(!copy.rollingIn) game.tap(copy.release+.02,copy);
        assert.equal(game.step(1,copy),'win');
        assert.equal(game.perfect(1,copy),!!width);
      }
      game.tap(start+.04,s);
    }
    assert.ok(s.rollingIn);
    assert.equal(badge(game,s,s.lastTap),undefined);
  }
  assert.equal(variants.size,4);
});

test('the ranked straw keeps its original arrow presentation',()=>{
  const ranked=weekTwoGames.find(g=>g.id===game.id);
  const s=ranked.create(roundRandom(ranked.id,6));
  const [first,second]=ranked.demo(s);
  ranked.tap(first,s);
  ranked.step(second,s);
  assert.equal(badge(ranked,s,second),undefined);
});
