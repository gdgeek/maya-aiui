import { workshopChapters } from './chapter-workshop.js';
import { movementChapters } from './chapter-movement.js';
import { machineChapters } from './chapter-machines.js';
import { decisionChapters } from './chapter-decisions.js';
import { gameData } from './game-data.generated.js';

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

export const campaignStages = gameData.catalog.campaign.map(({ id, ...profile }) => {
  const entry = ordinaryGames.get(id);
  if (!entry) throw new Error(`catalog.json · 战役关卡不存在 ${id}`);
  return { ...entry, ...profile };
});

export const stageCount = chapters.reduce((total, chapter) => total + chapter.games.length + 1, 0);
