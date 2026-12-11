import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[12], {game,tier,duration}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
function trace(draw) {
  const ops=[];
  draw(new Proxy({}, {get:(o,k)=>o[k]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([k,...args]);
  })}));
  return ops;
}
const result=(s,p=1,view,g=game)=>trace(c=>g.outcome(c,p,s,true,1,view));
const labels=ops=>ops.filter(([op,,,w,h])=>op==='strokeRect' && w===46 && h===36).length;

test('only a clean first sparkle adds a third cartridge carrying the actual matched emblem',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) for(const offset of [0,.07]) {
    const s=make(seed), [a,b]=game.demo(s);
    seen.add(s.target+':'+game.replayVariant(s));
    assert.equal(tapRound(game,a+offset,s),null);
    assert.equal(tapRound(game,b+offset,s),'win');
    assert.equal(game.perfect(b+offset,s),!offset);
    const before=structuredClone(s), end=result(s);
    assert.equal(labels(end),offset?2:3);
    assert.equal(labels(result(s,.4)),2);
    assert.deepEqual(result(s,.1,{reducedMotion:true}),end);
    if(!offset) {
      const [name,x,y]=[['arc',0,33],['strokeRect',-10,23],['moveTo',0,21],['moveTo',0,20]][s.target];
      assert.ok(end.some(([op,a,b])=>op===name && a===x && b===y));
      assert.notDeepEqual(result(s,.7),end);
    }
    assert.deepEqual(s,before);
  }
  assert.equal(seen.size,16);
});

test('the central check arrives exactly when a second press works, even with reduced motion',()=>{
  const s=make(2), [lock]=game.demo(s);
  tapRound(game,lock,s);
  for(const ms of [s.confirmDelay-1,s.confirmDelay,s.confirmDelay+1]) {
    const at=lock+ms/duration;
    const ops=trace(c=>game.draw(c,at,s,{reducedMotion:true}));
    const check=ops.some(([op,x,y])=>op==='moveTo' && x===161 && y===39);
    assert.equal(check,ms>=s.confirmDelay);
    assert.equal(tapRound(game,at,structuredClone(s))==='win',check);
  }
});

test('ranked pairs retain their two original cartridges',()=>{
  const source=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(source,stage), s=make(1,ranked);
  assert.equal(s.springLatch,undefined);
  assert.equal(labels(result(s,1,undefined,ranked)),2);
});

test('the rewinding feed retraces real labels and turns its arrows on the same frame as the hint',()=>{
  const routes=new Set(), times=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=make(seed);
    times.add(game.demo(s)[0]);
    if(!s.rewind) continue;
    routes.add(s.rewind);
    assert.deepEqual(s.order.slice(s.rewind+1),s.order.slice(s.slot,s.rewind).reverse());
    const original=structuredClone(s);
    for(const reducedMotion of [true,false]) {
      const draw=p=>trace(c=>game.draw(c,p,s,{reducedMotion}));
      const turn=s.rewind/s.order.length;
      for(const p of [turn-.001,turn,turn+.001]) {
        const back=p>=turn;
        assert.equal(game.hint(p,s).includes('倒带'),back);
        const moves=draw(p);
        // A match takes precedence over the feed arrows, including the
        // last outward card on a late rewind.
        if(s.order[Math.floor(p*s.order.length)]===s.target) {
          assert.ok(moves.some(([op,x,y,w,h])=>op==='fillRect'&&x===156&&y===21&&w===32&&h===36));
          continue;
        }
        const slide=reducedMotion?0:4*Math.max(0,1-(1-(p*s.order.length)%1)*s.duration/s.order.length/480);
        for(const x of [166,177]) {
          assert.ok(moves.some(([op,a,b])=>op==='moveTo' && Math.abs(a-(x+(back?-1:1)*(slide-3)))<1e-6 && b===32));
        }
      }
      // In still mode the arrows reverse but never slide as the label changes.
      const end=turn+.99/s.order.length;
      if(reducedMotion) assert.deepEqual(draw(turn),draw(end));
      else assert.notDeepEqual(draw(turn),draw(end));
    }
    assert.deepEqual(s,original);
  }
  assert.deepEqual([...routes].sort(),[3,4]);
  assert.equal(times.size,4);
});

test('the two matching cards dress for the wedding only on ordinary wins, including the return',()=>{
  const marks=new Set();
  const dressed=ops=>ops.some(([op,,,w,h])=>op==='fillRect' && w===44 && h===4);
  for(let seed=0;seed<64;seed++) {
    for(const ordinary of [false,true]) {
      const s=make(seed), lock=ordinary?(s.order.length-.8)/s.order.length:game.demo(s)[0];
      marks.add(s.target);
      tapRound(game,lock,s);
      assert.equal(tapRound(game,lock+.1,s),'win');
      assert.equal(dressed(result(s,.25)),false);
      const end=result(s);
      assert.equal(dressed(end),ordinary);
      assert.equal(labels(end),ordinary?2:3);
      assert.deepEqual(result(s,0,{reducedMotion:true}),end);
    }
  }
  assert.equal(marks.size,4);
});
