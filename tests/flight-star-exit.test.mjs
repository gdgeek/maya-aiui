import assert from 'node:assert/strict';
import test from 'node:test';
import {endlessFlight as game} from '../pages/index/endless-flight.js';
import {roundRandom} from '../pages/index/round-order.js';

function catchStar(seed) {
  const s=game.create(roundRandom(game.id,seed));
  game.tap(2,s);
  game.tap(3.5,s);
  game.step(4.35,s);
  assert.equal(s.starUntil,995);
  return s;
}

function picture(s,reducedMotion=false) {
  const ops=[];
  const ctx=new Proxy({},{get:(_,key)=>(...args)=>ops.push([key,...args])});
  game.draw(ctx,s.tick/120,s,{reducedMotion});
  return ops;
}
const arrows=(ops,lane)=>ops.some(([op,x,y])=>op==='moveTo' && x===15 && y===(lane?72:18));
const warned=s=>game.hint(s.tick/120,s).includes('无敌将尽');

test('four one-second arcs count down through the real star interval, including reduced motion',()=>{
  const s=catchStar(65);
  for(const [t,count] of [[4.35,4],[5.4,3],[6.4,2],[7.4,1]]) {
    game.step(t,s);
    for(const still of [false,true]) {
      const arcs=picture(s,still).filter(([op,x,y,r,a,b])=>op==='arc'&&x===52&&y===s.y&&r===19&&b-a<2);
      assert.equal(arcs.length,count);
    }
    assert.equal(game.starPart(s),4-count);
  }
});

test('the expiry warning lets the pilot survive the very first unprotected tick',()=>{
  const s=catchStar(65);
  game.step(7.29,s);
  assert.ok(!warned(s));
  game.step(7.75,s);
  const old=structuredClone(s);
  assert.match(game.hint(7.75,s),/无敌将尽.*下路/);
  assert.ok(arrows(picture(s),0));
  assert.deepEqual(s,old);
  assert.equal(game.step(9,old),'lose');
  assert.equal(old.tick,old.starUntil);
  game.tap(7.75,s);
  game.step(7.95,s);
  assert.ok(!warned(s));
  assert.ok(!arrows(picture(s),1));
  assert.equal(game.step(9,s),null);
  assert.equal(s.seconds,9);
  const replay=catchStar(65);
  game.tap(7.75,replay);
  game.step(9,replay);
  assert.deepEqual(s,replay);
});

test('a second star cancels the warning even when pellets are already crossing the cockpit',()=>{
  const s=catchStar(65);
  game.step(7.8,s);
  assert.ok(warned(s));
  s.stars.push({x:58,y:s.y});
  assert.ok(!warned(s));
  assert.ok(!arrows(picture(s),0));
  assert.equal(game.step(9,s),null);
  assert.ok(s.tick<s.starUntil);
});

test('shown exits save a hit or a shield at several response times and do not alter replay state',()=>{
  let hits=0,shields=0,quiet=0;
  for(let seed=0;seed<128;seed++) {
    const s=catchStar(seed);
    for(let tick=875;tick<995;tick+=9) {
      game.step(tick/120,s);
      const before=structuredClone(s), show=warned(s);
      assert.equal(arrows(picture(s),s.lane),show);
      assert.deepEqual(s,before);
      if(!show) {quiet++;continue;}
      const end=s.starUntil+48;
      function exposed(delay) {
        const copy=structuredClone(s);
        if(delay!=null) game.tap((tick+delay)/120,copy);
        for(let i=copy.tick+1;i<=end;i++) {
          game.step(i/120,copy);
          if(copy.ended) return 'hit';
          if(copy.invulnerable) return 'shield';
        }
        return null;
      }
      const loss=exposed(null);
      assert.ok(loss);
      if(loss==='hit') hits++; else shields++;
      for(const delay of [0,7,15]) assert.equal(exposed(delay),null);
    }
  }
  assert.ok(hits && shields && quiet);
});

function inks(s,view) {
  const marks=[];
  const ctx=new Proxy({
    arc(x,y,r){marks.push(['arc',x,y,r,this.strokeStyle]);},
    fillRect(x,y,w,h){marks.push(['rect',x,y,w,h,this.fillStyle]);},
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,s.tick/120,s,view);
  return marks;
}
const stroke=(marks,p,r=2.5)=>marks.find(([op,x,y,size])=>op==='arc' && x===p.x && y===p.y && size===r)?.at(-1);

test('star light recedes only on a wave that will clear before expiry, even beside the next wave',()=>{
  const s=catchStar(65);
  game.step(571/120,s);
  const before=structuredClone(s);
  assert.deepEqual([...new Set(s.bullets.map(p=>p.wave))],[2,3]);
  for(const reducedMotion of [true,false]) {
    const focus=inks(s,{focusPlay:true,reducedMotion}),wide=inks(s,{reducedMotion});
    for(const p of s.bullets) {
      assert.equal(stroke(focus,p),p.wave===2?'#666666':'#ffffff');
      assert.equal(stroke(wide,p),'#ffffff');
    }
  }
  assert.deepEqual(s,before);
  assert.equal(game.step(s.starUntil/120,s),'lose');
  assert.equal(s.impact.wave,3);
});

test('a linked beam and armoured pellets keep their shapes, and uncertain contact stays white',()=>{
  const s=catchStar(65);
  s.starUntil=s.tick+121;
  s.speed=60;
  const base={...s.bullets[0],rate:1,y:24};
  s.bullets=[{...base,x:80,kind:'beam',link:true},{...base,x:104,armor:2},{...base,x:105,armor:2}];
  const marks=inks(s,{focusPlay:true});
  assert.equal(stroke(marks,s.bullets[1],5),'#666666');
  assert.equal(stroke(marks,s.bullets[2],5),'#ffffff');
  const bar=(x,y,w,h)=>marks.find(([op,a,b,c,d])=>op==='rect' && a===x && b===y && c===w && d===h)?.at(-1);
  assert.equal(bar(69,22,12,4),'#666666');
  assert.equal(bar(69,20,12,8),'#454545');
  assert.equal(bar(102,22,4,4),'#666666');
  s.starUntil=s.tick+1;
  assert.equal(stroke(inks(s,{focusPlay:true}),s.bullets[1],5),'#ffffff');
});
