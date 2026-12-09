import { chapters } from './catalog.js';

const route = [
  ['moon', 4700],
  ['monday', 4550],
  ['bill-pop', 4400],
  ['tune', 4300],
  ['match', 4250],
  ['verify', 4100],
  ['lamp-blanket', 4500],
  ['strange-01', 4000],
  ['bridge', 3900],
  ['intro-a01', 3800],
  ['recall', 3650],
];

const catalogGames = new Map(chapters.flatMap(chapter => chapter.games.map(game => [game.id, game])));
const games = route.map(([id]) => {
  const game = catalogGames.get(id);
  if (!game) throw new Error(`Unknown sprint microgame: ${id}`);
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
    duration: isBoss ? 10500 : route[index][1], difficulty: 0, tier: 0,
    ...(!isBoss && route[index][0] === 'lamp-blanket' ? { openingLesson: 'two-tap' } : {}),
  };
}
