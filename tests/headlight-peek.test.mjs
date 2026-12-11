import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';
import {bright,middle} from '../pages/index/catalog-art.js';

const {game:g,tier,duration}=weekOneStages[4];
const make=seed=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});

function face(s,p,reducedMotion=false) {
  const lamps=[],lids=[];
  const c=new Proxy({
    arc(x,y,r) {
      if(y===46 && r===15) lamps.push([x,this.fillStyle]);
    },
    fillRect(x,y,w,h) {
      if(w===30 && y===31) lids.push([x+15,h]);
    }
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(c,p,s,{reducedMotion});
  return {lamps,lids};
}

test('each false start only peeks in grey, with a steady half-open lid in reduced motion',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), before=structuredClone(s);
    for(const [i,at] of s.decoys.entries()) {
      const right=i?!s.winkRight:s.winkRight, x=right?194:150;
      for(const dt of [-.06,0,.06]) {
        assert.deepEqual(face(s,at+dt),{lamps:[[x,middle]],lids:[[x,dt?10:8]]});
        assert.deepEqual(face(s,at+dt,true),{lamps:[[x,middle]],lids:[[x,9]]});
        assert.equal(tapRound(g,at+dt,structuredClone(s)),'lose');
        assert.ok(g.retryHint(s,at+dt).includes(right?'右灯':'左灯'));
      }
    }
    assert.deepEqual(s,before);
  }
});

test('only a playable launch lights both round eyes white, including the ordinary window',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    for(let tick=0;tick<=120;tick++) {
      const p=tick/120, {lamps,lids}=face(s,p);
      const win=tapRound(g,p,structuredClone(s))==='win';
      assert.deepEqual(lamps.filter(([,color])=>color===bright),win?[[150,bright],[194,bright]]:[]);
      if(win) assert.deepEqual(lids,[]);
    }
  }
});

test('both wink counts have two rhythms and looking for the two white eyes works across all four',t=>{
  const routes=new Set();
  let counted=0;
  for(let seed=0;seed<512;seed++){
    const s=make(seed);
    routes.add(s.decoys.join('/'));
    const fixed=s.decoys.length===1 ? .43 : .67;
    if(tapRound(g,fixed,structuredClone(s))==='win') counted++;
    for(const p of [...s.decoys.map(at=>at-.065),s.center-s.width]){
      const marks=[];
      const c=new Proxy({arc(x,y,r){if(x===172 && y===55) marks.push(r)}},
        {get:(o,k)=>o[k]??(()=>{})});
      g.draw(c,p-.025,s);
      assert.equal(marks.length,1);
      assert.equal(face(s,p-.025).lamps.length,0);
    }
    const clock=5200;
    let ms=0;
    while(ms<clock && face(s,ms/clock,seed%2===0).lamps.filter(([,color])=>color===bright).length!==2) ms+=95;
    for(const delay of [180,650]) {
      const p=(ms+delay)/clock, r=structuredClone(s);
      assert.equal(tapRound(g,p,r),'win');
      assert.equal(g.perfect(p,r),delay===180);
    }
  }
  assert.equal(routes.size,4);
  assert.ok(counted<512);
  t.diagnostic('Timing from the number of peeks alone won '+counted+'/512');
});
