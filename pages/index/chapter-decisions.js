import { bright, middle, quiet, path, box, rect, circle, drawProp, drawMark } from './catalog-art.js';

const MIDDLE_X = 185;
const mix = (random, size) => Math.min(size - 1, Math.floor(random() * size));
const equal = (first, second) => first.every((value, index) => value === second[index]);
const centers = (size) => Array.from({ length: size }, (_, index) => MIDDLE_X + (index - (size - 1) / 2) * 47);
const copy = (items, reverse) => reverse ? [...items].reverse() : [...items];
const tierOf = profile => profile?.tier ?? 0;

function check(ctx, x, y, correct = true) {
  if (correct) path(ctx, bright, 3, [x - 6, y, x - 1, y + 6, x + 8, y - 7]);
  else {
    path(ctx, middle, 3, [x - 6, y - 6, x + 6, y + 6]);
    path(ctx, middle, 3, [x + 6, y - 6, x - 6, y + 6]);
  }
}

function compareSign(ctx, x, y, inverse) {
  rect(ctx, x - 8, y - 4, 16, 2, middle);
  rect(ctx, x - 8, y + 4, 16, 2, middle);
  if (inverse) path(ctx, bright, 2, [x - 7, y + 9, x + 7, y - 8]);
}

function slot(progress, open, duration, count) {
  if (progress < open) return -1;
  return Math.min(count - 1, Math.floor((progress - open) / duration * count));
}

function badge(ctx, value, x, y, active = false) {
  box(ctx, x - 18, y - 17, 36, 34, active ? bright : middle, active ? 3 : 1);
  drawMark(ctx, value, x, y);
}

function lineHint(ctx, progress, end, x = 136, y = 69) {
  rect(ctx, x, y, 100, 2, quiet);
  rect(ctx, x, y, Math.min(1, progress / end) * 100, 2, middle);
}

function panel(ctx, x, y, marked, active = false) {
  box(ctx, x - 17, y - 11, 34, 22, active ? bright : quiet, active ? 3 : 1);
  if (marked) rect(ctx, x - 8, y - 5, 16, 10, middle);
  else rect(ctx, x - 7, y, 14, 2, quiet);
}

function pointer(ctx, x, y) {
  path(ctx, bright, 3, [x - 5, y + 5, x, y, x + 5, y + 5]);
}

function reverseSign(ctx, x, y) {
  path(ctx, bright, 2, [x + 13, y, x - 13, y, x - 8, y - 5]);
  path(ctx, bright, 2, [x - 13, y, x - 8, y + 5]);
}

function sealPair(random, inverse, truth) {
  const left = mix(random, 4);
  const same = truth !== inverse;
  const right = same ? left : (left + 1 + mix(random, 3)) % 4;
  return { left, right, truth };
}

function informationState(random, inverse, reveal, decisive = false) {
  return { ...sealPair(random, inverse, decisive || random() < 0.56), inverse, reveal };
}

function drawSealPair(ctx, pair, x, y, ready, inverse) {
  for (const [offset, mark] of [[-13, pair.left], [13, pair.right]]) {
    box(ctx, x + offset - 11, y - 15, 22, 30, ready ? middle : quiet, 1);
    if (ready) drawMark(ctx, mark, x + offset, y);
  }
  compareSign(ctx, x, y + 23, inverse);
}

