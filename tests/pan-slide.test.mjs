import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

const {game,duration}=campaignStages[27];
const make=seed=>game.create(roundRandom(game.id,seed));

test('a sliding brush offers two readable visits to each patch, including two chances on the return route',()=>{
  let slides=0;
  for(let seed=0;seed<512;seed++) {
    const s=make(seed);
    if(!s.entry) continue;
    slides++;
    assert.equal(game.readyCue(0,s),false);
    const windows=[];
    let open=false;
    for(let tick=0;tick<=1200;tick++) {
      const ready=game.readyCue(tick/1200,s);
      if(ready!==open) windows.push(tick/1200);
      open=ready;
    }
    assert.equal(windows.length,8);
    for(let i=0;i<8;i+=2) assert.ok((windows[i+1]-windows[i])*duration>=800);
    // The same full-width stroke works on the first pair or after missing
    // both stars. Include opposite timing errors on consecutive presses.
    const second=[(windows[4]+windows[5])/2,(windows[6]+windows[7])/2];
    for(const [a,b] of [game.demo(s),second]) for(const early of [-150,150]) for(const late of [-150,150]) {
      const copy=structuredClone(s);
      game.tap(a+early/duration,copy);
      game.tap(b+late/duration,copy);
      assert.equal(game.step(1,copy),'win');
      assert.ok(game.perfect(1,copy));
    }
  }
  assert.ok(slides>100 && slides<400);
});

test('the star agrees with actual bristle contact across the rim, both reversals and the last shortened stroke',()=>{
  const s=make(3);
  assert.ok(s.entry);
  for(let tick=0;tick<1200;tick++) {
    const p=tick/1200, copy=structuredClone(s);
    game.step(p,copy);
    const lit=game.readyCue(p,copy);
    game.tap(p,copy);
    game.step(1,copy);
    assert.equal(game.completedSteps(copy),Number(lit),'tick '+tick);
  }
});

function frame(paint) {
  const marks=[];
  const c=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>marks.push([k,...args]))});
  paint(c);
  return marks;
}
const star=f=>f.some(([k,x,y,w,h])=>k==='fillRect'&&x===166&&y===32&&w===13&&h===1);

test('the fixed brush wakes before the star and closes on contact, including still playback',()=>{
  const variants=new Set(),woke=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    const variant=game.replayVariant(s);
    variants.add(variant);
    if(!woke.has(variant)) {
      const idle=make(seed);
      for(let tick=0;tick<1180;tick+=8) {
        const t=tick/1200;
        game.step(t,idle);
        const marks=frame(c=>game.draw(c,t,idle));
        if(!marks.some(([k,,y,w,h])=>k==='fillRect'&&y===28&&w===4&&h===8)) continue;
        assert.ok(!star(marks) && game.readyCue(t+200/idle.duration,idle));
        woke.add(variant);
        break;
      }
    }
    const [a,b]=game.demo(s);
    game.tap(a,s);
    const p=a+.02;
    game.step(p,s);
    const held=frame(c=>game.draw(c,p,s));
    assert.equal(star(held),false);
    assert.equal(held.filter(([k,,y,w,h])=>k==='fillRect'&&y===31&&w===7&&h===2).length,2);
    for(let t=p;t<b;t+=.01) {
      game.step(t,s);
      const still=frame(c=>game.draw(c,t,s,{reducedMotion:true}));
      assert.equal(star(still),game.readyCue(t,s));
      if(still.some(([k,,y,w,h])=>k==='fillRect'&&y===28&&w===4&&h===8)) {
        assert.ok(!star(still) && game.readyCue(t+200/s.duration,s));
      }
    }
    game.step(b,s);
    assert.ok(star(frame(c=>game.draw(c,b,s))));
    assert.ok(!star(frame(c=>game.draw(c,b,s,{cue:'wait'}))));
  }
  assert.equal(variants.size,3);
  assert.deepEqual(woke,variants);
});

test('a missed second patch shows a real catch and never restores already polished spots',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    game.tap(game.demo(s)[0],s);
    assert.equal(game.timeout(s),false);
    const before=structuredClone(s), left=s.stains.filter(v=>!v.clean);
    const review=(t,reducedMotion=false)=>frame(c=>game.outcome(c,t,s,false,1,{resultMarked:true,reducedMotion}));
    assert.deepEqual(review(0),frame(c=>game.draw(c,1,s)));
    const lesson=review(1);
    assert.deepEqual(review(0,true),lesson);
    assert.ok(star(lesson));
    const shown=lesson.filter(([k,,,r])=>k==='arc'&&r===5);
    assert.equal(shown.length,left.length);
    // Recover the pictured brush position from the moving pan, then
    // verify there is a real tick on this route that clears the rest.
    const x=left[0].x-(shown[0][1]-172)/.56;
    const replay={...s,tick:0,downUntil:-1,lastTap:-1,verdict:null,stains:structuredClone(s.stains)};
    let cleared=false;
    for(let tick=1;tick<1200;tick++) {
      const p=tick/1200;
      game.step(p,replay);
      if(Math.abs(replay.brushX-x)>.35 || !game.readyCue(p,replay)) continue;
      game.tap(p,replay);
      cleared=game.step(1,replay)==='win';
      break;
    }
    assert.ok(cleared);
    assert.deepEqual(s,before);
  }
});

test('an untouched pan rehearses the first star of a winning pair and holds before retry',()=>{
  const starts=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed),live=structuredClone(s),[a,b]=game.demo(live);
    assert.equal(game.step(1,s),'lose');
    const before=structuredClone(s);
    const review=(t,reducedMotion=false)=>frame(c=>game.outcome(c,t,s,false,s.tick/1200,{resultMarked:true,reducedMotion}));
    const lead=review(.25);
    // An opening that is already lit has no earlier wide-eyed pose.
    const awake=lead.some(([k,,y,w,h])=>k==='fillRect' && y===28 && w===4 && h===8);
    assert.ok(awake || star(lead));
    starts.add(awake);
    const held=review(.60);
    assert.deepEqual(review(1),held);
    assert.deepEqual(review(0,true),held);
    game.step(a,live);
    assert.deepEqual(held,frame(c=>game.draw(c,a,live)));
    game.tap(a,live);
    game.tap(b,live);
    assert.equal(game.step(1,live),'win');
    assert.deepEqual(s,before);
  }
  assert.deepEqual(starts,new Set([true,false]));
});
