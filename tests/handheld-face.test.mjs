import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';
import {roundRandom} from '../pages/index/round-order.js';
import {quiet} from '../pages/index/catalog-art.js';

const {game,tier,duration}=weekOneStages[10];
const fresh=seed=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
function trace(paint) {
  const marks=[];
  paint(new Proxy({},{
    get:(o,k)=>o[k]??((...args)=>marks.push([k,...args])),
    set(o,k,v){ marks.push([k,v]);o[k]=v;return true; }
  }));
  return marks;
}
const live=(s,p)=>trace(c=>game.draw(c,p,s));
const end=(s,at,t,win,still=false)=>trace(c=>game.outcome(c,t,s,win,at,{reducedMotion:still}));
const starts=(marks,x)=>marks.find(([op,a])=>op==='moveTo' && a===x);

test('boot and the last closed eyelids anticipate the true opening at every sleep depth',()=>{
  const depths=new Set();
  for(let seed=0;seed<32;seed++){
    const s=fresh(seed), boot=.14;
    depths.add(s.confirmDelay);
    const idle=live(s,0);
    assert.deepEqual(idle[0],['strokeStyle',quiet]);
    tapRound(game,boot,s);
    const at=ms=>boot+(s.confirmDelay+ms)/duration;
    assert.ok(starts(live(s,boot),152)[2]<starts(idle,152)[2]);
    for(const offset of [0,2200]){
      assert.ok(starts(live(s,at(offset-1)),152)[2]<starts(live(s,at(offset-230)),152)[2]);
      assert.equal(tapRound(game,at(offset-1),structuredClone(s)),null);
      assert.equal(tapRound(game,at(offset),structuredClone(s)),'win');
    }
    const grin=ms=>live(s,at(ms)).find(([op,,y])=>op==='moveTo' && y===36)[1];
    assert.ok(grin(0)<grin(300) && grin(300)<grin(501));
    assert.equal(grin(501),grin(2200));
  }
  assert.equal(depths.size,3);
});

test('the battery starts on the exact accepted face, including a rescued or late wake',()=>{
  for(const seed of [0,1,3]) for(const offset of [130,680,2200,2500]){
    const s=fresh(seed), boot=.1;
    tapRound(game,boot,s);
    if(offset===2500) tapRound(game,boot+.01,s);
    const at=boot+(s.confirmDelay+offset)/duration;
    const saved=live(s,at);
    assert.equal(tapRound(game,at,s),'win');
    const copy=structuredClone(s);
    assert.deepEqual(end(s,at,0,true),saved);
    assert.notDeepEqual(end(s,at,.16,true),saved);
    assert.deepEqual(end(s,at,0,true,true),end(s,at,1,true));
    assert.deepEqual(s,copy);
  }
  const s=fresh(0);
  tapRound(game,.1,s);
  assert.deepEqual(end(s,1,0,false,true),end(s,1,1,false));
});

test('the correction shows an attainable face on late boots, clipped wakes and missed naps',()=>{
  for(const kind of ['late','clipped','early','later nap']) {
    const s=fresh(1);
    const boot=kind==='late'?.98:kind==='clipped'?1-(s.confirmDelay+60)/duration:.1;
    tapRound(game,boot,s);
    if(kind==='early') tapRound(game,boot+.01,s);
    const before=structuredClone(s);
    assert.deepEqual(end(s,1,0,false),live(s,s.sleepTap??1));
    const last=end(s,1,1,false);
    const white=last.some(([op,x,y,w,h])=>op==='fillRect'&&x===127&&y===17&&w===90&&h===33);
    const stars=last.some(([op,x,y,w,h])=>op==='fillRect'&&x===152&&y===31&&w===13&&h===1);
    assert.equal(white,kind!=='late',kind);
    assert.equal(stars,kind==='clipped',kind);
    assert.deepEqual(s,before);
  }
});
