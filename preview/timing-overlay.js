// Developer timing inspection. This overlay is excluded from the glasses package.
import { drawRound as drawGame, guideVisible, guideLabel as objectLabel } from '../pages/index/round-runtime.js';
import { observationHint } from '../pages/index/guide-observation.js';

const useObject=game=>game.guideRadius!=null || ['lamp-blanket','count','strange-01','strange-03'].includes(game.id);
function showingTapNow(guide,p) {
  return guide.at!=null && guide.until>guide.at && p>=guide.at && p<=guide.until;
}
export function guideLabel(game,state,guide,p,tappedAt,preparing=false) {
  if(useObject(game)) return objectLabel(game,state,guide,p,tappedAt,preparing);
  if(!guideVisible(guide,p,tappedAt)) return '';
  const observe=observationHint(game.id,state,p,preparing);
  if(observe) return observe;
  if(preparing && guide.at!=null) return '开玩后，白条退到菱形再点';
  return showingTapNow(guide,p)?'现在点':guide.text;
}

export function drawRound(ctx,game,elapsed,state,presentation={}) {
  drawGame(ctx,game,elapsed,state,presentation);
  if(useObject(game) || game.endless || (game.solved && state.solvedAt!=null)) return;
  const {guide,tappedAt}=presentation, preparing=presentation.cue!=null, start=22;
  if (!preparing && guide?.at != null && guideVisible(guide, elapsed, tappedAt)
      && !observationHint(game.id,state,elapsed,false)) {
    const x = Math.round(start + 300 * (1 - guide.at));
    // Keep the target fixed. Four short corner marks close in over the last
    // 750 real milliseconds, leaving the moving timer edge visible between them.
    const ms = (guide.at - elapsed) * (presentation.duration || state.duration);
    const approach = !Number.isFinite(ms) ? 0 : Math.max(0, Math.min(1, 1 - ms / 750));
    const gap = 17 - Math.round(10 * approach);
    ctx.fillStyle = approach >= 0.7 ? '#ffffff' : '#999999';
    if (showingTapNow(guide,elapsed)) {
      // Inward arrows invite a tap. Two vertical bars already mean wait.
      for (let row=-4;row<=4;row++) {
        const dx=7+Math.abs(row);
        ctx.fillRect(x-dx-2,86+row,3,1);
        ctx.fillRect(x+dx,86+row,3,1);
      }
    } else {
      for (const y of [82, 89]) {
        ctx.fillRect(x - gap - 3, y, 4, 2);
        ctx.fillRect(x + gap, y, 4, 2);
      }
    }
    for (let y = -4; y <= 4; y++) {
      const r = 4 - Math.abs(y);
      ctx.fillStyle = '#000000';
      ctx.fillRect(x - r - 1, 86 + y, 2 * r + 3, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - r, 86 + y, 2 * r + 1, 1);
    }
  }
}
