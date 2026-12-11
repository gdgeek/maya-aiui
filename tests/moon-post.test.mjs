import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,guideVisible,playTap,updateRound} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';

const stage=campaignStages[0], {game,tier,duration}=stage;
function make(seed,g=game) {
  const profile={tier,duration,roundSeed:seed};
  return {...g.create(roundRandom(g.id,seed),profile),...profile};
}
function draw(s,p,hit,animation=1,reducedMotion=false,resultMarked=false) {
  const marks=[],before=structuredClone(s);
  const c=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite),op);
    marks.push([op,...args]);
  }});
  const view={duration:campaignDuration(stage),reducedMotion,resultMarked};
  if(hit==null) game.draw(c,p,s,view);
  else game.outcome(c,animation,s,hit,p,view);
  assert.deepEqual(s,before);
  return marks;
}
const has=(ops,op,x,y)=>ops.some(([name,a,b])=>name===op && Math.abs(a-x)<1e-6 && Math.abs(b-y)<1e-6);
const xAt=(s,p)=>172+s.mailSide*278*(p-s.center);

test('both directions light the fixed envelope exactly through the forgiving catch, with a single centre star',()=>{
  const sides=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), mid=s.center, x=xAt(s,mid);
    sides.add(s.mailSide);
    assert.equal(game.replayVariant(s),s.mailSide);
    assert.deepEqual(game.demo(s),[mid]);
    assert.equal(s.halfWidth,.163);
    for(const delta of [-.164,-.163,-.042,-.04,0,.04,.042,.163,.164]) {
      const p=mid+delta, ready=Math.abs(delta)<=.163, exact=Math.abs(delta)<.041;
      const ops=draw(s,p);
      assert.equal(has(ops,'moveTo',x-3,51)||has(ops,'moveTo',x,48),ready);
      assert.equal(has(ops,'moveTo',x,48),exact);
      assert.equal(game.perfect(p,s),exact);
      assert.equal(playTap(game,p,structuredClone(s),null).verdict,ready?'win':delta<0?null:'lose');
    }
    assert.equal(updateRound(game,mid+.164,s).verdict,'lose');
    for(const ms of [-150,150]) assert.ok(game.perfect(mid+ms/campaignDuration(stage),s));
  }
  assert.deepEqual(sides,new Set([-1,1]));
});

test('early practice presses keep the real cue and precision, including a silent reduced-motion response',()=>{
  for(const seed of [2,7]) for(const misses of [2,3]) {
    const s=make(seed), cues=createArcadeCues(game);
    let guide=openingGuide(game,s,misses);
    for(const p of [.01,.05,.11]) {
      const action=playTap(game,p,s,guide);
      assert.equal(action.ignored,true);
      assert.equal(action.verdict,null);
      assert.equal(cues.tap(p,s),null);
      guide=action.guide;
      assert.ok(guideVisible(guide,p,p));
      assert.equal(guide.at,s.center);
      assert.match(game.hint(p,s),/还能寄/);
      assert.ok(has(draw(s,p+.01,null,1,true),'fillRect',165,56));
    }
    assert.equal(cues.update(s.center-s.halfWidth,s),'pop');
    assert.equal(cues.update(s.center,s),null);
    assert.equal(playTap(game,s.center,s,guide).verdict,'win');
    assert.ok(game.perfect(s.center,s));
  }
});

test('the catch starts at the actual press, the seal records precision and a miss shows the ordinary catch',()=>{
  for(const seed of [2,7]) {
    const s=make(seed), x=xAt(s,s.center), d=s.mailSide, late=s.center+.1;
    assert.ok(has(draw(s,late,true,0),'arc',xAt(s,late),21));
    assert.ok(has(draw(s,s.center,true),'moveTo',x+d*55,59));
    assert.ok(!has(draw(s,late,true),'moveTo',x+d*55,59));
    const miss=s.center+s.halfWidth+.001;
    assert.ok(has(draw(s,miss,false),'moveTo',169,51));
    assert.deepEqual(draw(s,miss,false),draw(s,miss,false,2));
  }
});

test('ranked mail keeps the original route, state, and harmless early practice presses',()=>{
  const base=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(base,{tier});
  const s=make(3,ranked), before=structuredClone(s);
  assert.equal(s.mailSide,undefined);
  assert.equal(ranked.replayVariant,undefined);
  assert.equal(ranked.instruction(s),ranked.prompt);
  assert.doesNotMatch(ranked.prompt,/变白/);
  assert.equal(ranked.tap(.01,s),null);
  assert.deepEqual(s,before);
  assert.equal(ranked.tap(s.center,s),'win');
});

test('sampling only the envelope every 90 ms leaves time to react in either direction',()=>{
  const ms=campaignDuration(stage);
  for(let seed=0;seed<128;seed++) for(const mode of ['first','star','recover']) {
    const s=make(seed);
    if(mode==='recover') assert.ok(playTap(game,.04,s,null).ignored);
    let hit=false;
    for(let time=seed%90;time<ms;time+=90) {
      const marks=draw(s,time/ms);
      const star=has(marks,'moveTo',172,48);
      if(!star && (mode==='star' || !has(marks,'moveTo',169,51))) continue;
      const press=(time+180)/ms;
      assert.equal(playTap(game,press,s,null).verdict,'win');
      if(mode==='star') assert.ok(game.perfect(press,s));
      hit=true;
      break;
    }
    assert.ok(hit,mode+' '+seed);
  }
});

test('the first miss teaches the actual white envelope before retry, even after an early press or a stalled frame',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), entry=s.center-s.halfWidth;
    playTap(game,entry-.05,s,null);
    const clean={...s,earlyAt:null};
    for(const at of [s.center+s.halfWidth+.001,1]) {
      const frame=t=>draw(s,at,false,t,false,true);
      assert.deepEqual(frame(0),draw(s,at));
      assert.deepEqual(frame(.24),draw(clean,entry-.055));
      const held=frame(449/650);
      assert.deepEqual(held,frame(1));
      assert.ok(has(held,'moveTo',169,51));
      assert.ok(!has(held,'moveTo',172,48));
      assert.ok(!has(held,'fillRect',165,56));
      assert.ok(!has(held,'moveTo',4,4));
      assert.ok(has(draw(s,at,false),'moveTo',4,4));
      assert.deepEqual(draw(s,at,false,0,true,true),draw(s,at,false,1,true,true));
      assert.ok(has(draw(s,at,false,0,true,true),'moveTo',169,51));
      const moon=held.find(([op,,,r])=>op==='arc' && r===17);
      const shown=s.center+(moon[1]-172)/(278*s.mailSide);
      assert.equal(playTap(game,shown,structuredClone(s),null).verdict,'win');
      assert.ok(!game.perfect(shown,s));
    }
  }
});
