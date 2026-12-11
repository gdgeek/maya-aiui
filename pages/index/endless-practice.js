import {lessonDirection} from './endless-lesson.js';

// A disposable branch of the recording. Only the player's presses act on
// it. The page owns the clock, pause, input gestures and original result.
export function createPractice(game, replay, plan, speed = .5) {
  if (!plan) return null;
  const start = replay.leadIn(plan.tick);
  const state = replay.frame(start);
  const descent = game.id === 'endless-descent';
  const choice = replay.frame(plan.tick);
  const direction = lessonDirection(choice);
  const floor = descent && Math.max(choice.floor + 1, replay.frame(replay.end).floor);
  // Match the suggestion's extra safety margin and landing check. A
  // delayed fall or spending a shield must not look like a clean escape.
  const end = plan.until + 18;
  const progress = tick => tick * 1000 / (120 * state.duration);
  // A short clip can begin almost on the turn. Keep the guided pause
  // when there is less than 400 ms to read the moving scene at full speed.
  const canSpeedUp = !plan.tap || plan.tick - start >= 48;
  // A missed unassisted turn gets one closer-to-real-time rehearsal.
  // Keep the original branch and instant of contact at every speed.
  const fast = canSpeedUp && speed===1;
  const middle = canSpeedUp && plan.tap && speed===.75;
  const label = fast ? '原速' : middle ? '0.75 倍速' : '半速';
  const rate = fast ? .12 : middle ? .09 : .06;
  const ready = middle ? 650 : 900, decision = ready + (plan.tick - start) / rate;
  let elapsed = 0, hold = plan.tap && !fast ? (middle ? 200 : 480) : 0;
  let first, presses = 0, reason = '', won = false;
  const nextSpeed = () => won && canSpeedUp ? 1 : fast && plan.tap && reason ? .75 : .5;
  const done = () => won || !!reason;

  function advance(ms) {
    if (done() || !(ms > 0) || !Number.isFinite(ms)) return;
    elapsed += ms;
    // Hold the exact turn briefly, even on a very short
    // approach. Do not spend a second pause if the player already acted.
    const clock = elapsed - Math.min(hold, Math.max(0, elapsed - decision));
    const target = Math.min(end, start + Math.floor((clock - ready) * rate + 1e-7));
    while (state.tick < target && !done()) {
      // Shield protection lasts 48 ticks. Sample often enough to catch a
      // hit even when a single update crosses the entire protection window.
      const next = Math.min(target, state.tick + 24, state.tick < plan.tick ? plan.tick : end);
      // A shield already flashing on the recorded approach is harmless.
      // Once the player takes over, a new hit extends its expiry.
      const shieldUntil = state.tick + (state.invulnerable || 0);
      game.step(progress(next), state);
      if (state.ended) reason = game.endHint(state) || plan.hint;
      else if (state.invulnerable && (state.tick >= plan.tick ||
        (first != null && state.tick + state.invulnerable > shieldUntil))) reason = '这次用了护盾，再试着直接躲开';
      else if (state.tick === end) {
        if (descent && (state.floor < floor || state.y - state.scroll >= 78)) reason = '还没落稳，试着接住下一层';
        else won = true;
      }
    }
  }

  function tap() {
    if (done()) return;
    presses++;
    if (first == null) {
      first = state.tick;
      elapsed = Math.max(ready, elapsed);
      hold = Math.min(hold, Math.max(0, elapsed - decision));
    }
    game.tap(progress(state.tick), state);
  }

  // The glasses sound the cue only on the first visible frame. A skipped
  // window, a hold route or a full-speed attempt must never invite a tap.
  function cue() {
    if (done()) return won ? 'chime' : '';
    return !fast && plan.tap && first == null && elapsed >= decision && state.tick <= plan.tick + 15 ? 'step2' : '';
  }

  function draw(ctx, data) {
    // A miss returns to the actionable picture. Keep the actual trial and
    // its score untouched. Only an open input window gets a white button.
    const picture=reason?choice:state;
    const mark=won?'clear':reason?(plan.tap?'route':'hold'):fast?null:first!=null?'quiet':!plan.tap?'hold':
      elapsed<decision?'wait':cue()==='step2'?'tap':'quiet';
    game.draw(ctx,progress(picture.tick),picture,{avatar:null,focusPlay:true,practice:true,lessonMark:mark,lessonDirection:direction,
      lessonProgress:Math.min(1,elapsed/decision)});
    const hud = {...data, hearts:[], nextAction:'', left:label+'练习 · 不计分', right:'长按退出'};
    if (done()) {
      hud.left = '练习结束 · 不计分';
      hud.right = '单击回成绩 · 长按' + (nextSpeed()===1 ? '练原速' : nextSpeed()===.75 ? '练0.75倍速' : fast || middle ? '练半速' : '再练');
      if (won) hud.title = (fast?'原速也':'') + (descent?'接住了第'+state.floor+'层！':'飞过了上次撞到的地方！');
      else {
        const action = !plan.tap ? '这里先别点' : descent ? (direction==='left'?'这里左转':'这里右转')
          : (direction==='up'?'这里换到上路':'这里换到下路');
        const why = presses>1 ? '点了'+presses+'次' : !plan.tap ? '多点了' : first==null ? '漏了'
          : first<plan.tick ? '早了' : first>plan.tick+15 ? '晚了' : '再试一次';
        hud.title = why+'，'+action;
      }
      hud.prompt = won ? '练习不计分' : reason;
    } else if (fast) {
      hud.title = elapsed < ready ? '准备好，按原速再来' : (descent ? '自己找时机掉头' : '自己找时机换道');
      hud.prompt = game.hint(progress(state.tick), state);
    } else if (first != null) {
      hud.title = descent ? (state.direction > 0 ? '正在向右' : '正在向左') : (state.lane ? '正在下路' : '正在上路');
      hud.prompt = presses > 1 ? '已经点了' + presses + '次，先看路线' : '看接下来的路线，可以先不点';
    } else if (!plan.tap) {
      hud.title = '保持 · 先别点';
      hud.prompt = plan.hint;
    } else if (state.tick > plan.tick + 15) {
      // The example only verifies a short reaction window. A later tap
      // may still work, but the original direction can already be stale.
      hud.title = '慢了一拍，试着自己躲';
      hud.prompt = descent ? '单击掉头，找落脚处' : '单击换道，留意来弹';
    } else {
      const before = elapsed < decision;
      hud.title = before ? '等圆圈变白' : '现在点一下';
      hud.prompt = plan.hint;
    }
    if (!done() && !fast && state.tick >= replay.end) {
      hud.title = '越过上次失误的位置了';
      hud.prompt = descent ? '再看一眼落脚处' : '保持路线，留意来弹';
    }
    // On glasses the sign carries the timing. Keep its legend still at
    // the turn, then leave the route clear until the landing is verified.
    // An empty caption is deliberate, including during full-speed play.
    if (!done()) {
      if (first != null) hud.focus = '';
      else if (fast) hud.focus = elapsed < ready ? '原速练习 · 长按退出' : '';
      else if (!plan.tap) hud.focus = '双竖线，先别点';
      else hud.focus = mark==='quiet' ? '错过白圈，自己躲' : label+' · 圈变白就点';
    }
    return hud;
  }

  return {advance, tap, draw, get cue() { return cue(); }, get nextSpeed() { return nextSpeed(); }, get tick() { return state.tick; }, get done() { return done(); }, get won() { return won; }};
}
