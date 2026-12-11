import { gameData } from './game-data.generated.js';
import { campaignSwat } from './campaign-swat.js';
import { campaignCap, campaignCart, campaignCloth, campaignDough, campaignGrill, campaignLantern } from './night-market-setup.js';
import { campaignBag, campaignBowls, campaignPan, campaignRain, campaignRice, campaignStraw } from './night-market-kitchen.js';
import { campaignBridge, campaignBubble, campaignCandles, campaignCarton, campaignQueue, campaignReceipt } from './night-market-closing.js';
import { clamp } from './night-market-common.js';

const specs = new Map(gameData['week-two'].games.map(spec => [spec.id, spec]));
const clone = value => JSON.parse(JSON.stringify(value));

const factories = {
  'w2-cart': campaignCart,
  'w2-cloth': campaignCloth,
  'w2-lantern': campaignLantern,
  'w2-cap': campaignCap,
  'w2-grill': campaignGrill,
  'w2-dough': campaignDough,
  'w2-rice': campaignRice,
  'w2-pan': campaignPan,
  'w2-straw': campaignStraw,
  'w2-bag': campaignBag,
  'w2-bowls': campaignBowls,
  'w2-rain': campaignRain,
  'w2-queue': campaignQueue,
  'w2-bubble': campaignBubble,
  'w2-receipt': campaignReceipt,
  'w2-shim': campaignBridge,
  'w2-carton': campaignCarton,
  'w2-label': campaignCandles,
  'w2-mosquito': campaignSwat,
};

// Every pair still uses the original single focus. Only the next object
// enters after the previous one settles. The second local clock is faster.
const secondForms = {
  'w2-lantern': [{marketWind:-1,marketSwing:[.91,.08]}, {marketWind:1,marketSwing:[1.02,.07]}],
  'w2-cap': [{marketBucketSweep:.065}, {marketBucketSweep:-.035,marketBucketStand:true,params:{bucketWidth:36}}],
  'w2-grill': [{marketFire:2}, {marketFire:0}],
  'w2-dough': [{marketDough:1}, {marketDough:2}],
  'w2-bubble': [{}, {params:{contact:34}}],
  'w2-shim': [{}, {mirrorBoard:true,params:{reach:112,width:49}}],
  'w2-carton': [{marketMouse:false}, {marketMouse:true,params:{period:.55}}],
  'w2-mosquito': [{}, {params:{radius:24,delay:.07}}],
};
const pairPrompts = {
  'w2-lantern':['扶稳两盏灯笼，脸亮就点','第一盏稳了，等下一盏'],
  'w2-cap':['弹进两只桶，桶口亮就弹','接住了，换下一只桶'],
  'w2-grill':['烤两串，脸亮翻一次','第一串出炉，等下一串'],
  'w2-dough':['擀两张面皮，杖亮再掉头','第一张擀好了，换下一张'],
  'w2-bubble':['刮走两个气泡，变白才点','刮走了，等下一颗'],
  'w2-shim':['连放两座桥，对岸亮就点','过桥了，等下一座'],
  'w2-carton':['等猫跳远，连盖两只箱','盖住了，等下一个箱'],
  'w2-mosquito':['拍中两次，拍面白才点','拍中了，等下一趟'],
};

function tierOptions(id, tier) {
  const hard=tier===2;
  switch(id) {
    case 'w2-lantern': return {marketSwing:[.88,.25]};
    case 'w2-cap': return {marketBucketSweep:.055,marketBucketStand:true,params:{bucketX:147,bucketWidth:40}};
    case 'w2-dough': return {marketDough:2};
    case 'w2-rice': return {params:{tolerance:hard?22:24}};
    case 'w2-rain': return {params:{halfWidth:hard?32:35}};
    case 'w2-bubble': return {params:{contact:hard?36:38}};
    case 'w2-shim': return {params:{width:hard?52:55}};
    case 'w2-label': return {params:{period:hard?.57:.61}};
    case 'w2-mosquito': return {params:{decoy:true,radius:25}};
    default: return {};
  }
}

