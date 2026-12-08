import { getChapterOrder } from './round-order.js';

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

function wholeInRange(value, min, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

export function restoreCampaign(value, chapters) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return freshCampaign();
  const { seed, loop, chapter, offset, lives, score } = value;
  if (!wholeInRange(seed, 0, MAX_SEED) || !wholeInRange(loop, 1) || !wholeInRange(chapter, 0, chapters.length - 1) ||
      !wholeInRange(lives, 1, START_LIVES) || !wholeInRange(score, 0)) {
    return freshCampaign();
  }

  const gameCount = getChapter(chapters, value).games.length;
  if (!wholeInRange(offset, 0, gameCount - 1) || offset % ROUNDS_PER_BLOCK !== 0) {
    return freshCampaign();
  }
  return { seed, loop, chapter, offset, lives, score };
}

export function getBlock(chapters, run) {
  const chapter = getChapter(chapters, run);
  const end = run.offset + ROUNDS_PER_BLOCK;
  const rounds = chapter.games.slice(run.offset, end);
  if (end >= chapter.games.length) rounds.push(chapter.boss);
  return { chapter, rounds };
}

// Advance only after clearing the block, including its boss when present.
export function advanceCheckpoint(run, chapters, score, lives) {
  const offset = run.offset + ROUNDS_PER_BLOCK;
  if (offset < getChapter(chapters, run).games.length) {
    return { ...run, offset, score, lives };
  }

  const chapter = run.chapter + 1;
  if (chapter === chapters.length) {
    return { ...run, loop: run.loop + 1, chapter: 0, offset: 0, lives: START_LIVES, score: 0 };
  }
  return { ...run, chapter, offset: 0, score, lives: Math.min(lives + 1, START_LIVES) };
}

export function retryCheckpoint(run) {
  return { ...run, lives: START_LIVES };
}

export function roundProfile(run, chapter, roundIndex, isBoss) {
  const cleared = (run.loop - 1) * CHAPTERS_PER_TOUR + run.chapter;
  const tier = Math.min(2, Math.floor(cleared / CHAPTERS_PER_TIER));
  const floor = isBoss ? chapter.bossMinDuration || 8700 : chapter.minDuration || BASE_MIN_DURATION;
  const headroom = isBoss ? 3300 : NORMAL_TIMES[roundIndex] - BASE_MIN_DURATION;
  const duration = floor + headroom * 0.94 ** cleared;
  return { duration: Math.round(duration), tier, difficulty: tier / 2 };
}

