import { scanEnd } from './creative-puzzles.js';
import { middleGuide } from './guide-middle.js';
import { memoryGuide, memoryDeadline } from './guide-memory.js';
import { marketGuide } from './guide-market.js';
import { observationHint } from './guide-observation.js';

// Shared by hosts that provide a Canvas 2D context, a clock and single taps.
export function createRoundState(game, random, profile) {
  return Object.assign(game.create(random, profile), profile);
}

export function roundInstruction(game, state) {
  return game.instruction?.(state) || game.prompt;
}

// A late display callback must not consume an entire playable window.
// On a stalled display an input or pause still belongs to the last picture.
// Slow displays advance a little on each new frame rather than freezing.
export function playableStep(gapMs, hold = false) {
  // Subtracting two fractional frame timestamps can put an ordinary
  // 250 ms frame just over the boundary. Allow one microsecond of rounding.
  return gapMs > 250.001 ? (hold ? 0 : 32) : gapMs;
}

// Only compress the idle part of a displayed frame. The next playable
// window, including any fraction of this frame in it, runs at full length.
// Guides and replays keep their original positions on the round clock.
export function restBoost(s,duration,elapsed,step,game) {
  if(step<=0) return 0;
  let start,end,rate;
  if(game?.restWindow) {
    const window=game.restWindow(s,duration,elapsed);
    if(!window) return 0;
    [start,end,rate]=window;
  } else if(s.sockCaughtAt!=null) {
    // Finish the whole 320 ms bow before advancing the empty tag.
    start=s.sockCaughtAt*duration+320;
    end=scanEnd(s.sockCaughtAt,s.batches.length)*duration;
    rate=Math.min(4,(end-start)/300);
  } else {
    if(s.completed!==1 || s.firstStrike==null) return 0;
    start=s.firstStrike*duration;
    end=(1+s.open)*duration/2;
    rate=Math.min(3,(end-start)/620);
  }
  const from=Math.max(start,elapsed);
  const inside=step-(from-elapsed);
  return rate>1 && inside>0 && from<end ? Math.min(inside,(end-from)/rate)*(rate-1) : 0;
}

export const campaignWinTime = 650;
export const confirmMs = 350;

// A reaction can settle before the player finishes reading the correction.
export function outcomeProgress(game, hit, elapsed, displayMs = campaignWinTime) {
  // Some visual jokes need a readable final pose before the next cue.
  // Finish the movement early without changing input or transition clocks.
  const duration = hit ? Math.min(displayMs,game.winAnimationMs ?? displayMs)
    : (game.failureAnimationMs ?? displayMs);
  return Math.max(0, Math.min(1, elapsed / duration));
}

// A new layout often uses the same instruction. Only the public instruction
// can change the cue, never a hidden answer, target position or random seed.
const changeLabels = {
  'scifi-04':'月相变了',
  'iq-01':'留意盖子是否换位',
  'iq-02':'要改的灯数变了',
  'w2-rice':'这次从另一边出发',
  'w2-pan':'刷子换速度了',
  'w2-straw':'推的次数变了',
  'w2-queue':'领头的客人换了',
  'w2-receipt':'留意第几截绕钩',
};
export function campaignBriefing(id, instruction, previous, guide, fullFirst = true) {
  const changed = previous != null && previous !== instruction;
  const notice = changed ? changeLabels[id] || '这次要求有变化' : '';
  const duration = changed || (fullFirst && previous == null) ? 1500 : guide ? 1100 : 520;
  return { duration, notice };
}

// Keep the punchline moving at normal speed. Hold the final pose while
// reading. The delayed reward after the last bell needs its own quiet gap.
export const reviewSkipTime = game => game.id === 'iq-03' ? 900 : campaignWinTime;
export function campaignResultTime(game, advice) {
  if (!advice) return Math.max(800,reviewSkipTime(game));
  return Math.min(2600,Math.max(1600,700 + advice.length * 90));
}

// The third attempt gets the opening cue. From the fourth, keep the
// original plan: demo() may depend on objects that have since moved.
export function openingGuide(game, state, misses) {
  if (!(misses >= 2) || game.endless || !game.demo) return null;
  const [at, ...remaining] = game.demo(state);
  if (at == null) {
    const hold = { at:null, text:'这轮不用点，保持就好' };
    if (misses >= 3 && (game.solved || game.replanOnTap) && game.retryPlan) hold.repeat = true;
    return hold;
  }
  const guide = { at, text:'白条退到菱形，点第一下' };
  if (misses >= 3 && (game.retryCue || game.retryPlan)) guide.repeat = true;
  if (misses >= 3 && remaining.length) Object.assign(guide, { remaining, step:1 });
  return guide;
}

