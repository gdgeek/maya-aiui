import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {bright,middle} from '../pages/index/catalog-art.js';

const game=weekTwoStages.find(({game})=>game.id==='w2-cap').game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const start=(seed,g=game)=>g.create(roundRandom(g.id,seed));

function face(p,s,reducedMotion=false,g=game) {
  const eyes=[];
  let white=false;
  const pen=new Proxy({fillRect(x,y,w,h) {
    if(this.fillStyle===middle && y+h===73 && Math.abs(x-s.bucketX)<16) eyes.push(h);
    if(this.fillStyle===bright && x===s.bucketX-15 && y===66 && w===30 && h===13) white=true;
  }},{get:(o,k)=>o[k]??(()=>{})});
  g.draw(pen,p,s,{reducedMotion});
  return {eyes,white};
}

test('the bucket wakes before each catch, but turns white only on a playable frame',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=start(seed),before=structuredClone(s);
    for(const from of [0,s.restart]) {
      let woke,lit,last=2;
      for(let ms=0;ms<s.sweep*s.duration;ms+=40) {
        const p=from+ms/s.duration,{eyes,white}=face(p,s);
        assert.equal(white,game.readyCue(p,s));
        if(white) {
          assert.deepEqual(eyes,[]);
          lit=ms;
          break;
        }
        assert.equal(eyes.length,2);
        assert.equal(eyes[0],eyes[1]);
        assert.ok(eyes[0]>=last);
        last=eyes[0];
        if(last>2) woke??=ms;
      }
      assert.ok(lit-woke>=160,'seed '+seed);
    }
    assert.deepEqual(s,before);
  }
});

test('the bucket sleeps through expired shots and stays still with reduced motion',()=>{
  const s=start(0),asleep={eyes:[2,2],white:false};
  assert.ok(face(.16,s).eyes[0]>2);
  assert.deepEqual(face(.16,s,true),asleep);
  assert.deepEqual(face(.28,s,true),{eyes:[],white:true});
  for(const p of [.34,.4,.86,.94,.99]) assert.deepEqual(face(p,s),asleep);
  assert.deepEqual(face(.16,start(0,ranked),false,ranked),{eyes:[],white:false});
  game.tap(.28,s);
  assert.deepEqual(face(.28,s),{eyes:[],white:false});
});

test('every bucket opening and the retry stay centred without shifting the next frame',()=>{
  const positions=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed),[p]=game.demo(s);
    positions.add(s.bucketX);
    const stack=[],centres=[];
    let dx=0;
    const pen=new Proxy({
      save(){stack.push(dx)},restore(){dx=stack.pop()},translate(x){dx+=x},
      fillRect(x,y,w,h){if(y===66&&w===30&&h===13) centres.push(dx+x+w/2)},
    },{get:(o,k)=>o[k]??(()=>{})});
    game.draw(pen,p,s);
    game.timeout(s);
    game.outcome(pen,.1,s,false);
    game.outcome(pen,1,s,false);
    assert.deepEqual(centres,[172,172]);
    assert.equal(dx,0);
    assert.equal(stack.length,0);
  }
  assert.ok(positions.size>10);
});

test('the dot grows towards either centre and every star tip stays inside the white mouth',()=>{
  for(let seed=0;seed<32;seed++){
    const s=start(seed);
    for(const from of [0,s.restart]){
      const sizes=new Map();
      let stars=0;
      for(let ms=0;ms<s.sweep*s.duration;ms+=25){
        const p=from+ms/s.duration;
        if(!game.readyCue(p,s)) continue;
        const rows=[];
        let dot;
        const pen=new Proxy({
          fillRect(x,y,w,h){
            if(this.fillStyle==='#080808' && h===1) rows.push([x,y,w]);
          },
          arc(x,y,r){if(y===72 && r<3) dot=[x-s.bucketX,r];},
        },{get:(o,k)=>o[k]??(()=>{})});
        game.draw(pen,p,s);
        if(dot){
          assert.equal(rows.length,0);
          const [dx,r]=dot;
          assert.ok(Math.abs(dx)+2*r<15);
          sizes.set(Math.abs(dx),r);
        } else {
          stars++;
          assert.equal(rows.length,11);
          for(const [x,y,w] of rows){
            assert.equal(x+w/2,s.bucketX);
            assert.ok(x>s.bucketX-15 && x+w<s.bucketX+15 && y>66 && y<78);
          }
          const widths=rows.map(row=>row[2]);
          assert.deepEqual(widths,widths.slice().reverse());
          assert.ok(widths[5]>=2*widths[3] && widths[0]>=2);
        }
      }
      const radii=[...sizes].sort(([a],[b])=>a-b).map(([,r])=>r);
      assert.ok(stars>0 && new Set(radii).size===3);
      assert.deepEqual(radii,radii.slice().sort((a,b)=>b-a));
    }
  }
});
