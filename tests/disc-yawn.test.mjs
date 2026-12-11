import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';

const {game:g,duration,tier}=campaignStages[11];
const fresh=seed=>createRoundState(g,roundRandom(g.id,seed),{duration,tier,roundSeed:seed});
function face(s,ms,still=false) {
  const x=172;
  const out={eyes:0,beak:0,lit:false};
  const c=new Proxy({
    fillRect(a,b,w,h){if(a===x-9 && w===4 && b+h===37) out.eyes=h},
    lineTo(a,b){if(a===x && b>=48 && b<=54) out.beak=Math.round(b-48)},
    arc(a,b,r){if(a===x && b===40 && r===11 && this.lineWidth===22) out.lit=true},
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(c,s.firstTap+ms/duration,s,{reducedMotion:still});
  return out;
}

test('the disc yawns once per empty tray and wakes just before each real white window',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=fresh(seed),first=220+s.target*s.dwell;
    tapRound(g,.14,s);
    const before=structuredClone(s);
    for(const [start,n,span] of [[0,s.target,first],[first+s.dwell,s.slots-1,(s.slots-1)*s.dwell]]) {
      seen.add(n);
      const wake=Math.min(360,span*.75);
      let peaks=0,open=false;
      for(let ms=1;ms<span;ms+=20) {
        const f=face(s,start+ms);
        if(f.beak>=5 && !open) peaks++;
        open=f.beak>=5;
        assert.equal(f.lit,false);
        if(ms<span-wake) assert.equal(f.eyes,0);
      }
      assert.equal(peaks,n);
      assert.deepEqual(face(s,start+span-1),{eyes:8,beak:0,lit:false});
      assert.equal(face(s,start+span+1).lit,true);
      assert.equal(tapRound(g,s.firstTap+(start+span+1)/duration,structuredClone(s)),'win');
      for(const ms of [(span-wake)/2,span-1])
        assert.deepEqual(face(s,start+ms,true),{eyes:0,beak:0,lit:false});
    }
    assert.deepEqual(s,before);
  }
  assert.deepEqual([...seen].sort(),[0,1,2]);
});

test('a dark knock interrupts the yawn and an unreachable opening never wakes the duck',()=>{
  const s=fresh(12),first=220+s.target*s.dwell;
  tapRound(g,.14,s);
  assert.equal(face(s,375).beak,6);
  tapRound(g,s.firstTap+375/duration,s);
  assert.equal(face(s,375).beak,0);
  assert.equal(face(s,first-1).eyes,8);
  const late=fresh(12);
  tapRound(g,1-(first-10)/duration,late);
  for(const ms of [375,first-20]) assert.deepEqual(face(late,ms),{eyes:0,beak:0,lit:false});
});
