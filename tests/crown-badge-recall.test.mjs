import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {drawProp} from '../pages/index/catalog-art.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,updateRound,tapRound,playTap,openingGuide,guideLabel} from '../pages/index/round-runtime.js';

function round(level,seed,ranked=false) {
  const stage=campaignStages[level-1], {tier,duration}=stage;
  const raw=stage.chapter.games.find(g=>g.id===stage.game.id);
  const game=ranked?sprintGamePresentation(raw,stage):stage.game;
  const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
  return {game,s};
}

function frame(draw) {
  const ops=[];
  draw(new Proxy({},{
    set(o,k,v){ ops.push([k,v]);o[k]=v;return true; },
    get:(o,k)=>o[k]??((...args)=>{
      assert.ok(args.every(Number.isFinite),String(k));
      ops.push([k,...args]);
    }),
  }));
  return ops;
}
const has=(ops,...args)=>ops.some(op=>op.length===args.length && args.every((v,i)=>op[i]===v));

test('every covered lid and its scan look the same for all possible crown starts',()=>{
  const routes=new Set();
  for(let seed=0;seed<512;seed++) {
    const {game:g,s}=round(16,seed);
    routes.add(g.replayVariant(s)+'/'+s.displayed[0]);
    const other={...s,target:(s.target+1)%3,displayed:[(s.displayed[0]+1)%3]};
    other.targets=[other.target];
    const second=s.swap2==null ? [] : [s.swapEnd,(s.swapStart2+s.swapEnd2)/2,s.swapEnd2];
    // The rim descends during the reveal transition. Once it is down,
    // even the first frame of the shuffle must hide the starting position.
    const covered=s.swapStart??s.open;
    assert.notDeepEqual(frame(c=>g.draw(c,s.reveal,s)),frame(c=>g.draw(c,s.reveal,other)));
    for(const p of [covered,(s.open+covered)/2,...second,s.open,...g.demo(s),.99]) {
      assert.deepEqual(frame(c=>g.draw(c,p,s)),frame(c=>g.draw(c,p,other)));
      assert.equal(g.hint(p,s),g.hint(p,other));
    }
    const before=structuredClone(s);
    const settled=frame(c=>g.outcome(c,1,s,false,1));
    assert.ok(!has(settled,'arc',36,39,12,0,Math.PI*2));
    assert.deepEqual(s,before);
    const start=s.displayed[0],end=s.target,names=['左','中','右'];
    const mid=s.swap2==null?start:start===s.swap?s.swap+1:start===s.swap+1?s.swap:start;
    const hint=g.retryHint(s,1);
    if(mid!==start && mid!==end) {
      assert.ok(hint.endsWith([start,mid,end].map(i=>names[i]).join(' → ')));
      for(const [from,to,y] of [[start,mid,66],[mid,end,80]]) {
        assert.ok(has(settled,'arc',100+85*from,y,4,0,Math.PI*2));
        assert.ok(has(settled,'lineTo',100+85*to,y));
      }
    } else {
      assert.ok(!has(settled,'arc',100+85*start,66,4,0,Math.PI*2));
      if(start===end) assert.ok(hint.endsWith('一直在'+names[end]));
      else {
        assert.ok(hint.endsWith(names[start]+' → '+names[end]));
        assert.equal(hint.split('→').length,2);
        assert.ok(has(settled,'lineTo',100+85*end,73));
        assert.ok(has(settled,'arc',100+85*start,73,4,0,Math.PI*2));
      }
    }
    if(s.target>0) {
      assert.equal(tapRound(g,s.open+.01,s),'lose');
      const miss=frame(c=>g.outcome(c,1,s,false,s.open+.01));
      assert.ok(has(miss,'moveTo',94,38));
      assert.doesNotMatch(g.retryHint(s,s.open+.01),/错过/);
    }
  }
  assert.equal(routes.size,21);
});

