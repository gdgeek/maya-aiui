import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

// A player watching the object needs only its change from outline to
// solid white. Read filled silhouettes, never the hint or solution.
function read(game,p,s,reducedMotion) {
  const fills=[];
  let path=[];
  const ctx=new Proxy({
    beginPath(){path=[];},
    moveTo(x,y){path.push([x,y]);},
    lineTo(x,y){path.push([x,y]);},
    fill(){fills.push({color:this.fillStyle,path});}
  },{get:(o,key)=>o[key]??(()=>{})});
  game.draw(ctx,p,s,{reducedMotion});
  const rim=game.id==='w2-bowls';
  const body=fills.find(({color,path:a})=>color==='#ffffff' && (rim
    ? a.length===7 && a[0][1]>=52 && a[0][1]===a[5][1]
    : a.length===7 && a[0][1]===43 && a[2][1]===25));
  if(!body) return {ready:false,star:false};
  const xs=body.path.map(([x])=>x),ys=body.path.map(([,y])=>y);
  const star=fills.some(({color,path:a})=>color==='#080808' && a.length===9 &&
    a.every(([x,y])=>x>=Math.min(...xs)&&x<=Math.max(...xs)&&y>=Math.min(...ys)&&y<=Math.max(...ys)));
  return {ready:true,star};
}

for(const n of [31,32]) test('stage '+n+' can be cleared by the bright silhouette alone, including mirrored and reduced-motion rounds',()=>{
  const {game:g,duration}=campaignStages[n-1];
  for(let seed=0;seed<64;seed++) {
    const s=g.create(roundRandom(g.id,seed),{duration});
    let due;
    // Look every 70 ms and allow another 140 ms to release the temple.
    for(let ms=0;ms<=duration&&!s.verdict;ms+=70) {
      const p=ms/duration;
      if(g.step(p,s)) break;
      const {ready,star}=read(g,p,s,seed%2===0);
      assert.equal(n===31?ready:star,g.readyCue(p,s));
      if(ready && due==null) due=ms+140;
      if(ms===due) {
        g.tap(p,s);
        assert.equal(read(g,p,s,false).ready,false,'the command clears on the contact frame');
        due=undefined;
      }
    }
    assert.equal(s.verdict,'win',n+' seed '+seed);
  }
});

test('waiting for the black star inside the receiving bowl earns two centred catches',()=>{
  const {game:g,duration}=campaignStages[30];
  for(let seed=0;seed<64;seed++) {
    const s=g.create(roundRandom(g.id,seed),{duration});
    for(let ms=0;ms<=duration&&!s.verdict;ms+=70) {
      const p=ms/duration;
      if(g.step(p,s)) break;
      if(read(g,p,s,false).star) g.tap(p,s);
    }
    assert.equal(s.verdict,'win');
    assert.ok(g.perfect(1,s));
  }
});
