import assert from 'node:assert/strict';
import test from 'node:test';
import {drawLessonMark,lessonLine,lessonPosition,replayMark} from '../pages/index/endless-lesson.js';
import {endlessFlight as flight} from '../pages/index/endless-flight.js';
import {endlessDescent as descent} from '../pages/index/endless-descent.js';
import {createEndlessReplay} from '../pages/index/endless-replay.js';
import {createPractice} from '../pages/index/endless-practice.js';

function canvas() {
  const marks=[];
  const ctx=new Proxy({},{get:(obj,key)=>obj[key]??((...args)=>marks.push([key,...args]))});
  return {ctx,marks};
}

test('the local wait ring fills without drawing a tap arrow and a silent replay adds no symbol',()=>{
  const frame=(lessonMark,lessonProgress)=>{
    const {ctx,marks}=canvas();
    drawLessonMark(ctx,16,24,{lessonMark,lessonProgress});
    return marks;
  };
  assert.deepEqual(frame('quiet'),[]);
  for(const p of [.1,.5,.99]) {
    const ring=frame('wait',p);
    const arc=ring.filter(([op])=>op==='arc').at(-1);
    assert.ok(Math.abs(arc[5]-arc[4]-2*Math.PI*p)<1e-8);
    assert.ok(!ring.some(([op])=>op==='fillRect'));
  }
  assert.equal(frame('hold').filter(([op])=>op==='fillRect').length,2);
  assert.ok(frame('tap').some(([op,x,y,w,h])=>op==='fillRect' && x===14 && y===17 && w===4 && h===8));
});

test('late frames preserve each landmark, repeated paints spend no time, and example labels describe the new route',()=>{
  const seen={},plan={tick:120,until:300,tap:true};
  const at=ms=>lessonPosition(0,240,plan,ms,seen);
  for(const [ms,tick] of [[0,0],[9000,120],[10199,120],[18000,240],[27000,120],[27599,120],[36000,300],[36899,300]]) {
    assert.equal(at(ms).tick,tick);
    assert.equal(at(ms).tick,tick);
  }
  assert.equal(at(36900),null);
  assert.equal(lessonLine({tick:120,choice:true},{lane:0},plan,240,false),'下次在这里换到下路');
  assert.equal(lessonLine({tick:120,example:true},{lane:1},plan,240,false),'示范 · 已换道');
  for(const tick of [120,121,240,299]) {
    const at={tick,example:true};
    assert.equal(lessonLine(at,{direction:tick<220?-1:1},plan,240,false),'示范 · 已掉头');
    assert.equal(lessonLine(at,{lane:1},{...plan,tap:false},240,true),'示范 · 没有点');
  }
  assert.match(lessonLine({tick:300,example:true},{lane:1},plan,240,false),/长按练这段/);
  assert.equal(lessonLine({tick:240},{ended:'hit',impact:{trailer:true}},plan,240,false),'原局 · 撞上尾弹');
  assert.doesNotMatch(lessonLine({tick:10},{},null,240,false),/练这段/);
});

for(const game of [flight,descent]) test(game.id+' the visible practice button and audible cue agree on the same recorded decision',()=>{
  const s=game.create(()=>.19), replay=createEndlessReplay(game,s);
  for(let t=1;t<2000 && !s.ended;t++) {
    game.step(t/120,s);
    replay.capture(s);
  }
  const plan=replay.suggestion();
  assert.ok(plan.tap);
  let view;
  const observed={...game,draw(c,p,state,v){view=v;game.draw(c,p,state,v);}};
  const {ctx}=canvas(), practice=createPractice(observed,replay,plan);
  const draw=()=>{practice.draw(ctx,{});return view.lessonMark;};
  assert.equal(draw(),'wait');
  for(let i=0;i<100 && !practice.cue;i++) {
    practice.advance(60);
    assert.equal(draw()==='tap',practice.cue==='step2');
  }
  assert.equal(draw(),'tap');
  practice.tap();
  assert.equal(draw(),'quiet');
  practice.advance(9000);
  assert.ok(practice.won);
  assert.equal(draw(),'clear');
  assert.deepEqual(replay.frame(replay.end),s);
});

test('the actual fatal contact remains visible over the cockpit without mutating replay state',()=>{
  const s=flight.create(()=>0);
  flight.step(10,s);
  assert.equal(s.ended,'hit');
  const before=structuredClone(s),{ctx,marks}=canvas();
  flight.draw(ctx,s.tick/120,s,{focusPlay:true,lessonMark:'quiet'});
  const [,x,y,r]=marks.filter(([op])=>op==='arc').at(-1);
  assert.equal(r,3);
  assert.ok(s.bullets.some(p=>p.wave===s.impact.wave && p.x===x && p.y===y));
  assert.deepEqual(s,before);
});

test('the proposed turn points the same way before and after the demonstration acts',()=>{
  const plan={tick:45,tap:true};
  for(const [before,after,dir] of [
    [{lane:0},{lane:1},'down'],[{lane:1},{lane:0},'up'],
    [{direction:-1},{direction:1},'right'],[{direction:1},{direction:-1},'left'],
  ]) {
    const choice={choice:true,tick:45}, example={example:true,tick:45};
    const route=replayMark(choice,before,plan);
    assert.deepEqual(route,{lessonMark:'route',lessonDirection:dir});
    assert.deepEqual(replayMark(example,after,plan),route);
    assert.equal(replayMark({...example,tick:46},after,plan).lessonMark,'quiet');
    assert.equal(replayMark(choice,before,{...plan,tap:false}).lessonMark,'hold');
    for(const lessonMark of ['route','tap']) {
      const {ctx,marks}=canvas();
      drawLessonMark(ctx,30,30,{...route,lessonMark});
      const [,x,y,w,h]=marks.at(-1);
      assert.equal(ctx.fillStyle,lessonMark==='tap'?'#000000':'#ffffff');
      assert.deepEqual([x,y,w,h],{
        right:[36,29,1,2],left:[23,29,1,2],down:[29,36,2,1],up:[29,23,2,1],
      }[dir]);
    }
  }
});

for(const game of [flight,descent]) test(game.id+' a missed drill shows the decision again without rewinding the real run or inviting a tap',()=>{
  const s=game.create(()=>.19), replay=createEndlessReplay(game,s);
  for(let t=1;t<5000 && !s.ended;t++) {
    game.step(t*1000/(120*s.duration),s);
    if(s.ended || t%10===0) replay.capture(s);
  }
  const plan=replay.suggestion(), saved=replay.frame(replay.end);
  assert.ok(plan.tap);
  for(const speed of [.5,.75,1]) {
    let painted;
    const practice=createPractice({...game,draw(c,p,state,view){painted={state,view};game.draw(c,p,state,view);}},replay,plan,speed);
    practice.advance(20000);
    assert.ok(practice.done && !practice.won);
    const {ctx}=canvas(),hud=practice.draw(ctx,{});
    assert.match(hud.title,/漏了，这里/);
    assert.equal(painted.state.tick,plan.tick);
    assert.equal(painted.view.lessonMark,'route');
    assert.equal(practice.tick,replay.end);
    assert.equal(practice.cue,'');
    assert.deepEqual(replay.frame(replay.end),saved);
  }
});
