import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,openingGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

const stage=weekOneStages[8], {game,tier,duration}=stage;
function start(seed,g=game) {
  return createRoundState(g,roundRandom(game.id,seed),{tier,duration,roundSeed:seed,difficulty:0});
}

test('four coffee orders allow neither, first, second or both without changing the ranked pairs or scan',()=>{
  const base=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(base,stage);
  assert.equal(ranked.retryPlan,undefined);
  assert.equal(ranked.replayVariant,undefined);
  const layouts=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=start(seed), r=start(seed,ranked);
    assert.deepEqual(r,start(seed,base));
    assert.notEqual(r.plan[0],r.plan[1]);
    // Recreate the original campaign draw, including its two-change branch.
    const random=roundRandom(game.id,seed);
    const old=base.create(random,{tier,duration,roundSeed:seed,difficulty:0});
    if(random()<.4) old.lamps=old.plan.map(v=>!v);
    const taps=game.demo(s);
    assert.deepEqual(game.demo(old),[[.31],[.77],[.31,.77]][game.replayVariant(old)-1]);
    assert.equal(r.serveAt,undefined);
    const before=[...r.lamps];
    playTap(ranked,.42,r,null);
    assert.deepEqual(r.lamps,[!before[0],before[1]]);
    const variant=game.replayVariant(s);
    assert.deepEqual(taps,[[],[.31],[.30+.13],[.31,.31+.14+.13]][variant]);
    layouts.add([s.plan,variant].join('/'));
    for(const delta of [-150,0,150]) {
      const copy=structuredClone(s);
      for(const p of taps) playTap(game,p+delta/duration,copy,null);
      if(variant<2) {
        assert.equal(updateRound(game,copy.serveAt-.001,copy).verdict,null);
        assert.equal(updateRound(game,copy.serveAt+1090/duration,copy).verdict,null);
        assert.equal(copy.solvedAt,null);
        assert.equal(updateRound(game,copy.serveAt+1110/duration,copy).verdict,null);
      }
      assert.equal(updateRound(game,copy.solvedAt+.11,copy).verdict,'win');
      assert.ok(game.perfect(1,copy));
    }
  }
  assert.equal(layouts.size,16);
});

test('a guided wrong pour can be undone in the same frame and the other cup still gets its cue',()=>{
  for(const seed of [0,1,2]) {
    const s=start(seed);
    let guide=openingGuide(game,s,3);
    const first=guide.at;
    // Turn a matching left cup into a mismatch. When left started wrong,
    // tapping twice instead makes the same recoverable mistake.
    if(first<s.serveAt) guide=playTap(game,.18,s,guide).guide;
    assert.equal(updateRound(game,.22,s).verdict,null);
    guide=playTap(game,.22,s,guide).guide;
    assert.match(game.hint(.22,s),/还能改/);
    assert.match(game.retryHint(s),/改回/);
    assert.ok(guide.at>.22 && guide.at<.54);
    assert.equal(updateRound(game,guide.at,s).verdict,null);
    guide=playTap(game,guide.at,s,guide).guide;
    if(s.lamps[1]!==s.plan[1]) {
      assert.ok(guide.at>s.serveAt && guide.at<1);
      assert.equal(updateRound(game,guide.at,s).verdict,null);
      playTap(game,guide.at,s,guide);
    }
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
  }
});

test('coffee guidance never promises a repair after the frame leaves or too close to its edge',()=>{
  const s=start(0);
  const initial=openingGuide(game,s,3);
  const wrong=playTap(game,.22,s,initial);
  assert.equal(s.serveAt,.54);
  // Restore, then spoil the order at the very end of the extra beat.
  const restored=playTap(game,.539,s,wrong.guide);
  const {guide}=playTap(game,.54+510/duration,s,restored.guide);
  assert.equal(guide,null);
  assert.equal(updateRound(game,s.serveAt,s).verdict,'lose');
  assert.equal(game.retryPlan(s.serveAt,s,s.serveAt),null);
});

test('coffee splashes follow the real pour, honour reduced motion and leave the order intact',()=>{
  const s=start(1);
  playTap(game,.31,s,null);
  const before=structuredClone(s);
  function draw(p,reducedMotion,d=duration) {
    const commands=[];
    const ctx=new Proxy({}, {get:(_,op)=>(...args)=>{
      assert.ok(args.every(Number.isFinite));
      commands.push([op,...args]);
    }});
    game.draw(ctx,p,s,{reducedMotion,duration:d});
    return commands.filter(([op,_x,y,w,h])=>op==='fillRect' && y<50 && w===3 && h===4);
  }
  const mid=draw(.31+220/duration,false);
  assert.equal(mid.length,2);
  assert.deepEqual(draw(.31+220/(duration*2),false,duration*2),mid);
  assert.deepEqual(draw(.31+220/duration,true),[]);
  assert.deepEqual(draw(.4,false),[]);
  assert.deepEqual(s,before);
});

