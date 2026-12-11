import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

const pin=campaignStages[25].game, knife=campaignStages[26].game;
const start=(g,i)=>g.create(roundRandom(g.id,i));

function signs(g,s,p) {
  const strokes=[],blocks=[];
  const c=new Proxy({
    beginPath(){this.points=[];},
    moveTo(x,y){this.points.push([x,y]);},
    lineTo(x,y){this.points.push([x,y]);},
    stroke(){strokes.push(this.points);},
    fillRect(x,y,w,h){blocks.push([x,y,w,h,this.fillStyle]);}
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(c,p,s,{reducedMotion:true});
  return {blocks,strokes};
}

test('the same patch of rolling pin points either to resume or to turn, even after a saved brake',()=>{
  for(let i=0;i<64;i++) for(const brake of [false,true]) {
    const s=start(pin,i);
    if(brake) pin.tap(s.travel*.48,s);
    let acted=0;
    for(let t=s.tick/1200;t<1 && !s.verdict;t+=.018) {
      pin.step(t,s);
      const {blocks,strokes}=signs(pin,s,t);
      const lit=blocks.some(([x,y,w,h,c])=>x===172-14 && y===15 && w===28 && h===52 && c==='#ffffff');
      if(!lit) continue;
      const arrows=strokes.filter(a=>a.length===3 && a[0][1]===34 && a[1][1]===41);
      assert.equal(arrows.length,2);
      for(const a of arrows) {
        assert.equal(Math.sign(a[1][0]-a[0][0]),brake && !acted ? 1 : -1);
        assert.ok(a.every(([x])=>Math.abs(x-172)<14));
      }
      acted++;
      pin.tap(t,s);
    }
    assert.equal(acted,brake?2:1);
    assert.equal(s.verdict,'win');
    assert.equal(pin.perfect(1,s),!brake);
  }
});

test('watching the stationary blade alone clears both cuts and the optional return route',()=>{
  for(let i=0;i<64;i++) for(const skipFirst of [false,true]) {
    const s=start(knife,i);
    let passes=0,wasLit=false;
    // Observe at 60 Hz and react 150 ms after the blade turns white.
    let due=Infinity;
    for(let ms=0;ms<knife.duration && !s.verdict;ms+=1000/60) {
      const p=ms/knife.duration;
      knife.step(p,s);
      if(s.verdict) break;
      const {blocks,strokes}=signs(knife,s,p);
      assert.ok(strokes.some(a=>a.length===6 && a[0][0]===172 && a[5][0]===172));
      const lit=blocks.some(([x,y,w,h,color])=>x===169 && y===3 && w===6 && h===10 && color==='#ffffff');
      assert.equal(lit,knife.readyCue(p,s));
      if(lit && !wasLit && ++passes>(skipFirst?1:0)) due=ms+150;
      if(ms>=due-1e-7) {knife.tap(p,s);due=Infinity;}
      wasLit=lit;
    }
    assert.equal(s.verdict,'win',i+' '+skipFirst);
    assert.equal(s.taps,2);
    assert.equal(s.cuts[0]===1,s.fromRight!==skipFirst);
    assert.equal(knife.perfect(1,s),true);
  }
});
