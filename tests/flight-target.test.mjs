import assert from 'node:assert/strict';
import test from 'node:test';
import {endlessFlight as game} from '../pages/index/endless-flight.js';
import {advanceChase} from '../pages/index/endless-target.js';
import {drawFlightTarget} from '../pages/index/flight-art.js';

function trace(draw) {
  const ops=[];
  const c=new Proxy({}, {get:(o,k)=>(...args)=>{
    assert.ok(args.every(Number.isFinite),k);
    ops.push([k,...args]);
  }});
  draw(c);
  return ops;
}
const has=(ops,...a)=>ops.some(b=>a.length===b.length && a.every((v,i)=>v===b[i]));
const next=(previous,score,best=5)=>advanceChase(previous,game.id,score,best,score*120);
const badge=(chase,dt=0,still=false)=>trace(c=>drawFlightTarget(c,{tick:chase.at+dt,bullets:[]},chase,still,120));
const checked=ops=>ops.some(([op,x])=>op==='moveTo' && x===5);
const width=ops=>ops.filter(([op,x,y])=>op==='fillRect' && x===3 && y===13).slice(1)[0]?.[3]??0;

test('the flight pennant fills at a tie and gives way to a lasting crown on the next second',()=>{
  const near=next(null,4), tie=next(near,5), record=next(tie,6), later=next(record,7);
  assert.ok(has(badge(near),'moveTo',22,3));
  assert.ok(!has(badge(near),'fill'));
  assert.ok(has(badge(tie),'fill'));
  assert.ok(checked(badge(tie)));
  assert.ok(checked(badge(record,71)));
  assert.ok(!checked(badge(record,72)));
  for(const c of [record,later]) assert.ok(has(badge(c),'moveTo',17,5));
  const first=next(null,4,null), landmark=next(first,5,null);
  assert.ok(checked(badge(landmark)));
  assert.ok(!has(badge(landmark),'fill'));
});

test('the check never stalls the next leg, and reduced motion steps only on whole seconds',()=>{
  const tie=next(next(null,4),5);
  assert.equal(width(badge(tie)),0);
  assert.equal(width(badge(tie,60)),9.5);
  assert.ok(width(badge(tie,119))>18);
  assert.notDeepEqual(badge(tie),badge(tie,36));
  assert.deepEqual(badge(tie,0,true),badge(tie,71,true));
  assert.ok(checked(badge(tie,71,true)));
  assert.ok(!checked(badge(tie,72,true)));
});

test('the badge stays in its corner, stays above outgoing pellets and leaves gameplay draw calls intact',()=>{
  const s=game.create(()=>.23);
  s.bullets=[{x:19,y:9,rate:1.3,lane:0,shape:1}];
  const chase=next(next(null,5),6);
  s.tick=chase.at+25;
  const before=structuredClone({s,chase});
  const old=trace(c=>game.draw(c,0,s));
  assert.deepEqual(trace(c=>game.draw(c,0,s,{chase:null})),old);
  const ops=trace(c=>game.draw(c,0,s,{chase}));
  const badgeStart=ops.findIndex(([op,x,y,w,h])=>op==='fillRect' && x===1 && y===1 && w===29 && h===15);
  const added=ops.splice(badgeStart,ops.length-old.length);
  assert.deepEqual(ops,old);
  assert.deepEqual({s,chase},before);
  const pellet=old.findIndex(([op,x,y])=>op==='arc' && x===19 && y===9);
  assert.ok(pellet>=0 && pellet<badgeStart);
  for(const [op,x,y,w,h] of added) {
    if(op==='fillRect') assert.ok(x>=1 && y>=1 && x+w<=30 && y+h<=16);
    if(op==='moveTo' || op==='lineTo') assert.ok(x>=1 && x<=30 && y>=1 && y<=16);
  }
});

test('the glasses record gauge stays dim and steady between whole seconds',()=>{
  const chase=next(next(next(null,5),6),7);
  const bar=(focusPlay,dt)=>{
    const s=game.create(()=>.23);
    s.tick=chase.at+dt;
    const bars=[];
    const ctx=new Proxy({fillRect(x,y,w,h){if(x===3 && y===13 && h===2) bars.push([w,this.fillStyle]);}},
      {get:(o,k)=>o[k]??(()=>{})});
    game.draw(ctx,0,s,{focusPlay,chase});
    return bars.at(-1);
  };
  assert.deepEqual(bar(true,5),bar(true,55));
  assert.equal(bar(true,55)[1],'#b8b8b8');
  assert.equal(bar(false,55)[1],'#ffffff');
  assert.notDeepEqual(bar(false,5),bar(false,55));
});
