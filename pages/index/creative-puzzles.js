import { bright, middle, quiet, path, box, rect, circle, drawProp } from './catalog-art.js';

const SCAN_START = 0.08;
const elbowPorts = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const batchOrders = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];

function choose(random, count) {
  return Math.floor(random() * count);
}

function scanningCell(progress, cells) {
  if (progress < SCAN_START) return -1;
  return Math.min(cells - 1, Math.floor((progress - SCAN_START) / (1 - SCAN_START) * cells));
}

export function scanEnd(progress,count) {
  return SCAN_START+(scanningCell(progress,count)+1)*(1-SCAN_START)/count;
}

// An already correct coffee order can move on early. The deadline is
// stored on the round so a pause, a replay and a tap see the same cup.
// A last-frame pour used to vanish before the next paint. Keep its
// face through the 440 ms splash and a short look towards the next cup.
// Even repeated changes can borrow only one such beat from cup two.
export function servedAt(p,duration,correct=true) {
  const beat=duration>0?Math.min(.10,540/duration):.08;
  const usual=correct?Math.min(.54,p+.14):.54;
  return Math.max(usual,Math.min(p,.54)+beat);
}
export function orderCell(p,s) {
  if (s.serveAt==null) return scanningCell(p,s.lamps.length);
  return p<SCAN_START ? -1 : p<s.serveAt ? 0 : 1;
}

function cellX(index, count) {
  return 184 + (index - (count - 1) / 2) * (count === 4 ? 47 : 55);
}

function check(ctx, x, y, color = bright) {
  path(ctx, color, 3, [x - 8, y, x - 2, y + 6, x + 9, y - 7]);
}

function drawCell(ctx, x, y, on) {
  box(ctx, x - 15, y - 10, 30, 20, on ? middle : quiet);
  if (on) rect(ctx, x - 6, y - 5, 12, 10, bright);
  else path(ctx, quiet, 2, [x - 5, y, x + 5, y]);
}

function drawUnitRow(ctx, start, y, count, color) {
  for (let index = 0; index < count; index++) rect(ctx, start + index * 12, y, 8, 8, color);
}

function formOptions(type, options, random, tier) {
  if (tier === undefined) return options;
  if (type === 'elbow') return { turns: tier + 1 };
  if (type === 'stencil') return { cells: tier + 2, changes: tier + 1 };

  const alternate = (options.goal ?? 3) % 2;
  const goal = [2 + alternate, 4 + alternate, 7 + alternate][tier];
  const batches = [
    [goal, goal - 1],
    [2, goal - 2, alternate ? 4 : 3],
    alternate ? [2, 3, 3, 4] : [1, 3, 3, 2],
  ][tier];
  const start = choose(random, batches.length);
  return { goal, batches: [...batches.slice(start), ...batches.slice(0, start)] };
}

