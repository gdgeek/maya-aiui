import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide} from '../pages/index/round-runtime.js';

const game=weekTwoStages.find(s=>s.game.id==='w2-lantern').game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const start=(seed,g=game)=>g.create(roundRandom(g.id,seed));

test('the wind separates three readable first crossings with room on either side',()=>{
  const times=[[],[],[]];
  for(let seed=0;seed<512;seed++) {
    const s=start(seed), [at]=game.demo(s), i=game.replayVariant(s)+1;
    times[i].push(at*game.duration);
    assert.deepEqual(s,start(seed));
    assert.match(game.lessonSteps(s)[0],[/顺风/,/无风/,/吹远/][i]);
    assert.equal(openingGuide(game,s,2).at,at);
    for(const ms of [-150,0,150]) {
      const a={...s}, p=at+ms/game.duration;
      game.step(p,a);
      assert.match(game.hint(p,a),/现在点/);
      game.tap(p,a);
      assert.equal(game.timeout(a),true);
      if(!ms) assert.equal(game.perfect(1,a),true);
    }
  }
  for(const group of times) assert.ok(group.length>100);
  for(const i of [0,1]) assert.ok(Math.min(...times[i+1])-Math.max(...times[i])>200);
});

test('waiting for the return swing still earns precision and an early grab can be repaired',()=>{
  for(let seed=0;seed<512;seed++) for(const early of [false,true]) {
    const s=start(seed), [at]=game.demo(s);
    if(early) game.tap(.04,s);
    else game.step(at+.05,s);
    while(!s.verdict && s.tick<1200 && Math.abs(s.angle)>.02) game.step((s.tick+1)/1200,s);
    assert.equal(s.verdict,null);
    game.tap(s.tick/1200,s);
    assert.equal(game.timeout(s),true);
    assert.equal(game.perfect(1,s),!early);
  }
});

function face(g,s) {
  const marks=[];
  const ctx=new Proxy({},{get:(o,key)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    if(key==='fillRect') marks.push([...args,o.fillStyle]);
  }});
  const before=structuredClone(s);
  g.draw(ctx,s.tick/1200,s);
  assert.deepEqual(s,before);
  return marks.find(([, ,w,h])=>w===26 && h===18);
}

test('only the lamp lights up on a playable crossing, including returns and the exact settling cutoff',()=>{
  const variants=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=start(seed), [at]=game.demo(s);
    variants.add(Math.sign(s.angle)+':'+s.launch);
    assert.equal(face(game,s)[4],'#080808');
    game.step(at,s);
    assert.equal(face(game,s)[4],'#ffffff');
    const late={...s,tick:1033};
    assert.equal(face(game,late)[4],'#080808');
    assert.equal(game.readyCue(1033/1200,late),false);
    assert.doesNotMatch(game.hint(1033/1200,late),/现在点/);
    assert.equal(face(game,{...s,tick:1032})[4],'#ffffff');
    game.step(at+.2,s);
    while(s.tick<1032 && Math.abs(s.angle)>.12) game.step((s.tick+1)/1200,s);
    assert.equal(face(game,s)[4],'#ffffff');
    game.tap(s.tick/1200,s);
    assert.equal(face(game,s)[4],'#080808');
    assert.equal(game.timeout(s),true);
  }
  assert.equal(variants.size,6);
});

test('ranked lanterns still begin at rest with the original seeded spring',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=start(seed,ranked), r=roundRandom(ranked.id,seed);
    assert.equal(s.angle,(.74+r()*.04)*(r()<.5?-1:1));
    assert.equal(s.swingRate,.50+r()*.84);
    assert.equal(s.angularVelocity,0);
    assert.equal(s.firstPass,undefined);
    assert.equal(ranked.replayVariant,undefined);
    ranked.tap(ranked.demo(s)[0],s);
    assert.equal(ranked.timeout(s),true);
    assert.equal(ranked.perfect(1,s),true);
  }
});

test('a missed grab remembers which way the lantern was moving before the impulse',()=>{
  for(const [seed,p,reason] of [[1,.01,/往外摆/],[9,.01,/点早了/],[1,.99,/停稳/],[9,null,/第一摆/]]) {
    const s=start(seed);
    if(p!=null) game.tap(p,s);
    assert.equal(game.timeout(s),false);
    assert.match(game.retryHint(s),reason);
  }
});

// Compare physical state separately from the campaign's last-grab advice.
function physics({lastReach,lastApproach,...state}) {return state;}

test('a verified hold reaches the original final pose in 72 ticks on fine and coarse clocks',()=>{
  // Run the original integrator on the very same pendulum, including its gust.
  assert.deepEqual(game.params,ranked.params);
  for(let seed=0;seed<128;seed++) for(const offset of [0,-.024,.024]) {
    const s=start(seed), at=s.firstPass+offset;
    const old=structuredClone(s);
    game.tap(at,s);
    ranked.tap(at,old);
    const tick=s.tick;
    const coarse=structuredClone(s);
    assert.equal(game.step(1,coarse),'win');
    assert.equal(game.step((tick+71)/1200,s),null);
    assert.equal(game.step((tick+72)/1200,s),'win');
    assert.equal(s.tick,tick+72);
    assert.deepEqual(coarse,s);
    assert.equal(ranked.step(1,old),'win');
    assert.equal(old.tick,tick+168);
    assert.deepEqual({...physics(s),tick:old.tick},old);
    assert.equal(game.perfect(1,s),ranked.perfect(1,old));
  }
});

test('an extra grab interrupts the short beat on the original clock and costs precision',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), old=structuredClone(s), at=s.firstPass;
    for(const p of [at,at+.04]) {
      assert.equal(game.tap(p,s),ranked.tap(p,old));
      assert.equal(s.angle,old.angle);
      assert.equal(s.angularVelocity,old.angularVelocity);
    }
    assert.equal(game.step(at+.06,s),null);
    assert.equal(game.timeout(s),ranked.timeout(old));
    assert.deepEqual(physics(s),old);
    assert.equal(game.perfect(1,s),false);
  }
});

test('the short beat never grants a late grab that lacked time to settle',()=>{
  for(let seed=0;seed<128;seed++) {
    for(const tick of [1032,1033,1080]) {
      const s=start(seed);
      // Put the same centred opportunity on either side of the cutoff.
      game.step(s.firstPass,s);
      s.tick=tick;
      const old=structuredClone(s);
      assert.equal(game.tap(tick/1200,s),tick===1032?null:'lose');
      ranked.tap(tick/1200,old);
      const win=ranked.timeout(old);
      assert.equal(win,tick===1032);
      assert.equal(game.timeout(s),win);
      if(win) assert.deepEqual({...physics(s),tick:old.tick},old);
      else assert.equal(s.taps,0);
    }
  }
});

test('the lamp closes only after the last full hold can no longer start',()=>{
  const idle=start(10);
  assert.equal(game.step(1032/1200,idle),null);
  assert.equal(game.step(1033/1200,idle),'lose');
  const held=start(10);
  game.step(held.firstPass,held);
  held.tick=1032;
  game.tap(1032/1200,held);
  assert.equal(game.step(1033/1200,held),null);
  assert.equal(game.step(1104/1200,held),'win');
  // Even a restored, unaccelerated hold with one tick left must finish.
  const slow=start(10);
  Object.assign(slow,{tick:1032,angle:0,angularVelocity:0});
  assert.equal(game.step(1199/1200,slow),null);
  assert.equal(game.step(1,slow),'win');
});
