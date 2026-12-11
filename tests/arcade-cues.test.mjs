import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';
import { arcadeNames } from '../pages/index/arcade-sounds.js';
import { createArcadeCues } from '../pages/index/arcade-cues.js';

test('compound legs use their own source and reset earned notes without rewinding the host throttle',()=>{
  const base={id:'w2-rice',completedSteps:s=>s.cuts.length};
  const game={
    id:base.id,campaignTier:2,
    completedSteps:()=>{throw Error('use the active source')},
    tierFrame:(_p,root)=>root.frame,
  };
  const cues=createArcadeCues(game);
  const state={duration:10000,frame:{index:0,progress:.9,game:base,state:{cuts:[1]}}};
  assert.equal(cues.tap(.40,state,null),'step1');
  assert.equal(cues.tap(.40,state,null),null);
  state.frame={index:1,progress:.1,game:base,state:{cuts:[1]}};
  assert.equal(cues.tap(.50,state,null),'step1');
  state.frame=null;
  assert.equal(cues.update(.55,state,null),null);
  assert.equal(cues.tap(.55,state,null),null);

  const cart={id:'w2-cart'}, f=createArcadeCues({...game,id:cart.id});
  state.frame={index:0,progress:.9,game:cart,state:{tick:900}};
  assert.equal(f.tap(.4,state,null),'land');
  state.frame={index:1,progress:.02,game:cart,state:{tick:24}};
  assert.equal(f.tap(.405,state,null),null,'50 ms elapsed, independent of the new leg clock');
  assert.equal(f.tap(.43,state,null),'land');
});

test('timed campaign finales retain movement sounds and an opaque variant safely falls back to tap',()=>{
  const flight=createArcadeCues({id:'endless-flight',campaignTier:1,campaignMotor:true});
  const flying={tick:3,starUntil:0,carriers:0,dodges:0,dodgeAt:-120,invulnerable:0,duration:18000};
  assert.equal(flight.tap(.05,flying,null),'dash');
  assert.equal(flight.tap(.052,flying,null),null);
  flying.carriers++;
  assert.equal(flight.update(.055,flying,null),'chime');
  assert.equal(flight.update(.055,flying,null),null);
  const descent=createArcadeCues({id:'endless-descent',campaignTier:0,campaignMotor:true});
  const falling={tick:1,floor:1,gems:0,duration:28000};
  assert.equal(descent.update(.1,falling,null),'land');
  assert.equal(descent.update(.12,falling,null),null);
  assert.equal(descent.tap(.13,falling,null),'tap');
  const fallback=createArcadeCues({id:'w2-grill',campaignTier:0});
  const opaque={duration:4000};
  assert.equal(fallback.update(.1,opaque,null),null);
  assert.equal(fallback.tap(.1,opaque,null),'tap');
  assert.equal(fallback.tap(.11,opaque,null),null);
});

function round(id, seed = 42) {
  const { game, duration, tier, openingLesson } = campaignStages.find(stage => stage.game.id === id);
  const state = createRoundState(game, roundRandom(id,seed),
    { duration, tier, openingLesson, difficulty:tier/2, roundSeed:seed });
  const cues = createArcadeCues(game);
  return {
    game, state, cues,
    update(p) {
      updateRound(game,p,state);
      return cues.update(p,state);
    },
    tap(p) {
      return cues.tap(p,state,tapRound(game,p,state));
    },
  };
}

function replay(id,seed,hz) {
  const { game,state,cues } = round(id,seed);
  const taps = game.demo(state);
  const heard = [];
  let verdict;
  for (let p=0; !verdict; p=Math.min(1,p+1000/hz/state.duration,taps[0] ?? 1)) {
    verdict = updateRound(game,p,state).verdict;
    const sound = cues.update(p,state);
    if (sound) heard.push(sound);
    assert.equal(cues.update(p,state), null, id+' repeated a frozen frame');
    if (!verdict && p===taps[0]) {
      taps.shift();
      verdict = tapRound(game,p,state);
      const snapshot = structuredClone(state);
      const action = cues.tap(p,state,verdict);
      assert.deepEqual(state,snapshot,id+' changed gameplay on sound');
      if (action) heard.push(action);
    }
    assert.ok(p<1 || verdict);
  }
  assert.equal(verdict,'win',id);
  return heard;
}

test('ordinary demonstrations produce bounded, available cues and survive slower frames', () => {
  for (const { game } of campaignStages.filter(stage => !stage.game.endless)) {
    for (const seed of [0,1,42,20261210]) {
      const heard = replay(game.id,seed,60);
      assert.ok(heard.length>0 && heard.length<=8,game.id+' '+heard);
      assert.ok(heard.every(sound => arcadeNames.includes(sound)),game.id+' '+heard);
      assert.deepEqual(replay(game.id,seed,20),heard,game.id);
    }
  }
});

