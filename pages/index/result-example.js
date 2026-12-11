import { lampName } from './guide-memory.js';
import { openingAction } from './campaign-handoff.js';
import { canFinish, drawRound, playTap, playableStep, roundInstruction, updateRound } from './round-runtime.js';
import { observationHint, readingCaption } from './guide-observation.js';
import { createArcadeCues, memoryAudio } from './arcade-cues.js';
import { badgeAnswerName } from './campaign-tier-memory.js';

// Only explain a comparison after both faces have actually appeared.
function reason(game,s,hint) {
  if(game.carryState && game.campaignTier) return hint;
  switch(game.id) {
    case 'strange-01': return s.truth ? '同章，点一下放行' : '章不同，等到结束';
    case 'strange-12': return (s.truth?'图案一样，':'图案不同，')+
      (s.decision===s.truth?'保持':'切到')+(s.truth?'勾':'叉');
    case 'iq-04': return s.badgeOrder ? '选「'+badgeAnswerName(s.badgeCorrect)+'」' :
      s.truth ? '左右两个图案都没换，认领工牌' :
      game.replayVariant(s)==='swap' ? '两个图案交换了左右，别认领' :
        (s.shown[0]!==s.alternate[0]?'左':'右')+'边图案变了，别认领';
    case 'scifi-01':
      if(s.completed<s.requests.length && s.mode!==s.requests[s.completed]) return '两片不同，点一下换';
      return !s.completed?'第一道配好了，等过门再看':'第二道也一样，继续等';
    case 'reality-03': {
      if(s.plan.every((v,i)=>v===s.lamps[i])) return '两杯都配好了，不用点';
      const i=s.plan[0]!==s.lamps[0]?0:1;
      return (i?'第二杯':'第一杯')+'要'+(s.plan[i]?'满':'空')+'，点一下改';
    }
    case 'reality-02': {
      const n=s.batches.find((v,i)=>!s.taken[i] && s.batches.some((m,j)=>j!==i && v+m===s.goal));
      return s.total?'再收'+n+'只，正好凑齐四只':'先收'+n+'只，给另外'+(s.goal-n)+'只留位置';
    }
    case 'iq-01': return '王冠在'+['左边','中间','右边'][s.target]+'，黑宝石出现了';
    case 'iq-02': {
      const i=s.answer.findIndex((v,j)=>v!==s.expected[j]);
      return lampName(i)+'原来是'+(s.expected[i]?'亮的，把它点亮':'灭的，把它关掉');
    }
    case 'iq-03': {
      return '第'+'一二三'[s.completed]+'声是'+(s.expected[s.completed]?'月亮':'星星')+'，两侧指向它就敲';
    }
    default: return hint;
  }
}

// A launch starts a relative clock. Keep each of the player's actual beats
// while the rest of the shifted route still earns the stamp. Never move
// a fixed scan or a memory reveal to fit an unrelated contact.
function matchLaunch(game,s,taps,history) {
  if(game.carryState && game.campaignTier) return null;
  if(!history?.taps.length || !openingAction(game,s,game.prompt)) return null;
  let matched=0;
  for(const press of history.taps) {
    const at=press.at;
    if(matched===taps.length || press.ignored || !(at>=(taps[matched-1]??0) && at<1)) break;
    const plan=taps.map((t,i)=>i<matched?t:i===matched?at:at+(t-taps[matched]));
    if(plan[plan.length-1]>=1 || !canFinish(game,s,0,plan,true)) break;
    taps.splice(0,taps.length,...plan);
    matched++;
  }
  return matched;
}

// Rebuild only the first differing contact from the last shared pose.
// A late press can lie beyond the demo's next action, so advance a copy.
function originalBeat(game,s,p,at) {
  if(!(at>=p && at<1)) return null;
  const state=JSON.parse(JSON.stringify(s));
  do {
    p=Math.min(at,p+.025);
    if(updateRound(game,p,state).verdict) return null;
  } while(p<at);
  return {state,at};
}

