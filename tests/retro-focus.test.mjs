import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

// Read only the screen or the actual disc, never the scan index, sound,
// hint text or the hidden schedule. A solid white disc is a thick ring
// whose stroke reaches the centre. Star pixels must cut into white.
function signal(g,s,p,reducedMotion) {
  let ready=false,star=false;
  const ctx=new Proxy({
    fillRect(x,y,w,h) {
      if(this.fillStyle==='#ffffff' && x===127 && y===17 && w===90 && h===33) ready=true;
      if(this.fillStyle==='#080808' && w===13 && h===1) star=true;
    },
    arc(x,y,r) {
      if(this.strokeStyle==='#ffffff' && this.lineWidth===22 && y===40 && r===11) ready=true;
    }
  },{get:(obj,k)=>obj[k]??(()=>{})});
  g.draw(ctx,p,s,{reducedMotion});
  return {ready,star};
}

for(const number of [11,12]) {
  const {game:g,tier,duration}=weekOneStages[number-1];
  test(g.id+' can be cleared by watching one object every 90 ms and reacting 180 ms later',()=>{
    for(let seed=0;seed<128;seed++) for(const retry of [false,true]) {
      const s=createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
      const boot=400+(seed%4)*75;
      assert.deepEqual(signal(g,s,0,false),{ready:false,star:false});
      assert.equal(tapRound(g,boot/duration,s),null);
      let seen=false,waited=false,won=false;
      for(let ms=boot+90;ms+180<duration;ms+=90) {
        const p=ms/duration;
        assert.equal(updateRound(g,p,s).verdict,null);
        const {ready,star}=signal(g,s,p,seed%2===0);
        if(!ready) {
          assert.equal(star,false);
          if(seen) waited=true;
          continue;
        }
        seen=true;
        if(retry && !waited) continue;
        assert.equal(star,!retry);
        const at=(ms+180)/duration;
        assert.equal(tapRound(g,at,s),'win');
        assert.equal(g.perfect(at,s),!retry);
        won=true;
        break;
      }
      assert.ok(won,'seed '+seed);
    }
  });
}

test('a premature second press removes the bonus from the object but still leaves the next ordinary opening',()=>{
  for(const {game:g,tier,duration} of weekOneStages.slice(10,12)) {
    const s=createRoundState(g,roundRandom(g.id,7),{tier,duration});
    const [a,b]=g.demo(s);
    tapRound(g,a,s);
    assert.equal(tapRound(g,a+.01,s),null);
    assert.deepEqual(signal(g,s,b,false),{ready:true,star:false});
    assert.equal(tapRound(g,b,s),'win');
    assert.equal(g.perfect(b,s),false);
  }
});
