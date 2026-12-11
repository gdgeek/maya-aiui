import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {drawProp} from '../pages/index/catalog-art.js';

const stage=campaignStages[16],g=stage.game;
const icons=['star','fish','moon','cat'];
function trace(draw) {
  const ops=[];
  draw(new Proxy({},{
    set(o,k,v){ops.push([k,v]);o[k]=v;return true;},
    get:(o,k)=>o[k]??((...v)=>ops.push([k,...v])),
  }));
  return ops.map(row=>row.map(v=>typeof v==='number'?Math.round(v*1e6)/1e6:v));
}

test('the inspector blinks without signalling the answer and stays still in reduced motion',()=>{
  const s=g.create(roundRandom(g.id,8),stage);
  const draw=(t,state,still=false)=>trace(c=>g.draw(c,s.reveal+t*(s.checkAt-s.reveal),state,{reducedMotion:still}));
  const other={...s,truth:true,alternate:s.shown};
  assert.notDeepEqual(draw(.02,s),draw(.24,s));
  for(const t of [.02,.24,.5,.75,.999]) {
    assert.deepEqual(draw(t,s),draw(t,other));
    assert.deepEqual(draw(t,s,true),draw(.02,other,true));
    assert.ok(!draw(t,s).some(([op])=>op==='closePath'));
  }
});

test('success starts on the judged badge and compares only changed symbols inside that card',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++){
    const s=g.create(roundRandom(g.id,seed),stage);
    const at=g.demo(s)[0]??1;
    const result=(t,reducedMotion=false)=>trace(c=>g.outcome(c,t,s,true,at,{reducedMotion}));
    seen.add(g.replayVariant(s));
    assert.deepEqual(result(0),trace(c=>g.draw(c,at,s)));
    const end=result(1);
    assert.deepEqual(result(.07,true),end);
    for(const [op,x,y,w] of end){
      if(['moveTo','lineTo','fillRect','strokeRect'].includes(op)){
        assert.ok(x>=109 && x+(w||0)<=235);
        assert.ok(y>=0 && y<91);
      }
    }
    const contains=(mark,x,y,size,lit)=>assert.ok(JSON.stringify(end).includes(
      JSON.stringify(trace(c=>drawProp(c,icons[mark],x,y,size,lit))).slice(1,-1)));
    for(let i=0;i<2;i++){
      const x=i?212:132;
      if(s.shown[i]===s.alternate[i]) contains(s.shown[i],x,45,34,s.truth);
      else {
        contains(s.shown[i],x,29,28,false);
        contains(s.alternate[i],x,58,28,true);
      }
    }
  }
  assert.equal(seen.size,4);
});

test('a miss holds the seen card, never exposes the hidden face and unfolds only the changed columns',()=>{
  const variants=new Set();
  for(let seed=0;seed<64;seed++){
    const s=g.create(roundRandom(g.id,seed),stage), saved=structuredClone(s);
    variants.add(g.replayVariant(s));
    const miss=(at,t,state=s,reducedMotion=false)=>trace(c=>g.outcome(c,t,state,false,at,{reducedMotion}));
    for(const at of [s.reveal*.2,s.reveal+.5*(s.checkAt-s.reveal),s.checkAt,1]){
      assert.deepEqual(miss(at,.2),trace(c=>g.draw(c,at,s)));
      assert.deepEqual(miss(at,0,s,true),miss(at,1));
      if(at<s.checkAt){
        const other={...s,truth:!s.truth,alternate:s.alternate.map(x=>(x+1)%4)};
        for(const t of [0,.3,.7,1]) assert.deepEqual(miss(at,t),miss(at,t,other));
      }
    }
    if(!s.truth){
      const at=s.checkAt+.01, count=t=>miss(at,t).filter(([op])=>op==='closePath').length;
      assert.equal(count(.35),2);
      assert.equal(count(.52),2+s.shown.filter((v,i)=>v!==s.alternate[i]).length);
      assert.notDeepEqual(miss(at,.52),miss(at,1));
    }
    assert.deepEqual(s,saved);
  }
  assert.equal(variants.size,4);
});

test('the duck turns towards the altered stamp and the disguise passes underneath its comparison box',()=>{
  const sides=new Set();
  for(let seed=0;seed<128 && sides.size<2;seed++) {
    const s=g.create(roundRandom(g.id,seed),stage), variant=g.replayVariant(s);
    if(!['left','right'].includes(variant) || sides.has(variant)) continue;
    sides.add(variant);
    const side=variant==='left'?-1:1;
    const win=t=>trace(c=>g.outcome(c,t,s,true,1));
    for(let step=0;step<=44;step++) {
      const frame=win(.5+step/100);
      // The final stroke is the centre seam of the moving moustache.
      const start=frame.findLastIndex(([op])=>op==='moveTo');
      const seam=frame.slice(start).filter(([op])=>op==='moveTo'||op==='lineTo');
      assert.equal(seam.length,7);
      const x=seam[3][1];
      assert.ok((x-172)*side>=0 && Math.abs(x-172)<=40);
      if(x!==172) assert.ok(seam.every(([,u,y])=>y>=78));
    }
    for(const eye of [162,178]) assert.ok(win(1).some(([op,x,y,w,h])=>
      op==='fillRect' && x===eye+3*side && y===31 && w===5 && h===7));
  }
  assert.equal(sides.size,2);
});

test('one familiar wait sign replaces the downward marks on a false claim, including a swap',()=>{
  const variants=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=g.create(roundRandom(g.id,seed),stage);
    if(s.truth) continue;
    variants.add(g.replayVariant(s));
    const at=s.checkAt+.1;
    const miss=(ms,reducedMotion=false)=>trace(c=>g.outcome(c,ms/650,s,false,at,{reducedMotion}));
    const live=trace(c=>g.draw(c,at,s,{coaching:true}));
    const end=miss(650);
    assert.deepEqual(miss(0),trace(c=>g.draw(c,at,s)));
    assert.deepEqual(miss(390),end);
    assert.deepEqual(miss(449),end);
    assert.deepEqual(miss(0,true),end);
    for(const x of [166,174]) {
      const count=ops=>ops.filter(([op,a,y,w,h])=>op==='fillRect' && a===x && y===69 && w===4 && h===12).length;
      assert.equal(count(live),1);
      assert.equal(count(end),1);
      assert.equal(count(miss(160)),0);
    }
    assert.ok(!end.some(([op,x,y])=>op==='moveTo' && (x===141 || x===191) && y===40));
  }
  assert.deepEqual(variants,new Set(['left','right','swap']));
});
