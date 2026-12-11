import { endlessDescent } from './endless-descent.js';
import { endlessFlight } from './endless-flight.js';
import { check, path, bright } from './night-market-common.js';

const floors = [6, 9, 12];

export function campaignFinale(game, difficulty) {
  const descent = game === endlessDescent;
  const target = descent ? floors[difficulty] : difficulty === 0 ? 3 : difficulty;
  const duration = descent ? 28000 : [18000, 24000, 36000][difficulty];
  const reached = descent ? s=>s.floor : difficulty === 0 ? s=>s.campaignWaves : s=>s.carriers;
  const units = descent ? '层' : difficulty === 0 ? '波' : '艘';
  const goal = descent ? '下到第 '+target+' 层' : difficulty === 0 ? '穿过 '+target+' 波白弹'
    : '击破 '+target+' 艘母舰';
  const timing = [1, 1.09, 1.18][difficulty];
  const deadline = p=>p*timing;
  const caption = (s,signal) => Math.min(reached(s),target)+'/'+target+units+(signal?' · '+signal:'');

  return {
    id:game.id, title:game.title, musicTrack:game.musicTrack,
    campaignMotor:true, minimumDuration:duration, campaignTier:difficulty,
    prompt:goal+' · '+(descent?'单击掉头':'单击换道'), action:game.action,
    tip:descent?'白牌亮时掉头，接住下一块板':'双箭头换道，双竖线停手',
    winLine:descent?'到站了，帽子还在！':'签收单到手！',
    loseLine:descent?'没接住下一块板':'飞船被白弹撞到了',
    openingTurn:game.openingTurn,
    starPart:game.starPart,
    create(random,profile) {
      const state=game.create(random,{...profile,duration});
      if(descent) state.campaignFloor=target;
      else if(difficulty===0) state.campaignWaveGoal=target;
      else state.campaignCarrierGoal=target;
      state.campaignWaves=0;
      state.campaignLastWave=0;
      if(!descent && difficulty>0) game.practiceBoss(state,difficulty-1);
      return state;
    },
    hint:(_p,s)=>caption(s,game.focusHint(s)),
    step(p,s) {
      if(reached(s)>=target && !s.ended) return 'win';
      const result=game.step(deadline(p),s);
      return result || (reached(s)>=target ? 'win' : null);
    },
    tap(p,s) {
      const verdict=this.step(p,s);
      return verdict || game.tap(deadline(p),s);
    },
    timeout(s) { return this.step(1,s)==='win'; },
    perfect() { return false; },
    retryHint(s) { return (s.ended ? game.endHint(s) : this.tip); },
    draw(ctx,p,s,view) {
      const painted=game.draw(ctx,deadline(p),s,{...view,focusPlay:true,teachSign:false,campaignFocus:true});
      return caption(s,typeof painted==='string'?painted:'');
    },
    outcome(ctx,_animation,s,hit,p,view) {
      game.draw(ctx,deadline(p),s,{...view,focusPlay:true,reducedMotion:true,teachSign:false,campaignSettled:true});
      if(!view?.resultMarked) {
        if(hit) check(ctx,328,12);
        else {
          path(ctx,bright,2,[322,6,334,18]);
          path(ctx,bright,2,[334,6,322,18]);
        }
      }
    },
  };
}
