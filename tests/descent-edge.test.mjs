import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';
import {createEndlessReplay} from '../pages/index/endless-replay.js';

// Leave the right end of the seventh belt between ticks 923 and 924.
function belt(tick) {
  const s=game.create(()=>19*.012);
  for(const t of [120,360,508,648]) game.tap(t/120,s);
  game.step(tick/120,s);
  return s;
}

function card(s) {
  let shown=false;
  const ctx=new Proxy({fillRect(x,y,w,h) {
    if(w===22 && h===20 && this.fillStyle==='#ffffff') shown=true;
  }},{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,s.tick/120,s,{focusPlay:true});
  return shown;
}

test('the belt turn stays lit across the lip and a tap still reaches eight without a second reward',()=>{
  for(let t=923;t<=935;t++) {
    const s=belt(t),before=structuredClone(s);
    assert.equal(card(s),t<935);
    assert.deepEqual(s,before);
    game.tap(t/120,s);
    assert.equal(s.direction,-1);
    assert.equal(s.grounded,t<935?14:null);
    for(const key of ['gems','gemAt','landedAt','landingX','randomState','scroll'])
      assert.equal(s[key],before[key]);
    if(t<935) {
      assert.equal(card(s),false);
      while(s.floor===7 && !s.ended) game.step((s.tick+1)/120,s);
      assert.equal(s.floor,8);
    }
  }
});

test('without a tap the duck falls freely, and a replay fork can make the same late save',()=>{
  const s=belt(920),r=createEndlessReplay(game,s);
  game.step(968/120,s);
  assert.equal(s.missedLedge.floor,8);
  assert.doesNotMatch(game.focusHint(s),/保持/);
  game.step(10,s);
  assert.equal(s.ended,'fall');
  assert.equal(s.tick,986);
  r.capture(s);
  const branch=r.fork(932),saved=branch.frame(932);
  assert.deepEqual(saved,belt(932));
  game.tap(932/120,saved);
  branch.capture(saved,true);
  game.step(1130/120,saved);
  branch.capture(saved);
  assert.equal(saved.floor,8);
  assert.equal(branch.frame(932).grounded,14);
  assert.equal(branch.frame(1100).direction,-1);
  assert.deepEqual(r.frame(s.tick),s);
});

test('a mirrored edge works too, but a broken or disappearing lip cannot be caught',()=>{
  const s=belt(930);
  s.direction=-1;
  s.x=414-s.x;
  for(const p of s.platforms) {
    p.x=414-p.x-p.width;
    if(p.direction) p.direction*=-1;
  }
  for(const patch of [{broken:true},{type:'crumble',cracking:true,age:.66}]) {
    const c=structuredClone(s);
    Object.assign(c.platforms.find(p=>p.id===14),patch);
    game.tap(c.tick/120,c);
    assert.equal(c.grounded,null);
    assert.equal(c.direction,1);
  }
  game.tap(s.tick/120,s);
  assert.equal(s.grounded,14);
  assert.equal(s.direction,1);
});

test('a real airborne turn keeps its landing, including a lower ledge scrolling into view',()=>{
  for(const floor of [8,9]) {
    const s=belt(924);
    const b=s.platforms.find(p=>p.floor===floor && !p.spikes);
    b.x=215;
    b.width=52;
    if(floor===9) {
      s.scroll=157;
      assert.ok(b.y-s.scroll>90);
    }
    game.tap(s.tick/120,s);
    assert.equal(s.grounded,null);
    while(s.floor===7 && !s.ended) game.step((s.tick+1)/120,s);
    assert.equal(s.floor,floor);
  }
});
