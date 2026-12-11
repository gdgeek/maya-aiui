import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';

// Read the soles or cross from the monochrome canvas, then let the actual
// run reach the row. Rendering, pausing and replay seeking must agree.
function frame(s,p) {
  const blocks=[],lines=[],before=structuredClone(s),y=p.y-s.scroll;
  const c=new Proxy({
    fillRect(x,y,w,h) {blocks.push([x,y,w,h,this.fillStyle]);},
    moveTo(x,y) {lines.push([x,y]);},
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(c,0,s,{reducedMotion:true});
  assert.deepEqual(s,before);
  const soles=blocks.filter(([,a,w,h,color])=>a===y && w===10 && h===6 && color==='#080808');
  const cross=blocks.find(([,a,w,h,color])=>a===y-10 && w===10 && h===10 && color==='#080808');
  if(soles.length) {
    assert.equal(soles.length,1);
    for(const d of [-1,1]) {
      const toe=y+(d>0?1:0);
      assert.ok(blocks.some(([x,a,w,h,color])=>a===toe && w===3 && h===2 && color==='#ffffff' &&
        Math.abs(x-(soles[0][0]+5+d*2.5-1.5))<1e-8));
    }
  }
  return {x:soles.length?soles[0][0]+5:null,miss:cross?cross[0]+5:null,lines};
}

test('the airborne soles predict real crossings through springs, belts, faster floors and restored frames',()=>{
  const s=game.create(()=>.17);
  const types=new Set();
  let checked=0,expected;
  while(!s.ended && s.floor<115 && s.tick<30000) {
    const [p,next]=s.platforms.filter(b=>!b.spikes && b.floor>=s.floor);
    if(s.grounded==null && s.vy>0 && s.y>p.y && s.floor>=2 && expected==null) {
      const mark=frame(s,next);
      assert.notEqual(mark.x,null);
      assert.deepEqual(frame(JSON.parse(JSON.stringify(s)),next),mark);
      expected=mark.x;
      types.add(next.type);
      checked++;
    }
    const floor=s.floor;
    game.step((s.tick+1)/120,s);
    if(s.floor>floor) {
      if(expected!=null) assert.ok(Math.abs(expected-s.landingX)<1e-8);
      expected=null;
      const [a,b]=s.platforms.filter(q=>!q.spikes && q.floor>=s.floor);
      if(Math.sign(b.x-a.x)!==s.direction) game.tap(s.tick/120,s);
    }
  }
  assert.equal(s.floor,115);
  assert.ok(checked>95);
  assert.deepEqual([...types].sort(),['conveyor','crumble','normal','spring']);
});

function falling() {
  const p={id:6,floor:3,x:170,width:60,y:65,type:'normal'};
  return {...game.create(()=>0),x:165,y:42,vy:5,grounded:null,floor:2,
    direction:-1,nextY:1e8,platforms:[p],gems:2};
}

test('a tap replaces a predicted miss immediately and the third gem keeps its original landing marks',()=>{
  const s=falling(),p=s.platforms[0];
  const miss=frame(s,p).miss;
  assert.notEqual(miss,null);
  assert.match(game.hint(0,s),/叉/);
  const idle=structuredClone(s);
  game.step(1,idle);
  assert.ok(Math.abs(miss-idle.missedLedge.x)<1e-8);
  game.tap(0,s);
  const mark=frame(s,p);
  assert.equal(mark.miss,null);
  assert.notEqual(mark.x,null);
  assert.match(game.hint(0,s),/脚印/);
  game.step(.43,s);
  assert.equal(s.gems,3);
  game.tap(.43,s);
  game.step(.56,s);
  const after=frame(s,p);
  assert.ok(Math.abs(after.x-mark.x)<1e-8);
  for(const x of [181,219]) assert.ok(after.lines.some(([a,b])=>a===x && b===p.y-s.scroll-5));
  game.step(.85,s);
  assert.equal(frame(s,p).x,null);
});

test('wall rebounds count, but an intervening spring, hidden row or finished run gives no forecast',()=>{
  const s=falling(),p=s.platforms[0];
  s.x=90;
  p.x=96;
  const mark=frame(s,p);
  assert.notEqual(mark.x,null);
  const copy=structuredClone(s);
  game.step(.43,copy);
  assert.ok(copy.direction>0 && Math.abs(copy.landingX-mark.x)<1e-8);
  for(const change of [{ended:'fall'},{vy:-5},{scroll:-40},{floor:1},
    {platforms:[{id:4,floor:2,x:86,width:60,y:45,type:'spring',bounced:true},p]}]) {
    const hidden=frame({...s,...change},p);
    assert.equal(hidden.x,null);
    assert.equal(hidden.miss,null);
  }
});
