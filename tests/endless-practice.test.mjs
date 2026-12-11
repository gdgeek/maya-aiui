import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessDescent as descent } from '../pages/index/endless-descent.js';
import { endlessFlight as flight } from '../pages/index/endless-flight.js';
import { createEndlessReplay } from '../pages/index/endless-replay.js';
import { createPractice } from '../pages/index/endless-practice.js';

const at = (s,t) => t * 1000 / (120 * s.duration);
const ctx = new Proxy({}, {get: (obj,key) => obj[key] ?? (()=>{})});
function loss(game, taps=[]) {
  const s = game.create(()=>.19,{duration:1750});
  const r = createEndlessReplay(game,s);
  for (let t=1;t<=5000 && !s.ended;t++) {
    const tap=taps.includes(t);
    game[tap?'tap':'step'](at(s,t),s);
    if (tap || s.ended || t%11===0) r.capture(s,tap);
  }
  assert.ok(s.ended);
  return r;
}

for (const game of [descent,flight]) {
  test(game.id+' accepts a real tap at the held cue without editing the original result',()=>{
    const r=loss(game), plan=r.suggestion(), death=r.frame(r.end);
    const demo=r.exampleFrame(plan.until);
    assert.ok(plan.tap);
    for (const chunk of [16,97,211]) {
      const p=createPractice(game,r,plan);
      const start=r.leadIn(plan.tick);
      assert.equal(p.tick,start);
      p.advance(899);
      assert.equal(p.tick,start);
      const data={hearts:['old'],nextAction:'old',title:'原成绩'};
      const hud=p.draw(ctx,data);
      assert.match(hud.title,/等圆圈变白/);
      assert.deepEqual(hud.hearts,[]);
      assert.equal(hud.nextAction,'');
      assert.equal(data.title,'原成绩');
      const due=1+(plan.tick-start)/.06;
      for (let ms=0;ms<due;ms+=chunk) p.advance(Math.min(chunk,due-ms));
      p.advance(450);
      assert.equal(p.tick,plan.tick);
      assert.equal(p.draw(ctx,{}).title,'现在点一下');
      p.tap();
      p.advance(100);
      assert.equal(p.tick,plan.tick+6);
      p.advance((r.end-p.tick)/.06);
      assert.equal(p.done,false,'the original impact alone does not clear practice');
      p.advance(10000);
      assert.ok(p.done && p.won);
      assert.equal(p.tick,plan.until+18);
      const final=p.draw(ctx,{});
      assert.match(final.right,/单击回成绩.*长按(再练|练原速)/);
      p.tap(); p.advance(10000);
      assert.deepEqual(p.draw(ctx,{}),final);
      assert.deepEqual(r.exampleFrame(plan.until),demo);
      assert.deepEqual(r.frame(r.end),death);
      assert.deepEqual(r.suggestion(),plan);
    }
  });

  test(game.id+' needs the player to act, and restarting from the decision gives time to read',()=>{
    const r=loss(game), plan=r.suggestion();
    const p=createPractice(game,{...r,leadIn:()=>plan.tick},plan);
    p.advance(899);
    assert.match(p.draw(ctx,{}).title,/等圆圈变白/);
    p.advance(1);
    assert.match(p.draw(ctx,{}).title,/现在点/);
    p.advance(760);
    assert.match(p.draw(ctx,{}).title,/慢了一拍/);
    p.advance(10000);
    assert.ok(p.done && !p.won);
    assert.equal(p.tick,r.end);
    assert.equal(p.draw(ctx,{}).prompt,game.endHint(r.frame(r.end)));
    const retry=createPractice(game,{...r,leadIn:()=>plan.tick},plan);
    retry.tap();
    retry.advance(10000);
    assert.ok(retry.won);
  });

  test(game.id+' holding skips the recorded wrong press, but the player can still make it',()=>{
    const taps=game===descent?[70,130]:[150,278];
    const r=loss(game,taps), plan=r.suggestion();
    assert.equal(plan.tap,false);
    const p=createPractice(game,r,plan);
    assert.match(p.draw(ctx,{}).title,/先别点/);
    p.advance(10000);
    assert.ok(p.done && p.won);
    const retry=createPractice(game,r,plan);
    const next=taps.find(t=>t>plan.tick);
    retry.advance(900+(next-retry.tick)/.06);
    assert.equal(retry.tick,next);
    retry.tap(); retry.advance(10000);
    assert.ok(retry.done && !retry.won);
    assert.match(retry.draw(ctx,{}).title,/先别点/);
  });
}