export function guideVisible(guide, progress, tappedAt) {
  return !!guide && !guide.waiting && (guide.after ?? null) === (tappedAt ?? null) && (guide.at == null || progress <= (guide.until ?? guide.at));
}

// Keep the player on the same object when assistance starts. Never expose
// the presence or absence of a planned press during a memory puzzle.
export function guideLabel(game,state,guide,p,tappedAt,preparing=false) {
  if (!guideVisible(guide,p,tappedAt)) return '';
  const observe=observationHint(game.id,state,p,preparing);
  if (observe) return observe;
  const line=middleGuide(game,state,guide,p,preparing) ||
    memoryGuide(game,state,guide,p,preparing) || marketGuide(game,state,guide,p,preparing);
  if(line) return line;
  if(preparing) return game.id==='moon'?'信封变白，轻点镜腿':roundInstruction(game,state);
  if(game.id==='strange-01') return state.truth?'同章，点一下':'不同，不用点';
  return game.hint?.(p,state) || game.prompt;
}

// Rehearse a slightly late press once per new target, never per frame.
// Some first presses start a relative clock. Use the actual follow-up
// planner so a valid delayed start can still lead to a usable second cue.
function latePressWorks(game,state,guide,at) {
  const copy=JSON.parse(JSON.stringify(state));
  const action=playTap(game,at,copy,guide);
  if (action.ignored) return false;
  if (action.verdict) return action.verdict==='win';
  const next=action.guide;
  return canFinish(game,copy,at,next?.at==null ? [] : [next.at,...(next.remaining || [])]);
}

export function extendGuide(game,state,guide,p,misses,duration) {
  if(Number.isFinite(guide?.at) && guide.until==null) {
    const until=memoryDeadline(game.id,state,guide.at);
    if(until!=null) return {...guide,until};
  }
  return misses>=3 || game.guideRadius ? timeGuide(game,state,guide,p,duration) : guide;
}

function timeGuide(game,state,guide,p,duration) {
  if (!Number.isFinite(guide?.at) || guide.until!=null || guide.at<p || !(duration>0)) return guide;
  // A missed hat still leaves the white tag open. Keep a remedial
  // reminder until the last playable millisecond of that same group.
  if(state.countSocks) return {...guide,until:scanEnd(guide.at,state.batches.length)-1/duration};
  // A fixed visual window has known bounds on either side of its centre.
  // Keep the arrow for precisely as long as the star is visible.
  if(game.guideRadius) return {...guide,until:guide.at+game.guideRadius};
  // Advance the untouched route just once. Each candidate press branches
  // from its own snapshot and must still leave a finishable sequence.
  const route=JSON.parse(JSON.stringify(state));
  let until=guide.at;
  for (let ms=40;ms<=320;ms+=40) {
    const at=guide.at+ms/duration;
    if (at>=1) break;
    for (;;) {
      if (updateRound(game,p,route).verdict) return {...guide,until};
      if (p===at) break;
      p=Math.min(at,p+.025);
    }
    if (!latePressWorks(game,route,guide,at)) break;
    until=at;
    // Keep the usual short cue when no replacement will interrupt a tap
    // already in motion. Otherwise give the player another reaction beat.
    // Check each delay in order so a later opening cannot bridge a miss.
    if (ms===160 && (!guide.repeat || !game.retryPlan ||
      game.retryPlan(at,route,guide.after)===undefined)) break;
  }
  return {...guide,until};
}

// Run on a guided tap or when a new window opens, never while drawing. Ordinary
// round states are serializable (the glasses also copy them for help).
// Check intermediate frames so a missed scan or a settled puzzle can end
// before the next proposed action. No host sounds, awards or input are fired.
export function canFinish(game, initial, from, taps, precise=false) {
  const copy = JSON.parse(JSON.stringify(initial));
  let p = from, i = 0;
  const clears = result => result==='win' && i===taps.length && (!precise || game.perfect(p,copy));
  for (;;) {
    const verdict = updateRound(game,p,copy).verdict;
    if (verdict) return clears(verdict);
    if (p === taps[i]) {
      const hit = tapRound(game,p,copy);
      i++;
      if (hit) return clears(hit);
    }
    if (p >= 1) return false;
    p = Math.min(1,p+0.025,taps[i] ?? 1);
  }
}