test('bells follow the visible rehearsal in both directions, including repeats, then echo accepted taps', () => {
  const signatures = new Set();
  for (let seed=0; seed<48; seed++) {
    const { game,state,cues,update,tap } = round('iq-03',seed);
    const notes = (state.reverse ? [...state.original].reverse() : state.original)
      .map(mark => mark ? 'high' : 'low');
    signatures.add(notes.join('-'));
    assert.equal(update(0),notes[0]);
    assert.equal(update(state.reveal/2),notes[1]);
    assert.equal(update(state.reveal),null);
    assert.equal(tap(state.reveal+0.01),null,'a premature press must not disclose the answer');
    const [first,second] = game.demo(state);
    assert.equal(tap(first),notes[0]);
    assert.equal(tap(first+0.01),null,'the same accepted beat cannot echo twice');
    assert.equal(tap(second),notes[1]);
    assert.equal(cues.update(second,state),null);
  }
  assert.equal(signatures.size,4);
});

test('no stale rehearsal after a frame skip, no correct note on a wrong guess', () => {
  const { state,update,tap } = round('iq-03');
  assert.equal(update(state.open),null);
  const wrong = state.open+(1-state.open)*(1-state.expected[0]+0.5)/4;
  assert.equal(tap(wrong),null);
});

test('the pair comparison sounds identical on match and mismatch, and early taps remain silent', () => {
  const answers = new Set();
  for (let seed=0; seed<32; seed++) {
    const { state,update } = round('strange-01',seed);
    answers.add(state.truth);
    assert.equal(update(0),null);
    assert.equal(update(state.reveal),'click');
  }
  assert.equal(answers.size,2);
  const moon = round('moon');
  assert.equal(moon.tap(0.01),null);
  const cap = round('w2-cap');
  const [at] = cap.game.demo(cap.state);
  assert.equal(cap.tap(at),'pop','first input can precede the first frame');
  assert.equal(cap.tap(at+0.025),null,'a flying cap cannot be launched twice');
  const cloth = round('w2-cloth');
  assert.equal(cloth.tap(0.10),'dash');
  assert.equal(cloth.tap(0.14),null,'ignore a pull while the hand is still recovering');
});

test('descent taps are rate limited in simulation time and a ten-floor milestone rings once', () => {
  const { state,cues,tap } = round('endless-descent');
  assert.equal(cues.update(0,state),null);
  assert.equal(tap(0.1),'tap');
  assert.equal(tap(0.13),null);
  state.floor = 9;
  assert.equal(cues.update(9,state),'land');
  state.floor++;
  assert.equal(cues.update(10,state),'chime');
  assert.equal(cues.update(10,state),null);
});

test('a real dodge can follow a lane change immediately, star music has priority, and nothing queues behind it', () => {
  const { state,cues,tap } = round('endless-flight');
  assert.equal(cues.update(0,state),null);
  assert.equal(tap(0.1),'dash');
  Object.assign(state,{ dodgeAt:17,dodges:1 });
  assert.equal(cues.update(0.14,state),'pop');
  Object.assign(state,{ dodgeAt:200,dodges:0 });
  assert.equal(cues.update(1.67,state),'chime');
  Object.assign(state,{ starUntil:720,tick:300,carriers:1 });
  assert.equal(cues.update(2.5,state),null);
  assert.equal(cues.tap(2.6,state,null),null);
  state.tick=721;
  assert.equal(cues.update(6.01,state),null);
  state.invulnerable=48;
  assert.equal(cues.update(6.4,state),'land');
  state.invulnerable=47;
  assert.equal(cues.update(6.41,state),null);
  state.carriers++;
  assert.equal(cues.update(7,state),'chime');
});

test('readiness sounds coincide with the real boot, dough and grill thresholds', () => {
  const boot = round('retro-02');
  assert.equal(boot.tap(0.1),'click');
  const awake = 0.1 + boot.state.confirmDelay/boot.state.duration;
  assert.equal(boot.update(awake-0.001),null);
  assert.equal(boot.update(awake+0.001),'chime');
  assert.equal(boot.update(awake+0.01),null);
  for (const [id,sound,ready] of [
    ['w2-dough','chime',s=>s.arrived!=null],
    ['w2-grill','chime',s=>s.heat[0]>=0.86],
  ]) {
    const r = round(id);
    for (let frame=0; frame<=120; frame++) {
      const heard = r.update(frame/120);
      if (ready(r.state)) {
        assert.equal(heard,sound,id);
        break;
      }
      assert.equal(heard,null,id);
    }
    assert.ok(ready(r.state));
  }
});

