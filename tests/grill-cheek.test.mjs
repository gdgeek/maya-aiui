import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=weekTwoStages[4].game;
const start=seed=>game.create(roundRandom(game.id,seed));
function face(s,ending=null,reducedMotion=false) {
  const marks=[], before=structuredClone(s);
  const c=new Proxy({
    moveTo(x,y){marks.push(['line',x,y,this.strokeStyle]);},
    fillRect(x,y,w,h){marks.push(['rect',x,y,w,h,this.fillStyle]);},
  },{get:(o,k)=>o[k]??(()=>{})});
  const at=s.tick/1200, view={reducedMotion,resultMarked:true};
  if(ending==null) game.draw(c,at,s,view);
  else game.outcome(c,ending,s,false,at,view);
  assert.deepEqual(s,before);
  const has=(...head)=>marks.some(row=>head.every((v,i)=>row[i]===v));
  return {
    blush:Number(has('line',160,41,'#ffffff'))+Number(has('line',163,41,'#ffffff')),
    star:has('rect',146,42,13,1,'#111111'),
    ordinary:has('rect',147,37,10,8,'#111111'),
    sweat:marks.some(([op,x,y,ink])=>op==='line' && x===163 && y>=36 && y<=46 && ink==='#111111'),
    smile:has('line',147,38,'#ffffff'),
    caught:has('line',162,30,'#ffffff'),
  };
}

test('all three fires blush twice before the actual turn, then sweat only on a playable late face',()=>{
  const fires=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=start(seed);
    fires.add(s.fire);
    const seen=[];
    for(let ms=0;ms<=game.duration;ms+=65) {
      const p=ms/game.duration;
      if(game.step(p,s)) break;
      const f=face(s,null,seed%2===0);
      const action=f.star?'star':f.sweat?'sweat':f.ordinary?'late':f.blush;
      if(seen.at(-1)===action)continue;
      seen.push(action);
      if(f.sweat)assert.ok(f.ordinary);
      if(f.star || f.sweat) {
        const copy=structuredClone(s);
        game.tap(p,copy);
        assert.equal(game.step(1,copy),'win');
        assert.equal(game.perfect(1,copy),f.star);
      }
    }
    assert.deepEqual(seen,[0,1,2,'star','late','sweat']);
  }
  assert.equal(fires.size,3);
});

test('the burnt lead first coughs and then shows the action that would have saved that side',()=>{
  for(const kind of ['miss','early','undo']) {
    const s=start(2);
    if(kind==='early') game.tap(.05,s);
    if(kind==='undo') {
      const [at]=game.demo(s);
      game.tap(at,s);
      game.tap(at+.025,s);
    }
    assert.equal(game.step(1,s),'lose');
    assert.equal(s.burnt,true);
    assert.ok(face(s,.2).caught);
    const correction=face(s,1);
    assert.equal(correction.caught,false);
    assert.equal(correction.star,kind==='miss');
    assert.equal(correction.ordinary,kind==='early');
    assert.equal(correction.smile,kind==='undo');
  }
});

test('the held correction matches a playable face on this fire before retry appears',()=>{
  function strokes(draw) {
    const marks=[];
    const ctx=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>marks.push([k,...args,o.fillStyle,o.strokeStyle,o.lineWidth]))});
    draw(ctx);
    return marks;
  }
  for(let seed=0;seed<32;seed++) for(const kind of ['miss','early','undo']) {
    const s=start(seed), [at]=game.demo(s);
    if(kind==='early') game.tap(.05,s);
    if(kind==='undo') game.tap(at,s);
    const playable=structuredClone(s);
    if(kind==='undo') game.tap(at+.025,s);
    assert.equal(game.step(1,s),'lose');
    const replay=(t,reducedMotion=false)=>strokes(c=>game.outcome(c,t,s,false,1,{resultMarked:true,reducedMotion}));
    const held=replay(1);
    assert.deepEqual(replay(.56),held);
    assert.deepEqual(replay(0,true),held);
    if(kind!=='undo') assert.equal(face(s,.42).blush,2);
    // Compare every stroke against an actual winning route, with the
    // optional flame motion disabled just as on the held frame.
    const target=game.params.ready+(kind==='undo'?-.02:.08);
    while(playable.tick<1200 && !playable.verdict && playable.heat[playable.side]<target)
      game.step((playable.tick+1)/1200,playable);
    const p=playable.tick/1200;
    assert.equal(playable.verdict,null);
    assert.deepEqual(held,strokes(c=>game.draw(c,p,playable,{reducedMotion:true})));
    if(kind!=='undo') game.tap(p,playable);
    assert.equal(game.step(1,playable),'win');
  }
});
