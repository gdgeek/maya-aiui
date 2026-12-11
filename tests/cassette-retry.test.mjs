import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,openingGuide,playTap,renewGuide,guideVisible,updateRound,restBoost} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';

const stage=campaignStages[12], {game,tier,duration}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
const tap=(s,p)=>playTap(game,p,s,null);

test('both matches are playable, but only the first sparkle earns precision',()=>{
  const layouts=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=make(seed), [a,b]=game.demo(s);
    layouts.add(s.target+':'+game.replayVariant(s));
    assert.equal(s.order.filter(v=>v===s.target).length,2);
    for(const da of [-150,0,150]) for(const db of [-150,0,150]) {
      const first=structuredClone(s);
      assert.equal(tap(first,a+da/duration).verdict,null);
      assert.equal(tap(first,b+db/duration).verdict,'win');
      assert.ok(game.perfect(b,first));
      const late=structuredClone(s);
      const last=s.rewind ? .87 : .85;
      assert.equal(tap(late,last+da/duration).verdict,null);
      assert.equal(tap(late,last+.10+db/duration).verdict,'win');
      assert.equal(game.perfect(last+.10,late),false);
    }
  }
  assert.equal(layouts.size,16);
});

test('a bounce filters the trailing press but never swallows the next matching card',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed), p=s.slot/s.order.length;
    const cues=createArcadeCues(game);
    assert.equal(tap(s,p-.02).verdict,null);
    assert.equal(s.locked,null);
    assert.equal(cues.tap(p-.02,s),'land');
    assert.match(game.hint(p-.02,s),/弹开/);
    assert.ok(tap(s,p-.01).ignored);
    assert.equal(cues.tap(p-.01,s),null);
    assert.equal(tap(s,p).ignored,false);
    assert.equal(s.locked,s.target);
    assert.equal(cues.tap(p,s),'click');
    const early=p+(s.confirmDelay-1)/duration, ready=p+s.confirmDelay/duration;
    assert.ok(tap(s,early).ignored);
    assert.match(game.hint(early,s),/等锁/);
    assert.equal(cues.update(early,s),null);
    assert.match(game.hint(ready,s),/确认/);
    assert.equal(cues.update(ready,s),'chime');
    assert.equal(cues.update(ready,s),null);
    assert.equal(tap(s,ready).verdict,'win');
    assert.equal(game.perfect(ready,s),false);
  }
});

test('a second deliberate mismatch ends the round, with the wrong emblem still visible',()=>{
  const s=make(7);
  tap(s,.01);
  assert.equal(tap(s,.1).verdict,'lose');
  assert.notEqual(s.locked,null);
  assert.notEqual(s.locked,s.target);
  assert.match(game.retryHint(s,.1),/又锁错/);
});

test('a missed or bounced lock gets a rehearsed lock and confirmation on the fourth try',()=>{
  for(let seed=0;seed<64;seed++) for(const bounce of [false,true]) {
    const s=make(seed), first=openingGuide(game,s,3);
    assert.ok(!openingGuide(game,s,2).repeat);
    const p=(s.slot+1)/s.order.length;
    assert.equal(renewGuide(game,s,first,p-.001),first);
    const next=bounce?playTap(game,p,s,first).guide:renewGuide(game,s,first,p);
    assert.ok(guideVisible(next,p,bounce?p:null));
    assert.ok(next.at>p);
    for(const delta of [-50,0,50]) {
      const copy=structuredClone(s), lock=next.at+delta/duration;
      const result=playTap(game,lock,copy,next);
      assert.equal(result.verdict,null);
      assert.ok(guideVisible(result.guide,lock,lock));
      assert.ok(result.guide.at-lock>=copy.confirmDelay/duration);
      assert.equal(playTap(game,result.guide.at,copy,result.guide).verdict,'win');
      assert.equal(game.perfect(result.guide.at,copy),false);
    }
  }
});

test('an unanswered or too-late lock never confirms itself or promises an impossible press',()=>{
  const s=make(1), first=openingGuide(game,s,3);
  const result=playTap(game,.985,s,first);
  assert.equal(result.guide,null);
  assert.equal(updateRound(game,1,s).verdict,'lose');
  assert.match(game.retryHint(s,1),/太晚/);
});

test('ranked illustrations keep the original lock, timing, instructions and wrong confirmation',()=>{
  const base=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(base,{tier,openingLesson:stage.openingLesson});
  assert.equal(ranked.draw,game.draw);
  assert.doesNotMatch(ranked.tip,/弹开|两次/);
  assert.equal(ranked.retryPlan,undefined);
  const s=make(4,ranked);
  assert.equal(s.springLatch,undefined);
  const wrong=(s.slot===0?1.2:.2)/s.order.length;
  assert.equal(ranked.tap(wrong,s),null);
  assert.notEqual(s.locked,null);
  assert.equal(ranked.tap(wrong+.1,s),'lose');
});

