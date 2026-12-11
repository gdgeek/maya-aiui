import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound } from '../pages/index/round-runtime.js';

const stage=weekOneStages[4], {game,tier,duration}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),
  {tier,duration,difficulty:tier/2,roundSeed:seed});

function trace(paint) {
  const marks=[];
  const ctx=new Proxy({}, {get:(target,key)=>target[key] ?? ((...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([key,...args]);
  })});
  paint(ctx);
  return marks;
}
const has=(marks,...prefix)=>marks.some(m=>prefix.every((v,i)=>m[i]===v));
const lamps=marks=>[128,216].filter(x=>has(marks,'arc',x,49,8));

const eyes=marks=>[150,194].filter(x=>has(marks,'arc',x,46,15));

test('all eight shuffle variants wink with a single lamp and never signal an early win',()=>{
  const variants=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    const side=s.winkRight?1:-1;
    variants.add(game.replayVariant(s));
    assert.equal(game.replayVariant(s),side*(s.decoys.length+(s.syncopated?2:0)));
    assert.deepEqual(eyes(trace(ctx=>game.draw(ctx,0,s))),[]);
    s.decoys.forEach((at,i)=>{
      const direction=i?-side:side;
      const marks=trace(ctx=>game.draw(ctx,at,s));
      assert.deepEqual(eyes(marks),[172+22*direction]);
      assert.ok(has(marks,'arc',172+17*direction,46,4));
      assert.equal(tapRound(game,at,structuredClone(s)),'lose');
    });
    const [go]=game.demo(s);
    assert.deepEqual(eyes(trace(ctx=>game.draw(ctx,go,s))),[150,194]);
    assert.equal(tapRound(game,go,s),'win');
  }
  assert.deepEqual(variants,new Set([-4,-3,-2,-1,1,2,3,4]));
});

test('both departures keep the passenger, only a quick start earns the running shoes and shades',()=>{
  for (const seed of [0,1,3,6]) {
    const s=make(seed), before=structuredClone(s);
    const pose=(at,t)=>trace(ctx=>game.outcome(ctx,t,s,true,at));
    const [quick]=game.demo(s), ordinary=s.center;
    assert.equal(game.perfect(quick,s),true);
    assert.equal(game.perfect(ordinary,s),false);
    assert.equal(tapRound(game,ordinary,structuredClone(s)),'win');
    for (const at of [ordinary,quick]) {
      const end=pose(at,1);
      assert.ok(has(end,'arc',172,20,6));
      assert.deepEqual(lamps(end),[128,216]);
      assert.ok(!has(end,'fillRect',111,65,18,12));
      for(const x of [92,252]) {
        assert.equal(has(end,'arc',x,74,8),at===ordinary);
        for(const side of [-1,1])
          assert.equal(has(end,'arc',x+side*5,61,2.5),at===ordinary);
      }
      assert.equal(has(end,'fillRect',166,18,12,2),at===quick);
      assert.deepEqual(pose(at,2),end);
      assert.deepEqual(pose(at,.4),pose(at,.4));
    }
    const soles=t=>pose(quick,t).filter(m=>m[0]==='fillRect' && m[3]===4 && m[4]===2);
    const a=soles(.25),b=soles(.5);
    assert.equal(a.length,2);
    assert.equal(b.length,2);
    assert.ok((a[0][2]-a[1][2])*(b[0][2]-b[1][2])<0,'feet alternate above the road');
    assert.deepEqual(s,before);
  }
});

test('ordinary slippers take one step each and reduced motion holds both feet down',()=>{
  const s=make(0);
  const walk=(t,reducedMotion=false)=>trace(ctx=>game.outcome(ctx,t,s,true,s.center,{reducedMotion}));
  assert.ok(has(walk(.25),'arc',88,69,8));
  assert.ok(has(walk(.25),'arc',252,74,8));
  assert.ok(has(walk(.75),'arc',92,74,8));
  assert.ok(has(walk(.75),'arc',256,69,8));
  for(const t of [0,.25,.75]) assert.deepEqual(walk(t,true),walk(1));
});

test('ranked departures retain the original wheels and never acquire campaign variants',()=>{
  const raw=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(raw,stage),s=make(1,ranked);
  assert.equal(ranked.replayVariant,undefined);
  const marks=trace(ctx=>ranked.outcome(ctx,1,s,true,s.windowCenters[0]-.1));
  assert.ok(has(marks,'fillRect',111,65,18,12));
  assert.ok(!has(marks,'arc',172,20,6));
});

test('watching the eyes every 90 ms allows both starts with 180 ms reaction time',()=>{
  for(let seed=0;seed<128;seed++) for(const quick of [true,false]) {
    const s=make(seed);
    let tapped=false;
    for(let ms=seed%90;ms<duration;ms+=90) {
      const frame=trace(ctx=>game.draw(ctx,ms/duration,s));
      const stars=[150,194].filter(x=>has(frame,'moveTo',x,39));
      const both=eyes(frame).length===2;
      assert.equal(stars.length,game.perfect(ms/duration,s)?2:0);
      if(!both || Boolean(stars.length)!==quick) continue;
      const at=(ms+180)/duration;
      assert.equal(tapRound(game,at,s),'win');
      assert.equal(game.perfect(at,s),quick);
      tapped=true;
      break;
    }
    assert.ok(tapped);
  }
});
