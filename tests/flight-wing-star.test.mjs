import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessFlight as game} from '../pages/index/endless-flight.js';
import {roundRandom} from '../pages/index/round-order.js';

function fly(until,frame=37) {
  const s=game.create(roundRandom(game.id,9));
  for(const stop of [312,540,776,until]) {
    if(stop>until) continue;
    for(let i=s.tick+frame;i<stop;i+=frame) game.step(i/120,s);
    game.step(stop/120,s);
    if(stop!==until) game.tap(stop/120,s);
  }
  return s;
}

function draw(s,reducedMotion=false) {
  const marks=[];
  const c=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  game.draw(c,s.tick/120,s,{reducedMotion});
  return marks;
}
const has=(marks,...needle)=>marks.some(m=>m.length===needle.length && m.every((v,i)=>v===needle[i]));

test('a three-dodge reward only becomes a pin on contact, even across skipped frames and replay',()=>{
  const two=fly(620);
  assert.match(game.hint(0,two),/再1次出翼星/);
  const pending=fly(890);
  assert.equal(pending.totalDodges,3);
  assert.equal(pending.earnedStars,0);
  assert.match(game.hint(0,pending),/下路翼星/);
  const normal=structuredClone(pending);
  delete normal.stars[0].earnedAt;
  assert.notDeepEqual(draw(normal),draw(pending));
  game.step(991/120,pending);
  assert.equal(pending.earnedAt,null);
  game.step(992/120,pending);
  assert.equal(pending.earnedAt,992);
  assert.equal(pending.earnedStars,1);
  assert.match(game.hint(0,pending),/接住翼星.*无敌/);
  game.step(992/120,normal);
  assert.equal(normal.earnedStars,0);
  assert.equal(normal.earnedAt,null);
  assert.deepEqual({...pending,earnedStars:0,earnedAt:null},normal);
  const saved=JSON.parse(JSON.stringify(pending));
  const pin=marks=>has(marks,'translate',16,83);
  assert.ok(pin(draw(pending)) && pin(draw(pending,true)));
  assert.ok(!pin(draw(normal)));
  assert.deepEqual(pending,saved);
  game.step(12,saved);
  assert.deepEqual(saved,fly(1440,1));
  assert.equal(saved.earnedStars,1);
  assert.ok(pin(draw(saved)));
});

test('missing a wing star awards nothing, a second catch stamps again and reduced motion holds the wings',()=>{
  const miss=fly(890);
  game.tap(890/120,miss);
  game.step(9.2,miss);
  assert.equal(miss.earnedStars,0);
  assert.equal(miss.earnedAt,null);
  const s=fly(1010);
  s.stars.push({x:53,y:s.y,earnedAt:0});
  game.step(1011/120,s);
  assert.equal(s.earnedStars,2);
  assert.equal(s.earnedAt,1011);
  const wings=marks=>{
    const start=marks.findIndex(([op,x,y])=>op==='translate' && x===16 && y===83);
    assert.ok(start>=0);
    return marks.slice(start,marks.findIndex(([op],i)=>i>start && op==='restore'));
  };
  const later={...s,tick:s.tick+15};
  assert.notDeepEqual(wings(draw(s)),wings(draw(later)));
  assert.deepEqual(wings(draw(s,true)),wings(draw(later,true)));
});
