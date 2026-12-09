import { chapters } from './catalog.js';

const chapterById = new Map(chapters.map(chapter => [chapter.id, chapter]));

// Match the mechanics used by the current bosses. Some tier-zero bosses use
// only two parts; their third lesson introduces the next part before it is tested.
const bossTypes = {
  intro: ['timing', 'timing', 'timing'],
  sports: ['move-jump', 'move-lanes', 'move-dash'],
  strange: ['strange-seal', 'strange-steady', 'strange-vote'],
  sciFi: ['reflection', 'routing', 'stabilizer'],
  retro: ['wake', 'selector', 'confirm'],
  reality: ['elbow', 'quota', 'stencil'],
  nature: ['beat-follow', 'beat-answer', 'beat-duet'],
  iq: ['iq-position', 'iq-sequence', 'iq-compare'],
  mixed: ['catch', 'dial', 'pair'],
};

// Relay games expose their outer type, not their individual parts. Each group
// starts with the named mechanic at every tier, so all three are practised even
// when tier zero reduces an ordinary relay to its first part.
const relayStarts = {
  catch: ['mixed-01', 'mixed-06', 'mixed-13', 'mixed-18', 'mixed-23'],
  dial: ['mixed-04', 'mixed-11', 'mixed-15', 'mixed-17', 'mixed-24'],
  pair: ['mixed-05', 'mixed-07', 'mixed-10', 'mixed-16', 'mixed-21'],
};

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
  if (current.id === 'nature' && tier === 2) return ['beat-duet', 'beat-answer', 'beat-follow'];
  return [...bossTypes[current.id]];
}

function shuffled(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

export function sprintPracticeGames(chapter, tier, excludedSet, random) {
  const current = lessonChapter(chapter, tier);
  if (!(excludedSet instanceof Set)) throw new TypeError('Sprint lesson exclusions must be a Set of game IDs');
  if (typeof random !== 'function') throw new TypeError('Sprint lessons require a seeded random function');
  const types = sprintPracticeTypes(current, tier);
  const candidates = types.map(type => {
    const group = current.id === 'intro' ? current.games
      : current.id === 'mixed' ? current.games.filter(game => relayStarts[type].includes(game.id))
        : current.games.filter(game => game.type === type);
    return shuffled(group.filter(game => !excludedSet.has(game.id)), random);
  });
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
