import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';

const game=campaignStages[25].game;
const start=seed=>game.create(roundRandom(game.id,seed));

function marks(draw) {
  const rects=[];
  const point=(x,y)=>assert.ok(x>=0 && x<=344 && y>=0 && y<=91,`${x}, ${y}`);
  draw({
    beginPath(){},stroke(){},moveTo:point,lineTo:point,
    strokeRect(x,y,w,h){point(x,y);point(x+w,y+h);},
    fillRect(x,y,w,h){point(x,y);point(x+w,y+h);rects.push({x,y,w,h});},
  });
  return rects;
}

test('the star countdown shrinks and disappears while an ordinary turn is still safe',()=>{
  const s=start(2);
  const width=delay=>{
    const p=s.travel+delay;
    updateRound(game,p,s);
    let radius;
    const c=new Proxy({moveTo(x,y){if(x===172 && y>16 && y<22)radius=24-y;}},{get:(o,k)=>o[k]??(()=>{})});
    game.draw(c,p,s);
    return radius;
  };
  const first=width(.01),last=width(.09);
  assert.ok(first>last && last>0);
  assert.equal(width(.16),undefined);
  tapRound(game,s.travel+.16,s);
  assert.equal(updateRound(game,1,s).verdict,'win');
  assert.equal(game.perfect(1,s),false);
});

test('only a clean turn lifts the actual batch, one moustache rotor at a time',()=>{
  for(let seed=0;seed<128;seed++) for(const clean of [false,true]) {
    const s=start(seed);
    tapRound(game,s.travel+(clean ? .05 : .16),s);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),clean);
    if(seed>2) continue;
    const before=structuredClone(s),counts=new Set();
    for(let i=0;i<=90;i++) {
      const rects=marks(c=>game.outcome(c,i/90,s,true,1));
      counts.add(rects.filter(r=>r.w===2 && r.h===9).length);
    }
    assert.deepEqual([...counts],clean?Array.from({length:seed+3},(_,i)=>i):[0]);
    assert.deepEqual(s,before);
  }
});

test('ordinary batches puff one heart per dumpling and the flying batch keeps clear skies',()=>{
  for(const seed of [0,1,2]) for(const clean of [false,true]) {
    const s=start(seed);
    tapRound(game,s.travel+(clean ? .05 : .16),s);
    assert.equal(updateRound(game,1,s).verdict,'win');
    const hearts=(t,reducedMotion=false)=>{
      let line;
      const found=[];
      const c=new Proxy({
        moveTo(x,y){line=[[x,y]]},lineTo(x,y){line.push([x,y])},
        stroke(){
          if(line.length===7 && line[0][1]<25 && line[0][0]===line[6][0] &&
            line[0][1]===line[6][1] && line[2][1]===line[4][1]) found.push(line);
        },
      },{get:(o,k)=>o[k]??(()=>{})});
      game.outcome(c,t,s,true,1,{reducedMotion});
      return found;
    };
    assert.deepEqual(hearts(0),[]);
    const end=hearts(1);
    assert.equal(end.length,clean?0:seed+2);
    assert.deepEqual(hearts(0,true),end);
    if(!clean) assert.equal(hearts(.49).length,1);
  }
});
