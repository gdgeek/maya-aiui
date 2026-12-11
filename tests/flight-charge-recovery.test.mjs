import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,openingGuide,playTap,renewGuide,updateRound} from '../pages/index/round-runtime.js';

function run(n,seed,ranked=false) {
  const stage=campaignStages[n-1], {tier,duration}=stage;
  const raw=stage.chapter.games.find(g=>g.id===stage.game.id);
  const game=ranked?sprintGamePresentation(raw,stage):stage.game;
  const s=createRoundState(game,roundRandom(game.id,seed),{tier,difficulty:tier/2,duration,roundSeed:seed});
  let guide=openingGuide(game,s,3);
  return {game,s,get guide(){return guide;},press(p){
    assert.equal(updateRound(game,p,s).verdict,null);
    const result=playTap(game,p,s,guide);
    assert.equal(result.verdict,null);
    guide=result.guide;
  }};
}

test('moon only retires a truly unreachable charge, including after a partial fill',()=>{
  const phases=new Set();
  for(let seed=0;seed<256;seed++) for(const partial of [false,true]) {
    const r=run(15,seed), {s,game:g}=r;
    phases.add(s.phase);
    if(partial) {r.press(.02);r.press(.05);}
    const low=s.target-(s.width-.032*s.difficulty);
    const last=1-(low-s.level)/s.rate;
    assert.equal(updateRound(g,last,s).verdict,null);
    assert.equal(updateRound(g,last+.001,structuredClone(s)).verdict,'lose');
    r.press(last-.002);
    r.press(.999);
    assert.equal(updateRound(g,1,s).verdict,'win','one last millisecond-scale stop remains playable');
  }
  assert.equal(phases.size,3);
  const {game,s}=run(15,0,true);
  assert.equal(updateRound(game,.99,s).verdict,null);
  assert.equal(game.replanOnTap,undefined);
  assert.equal(game.retryPlan,undefined);
});

test('the central black star means precisely the same thing as stopping for a stamp',()=>{
  for(const seed of [0,2,3]) {
    const r=run(15,seed), {game:g,s}=r;
    r.press(.1);
    for(const delta of [-.1,-.041,-.04,0,.04,.041,.1]) {
      const p=.1+(s.target+delta)/s.rate;
      const before=structuredClone(s),marks=[];
      g.draw(new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])}),p,s);
      assert.deepEqual(s,before);
      const stopped=structuredClone(s);
      playTap(g,p,stopped,null);
      assert.equal(marks.some(([op,x,y])=>op==='moveTo' && x===172 && y===21),g.perfect(p,stopped));
    }
  }
});

test('the fourth charge lesson follows actual switch times and stored power, including a second start',()=>{
  for(let seed=0;seed<128;seed++) for(const drift of [-.07,.08]) {
    const r=run(15,seed), {s,game:g}=r;
    const start=r.guide.at+drift;
    r.press(start);
    assert.ok(Math.abs(r.guide.at-start-s.target/s.rate)<1e-9);
    r.press(start+.045);
    const before=structuredClone(s);
    const later=renewGuide(g,s,r.guide,r.guide.at+.002);
    assert.deepEqual(s,before);
    assert.ok(later.at>r.guide.at);
    const canCenter=later.at+(s.target-s.level)/s.rate<1-55/s.duration;
    r.press(later.at);
    r.press(r.guide.at);
    assert.equal(r.guide.at,null);
    assert.equal(updateRound(g,1,s).verdict,'win');
    if(canCenter) assert.equal(g.perfect(1,s),true);
  }
});

test('ship guidance recovers from changing a matching emblem on either leg, even during acceleration',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++) {
    const r=run(14,seed), {s,game:g}=r;
    routes.add(g.replayVariant(s));
    if(!s.startsAligned) r.press(.10);
    r.press(.16);
    assert.ok(r.guide.at<s.gates[0]);
    r.press(r.guide.at);
    if(!s.repeatRoute) r.press(r.guide.at);
    assert.equal(r.guide.at,null);
    r.press(s.repeatRoute?s.gates[0]+.035:s.approach.at+.035);
    assert.ok(r.guide.at>s.gates[0] && r.guide.at<s.gates[1]);
    r.press(r.guide.at);
    assert.equal(r.guide.at,null);
    assert.equal(updateRound(g,g.finishAt(s),s).verdict,'win');
    assert.equal(g.perfect(1,s),false);
  }
  assert.equal(routes.size,4);
});
