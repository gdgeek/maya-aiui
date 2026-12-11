import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[13], {game,tier,duration}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
const gateX=(s,i)=>74+248*s.gates[i];
function picture(s,draw) {
  const before=structuredClone(s), marks=[];
  draw(new Proxy({},{get:(_,key)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([key,...args]);
  }}));
  assert.deepEqual(s,before);
  return (name,...args)=>marks.some(([op,...xy])=>op===name && args.every((n,i)=>Math.abs(n-xy[i])<1e-6));
}

function lens(has,x) {
  const round=has('arc',x,37,14), square=has('strokeRect',x-13,24,26,26);
  assert.notEqual(round,square,'one visible shape per lens');
  return Number(square);
}

test('both lenses stay together, respond on the tap frame and never preview a later gate',()=>{
  const cue=picture({},c=>game.prepare(c,.5));
  for(const x of [152,192]) {
    assert.ok(!cue('arc',x,37,14));
    assert.ok(!cue('strokeRect',x-13,24,26,26));
  }
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    for (const i of [0,1]) {
      const p=i?s.gates[0]+.01:.08;
      updateRound(game,p,s);
      assert.equal(s.completed,i);
      const inspect=()=>{
        const has=picture(s,c=>game.draw(c,p,s));
        assert.equal(lens(has,152),s.mode);
        assert.equal(lens(has,192),s.requests[i]);
        assert.equal(has('moveTo',163,56),s.mode===s.requests[i],'smile only on a match');
        if(!i) {
          const other={...s,requests:[s.requests[0],1-s.requests[1]],repeatRoute:!s.repeatRoute};
          const frame=state=>{
            const marks=[];
            game.draw(new Proxy({},{get:(_,key)=>(...a)=>marks.push([key,...a])}),p,state);
            return marks;
          };
          assert.deepEqual(frame(s),frame(other));
          assert.equal(game.hint(p,s),game.hint(p,other));
        }
      };
      inspect();
      tapRound(game,p,s);
      inspect();
      if (s.mode!==s.requests[i]) tapRound(game,p+.01,s);
    }
  }
});

test('reading the two fixed silhouettes every 110 ms and reacting 190 ms later clears all route types',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++)for(const recover of [false,true]) {
    const s=make(seed);
    routes.add(game.replayVariant(s)+'/'+s.requests[0]);
    let pending=null, slip=recover, verdict=null;
    for(let ms=0;ms<=duration+110;ms+=110) {
      if(pending!=null && pending<=ms) {
        verdict=tapRound(game,pending/duration,s);
        pending=null;
        if(verdict)break;
      }
      const p=Math.min(1,ms/duration);
      verdict=updateRound(game,p,s).verdict;
      if(verdict)break;
      const has=picture(s,c=>game.draw(c,p,s,{reducedMotion:seed%2===0}));
      const match=lens(has,152)===lens(has,192);
      if(pending==null && (!match || slip)) {
        if(match)slip=false;
        pending=ms+190;
      }
    }
    assert.equal(verdict,'win');
    assert.equal(game.perfect(1,s),!recover);
  }
  assert.equal(routes.size,8);
});

test('impact points to the missed gate and distinguishes an unnecessary switch',()=>{
  const s=make(0);
  tapRound(game,.1,s);
  tapRound(game,s.gates[0]-.01,s);
  assert.equal(updateRound(game,s.gates[0],s).verdict,'lose');
  assert.match(game.retryHint(s),/又换走/);
  const has=picture(s,c=>game.outcome(c,.2,s,false,s.gates[0]));
  assert.equal(lens(has,152),s.mode);
  assert.equal(lens(has,192),s.requests[0]);
  assert.ok(has('moveTo',145,51));
  assert.ok(has('moveTo',184,58));
});

