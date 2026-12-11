import assert from 'node:assert/strict';
import test from 'node:test';
import { chapters, weekOneStages } from '../pages/index/catalog.js';
import { campaignStages } from '../pages/index/campaign-route.js';
import { getSprintBlock } from '../pages/index/sprint-course.js';
import { roundRandom } from '../pages/index/round-order.js';
import { confirmDelay } from '../pages/index/chapter-machines.js';
import { createRoundState, drawRound, tapRound, updateRound } from '../pages/index/round-runtime.js';

function canvas() {
  let strokes = 0, depth = 0;
  const mark = (...args) => {
    assert.ok(args.every(Number.isFinite), 'drawing coordinates must be finite');
    strokes++;
  };
  return {
    beginPath() {}, closePath() {}, fill() {}, stroke() {},
    save() { depth++; }, restore() { assert.ok(depth>0); depth--; },
    translate:mark, scale:mark, moveTo:mark, lineTo:mark, strokeRect:mark, fillRect:mark, arc:mark,
    get strokes() { assert.equal(depth,0); return strokes; },
  };
}

test('sprint schedules the exact campaign games with their illustrations and play rules', () => {
  const campaign = new Set(campaignStages);
  const seen = new Set();
  for (let blockIndex = 0; blockIndex < 12; blockIndex++) {
    const block = getSprintBlock(blockIndex, 20261210);
    block.stages.forEach((stage, index) => {
      assert.ok(campaign.has(stage), stage.game.id);
      assert.equal(block.rounds[index], stage.game);
      seen.add(stage);
    });
  }
  assert.equal(seen.size, campaign.size);
});

for (const { game, tier, duration, openingLesson } of weekOneStages.filter(stage => !stage.game.endless)) {
  const make = roundSeed => createRoundState(game, roundRandom(game.id, roundSeed),
    { tier, duration, openingLesson, difficulty:tier / 2, roundSeed });

  test(game.id + ' · illustrated actions solve the real campaign, including rounds that require waiting', () => {
    const counts = new Set();
    for (let seed = 0; seed < 128; seed++) {
      const state = make(seed);
      const taps = game.demo(state);
      if (!taps.length) assert.ok(game.guide.wait);
      else if (['reality-01','reality-03','scifi-01','iq-02'].includes(game.id)) {
        // The preview repeats the last instruction for additional rotations, cups or lamps.
        for (let i=0;i<taps.length;i++) assert.ok(game.guide.steps[Math.min(i,game.guide.steps.length-1)]);
      } else assert.equal(taps.length, game.guide.steps.length);
      counts.add(taps.length);
      assert.deepEqual(state, make(seed), 'planning must leave the live state untouched');
      let verdict = null, previous = -1;
      for (const p of taps) {
        assert.ok(p >= 0 && p < 1 && (p - previous) * duration >= 400, 'separate single taps');
        assert.equal(verdict, null);
        assert.equal(updateRound(game, p, state).verdict, null);
        verdict = tapRound(game, p, state);
        previous = p;
      }
      assert.equal(verdict || updateRound(game, 1, state).verdict, 'win', 'seed ' + seed);
    }
    if (['strange-01','strange-12','iq-04'].includes(game.id)) assert.deepEqual(counts, new Set([0,1]));
    if (game.id==='reality-01') assert.deepEqual(counts,new Set([1,2,3]));
    if (game.id==='scifi-01') assert.deepEqual(counts,new Set([0,1,2]));
    if (game.id==='reality-03') assert.deepEqual(counts,new Set([0,1,2]));
    if (game.id==='iq-02') assert.deepEqual(counts,new Set([1,2]));
  });

  test(game.id + ' · help can redraw every illustrated phase without moving play', () => {
    for (let seed = 0; seed < 8; seed++) {
      const state = make(seed), taps = game.demo(state), ctx = canvas();
      const frames = [...new Set([0,0.12,0.29,0.41,0.6,0.8,0.98,...taps])].sort((a,b) => a-b);
      for (const p of frames) {
        const { hint, verdict } = updateRound(game,p,state);
        assert.ok(hint || game.prompt);
        const before = structuredClone(state), count = ctx.strokes;
        game.draw(ctx,p,state);
        assert.ok(ctx.strokes > count, 'visible illustration');
        drawRound(ctx,game,p,state);
        assert.deepEqual(state,before);
        if (verdict || (taps.includes(p) && tapRound(game,p,state))) break;
      }
      for (const hit of [false,true]) game.outcome?.(ctx,0.5,state,hit);
    }
  });
}

function round(id,seed=1) {
  const { game,tier,duration,openingLesson }=weekOneStages.find(stage=>stage.game.id===id);
  const state=createRoundState(game,roundRandom(id,seed),{
    tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed,
  });
  return { game,state };
}

test('the final memory round can play all four melodies, including repeats',()=>{
  const tunes=new Set(), directions=new Set();
  for (let seed=0;seed<64;seed++) {
    const {state}=round('iq-03',seed);
    directions.add(state.reverse);
    assert.deepEqual(state.reverse?[...state.original].reverse():state.original,state.expected);
    tunes.add(state.original.join(''));
  }
  assert.deepEqual(directions,new Set([true,false]));
  assert.deepEqual(tunes,new Set(['00','01','10','11']));
});