function seal(meta, [inverse = false, reveal = 0.21, decisive = false]) {
  const prompt = inverse ? '两个印章不同才点' : '两个印章一样才点';
  return {
    ...meta, type: 'strange-seal', prompt,
    create(random, profile) {
      const tier = tierOf(profile);
      if (!tier) return informationState(random, inverse, profile ? Math.min(reveal, 0.18) : reveal, decisive);
      const truth = decisive || random() < 0.57;
      const count = tier + 1;
      const satisfied = truth ? 2 + mix(random, count - 1) : mix(random, 2);
      const offset = mix(random, count);
      const pairs = Array.from({ length: count }, (_, index) => sealPair(random, inverse, (index + offset) % count < satisfied));
      return { tier, pairs, truth, inverse, reveal: reveal + 0.025 };
    },
    instruction(state) {
      if (!state.tier) return prompt;
      const rule = state.inverse ? '不同' : '同印';
      return state.tier === 1 ? `两组都${rule}才点` : `至少两组${rule}才点`;
    },
    draw(ctx, progress, state) {
      const ready = progress >= state.reveal;
      if (state.pairs) {
        const points = state.tier === 1 ? [154, 238] : [131, 203, 275];
        for (const [index, pair] of state.pairs.entries()) drawSealPair(ctx, pair, points[index], 36, ready, state.inverse);
        if (!ready) lineHint(ctx, progress, state.reveal, 150, 77);
        return;
      }
      drawProp(ctx, meta.prop, 94, 44, 30, ready);
      if (ready) {
        badge(ctx, state.left, 150, 43);
        badge(ctx, state.right, 241, 43);
      } else {
        box(ctx, 132, 26, 36, 34, quiet);
        box(ctx, 223, 26, 36, 34, quiet);
        lineHint(ctx, progress, state.reveal, 145);
      }
      compareSign(ctx, 196, 43, state.inverse);
    },
    tap(progress, state) { return progress >= state.reveal && state.truth ? 'win' : 'lose'; },
    timeout(state) { return !state.truth; },
  };
}

function shadow(meta, [count = 3, inverse = false]) {
  const prompt = inverse ? '没有脚下影子的才点' : '脚下有影子的才点';
  return {
    ...meta, type: 'strange-shadow', prompt,
    create(random, profile) {
      const tier = tierOf(profile);
      if (!tier) {
        const size = profile ? 3 : count;
        const target = mix(random, size);
        return { count: size, target, targets: [target], completed: 0, inverse };
      }
      const size = tier === 2 ? 4 : count;
      const offset = mix(random, size);
      const signs = Array.from({ length: size }, (_, index) => {
        const row = (index + offset) % size;
        const valid = row < tier;
        return { shade: (valid || row === tier) !== inverse, stamp: valid || row === tier + 1 };
      });
      const targets = signs.flatMap((sign, index) => sign.shade !== inverse && sign.stamp ? [index] : []);
      return { tier, count: size, target: targets[0], targets, completed: 0, inverse, signs };
    },
    instruction(state) {
      if (!state.tier) return prompt;
      const clue = state.inverse ? '无影有章' : '有影有章';
      return state.tier === 1 ? `亮框里${clue}才点` : `两件${clue}，各点一次`;
    },
    draw(ctx, progress, state) {
      const active = slot(progress, 0.08, 0.92, state.count);
      const line = centers(state.count);
      for (let index = 0; index < line.length; index++) {
        const x = line[index];
        box(ctx, x - 19, 18, 38, 49, index === active ? bright : quiet, index === active ? 3 : 1);
        drawProp(ctx, meta.prop, x, 39, 27, index === active);
        if (index === active || state.signs) {
          const traced = state.signs?.[index].shade ?? ((index === state.target) !== state.inverse);
          if (traced) rect(ctx, x - 10, 55, 20, 4, bright);
          else path(ctx, quiet, 1, [x - 10, 61, x + 10, 61]);
          if (state.signs?.[index].stamp) circle(ctx, x + 12, 24, 3, middle, 2);
        }
        if (state.targets.slice(0, state.completed).includes(index)) check(ctx, x, 76);
        else if (index === active) pointer(ctx, x, 70);
      }
    },
    tap(progress, state) {
      if (slot(progress, 0.08, 0.92, state.count) !== state.targets[state.completed]) return 'lose';
      state.completed++;
      return state.completed === state.targets.length ? 'win' : null;
    },
    timeout() { return false; },
  };
}

function isNear(progress, target, span) {
  return Math.abs(progress - target) <= span;
}

