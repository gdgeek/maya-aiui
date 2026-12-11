import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound, openingGuide, playTap } from '../pages/index/round-runtime.js';

const stage=campaignStages[5], {game,tier,duration}=stage;
const start=(roundSeed,rules=game)=>createRoundState(rules,roundRandom(game.id,roundSeed),{roundSeed,tier,duration});
const center=i=>.08+(i+.5)*.92/3;
function trace(paint) {
  const lines=[], fills=[], frames=[], circles=[];
  let path=[];
  paint({
    beginPath(){path=[];}, closePath(){},
    moveTo(x,y){path.push(x,y);}, lineTo(x,y){path.push(x,y);},
    arc(x,y,r){circles.push([x,y,r]);},
    stroke(){lines.push([...path]);}, fill(){fills.push([...path]);},
    fillRect(x,y,w,h){fills.push([x,y,w,h]);}, strokeRect(x,y,w,h){frames.push([x,y,w,h]);},
  });
  return {lines,fills,frames,circles};
}
const draw=(s,p,rules=game)=>trace(ctx=>rules.draw(ctx,p,s));
const result=(s,p,hit)=>trace(ctx=>game.outcome(ctx,1,s,hit,p,{reducedMotion:true}));
const has=(paths,...points)=>paths.some(path=>points.every((n,i)=>n===path[i]));

test('both entry directions use one lamp, with the same beat even when empty',()=>{
  const layouts=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), direction=game.replayVariant(s);
    layouts.add([direction,s.target].join('/'));
    const flip={...s,target:(s.target+1)%3};
    assert.deepEqual(draw(s,0),draw(flip,0));
    for(let i=0;i<3;i++) {
      const at=center(i), pose=draw(s,at);
      assert.ok(has(pose.fills,122,56,100,22));
      assert.equal(has(pose.fills,150,67,158,60),i===s.target);
      for(const d of [-1,1]) assert.ok(has(pose.fills,172+d*34,60));
      const blank=draw({...s,target:(i+1)%3},at);
      // Only the silhouette and its two eyes may reveal the answer.
      const withoutFace=path=>![[150,67],[163,64,4,6],[177,64,4,6]]
        .some(points=>points.every((n,k)=>path[k]===n));
      pose.fills=pose.fills.filter(withoutFace);
      assert.deepEqual(pose,blank);
      const arriving=draw(s,.08+(i+.01)*.92/3);
      assert.equal(Math.sign(172-arriving.lines[0][0]),direction);
    }
    const [at]=game.demo(s);
    assert.equal(at,center(s.target));
    for(const ms of [-450,-150,0,150,450]) {
      const copy=structuredClone(s), p=at+ms/duration;
      assert.equal(tapRound(game,p,copy),'win');
      assert.equal(game.perfect(1,copy),Math.abs(ms)<=150);
      assert.ok(has(result(copy,p,true).fills,197,33,20,18));
    }
  }
  assert.equal(layouts.size,6);
});

test('the review shows the right shadow and distinguishes misses, jumps and empty floors',()=>{
  for(const seed of [0,1,2,3,4,7]) {
    const s=start(seed);
    for(const p of [.01, ...(s.target ? [center(0)] : []), null]) {
      const copy=structuredClone(s);
      if(p==null) assert.equal(updateRound(game,1,copy).verdict,'lose');
      else {
        assert.equal(tapRound(game,p,copy),null);
        assert.equal(tapRound(game,p,copy),'lose');
      }
      const before=structuredClone(copy);
      const pose=result(copy,p??1,false);
      assert.deepEqual(copy,before);
      assert.ok(has(pose.fills,150,67,158,60));
      const hint=game.retryHint(copy,p??1);
      const ideal=draw(copy,center(s.target)-.25*.92/s.count);
      assert.deepEqual(pose,ideal);
      const hold=trace(c=>game.outcome(c,.2,copy,false,p??1));
      assert.deepEqual(hold,draw(copy,p??center(s.target)+.49*.92/3));
      assert.deepEqual(trace(c=>game.outcome(c,0,copy,false,p??1,{reducedMotion:true})),pose);
      if(p===null) assert.match(hint,/见黑影/);
      else if(p<.08) assert.match(hint,/先等/);
      else assert.match(hint,/空白/);
    }
  }
});

test('watching only the floor every 95 ms and tapping 180 ms later works with or without waiting for stars',()=>{
  for(let seed=0;seed<128;seed++) for(const precise of [false,true]) {
    const s=start(seed);
    let won=false;
    for(let ms=0;ms<duration;ms+=95) {
      const p=ms/duration;
      assert.equal(updateRound(game,p,s).verdict,null);
      const {fills}=draw(s,p);
      if(!has(fills,150,67,158,60) || (precise && !has(fills,138,60)))continue;
      const at=(ms+180)/duration;
      assert.equal(tapRound(game,at,s),'win');
      assert.equal(game.perfect(1,s),precise);
      won=true;
      break;
    }
    assert.ok(won);
  }
});

