import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';
import {roundRandom} from '../pages/index/round-order.js';

const turns=[64,224,332,436,560,656,748,844,940,1032];
function at(tick) {
  const s=game.create(roundRandom(game.id,52));
  for(const t of turns) if(t<=tick) game.tap(t/120,s);
  game.step(tick/120,s);
  return s;
}

// Read the lit diamond outlines above the actual portrait. Ignore the next
// target on the board, which stays visible even during the reward.
function frame(s,view={}) {
  let rack=false,card=false,head=null,path=[];
  const stones=[];
  const ctx=new Proxy({
    drawImage(_,x,y,w){head=[x+w/2,y];},
    fillRect(x,y,w,h){
      if(x===330 && y===25 && w===12 && h===43) rack=true;
      if(w===22 && h===20 && this.fillStyle==='#ffffff') card=true;
    },
    beginPath(){path=[];},
    moveTo(x,y){path.push([x,y]);}, lineTo(x,y){path.push([x,y]);},
    fill(){
      if(!head || path.length!==5) return;
      const [[x,y],[a,b],[d,e],[f,h],[i,j]]=path;
      if(a===x+2 && b===y-3 && d===x+8 && e===b && f===x+10 && h===y && i===x+5 && j===y+6 && j<=head[1]+1)
        stones.push([Math.round(i-head[0]),Math.round(j-head[1])]);
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,0,s,{focusPlay:true,avatar:{},...view});
  assert.ok(head);
  return {rack,card,stones};
}

test('nine actual catches build three sets on the helmet, including after a spring and a restore',()=>{
  for(const [i,t] of [249,358,461,584,682,769,868,962,1057].entries()){
    const s=at(t),saved=structuredClone(s);
    assert.equal(s.gems,i+1);
    const relative=[ [0],[-6,6],[-12,0,12] ][i%3];
    const picture=frame(s,{reducedMotion:true});
    assert.equal(picture.rack,false);
    assert.deepEqual(picture.stones.map(([x])=>x),relative);
    assert.ok(picture.stones.every(([,y])=>y===-1));
    assert.deepEqual(frame(JSON.parse(JSON.stringify(s)),{reducedMotion:true}),picture);
    assert.deepEqual(s,saved);
  }
});

test('the third catch folds into one jewel, while a turn or lesson keeps the action clear',()=>{
  assert.deepEqual(frame(at(491)).stones.map(([x])=>x),[-6,0,6]);
  assert.deepEqual(frame(at(505)).stones,[[0,1]]);
  assert.deepEqual(frame(at(461),{lessonMark:'wait'}).stones,[[0,1]]);
  assert.equal(frame(at(249),{focusPlay:false}).rack,true);
  const s=at(249);
  s.direction*=-1;
  assert.match(game.focusHint(s),/回转/);
  assert.deepEqual(frame(s),{rack:false,card:true,stones:[]});
});