function steady(meta, [goal = 0.69, width = 0.11, fake = 0.27, twoDecoys = false]) {
  const prompt = '等双边亮框再点，单边是假';
  const span = (state) => state.width - (state.difficulty || 0) * 0.018;
  return {
    ...meta, type: 'strange-steady', prompt,
    create(random, profile) {
      const tier = tierOf(profile);
      const center = goal + (random() - 0.5) * 0.03;
      const windowCenters = tier === 2 ? [0.30 + random() * 0.035, Math.max(0.69, center)] : [center];
      const actualWidth = profile && tier === 0 ? Math.max(width, 0.14) : width;
      const secondFake = center - actualWidth - 0.095;
      const decoys = tier === 2 ? [0.52] : twoDecoys || (profile && tier === 1 && secondFake - fake > 0.12)
        ? [fake, secondFake] : [fake];
      return { tier, center, width: actualWidth, completed: 0, windowCenters, decoys };
    },
    instruction(state) {
      if (state.tier === 2) return '只有勾是真信号，亮两次各点';
      return state.tier === 1 ? '双边亮框也会假，见勾才点' : prompt;
    },
    draw(ctx, progress, state) {
      const valid = state.completed < state.windowCenters.length && isNear(progress, state.windowCenters[state.completed], span(state));
      const echo = state.decoys.some(point => isNear(progress, point, state.tier === 2 ? 0.04 : 0.065));
      const hue = valid || echo ? bright : quiet;
      drawProp(ctx, meta.prop, 193, 42, 44, valid || echo);
      path(ctx, hue, 4, [174, 18, 157, 18, 157, 65, 174, 65]);
      path(ctx, valid || (state.tier > 0 && echo) ? bright : quiet, 4, [212, 18, 229, 18, 229, 65, 212, 65]);
      if (valid || (state.tier > 0 && echo)) check(ctx, 260, 41, valid);
      if (state.tier === 2) {
        for (let index = 0; index < 2; index++) {
          const x = 256 + index * 13;
          box(ctx, x, 58, 8, 8, middle, 1);
          if (index < state.completed) rect(ctx, x + 2, 60, 4, 4, bright);
        }
      }
      lineHint(ctx, progress, 1, 142, 73);
    },
    tap(progress, state) {
      if (!isNear(progress, state.windowCenters[state.completed], span(state))) return 'lose';
      state.completed++;
      return state.completed === state.windowCenters.length ? 'win' : null;
    },
    failed(progress, state) {
      return state.tier === 2 && progress > state.windowCenters[state.completed] + span(state);
    },
    perfect(progress, state) { return state.windowCenters.some(center => isNear(progress, center, span(state) * 0.33)); },
    timeout() { return false; },
  };
}

function vote(meta, [inverse = false, reveal = 0.28, mustChange = false]) {
  const prompt = inverse ? '不同算真，点可切换勾叉' : '同印算真，点可切换勾叉';
  return {
    ...meta, type: 'strange-vote', prompt,
    create(random, profile) {
      const tier = tierOf(profile);
      if (!tier) {
        const info = informationState(random, inverse, profile ? Math.min(reveal, 0.23) : reveal);
        return { ...info, decision: mustChange ? !info.truth : random() < 0.5 };
      }
      const count = tier + 1;
      const truthCount = mix(random, count + 1);
      const offset = mix(random, count);
      const pairs = Array.from({ length: count }, (_, index) => sealPair(random, inverse, (index + offset) % count < truthCount));
      const wrong = mix(random, count);
      const decisions = pairs.map((pair, index) => wrong === index ? !pair.truth : random() < 0.5);
      const prediction = (truthCount + 1 + mix(random, count)) % (count + 1);
      return { tier, pairs, truthCount, decisions, prediction, inverse, reveal };
    },
    instruction(state) {
      if (!state.tier) return prompt;
      const rule = state.inverse ? '不同' : '同印';
      return state.tier === 1 ? `${rule}算真，亮框切换勾叉` : `数${rule}组数，点一下加一格`;
    },
    draw(ctx, progress, state) {
      if (state.pairs) {
        const points = state.tier === 1 ? [154, 238] : [131, 203, 275];
        const ready = progress >= state.reveal;
        const active = slot(progress, state.reveal, 1 - state.reveal, points.length);
        for (const [index, pair] of state.pairs.entries()) {
          const x = points[index];
          drawSealPair(ctx, pair, x, 28, ready, state.inverse);
          if (state.tier === 1) {
            box(ctx, x - 14, 61, 28, 23, index === active ? bright : quiet, index === active ? 2 : 1);
            check(ctx, x, 72, state.decisions[index]);
          }
        }
        if (state.tier === 2) {
          for (let index = 0; index < points.length; index++) {
            const x = 173 + index * 24;
            box(ctx, x, 65, 17, 15, bright, 1);
            if (index < state.prediction) rect(ctx, x + 3, 68, 11, 9, middle);
          }
        }
        return;
      }
      drawProp(ctx, meta.prop, 90, 43, 26, false);
      if (progress >= state.reveal) {
        badge(ctx, state.left, 136, 43);
        badge(ctx, state.right, 205, 43);
      } else {
        box(ctx, 118, 26, 36, 34, quiet);
        box(ctx, 187, 26, 36, 34, quiet);
      }
      compareSign(ctx, 171, 43, state.inverse);
      box(ctx, 250, 22, 43, 42, bright);
      check(ctx, 272, 42, state.decision);
      lineHint(ctx, progress, 1, 123, 71);
    },
    tap(progress, state) {
      if (progress < state.reveal) return null;
      if (state.tier === 2) state.prediction = (state.prediction + 1) % (state.pairs.length + 1);
      else if (state.tier === 1) {
        const index = slot(progress, state.reveal, 1 - state.reveal, state.pairs.length);
        state.decisions[index] = !state.decisions[index];
      } else state.decision = !state.decision;
      return null;
    },
    timeout(state) {
      if (state.tier === 2) return state.prediction === state.truthCount;
      if (state.tier === 1) return state.pairs.every((pair, index) => state.decisions[index] === pair.truth);
      return state.decision === state.truth;
    },
  };
}

