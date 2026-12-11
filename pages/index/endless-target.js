import { approachingWingStar } from './endless-flight.js';

// The next landmark is close enough to chase even on a first run. A nearer
// personal best takes precedence. Neither changes the simulation or score.
const valid = n => Number.isSafeInteger(n) && n >= 0;
const unitFor = id => id === 'endless-descent' ? '层' : '秒';

function landmarkSpan(id,score) {
  if (id==='endless-descent') {
    if (score<2) return [0,2];
    if (score<5) return [2,5];
    if (score<10) return [5,10];
    const start=score-score%10;
    return [start,start+10];
  }
  if (score<5) return [0,5];
  if (score<10) return [5,10];
  if (score<20) return [10,20];
  if (score<30) return [20,30];
  const start=score-score%15;
  return [start,start+15];
}

// Both games simulate at 120 Hz. Anchor a reaction to the actual landing
// or whole second, even when the next display callback arrives much later.
export function chaseTick(id,state) {
  return id==='endless-descent' ? Math.max(0,state.landedAt) : state.seconds*120;
}

// Keep personal progress out of simulation snapshots and practice forks.
// A new best arriving from storage can move the flag, but cannot earn a
// celebration. Only advancing the actual floor or second can do that.
export function advanceChase(previous,id,score,best,tick) {
  if (!valid(score)) return null;
  if (!valid(best)) best=null;
  const same=previous?.id===id && previous.best===best;
  if (same && previous.score===score) return previous;
  const [base,next]=landmarkSpan(id,score);
  const record=best!==null && score>best;
  const kind=best===score?'break':best!==null && score<best && best<=next?'tie':'landmark';
  const start=kind==='break'?score:record?Math.max(base,best+1):base;
  const target=kind==='break'?score+1:kind==='tie'?best:next;
  let event=null;
  if (same && score>previous.score) {
    if (record && previous.score<=best) event='record';
    else if (score===best) event='tie';
    else if (score===base) event='landmark';
  }
  return {id,score,best,start,target,kind,event,record,at:tick};
}

export function chaseLabel(chase) {
  if (!chase) return '';
  const {id,score,best,target,kind,record}=chase;
  const unit=unitFor(id);
  if (kind==='break') return (best ? '已追平 · ' : '')+'再1'+unit+'破纪录';
  if (kind==='tie') return '还差'+(target-score)+unit+'追平纪录';
  if (record && score===best+1) return '新纪录！'+score+unit;
  if (score===0) return id==='endless-descent'?'先到第2层':'先飞满5秒';
  if (chase.start===score) return score+unit+'达成 · 下一站 '+target+unit;
  if (record) return '新高 · 再'+(target-score)+unit+'到'+target+unit;
  return (id==='endless-descent'?'距第':'距')+target+unit+'还差'+(target-score)+unit;
}

export function endlessTarget(id,score,best) {
  return chaseLabel(advanceChase(null,id,score,best,0));
}

export function endlessComparison(id, score, best) {
  if (!valid(score)) return '';
  if (!valid(best)) return '首次纪录';
  const unit = unitFor(id);
  if (score === best) return '追平纪录';
  return score > best ? '新纪录 +' + (score-best) + unit : '差' + (best-score) + unit + '追平';
}

// These are side goals for this run only. Keep the route, danger hint and
// record visible. Their timers follow the simulation through pause and replay.
const hats=['单晶帽','双翼帽','三尖冠'];
function nextHat(n) {
  return n>=9 ? '三尖冠已戴好' : '再收'+(3-n%3)+'颗戴'+hats[Math.floor(n/3)];
}

export function skillTip(id,s) {
  if (id==='endless-descent') return s.gems ? '晶石 '+s.gems+' · '+nextHat(s.gems) : '第3层起，落在短线间收晶石';
  return s.earnedStars ? '本局接住翼星 '+s.earnedStars+' 颗' : '险避三次出翼星，接住才算';
}

export function skillCall(id,s) {
  if (s.ended) return '';
  if (id==='endless-descent') {
    if (s.gems && s.tick-s.gemAt<144) {
      const n=s.gems;
      if (n<=9 && n%3===0) return '戴上'+hats[n/3-1]+'！';
      return '晶石 '+n+' · '+nextHat(n);
    }
    if (s.floor===2) return '落在短线间可收晶石';
    if (!s.gems && s.floor===5) return '先接稳，顺路再收晶石';
    return '';
  }
  if (s.earnedStars && s.tick-s.earnedAt<144) return '翼星收藏 · 第 '+s.earnedStars+' 颗';
  if (approachingWingStar(s)) return '看准空路再接翼星';
  if (s.dodges && s.tick-s.dodgeAt<144) return '险避 '+s.dodges+'/3 · 满三出翼星';
  return '';
}

export function skillResult(id,s) {
  if (id==='endless-descent') return s.gems ? '晶石'+s.gems+'颗' : '';
  return s.earnedStars ? '翼星'+s.earnedStars+'颗' : '';
}
