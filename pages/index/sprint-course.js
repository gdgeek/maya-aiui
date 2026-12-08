import { chapters } from './catalog.js';
import { sprint, sprintProfile } from './sprint.js';
import { roundRandom } from './round-order.js';

const blockSize = sprint.games.length;
const normalFloor = 2650;
const bossFloor = 8700;
const deck = chapters.flatMap(chapter => chapter.games);
const owners = new Map(chapters.flatMap(chapter =>
  [...chapter.games, chapter.boss].map(game => [game.id, chapter])));
const family = game => owners.get(game?.id)?.focus;
const opener = new Set(sprint.games.map(game => game.id));
const returnSlots = [2, 5, 8];
const intro = chapters.find(chapter => chapter.boss === sprint.boss);
const peakStart = Math.ceil((deck.length * 3 + returnSlots.length * 3) / blockSize);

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
  for (let index = 0; index < items.length; index++) {
    if (family(items[index]) === previous) {
      const next = items.findIndex((game, position) => position > index && family(game) !== previous);
      if (next !== -1) [items[index], items[next]] = [items[next], items[index]];
    }
    previous = family(items[index]);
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
  const forbidden = new Set(rawGameBag(bagIndex - 1, seed).slice(-blockSize).map(game => game.id));
  // Repair only the head using middle cards. The tail stays independent of the
  // preceding bag, so any bag can be reconstructed without playing earlier ones.
  for (let index = 0; index < blockSize; index++) {
    if (!forbidden.has(bag[index].id)) continue;
    let swap = -1;
    for (let candidate = blockSize; candidate < bag.length - blockSize; candidate++) {
      if (forbidden.has(bag[candidate].id)) continue;
      if (swap === -1) swap = candidate;
      if (family(bag[candidate]) !== family(bag[index - 1]) && family(bag[candidate]) !== family(bag[index + 1])) {
        swap = candidate;
        break;
      }
    }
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
  const within = blockIndex % deck.length * blockSize - reused;
  const bagIndex = Math.floor(blockIndex / deck.length) * blockSize + Math.floor(within / deck.length);
  const offset = (within % deck.length + deck.length) % deck.length;
  return { warmup, bagIndex, offset };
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
  const returns = slot.warmup ? shuffle(sprint.games, `returns:${blockIndex}`, seed).slice(0, returnSlots.length) : [];
  const games = [];
  let bagIndex = slot.bagIndex;
  let offset = slot.offset;
  let bag = gameBag(bagIndex, seed);
  for (let roundIndex = 0; roundIndex < blockSize; roundIndex++) {
    const returnIndex = slot.warmup ? returnSlots.indexOf(roundIndex) : -1;
    if (returnIndex !== -1) games.push(returns[returnIndex]);
    else {
      if (offset === deck.length) {
        bag = gameBag(++bagIndex, seed);
        offset = 0;
      }
      games.push(bag[offset++]);
    }
  }
  const current = bossChapter(blockIndex, seed);
  const boss = current.boss;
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
  const normalBefore = roundIndex - previousReturns;
  const tier = isBoss ? Math.min(2, Math.floor(blockIndex / chapters.length))
    : repeated ? blockIndex === 3 ? 2 : 1
      : Math.min(2, slot.bagIndex + Math.floor((slot.offset + normalBefore) / deck.length));
  return { duration, difficulty: tier / 2, tier };
}

export function sprintBlockVariant(blockIndex, seed = 0) {
  requireBlockIndex(blockIndex);
  return blockIndex === 0 ? sprint.id : `${sprint.id}:${blockIndex}:${seed}`;
}
