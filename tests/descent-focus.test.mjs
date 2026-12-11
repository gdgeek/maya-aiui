import test from 'node:test';
import assert from 'node:assert/strict';
import { endlessDescent as g } from '../pages/index/endless-descent.js';
import { roundRandom } from '../pages/index/round-order.js';

const make=seed=>g.create(roundRandom(g.id,seed));
const noop=()=>{};

// Only the little white card is read. No coordinates from the course,
// future tap times or Chinese captions are needed to play this way.
function picture(s,options={}) {
  const frame={};
  let points;
  const ledge=s.platforms.find(p=>!p.broken && !p.spikes && p.floor>s.floor && p.y>=s.y-1e-6);
  const c={
    beginPath:noop,closePath:noop,strokeRect:noop,drawImage:noop,
    lineTo(x,y) { if(points) points.push([x-frame.badge[0],y-frame.badge[1]]); },
    stroke() {
      if(points && this.strokeStyle==='#080808') (frame.arrow??=[]).push(points);
    },
    fill() {
      if(points?.length===5 && this.fillStyle==='#080808') frame.gem=true;
    },
    fillRect(x,y,w,h) {
      if(w===22 && h===20 && this.fillStyle==='#ffffff') frame.badge=[x+11,y+10];
    },
    moveTo(x,y) {
      if(ledge && x===ledge.x+ledge.width/2-5 && y===ledge.y-s.scroll-7-1) frame.ledgeGem=true;
      if(frame.badge) points=[[x-frame.badge[0],y-frame.badge[1]]];
    },
    arc(x,y,r) { if(r===11) frame.lesson=[x,y]; },
  };
  g.draw(c,0,s,{focusPlay:true,...options});
  return frame;
}

test('the turn arrow stays put through the crystal window and the jewel returns to the ledge after input',()=>{
  const s=make(0);
  g.tap(88/120,s);
  g.step(250/120,s);
  const first=picture(s);
  assert.ok(first.badge && !first.gem);
  assert.equal(first.arrow.length,2);
  assert.equal(first.ledgeGem,undefined);
  assert.match(g.focusHint(s),/回转/);
  g.step(268/120,s);
  const before=structuredClone(s), gold=picture(s);
  assert.ok(gold.gem);
  assert.deepEqual(gold.arrow,first.arrow);
  assert.equal(gold.ledgeGem,undefined);
  const later=structuredClone(s);
  g.step(285/120,later);
  assert.equal(picture(later).gem,undefined);
  assert.deepEqual(picture(later).arrow,first.arrow);
  assert.notDeepEqual(first.badge,gold.badge);
  assert.match(g.focusHint(s),/晶石/);
  assert.deepEqual(picture(JSON.parse(JSON.stringify(s)),{avatar:{},reducedMotion:true}),gold);
  for(const lessonMark of ['wait','tap','hold','quiet']) {
    const coached=picture(s,{lessonMark});
    assert.equal(coached.badge,undefined);
    if(lessonMark!=='quiet') assert.deepEqual(coached.lesson,gold.badge);
  }
  assert.deepEqual(s,before);
  g.tap(268/120,s);
  assert.equal(picture(s).badge,undefined);
  assert.equal(picture(s).ledgeGem,true);
  g.step(300/120,s);
  assert.equal(s.floor,3);
  assert.equal(s.gems,1);
});

test('past 100 even a seven-tick gem flash leaves the steering silhouette intact',()=>{
  const s=g.create(()=>0);
  let due=Infinity;
  const window=[];
  for(let t=0;t<=8782;t+=t>=8768?1:2) {
    g.step(t/120,s);
    const pic=picture(s);
    if(t>=8768) window.push(pic);
    if(!pic.badge) due=Infinity;
    else if(due===Infinity) due=t+30;
    else if(t===due) { g.tap(t/120,s); due=Infinity; }
  }
  assert.equal(s.floor,108);
  assert.deepEqual(window.map(p=>!!p.gem),window.map((_,i)=>i>=6 && i<13));
  assert.equal(window[0].arrow.length,2);
  for(const p of window) {
    assert.deepEqual(p.arrow,window[0].arrow);
    assert.equal(p.ledgeGem,undefined);
  }
});

test('reading only the duck every 11 ticks gives a slower first descent room and a faster one a route to 100',()=>{
  for(const [lag,target] of [[22,60],[12,100]]) for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    let due=Infinity;
    for(let tick=0;!s.ended && s.floor<target && tick<30000;tick+=11) {
      if(due<=tick) { g.tap(due/120,s); due=Infinity; }
      g.step(tick/120,s);
      if(s.ended) break;
      const {badge}=picture(s);
      if(badge) {
        const [x,y]=badge;
        assert.ok(x>=94 && x<=320 && y>=24 && y<=79);
        assert.ok(Math.abs(x-s.x)<=32 && Math.abs(y-s.y+s.scroll)<=24);
        if(due===Infinity) due=tick+lag;
      }
    }
    assert.ok(s.floor>=target,[lag,seed,s.floor]);
    assert.ok(s.gems>0);
  }
});

test('every black crystal predicts a real gem at contact, across speed changes, spring boards and belts',()=>{
  let checked=0;
  for(let seed=0;seed<5;seed++) {
    const s=make(seed);
    let due=Infinity;
    for(let tick=0;!s.ended && s.floor<55 && tick<30000;tick+=11) {
      if(due<=tick) { g.tap(due/120,s); due=Infinity; }
      g.step(tick/120,s);
      const {badge,gem}=picture(s);
      if(badge && due===Infinity) due=tick+22;
      if(!gem) continue;
      const copy=structuredClone(s);
      g.tap(tick/120,copy);
      while(!copy.ended && copy.floor===s.floor && copy.tick<tick+120)
        g.step((copy.tick+1)/120,copy);
      assert.equal(copy.gems,s.gems+1,[seed,tick]);
      checked++;
    }
  }
  assert.ok(checked>100);
});

test('a falling miss gets a rescue card only while reversing can actually catch the visible row',()=>{
  const s=make(0);
  Object.assign(s,{x:165,y:42,vy:5,grounded:null,floor:2,direction:-1,nextY:1e8,
    platforms:[{id:6,floor:3,x:170,width:60,y:65,type:'normal'}]});
  assert.ok(picture(s).badge);
  const saved=structuredClone(s);
  g.tap(0,saved);
  assert.equal(picture(saved).badge,undefined);
  g.step(.43,saved);
  assert.equal(saved.floor,3);
  for(const change of [{ended:'fall'},{scroll:-40},{x:116}])
    assert.equal(picture({...s,...change}).badge,undefined);
});
