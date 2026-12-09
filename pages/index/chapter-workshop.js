import { makeCatalogGame } from './catalog-engine.js';
import { puzzleGame } from './creative-puzzles.js';
import { createMicrogames, boss } from './microgames.js';
import { moonMail } from './moon-mail.js';
import { nightShift } from './night-shift.js';
import { sequenceRound } from './sequence-round.js';
import { gameData } from './game-data.generated.js';

const builtin = new Map([...moonMail, ...nightShift, ...createMicrogames(), boss].map(game => [game.id, game]));
const timingFields = {
  catch: ['target', 'width', 'direction'],
  meter: ['target', 'width', 'cycles'],
  dial: ['target', 'width', 'reverse'],
  judge: ['reveal', 'chance'],
  pair: ['slots', 'distractors'],
};
const puzzleTypes = new Set(['elbow', 'quota', 'stencil']);

function invalid(id, message) {
  throw new TypeError(`content/games/workshop.json · ${id}: ${message}`);
}

function timingGame({ id, title, type, prop, params, winLine, loseLine }) {
  if (!Object.hasOwn(timingFields, type)) invalid(id, `未知玩法 ${type}`);
  const values = timingFields[type].map(name => {
    const value = params?.[name];
    const valid = name === 'reverse' ? typeof value === 'boolean' : Number.isFinite(value);
    if (!valid) invalid(id, `缺少或无效的参数 ${name}`);
    return value;
  });
  return makeCatalogGame([id, title, type, prop, values, winLine, loseLine]);
}

function makeGame(spec) {
  const { id, title, type, prop, params, winLine, loseLine } = spec;
  if (type === 'builtin') {
    const game = builtin.get(id);
    if (!game) invalid(id, '找不到内置关卡');
    return { ...game, title, winLine, loseLine };
  }
  if (puzzleTypes.has(type)) return puzzleGame([id, title, type, prop, winLine, loseLine], params);
  if (type === 'relay') {
    const stages = spec.stages.map((stage, index) => timingGame({
      ...stage, id: `${id}-${index + 1}`, title, prop, winLine, loseLine,
    }));
    return makeSequence(spec, stages);
  }
  return timingGame(spec);
}

function makeSequence(spec, stages) {
  const { id, title, type, partCounts, fallbackCount, winLine, loseLine } = spec;
  const valid = count => Number.isInteger(count) && count >= 1 && count <= stages.length;
  if (!Array.isArray(partCounts) || partCounts.length !== 3 || !partCounts.every(valid)
    || !valid(fallbackCount ?? stages.length)) invalid(id, '各难度的阶段数应介于 1 和实际阶段数之间');
  return sequenceRound({ id, title, type, winLine, loseLine, stages, partCounts, fallbackCount });
}

function makeChapter({ games, sprintOnly = [], boss, ...settings }) {
  const campaignGames = games.map(makeGame);
  const bossGame = boss.type === 'assembly-boss'
    ? makeSequence(boss, boss.stages.map(id => {
      const game = campaignGames.find(candidate => candidate.id === id);
      if (!game) invalid(boss.id, `找不到阶段 ${id}`);
      return game;
    }))
    : makeGame(boss);
  return { ...settings, games: campaignGames, sprintOnly: sprintOnly.map(makeGame), boss: bossGame };
}

export const workshopChapters = Object.fromEntries(
  Object.entries(gameData.workshop).map(([id, chapter]) => [id, makeChapter(chapter)]),
);
