import { campaignStages } from './campaign-route.js';

export const sprintTiers = [0, 1, 2].map(difficulty => {
  const stages = campaignStages.filter(stage => stage.difficulty === difficulty);
  return {
    ordinary: stages.filter(({ game }) => !game.campaignMotor),
    bosses: stages.filter(({ game }) => game.campaignMotor),
  };
});

export const sprintBlockSize = 11;

export function sprintBlock(stages, bossStage) {
  const games = stages.map(stage => stage.game);
  const boss = bossStage.game;
  return {
    id: 'sprint-04',
    prop: 'star',
    motion: bossStage.chapter.motion,
    lives: 3,
    stages: [...stages, bossStage],
    games,
    boss,
    rounds: [...games, boss],
  };
}

export const sprint = sprintBlock(sprintTiers[0].ordinary.slice(0, sprintBlockSize), sprintTiers[0].bosses[0]);
