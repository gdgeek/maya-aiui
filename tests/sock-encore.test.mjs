import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {playTap} from '../pages/index/round-runtime.js';

const stage=campaignStages[9], {game,duration}=stage;
const start=seed=>({...game.create(roundRandom(game.id,seed),stage),duration});
function trace(draw) {
  const ops=[];
  const ctx=new Proxy({}, {get:(obj,key)=>obj[key]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([key,...args]);
  })});
  draw(ctx);
  return ops;
}
const result=(s,p=1,view,g=game)=>trace(c=>g.outcome(c,p,s,true,1,view));
const brims=(ops,width)=>ops.filter(([key,,,w,h])=>key==='fillRect' && w===width && h===3).length;

test('each central catch earns hats for exactly its own dancers, both earn the conductor',()=>{
  const layouts=new Set();
  for(let seed=0;seed<128;seed++) for(const first of [false,true]) for(const last of [false,true]) {
    const s=start(seed), [a,b]=game.demo(s);
    layouts.add(s.batches.join(''));
    assert.equal(playTap(game,a+(first?0:-.07),s).verdict,null);
    const split=s.total;
    assert.equal(playTap(game,b+(last?0:.07),s).verdict,'win');
    assert.equal(game.perfect(b,s),first && last);
    const before=structuredClone(s), final=result(s);
    assert.equal(brims(final,20),(first?split:0)+(last?4-split:0));
    assert.equal(brims(final,46),Number(first && last));
    assert.deepEqual(result(s,.08,{reducedMotion:true}),final);
    assert.deepEqual(s,before);
  }
  assert.equal(layouts.size,12);
});

test('both groups fall from their actual positions before the two groups dance',()=>{
  for(const seed of [0,3,8]) {
    const s=start(seed);
    for(const at of game.demo(s)) playTap(game,at,s);
    const row=s.taken.lastIndexOf(true), n=s.batches[row];
    const before=structuredClone(s), opening=result(s,0);
    for(let j=0;j<n;j++) {
      const x=172+(j-(n-1)/2)*21;
      assert.ok(opening.some(([key,left,y])=>key==='moveTo' && left===x-6 && y===22));
    }
    assert.notDeepEqual(result(s,.1),opening);
    assert.notDeepEqual(result(s,.45),result(s,.2));
    assert.deepEqual(s,before);
  }
});

test('the peg drops onto the nose on ordinary clears, including mixed hats, and never covers the conductor',()=>{
  const hinge=ops=>ops.find(([op,x,,r])=>op==='arc' && x===172 && r===3)?.[2];
  for(const first of [false,true]) for(const last of [false,true]) {
    const s=start(3), [a,b]=game.demo(s);
    playTap(game,a-(first?0:.07),s);
    assert.equal(playTap(game,b+(last?0:.07),s).verdict,'win');
    assert.equal(hinge(result(s,.4)),undefined);
    if(first && last) {
      assert.equal(hinge(result(s,1)),undefined);
    } else {
      assert.ok(hinge(result(s,.69))<41);
      assert.equal(hinge(result(s,1)),41);
      assert.equal(hinge(result(s,0,{reducedMotion:true})),41);
    }
  }
});

test('only the matching group carries the next beat, with no changes to ranked endings',()=>{
  const s=start(0), [a]=game.demo(s);
  playTap(game,a,s);
  const frame=p=>trace(c=>game.draw(c,p,s));
  const star=p=>frame(p).some(([op,x,y,w])=>op==='fillRect' && x===166 && y===56 && w===13);
  assert.equal(star(.54-.225*.92/3),false);
  assert.equal(star(game.demo(s)[1]),true);
  const source=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(source,stage);
  const plain={...ranked.create(roundRandom(game.id,0),stage),duration};
  assert.equal(brims(result(plain,1,undefined,ranked),20),0);
  assert.equal(brims(result(plain,1,undefined,ranked),46),0);
});

test('earned hats stay on through the drop and the jump, with room above each brim',()=>{
  for(const seed of [0,2,3]) {
    const s=start(seed);
    for(const at of game.demo(s)) playTap(game,at,s);
    for(let i=0;i<=80;i++) {
      const marks=result(s,i/80);
      const hats=marks.filter(([op,,,w,h])=>op==='fillRect'&&h===3&&w>=16&&w<=20);
      assert.equal(hats.length,4);
      for(const [,x,y,w] of hats) assert.ok(x>=0 && x+w<=344 && y+3-w/2>=0);
    }
  }
});
