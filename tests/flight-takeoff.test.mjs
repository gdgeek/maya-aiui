import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessFlight as game} from '../pages/index/endless-flight.js';

function tail(s,view={}) {
  const row=view.focusPlay===false?(s.lane?66:24):45;
  const dots=[],arrows=[],bars=[],tiles=[];
  let diamond=false;
  const ctx=new Proxy({
    fillRect(x,y,w,h) {
      if(y===row-2 && w===4 && h===4 && this.fillStyle==='#b8b8b8') dots.push(x);
      if(x===13 && y===row-9 && w===17 && h===19) tiles.push(this.fillStyle);
      if(y===row-6 && w===4 && h===13) bars.push(x);
      if(x===5.5 && y===row-1.5 && w===3 && h===3) diamond=true;
    },
    moveTo(x,y) {if(x===15 && Math.abs(y-row)<=6) arrows.push([y-row,this.strokeStyle]);},
  },{get:(o,k)=>o[k]??(()=>{})});
  const hint=game.draw(ctx,s.tick/120,s,{focusPlay:true,...view});
  return {dots,arrows,bars,tiles,diamond,hint};
}

test('the glasses reserve the tail through takeoff and invert only an actionable lane change',()=>{
  for(const rabbitAboard of [false,true]) {
    const s={...game.create(()=>.42),rabbitAboard},before=structuredClone(s);
    for(const [cue,count] of [[0,1],[.4,2],[.9,3],[1,3]]) {
      const f=tail(s,{cue});
      assert.deepEqual(f.dots,[13,19,25].slice(0,count));
      assert.deepEqual(f.arrows,[]);
      assert.deepEqual(f.tiles,[]);
      assert.deepEqual(f.bars,[]);
    }
    assert.deepEqual(tail(s,{cue:0,reducedMotion:true}),tail(s,{cue:1,reducedMotion:true}));
    const ready=tail(s,{cue:null});
    assert.deepEqual(ready.dots,[]);
    assert.deepEqual(ready.tiles,['#ffffff']);
    assert.deepEqual(ready.arrows,[[-6,'#101010'],[1,'#101010']]);
    assert.match(ready.hint,/点一下/);
    assert.deepEqual(tail(s,{lessonMark:'quiet'}).tiles,[]);
    assert.deepEqual(tail(s,{focusPlay:false}).tiles,[]);
    assert.deepEqual(tail(s,{focusPlay:false}).arrows,[[-6,'#ffffff'],[1,'#ffffff']]);
    assert.deepEqual(s,before);
  }
});

test('the first settled hold teaches pause, then yields to the next wave',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=game.create(()=>seed/32);
    game.tap(.4,s);
    for(const t of [.4,.48,.6]) {
      game.step(t,s);
      const f=tail(s);
      assert.deepEqual(f.bars,[10,19]);
      assert.deepEqual(f.tiles,[]);
      assert.match(f.hint,/保持/);
      assert.equal(f.hint.includes('长按'),t===.6);
    }
    let found=false;
    for(let tick=360;tick<840;tick+=5) {
      game.step(tick/120,s);
      const f=tail(s);
      if(s.bullets.some(b=>b.wave===1 && b.x>=45)) continue;
      assert.doesNotMatch(f.hint,/长按/);
      if(!f.tiles.length) continue;
      assert.deepEqual(f.tiles,['#ffffff']);
      assert.deepEqual(f.arrows,[[6,'#101010'],[-1,'#101010']]);
      game.tap(tick/120,s);
      game.step((tick+21)/120,s);
      const held=tail(s);
      assert.deepEqual(held.bars,[10,19]);
      assert.doesNotMatch(held.hint,/长按/);
      found=true;
      break;
    }
    assert.ok(found,seed);
  }
});

test('an optional diamond fits beside the switch tile, including reduced motion',()=>{
  const s=game.create(()=>0);
  game.tap(.4,s);
  for(let tick=390;tick<800 && !s.ended;tick+=4) {
    game.step(tick/120,s);
    if(!tail(s).diamond) continue;
    const f=tail(s,{reducedMotion:true});
    assert.equal(f.diamond,true);
    assert.deepEqual(f.tiles,['#ffffff']);
    assert.equal(f.arrows.length,2);
    return;
  }
  assert.fail('expected a reachable dodge');
});

test('the carrot and rider start flight at the exact night-market exit pose, then approach the cockpit',async()=>{
  const {campaignStages}=await import('../pages/index/catalog.js');
  const swat=campaignStages[38].game, rider=swat.create(()=>.37);
  swat.tap(rider.passes[rider.guest],rider);
  assert.equal(swat.step(1,rider),'win');
  assert.equal(rider.boarded,true);
  const plane={...game.create(()=>.37),rabbitAboard:true};
  const draw=paint=>{
    const ops=[];
    paint(new Proxy({},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))}));
    return ops;
  };
  const end=draw(c=>swat.outcome(c,1,rider,true,1));
  const flight=cue=>draw(c=>game.draw(c,0,plane,{cue,focusPlay:true}));
  const glider=ops=>{
    const ear=ops.findIndex(([op,x,y,w,h])=>op==='fillRect' && x===82 && y===28 && w===4 && h===11);
    assert.ok(ear>=0);
    const tip=ops.findIndex(([op,x,y],i)=>i>ear && op==='lineTo' && x===112 && y===50);
    assert.ok(tip>ear);
    return ops.slice(ear,tip+1);
  };
  assert.deepEqual(glider(flight(0)),glider(end));
  let last=89;
  for(const cue of [0,.2,.4,.6,.79]) {
    const ear=flight(cue).find(([op,x,y,w,h])=>op==='fillRect' && w===4 && h===11);
    assert.ok(ear[1]<last);
    last=ear[1];
  }
  assert.deepEqual(flight(.8),flight(1));
});
