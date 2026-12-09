import { chapters } from './catalog.js';
import { gameData } from './game-data.generated.js';

const { opening: route, disabled = [] } = gameData.catalog.sprint;
const disabledIds = new Set(disabled);

export function sprintPool(chapter) {
  return [...chapter.games, ...(chapter.sprintOnly || [])].filter(game => !disabledIds.has(game.id));
}

const catalogGames = new Map(chapters.flatMap(chapter => sprintPool(chapter).map(game => [game.id, game])));
const games = route.map(({ id }) => {
  const game = catalogGames.get(id);
  if (!game) throw new Error(`content/games/catalog.json · 冲分开场关卡 ${id} 不存在或已停用`);
  return game;
});
const boss = chapters.find(chapter => chapter.id === 'intro').boss;

export const sprint = {
  id: 'sprint-03',
  title: '冲分短局',
  prop: 'star',
  motion: 'dash',
  games,
  boss,
  rounds: [...games, boss],
  lives: 3,
};

export function sprintProfile(index, isBoss) {
  return {
    duration: isBoss ? 10500 : route[index].duration, difficulty: 0, tier: 0,
    ...(!isBoss && route[index].lesson ? { openingLesson: route[index].lesson } : {}),
  };
}
