import { bright, middle, quiet, path, box, rect, circle, drawProp, drawMark } from './catalog-art.js';

const x0 = 78;
const x1 = 290;
const center = 184;
const track = x1 - x0;
const misses = () => false;
const clamp = (value) => Math.max(0, Math.min(1, value));
const near = (value, target, span) => Math.abs(value - target) <= span + 1e-8;
const precision = (state, span) => span - (state.difficulty || 0) * 0.036;
const perfectRatio = 0.35;
const position = (progress, direction = 1) => x0 + (direction === 1 ? progress : 1 - progress) * track;
const choose = (random, count) => Math.floor(random() * count);
const offset = (random) => (random() - 0.5) * 0.072;

function lane(ctx, y = 55) {
  path(ctx, quiet, 2, [x0, y, x1, y]);
  for (let x = x0; x < x1; x += 22) rect(ctx, x, y + 3, 10, 2, quiet);
}

function marker(ctx, x, y, width, lit) {
  const left = x - width;
  const right = x + width;
  const ink = lit ? bright : middle;
  path(ctx, ink, 3, [left + 6, y, left, y, left, y + 42, left + 6, y + 42]);
  path(ctx, ink, 3, [right - 6, y, right, y, right, y + 42, right - 6, y + 42]);
}

function signal(ctx, x, y, yes) {
  if (yes) path(ctx, bright, 4, [x - 11, y, x - 3, y + 9, x + 12, y - 10]);
  else {
    path(ctx, bright, 4, [x - 9, y - 9, x + 9, y + 9]);
    path(ctx, bright, 4, [x + 9, y - 9, x - 9, y + 9]);
  }
}

function trackSlots(ctx, count, active, filled = -1) {
  for (let i = 0; i < count; i++) {
    const x = center + (i - (count - 1) / 2) * 39;
    box(ctx, x - 13, 30, 26, 26, i === active ? bright : quiet);
    if (i === filled) rect(ctx, x - 5, 38, 10, 10, middle);
  }
}

function matchSlot(progress, state) {
  return Math.min(state.order.length - 1, Math.floor(progress * state.order.length));
}

function scanSlot(progress, state) {
  return progress < 0.29 ? -1 : Math.min(state.slots - 1, Math.floor((progress - 0.29) / 0.71 * state.slots));
}

function pulseWindow(progress, state, ordinal) {
  return progress >= state.starts[ordinal] && progress <= state.starts[ordinal] + 0.156 - (state.difficulty || 0) * 0.022;
}

function beatSpan(state) {
  return 0.103 - (state.difficulty || 0) * 0.024;
}

function motionPhase(progress, state) {
  if (!state.bounce) return progress;
  return progress <= 0.57 ? progress / 0.57 : (1 - progress) / 0.43;
}

function meterLevel(progress, state) {
  if (state.form === 0) return progress;
  if (state.form === 2) return progress < 0.62 ? 1 - progress / 0.62 : (progress - 0.62) / 0.38 * 0.68;
  const sweep = progress * state.cycles % 1;
  return 1 - Math.abs(sweep * 2 - 1);
}