const singleMinimums = {
  'w2-cart':5000,
  'w2-cloth':5300,
  'w2-lantern':5000,
  'w2-cap':5400,
  'w2-grill':4900,
  'w2-dough':5200,
  'w2-rice':5500,
  'w2-pan':4800,
  'w2-straw':5600,
  'w2-bag':5200,
  'w2-bowls':6400,
  'w2-rain':5300,
  'w2-queue':5500,
  'w2-bubble':5200,
  'w2-receipt':5400,
  'w2-shim':4900,
  'w2-carton':4800,
  'w2-label':5000,
  'w2-mosquito':4800,
};
const arrivalProps=['guestCup','fanWind','crownStars','dumplingCurl','shadesSide','duckSide','pearlCrown','snackHat'];
const spans=[.525,.455];
const transitionMs=155;

function mirror(game) {
  return {
    ...game,
    draw(c,p,s,view) {
      c.save(); c.translate(344,0); c.scale(-1,1);
      const hint=game.draw(c,p,s,view);
      c.restore();
      return hint;
    },
    outcome(c,t,s,hit,p,view) {
      c.save(); c.translate(344,0); c.scale(-1,1);
      game.outcome(c,t,s,hit,p,view);
      c.restore();
    },
  };
}

function partView(view,state) {
  return view ? {...view,duration:state.duration} : view;
}