const puzzles = {
  elbow: {
    prompt: '点一下转弯管，接好两头就停',
    create(random, options) {
      if (options.practice) return { target: 0, rotation: 3 };
      const target = choose(random, 4);
      const turns = options.turns ?? 1 + choose(random, 3);
      return { target, rotation: (target + 4 - turns) % 4 };
    },
    draw(ctx, _progress, state, prop) {
      const x = 181;
      const y = 41;
      const joined = state.rotation === state.target;
      drawProp(ctx, prop, 98, 43, 36, joined);
      box(ctx, x - 26, y - 26, 52, 52, quiet);
      for (let index = 0; index < elbowPorts.length; index++) {
        const [dx, dy] = elbowPorts[index];
        if (index === state.target || index === (state.target + 1) % 4) {
          path(ctx, bright, 5, [x + dx * 23, y + dy * 23, x + dx * 34, y + dy * 34]);
        } else {
          circle(ctx, x + dx * 26, y + dy * 26, 3, quiet);
        }
      }

      const [inX, inY] = elbowPorts[state.rotation];
      const [outX, outY] = elbowPorts[(state.rotation + 1) % 4];
      const elbow = [x + inX * 21, y + inY * 21, x + inX * 7, y + inY * 7,
        x + outX * 7, y + outY * 7, x + outX * 21, y + outY * 21];
      path(ctx, joined ? bright : middle, 8, elbow);
      path(ctx, joined ? middle : quiet, 3, elbow);
      if (joined) {
        check(ctx, 257, 43);
      } else {
        path(ctx, middle, 3, [249, 47, 244, 38, 250, 29, 264, 29, 269, 37]);
        path(ctx, bright, 3, [260, 37, 269, 37, 269, 28]);
      }
    },
    tap(_progress, state) {
      state.rotation = (state.rotation + 1) % 4;
      return null;
    },
    timeout(state) {
      return state.rotation === state.target;
    },
  },
  stencil: {
    prompt: '亮框内点一下切换，照抄上排',
    create(random, options) {
      const count = options.cells ?? 3;
      const mask = 1 + choose(random, 2 ** count - 2);
      const plan = Array.from({ length: count }, (_, index) => Boolean(mask & (1 << index)));
      const start = choose(random, count);
      const lamps = plan.map((on, index) => (index - start + count) % count < (options.changes ?? 2) ? !on : on);
      return { plan, lamps };
    },
    draw(ctx, progress, state, prop) {
      const count = state.plan.length;
      const active = scanningCell(progress, count);
      drawProp(ctx, prop, 88, 42, 30, false);
      path(ctx, quiet, 2, [107, 40, 270, 40]);
      for (let index = 0; index < count; index++) {
        const x = cellX(index, count);
        drawCell(ctx, x, 24, state.plan[index]);
        drawCell(ctx, x, 58, state.lamps[index]);
        if (index === active) {
          box(ctx, x - 20, 45, 40, 26, bright, 3);
          path(ctx, bright, 2, [x - 5, 78, x, 74, x + 5, 78]);
        }
      }
      if (this.timeout(state)) check(ctx, 290, 58, middle);
    },
    tap(progress, state) {
      const index = orderCell(progress,state);
      if (index >= 0) state.lamps[index] = !state.lamps[index];
      if (index===0 && state.serveAt!=null) {
        state.serveAt=servedAt(progress,state.duration,state.lamps[0]===state.plan[0]);
      }
      return null;
    },
    timeout(state) {
      return state.lamps.every((on, index) => on === state.plan[index]);
    },
  },
  quota: {
    prompt: '亮框内点收一批，凑满上排格',
    create(random, options) {
      const batches = options.batches || batchOrders[choose(random, batchOrders.length)];
      const goal = options.goal ?? 3 + choose(random, 3);
      return { batches, goal, taken: batches.map(() => false), total: 0 };
    },
    draw(ctx, progress, state, prop) {
      drawProp(ctx, prop, 89, 39, 34, true);
      box(ctx, 139, 14, state.goal * 12 + 6, 20, middle);
      for (let index = 0; index < state.goal; index++) {
        box(ctx, 144 + index * 12, 19, 8, 10, index < state.total ? bright : quiet);
        if (index < state.total) rect(ctx, 146 + index * 12, 21, 4, 6, bright);
      }

      const active = scanningCell(progress, state.batches.length);
      for (let index = 0; index < state.batches.length; index++) {
        const x = cellX(index, state.batches.length);
        const units = state.batches[index];
        const available = active <= index && !state.taken[index];
        box(ctx, x - 22, 46, 44, 26, index === active ? bright : quiet, index === active ? 3 : 2);
        if (state.taken[index]) check(ctx, x, 60, middle);
        else drawUnitRow(ctx, x - units * 6 + 2, 55, units, available ? middle : quiet);
      }
    },
    tap(progress, state, receipt) {
      const index = scanningCell(progress, state.batches.length);
      if (index < 0 || state.taken[index]) {
        if (state.countSocks && receipt) receipt.ignored = true;
        return null;
      }
      state.taken[index] = true;
      state.total += state.batches[index];
      if (state.total > state.goal) return 'lose';
      return state.total === state.goal ? 'win' : null;
    },
    timeout(state) {
      return state.total === state.goal;
    },
  },
};

const rounds = [
  ['intro-a02', '接通验收台', 'elbow', 'chip', '码鸭接通了第一根管', '验收台先漏了一地', true],
  ['iq-03', '给钥匙接两头', 'elbow', 'key', '锁会打两头电话了', '钥匙接上了空号'],
  ['retro-12', '转正卡带接点', 'elbow', 'chip', '终于一次开机', '还得拔出来吹一下'],
  ['reality-18', '接好伞槽排水', 'elbow', 'umbrella', '雨水走自己的道', '雨走进了茶水间'],
  ['strange-22', '接通明天门铃', 'elbow', 'bell', '响的是明天的门', '昨天说没人预约'],
  ['iq-06', '照图开贝壳灯', 'stencil', 'shell', '海边照明已验收', '扇贝忘了开小灯'],
  ['iq-08', '补好洗袜机亮格', 'stencil', 'sock', '左右脚同意共洗', '一只袜子亮红灯'],
  ['retro-16', '补齐存档指示灯', 'stencil', 'disk', '存档有夜班照明', '存档躲在了黑屏里'],
  ['mixed-20', '抄好水族馆灯牌', 'stencil', 'fish', '鱼能看到出口了', '给池塘挂了歇业牌'],
  ['iq-10', '收齐借口票', 'quota', 'book', '总量够撑完例会', '借口超过议题了'],
  ['reality-10', '给鱼发齐工牌', 'quota', 'fish', '每条鱼都有身份', '鱼排队领了两遍'],
  ['strange-14', '补足说明书白页', 'quota', 'book', '一页内容都没多', '空白多到要索引'],
  ['mixed-22', '给猫收够枕头', 'quota', 'cat', '老板让出一张桌', '枕头比猫占地还多'],
];

export function puzzleGame([id, title, type, prop, winLine, loseLine], options = {}) {
  const rule = puzzles[type];
  return {
    id, title, type, prop, winLine, loseLine,
    prompt: rule.prompt,
    create(random, profile) {
      return rule.create(random, formOptions(type, options, random, profile?.tier));
    },
    draw(ctx, progress, state) {
      rule.draw(ctx, progress, state, prop);
    },
    tap: rule.tap,
    timeout: rule.timeout,
  };
}

export const puzzleReplacements = Object.fromEntries(rounds.map((row) => {
  const game = puzzleGame(row, { practice: row[6] });
  return [game.id, game];
}));
