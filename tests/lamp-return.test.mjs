import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,playTap} from '../pages/index/round-runtime.js';

const {game,duration,tier}=campaignStages[17];
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{duration,tier});
const covered=(s,t)=>s.reveal+t*(s.open-s.reveal);

function picture(s,p,view={}) {
  const ops=[];
  const ctx=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>{
    ops.push([k,k==='fillRect'?o.fillStyle:o.strokeStyle,...args]);
  })});
  game.draw(ctx,p,s,view);
  return ops;
}

test('the reading underline returns to the first socket and settles before a tap is accepted',()=>{
  const s=make(0),before=picture(s,s.reveal-1e-6),after=picture(s,s.open);
  const [, ,lastX,,lastW]=before.find(([op,,x,y])=>op==='fillRect' && y===69);
  const [, ,firstX,firstY,firstW,firstH]=after.find(([op])=>op==='strokeRect');
  let center=lastX+lastW/2;
  for(let i=0;i<100;i++){
    const p=covered(s,i/100),frame=picture(s,p);
    assert.ok(frame.every(([op])=>op==='fillRect'),'no exposed bulb or live frame');
    const marks=frame.filter(([,ink])=>ink==='#ffffff');
    assert.equal(marks.length,1);
    const [, ,x,y,w,h]=marks[0];
    assert.ok(x+w/2<=center && x+w/2>=firstX+firstW/2);
    if(i===0) assert.equal(x+w/2,center);
    center=x+w/2;
    if(i>=75) {
      assert.deepEqual([x,w],[firstX,firstW]);
      assert.ok(y<=firstY+firstH && y+h>=firstY+firstH);
    }
  }
  const prior=[...s.answer];
  assert.equal(playTap(game,s.open-1e-6,s,null).ignored,true);
  assert.deepEqual(s.answer,prior);
  assert.equal(playTap(game,s.open,s,null).ignored,false);
  assert.equal(s.answer[0],!prior[0]);
});

test('all hidden patterns share the same return path, including retries, redraws and reduced motion',()=>{
  const base=make(0),rest=picture(base,covered(base,.97)),variants=new Set();
  for(let seed=0;seed<96;seed++){
    const s=make(seed),snapshot=structuredClone(s);
    variants.add(game.replayVariant(s));
    for(const t of [.999,.06,.5,0,.8,.5]){
      const p=covered(s,t);
      assert.deepEqual(picture(s,p,{coaching:true}),picture(base,covered(base,t)));
      assert.deepEqual(picture(s,p,{reducedMotion:true}),rest);
      assert.equal(game.hint(p,s),'盖住了，等第一盏');
    }
    assert.deepEqual(s,snapshot);
  }
  assert.equal(variants.size,6);
});
