import test from 'node:test';
import assert from 'node:assert/strict';
import { chapters, stageCount } from '../pages/index/catalog.js';
import { freshScore, scoreWin, scoreLoss } from '../pages/index/score-run.js';
import { START_LIVES, freshCampaign, getChapter, getBlock, restoreCampaign, restoreCampaignProgress,
  advanceCampaignRound, advanceCheckpoint, retryCheckpoint, roundProfile } from '../pages/index/campaign-state.js';

const seeds = [0, 20261209, 0xffffffff];

function progress() {
  const scoring = scoreWin(freshScore(), { perfect: true }).state;
  return { version: 1, ...freshCampaign(20261209), offset: 1, score: scoring.points,
    scoreRule: 'cleared-boss-v1', scoring };
}

test('local campaign restoration accepts every completed-round position including the pending boss', () => {
  for (const seed of seeds) {
    for (let chapter = 0; chapter < chapters.length; chapter++) {
      const start = { ...freshCampaign(seed), chapter, score: 17, lives: 2 };
      const count = getChapter(chapters, start).games.length;
      for (let offset = 0; offset <= count; offset++) {
        const run = { ...start, offset };
        assert.deepEqual(restoreCampaign(run, chapters), run);
      }
      const reset = restoreCampaign({ ...start, offset: count + 1 }, chapters);
      assert.equal(reset.offset, 0);
      assert.equal(reset.score, 0);
      assert.equal(reset.lives, START_LIVES);
    }
  }
});

test('resumed blocks end at the next original six-round boundary and append a boss only at the chapter end', () => {
  for (const seed of seeds) {
    for (let chapter = 0; chapter < chapters.length; chapter++) {
      const start = { ...freshCampaign(seed), chapter };
      const current = getChapter(chapters, start);
      for (let offset = 0; offset <= current.games.length; offset++) {
        const { chapter: selected, rounds } = getBlock(chapters, { ...start, offset });
        const end = Math.min(current.games.length, (Math.floor(offset / 6) + 1) * 6);
        const expected = current.games.slice(offset, end);
        if (end === current.games.length) expected.push(current.boss);
        assert.equal(selected, current);
        assert.deepEqual(rounds, expected);
        assert.ok(rounds.length >= 1 && rounds.length <= 7);
        if (offset === current.games.length) assert.deepEqual(rounds, [current.boss]);
      }
    }
  }
});

test('round timing follows absolute position within the original group after any resume', () => {
  const base = { ...freshCampaign(1), loop: 2, chapter: 4 };
  const current = getChapter(chapters, base);
  for (let offset = 0; offset <= current.games.length; offset++) {
    const run = { ...base, offset };
    for (const [index, game] of getBlock(chapters, run).rounds.entries()) {
      const boss = game === current.boss;
      const actual = roundProfile(run, current, index, boss);
      const expected = roundProfile({ ...base, offset: 0 }, current, (offset + index) % 6, boss);
      assert.deepEqual(actual, expected);
      assert.ok(Number.isFinite(actual.duration) && actual.duration > 0);
    }
  }
});

test('normal results move to the next round whether successful or failed with lives remaining', () => {
  const run = { ...freshCampaign(1), offset: 1, score: 1 };
  const before = structuredClone(run);
  assert.deepEqual(advanceCampaignRound(run, chapters, 0, 2, 4, false, true),
    { ...run, offset: 2, score: 2, lives: 4 });
  assert.deepEqual(advanceCampaignRound(run, chapters, 2, 2, 3, false, false),
    { ...run, offset: 4, score: 2, lives: 3 });
  assert.deepEqual(run, before, 'a persisted result never mutates the active block start');
});

test('exhausting lives retries only the failed normal round and preserves prior score', () => {
  const run = { ...freshCampaign(1), offset: 7, score: 5, lives: 1 };
  const retry = advanceCampaignRound(run, chapters, 2, 6, 0, false, false);
  assert.deepEqual(retry, { ...run, offset: 9, score: 6, lives: 4 });
  assert.equal(getBlock(chapters, retry).rounds[0], getChapter(chapters, run).games[9]);
  const next = advanceCampaignRound(retry, chapters, 0, 7, 4, false, true);
  assert.equal(next.offset, 10);
  assert.equal(next.score, 7);
});

test('boss failure retries that boss with full lives and no earlier microgames', () => {
  const start = freshCampaign(1);
  const current = getChapter(chapters, start);
  const run = { ...start, offset: current.games.length - 2, score: 9, lives: 2 };
  const retry = advanceCampaignRound(run, chapters, 2, 10, 1, true, false);
  assert.equal(retry.offset, current.games.length);
  assert.equal(retry.score, 10);
  assert.equal(retry.lives, START_LIVES);
  assert.deepEqual(getBlock(chapters, retry).rounds, [current.boss]);
  const again = advanceCampaignRound(retry, chapters, 0, 10, 3, true, false);
  assert.deepEqual(again, retry);
});

test('boss success advances chapters, restores one life and resets score only at a new tour', () => {
  const run = { ...freshCampaign(1), score: 10, lives: 2 };
  const current = getChapter(chapters, run);
  const bossStart = { ...run, offset: current.games.length };
  assert.deepEqual(advanceCampaignRound(bossStart, chapters, 0, 13, 2, true, true),
    { ...run, chapter: 1, offset: 0, score: 13, lives: 3 });
  const full = advanceCampaignRound({ ...bossStart, lives: 4 }, chapters, 0, 13, 4, true, true);
  assert.equal(full.lives, 4);
  const last = { ...run, chapter: chapters.length - 1 };
  last.offset = getChapter(chapters, last).games.length;
  assert.deepEqual(advanceCampaignRound(last, chapters, 0, 200, 1, true, true),
    { ...last, loop: 2, chapter: 0, offset: 0, lives: 4, score: 0 });
});