function position(meta, [size = 3, reveal = 0.28, backward = false]) {
  const prompt = backward ? '记住道具，亮框倒扫到原格就点' : '记住道具，亮框扫回原格就点';
  function highlighted(progress, state) {
    const index = slot(progress, state.open, 1 - state.open, state.size);
    return index < 0 ? -1 : state.backward ? state.size - 1 - index : index;
  }
  return {
    ...meta, type: 'iq-position', prompt,
    create(random, profile) {
      const tier = tierOf(profile);
      const columns = profile ? (tier ? 4 : 3) : size;
      const glimpse = profile && !tier ? Math.max(reveal, 0.34) : reveal;
      const shown = mix(random, columns);
      const target = tier === 1 ? columns - 1 - shown : shown;
      const displayed = tier === 2 ? [shown, (shown + 1 + mix(random, columns - 1)) % columns] : [shown];
      const targets = tier === 2 ? [...displayed].sort((a, b) => backward ? b - a : a - b) : [target];
      return { tier, target, targets, displayed, completed: 0, size: columns, reveal: glimpse, open: glimpse + 0.085, backward };
    },
    instruction(state) {
      if (state.tier === 1) return '记住道具，亮框到镜像格就点';
      return state.tier === 2 ? '记住两格，亮框扫到各点一次' : prompt;
    },
    draw(ctx, progress, state) {
      const active = highlighted(progress, state);
      for (const [index, x] of centers(state.size).entries()) {
        box(ctx, x - 18, 24, 36, 38, active === index ? bright : quiet, active === index ? 3 : 1);
        if (progress < state.reveal && state.displayed.includes(index)) drawProp(ctx, meta.prop, x, 43, 30);
        if (state.targets.slice(0, state.completed).includes(index)) check(ctx, x, 42);
        else if (active === index) pointer(ctx, x, 67);
      }
      if (state.backward || state.tier === 1) reverseSign(ctx, 298, 43);
      if (progress < state.reveal) lineHint(ctx, progress, state.reveal, 133, 71);
    },
    tap(progress, state) {
      if (highlighted(progress, state) !== state.targets[state.completed]) return 'lose';
      state.completed++;
      return state.completed === state.targets.length ? 'win' : null;
    },
    timeout() { return false; },
  };
}