const mechanics = {
  catch: {
    hint: '进亮框时点一下',
    create(random, [target, width, direction], profile) {
      const form = profile?.tier;
      return {
        target: target + offset(random),
        width: form === 0 ? Math.max(0.158, width) : width,
        direction: form === 0 ? 1 : form === 1 ? -1 : direction,
        bounce: form === 2,
      };
    },
    draw(ctx, progress, state, prop) {
      const { target, width, direction } = state;
      const x = position(target, direction);
      const phase = motionPhase(progress, state);
      lane(ctx, 59);
      marker(ctx, x, 18, track * precision(state, width), near(phase, target, precision(state, width)));
      rect(ctx, x - 1, 15, 2, 6, bright);
      rect(ctx, x - 1, 60, 2, 5, bright);
      drawProp(ctx, prop, position(phase, direction), 39, 38);
    },
    tap(progress, state) {
      return near(motionPhase(progress, state), state.target, precision(state, state.width)) ? 'win' : 'lose';
    },
    perfect(progress, state) {
      return near(motionPhase(progress, state), state.target, precision(state, state.width) * perfectRatio);
    },
  },
  dial: {
    hint: '指针到亮粗线就点',
    create(random, [target, width, reverse], profile) {
      const form = profile?.tier;
      return {
        target: target + offset(random),
        width: form === 0 ? Math.max(0.165, width) : width,
        reverse: form === undefined ? reverse : form === 1,
        bounce: form === 2,
      };
    },
    draw(ctx, progress, state, prop) {
      const phase = motionPhase(progress, state);
      const point = state.reverse ? 1 - phase : phase;
      const goal = state.reverse ? 1 - state.target : state.target;
      const angle = Math.PI * (1 + point);
      const arc = Math.PI * precision(state, state.width);
      const aim = Math.PI * (1 + goal);
      ctx.lineWidth = 2;
      ctx.strokeStyle = middle;
      ctx.beginPath();
      ctx.arc(center, 66, 52, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.strokeStyle = bright;
      ctx.beginPath();
      ctx.arc(center, 66, 52, aim - arc, aim + arc);
      ctx.stroke();
      path(ctx, bright, 2, [center + 55 * Math.cos(aim), 66 + 55 * Math.sin(aim),
        center + 61 * Math.cos(aim), 66 + 61 * Math.sin(aim)]);
      path(ctx, bright, 3, [center, 66, center + 48 * Math.cos(angle), 66 + 48 * Math.sin(angle)]);
      drawProp(ctx, prop, 98, 49, 35, false);
      circle(ctx, center, 66, 4, middle);
    },
    tap(progress, state) {
      return near(motionPhase(progress, state), state.target, precision(state, state.width)) ? 'win' : 'lose';
    },
    perfect(progress, state) {
      return near(motionPhase(progress, state), state.target, precision(state, state.width) * perfectRatio);
    },
  },
  judge: {
    hint: '见勾就点，见×别点',
    create(random, [reveal, chance]) {
      return { reveal: reveal + offset(random), good: random() < chance };
    },
    draw(ctx, progress, state, prop) {
      drawProp(ctx, prop, 128, 45, 50);
      box(ctx, 186, 17, 74, 56, progress >= state.reveal ? middle : quiet);
      if (progress >= state.reveal) signal(ctx, 223, 45, state.good);
      else rect(ctx, 197, 44, 52 * progress / state.reveal, 3, middle);
    },
    tap(progress, state) {
      return progress >= state.reveal && state.good ? 'win' : 'lose';
    },
    timeout(state) {
      return !state.good;
    },
  },
  pair: {
    hint: '两边图案一样就点',
    create(random, [slots, decoyOffset], profile) {
      if (profile) slots = profile.tier + 2;
      const target = choose(random, 4);
      const slot = 1 + choose(random, slots - 1);
      const order = Array.from({ length: slots }, (_, i) =>
        i === slot ? target : (target + 1 + (i + decoyOffset) % 3) % 4);
      return { target, order, slot };
    },
    draw(ctx, progress, state, prop) {
      const choice = state.order[matchSlot(progress, state)];
      const same = state.target === choice;
      drawProp(ctx, prop, 86, 44, 30, false);
      box(ctx, 121, 21, 43, 46, quiet);
      box(ctx, 207, 21, 43, 46, same ? bright : middle);
      drawMark(ctx, state.target, 142, 44);
      drawMark(ctx, choice, 228, 44);
      rect(ctx, 175, 40, 20, 2, same ? bright : quiet);
      rect(ctx, 175, 47, 20, 2, same ? bright : quiet);
    },
    tap(progress, state) {
      return matchSlot(progress, state) === state.slot ? 'win' : 'lose';
    },
  },
  count: {
    hint: ([, target]) => `数到第${target}次亮起就点`,
    create(random, [total, target]) {
      const drift = random() * 0.04;
      return { starts: Array.from({ length: total }, (_, i) => 0.085 + drift + i * 0.205), target: target - 1 };
    },
    draw(ctx, progress, state, prop) {
      const lit = state.starts.some((_, i) => pulseWindow(progress, state, i));
      drawProp(ctx, prop, center, 43, lit ? 48 : 41, lit);
      if (lit) {
        path(ctx, bright, 3, [center - 30, 29, center - 43, 24]);
        path(ctx, bright, 3, [center + 30, 29, center + 43, 24]);
        path(ctx, middle, 3, [center - 31, 56, center - 45, 60]);
        path(ctx, middle, 3, [center + 31, 56, center + 45, 60]);
      }
    },
    tap(progress, state) {
      return pulseWindow(progress, state, state.target) ? 'win' : 'lose';
    },
  },
  memory: {
    hint: '记住道具那格，亮回去就点',
    create(random, [slots, reveal]) {
      return { slots, target: choose(random, slots), reveal };
    },
    draw(ctx, progress, state, prop) {
      const active = scanSlot(progress, state);
      trackSlots(ctx, state.slots, active);
      if (progress < state.reveal) {
        drawProp(ctx, prop, center + (state.target - (state.slots - 1) / 2) * 39, 43, 31);
      }
    },
    tap(progress, state) {
      return scanSlot(progress, state) === state.target ? 'win' : 'lose';
    },
  },
  combo: {
    hint: ([, , last]) => `指针进每格都点，共${last ? 3 : 2}次`,
    create(random, beats) {
      const drift = offset(random) * 0.45;
      return { beats: beats.map(value => value + drift), completed: 0 };
    },
    draw(ctx, progress, state, prop) {
      lane(ctx, 46);
      for (let i = 0; i < state.beats.length; i++) {
        const x = position(state.beats[i]);
        const width = beatSpan(state) * track;
        marker(ctx, x, 20, width, i === state.completed);
        if (i < state.completed) signal(ctx, x, 41, true);
      }
      const x = position(progress);
      path(ctx, bright, 3, [x, 18, x, 67]);
      drawProp(ctx, prop, x, 14, 23);
    },
    tap(progress, state) {
      if (!near(progress, state.beats[state.completed], beatSpan(state))) return 'lose';
      state.completed++;
      return state.completed === state.beats.length ? 'win' : null;
    },
    failed(progress, state) {
      return progress > state.beats[state.completed] + beatSpan(state);
    },
  },
  meter: {
    hint: '亮柱顶进框时点',
    create(random, [target, width, cycles], profile) {
      const form = profile?.tier;
      const aim = target + offset(random);
      return { target: aim, width: form === 0 ? Math.max(0.18, width) : width, cycles: form === 1 ? 1 : cycles, form };
    },
    draw(ctx, progress, state, prop) {
      const level = meterLevel(progress, state);
      const span = precision(state, state.width);
      const top = 72 - 58 * (state.target + span);
      const h = 2 * span * 58;
      box(ctx, 171, 13, 26, 59, quiet);
      rect(ctx, 175, 72 - level * 58, 18, level * 58, middle);
      drawProp(ctx, prop, 124, 44, 47, false);
      const color = near(level, state.target, span) ? bright : middle;
      path(ctx, color, 3, [166, top, 160, top, 160, top + h, 166, top + h]);
      path(ctx, color, 3, [203, top, 209, top, 209, top + h, 203, top + h]);
      rect(ctx, 158, 72 - state.target * 58, 8, 2, bright);
      rect(ctx, 203, 72 - state.target * 58, 8, 2, bright);
      rect(ctx, 175, 72 - level * 58, 18, 2, bright);
    },
    tap(progress, state) {
      return near(meterLevel(progress, state), state.target, precision(state, state.width)) ? 'win' : 'lose';
    },
    perfect(progress, state) {
      return near(meterLevel(progress, state), state.target, precision(state, state.width) * perfectRatio);
    },
  },
};

export function makeCatalogGame(row) {
  const [id, title, type, prop, params, winLine, loseLine] = row;
  const rule = mechanics[type];
  return {
    id, title, type, prop, params, winLine, loseLine,
    prompt: typeof rule.hint === 'function' ? rule.hint(params) : rule.hint,
    create(random, profile) {
      return rule.create(random, params, profile);
    },
    draw(ctx, progress, state) {
      rule.draw(ctx, clamp(progress), state, prop);
    },
    tap(progress, state) {
      return rule.tap(clamp(progress), state);
    },
    timeout: rule.timeout || misses,
    failed: rule.failed,
    perfect: rule.perfect,
    outcome(ctx, progress, _state, hit) {
      const drift = hit ? progress * 24 : Math.sin(progress * Math.PI * 12) * (1 - progress) * 9;
      drawProp(ctx, prop, center - 33 + drift, 42 - Math.sin(progress * Math.PI) * (hit ? 13 : 3), 53, hit);
      box(ctx, 224, 20, 47, 46, hit ? middle : quiet);
      signal(ctx, 247, 43, hit);
    },
  };
}
