import { bright, middle, quiet, box, circle, path, rect, drawMark, drawProp } from './catalog-art.js';
import { gameData } from './game-data.generated.js';

const stages = {
  1: [0.83],
  2: [0.44, 0.88],
  3: [0.31, 0.60, 0.90],
  4: [0.23, 0.46, 0.68, 0.91],
  5: [0.20, 0.39, 0.57, 0.75, 0.93],
};
const normalDuration = 3400;
const bossDuration = 9600;
export const confirmDelay = 220;
export const latchBounceMs = 300;
export const selectorDwell = 325;
const epsilon = 1e-6;

function choose(random, count) {
  return Math.floor(random() * count);
}

function formTier(profile) {
  if (!profile) return null;
  if ([0, 1, 2].includes(profile.tier)) return profile.tier;
  return Math.max(0, Math.min(2, Math.round((profile.difficulty || 0) * 2)));
}

function roundDuration(state, fallback = normalDuration) {
  return Number.isFinite(state.duration) && state.duration > 0 ? state.duration : fallback;
}

function check(ctx, x, y, color = bright) {
  path(ctx, color, 3, [x - 6, y, x - 1, y + 5, x + 7, y - 5]);
}

function modeBadge(ctx, x, y, index, active) {
  box(ctx, x - 17, y - 15, 34, 30, active ? bright : middle, active ? 3 : 2);
  drawMark(ctx, index, x, y);
}

function makeRoute(random, [baseModes, baseCount, repeats], tier, profile) {
  const modeCount = tier === 0 ? 2 : baseModes;
  const count = tier === 0 ? Math.max(1, baseCount - 2)
    : tier === 1 ? Math.max(2, baseCount - 1)
      : tier === 2 ? Math.min(5, baseCount + 1) : baseCount;
  const requests = [choose(random, modeCount)];
  for (let index = 1; index < count; index++) {
    const previous = requests[index - 1];
    const change = tier === 2 && index === count - 2 ? 0
      : repeats ? choose(random, modeCount) : 1 + choose(random, modeCount - 1);
    requests.push((previous + change) % modeCount);
  }
  const gates = tier === 2 || profile?.roundSeed !== undefined
    ? stages[count].map(gate => gate + (random() - 0.5) * 0.036)
    : stages[count];
  return {
    requests,
    gates,
    modeCount,
    mode: (requests[0] + modeCount - 1) % modeCount,
    completed: 0,
    missed: false,
  };
}

function checkGates(progress, state) {
  while (!state.missed && state.completed < state.gates.length && progress >= state.gates[state.completed]) {
    if (state.mode !== state.requests[state.completed]) state.missed = true;
    else state.completed++;
  }
  return state.missed;
}

function switchMode(progress, state) {
  if (checkGates(progress, state)) return 'lose';
  state.mode = (state.mode + 1) % state.modeCount;
  return null;
}

function routeCleared(state) {
  return !checkGates(1, state);
}

function requestsRow(ctx, progress, state) {
  for (let index = 0; index < state.requests.length; index++) {
    const x = 132 + index * 40;
    modeBadge(ctx, x, 20, state.requests[index], index === state.completed);
    if (index < state.completed) check(ctx, x + 13, 36, middle);
    if (index === state.completed) {
      const start = state.gates[index - 1] || 0;
      const fraction = Math.max(0, Math.min(1, (progress - start) / (state.gates[index] - start)));
      rect(ctx, x - 13, 39, 26 * (1 - fraction), 2, bright);
    }
  }
}

const polarity = {
  prompt: '点一下切换，按上排顺序保持模式',
  instruction(state) {
    if (state.requests.length === 1) return '点一下切换，和上面的图案对上';
    return state.modeCount === 3 ? '单击轮换三条线，照上排逐个接入' : this.prompt;
  },
  create: makeRoute,
  draw(ctx, progress, state, prop) {
    requestsRow(ctx, progress, state);
    drawProp(ctx, prop, 98, 56, 38, true);
    for (let mode = 0; mode < state.modeCount; mode++) {
      const active = mode === state.mode;
      modeBadge(ctx, 159 + mode * 49, 59, mode, active);
      if (active) rect(ctx, 151 + mode * 49, 77, 16, 3, bright);
    }
  },
  tap: switchMode,
  failed: checkGates,
  timeout: routeCleared,
};

