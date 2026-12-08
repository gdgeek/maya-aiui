import { makeCatalogGame } from './catalog-engine.js';
import { box, bright, path, quiet, rect } from './catalog-art.js';

const STEP_COUNT = 3;

function currentStep(progress) {
  const scaled = Math.max(0, Math.min(1, progress)) * STEP_COUNT;
  const index = Math.min(STEP_COUNT - 1, Math.floor(scaled));
  return { index, progress: scaled - index };
}

function drawSteps(ctx, index, completed) {
  for (let step = 0; step < STEP_COUNT; step++) {
    const y = 24 + step * 17;
    if (step < STEP_COUNT - 1) rect(ctx, 329, y + 10, 2, 7, quiet);
    box(ctx, 324, y, 12, 10, step === index || step < completed ? bright : quiet);
    if (step < completed) {
      path(ctx, bright, 2, [326, y + 5, 329, y + 8, 334, y + 2]);
    } else if (step === index) {
      rect(ctx, 328, y + 3, 4, 4, bright);
    }
  }
}

function makeBoss(id, title, winLine, loseLine, stages) {
  const games = stages.map(([name, type, prop, params], index) => makeCatalogGame([
    `${id}-${index + 1}`, name, type, prop, params, winLine, loseLine,
  ]));

  return {
    id,
    title,
    prompt: games[0].prompt,
    winLine,
    loseLine,
    create(random) {
      return { completed: 0, lockedProgress: 0, stages: games.map((game) => game.create(random)) };
    },
    hint(progress, state) {
      const { index } = currentStep(progress);
      return index < state.completed ? '本步通过，等下一步' : games[index].prompt;
    },
    retryHint(state) {
      return games[Math.min(state.completed, games.length - 1)].prompt;
    },
    draw(ctx, progress, state) {
      const step = currentStep(progress);
      const stageState = state.stages[step.index];
      stageState.difficulty = state.difficulty ?? 0;
      const stageProgress = step.index < state.completed ? state.lockedProgress : step.progress;
      games[step.index].draw(ctx, stageProgress, stageState);
      drawSteps(ctx, step.index, state.completed);
    },
    tap(progress, state) {
      const step = currentStep(progress);
      if (step.index < state.completed) return null;
      if (step.index > state.completed) return 'lose';

      const stageState = state.stages[step.index];
      stageState.difficulty = state.difficulty ?? 0;
      const outcome = games[step.index].tap(step.progress, stageState);
      if (outcome !== 'win') return outcome;

      state.completed++;
      state.lockedProgress = step.progress;
      return state.completed === STEP_COUNT ? 'win' : null;
    },
    failed(progress, state) {
      return currentStep(progress).index > state.completed;
    },
    timeout(state) {
      return state.completed === STEP_COUNT;
    },
  };
}

export const chapterBosses = {
  sports: makeBoss('boss-sports', '倒办运动会', '奖杯终于跑到起点', '裁判先冲过了终点', [
    ['接住倒飞的奖牌', 'catch', 'ring', [0.55, 0.16, -1]],
    ['对齐倒着举的旗', 'pair', 'flag', [3, 1]],
    ['给领奖杯灌满', 'meter', 'cup', [0.51, 0.16, 1]],
  ]),
  strange: makeBoss('boss-strange', '给倒影办入职', '倒影比老板先打卡', '人来了影子没来', [
    ['找出报到的倒影', 'memory', 'ghost', [3, 0.23]],
    ['配对倒影工牌', 'pair', 'ticket', [4, 2]],
    ['发出第二份影子工资', 'count', 'bill', [3, 2]],
  ]),
  sciFi: makeBoss('boss-sci-fi', '给月球充电', '月球亮起充电灯', '月球拒绝共享充电器', [
    ['接住月球充电仓', 'catch', 'moon', [0.61, 0.16, 1]],
    ['摆正送电火箭', 'dial', 'rocket', [0.49, 0.15, true]],
    ['把电芯电量充到线', 'meter', 'chip', [0.58, 0.16, 1]],
  ]),
  retro: makeBoss('boss-retro', '修好软盘热线', '客服铃比年代更久', '软盘请你稍后重拨', [
    ['找回客服录音盘', 'memory', 'disk', [4, 0.24]],
    ['倒拨候线时钟', 'dial', 'clock', [0.59, 0.16, true]],
    ['接第四声来电', 'count', 'bell', [4, 4]],
  ]),
  reality: makeBoss('boss-reality', '拯救门口快递', '包裹本人签收成功', '快递柜把门一起吞了', [
    ['接住飞出柜的包裹', 'catch', 'box', [0.46, 0.16, 1]],
    ['认出哪把门钥匙', 'memory', 'key', [3, 0.21]],
    ['配好收件凭证', 'pair', 'ticket', [4, 1]],
  ]),
  nature: makeBoss('boss-nature', '给春雨排班', '花和雨约在周四', '办公室预报有阵雨', [
    ['接住请假的叶子', 'catch', 'leaf', [0.51, 0.15, -1]],
    ['找出值班雨伞', 'memory', 'umbrella', [4, 0.25]],
    ['给花浇准一杯雨', 'meter', 'plant', [0.42, 0.16, 1]],
  ]),
  iq: makeBoss('boss-iq', '面试倒着答', '答卷录用了考官', '面试官忘了答案', [
    ['听到最后一轮提示', 'count', 'drum', [3, 3]],
    ['配对空白答题册', 'pair', 'book', [5, 2]],
    ['记住真面试官的位置', 'memory', 'robot', [4, 0.20]],
  ]),
  mixed: makeBoss('boss-mixed', '改完最后三稿', 'AI把终稿命名最终版', '终稿后面还有九稿', [
    ['稳住咖啡浓度', 'meter', 'cup', [0.52, 0.15, 2]],
    ['接住末版火箭', 'catch', 'rocket', [0.58, 0.13, -1]],
    ['松开上线保险', 'dial', 'bolt', [0.50, 0.14, false]],
  ]),
};
