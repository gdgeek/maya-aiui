import test from 'node:test';
import assert from 'node:assert/strict';
import { endlessDescent as game } from '../pages/index/endless-descent.js';
import { descentDiscovery } from '../pages/index/descent-art.js';
import { roundRandom } from '../pages/index/round-order.js';

const names = ['水晶','蘑菇','鱼化石','盲鱼','神秘蛋','小鸭','蝙蝠','钥匙','宝箱','王冠'];

function scene(floor, age = 100) {
  const s = game.create(() => 0.35, {duration:1000});
  Object.assign(s,{floor, tick:600, landedAt:600-age, grounded:floor*2});
  // Use the same physical layout at each depth. Only decoration should differ.
  s.platforms.forEach(p => { p.floor += floor; p.id += 2*floor; });
  return s;
}

function frame(s) {
  const marks = [];
  const ctx = new Proxy({}, {get(target,key) {
    if (key in target) return target[key];
    return (...args) => {
      assert.ok(args.every(Number.isFinite),key);
      marks.push([key, ...args, target.fillStyle, target.strokeStyle]);
    };
  }});
  const before = structuredClone(s);
  game.draw(ctx,0,s);
  assert.deepEqual(s,before);
  return marks;
}

test('each ten-floor landing reveals a distinct specimen, then revisits the collection beyond 100', () => {
  assert.equal(descentDiscovery(9),'');
  const pictures = new Set();
  for (const [i,name] of names.entries()) {
    const floor = 10*(i+1);
    for (const at of [floor,floor+9,floor+100]) assert.equal(descentDiscovery(at),name);
    const s = scene(floor,28);
    assert.ok(game.hint(0,s).includes(name));
    const landed = frame(s);
    assert.deepEqual(frame(s),landed);
    assert.notDeepEqual(landed,frame(scene(floor)));
    const pixels = frame(scene(floor)).filter(([op,x,y])=>op==='fillRect' && x>=38 && x<70 && y>=56);
    assert.ok(pixels.length>10);
    for (const [,x,y,w,h] of pixels) assert.ok(x+w<=69 && y+h<=90);
    pictures.add(JSON.stringify(pixels));
  }
  assert.equal(pictures.size,10);
});

test('souvenirs light in order and stay lit after the hundredth floor', () => {
  for (const floor of [0,9,10,29,30,49,50,99,100,111,1000]) {
    const marks = frame(scene(floor));
    const fills = marks.filter(([op])=>op==='fill').map(m=>m.at(-2));
    const fish = marks.find(([op,x,y])=>op==='fillRect' && x===19 && y===11);
    const actual = [fills[0], fish.at(-2), fills[1], fills[2]];
    assert.deepEqual(actual,[10,30,50,100].map(n=>floor>=n?'#b8b8b8':'#454545'));
  }
});

test('deeper scenery leaves the ceiling, boards, guidance and runner unchanged', () => {
  function playfield(floor, ended=false) {
    const state = scene(floor);
    if (ended) state.ended = 'ceiling';
    const marks = frame(state);
    const ceiling = marks.findIndex(([op,x,y,w])=>op==='fillRect' && x===82 && y===1 && w===250);
    assert.ok(ceiling>0);
    // Canvas style setters can carry over an unused paint from the walls.
    return marks.slice(ceiling).map(m=>m.slice(0,-2));
  }
  // Floor two introduces the first crystal. Compare like
  // guidance while playing, then compare all depths without arrows at impact.
  // Avoid the dotted milestone board at multiples of ten.
  assert.notDeepEqual(playfield(2),playfield(1));
  assert.deepEqual(playfield(2,true),playfield(1,true));
  const guided = playfield(11);
  assert.notDeepEqual(guided,playfield(1));
  for (const floor of [11,31,51,81,101,211]) {
    assert.deepEqual(playfield(floor),guided);
    assert.deepEqual(playfield(floor,true),playfield(1,true));
  }
  const danger = scene(50,3);
  Object.assign(danger.platforms[0],{type:'conveyor',direction:-1});
  assert.match(game.hint(0,danger),/传送带往左/);
  danger.ended='ceiling';
  assert.match(game.hint(0,danger),/顶刺/);
});

// The shoulder patch masks a 15 by 12 pixel specimen. Track the drawn
// patch, not just the nominal time spent on a discovery floor.
function shoulder(s,options={}) {
  let patch,card=false;
  const c=new Proxy({fillRect(x,y,w,h){
    if(w===17 && h===14 && this.fillStyle==='#080808') patch={x,y,pixels:[]};
    else if(patch && h===1 && x>=patch.x && x+w<=patch.x+17 && y>=patch.y && y<patch.y+14)
      patch.pixels.push([x-patch.x,y-patch.y,w,this.fillStyle]);
    if(w===22 && h===20 && this.fillStyle==='#ffffff') card=true;
    assert.ok(!(x<71 && y>=57),'no second portrait below the depth gauge');
  }},{get:(o,k)=>o[k]??(()=>{})});
  game.draw(c,0,s,{focusPlay:true,...options});
  if(card) assert.equal(patch,undefined);
  if(patch) {
    assert.ok(patch.x>=82 && patch.x+17<=332);
    assert.ok(Math.abs(patch.x+8-s.x)<23);
    assert.ok((patch.x+8-s.x)*s.direction<0);
  }
  return patch;
}

test('all ten finds ride behind the shoulder, yield to steering and stay legible past fast landings',()=>{
  const pictures=new Set();
  for(let seed=0;seed<32;seed++){
    const s=game.create(roundRandom(game.id,seed));
    const longest=Array(10).fill(0);
    let due=Infinity,run=0;
    for(let t=0;!s.ended && s.floor<103 && t<30000;t++){
      if(t===due){game.tap(t/120,s);due=Infinity;}
      game.step(t/120,s);
      if(t%11===0 && due===Infinity && game.focusHint(s).includes('点一下')) due=t+12;
      if(t%5 || s.floor<10) continue;
      const patch=shoulder(s,{reducedMotion:!!(seed%2)});
      if(!patch){run=0;continue;}
      assert.ok(s.floor%10<3);
      const i=Math.floor(s.floor/10)-1;
      longest[i]=Math.max(longest[i],++run);
      if(run===1){
        assert.ok(patch.pixels.length>10);
        pictures.add(JSON.stringify(patch.pixels));
        assert.equal(shoulder(s,{lessonMark:'wait'}),undefined);
      }
    }
    assert.ok(longest.every(n=>n>=6),seed+' '+longest);
  }
  assert.equal(pictures.size,10);
});