const reflection = {
  prompt: '点一下翻到另一轨，逐个穿过亮门',
  instruction(state) {
    return state.gates.length === 1 ? '点一下换轨，让飞船穿过亮门' : this.prompt;
  },
  create: makeRoute,
  draw(ctx, progress, state, prop) {
    const rails = [26, 62];
    const x = 98 + 198 * progress;
    for (const y of rails) path(ctx, quiet, 2, [87, y, 309, y]);
    for (let index = 0; index < state.gates.length; index++) {
      const gateX = 98 + state.gates[index] * 198;
      const gateY = rails[state.requests[index]];
      box(ctx, gateX - 10, gateY - 13, 20, 26, index === state.completed ? bright : middle, 3);
      if (index < state.completed) check(ctx, gateX, gateY, middle);
    }
    circle(ctx, x, rails[1 - state.mode], 6, quiet);
    drawProp(ctx, prop, x, rails[state.mode], 23, true);
  },
  tap: switchMode,
  failed: checkGates,
  timeout: routeCleared,
};

export function levelAt(progress, state) {
  return state.level + (state.charging ? Math.max(0, progress - state.last) * state.rate : 0);
}

export function chargeSpan(state) {
  return state.width - (state.difficulty || 0) * 0.032;
}

// The moon's visible star and its sound share the inner 30% of the band.
export function chargeCentered(progress,state) {
  return Math.abs(levelAt(progress,state)-state.target)<=chargeSpan(state)*.3;
}

function chargeMatches(level, state) {
  return Math.abs(level - state.target) <= chargeSpan(state);
}

function advanceCharge(progress, state) {
  if (!state.chargeTargets || state.chargePhase || progress < state.chargeGate) return;
  if (state.charging || !chargeMatches(state.level, state)) {
    state.chargeMissed = true;
    return;
  }
  state.chargePhase = 1;
  state.target = state.chargeTargets[1];
  state.level = 0;
  state.last = state.chargeGate;
}

const stabilizer = {
  prompt: '点开充能，到框再点关，稳到结束',
  create(random, [target, width, rate, startsOn], tier) {
    const goal = target + (random() - 0.5) * 0.074;
    if (tier === 0) {
      return { target: goal, width: width + 0.032, rate: rate * 0.65, charging: true,
        last: 0, level: goal - 0.30 };
    }
    if (tier === 2) {
      const chargeTargets = [goal * 0.72, goal];
      return { target: chargeTargets[0], width: width + 0.018, rate: rate * 1.48,
        chargeTargets, chargeGate: 0.48, chargePhase: 0, chargeMissed: false,
        charging: false, last: 0, level: 0 };
    }
    const charging = tier === 1 ? false : startsOn;
    return { target: goal, width, rate, charging, last: 0, level: charging ? 0.12 : 0 };
  },
  instruction(state) {
    if (state.chargeTargets) return '两块电池依次充到框内，分别点关';
    return state.tier === 0 ? '电池正在充，进框后点一下关' : this.prompt;
  },
  hint(_progress, state) {
    if (!state.chargeTargets) return this.instruction(state);
    if (!state.charging && chargeMatches(state.level, state)) {
      return state.chargePhase ? '第二块已稳，保持到结束' : '第一块已稳，等第二块';
    }
    return state.chargePhase ? '第二块：点开充能，进框点关' : '第一块：点开充能，进框点关';
  },
  draw(ctx, progress, state, prop) {
    const level = Math.min(1, levelAt(progress, state));
    const top = 72 - 55 * (state.target + chargeSpan(state));
    const height = 110 * chargeSpan(state);
    const steady = !state.charging && chargeMatches(level, state);
    drawProp(ctx, prop, 94, 43, 42, state.charging || steady);
    box(ctx, 160, 15, 35, 57, middle, 2);
    rect(ctx, 165, 72 - level * 55, 25, level * 55, state.charging ? bright : middle);
    path(ctx, bright, 3, [201, top, 210, top, 210, top + height, 201, top + height]);
    if (steady) check(ctx, 252, 45);
    else {
      circle(ctx, 253, 45, 13, state.charging ? bright : quiet, 3);
      path(ctx, middle, 3, [253, 38, 253, 45, 258, 45]);
    }
    if (state.chargeTargets) {
      box(ctx, 240, 66, 14, 11, state.chargePhase ? middle : bright);
      box(ctx, 259, 66, 14, 11, state.chargePhase ? bright : quiet);
      if (state.chargePhase) rect(ctx, 244, 69, 6, 5, middle);
      if (state.chargePhase && steady) rect(ctx, 263, 69, 6, 5, bright);
    }
  },
  tap(progress, state) {
    advanceCharge(progress, state);
    if (state.chargeMissed) return 'lose';
    state.level = levelAt(progress, state);
    state.last = progress;
    if (state.level > state.target + chargeSpan(state)) return 'lose';
    state.charging = !state.charging;
    return null;
  },
  failed(progress, state) {
    advanceCharge(progress, state);
    return Boolean(state.chargeMissed) || levelAt(progress, state) > state.target + chargeSpan(state);
  },
  timeout(state) {
    advanceCharge(1, state);
    return !state.chargeMissed && !state.charging && chargeMatches(state.level, state);
  },
};

