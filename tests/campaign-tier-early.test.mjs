import assert from 'node:assert/strict';
import test from 'node:test';
import { earlyTierGame } from '../pages/index/campaign-tier-early.js';
import { weekOneStages } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';
import { createExample } from '../pages/index/result-example.js';

const firstFifteen=weekOneStages.slice(0,15);
function fresh(stage,game,seed) {
  return createRoundState(game,roundRandom(game.id,seed),{
    tier:stage.tier,openingLesson:stage.openingLesson,duration:game.minimumDuration,roundSeed:seed,
  });
}
function run(game,state,taps,tickMs=17) {
  let next=0;
  const ms=game.minimumDuration;
  for(let time=0;time<=ms+tickMs;time+=tickMs) {
    const p=Math.min(1,time/ms);
    while(taps[next]<=p) {
      const at=taps[next++];
      const result=tapRound(game,at,state);
      if(result) return {result,p:at};
    }
    const result=updateRound(game,p,state).verdict;
    if(result) return {result,p};
  }
  assert.fail('every attempt must settle within its deadline');
}

test('each original board is untouched and 128 layouts per advanced form can be cleared at 30 and 60 Hz',()=>{
  for(const stage of firstFifteen) {
    assert.equal(earlyTierGame(stage.game,0),stage.game);
    for(const tier of [1,2]) {
      const game=earlyTierGame(stage.game,tier);
      assert.notEqual(game,stage.game);
      assert.equal(game.id,stage.game.id);
      for(let seed=0;seed<128;seed++) {
        const initial=fresh(stage,game,seed);
        const taps=game.demo(initial);
        assert.ok(taps.every((p,i)=>p>(taps[i-1]??-1) && p<1),game.id);
        for(const hz of [30,60]) {
          const s=structuredClone(initial);
          const {result,p}=run(game,s,taps,1000/hz);
          assert.equal(result,'win',game.id+' tier '+tier+' seed '+seed);
          if(game.precisionTip) assert.equal(game.perfect(p,s),true,game.id+' tier '+tier+' seed '+seed);
        }
        for(const drift of [-90,90]) {
          const shifted=taps.map((p,i)=>p+(i%2?-drift:drift)/game.minimumDuration);
          const {result}=run(game,structuredClone(initial),shifted,1000/30);
          assert.equal(result,'win',game.id+' with drift, tier '+tier+' seed '+seed);
        }
      }
    }
  }
});

test('later layouts require a read and do not clear by drumming at fixed intervals',()=>{
  const intervals=[2,3,4,5,7].map(rate=>1000/rate);
  for(const stage of firstFifteen) for(const tier of [1,2]) {
    const game=earlyTierGame(stage.game,tier), ms=game.minimumDuration;
    for(let seed=0;seed<128;seed++) {
      const initial=fresh(stage,game,seed);
      if(tier===2) assert.equal(run(game,structuredClone(initial),[]).result,'lose',game.id);
      for(const gap of intervals) {
        const taps=Array.from({length:Math.ceil(ms/gap)},(_,i)=>(50+seed%13*25+i*gap)/ms).filter(p=>p<1);
        assert.equal(run(game,structuredClone(initial),taps).result,'lose',game.id);
      }
    }
  }
});

test('advanced help plays the fresh board, paints the handoff and preserves the active attempt',()=>{
  const ctx=new Proxy({},{
    get:(self,key)=>self[key]??((...args)=>{
      assert.ok(args.every(value=>typeof value!=='number' || Number.isFinite(value)),String(key)+' '+args.join());
    }),
  });
  for(const stage of firstFifteen) for(const tier of [1,2]) {
    const game=earlyTierGame(stage.game,tier);
    for(const seed of [1,5,9]) {
      const freshBoard=fresh(stage,game,seed);
      const liveState=structuredClone(freshBoard);
      const example=createExample(game,freshBoard,game.minimumDuration,{taps:[{at:.03}],count:1});
      for(let i=0;i<480 && !example.done;i++) {
        example.advance(33);
        if(i%3===0) example.draw(ctx,{});
      }
      assert.ok(example.done && example.won,game.id);
      assert.deepEqual(liveState,fresh(stage,game,seed));
    }
  }
});

test('one sleeping misfire is recoverable, a second deliberate one closes the same screen',()=>{
  const stage=firstFifteen[10],game=earlyTierGame(stage.game,1);
  const s=fresh(stage,game,0);
  const [boot,wake]=game.demo(s);
  const early=boot+.09, later=boot+.16;
  assert.equal(tapRound(game,boot,s),null);
  assert.equal(tapRound(game,early,s),null);
  const repeat=structuredClone(s);
  assert.equal(tapRound(game,wake,s),'win');
  assert.equal(game.perfect(wake,s),false);
  assert.equal(tapRound(game,later,repeat),'lose');
  assert.match(game.retryHint(repeat,later),/闭眼/);
});

test('the two deliveries keep one focus and rebuild the second envelope at an exact handoff',()=>{
  const stage=firstFifteen[0],game=earlyTierGame(stage.game,2);
  const s=fresh(stage,game,3),[one,two]=game.demo(s);
  const initial=game.tierFrame(0,s);
  assert.equal(initial.index,0);
  assert.equal(tapRound(game,one,s),null);
  assert.equal(game.tierFrame(one,s),null);
  assert.equal(game.handsOff(one,s),true);
  assert.equal(updateRound(game,two-.02,s).verdict,null);
  const before=game.tierFrame(two-.02,s);
  assert.equal(before.index,1);
  assert.notEqual(before.state,initial.state);
  assert.equal(tapRound(game,two,s),'win');
  assert.equal(game.carryState(s).center,before.state.center);
});
