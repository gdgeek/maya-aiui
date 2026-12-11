import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const g=weekTwoStages.find(({game})=>game.id==='w2-lantern').game;
const start=seed=>g.create(roundRandom(g.id,seed));

function face(s,still=false) {
  const x=172, y=45;
  const frame={lit:false,eyes:[],stars:[]};
  const c=new Proxy({
    fillRect(a,b,w,h) {
      if(w===26 && h===18) frame.lit=this.fillStyle==='#ffffff';
      if(w===4 && Math.abs(b+h/2-y+2)<1e-8) frame.eyes.push(h);
      if(w===20 && h===1) frame.stars.push([a+10-x,b-y,this.fillStyle]);
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(c,s.tick/1200,s,{reducedMotion:still});
  return frame;
}

test('the lantern opens its eyes on each approach, then shows one centred star only on a precise catch',()=>{
  const variants=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed);
    variants.add(Math.sign(s.angle)+':'+s.launch);
    let pulses=0, awake=false, lit=false, star=false;
    for(let tick=0;tick<=1032;tick+=8) {
      const p=tick/1200;
      g.step(p,s);
      const f=face(s);
      assert.equal(f.lit,g.readyCue(p,s));
      if(!f.lit) {
        assert.equal(f.stars.length,0);
        if(s.angle*s.angularVelocity>=0) assert.deepEqual(f.eyes,[2,2]);
        if(f.eyes[0]>2) awake=true;
      } else if(!lit) {
        assert.ok(awake);
        awake=false;
      }
      lit=f.lit;
      const grab={...s};
      g.tap(p,grab);
      const centre=g.timeout(grab) && g.perfect(1,grab);
      assert.deepEqual(f.stars,centre?[[0,0,'#080808']]:[]);
      if(centre && !star) pulses++;
      star=centre;
    }
    assert.ok(pulses>=2);
  }
  assert.equal(variants.size,6);
});

test('still frames retain the catch signal, and a prior grab or the settling deadline removes the star',()=>{
  const s=start(1);
  g.step(.04,s);
  assert.deepEqual(face(s,true).eyes,[4,4]);
  g.step(s.firstPass,s);
  assert.deepEqual(face(s,true).stars,[[0,0,'#080808']]);
  assert.deepEqual(face({...s,taps:1}).stars,[]);
  assert.deepEqual(face({...s,tick:1033}),{lit:false,eyes:[2,2],stars:[]});
});

test('the missed reach and first ordinary recovery use the actual swing, with one fixed face',()=>{
  const frame=paint=>{
    const marks=[];
    paint(new Proxy({}, {get:(o,k)=>o[k]??((...args)=>marks.push([k,o.fillStyle,...args]))}));
    assert.ok(marks.some(([op,,x,y,w,h])=>op==='fillRect'&&x===159&&y===36&&w===26&&h===18));
    return marks;
  };
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), opening=start(seed);
    g.step(.02,s);
    const reach=frame(c=>g.draw(c,.02,s));
    g.tap(.02,s);
    g.timeout(s);
    const before=structuredClone(s);
    const review=(t,reducedMotion=false)=>frame(c=>g.outcome(c,t,s,false,1,{resultMarked:true,reducedMotion}));
    assert.deepEqual(review(0),reach);
    while(Math.abs(opening.angle)>.58) g.step((opening.tick+1)/1200,opening);
    const approach={...opening};
    assert.deepEqual(review(.24),frame(c=>g.draw(c,opening.tick/1200,opening)));
    for(let tick=1;tick<=1200&&!g.readyCue(tick/1200,opening);tick++) g.step(tick/1200,opening);
    assert.ok(Math.abs(opening.angle)>.12);
    const p=opening.tick/1200;
    const half=Math.floor((approach.tick+opening.tick)/2)/1200;
    g.step(half,approach);
    assert.deepEqual(review(.42),frame(c=>g.draw(c,half,approach)));
    assert.deepEqual(review(.60),review(1));
    assert.deepEqual(review(1),frame(c=>g.draw(c,p,opening)));
    assert.deepEqual(review(0,true),frame(c=>g.draw(c,p,opening,{reducedMotion:true})));
    g.tap(p,opening);
    assert.equal(g.step(1,opening),'win');
    assert.equal(g.perfect(1,opening),false);
    assert.deepEqual(s,before);
  }
});

test('a dark grab frowns briefly at the mouth, yields to the next light and replays the previous expression',()=>{
  const frown=draw=>{
    const c=new Proxy({moveTo(x,y){this.from=[x,y]},lineTo(x,y){
      if(this.from?.[0]===168 && this.from[1]===50 && x===172 && y===47) this.frown=true;
    },frown:false},{get:(o,k)=>o[k]??(()=>{})});
    draw(c);
    return c.frown;
  };
  const live=s=>frown(c=>g.draw(c,s.tick/1200,s));
  for(const seed of [0,1,9]) {
    const s=start(seed);
    g.tap(.02,s);
    assert.equal(live(s),true);
    const again={...s};
    g.tap(.03,again);
    assert.equal(g.timeout(again),false);
    assert.equal(frown(c=>g.outcome(c,0,again,false,1)),true);
    g.step(.02+.25/s.duration*1000,s);
    assert.equal(live(s),false);
    const late=start(seed);
    while(Math.abs(late.angle)>.31) g.step((late.tick+1)/1200,late);
    const at=late.tick;
    g.tap(at/1200,late);
    assert.equal(live(late),true);
    while(!late.verdict && !g.readyCue(late.tick/1200,late)) g.step((late.tick+1)/1200,late);
    assert.equal(late.verdict,null);
    assert.ok((late.tick-at)*late.duration/1200<240);
    assert.ok(face(late).lit);
    assert.equal(live(late),false);
    g.tap(late.tick/1200,late);
    assert.equal(g.timeout(late),true);
    assert.equal(g.perfect(1,late),false);
  }
});

test('a lit lantern opens towards the star and relaxes after it without losing the catch',()=>{
  for(let seed=0;seed<32;seed++){
    const s=start(seed),seen=new Set();
    for(let tick=0;tick<1032;tick+=4){
      const p=tick/1200;
      g.step(p,s);
      if(!g.readyCue(p,s) || face(s).stars.length) continue;
      const inward=s.angle*s.angularVelocity<0;
      const {eyes,lit}=face(s);
      assert.ok(lit);
      assert.equal(eyes.length,2);
      assert.equal(eyes[0],eyes[1]);
      assert.ok(inward ? eyes[0]>=6 && eyes[0]<=8 : eyes[0]===4);
      assert.deepEqual(face(s,true).eyes,[6,6]);
      seen.add(eyes[0]);
    }
    assert.deepEqual([...seen].sort(),[4,6,7,8]);
  }
});
