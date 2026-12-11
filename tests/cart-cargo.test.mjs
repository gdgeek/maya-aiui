import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundFeedback} from '../pages/index/round-feedback.js';
import {openingGuide,playTap,renewGuide,updateRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[20],g=stage.game,ranked=weekTwoGames.find(x=>x.id===g.id);
const make=(seed,game=g)=>game.create(roundRandom(game.id,seed));
function marks(s,at) {
  const ops=[], before=structuredClone(s);
  const ctx=new Proxy({},{get:(_,key)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([key,...args]);
  }});
  if(at==null) g.draw(ctx,s.tick/1200,s);
  else g.outcome(ctx,at,s,s.verdict==='win',s.tick/1200);
  assert.deepEqual(s,before);
  return ops;
}
const star=s=>marks(s).some(([op,,y,w,h])=>op==='fillRect'&&y===20&&w===14&&h===2);

test('the stall, refill bar and one sound predict the exact safe tick without changing the ranked route',()=>{
  const types=new Set(), ranges=[[],[],[]];
  for(let seed=0;seed<256;seed++) {
    const s=make(seed),plain=make(seed,ranked),heard=[];
    assert.equal(plain.cargo,undefined);
    assert.deepEqual(g.demo(s),ranked.demo(plain));
    const f=createRoundFeedback(g,campaignDuration(stage),name=>heard.push(name));
    const [a]=g.demo(s);
    types.add(g.replayVariant(s));
    playTap(g,a,s,null);f.tap(a,s,null);
    ranges[s.cargo].push(s.readyTick-s.pushedAt);
    const before=(s.readyTick-1)/1200,ready=s.readyTick/1200;
    updateRound(g,before,s);f.update(before,s);
    const caught=structuredClone(s);
    assert.equal(playTap(g,before,caught,null).ignored,true);
    assert.equal(playTap(g,before,caught,null).verdict,'lose');
    assert.equal(star(s),false);
    assert.deepEqual(heard,['land']);
    updateRound(g,ready,s);f.update(ready,s);f.update(ready,s);
    assert.equal(star(s),true);
    assert.deepEqual(heard,['land','chime']);
    assert.ok(!marks(s).some(([op,,y,w,h])=>op==='strokeRect'&&y===36&&w===28&&h===12),'the ready arrows replace the wait bar');
    playTap(g,ready,s,null);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.ok(g.perfect(1,s));
  }
  assert.equal(types.size,3);
  for(let i=1;i<3;i++) assert.ok(Math.min(...ranges[i-1])>=Math.max(...ranges[i]));
});

test('a precision spark promises an actual two-push win, including late starts and the slope',()=>{
  let falseSignals=0;
  for(let seed=0;seed<128;seed++) for(const start of [.08,.26,.43]) {
    const s=make(seed);
    playTap(g,start,s,null);
    for(const offset of [-1,0,1,32,80,108,109,120]) {
      const p=(s.readyTick+offset)/1200;
      updateRound(g,p,s);
      const copy=structuredClone(s);
      const hit=playTap(g,p,copy,null).verdict||updateRound(g,1,copy).verdict;
      const perfect=hit==='win' && g.perfect(1,copy);
      if(s.velocity+340<=s.safeSpeed && s.velocity+340>=s.safeSpeed-45 && !perfect) falseSignals++;
      assert.equal(star(s),perfect);
    }
  }
  assert.ok(falseSignals>0);
});

test('a slow second push can earn a third recovery cue, but never another precision spark',()=>{
  const s=make(0);
  let guide=playTap(g,.01,s,openingGuide(g,s,3)).guide;
  updateRound(g,.51,s);
  assert.equal(renewGuide(g,s,guide,.51),guide,'do not chase a moving marker while the arrows remain active');
  guide=playTap(g,.51,s,guide).guide;
  assert.ok(guide.at>.51 && guide.at<1);
  updateRound(g,guide.at,s);
  assert.equal(star(s),false);
  assert.equal(playTap(g,guide.at,s,guide).guide.at,null);
  assert.equal(updateRound(g,1,s).verdict,'win');
  assert.equal(g.perfect(1,s),false);
});

test('an early spill demonstrates the missing wait, a coast spill asks the player to stop',()=>{
  for(const duringCoast of [false,true]) {
    const s=make(1),[a,b]=g.demo(s);
    playTap(g,a,s,null);
    if(duringCoast) playTap(g,b,s,null);
    else assert.equal(playTap(g,a+.05,s,null).ignored,true);
    assert.equal(playTap(g,duringCoast?(s.runout.end-1)/1200:a+.10,s,null).verdict,'lose');
    assert.match(g.retryHint(s),duringCoast?/停手/:/白条填满/);
    assert.notDeepEqual(marks(s,.2),marks(s,1));
    const last=marks(s,1);
    assert.equal(marks(s,.4).some(([op,x,y,w,h])=>op==='strokeRect' && x===158 && y===36 && w===28 && h===12),!duringCoast);
    assert.equal(last.some(([op,x,y])=>op==='moveTo' && x===162 && y===34),!duringCoast);
    assert.equal(last.some(([op,x,y,w,h])=>op==='fillRect' && x===165 && y===34 && w===4 && h===16),duringCoast);
    assert.deepEqual(marks(s,.65),last);
  }
});

test('one rushed second push rocks the cargo without adding speed, time or a precision stamp',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), old=make(seed,ranked), heard=[];
    const f=createRoundFeedback(g,campaignDuration(stage),name=>heard.push(name));
    const [first,clean]=g.demo(s), rush=first+.10;
    playTap(g,first,s); f.tap(first,s,null);
    playTap(ranked,first,old);
    assert.equal(playTap(ranked,rush,old).verdict,'lose');
    updateRound(g,rush,s);
    const before=structuredClone(s);
    const action=playTap(g,rush,s);
    f.tap(rush,s,action.verdict);
    assert.equal(action.ignored,true);
    assert.deepEqual(s,{...before,wobbleAt:before.tick});
    assert.match(g.hint(rush,s),/接住.*双箭头/);
    assert.ok(marks(s).some(([op,,y,w,h])=>op==='fillRect'&&y===12&&w===4&&h===13));
    const timeout=structuredClone(s);
    assert.equal(updateRound(g,1,timeout).verdict,'lose','the catch cannot queue a push');
    const repeated=structuredClone(s);
    assert.equal(playTap(g,rush+.01,repeated).verdict,'lose');
    assert.ok(repeated.spilled);
    updateRound(g,clean,s); f.update(clean,s,null);
    assert.deepEqual(heard,['land','low','chime']);
    assert.equal(star(s),false);
    playTap(g,clean,s);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.equal(g.perfect(1,s),false);
    assert.match(g.precisionReview(1,s),/抢早/);
  }
});
