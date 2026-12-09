import { gameData } from './game-data.generated.js';
import { box, bright, circle, drawProp, middle, path, quiet, rect } from './catalog-art.js';

const ground = 63;
const left = 76;
const right = 300;
const clamp = (p) => Math.max(0, Math.min(1, p));
const difficulty = (state) => state.difficulty || 0;
const jitter = (random, radius) => (random() * 2 - 1) * radius;
const xAt = (p, reverse) => left + (right - left) * (reverse ? 1 - clamp(p) : clamp(p));

function formState(profile) {
  if (![0, 1, 2].includes(profile?.tier)) return {};
  return { form: profile.tier, difficulty: profile.difficulty ?? profile.tier / 2, duration: profile.duration };
}

function line(ctx, color, weight, ...points) {
  path(ctx, color, weight, points);
}

function tick(ctx, x, y, color = bright) {
  line(ctx, color, 3, x - 5, y, x - 1, y + 4, x + 6, y - 5);
}

function groundLine(ctx) {
  line(ctx, quiet, 2, left, ground, right, ground);
  for (let x = left + 6; x < right; x += 22) rect(ctx, x, ground + 4, 9, 2, quiet);
}

function obstacle(ctx, x0, x1, height, reverse) {
  const y = ground - height;
  rect(ctx, x0, y, x1 - x0, height, quiet);
  line(ctx, middle, 2, x0, ground, x0, y, x1, y, x1, ground);
  for (let x = x0 + 4; x < x1 - 4; x += 9) {
    line(ctx, middle, 2, x, y + 5, x + (reverse ? -2 : 2), y + 9);
  }
}

function flightTime(state) {
  return state.air - difficulty(state) * 0.035;
}

function altitude(progress, state) {
  if (state.jumpAt === null) return 0;
  const t = clamp((progress - state.jumpAt) / flightTime(state));
  return 4 * state.peak * t * (1 - t);
}

function launchTime(state) {
  const first = state.hurdles[0];
  const last = state.hurdles[state.hurdles.length - 1];
  return (first.at - first.width + last.at + last.width) / 2 - flightTime(state) / 2;
}

function hitsHurdle(progress, state) {
  return state.hurdles.some(({ at, width, height }) => progress >= at - width &&
    (altitude(at - width, state) < height || altitude(Math.min(at + width, progress), state) < height));
}

function jumpInstruction(count) {
  if (count === 1) return '到箭头就点，跳过栏';
  return `到箭头就点，一跳跨${count === 2 ? '双' : '三'}栏`;
}

function hurdleCourse(form, specs) {
  const [first, last] = [specs[0], specs[specs.length - 1]];
  if (form === 0) return [[first[0], 0.049, Math.min(12, first[2])]];
  const middle = (first[0] + last[0]) / 2;
  if (form === 1 && specs.length > 1) return specs;
  if (form === 1) return [[middle - 0.062, 0.030, first[2]], [middle + 0.062, 0.030, 12]];
  if (form === 2) return [
    [middle - 0.098, 0.027, Math.max(14, first[2])],
    [middle, 0.030, Math.max(16, first[2], last[2]) + 3],
    [middle + 0.098, 0.027, Math.max(14, last[2])],
  ];
  return specs;
}

