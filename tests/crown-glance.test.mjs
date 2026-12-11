import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[15],g=stage.game;
const make=seed=>g.create(roundRandom(g.id,seed),stage);

// Read the drawing inside one lid. Never inspect the hidden crown, the
// permutation, the target or the caption to decide where to look next.
function picture(s,p,still=false) {
  const eyes=[],pupils=[],closed=[],jewels=[],crowns=[];
  const ctx=new Proxy({
    moveTo(x,y){this.start=[x,y];},
    fill(){
      if(this.fillStyle==='#090909' && this.start[1]===38) jewels.push(this.start[0]+9);
    },
    fillRect(x,y,w,h){
      if(w===30 && h===3) crowns.push(x+15);
      if(w===12 && h===7) eyes.push([x+6,y]);
      if(w===5 && h===5) pupils.push([x+2.5,y]);
      if(w===8 && h===2 && this.fillStyle==='#666666') closed.push(x+4);
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(ctx,p,s,{reducedMotion:still});
  return {eyes,pupils,closed,jewels,crowns};
}

function direction(frame,x) {
  const looks=[];
  for(const dx of [-9,9]) {
    const eye=frame.eyes.find(([u])=>u===x+dx);
    if(!eye) {
      assert.ok(frame.closed.includes(x+dx));
      looks.push(0);
      continue;
    }
    const dot=frame.pupils.find(([u,y])=>Math.abs(u-eye[0])<4 && y===eye[1]+1);
    looks.push(Math.sign(dot[0]-eye[0]));
  }
  assert.equal(looks[0],looks[1]);
  return looks[0];
}

test('one gaze 190 ms before each exchange and the final jewel suffice on every route',()=>{
  const routes=new Set();
  for(let seed=0;seed<256;seed++){
    const s=make(seed),ms=campaignDuration(stage,0,0,s);
    let [x]=picture(s,0).crowns;
    routes.add([x,s.swap,s.swap2].join('/'));
    for(const at of [s.swapStart,s.swapStart2]){
      if(at==null) continue;
      const p=at-190/ms,view=picture(s,p);
      assert.deepEqual(view,picture(s,p,true));
      assert.equal(view.eyes.length,4);
      assert.equal(view.closed.length,2);
      x+=85*direction(view,x);
    }
    let won=false;
    for(let t=s.open*ms;t<ms;t+=95){
      const frame=picture(s,t/ms);
      assert.deepEqual(frame.eyes,[]);
      assert.deepEqual(frame.closed,[]);
      if(!frame.jewels.includes(x)) continue;
      const tap=(t+160)/ms;
      assert.equal(tapRound(g,tap,s),'win');
      assert.ok(g.perfect(tap,s));
      won=true;
      break;
    }
    assert.ok(won);
  }
  assert.equal(routes.size,21);
});

test('a double exchange closes every eye before the next pair looks, even when reversing',()=>{
  for(const seed of [13,32]){
    const s=make(seed);
    for(const at of [s.swapEnd,s.swapEnd+.01,s.swapEnd2]){
      const f=picture(s,at);
      assert.equal(f.closed.length,6);
      assert.deepEqual(f.eyes,[]);
    }
    const at=s.swapStart2-.01;
    assert.equal(direction(picture(s,at),185),seed===13?-1:1);
    assert.equal(tapRound(g,at,s),null);
    assert.equal(tapRound(g,at+.001,s),'lose','a glance is still observation time');
  }
});
