import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';
import {createEndlessReplay} from '../pages/index/endless-replay.js';
import {createPractice} from '../pages/index/endless-practice.js';
import {replayMark} from '../pages/index/endless-lesson.js';

function loss(seed,taps) {
  const s=game.create(()=>seed/4294967296),r=createEndlessReplay(game,s);
  for(let t=1;t<=1000 && !s.ended;t++) {
    const tap=taps.includes(t);
    game[tap?'tap':'step'](t/120,s);
    r.capture(s,tap);
  }
  assert.ok(s.ended);
  return r;
}

// The two soles share a dark 10 by 6 backing on the landing surface.
function marks(draw) {
  const found=[];
  draw(new Proxy({fillRect(x,y,w,h) {
    if(w===10 && h===6 && this.fillStyle==='#080808') found.push([x+5,y]);
  }},{get:(o,k)=>o[k]??(()=>{})}));
  return found;
}
function picture(s,view) {
  const before=structuredClone(s);
  const result=marks(c=>game.draw(c,s.tick/120,s,{focusPlay:true,...view}));
  assert.deepEqual(s,before);
  return result;
}

test('the original turn, its demonstration and practice point to the same real landing in both directions',()=>{
  const dirs=new Set();
  for(let seed=0;seed<16;seed++) for(const taps of [[88],[90,268]]) {
    const r=loss(seed,taps),plan=r.suggestion();
    if(!plan?.tap) continue;
    const tick=plan.tick,a=r.frame(tick),b=r.exampleFrame(tick);
    if(a.grounded!=null || a.vy<=0) continue;
    const landed=structuredClone(b);
    while(!landed.ended && landed.floor===a.floor) game.step((landed.tick+1)/120,landed);
    assert.ok(landed.floor>a.floor);
    const board=a.platforms.find(p=>p.floor===landed.floor && !p.spikes);
    const expected=board.y-a.scroll<=85?[[landed.landingX,board.y-a.scroll]]:[];
    dirs.add(b.direction);
    const original=replayMark({tick,choice:true},a,plan);
    const example=replayMark({tick,example:true},b,plan);
    assert.deepEqual(picture(a,original),expected);
    assert.deepEqual(picture(b,example),expected);
    assert.deepEqual(picture(b,{lessonMark:'quiet'}),expected);
    assert.deepEqual(picture(a,{...original,lessonMark:'wait'}),[]);
    const practice=createPractice(game,r,plan);
    practice.advance(901+(tick-r.leadIn(tick))/.06);
    assert.equal(practice.tick,tick);
    assert.deepEqual(marks(c=>practice.draw(c,{})),expected);
    practice.tap();
    assert.deepEqual(marks(c=>practice.draw(c,{})),expected);
    practice.advance(10000);
    assert.equal(practice.won,true);
  }
  assert.deepEqual(dirs,new Set([-1,1]));
});

test('the suggested landing can skip a missed ledge but cannot go through a spike',()=>{
  const s=game.create(()=>.2);
  game.tap(0,s);
  game.step(84/120,s);
  const route={lessonMark:'tap',lessonDirection:'right'};
  const target=picture(s,route);
  assert.equal(target.length,1);
  assert.equal(target[0][1],90-s.scroll);
  const turned=structuredClone(s);
  game.tap(84/120,turned);
  assert.deepEqual(picture(turned,{lessonMark:'hold'}),target);
  assert.deepEqual(picture(turned,{lessonMark:'quiet'}),target);
  s.platforms.splice(2,0,{id:3,floor:1,x:145,width:38,y:67,spikes:true,type:'spikes'});
  assert.deepEqual(picture(s,route),[]);
});
