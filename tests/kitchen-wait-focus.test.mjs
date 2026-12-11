import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

function marks(g,s,p) {
  const before=structuredClone(s), lines=[], blocks=[];
  let points;
  const c=new Proxy({
    beginPath(){points=[]},
    moveTo(x,y){points.push([x,y])},
    lineTo(x,y){points.push([x,y])},
    stroke(){lines.push([this.strokeStyle,this.lineWidth,...points.flat()])},
    fillRect(...args){blocks.push([this.fillStyle,...args])}
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(c,p,s,{reducedMotion:true});
  assert.deepEqual(s,before);
  return {lines,blocks};
}

test('the bright cut and seam both switch off on contact and the blade remains outlined over white cake',()=>{
  const g=campaignStages[26].game;
  for(let seed=0;seed<32;seed++) {
    const s=g.create(roundRandom(g.id,seed));
    for(const p of g.demo(s)) {
      g.step(p,s);
      assert.ok(marks(g,s,p).lines.some(([color,w,x,y])=>color==='#ffffff' && w===3 && x===172 && y===29));
      g.tap(p,s);
      for(const at of [p,p+.052]) {
        g.step(at,s);
        const {lines}=marks(g,s,at);
        assert.ok(!lines.some(([color,w,x,y])=>color==='#ffffff' && w===3 && (y===30 || x===172)));
        const outline=lines.filter(([,w,x,y])=>x===172 && y===29+s.bladeDrop);
        assert.deepEqual(outline.map(line=>line.slice(0,2)),[['#080808',7],['#b8b8b8',3]]);
      }
    }
    assert.equal(g.step(1,s),'win');
    assert.ok(g.perfect(1,s));
  }
});

test('the receiving rim holds the wait sign until contact, then the next support takes focus',()=>{
  const g=campaignStages[30].game;
  for(let seed=0;seed<32;seed++) {
    const s=g.create(roundRandom(g.id,seed));
    for(const p of g.demo(s)) {
      g.step(p,s);
      const b=s.bowls.at(-1);
      const wait=at=>marks(g,s,at).blocks.filter(([,x,y,w,h])=>Math.abs(x+1.5-b.x)===4 && y===b.y-10 && w===3 && h===7);
      assert.equal(wait(p).length,0);
      for(const [i,placed] of s.bowls.entries()) {
        const rim=marks(g,s,p).lines.find(([,w,x,y])=>w===3 && x===placed.x-placed.width/2 && y===placed.y-13);
        assert.equal(rim[0],i===s.placed?'#ffffff':'#666666');
      }
      g.tap(p,s);
      assert.equal(wait(p).length,2);
      for(let at=p+.005;s.falling&&!s.verdict&&at<1;at+=.005) {
        g.step(at,s);
        if(s.falling&&!s.verdict) assert.equal(wait(at).length,s.bowl.y<b.y-16?2:0);
      }
    }
    assert.equal(s.verdict,'win');
    assert.ok(g.perfect(1,s));
  }
});