function jump(id, title, prop, reverse, hurdleSpecs, air, peak, winLine, loseLine) {
  return {
    id, title, type: 'move-jump', prop, winLine, loseLine,
    prompt: jumpInstruction(hurdleSpecs.length),
    instruction(state) { return jumpInstruction(state.hurdles.length); },
    create(random, profile) {
      const shift = jitter(random, 0.026);
      const state = formState(profile);
      const course = hurdleCourse(state.form, hurdleSpecs);
      return { ...state, air: state.form === undefined ? air : Math.max(air, state.form === 2 ? 0.58 : 0.49),
        peak, jumpAt: null, hurdles: course.map(([at, width, height]) => ({ at: at + shift, width, height })) };
    },
    draw(ctx, progress, state) {
      groundLine(ctx);
      const backwards = state.form === 0 ? false : state.form === 2 ? !reverse : reverse;
      for (const { at, width, height } of state.hurdles) {
        const x0 = xAt(at - width, backwards);
        const x1 = xAt(at + width, backwards);
        obstacle(ctx, Math.min(x0, x1), Math.max(x0, x1), height, backwards);
      }
      if (state.jumpAt === null) {
        const marker = xAt(launchTime(state), backwards);
        line(ctx, bright, 3, marker - 6, 79, marker, 73, marker + 6, 79);
      }
      const x = xAt(progress, backwards);
      const y = altitude(progress, state);
      if (y > 5) rect(ctx, x - 7, ground - 1, 14, 2, quiet);
      drawProp(ctx, prop, x, 51 - y, 29, true);
    },
    tap(progress, state) {
      if (state.jumpAt === null) state.jumpAt = progress;
      return null;
    },
    failed: hitsHurdle,
    timeout(state) { return !hitsHurdle(1, state); },
    perfect(_progress, state) {
      return state.jumpAt !== null && Math.abs(state.jumpAt - launchTime(state)) <= 0.027;
    },
  };
}

function boostDistance(progress, state) {
  const surge = state.boostAt === null ? 0 : clamp((progress - state.boostAt) / (0.12 + difficulty(state) * 0.045));
  return progress * 0.75 + surge * (state.onStrip ? state.power : 0.025);
}

function drawShutter(ctx, progress, reverse, seal, gate) {
  const gateX = xAt(gate, reverse);
  const gateY = 26 + 33 * clamp((progress - seal + 0.23) / 0.23);
  line(ctx, middle, 2, gateX - 8, 63, gateX - 8, 20, gateX + 8, 20, gateX + 8, 63);
  rect(ctx, gateX - 5, 23, 10, gateY - 23, quiet);
  line(ctx, progress >= seal ? middle : bright, 2, gateX - 6, gateY, gateX + 6, gateY);
}

function hitsShutter(progress, state) {
  return (progress >= state.seal && boostDistance(state.seal, state) < state.gate) ||
    Boolean(state.extraGate && progress >= state.extraGate.seal && boostDistance(state.extraGate.seal, state) < state.extraGate.gate);
}

function dash(id, title, prop, reverse, stripStart, stripEnd, closeAt, power, winLine, loseLine) {
  return {
    id, title, type: 'move-dash', prop, winLine, loseLine, prompt: '跑进亮地带就点冲刺',
    instruction(state) { return state.decoy ? '跳过叉带，进亮带点冲刺' : '跑进亮地带就点冲刺'; },
    create(random, profile) {
      const shift = jitter(random, 0.023);
      const state = formState(profile);
      const seal = closeAt + shift + (state.form === 0 ? 0.045 : 0);
      const start = stripStart + shift - (state.form === 0 ? 0.070 : 0);
      const end = stripEnd + shift + (state.form === 0 ? 0.045 : 0);
      return { ...state, stripStart: start, stripEnd: end, seal, gate: seal * 0.75 + 0.14,
        power, boostAt: null, onStrip: false,
        ...(state.form >= 1 ? { decoy: [0.09 + shift, 0.18 + shift] } : {}),
        ...(state.form === 2 ? { extraGate: { seal: seal - 0.105, gate: (seal - 0.105) * 0.75 + 0.085 } } : {}) };
    },
    draw(ctx, progress, state) {
      groundLine(ctx);
      const backwards = state.form === 0 ? false : state.form === 2 ? !reverse : reverse;
      const a = xAt(state.stripStart * 0.75, backwards);
      const b = xAt((state.stripEnd - difficulty(state) * 0.028) * 0.75, backwards);
      const inStrip = progress >= state.stripStart && progress <= state.stripEnd - difficulty(state) * 0.028;
      const start = Math.min(a, b);
      const end = Math.max(a, b);
      rect(ctx, start, ground + 1, end - start, 8, quiet);
      for (let x = start + 4; x < end - 3; x += 9) {
        line(ctx, inStrip && state.boostAt === null ? bright : middle, 2, x - 2, 70, x + 2, 65);
      }
      if (state.decoy) {
        const [u,v] = state.decoy.map((p) => xAt(p * 0.75, backwards));
        const mid = (u + v) / 2;
        box(ctx, Math.min(u,v), 64, Math.abs(u - v), 9, quiet);
        line(ctx, middle, 2, mid - 3, 65, mid + 3, 71);
        line(ctx, middle, 2, mid + 3, 65, mid - 3, 71);
      }
      if (state.extraGate) drawShutter(ctx, progress, backwards, state.extraGate.seal, state.extraGate.gate);
      drawShutter(ctx, progress, backwards, state.seal, state.gate);
      const x = xAt(boostDistance(progress, state), backwards);
      if (state.onStrip && state.boostAt !== null && progress - state.boostAt < 0.19) {
        const tail = backwards ? 1 : -1;
        line(ctx, bright, 2, x + tail * 17, 47, x + tail * 34, 47);
        line(ctx, middle, 2, x + tail * 20, 54, x + tail * 38, 54);
      }
      drawProp(ctx, prop, x, 50, 29, true);
    },
    tap(progress, state) {
      if (state.boostAt !== null) return null;
      state.boostAt = progress;
      state.onStrip = progress >= state.stripStart && progress <= state.stripEnd - difficulty(state) * 0.028;
      return null;
    },
    failed: hitsShutter,
    timeout(state) { return !hitsShutter(1, state); },
    perfect(_progress, state) {
      const stripMiddle = (state.stripStart + state.stripEnd - difficulty(state) * 0.028) / 2;
      return state.onStrip && Math.abs(state.boostAt - stripMiddle) <= 0.04;
    },
  };
}

