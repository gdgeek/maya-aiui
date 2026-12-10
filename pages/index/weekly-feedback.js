const nonnegativeInteger = value => Number.isSafeInteger(value) && value >= 0;
const publicRank = value => Number.isSafeInteger(value) && value > 0;

// The service serializes both bounds with Date.toISOString(). Reject malformed
// or normalized dates (for example February 31) before trusting a weekly claim.
function instant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value ? parsed : null;
}

function currentWindow(window, clock) {
  const start = instant(window?.start);
  const end = instant(window?.end);
  if (start === null || end === null || end <= start) return false;
  try {
    const now = clock();
    return typeof now === 'number' && Number.isFinite(now) && now >= start && now < end;
  } catch { return false; }
}

export function startupWeeklyFeedback(board, clock = Date.now) {
  if (board?.period !== 'week' || !currentWindow(board.window, clock)) return null;
  if (board.me === null) return { text: '本周暂时没有公开名次。', label: '本周暂无名次' };
  if (!publicRank(board.me?.rank)) return null;
  return {
    text: `欢迎回来，你目前在本周排行榜第${board.me.rank}名。`,
    label: `本周第${board.me.rank}名`,
  };
}

export function resultWeeklyFeedback(result, clock = Date.now) {
  const weekly = result?.weekly;
  if (weekly?.period !== 'week' || weekly.improved !== true || !currentWindow(weekly, clock)) return null;
  if (!publicRank(weekly.rank) || !nonnegativeInteger(weekly.beatenUsers) || !nonnegativeInteger(weekly.score)) return null;
  const previous = weekly.previousBestScore === null ? 0 : weekly.previousBestScore;
  if (!nonnegativeInteger(previous) || weekly.score <= previous) return null;
  if (weekly.beatenUsers === 0) return { text: '恭喜，刷新本周最佳成绩！', label: '刷新周最佳' };
  return {
    text: `恭喜！本周成绩提高了，你已经赢过了${weekly.beatenUsers}位玩家。`,
    label: `周最佳↑ · 胜过${weekly.beatenUsers}人`,
  };
}

// A challenge is a private snapshot, independent of public rank or a new best.
// Beijing Monday 00:00 is Sunday 16:00 UTC, with no daylight-saving shift.
export function resultChallengeLabel(result, clock = Date.now) {
  const weekly = result?.weekly;
  const challenge = result?.challenge;
  if (weekly?.period !== 'week' || !challenge || challenge.weekStartsAt !== weekly.start
    || !currentWindow(weekly, clock)) return null;
  const start = new Date(weekly.start);
  if (start.getUTCDay() !== 0 || !weekly.start.endsWith('T16:00:00.000Z')
    || Date.parse(weekly.end) - start.getTime() !== 7 * 86400000) return null;
  const { kind, goal, value } = challenge;
  if (!nonnegativeInteger(goal) || goal < 1 || goal > 99999 || !nonnegativeInteger(value)) return null;
  const gap = goal - value;
  let label;
  if (kind === 'score') label = gap > 0 ? `周目标差${gap}分` : '分数已达标';
  else if (kind === 'combo') label = gap > 0 ? `连击还差${gap}` : '连击已达标';
  else if (kind === 'boss') label = gap > 0 ? `首领还差${gap}个` : '首领已达标';
  else return null;
  return publicRank(result.rank) ? `${label} · 总榜${result.rank}` : label;
}
