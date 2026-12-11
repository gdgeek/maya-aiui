import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessDescent as game} from '../pages/index/endless-descent.js';

function frame(s,view={}) {
  const result={};
  const c=new Proxy({
    fillRect(x,y,w,h) {
      if(w===22 && h===20 && this.fillStyle==='#ffffff') result.card=[x+11,y+10];
      if(w===10 && h===6 && this.fillStyle==='#080808') result.feet=[x+5,y];
    }
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(c,0,s,{focusPlay:true,...view});
  return result;
}

test('the first wrong turn stays recoverable for exactly the airborne ticks that can reach floor two',()=>{
  for(const first of [0,16,39,62]) {
    const s=game.create(()=>.2);
    game.tap(first/120,s);
    let saves=0;
    while(!s.ended) {
      if(s.grounded==null) {
        const before=structuredClone(s),pic=frame(s);
        const copy=structuredClone(s);
        game.tap(s.tick/120,copy);
        while(!copy.floor && !copy.ended) game.step((copy.tick+1)/120,copy);
        assert.equal(!!pic.card,copy.floor===2,[first,s.tick]);
        if(pic.card) {
          saves++;
          assert.match(game.focusHint(s),/点一下，接/);
          assert.ok(Math.abs(pic.card[0]-s.x)<32);
          assert.equal(frame(s,{lessonMark:'quiet'}).card,undefined);
          assert.equal(frame(s,{focusPlay:false}).card,undefined);
          assert.deepEqual(frame(JSON.parse(JSON.stringify(s)),{avatar:{},reducedMotion:true}),pic);
          const turned=structuredClone(s);
          game.tap(s.tick/120,turned);
          assert.match(game.focusHint(turned),/先别点/);
          while(!turned.floor && !turned.ended) {
            const {card,feet}=frame(turned);
            assert.equal(card,undefined);
            assert.ok(Math.abs(feet[0]-copy.landingX)<1e-7);
            assert.equal(feet[1],90-turned.scroll);
            game.step((turned.tick+1)/120,turned);
          }
        }
        assert.deepEqual(s,before);
      }
      game.step((s.tick+1)/120,s);
    }
    assert.ok(saves>=32 && saves<=36,saves);
  }
});

test('a spike in the gap blocks the rescue, as does a broken or hidden lower board',()=>{
  const s=game.create(()=>.2);
  game.tap(0,s);
  game.step(84/120,s);
  assert.ok(frame(s).card);
  const spike={id:3,floor:1,x:145,width:38,y:67,spikes:true,type:'spikes'};
  const blocked=structuredClone(s);
  blocked.platforms.splice(2,0,spike);
  assert.equal(frame(blocked).card,undefined);
  game.tap(84/120,blocked);
  game.step(2,blocked);
  assert.equal(blocked.ended,'spikes');
  for(const change of [{broken:true},{y:s.scroll+92}]) {
    const copy=structuredClone(s);
    Object.assign(copy.platforms.find(p=>p.floor===2),change);
    assert.equal(frame(copy).card,undefined);
  }
});

test('pause is taught on the first correct hold and yields immediately to every turn',()=>{
  const s=game.create(()=>.2);
  assert.doesNotMatch(game.focusHint(s),/暂停/);
  game.step(88/120,s);
  assert.match(game.focusHint(s),/回转/);
  game.tap(88/120,s);
  assert.match(game.focusHint(s),/保持向左.*长按.*暂停/);
  game.step(120/120,s);
  assert.match(game.focusHint(s),/长按/);
  game.tap(120/120,s);
  assert.match(game.focusHint(s),/回转/);
  game.tap(120/120,s);
  game.step(166/120,s);
  assert.match(game.focusHint(s),/回转/);
  game.tap(166/120,s);
  game.step(220/120,s);
  assert.equal(s.floor,2);
  assert.doesNotMatch(game.focusHint(s),/暂停/);
});

test('after every premature start tap, a slow first correction can still reach floor two by watching the card',()=>{
  let detours=0;
  for(let first=0;first<64;first++) {
    const s=game.create(()=>.2);
    game.tap(first/120,s);
    let due=first+96, detour=false;
    const before=s.randomState;
    while(!s.ended && s.floor<2 && s.tick<720) {
      const lit=!!frame(s).card;
      if(!lit) due=null;
      else if(due==null) due=s.tick+24;
      if(!s.floor && s.grounded===0 && s.direction<0 && !lit) detour=true;
      if(due===s.tick) {
        assert.equal(s.randomState,before);
        game.tap(s.tick/120,s);
        due=null;
      }
      game.step((s.tick+1)/120,s);
    }
    assert.equal(s.floor,2,'early tap at '+first);
    if(detour) detours++;
  }
  assert.ok(detours>0 && detours<64);
});

test('the opening caption follows the safe exit, then hands off to the airborne rescue',()=>{
  const s=game.create(()=>.2);
  const line=()=>game.draw(new Proxy({},{get:()=>()=>{}}),0,s,{focusPlay:true,teachSign:true});
  game.tap(.4,s);
  assert.ok(frame(s).card);
  const instruction=line();
  assert.match(instruction,/白牌亮就点/);
  assert.match(game.focusHint(s),/转回右边/);
  game.step(1.2,s);
  assert.equal(frame(s).card,undefined);
  assert.equal(line(),instruction);
  assert.match(game.focusHint(s),/先往左落/);
  while(s.grounded!=null && !s.ended) game.step((s.tick+1)/120,s);
  assert.ok(frame(s).card);
  assert.equal(line(),instruction);
  assert.match(game.focusHint(s),/点一下，接/);
  game.tap(s.tick/120,s);
  assert.equal(frame(s).card,undefined);
  assert.match(line(),/先别点/);
});
