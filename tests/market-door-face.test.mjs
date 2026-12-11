import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

const [gate,face]=campaignStages.slice(32,34).map(stage=>stage.game);

// Read only the filled plaque or face and its contrasting cutout. The
// simulated player never sees a hit test, a demo timestamp or a hint.
function read(game,p,s,reducedMotion,end) {
  let a=1,b=1,tx=0,ty=0;
  const stack=[];
  let lit=false,star=false,shape;
  const ctx={
    save(){stack.push([a,b,tx,ty])},restore(){[a,b,tx,ty]=stack.pop()},
    translate(x,y){tx+=a*x;ty+=b*y},scale(x,y){a*=x;b*=y},
    beginPath(){shape=null;},lineTo(){},stroke(){},strokeRect(){},closePath(){},
    arc(x,y,r){if(x===172 && y===44 && r===17) shape='face';},
    moveTo(x,y){if(game===gate ? a*x+tx===172 && b*y+ty===24 : x===172 && y===41) shape='spark';},
    fillRect(x,y,w,h){
      if(game===gate && a*x+tx===152 && b*y+ty===21 && w===40 && h===22 && this.fillStyle==='#ffffff') lit=true;
    },
    fill(){
      if(game===face && shape==='face' && this.fillStyle==='#ffffff') lit=true;
      if(shape==='spark' && this.fillStyle==='#080808') star=true;
    },
  };
  if(end==null) game.draw(ctx,p,s,{reducedMotion});
  else game.outcome(ctx,end,s,false,p,{reducedMotion,resultMarked:true});
  assert.deepEqual([a,b,tx,ty,stack.length],[1,1,0,0,0]);
  return {lit,star};
}

for(const [game,skip,expected] of [[gate,false,[false,true,true]],[face,false,[true]],[face,true,[false]]]) {
  test(game.id+(skip?' second pass':'')+' can be played from one lit shape with a delayed response',()=>{
    for(let seed=0;seed<64;seed++) {
      const s=game.create(roundRandom(game.id,seed)),stars=[];
      let due=null,passed=!skip,firstSeen=false;
      for(let ms=0;ms<s.duration && !s.verdict;ms+=70) {
        const p=ms/s.duration;
        game.step(p,s);
        if(s.verdict) break;
        const {lit,star}=read(game,p,s,!!(seed%2));
        if(!passed) {
          firstSeen ||= lit;
          passed=firstSeen && !lit;
          continue;
        }
        if(lit) due ??= ms+140;
        if(ms===due) {
          assert.ok(lit);
          stars.push(star);
          game.tap(p,s);
          due=null;
        }
      }
      assert.deepEqual(stars,expected);
      assert.equal(s.verdict,'win');
      assert.equal(game.perfect(1,s),!skip);
    }
  });
}

test('after a late release or a rescued early press, white still means go but the star stays off',()=>{
  for(const early of [false,true]) {
    const s=gate.create(roundRandom(gate.id,7));
    gate.tap(.05,s);
    const clear=()=> (s.tick+Math.ceil(1200*s.gap/(s.speed*s.walkers.at(-1).pace)))/1200;
    const next=clear();
    if(early) gate.tap(next-1/1200,s);
    const at=next+(early?0:.061);
    gate.step(at,s);
    assert.deepEqual(read(gate,at,s),{lit:true,star:false});
    gate.tap(at,s);
    const last=clear();
    gate.step(last,s);
    assert.deepEqual(read(gate,last,s),{lit:true,star:false});
    gate.tap(last,s);
    assert.equal(gate.step(1,s),'win');
    assert.equal(gate.perfect(1,s),false);
  }
});

test('one early press anywhere in a crossing waits for a real second press, including after restore',()=>{
  for(let seed=0;seed<64;seed++) for(const fraction of [.01,.48,.99]) {
    const s=gate.create(roundRandom(gate.id,seed)), [a,b,c]=gate.demo(s);
    gate.tap(a,s);
    const early=a+fraction*s.gap/(s.speed*s.paces[0]), receipt={};
    assert.equal(gate.tap(early,s,receipt),null);
    assert.ok(receipt.ignored);
    assert.equal(s.served,1);
    const loss=JSON.parse(JSON.stringify(s));
    assert.equal(gate.tap(early,loss),'lose');
    const before=structuredClone(loss);
    assert.equal(read(gate,early,loss,false,0).lit,false);
    assert.equal(read(gate,early,loss,false,.34).lit,false);
    for(const [still,t] of [[false,1],[true,0]])
      assert.deepEqual(read(gate,early,loss,still,t),{lit:true,star:false});
    assert.deepEqual(loss,before);
    gate.step(b,s);
    assert.equal(s.served,1);
    assert.deepEqual(read(gate,b,s),{lit:true,star:false});
    gate.tap(b,s);
    gate.tap(c,s);
    assert.equal(gate.step(1,s),'win');
    assert.equal(gate.perfect(1,s),false);
  }
});

test('the missed swipe returns to the same face on the ordinary second pass',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=face.create(roundRandom(face.id,seed)), [a]=face.demo(s);
    face.tap(a-.09,s);
    assert.equal(face.step(1,s),'lose');
    const before=structuredClone(s);
    assert.equal(read(face,1,s,false,0).lit,false);
    assert.equal(read(face,1,s,false,.30).lit,false);
    assert.deepEqual(read(face,1,s,false,1),{lit:true,star:false});
    assert.deepEqual(read(face,1,s,true,0),{lit:true,star:false});
    assert.deepEqual(s,before);
  }
});
