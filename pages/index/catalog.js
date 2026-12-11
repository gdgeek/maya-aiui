import { precisionGoal } from './precision-goals.js';
import { workshopChapters } from './chapter-workshop.js';
import { movementChapters } from './chapter-movement.js';
import { machineChapters } from './chapter-machines.js';
import { decisionChapters } from './chapter-decisions.js';
import { gameData } from './game-data.generated.js';
import { endlessDescent } from './endless-descent.js';
import { weekTwoStages } from './night-market.js';
import { artA } from './campaign-art-a.js';
import { artB } from './campaign-art-b.js';
import { artC } from './campaign-art-c.js';

const routes = { ...workshopChapters, ...movementChapters, ...machineChapters, ...decisionChapters };
const entries = [
  ['intro', '入门', '工牌还没捂热，第一张工单先跑了。', 'ticket', 'hop'],
  ['sports', '运动', '运动会只给一根手指报名。', 'ball', 'dash'],
  ['strange', '怪诞', '客户说影子也要来上班。', 'ghost', 'spin'],
  ['sciFi', '科幻', '宇宙那边也赶着下班。', 'rocket', 'dash'],
  ['retro', '怀旧', 'AI 不会哄这台二十岁的掌机。', 'disk', 'hop'],
  ['reality', '现实', '全自动茶水间需要手动装起来。', 'cup', 'spin'],
  ['nature', '自然', '青蛙说开会可以，先跟上它的拍。', 'plant', 'hop'],
  ['iq', '脑力', '面试官忘了题目，请码鸭帮忙记。', 'book', 'spin'],
  ['mixed', '混合', 'AI 保证，这是最后三次改稿。', 'bolt', 'dash'],
];

export const chapters = entries.map(([id, title, scene, prop, motion]) => ({
  ...routes[id], id, title, scene, prop, motion,
}));

const gameIds = new Set();
const ordinaryGames = new Map();
for (const chapter of chapters) {
  for (const game of [...chapter.games, ...(chapter.sprintOnly || []), chapter.boss]) {
    if (gameIds.has(game.id)) throw new Error(`content/games · 重复的关卡 ID ${game.id}`);
    gameIds.add(game.id);
  }
  for (const game of chapter.games) ordinaryGames.set(game.id, { chapter, game });
}

const illustrations = { ...artA, ...artB, ...artC };
export const weekOneStages = gameData.catalog.campaign.map(({ id, presentation, ...profile }) => {
  if (id === endlessDescent.id) return {
    chapter: { id: 'endless', title: '无限挑战', motion: 'dash' }, game: endlessDescent, ...profile,
  };
  const entry = ordinaryGames.get(id);
  if (!entry) throw new Error(`catalog.json · 战役关卡不存在 ${id}`);
  const art = illustrations[id];
  if (!art || !presentation) throw new Error(`catalog.json · 缺少战役图示 ${id}`);
  // The same rules also serve other difficulty tiers in sprint. These drawings
  // and instructions describe this specific form of the game.
  const { title = entry.game.title, action, prompt, tip, guide } = presentation;
  const game = {
    ...entry.game, title, action, prompt, tip, guide,
    guideValue:art.guideValue,
    objectLed:art.objectLed,
    winLine: presentation.winLine || entry.game.winLine,
    loseLine: presentation.loseLine || entry.game.loseLine,
    instruction: art.instruction || (() => prompt), retryHint: art.retryHint || (() => tip),
    create(random, options) {
      const initial = entry.game.create(random, options);
      const state = art.create ? art.create(initial, random, profile) : initial;
      if (art.observeTap) state.campaignPrecision = true;
      return state;
    },
    // Let the correction settle while the player reads the retry hint.
    restWindow: art.restWindow, winAnimationMs: art.winAnimationMs, failureAnimationMs: 650, observeTap: art.observeTap,
    failed: art.missed || entry.game.failed, solved: art.solved, handsOff: art.handsOff,
    perfect: art.perfect || entry.game.perfect, precisionTip: art.precisionTip, precisionReview: art.review,
    draw: art.draw, prepare: art.prepare, hint: art.hint, demo: art.demo, outcome: art.outcome,
    guideRadius:art.guideRadius, retryCue: art.retryCue, retryPlan: art.retryPlan, replanOnTap: art.replanOnTap, finishAt: art.finishAt, lessonSteps: art.lessonSteps, replayVariant: art.replayVariant,
  };
  return { ...entry, game, ...profile };
});

