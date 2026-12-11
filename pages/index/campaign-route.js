import { campaignStages as base, campaignRecap } from './catalog.js';
import { earlyTierGame } from './campaign-tier-early.js';
import { memoryTierGame } from './campaign-tier-memory.js';
import { marketTierGame } from './campaign-tier-market.js';
import { campaignFinale } from './campaign-finals.js';

export const sectionLength = 20;
export const campaignStages = [0,1,2].flatMap(difficulty=>base.map((stage,index)=>{
  const offset=difficulty*base.length+index;
  const section=Math.floor(offset/sectionLength);
  const sectionSlot=offset%sectionLength;
  const game=stage.game.endless ? campaignFinale(stage.game,difficulty)
    : index<15 ? earlyTierGame(stage.game,difficulty)
      : index<19 ? (difficulty || index===16 ? memoryTierGame(stage.game,difficulty) : stage.game)
        : marketTierGame(stage.game,difficulty);
  return {...stage,game,baseIndex:index,difficulty,section,sectionSlot,
    speed:[1,1,1.10,1.17,1.26,1.36][section]+sectionSlot/19*[0,0,.04,.05,.06,.08][section],
    tier:stage.tier,duration:game.campaignMotor ? game.minimumDuration : stage.duration};
}));
export const campaignStageCount = campaignStages.length;

export function campaignProfile({ tier, duration, openingLesson }) {
  return { tier, difficulty: tier / 2, duration, openingLesson };
}

export function sectionSheet(completed, results) {
  const section=Math.max(0,Math.floor((completed-1)/sectionLength));
  const start=section*sectionLength;
  const marks=campaignStages.slice(start,start+sectionLength).map(({game},i)=>({
    number:start+i+1, earned:typeof results[start+i]==='boolean',
    precision:!game.campaignMotor && !!game.precisionTip, perfect:results[start+i]===true,
  })).filter(mark=>mark.number%sectionLength!==0);
  return {week:section+1,marks,total:marks.filter(m=>m.precision).length,
    count:marks.filter(m=>m.perfect).length};
}

export const sectionRecap = (sheet,misses) => campaignRecap(sheet,misses,campaignStages);