test('the inspector wears the two crossed gates in order, even after a repaired route',()=>{
  const pairs=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), plan=game.demo(s);
    tapRound(game,.01,s);
    tapRound(game,.03,s);
    for (const p of plan) tapRound(game,p,s);
    assert.equal(updateRound(game,game.finishAt(s),s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
    pairs.add(s.requests.join(''));
    const has=picture(s,c=>game.outcome(c,1,s,true,1));
    assert.ok(has('strokeRect',130,14,84,59));
    for (const [i,x] of [152,192].entries()) assert.equal(lens(has,x),s.requests[i]);
  }
  assert.equal(pairs.size,4);
});

test('ranked flight retains the original dotted gates and landing',()=>{
  const base=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(base,stage),s=make(3,ranked);
  const has=picture(s,c=>ranked.draw(c,.1,s));
  const x=gateX(s,0);
  assert.ok(has('fillRect',x-1,41,2,3));
  assert.ok(!has('moveTo',x+19,14));
  const landed=picture(s,c=>ranked.outcome(c,1,s,true,1));
  assert.ok(landed('arc',289,42,32));
  assert.ok(!landed('arc',290,43,39));
});

test('only the repaired route grows a moustache and reduced motion lands directly on each souvenir',()=>{
  for(const [seed,repair] of [[0,true],[0,false],[23,false]]) {
    const s=make(seed), taps=game.demo(s);
    if(repair) taps.unshift(.01,.03);
    for(const p of taps) tapRound(game,p,s);
    assert.equal(updateRound(game,game.finishAt(s),s).verdict,'win');
    const saved=structuredClone(s);
    const frame=(p,reducedMotion=false)=>{
      const ops=[];
      game.outcome(new Proxy({}, {get:(_,key)=>(...a)=>ops.push([key,...a])}),
        p,s,true,1,{reducedMotion});
      return ops;
    };
    const curled=ops=>ops.some(([op,x,y])=>op==='lineTo' && x===215 && y===52);
    assert.ok(!curled(frame(.35)));
    const end=frame(1);
    assert.equal(curled(end),repair);
    assert.deepEqual(frame(0,true),end);
    assert.deepEqual(frame(.52,true),end);
    assert.deepEqual(s,saved);
  }
});

test('matching gates earn a wink at the first crossing, which disappears on a wrong switch',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), last=s.gates[1];
    if(!s.repeatRoute)continue;
    const inspect=p=>picture(s,c=>game.draw(c,p,s));
    const [tap]=game.demo(s);
    if(tap!=null) {
      assert.equal(game.finishAt(s),last);
      tapRound(game,tap,s);
    }
    const first=s.gates[0];
    assert.ok(inspect(tap??0)('fillRect',192,33,5,8));
    assert.equal(updateRound(game,first,s).verdict,null);
    assert.ok(inspect(first)('fillRect',187,36,11,3));
    assert.ok(inspect(first+320/duration)('fillRect',192,33,5,8));
    tapRound(game,first+330/duration,s);
    assert.equal(game.finishAt(s),last);
    assert.ok(!inspect(first+330/duration)('fillRect',166,35,12,4));
    assert.equal(updateRound(game,last,s).verdict,'lose');
  }
});

test('only matching gates shorten the second flight, preserving both correction deadlines and split routes',()=>{
  const routes=new Set();
  const base=stage.chapter.games.find(g=>g.id===game.id);
  for(let seed=0;seed<512;seed++) {
    const s=make(seed), [first,last]=s.gates, taps=game.demo(s);
    routes.add(game.replayVariant(s));
    const old=make(seed,base);
    assert.equal(first,s.startsAligned ? old.gates[0]-.12-400/duration : old.gates[0]);
    if(s.startsAligned) assert.equal(s.entry.limit,old.gates[0]-.12);
    assert.equal(last,old.gates[1]);
    for(const p of taps) tapRound(game,p,s);
    const end=game.finishAt(s);
    const at=taps.at(-1);
    const crossing=s.gates[0];
    const expected=s.repeatRoute ? crossing+620/duration :
      at+(520+560*(last-at)/(last-crossing))/duration;
    assert.ok(Math.abs(end-expected)<1e-9);
    const replay=JSON.parse(JSON.stringify(s));
    for(let p=taps.at(-1)??0;p<end;p+=.003) assert.equal(updateRound(game,p,replay).verdict,null);
    assert.equal(updateRound(game,end,replay).verdict,'win');
    assert.equal(tapRound(game,end,s),'win');
    assert.ok(game.perfect(end,s));
    assert.deepEqual(s,replay);
  }
  assert.equal(routes.size,4);
});

