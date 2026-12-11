import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages } from '../pages/index/catalog.js';
import { confirmDelay } from '../pages/index/chapter-machines.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

function round(level,seed) {
  const {game,tier,duration}=weekOneStages[level-1];
  return [game,createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed})];
}

function reaction(game,s,taps) {
  let at=1, verdict;
  for(const p of taps) {
    verdict=tapRound(game,p,s);
    if(verdict) { at=p; break; }
  }
  verdict ??= updateRound(game,1,s).verdict;
  assert.equal(verdict,'lose');
  const before=structuredClone(s);
  function frame(t) {
    const marks=[];
    const ctx=new Proxy({}, {get:(_,name)=>(...args)=>{
      assert.ok(args.every(Number.isFinite));
      marks.push([name,...args]);
    }});
    game.outcome(ctx,t,s,false,at);
    return marks;
  }
  const first=frame(0), middle=frame(0.48), last=frame(1);
  assert.notDeepEqual(first,middle);
  assert.notDeepEqual(middle,last);
  assert.deepEqual(frame(2),last);
  assert.deepEqual(frame(0.48),middle);
  assert.deepEqual(s,before);
  return {hint:game.retryHint(s,at),last};
}

test('a late boot, sleeping press and omitted boot teach different next actions',()=>{
  for(let seed=0;seed<12;seed++) {
    assert.match(reaction(...round(11,seed),[]).hint,/先点/);
    assert.match(reaction(...round(11,seed),[0.98]).hint,/太晚/);
    const {hint,last}=reaction(...round(11,seed),[0.1,0.11]);
    assert.match(hint,/闭眼/);
    assert.ok(last.some(([op,x,y,w,h])=>op==='fillRect' && x===127 && y===17 && w===90 && h===33));
  }
});

test('the correction stays on the disc and never invents a tap in an empty tray',()=>{
  const layouts=new Set();
  for(let seed=0;seed<64;seed++) {
    const [,base]=round(12,seed);
    layouts.add(base.slots+':'+base.target);
    const white=marks=>marks.some(([op,a,b,r])=>op==='arc' && a===172 && b===40 && r===11);
    const late=react([.98]), idle=react([]), missed=react([.1]);
    function react(taps){return reaction(...round(12,seed),taps)}
    assert.match(late.hint,/早点/);
    assert.match(idle.hint,/先点/);
    assert.match(missed.hint,/漏点/);
    assert.equal(white(late.last)||white(idle.last),false);
    assert.ok(white(missed.last));
    for(let i=0;i<base.slots*2;i++) {
      if(i%base.slots===base.target) continue;
      const at=.1+(confirmDelay+(i+.5)*base.dwell)/base.duration;
      const {hint,last}=react([.1,at-310/base.duration,at]);
      assert.match(hint,i<base.target?/还没亮/:/暗了/);
      assert.ok(white(last));
      assert.ok(last.some(([op,x,y])=>op==='moveTo' && x===163 && y===67),'finger points at the same spindle');
    }
  }
  assert.equal(layouts.size,5);
});

test('the disc freezes the miss then shows an attainable cue, even with an ignored tap or a clipped visit',()=>{
  function trace(draw){
    const ops=[];
    draw(new Proxy({}, {get:(_,k)=>(...v)=>ops.push([k,...v])}));
    return ops;
  }
  for(const kind of ['early','ignored','next lap','clipped','late boot']) {
    const [g,s]=round(12,1);
    const first=confirmDelay+s.target*s.dwell;
    const start=kind==='clipped'?1-(first+80)/s.duration:kind==='late boot'?1-(first-80)/s.duration:.1;
    tapRound(g,start,s);
    if(kind==='ignored') tapRound(g,start+.01,s);
    let at=1;
    if(kind!=='clipped' && kind!=='late boot') {
      at=start+(kind==='next lap'?first+(s.slots+1)*s.dwell+30:first-80)/s.duration;
      assert.equal(tapRound(g,start+(first-390)/s.duration,s),null);
      assert.equal(tapRound(g,at,s),'lose');
    } else assert.equal(updateRound(g,at,s).verdict,'lose');
    const before=structuredClone(s);
    const result=(p,view)=>trace(c=>g.outcome(c,p,s,false,at,view));
    assert.deepEqual(result(.2),trace(c=>g.draw(c,at,s)));
    const last=result(1,{reducedMotion:true});
    assert.deepEqual(result(.01,{reducedMotion:true}),last);
    const white=last.some(([op,x,y,r])=>op==='arc'&&x===172&&y===40&&r===11);
    const star=last.some(([op,x,y,w,h])=>op==='fillRect'&&x===166&&y===40&&w===13&&h===1);
    assert.equal(white,kind!=='late boot',kind);
    assert.equal(star,kind==='clipped',kind);
    assert.deepEqual(s,before);
  }
});

test('the cassette distinguishes a wrong lock from missing the confirmation or missing both taps',()=>{
  for(let seed=0;seed<24;seed++) {
    const [game,s]=round(13,seed);
    const [lock]=game.demo(s);
    assert.match(reaction(...round(13,seed),[]).hint,/锁住/);
    assert.match(reaction(...round(13,seed),[lock]).hint,/再点/);
    const wrong=((s.slot===0?1:0)+0.2)/s.order.length;
    const {hint,last}=reaction(game,s,[wrong,wrong+0.1]);
    assert.match(hint,/锁错/);
    assert.ok(last.some(([op,x,y,w,h])=>op==='fillRect' && x===162 && y===33 && w===20 && h===4));
  }
});

test('both wake-up examples hold the same still cue before retry becomes available',()=>{
  for(const level of [11,12]) for(const taps of [[],[.98],[.1],[.1,.11]]) {
    const [game,s]=round(level,1);
    for(const p of taps) tapRound(game,p,s);
    assert.equal(updateRound(game,1,s).verdict,'lose');
    const before=structuredClone(s);
    const frame=(ms,reducedMotion=false)=>{
      const marks=[];
      const c=new Proxy({}, {get:(_,k)=>(...v)=>marks.push([k,...v])});
      game.outcome(c,ms/game.failureAnimationMs,s,false,1,{reducedMotion});
      return marks;
    };
    const last=frame(650);
    assert.notDeepEqual(frame(300),last);
    for(const ms of [420,449,450,520]) assert.deepEqual(frame(ms),last);
    assert.deepEqual(frame(0,true),last);
    assert.deepEqual(s,before);
  }
});