test('the lock check and the sound share the exact input boundary, including reduced motion',()=>{
  const s=make(1), [lock]=game.demo(s);
  tap(s,lock);
  const before=structuredClone(s);
  for(const reducedMotion of [false,true]) for(const ms of [s.confirmDelay-1,s.confirmDelay,s.confirmDelay+1]) {
    const marks=[];
    const c=new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])});
    const p=lock+ms/duration;
    game.draw(c,p,s,{reducedMotion});
    assert.equal(marks.some(([op,x,y])=>op==='moveTo' && x===161 && y===39),ms>=s.confirmDelay);
    assert.equal(tap(structuredClone(s),p).verdict,ms>=s.confirmDelay?'win':null);
    assert.deepEqual(s,before);
  }
});

test('a fresh wrong press counts exactly when the bounce ends',()=>{
  const s=make(1);
  tap(s,.01);
  assert.ok(tap(s,.01+299/duration).ignored);
  assert.equal(tap(s,.01+300/duration).verdict,'lose');
});

// Observe the centre window alone. The samples deliberately omit the two
// labels, the state clock, the text hint and the sound of the latch.
function windowAt(s,p,still=false) {
  let lit=false,star=false,equals=false,check=false,ink;
  const c=new Proxy({},{
    set(_,k,v){ if(k==='fillStyle'||k==='strokeStyle') ink=v; return true; },
    get:(_,op)=>(x,y,w,h)=>{
      if(op==='fillRect' && x===156 && y===21 && w===32 && h===36) lit=ink==='#ffffff';
      if(ink!=='#080808') return;
      if(op==='fillRect' && x===164 && y===32 && w===16 && h===1) star=true;
      if(op==='fillRect' && x===162 && (y===43||y===33) && w===20 && h===4) equals=true;
      if(op==='moveTo' && x===161 && y===39) check=true;
    },
  });
  game.draw(c,p,s,{reducedMotion:still});
  return lit ? check?'check':equals?star?'star':'equal':'unknown' : 'wait';
}

test('the centre window alone supports a delayed first lock, a return and recovery after a bounce',()=>{
  for(let seed=0;seed<96;seed++) for(const route of ['first','return','bounce']) {
    const s=make(seed);
    if(route==='bounce') assert.equal(tap(s,.01).verdict,null);
    let queued=null,skipped=false,passed=false;
    for(let ms=95;ms<duration;ms+=95) {
      if(queued!=null && queued<=ms) {
        const action=tap(s,queued/duration);
        assert.equal(action.ignored,false);
        queued=null;
        if(action.verdict==='win') {passed=true;break}
        assert.equal(action.verdict,null);
      }
      const cue=windowAt(s,ms/duration,seed%2===0);
      assert.notEqual(cue,'unknown');
      if(route==='return' && !skipped) {
        if(cue==='star') skipped='passing';
        continue;
      }
      if(skipped==='passing') {
        if(cue==='wait') skipped=true;
        continue;
      }
      if(queued==null && cue!=='wait') queued=ms+180;
    }
    assert.ok(passed,seed+' '+route);
    assert.equal(game.perfect(1,s),route==='first');
  }
});

test('a white lock is never offered past the last viable confirmation, and the star grades the same instant',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=make(seed);
    for(const offset of [.4799,.4801]) {
      const at=(s.slot+offset)/s.order.length;
      const copy=structuredClone(s);
      assert.equal(windowAt(s,at),offset<.48?'star':'equal');
      tap(copy,at);
      assert.equal(tap(copy,at+.1).verdict,'win');
      assert.equal(game.perfect(1,copy),offset<.48);
    }
    for(const ms of [s.confirmDelay-1,s.confirmDelay,s.confirmDelay+1]) {
      const at=1-ms/duration;
      assert.equal(windowAt(s,at),ms>s.confirmDelay?'equal':'wait');
    }
  }
});

test('both springs share the same deadline, picture and sound rules, including restored late locks',t=>{
  const speeds=new Set();
  let blind=0;
  for(let seed=0;seed<512;seed++){
    const s=make(seed), [lock]=game.demo(s), delay=s.confirmDelay;
    speeds.add(delay);
    const last=1-delay/duration;
    for(const ms of [-1,0,1]){
      const p=last+ms/duration;
      const cue=createArcadeCues(game);
      assert.equal(cue.update(p,s),ms<0?'chime':null);
      assert.equal(windowAt(s,p),ms<0?'equal':'wait');
    }
    tap(s,lock);
    const saved=JSON.parse(JSON.stringify(s));
    const at=ms=>lock+ms/duration;
    if(tap(structuredClone(saved),at(280)).verdict==='win') blind++;
    for(const ms of [delay-1,delay,delay+1]){
      assert.equal(windowAt(saved,at(ms)),ms<delay?'wait':'check');
      assert.equal(tap(structuredClone(saved),at(ms)).verdict,ms<delay?null:'win');
    }
    assert.equal(tap(saved,at(delay+180)).verdict,'win');
    assert.ok(game.perfect(1,saved));
  }
  assert.deepEqual([...speeds].sort(),[220,350]);
  assert.ok(blind>0 && blind<512);
  t.diagnostic('Blind confirmation after 280 ms won '+blind+'/512');
});