function steeringTime(state) {
  return 0.12 + difficulty(state) * 0.035;
}

function laneAt(progress, state) {
  const slide = state.switchedAt === null ? 0 : clamp((progress - state.switchedAt) / steeringTime(state));
  return state.firstLane === 0 ? slide : 1 - slide;
}

function gatedLane(state, index) {
  return index < (state.swapAfter ?? state.gates.length - 1) ? state.firstLane : 1 - state.firstLane;
}

function clearsLane(progress, state, index) {
  const expected = gatedLane(state, index);
  return Math.abs(laneAt(progress, state) - expected) < 0.15;
}

function swapZone(state) {
  const after = state.swapAfter ?? state.gates.length - 1;
  return [state.gates[after - 1] + 0.060, state.gates[after] - steeringTime(state) - 0.100];
}

function withinSwapZone(progress, state) {
  const [start, end] = swapZone(state);
  return progress !== null && progress >= start && progress <= end;
}

function drawSwapZone(ctx, reverse, progress, state) {
  const [start, end] = swapZone(state);
  const a = xAt(start, reverse);
  const b = xAt(end, reverse);
  const x0 = Math.min(a, b);
  const x1 = Math.max(a, b);
  const moving = state.switchedAt === null;
  const ink = withinSwapZone(moving ? progress : state.switchedAt, state) ? bright : middle;
  line(ctx, ink, 2, x0, 40, x0, 48, x1, 48, x1, 40);
  for (let x = x0 + 5; x < x1 - 4; x += 8) line(ctx, ink, 2, x - 2, 45, x + 2, 41);
}

function laneCourse(form, gates) {
  const first = gates[0];
  const last = gates[gates.length - 1];
  if (form === 0) return { gates: [first - 0.020, last + 0.035], swapAfter: 1 };
  const entry = Math.min(0.25, first);
  const second = Math.max(entry + 0.09, Math.min(0.38, last - 0.40));
  if (form === 1) return { gates: [entry, second, last], swapAfter: 2 };
  if (form === 2) {
    const crossing = Math.max(second + 0.42, last - 0.025);
    return { gates: [entry, second, crossing, Math.min(0.945, crossing + 0.115)], swapAfter: 2 };
  }
  return { gates };
}

function laneInstruction(count, mastery) {
  if (mastery) return count === 1 ? '过首门点换道，亮带精准' : '过双门点换道，亮带精准';
  return count === 1 ? '过第一门后点一下换道' : '过前两门再点一下换道';
}

