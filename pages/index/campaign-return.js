import { precisionGoal } from './precision-goals.js';

// Only the previous complete ticket for each week lives on the page.
// No seeds, answers, scores, checkpoints or account credentials are kept.
export function ticketSnapshot(sheet,misses) {
  if(!sheet.marks.length || sheet.marks.some(m=>!m.earned || !Number.isInteger(misses[m.number-1]))) return null;
  const rows={};
  for(const m of sheet.marks) {
    rows[m.number]={upgrade:m.precision && !m.perfect,clean:misses[m.number-1]>0};
  }
  return rows;
}

export function returnTarget(rows,number,game) {
  const row=rows?.[number];
  if(!row || !(row.upgrade || row.clean)) return null;
  return {number,...row,tip:row.upgrade?precisionGoal(game):''};
}

export function improved(goal,perfect,misses) {
  if(!goal) return null;
  const upgrade=goal.upgrade && perfect, clean=goal.clean && misses===0;
  return upgrade || clean ? {number:goal.number,upgrade,clean} : null;
}

export function compareTicket(previous,sheet,misses) {
  if(!previous) return {};
  let upgrades=0,cleanUps=0;
  for(const m of sheet.marks) {
    if(!m.earned) continue;
    const gain=improved(previous[m.number],m.perfect,misses[m.number-1]);
    if(gain?.upgrade) upgrades++;
    if(gain?.clean) cleanUps++;
  }
  return {upgrades,cleanUps};
}

// Keep the normal action, score, joke and next-game hint. Only the small
// stage label changes on the result, even if the next preview is present.
export function returnHud(data,phase,goal) {
  if(!goal || !['cue','playing','result'].includes(phase)) return data;
  const result=phase==='result';
  const badge=result
    ? goal.upgrade && goal.clean ? '双突破' : goal.upgrade ? '新精准' : '一次过了'
    : goal.clean ? '试试一次过' : '挑战精准';
  const title=phase==='playing' && goal.upgrade ? '精准 · '+goal.tip : data.title;
  const left=result && data.left.includes('单击继续')
    ? '首过 · 单击继续' : goal.number+'关 · '+badge;
  return {...data,title,left};
}