test('the frame, sound, guide and real tap move together, including a late repair',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=start(seed);
    const left=s.plan[0]!==s.lamps[0], right=s.plan[1]!==s.lamps[1];
    const steps=game.lessonSteps(s);
    assert.equal(steps.length,Number(left)+Number(right));
    if(!right) continue;
    assert.match(steps.at(-1),/第二杯/);
    let guide=openingGuide(game,s,3);
    if(left) {
      const at=seed%2 ? .16 : .51;
      guide=playTap(game,at,s,guide).guide;
      assert.equal(s.serveAt,Math.max(at+540/duration,Math.min(.54,at+.14)));
    } else assert.equal(s.serveAt,.30);
    assert.ok(guide.at>s.serveAt);
    const before=structuredClone(s);
    playTap(game,s.serveAt-.001,before,guide);
    assert.notEqual(before.lamps[0],before.plan[0]);
    assert.ok(before.serveAt>=Math.max(.54,s.serveAt) && before.serveAt<=.54+540/duration);
    assert.equal(before.lamps[1],s.lamps[1]);
    const cues=createArcadeCues(game);
    assert.equal(cues.update(s.serveAt-.001,s),null);
    assert.equal(cues.update(s.serveAt,s),'chime');
    assert.equal(cues.update(s.serveAt+.01,s),null);
    const restored=JSON.parse(JSON.stringify(s));
    playTap(game,s.serveAt,restored,guide);
    assert.deepEqual(restored.lamps,restored.plan);
    assert.ok(game.perfect(1,restored));
    assert.equal(updateRound(game,s.serveAt+.1,restored).verdict,'win');
  }
});

// Read the two fill silhouettes, handle directions and the frame itself.
// No state, lesson captions, guide markers or sounds are needed to decide.
function counter(s,p) {
  const seen={order:false,cup:false,second:false,active:false};
  const ctx=new Proxy({
    lineTo(x,y) {
      if(x===141 && y===11)seen.second=true;
    },
    fillRect(x,y,w,h) {
      if(x===157 && w===30 && h===15) {
        if(y===12) seen.order=true;
        if(y===52) seen.cup=true;
      }
    },
    strokeRect(x,y,w,h) {
      if(x===135 && y===40 && w===76 && h===36)
        seen.active=this.lineWidth===3 && this.strokeStyle==='#ffffff';
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,p,s,{reducedMotion:true});
  return seen;
}

test('compare just the two central levels every 110 ms and pour 190 ms later, including a mistaken first order',()=>{
  for(let seed=0;seed<128;seed++) for(const repair of [false,true]) {
    const s=start(seed);
    let pending=null,spoiled=false,win=false;
    assert.equal(counter(s,0).active,false);
    for(let ms=0;ms<duration;ms+=110) {
      if(pending!=null && pending<=ms) {
        playTap(game,pending/duration,s,null);
        pending=null;
      }
      const p=ms/duration,{verdict}=updateRound(game,p,s);
      if(verdict){win=verdict==='win';break}
      const {order,cup,active,second}=counter(s,p);
      if(!active || pending!=null)continue;
      if(order!==cup) pending=ms+190;
      else if(repair && !spoiled && !second) {
        // Spoil the first matching cup before the handoff or win settles.
        playTap(game,p,s,null);
        spoiled=true;
      }
    }
    assert.equal(spoiled,repair);
    assert.equal(win,true);
    assert.equal(game.perfect(1,s),!repair);
  }
});

test('the next pair is hidden until handoff and a missed first order never shows its successor',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=start(seed);
    const other=structuredClone(s);
    other.plan[1]=!s.plan[1];other.lamps[1]=!s.lamps[1];
    for(const p of [0,.08,s.serveAt-.001]) {
      assert.deepEqual(counter(s,p),counter(other,p));
      assert.equal(game.hint(p,s),game.hint(p,other));
    }
    const next=s.plan[0]===s.lamps[0], i=Number(next);
    assert.deepEqual(counter(s,s.serveAt),{order:s.plan[i],cup:s.lamps[i],second:next,active:true});
  }
});

