import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=weekTwoStages.find(stage=>stage.game.id==='w2-grill').game;
function faces(p,s,reducedMotion) {
  const open=[], smiles=[], eyes=[];
  const ctx=new Proxy({
    fillRect(x,y,w,h) {
      if(w===10 && h===8) open.push(x+5);
      if(x===146 && y===42 && w===13 && h===1) open.push(152);
      if(w===4 && h>=3 && h<=8) eyes.push(x);
    },
    lineTo(x,y) {
      if([112,152,192,232].includes(x) && y>30 && y<=42) smiles.push(x);
    },
    strokeRect(x,y,w,h) {
      assert.notEqual(w,51,'no separate heat gauges in the campaign');
    },
  },{get:(obj,k)=>obj[k]??(()=>{})});
  game.draw(ctx,p,s,{reducedMotion});
  return {open,smiles,eyes};
}

test('following only the four mouths at 130 ms intervals works on every fire, even after a premature flip',()=>{
  const centres=[112,152,192,232];
  const fires=new Set();
  for(let seed=0;seed<64;seed++) for(const early of [false,true]) {
    const s=game.create(roundRandom(game.id,seed));
    fires.add(s.fire);
    if(early) game.tap(.06,s);
    let turns=0;
    for(let i=early?4:0;i<=50;i++) {
      const p=i/50;
      if(game.step(p,s)) break;
      const {open,smiles}=faces(p,s,seed%2===0);
      if(open.length) {
        assert.deepEqual(open,centres);
        assert.equal(game.hint(p,s),'翻一下');
        game.tap(p,s);
        turns++;
      } else if(turns) {
        assert.deepEqual(smiles,centres);
        assert.equal(game.hint(p,s),'等出炉');
      } else assert.equal(game.hint(p,s),'等脸变白');
    }
    assert.equal(turns,1);
    assert.equal(s.verdict,'win');
    assert.equal(game.perfect(1,s),!early);
  }
  assert.equal(fires.size,3);
});

test('eyes open in pairs before the action, and undoing the turn brings back the mouths without precision',()=>{
  const s=game.create(()=>.6), wake=new Set();
  for(let tick=0;tick<1200;tick++) {
    const p=tick/1200;
    game.step(p,s);
    const {eyes,open}=faces(p,s,true);
    if(!open.length) { wake.add(eyes.length); continue; }
    assert.deepEqual([...wake],[0,2,4,6,8]);
    game.tap(p,s);
    assert.equal(faces(p,s,false).smiles.length,4);
    game.tap(p+.025,s);
    assert.equal(game.hint(p+.025,s),'快翻回去');
    assert.equal(faces(p+.025,s,false).open.length,4);
    game.tap(p+.05,s);
    assert.equal(game.step(1,s),'win');
    assert.equal(game.perfect(1,s),false);
    return;
  }
  assert.fail('four mouths never opened');
});

test('one bright face alone gives a precise turn with reaction time, and a safe ordinary turn later',()=>{
  const lit=(p,s,reducedMotion)=>{
    const faces=[];
    const c=new Proxy({fillRect(x,y,w,h){
      if(w===34 && this.fillStyle==='#ffffff') faces.push(x+17);
    }},{get:(o,k)=>o[k]??(()=>{})});
    game.draw(c,p,s,{reducedMotion});
    return faces;
  };
  for(let seed=0;seed<128;seed++) {
    const s=game.create(roundRandom(game.id,seed)), still=seed%2===0;
    let ms=0;
    for(;ms<game.duration;ms+=130) {
      const p=ms/game.duration;
      game.step(p,s);
      const bright=lit(p,s,still);
      if(!bright.length) continue;
      assert.deepEqual(bright,[152]);
      break;
    }
    assert.ok(ms<game.duration);
    for(const delay of [110,700]) {
      const r=structuredClone(s), p=(ms+delay)/game.duration;
      game.step(p,r);
      assert.deepEqual(lit(p,r,still),[152]);
      game.tap(p,r);
      assert.deepEqual(lit(p,r,still),[]);
      assert.equal(game.step(1,r),'win');
      assert.equal(game.perfect(1,r),delay===110);
    }
  }
});