test('no suggestion gives no drill',()=>assert.equal(createPractice(flight,null,null),null));

test('a temporary shield hit or delaying a fall without landing cannot pass',()=>{
  for (const game of [flight,descent]) {
    const r=loss(game), plan=r.suggestion();
    const altered={...game,step(progress,s) {
      game.step(progress,s);
      if (game===flight && s.tick>=plan.tick && s.tick<plan.tick+48) s.invulnerable=1;
      if (game===descent && s.tick===plan.until+18) s.floor=0;
    }};
    const p=createPractice(altered,r,plan);
    p.advance(900+(plan.tick-p.tick)/.06);
    p.tap(); p.advance(10000);
    assert.ok(p.done && !p.won);
    assert.match(p.draw(ctx,{}).prompt,game===flight?/护盾/:/落稳/);
  }
});

for(const game of [flight,descent]) test(game.id+' graduates to real time without a scripted tap or freeze',()=>{
  const r=loss(game), plan=r.suggestion();
  const slow=createPractice(game,r,plan);
  slow.advance(900+(plan.tick-slow.tick)/.06);
  slow.tap(); slow.advance(10000);
  assert.equal(slow.nextSpeed,1);
  assert.match(slow.draw(ctx,{}).right,/练原速/);
  const fast=createPractice(game,r,plan,slow.nextSpeed);
  assert.match(fast.draw(ctx,{}).left,/原速/);
  fast.advance(900+(plan.tick-fast.tick)/.12+50);
  assert.equal(fast.tick,plan.tick+6);
  fast.tap(); fast.advance(10000);
  assert.ok(fast.won);
  const missed=createPractice(game,r,plan,1);
  missed.advance(10000);
  assert.equal(missed.nextSpeed,.75);
  assert.match(missed.draw(ctx,{}).right,/练0.75倍速/);
  const tiny={...r,leadIn:()=>plan.tick-47};
  const near=createPractice(game,tiny,plan,1);
  assert.match(near.draw(ctx,{}).left,/半速/);
  near.advance(900+47/.06);
  near.tap(); near.advance(10000);
  assert.ok(near.won && near.nextSpeed===.5);
});

test('an early steering hit spends a shield even if it fades before the decision, an inherited flash does not',()=>{
  const r=loss(flight), plan=r.suggestion(), start=r.leadIn(plan.tick);
  assert.ok(plan.tick-start>48);
  for (const hit of [false,true]) {
    const replay={...r,frame(t){return {...r.frame(t),invulnerable:t===start?12:0};}};
    const game={...flight,step(progress,s){
      flight.step(progress,s);
      if(hit && s.tick===start+24) s.invulnerable=48;
    }};
    const p=createPractice(game,replay,plan);
    p.tap(); p.advance(500);
    assert.equal(p.done,hit);
    if(hit) assert.match(p.draw(ctx,{}).prompt,/护盾/);
  }
});

for(const game of [descent,flight]) test(game.id+' never cues a hold or a missed window, and distinguishes extra taps',()=>{
  const hold=loss(game,game===descent?[70,130]:[150,278]);
  const wait=hold.suggestion(), quiet=createPractice(game,hold,wait);
  assert.equal(wait.tap,false);
  quiet.advance(900+(wait.tick-quiet.tick)/.06);
  assert.equal(quiet.cue,'');
  quiet.advance(10000);
  assert.equal(quiet.cue,'chime');
  const r=loss(game), plan=r.suggestion(), late=createPractice(game,r,plan);
  late.advance(900+(plan.tick-late.tick)/.06+800);
  assert.equal(late.cue,'');
  const twice=createPractice(game,r,plan);
  twice.advance(900+(plan.tick-twice.tick)/.06);
  assert.equal(twice.cue,'step2');
  twice.tap(); twice.tap();
  assert.equal(twice.cue,'');
  assert.match(twice.draw(ctx,{}).prompt,/点了2次/);
  twice.advance(10000);
  assert.ok(twice.done && !twice.won);
  assert.match(twice.draw(ctx,{}).title,/点了2次/);
});

