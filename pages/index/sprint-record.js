function isPoints(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function legacyPoints(value) {
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value);
  return isPoints(value) ? value : null;
}

function routeLength(route) {
  if (route?.endless) return Infinity;
  const rounds = Array.isArray(route) ? route : route?.rounds;
  return Array.isArray(rounds) ? rounds.length : 0;
}

function validSplits(splits, limit = Infinity) {
  if (!Array.isArray(splits) || splits.length > limit) return false;
  let previous = 0;
  for (const points of splits) {
    if (!isPoints(points) || points < previous) return false;
    previous = points;
  }
  return true;
}

function isRecord(raw, length) {
  return isPoints(raw?.points) && validSplits(raw.splits, length) &&
    (!raw.splits.length || raw.splits[raw.splits.length - 1] === raw.points);
}

export function readSprintRecord(raw, route, legacyBest = 0) {
  const length = routeLength(route);
  if (isRecord(raw, length)) {
    return { points: raw.points, splits: [...raw.splits] };
  }
  return { points: legacyPoints(raw) ?? legacyPoints(legacyBest) ?? 0, splits: [] };
}

// Index 0 is the first completed round. A legacy total alone cannot supply pace.
export function paceDelta(record, roundIndex, points) {
  const splits = record?.splits;
  if (!Array.isArray(splits) || !Number.isInteger(roundIndex) || roundIndex < 0 || !isPoints(points)) {
    return null;
  }
  const benchmark = splits[roundIndex];
  return isPoints(benchmark) ? points - benchmark : null;
}

export function recordSprint(record, splits, route) {
  const length = routeLength(route);
  const current = isRecord(record, length) ? record : readSprintRecord(record, route);
  if (!validSplits(splits, length) || !splits.length) return { record: current, improved: false };

  const points = splits[splits.length - 1];
  const improved = points > current.points;
  const suppliesLegacySplits = points > 0 && points === current.points && !current.splits.length;
  return improved || suppliesLegacySplits
    ? { record: { points, splits: [...splits] }, improved }
    : { record: current, improved: false };
}

function splitGain(splits, index) {
  const points = splits[index];
  const before = index ? splits[index - 1] : 0;
  return isPoints(points) && isPoints(before) && points >= before ? points - before : null;
}

export function pickSprintFocus(record, splits, comparableRounds = Infinity) {
  if (!validSplits(splits)) return null;
  const benchmark = Array.isArray(record?.splits) ? record.splits : [];
  let firstMiss = null;
  let largestMiss = null;
  let largestDeficit = null;

  for (let index = 0; index < splits.length; index++) {
    const gained = splitGain(splits, index);
    const missed = gained === 0;
    if (missed && !firstMiss) firstMiss = { index, points: null, missed };

    // Only the opening stage has the same games in every run. Later stages can
    // still report this run's misses, but must not compare unrelated games.
    const target = index < comparableRounds ? splitGain(benchmark, index) : null;
    if (target === null || gained >= target) continue;
    const points = target - gained;
    if (missed) {
      if (!largestMiss || points > largestMiss.points) largestMiss = { index, points, missed };
    } else if (!largestDeficit || points > largestDeficit.points) {
      largestDeficit = { index, points, missed };
    }
  }

  return largestMiss || largestDeficit || firstMiss;
}
