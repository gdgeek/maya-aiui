import test from 'node:test';
import assert from 'node:assert/strict';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound } from '../pages/index/round-runtime.js';

const stage=weekOneStages[2], {game,tier,duration}=stage;
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,difficulty:tier/2});

function frame(s,p,at) {
  const marks=[];
  const ctx=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    if(op==='arc') {
      const [x,y,r]=args;
      assert.ok(r>0 && x-r>=0 && x+r<=344 && y-r>=0 && y+r<=91);
    }
    marks.push([op,...args]);
  }});
  game.outcome(ctx,p,s,true,at);
  return marks;
}

test('the shuffle distinguishes the three breaths without changing the ranked kettle',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), at=s.pulses[1];
    assert.equal(game.replayVariant(s),at<.55 ? 0 : at<.68 ? 1 : 2);
  }
  const ranked=sprintGamePresentation(stage.chapter.games.find(g=>g.id===game.id),stage);
  assert.equal(ranked.replayVariant,undefined);
});

test('quick curls, round glasses and foam beard drop both counters and reserve twin glints for precision',()=>{
  const accessories=[[99,49,6],[124,40,9],[135,81,7]];
  for(const seed of [0,1,2]) {
    const s=make(seed), at=game.demo(s)[0], late=s.pulses[1]+.14;
    assert.equal(tapRound(game,at,structuredClone(s)),'win');
    assert.equal(tapRound(game,late,structuredClone(s)),'win');
    const before=structuredClone(s);
    const plain=frame(s,1,late), precise=frame(s,1,at);
    const has=(ops,...prefix)=>ops.some(mark=>prefix.every((v,i)=>mark[i]===v));
    for(const ops of [plain,precise]) {
      for(const x of [229,266]) assert.ok(!has(ops,'arc',x,62,6));
      assert.ok(has(ops,'arc',126,60,6));
      assert.deepEqual(accessories.map(a=>has(ops,'arc',...a)),[0,1,2].map(i=>i===seed));
    }
    for(const x of [86,180]) {
      assert.ok(has(precise,'moveTo',x,14));
      assert.ok(!has(plain,'moveTo',x,14));
    }
    for(let i=0;i<60;i++) frame(s,i/60,at);
    assert.deepEqual(frame(s,2,at),precise);
    assert.deepEqual(s,before);
  }
});

test('the visiting lamp waits for the pop and wakes up during the celebration',()=>{
  const s=make(2),at=game.demo(s)[0];
  const asleep={...s,nightShift:true},awake={...s,nightShift:false};
  const play=state=>{
    const ops=[];
    game.draw(new Proxy({}, {get:(_,op)=>(...args)=>ops.push([op,...args])}),at,state);
    return ops;
  };
  assert.deepEqual(play(asleep),play(s));
  assert.deepEqual(play(awake),play(s));
  assert.deepEqual(frame(asleep,.05,at),frame(awake,.05,at));
  assert.notDeepEqual(frame(asleep,.6,at),frame(awake,.6,at));
  assert.deepEqual(frame(asleep,1,at),frame(awake,1,at));
  assert.notDeepEqual(frame(asleep,1,at),frame(s,1,at));
});

test('the pop starts on the touched bubble and reduced motion goes straight to the same disguise',()=>{
  for(let seed=0;seed<64;seed++){
    const s={...make(seed),nightShift:!!(seed%2)};
    const record=paint=>{
      const marks=[];
      paint(new Proxy({}, {get:(_,op)=>(...args)=>marks.push([op,...args])}));
      return marks;
    };
    for(const at of [game.demo(s)[0],s.pulses[1]+.14]){
      assert.deepEqual(frame(s,0,at),record(c=>game.draw(c,at,s)));
      assert.deepEqual(frame(s,1,at),record(c=>game.outcome(c,.1,s,true,at,{reducedMotion:true})));
    }
  }
});

test('the lid tips once after the foam lands and settles back on the pot',()=>{
  const s=make(1), at=game.demo(s)[0];
  const tilt=t=>{
    const marks=frame(s,t,at);
    const hinge=marks.findIndex(([op,x,y])=>op==='moveTo' && x===111 && y===22);
    assert.ok(hinge>=0);
    const [op,x,y]=marks[hinge+1];
    assert.equal(op,'lineTo');
    assert.equal(x,154);
    return 22-y;
  };
  assert.equal(tilt(.4),0);
  assert.ok(tilt(.66)>8);
  assert.equal(tilt(1),0);
});

test('the visiting lamp and quilt stay clear of the spout throughout the greeting',()=>{
  const s={...make(2),nightShift:true}, at=game.demo(s)[0];
  for(let i=39;i<=100;i++){
    const marks=frame(s,i/100,at);
    const [,x,y]=marks.filter(([op])=>op==='translate').at(-1);
    const [,scale]=marks.filter(([op])=>op==='scale').at(-1);
    assert.ok(x+138*scale>48+.88*201);
    assert.ok(y+78*scale<=78);
  }
});