function lanes(id, title, prop, reverse, gates, winLine, loseLine, mastery = false) {
  return {
    id, title, type: 'move-lanes', prop, winLine, loseLine,
    prompt: laneInstruction(gates.length - 1, mastery),
    instruction(state) { return laneInstruction(state.swapAfter ?? state.gates.length - 1, mastery); },
    create(random, profile) {
      const shift = jitter(random, 0.025);
      const state = formState(profile);
      const course = laneCourse(state.form, gates);
      return { ...state, ...course, firstLane: random() < 0.5 ? 0 : 1,
        gates: course.gates.map((p) => p + shift), switchedAt: null };
    },
    draw(ctx, progress, state) {
      line(ctx, quiet, 2, left, 38, right, 38);
      line(ctx, quiet, 2, left, 69, right, 69);
      const backwards = state.form === 0 ? false : state.form === 2 ? !reverse : reverse;
      if (mastery) drawSwapZone(ctx, backwards, progress, state);
      state.gates.forEach((gate, index) => {
        const x = xAt(gate, backwards);
        const target = gatedLane(state, index);
        const openY = 24 + target * 31;
        const closedY = 24 + (1 - target) * 31;
        const color = progress <= gate ? bright : middle;
        line(ctx, color, 3, x - 5, openY - 9, x, openY - 9, x, openY - 4);
        line(ctx, color, 3, x - 5, openY + 9, x, openY + 9, x, openY + 4);
        rect(ctx, x - 2, closedY - 8, 4, 16, middle);
        if (progress >= gate && clearsLane(gate, state, index)) tick(ctx, x - 8, openY);
      });
      drawProp(ctx, prop, xAt(progress, backwards), 24 + laneAt(progress, state) * 31, 25, true);
    },
    tap(progress, state) {
      if (state.switchedAt === null) state.switchedAt = progress;
      return null;
    },
    failed(progress, state) {
      return state.gates.some((gate, index) => progress >= gate && !clearsLane(gate, state, index));
    },
    timeout(state) { return state.gates.every((gate, index) => clearsLane(gate, state, index)); },
    mastery: mastery ? (_progress, state) => withinSwapZone(state.switchedAt, state) : undefined,
  };
}



function beatWindow(state) {
  return state.window - difficulty(state) * 0.016;
}

function diamond(ctx, x, y, radius, color) {
  line(ctx, color, 2, x - radius, y, x, y - radius, x + radius, y, x, y + radius, x - radius, y);
}

function drawPhrase(ctx, count, hits, active, exactBeats) {
  for (let index = 0; index < count; index++) {
    const x = 181 + (index - (count - 1) / 2) * 21;
    if (exactBeats?.[index]) diamond(ctx, x, 73, 5, bright);
    else circle(ctx, x, 73, 5, index === active ? bright : middle, 2);
    if (index < hits) rect(ctx, x - 2, 71, 4, 4, bright);
  }
}

function ringingProp(ctx, prop, x, y, ringing, size = 38) {
  drawProp(ctx, prop, x, y, ringing ? size + 8 : size, ringing);
  if (ringing) {
    circle(ctx, x, y, size / 2 + 11, bright, 2);
    line(ctx, bright, 2, x - size / 2 - 14, y, x - size / 2 - 20, y);
    line(ctx, bright, 2, x + size / 2 + 14, y, x + size / 2 + 20, y);
  }
}

function preciseBeat(error, state) {
  const duration = Number.isFinite(state.duration) && state.duration > 0 ? state.duration : 3200;
  return error <= Math.min(beatWindow(state), 140 / duration) + 1e-10;
}

function rhythmInstruction(kind, side, mastery, form) {
  if (mastery) return `${side === 0 ? '左' : '右'}边亮时点，菱形精准`;
  if (kind === 'answer') return form === 2 ? '左边是提示，右边亮才点' : '左边叫完，右边亮了点';
  if (kind === 'duet') return `只跟${side === 0 ? '左' : '右'}边亮起的拍子点`;
  return '道具每亮一次就点一下';
}

const followPhrases = {
  medium: [[0.27, 0.68], [0.35, 0.76], [0.25, 0.79]],
  expert: [[0.19, 0.41, 0.63, 0.85], [0.22, 0.56, 0.84], [0.19, 0.43, 0.68, 0.88]],
};
const expertReplies = [
  { targets: [0.31, 0.82], falseCall: [0.46, 0.55] },
  { targets: [0.26, 0.78], falseCall: [0.41, 0.52] },
  { targets: [0.36, 0.86], falseCall: [0.47, 0.56] },
];