// A late tap can still work after the diamond passes. The game returns
// undefined while that window stays open, null if no retry remains, or
// a new action, optionally followed by more taps. Rehearse the whole
// sequence before promising a replacement marker. Only retryPlan can
// replace a still unfinished sequence such as lock followed by confirm.
export function renewGuide(game,state,guide,p) {
  if (!guide?.repeat || (guide.remaining?.length && !game.retryPlan)) return guide;
  if (!guide.waiting && (guide.at==null || p<=(guide.until ?? guide.at))) return guide;
  const candidate=(game.retryPlan || game.retryCue)(p,state,guide.after);
  if (candidate===undefined) return guide;
  if (!candidate) return null;
  const margin=50/state.duration, at=candidate.at;
  if (!(at-p>=240/state.duration && at+margin<1)) return null;
  if (![0,-margin,margin].every(d=>canFinish(game,state,p,[at+d,...(candidate.remaining || [])]))) return null;
  return {...candidate,repeat:true,after:guide.after};
}

export function guideAfterTap(game, state, guide, progress, verdict) {
  const editable = guide?.repeat && (game.solved || game.replanOnTap) && game.retryPlan;
  if (verdict || (!guide?.remaining && !editable) || game.endless) return null;
  if (canFinish(game,state,progress,[])) {
    return { at:null, after:progress, text:'先停手，看结果' };
  }
  // Some actions change the next deadline itself. Rehearse from the
  // current position instead of shifting a now obsolete demonstration.
  if (editable && game.replanOnTap) {
    return renewGuide(game,state,{repeat:true,waiting:true,after:progress},progress);
  }
  if (!guide.remaining?.length) return null;
  // Some actions follow a fixed scan. Others start a clock on the first tap.
  // The handheld wakes after the actual press. The pearl spring also
  // restarts on each push. An old cue can still win but miss the flash.
  const shift = progress - guide.at;
  const margin = 50 / state.duration;
  const offsets = state.naps || game.id==='w2-straw' ? [shift,0] : [0,shift];
  for (const delta of shift ? offsets : [0]) {
    const plan = guide.remaining.map(at => at + delta);
    const [at,...remaining] = plan;
    if (at-progress < 240/state.duration || plan[plan.length-1] >= 1) continue;
    if (![0,-margin,margin].every(d => canFinish(game,state,progress,[at+d,...remaining]))) continue;
    const step = guide.step+1;
    return { at, remaining, step, after:progress, text:'第' + step + '下 · 白条到菱形再点' };
  }
  return null;
}

function timeoutVerdict(game, state) {
  return game.timeout(state) ? 'win' : 'lose';
}

// A final crossing can settle a campaign round before the timer runs out.
// Frames and taps must resolve that same instant with the original rules.
function finished(game, progress, state) {
  return !game.endless && progress >= (game.finishAt?.(state) ?? 1);
}

// A normalized clock can round an exact 350 ms hold slightly down.
const held = (p,s) => s.solvedAt!=null && (p-s.solvedAt)*s.duration >= confirmMs-1e-7;

// The next frame and a late press must agree even when the input callback
// arrives first. Use the normal verdict order, including a shorter timeout.
export function settledConfirmation(game,p,s) {
  if(!game.solved || s.solvedAt==null || (!held(p,s) && !finished(game,p,s))) return null;
  return updateRound(game,p,s).verdict;
}

export function updateRound(game, progress, state) {
  const expired = finished(game, progress, state);
  if (game.finishAt) {
    // The gate check advances the route. Read its hint after that change.
    const verdict = expired ? timeoutVerdict(game,state) : game.failed(progress,state) ? 'lose' : null;
    return { hint:game.hint?.(progress,state), verdict };
  }
  const step = expired ? null : game.step?.(progress, state);
  const hint = game.hint?.(progress, state);
  if (step) return { hint, verdict: step };
  if (expired) return { hint, verdict: timeoutVerdict(game, state) };
  if (game.failed?.(progress, state)) return { hint, verdict: 'lose' };
  // Only stable puzzles opt in. Waiting, memory and no-tap tests still run
  // to their normal verdict. Use simulation time so help pauses the hold.
  if (game.solved) {
    if (!game.solved(progress, state)) state.solvedAt = null;
    else if (state.solvedAt == null) state.solvedAt = progress;
    else if (held(progress,state)) return { hint, verdict: 'win' };
  }
  return { hint: game.solved && state.solvedAt != null ? '对了，停手！' : hint, verdict: null };
}

