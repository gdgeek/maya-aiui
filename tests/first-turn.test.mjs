import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';

function sign(s) {
  const bars=[], lines=[];
  const ctx=new Proxy({
    fillRect(x,y,w,h) { if(x===99 && y===51 && h===3) bars.push(w); },
    moveTo(x,y) { lines.push([x,y]); },
  },{get:(o,k)=>o[k]??(()=>{})});
  const before=structuredClone(s);
  game.draw(ctx,0,s);
  assert.deepEqual(s,before);
  return {bar:bars[0],check:lines.some(([x,y])=>x===108 && y===37)};
}

test('every illuminated first turn reaches both boards, including all 49 airborne ticks',()=>{
  const s=game.create(()=>.17), cues=createArcadeCues(game);
  const lit=[], sounds=[];
  let lastWidth=42;
  for(let tick=0;tick<=177;tick++) {
    const p=tick/120;
    game.step(p,s);
    const note=cues.update(p,s);
    if(note) sounds.push([tick,note]);
    assert.equal(cues.update(p,s),null);
    const {bar,check}=sign(s);
    assert.equal(check,false);
    if(game.openingTurn(s)==null) {
      assert.equal(bar,undefined);
      continue;
    }
    assert.ok(bar>0 && bar<=lastWidth);
    lastWidth=bar;
    lit.push(tick);
    assert.match(game.hint(p,s),/现在点一下/);
    const turned=structuredClone(s);
    game.tap(p,turned);
    assert.deepEqual(sign(turned),{bar:undefined,check:true});
    assert.match(game.hint(p,turned),/保持向左/);
    game.step(4,turned);
    assert.ok(turned.floor>=2,'turn at tick '+tick);
    assert.equal(game.openingTurn(turned),null);
  }
  assert.deepEqual(lit,Array.from({length:112},(_,i)=>64+i));
  assert.deepEqual(sounds,[[64,'chime'],[113,'land']]);
});

test('on detours a visible turn or check still works, and neither survives a miss or replay ending',()=>{
  let seed=7, checked=0;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<128;i++) {
    const s=game.create(random);
    for(let tick=1;tick<600&&!s.ended&&s.floor<2;tick++) {
      game[random()<.015?'tap':'step'](tick/120,s);
      if(game.openingTurn(s)==null || random()>.035) continue;
      const copy=structuredClone(s);
      if(copy.direction>0) game.tap(tick/120,copy);
      game.step((tick+480)/120,copy);
      assert.ok(copy.floor>=2);
      assert.equal(game.openingTurn({...s,ended:'fall'}),null);
      checked++;
    }
    if(s.ended || s.missedLedge) assert.equal(game.openingTurn(s),null);
  }
  assert.ok(checked>250);
});

test('the hard hat lags behind the first reversal without moving the duck or the next signal',()=>{
  const s=game.create(()=>.17);
  game.tap(88/120,s);
  const lamp=(state,options={})=>{
    let point;
    const c=new Proxy({arc(x,y,r){if(Math.abs(r-2.2*20/21)<1e-6)point=[x,y];}},
      {get:(o,k)=>o[k]??(()=>{})});
    game.draw(c,0,state,{focusPlay:true,...options});
    return point;
  };
  game.step(110/120,s);
  const before=structuredClone(s),still=lamp(s,{reducedMotion:true}),moving=lamp(s);
  assert.ok(moving[0]>still[0] && moving[1]<still[1]);
  assert.deepEqual(lamp(s,{lessonMark:'quiet'}),still);
  assert.deepEqual(lamp(JSON.parse(JSON.stringify(s))),moving);
  assert.deepEqual(s,before);
  game.step(132/120,s);
  assert.deepEqual(lamp(s),lamp(s,{reducedMotion:true}));
});