function stencil(meta, [size = 3, reveal = 0.30, reverse = false, twoFlips = false]) {
  const prompt = reverse ? '记住上排，点亮框把下排倒过来' : '记住上排，点亮框切换下排';
  return {
    ...meta, type: 'iq-copy', prompt,
    create(random, profile) {
      const tier = tierOf(profile);
      const columns = tier === 2 ? 4 : size;
      const mirrored = profile ? tier === 1 : reverse;
      const glimpse = profile && !tier ? Math.max(reveal, 0.35) : reveal;
      const bits = 1 + mix(random, 2 ** columns - 2);
      const original = Array.from({ length: columns }, (_, index) => Boolean(bits & (1 << index)));
      const expected = tier === 2 ? original.map(value => !value) : copy(original, mirrored);
      const start = mix(random, columns);
      const offsets = profile ? (tier === 2 ? 3 : tier + 1) : twoFlips ? 2 : 1;
      const answer = [...expected];
      for (let index = 0; index < offsets; index++) {
        const flipped = (start + index) % columns;
        answer[flipped] = !answer[flipped];
      }
      return { tier, original, expected, answer, size: columns, reveal: glimpse, open: glimpse + 0.08, reverse: mirrored };
    },
    instruction(state) {
      if (state.tier === 2) return '记住上排，下排的亮暗要对调';
      return state.reverse ? '记住上排，切换下格倒着排列' : '记住上排，点亮框把下排抄对';
    },
    draw(ctx, progress, state) {
      const active = slot(progress, state.open, 1 - state.open, state.size);
      const show = progress < state.reveal;
      drawProp(ctx, meta.prop, 81, 45, 25, show);
      for (const [index, x] of centers(state.size).entries()) {
        panel(ctx, x, 24, show && state.original[index]);
        panel(ctx, x, 57, state.answer[index], active === index);
        if (active === index) pointer(ctx, x, 71);
      }
      if (state.reverse) reverseSign(ctx, 298, 24);
      if (state.tier === 2) {
        panel(ctx, 301, 24, true);
        path(ctx, middle, 2, [301, 37, 301, 45, 297, 41, 301, 45, 305, 41]);
        panel(ctx, 301, 57, false);
      }
    },
    tap(progress, state) {
      const active = slot(progress, state.open, 1 - state.open, state.size);
      if (active >= 0) state.answer[active] = !state.answer[active];
      return null;
    },
    timeout(state) { return equal(state.answer, state.expected); },
  };
}

function sequence(meta, [length = 2, reveal = 0.31, reverse = false]) {
  const prompt = reverse ? '记住顺序，倒着点亮框' : '记住顺序，每轮亮到对应图形就点';
  function scan(progress, state) {
    if (progress < state.open) return { step: -1, option: -1 };
    const scaled = (progress - state.open) / (1 - state.open) * state.length;
    const step = Math.min(state.length - 1, Math.floor(scaled));
    const option = Math.min(state.choices - 1, Math.floor((scaled - step) * state.choices));
    return { step, option };
  }
  return {
    ...meta, type: 'iq-sequence', prompt,
    create(random, profile) {
      const tier = tierOf(profile);
      const steps = tier === 2 && profile.duration >= 2500 ? 3 : length;
      const choices = tier === 2 ? 3 : 2;
      const mirrored = profile ? tier === 1 : reverse;
      const glimpse = profile && !tier ? Math.max(reveal, 0.34) : reveal;
      const original = Array.from({ length: steps }, () => mix(random, choices));
      if (original.every(value => value === original[0]) || (mirrored && original.at(-1) === original[0])) {
        original[steps - 1] = (original[0] + 1) % choices;
      }
      const expected = tier === 2 ? [...original.slice(1), original[0]] : copy(original, mirrored);
      return { tier, original, expected, completed: 0, length: steps, choices, reveal: glimpse, open: glimpse + 0.055, reverse: mirrored };
    },
    instruction(state) {
      if (state.tier === 2) return '把第一项移到最后，每轮照点';
      return state.reverse ? '记住顺序，每轮按倒序点一项' : '记住顺序，每轮照着点一项';
    },
    draw(ctx, progress, state) {
      const current = scan(progress, state);
      const show = progress < state.reveal;
      drawProp(ctx, meta.prop, 92, 48, 28, show);
      for (const [index, x] of centers(state.length).entries()) {
        if (show) badge(ctx, state.original[index], x, 26);
        else if (index < state.completed) check(ctx, x, 22);
        else box(ctx, x - 7, 17, 14, 13, quiet);
      }
      if (state.reverse) reverseSign(ctx, 269, 26);
      if (state.tier === 2) path(ctx, middle, 2, [264, 31, 264, 18, 291, 18, 291, 31, 286, 26, 291, 31, 296, 26]);
      if (!show) {
        for (const [index, x] of centers(state.choices).entries()) {
          badge(ctx, index, x, 57, current.option === index && current.step === state.completed);
        }
      }
    },
    tap(progress, state) {
      const { step, option } = scan(progress, state);
      if (step < 0 || step < state.completed) return null;
      if (step > state.completed || option !== state.expected[step]) return 'lose';
      state.completed++;
      return state.completed === state.length ? 'win' : null;
    },
    failed(progress, state) { return scan(progress, state).step > state.completed; },
    timeout(state) { return state.completed === state.length; },
  };
}