test('a moving lid settles once, even when a frame skips the whole exchange', () => {
  const moving = round('iq-01',7);
  assert.equal(moving.update(moving.state.reveal),'land');
  assert.equal(moving.update(moving.state.swapEnd),'click');
  assert.equal(moving.update(moving.state.open),'pop');
  const skipped = round('iq-01',7);
  assert.equal(skipped.update(skipped.state.open),'pop');
  assert.equal(skipped.update(skipped.state.open+0.03),null);
  const still = round('iq-01',2);
  assert.equal(still.update(still.state.reveal),'land');
  assert.equal(still.update(still.state.open),'pop');
});

test('each lid exchange clicks once and a skipped pair never queues stale clicks',()=>{
  const r=round('iq-01',13);
  assert.equal(r.update(r.state.reveal),'land');
  for(const end of [r.state.swapEnd,r.state.swapEnd2]){
    assert.equal(r.update(end),'click');
    assert.equal(r.update(end+.01),null);
  }
  assert.equal(r.update(r.state.open),'pop');
  const skipped=round('iq-01',13);
  assert.equal(skipped.update(skipped.state.open),'pop');
  assert.equal(skipped.update(skipped.state.open+.01),null);
});

test('the bag chimes once per flash, and extra taps during the cloth exit stay silent',()=>{
  for (const seed of [0,1,10,11]) {
    assert.deepEqual(replay('w2-bag',seed,25),['pop','chime','pop','chime','pop']);
  }
  const cloth=round('w2-cloth');
  const [a,b]=cloth.game.demo(cloth.state);
  assert.equal(cloth.tap(a),'dash');
  assert.equal(cloth.tap(b),'dash');
  assert.equal(cloth.tap(b+.04),null);
});

test('a missed handheld wake-up can be heard again, once per opening',()=>{
  const boot=round('retro-02',1);
  assert.equal(boot.tap(.08),'click');
  const at=ms=>.08+(boot.state.confirmDelay+ms)/boot.state.duration;
  assert.equal(boot.update(at(1)),'chime');
  assert.equal(boot.update(at(1251)),null);
  assert.equal(boot.update(at(2201)),'chime');
  assert.equal(boot.update(at(2241)),null);
});

test('crystal landings play one ascending note per catch even just after turning',()=>{
  const {state:s,cues}=round('endless-descent');
  for(let n=1;n<=7;n++) {
    s.tick=n*120;
    assert.equal(cues.tap(n,s),'tap');
    Object.assign(s,{tick:s.tick+2,gemAt:s.tick+1,gems:n,floor:n+2});
    assert.equal(cues.update(n+.02,s),'step'+(1+(n-1)%3));
    assert.equal(cues.update(n+.03,s),null);
  }
  s.floor++;
  s.tick+=120;
  assert.equal(cues.update(8,s),'chime','ten-floor celebration still rings without a gem');
  assert.equal(cues.update(8,s),null);
});

test('grill bell follows the white face through a mistaken double turn and recovery',()=>{
  const fires=new Set();
  for(let seed=0;seed<32;seed++) {
    const r=round('w2-grill',seed), s=r.state, [at]=r.game.demo(s);
    fires.add(s.fire);
    assert.equal(r.update(at),'chime');
    r.tap(at);
    assert.equal(r.update(at),null);
    // Even inside the normal click debounce, the new action matters.
    const back=at+95/s.duration;
    assert.equal(r.tap(back),'chime');
    assert.equal(r.game.hint(back,s),'快翻回去');
    assert.equal(r.update(back),null);
    assert.equal(r.update(back+.02),null);
    assert.notEqual(r.tap(back+.03),'chime');
    assert.equal(r.update(1),null);
    assert.equal(s.verdict,'win');
    assert.equal(r.game.perfect(1,s),false);
  }
  assert.equal(fires.size,3);
});

test('the rolling pin rings on both rescue arrows and stays quiet on a locked return',()=>{
  for(let seed=0;seed<48;seed++) {
    const r=round('w2-dough',seed),s=r.state;
    assert.equal(r.tap(.01),'chime');
    assert.equal(r.update(.01),null);
    assert.equal(r.tap(.09),'click');
    const edge=.09+s.travel+.01;
    assert.equal(r.update(edge),'chime');
    assert.equal(r.update(edge),null);
    r.tap(edge+.02);
    const turns=s.taps;
    assert.equal(r.tap(edge+.045),null);
    assert.equal(s.taps,turns);
    r.update(1);
    assert.equal(s.verdict,'win');
  }
});

test('the cat catching a late press gives one low note and the next real action keeps its sound',()=>{
  for(const [id,late,save,sound] of [
    ['w2-shim',.5604078078647903,.6763387906104766,'land'],
    ['w2-carton',.6568489702915215,.8326944851457607,'click'],
  ]) {
    const r=round(id,0);
    assert.equal(r.tap(late),'low');
    assert.equal(r.update(late),null);
    assert.equal(r.tap(save),sound);
    r.update(1);
    assert.equal(r.state.verdict,'win');
    assert.equal(r.game.perfect(1,r.state),false);
  }
});
