import { campaignProfile } from './campaign-route.js';
import { roundRandom } from './round-order.js';
import { sprint, sprintBlock, sprintBlockSize, sprintTiers } from './sprint.js';

// Shuffle positions once per bag, then take the corresponding campaign tier.
export const sprintDeck = sprintTiers[0].ordinary;
const deckSize = sprintDeck.length;
const bossCount = sprintTiers[0].bosses.length;

function rawBag(index, seed) {
  const first = index === 0 ? sprintBlockSize : 0;
  const positions = sprintDeck.map((_, position) => position);
  const random = roundRandom('sprint-course:games:' + index, seed);
  for (let position = positions.length - 1; position > first; position--) {
    const swap = first + Math.floor(random() * (position - first + 1));
    [positions[position], positions[swap]] = [positions[swap], positions[position]];
  }
  return positions;
}

function gameBag(index, seed) {
  const positions = rawBag(index, seed);
  if (index === 0) return positions;

  // Keep the tail independent of the repair, so any bag can be reconstructed
  // directly. The first block's worth of cards avoids the prior bag's tail.
  const recent = new Set(rawBag(index - 1, seed).slice(-sprintBlockSize));
  const tail = positions.slice(-sprintBlockSize);
  const rest = positions.slice(0, -sprintBlockSize);
  const head = rest.filter(position => !recent.has(position)).slice(0, sprintBlockSize);
  const placed = new Set(head);
  return [...head, ...rest.filter(position => !placed.has(position)), ...tail];
}

function requireBlockIndex(blockIndex) {
  if (!Number.isSafeInteger(blockIndex) || blockIndex < 0) {
    throw new RangeError('Sprint block index must be a nonnegative integer');
  }
}

export function getSprintBlock(blockIndex, seed = 0) {
  requireBlockIndex(blockIndex);
  if (blockIndex === 0) return sprint;

  // Split before multiplying to keep direct lookups safe at large indices.
  const within = blockIndex % deckSize * sprintBlockSize;
  const bagIndex = Math.floor(blockIndex / deckSize) * sprintBlockSize + Math.floor(within / deckSize);
  const offset = within % deckSize;
  const tierForBag = index => sprintTiers[Math.min(index, sprintTiers.length - 1)];
  const pick = (index, from, to) => {
    const { ordinary } = tierForBag(index);
    return gameBag(index, seed).slice(from, to).map(position => ordinary[position]);
  };
  const stages = pick(bagIndex, offset, offset + sprintBlockSize);
  if (stages.length < sprintBlockSize) {
    stages.push(...pick(bagIndex + 1, 0, sprintBlockSize - stages.length));
  }
  const boss = tierForBag(Math.floor(blockIndex / bossCount)).bosses[blockIndex % bossCount];
  return sprintBlock(stages, boss);
}

export function sprintBlockProgress(blockIndex) {
  requireBlockIndex(blockIndex);
  return {
    lap: Math.floor(blockIndex / bossCount) + 1,
    stage: blockIndex % bossCount + 1,
  };
}

export function sprintBlockSpeed(blockIndex) {
  requireBlockIndex(blockIndex);
  return 1 + 0.04 * blockIndex;
}

export function sprintBlockProfile(blockIndex, stage) {
  const profile = campaignProfile(stage);
  const duration = Math.max(stage.game.minimumDuration ?? 0, profile.duration);
  return { ...profile, duration, speed: sprintBlockSpeed(blockIndex) };
}