test('missing a crown puts the clock on the skipped lid before that lid opens, even after a stalled scan',()=>{
  const routes=new Set();
  for(let seed=0;seed<256;seed++){
    const {game:g,s}=round(16,seed);
    const route=[s.displayed[0],s.swap,s.swap2].join('/');
    if(routes.has(route)) continue;
    routes.add(route);
    const deadline=s.open+(s.target+1)*(1-s.open)/s.size;
    const x=100+85*s.target;
    for(const at of [Math.min(1,deadline+.001),1]) {
      assert.equal(updateRound(g,at,s).verdict,'lose');
      const before=structuredClone(s);
      const result=(t,reducedMotion=false)=>frame(c=>g.outcome(c,t,s,false,at,{reducedMotion}));
      const hold=result(0);
      assert.deepEqual(result(.21),hold);
      assert.ok(has(hold,'arc',x,39,10,0,Math.PI*2));
      assert.equal(hold.filter(([op])=>op==='closePath').length,1,'only the missed lid is filled');
      const lift=result(.4);
      assert.ok(!has(lift,'arc',x,39,10,0,Math.PI*2));
      assert.ok(lift.some(([op,a,b])=>op==='moveTo' && a===x-29 && b<58));
      assert.deepEqual(result(0,true),result(1));
      assert.deepEqual(s,before);
    }
  }
  assert.equal(routes.size,21);
});

test('the old badge, its turn and an early miss cannot reveal the next card',()=>{
  const variants=new Set();
  for(let seed=0;seed<128;seed++) {
    const {game:g,s}=round(17,seed);
    variants.add(g.replayVariant(s));
    const other={...s,truth:!s.truth,alternate:s.alternate.map(x=>(x+1)%4)};
    for(const p of [.05,s.reveal*.75,s.reveal,(s.reveal+s.checkAt)/2,s.checkAt-.001]) {
      assert.deepEqual(frame(c=>g.draw(c,p,s)),frame(c=>g.draw(c,p,other)));
      assert.deepEqual(frame(c=>g.outcome(c,1,s,false,p)),frame(c=>g.outcome(c,1,other,false,p)));
    }
    assert.notDeepEqual(frame(c=>g.draw(c,s.checkAt,s)),frame(c=>g.draw(c,s.checkAt,other)));
    const at=s.truth?g.demo(s)[0]:1;
    assert.equal(s.truth?tapRound(g,at,s):updateRound(g,at,s).verdict,'win');
    const before=structuredClone(s);
    const end=frame(c=>g.outcome(c,1,s,true,at));
    const boxes=end.filter(([op,,,w,h])=>op==='strokeRect' && w===32 && h===32);
    assert.equal(boxes.length,s.shown.filter((v,i)=>v!==s.alternate[i]).length);
    assert.notDeepEqual(end,frame(c=>g.outcome(c,.15,s,true,at)));
    assert.deepEqual(s,before);
  }
  assert.equal(variants.size,4);
});

test('missed badges keep the live columns and only repeat a changed mark',()=>{
  const variants=new Set(),icons=['star','fish','moon','cat'];
  for(let seed=0;seed<64;seed++) {
    const {game:g,s}=round(17,seed);
    variants.add(g.replayVariant(s));
    const before=structuredClone(s);
    const early=frame(c=>g.outcome(c,1,s,false,s.checkAt-.001));
    assert.ok(has(early,'fillRect',166,69,4,12) && has(early,'fillRect',174,69,4,12));
    assert.equal(early.filter(([op])=>op==='closePath').length,2);
    const miss=frame(c=>g.outcome(c,1,s,false,s.checkAt));
    if(s.truth) {
      assert.deepEqual(miss,frame(c=>g.draw(c,1,s,{coaching:true})));
    } else {
      const marks=[];
      for(let i=0;i<2;i++) {
        const x=147+50*i,old=icons[s.shown[i]],next=icons[s.alternate[i]];
        if(old===next) marks.push([old,x,45,42,false]);
        else marks.push([old,x,21,34,true],[next,x,63,34,true]);
      }
      assert.equal(miss.filter(([op])=>op==='closePath').length,marks.length);
      const trace=JSON.stringify(miss);
      for(const mark of marks) {
        assert.ok(trace.includes(JSON.stringify(frame(c=>drawProp(c,...mark))).slice(1,-1)));
      }
    }
    assert.deepEqual(s,before);
  }
  assert.equal(variants.size,4);
});