function pairAge(progress, state) {
  return state.firstTap === null ? -1 : (progress - state.firstTap) * roundDuration(state);
}

export function pairReady(progress,state) {
  return pairAge(progress,state)>=(state.confirmDelay ?? confirmDelay)-epsilon;
}

function pairing(age) {
  return age >= 0;
}

// Signed milliseconds from opening the eyes. During a nap count up
// towards the next opening. Drawing, input and sound use the same edges.
export const eyesOpenMs = 1250;
export const napMs = 950;
export function handheldBeat(progress, state) {
  const elapsed = pairAge(progress,state) - (state.confirmDelay ?? confirmDelay) + epsilon;
  if (!state.naps || elapsed < 0) return elapsed;
  const period = eyesOpenMs + napMs;
  const phase = elapsed % period;
  return phase < eyesOpenMs ? phase : phase - period;
}

export function handheldAwake(progress, state) {
  return state.completed > 0 || (state.firstTap !== null && handheldBeat(progress,state) >= 0);
}

function pairTap(progress, state, confirm, prime, receipt) {
  const age = pairAge(progress, state);
  if (state.pairTiming) state.pairTiming.taps++;
  if (!pairing(age)) {
    state.firstTap = progress;
    if (prime) prime();
    return null;
  }
  if (!pairReady(progress,state)) {
    // Remember the rejected press for the object and its replay. A boot
    // touch must not spend the disc's separate dark-slot recovery.
    if (state.pairTiming) state.pairTiming.waitAge = age;
    if (receipt && state.pairTiming) receipt.ignored = true;
    return null;
  }
  // Only campaign machines with a precision target keep the accepted pair.
  if (state.pairTiming) {
    state.pairTiming.start = state.firstTap;
    state.pairTiming.elapsed = age;
  }
  state.firstTap = null;
  return confirm(age);
}

function pairLights(ctx, progress, state) {
  const age = pairAge(progress, state);
  const armed = state.preAwake || state.preselected || pairing(age);
  const ready = state.preAwake || state.preselected || age >= (state.confirmDelay ?? confirmDelay);
  box(ctx, 250, 62, 14, 14, armed ? bright : quiet);
  box(ctx, 269, 62, 14, 14, ready ? bright : quiet);
  if (armed) rect(ctx, 252, 66, 10, 6, middle);
  if (ready) rect(ctx, 271, 66, 10, 6, bright);
}

function wakeStep(progress, state) {
  const step = state.ends.findIndex(end => progress < end);
  return step < 0 ? state.ends.length : step;
}

