import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {confirmDelay} from '../pages/index/chapter-machines.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';

const {game,tier,duration,chapter}=weekOneStages[11];
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
function frame(s,p) {
  const before=structuredClone(s), marks=[];
  const c=new Proxy({},{get:(_,name)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([name,...args]);
  }});
  game.draw(c,p,s);
  assert.deepEqual(s,before);
  return marks;
}

test('disc routes support independent early and late presses, and a later lap remains playable',()=>{
  const routes=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=make(seed), [a,b]=game.demo(s);
    assert.deepEqual(s,make(seed));
    routes.add([s.slots,s.target,s.fromRight,s.dwell].join('/'));
    assert.equal(game.replayVariant(s),s.fromRight);
    for(const first of [-150,0,150]) for(const second of [-150,0,150]) {
      const copy=structuredClone(s), at=b+second/duration;
      assert.equal(tapRound(game,a+first/duration,copy),null);
      assert.equal(tapRound(game,at,copy),'win');
      assert.ok(game.perfect(at,copy));
    }
    tapRound(game,a,s);
    const next=game.retryCue(b+.6*s.dwell/duration,s);
    assert.ok(next.at<1);
    assert.equal(tapRound(game,next.at,s),'win');
    assert.equal(game.perfect(next.at,s),false);
  }
  // Five possible target positions across two tray counts, in both
  // directions at each of three scan speeds.
  assert.equal(routes.size,30);
});

test('the disc stays in place through boot, every scan direction and every candidate',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed);
    const x=172;
    assert.match(game.lessonSteps(s)[1],/变白/);
    assert.match(game.hint(0,s),/启动/);
    const disc=(p,r)=>frame(s,p).some(([op,a,b,k])=>op==='arc' && a===x && b===40 && k===r);
    assert.ok(disc(0,20));
    tapRound(game,.1,s);
    const warm=.1+confirmDelay/2/duration;
    assert.match(game.hint(warm,s),/启动中/);
    assert.ok(disc(warm,20));
    for(let i=0;i<s.slots*2;i++) for(const delta of [-1,.001,s.dwell/2,s.dwell-.001]) {
      const p=.1+(confirmDelay+i*s.dwell+delta)/duration;
      const result=tapRound(game,p,structuredClone(s));
      assert.equal(disc(p,11),result==='win');
      assert.equal(disc(p,20),result!=='win');
      assert.equal(game.hint(p,s).includes('再点一下'),result==='win');
    }
  }
});

test('ranked disc rounds keep their original selector and speed',()=>{
  const ranked=chapter.games.find(g=>g.id===game.id);
  const profile={tier,duration,roundSeed:7};
  const shown=sprintGamePresentation(ranked,profile);
  const s=createRoundState(shown,roundRandom(game.id,7),profile);
  assert.equal(shown.create,ranked.create);
  assert.equal(s.fromRight,undefined);
  assert.equal(s.dwell,undefined);
  assert.equal(shown.replayVariant,undefined);
});
