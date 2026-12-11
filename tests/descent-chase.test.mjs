import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';
import {advanceChase} from '../pages/index/endless-target.js';

function chase(floor,best=null) {
  const previous=advanceChase(null,game.id,Math.max(0,floor-1),best,400);
  return advanceChase(previous,game.id,floor,best,500);
}

// Hold the mine and runner still. Only the presentation clock changes.
function frame(floor,goal,age=25,reducedMotion=false) {
  const s=game.create(()=>.35,{duration:1000});
  Object.assign(s,{floor,tick:525,landedAt:500,grounded:floor*2});
  s.platforms.forEach(p=>{p.floor+=floor;p.id+=2*floor;});
  const view={chase:goal && {...goal,at:s.tick-age},reducedMotion};
  const marks=[],before=structuredClone({s,view});
  const ctx=new Proxy({},{get(target,key) {
    if(key in target) return target[key];
    return (...args)=>{
      assert.ok(args.every(Number.isFinite),key);
      marks.push([key,...args,key==='fillRect'||key==='fill'?target.fillStyle:undefined]);
    };
  }});
  game.draw(ctx,0,s,view);
  assert.deepEqual({s,view},before);
  return marks;
}
const has=(marks,...prefix)=>marks.some(m=>prefix.every((v,i)=>m[i]===v));
const goals=marks=>marks.filter(([op,,y,w,h,color])=>op==='fillRect'&&y===48&&w===2&&h===4&&color==='#080808').map(([,x])=>x);

test('the hollow lamp marks the actual target and never wraps over a full decade',()=>{
  for(const [n,best,slot] of [[0,null,2],[2,null,5],[3,4,4],[4,4,5],[5,4,10],[19,21,10],[101,104,4]]) {
    assert.deepEqual(goals(frame(n,chase(n,best))),[11+(slot-1)*6]);
  }
  for(const n of [10,100,1010]) {
    const marks=frame(n,chase(n,n));
    assert.deepEqual(goals(marks),[]);
    for(let i=0;i<10;i++) assert.ok(marks.some(([op,x,y,w,h,color])=>
      op==='fillRect'&&x===10+6*i&&w===4&&y+h===52&&color==='#ffffff'));
  }
});

test('a nearby flag fills on a tie, then turns into a lasting crown on the pole',()=>{
  const far=frame(1,chase(1,7),100), near=frame(6,chase(6,7),100);
  const tie=frame(7,chase(7,7),100), record=frame(8,chase(8,7),100);
  const later=frame(19,chase(19,7),100);
  const flag=m=>has(m,'lineTo',22,32);
  const crown=m=>has(m,'lineTo',16,26);
  assert.ok(!flag(far)&&flag(near)&&flag(tie)&&!flag(record));
  assert.equal(tie.filter(([op])=>op==='fill').length,near.filter(([op])=>op==='fill').length+1);
  assert.ok(!crown(tie)&&crown(record)&&crown(later));
  assert.ok(has(frame(100,chase(100,99),100),'moveTo',29,6),'the large century crown remains');
});

test('only actual arrivals animate, and reduced motion holds their symbols still',()=>{
  for(const [n,best] of [[2,null],[7,7],[8,7],[100,99]]) {
    const goal=chase(n,best);
    assert.notDeepEqual(frame(n,goal,10),frame(n,goal,42));
    assert.deepEqual(frame(n,goal,10,true),frame(n,goal,42,true));
    const sync=advanceChase(null,game.id,n,best,500);
    assert.deepEqual(frame(n,goal,84),frame(n,sync,10));
  }
});

test('stale targets are invisible, and flags leave discoveries and the playable shaft untouched',()=>{
  for(const n of [0,1,2,10,31,50,100,111,1000,1000000]) {
    const original=frame(n);
    assert.deepEqual(frame(n,chase(n+1)),original);
    const board=m=>m.slice(m.findIndex(([op,x,y,w])=>op==='fillRect'&&x===76&&y===0&&w===6));
    const specimen=m=>m.filter(([op,x,y])=>op==='fillRect'&&x<74&&y>=57);
    for(const best of [null,n,n+1,n-1]) {
      const shown=frame(n,chase(n,best));
      assert.deepEqual(board(shown),board(original));
      assert.deepEqual(specimen(shown),specimen(original));
    }
  }
});

test('a personal record keeps the side gauge below the white steering sign',()=>{
  for(const focusPlay of [false,true]) {
    const s=game.create(()=>.35);
    Object.assign(s,{floor:101,tick:525,landedAt:500});
    const colors=[];
    const ctx=new Proxy({fillRect(x,y){if(x<70 && y>=25 && y<=53) colors.push(this.fillStyle);}},
      {get:(o,k)=>o[k]??(()=>{})});
    game.draw(ctx,0,s,{focusPlay,chase:chase(101,100)});
    assert.ok(colors.includes(focusPlay?'#b8b8b8':'#ffffff'));
    if(focusPlay) assert.ok(!colors.includes('#ffffff'));
  }
});