function rhythmCourse(id, kind, events, side, form) {
  if (form === undefined) return { events, side };
  const phrase = Number(id.slice(-2)) % 3;
  if (kind === 'follow') {
    const times = form === 0 ? [[0.51], [0.56], [0.60]][phrase]
      : followPhrases[form === 1 ? 'medium' : 'expert'][phrase];
    return { events: times.map(at => [at]), side };
  }
  if (kind === 'answer') {
    if (form === 2) {
      const { targets, falseCall } = expertReplies[phrase];
      return { events: targets.map(at => [at]), side, falseCall };
    }
    const times = form === 0 ? [[0.55], [0.61], [0.66]][phrase] : followPhrases.medium[phrase];
    return { events: times.map(at => [at]), side };
  }
  const times = form === 0 ? [0.34, 0.70] : form === 1 ? [0.23, 0.44, 0.65, 0.86] : [0.16, 0.34, 0.52, 0.70, 0.88];
  const answers = form === 0 ? [1, 0] : form === 1 ? [1, 0, 1, 0]
    : [[1, 0, 1, 1, 0], [0, 1, 1, 0, 1], [1, 1, 0, 1, 0]][phrase];
  return { events: times.map((at, index) => [at, answers[index] ? side : 1 - side]), side };
}

function rhythm(id, title, prop, kind, events, window, winLine, loseLine, partner = 'leaf', targetSide = 0, mastery = false) {
  return {
    id, title, type: `beat-${kind}`, prop, winLine, loseLine,
    prompt: rhythmInstruction(kind, targetSide, mastery),
    instruction(state) { return rhythmInstruction(kind, state.targetSide ?? targetSide, mastery, state.form); },
    create(random, profile) {
      const offset = jitter(random, 0.022);
      const state = formState(profile);
      const course = rhythmCourse(id, kind, events, targetSide, state.form);
      const beats = course.events.map((event) => ({ at: event[0] + offset, side: event[1] || 0 }));
      const span = state.form === 0 ? Math.max(window, 0.127)
        : state.form === 1 ? Math.min(window, 0.106) : state.form === 2 ? Math.min(window, 0.103) : window;
      return { ...state, beats, targets: beats.filter((beat) => kind !== 'duet' || beat.side === course.side),
        hit: 0, error: 0, window: span,
        ...(state.form === undefined ? {} : { targetSide: course.side }),
        ...(course.falseCall ? { falseCall: course.falseCall.map(at => at + offset) } : {}),
        ...(mastery ? { exactBeats: [] } : {}) };
    },
    draw(ctx, progress, state) {
      const span = beatWindow(state);
      const active = state.beats.find((beat) => Math.abs(progress - beat.at) <= span);
      const next = state.targets[state.hit];
      if (kind === 'follow') {
        ringingProp(ctx, prop, 179, 34, Boolean(active), 40);
      } else {
        const falseCall = state.falseCall && progress >= state.falseCall[0] && progress <= state.falseCall[1];
        const call = kind === 'answer' && (falseCall || state.targets.some((beat) => progress >= beat.at - 0.19 && progress < beat.at - span));
        const firstLit = kind === 'answer' ? call : active?.side === 0;
        const secondLit = kind === 'answer' ? Boolean(active) : active?.side === 1;
        ringingProp(ctx, prop, 125, 35, firstLit, 36);
        ringingProp(ctx, partner, 235, 35, secondLit, 36);
        if (kind === 'answer') {
          line(ctx, call ? bright : middle, 2, 170, 35, 191, 35, 186, 30);
          line(ctx, call ? bright : middle, 2, 191, 35, 186, 40);
        } else {
          const x = (state.targetSide ?? targetSide) === 0 ? 125 : 235;
          line(ctx, bright, 2, x - 11, 64, x + 11, 64);
        }
      }
      if (mastery && next && preciseBeat(Math.abs(progress - next.at), state)) {
        diamond(ctx, 181, 35, 11, bright);
        rect(ctx, 179, 33, 4, 4, bright);
      }
      drawPhrase(ctx, state.targets.length, state.hit, active && active === next ? state.hit : -1, state.exactBeats);
    },
    tap(progress, state) {
      const beat = state.targets[state.hit];
      if (!beat || Math.abs(progress - beat.at) > beatWindow(state)) return 'lose';
      const error = Math.abs(progress - beat.at);
      if (mastery) state.exactBeats.push(preciseBeat(error, state));
      state.error += error;
      state.hit++;
      return state.hit === state.targets.length ? 'win' : null;
    },
    failed(progress, state) {
      const beat = state.targets[state.hit];
      return Boolean(beat && progress > beat.at + beatWindow(state));
    },
    timeout(state) { return state.hit === state.targets.length; },
    perfect(_progress, state) { return state.hit === state.targets.length && state.error / state.targets.length <= 0.032; },
    mastery: mastery ? (_progress, state) => state.hit === state.targets.length && state.exactBeats.every(Boolean) : undefined,
  };
}



