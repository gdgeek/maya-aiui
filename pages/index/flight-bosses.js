// Each attack resolves to one dangerous lane before it reaches the player.
// The shared scheduler reserves the entire volley, including delayed tails.
const kinds = ['lock', 'beam', 'cross', 'echo', 'switch', 'mine'];
const moves = {
  lock: ['追踪炮', '等锁定再换道', '瞄准线记住你当时的位置。等它锁定，再换到另一条航道。'],
  beam: ['光束舰', '等光束尾端', '长光束会持续封住一路。避开光束，等尾端完全通过再切回。'],
  cross: ['折跃舰', '看箭头落点', '弯弹从对面炮口出发，中途跨道。箭头指向最终会被封住的航道。'],
  echo: ['回声舰', '同路有第二波', '同一炮口连续打出两簇弹。第一簇过去后先别回去。'],
  switch: ['轮射舰', '上下交替', '上下炮口交替快射。看清第一炮，等每排白弹通过后再换道。'],
  mine: ['布雷舰', '连中两次拆雷', '带刺的雷能被两发自动射击打碎。来不及打碎就换道躲开。'],
};
export const bossNames = kinds.map(kind => moves[kind][0]);
export function bossName(s) { return moves[s.bossKind]?.[0] || '母舰'; }
export function bossTip(s) {
  const move = moves[s.bossKind];
  return move ? move[2] : '';
}
export function bossCue(s) {
  const move = moves[s.bossKind];
  return move ? move[0] + ' · ' + move[1] : '方框双倍';
}

export function bossAttack(s, attack) {
  const primary = s.sector % kinds.length;
  // Later cycles change tactics at half health. Rotate the pairing each
  // cycle, excluding both the opening move and the next boss's opener.
  const cycle = Math.floor(s.sector / kinds.length);
  const mix = cycle > 0 && s.hp * 2 <= s.maxHp;
  const offset = mix ? 2 + (cycle - 1) % (kinds.length - 2) : 0;
  const kind = kinds[(primary + offset) % kinds.length];
  // Every seventh beat is a rest. Resume on the opposite lane.
  const alternating = (attack - Math.floor(attack / 7) + s.mirror) % 2;
  switch (kind) {
    case 'lock': return { kind, lane: s.lane, rate: 1.26, shape: 0, warning: 83, spacing: 138 };
    case 'beam': return { kind, lane: alternating, rate: 0.91, shape: 3, warning: 59, spacing: 182 };
    case 'cross': return { kind, lane: alternating, rate: 1.08, shape: 2, warning: 75, spacing: 136 };
    case 'echo': return { kind, lane: attack % 3 ? alternating : s.lane, rate: 1.08, shape: 1, warning: 48, spacing: 142 };
    case 'switch': return { kind, lane: alternating, rate: 1.26, shape: 1, warning: 32, spacing: 92 };
    case 'mine': return { kind, lane: attack % 2 ? alternating : s.lane, rate: 0.74, shape: 0, warning: 46, spacing: 120 };
  }
}

// Offsets are measured from the leading edge. The last pellet reserves
// clearance for the whole attack, even when the next volley is faster.
export function bossPellets(kind, add) {
  switch (kind) {
    case 'beam':
      for (let i = 0; i <= 12; i++) add(i * 10, 0);
      return true;
    case 'cross':
      for (let i = -2; i <= 2; i++) add(Math.abs(i) * 12, i * 7);
      return true;
    case 'echo':
      for (const delay of [0, 82]) {
        for (let i = -2; i <= 2; i++) add(delay + Math.abs(i) * 5, i * 7);
      }
      return true;
    case 'switch':
      for (let i = -2; i <= 2; i++) add(0, i * 8);
      return true;
    case 'mine':
      add(0, 0);
      add(64, 0);
      return true;
    default: return false;
  }
}
