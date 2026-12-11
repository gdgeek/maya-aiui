import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages, campaignDuration } from '../pages/index/catalog.js';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';

const stage=campaignStages[21], game=stage.game;
const make=seed=>game.create(roundRandom(game.id,seed));
function pull(s,times) {
  for (const t of times) game.tap(t,s);
  return game.timeout(s);
}

test('the pleats predict three distinct rhythms and each tolerates independent timing errors',()=>{
  const delays=[[],[],[]];
  for (let seed=0;seed<128;seed++) {
    const s=make(seed), [a,b]=game.demo(s);
    delays[s.folds-1].push(b-a);
    assert.ok(game.lessonSteps(s)[0].includes(String(s.folds)));
    for (const da of [-150,0,150]) for (const db of [-150,0,150]) {
      const copy=structuredClone(s);
      assert.ok(pull(copy,[a+da/campaignDuration(stage),b+db/campaignDuration(stage)]));
      if (da===db) assert.ok(game.perfect(1,copy));
    }
  }
  assert.ok(delays.every(d=>d.length>0));
  for (let i=1;i<3;i++) assert.ok(Math.min(...delays[i])-Math.max(...delays[i-1])>.07);
});

test('an early tug leaves the second cue available and can be rescued for an ordinary win',()=>{
  const s=make(4), [a,b]=game.demo(s), receipt={};
  game.tap(a,s);
  game.tap(a+.04,s,receipt);
  assert.equal(receipt.ignored,true);
  assert.equal(s.unfolded,false);
  assert.match(game.hint(a+.04,s),/太早/);
  assert.ok(pull(s,[b]));
  assert.equal(game.perfect(1,s),false);
  assert.match(game.precisionReview(1,s),/两下/);
});

test('copying the opposite rhythm misses the grip or drags the last cup over the edge',()=>{
  const short=make(18),long=make(4);
  const quick=game.demo(short),slow=game.demo(long);
  assert.equal(pull(long,quick),false);
  assert.ok(long.rushed);
  assert.equal(pull(short,slow),false);
  assert.ok(short.spilled);
  assert.equal(short.catchCup,true);
  assert.match(game.retryHint(short,1),/白底.*扶杯/);
});

test('ranked cloth keeps the original single glide and five random draws',()=>{
  const ranked=weekTwoGames.find(g=>g.id===game.id);
  let draws=0;
  const s=ranked.create(()=>{draws++;return .5;});
  assert.equal(draws,5);
  assert.equal(s.folds,undefined);
  assert.ok(Math.abs(ranked.demo(s)[1]-.29)<1e-9);
  ranked.tap(.1,s);
  ranked.step(.2,s);
  assert.ok(Math.abs(s.cloth-50.70625)<.001);
});

test('following the visible flash at 25 fps works without knowing the seed or demo',()=>{
  for (let seed=0;seed<64;seed++) {
    const s=make(seed), clock=campaignDuration(stage);
    let lit=false;
    const ctx=new Proxy({}, {get:(_,key)=>key==='fillRect' ?
      (x,y,w,h)=>{if (x===152 && y===8 && w===2 && h===12) lit=true;} : ()=>{}});
    game.tap(.12,s);
    for (let t=0;t<clock*.6;t+=40) {
      const p=.12+t/clock;
      game.step(p,s);
      game.draw(ctx,p,s);
      if (!lit) continue;
      game.tap(p+250/clock,s);
      const receipt={};
      game.tap(p+330/clock,s,receipt);
      assert.equal(receipt.ignored,true);
      break;
    }
    assert.ok(lit && game.timeout(s) && game.perfect(1,s));
  }
});

test('watching only the gap at 10 Hz and reacting 200 ms later clears every rhythm precisely',()=>{
  const clock=campaignDuration(stage), rhythms=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    rhythms.add(s.folds);
    // Ignore the star, captions, cups and cloth. Only react to the pair of
    // arrow strokes returning after a visible wait in this small window.
    let strokes=0,waited=false;
    const ctx=new Proxy({}, {get:(_,key)=>key==='moveTo' ?
      (x,y)=>{if(y===27 && (x===143 || x===154)) strokes++;} : ()=>{}});
    for(let ms=0;ms<clock;ms+=100) {
      const p=ms/clock;
      if(p<s.tick/1200) continue;
      game.step(p,s);
      strokes=0;
      game.draw(ctx,p,s,{reducedMotion:true});
      if(strokes===0) {waited=true;continue;}
      assert.equal(strokes,2);
      if(s.taps && !waited) continue;
      game.tap((ms+200)/clock,s);
      if(s.taps===2) break;
    }
    assert.ok(waited && game.timeout(s) && game.perfect(1,s),'seed '+seed);
  }
  assert.equal(rhythms.size,3);
});
