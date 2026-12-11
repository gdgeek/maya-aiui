import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const gate=weekTwoStages[12].game, sign=weekTwoStages[13].game;
const fresh=(g,seed)=>g.create(roundRandom(g.id,seed));
function frame(g,s,end,p=s.tick/1200) {
  const before=structuredClone(s),ops=[];
  const c=new Proxy({},{get:(_,name)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([name,...args]);
  }});
  if(end==null) g.draw(c,p,s);
  else g.outcome(c,end,s,true,p);
  assert.deepEqual(before,s);
  return ops;
}
function win(g,seed,extra=0) {
  const s=fresh(g,seed),taps=g.demo(s);
  taps[taps.length-1]+=extra;
  for(const p of taps) g.tap(p,s);
  assert.equal(g.step(1,s),'win');
  assert.equal(g.perfect(1,s),!extra);
  return s;
}
const has=(ops,...mark)=>ops.some(op=>mark.every((v,i)=>op[i]===v));
const duck=ops=>has(ops,'fillRect',119,19,56,53);
const faces=ops=>ops.filter(([op,,,r])=>op==='arc'&&r===17).length;

test('the gate conducts only a precise band and dresses like the actual lead guest',()=>{
  const leaders=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=win(gate,seed),pace=s.paces[0],ops=frame(gate,s,1);
    leaders.add(pace);
    assert.ok(duck(ops));
    assert.equal(has(ops,'fillRect',136,4,22,8),pace===1);
    assert.equal(has(ops,'fillRect',119,21,56,5),pace>1);
    assert.equal(has(ops,'moveTo',141,7),pace<1);
    assert.ok(!duck(frame(gate,win(gate,seed,.04),1)));
  }
  assert.equal(leaders.size,3);
});

test('the original mascot takes over the sign in pairs only after a clean first pass',()=>{
  const homes=new Map();
  for(let seed=0;seed<128;seed++) {
    const s=win(sign,seed),ops=frame(sign,s,1);
    assert.equal(s.home,sign.replayVariant(fresh(sign,seed)));
    assert.deepEqual([.3,.53,1].map(t=>faces(frame(sign,s,t))),[1,3,5]);
    assert.equal(faces(frame(sign,win(sign,seed,.5),1)),1);
    const pose=JSON.stringify(ops);
    if(homes.has(s.home)) assert.equal(homes.get(s.home),pose);
    homes.set(s.home,pose);
  }
  assert.equal(new Set(homes.values()).size,3);
});

test('the gate star and inverted face end with their actual windows',()=>{
  const q=fresh(gate,0);
  gate.tap(.1,q);
  gate.step(gate.demo(fresh(gate,0))[1],q);
  assert.ok(has(frame(gate,q),'moveTo',150,5));
  gate.step(q.clearedAt+.056,q);
  assert.ok(!has(frame(gate,q),'moveTo',150,5));
  const s=fresh(sign,0),[a]=sign.demo(s);
  for(const p of [a,a+.5]) {
    sign.step(p,s);
    assert.ok(has(frame(sign,s,null,p),'fillRect',165,36,3,4));
    assert.equal(has(frame(sign,s,null,p),'moveTo',172,41),p===a);
    sign.step(p+.06,s);
    assert.ok(!has(frame(sign,s,null,p+.06),'fillRect',165,36,3,4));
  }
});

test('ranked wins keep their original crowd and sign',()=>{
  for(const g of weekTwoGames.filter(g=>[gate.id,sign.id].includes(g.id))) {
    const ops=frame(g,win(g,0),1);
    assert.ok(!duck(ops));
    assert.equal(faces(ops),0);
  }
});
