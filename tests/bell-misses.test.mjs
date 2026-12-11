import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { drawProp } from '../pages/index/catalog-art.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

const stage=weekOneStages.find(({game})=>game.id==='iq-03');
const {game,tier,duration,openingLesson}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,openingLesson});
function trace(draw) {
  const lines=[];
  const ctx=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite),op);
    lines.push([op,...args]);
  }});
  draw(ctx);
  return JSON.stringify(lines);
}
const shape=(type,x,y,size)=>trace(c=>drawProp(c,type,x,y,size)).slice(1,-1);
const name=mark=>mark?'月亮':'星星';

test('bell corrections preserve the memorized order, isolate the failed beat and distinguish silence from a wrong strike',()=>{
  const tunes=new Set();
  for(let seed=0;seed<64;seed++){
    const sample=make(seed), key=sample.original.join('')+sample.reverse;
    if(tunes.has(key)) continue;
    tunes.add(key);
    for(const beat of [0,1]) for(const silent of [false,true]){
      const s=make(seed), taps=game.demo(s), expected=s.expected[beat], wrong=1-expected;
      if(beat) assert.equal(tapRound(game,taps[0],s),null);
      const at=silent ? (beat ? 1 : taps[1]) : s.open+(2*beat+Number(wrong!==s.firstBell[beat])+.5)*(1-s.open)/4;
      assert.equal(silent ? updateRound(game,at,s).verdict : tapRound(game,at,s),'lose');
      assert.equal(s.completed,beat);
      const before=structuredClone(s);
      const hint=game.retryHint(s,at);
      const missed=silent || s.firstBell[beat]===expected;
      assert.equal(hint,'刚才'+(beat?'第二声':'第一声')+(missed
        ? '漏了'+name(expected)+'，下次早一点'
        : '敲成了'+name(wrong)+'，该敲'+name(expected)));
      const frame=t=>trace(c=>game.outcome(c,t,s,false,at));
      const last=frame(1);
      assert.notEqual(frame(0),frame(.45));
      assert.notEqual(frame(.45),last);
      assert.equal(frame(.60),last);
      // Rewind only the failed beat. The held pose must be the exact
      // drawing a player can strike in that round, including both echoes.
      const playable=make(seed);
      if(beat) tapRound(game,taps[0],playable);
      assert.equal(last,trace(c=>game.draw(c,taps[beat],playable)));
      assert.equal(tapRound(game,taps[beat],playable),beat?'win':null);
      assert.equal(frame(2),last);
      assert.ok(last.includes(expected?'["moveTo",178,25]':'["moveTo",172,25]'));
      const mistake=frame(0);
      assert.ok(mistake.includes(missed?shape('clock',172,42,27):
        wrong?'["moveTo",178,25]':'["moveTo",172,25]'));
      assert.equal(last,trace(c=>game.outcome(c,0,s,false,at,{reducedMotion:true})));
      assert.ok(!last.includes(shape('clock',172,42,27)));
      assert.ok(last.includes('["moveTo",208,29]'));
      assert.equal(last.includes('["moveTo",218,29]'),beat===1);
      assert.deepEqual(s,before);
    }
  }
  assert.equal(tunes.size,6);
});

test('one millisecond across a bell boundary, a tap and a paint agree on the missed note',()=>{
  const seen=new Set();
  for(let seed=0;seed<64;seed++) for(const beat of [0,1]) {
    const s=make(seed);
    if(beat) tapRound(game,game.demo(s)[0],s);
    const wanted=s.expected[beat],first=s.firstBell[beat]===wanted;
    seen.add([beat,wanted,first].join());
    const edge=s.open+(beat*2+1)*(1-s.open)/4;
    const before=edge-1/duration,after=edge+1/duration;
    const ok=structuredClone(s),bad=structuredClone(s);
    assert.equal(tapRound(game,first?before:after,ok),beat?'win':null);
    assert.equal(tapRound(game,first?after:before,bad),'lose');
    if(!first) {
      assert.equal(bad.wrongBell,1-wanted);
      assert.match(game.retryHint(bad),/敲成了/);
      continue;
    }
    assert.equal(updateRound(game,after,s).verdict,'lose');
    assert.deepEqual(bad,s);
    assert.match(game.retryHint(bad),/漏了.*早一点/);
    for(const t of [0,.4,1])
      assert.equal(trace(c=>game.outcome(c,t,bad,false,after)),trace(c=>game.outcome(c,t,s,false,after)));
  }
  assert.equal(seen.size,8);
});

test('ranked bells keep their original ending, and precise wins carry both played emblems on the headphones',()=>{
  const ranked=sprintGamePresentation(stage.chapter.games.find(g=>g.id===game.id),stage);
  const raw=make(7,ranked);
  assert.equal(trace(c=>ranked.outcome(c,1,raw,false,.5)),trace(c=>ranked.outcome(c,1,raw,false,1)));
  const s=make(7), [a,b]=game.demo(s);
  assert.equal(tapRound(game,a,s),null);
  assert.equal(tapRound(game,b,s),'win');
  assert.equal(game.perfect(b,s),true);
  const last=trace(c=>game.outcome(c,1,s,true,b));
  const marks=last.split('["translate",-172,-42]');
  assert.equal(marks.length,3);
  for(const i of [0,1]) assert.ok(marks[i+1].includes(s.expected[i]?'["moveTo",178,25]':'["moveTo",172,25]'));
});