export function tapRound(game, progress, state, receipt) {
  if (finished(game,progress,state)) return timeoutVerdict(game, state);
  const settled=settledConfirmation(game,progress,state);
  if(settled) return settled;
  // Record optional campaign technique before the shared rule changes the tile or scanner.
  game.observeTap?.(progress, state, receipt);
  const verdict = game.tap(progress, state, receipt);
  // Anchor confirmation to the actual repair, even if the next rendered
  // frame has already moved the scanner to a different lamp.
  if (game.solved) state.solvedAt = !verdict && game.solved(progress,state) ? progress : null;
  return verdict;
}

// Count physical touches for the echo and replay, but advance the lesson
// only when the game could act. Never restore an expired marker.
export function playTap(game, progress, state, guide, support) {
  const receipt = { ignored:false };
  const verdict = tapRound(game, progress, state, receipt);
  let next = null;
  if (guide && !verdict) {
    if (!receipt.ignored) next = guideAfterTap(game, state, guide, progress, verdict);
    else if (guide.at == null || (guide.until ?? guide.at) >= progress) next = { ...guide, after:progress };
  }
  if (!verdict && guide?.repeat) {
    // Recompute after a real miss. In particular, an early lantern grab
    // changes the next crossing, while an empty swipe leaves the bubble.
    // A second tap can undo a correct, still editable answer. Keep the
    // planner available during confirmation, even on a no-tap solution.
    if (next && (next.at!=null || ((game.solved || game.replanOnTap) && game.retryPlan))) next.repeat=true;
    else if (!next && !game.replanOnTap) next=renewGuide(game,state,{repeat:true,waiting:true,after:progress},progress);
  }
  if (support && !verdict && !receipt.ignored && ++support.presses===support.after) {
    next=singleReminder(game,state,progress,support);
  }
  return { verdict, guide:next, ignored:receipt.ignored };
}

// Keep only the number of steps reached on a failed attempt. Automatic
// catches (rain) and memory answers do not correspond to presses.
export function missedBeat(game,s) {
  switch(game.id) {
    case 'reality-02': return Number(s.taken.some((v,i)=>v &&
      s.batches.some((n,j)=>i!==j && n+s.batches[i]===s.goal)));
    case 'lamp-blanket': return s.completed;
    case 'retro-02': case 'retro-03': case 'retro-04':
      return Number(s.firstTap!=null || s.pairTiming?.start!=null);
    case 'w2-cart': return Number(s.pushedAt!=null);
    case 'w2-cloth': return Number(s.firstPull!=null);
    case 'w2-straw': return s.hits;
    case 'w2-bag': return s.taps-Number(s.reason==='bag-burst');
    case 'w2-rice': case 'w2-pan': case 'w2-bowls': case 'w2-queue':
    case 'w2-receipt': case 'w2-label': return game.completedSteps(s);
    default: return 0;
  }
}

// On attempts two and three let the player reach the difficult beat
// independently. Use only the NEW layout. A thinner pearl may need fewer
// pushes this time. No opening marker or longer briefing is added here.
export function retrySupport(game,state,misses,done,duration) {
  if(!done || (misses!==1 && misses!==2)) return null;
  const times=game.demo(state);
  if(times.length<2) return null;
  return {after:Math.min(done,times.length-1),presses:0,times,duration};
}

function singleReminder(game,state,p,{after,times,duration}) {
  const plan={at:times[after-1],remaining:times.slice(after),step:after,repeat:true};
  const next=guideAfterTap(game,state,plan,p,null);
  if(!Number.isFinite(next?.at)) return null;
  // The rest of the route proves this press is useful. Only show one
  // marker. Full, renewing assistance still starts on attempt four.
  const timed=timeGuide(game,state,{...next,repeat:true},p,duration);
  return {at:timed.at,until:timed.until,after:p,text:'白条到菱形，再点一下'};
}