const wake = {
  prompt: '先点唤醒，再点确认，不用抢快',
  create(random, [baseCount], tier, profile) {
    const count = tier === 0 ? 1 : tier === 1 ? Math.max(1, baseCount - 1)
      : tier === 2 ? Math.min(3, baseCount + 1) : baseCount;
    const ends = count === 1 ? [1] : count === 2 ? [0.53, 1] : [0.37, 0.68, 1];
    const state = { ends, completed: 0, firstTap: null, preAwake: tier === 0 };
    if (profile?.roundSeed === undefined) return state;
    if (state.preAwake) return { ...state, propX: 154 + choose(random, 33) };
    const shortestPart = Math.min(...ends.map((end, index) => end - (ends[index - 1] ?? 0))) * roundDuration(profile);
    const variation = Math.min(380, Math.max(0, (shortestPart - confirmDelay) * 0.1));
    return { ...state, confirmDelay: confirmDelay + Math.floor(variation * (0.4 + random() * 0.6)) };
  },
  instruction(state) {
    if (state.preAwake) return '机器已醒，点一下确认';
    return state.ends.length > 1 ? '每组点一下唤醒，等亮再点确认' : this.prompt;
  },
  hint(progress, state) {
    if (state.preAwake) return this.instruction(state);
    if (wakeStep(progress, state) < state.completed) return '本组已确认，等下一组';
    return pairing(pairAge(progress, state)) ? '再点一下确认' : '点一下唤醒，再点一下确认';
  },
  draw(ctx, progress, state, prop) {
    const step = wakeStep(progress, state);
    drawProp(ctx, prop, state.propX ?? 170, 45, 53, state.preAwake || pairing(pairAge(progress, state)) || state.completed > 0);
    for (let index = 0; index < state.ends.length; index++) {
      const x = 126 + index * 37;
      box(ctx, x - 10, 73, 20, 11, index === step ? bright : quiet);
      if (index < state.completed) rect(ctx, x - 5, 76, 10, 4, bright);
    }
    pairLights(ctx, progress, state);
  },
  tap(progress, state, receipt) {
    if (state.preAwake) {
      state.completed = 1;
      return 'win';
    }
    const step = wakeStep(progress, state);
    if (step < state.completed) return null;
    if (step > state.completed) return 'lose';
    if (state.naps && state.firstTap !== null && !handheldAwake(progress,state)) {
      // A sleepy tap costs the clean pair but keeps the pending lesson cue.
      state.pairTiming.taps++;
      if (receipt) receipt.ignored = true;
      return null;
    }
    return pairTap(progress, state, () => {
      state.completed++;
      return state.completed === state.ends.length ? 'win' : null;
    });
  },
  failed(progress, state) {
    return wakeStep(progress, state) > state.completed;
  },
  timeout(state) {
    return state.completed === state.ends.length;
  },
};

export function activeSlot(age, count, dwell = selectorDwell) {
  if (age < confirmDelay - epsilon) return -1;
  return Math.max(0, Math.floor((age - confirmDelay) / dwell)) % count;
}

// Time of the next entry, in the same clock as activeSlot. A partial
// final visit is still a full opportunity to select, even without a centre.
export function nextDisc(elapsed,s) {
  const first=confirmDelay+s.target*s.dwell, lap=s.slots*s.dwell;
  return first+Math.max(0,Math.ceil((elapsed-first)/lap))*lap;
}

const selector = {
  prompt: '第一下启动选槽，第二下选亮框',
  create(random, [baseSlots], tier) {
    const slots = tier === 0 ? 2 : tier === 2 ? 3 : baseSlots;
    const target = choose(random, slots);
    const targets = tier === 2 ? [target, (target + 1 + choose(random, slots - 1)) % slots] : null;
    return { slots, target, targets, selected: 0, preselected: tier === 0,
      firstTap: null, confirmed: false };
  },
  instruction(state) {
    if (state.preselected) return '槽位已选好，点一下确认';
    if (state.targets) return '两次启槽，亮框进目标时再点确认';
    return this.prompt;
  },
  hint(progress, state) {
    if (state.preselected) return this.instruction(state);
    if (pairing(pairAge(progress, state))) return '外亮框到目标时再点';
    return state.selected ? '换第二个槽：点一下启动' : '点一下启动，锁定有图案的槽';
  },
  draw(ctx, progress, state, prop) {
    const active = state.preselected ? state.target : activeSlot(pairAge(progress, state), state.slots, state.dwell);
    for (let index = 0; index < state.slots; index++) {
      const x = 182 + (index - (state.slots - 1) * 0.5) * 52;
      box(ctx, x - 19, 25, 38, 31, index === active ? bright : middle, index === active ? 4 : 2);
      if (index === state.target) drawProp(ctx, prop, x, 40, 26, true);
    }
    pairLights(ctx, progress, state);
    if (state.targets) {
      box(ctx, 125, 68, 14, 9, state.selected ? middle : bright);
      box(ctx, 145, 68, 14, 9, state.selected ? bright : quiet);
      if (state.selected) rect(ctx, 129, 70, 6, 5, middle);
    }
  },
  tap(progress, state, receipt) {
    if (state.preselected) {
      state.confirmed = true;
      return 'win';
    }
    // Only the campaign disc can shrug off one dark selection. Keep
    // the original scan running, including a white edge during the flinch.
    if (state.discKnock!==undefined && state.firstTap!=null && pairReady(progress,state)) {
      const age=pairAge(progress,state);
      if (activeSlot(age,state.slots,state.dwell)!==state.target) {
        const first=state.discKnock==null;
        if (first ? nextDisc(age,state)<(1-state.firstTap)*state.duration-epsilon
                  : age-state.discKnock<latchBounceMs-epsilon) {
          if (first) state.discKnock=age;
          state.pairTiming.taps++;
          if (receipt) receipt.ignored=true;
          return null;
        }
      }
    }
    return pairTap(progress, state, (age) => {
      if (activeSlot(age, state.slots, state.dwell) !== state.target) return 'lose';
      state.selected++;
      if (state.targets && state.selected < state.targets.length) {
        state.target = state.targets[state.selected];
        return null;
      }
      state.confirmed = true;
      return 'win';
    }, null, receipt);
  },
  timeout(state) {
    return state.confirmed;
  },
};

