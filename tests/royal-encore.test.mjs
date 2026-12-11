import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound,updateRound} from '../pages/index/round-runtime.js';

function round(n,seed,ranked=false) {
  const stage=campaignStages[n-1];
  const raw=stage.chapter.games.find(g=>g.id===stage.game.id);
  const g=ranked?sprintGamePresentation(raw,stage):stage.game;
  const s=g.create(roundRandom(g.id,seed),stage);
  s.duration=stage.duration;
  return {g,s};
}

function draw(fn) {
  const ops=[];
  fn(new Proxy({}, {get:(o,key)=>o[key]??((...args)=>{
    assert.ok(args.every(Number.isFinite),String(key));
    ops.push([key,...args]);
  })}));
  return ops;
}
const contains=(ops,...args)=>ops.some(op=>op.length===args.length && args.every((v,i)=>Math.abs(v-op[i])<1e-6 || v===op[i]));

test('only a jewel hit recruits the other two lids, each waving in the direction of the real crown',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++){
    const {g,s}=round(16,seed), ordinary=structuredClone(s);
    routes.add([s.swap,s.target].join('/'));
    const at=g.demo(s)[0], late=at+.3*(1-s.open)/s.size;
    assert.equal(tapRound(g,at,s),'win');
    assert.equal(tapRound(g,late,ordinary),'win');
    assert.ok(g.perfect(at,s));
    assert.ok(!g.perfect(late,ordinary));
    const saved=structuredClone(s);
    const win=draw(c=>g.outcome(c,1,s,true,at));
    const normal=draw(c=>g.outcome(c,1,ordinary,true,late));
    const miss=draw(c=>g.outcome(c,1,s,false,at));
    const lenses=ops=>ops.filter(([op,,,r])=>op==='arc' && r===5.5).map(([,x,y])=>[x,y]);
    const x=100+s.target*85;
    assert.deepEqual(lenses(normal),[[x-9,43],[x+9,43]]);
    assert.deepEqual(lenses(draw(c=>g.outcome(c,.35,ordinary,true,late))),[]);
    const lifted=lenses(draw(c=>g.outcome(c,.4,ordinary,true,late)));
    assert.equal(lifted.length,2);
    assert.ok(lifted.every(([,y])=>y>53));
    for(const other of [win,miss]) assert.deepEqual(lenses(other),[]);
    assert.deepEqual(draw(c=>g.outcome(c,.2,ordinary,true,late,{reducedMotion:true})),normal);
    for(let i=0;i<3;i++) {
      if(i===s.target) continue;
      const d=Math.sign(s.target-i), pole=100+i*85-d*35;
      assert.ok(contains(win,'lineTo',pole+d*19,16));
      for(const other of [normal,miss]) assert.ok(!contains(other,'lineTo',pole+d*19,16));
    }
    assert.deepEqual(s,saved);
  }
  assert.equal(routes.size,9);
});

test('badge disguise follows the changed slot, flips for a swap and becomes a heart only on a genuine claim',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++){
    const {g,s}=round(17,seed), variant=g.replayVariant(s);
    seen.add(variant);
    const at=g.demo(s)[0]??1;
    assert.equal(s.truth?tapRound(g,at,s):updateRound(g,at,s).verdict,'win');
    const saved=structuredClone(s);
    const win=draw(c=>g.outcome(c,1,s,true,at));
    const miss=draw(c=>g.outcome(c,1,s,false,at));
    const mark=variant==='same'?['fillRect',165.2,3.6,13.6,3.4]:
      variant==='swap'?['lineTo',172,29]:['lineTo',variant==='left'?132:212,79];
    assert.ok(contains(win,...mark),variant);
    assert.ok(!contains(miss,...mark));
    assert.deepEqual(s,saved);
  }
  assert.equal(seen.size,4);
});

test('each visible badge gets one reading beat, absent during the turn, decision and ranked round',()=>{
  const {g,s}=round(17,1);
  for(const [p,x] of [[.25,129],[.75,179]]) {
    assert.ok(contains(draw(c=>g.draw(c,p*s.reveal,s)),'fillRect',x,71,36,3));
  }
  const ranked=round(17,1,true);
  for(const ops of [draw(c=>g.draw(c,s.reveal,s)),draw(c=>g.draw(c,s.checkAt,s)),
    draw(c=>ranked.g.draw(c,ranked.s.reveal/4,ranked.s))]){
    assert.ok(!ops.some(([op,,y,w])=>op==='fillRect' && y===71 && w===36));
  }
});
