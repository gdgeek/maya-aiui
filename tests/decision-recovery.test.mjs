import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,openingGuide,playTap,renewGuide,updateRound} from '../pages/index/round-runtime.js';

function round(n,seed) {
  const {game:g,tier,duration}=campaignStages[n-1];
  const s=createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
  return {g,s};
}
function picture(draw) {
  const ops=[];
  draw(new Proxy({}, {get:(obj,k)=>obj[k]??((...args)=>ops.push([k,...args]))}));
  return ops;
}

test('disk scan shows exactly one label first and a locked tap cannot spend the guide',()=>{
  const variants=new Set();
  for(let seed=0;seed<128;seed++) {
    const {g,s}=round(7,seed), first=seed&1;
    variants.add([first,s.truth,g.replayVariant(s)].join('/'));
    const at=s.reveal*.6, before=s.decision, guide=openingGuide(g,s,3);
    const draw=state=>picture(c=>g.draw(c,at,state));
    const hidden=first?'left':'right', visible=first?'right':'left';
    assert.deepEqual(draw(s),draw({...s,[hidden]:(s[hidden]+1)%4,truth:!s.truth}));
    assert.notDeepEqual(draw(s),draw({...s,[visible]:(s[visible]+1)%4}));
    const early=playTap(g,at,s,guide);
    assert.equal(early.ignored,true);
    assert.equal(early.guide.at,guide.at);
    assert.equal(s.decision,before);
    if (before!==s.truth) assert.equal(playTap(g,s.reveal,s,early.guide).ignored,false);
    assert.ok(g.perfect(1,s));
  }
  assert.equal(variants.size,8);
});

test('a fourth-attempt player can undo a correct vote or connection and follow a new route',()=>{
  for(const n of [7,8]) for(let seed=0;seed<64;seed++) {
    const {g,s}=round(n,seed);
    let guide=openingGuide(g,s,3);
    const press=p=>{ updateRound(g,p,s); guide=playTap(g,p,s,guide).guide; };
    // Connect early enough to allow another full turn, even on a three-tap bend.
    let p=.32;
    for(const _ of g.demo(s)) press(p+=.06);
    assert.equal(guide.at,null);
    press(p+=.02);
    assert.ok(guide.at>p);
    assert.equal(guide.remaining?.length??0,n===7?0:2);
    for(let i=0;i<4 && guide.at!=null;i++) press(guide.at);
    assert.equal(guide.at,null);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.equal(g.perfect(1,s),false);
  }
});

test('pipe recovery follows the actual remaining angle and retires when time runs out',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) {
    const {g,s}=round(8,seed), count=g.demo(s).length, guide=openingGuide(g,s,3);
    seen.add(s.target+'/'+count);
    assert.match(g.retryHint(s),new RegExp('还差'+count+'下'));
    const next=renewGuide(g,s,guide,guide.at+.001);
    assert.ok(next.at>guide.at);
    assert.equal(next.remaining.length,count-1);
    assert.equal(renewGuide(g,s,guide,.98),null);
    const before=structuredClone(s);
    const frames=Array.from({length:31},(_,i)=>picture(c=>g.outcome(c,i/30,s,false,1)));
    // Count the actual orientations of the elbow at the hub.
    const turns=frames.map(ops=>{
      const i=ops.findIndex(([k,x,y])=>k==='lineTo' && x===172 && y===40);
      return ops[i-1].slice(1).join(',');
    });
    assert.equal(new Set(turns).size,count+1);
    assert.deepEqual(s,before);
  }
  assert.equal(seen.size,12);
});
