import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound,updateRound} from '../pages/index/round-runtime.js';

const [cap,grill]=weekTwoStages.slice(3,5).map(stage=>stage.game);
const start=(g,seed)=>g.create(roundRandom(g.id,seed));
function frame(g,s,t,hit=true,reducedMotion=false) {
  const before=structuredClone(s), marks=[];
  const c=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  if(t==null) g.draw(c,.02,s);
  else g.outcome(c,t,s,hit,1,{reducedMotion});
  assert.deepEqual(s,before);
  return marks;
}

test('returning fans and crowns never change the live cue or miss drawing',()=>{
  for(const [g,props] of [[cap,{fanWind:0}],[grill,{crownStars:2}]]) {
    const s=start(g,7);
    assert.deepEqual(frame(g,s),frame(g,{...s,...props}));
    updateRound(g,1,s);
    assert.deepEqual(frame(g,s,1,false),frame(g,{...s,...props},1,false));
  }
});

test('the same side cheers after the cap lands, including both fans on a still night',()=>{
  for(let seed=0;seed<20;seed++) {
    const s=start(cap,seed);
    tapRound(cap,cap.demo(s)[0],s);
    assert.equal(updateRound(cap,1,s).verdict,'win');
    for(const fanWind of [-1,0,1]) {
      const withFans={...s,fanWind};
      assert.deepEqual(frame(cap,withFans,.3),frame(cap,s,.3));
      const sides=frame(cap,withFans,1)
        .filter(([op,,,w,h])=>op==='fillRect' && w===26 && h===14)
        .map(([,x])=>Math.sign(x+13-s.bucketX));
      assert.deepEqual(sides,fanWind?[fanWind]:[-1,1]);
    }
  }
});

test('a single skewer inherits the actual star count after the lift clears its head, even on a normal win',()=>{
  const fires=new Set();
  for(let seed=0;seed<20;seed++) for(const late of [0,.15]) {
    const s=start(grill,seed);
    fires.add(s.fire);
    tapRound(grill,grill.demo(s)[0]+late,s);
    assert.equal(updateRound(grill,1,s).verdict,'win');
    assert.equal(grill.perfect(1,s),!late);
    for(const crownStars of [1,2]) {
      const guest={...s,crownStars};
      const stars=t=>frame(grill,guest,t).filter(([op,x,y,w,h])=>
        op==='fillRect' && x>140 && x<164 && y<30 && w===2 && h===8);
      assert.equal(stars(.75).length,0);
      assert.equal(stars(1).length,crownStars);
    }
  }
  assert.equal(fires.size,3);
});

test('a rim catch turns the bucket into a rabbit hat after the real impact, with the same audience on either route',()=>{
  for(const precise of [false,true]) {
    const s=start(cap,0);
    tapRound(cap,cap.demo(s)[0]-(precise?0:.035),s);
    assert.equal(updateRound(cap,1,s).verdict,'win');
    assert.equal(cap.perfect(1,s),precise);
    for(const fanWind of [undefined,-1,0,1]) {
      const guest={...s,fanWind}, last=frame(cap,guest,1);
      assert.deepEqual(frame(cap,guest,.1,true,true),last);
      assert.deepEqual(frame(cap,guest,2),last);
      const paws=ops=>ops.filter(([op,,y,r])=>op==='arc' && y===52 && r===3).map(([,x])=>x-s.bucketX);
      assert.deepEqual(paws(frame(cap,guest,.5)),[]);
      assert.deepEqual(paws(last),precise?[]:[-13,13]);
      const fans=last.filter(([op,,,w,h])=>op==='fillRect' && w===26 && h===14);
      assert.deepEqual(fans.map(([,x])=>Math.sign(x+13-s.bucketX)),fanWind==null?[]:fanWind?[fanWind]:[-1,1]);
      assert.ok(frame(cap,guest,0).some(([op,x,y,r])=>op==='arc' && x===s.x && y===s.y && r===4));
    }
  }
});

test('the ordinary rope clears the dancers on all fires and either inherited crown, while precise cooks keep the bar',()=>{
  const fires=new Set();
  for(let seed=0;seed<20;seed++) for(const precise of [false,true]) {
    const s=start(grill,seed);
    if(fires.has(s.fire+'/'+precise)) continue;
    fires.add(s.fire+'/'+precise);
    tapRound(grill,grill.demo(s)[0]+(precise?0:.15),s);
    assert.equal(updateRound(grill,1,s).verdict,'win');
    for(const crownStars of [0,1,2]) {
      const guest={...s,crownStars}, last=frame(grill,guest,1);
      assert.deepEqual(frame(grill,guest,.15,true,true),last);
      const start=last.findIndex(([op,x,y])=>op==='moveTo' && x===74 && y===48);
      assert.equal(start>=0,!precise);
      if(precise) continue;
      const rope=last.slice(start,start+25);
      const feet=last.filter(([op,x,y])=>op==='lineTo' && y>=(crownStars?58:50) && y<=(crownStars?63:55) &&
        [98,126,138,166,178,206,218,246].includes(x));
      assert.equal(feet.length,8);
      for(const [,x,y] of feet) {
        const i=rope.findIndex(([,a])=>a>=x);
        assert.ok(Math.min(rope[i-1][2],rope[i][2])>y+2);
      }
    }
  }
  assert.equal(fires.size,6);
});
