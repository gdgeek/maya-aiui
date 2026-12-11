import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages, campaignStageCount, campaignProgressLimit, chapters, stageCount } from '../pages/index/catalog.js';
import { getChapterOrder, roundRandom } from '../pages/index/round-order.js';
import { freshScore, scoreLoss, scoreWin } from '../pages/index/score-run.js';
import { decodeCampaignProgress, encodeCampaignProgress, newCampaignProgress,
  restoreCampaignProgress } from '../pages/index/campaign-state.js';

function wireProgress() {
  const progress = newCampaignProgress(20261209);
  const scoring = scoreWin(progress.scoring, { perfect: true }).state;
  return encodeCampaignProgress({ ...progress, offset: 1, score: scoring.points, scoring });
}

test('the campaign has two sets of nineteen regular stages and two endless games', () => {
  assert.equal(campaignStages.length, 40);
  assert.equal(campaignStageCount, campaignStages.length);
  assert.equal(campaignProgressLimit, campaignStageCount - 1);
  assert.equal(campaignProgressLimit, 39);
  assert.equal(new Set(campaignStages.map(stage => stage.game.id)).size, 40);
  for (const { game, chapter, tier, duration } of campaignStages.slice(0, 19)) {
    const original = chapter.games.find(candidate => candidate.id === game.id);
    assert.ok(original, game.id);
    for (const key of ['tap', 'step', 'timeout']) {
      assert.equal(game[key], original[key], `${game.id} shares its ${key} rule with the chapter`);
    }
    assert.notEqual(game.draw, original.draw, 'campaign art stays separate from other difficulty tiers');
    assert.ok([0, 1, 2].includes(tier) && duration > 0, game.id);
  }
  const finale = campaignStages[campaignProgressLimit];
  assert.deepEqual(campaignStages.filter(stage => stage.game.endless).map(stage => stage.game.id), ['endless-descent', 'endless-flight']);
  assert.equal(campaignStages[19].game.id, 'endless-descent');
  assert.equal(finale.game.id, 'endless-flight');
  assert.equal(finale.game.endless, true);
  assert.equal(finale.duration, 1000, 'the endless game receives elapsed seconds');
  assert.ok(!chapters.some(chapter => chapter.games.includes(finale.game)), 'the finale does not enter the sprint question pool');
  assert.equal(stageCount, 213);
});

test('each campaign stage varies its starting state and reproduces it from the same integer', () => {
  for (const { game, tier, duration, openingLesson } of campaignStages) {
    const layout = roundSeed => game.create(roundRandom(game.id, roundSeed), {
      tier, difficulty: tier / 2, duration, openingLesson, roundSeed,
    });
    const layouts = Array.from({ length: 32 }, (_, roundSeed) => JSON.stringify(layout(roundSeed)));
    assert.deepEqual(layout(17), layout(17), game.id);
    assert.ok(new Set(layouts).size > 1, game.id);
  }
});

test('the campaign preserves nineteen-stage saves while the unlocked twentieth stage never advances them', () => {
  const seeds = [...Array.from({ length: 64 }, (_, index) => index), 20261209, 0xffffffff];
  const wireChapters = new Set();
  for (const seed of seeds) {
    let progress = newCampaignProgress(seed);
    for (let offset = 0; offset <= 19; offset++) {
      const wire = encodeCampaignProgress(progress);
      const order = getChapterOrder(chapters, wire);
      assert.equal(wire.loop, 1);
      assert.ok(wire.offset <= order[wire.chapter].games.length);
      assert.deepEqual(restoreCampaignProgress(wire), wire);
      assert.deepEqual(decodeCampaignProgress(wire), progress);
      wireChapters.add(wire.chapter);
      const scoring = scoreWin(scoreLoss(progress.scoring)).state;
      progress = { ...progress, score: scoring.points, offset: offset + 1, scoring };
    }
    assert.equal(encodeCampaignProgress(progress), null, 'the legacy protocol cannot create an offset-20 save');
  }
  assert.deepEqual(wireChapters, new Set([0, 1]));
});

test('the fixed campaign refuses to encode progress without matching cleared stages', () => {
  const start = newCampaignProgress(1);
  assert.equal(encodeCampaignProgress({ ...start, offset: 1 }), null);
  assert.equal(encodeCampaignProgress({ ...start, scoring: scoreWin(start.scoring, { boss: true }).state }), null);
  const wire = wireProgress();
  assert.equal(decodeCampaignProgress({ ...wire, loop: 2 }), null);
  assert.equal(decodeCampaignProgress({ ...wire, chapter: 8 }), null);
});

test('a complete legacy wire snapshot still validates at its chapter boss offset', () => {
  const original = wireProgress();
  const raw = { ...original, ignored: 'untrusted', scoring: { ...original.scoring, ignored: true } };
  const restored = restoreCampaignProgress(raw);
  assert.deepEqual(restored, original);
  assert.notEqual(restored.scoring, raw.scoring);
  const boss = { ...original, offset: getChapterOrder(chapters, original)[original.chapter].games.length };
  assert.deepEqual(restoreCampaignProgress(boss), boss);
});

test('legacy wire validation rejects malformed versions, positions and inconsistent counters', () => {
  const state = wireProgress();
  const bad = [null, [], {}, { ...state, version: '1' }, { ...state, scoreRule: 'weighted' },
    { ...state, seed: -1 }, { ...state, seed: 0x100000000 }, { ...state, loop: 0 },
    { ...state, chapter: chapters.length }, { ...state, offset: 25 }, { ...state, lives: 0 },
    { ...state, lives: 5 }, { ...state, score: 0 }, { ...state, scoring: null }];
  for (const field of Object.keys(freshScore())) {
    for (const value of [undefined, '0', -1, NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      bad.push({ ...state, scoring: { ...state.scoring, [field]: value } });
    }
  }
  for (const counters of [{ points: 2 }, { combo: 0 }, { maxCombo: 0 }, { perfects: 2 },
    { cleared: 2 }, { attempted: 0 }, { bossCleared: 1 }]) {
    bad.push({ ...state, scoring: { ...state.scoring, ...counters } });
  }
  for (const raw of bad) assert.equal(restoreCampaignProgress(raw), null, JSON.stringify(raw));
});
