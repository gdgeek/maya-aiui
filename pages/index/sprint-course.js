import { chapters } from './catalog.js';
import { sprint, sprintProfile } from './sprint.js';
import { roundRandom } from './round-order.js';
import { sprintPracticeGames } from './sprint-lessons.js';

const blockSize = sprint.games.length;
const normalFloor = 2650;
const bossFloor = 8700;
const deck = chapters.flatMap(chapter => chapter.games);
const owners = new Map(chapters.flatMap(chapter =>
  [...chapter.games, chapter.boss].map(game => [game.id, chapter])));
const family = game => owners.get(game?.id)?.focus;
const opener = new Set(sprint.games.map(game => game.id));
const returnSlots = [2, 5, 8];
const practiceSlots = [3, 6, 9];
const drawsPerBlock = blockSize - practiceSlots.length;
const intro = chapters.find(chapter => chapter.boss === sprint.boss);
// Speed up only after all three ordinary bags have been completed. Practice
// and early returns have their own slots and never consume ordinary cards.
const peakStart = 1 + Math.ceil((deck.length * 3 - blockSize + returnSlots.length * 3) / drawsPerBlock);

function shuffle(items, key, seed) {
  const random = roundRandom(`sprint-course:${key}`, seed);
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function spaceFamilies(items, previous) {
  const remaining = new Map();
  for (const game of items) remaining.set(family(game), (remaining.get(family(game)) || 0) + 1);
  for (let index = 0; index < items.length; index++) {
    const left = items.length - index - 1;
    const next = items.findIndex((game, position) => {
      if (position < index) return false;
      const current = family(game);
      if (current === previous) return false;
      // Keep the remaining colours schedulable after this choice. The colour
      // just used cannot occupy the next slot, so it has one fewer position.
      for (const [name, count] of remaining) {
        const after = count - Number(name === current);
        if (after > (name === current ? Math.floor(left / 2) : Math.ceil(left / 2))) return false;
      }
      return true;
    });
    if (next === -1) {
      throw new RangeError('Unable to separate sprint game families');
    }
    [items[index], items[next]] = [items[next], items[index]];
    previous = family(items[index]);
    remaining.set(previous, remaining.get(previous) - 1);
  }
  return items;
}

function rawGameBag(bagIndex, seed) {
  if (bagIndex === 0) {
    const remainder = shuffle(deck.filter(game => !opener.has(game.id)), 'games:0', seed);
    return [...sprint.games, ...spaceFamilies(remainder, family(sprint.games[blockSize - 1]))];
  }
  return spaceFamilies(shuffle(deck, `games:${bagIndex}`, seed));
}

function gameBag(bagIndex, seed) {
  const bag = rawGameBag(bagIndex, seed);
  if (bagIndex === 0) return bag;
  const previous = rawGameBag(bagIndex - 1, seed);
  const previousFamily = family(previous[previous.length - 1]);
  const forbidden = new Set(previous.slice(-blockSize).map(game => game.id));
  // Repair only the head using middle cards. The tail stays independent of the
  // preceding bag, so any bag can be reconstructed without playing earlier ones.
  for (let index = 0; index < blockSize; index++) {
    if (!forbidden.has(bag[index].id) && (index !== 0 || family(bag[0]) !== previousFamily)) continue;
    let swap = -1;
    for (let candidate = blockSize; candidate < bag.length - blockSize; candidate++) {
      if (forbidden.has(bag[candidate].id)) continue;
      const afterSwap = position => position === index ? bag[candidate] : position === candidate ? bag[index] : bag[position];
      const fits = position => {
        const current = family(afterSwap(position));
        const before = position === 0 ? previousFamily : family(afterSwap(position - 1));
        const after = position + 1 < bag.length ? family(afterSwap(position + 1)) : undefined;
        return current !== before && current !== after;
      };
      if (fits(index) && fits(candidate)) {
        swap = candidate;
        break;
      }
    }
    if (swap === -1) throw new RangeError('Unable to repair sprint game bag spacing');
    [bag[index], bag[swap]] = [bag[swap], bag[index]];
  }
  return bag;
}

function rawBossBag(bagIndex, seed) {
  if (bagIndex === 0) return [intro, ...shuffle(chapters.filter(chapter => chapter !== intro), 'bosses:0', seed)];
  return shuffle(chapters, `bosses:${bagIndex}`, seed);
}

function bossChapter(blockIndex, seed) {
  const bagIndex = Math.floor(blockIndex / chapters.length);
  const bag = rawBossBag(bagIndex, seed);
  if (bagIndex > 0) {
    const previous = rawBossBag(bagIndex - 1, seed);
    if (bag[0] === previous[previous.length - 1]) [bag[0], bag[1]] = [bag[1], bag[0]];
  }
  return bag[blockIndex % chapters.length];
}

function courseSlot(blockIndex) {
  const warmup = blockIndex >= 1 && blockIndex <= 3;
  const reused = returnSlots.length * Math.min(Math.max(0, blockIndex - 1), 3);
  // Split quotient and remainder before multiplying, retaining precise positions
  // even when a caller supplies a very large safe-integer block index.
  const previous = blockIndex - 1;
  const within = previous % deck.length * drawsPerBlock + blockSize - reused;
  const bagIndex = Math.floor(previous / deck.length) * drawsPerBlock + Math.floor(within / deck.length);
  const offset = (within % deck.length + deck.length) % deck.length;
  return { warmup, bagIndex, offset };
}

function earlyReturns(blockIndex, seed) {
  const learned = shuffle(sprint.games, 'returns', seed);
  if (blockIndex === 1) return learned.slice(0, returnSlots.length);
  if (blockIndex === 2) return learned.slice(returnSlots.length, returnSlots.length * 2);
  // Every difficult return was introduced at the intermediate tier earlier
  // in this run; independent draws here used to skip that learning step.
  return shuffle(learned.slice(0, returnSlots.length * 2), 'returns:hard', seed).slice(0, returnSlots.length);
}

function requireBlockIndex(blockIndex) {
  if (!Number.isSafeInteger(blockIndex) || blockIndex < 0) {
    throw new RangeError('Sprint block index must be a nonnegative integer');
  }
}

export function getSprintBlock(blockIndex, seed = 0) {
  requireBlockIndex(blockIndex);
  if (blockIndex === 0) return sprint;

  const slot = courseSlot(blockIndex);
  const returns = slot.warmup ? earlyReturns(blockIndex, seed) : [];
  const games = Array(blockSize);
  let bagIndex = slot.bagIndex;
  let offset = slot.offset;
  let bag = gameBag(bagIndex, seed);
  for (let roundIndex = 0; roundIndex < blockSize; roundIndex++) {
    const returnIndex = slot.warmup ? returnSlots.indexOf(roundIndex) : -1;
    if (returnIndex !== -1) games[roundIndex] = returns[returnIndex];
    else if (practiceSlots.includes(roundIndex)) continue;
    else {
      if (offset === deck.length) {
        bag = gameBag(++bagIndex, seed);
        offset = 0;
      }
      games[roundIndex] = bag[offset++];
    }
  }
  const current = bossChapter(blockIndex, seed);
  const boss = current.boss;
  const practice = sprintPracticeGames(current, Math.min(2, slot.bagIndex),
    new Set(games.filter(Boolean).map(game => game.id)), roundRandom(`sprint-practice:${blockIndex}`, seed));
  practiceSlots.forEach((index, position) => { games[index] = practice[position]; });
  return { ...sprint, prop: current.prop, motion: current.motion, games, boss, rounds: [...games, boss] };
}

export function sprintBlockProgress(blockIndex) {
  requireBlockIndex(blockIndex);
  return {
    lap: Math.floor(blockIndex / chapters.length) + 1,
    stage: blockIndex % chapters.length + 1,
    maxSpeed: blockIndex >= peakStart,
    speedLevel: Math.max(0, blockIndex - peakStart + 1),
  };
}

export function sprintBlockProfile(blockIndex, roundIndex, game, isBoss) {
  requireBlockIndex(blockIndex);
  const opening = sprintProfile(roundIndex, isBoss);
  if (blockIndex === 0) return opening;

  const chapter = owners.get(game?.id);
  // The assembly boss contains three puzzles; give each its full ordinary-round budget.
  const assemblyBossFloor = chapter?.id === 'reality' ? 3 * chapter.minDuration : bossFloor;
  const floor = isBoss
    ? Math.max(chapter?.bossMinDuration || bossFloor, assemblyBossFloor)
    : chapter?.minDuration || normalFloor;
  const headroom = Math.max(!isBoss && floor > normalFloor ? 120 : 0, opening.duration - floor);
  const baseDuration = floor + Math.round(headroom * 0.90 ** blockIndex);
  const { speedLevel } = sprintBlockProgress(blockIndex);
  const duration = Math.max(isBoss ? 300 : 100, Math.round(baseDuration * 0.94 ** speedLevel));
  const slot = courseSlot(blockIndex);
  const repeated = slot.warmup && returnSlots.includes(roundIndex);
  const previousReturns = slot.warmup ? returnSlots.filter(index => index < roundIndex).length : 0;
  const normalBefore = roundIndex - previousReturns - practiceSlots.filter(index => index < roundIndex).length;
  // Boss and its practice use the ordinary bag at the start of this block.
  // A bag change within the block never promotes a boss ahead of its lessons.
  const tier = isBoss || practiceSlots.includes(roundIndex) ? Math.min(2, slot.bagIndex)
    : repeated ? blockIndex === 3 ? 2 : 1
      : Math.min(2, slot.bagIndex + Math.floor((slot.offset + normalBefore) / deck.length));
  return { duration, difficulty: tier / 2, tier };
}

export function sprintBlockVariant(blockIndex, seed = 0) {
  requireBlockIndex(blockIndex);
  return blockIndex === 0 ? sprint.id : `${sprint.id}:${blockIndex}:${seed}`;
}
