const firstHold = 2600;
const nextHold = 2100;

export function switchScan(elapsed) {
  const time = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  if (time < firstHold) return { index: 0, progress: time / firstHold };

  const phase = (time - firstHold) % (2 * nextHold);
  return phase < nextHold
    ? { index: 1, progress: phase / nextHold }
    : { index: 0, progress: (phase - nextHold) / nextHold };
}
