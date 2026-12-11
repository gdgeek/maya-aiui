import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const campaign=id=>weekTwoStages.find(stage=>stage.game.id===id).game;
const make=(g,seed)=>g.create(roundRandom(g.id,seed));

function picture(g,s,p,end) {
  const before=structuredClone(s), marks=[];
  const ctx=new Proxy({}, {get:(_,key)=>(...args)=>{
    assert.ok(args.every(Number.isFinite),String(key));
    if(key==='fillRect') marks.push(args);
  }});
  if(end==null) g.draw(ctx,p,s);
  else g.outcome(ctx,end,s,true,p);
  assert.deepEqual(s,before);
  return marks;
}
const fans=marks=>marks.filter(([, ,w,h])=>w===26 && h===14).map(([x])=>Math.sign(x+13-172));
const stars=(marks,target)=>marks.filter(([,y,w,h])=>y===16 && w===2 && h===12).map(([x])=>x+1-target);
const bucket=marks=>marks.filter(([,y,w,h])=>y===66 && w===30 && h===13);
const flash=marks=>marks.some(([, ,w,h])=>w===20 && h===1);

function finish(g,s,p) {
  g.tap(p,s);
  assert.equal(g.timeout(s),true);
  return g.perfect(1,s);
}

test('the lamp flashes at precision and only a precise solo attracts the downwind audience',()=>{
  const g=campaign('w2-lantern'), winds=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(g,seed), [at]=g.demo(s);
    winds.add(Math.sign(s.wind)||0);
    g.step(at,s);
    const live=picture(g,s,at);
    assert.ok(flash(live));
    assert.ok(live.some(([x,y,w,h])=>w===26 && h===18 && Math.abs(x+13-172)<1));
    assert.equal(finish(g,s,at),true);
    assert.deepEqual(fans(picture(g,s,1,.2)),[]);
    assert.deepEqual(fans(picture(g,s,1,1)),s.wind?[s.wind]:[-1,1]);
  }
  assert.equal(winds.size,3);
  const ordinary=make(g,1);
  assert.equal(finish(g,ordinary,g.demo(ordinary)[0]-.025),false);
  assert.deepEqual(fans(picture(g,ordinary,1,1)),[]);
});

test('the real bucket lights up and the crown records the actual launch sweep',()=>{
  const g=campaign('w2-cap');
  for(let seed=0;seed<128;seed++) {
    const s=make(g,seed), [at]=g.demo(s);
    assert.deepEqual(bucket(picture(g,s,at)),[[s.bucketX-15,66,30,13]]);
    assert.equal(finish(g,s,at),true);
    assert.deepEqual(stars(picture(g,s,1,1),s.bucketX),[0]);
    const again=make(g,seed);
    assert.ok(s.restart!=null && s.restart+at<1);
    assert.equal(finish(g,again,s.restart+at),true);
    assert.deepEqual(stars(picture(g,again,1,1),again.bucketX),[-10,10]);
  }
  const ordinary=make(g,0);
  assert.equal(finish(g,ordinary,g.demo(ordinary)[0]-.035),false);
  assert.deepEqual(stars(picture(g,ordinary,1,1),ordinary.bucketX),[]);
});

test('ordinary tassels dance away from the returning singer and reduced motion keeps the final kick',()=>{
  const g=campaign('w2-lantern'), s=make(g,1);
  assert.equal(finish(g,s,g.demo(s)[0]-.025),false);
  const frame=(guestCup,t,reducedMotion=false)=>{
    const ops=[], state={...s,guestCup}, saved=structuredClone(state);
    const c=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))});
    g.outcome(c,t,state,true,1,{reducedMotion});
    assert.deepEqual(state,saved);
    return ops;
  };
  for(const guest of [0,1,2,3]) {
    assert.deepEqual(frame(guest,.3),frame(0,.3));
    const end=frame(guest,1), side=guest>1?-1:1;
    assert.deepEqual(frame(guest,0,true),end);
    assert.deepEqual(frame(guest,2),end);
    assert.notDeepEqual(frame(guest,.68),end);
    // Only the raised sole reaches this height, opposite the guest.
    const high=d=>end.some(([op,x,y])=>op==='lineTo' && x===172+d*38 && y===64);
    assert.ok(high(side));
    assert.ok(!high(-side));
    assert.equal(end.filter(([op,,,w,h])=>op==='fillRect' && w===10 && h===8).length,guest?2:0);
  }
});

test('ranked play keeps the original aim and applause even after a perfect shot',()=>{
  for(const id of ['w2-lantern','w2-cap']) {
    const g=weekTwoGames.find(entry=>entry.id===id);
    const s=make(g,0), [at]=g.demo(s);
    const live=picture(g,s,at);
    assert.equal(flash(live),false);
    assert.equal(bucket(live).length,0);
    assert.equal(finish(g,s,at),true);
    const final=picture(g,s,1,1);
    if(id==='w2-lantern') assert.deepEqual(fans(final),[]);
    else assert.deepEqual(stars(final,s.bucketX),[]);
  }
});

test('the fast gust awards the star actually shown before the grab, including the solo and review',()=>{
  const g=campaign('w2-lantern');
  const ranked=weekTwoGames.find(other=>other.id===g.id);
  // Both shoulders of the first crossing used to show only an ordinary
  // catch. The neighbouring white frames still give a normal ending.
  for(const [ms,star] of [[1580,false],[1650,true],[1881,true],[1950,false]]) {
    const s=make(g,1),at=ms/6890;
    g.step(at,s);
    assert.ok(g.readyCue(at,s));
    assert.ok(Math.abs(s.angle)>.12);
    assert.equal(flash(picture(g,s,at)),star);
    const old=structuredClone(s);
    assert.equal(finish(g,s,at),star);
    assert.equal(finish(ranked,old,at),false);
    assert.equal(s.grabOffset,old.grabOffset);
    const saved=JSON.parse(JSON.stringify(s));
    assert.equal(g.perfect(1,saved),star);
    assert.equal(Boolean(g.precisionReview(1,saved)),!star);
    assert.deepEqual(fans(picture(g,saved,1,1)),star?[s.wind]:[]);
  }
});