// The caller supplies a fresh state with the original seed and rules clock.
// The display clock may include warmup or recovery. Never write it into s.
export function createExample(game,s,duration=s.duration,history=null,play=null) {
  if(game.endless || !game.demo || !game.outcome) return null;
  const taps=game.demo(s).slice();
  const matched=matchLaunch(game,s,taps,history);
  let original=matched===0 ? originalBeat(game,s,0,history.taps[0].at) : null;
  const waitAt=(s.checkAt ?? s.reveal ?? s.gates?.[0] ?? s.serveAt ?? 0)+200/duration;
  let p=0, index=0, hold=0, waited=false, verdict=null, ending=0;
  let hint=roundInstruction(game,s);
  // With a fixed scan, compare only before either route has acted.
  // Once paths diverge, a timestamp alone no longer identifies a pose.
  const first=history?.taps[0]?.at;
  let contactAt=matched==null && first!=null && first<1 && (!taps.length || (taps[0]-first)*duration>=300)
    ? first : null;
  let contactHold=0;

  // Keep memory sounds in sync. Use a private observer on the example
  // clock, including its first frame and the actual strike after each hold.
  // Repainting a frozen example must never play the note a second time.
  const notes=play && memoryAudio(game,s) ? createArcadeCues(game) : null;
  function sound(note) { if(note) play(note); }
  sound(notes?.update(0,s));

  function step(ms) {
    if(verdict) {
      ending=Math.min(1,ending+ms/850);
      return;
    }
    if(contactHold>0) {
      contactHold=Math.max(0,contactHold-ms);
      return;
    }
    // Start each reading pause on the frame that reaches the decision.
    // Keep the exact contact frame too, even when the next tap is close.
    if(hold>0) {
      hold=Math.max(0,hold-ms);
      if(!hold) {
        if(taps.length) {
          verdict=playTap(game,p,s,null).verdict;
          sound(notes?.tap(p,s,verdict));
          index++;
          if(index===matched && taps[index]!=null && history.taps[index])
            original=originalBeat(game,s,p,history.taps[index].at);
        } else waited=true;
      }
      return;
    }
    const at=taps.length ? taps[index] : waited ? null : waitAt;
    const compareAt=original && !original.shown ? Math.min(original.at,at) : 1;
    p=Math.min(1,at ?? 1,contactAt ?? 1,compareAt,p+ms/duration);
    const result=updateRound(game,p,s);
    verdict=result.verdict;
    sound(notes?.update(p,s,verdict));
    hint=result.hint || game.prompt;
    if(!verdict && original && !original.shown && p===compareAt) {
      original.shown=true;
      contactHold=1050;
    }
    if(!verdict && p===contactAt) {
      contactAt=null;
      contactHold=800;
    }
    if(!verdict && p===at) hold=matched!=null && index<matched?500:1000;
  }

  function advance(ms) {
    if(!(ms>0) || ending>=1) return;
    step(playableStep(ms));
  }

  function draw(ctx,data) {
    const hud={...data,left:'原题示范 · 不计分',nextAction:'',prompt:hint};
    if(history && ending>=1) hud.left='原局 '+history.count+' 下 · 不计分';
    const tappedAt=taps[index-1] ?? null;
    const view={duration,tappedAt,quietTimer:true,centerTimer:true,focusPlay:true};
    if(contactHold && original) {
      const {state,at}=original;
      const painted=drawRound(ctx,game,at,state,view);
      hud.context='原局 · 第'+(index+1)+'下'+(history.taps[index].ignored?'没生效':'');
      hud.focus=(typeof painted==='string' && painted) || game.hint(at,state) || game.prompt;
      return hud;
    }
    hud.context=contactHold
      ? (history.taps[0].ignored?'原局 · 第一下没生效':'原局 · 你在这里点了第一下')
      : '';
    if(verdict) {
      const win=verdict==='win';
      game.outcome(ctx,ending,s,win,p,view);
      const precise=win && game.perfect?.(p,s);
      hud.precise=!!precise;
      hud.title=!win?'示范结束':(taps.length?'共点 '+index+' 下':'全程没点')+(precise?' · 精准通过':' · 通过');
      hud.prompt=!taps.length ? reason(game,s,hint) : precise && game.precisionTip || game.prompt;
      hud.focus=ending>=1 && history
        ? '原局 '+history.count+' 下 · 示范 '+index+' 下' : hud.title;
      if(ending>=1) {
        hud.context='';
        hud.sameCount=history?.count===index;
      }
    } else {
      const at=taps[index];
      // At the original press show the unassisted object. A demonstration
      // arrow could otherwise cover the very signal the player saw.
      if(at!=null && !contactHold) view.guide={at,after:tappedAt};
      const painted=drawRound(ctx,game,p,s,view);
      const observe=readingCaption(game,s,p) || observationHint(game.id,s,p);
      if(game.id==='reality-03' && p<s.serveAt && (!taps.length || taps[index]==null)) {
        hud.title='第一杯配好了，等换杯';
        hud.prompt='把手换边，再比一次';
        hud.focus=hud.prompt;
      } else if(observe) hud.title=observe;
      else if(!taps.length) {
        hud.title=game.id==='scifi-01' && !s.completed?'先看第一道门':'这一题不用点，等到结束';
        hud.prompt=reason(game,s,hint);
        hud.focus=hud.prompt;
      } else if(hold) {
        if(matched!=null && index<matched) hud.context='示范 · 跟你同一拍';
        else if(index===matched && index===history?.count) hud.context='示范 · 补上这一下';
        else if(original && index===matched)
          hud.context=original.at<p?'示范 · 比刚才晚':original.at>p?'示范 · 比刚才早':'示范 · 看准信号';
        hud.title='示范在这里点第 '+(index+1)+' 下';
        hud.prompt=reason(game,s,hint);
        hud.focus='第'+(index+1)+'下 · '+hud.prompt;
      } else if(tappedAt!=null && (p-tappedAt)*duration<350) {
        hud.title='刚点了第 '+index+' 下';
        hud.prompt=game.hint(p,s) || game.prompt;
      } else hud.title=at==null?'接下来不用点':painted || game.hint(p,s) || game.prompt;
      if(contactHold) hud.focus=observe || game.hint?.(p,s) || hint;
      if(!hud.context) hud.context='示范 · 单击继续 · 双击看原局';
    }
    if(!hud.focus) hud.focus=hud.title;
    return hud;
  }
  return {advance,draw,get progress(){return p;},get done(){return ending>=1;},get won(){return verdict==='win';}};
}