test('a complete tour plays all 213 challenges exactly once across per-round persisted resumes', () => {
  for (const seed of seeds) {
    let position = freshCampaign(seed);
    const seen = new Set();
    let attempts = 0;
    while (position.loop === 1) {
      const start = position;
      const { chapter, rounds } = getBlock(chapters, start);
      let score = start.score;
      for (const [index, game] of rounds.entries()) {
        const boss = game === chapter.boss;
        score += boss ? 3 : 1;
        position = advanceCampaignRound(start, chapters, index, score, 4, boss, true);
        assert.deepEqual(restoreCampaign(position, chapters), position);
        assert.ok(!seen.has(game.id), game.id);
        seen.add(game.id);
        attempts++;
      }
    }
    assert.equal(attempts, stageCount);
    assert.equal(seen.size, stageCount);
    assert.deepEqual(position, { ...freshCampaign(seed), loop: 2 });
  }
});

test('legacy checkpoint helpers preserve their behavior and use the next boundary for arbitrary offsets', () => {
  const run = { ...freshCampaign(1), offset: 1 };
  assert.deepEqual(advanceCheckpoint(run, chapters, 5, 3), { ...run, offset: 6, score: 5, lives: 3 });
  assert.deepEqual(retryCheckpoint({ ...run, lives: 1 }), { ...run, lives: 4 });
  const end = { ...run, offset: getChapter(chapters, run).games.length };
  const next = advanceCheckpoint(end, chapters, 20, 2);
  assert.equal(next.chapter, 1);
  assert.equal(next.offset, 0);
  assert.equal(next.lives, 3);
});

test('strict cloud progress restoration normalizes a complete snapshot without sharing mutable scoring', () => {
  const raw = { ...progress(), ignored: 'untrusted', scoring: { ...progress().scoring, ignored: true } };
  const restored = restoreCampaignProgress(raw, chapters);
  assert.deepEqual(restored, progress());
  assert.notEqual(restored, raw);
  assert.notEqual(restored.scoring, raw.scoring);
  restored.scoring.combo = 0;
  assert.equal(raw.scoring.combo, 1);
  const boss = progress();
  boss.offset = getChapter(chapters, boss).games.length;
  assert.deepEqual(restoreCampaignProgress(boss, chapters), boss);
});

test('strict cloud restoration rejects malformed versions, positions and incomplete or inconsistent counters', () => {
  const bad = [null, [], {}, { ...progress(), version: undefined }, { ...progress(), version: '1' },
    { ...progress(), scoreRule: undefined }, { ...progress(), scoreRule: 'weighted' },
    { ...progress(), seed: -1 }, { ...progress(), seed: 0x100000000 }, { ...progress(), loop: 0 },
    { ...progress(), chapter: chapters.length }, { ...progress(), offset: -1 },
    { ...progress(), offset: getChapter(chapters, progress()).games.length + 1 },
    { ...progress(), lives: 0 }, { ...progress(), lives: 5 }, { ...progress(), score: 0 },
    { ...progress(), scoring: null }, { ...progress(), scoring: [] }];
  for (const field of ['seed', 'loop', 'chapter', 'offset', 'lives', 'score']) {
    for (const value of ['1', NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) bad.push({ ...progress(), [field]: value });
  }
  for (const field of Object.keys(freshScore())) {
    for (const value of [undefined, '0', -1, NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      const raw = progress();
      raw.scoring[field] = value;
      bad.push(raw);
    }
  }
  for (const counters of [{ points: 2 }, { combo: 0 }, { combo: 2 }, { maxCombo: 0 },
    { maxCombo: 2 }, { perfects: 2 }, { cleared: 2 }, { attempted: 0 }, { bossCleared: 1 }]) {
    const raw = progress();
    Object.assign(raw.scoring, counters);
    bad.push(raw);
  }
  for (const raw of bad) assert.equal(restoreCampaignProgress(raw, chapters), null, JSON.stringify(raw));
});

test('failed attempts can be persisted without inventing score, and boss bonuses stay exact', () => {
  const raw = progress();
  raw.scoring = scoreLoss(raw.scoring);
  raw.lives = 3;
  assert.deepEqual(restoreCampaignProgress(raw, chapters), raw);
  raw.scoring = scoreWin(raw.scoring, { boss: true }).state;
  raw.score = raw.scoring.points;
  assert.deepEqual(restoreCampaignProgress(raw, chapters), raw);
  const mismatch = { ...raw, score: raw.score + 1 };
  assert.equal(restoreCampaignProgress(mismatch, chapters), null);
});

test('invalid round inputs throw before creating an unusable position', () => {
  const run = freshCampaign(1);
  for (const index of [-1, 0.5, 6, NaN]) {
    assert.throws(() => advanceCampaignRound(run, chapters, index, 1, 4, false, true), RangeError);
  }
  assert.throws(() => advanceCampaignRound(run, chapters, 0, 1, 4, true, true), RangeError);
  assert.throws(() => advanceCampaignRound(run, chapters, 0, 1, 0, false, true), RangeError);
  assert.throws(() => advanceCampaignRound(run, chapters, 0, -1, 4, false, true), RangeError);
  const last = { ...run, loop: Number.MAX_SAFE_INTEGER, chapter: chapters.length - 1 };
  last.offset = getChapter(chapters, last).games.length;
  assert.throws(() => advanceCampaignRound(last, chapters, 0, 1, 4, true, true), RangeError);
});