// The deadline itself is already a timeout. Use the same strict
// boundary for the latch, the chime and the last-chance replay.
export function tooLateToConfirm(p,s) {
  return p+(s.confirmDelay??confirmDelay)/s.duration>=1;
}

export function cassetteAt(progress, state) {
  return state.order[Math.min(state.order.length - 1, Math.floor(progress * state.order.length))];
}

function makeCassette(random, slots, avoidTarget, selectableSlots) {
  const target = avoidTarget === undefined ? choose(random, 4) : (avoidTarget + 1 + choose(random, 3)) % 4;
  if (slots === 1) return { target, slot: 0, order: [target] };
  const slot = selectableSlots === undefined ? 1 + choose(random, slots - 2) : choose(random, selectableSlots);
  const order = Array.from({ length: slots }, (_, index) =>
    index === slot ? target : (target + 1 + index % 3) % 4);
  return { target, slot, order };
}

function cassetteSection(progress, state) {
  if (!state.checks) return { index: 0, progress, task: state };
  const scaled = progress * state.checks.length;
  const index = Math.min(state.checks.length - 1, Math.floor(scaled));
  return { index, progress: scaled - index, task: state.checks[index] };
}

const confirm = {
  prompt: '相同图案时点一下锁住，再点确认',
  create(random, [baseSlots], tier, profile) {
    const slots = tier === 0 ? 1 : baseSlots;
    const slotMs = roundDuration(profile) / ((tier === 2 ? 2 : 1) * slots);
    // The last slot must leave time to see the match and confirm after locking.
    const selectableSlots = profile?.roundSeed === undefined ? undefined : slotMs < 650 ? slots - 1 : slots;
    const task = makeCassette(random, slots, undefined, selectableSlots);
    const checks = tier === 2 ? [task, makeCassette(random, slots, task.target, selectableSlots)] : null;
    return { ...task, checks, completed: 0, preselected: tier === 0,
      firstTap: null, locked: null, confirmed: false };
  },
  instruction(state) {
    if (state.preselected) return '同款图案已经锁定，点一下确认';
    return state.checks ? '两轮各锁一次同款图案，再分别确认' : this.prompt;
  },
  hint(progress, state) {
    if (state.preselected) return this.instruction(state);
    if (cassetteSection(progress, state).index < state.completed) return '第一轮确认，等下一轮图案';
    return pairing(pairAge(progress, state)) ? '已锁住图案，再点确认' : '左右相同时点一下锁住';
  },
  draw(ctx, progress, state, prop) {
    const section = cassetteSection(progress, state);
    const armed = state.preselected || pairing(pairAge(progress, state));
    const current = state.preselected || section.index < state.completed
      ? section.task.target : armed ? state.locked : cassetteAt(section.progress, section.task);
    drawProp(ctx, prop, 88, 42, 34, armed);
    modeBadge(ctx, 139, 43, section.task.target, false);
    modeBadge(ctx, 218, 43, current, armed);
    path(ctx, middle, 2, [168, 39, 189, 39]);
    path(ctx, middle, 2, [168, 46, 189, 46]);
    pairLights(ctx, progress, state);
  },
  tap(progress, state, receipt) {
    if (state.preselected) {
      state.confirmed = true;
      return 'win';
    }
    const section = cassetteSection(progress, state);
    if (section.index < state.completed) return null;
    if (section.index > state.completed) return 'lose';
    // Only the illustrated campaign deck has a spring latch. It rejects
    // one mismatch, but never blocks a real match as the next card arrives.
    if (state.springLatch && state.firstTap === null) {
      const mark = cassetteAt(progress,state);
      if (mark !== state.target) {
        if (state.bouncedAt != null && (progress-state.bouncedAt)*state.duration < latchBounceMs-epsilon) {
          if (receipt) receipt.ignored = true;
          return null;
        }
        state.pairTiming.taps++;
        if (state.bouncedAt != null) {
          state.locked = mark;
          return 'lose';
        }
        state.bouncedAt = progress;
        return null;
      }
    }
    return pairTap(progress, state, () => {
      if (state.locked !== section.task.target) return 'lose';
      state.completed++;
      if (state.checks && state.completed < state.checks.length) return null;
      state.confirmed = true;
      return 'win';
    }, () => { state.locked = cassetteAt(section.progress, section.task); }, receipt);
  },
  failed(progress, state) {
    return cassetteSection(progress, state).index > state.completed;
  },
  timeout(state) {
    return state.confirmed;
  },
};