function boss(id, title, winLine, loseLine, stages, variants) {
  function sequence(state) {
    return variants[state.form] || stages;
  }

  function phase(progress, count) {
    const position = clamp(progress) * count;
    const index = Math.min(count - 1, Math.floor(position));
    return { index, progress: position - index };
  }

  function current(state, index) {
    const substate = state.stages[index];
    substate.difficulty = difficulty(state);
    if (Number.isFinite(state.duration) && state.duration > 0) substate.duration = state.duration / state.stages.length;
    return substate;
  }

  function passed(state, index, game) {
    return state.early[index] || game.timeout(current(state, index));
  }

  return {
    id, title, winLine, loseLine, prompt: stages[0].prompt,
    create(random, profile) {
      const state = formState(profile);
      const games = sequence(state);
      const local = state.form === undefined ? undefined : { ...profile, duration: profile.duration / games.length };
      return { ...state, stages: games.map((game) => game.create(random, local)), early: games.map(() => false) };
    },
    instruction(state) {
      const game = sequence(state)[0];
      return game.instruction?.(current(state, 0)) || game.prompt;
    },
    hint(progress, state) {
      const games = sequence(state);
      const step = phase(progress, games.length);
      if (state.early[step.index]) return '本步通过，等下一步';
      const game = games[step.index];
      const part = current(state, step.index);
      return game.hint?.(step.progress, part) || game.instruction?.(part) || game.prompt;
    },
    draw(ctx, progress, state) {
      const games = sequence(state);
      const step = phase(progress, games.length);
      games[step.index].draw(ctx, step.progress, current(state, step.index));
      for (let index = 0; index < games.length; index++) {
        const y = 24 + index * 17;
        box(ctx, 324, y, 12, 10, step.index === index ? bright : middle);
        if ((index < step.index && passed(state, index, games[index])) || state.early[index]) tick(ctx, 330, y + 5);
      }
    },
    tap(progress, state) {
      const games = sequence(state);
      const step = phase(progress, games.length);
      if (state.early[step.index]) return null;
      if (games.slice(0, step.index).some((game, index) => !passed(state, index, game))) return 'lose';
      const result = games[step.index].tap(step.progress, current(state, step.index));
      if (result === 'lose') return 'lose';
      if (result === 'win') state.early[step.index] = true;
      return null;
    },
    failed(progress, state) {
      const games = sequence(state);
      const step = phase(progress, games.length);
      return games.slice(0, step.index).some((game, index) => !passed(state, index, game)) ||
        (!state.early[step.index] && games[step.index].failed(step.progress, current(state, step.index)));
    },
    timeout(state) { return sequence(state).every((game, index) => passed(state, index, game)); },
  };
}

const dataFile = 'content/games/movement.json';
const movementBuilders = {
  'move-jump': ({ id, title, prop, params, winLine, loseLine }) =>
    jump(id, title, prop, params.reverse, params.hurdles, params.air, params.peak, winLine, loseLine),
  'move-dash': ({ id, title, prop, params, winLine, loseLine }) =>
    dash(id, title, prop, params.reverse, params.stripStart, params.stripEnd, params.closeAt, params.power, winLine, loseLine),
  'move-lanes': ({ id, title, prop, params, winLine, loseLine }) =>
    lanes(id, title, prop, params.reverse, params.gates, winLine, loseLine, params.mastery),
  ...Object.fromEntries(['follow', 'answer', 'duet'].map(kind => [
    `beat-${kind}`,
    ({ id, title, prop, params, winLine, loseLine }) => rhythm(id, title, prop, kind,
      params.events, params.window, winLine, loseLine, params.partner, params.targetSide, params.mastery),
  ])),
};

