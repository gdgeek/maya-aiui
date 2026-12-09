import { chapters } from './catalog.js';
import { gameData } from './game-data.generated.js';
import { sprintPool } from './sprint.js';

const chapterById = new Map(chapters.map(chapter => [chapter.id, chapter]));

const { practice } = gameData.catalog;

function lessonChapter(chapter, tier) {
  const current = chapterById.get(chapter?.id);
  if (!current) throw new RangeError(`Unknown sprint lesson chapter: ${chapter?.id}`);
  if (![0, 1, 2].includes(tier)) throw new RangeError('Sprint lesson tier must be 0, 1 or 2');
  return current;
}

// The order describes the three practice slots, not the order of the boss parts.
// The hardest nature boss opens with a duet, so practise that before the reply
// and follow sections as well.
export function sprintPracticeTypes(chapter, tier) {
  const current = lessonChapter(chapter, tier);
  const { types, expert } = practice[current.id];
  return [...(tier === 2 && expert ? expert : types)];
}

function shuffled(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function sprintPracticeCandidates(chapter, tier) {
  const current = lessonChapter(chapter, tier);
  const pool = sprintPool(current);
  return sprintPracticeTypes(current, tier).map(type => {
    if (type === 'timing' && current.id === 'intro') return pool;
    return pool.filter(game => game.type === type ||
      (game.type === 'relay' && game.mechanism({ tier }).split('>')[0] === type));
  });
}

export function sprintPracticeGames(chapter, tier, excludedSet, random) {
  const current = lessonChapter(chapter, tier);
  if (!(excludedSet instanceof Set)) throw new TypeError('Sprint lesson exclusions must be a Set of game IDs');
  if (typeof random !== 'function') throw new TypeError('Sprint lessons require a seeded random function');
  const types = sprintPracticeTypes(current, tier);
  const candidates = sprintPracticeCandidates(current, tier)
    .map(group => shuffled(group.filter(game => !excludedSet.has(game.id)), random));
  const selected = [];
  const used = new Set(excludedSet);

  function choose(index) {
    if (index === candidates.length) return true;
    for (const game of candidates[index]) {
      if (used.has(game.id)) continue;
      used.add(game.id);
      selected.push(game);
      if (choose(index + 1)) return true;
      selected.pop();
      used.delete(game.id);
    }
    return false;
  }

  if (!choose(0)) {
    const available = candidates.map((group, index) => `${types[index]}=${group.length}`).join(', ');
    throw new RangeError(`No distinct sprint lessons for ${current.id} tier ${tier} (${available})`);
  }
  return selected;
}
