import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const reel=weekTwoStages[14].game, ranked=weekTwoGames.find(g=>g.id===reel.id);
const start=(n,g=reel)=>g.create(roundRandom(g.id,n));

function face(p,s,g=reel) {
  const arcs=[],lines=[];
  let light=false;
  const c=new Proxy({
    arc(x,y,r,a,b){if(x===172 && y===39 && r===20) arcs.push([a,b])},
    fill(){if(this.fillStyle==='#ffffff') light=true},
    moveTo(x,y){lines.push([x,y])},
  },{get:(obj,k)=>obj[k]??(()=>{})});
  const before=structuredClone(s);
  g.draw(c,p,s);
  assert.deepEqual(s,before);
  return {arc:arcs[1],light,blocked:lines.some(([x,y])=>x===165 && y===32)};
}

test('the rim follows the actual paper left on each intermediate pull, even through a repeated tap',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=start(seed);
    for(const at of reel.demo(s)) {
      reel.tap(at,s);
      let previous=Infinity;
      for(const delay of [0,.024,.05,.084]) {
        const p=at+delay;
        reel.step(p,s);
        if(s.verdict) break;
        if(delay===.024) reel.tap(p,s);
        const pose=face(p,s);
        assert.deepEqual(face(p,JSON.parse(JSON.stringify(s))),pose);
        assert.equal(pose.light,false);
        if(s.taps===3) {
          assert.equal(pose.arc,undefined);
          assert.equal(reel.hint(p,s),'停手');
          continue;
        }
        const [a,b]=pose.arc,remaining=(b-a)/(2*Math.PI);
        assert.equal(a,-Math.PI/2);
        assert.ok(remaining<previous);
        assert.ok(Math.abs(remaining-(s.length-s.targetLength)/s.pullLength)<1e-8);
        previous=remaining;
        assert.equal(reel.hint(p,s),'等卷轴亮');
      }
    }
    assert.equal(reel.step(1,s),'win');
    assert.ok(reel.perfect(1,s));
  }
});

test('finishing a pull does not invite a tap while the hook still blocks the next one',()=>{
  const s=start(1),[first,next]=reel.demo(s);
  reel.tap(first,s);
  reel.step(.21,s);
  assert.equal(s.reeling,false);
  assert.deepEqual(face(.21,s),{arc:undefined,light:false,blocked:true});
  assert.equal(reel.hint(.21,s),'等卷轴亮');
  reel.step(next,s);
  assert.deepEqual(face(next,s),{arc:undefined,light:true,blocked:false});
  assert.match(reel.hint(next,s),/双箭头/);
  const r=start(1,ranked);
  ranked.tap(.08,r);
  ranked.step(.12,r);
  assert.equal(face(.12,r,ranked).arc,undefined);
  assert.equal(ranked.hint(.12,r),'小票收回中');
});

test('the sleeping candle recedes on either side until the celebration, leaving the ready fan brightest',()=>{
  const g=weekTwoStages[17].game;
  for(const seed of [0,2]) {
    const s=start(seed,g),[first,next]=g.demo(s);
    g.tap(first,s);
    g.step(next,s);
    const asleep=s.lit[0]?285:59, awake=344-asleep;
    const marks=new Map();
    const c=new Proxy({
      moveTo(x,y){marks.set(x+','+y,this.strokeStyle)},
      strokeRect(x,y){marks.set(x+','+y,this.strokeStyle)},
      fill(){if(this.fillStyle==='#ffffff') marks.set('white',true)},
    },{get:(o,k)=>o[k]??(()=>{})});
    for(const reducedMotion of [false,true]) {
      marks.clear();
      g.draw(c,next,s,{reducedMotion});
      assert.equal(marks.get((asleep-12)+',44'),'#666666');
      assert.equal(marks.get((asleep-8)+',54'),'#666666');
      assert.equal(marks.get((asleep-15)+',17'),'#666666');
      assert.equal(marks.get((awake-12)+',44'),'#b8b8b8');
      assert.ok(marks.get('white'));
    }
    g.tap(next,s);
    assert.equal(g.step(1,s),'win');
    marks.clear();
    g.outcome(c,1,s,true,1);
    assert.equal(marks.get((asleep-8)+',54'),'#ffffff');
  }
});