for(const game of [descent,flight]) test(game.id+' eases a missed real-time turn back in at three-quarter speed on the identical branch',()=>{
  const r=loss(game),plan=r.suggestion(),original=r.frame(r.end);
  const fast=createPractice(game,r,plan,1);
  fast.advance(20000);
  assert.equal(fast.nextSpeed,.75);
  for(const delay of [0,195,290,365]) {
    const p=createPractice(game,r,plan,fast.nextSpeed);
    const decision=650+(plan.tick-p.tick)/.09;
    assert.match(p.draw(ctx,{}).focus,/0.75/);
    p.advance(decision-1);
    assert.equal(p.cue,'');
    assert.equal(p.tick,plan.tick-1);
    p.advance(1+delay);
    assert.equal(p.cue,'step2');
    assert.equal(p.tick,plan.tick+Math.floor(Math.max(0,delay-200)*.09));
    p.tap();
    assert.equal(p.cue,'');
    p.advance(20000);
    assert.ok(p.won);
    assert.equal(p.nextSpeed,1);
    assert.match(p.draw(ctx,{}).right,/练原速/);
  }
  const miss=createPractice(game,r,plan,.75);
  miss.advance(20000);
  assert.ok(miss.done && !miss.won);
  assert.equal(miss.nextSpeed,.5);
  assert.match(miss.draw(ctx,{}).right,/练半速/);
  const short=createPractice(game,{...r,leadIn:()=>plan.tick-47},plan,.75);
  assert.match(short.draw(ctx,{}).focus,/半速/);
  assert.deepEqual(r.frame(r.end),original);
});

for(const game of [descent,flight]) test(game.id+' never suggests a timed turn after breaking a hold route',()=>{
  const taps=game===descent?[70,130]:[150,278],r=loss(game,taps),plan=r.suggestion();
  const fast=createPractice(game,r,plan,1);
  fast.advance(900+(taps.find(t=>t>plan.tick)-fast.tick)/.12);
  fast.tap();fast.advance(20000);
  assert.ok(fast.done && !fast.won);
  assert.equal(fast.nextSpeed,.5);
  assert.match(fast.draw(ctx,{}).right,/练半速/);
});

for (const game of [descent,flight]) test(game.id+' glasses keep one legend through the signal and wait for a verified finish',()=>{
  const replay=loss(game), plan=replay.suggestion();
  for (const speed of [.5,.75,1]) {
    const p=createPractice(game,replay,plan,speed);
    const focus=()=>p.draw(ctx,{}).focus;
    const legend=focus();
    const ready=speed===.75?650:900;
    const decision=ready+(plan.tick-p.tick)/(.12*speed);
    p.advance(decision-1);
    assert.equal(focus(),speed===1?'':legend);
    p.advance(1);
    assert.equal(p.cue,speed===1?'':'step2');
    assert.equal(focus(),speed===1?'':legend);
    p.tap();
    while (!p.done) {
      assert.equal(focus(),'');
      p.advance(33);
    }
    assert.ok(p.won);
    assert.equal(p.cue,'chime');
  }
  const missed=createPractice(game,replay,plan);
  missed.advance(900+(plan.tick-missed.tick+16)/.06+480);
  assert.equal(missed.cue,'');
  assert.match(missed.draw(ctx,{}).focus,/错过/);
  const hold=loss(game,game===descent?[70,130]:[150,278]);
  const p=createPractice(game,hold,hold.suggestion());
  while (!p.done) {
    assert.equal(p.draw(ctx,{}).focus,'双竖线，先别点');
    p.advance(47);
  }
  assert.ok(p.won);
});