test('both smiling openings look and sound alike until the second gate appears, including on a guided retry',async()=>{
  const {openingGuide,guideLabel,drawRound}=await import('../pages/index/round-runtime.js');
  const {createArcadeCues}=await import('../pages/index/arcade-cues.js');
  for(const seed of [23,56]) for(const misses of [0,2,3]) {
    const quiet=make(seed), change=structuredClone(quiet);
    assert.deepEqual(game.demo(quiet),[]);
    change.requests[1]=1-change.mode;
    change.repeatRoute=false;
    const read=s=>{
      const guide=openingGuide(game,s,misses), cues=createArcadeCues(game),frames=[];
      for(const p of [0,.08,s.gates[0]-.001]) {
        const result=updateRound(game,p,s);
        const marks=[];
        const ctx=new Proxy({},{get:(o,k)=>o[k]??((...args)=>marks.push([k,...args]))});
        drawRound(ctx,game,p,s,{guide,duration,quietTimer:true,centerTimer:true});
        frames.push([result,guideLabel(game,s,guide,p,null),cues.update(p,s,result.verdict),marks]);
      }
      return frames;
    };
    assert.deepEqual(read(quiet),read(change));
    assert.notEqual(updateRound(game,quiet.gates[0],quiet).hint,updateRound(game,change.gates[0],change).hint);
  }
});

test('a broken match asks for one repair inside the left lens, only on its own leg',()=>{
  const arrow=has=>has('fillRect',150,30,4,11);
  const s=make(0), draw=p=>picture(s,c=>game.draw(c,p,s));
  assert.equal(s.startsAligned || s.repeatRoute,false);
  assert.ok(!arrow(draw(.01)));
  tapRound(game,.05,s);
  tapRound(game,.08,s);
  assert.ok(arrow(draw(.08)));
  tapRound(game,.11,s);
  assert.ok(!arrow(draw(.11)));
  const p=s.gates[0]+.01;
  updateRound(game,p,s);
  assert.ok(!arrow(draw(p)));
  tapRound(game,p,s);
  tapRound(game,p+.03,s);
  assert.ok(arrow(draw(p+.03)));
  assert.equal(updateRound(game,s.gates[1],s).verdict,'lose');
  assert.match(game.retryHint(s),/第二道又换走/);
  const replay=t=>picture(s,c=>game.outcome(c,t,s,false,1,{resultMarked:true}));
  assert.ok(!replay(.1)('moveTo',145,51));
  assert.ok(!arrow(replay(.4)));
  assert.equal(lens(replay(.4),152),s.requests[1]);
});

test('a switch on a lost crossing cannot shift blame to the unseen second gate',()=>{
  const s=make(0);
  tapRound(game,.05,s);
  tapRound(game,.08,s);
  assert.equal(tapRound(game,s.gates[0],s),'lose');
  assert.match(game.retryHint(s),/第一道又换走/);
  const missed=make(0);
  updateRound(game,missed.gates[0],missed);
  const replay=(t,reducedMotion=false)=>picture(missed,c=>game.outcome(c,t,missed,false,1,{resultMarked:true,reducedMotion}));
  assert.ok(replay(.4)('fillRect',150,30,4,11));
  for(const has of [replay(.69),replay(0,true)]) {
    assert.ok(!has('fillRect',150,30,4,11));
    assert.equal(lens(has,152),missed.requests[0]);
  }
});
