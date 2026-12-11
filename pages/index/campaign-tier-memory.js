const duration = {
  'iq-01': [5600,7000,8200],
  'iq-04': [5000,5100,5700],
  'iq-02': [6150,6200,7500],
  'iq-03': [5900,6000,7900],
};
const pick = (random,count) => Math.floor(random()*count);

// Physical pairs of lids. An outer exchange sends both lids past a
// stationary centre lid on different vertical lanes.
const lidPairs = [[0,1],[1,2],[0,2]];
export function exchangeLid(slot,pair) {
  const [a,b]=lidPairs[pair];
  return slot===a ? b : slot===b ? a : slot;
}

const crownSchedule = [
  [[.32,.52]],
  [[.25,.389],[.425,.564]],
  [[.23,.35],[.38,.50],[.53,.65]],
];

function crownForm(s,random,tier) {
  delete s.swap;
  delete s.swap2;
  const schedule=crownSchedule[tier];
  const count=tier===0 && random()<.33 ? 0 : schedule.length;
  s.crownMoves=schedule.slice(0,count).map(([start,end],i)=>({
    start,end,pair:i===1 && tier===2 ? 2 : pick(random,2),
  }));
  s.reveal=[count ? .25 : .33,.19,.18][tier];
  s.open=count ? [.54,.61,.67][tier] : .44;
  s.target=s.crownMoves.reduce((slot,move)=>exchangeLid(slot,move.pair),s.displayed[0]);
  s.targets=[s.target];
}

const badgeOptions=[['same','different'],['same','different'],['same','swap','replace']];
const badgeNames={same:'同一张',different:'换过了',swap:'左右换了',replace:'图案换了'};
export const badgeAnswerName = answer => badgeNames[answer];

export function badgeChoiceIndex(p,s) {
  if(p<s.checkAt) return -1;
  const count=s.badgeOrder.length;
  return Math.min(count-1,Math.floor((p-s.checkAt)*count/(1-s.checkAt)+1e-9));
}

export function badgeDecision(s,p) {
  return s.badgeOrder[badgeChoiceIndex(p,s)];
}

export function badgeWindowEnd(s,p) {
  return s.checkAt+(1-s.checkAt)*(badgeChoiceIndex(p,s)+1)/s.badgeOrder.length;
}

function badgeForm(s,random,tier,minimumDuration) {
  const options=badgeOptions[tier];
  const variants=tier===0 ? ['same','replace'] : ['same','swap','replace'];
  const variant=variants[pick(random,variants.length)];
  const [left,right]=s.shown;
  if(variant==='swap' && left===right) s.shown[1]=(right+1+pick(random,3))%4;
  s.truth=variant==='same';
  s.alternate=[...s.shown];
  if(variant==='swap') s.alternate.reverse();
  if(variant==='replace') {
    const i=pick(random,2);
    // In the later rounds a cat and moon can be near-lookalikes at a glance.
    const offset=tier>0 && s.shown[i]>=2 && random()<.55 ? (s.shown[i]===2?1:3) : 1+pick(random,3);
    s.alternate[i]=(s.alternate[i]+offset)%4;
  }
  s.badgeCorrect=tier<2 && !s.truth ? 'different' : variant;
  s.badgeOrder=options.slice();
  for(let i=options.length-1;i>0;i--) {
    const j=pick(random,i+1);
    [s.badgeOrder[i],s.badgeOrder[j]]=[s.badgeOrder[j],s.badgeOrder[i]];
  }
  s.reveal=[2100,2100,1850][tier]/minimumDuration;
  s.checkAt=s.reveal+550/minimumDuration;
}

function badgeRule(s) {
  return s.badgeOrder.length===3 ? '记左右，选同一张、换边或换图' : '记左右，选同一张或换过了';
}