test('ranked recall keeps its original reveal, taps and unmarked card',()=>{
  for(const n of [16,17]) {
    const {game:g,s}=round(n,7,true);
    assert.equal(g.replayVariant,undefined);
    assert.equal(s.readBadge,undefined);
    tapRound(g,.01,s);
    assert.equal(s.crownPick,undefined);
    if(n===17) assert.equal(s.checkAt,.49);
    else assert.equal(s.swap,undefined);
  }
});

// Read the two silhouettes straight from the badge, ignoring the text,
// brightness and the rest of the board. Both faces use the same slots.
test('remembering the two underlined shapes in place solves every badge variation',()=>{
  const rounds=new Set(), shapes=new Set();
  function read(g,s,p) {
    const slots=[],ops=frame(c=>g.draw(c,p,s));
    let path;
    for(const [op,x,y] of ops) {
      if(op==='moveTo') path=[[x,y]];
      if(op==='lineTo') path.push([x,y]);
      if(op==='closePath') {
        const center=slots.length?197:147;
        assert.ok(path.every(([x,y])=>Math.abs(x-center)<=24 && y>=21 && y<=69));
        const shape=JSON.stringify(path.map(([x,y])=>[x-center,y]));
        shapes.add(shape);
        slots.push(shape);
      }
    }
    return {slots,lines:ops.filter(([op,,y,w,h])=>op==='fillRect'&&y===71&&w===36&&h===3).map(row=>row[1])};
  }
  for(let seed=0;seed<256;seed++) {
    const {game:g,s}=round(17,seed);
    rounds.add(g.replayVariant(s));
    const left=read(g,s,.24*s.reveal),right=read(g,s,.77*s.reveal);
    assert.deepEqual(left.lines,[129]);
    assert.deepEqual(right.lines,[179]);
    assert.deepEqual(left.slots,right.slots);
    assert.deepEqual(read(g,s,(s.reveal+s.checkAt)/2),{slots:[],lines:[]});
    const at=s.checkAt+470/s.duration, next=read(g,s,at);
    assert.equal(next.slots.length,2);
    assert.deepEqual(next.lines,[]);
    const same=next.slots[0]===left.slots[0] && next.slots[1]===right.slots[1];
    assert.equal(same?tapRound(g,at,s):updateRound(g,1,s).verdict,'win');
  }
  assert.equal(rounds.size,4);
  assert.equal(shapes.size,4);
});

test('each first exchange can continue or return, and a premature press freezes only the visible shuffle',()=>{
  const pairs=new Map();
  for(let seed=0;seed<256;seed++) {
    const {game:g,s}=round(16,seed);
    if(s.swap2==null) continue;
    const key=[s.displayed[0],s.swap].join('/');
    if(!pairs.has(key)) pairs.set(key,[]);
    pairs.get(key)[s.swap2]=s;
    const at=(s.swapStart2+s.swapEnd2)/2;
    const visible=frame(c=>g.draw(c,at,s));
    const early=structuredClone(s);
    assert.equal(tapRound(g,at-.1,early),null);
    assert.equal(tapRound(g,at,early),'lose');
    assert.deepEqual(frame(c=>g.outcome(c,1,early,false,at)),visible);
  }
  assert.equal(pairs.size,6);
  const {game:g}=round(16,0);
  for(const [a,b] of pairs.values()) {
    assert.notEqual(a.target,b.target);
    assert.equal(g.instruction(a),g.instruction(b));
    // The next pair only glances at its destination after the first
    // exchange has settled. Before that glance both routes are identical.
    const glance=a.swapEnd+(a.swapStart2-a.swapEnd)/3;
    assert.notDeepEqual(frame(c=>g.draw(c,a.swapStart2,a)),frame(c=>g.draw(c,b.swapStart2,b)));
    for(const p of [.1,a.swapStart,.33,a.swapEnd,glance-1e-6]) {
      const before=frame(c=>g.draw(c,p,a));
      assert.deepEqual(frame(c=>g.draw(c,p,b)),before);
      for(const state of [a,b]) {
        const fresh=structuredClone(state);
        assert.equal(tapRound(g,p-.08,fresh),null);
        assert.equal(tapRound(g,p,fresh),'lose');
        assert.deepEqual(frame(c=>g.outcome(c,.6,fresh,false,p)),before);
        assert.match(g.retryHint(fresh,p),/等盖子变白/);
      }
    }
  }
});

