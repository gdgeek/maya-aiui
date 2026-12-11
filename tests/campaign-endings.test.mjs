import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

function commands(game, draw) {
  const marks = [];
  const ctx = new Proxy({}, {
    get: (_, method) => (...args) => {
      assert.ok(args.every(Number.isFinite), game.id + ' · ' + method);
      marks.push([method, ...args]);
    },
  });
  draw(ctx);
  assert.ok(marks.length > 0, game.id);
  return marks;
}

function picture(game, state, hit, at, animation) {
  return JSON.stringify(commands(game,ctx=>game.outcome(ctx,animation,state,hit,at)));
}

test('all nineteen illustrated wins move, settle, and leave the round untouched', () => {
  for (const stage of weekOneStages.slice(0, 19)) {
    const { game, tier, duration, openingLesson } = stage;
    for (const seed of [1, 42, 95]) {
      const state = createRoundState(game, roundRandom(game.id, seed),
        { tier, duration, openingLesson, difficulty: tier / 2 });
      let at = 0, verdict;
      for (at of game.demo(state)) {
        updateRound(game, at, state);
        verdict = tapRound(game, at, state);
      }
      if (!verdict) {
        at = 1;
        verdict = updateRound(game, at, state).verdict;
      }
      assert.equal(verdict, 'win', game.id);
      const before = structuredClone(state);
      const frames = [0, 0.28, 0.57, 1].map(p => picture(game, state, true, at, p));
      assert.ok(new Set(frames).size > 1, game.id);
      assert.equal(picture(game, state, true, at, 1), frames.at(-1));
      assert.deepEqual(state, before);
    }
  }
});

test('ranked artwork can show endings without campaign-only layout fields', () => {
  for (const stage of weekOneStages.slice(0, 19)) {
    const source = stage.chapter.games.find(g => g.id === stage.game.id);
    const game = sprintGamePresentation(source, stage);
    const { tier, duration, openingLesson } = stage;
    const state = createRoundState(game, roundRandom(game.id, 42),
      { tier, duration, openingLesson, difficulty: tier / 2 });
    updateRound(game, 0.2, state);
    const before = structuredClone(state);
    for (const hit of [false, true]) picture(game, state, hit, 0.2, 0.5);
    assert.deepEqual(state, before);
  }
});

test('a failed disc selection freezes the actual miss before pointing to a playable frame in the same tray', () => {
  const stage = weekOneStages.find(({ game }) => game.id === 'retro-03');
  const state = createRoundState(stage.game, roundRandom(stage.game.id, 1),
    { tier: stage.tier, duration: stage.duration });
  tapRound(stage.game, 0.1, state);
  const empty=(state.target+1)%state.slots;
  const at=0.1+(220+(empty+0.5)*state.dwell)/state.duration;
  assert.equal(tapRound(stage.game,at-310/state.duration,state),null);
  const before=structuredClone(state);
  assert.equal(tapRound(stage.game,at,state),'lose');
  assert.equal(state.firstTap,null);
  const live=commands(stage.game,c=>stage.game.draw(c,at,before));
  const frames=[0,0.48,1].map(t=>commands(stage.game,c=>stage.game.outcome(c,t,state,false,at)));
  assert.deepEqual(frames[0],live);
  const [start,select]=stage.game.demo(before);
  const ready=.1+select-start;
  const playable=commands(stage.game,c=>stage.game.draw(c,ready,before));
  assert.equal(tapRound(stage.game,ready,before),'win');
  const pixels=marks=>marks.map(row=>row.map(v=>typeof v==='number'?Math.round(v*1e6):v));
  for(const frame of frames.slice(1)) assert.deepEqual(pixels(frame.slice(0,playable.length)),pixels(playable));
  assert.notDeepEqual(frames[0],frames[2]);
  assert.deepEqual(commands(stage.game,c=>stage.game.outcome(c,1,state,false,1)),frames[2]);
});
