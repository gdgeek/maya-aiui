import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,renewGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

const game=campaignStages[21].game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const make=(seed,g=game)=>g.create(roundRandom(g.id,seed));
function picture(s,p,end,view) {
  const before=structuredClone(s),ops=[];
  const c=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([op,...args]);
  }});
  if(end==null) game.draw(c,p,s);
  else game.outcome(c,end,s,s.verdict==='win',p,view);
  assert.deepEqual(s,before);
  return ops;
}

test('the fourth cloth lesson follows an actual late first grab and preserves the second marker through a rushed touch',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed),first=openingGuide(game,s,3);
    const retry=renewGuide(game,s,first,first.at+.01);
    assert.ok(retry.at>first.at);
    const at=retry.at+.055, next=playTap(game,at,s,retry).guide;
    assert.ok(Math.abs(next.at-s.firstPull-s.reachTime-.055)<1e-8);
    const early=playTap(game,at+.03,s,next);
    assert.equal(early.ignored,true);
    assert.equal(early.guide.at,next.at);
    assert.ok(picture(s,at+.03).some(([op,x,y,w,h])=>op==='fillRect'&&x===151&&y===5&&w===4&&h===13));
    playTap(game,next.at,s,early.guide);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
    assert.match(game.precisionReview(1,s),/两下/);
  }
});

test('an unstarted cloth round retires only after even a second grab is impossible',()=>{
  for(let seed=0;seed<256;seed++) {
    const s=make(seed), latest=Math.floor(1200*(1-s.reachTime));
    assert.equal(game.step(latest/1200,s),null);
    assert.equal(game.step((latest+1)/1200,s),'lose');
    assert.match(game.retryHint(s),/先点/);
    assert.ok(game.params.pull**2/(2*game.params.friction)<game.params.exit,'one pull cannot clear');
    const ordinary=make(seed,ranked);
    assert.equal(ranked.step(.999,ordinary),null);
    assert.equal(ranked.retryPlan,undefined);
  }
});

test('one, two and three pleats select the matching singer without changing cup positions',()=>{
  const voices=new Set();
  for(const seed of [18,0,4]) {
    const s=make(seed);
    for(const p of game.demo(s)) game.tap(p,s);
    assert.ok(game.timeout(s));
    const final=picture(s,1,1);
    const lenses=final.filter(([op,,,w,h])=>op==='fillRect'&&w===10&&h===8);
    assert.equal(lenses.length,2);
    assert.equal(lenses[0][1]+12,s.cups[s.folds-1].x);
    assert.deepEqual(picture(s,1,2),final);
    voices.add(s.folds);
  }
  assert.equal(voices.size,3);
});

test('the ordinary lead plays the checked fork guitar, and both encores hold still in reduced motion',()=>{
  for(const seed of [18,0,4]) for(const precise of [false,true]) {
    const s=make(seed), [a,b]=game.demo(s);
    for(const p of precise?[a,b]:[a,a+.01,b]) game.tap(p,s);
    assert.ok(game.timeout(s));
    assert.equal(game.perfect(1,s),precise);
    s.snackHat=s.folds-1;
    const x=s.cups[s.folds-1].x,d=s.folds===3?-1:1;
    const body=ops=>ops.some(([op,a,b,r])=>op==='arc' && a===x-16*d && b===65 && r===6);
    const end=picture(s,1,1);
    assert.equal(body(end),!precise);
    assert.equal(body(picture(s,1,.4)),false);
    assert.deepEqual(picture(s,1,.12,{reducedMotion:true}),end);
    assert.deepEqual(picture(s,1,2),end);
  }
});

test('the missed regrip illustrates the actual early touch, then shows the available pull',()=>{
  const s=make(4);
  game.tap(.1,s); game.tap(.18,s);
  assert.equal(game.timeout(s),false);
  assert.match(game.retryHint(s),/抢早/);
  const start=picture(s,1,0),end=picture(s,1,1);
  const bar=ops=>ops.some(([op,x,y,w])=>op==='strokeRect' && x===139 && y===29 && w===28);
  const arrows=ops=>ops.filter(([op,x,y])=>op==='moveTo' && (x===143 || x===154) && y===27).length;
  assert.ok(bar(start) && !bar(end));
  assert.equal(arrows(start),0);
  assert.equal(arrows(end),2);
  assert.deepEqual(picture(s,1,2),end);
});

test('every displayed star agrees with the actual cup slide, including late starts and early contacts',()=>{
  let checked=0;
  for(let seed=0;seed<128;seed++) for(const a of [.1,.55,.72]) {
    const s=make(seed);
    game.tap(a,s);
    if(s.verdict) continue;
    const start=Math.ceil((s.firstPull+s.reachTime)*1200);
    for(let t=start-1;t<=Math.min(start+121,1199);t++) {
      const p=t/1200;
      game.step(p,s);
      const drawn=picture(s,p).some(([op,x,y,w,h])=>op==='fillRect'&&x===152&&y===8&&w===2&&h===12);
      const copy=structuredClone(s);
      game.tap(p,copy);
      game.timeout(copy);
      assert.equal(drawn,game.perfect(1,copy),'seed '+seed+' tick '+t);
      checked++;
    }
    if(a===.1) {
      const rushed=make(seed);
      game.tap(a,rushed); game.tap(a+.02,rushed);
      const p=game.demo(rushed)[1];
      game.step(p,rushed);
      assert.ok(!picture(rushed,p).some(([op,x,y,w,h])=>op==='fillRect'&&x===152&&y===8&&w===2&&h===12));
    }
  }
  assert.ok(checked>30000);
});
