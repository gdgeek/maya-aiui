import test from 'node:test';
import assert from 'node:assert/strict';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,playTap} from '../pages/index/round-runtime.js';
import {confirmDelay} from '../pages/index/chapter-machines.js';

function picture(game,s,p,reducedMotion) {
  const ops=[], before=structuredClone(s);
  const c=new Proxy({},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))});
  game.draw(c,p,s,{focusPlay:true,reducedMotion,duration:s.duration});
  assert.deepEqual(s,before);
  return (...head)=>ops.some(row=>head.every((x,i)=>row[i]===x));
}

for(const n of [12,13]) test('early contact stays on the '+(n===12?'disc':'lock')+' until the playable sign takes over',()=>{
  const {game,tier,duration}=weekOneStages[n-1],layouts=new Set();
  const disc=n===12;
  for(let seed=0;seed<64;seed++) for(const still of [false,true]) {
    const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
    const [first]=game.demo(s), at=ms=>first+ms/duration;
    const delay=s.confirmDelay??confirmDelay;
    // Sample just inside a disc slot so normalization cannot round
    // its start back into the preceding slot.
    const ready=at(delay+(disc?s.target*s.dwell+.01:0));
    const early=at(delay-20);
    layouts.add(disc?s.target:delay);
    const waiting=p=>{
      const has=picture(game,s,p,still);
      return disc ? has('lineTo',167,36) && has('lineTo',177,36)
        : has('fillRect',166,39,4,11) && has('fillRect',174,39,4,11);
    };
    playTap(game,first,s,null);
    assert.equal(waiting(early),false);
    assert.ok(playTap(game,early,s,null).ignored);
    assert.equal(waiting(early-1/duration),false);
    assert.ok(waiting(early));
    assert.ok(waiting(early+10/duration));
    if(disc && s.target) {
      assert.equal(waiting(early+301/duration),false);
      assert.equal(s.discKnock,null);
      assert.ok(playTap(game,ready-100/duration,s,null).ignored);
      assert.ok(waiting(ready-100/duration));
    }
    assert.equal(waiting(ready),false);
    const has=picture(game,JSON.parse(JSON.stringify(s)),ready,still);
    assert.ok(disc?has('arc',172,40,11):has('lineTo',183,30));
    assert.equal(playTap(game,ready,s,null).verdict,'win');
    assert.equal(game.perfect(ready,s),false);
  }
  assert.equal(layouts.size,disc?3:2);
});
