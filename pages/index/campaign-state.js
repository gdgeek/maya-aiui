import { getChapterOrder } from './round-order.js';
import { freshScore, restoreScore } from './score-run.js';
import { chapters as catalogChapters } from './catalog.js';

export const START_LIVES = 4;

const legacyOffsetLimit = 19;
const MAX_SEED = 0xffffffff;

// Historical V1 compatibility only; the current host starts a fresh attempt
// without loading or writing saves. This prefix distinguishes the old fixed
// course from the earlier seeded chapter positions.
export const campaignMutationPrefix = 'ca19f17e31a9e001';

function wholeInRange(value, min, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function campaignPosition(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { seed, loop, chapter, offset, lives, score } = value;
  if (!wholeInRange(seed, 0, MAX_SEED) || !wholeInRange(loop, 1) || !wholeInRange(chapter, 0, catalogChapters.length - 1) ||
      !wholeInRange(lives, 1, START_LIVES) || !wholeInRange(score, 0)) {
    return null;
  }

  const gameCount = getChapterOrder(catalogChapters, value)[chapter].games.length;
  if (!wholeInRange(offset, 0, gameCount)) return null;
  return { seed, loop, chapter, offset, lives, score };
}

export function restoreCampaignProgress(raw) {
  if (raw?.version !== 1 || raw?.scoreRule !== 'cleared-boss-v1') return null;
  const position = campaignPosition(raw);
  if (!position || !raw.scoring || typeof raw.scoring !== 'object' || Array.isArray(raw.scoring)) return null;
  const scoring = restoreScore(raw.scoring);
  const fields = ['points', 'combo', 'maxCombo', 'perfects', 'cleared', 'bossCleared', 'attempted'];
  if (!fields.every(key => wholeInRange(raw.scoring[key], 0) && raw.scoring[key] === scoring[key])
    || position.score !== scoring.points) return null;
  return { version: 1, ...position, scoreRule: 'cleared-boss-v1', scoring };
}

export function newCampaignProgress(seed = Math.floor(Math.random() * (MAX_SEED + 1))) {
  return { seed, offset: 0, lives: START_LIVES, score: 0, scoring: freshScore() };
}

function wireChapter(seed) {
  // Every legacy save used its seeded chapter length as the wire offset limit.
  const order = getChapterOrder(catalogChapters, { seed, loop: 1 });
  return order.findIndex(chapter => chapter.games.length >= legacyOffsetLimit);
}

export function encodeCampaignProgress(progress) {
  if (!wholeInRange(progress?.seed, 0, MAX_SEED)
    || !wholeInRange(progress.offset, 0, legacyOffsetLimit)
    || progress.scoring?.bossCleared !== 0 || progress.scoring.cleared !== progress.offset) return null;
  const { seed, offset, lives, score, scoring } = progress;
  return restoreCampaignProgress({ version: 1, seed, loop: 1, chapter: wireChapter(seed), offset,
    lives, score, scoreRule: 'cleared-boss-v1', scoring });
}

export function decodeCampaignProgress(wire) {
  if (wire?.loop !== 1 || !wholeInRange(wire.seed, 0, MAX_SEED) || wire.chapter !== wireChapter(wire.seed)) return null;
  const { seed, offset, lives, score, scoring } = wire;
  const progress = { seed, offset, lives, score, scoring };
  return encodeCampaignProgress(progress) ? progress : null;
}