function recallCheck(meta, [length = 2, reveal = 0.27, reverse = false, decisive = false]) {
  const prompt = reverse ? '记住顺序，倒着一样才点' : '记住第一排，重现一样才点';
  return {
    ...meta, type: 'iq-compare', prompt,
    create(random, profile) {
      const tier = tierOf(profile);
      const columns = tier === 2 ? 3 : length;
      const mirrored = profile ? tier === 1 : reverse;
      const glimpse = profile && !tier ? Math.max(reveal, 0.33) : reveal;
      const shown = Array.from({ length: columns }, () => mix(random, 4));
      if (mirrored && shown[0] === shown.at(-1)) shown[columns - 1] = (shown[columns - 1] + 1) % 4;
      const alternate = copy(shown, mirrored);
      const truth = decisive || random() < 0.59;
      const changes = tier === 2 ? (truth ? 1 : 2 * mix(random, 2)) : Number(!truth);
      const firstChange = changes ? mix(random, columns) : 0;
      for (let index = 0; index < changes; index++) {
        const changed = (firstChange + index) % columns;
        alternate[changed] = (alternate[changed] + 1) % 4;
      }
      const checkAt = glimpse + (profile && !tier ? 0.16 : 0.23);
      return { tier, shown, alternate, truth, checkAt, reveal: glimpse, reverse: mirrored };
    },
    instruction(state) {
      if (state.tier === 2) return '记住一排，恰好换了一个才点';
      return state.reverse ? '记住顺序，倒着一样才点' : '记住第一排，重现一样才点';
    },
    draw(ctx, progress, state) {
      const visible = progress < state.reveal ? state.shown : progress >= state.checkAt ? state.alternate : null;
      drawProp(ctx, meta.prop, 92, 43, 29, Boolean(visible));
      for (const [index, x] of centers(state.shown.length).entries()) {
        if (visible) badge(ctx, visible[index], x, 44, progress >= state.checkAt);
        else box(ctx, x - 18, 27, 36, 34, quiet);
      }
      if (state.reverse) reverseSign(ctx, 273, 44);
      rect(ctx, 146, 70, progress >= state.checkAt ? 77 : 30, 2, progress >= state.checkAt ? bright : middle);
    },
    tap(progress, state) { return progress >= state.checkAt && state.truth ? 'win' : 'lose'; },
    timeout(state) { return !state.truth; },
  };
}

function chapterGames(prefix, catalog) {
  return catalog.map(([name, prop, build, parameters, winLine, loseLine], index) =>
    build({ id: prefix + '-' + String(index + 1).padStart(2, '0'), title: name, prop, winLine, loseLine }, parameters));
}

