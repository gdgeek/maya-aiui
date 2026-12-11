import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=weekTwoStages[15].game;

function frame(s,p,t,still=false) {
  const marks=[];
  const ctx=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([k,k==='fillRect'?o.fillStyle:o.strokeStyle,...args.map(v=>Math.round(v*1e6)/1e6)]);
  })});
  if(t==null) game.draw(ctx,p,s);
  else game.outcome(ctx,t,s,false,p,{resultMarked:true,reducedMotion:still});
  return marks;
}

// Compare the actual silhouette, fill and projected tip, independent of
// whether the courier is drawn before or after the landing.
function target(marks) {
  const i=marks.findIndex(([k,,x,y,w,h])=>k==='strokeRect' && y===62 && h===18);
  assert.ok(i>=0);
  return marks.slice(i,marks.findIndex((row,j)=>j>i && row[0]==='moveTo' && row[3]===61));
}
const tip=marks=>target(marks).find(([k,,,y])=>k==='lineTo' && y===57)[2];

test('a bridge miss holds the real landing, then rehearses the actual white block and star on the correct pass',()=>{
  for(let seed=0;seed<48;seed++) {
    const initial=game.create(roundRandom(game.id,seed));
    const first=game.demo(initial)[0], back=game.retryCue(first+.12,initial).at;
    const centre=target(frame(initial,first));
    assert.deepEqual(target(frame(initial,back)),centre);
    for(const [tap,forward] of [[first-.17,true],[first+.12,false],[back+.095,false],[null,false]]) {
      const s=structuredClone(initial);
      // The diner now catches one overlong attempt. A second press
      // before the plank comes back still misses at the real endpoint.
      if(tap===first+.12) game.tap(tap-.005,s);
      if(tap!=null) game.tap(tap,s);
      assert.equal(game.timeout(s),false);
      const before=structuredClone(s);
      const held=frame(s,1,0);
      assert.deepEqual(held,frame(s,1));
      assert.deepEqual(held,frame(s,1,.20));
      const cross=held.find(([op,,,y])=>op==='moveTo' && y===37);
      if(tap==null) {
        assert.equal(cross,undefined);
        assert.ok(tip(held)<61+s.gap);
      } else {
        // A late plank can still be falling at timeout. Mark its projected
        // endpoint, with only the empty gap shortened by the camera.
        const projected=61+s.gap+(s.reach-s.gap)*(s.reach<s.gap?.51:1);
        assert.ok(Math.abs(cross[2]+7-projected)<1e-5);
      }
      const a=tip(frame(s,1,.25)), b=tip(frame(s,1,.55)), last=frame(s,1,1);
      assert.ok(forward?a<b && b<tip(last):a>b && b>tip(last));
      assert.deepEqual(target(last),centre);
      assert.deepEqual(frame(s,1,0,true),last);
      const ordinary=frame(s,1,.56);
      assert.ok(ordinary.some(([op,color,,y,w,h])=>op==='fillRect' && color==='#ffffff' && y===62 && w===s.width && h===18));
      assert.ok(!ordinary.some(([op,,,y,w,h])=>op==='fillRect' && y===71 && w===20 && h===1));
      assert.deepEqual(frame(s,1,2),last);
      assert.deepEqual(frame(s,1,0),held);
      assert.deepEqual(s,before);
    }
  }
});
