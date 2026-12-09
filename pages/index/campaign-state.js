import { getChapterOrder } from './round-order.js';
import { restoreScore } from './score-run.js';

export const ROUNDS_PER_BLOCK = 6;
export const START_LIVES = 4;

const NORMAL_TIMES = [4200, 4000, 3800, 3500, 3250, 3050];
const CHAPTERS_PER_TIER = 3;
const CHAPTERS_PER_TOUR = 9;
const BASE_MIN_DURATION = 2650;
const MAX_SEED = 0xffffffff;

export { getChapterOrder };

export function freshCampaign(seed = Math.floor(Math.random() * (MAX_SEED + 1))) {
  return { seed, loop: 1, chapter: 0, offset: 0, lives: START_LIVES, score: 0 };
}

export function getChapter(chapters, run) {
  return getChapterOrder(chapters, run)[run.chapter];
}

export function reachedFurther(candidate, record) {
  if (candidate.loop !== record.loop) return candidate.loop > record.loop;
  if (candidate.chapter !== record.chapter) return candidate.chapter > record.chapter;
  return candidate.offset > record.offset;
}

function wholeInRange(value, min, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function campaignPosition(value, chapters) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { seed, loop, chapter, offset, lives, score } = value;
  if (!wholeInRange(seed, 0, MAX_SEED) || !wholeInRange(loop, 1) || !wholeInRange(chapter, 0, chapters.length - 1) ||
      !wholeInRange(lives, 1, START_LIVES) || !wholeInRange(score, 0)) {
    return null;
  }

  const gameCount = getChapter(chapters, value).games.length;
  // An offset at the end of the microgame list means the boss is next.
  if (!wholeInRange(offset, 0, gameCount)) return null;
  return { seed, loop, chapter, offset, lives, score };
}

export function restoreCampaign(value, chapters) {
  return campaignPosition(value, chapters) || freshCampaign();
}

// Cloud data must be complete and valid. Unlike local legacy restoration,
// rejection must never silently manufacture a random replacement position.
export function restoreCampaignProgress(raw, chapters) {
  if (raw?.version !== 1 || raw?.scoreRule !== 'cleared-boss-v1') return null;
  const position = campaignPosition(raw, chapters);
  if (!position || !raw.scoring || typeof raw.scoring !== 'object' || Array.isArray(raw.scoring)) return null;
  const scoring = restoreScore(raw.scoring);
  const fields = ['points', 'combo', 'maxCombo', 'perfects', 'cleared', 'bossCleared', 'attempted'];
  if (!fields.every(key => wholeInRange(raw.scoring[key], 0) && raw.scoring[key] === scoring[key])
    || position.score !== scoring.points) return null;
  return { version: 1, ...position, scoreRule: 'cleared-boss-v1', scoring };
}

function blockEnd(chapter, offset) {
  return Math.min(chapter.games.length, (Math.floor(offset / ROUNDS_PER_BLOCK) + 1) * ROUNDS_PER_BLOCK);
}

export function getBlock(chapters, run) {
  const chapter = getChapter(chapters, run);
  const end = blockEnd(chapter, run.offset);
  const rounds = chapter.games.slice(run.offset, end);
  if (end >= chapter.games.length) rounds.push(chapter.boss);
  return { chapter, rounds };
}

// Advance only after clearing the block, including its boss when present.
export function advanceCheckpoint(run, chapters, score, lives) {
  const offset = blockEnd(getChapter(chapters, run), run.offset);
  if (offset < getChapter(chapters, run).games.length) {
    return { ...run, offset, score, lives };
  }

  return advanceChapter(run, chapters, score, lives);
}

function advanceChapter(run, chapters, score, lives) {
  const chapter = run.chapter + 1;
  if (chapter === chapters.length) {
    if (!wholeInRange(run.loop + 1, 1)) throw new RangeError('Campaign loop cannot exceed a safe integer');
    return { ...run, loop: run.loop + 1, chapter: 0, offset: 0, lives: START_LIVES, score: 0 };
  }
  return { ...run, chapter, offset: 0, score, lives: Math.min(lives + 1, START_LIVES) };
}

// `run` stays at the current block's starting point while roundIndex advances.
// A terminal loss records the challenge reached. The next attempt starts at
// the beginning of that chapter, independently of this position.
export function advanceCampaignRound(run, chapters, roundIndex, score, lives, isBoss, hit) {
  if (!campaignPosition(run, chapters) || !wholeInRange(score, 0) || !wholeInRange(lives, 0, START_LIVES)
    || typeof isBoss !== 'boolean' || typeof hit !== 'boolean' || (hit && lives === 0)) {
    throw new RangeError('Invalid campaign round result');
  }
  const chapter = getChapter(chapters, run);
  const { rounds } = getBlock(chapters, run);
  if (!wholeInRange(roundIndex, 0, rounds.length - 1)) throw new RangeError('Invalid campaign round index');
  const offset = run.offset + roundIndex;
  if (isBoss !== (offset === chapter.games.length)) throw new RangeError('Campaign boss flag does not match the round');
  if (isBoss && hit) return advanceChapter(run, chapters, score, lives);
  if (lives === 0 || (isBoss && !hit)) return { ...run, offset, score, lives: START_LIVES };
  return { ...run, offset: offset + 1, score, lives };
}

export function retryCheckpoint(run) {
  return { ...run, lives: START_LIVES };
}

export function roundProfile(run, chapter, roundIndex, isBoss) {
  const cleared = (run.loop - 1) * CHAPTERS_PER_TOUR + run.chapter;
  const tier = Math.min(2, Math.floor(cleared / CHAPTERS_PER_TIER));
  const floor = isBoss ? chapter.bossMinDuration || 8700 : chapter.minDuration || BASE_MIN_DURATION;
  const timingIndex = (run.offset + roundIndex) % ROUNDS_PER_BLOCK;
  const headroom = isBoss ? 3300 : NORMAL_TIMES[timingIndex] - BASE_MIN_DURATION;
  const duration = floor + headroom * 0.94 ** cleared;
  return { duration: Math.round(duration), tier, difficulty: tier / 2 };
}

