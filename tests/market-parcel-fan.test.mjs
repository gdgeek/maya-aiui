import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const carton=weekTwoStages[16].game, fan=weekTwoStages[17].game;

// Read only the white parcel label or the cutouts on the central fan.
// No demo, hints, state inspection or advance knowledge of the direction.
function signal(g,p,s,still=false) {
  let label=false,star=false,arrows=0,dx=0;
  const stack=[];
  const ctx=new Proxy({
    save(){stack.push(dx)},restore(){dx=stack.pop()},translate(x){dx+=x},
    fillRect(x,y,w,h) {
      if(x+dx===154 && y===51 && w===36 && h===21 && this.fillStyle==='#ffffff') label=true;
    },
    moveTo(x,y) {
      if(x+dx===172 && y===53 && this.strokeStyle==='#080808') star=true;
      if(y===23 && Math.abs(x-172)<=10 && this.strokeStyle==='#080808' && this.lineWidth===4) arrows++;
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(ctx,p,s,{reducedMotion:still});
  assert.equal(dx,0);
  return g===carton ? (label ? star?2:1 : 0) : arrows;
}

for(const g of [carton,fan]) test(g.id+' is playable from the object alone, including the precise route',()=>{
  for(let seed=0;seed<128;seed++) for(const aim of [1,2]) {
    const s=g.create(roundRandom(g.id,seed));
    let due=null;
    for(let ms=0;ms<g.duration && !s.verdict;ms+=70) {
      const p=ms/g.duration;
      if(g.step(p,s)) break;
      const cue=signal(g,p,s,seed%2===0);
      if(due==null && cue>=aim) due=ms+140;
      if(due!=null && ms>=due) {
        g.tap(p,s);
        assert.equal(signal(g,p,s),0,'a gust or closing lid must stop inviting taps');
        due=null;
      }
    }
    assert.ok(g.timeout(s),g.id+' '+seed+' '+aim);
    if(aim===2) assert.ok(g.perfect(1,s),g.id+' '+seed);
  }
});

test('a paw rescue keeps the bright label but never promises the lost precision star',()=>{
  const s=carton.create(roundRandom(carton.id,2));
  carton.tap(s.peek+.08,s);
  assert.equal(signal(carton,s.peek+.08,s),0);
  assert.equal(signal(carton,carton.demo(s)[0],s),1);
});

test('an opening swing already receding waits for a full arc without blocking an immediate legal puff',()=>{
  const s=fan.create(roundRandom(fan.id,32));
  assert.equal(signal(fan,0,s),0);
  assert.equal(fan.readyCue(0,s),false);
  fan.tap(0,s);
  fan.step(.1,s);
  assert.equal(fan.completedSteps(s),1);
});