test('one observation touch never queues a choice or reveals the hidden answer, even a millisecond before play',()=>{
  for(const n of [16,17]) for(let seed=0;seed<64;seed++){
    const {game:g,s}=round(n,seed);
    const crown=n===16, open=crown?s.open:s.checkAt;
    const p=open-1/s.duration, first=playTap(g,p,s,openingGuide(g,s,3));
    assert.equal(first.verdict,null);
    assert.ok(first.ignored);
    assert.ok(first.guide);
    const other=structuredClone(s);
    if(crown) {
      // A stationary lid is still descending and draws the original
      // crown behind its mask. Change only the hidden destination there.
      if(s.swap!=null) other.displayed=[(s.displayed[0]+1)%3];
      other.target=(s.target+1)%3;
      other.targets=[other.target];
    } else {
      other.truth=!s.truth;
      other.alternate=s.alternate.map(x=>(x+1)%4);
    }
    const draw=(at,state=s)=>frame(c=>g.draw(c,at,state,{reducedMotion:true}));
    assert.deepEqual(draw(p),draw(p,other));
    const bars=ops=>ops.filter(([op,,,w,h])=>op==='fillRect' && (crown?w===3&&h===8:w===4&&h===12)).length;
    assert.equal(bars(draw(p)),crown?6:2);
    assert.equal(bars(draw(open)),0);
    assert.equal(tapRound(g,p+.5/s.duration,structuredClone(s)),'lose');
    assert.equal(updateRound(g,open,s).verdict,null);
    assert.equal(updateRound(g,1,structuredClone(s)).verdict,!crown&&!s.truth?'win':'lose');
    if(crown) {
      assert.equal(s.crownPick,undefined);
      const at=g.demo(s)[0];
      assert.match(guideLabel(g,s,first.guide,at,p),/变白就点/);
      assert.equal(tapRound(g,at,s),'win');
      assert.equal(g.perfect(at,s),false);
      assert.match(g.precisionReview(at,s),/先别点/);
    } else assert.equal(tapRound(g,open,s),s.truth?'win':'lose');
    const ranked=round(n,seed,true);
    assert.equal(tapRound(ranked.game,.01,ranked.s),'lose');
  }
});

test('wait marks expire on the play clock without changing the original reading',()=>{
  for(const n of [16,17]) {
    const {game:g,s}=round(n,0),p=.04;
    const plain=structuredClone(s);
    assert.equal(tapRound(g,p,s),null);
    const draw=(at,state)=>frame(c=>g.draw(c,at,state));
    for(const ms of [-1,0,350,361]) {
      const at=p+ms/s.duration;
      const a=draw(at,s),b=draw(at,plain);
      if(ms<0 || ms>=360) assert.deepEqual(a,b);
      else {
        assert.notDeepEqual(a,b);
        const reading=n===16?['fillRect',s.displayed[0]*85+85,57,30,3]:['fillRect',129,71,36,3];
        assert.ok(has(a,...reading));
      }
    }
  }
});