export const campaignStages = [...weekOneStages, ...weekTwoStages];

// A stamp belongs to one live campaign. A missing entry means unplayed,
// false means cleared, and true means cleared with precision.
export function campaignStampSheet(offset, results = []) {
  const first = offset < weekOneStages.length;
  const start = first ? 0 : weekOneStages.length;
  const marks = (first ? weekOneStages : weekTwoStages).map(({ game }, i) => ({
    number: start + i + 1, endless: game.endless,
    earned: typeof results[start + i] === 'boolean',
    precision: Boolean(game.precisionTip), perfect: results[start + i] === true,
  })).filter(mark => !mark.endless);
  return {
    week: first ? 1 : 2, marks,
    total: marks.filter(mark => mark.precision).length,
    count: marks.filter(mark => mark.perfect).length,
  };
}

// Only count clears from this run. A life refill keeps the attempts,
// while the two weekly tickets use disjoint sets of stage numbers.
export function campaignRecap(sheet, misses = [], stages = campaignStages) {
  let firstTry=0, comeback=null, focus=null;
  for (const mark of sheet.marks) {
    if (!mark.earned) continue;
    const count=misses[mark.number-1];
    if (count===0) firstTry++;
    if (count>0 && count>(comeback?.misses || 0)) comeback={number:mark.number,misses:count};
    if (focus==null && mark.precision && !mark.perfect) focus=mark.number;
  }
  return {firstTry,comeback,focus,tip:focus==null ? '' : precisionGoal(stages[focus-1].game)};
}

// Ease into each setting. Stretch only the host clock, keeping physics,
// demo taps and seeded layouts on the original simulation timeline.
// A hard-earned clear gives the next two or three ordinary rounds more
// time. This is a clock allowance, never a miss, hint or saved unlock.
export function nextRecovery(misses = 0, recovery = 0) {
  return misses >= 3 ? 30 : misses === 2 ? 20 : Math.max(0, recovery - 10);
}

export function campaignDuration(stage, misses = 0, recovery = 0, state = null) {
  if (stage.game.endless || stage.game.campaignMotor) return stage.duration;
  const position = stage.sectionSlot ?? Math.max(weekOneStages.indexOf(stage), weekTwoStages.indexOf(stage));
  const warmup = stage.difficulty ? [6,3][position] || 0 : [18, 12, 6][position] || 0;
  // A retry may keep or increase the allowance. Never stack the two.
  const extra = Math.max(recovery, Math.min(3, misses) * 15);
  // Give a second exchange its own beat without taking time from reading
  // or choosing. Keep the rule clock and normalized replay positions intact.
  const original=stage.duration+(stage.game.id==='iq-01' && state?.swap2!=null ? 1600 : 0);
  const base=Math.max(original/(stage.speed||1),stage.game.minimumDuration||0);
  return Math.round(base * (100 + warmup + extra) / 100);
}

export const campaignStageCount = campaignStages.length;
const illustratedStages = new Map(weekOneStages.filter(({ game }) => !game.endless)
  .map(stage => [stage.game.id, stage]));

export function sprintGamePresentation(game, profile) {
  const stage = illustratedStages.get(game.id);
  // Faster rounds can use the same art. Forms with different targets or
  // input sequences need their original renderer and instructions.
  if (stage && stage.tier === profile.tier && stage.openingLesson === profile.openingLesson) {
    // Share the illustrations, keeping the ranked layout, timing and precision rules.
    const tip = illustrations[game.id].sprintTip || stage.game.tip;
    const prompt = illustrations[game.id].sprintPrompt || stage.game.prompt;
    return { ...stage.game, prompt, tip, objectLed:undefined, guideValue:undefined, guideRadius:undefined, retryPlan: undefined, replanOnTap: undefined, restWindow: game.restWindow, winAnimationMs: game.winAnimationMs, failureAnimationMs: game.failureAnimationMs, create: game.create, retryCue: undefined, lessonSteps: undefined, replayVariant: undefined, observeTap: undefined, finishAt: undefined, failed: game.failed, perfect: game.perfect,
      prepare: undefined, solved: undefined, handsOff: undefined, precisionTip: undefined, precisionReview: undefined, retryHint: () => tip };
  }
  return game;
}

// Reaching the final game completes all preceding positions, including descent.
export const campaignProgressLimit = campaignStageCount - 1;

export const stageCount = chapters.reduce((total, chapter) => total + chapter.games.length + 1, 0);
