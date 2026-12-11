import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,openingGuide,guideVisible,playTap,updateRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[17], {game:g,duration,tier}=stage;
const make=seed=>createRoundState(g,roundRandom(g.id,seed),{duration,tier,roundSeed:seed});
function frame(draw) {
  const ops=[];
  draw(new Proxy({},{get:(target,key)=>target[key]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([key,...args]);
  })}));
  return ops;
}

test('the reading beat never points out a repair and the blind hides all untouched answers',()=>{
  const s=make(1);
  const other={...s,answer:[false,false,true]};
  const picture=(p,state,still=false)=>frame(c=>g.draw(c,p,state,{reducedMotion:still}));
  for(const p of [.02,.16,.31,s.reveal-.001]) assert.deepEqual(picture(p,s),picture(p,other));
  for(const [i,p] of [.02,.16,.31].entries()) {
    const bars=picture(p,s).filter(([op,,y,w,h])=>op==='fillRect'&&y===69&&w===34&&h===3);
    assert.deepEqual(bars,[['fillRect',83+85*i,69,34,3]]);
    const still=picture(p,s,true);
    assert.deepEqual(still,picture(p,other,true));
    assert.deepEqual(still.filter(([op,,y,w,h])=>op==='fillRect'&&y===69&&w===34&&h===5),
      [['fillRect',83+85*i,69,34,5]]);
    const chant=s.original.slice(0,i+1).map(on=>on?'亮':'灭').join(' · ');
    assert.ok(g.hint(p,s).endsWith(chant));
    assert.equal(g.hint(p,s),g.hint(p,other));
  }
  const hidden={...s,original:[false,false,true],expected:[false,false,true]};
  assert.equal(g.hint(s.reveal,s),g.hint(s.reveal,hidden),'the chant disappears with the originals');
  // Both answers need two repairs. Only the hidden locations differ.
  for(const p of [s.reveal,s.open,.5,.71,.9]) assert.deepEqual(picture(p,s),picture(p,hidden));
});

test('an early touch retains the lamp cue but still counts against precision',()=>{
  for(const misses of [2,3]) for(const p of [.05,.41]) {
    const s=make(3), original=[...s.answer], guide=openingGuide(g,s,misses);
    const early=playTap(g,p,s,guide);
    assert.equal(early.ignored,true);
    assert.equal(early.guide.at,guide.at);
    assert.ok(guideVisible(early.guide,p,p));
    assert.deepEqual(s.answer,original);
    for(const at of g.demo(s)) playTap(g,at,s,null);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.equal(g.perfect(1,s),false);
  }
});

test('a fourth-attempt wrong toggle or undone repair can be rescued before the scanner leaves',()=>{
  const variants=new Set();
  for(let seed=0;seed<128;seed++) for(const drift of [-50,0,50]) {
    const s=make(seed);
    variants.add(g.replayVariant(s));
    let guide=openingGuide(g,s,3);
    const press=p=>{
      assert.equal(updateRound(g,p,s).verdict,null);
      const next=playTap(g,p,s,guide);
      assert.equal(next.verdict,null);
      guide=next.guide;
    };
    if(s.answer[0]!==s.expected[0]) press(.46);
    press(.48);
    assert.match(g.hint(.48,s),/改回/);
    assert.ok(guide.at>.48 && guide.at<.62);
    for(let count=0;count<3 && guide.at!=null;count++) press(guide.at+drift/duration);
    assert.equal(guide.at,null);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.equal(g.perfect(1,s),false);
  }
  assert.equal(variants.size,6);
});

test('too late for a reliable new cue still allows a last tap, and only the locked mismatch is blamed',()=>{
  const s=make(3), at=.615;
  assert.equal(playTap(g,at,s,openingGuide(g,s,3)).guide,null);
  const saved=structuredClone(s);
  playTap(g,.619,s,null);
  assert.equal(updateRound(g,.621,s).verdict,null);
  assert.equal(updateRound(g,.621,saved).verdict,'lose');
  assert.match(g.retryHint(saved),/第一盏要亮.*改回/);
  const before=structuredClone(saved);
  const marks=frame(c=>g.outcome(c,1,saved,false,.621));
  assert.deepEqual(saved,before);
  assert.deepEqual(marks.filter(([op])=>op==='strokeRect'),[['strokeRect',71,22,58,45]]);
  assert.ok(marks.some(([op,x,y])=>op==='moveTo' && x===93 && y===76));
  const ranked=sprintGamePresentation(stage.chapter.games.find(x=>x.id===g.id),stage);
  assert.equal(ranked.retryPlan,undefined);
  assert.equal(ranked.replanOnTap,undefined);
  assert.equal(ranked.replayVariant,undefined);
});

test('remembering one marked bulb per beat and comparing only the framed bulb works with delayed input',()=>{
  const positions=[100,185,270];
  for(let seed=0;seed<96;seed++) {
    const s=make(seed), memory=new Map(), visited=new Set();
    const still=seed%2===0;
    let verdict;
    // Read only rendered marks. Never inspect the hidden pattern or the demo.
    for(let ms=0;ms<duration && !verdict;ms+=95) {
      const p=ms/duration;
      verdict=updateRound(g,p,s).verdict;
      if(verdict) break;
      const marks=frame(c=>g.draw(c,p,s,{reducedMotion:still}));
      const lights=marks.filter(([op])=>op==='arc');
      const beat=marks.find(([op,,y,w])=>op==='fillRect' && y===69 && w===34);
      const focus=marks.filter(([op])=>op==='strokeRect');
      assert.ok(focus.length<=1);
      if(!beat && !focus.length) {
        if(!s.solvedAt) assert.equal(lights.length,0,'all originals vanish together');
        continue;
      }
      assert.deepEqual(lights.map(([,x,y])=>[x,y]),positions.map(x=>[x,43]));
      const x=beat?beat[1]+17:focus[0][1]+29;
      const lit=lights.find(([,a])=>a===x)[3]===6;
      if(beat) memory.set(x,lit);
      else if(!visited.has(x)) {
        visited.add(x);
        assert.ok(memory.has(x));
        if(memory.get(x)!==lit) {
          ms+=180;
          assert.equal(playTap(g,ms/duration,s,null).verdict,null);
        }
      }
    }
    assert.deepEqual([...memory.keys()],positions);
    assert.equal(verdict,'win');
    assert.equal(g.perfect(1,s),true);
  }
});

test('a late final repair stays in place when confirmation crosses into the next slot',()=>{
  const s=make(1), [first,last]=g.demo(s);
  playTap(g,first,s,null);
  const end=s.open+2*(1-s.open)/3;
  assert.ok(last<end);
  playTap(g,end-.005,s,null);
  assert.equal(updateRound(g,end+.01,s).verdict,null);
  const before=frame(c=>g.draw(c,end-.005,s)), after=frame(c=>g.draw(c,end+.01,s));
  assert.deepEqual(after,before);
  assert.ok(after.some(([op,x,y])=>op==='moveTo' && x===178 && y===76));
  assert.ok(!after.some(([op])=>op==='strokeRect'));
});
