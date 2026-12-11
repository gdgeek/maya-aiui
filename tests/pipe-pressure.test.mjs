import test from 'node:test';
import assert from 'node:assert/strict';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game,duration,tier}=weekOneStages[7];
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{duration,tier,roundSeed:seed});

function joint(s,p) {
  const marks=[];
  game.draw(new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])}),p,s);
  const water=marks.find(([op,x,y,r])=>op==='arc' && x===172 && y===40 && r===14);
  return {
    // The horizontal chord of the filled segment moves up the joint.
    level:water?40+14*Math.sin(water[4]):null,
    arrow:marks.some(([op,x,y])=>op==='lineTo' && x===179 && y===43),
    star:marks.some(([op,x,y,w,h])=>op==='fillRect' && y===40 && x===172-w/2 && h===1),
  };
}

test('pressure rises beneath the usable arrow, then gives way to the actual scoring star',()=>{
  const s=make(6);
  tapRound(game,600/duration,s);
  let previous=55;
  for(let ms=705;ms<1664;ms+=40) {
    const p=ms/duration, {level,arrow,star}=joint(s,p);
    assert.ok(level!=null && level<previous && level>26 && arrow && !star);
    previous=level;
    const early=structuredClone(s);
    tapRound(game,p,early);
    assert.equal(updateRound(game,1,early).verdict,'win');
    assert.equal(game.perfect(1,early),false);
  }
  assert.ok(previous<29);
  const p=1664/duration;
  assert.deepEqual(joint(s,p),{level:null,arrow:false,star:true});
  tapRound(game,p,s);
  assert.equal(game.perfect(1,s),true);
  assert.deepEqual(joint(s,p),{level:null,arrow:false,star:false});
});

test('the joint only promises another pulse when the last turn can still earn precision',()=>{
  let late=0;
  for(let seed=0;seed<64;seed++) {
    const s=make(seed), plan=game.demo(s);
    for(const p of plan.slice(0,-1)) {
      assert.equal(joint(s,p).level,null);
      tapRound(game,p,s);
    }
    for(let i=Math.ceil((plan.at(-2)??0)*60);i<=60;i++) {
      const p=i/60, {level,arrow,star}=joint(s,p);
      assert.equal(level!=null,game.hint(p,s).includes('等星'));
      if(arrow && level==null) late++;
      assert.notEqual(arrow,star);
    }
    const p=plan.at(-1);
    for(let i=0;i<4;i++) tapRound(game,p+i*.01,s);
    assert.deepEqual(joint(s,p+.05),{level:null,arrow:true,star:false});
  }
  assert.ok(late>0);
});