test('campaign tray dwell and actual taps agree on both sides of a switch',()=>{
  for (let seed=0;seed<32;seed++) for(const delta of [-2,2]) {
    const {game,state}=round('retro-03',seed);
    tapRound(game,0.1,state);
    for(let i=1;i<=state.slots;i++) {
      const elapsed=confirmDelay+i*state.dwell+delta;
      const selected=(delta<0?i-1:i)%state.slots;
      assert.equal(tapRound(game,0.1+elapsed/state.duration,structuredClone(state)),state.target===selected?'win':null);
    }
  }
});

test('all illustrated retries teach a next action, with different advice before and after the bubble',()=>{
  for (const {game} of weekOneStages.slice(0,19)) {
    const {state}=round(game.id);
    assert.ok(game.retryHint(state,1).length>0,game.id);
  }
  const {game,state}=round('count');
  assert.notEqual(game.retryHint(state,0),game.retryHint(state,1));
});

test('a precise hit is optional and still falls inside the ordinary win window',()=>{
  for (const [id,times] of [
    ['moon',s=>[s.center,s.center+0.09]],
    ['count',s=>[s.pulses[1]+0.04,s.pulses[1]+0.13]],
    ['strange-03',s=>[s.windowCenters[0]-0.10,s.windowCenters[0]]],
  ]) {
    for (const index of [0,1]) {
      const {game,state}=round(id);
      const p=times(state)[index];
      assert.ok(game.precisionTip);
      assert.equal(tapRound(game,p,state),'win');
      assert.equal(game.perfect(p,state),index===0);
    }
  }
  for (const offset of [0,0.08]) {
    const {game,state}=round('scifi-04');
    tapRound(game,0.1,state);
    const p=0.1+(state.target+offset)/state.rate;
    tapRound(game,p,state);
    assert.equal(game.solved(p,state),true);
    assert.equal(game.perfect(p,state),offset===0);
  }
});

test('frame updates never close a playable window early, including deliberate no-tap wins',()=>{
  for (const {game} of weekOneStages.slice(0,19)) {
    for (let seed=0;seed<32;seed++) {
      const {state}=round(game.id,seed);
      const taps=game.demo(state);
      let verdict=null;
      for (let frame=0;frame<=180&&!verdict;frame++) {
        const p=frame/180;
        while (taps.length && taps[0]<=p && !verdict) {
          const at=taps.shift();
          assert.equal(updateRound(game,at,state).verdict,null,game.id);
          verdict=tapRound(game,at,state);
        }
        if (!verdict) verdict=updateRound(game,p,state).verdict;
      }
      assert.equal(verdict,'win',game.id+' seed '+seed);
      assert.equal(taps.length,0,game.id);
    }
  }
});

test('only fully missed windows close early, and a correct first sky change keeps the second playable',()=>{
  const {game,state}=round('moon');
  const edge=state.center+state.halfWidth;
  assert.equal(updateRound(game,edge,state).verdict,null);
  assert.equal(updateRound(game,edge+0.001,state).verdict,'lose');
  const lamp=round('lamp-blanket');
  const [first,second]=lamp.state.phaseStarts;
  assert.equal(updateRound(lamp.game,second,structuredClone(lamp.state)).verdict,'lose');
  assert.equal(tapRound(lamp.game,first,lamp.state),null);
  assert.equal(updateRound(lamp.game,second,lamp.state).verdict,null);
  assert.equal(tapRound(lamp.game,second,lamp.state),'win');
});

test('a swapped badge looks familiar but must be refused, without changing ranked decisions', () => {
  const original = chapters.flatMap(chapter => chapter.games).find(game => game.id === 'iq-04');
  const variants = new Set();
  for (let seed=0;seed<192;seed++) {
    const {game,state:s} = round('iq-04',seed);
    const ranked = original.create(roundRandom(game.id,seed), { tier:0 });
    assert.deepEqual(s.shown,ranked.shown);
    assert.equal(s.truth,ranked.truth);
    assert.equal(ranked.checkAt,0.49);
    assert.equal(Math.round(s.checkAt*s.duration),2688);
    assert.equal(Math.round(s.reveal*s.duration),2112);
    const same = s.shown.every((v,i)=>v===s.alternate[i]);
    const swapped = !same && s.shown.every((v,i)=>v===s.alternate[1-i]);
    variants.add(same?'same':swapped?'swap':'replace');
    assert.equal(s.truth,same);
    const early=structuredClone(s);
    assert.equal(tapRound(game,s.checkAt-0.002,early),null);
    assert.equal(tapRound(game,s.checkAt-0.001,early),'lose');
    assert.equal(tapRound(game,s.checkAt+0.1,structuredClone(s)),same?'win':'lose');
    assert.equal(updateRound(game,1,s).verdict,same?'lose':'win');
    if (swapped) {
      assert.match(game.retryHint(s,0.8),/左右换了/);
      assert.equal(ranked.shown.filter((v,i)=>v!==ranked.alternate[i]).length,1);
    }
  }
  assert.deepEqual(variants,new Set(['same','swap','replace']));
});