test('the cup itself teaches all four retry routes and stops prompting on confirmation',()=>{
  const paths=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), actions=[];
    function read(p,help=true) {
      const marks=[];
      const c=new Proxy({
        fillRect(x,y,w,h){if(x===167 && y===54 && w===3 && h===9) marks.push('wait')},
        moveTo(x,y){if(x===167 && y===58 && this.lineWidth===2.5) marks.push('tap')},
      },{get:(o,k)=>o[k]??(()=>{})});
      const label=game.draw(c,p,s,{duration,retryHelp:help});
      if(marks.length) assert.match(label,marks[0]==='tap'?/点一下/:/一样/);
      return marks;
    }
    for(let i=0;i<2;i++) {
      const open=i?s.serveAt:.08;
      assert.deepEqual(read(open+400/duration),[]);
      const p=open+500/duration;
      assert.deepEqual(read(p,false),[]);
      const marks=read(p);
      assert.equal(marks.length,1);
      actions.push(marks[0]);
      if(marks[0]==='tap') playTap(game,p,s,null);
      if(!i) {
        assert.equal(updateRound(game,s.serveAt-.001,s).verdict,null);
        assert.equal(s.solvedAt,null);
      }
    }
    const t=s.serveAt+1150/duration;
    updateRound(game,t,s);
    assert.deepEqual(read(t),[]);
    assert.equal(updateRound(game,t+.06,s).verdict,'win');
    assert.equal(game.perfect(1,s),true);
    paths.add(actions.join('/'));
  }
  assert.equal(paths.size,4);
});

test('a quiet order can be spoiled during confirmation, repaired and replayed without revealing the second cup',async()=>{
  const s=start(11), t=s.serveAt+.17;
  assert.deepEqual(game.demo(s),[]);
  updateRound(game,t,s);
  assert.equal(s.solvedAt,t);
  const wrong=playTap(game,t+.01,s,openingGuide(game,s,3));
  assert.equal(s.solvedAt,null);
  assert.ok(wrong.guide.at>t+.01);
  playTap(game,wrong.guide.at,s,wrong.guide);
  assert.equal(updateRound(game,wrong.guide.at+.07,s).verdict,'win');
  assert.equal(game.perfect(1,s),false);
  const {createExample}=await import('../pages/index/result-example.js');
  const fresh=start(11), example=createExample(game,fresh);
  const c=new Proxy({},{get:(o,k)=>o[k]??(()=>{})});
  let second=false;
  for(let i=0;i<200 && !example.done;i++) {
    example.advance(60);
    const hud=example.draw(c,{});
    if(example.progress<fresh.serveAt) assert.doesNotMatch(hud.title+hud.prompt,/两杯都|这一题不用点/);
    else if(hud.prompt.includes('两杯都配好了')) second=true;
  }
  assert.ok(second && example.won && example.done);
});

test('a pour one millisecond before closing keeps its visible cup, sound and next action together',()=>{
  const layouts=new Set();
  for(const ms of [duration*.85,duration,duration*1.45]) for(let seed=0;seed<64;seed++) {
    const s=start(seed);
    if(s.lamps[0]===s.plan[0])continue;
    s.duration=ms;
    const second=s.plan[1]!==s.lamps[1];
    layouts.add([s.plan[0],second].join());
    const at=s.serveAt-1/ms, cues=createArcadeCues(game);
    const {guide}=playTap(game,at,s,openingGuide(game,s,3));
    assert.ok(Math.abs((s.serveAt-at)*ms-540)<1e-6);
    for(const elapsed of [33,220,440,539]) {
      const p=at+elapsed/ms;
      assert.deepEqual(counter(s,p),{order:s.plan[0],cup:s.plan[0],second:false,active:true});
      assert.equal(cues.update(p,s),null);
    }
    assert.equal(counter(s,s.serveAt).second,true);
    assert.equal(cues.update(s.serveAt,s),'chime');
    if(second) {
      assert.ok(guide.at>s.serveAt && guide.at<1);
      playTap(game,guide.at,s,guide);
    }
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.ok(game.perfect(1,s));
  }
  assert.equal(layouts.size,4);
});

test('a late extra pour can be repaired in place but repeated pours cannot stall the second order',()=>{
  const s=start(2);
  let guide=openingGuide(game,s,3);
  for(const p of [.31,.43,.535]) guide=playTap(game,p,s,guide).guide;
  const wrong=s.serveAt-1/duration;
  guide=playTap(game,wrong,s,guide).guide;
  const limit=.54+540/duration;
  assert.equal(s.serveAt,limit);
  assert.equal(counter(s,wrong).second,false);
  // The extra tap spent the last few milliseconds of the extension.
  // There is no time to promise a guided repair, but a real tap still counts.
  assert.equal(guide,null);
  playTap(game,limit-.001,s,null);
  assert.equal(s.serveAt,limit);
  assert.equal(counter(s,limit).second,true);
  if(s.lamps[1]!==s.plan[1]) playTap(game,limit,s,null);
  assert.equal(updateRound(game,1,s).verdict,'win');
  assert.equal(game.perfect(1,s),false);
});
