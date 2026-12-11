import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignDuration, campaignStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, openingGuide, guideVisible, tapRound, updateRound } from '../pages/index/round-runtime.js';

// Replay the real demonstration between frames. Jumping directly from the
// last tap to timeout would miss early failures and premature confirmations.
function replay(stage, seed, misses) {
  const { game, tier, duration, openingLesson } = stage;
  const state = createRoundState(game, roundRandom(game.id, seed),
    { tier, duration, openingLesson, difficulty: tier / 2, roundSeed: seed });
  const taps = [...game.demo(state)];
  const frame = (misses ? 71 : 33) / campaignDuration(stage, misses);
  let verdict, p = 0;
  while (!verdict) {
    p = Math.min(p + frame, taps[0] ?? 1, 1);
    verdict = updateRound(game, p, state).verdict;
    if (!verdict && taps[0] === p) {
      taps.shift();
      verdict = tapRound(game, p, state);
    }
    assert.ok(p < 1 || verdict, game.id + ' must finish');
  }
  assert.equal(verdict, 'win', game.id + ' seed ' + seed + ' at ' + p);
  assert.deepEqual(taps, [], game.id + ' ended before its final action');
  return p;
}

test('all ordinary demonstrations survive normal and assisted clocks at different frame rates', () => {
  for (const stage of campaignStages.filter(stage => !stage.game.endless)) {
    const { game } = stage;
    let early = false;
    for (let seed = 0; seed < 32; seed++) {
      for (const misses of [0, 3]) {
        const p = replay(stage, seed, misses);
        if (p < 1) early = true;
      }
    }
    if (game.solved) assert.ok(early, game.id + ' can settle before timeout');
  }
});

test('ranked illustrations never opt into campaign layouts, early wins or precision rules', () => {
  for (const stage of campaignStages.slice(0, 19)) {
    const original = stage.chapter.games.find(game => game.id === stage.game.id);
    const ranked = sprintGamePresentation(original, stage);
    assert.equal(ranked.create, original.create);
    assert.equal(ranked.perfect, original.perfect);
    assert.equal(ranked.failed, original.failed);
    assert.equal(ranked.solved, undefined);
    assert.equal(ranked.prepare, undefined);
  }
});

test('retry markers match the current seed, including wait-only puzzles, without touching live state', () => {
  let waits = 0;
  for (const { game, tier, duration, openingLesson } of campaignStages) {
    for (let seed = 0; seed < 16; seed++) {
      const state = createRoundState(game, roundRandom(game.id, seed),
        { tier, duration, openingLesson, difficulty: tier / 2, roundSeed: seed });
      const before = structuredClone(state);
      assert.equal(openingGuide(game, state, 1), null);
      const guide = openingGuide(game, state, 2);
      assert.deepEqual(state, before, game.id);
      if (game.endless) {
        assert.equal(guide, null);
        continue;
      }
      const [first] = game.demo(state);
      assert.equal(guide.at, first ?? null);
      assert.ok(guideVisible(guide, first ?? 1, null));
      assert.ok(!guideVisible(guide, 0, 0), 'an actual tap supersedes the guide');
      if (first == null) {
        waits++;
        assert.match(guide.text, /不用点/);
      } else assert.ok(!guideVisible(guide, first + 0.1, null));
    }
  }
  assert.ok(waits > 0);
});

test('both badge decisions keep the full reveal and the same shorter deadline for either answer', () => {
  for (const [n, flip, decision, duration] of [[4,832,832,3600],[17,2112,2688,5452]]) {
    const stage=campaignStages[n-1], {game}=stage;
    assert.equal(campaignDuration(stage),duration);
    const answers=new Set();
    for (let seed=0;seed<64;seed++) {
      const s=createRoundState(game,roundRandom(game.id,seed),{tier:stage.tier,duration,roundSeed:seed});
      answers.add(s.truth);
      assert.equal(Math.round(s.reveal*duration),flip);
      assert.equal(Math.round((s.checkAt??s.reveal)*duration),decision);
      const early=structuredClone(s);
      assert.equal(tapRound(game,(decision-1)/duration,early),null);
      assert.equal(tapRound(game,decision/duration,early),s.truth?'win':'lose');
      assert.equal(tapRound(game,decision/duration,structuredClone(s)),s.truth?'win':'lose');
      assert.equal(updateRound(game,0.999,s).verdict,null);
      assert.equal(updateRound(game,1,s).verdict,s.truth?'lose':'win');
    }
    assert.equal(answers.size,2);
  }
});

test('the shorter badge turn preserves both reading beats and the decision allowance on retries',()=>{
  const stage=campaignStages[16],{game,duration,tier}=stage;
  const variants=new Set();
  for(let seed=0;seed<128;seed++){
    const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
    variants.add(game.replayVariant(s));
    for(const misses of [0,1,2,3]){
      const clock=campaignDuration(stage,misses),scale=1+misses*.15;
      assert.ok(Math.abs(s.reveal*clock/2-1056*scale)<1);
      assert.ok(Math.abs((s.checkAt-s.reveal)*clock-576*scale)<1);
      assert.ok(Math.abs((1-s.checkAt)*clock-2764*scale)<1);
      const before=s.checkAt-1/clock,after=s.checkAt+1/clock;
      const early=structuredClone(s);
      assert.equal(tapRound(game,before,early),null);
      assert.equal(tapRound(game,after,early),s.truth?'win':'lose');
      assert.equal(tapRound(game,after,structuredClone(s)),s.truth?'win':'lose');
    }
  }
  assert.equal(variants.size,4);
});
