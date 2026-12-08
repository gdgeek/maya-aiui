import { bright, middle, quiet, box, circle, path, rect, drawMark, drawProp } from './catalog-art.js';

const stages = {
  1: [0.83],
  2: [0.44, 0.88],
  3: [0.31, 0.60, 0.90],
  4: [0.23, 0.46, 0.68, 0.91],
  5: [0.20, 0.39, 0.57, 0.75, 0.93],
};
const normalDuration = 3400;
const bossDuration = 9600;
const confirmDelay = 220;
const selectorDwell = 325;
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

function makeRoute(random, [baseModes, baseCount, repeats], tier) {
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
  const gates = tier === 2 ? stages[count].map(gate => gate + (random() - 0.5) * 0.036)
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

function levelAt(progress, state) {
  return state.level + (state.charging ? Math.max(0, progress - state.last) * state.rate : 0);
}

function chargeSpan(state) {
  return state.width - (state.difficulty || 0) * 0.032;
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

function pairing(age) {
  return age >= 0;
}

function pairTap(progress, state, confirm, prime) {
  const age = pairAge(progress, state);
  if (!pairing(age)) {
    state.firstTap = progress;
    if (prime) prime();
    return null;
  }
  if (age < confirmDelay - epsilon) return null;
  state.firstTap = null;
  return confirm(age);
}

function pairLights(ctx, progress, state) {
  const age = pairAge(progress, state);
  const armed = state.preAwake || state.preselected || pairing(age);
  const ready = state.preAwake || state.preselected || age >= confirmDelay;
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
  create(_random, [baseCount], tier) {
    const count = tier === 0 ? 1 : tier === 1 ? Math.max(1, baseCount - 1)
      : tier === 2 ? Math.min(3, baseCount + 1) : baseCount;
    const ends = count === 1 ? [1] : count === 2 ? [0.53, 1] : [0.37, 0.68, 1];
    return { ends, completed: 0, firstTap: null, preAwake: tier === 0 };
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
    drawProp(ctx, prop, 170, 45, 53, state.preAwake || pairing(pairAge(progress, state)) || state.completed > 0);
    for (let index = 0; index < state.ends.length; index++) {
      const x = 126 + index * 37;
      box(ctx, x - 10, 73, 20, 11, index === step ? bright : quiet);
      if (index < state.completed) rect(ctx, x - 5, 76, 10, 4, bright);
    }
    pairLights(ctx, progress, state);
  },
  tap(progress, state) {
    if (state.preAwake) {
      state.completed = 1;
      return 'win';
    }
    const step = wakeStep(progress, state);
    if (step < state.completed) return null;
    if (step > state.completed) return 'lose';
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

function activeSlot(age, count) {
  if (age < confirmDelay - epsilon) return -1;
  return Math.max(0, Math.floor((age - confirmDelay) / selectorDwell)) % count;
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
    const active = state.preselected ? state.target : activeSlot(pairAge(progress, state), state.slots);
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
  tap(progress, state) {
    if (state.preselected) {
      state.confirmed = true;
      return 'win';
    }
    return pairTap(progress, state, (age) => {
      if (activeSlot(age, state.slots) !== state.target) return 'lose';
      state.selected++;
      if (state.targets && state.selected < state.targets.length) {
        state.target = state.targets[state.selected];
        return null;
      }
      state.confirmed = true;
      return 'win';
    });
  },
  timeout(state) {
    return state.confirmed;
  },
};

function cassetteAt(progress, state) {
  return state.order[Math.min(state.order.length - 1, Math.floor(progress * state.order.length))];
}

function makeCassette(random, slots, avoidTarget) {
  const target = avoidTarget === undefined ? choose(random, 4) : (avoidTarget + 1 + choose(random, 3)) % 4;
  if (slots === 1) return { target, slot: 0, order: [target] };
  const slot = 1 + choose(random, slots - 2);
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
  create(random, [baseSlots], tier) {
    const task = makeCassette(random, tier === 0 ? 1 : baseSlots);
    const checks = tier === 2 ? [task, makeCassette(random, baseSlots, task.target)] : null;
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
  tap(progress, state) {
    if (state.preselected) {
      state.confirmed = true;
      return 'win';
    }
    const section = cassetteSection(progress, state);
    if (section.index < state.completed) return null;
    if (section.index > state.completed) return 'lose';
    return pairTap(progress, state, () => {
      if (state.locked !== section.task.target) return 'lose';
      state.completed++;
      if (state.checks && state.completed < state.checks.length) return null;
      state.confirmed = true;
      return 'win';
    }, () => { state.locked = cassetteAt(section.progress, section.task); });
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
  create(random, [reveal], tier) {
    if (tier === 2) {
      return { reveal: 0.14 + random() * 0.08, warmup: 0.17 + random() * 0.07,
        warmFrom: 0, required: 2, checked: 0, confirmed: false };
    }
    if (tier === 1) {
      return { reveal: null, bootDelay: 0.15 + reveal * 0.16 + random() * 0.06,
        warmFrom: 0, required: 1, checked: 0, confirmed: false };
    }
    return { reveal: tier === 0 ? 0 : reveal + random() * 0.06,
      warmFrom: 0, required: 1, checked: 0, confirmed: false };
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
    drawProp(ctx, prop, 144, 43, 52, ready);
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

function makeGame(id, [title, type, prop, parameters, winLine, loseLine]) {
  const rule = rules[type];
  return {
    id, title, type, prop, winLine, loseLine,
    prompt: rule.prompt,
    create(random, profile) {
      const tier = formTier(profile);
      const state = rule.create(random, parameters, tier);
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

const spaceRequests = [
  ['倒换登舱许可', 'polarity', 'ticket', [2, 2, false], '火星今晚准时开门', '门把自己放出去了'],
  ['翻轨送回卫星', 'reflection', 'moon', [2, 2, false], '卫星知道哪边是家', '漂去给云做邻居了'],
  ['换气别关错阀', 'polarity', 'bottle', [2, 2, true], '太空终于不漏风', '气瓶开始吹口哨'],
  ['给月球充到线', 'stabilizer', 'moon', [0.54, 0.15, 1.28, false], '月亮同意亮半盏', '电费扣了一颗星'],
  ['轮换星际车道', 'routing', 'car', [3, 2, false], '挂号车一路绿灯', '停进了隔壁宇宙'],
  ['将快件送上反轨', 'reflection', 'box', [2, 3, false], '月背收到正面快件', '包裹绕地球一圈'],
  ['切出夜班模式', 'polarity', 'star', [2, 3, false], '夜班星准点交接', '星星按了全员提醒'],
  ['把暖舱冻住', 'stabilizer', 'plant', [0.62, 0.14, 1.35, true], '蕨类拒签取暖费', '种子长成了表格'],
  ['替机器人轮三岗', 'routing', 'robot', [3, 2, true], '三岗共用一张工牌', '机器人换到客户位'],
  ['给逃生舱翻面', 'reflection', 'rocket', [2, 3, true], '舱门没开在昨天', '逃生舱逃向茶水间'],
  ['轮换气闸准入', 'polarity', 'key', [2, 3, true], '进门的人不用憋气', '门自己打了个嗝'],
  ['把义体稳到静音', 'stabilizer', 'robot', [0.49, 0.13, 1.4, false], '义体不再自动跳舞', '镜头外还在摇'],
  ['按三路信号换线', 'routing', 'flag', [3, 3, false], '每条线都有候车位', '飞船折叠成椅子'],
  ['翻转失重王冠', 'reflection', 'crown', [2, 3, false], '王冠不再绕头跑', '地球被加冕了'],
  ['切出又切回时区', 'polarity', 'clock', [2, 4, true], '迟到前回来了', '明早被排成昨晚'],
  ['锁住反重力箱', 'stabilizer', 'box', [0.66, 0.14, 1.36, false], '箱子终于肯落地', '天花板签收了'],
  ['给平行星换工位', 'routing', 'star', [3, 3, true], '找到了正经宇宙', '章盖在了影分身上'],
  ['翻轨接住太阳风', 'reflection', 'bolt', [2, 4, false], '已签收，吹乱了轨道', '接住了风扇说明书'],
  ['切换停泊信号', 'polarity', 'ring', [2, 4, false], '跃迁终于不漏风', '停进了上星期'],
  ['冻住恒星温度', 'stabilizer', 'star', [0.70, 0.13, 1.5, true], '星核保温刚刚好', '整个银河变温水'],
  ['给量子芯片改线', 'routing', 'chip', [3, 4, true], '观测前后都能开机', '另一半等你不看'],
  ['翻过四道跃迁门', 'reflection', 'ticket', [2, 4, true], '下站终于不是上站', '全车人退回周二'],
  ['稳住备份大脑', 'stabilizer', 'disk', [0.58, 0.127, 1.52, false], '码鸭记起了密码', '恢复成了售货机'],
  ['轮换星系主控线', 'routing', 'drum', [3, 4, false], '星系跟上了拍子', '一颗星走错了位'],
];

const retroRequests = [
  ['确认开机灯', 'readyOnly', 'chip', [0.28], '这次没用胶布', '只剩壳子能看清'],
  ['唤醒一台小掌机', 'wake', 'chip', [1], '开机就剩一格电', '电池抢先跳了槽'],
  ['确认盘位', 'selector', 'disk', [2], '存档上都是指纹', '磁盘飞到风扇里'],
  ['锁住正品图标', 'confirm', 'ticket', [3], '不用吹也能玩', '卡带里塞了张发票'],
  ['确认对比度', 'readyOnly', 'star', [0.35], '这点确实在亮', '那是鼻尖反光'],
  ['给双机逐台确认', 'wake', 'ring', [2], '隔壁屏幕终于在线', '接到了办公室电饭煲'],
  ['为开机哔声选档', 'selector', 'bell', [2], '终于只哔一声', '哔声说还没起床'],
  ['锁定没吓过人的档', 'confirm', 'ghost', [3], '存档终于有名字', '读出来一篇遗嘱'],
  ['等像素包签收亮灯', 'readyOnly', 'box', [0.49], '一包只有八个点', '最后一点掉地上了'],
  ['分批确认两条鼓轨', 'wake', 'drum', [2], '四拍正好塞进一格', '鼓手抢先换电池'],
  ['把双机线选到空位', 'selector', 'ring', [3], '插头终于认了门', '线越接越像耳机'],
  ['锁定旧卡带编号', 'confirm', 'chip', [4], '主板说看得清楚', '读到了隔壁周报'],
  ['确认播完片头', 'readyOnly', 'bell', [0.56], '三声，今天不重启', '数上了隔壁开门声'],
  ['逐台解锁街机币箱', 'wake', 'ring', [2], '代币一枚没吞', '机器说先买会员'],
  ['从三格挑一枚磁盘', 'selector', 'disk', [3], '真的读出了记录', '读出了舅舅记账'],
  ['锁住像素王冠样式', 'confirm', 'crown', [4], '王冠像素一颗没丢', '戴上的是一格灰'],
  ['确认记分牌补发', 'readyOnly', 'bell', [0.63], '记分牌补发了分', '分数补给了路人'],
  ['给三台机器分别确认', 'wake', 'chip', [3], '三台都肯重新开机', '一台拒绝更新'],
  ['在三槽找出测试格', 'selector', 'box', [3], '这格没有装反', '截图里只剩边框'],
  ['锁住回弹键型号', 'confirm', 'shoe', [4], '最后一键说谢谢', '空格弹到天花板'],
  ['三站确认软盘热线', 'wake', 'disk', [3], '客服答复不必重启', '软盘请你稍后重拨'],
  ['给小喇叭选试音槽', 'selector', 'drum', [3], '邻居听见也没投诉', '小喇叭唱破了音'],
  ['确认掌机充好一格', 'readyOnly', 'bolt', [0.66], '一格够再打一局', '一格变成一口气'],
  ['锁定并确认最高分', 'confirm', 'disk', [4], '关机后数字还在', '满分变成了日期'],
];

function partAt(progress, count) {
  const index = Math.min(count - 1, Math.floor(progress * count));
  return { index, progress: progress * count - index };
}

function makeBoss(id, title, winLine, loseLine, definitions) {
  const chain = definitions.map((definition, index) => makeGame(`${id}-${index + 1}`, definition));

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

function makeChapter(prefix, focus, rows, boss) {
  const games = rows.map((row, index) => makeGame(`${prefix}-${String(index + 1).padStart(2, '0')}`, row));
  return { focus, games, boss };
}

export const machineChapters = {
  sciFi: makeChapter('scifi', '切换', spaceRequests,
    makeBoss('boss-sci-fi', '切换全舱主控！', '每条线路都签了字', '控制台自己换了岗', [
      ['切换进站路线', 'reflection', 'rocket', [2, 2, false]],
      ['轮换舱内总线', 'routing', 'chip', [3, 2, false]],
      ['让动力保持稳定', 'stabilizer', 'bolt', [0.63, 0.14, 1.36, true]],
    ])),
  retro: makeChapter('retro', '确认', retroRequests,
    makeBoss('boss-retro', '确认旧机器！', '旧主机全员愿意开机', '一台机器按了拒绝', [
      ['唤醒第一台', 'wake', 'disk', [1]],
      ['选中第二台盘位', 'selector', 'ring', [2]],
      ['锁定第三台标记', 'confirm', 'chip', [3]],
    ])),
};
