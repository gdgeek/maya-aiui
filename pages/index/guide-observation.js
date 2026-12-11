// The glasses and their example share the current reading. Keep it
// ahead of generic coaching only while the matching picture is visible.
export function readingCaption(game,s,p,cached) {
  if((s.readBadge && p<s.checkAt) || (s.hideAnswer && p<s.open))
    return cached || game.hint(p,s);
  if(game.id!=='iq-03' || !s.campaignPrecision || p>=s.open) return '';
  if(p>=s.reveal) return '记好顺序，等白铃';
  const beat=Math.min(s.length-1,Math.floor(p*s.length/s.reveal));
  return '第'+'一二三'[beat]+'声 · '+(s.expected[beat]?'月亮':'星星');
}

// A tap marker (or the absence of one) can give away a comparison before
// either card turns. Keep both the title and the timer on the same public
// observation phase. These boundaries also drive the reveal and scan art.
export function observationHint(id, state, progress, preparing = false) {
  switch (id) {
    case 'strange-01':
      return preparing || progress < state.reveal ? '等翻牌，先比两个章' : '';
    case 'strange-12':
      return preparing || progress < state.reveal ? '先认一个，等两张都亮' : '';
    case 'iq-01':
      return preparing || progress < state.open ? '跟住藏王冠的盖子' : '';
    case 'iq-04':
      return preparing || progress < state.checkAt ? '记住左右，等第二张牌' : '';
    case 'iq-02':
      return preparing || progress < state.open ? '按顺序记住亮暗' : '';
    case 'iq-03':
      return preparing || progress < state.open ? (state.length===3?'先记三声，白铃再敲':'先记两声，白铃再敲') : '';
    default:
      return '';
  }
}
