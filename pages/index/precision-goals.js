// The weekly ticket has room for twelve full-width characters. Reuse
// the in-game instruction wherever it fits. Keep the cue independent of
// the previous layout, since the next attempt can have a different answer.
const shortGoals = new Map([
  ['strange-12', '翻牌后只在选错时切一次'],
  ['retro-02', '开机后，首次睁眼闪星就点'],
  ['scifi-01', '每道门图案不同才换一次'],
  ['w2-cart', '双箭头旁亮星时推第二下'],
  ['w2-cloth', '只抽两下，箭头再亮就抽'],
  ['w2-straw', '双箭头亮就接推，最多三下'],
  ['w2-rain', '只在双箭头亮星时掉头'],
]);

export function precisionGoal(game) {
  if (!game?.precisionTip) return '';
  return shortGoals.get(game.id) || game.precisionTip;
}