const readyOnly = {
  prompt: '等机器亮勾，点一下确认',
  create(random, [reveal], tier, profile) {
    if (tier === 2) {
      return { reveal: 0.14 + random() * 0.08, warmup: 0.17 + random() * 0.07,
        warmFrom: 0, required: 2, checked: 0, confirmed: false };
    }
    if (tier === 1) {
      return { reveal: null, bootDelay: 0.15 + reveal * 0.16 + random() * 0.06,
        warmFrom: 0, required: 1, checked: 0, confirmed: false };
    }
    return { reveal: tier === 0 ? 0 : reveal + random() * 0.06,
      warmFrom: 0, required: 1, checked: 0, confirmed: false,
      ...(tier === 0 && profile?.roundSeed !== undefined ? { propX: 130 + choose(random, 25) } : {}) };
  },
  instruction(state) {
    if (state.required > 1) return '两台分别亮勾，每台亮后点一次';
    if (state.bootDelay) return '点一下开机，亮勾后再点确认';
    return state.reveal === 0 ? '机器已就绪，点一下确认' : this.prompt;
  },
  hint(progress, state) {
    if (state.bootDelay && state.reveal !== null) {
      return progress >= state.reveal ? '开机成功，点一下确认' : '开机中，等亮勾再点';
    }
    if (state.required === 1) return this.instruction(state);
    if (state.checked === 0) return this.instruction(state);
    return progress >= state.reveal ? '第二台已就绪，点一下确认' : '第一台已确认，等第二台亮勾';
  },
  draw(ctx, progress, state, prop) {
    const ready = state.reveal !== null && progress >= state.reveal;
    drawProp(ctx, prop, state.propX ?? 144, 43, 52, ready);
    box(ctx, 197, 28, 54, 35, ready ? bright : middle, 3);
    if (ready) check(ctx, 224, 45);
    else if (state.reveal !== null) {
      const ratio = Math.max(0, (progress - state.warmFrom) / (state.reveal - state.warmFrom));
      rect(ctx, 203, 43, 42 * ratio, 3, middle);
    }
    if (state.required > 1) {
      box(ctx, 205, 70, 12, 9, state.checked ? middle : bright);
      box(ctx, 226, 70, 12, 9, state.checked ? bright : quiet);
      if (state.checked) rect(ctx, 208, 72, 6, 5, middle);
    }
  },
  tap(progress, state) {
    if (state.reveal === null) {
      state.warmFrom = progress;
      state.reveal = progress + state.bootDelay;
      return null;
    }
    if (progress < state.reveal) return null;
    state.checked++;
    if (state.checked < state.required) {
      state.warmFrom = progress;
      state.reveal = progress + state.warmup;
      return null;
    }
    state.confirmed = true;
    return 'win';
  },
  timeout(state) {
    return state.confirmed;
  },
};

const rules = {
  polarity,
  reflection,
  routing: { ...polarity, prompt: '单击轮换三条线路，按上排顺序接入' },
  stabilizer,
  wake,
  selector,
  confirm,
  readyOnly,
};

const sourceFile = 'content/games/machines.json';
const parameterFields = {
  polarity: ['modes', 'count', 'repeats'],
  reflection: ['modes', 'count', 'repeats'],
  routing: ['modes', 'count', 'repeats'],
  stabilizer: ['target', 'width', 'rate', 'startsOn'],
  wake: ['count'], selector: ['slots'], confirm: ['slots'], readyOnly: ['reveal'],
};

