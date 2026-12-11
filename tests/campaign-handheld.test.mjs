import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters, sprintGamePresentation, weekOneStages } from '../pages/index/catalog.js';
import { handheldAwake } from '../pages/index/chapter-machines.js';
import { createArcadeCues } from '../pages/index/arcade-cues.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, openingGuide, playTap, tapRound, updateRound } from '../pages/index/round-runtime.js';

const {game,tier,duration} = weekOneStages.find(stage=>stage.game.id==='retro-02');
function start(seed,g=game) {
  return createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
}

test('all sleep depths teach a precise pair and tolerate independent timing drift',()=>{
  const depths=new Set();
  for(let seed=0;seed<128;seed++) {
    const initial=start(seed);
    depths.add(initial.confirmDelay);
    const [a,b]=game.demo(initial);
    for(const x of [-150,-60,0,60,150]) for(const y of [-150,-60,0,60,150]) {
      const s=structuredClone(initial), p=b+y/duration;
      assert.equal(tapRound(game,a+x/duration,s),null);
      assert.equal(tapRound(game,p,s),'win');
      if(Math.max(Math.abs(x),Math.abs(y))<=60) assert.ok(game.perfect(p,s));
    }
  }
  assert.equal(depths.size,3);
});

test('no fixed pair clears all depths, even if the player waits for a later opening',()=>{
  const starts=Array.from({length:64},(_,seed)=>start(seed));
  const depths=[...new Map(starts.map(s=>[s.confirmDelay,s])).values()];
  for(const s of depths) tapRound(game,0,s);
  for(let ms=0;ms<duration;ms++) {
    assert.ok(!depths.every(s=>handheldAwake(ms/duration,s)),ms+'ms');
  }
});

test('eyes, hints and confirmation agree at both edges, including a missed opening',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=start(seed), [first]=game.demo(s);
    const at=ms=>first+(s.confirmDelay+ms)/duration;
    tapRound(game,first,s);
    for(const [ms,open,precise] of [[-1,false],[0,true,true],[500,true,true],[501,true,false],
      [1249,true,false],[1250,false],[2199,false],[2200,true,false],[3000,true,false]]) {
      const copy=structuredClone(s), p=at(ms);
      assert.ok(p<1);
      assert.equal(handheldAwake(p,copy),open);
      const frame=updateRound(game,p,copy);
      assert.equal(frame.verdict,null);
      assert.equal(frame.hint.includes('再点一下'),open);
      const receipt={ignored:false};
      assert.equal(tapRound(game,p,copy,receipt),open?'win':null);
      assert.equal(receipt.ignored,!open);
      if(open) assert.equal(game.perfect(p,copy),precise);
    }
    // An extra tap during the nap costs precision but never resets the clock.
    assert.equal(tapRound(game,at(1500),s),null);
    assert.equal(s.firstTap,first);
    assert.equal(tapRound(game,at(2450),s),'win');
    assert.equal(game.perfect(at(2450),s),false);
    assert.match(game.precisionReview(at(2450),s),/闭眼/);
  }
});

test('a sleepy extra tap keeps the pending lesson cue but costs the clean pair',()=>{
  const s=start(9), guide=openingGuide(game,s,3);
  const boot=playTap(game,guide.at,s,guide);
  const early=playTap(game,guide.at+0.01,s,boot.guide);
  assert.equal(early.ignored,true);
  assert.equal(early.guide.at,boot.guide.at);
  assert.equal(playTap(game,early.guide.at,s,early.guide).verdict,'win');
  assert.equal(game.perfect(early.guide.at,s),false);
});

test('each opening chimes once, including recovery without a second boot tap',()=>{
  const s=start(9), cues=createArcadeCues(game), first=0.1;
  assert.equal(cues.tap(first,s,tapRound(game,first,s)),'click');
  const sound=ms=>cues.update(first+(s.confirmDelay+ms)/duration,s);
  assert.equal(sound(-1),null);
  assert.equal(sound(0),'chime');
  assert.equal(sound(100),null);
  assert.equal(sound(1250),null);
  assert.equal(sound(2200),'chime');
  assert.equal(sound(2201),null);
});

test('the illustrated sprint machine stays lit indefinitely after its original delay',()=>{
  const raw=chapters.flatMap(c=>c.games).find(g=>g.id===game.id);
  const sprint=sprintGamePresentation(raw,{tier});
  for(let seed=0;seed<32;seed++) {
    const s=start(seed,sprint);
    assert.deepEqual(s,start(seed,raw));
    assert.equal(s.naps,undefined);
    assert.equal(tapRound(sprint,0.1,s),null);
    for(const ms of [0,1250,1950,3400]) {
      const copy=structuredClone(s), p=0.1+(s.confirmDelay+ms)/duration;
      assert.equal(handheldAwake(p,copy),true);
      assert.equal(tapRound(sprint,p,copy),'win');
    }
  }
});
