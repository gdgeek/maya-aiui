import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {playTap} from '../pages/index/round-runtime.js';
import {bright,quiet} from '../pages/index/catalog-art.js';

const stage=campaignStages[9], {game,duration}=stage;
const fresh=seed=>({...game.create(roundRandom(game.id,seed),stage),duration});
function frame(s,p,view={}) {
  const eyes=[], mouths=[], cuffs=[];
  const c=new Proxy({
    fillRect(x,y,w,h) {
      if(this.fillStyle!==bright)return;
      if(y===31 && w===2 && h===4)eyes.push(x);
      if(y===37 && w===3 && h===3)mouths.push(x);
    },
    moveTo(x,y){this.first=[x,y]},
    stroke(){if(this.first)cuffs.push([...this.first,this.strokeStyle])},
  },{get:(o,k)=>o[k]??(()=>{})});
  const hint=game.draw(c,p,s,view);
  return {eyes,mouths,cuffs,hint};
}

test('watching the faces at the cuffs is enough for both hats on every layout and beat',()=>{
  const orders=new Set();
  for(let seed=0;seed<128;seed++){
    const s=fresh(seed);
    orders.add(s.batches.join(''));
    for(const [step,at] of game.demo(s).entries()) {
      const i=Math.floor((at-.08)*3/.92), count=s.batches[i];
      for(const k of [-1.01,-.99,.99,1.01]){
        const f=frame(s,at+k*game.guideRadius,{reducedMotion:true});
        const singing=Math.abs(k)<1?count:0;
        assert.equal(f.eyes.length,2*singing);
        assert.equal(f.mouths.length,singing);
      }
      let ms=Math.ceil((.08+i*.92/3)*duration/95)*95;
      while(ms<duration && !frame(s,ms/duration).eyes.length)ms+=95;
      const tap=(ms+180)/duration;
      assert.ok(tap<1);
      assert.equal(playTap(game,tap,s).verdict,step===1?'win':null);
    }
    assert.ok(game.perfect(1,s));
  }
  assert.equal(orders.size,12);
});

test('the decoy sings too unless a retry explicitly asks the player to wait',()=>{
  const s=fresh(6), p=.23;
  assert.equal(frame(s,p).mouths.length,1);
  const coached=frame(s,p,{focusPlay:true,focusAt:game.demo(s)[0]});
  assert.equal(coached.hint,'跳过这组');
  assert.deepEqual(coached.eyes,[]);
  assert.deepEqual(coached.mouths,[]);
});

test('three caught singers bow towards the next rack, which stays dim until its turn',()=>{
  const s=fresh(3),[a,b]=game.demo(s);
  playTap(game,a,s);
  const saved=structuredClone(s);
  const at=ms=>a+ms/duration;
  const heights=ms=>[145,166,187].map(x=>frame(s,at(ms)).cuffs.find(([u])=>u===x)[1]);
  const early=heights(90),late=heights(230);
  assert.ok(early[0]<early[1] && early[1]<early[2]);
  assert.ok(late[0]>late[1] && late[1]>late[2]);
  assert.deepEqual(frame(s,at(325)),frame(s,at(90),{reducedMotion:true}));
  assert.ok(frame(s,a).cuffs.some(([x,y,ink])=>x===234 && y===22 && ink===quiet));
  assert.equal(frame(s,b).mouths.length,1);
  assert.deepEqual(s,saved);
});

test('count once, then watch only the same central patch through every handoff',()=>{
  const layouts=new Set();
  for(let seed=0;seed<128;seed++){
    const s=fresh(seed);
    // Read the preview from the actual cuffs, before a tag is live.
    const cuffs=frame(s,0).cuffs.filter(([,y])=>y===22);
    const counts=[172,240,308].map(cx=>cuffs.filter(([x])=>Math.abs(x+6-cx)<32).length);
    layouts.add(counts.join(''));
    let won=false;
    for(let ms=0;ms<duration && !won;ms+=95){
      const f=frame(s,ms/duration);
      // Everything outside the centre is ignored after the preview.
      const n=f.mouths.filter(x=>x>=138 && x<206).length;
      if(!n || !counts.some((v,i)=>v===n && counts.some((w,j)=>j!==i && v+w===4))) continue;
      const at=(ms+180)/duration;
      const result=playTap(game,at,s);
      assert.notEqual(result.verdict,'lose');
      won=result.verdict==='win';
      ms+=180;
    }
    assert.ok(won && game.perfect(1,s),String(seed));
  }
  assert.equal(layouts.size,12);
});