test('a late returning lock still gets a rehearsed confirmation when there is room on both sides',()=>{
  const delays=new Set();
  for(let seed=0;seed<64;seed++){
    const s=make(seed), guide=openingGuide(game,s,3);
    delays.add(s.confirmDelay);
    const lock=1-(s.confirmDelay+190)/duration;
    const next=playTap(game,lock,s,guide).guide;
    assert.ok(next && next.at>lock+s.confirmDelay/duration);
    for(const delta of [-50,0,50]){
      const at=next.at+delta/duration;
      assert.ok(at<1);
      assert.equal(windowAt(s,at),'check');
      assert.equal(tap(structuredClone(s),at).verdict,'win');
    }
  }
  assert.equal(delays.size,2);
});

test('a miss holds the actual deck, then points once at a playable equal sign or check before retry',()=>{
  function trace(draw) {
    const ops=[];
    draw(new Proxy({},{
      set:(_,key,v)=>{ops.push([key,v]);return true},
      get:(_,key)=>(...args)=>ops.push([key,...args]),
    }));
    return ops;
  }
  for(let seed=0;seed<24;seed++) for(const miss of ['wrong','idle','late','unconfirmed']) {
    const s=make(seed);
    let at=1;
    if(miss==='wrong') {
      tap(s,.01);
      at=.08;
      assert.equal(tap(s,at).verdict,'lose');
    } else {
      if(miss==='late') tap(s,.99);
      if(miss==='unconfirmed') tap(s,game.demo(s)[0]);
      assert.equal(updateRound(game,1,s).verdict,'lose');
    }
    const before=structuredClone(s);
    const frame=(ms,reducedMotion=false)=>trace(c=>game.outcome(c,ms/game.failureAnimationMs,s,false,at,{reducedMotion}));
    assert.deepEqual(frame(130),trace(c=>game.draw(c,at,s)));
    const last=frame(650);
    assert.deepEqual(frame(400),last);
    assert.deepEqual(frame(0,true),last);
    const live=make(seed), p=miss==='unconfirmed'?1:1-(live.confirmDelay+300)/duration;
    if(miss==='unconfirmed') tap(live,game.demo(live)[0]);
    const expected=trace(c=>game.draw(c,p,live));
    assert.deepEqual(last.slice(0,expected.length),expected);
    assert.ok(last.slice(expected.length).some(([op,x,y])=>op==='moveTo' && x===163 && y===71));
    assert.deepEqual(s,before);
  }
});

test('the feed saves only mismatched time and leaves both locks playable at every retry speed',t=>{
  let beforeFirst=0,afterFirst=0,beforeReturn=0,afterReturn=0;
  const routes=new Set();
  for(let seed=0;seed<256;seed++) for(const scale of [1,1.15,1.45]) {
    const s=make(seed),d=duration*scale,n=s.order.length,slot=d/n;
    routes.add(game.replayVariant(s));
    let first=0,back=0;
    const step=[1000/30,79,230][seed%3];
    for(let ms=0;ms<d;) {
      const extra=restBoost(s,d,ms,step,game);
      if(extra>0) {
        const early=ms<s.slot*slot;
        assert.ok(ms+step>(early?slot:(s.slot+1)*slot));
        assert.ok(ms+extra<(early?s.slot*slot:d-slot)+1e-6);
        if(early) first+=extra;
        else back+=extra;
      }
      ms+=step+extra;
    }
    const gap=(n-2-s.slot)*slot;
    assert.ok(Math.abs(s.slot*slot-first-slot-(s.slot-1)*720*scale)<1e-6);
    assert.ok(Math.abs(gap-back-(n-2-s.slot)*540*scale)<1e-6);
    if(scale===1) {
      beforeFirst+=s.slot*slot;afterFirst+=s.slot*slot-first;
      beforeReturn+=gap;afterReturn+=gap-back;
    }
    for(const i of [s.slot,n-1]) {
      const copy=structuredClone(s),at=(i+.18)/n;
      assert.equal(restBoost(copy,d,at*d,120,game),0);
      assert.equal(tap(copy,at).verdict,null);
      assert.equal(game.restWindow(copy,d,at*d),null);
      assert.equal(tap(copy,at+(copy.confirmDelay+180)/duration).verdict,'win');
      assert.equal(game.perfect(1,copy),i===s.slot);
    }
    const miss=(s.slot+1.02)/n;
    tap(s,miss);
    assert.equal(restBoost(s,d,miss*d,280*scale,game),0);
    assert.equal(tap(s,miss+290/duration).ignored,true);
  }
  assert.equal(routes.size,4);
  const ranked=sprintGamePresentation(stage.chapter.games.find(g=>g.id===game.id),stage);
  assert.equal(ranked.restWindow,undefined);
  t.diagnostic('256 feeds, mean ms before first and return: '+[beforeFirst,afterFirst,beforeReturn,afterReturn].map(v=>Math.round(v/256)).join(' / '));
});
