import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';
import {roundRandom} from '../pages/index/round-order.js';

const start=seed=>game.create(roundRandom(game.id,seed));
function picture(s,view={}) {
  let card,lesson,from;
  const arrows=[];
  const c=new Proxy({
    fillRect(x,y,w,h) {
      if(this.fillStyle==='#ffffff' && w===22 && h===20) card=[x+11,y+10];
    },
    arc(x,y,r){if(r===11) lesson=[x,y]},
    moveTo(x,y){from=[x,y]},
    lineTo(x,y){
      if(from && from[1]===y && Math.abs(x-from[0])===10) arrows.push([(x+from[0])/2,y]);
      from=[x,y];
    }
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(c,0,s,{focusPlay:true,...view});
  return {card,lesson,arrows};
}

test('near the right wall the card travels with the duck and becomes its arrow at the same point',()=>{
  const s=start(47);
  for(const t of [88,190,286,385,478,559,652,841,937,1024,1189,1276,1351,1441,1525,1615,1699,1780,1864,1951,2020,2107,2179,2263])
    game.tap(t/120,s);
  let last;
  for(const t of [2421,2424,2425]){
    game.step(t/120,s);
    const saved=structuredClone(s);
    const {card}=picture(s);
    assert.ok(card && card[0]<s.x);
    if(last) assert.ok(Math.abs(last[0]-card[0])<5);
    assert.deepEqual(picture(s,{reducedMotion:true,avatar:{}}).card,card);
    assert.deepEqual(picture(s,{lessonMark:'route',lessonDirection:'left'}).lesson,card);
    assert.deepEqual(s,saved);
    last=card;
  }
  game.tap(2425/120,s);
  const {card,arrows}=picture(s);
  assert.equal(card,undefined);
  assert.deepEqual(arrows.at(-1),last);
  assert.deepEqual(picture(s,{lessonMark:'route',lessonDirection:'left'}).lesson,last);
});

test('turn prompts do not jump across the runner during continuous decisions on either wall',t=>{
  const walls=new Set();
  let prompts=0;
  for(let seed=0;seed<18;seed++){
    const s=start(seed);
    let old,due=Infinity;
    for(let tick=0;tick<20000 && !s.ended && s.floor<80;tick+=3){
      if(tick>=due) {game.tap(due/120,s);due=Infinity}
      game.step(tick/120,s);
      const {card}=picture(s);
      if(card){
        assert.ok(card[0]>=94 && card[0]<=320);
        if(s.x<119 || s.x>295) walls.add(Math.sign(s.x-207));
        if(!old){prompts++;due=tick+22}
        else assert.ok(Math.abs(old[0]-card[0])<25,[seed,tick]);
      }
      old=card;
    }
  }
  assert.equal(walls.size,2);
  assert.ok(prompts>1000);
  t.diagnostic(prompts+' continuous prompts checked every 25 ms');
});

test('the direction arrow keeps a dark edge over white planks, without a second turn sign',()=>{
  const s=start(47);
  const directions=new Set();
  for(const t of [88,190,286,385]) {
    game.tap(t/120,s);
    directions.add(s.direction);
    for(const view of [{},{avatar:{},reducedMotion:true}]) {
      const strokes=[];
      let points;
      const c=new Proxy({
        moveTo(x,y){points=[x,y]},
        lineTo(x,y){points?.push(x,y)},
        stroke(){strokes.push([this.strokeStyle,this.lineWidth,points])}
      },{get:(o,k)=>o[k]??(()=>{})});
      game.draw(c,0,s,{focusPlay:true,...view});
      const [back,tip,line,head]=strokes.slice(-4);
      assert.deepEqual(back,['#080808',5,line[2]]);
      assert.deepEqual(tip,['#080808',5,head[2]]);
      assert.deepEqual(line.slice(0,2),['#ffffff',2]);
      assert.deepEqual(head.slice(0,2),['#ffffff',2]);
      assert.equal(line[2][2]-line[2][0],10*s.direction);
      assert.deepEqual(head[2].slice(2,4),line[2].slice(2,4));
      assert.equal(picture(s,view).card,undefined);
    }
  }
  assert.equal(directions.size,2);
});