function makeGame({ id, title, type, prop, params, winLine, loseLine }) {
  if (!Object.prototype.hasOwnProperty.call(rules, type)) {
    throw new Error(`${sourceFile}: ${id}: unknown machine mechanic "${type}"`);
  }
  const rule = rules[type];
  const parameters = parameterFields[type].map(field => params[field]);
  return {
    id, title, type, prop, winLine, loseLine,
    prompt: rule.prompt,
    create(random, profile) {
      const tier = formTier(profile);
      const state = rule.create(random, parameters, tier, profile);
      return tier === null ? state : { ...state, tier, difficulty: tier / 2, duration: profile.duration };
    },
    instruction(state) { return rule.instruction?.(state) || rule.prompt; },
    draw(ctx, progress, state) { rule.draw(ctx, progress, state, prop); },
    tap: rule.tap,
    hint: rule.hint ? (progress, state) => rule.hint(progress, state) : undefined,
    failed: rule.failed,
    timeout: rule.timeout,
  };
}


function partAt(progress, count) {
  const index = Math.min(count - 1, Math.floor(progress * count));
  return { index, progress: progress * count - index };
}

function makeBoss({ id, title, winLine, loseLine, definitions }) {
  const chain = definitions.map(definition => makeGame(definition));

  function prepare(state, index) {
    const part = state.parts[index];
    part.state.difficulty = state.difficulty || 0;
    part.state.duration = roundDuration(state, bossDuration) / state.parts.length;
    return part;
  }

  function settle(state, until) {
    while (!state.missed && state.completed < until) {
      const current = state.completed;
      const part = prepare(state, current);
      if (part.won || chain[current].timeout(part.state)) state.completed++;
      else state.missed = true;
    }
    return state.missed;
  }

  return {
    id, title, winLine, loseLine,
    prompt: chain[0].prompt,
    create(random, profile) {
      const tier = formTier(profile);
      const count = tier === 0 ? 2 : chain.length;
      const partProfile = tier === null ? undefined
        : { ...profile, tier, duration: roundDuration(profile, bossDuration) / count };
      const parts = chain.slice(0, count).map(game => ({ state: game.create(random, partProfile), won: false, last: 0 }));
      const state = { parts, missed: false, completed: 0 };
      return tier === null ? state : { ...state, tier, difficulty: tier / 2, duration: profile.duration };
    },
    instruction(state) {
      return chain[0].instruction(state.parts[0].state);
    },
    hint(progress, state) {
      const step = partAt(progress, state.parts.length);
      const part = prepare(state, step.index);
      const game = chain[step.index];
      if (part.won) return '本机确认，准备下一台';
      return game.hint?.(step.progress, part.state) || game.instruction(part.state);
    },
    draw(ctx, progress, state) {
      const step = partAt(progress, state.parts.length);
      const part = prepare(state, step.index);
      chain[step.index].draw(ctx, part.won ? part.last : step.progress, part.state);
      for (let index = 0; index < state.parts.length; index++) {
        const y = 22 + index * 19;
        box(ctx, 326, y, 13, 12, index === step.index ? bright : middle);
        if (index < state.completed || state.parts[index].won) check(ctx, 332, y + 6, middle);
      }
    },
    tap(progress, state) {
      const step = partAt(progress, state.parts.length);
      if (settle(state, step.index)) return 'lose';
      const part = prepare(state, step.index);
      if (part.won) return null;
      const result = chain[step.index].tap(step.progress, part.state);
      if (result === 'lose') return 'lose';
      if (result === 'win') {
        part.won = true;
        part.last = step.progress;
        if (step.index === state.parts.length - 1) {
          settle(state, state.parts.length);
          return 'win';
        }
      }
      return null;
    },
    failed(progress, state) {
      const step = partAt(progress, state.parts.length);
      if (settle(state, step.index)) return true;
      const part = prepare(state, step.index);
      return !part.won && Boolean(chain[step.index].failed?.(step.progress, part.state));
    },
    timeout(state) {
      return !settle(state, state.parts.length);
    },
  };
}

function makeChapter({ games, boss, sprintOnly = [], ...options }) {
  return {
    ...options,
    games: games.map(definition => makeGame(definition)),
    boss: makeBoss(boss),
    sprintOnly: sprintOnly.map(definition => makeGame(definition)),
  };
}

export const machineChapters = Object.fromEntries(Object.entries(gameData.machines)
  .map(([id, definition]) => [id, makeChapter(definition)]));
