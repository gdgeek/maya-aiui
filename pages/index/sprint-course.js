import { chapters } from './catalog.js';
import { sprint, sprintProfile } from './sprint.js';

const blockSize = sprint.games.length;
const normalFloor = 2650;
const bossFloor = 8700;
const owners = new Map(chapters.flatMap(chapter =>
  [...chapter.games, chapter.boss].map(game => [game.id, chapter])));
const family = game => owners.get(game.id)?.focus;
const opener = new Set(sprint.games.map(game => game.id));

function chapterRing() {
  const queues = chapters.map(chapter => chapter.games.filter(game => !opener.has(game.id)));
  const ring = [...sprint.games];
  const total = blockSize + queues.reduce((sum, queue) => sum + queue.length, 0);
  let cursor = 0;

  // Keep the order within each chapter while dealing a round from each theme in turn.
  while (ring.length < total) {
    const previous = family(ring[ring.length - 1]);
    const available = queues.map((_, offset) => (cursor + offset) % queues.length)
      .filter(index => queues[index].length);
    const selected = available.find(index => family(queues[index][0]) !== previous) ?? available[0];
    ring.push(queues[selected].shift());
    cursor = (selected + 1) % queues.length;
  }
  return ring;
}

const deck = chapterRing();
const deckPosition = new Map(deck.map((game, index) => [game.id, index]));
const earlyReturns = [
  null,
  { tier: 1, cards: ['moon', 'lamp-blanket', 'tune'] },
  { tier: 1, cards: ['monday', 'bridge', 'bill-pop'] },
  { tier: 2, cards: ['moon', 'lamp-blanket', 'monday'] },
];
const bossOrder = ['intro', 'sports', 'reality', 'retro', 'strange', 'nature', 'sciFi', 'iq', 'mixed']
  .map(id => chapters.find(chapter => chapter.id === id));

function courseSlot(blockIndex) {
  const warmup = earlyReturns[blockIndex];
  const reused = 3 * Math.min(blockIndex - 1, earlyReturns.length - 1);
  const absolute = blockIndex * blockSize - reused;
  const start = ((blockIndex % deck.length) * blockSize - reused + deck.length) % deck.length;
  return { warmup, turn: Math.min(2, Math.floor(absolute / deck.length)), start,
    end: start + blockSize - (warmup?.cards.length || 0) };
}

function rotate(rounds, start) {
  return [...rounds.slice(start), ...rounds.slice(0, start)];
}

function repeatedFamilies(rounds, previous, next) {
  let repeated = 0;
  for (const game of rounds) {
    const current = family(game);
    if (previous === current) repeated++;
    previous = current;
  }
  return repeated + Number(previous === next);
}

function arrangeBlock(head, tail, previous, next) {
  let best = [...head, ...tail];
  let bestRepeats = repeatedFamilies(best, previous, next);
  if (!bestRepeats) return best;

  for (let first = 0; first < head.length; first++) {
    const prefix = rotate(head, first);
    for (let second = 0; second < Math.max(1, tail.length); second++) {
      const current = [...prefix, ...rotate(tail, second)];
      const repeated = repeatedFamilies(current, previous, next);
      if (!repeated) return current;
      if (repeated < bestRepeats) {
        best = current;
        bestRepeats = repeated;
      }
    }
  }
  // A rotation can leave two related rounds on either side of the wrap.
  // Try a single swap without changing which rounds are new to the player.
  const rotated = best;
  for (let first = 0; first < rotated.length; first++) {
    const limit = first < head.length ? head.length : rotated.length;
    for (let second = first + 1; second < limit; second++) {
      const current = [...rotated];
      [current[first], current[second]] = [current[second], current[first]];
      const repeated = repeatedFamilies(current, previous, next);
      if (!repeated) return current;
      if (repeated < bestRepeats) {
        best = current;
        bestRepeats = repeated;
      }
    }
  }
  return best;
}

function requireBlockIndex(blockIndex) {
  if (!Number.isSafeInteger(blockIndex) || blockIndex < 0) {
    throw new RangeError('Sprint block index must be a nonnegative integer');
  }
}

export function getSprintBlock(blockIndex) {
  requireBlockIndex(blockIndex);
  if (blockIndex === 0) return sprint;

  const { start, end, warmup, turn } = courseSlot(blockIndex);
  const current = bossOrder[blockIndex % bossOrder.length];
  const previous = bossOrder[(blockIndex - 1) % bossOrder.length];
  const boss = current.boss;
  const head = deck.slice(start, end);
  const tail = deck.slice(0, Math.max(0, end - deck.length));
  if (warmup) {
    const placed = [...head];
    warmup.cards.forEach((id, index) => placed.splice(2 + 3 * index, 0, deck[deckPosition.get(id)]));
    const games = arrangeBlock(placed, [], previous.focus, current.focus);
    return { ...sprint, prop: current.prop, motion: current.motion, games, boss, rounds: [...games, boss] };
  }
  // Keep the last unseen rounds ahead of repeats on the first deck turnover.
  const games = turn === 0 ? arrangeBlock(head, tail, previous.focus, current.focus)
    : arrangeBlock([...head, ...tail], [], previous.focus, current.focus);
  return { ...sprint, prop: current.prop, motion: current.motion, games, boss, rounds: [...games, boss] };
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
  const duration = floor + Math.round(headroom * 0.90 ** blockIndex);
  const { warmup, turn, start, end } = courseSlot(blockIndex);
  const repeated = warmup?.cards.includes(game.id);
  const wraps = end > deck.length && deckPosition.get(game.id) < start;
  const tier = isBoss ? Math.min(2, Math.floor(blockIndex / bossOrder.length))
    : repeated ? warmup.tier : Math.min(2, turn + Number(wraps));
  return { duration, difficulty: tier / 2, tier };
}

export function sprintBlockVariant(blockIndex) {
  requireBlockIndex(blockIndex);
  return blockIndex === 0 ? sprint.id : `${sprint.id}:${blockIndex}`;
}
