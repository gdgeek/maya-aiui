import { sequenceOption } from './chapter-decisions.js';
import { observationHint } from './guide-observation.js';
import { badgeAnswerName, badgeDecision, badgeWindowEnd } from './campaign-tier-memory.js';

const place = ['左','中','右'];
export const lampName=i=>'第'+'一二三四'[i]+'盏';
export const onBeat = offset => Math.abs(offset)<=.2+1e-9;

// A readable badge or a selected lid/bell remains actionable after the
// precision beat. Hold the cue until that choice actually leaves the screen.
export function memoryDeadline(id,s,at) {
  if(id==='iq-04') return (s.badgeOrder ? badgeWindowEnd(s,at) : 1)-1e-9;
  const count=id==='iq-01'?s.size:id==='iq-03'?s.length*s.choices:0;
  if(!count) return null;
  const width=(1-s.open)/count;
  return Math.min(1,s.open+(1+Math.floor((at-s.open)/width))*width)-1e-9;
}

// Each lid and bell gets the same mark, including decoys. Name the
// intended object first, then invite the tap when its own mark appears.
// A late frame past the centre can still catch the end of that turn.
function beatLine(p,s,n,i,name,mark) {
  const span=(1-s.open)/n;
  const offset=(p-(s.open+(i+.5)*span))/span;
  if(offset>=.5) return '';
  if(offset<0 && !onBeat(offset)) return name+'，等'+mark;
  return name+'，点一下';
}

export function memoryGuide(game,s,guide,p,preparing=false) {
  const id=game.id;
  if(!guide || (id!=='iq-01' && id!=='iq-02' && id!=='iq-03' && id!=='iq-04')) return '';
  const observe=observationHint(id,s,p,preparing);
  if(observe) return observe;
  switch(id) {
    case 'iq-01':
      if(s.memoryWaitAt!=null) return place[s.target]+'盖，变白就点';
      return beatLine(p,s,s.size,s.target,place[s.target]+'盖','黑宝石');
    case 'iq-04':
      if(s.badgeOrder) {
        const answer=badgeAnswerName(s.badgeCorrect);
        return badgeDecision(s,p)===s.badgeCorrect ? answer+'，点一下' : '等「'+answer+'」';
      }
      return s.truth?'左右一样，点一下':'不同，不用点';
    case 'iq-02': {
      // Read the live switches, so an accidental toggle can be undone
      // while the white frame is still on the same lamp.
      const i=s.answer.findIndex((on,j)=>on!==s.expected[j]);
      if(i<0) return '都对了，停手';
      const active=Math.floor((p-s.open)/(1-s.open)*s.size);
      if(active<i) return '等'+lampName(i)+'出现白框';
      if(active>i) return '';
      return lampName(i)+'，点一下'+(s.expected[i]?'打开':'关掉');
    }
    case 'iq-03': {
      if(s.completed>=s.length) return s.length===3?'三声都对了，停手':'两声都对了，停手';
      const note=s.expected[s.completed];
      const name='第'+'一二三'[s.completed]+'声'+(note?'月亮':'星星');
      return beatLine(p,s,s.length*s.choices,s.completed*s.choices+sequenceOption(s,s.completed,note),name,'两侧指向图案');
    }
  }
}
