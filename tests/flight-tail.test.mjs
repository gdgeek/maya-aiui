import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessFlight as game } from '../pages/index/endless-flight.js';

function practice(sector,seed=0.23) {
  const s=game.create(()=>seed);
  game.practiceBoss(s,sector);
  return s;
}

// The rail begins at the trailing edge of the cockpit and runs along the
// margin of the occupied lane. Read the real drawing, including its length.
function rail(s) {
  const marks=[];
  const ctx=new Proxy({
    fillRect(x,y,w,h) {
      if(x===43 && (y===0 || y===86) && h===5 && this.fillStyle==='#101010') {
        marks.push({lane:y?1:0,end:x+w-3});
      }
    },
  },{get:(obj,key)=>obj[key]??(()=>{})});
  const before=structuredClone(s);
  game.draw(ctx,0,s);
  assert.deepEqual(s,before);
  assert.ok(marks.length<=1);
  return marks[0];
}

test('the echo gap is still occupied even when the next warning points the other way',()=>{
  const s=practice(3);
  game.tap(0,s);
  game.step(1.9,s);
  assert.equal(s.warnLane,1);
  assert.ok(s.bullets.every(p=>p.x<45||p.x>100),'first cluster has cleared');
  assert.match(game.hint(1.9,s),/留在下路.*回声/);
  const marker=rail(s);
  assert.equal(marker.lane,0);
  assert.deepEqual(rail(JSON.parse(JSON.stringify(s))),marker);
  game.tap(1.9,s);
  assert.match(game.hint(1.9,s),/点一下去下路/);
  assert.deepEqual(rail(s),marker);
  game.tap(1.9,s);
  game.step(2.2,s);
  assert.ok(rail(s).end<marker.end);
  game.step(2.4,s);
  assert.equal(rail(s),undefined);
  assert.doesNotMatch(game.hint(2.4,s),/留在下路/);
});

test('the last live pellet owns the marker through exact contact, never spent or cleared waves',()=>{
  const s=practice(1);
  s.bullets=[{wave:4,shape:3,kind:'beam',lane:1,x:45,y:66,rate:1},
    {wave:4,shape:3,kind:'beam',lane:1,x:90,y:66,rate:1,spent:true}];
  assert.deepEqual(rail(s),{lane:1,end:45});
  assert.match(game.hint(0,s),/留在上路.*光束/);
  s.starUntil=120;
  assert.match(game.hint(0,s),/无敌/);
  s.bullets[0].x=44.999;
  assert.equal(rail(s),undefined);
  s.bullets=[];
  assert.equal(rail(s),undefined);
});

test('multi-sector play shows trains, beams and echoes on both lanes without changing a replay',()=>{
  const types=new Set(),lanes=new Set();
  let overlaps=0;
  for(let seed=0;seed<12;seed++) {
    const s=game.create(()=>seed/12), replay=structuredClone(s);
    for(let frame=1;frame<=3000;frame++) {
      const at=frame/10;
      const incoming=s.bullets.filter(p=>!p.spent&&p.x>=45&&p.x<=150).sort((a,b)=>a.x-b.x)[0];
      if(incoming?.lane===s.lane) {
        game.tap(at,s);
        game.tap(at,replay);
      } else game.step(at,s);
      assert.equal(s.ended,null);
      const front=s.bullets.filter(p=>!p.spent&&p.x>=45).sort((a,b)=>a.x-b.x)[0];
      if(!front || front.x>142 || (front.shape!==3 && front.kind!=='echo')) continue;
      const tail=Math.max(...s.bullets.filter(p=>!p.spent&&p.wave===front.wave).map(p=>p.x));
      const marker=rail(s);
      assert.equal(marker.lane,front.lane);
      assert.ok(Math.abs(marker.end-Math.min(222,tail))<1e-8);
      types.add(front.kind||'train');
      lanes.add(front.lane);
      if(s.warnLane===1-front.lane) overlaps++;
      if(s.tick>=s.starUntil) assert.match(game.hint(at,s),/留在|点一下去/);
    }
    game.step(300,replay);
    assert.deepEqual(s,replay);
    assert.equal(s.seconds,300);
    assert.ok(s.carriers>=4);
  }
  assert.deepEqual(types,new Set(['train','beam','echo']));
  assert.deepEqual(lanes,new Set([0,1]));
  assert.ok(overlaps>0);
});
