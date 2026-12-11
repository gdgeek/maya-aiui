import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {eyesOpenMs,napMs,handheldAwake} from '../pages/index/chapter-machines.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,playTap,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game,tier,duration}=weekOneStages[10];
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
const last=1-Number.EPSILON/2;
const depths=[1,3,9];
const cycle=eyesOpenMs+napMs;

test('a real final-frame confirmation survives at every wake depth, including a returning opening',()=>{
  for(const seed of depths) for(const n of [0,1,2]) {
    const initial=make(seed);
    for(const driftMs of [-1,-1e-5,-1e-7,0,1e-7,1e-5,1]) {
      const boot=1-(initial.confirmDelay+n*cycle+driftMs)/duration;
      if(boot<0) continue;
      const s=structuredClone(initial);
      tapRound(game,boot,s);
      const valid=tapRound(game,last,structuredClone(s))==='win';
      const waiting=n===0?boot:1-100/duration;
      if(valid) {
        assert.equal(updateRound(game,boot,structuredClone(initial)).verdict,null);
        assert.equal(updateRound(game,waiting,s).verdict,null);
        assert.equal(updateRound(game,last,s).verdict,null);
        assert.equal(tapRound(game,last,s),'win');
      } else {
        assert.equal(updateRound(game,waiting,s).verdict,'lose');
        if(n===0) assert.equal(updateRound(game,boot,initial).verdict,'lose');
      }
    }
  }
});

test('the last open screen is fully playable until the eyes actually close',()=>{
  for(const seed of depths) {
    const s=make(seed);
    const close=1-400/duration;
    tapRound(game,close-(eyesOpenMs+s.confirmDelay)/duration,s);
    const before=close-.001/duration;
    assert.equal(updateRound(game,before,s).verdict,null);
    assert.equal(tapRound(game,before,structuredClone(s)),'win');
    assert.equal(updateRound(game,close,s).verdict,'lose');
    assert.equal(handheldAwake(close,s),false);
  }
});

test('only irrecoverable waits are removed over 256 seeds at 60 fps',t=>{
  for(const boot of [null,.17]) {
    let saved=0;
    for(let seed=0;seed<256;seed++) {
      const s=make(seed);
      if(boot!=null) tapRound(game,boot,s);
      let frame=boot==null?0:Math.ceil(boot*372);
      for(;frame<=372;frame++) if(updateRound(game,frame/372,s).verdict) break;
      saved+=(372-frame)*1000/60;
      if(frame===372) continue;
      // Try even the most favourable remaining inputs. A later boot can
      // only delay the first opening. A nap is shorter than the open phase.
      const copy=structuredClone(s);
      if(boot==null) tapRound(game,frame/372,copy);
      for(let i=frame;i<372;i++) assert.notEqual(tapRound(game,i/372,structuredClone(copy)),'win');
      assert.notEqual(tapRound(game,last,copy),'win');
    }
    t.diagnostic((boot==null?'No input':'Boot only at 17%')+' saves '+(saved/256).toFixed(1)+' ms on average');
    assert.ok(saved/256>(boot==null?1200:120));
  }
});

function picture(draw) {
  const commands=[];
  const c=new Proxy({}, {get:(obj,key)=>obj[key]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    commands.push([key,...args]);
  })});
  draw(c);
  return commands;
}

test('closed-eye feedback keeps the original wake clock, then the open screen offers a real press',()=>{
  for(const seed of depths) {
    const s=make(seed), boot=.16, wake=boot+s.confirmDelay/duration;
    tapRound(game,boot,s);
    const early=wake-.03;
    const before=picture(c=>game.draw(c,early,s));
    assert.equal(playTap(game,early,s,null).ignored,true);
    assert.equal(s.firstTap,boot);
    assert.notDeepEqual(picture(c=>game.draw(c,early,s)),before);
    const draw=p=>picture(c=>game.draw(c,p,s));
    for(const ms of [-1,0,499,501,1249,1250,2199,2200]) {
      const p=wake+ms/duration;
      const open=draw(p).some(op=>op.join()==='fillRect,127,17,90,33');
      assert.equal(open,tapRound(game,p,structuredClone(s))==='win');
    }
    const saved=structuredClone(s);
    const end=picture(c=>game.outcome(c,1,s,false,1,{reducedMotion:true}));
    assert.ok(end.some(op=>op.join()==='fillRect,127,17,90,33'));
    assert.deepEqual(s,saved);
  }
});

test('the three escaped cells match the three missing battery bars and keep the outcome immutable',()=>{
  const s=make(9), [a,b]=game.demo(s);
  tapRound(game,a,s);
  assert.equal(tapRound(game,b,s),'win');
  const saved=structuredClone(s);
  for(let i=12;i<=60;i++) {
    const pictureAt=picture(c=>game.outcome(c,i/60,s,true,b));
    const cells=pictureAt.filter(([op,,,w,h])=>op==='fillRect'&&w===14&&h===18);
    const bars=pictureAt.filter(([op,,,w,h])=>op==='fillRect'&&w===9&&h===14);
    assert.equal(bars.length+cells.length,4);
    if(i===60) assert.equal(cells.length,3);
  }
  assert.deepEqual(s,saved);
});
