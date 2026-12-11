import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {confirmDelay} from '../pages/index/chapter-machines.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game,tier,duration}=weekOneStages[11];
function boot(seed,start) {
  const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
  assert.equal(tapRound(game,start,s),null);
  return s;
}
function rim(s,p,reducedMotion) {
  const x=172;
  const arcs=[], trays=[];
  const ctx=new Proxy({
    arc(a,b,r,from,to) {
      if(from>=0) return;
      assert.equal(a,x);
      assert.equal(b,40);
      assert.equal(this.strokeStyle,'#ffffff');
      arcs.push([r,(to-from)/(2*Math.PI)]);
    },
    strokeRect(...v){trays.push([...v,this.strokeStyle,this.lineWidth])},
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,p,s,{reducedMotion});
  assert.ok(arcs.length<=1);
  return {arc:arcs[0],trays};
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b);

test('the same tray stays quiet while the disc winds up and spends each real tap window',()=>{
  const layouts=new Set();
  for(let seed=0;seed<256;seed++) {
    const start=seed%2?.14:0,s=boot(seed,start),before=structuredClone(s);
    const first=confirmDelay+s.target*s.dwell;
    const wait=rim(s,start,true);
    assert.equal(wait.arc[0],20);
    layouts.add([s.slots,s.target,s.fromRight,s.dwell].join('/'));
    for(const lap of [0,1]) for(const f of [.0001,.25,.5,.85,.9999]) {
      const p=start+(first+(lap*s.slots+f)*s.dwell)/duration;
      const frame=rim(s,p,false);
      assert.deepEqual(frame,rim(s,p,true));
      assert.deepEqual(frame.trays,wait.trays);
      assert.equal(frame.arc[0],26);
      close(frame.arc[1],1-f);
      const copy=structuredClone(s);
      assert.equal(tapRound(game,p,copy),'win');
      assert.equal(game.perfect(p,copy),lap===0);
      assert.equal(rim(copy,p,false).arc,undefined);
    }
    assert.deepEqual(s,before);
  }
  assert.equal(layouts.size,30);
});

test('a clipped visit displays only time still playable and an unreachable visit never charges',()=>{
  for(let seed=0;seed<48;seed++) {
    const {target,dwell}=boot(seed,0);
    const first=confirmDelay+target*dwell;
    const start=1-(first+140)/duration,s=boot(seed,start);
    assert.equal(rim(s,start,true).arc[0],20);
    for(const left of [139,60,1]) {
      const p=1-left/duration, [r,f]=rim(s,p,true).arc;
      assert.equal(r,26);
      close(f,left/dwell);
      assert.equal(tapRound(game,p,structuredClone(s)),'win');
    }
    const late=1-(first-10)/duration,miss=boot(seed,late);
    assert.equal(updateRound(game,late,miss).verdict,"lose");
    assert.equal(rim(miss,late,true).arc,undefined);
  }
});

test('both winding directions stay on one spindle, with the same playable sweep and no empty trays',()=>{
  const s=boot(12,.1);
  const first=confirmDelay+s.target*s.dwell;
  for(const [elapsed,r] of [[first/2,20],[first+s.dwell/2,26]]){
    const p=.1+elapsed/duration;
    for(const fromRight of [false,true]){
      const arcs=[],eyes=[];
      const c=new Proxy({
        arc(x,y,r,a,b){assert.equal(x,172);if(a<0) arcs.push([r,a,b]);},
        strokeRect(){assert.fail('empty tray');},
        fillRect(x,y,w,h){if(y===30 && w===4 && h===7 && this.fillStyle==='#080808') eyes.push(x);}
      },{get:(o,k)=>o[k]??(()=>{})});
      game.draw(c,p,{...s,fromRight});
      assert.equal(arcs.length,1);
      assert.equal(arcs[0][0],r);
      close(arcs[0][fromRight?2:1],-Math.PI/2);
      close(arcs[0][2]-arcs[0][1],r===20?Math.PI*17/16:Math.PI);
      assert.deepEqual(eyes,r===26?[161,179]:[]);
    }
  }
});

test('reduced motion lands on the same detective reveal without replaying the spin',()=>{
  const s=boot(12,.1);
  const at=.1+(confirmDelay+(s.target+.5)*s.dwell)/duration;
  assert.equal(tapRound(game,at,s),'win');
  const frame=(p,reducedMotion)=>{
    const ops=[];
    const c=new Proxy({},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))});
    game.outcome(c,p,s,true,at,{reducedMotion});
    return ops;
  };
  assert.deepEqual(frame(0,true),frame(1,false));
  assert.notDeepEqual(frame(0,false),frame(1,false));
});

test('the first frame of the reveal preserves the actual first or later white contact',()=>{
  for(const lap of [0,1]){
    const s=boot(1,.1);
    const at=.1+(confirmDelay+(s.target+.5+lap*s.slots)*s.dwell)/duration;
    const trace=draw=>{
      const ops=[];
      draw(new Proxy({},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))}));
      return ops;
    };
    const before=trace(c=>game.draw(c,at,s));
    assert.equal(tapRound(game,at,s),'win');
    assert.deepEqual(trace(c=>game.outcome(c,0,s,true,at)),before);
  }
});
