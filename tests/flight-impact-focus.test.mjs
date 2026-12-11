import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessFlight as game} from '../pages/index/endless-flight.js';
import {roundRandom} from '../pages/index/round-order.js';

function draw(s,view) {
  const before=structuredClone(s),marks=[],stack=[];
  const c=new Proxy({
    globalAlpha:1,
    save(){stack.push(this.globalAlpha)},
    restore(){this.globalAlpha=stack.pop()},
  },{get:(o,k)=>o[k]??((...a)=>marks.push([k,o.globalAlpha,...a]))});
  const hint=game.draw(c,s.tick/120,s,view);
  assert.equal(c.globalAlpha,1);
  assert.equal(stack.length,0);
  assert.deepEqual(s,before);
  return {marks,hint};
}
const chargeAt=row=>([op,,x,y,w,h])=>op==='fillRect' && x===3 && y===row && w===3.5 && h===3;
const meter=m=>chargeAt(39)(m)||chargeAt(58)(m);
const route=([op,,x,y,w,h])=>op==='fillRect' && x===232 && y===1 && w===109 && h===11;

test('collection and replay hold the same real contact over the pilot and retire the live switch sign',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=game.create(roundRandom(game.id,seed));
    game.step(10,s);
    assert.equal(s.ended,'hit');
    const recap=draw(s,{reducedMotion:true});
    assert.deepEqual(draw(s,{focusPlay:true,lessonMark:'quiet'}),recap);
    assert.equal(recap.hint,game.endHint(s));
    assert.ok(!recap.marks.some(route));
    assert.ok(!recap.marks.some(meter));
    assert.ok(!recap.marks.some(([op,,x,y,w,h])=>op==='fillRect' && x===13 && (y===36 || y===s.y-9) && w===17 && h===19));
    assert.ok(recap.marks.some(([,alpha])=>alpha<1));
    const [,alpha,x,y,r]=recap.marks.filter(([op])=>op==='arc').at(-1);
    assert.equal(alpha,1);
    assert.equal(r,3);
    assert.ok(s.bullets.some(p=>p.x===x && p.y===y && p.wave===s.impact.wave && p.lane===s.impact.lane));
  }
});

test('the lesson owns the tail between instructions too, but ordinary play retains its charge display',()=>{
  const s=game.create(()=>0);
  s.charge=3;
  s.dodges=1;
  for(const focusPlay of [true,false]) {
    const {marks}=draw(s,{focusPlay,reducedMotion:true});
    assert.ok(marks.some(chargeAt(focusPlay?58:39)));
    assert.ok(!marks.some(chargeAt(focusPlay?39:58)));
    assert.ok(marks.some(([op,,x,y,w,h])=>op==='fillRect' && x===5.5 &&
      y===(focusPlay?67.5:48.5) && w===3 && h===3));
  }
  for(const lessonMark of ['wait','route','tap','hold','quiet','clear']) {
    const {marks}=draw(s,{focusPlay:true,practice:true,lessonMark,lessonDirection:'down'});
    assert.ok(!marks.some(meter));
    assert.equal(marks.some(([op,,x,y,r])=>op==='arc' && x===16 && y===45 && (r===11 || r===9)),lessonMark!=='quiet');
  }
});