export function drawRound(ctx, game, progress, state, presentation) {
  const elapsed = Math.max(0, game.endless ? progress : Math.min(1, progress));
  const preparing = presentation?.cue != null;
  const cue = preparing ? Math.max(0, Math.min(1, presentation.cue)) : 0;
  // On glasses, once only the animation remains, let the player watch it.
  // Re-evaluate from the visible pose so a correction, pause or replay can
  // bring the clock back without storing another piece of round state.
  const watching=!preparing && presentation?.quietTimer && game.handsOff?.(elapsed,state);
  if(watching && presentation.guide) presentation={...presentation,guide:null,coaching:false,focusAt:null};
  if(guideVisible(presentation?.guide,elapsed,presentation?.tappedAt)) {
    const coaching=!preparing && !observationHint(game.id,state,elapsed);
    presentation={...presentation,coaching,focusAt:game.guideRadius?presentation.guide.at:null};
  }
  const paintedHint=preparing && game.prepare
    ? game.prepare(ctx, presentation.reducedMotion ? 0 : cue, !!presentation.focusPlay)
    : game.draw(ctx, elapsed, state, presentation);
  if (game.endless || game.campaignMotor) return paintedHint;
  if (watching) return paintedHint || game.hint?.(elapsed,state);

  // A correct arrangement needs a brief hands-off confirmation. Replace
  // the moving deadline and any remaining tap target with a closing check.
  if (!preparing && game.solved && state.solvedAt != null) {
    // Glasses already show the stop instruction above the corrected
    // object. Remove the deadline instead of drawing a second check.
    if (presentation?.quietTimer) return;
    const hold = Math.min(confirmMs / state.duration, 1 - state.solvedAt);
    const t = presentation?.reducedMotion || hold <= 0 ? 1
      : Math.max(0, Math.min(1, (elapsed - state.solvedAt) / hold));
    const gap = Math.round(132 * (1 - t) ** 2);
    ctx.fillStyle = '#999999';
    ctx.fillRect(22, 86, 139, 1);
    ctx.fillRect(183, 86, 139, 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(22, 85, 139 - gap, 3);
    ctx.fillRect(183 + gap, 85, 139 - gap, 3);
    for (let i = 0; i < 4; i++) ctx.fillRect(166+i, 85+i, 3, 2);
    for (let i = 0; i < 7; i++) ctx.fillRect(169+i, 88-i, 3, 2);
    return;
  }

  // A quiet, centred line gives peripheral time information. Its midpoint
  // stays under the subject throughout preparation, play and retries.
  if(presentation?.centerTimer) {
    // A short manual retry starts on a full clock. A rapid fill and
    // reversal would pull attention away from the first playable pose.
    const filling=preparing && !presentation.stillCue;
    const half=Math.round(150*(filling?cue:1-elapsed));
    if(half>0) {
      ctx.fillStyle=filling?'#999999':'#777777';
      ctx.fillRect(172-half,86,half*2,2);
    }
    return paintedHint;
  }
  const start = 22;
  const remaining = 300 * (preparing ? cue : 1 - elapsed);
  ctx.fillStyle = '#666666';
  ctx.fillRect(start, 87, 300, 1);
  if (!presentation?.quietTimer) for (let mark = 0; mark <= 6; mark++) {
    ctx.fillRect(start + mark * 50, 83, 1, 5);
  }
  if (remaining > 0) {
    ctx.fillStyle = preparing ? '#999999' : presentation?.quietTimer && !presentation.guide &&
      (1-elapsed)*presentation.duration>900 ? '#888888' : '#ffffff';
    ctx.fillRect(start, 85, remaining, 2);
    ctx.fillRect(start + Math.max(0, remaining - 2), 83, Math.min(2, remaining), 5);
  }
  // Stay inside the timer strip so a tap never hides the thing being aimed at.
  const tappedAt = presentation?.tappedAt;
  if (tappedAt != null && !preparing && (!presentation?.quietTimer || presentation.ignored)) {
    const age = (elapsed - tappedAt) * (presentation.duration || state.duration);
    if (age >= 0 && age < 240) {
      const x = start + 300 * (1 - tappedAt);
      // A stationary pause sign means the previous action was still running.
      const spread = 3 + 10 * age / 240;
      ctx.fillStyle = age < 140 ? '#ffffff' : '#999999';
      if (presentation.ignored) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(x - 6, 82, 13, 9);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 4, 83, 3, 7);
        ctx.fillRect(x + 2, 83, 3, 7);
      } else {
        ctx.fillRect(x - spread, 82, 2, 9);
        ctx.fillRect(x + spread, 82, 2, 9);
      }
    }
  }
}
