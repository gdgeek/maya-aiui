import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';
import {roundRandom} from '../pages/index/round-order.js';

const start=()=>game.create(roundRandom(game.id,0));
function frame(s,view={}) {
  const pic={card:false,feet:[],miss:false};
  const c=new Proxy({fillRect(x,y,w,h) {
    if(w===22 && h===20 && this.fillStyle==='#ffffff') pic.card=true;
    if(w===10 && this.fillStyle==='#080808') {
      if(h===6) pic.feet.push(x+5);
      if(h===10) pic.miss=true;
    }
  }},{get:(o,k)=>o[k]??(()=>{})});
  game.draw(c,0,s,{focusPlay:true,...view});
  return pic;
}

test('turn and crystal cards yield directly to the new landing, never the opposite forecast',()=>{
  for(const tick of [250,268]) {
    const s=start();
    game.tap(88/120,s);
    game.step(tick/120,s);
    const before=structuredClone(s);
    const straight=frame(s,{focusPlay:false}).feet;
    assert.equal(straight.length,1);
    for(const view of [{},{avatar:{},reducedMotion:true}])
      assert.deepEqual(frame(s,view),{card:true,feet:[],miss:false});
    assert.deepEqual(s,before);
    game.tap(tick/120,s);
    const {card,feet}=frame(s);
    assert.equal(card,false);
    assert.equal(feet.length,1);
    assert.ok(Math.abs(feet[0]-straight[0])>20);
    game.step(300/120,s);
    assert.ok(Math.abs(feet[0]-s.landingX)<1e-7);
    assert.equal(s.gems,tick===268?1:0);
  }
});

test('even a predicted cross yields to a recoverable turn',()=>{
  const s=Object.assign(start(),{x:165,y:42,vy:5,grounded:null,floor:2,
    direction:-1,nextY:1e8,platforms:[{id:6,floor:3,x:170,width:60,y:65,type:'normal'}]});
  assert.equal(frame(s,{focusPlay:false}).miss,true);
  assert.deepEqual(frame(s),{card:true,feet:[],miss:false});
  game.tap(0,s);
  assert.equal(frame(s).feet.length,1);
});

test('a fast departure retires the last landing before pointing to the next one',()=>{
  const s=start();
  for(const t of [88,275,374,473,594,693]) game.tap(t/120,s);
  game.step(748/120,s);
  assert.equal(s.floor,7);
  assert.equal(s.grounded,null);
  const old=frame(s,{focusPlay:false}).feet;
  assert.equal(old.length,2);
  assert.ok(old.includes(s.landingX));
  assert.deepEqual(frame(s).feet,old.filter(x=>x!==s.landingX));
});