const strange = chapterGames('strange', [
  ['验幽灵工牌', 'ghost', seal, [false, .16], '照片里没人，章没问题', '幽灵还得刷一次脸'],
  ['选有影雨伞', 'umbrella', shadow, [3, false], '伞影一起报了工时', '伞把影子退回厂家'],
  ['等真灯令', 'lamp', steady, [.68, .15, .26], '灯亮两边才算上线', '被考勤灯骗打卡了'],
  ['给空单判真', 'bill', vote, [false, .26, true], '空白是真，要求是假的', '账单自己投了反对票'],
  ['识破隐身帽', 'hat', shadow, [3, true], '真帽子不占头', '帽子和脑袋走散了'],
  ['验反印门票', 'ticket', seal, [true, .20], '反着印反而能进', '票背面还有背面'],
  ['等转正王冠', 'crown', steady, [.66, .13, .27], '王冠准时，国王没来', '王冠多算一颗头'],
  ['真假钥匙表决', 'key', vote, [true, .25, true], '这把钥匙能开例会', '另一把只开茶水间'],
  ['找不落地球', 'ball', shadow, [4, true], '评为不沾地运动员', '它被地板举报'],
  ['核双章香水', 'bottle', seal, [false, .25], '真香写在合格证上', '闻到了需求变更'],
  ['等双亮角锥', 'cone', steady, [.72, .12, .23, true], '路障批准你通行', '安全线单方面横移'],
  ['给软盘翻案', 'disk', vote, [false, .31], '只有旧周报是真的', '周报开始自我复制'],
  ['挑会站的左袜', 'sock', shadow, [4, false], '袜影本月有全勤', '袜子晾在平行世界'],
  ['验反章合同', 'book', seal, [true, .29], '签反才是正确位置', '右手写了左手的错'],
  ['等真出港灯', 'rocket', steady, [.76, .11, .33, true], '火箭准时离开工位', '燃料全被灯消耗了'],
  ['给真星举手', 'star', vote, [true, .33], '假星刚拿完加班费', '天亮了才想投票'],
  ['挑无影绿植', 'plant', shadow, [4, true], '这株不遮同事阳光', '植物投影是实习生'],
  ['验会消失工牌', 'chip', seal, [false, .34], '芯片有影，员工没有', '还没登录就下线了'],
  ['拆掉假警示', 'flag', steady, [.62, .095, .20, true], '红旗申请变成绿灯', '虚惊一次要写周报'],
  ['给飞饼改判', 'burger', vote, [false, .36], '饼在空中签了字', '芝士拒绝回到地面'],
  ['选带尾巴影的猫', 'cat', shadow, [4, false], '猫影抢到了靠窗位', '猫嫌影子不够独立'],
  ['验幽灵出席证', 'ghost', seal, [true, .37], '缺席的人全来齐了', '出席证承认它不在'],
  ['等真假公章分明', 'ring', steady, [.73, .09, .27, true], '本章盖完自动下班', '误签了一份延长班'],
  ['改最后一份判决', 'robot', vote, [true, .39], '机器人结论不加班', '机器人又学会了收到'],
]);

const iq = chapterGames('iq', [
  ['记住王冠哪格', 'crown', position, [3, .32], '王冠归位，国王没来', '王位被工位占了'],
  ['暗抄灯格', 'lamp', stencil, [3, .34, false, false], '照抄成功，原件已灭', '亮灯拍成了黑板'],
  ['复读两声铃', 'bell', sequence, [2, .34, false], '铃声本人同意复读', '第一声是在清嗓子'],
  ['认回旧工牌', 'ticket', recallCheck, [2, .32, false], '过了门，忘了去哪', '记成了昨晚的工牌'],
  ['记钥匙的柜', 'key', position, [4, .30], '钥匙本人没有动', '柜子换了个楼层'],
  ['倒抄影子格', 'ghost', stencil, [3, .32, true, true], '背面抄到了正面', '影子以为被复印了'],
  ['倒放两下鼓', 'drum', sequence, [2, .30, true], '鼓手开始倒着走', '倒放听见要加班'],
  ['辨原版周报', 'book', recallCheck, [2, .29, false], '改动只有文件名', '原件叫最终最终版'],
  ['逆找跑路贝壳', 'shell', position, [4, .28, true], '今日潮汐排班表', '海边没有固定工位'],
  ['记四片茶叶', 'cup', stencil, [4, .30, false, true], '四片都准时落杯', '有一片请假浮着'],
  ['让机器人背三句', 'robot', sequence, [3, .29, false], '机器人背会了人话', '它只记得请静音'],
  ['辨反序邮票', 'ticket', recallCheck, [3, .29, true], '邮票顺利倒着送达', '地址寄回了地址'],
  ['记空礼盒哪格', 'gift', position, [4, .25], '空盒也能寄到付', '有内容的那个退了'],
  ['翻写倒放软盘', 'disk', stencil, [4, .29, true, true], '旧数据照样加班', '周报写到了背面'],
  ['倒唱三声喵', 'cat', sequence, [3, .27, true], '猫检查了你的音高', '被猫判成了乌鸦'],
  ['辨倒档司机', 'car', recallCheck, [3, .26, true], '车退进了对的工位', '司机坐错了自己车'],
  ['找回倒挂雨伞', 'umbrella', position, [4, .23, true], '它只是反着晾干', '连伞架都记错门'],
  ['倒抄停电账单', 'bill', stencil, [4, .26, true, true], '电费也该被倒背', '请把账单重新通电'],
  ['答对三声门铃', 'bell', sequence, [3, .25, false], '三位访客共用一个铃', '审计已经自己进来了'],
  ['核对倒序星图', 'star', recallCheck, [3, .25, true], '星星只是排队倒了', '宇宙拒绝重做截图'],
  ['逆找午睡的猫', 'cat', position, [4, .21, true], '找到猫，忘了午睡', '另一格睡的是客户'],
  ['复写双面电芯', 'chip', stencil, [4, .24, true, true], '电芯记住了充电顺序', '充反了还得写检讨'],
  ['倒点三次暗号', 'key', sequence, [3, .23, true], '门锁承认记性不好', '暗号转成了验证码'],
  ['辨反向审批环', 'ring', recallCheck, [3, .23, true], '最后一圈真的结束', '请倒回到上一圈'],
]);