function invalidConfig(id, reason) {
  throw new Error(`[${dataFile}:${id || '<missing id>'}] ${reason}`);
}

function configString(value, field, id) {
  if (typeof value !== 'string' || !value) invalidConfig(id, `${field} must be a non-empty string`);
}

function buildMovementGame(definition, ids) {
  if (!definition || typeof definition !== 'object' || Array.isArray(definition)) {
    invalidConfig('', 'game definition must be an object');
  }
  const { id, type, params } = definition;
  for (const field of ['id', 'type', 'prop', 'title', 'winLine', 'loseLine']) configString(definition[field], field, id);
  if (ids.has(id)) invalidConfig(id, 'duplicate game ID');
  const build = movementBuilders[type];
  if (typeof build !== 'function') invalidConfig(id, `unknown mechanism ${type}`);
  if (!params || typeof params !== 'object' || Array.isArray(params)) invalidConfig(id, 'params must be an object');
  let game;
  try {
    game = build(definition);
  } catch (error) {
    invalidConfig(id, `invalid ${type} parameters: ${error.message}`);
  }
  ids.add(id);
  return game;
}

function stageReferences(ids, games, bossId, field) {
  if (!Array.isArray(ids) || ids.length === 0) invalidConfig(bossId, `${field} must be a non-empty array of game IDs`);
  return ids.map(id => {
    const game = games.get(id);
    if (!game) invalidConfig(bossId, `${field} references missing game ${String(id)}`);
    return game;
  });
}

// Only definitions live in JSON. The existing factories, drawing functions,
// difficulty transforms and boss sequencing above keep their original code.
export function createMovementChapters(data = gameData.movement) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) invalidConfig('', 'movement data must be an object');
  const ids = new Set();
  return Object.fromEntries(Object.entries(data).map(([chapterId, definition]) => {
    if (!definition || typeof definition !== 'object' || Array.isArray(definition)) invalidConfig(chapterId, 'chapter must be an object');
    configString(definition.focus, 'focus', chapterId);
    if (!Array.isArray(definition.games)) invalidConfig(chapterId, 'games must be an array');
    if (definition.sprintOnly !== undefined && !Array.isArray(definition.sprintOnly)) invalidConfig(chapterId, 'sprintOnly must be an array');
    const games = definition.games.map(game => buildMovementGame(game, ids));
    const sprintOnly = (definition.sprintOnly || []).map(game => buildMovementGame(game, ids));
    const byId = new Map([...games, ...sprintOnly].map(game => [game.id, game]));
    const specification = definition.boss;
    if (!specification || typeof specification !== 'object') invalidConfig(chapterId, 'boss must be an object');
    for (const field of ['id', 'title', 'winLine', 'loseLine']) configString(specification[field], `boss.${field}`, specification.id);
    if (ids.has(specification.id)) invalidConfig(specification.id, 'duplicate boss ID');
    ids.add(specification.id);
    const stages = stageReferences(specification.stages, byId, specification.id, 'stages');
    if (specification.variants !== undefined && !Array.isArray(specification.variants)) invalidConfig(specification.id, 'variants must be an array');
    const variants = (specification.variants || []).map((group, index) =>
      stageReferences(group, byId, specification.id, `variants[${index}]`));
    const chapter = {
      focus: definition.focus, games, sprintOnly,
      boss: boss(specification.id, specification.title, specification.winLine, specification.loseLine, stages, variants),
    };
    for (const field of ['minDuration', 'bossMinDuration']) {
      if (definition[field] === undefined) continue;
      if (!Number.isFinite(definition[field]) || definition[field] <= 0) invalidConfig(chapterId, `${field} must be a positive number`);
      chapter[field] = definition[field];
    }
    return [chapterId, chapter];
  }));
}

export const movementChapters = createMovementChapters();
