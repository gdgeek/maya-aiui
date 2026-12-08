export function freshScore() {
  return { points: 0, combo: 0, maxCombo: 0, perfects: 0, cleared: 0, bossCleared: 0, attempted: 0 };
}

export function restoreScore(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return freshScore();
  const { points, combo, maxCombo, perfects, cleared, attempted, bossCleared = 0 } = raw;
  const fields = [points, combo, maxCombo, perfects, cleared, attempted, bossCleared];
  if (!fields.every(value => Number.isSafeInteger(value) && value >= 0)) return freshScore();
  if (bossCleared > cleared || points !== cleared + 2 * bossCleared || combo > maxCombo || maxCombo > cleared || cleared > attempted || perfects > cleared - bossCleared) {
    return freshScore();
  }
  if ((cleared > 0 && maxCombo === 0) || (attempted === cleared && combo !== cleared)) {
    return freshScore();
  }
  return { points, combo, maxCombo, perfects, cleared, bossCleared, attempted };
}

export function scoreWin(state, { boss = false, perfect = false } = {}) {
  const combo = state.combo + 1;
  const gained = boss ? 3 : 1;
  return {
    state: {
      points: state.points + gained,
      combo,
      maxCombo: Math.max(state.maxCombo, combo),
      perfects: state.perfects + (perfect && !boss ? 1 : 0),
      cleared: state.cleared + 1,
      bossCleared: (state.bossCleared || 0) + (boss ? 1 : 0),
      attempted: state.attempted + 1,
    },
    gained,
  };
}

export function scoreLoss(state) {
  return { ...state, combo: 0, attempted: state.attempted + 1 };
}