function combine(game, forms, minimumDuration) {
  const [prompt, between]=pairPrompts[game.id];
  const part = s => forms[s.marketPart];
  const finish = (g,p,s) => p>=1 ? (g.timeout(s)?'win':'lose') : g.step(p,s);
  function frame(p,s) {
    const index=s.marketPart, state=active(s);
    return {index,state,progress:clamp((p-s.marketStart)/spans[index]),game:forms[index]};
  }

  // Carry input-independent props to the active picture and its outcome.
  // These keys may be assigned by the host after create.
  function active(s, update=false) {
    const state=s.marketStates[s.marketPart];
    const duration=s.duration*spans[s.marketPart];
    let changes=duration===state.duration ? null : {duration};
    for(const key of arrivalProps) {
      if(s[key]!=null && s[key]!==state[key]) (changes??={})[key]=s[key];
    }
    return changes ? Object.assign(update?state:{...state},changes) : state;
  }

  function landed(p,s) {
    if(s.marketPart===1) return (s.verdict='win');
    const state=active(s);
    const last=Math.max(forms[0].winProgress?.(state) ?? state.tick/1200,s.marketLastTap);
    s.marketDone=s.marketStart+Math.min(p,last*spans[0])+Math.min(.018,transitionMs/s.duration);
    return null;
  }

  function step(p,s) {
    if(s.verdict) return s.verdict;
    if(s.marketDone!=null) {
      if(p<s.marketDone) return null;
      s.marketStart=s.marketDone;
      s.marketPart=1;
      s.marketDone=null;
      s.marketLastTap=0;
    }
    const state=active(s,true), progress=frame(p,s).progress;
    const verdict=finish(part(s),progress,state);
    if(verdict==='lose') return (s.verdict=verdict);
    if(verdict==='win') {
      landed(p,s);
      if(s.marketDone!=null && p>=s.marketDone) return step(p,s);
      return s.verdict;
    }
    return null;
  }

  return {
    ...game, prompt, minimumDuration,
    instruction:()=>prompt,
    tip:prompt+'。第一件做好以后，还要在同一个位置等下一次。',
    precisionTip:forms[0].precisionTip+'，两次都要做准',
    lessonSteps:s=>[prompt+'。',...forms.map((g,i)=>
      (i===0?'第一件。':'第二件。')+(g.lessonSteps?.(s.marketStates[i])?.[0] ?? g.prompt))],
    openingLit:undefined, openingAction:undefined,
    retryCue:undefined, retryPlan:undefined, replanOnTap:undefined, guideHint:undefined,
    guideRadius:undefined, finishAt:undefined, solved:undefined,
    create(random,profile={}) {
      const duration=profile.duration || minimumDuration;
      return {duration,taps:0,verdict:null,marketPart:0,marketStart:0,marketDone:null,marketLastTap:0,
        marketStates:forms.map((g,i)=>g.create(random,{...profile,duration:duration*spans[i]}))};
    },
    tierFrame:frame,
    carryState(s) {
      const state=active(s);
      if(game.id==='w2-mosquito') return {...state,boarded:s.marketStates.some(item=>item.boarded)};
      return state;
    },
    readyCue(p,s) {
      const local=frame(p,s);
      return s.marketDone==null && !!part(s).readyCue?.(local.progress,local.state);
    },
    restWindow(s,duration,elapsed) {
      if(s.marketDone!=null) return null;
      const start=s.marketStart*duration, real=duration*spans[s.marketPart];
      const window=part(s).restWindow?.(active(s),real,elapsed-start);
      if(!window) return null;
      const [from,to,rate]=window;
      return [start+from,start+to,rate];
    },
    replayVariant:s=>s.marketStates ?
      s.marketStates.map((state,i)=>forms[i].replayVariant?.(state)).join('/') :
      forms[1].replayVariant?.(s),
    step,
    tap(p,s,receipt) {
      const current=s.marketPart;
      const verdict=step(p,s);
      if(verdict) return verdict;
      if(s.marketDone!=null || s.marketPart!==current) {
        if(receipt) receipt.ignored=true;
        return null;
      }
      const state=active(s,true), progress=frame(p,s).progress;
      const result=part(s).tap(progress,state,receipt);
      if(result==='lose') return (s.verdict=result);
      if(!receipt?.ignored) {
        s.taps++;
        s.marketLastTap=progress;
      }
      return result==='win' ? landed(p,s) : null;
    },
    timeout:s=>step(1,s)==='win',
    demo(s) {
      const duration=s.duration, first=clone(s.marketStates[0]), second=clone(s.marketStates[1]);
      first.duration=duration*spans[0];
      second.duration=duration*spans[1];
      const firstTaps=forms[0].demo(first);
      for(const at of firstTaps) forms[0].tap(at,first);
      finish(forms[0],1,first);
      const last=forms[0].winProgress?.(first) ?? first.tick/1200;
      const start=Math.max(last,firstTaps.at(-1) ?? 0)*spans[0]+Math.min(.018,transitionMs/duration);
      return [...firstTaps.map(p=>p*spans[0]),...forms[1].demo(second).map(p=>start+p*spans[1])];
    },
    perfect(_p,s) {
      return s.verdict==='win' && s.marketStates.every((state,i)=>forms[i].perfect(state.tick/1200,state));
    },
    precisionReview(_p,s) {
      const i=s.marketStates.findIndex((state,j)=>!forms[j].perfect(state.tick/1200,state));
      if(i<0) return undefined;
      const state=s.marketStates[i];
      return (i===0?'第一件。':'第二件。')+(forms[i].precisionReview(state.tick/1200,state) ?? forms[i].precisionTip);
    },
    completedSteps:s=>s.marketPart+Number(s.marketDone!=null || s.verdict==='win'),
    handsOff(p,s) {
      const local=frame(p,s);
      return s.marketDone!=null || !!part(s).handsOff?.(local.progress,local.state);
    },
    objectLed:undefined,
    retryHint(s,p=1) {
      const local=frame(p,s);
      return (s.marketPart===0?'第一件。':'第二件。')+part(s).retryHint(local.state,local.progress);
    },
    hint(p,s) {
      const local=frame(p,s);
      return s.marketDone!=null ? between : part(s).hint(local.progress,local.state);
    },
    draw(c,p,s,view) {
      const local=frame(p,s), state=active(s), look=partView(view,state);
      if(s.marketDone!=null) {
        const u=clamp(1-(s.marketDone-p)*s.duration/transitionMs);
        part(s).outcome(c,u*.24,state,true,local.progress,look);
        return between;
      }
      return part(s).draw(c,local.progress,state,look);
    },
    outcome(c,t,s,hit,p=1,view) {
      const local=frame(p,s), state=active(s);
      part(s).outcome(c,t,state,hit,local.progress,partView(view,state));
    },
  };
}

export function marketTierGame(game,difficulty) {
  const spec=specs.get(game.id);
  if(!difficulty || !spec) return game;
  const base=tierOptions(game.id,difficulty);
  const create=(extra={})=>{
    const variant=factories[game.id]({...spec,...base,...extra,campaignTier:difficulty,
      params:{...spec.params,...base.params,...extra.params}});
    return extra.mirrorBoard?mirror(variant):variant;
  };
  const pair=difficulty===2 ? secondForms[game.id] :
    game.id==='w2-dough' ? [{marketDough:0},{marketDough:1}] : null;
  if(pair) {
    const forms=pair.map(create);
    return combine(forms[0],forms,Math.ceil(singleMinimums[game.id]/spans[1]));
  }
  const minimumDuration=game.id==='w2-bowls' && difficulty===2 ? 7900 : singleMinimums[game.id];
  const variant=create();
  return {...variant,minimumDuration,tierFrame:(progress,state)=>({progress,state,index:0,game:variant})};
}
