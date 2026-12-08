const NORMAL_POINTS = 100;
const BOSS_POINTS = 500;
const PERFECT_POINTS = 30;
const WINS_PER_BONUS = 3;
const MAX_BONUS_QUARTERS = 6;
const BASE_QUARTERS = 4;
const MAX_WIN_POINTS = (BOSS_POINTS / BASE_QUARTERS) *
  (BASE_QUARTERS + MAX_BONUS_QUARTERS);

export function freshScore() {
  return { points: 0, combo: 0, maxCombo: 0, perfects: 0, cleared: 0, attempted: 0 };
}

export function restoreScore(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return freshScore();
  const { points, combo, maxCombo, perfects, cleared, attempted } = raw;
  const fields = [points, combo, maxCombo, perfects, cleared, attempted];
  if (!fields.every(value => Number.isSafeInteger(value) && value >= 0)) return freshScore();
  if (combo > maxCombo || maxCombo > cleared || cleared > attempted || perfects > cleared) {
    return freshScore();
  }
  if ((cleared > 0 && maxCombo === 0) || (attempted === cleared && combo !== cleared)) {
    return freshScore();
  }

  const perfectBonus = perfects * PERFECT_POINTS;
  if (points < cleared * NORMAL_POINTS + perfectBonus ||
      points > cleared * MAX_WIN_POINTS + perfectBonus) {
    return freshScore();
  }
  return { points, combo, maxCombo, perfects, cleared, attempted };
}

export function scoreWin(state, { boss = false, perfect = false } = {}) {
  const combo = state.combo + 1;
  const bonusQuarters = Math.min(MAX_BONUS_QUARTERS, Math.floor(combo / WINS_PER_BONUS));
  const quarters = BASE_QUARTERS + bonusQuarters;
  const base = boss ? BOSS_POINTS : NORMAL_POINTS;
  const gained = (base / BASE_QUARTERS) * quarters + (perfect ? PERFECT_POINTS : 0);
  return {
    state: {
      points: state.points + gained,
      combo,
      maxCombo: Math.max(state.maxCombo, combo),
      perfects: state.perfects + (perfect ? 1 : 0),
      cleared: state.cleared + 1,
      attempted: state.attempted + 1,
    },
    gained,
    multiplier: quarters / BASE_QUARTERS,
  };
}

export function scoreLoss(state) {
  return { ...state, combo: 0, attempted: state.attempted + 1 };
}
