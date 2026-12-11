import { freshScore, restoreScore } from './score-run.js';
import { START_LIVES, newCampaignProgress } from './campaign-state.js';
import { sectionLength, campaignStageCount } from './campaign-route.js';

function key(owner) {
  return 'maya.campaign-sections.v1:'+encodeURIComponent(owner?.origin||'')+':'+encodeURIComponent(owner?.userId||'local');
}

export function loadSection(storage, owner) {
  try {
    const raw=JSON.parse(storage?.getItem(key(owner))||'null');
    if(!raw || !Number.isInteger(raw.offset) || raw.offset<0 || raw.offset>campaignStageCount ||
      raw.offset%sectionLength!==0 || !Array.isArray(raw.marks) || !Array.isArray(raw.misses)) return null;
    const {offset}=raw;
    const scoring=restoreScore(raw.scoring);
    if(scoring.cleared!==offset || scoring.points!==offset || scoring.bossCleared) return null;
    return {progress:{...newCampaignProgress(),offset,lives:START_LIVES,score:scoring.points,scoring},
      marks:raw.marks.slice(0,offset).map(m=>m===true),
      misses:raw.misses.slice(0,offset).map(m=>Number.isSafeInteger(m)&&m>0?Math.min(m,3):0),
      pendingStory:offset>0 && raw.pendingStory===true};
  } catch { return null; }
}

export function saveSection(storage, owner, section) {
  const {progress,marks,misses,pendingStory}=section;
  try {
    storage?.setItem(key(owner),JSON.stringify({offset:progress.offset,scoring:progress.scoring,
      marks,misses,pendingStory}));
  } catch { /* Storage may be unavailable in isolated glasses sessions. */ }
}

export function sectionStart(progress=newCampaignProgress(), marks=[], misses=[], pendingStory=false) {
  return {progress:{...progress,lives:START_LIVES,scoring:{...(progress.scoring || freshScore())}},
    marks:marks.slice(0,progress.offset),misses:misses.slice(0,progress.offset),pendingStory};
}