function badgeVariant(game) {
  return {
    ...game,prompt:'记左右，选同一张或换过了',
    tip:'翻开第二张后，等与实际变化相符的选项出现，再点一下。',
    guide:{
      goal:'核对第二张工牌的两个图案和左右位置',
      steps:['等符合实际变化的选项出现，点一下确认'],
      result:'核对完毕，鸭子认出了工牌。',
    },
    instruction:badgeRule,
    hint(p,s) {
      return p<s.checkAt ? game.hint(p,s) : badgeAnswerName(badgeDecision(s,p))+'？符合就点';
    },
    demo(s) {
      const i=s.badgeOrder.indexOf(s.badgeCorrect);
      return [s.checkAt+(1-s.checkAt)*(i+.5)/s.badgeOrder.length];
    },
    tap(p,s,receipt) {
      if(p<s.checkAt) return game.tap(p,s,receipt);
      s.badgePick=badgeDecision(s,p);
      return s.badgePick===s.badgeCorrect ? 'win' : 'lose';
    },
    timeout: () => false,
    retryHint(s,p) {
      if(p<s.checkAt) return '等第二张翻开再选';
      const change=s.truth?'左右都没变':swapped(s)?'左右位置交换了':
        (s.shown[0]!==s.alternate[0]?'左':'右')+'边图案换了';
      return change+'，该选「'+badgeAnswerName(s.badgeCorrect)+'」';
    },
  };
}

const swapped = s => !s.truth && s.shown[0]===s.alternate[1] && s.shown[1]===s.alternate[0];

function lampForm(s,random,tier,minimumDuration) {
  s.size=tier===2 ? 4 : 3;
  const bits=1+pick(random,2**s.size-2);
  s.original=Array.from({length:s.size},(_,i)=>Boolean(bits & (1<<i)));
  s.expected=s.original.slice();
  s.answer=s.original.slice();
  s.changes=tier===0 ? 1 : tier===1 ? 2 : 1+pick(random,2);
  const first=pick(random,s.size);
  s.answer[first]=!s.answer[first];
  if(s.changes===2) {
    const second=(first+1+pick(random,s.size-1))%s.size;
    s.answer[second]=!s.answer[second];
  }
  s.reveal=[2190,2270,2500][tier]/minimumDuration;
  s.open=s.reveal+460/minimumDuration;
}

function bellForm(s,random,tier,minimumDuration) {
  s.length=tier===2 ? 3 : 2;
  s.original=Array.from({length:s.length},()=>pick(random,2));
  if(tier===0) s.original[1]=1-s.original[0];
  s.expected=s.original.slice();
  s.reverse=false;
  s.firstBell=s.original.map(()=>tier===0 ? 0 : pick(random,2));
  s.reveal=[1450,1600,2140][tier]/minimumDuration;
  s.open=s.reveal+[430,420,360][tier]/minimumDuration;
}

function bellRest(s,ms,elapsed) {
  if(s.completed<1 || s.completed>=s.length || s.lastStrike==null) return;
  const start=s.lastStrike*ms;
  const end=(s.open+(1-s.open)*s.completed/s.length)*ms;
  if(elapsed<end) return [start,end,Math.min(3,(end-start)/620)];
}

const forms={'iq-01':crownForm,'iq-04':badgeForm,'iq-02':lampForm,'iq-03':bellForm};

export function memoryTierGame(game,difficulty) {
  const form=forms[game.id];
  if(!form) return game;
  const minimumDuration=duration[game.id][difficulty];
  const rules=game.id==='iq-04' ? badgeVariant(game) : game;
  const result={
    ...rules, campaignTier:difficulty, minimumDuration,
    create(random,profile) {
      const s=game.create(random,profile);
      s.memoryTier=difficulty;
      form(s,random,difficulty,minimumDuration);
      return s;
    },
  };
  if(game.id==='iq-01') {
    result.replayVariant=s=>s.crownMoves.map(move=>move.pair).join(',');
  }
  if(game.id==='iq-02' && difficulty===2) {
    result.title='还原四盏灯';
    result.instruction=()=> '记住四盏，白框里变了就点';
  }
  if(game.id==='iq-03') {
    result.restWindow=bellRest;
    if(difficulty===2) result.precisionTip='三声都等两侧指向图案再点';
  }
  return result;
}