function bossStage(progress) {
  const index = Math.min(2, Math.floor(progress * 3));
  return { index, progress: progress * 3 - index };
}

function buildBoss(id, title, prop, winLine, loseLine, stages) {
  function localState(state, index) {
    const local = state.stages[index];
    local.difficulty = Math.min(1, (state.difficulty ?? 0) + 0.12);
    return local;
  }
  function settleEarlier(state, index) {
    while (state.completed < index) {
      const step = state.completed;
      if (!stages[step].timeout(localState(state, step))) return false;
      state.completed++;
    }
    return true;
  }
  return {
    id, title, prop, prompt: stages[0].prompt, winLine, loseLine,
    create(random, profile) {
      const localProfile = profile ? { ...profile, duration: profile.duration / stages.length } : undefined;
      return { completed: 0, locks: [1, 1, 1], stages: stages.map(stage => stage.create(random, localProfile)) };
    },
    instruction(state) {
      return stages[0].instruction?.(state.stages[0]) || stages[0].prompt;
    },
    retryHint(state) {
      const index = Math.min(state.completed, stages.length - 1);
      return stages[index].instruction?.(state.stages[index]) || stages[index].prompt;
    },
    hint(p, state) {
      const { index, progress } = bossStage(p);
      if (state.completed > index) return '本步通过，等下一步';
      const stage = stages[index];
      const local = localState(state, index);
      return stage.hint?.(progress, local) || stage.instruction?.(local) || stage.prompt;
    },
    draw(ctx, p, state) {
      const { index, progress } = bossStage(p);
      stages[index].draw(ctx, index < state.completed ? state.locks[index] : progress, localState(state, index));
      for (let step = 0; step < 3; step++) {
        const x = 299 + step * 12;
        box(ctx, x, 12, 8, 8, step === index ? bright : quiet, step === index ? 2 : 1);
        if (step < state.completed) rect(ctx, x + 2, 14, 4, 4, middle);
      }
    },
    tap(p, state) {
      const { index, progress } = bossStage(p);
      if (!settleEarlier(state, index)) return 'lose';
      if (state.completed > index) return null;
      const verdict = stages[index].tap(progress, localState(state, index));
      if (verdict !== 'win') return verdict;
      state.locks[index] = progress;
      state.completed++;
      return state.completed === 3 ? 'win' : null;
    },
    failed(p, state) {
      const { index, progress } = bossStage(p);
      if (!settleEarlier(state, index)) return true;
      return state.completed <= index && Boolean(stages[index].failed?.(progress, localState(state, index)));
    },
    timeout(state) { return settleEarlier(state, 3); },
  };
}

const strangeBoss = buildBoss('boss-strange', '给倒影办入职', 'ghost', '倒影比老板先打卡', '人来了影子没来', [
  seal({ prop: 'ticket' }, [true, .25, true]),
  steady({ prop: 'ghost' }, [.71, .10, .25, true]),
  vote({ prop: 'chip' }, [true, .34, true]),
]);

const iqBoss = buildBoss('boss-iq', '面试倒着答', 'book', '答卷录用了考官', '面试官忘了答案', [
  position({ prop: 'book' }, [4, .31, true]),
  sequence({ prop: 'bell' }, [2, .30, true]),
  recallCheck({ prop: 'robot' }, [3, .28, true]),
]);

export const decisionChapters = {
  strange: { focus: '识破', games: strange, boss: strangeBoss },
  iq: { focus: '记忆', games: iq, boss: iqBoss },
};
