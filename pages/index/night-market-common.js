// Shared presentation and clock helpers; every night-market game owns its rules.
import { bright, path, rect } from './catalog-art.js';
export { bright, middle, quiet, path, box, rect, circle, drawProp, drawMark } from './catalog-art.js';

export const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const pick = (random, low, high) => low + Math.floor(random() * (high - low + 1));

// Keep a white border around all four tips, even on the shallow bucket.
// Two-pixel vertical tips survive rounding on the glasses display.
const tallStar=[10,7,4,3,2,1,1,1], shallowStar=[10,6,3,2,1,1];
export function precisionStar(c,x,y,shallow=false) {
  const rows=shallow?shallowStar:tallStar;
  for(let i=1-rows.length;i<rows.length;i++) {
    const w=rows[Math.abs(i)];
    rect(c,x-w,y+i,2*w,1,'#080808');
  }
}

// Fixed normalized ticks make physics independent of frame rate. Rendering never
// advances the clock; helping/pausing therefore preserves the entire round.
export const marketTick = progress => Math.floor(clamp(progress) * 1200 + 1e-7);
export function advanceTicks(state, progress, integrate) {
  const target = marketTick(progress);
  for (let tick = state.tick || 0; tick < target && !state.verdict; tick++) {
    integrate(1 / 1200, (tick + 1) / 1200);
    state.tick = tick + 1;
  }
}

export function defineMarketGame(spec, rule) {
  const params = spec.params || {};
  return {
    ...spec,
    retryHint(state, progress) {
      return (state && rule.retry?.(state, progress, params)) || spec.tip;
    },
    precisionReview(_progress, state) {
      return state.verdict === 'win' && !rule.precise(state, params) ? rule.review?.(state) : undefined;
    },
    // A finer skill target within the ordinary win. The host awards the same point.
    perfect(_progress, state) {
      return state.verdict === 'win' && rule.precise(state, params);
    },
    hint(progress, state) { return rule.hint(progress, state, params); },
    demo(state) { return rule.demo(state, params); },
    create(random, profile = {}) {
      return { tick: 0, taps: 0, verdict: null, duration: profile.duration || spec.duration,
        ...rule.create(random, params, profile) };
    },
    step(progress, state) {
      rule.advance?.(progress, state, params);
      return state.verdict;
    },
    tap(progress, state, receipt) {
      rule.advance?.(progress, state, params);
      if (state.verdict) return state.verdict;
      // Some rules still count a redundant press for precision. Report
      // recovery separately so presentation never changes scoring.
      if (receipt && rule.busy?.(state)) receipt.ignored = true;
      const verdict = rule.tap(progress, state, params);
      // A rule may explicitly ignore a tap during an uninterruptible animation.
      if (verdict === false) {
        if (receipt) receipt.ignored = true;
        return null;
      }
      state.taps++;
      if (verdict) state.verdict = verdict;
      return state.verdict;
    },
    timeout(state) {
      rule.advance?.(1, state, params);
      return state.verdict ? state.verdict === 'win' : Boolean(rule.timeout(state, params));
    },
    draw(ctx, progress, state, presentation) { rule.draw(ctx, progress, state, params, undefined, presentation); },
    // Keep the actual miss visible while the short reaction settles.
    // Longer reading time on glasses holds the last pose.
    failureAnimationMs: 650,
    outcome(ctx, animation, state, hit, finalProgress = 1, presentation) {
      rule.draw(ctx, finalProgress, state, params, hit ? clamp(animation) : undefined, presentation);
      if (!hit) {
        rule.miss(ctx, clamp(animation), state, params, finalProgress);
        if (presentation?.resultMarked) return;
        path(ctx, bright, 3, [5, 4, 17, 16]);
        path(ctx, bright, 3, [5, 16, 17, 4]);
      }
    },
  };
}

// Stagger a single hop across several objects without storing frame state.
export function hop(t, delay = 0, length = 0.7) {
  const p = clamp((t - delay) / length);
  return 4 * p * (1 - p);
}

export function glint(c, x, y, size) {
  if (size < 1) return;
  rect(c, x - 1, y - size, 2, size * 2);
  rect(c, x - size, y - 1, size * 2, 2);
  if (size > 5) rect(c, x - 2, y - 2, 4, 4);
}

export function note(c, x, y) {
  rect(c, x - 4, y, 7, 5);
  path(c, bright, 2, [x + 2, y, x + 2, y - 12, x + 9, y - 8]);
}

export function arrow(ctx, x, y, dx = 1, color = '#ffffff') {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 7 * dx, y);
  ctx.lineTo(x + 7 * dx, y);
  ctx.lineTo(x + 2 * dx, y - 5);
  ctx.moveTo(x + 7 * dx, y);
  ctx.lineTo(x + 2 * dx, y + 5);
  ctx.stroke();
}

export function check(ctx, x, y, color = '#ffffff') {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x - 1, y + 5); ctx.lineTo(x + 9, y - 7); ctx.stroke();
}