test('ranked umbrellas always scan left to right, with the original smaller light and no shuffle override',()=>{
  const rules=sprintGamePresentation(stage.chapter.games.find(g=>g.id===game.id),stage);
  assert.equal(rules.replayVariant,undefined);
  for(const seed of [0,1,7]) for(let i=0;i<3;i++) {
    const pose=draw(start(seed,rules),center(i),rules), x=81+91*i;
    assert.deepEqual(pose.frames,[[x-39,6,78,71]]);
    assert.ok(has(pose.fills,x-32,60,64,12));
  }
});

test('a single floor frame distinguishes waiting, perfect timing and a last chance',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=start(seed);
    for(let i=0;i<3;i++) {
      const frame=t=>draw(s,.08+(i+t)*.92/3);
      const dots=t=>frame(t).circles.filter(([,y,r])=>y===67 && r===3);
      const bars=t=>frame(t).fills.filter(a=>a.length===4 && a[1]===65 && a[3]===4);
      assert.equal(dots(.21).length,2);
      assert.ok(dots(.05)[0][0]<dots(.21)[0][0]);
      assert.ok(has(frame(.5).fills,138,60));
      assert.equal(bars(.79).length,2);
      assert.ok(bars(.79)[0][2]>bars(.95)[0][2]);
      assert.deepEqual(dots(.79),[]);
      assert.deepEqual(bars(.21),[]);
    }
  }
});

test('the two eyes at the center alone identify the exact beat and the last chance',()=>{
  for(let seed=0;seed<32;seed++){
    const s=start(seed);
    for(let i=0;i<3;i++) for(const t of [.01,.319,.321,.50,.679,.681,.99]){
      const at=.08+(i+t)*.92/3, live=draw(s,at);
      for(const still of [false,true]){
        const {fills}=trace(ctx=>game.draw(ctx,at,s,{reducedMotion:still}));
        const awake=[163,177].map(x=>has(fills,x,64,4,6));
        const asleep=[162,176].map(x=>has(fills,x,66,6,2));
        const copy=structuredClone(s), hit=tapRound(game,at,copy)==='win';
        assert.equal(awake.every(Boolean),game.perfect(at,copy));
        assert.equal(awake.some(Boolean)||asleep.some(Boolean),hit);
        if(!hit) continue;
        assert.deepEqual(asleep,awake.map(x=>!x));
        if(t<.32) assert.deepEqual(asleep,[true,true]);
        if(t>.68) assert.deepEqual(awake,[true,false]);
        assert.deepEqual(trace(ctx=>game.outcome(ctx,0,copy,true,at)),live);
        assert.deepEqual(trace(ctx=>game.outcome(ctx,0,copy,true,at,{reducedMotion:true})),
          trace(ctx=>game.outcome(ctx,1,copy,true,at)));
      }
    }
  }
});

test('one premature tap teaches waiting on that floor, keeps the guide and permits only an ordinary catch',()=>{
  const ranked=sprintGamePresentation(stage.chapter.games.find(g=>g.id===game.id),stage);
  for(let seed=0;seed<128;seed++) {
    const initial=start(seed), target=initial.target;
    for(let i=-1;i<target;i++) {
      const p=i<0?.03:center(i), s=structuredClone(initial);
      const guide=openingGuide(game,s,3);
      const a=playTap(game,p,s,guide);
      assert.equal(a.verdict,null);
      assert.equal(a.ignored,true);
      assert.equal(a.guide.at,guide.at);
      assert.equal(s.completed,0);
      assert.match(game.hint(p,s),/还能补/);
      const wait=draw(s,p);
      for(const x of [166,174]) assert.ok(has(wait.fills,x,61,4,12));
      assert.equal(tapRound(game,p+.001,structuredClone(s)),'lose');
      assert.equal(updateRound(game,1,structuredClone(s)).verdict,'lose');
      const at=center(target), ready=draw(s,at);
      assert.ok(has(ready.fills,150,67,158,60));
      assert.ok(!has(ready.fills,166,61,4,12));
      assert.ok(!has(ready.fills,138,60));
      assert.equal(tapRound(game,at,s),'win');
      assert.equal(game.perfect(at,s),false);
      assert.match(game.precisionReview(at,s),/补中/);
    }
    const r=start(seed,ranked);
    assert.equal(tapRound(ranked,.03,r),'lose');
    assert.equal(r.umbrellaWaitAt,undefined);
    if(target<2) assert.equal(tapRound(game,center(target+1),initial),'lose');
  }
});
