import { createPreviewAudio } from './arcade-audio.js';
import { advanceChase, chaseTick, chaseLabel, endlessComparison, skillCall, skillTip, skillResult } from '/pages/index/endless-target.js';
import { createEndlessReplay } from '/pages/index/endless-replay.js';
import { createRoundFeedback } from '/pages/index/round-feedback.js';
import { campaignDuration, nextRecovery, campaignStages, weekOneStages } from '/pages/index/catalog.js';
import { switchScan } from '/pages/index/switch-scan.js';
import { layoutSample, rememberLayout, shuffleLayout } from '/pages/index/round-variety.js';
import { roundRandom } from '/pages/index/round-order.js';
import { precisionGoal } from '/pages/index/precision-goals.js';
import { nextOpening } from '/pages/index/opening-story.js';
import { campaignHandoff, handoffDuration, campaignWinLine, reviewHandoff } from '/pages/index/campaign-handoff.js';
import { drawRound, guideLabel } from './timing-overlay.js';
import { createRoundState, roundInstruction, openingGuide, missedBeat, retrySupport, playTap, extendGuide, renewGuide, campaignBriefing, campaignResultTime, playableStep, outcomeProgress, tapRound, updateRound } from '/pages/index/round-runtime.js';

const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
// Shared links replay the layout only. Practice, help and stamps stay local.
const linkedSeed = query.get('seed');
const hasLinkedSeed = /^\d{1,10}$/.test(linkedSeed) && Number(linkedSeed) <= 0xffffffff;
if (hasLinkedSeed) $('seed').value = linkedSeed;
const firstWeek = query.get('week') === '1';
const offset = firstWeek ? 0 : weekOneStages.length;
const stages = firstWeek ? weekOneStages : campaignStages.slice(offset);
const games = stages.map(({ game, tier, duration, openingLesson }) => ({
  ...game, duration, profile: { tier, difficulty: tier / 2, duration, openingLesson },
}));
document.querySelectorAll('nav a')[firstWeek ? 0 : 1].setAttribute('aria-current', 'page');
if (firstWeek) {
  document.title = '码鸭制造 · 第一周战役重绘';
  document.querySelector('h1').textContent = '第一周 · 从寄出月亮开始';
  document.querySelector('.how').textContent = '点画面或按空格，相当于单击镜腿。有些关要等，等到结束也能过关。';
}
const pad = n => String(n).padStart(2, '0');
let index, game, state, phase, started, progress, taps, mode, hold, step, pausedAt;
let lessonEnd, clockDuration, misses = 0, recovery = 0, lastBeat = 0, beatSupport;
let continuous = query.get('play') === '1';
let nextAt = null, nextPreview = null, cueOnScreen = false;
let reviewPreview = null;
let transitionMs = 1500, changeNotice = '';
const lastInstructions = new Map(), recentLayouts = new Map();
let guide, tappedAt, ignoredTap, cueDuration, resultAt;
let recentTaps = [], tapCount = 0;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const isDescent = () => game.id === 'endless-descent';
const flightView = { avatar: null };
const bossRound = $('bossRound');
const requestedBoss = Number(query.get('boss'));
const flight = games.find(entry => entry.id === 'endless-flight');
if (flight?.practiceBoss) {
  for (let sector = 0; sector < 12; sector++) {
    const name = flight.bossNames[sector % flight.bossNames.length];
    const mix = sector >= 6 ? ' · 半血混招' : '';
    bossRound.add(new Option(`练习第 ${sector + 1} 轮 · ${name}${mix}`, String(sector + 1)));
  }
  if (Number.isInteger(requestedBoss) && requestedBoss >= 1 && requestedBoss <= 12) {
    bossRound.value = String(requestedBoss);
  }
}
const defaultBossNote = $('bossNote').textContent;
let portraitRequest = 0;

const audio = createPreviewAudio($('beatSound'));
let feedback, resultSoundAt = null, chain = 0;

function syncMusic() {
  const part = phase === 'playing' ? game.starPart?.(state) : null;
  audio.syncStar(part, state.starUntil, state.tick);
}

function newRound(entry, seed) {
  const profile = entry.profile || { duration:entry.duration, tier:0 };
  return createRoundState(entry, roundRandom(entry.id, seed), { ...profile, roundSeed:seed });
}

function paint(canvas, entry, round, p, timed, result, animation = 1, timing) {
  const ctx = canvas.getContext('2d');
  const scale = canvas.width / 344;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, 344, 91);
  ctx.lineCap = ctx.lineJoin = 'round';
  const options = timing || (reducedMotion.matches ? {reducedMotion:true} : undefined);
  const view = entry.id === 'endless-flight' ? {...options,avatar:flightView.avatar} : options;
  if (result && entry.outcome) entry.outcome(ctx, animation, round, result === 'win', p, view);
  else if (timed) drawRound(ctx, entry, p, round, view);
  else entry.draw(ctx, p, round, view);
}

function label(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value;
}

// Each week has one endless game. Save only its high-water mark in this tab.
// Capture eligibility at creation: continuing a guided descent changes mode
// to play halfway down, but it is still the same practice run.
const marathon = games.find(entry => entry.endless);
const bestKey = 'maya.preview.best.v1.' + marathon.id;
const bestUnit = marathon.id === 'endless-descent' ? '层' : '秒';
let best = null, memoryBest = false, attemptBest = null, countsForBest = false, chase = null;

function restoreBest() {
  try {
    const raw = sessionStorage.getItem(bestKey);
    const value = Number(raw);
    if (/^\d+$/.test(raw) && Number.isSafeInteger(value) && (best == null || value > best)) best = value;
  } catch { memoryBest = true; }
}

function bestLabel() {
  return best == null ? '暂无纪录' : '最佳 ' + best + ' ' + bestUnit;
}

function showEndlessProgress(ended) {
  const score = isDescent() ? state.floor : state.seconds;
  chase = countsForBest && !ended ? advanceChase(chase,game.id,score,attemptBest,chaseTick(game.id,state)) : null;
  // Commit each new high once. Switching weeks, reloading or leaving through
  // the pause dialog preserves the actual last simulated floor or second.
  if (countsForBest && phase !== 'ready' && (best == null || score > best)) {
    best = score;
    try { sessionStorage.setItem(bestKey, String(best)); }
    catch { memoryBest = true; }
    label('endlessBadge', '无尽挑战 · ' + bestLabel());
  }
  const practice = drill ? '分段练习' : isDescent() ? (mode === 'demo' ? '示范' : '跟练及接续') : 'Boss 练习';
  label('endlessTarget', !countsForBest ? practice + '不计纪录' : ended ?
    endlessComparison(game.id, score, attemptBest) : chaseLabel(chase));
  // Keep the first instruction about survival. A practice fork inherits
  // earlier pickups, so never present those as a fresh collection.
  const bonus=ended && skillResult(game.id,state);
  const opening=isDescent() ? state.floor<2 : !state.totalDodges && state.seconds<5;
  label('endlessSkill',bonus ? (drill?'含原局已有':countsForBest?'本局':'演练')+' · '+bonus :
    opening && !ended && phase!=='paused' ? (isDescent()?'先接住前两层':'先躲开前两波') :
    skillCall(game.id,state) || skillTip(game.id,state));
  label('endlessBest', (memoryBest ? '仅当前页面 · ' : '本标签页 · ') + bestLabel());
}

// Scrubbing paints a separate canvas. Only an explicit practice action
// branches the simulation. Keep the original result and one restart point,
// even when the player branches again after a practice mistake.
const replayHz = 120;
let recorder = null, original = null, drill = null, playback = null;
let suggestion = null, drillPlan = null, firstDrillTick = null;
const seek = $('replaySeek');
const replayProgress = tick => tick * 1000 / (replayHz * clockDuration);

function stopPlayback() {
  playback = null;
  const restart = recorder && Number(seek.value) === recorder.end;
  label('replayPlay',restart ? ($('otherRoute').hidden ? '从头半速播放' : '重看对照') : '半速播放');
}

function pairViews(show) {
  $('otherRoute').hidden = $('actualLabel').hidden = !show;
  $('replayViews').classList.toggle('paired',show);
  $('compareRoute').setAttribute('aria-pressed',String(show));
  label('compareRoute',show ? '收起对照' : '对照慢放');
}

function closeReplay() {
  pairViews(false);
  suggestion = null;
  stopPlayback();
  $('replayPanel').hidden = true;
  $('replayToggle').setAttribute('aria-expanded','false');
  label('replayToggle','回看失误');
}

// The two pictures share one clock. Before the suggested action their
// history is identical. After it, only the independent copy changes course.
function drawAlternative(tick, actual) {
  const at = suggestion.tick;
  if (tick < at) {
    label('otherLabel','还没到建议时刻');
    paint($('otherBoard'),game,actual,replayProgress(tick),false);
    return;
  }
  const alternative = recorder.exampleFrame(tick);
  label('otherLabel',tick === recorder.end ? '另一种走法 · 已避开这次失误' :
    tick === at ? suggestion.hint : '另一种走法 · 暂时不再点');
  paint($('otherBoard'),game,alternative,replayProgress(tick),false);
}

function drawReplay(tick) {
  seek.value = tick;
  const sample = recorder.frame(tick);
  const p = replayProgress(tick);
  paint($('replayBoard'),game,sample,p,false);
  const paired = !$('otherRoute').hidden;
  if (paired) drawAlternative(tick,sample);
  const left = (recorder.end-tick) / replayHz;
  const time = (recorder.recentTap(tick) ? '原局单击 · ' : '') + (left ? '失误前 ' + left.toFixed(2) + ' 秒' : '失误瞬间');
  label('replayTime',time);
  seek.setAttribute('aria-valuetext',time);
  const advice = suggestion?.tick === tick ? '建议动作 · '+suggestion.hint : '';
  label('replayHint',advice || (sample.ended ? (paired ? '拖动滑条对照两条路线，或点「练这一步」亲手试。' :
    '已经到最后一刻了，往回拖一点再练。') : game.hint(p,sample)));
  if (paired) label('actualLabel',sample.ended ? '刚才的走法 · 失误' : '刚才的走法');
  $('replayPractice').disabled = !!sample.ended || !left;
}

function openReplay(tick = recorder.start, paired = false) {
  $('replayPanel').hidden = false;
  $('replayToggle').setAttribute('aria-expanded','true');
  label('replayToggle','收起回看');
  label('replayCause','原局提示　'+game.endHint(state));
  seek.min = recorder.start;
  seek.max = recorder.end;
  suggestion = recorder.suggestion();
  label('replayPractice',suggestion ? '从滑条处自由练' : '从这里练习');
  $('replayAdvice').hidden = $('adviceMark').hidden = !suggestion;
  if (suggestion) {
    const seconds = ((recorder.end-suggestion.tick)/replayHz).toFixed(2);
    label('adviceTime','▼ 失误前 '+seconds+' 秒');
    label('adviceAction',suggestion.hint);
    $('adviceMark').style.setProperty('--at',(suggestion.tick-recorder.start)/(recorder.end-recorder.start));
  }
  pairViews(paired && !!suggestion);
  drawReplay(tick);
  stopPlayback();
  seek.focus({preventScroll:true});
  $('replayPanel').scrollIntoView({block:'nearest'});
}

function togglePlayback() {
  if (playback) return stopPlayback();
  if (Number(seek.value) === recorder.end) drawReplay($('otherRoute').hidden ? recorder.start : suggestion.tick);
  playback = { at:performance.now(), tick:Number(seek.value) };
  label('replayPlay','暂停回看');
}

function replayFrame(now) {
  const elapsed = Math.max(0,now-playback.at);
  const tick = Math.min(recorder.end,playback.tick + Math.floor(elapsed*replayHz/2000));
  if (tick !== Number(seek.value)) drawReplay(tick);
  if (tick === recorder.end) stopPlayback();
}

function focusGame() {
  $('screen').focus({preventScroll:true});
  document.querySelector('.arcade').scrollIntoView({block:'start'});
}

function drillCue(ended,paused) {
  if (!drillPlan && $('turnMeter').hidden && $('timeTurn').hidden && $('drillReport').hidden) return '';
  const timed = drillPlan?.timed;
  const passed = drillPlan && state.tick > drillPlan.goal;
  const meter = $('turnMeter');
  $('timeTurn').hidden = !(passed && drillPlan.tap && !timed && drillPlan.tick-drillPlan.lead>=48);
  $('drillReport').hidden = !(timed && ended);
  if (timed && ended) {
    const delta = firstDrillTick-drillPlan.tick;
    const timing = firstDrillTick==null ? '这次没有点' : delta===0 ? '第一下和示范同时' :
      '第一下比示范'+(delta<0?'早':'晚')+(Math.abs(delta)/replayHz).toFixed(2)+' 秒';
    label('drillReport',timing+'。'+(passed?'你越过了上次的失误点。':'按 R 可以重练这一段。'));
  }
  meter.hidden = !(timed && !ended && firstDrillTick==null && state.tick<=drillPlan.tick+15);
  if (meter.hidden) return '';
  const fraction = Math.min(1,(state.tick-drillPlan.lead)/(drillPlan.tick-drillPlan.lead));
  meter.style.setProperty('--fill',100*fraction+'%');
  meter.classList.toggle('due',fraction>=1);
  if (paused) return '已暂停';
  return fraction>=1 ? '现在点一下' : '白条走满时点一下';
}

function resetDrill() {
  closeReplay();
  audio.stop();
  cancelHold();
  countsForBest = false;
  firstDrillTick = null;
  recorder = drill.fork(drill.end);
  state = recorder.frame(recorder.end);
  progress = replayProgress(state.tick);
  phase = 'ready';
  mode = 'play';
  taps = [];
  step = 0;
  lessonEnd = Infinity;
  hold = tappedAt = null;
  feedback = createRoundFeedback(game,clockDuration,name => audio.play(name));
  render();
  focusGame();
}

$('replayToggle').onclick = () => $('replayPanel').hidden ? openReplay() : closeReplay();
$('closeReplay').onclick = () => { closeReplay(); $('replayToggle').focus(); };
$('replayPlay').onclick = togglePlayback;
seek.onpointerdown = stopPlayback;
seek.oninput = () => { drawReplay(Number(seek.value)); stopPlayback(); };
$('compareRoute').onclick = () => {
  if (!suggestion) return;
  const show = $('otherRoute').hidden;
  pairViews(show);
  drawReplay(show ? suggestion.tick : Number(seek.value));
  stopPlayback();
  if (show) togglePlayback();
};

function branchReplay(plan) {
  const selected = Number(seek.value);
  const tick = plan ? plan.tick : selected;
  if (tick >= recorder.end) return;
  original ??= {state,progress,recorder,countsForBest,attemptBest,tick:selected,paired:!$('otherRoute').hidden};
  drillPlan = plan ? {...plan,goal:recorder.end,lead:recorder.leadIn(tick)} : null;
  drill = recorder.fork(tick);
  resetDrill();
}
$('replayPractice').onclick = () => branchReplay(null);
$('practiceRoute').onclick = () => { if (suggestion) branchReplay(suggestion); };
// After a frozen rehearsal, let the player time the same turn at speed.
// The lead-in contains no recorded actions that would need to be injected.
$('timeTurn').onclick = () => {
  if (!drillPlan || $('timeTurn').hidden) return;
  drillPlan = {...drillPlan,timed:true};
  drill = drill.fork(drillPlan.lead);
  resetDrill();
};
$('returnReplay').onclick = () => {
  audio.stop();
  cancelHold();
  ({ state, progress, recorder, countsForBest, attemptBest } = original);
  const {tick,paired} = original;
  original = drill = drillPlan = null;
  phase = 'lose';
  render();
  openReplay(tick,paired);
};
$('official').onclick = () => {
  bossRound.value = '0';
  choose(index,false,'play',true);
  focusGame();
};

// One best stamp per ordinary game. Weeks have separate keys so navigating
// between them never replaces the other week's page-local records.
const stampKey = 'maya.preview.stamps.v1.week' + (firstWeek ? 1 : 2);
const ordinary = games.filter(entry => !entry.endless);
const stamps = new Map();
let stampPractice = false, practiceGains = 0, pendingUpgrades = [];

// Keep the ticket local. A shared URL still opens just the current layout.
let encore = null;
function encorePool() {
  return ordinary.filter(g=>g.precisionTip && stamps.has(g.id)).map(g=>games.indexOf(g));
}

function drawEncore() {
  const pool = encorePool();
  const previous = encore.route || [];
  return [0,1,2].map(i=>{
    // Progress through the campaign in thirds. Open with a familiar star,
    // then favour stamps that can still improve. Rotate when possible.
    const block = pool.slice(Math.floor(i*pool.length/3),Math.floor((i+1)*pool.length/3));
    const fresh = block.filter(n=>!previous.some(slot=>slot.n===n));
    const choices = fresh.length ? fresh : block;
    const preferred = choices.filter(n=>stamps.get(games[n].id)===(i ? 1 : 2));
    const bag = preferred.length ? preferred : choices;
    const [pick,seed] = crypto.getRandomValues(new Uint32Array(2));
    return {n:bag[pick%bag.length],seed};
  });
}

function showEncore() {
  $('encore').hidden = !encore;
  $('continuous').disabled = $('seed').disabled = !!encore;
  label('startEncore',encore ? '回到三关返场' : '三关返场');
  label('encoreHint',encore ? '换关或刷新会结束本组。已拿到的章照常保留。' :
    '从已通过的带星关卡里抽三关。第一次就过算首过，重试也能拿精准。退出时原关从头开始。');
  if (!encore) return;
  const {route,pos} = encore;
  const first = route.filter(s=>s.first).length;
  const stars = route.filter(s=>s.star).length;
  const done = pos===2 && phase==='win';
  $('swapEncore').hidden = !done;
  const clean = route.filter(s=>s.firstStar).length;
  if (done) encore.best = Math.max(encore.best ?? 0,clean);
  $('encoreBest').hidden = encore.best==null;
  label('encoreBest',(done ? '这次有 '+clean+' 关一次拿到精准。' : '') +
    '同组最好 '+(encore.best ?? 0)+'/3。'+(done && clean<3 ? '再闯一次，试试第一把就拿星。' : ''));
  label('encoreScore',(done ? clean===3 ? '满星首过！' : '三关完成！' : '三关返场') +
    ' · 首过 '+first+'/3 · ★ 精准 '+stars+'/3');
  $('encoreRoute').replaceChildren(...route.map((slot,i)=>{
    const item = document.createElement('li');
    const title = document.createElement('strong');
    const number = document.createElement('span');
    number.textContent = pad(offset+slot.n+1);
    title.append(number,' '+games[slot.n].title);
    if (i===pos) item.setAttribute('aria-current','step');
    item.append(title,slot.won ? (slot.first ? '首过' : '通过')+(slot.star ? ' ★ 精准' : '') :
      i>pos ? '待挑战' : slot.tries && (phase==='lose' || phase==='ready') ? '再试一次' : '本关');
    return item;
  }));
}

function enterEncore(pos) {
  encore.pos = pos;
  const slot = encore.route[pos];
  $('seed').value = slot.seed;
  choose(slot.n,false,'play',true,true);
  focusArcade();
}

function focusArcade() {
  $('tap').focus({preventScroll:true});
  document.querySelector('.arcade').scrollIntoView({block:'start'});
}

function resetEncore(redraw) {
  if (redraw) encore.best = null;
  encore.route = (redraw ? drawEncore() : encore.route).map(({n,seed})=>({n,seed,tries:0}));
  enterEncore(0);
}

$('startEncore').onclick = () => {
  if (encore) return focusArcade();
  encore = {home:{index,mode,seed:state.roundSeed,boss:bossRound.value,continuous,stampPractice}};
  continuous = stampPractice = false;
  syncPlayOption();
  resetEncore(true);
};
$('swapEncore').onclick = () => resetEncore(true);

function endEncore() {
  if (!encore) return;
  const home = encore.home;
  encore = null;
  continuous = home.continuous;
  syncPlayOption();
  showEncore();
  return home;
}

$('leaveEncore').onclick = () => {
  const home = endEncore();
  $('seed').value = home.seed;
  bossRound.value = home.boss;
  stampPractice = home.stampPractice;
  choose(home.index,false,home.mode,home.mode==='play',true);
  focusArcade();
};

// Follow only earned, hollow stamps. A skipped stage stays in the rotation.
// Never put this local selection into a shared link or the campaign streak.
function nextUpgrade(after) {
  return pendingUpgrades.find(n=>n>after) ?? pendingUpgrades[0];
}

function practiceUpgrade(n) {
  const fresh = !!endEncore();
  if (n==null) return leaveStampPractice();
  if (!stampPractice) practiceGains = 0;
  stampPractice = true;
  continuous = false;
  syncPlayOption();
  choose(n,true,'play',true,fresh);
  focusArcade();
}

function leaveStampPractice() {
  if (phase==='playing') pause();
  stampPractice = false;
  render();
  $('stamps').focus({preventScroll:true});
  $('stamps').scrollIntoView({block:'start'});
}

$('practiceStamps').onclick = () => practiceUpgrade(pendingUpgrades[0]);
$('skipPractice').onclick = () => practiceUpgrade(nextUpgrade(index));
$('leavePractice').onclick = leaveStampPractice;

function showStampPractice() {
  $('stampPractice').hidden = !stampPractice;
  if (!stampPractice) return;
  const left=pendingUpgrades.length;
  const upgraded=stamps.get(game.id)===2;
  const gains = '本轮补了 '+practiceGains+' 枚';
  label('practiceCount',left ? (practiceGains ? gains : '补精准章')+' · 还剩 '+left+' 枚' : gains);
  $('skipPractice').hidden = upgraded ? !left || phase==='win' : left<2;
  label('skipPractice',upgraded ? '补下一枚 →' : '先练另一关');
  $('leavePractice').hidden = !left && phase==='win';
  if (phase==='win') {
    if (!upgraded) return '再练同一题';
    return left ? '补下一枚 · 第 '+(offset+nextUpgrade(index)+1)+' 关 →' : '回到本周集章';
  }
}
let earned = '';

function memoryOnly() {
  label('stampScope', '浏览器未开放存储，离开本页会丢失新章。');
}

function restoreStamps() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(stampKey) || '{}');
    for (const entry of ordinary) {
      const rank = saved?.[entry.id];
      if ((rank === 1 || (rank === 2 && entry.precisionTip)) && rank > (stamps.get(entry.id) || 0)) {
        stamps.set(entry.id, rank);
      }
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) memoryOnly();
  }
  renderStamps();
}

function awardStamp(precise) {
  const rank = precise && game.precisionTip ? 2 : 1;
  const old = stamps.get(game.id) || 0;
  if (old >= rank) return;
  if (stampPractice && old===1 && rank===2) practiceGains++;
  stamps.set(game.id, rank);
  earned = rank === 1 ? '新章 · 通过' : old ? '升级为精准章' : '新章 · 精准';
  try { sessionStorage.setItem(stampKey, JSON.stringify(Object.fromEntries(stamps))); }
  catch { memoryOnly(); }
  renderStamps();
}

function renderStamps() {
  $('encoreOffer').hidden = encorePool().length < 3;
  showEncore();
  const targets = ordinary.filter(entry => entry.precisionTip);
  const stars = targets.filter(entry => stamps.get(entry.id) === 2).length;
  const counts = '通过 ' + stamps.size + '/' + ordinary.length + '　★ 精准 ' + stars + '/' + targets.length;
  label('stampCounts', counts);
  pendingUpgrades = targets.filter(entry=>stamps.get(entry.id)===1).map(entry=>games.indexOf(entry));
  label('stampLink', '本周集章 ' + stamps.size + '/' + ordinary.length +
    (pendingUpgrades.length ? ' · 可补 '+pendingUpgrades.length+' 枚' : ''));
  document.querySelectorAll('.stamp').forEach((badge, i) => {
    const entry = games[i], rank = stamps.get(entry.id) || 0;
    badge.dataset.rank = entry.endless ? 'endless' : String(rank);
    badge.textContent = entry.endless ? '无尽挑战 · ' + bestLabel() : rank === 2 ? '★ 精准' :
      (rank ? '✓ 通过' : '未集章') + (entry.precisionTip ? ' · ☆ 可精准' : '');
  });
  $('practiceStamps').hidden = $('practiceHint').hidden = !pendingUpgrades.length;
  if (pendingUpgrades.length) {
    const n=pendingUpgrades[0];
    label('practiceStamps','补精准章 · '+pendingUpgrades.length+' 枚');
    const more=pendingUpgrades.length>1 ? '拿到精准章再换关，也可以先跳过。' : '没拿到可以再练同一题。';
    label('practiceHint','只练已通过的关卡。先练第 '+(offset+n+1)+' 关，'+precisionGoal(games[n])+'。'+more);
  }
  // See the whole week before chasing its harder upgrades.
  const unplayed = ordinary.find(entry => !stamps.has(entry.id));
  const next = unplayed || games[pendingUpgrades[0]];
  const button = $('nextStamp');
  button.classList.toggle('primary',Boolean(unplayed));
  $('practiceStamps').classList.toggle('primary',!unplayed);
  button.disabled = !next;
  if (!next) {
    label('nextStamp', '★ 本周全部集齐');
    return;
  }
  const n = games.indexOf(next);
  label('nextStamp', (stamps.has(next.id) ? '挑战精准' : '去集章') + ' · ' + pad(offset + n + 1) + ' ' + next.title + ' →');
  button.onclick = () => {
    const fresh = !!endEncore();
    stampPractice = false;
    choose(n, true, 'play', true, fresh);
    focusArcade();
  };
}

// Capture teaching notes before any demo tap changes the answer or basket.
let observations = [], captions = [];
const stepText = i => captions[Math.min(i, captions.length - 1)];

function planLesson(round, plan) {
  observations = [];
  captions = game.lessonSteps?.(round) ?? game.guide.steps;
  const positions = ['左边','中间','右边'];
  if (game.id === 'reality-02') {
    const groups = plan.map(p => round.batches[Math.floor((p-0.08)*3/0.92)]);
    captions = ['先收这组 ' + groups[0] + ' 只，给另外 ' + groups[1] + ' 只留位置',
      '再收这组 ' + groups[1] + ' 只，刚好凑成四只'];
  }
  if (game.id === 'scifi-01' && round.startsAligned) {
    observations.push({at:0, until:round.gates[0], title:'先保持',
      text:'第一道的两片已经一样。看到笑脸就等。'});
  }
  if (game.id === 'count' && round.breath) {
    observations.push({at:round.pulses[1]-0.018, until:round.pulses[1],
      title:'先别点', text:'壶盖翘起先等。第二颗是白泡，冒头就点。'});
  }
  if (game.id === 'w2-lantern' && round.firstPass!=null) {
    observations.push({at:0, until:round.firstPass, title:'看灯笼的脸',
      text:round.launch<0 ? '风把灯笼往中线送，很快就到。' :
        round.launch>0 ? '风把灯笼往外吹，先等它荡回来。' : '没有风，等灯笼自然摆回，脸亮就点。'});
  }
  if (game.id === 'w2-carton' && round.peek != null) {
    observations.push({at:round.peek+0.085, until:round.start,
      title:'只是探头', text:'箱身还是双竖线。等下箭头亮再盖。'});
  }
  if (game.id === 'w2-rain') {
    observations.push({at:0, until:round.drops[0].born,
      title:'看伞面', text:'双竖线就继续走，伞面亮起双箭头再点一下掉头。'});
  }
  if (!game.id.startsWith('iq-')) return;
  observations.push({ at:0, until:round.reveal, title:'先记住', text:game.hint(0,round) });
  if (game.id === 'iq-01' && round.swap != null) {
    const at = (round.swapStart + round.swapEnd) / 2;
    if (round.swap2==null) {
      observations.push({ at, until:round.open, title:'跟住盖子', text:game.hint(at,round) });
    } else {
      // Show where the marked lid settles after each exchange, with the
      // same captions in the lesson and the post-round comparison.
      const start=round.displayed[0];
      const mid=start===round.swap ? start+1 : start===round.swap+1 ? start-1 : start;
      const move=(a,b)=>a===b?'留在'+positions[b]:'从'+positions[a]+'移到'+positions[b];
      const lid=(start+1)+' 道刻痕的盖子';
      observations.push({at:round.swapEnd,until:round.swapStart2,title:'第一次换位',text:lid+move(start,mid)+'。还有一次，先别点。'},
        {at:round.swapEnd2,until:round.open,title:'第二次换位',text:lid+move(mid,round.target)+'。等盖子变白再选。'});
    }
    captions = ['等' + positions[round.target] + '的盖子变白，揭开有 ' + (round.displayed[0]+1) + ' 道刻痕的盖子'];
  }
  if (game.id === 'iq-04') {
    observations=[0,1].map(i=>{
      const at=(i+.5)*round.reveal/2;
      return {at,until:(i+1)*round.reveal/2,title:i?'再记右边':'先记左边',text:game.hint(at,round)};
    });
  }
  if (game.id === 'iq-02') {
    observations=round.original.map((on,i)=>{
      const at=(i+.5)*round.reveal/round.size;
      return {at,until:(i+1)*round.reveal/round.size,
        title:positions[i]+'灯'+(on?'亮':'灭'),text:game.hint(at,round)};
    });
    captions = round.answer.flatMap((on,i) => on === round.expected[i] ? [] :
      ['白框到' + positions[i] + '，点一下' + (on ? '关灯' : '开灯')]);
  }
  if (game.id === 'iq-03') {
    observations = round.expected.map((note,i) => ({
      at:(i+0.5)*round.reveal/2, until:(i+1)*round.reveal/2,
      title:i ? '记第二声' : '记第一声',
      text:(note ? '月亮是高音' : '星星是低音') + (i && note === round.expected[0] ? '，和第一声相同' : '，看铃上的图案'),
    }));
  }
}

// Each picture comes from the same round as the demonstration and practice.
function storyboard(seed, comparing = false) {
  const round = Object.assign(newRound(game, seed),openingProps);
  const list = $('steps');
  list.replaceChildren();
  if (!comparing) label('goal', game.guide.goal);
  function picture(p, title, caption, result) {
    const card = document.createElement('li');
    const art = document.createElement('canvas');
    art.width = 688; art.height = 182;
    paint(art, game, round, p, false, result);
    const heading = document.createElement('b');
    heading.textContent = comparing && !result ? title + ' · ' + seconds(p) : title;
    const detail = document.createElement('span');
    detail.textContent = caption;
    card.append(heading, art, detail);
    list.append(card);
  }
  let p = 0, verdict;
  const plan = isDescent() ? [] : game.demo(round);
  planLesson(round, plan);
  if (isDescent()) {
    // Freeze at the same turn sign as live play, then land twice. This limit
    // applies only to the illustrated opening, never to the live challenge.
    picture(0, '自动往右走', stepText(0));
    for (let tick = 1; tick <= 1200; tick++) {
      p = tick / 120;
      if (updateRound(game, p, round).verdict) break;
      if (!taps.length && game.openingTurn(round)!=null) {
        picture(p, '回转牌亮时点一下', stepText(1));
        taps.push(p);
        tapRound(game, p, round);
      } else if (round.floor >= 2) {
        picture(p, '继续往下', game.tip);
        lessonEnd = p;
        return;
      }
    }
    throw new Error('下落示范没有抵达第二层');
  }
  for (const note of observations) picture(note.at, note.title, note.text);
  if (!plan.length) {
    p = game.id === 'scifi-01' ? round.gates[0]+.02 : .65;
    updateRound(game, p, round);
    picture(p, '这次不用点', game.id === 'iq-04' ? game.retryHint(round, p) : game.guide.wait);
  }
  for (const [i, at] of plan.entries()) {
    updateRound(game, at, round);
    picture(at, '第' + (i + 1) + '下', stepText(i));
    verdict = tapRound(game, at, round);
    p = at;
  }
  while (!verdict && p < 1) {
    p = Math.min(1, p + 1 / 120);
    verdict = updateRound(game, p, round).verdict;
  }
  const precise = verdict === 'win' && game.precisionTip && game.perfect(p,round);
  picture(p, precise && comparing ? '精准通过' : verdict === 'win' ? '过关' : '重试', game.guide.result, verdict);
  if (comparing) {
    label('lessonTitle',precise ? '同一局的精准示范 · '+game.precisionTip : '同一局的一种过法');
    showBeats(plan);
  }
}

// Compare the player's actual pre-tap poses with a separate simulation of
// the same layout. Both clocks exclude the cue, pauses and demo holds.
const seconds = p => (p * clockDuration / 1000).toFixed(2) + ' 秒';
// Compare real inputs with one valid route. Different strategies can use
// different numbers of taps, so never label a timing difference as an error.
let beats = [], beatStart = null, beatSpan = 1;

// Keep the original observation, action and result frames on each strip.
// A missed or extra press must never advance the other strip by index.
const strips = ['mySteps','steps'].map(id=>{
  const list=$(id), nav=list.previousElementSibling;
  const [prev,next]=nav.querySelectorAll('button');
  const counter=nav.querySelector('span');
  const left=card=>card.offsetLeft-list.firstElementChild.offsetLeft;
  function current() {
    return Array.from(list.children).reduce((best,card,i)=>
      Math.abs(left(card)-list.scrollLeft)<Math.abs(left(list.children[best])-list.scrollLeft)?i:best,0);
  }
  let selected=0;
  function sync() {
    if ($('attempt').hidden || !list.children.length) return;
    const i=current(), count=list.children.length;
    // Horizontal browsing takes control. A vertical page scroll can keep
    // playing, and our own instant jumps must not interrupt the soundtrack.
    if (i!==selected && beatStart!=null) stopBeats();
    selected=i;
    const text=(i+1)+' / '+count;
    if(counter.textContent!==text) counter.textContent=text;
    prev.disabled=i===0;
    next.disabled=i===count-1;
  }
  function show(card) {
    if (!card) return;
    selected=Array.from(list.children).indexOf(card);
    list.scrollLeft=left(card);
    sync();
  }
  function browse(step) {
    stopBeats();
    show(list.children[current()+step]);
    if ((step<0?prev:next).disabled) (step<0?next:prev).focus({preventScroll:true});
  }
  prev.onclick=()=>browse(-1);
  next.onclick=()=>browse(1);
  list.addEventListener('scroll',sync,{passive:true});
  return {list,show};
});
function stopBeats() {
  if (beatStart != null) audio.stop();
  beatStart = null;
  label('playBeats','播放节奏');
  label('beatTime','0 – '+seconds(beatSpan));
  $('rhythm').classList.remove('playing');
  for (const beat of beats) {
    beat.dot.classList.remove('lit');
    beat.card.classList.remove('sounding');
  }
}
function showBeats(plan) {
  stopBeats();
  beats = [];
  const mine = recentTaps.map(t=>t.at);
  // A single action has an unambiguous counterpart. For multiple actions,
  // show counts instead of assuming the player followed the demo route.
  const delta = tapCount===1 && plan.length===1 ? mine[0]-plan[0] : null;
  label('beatSummary',delta != null && Math.abs(delta)*clockDuration>=10
    ? '你比示范'+(delta<0?'早':'晚')+'点了 '+seconds(Math.abs(delta))
    : '你点了 '+tapCount+' 次，示范点了 '+plan.length+' 次');
  beatSpan = Math.min(1, Math.max(0,...mine,...plan) + 350/clockDuration);
  for (const [id,times,cards,voice] of [
    ['yourBeats',mine,$('mySteps').children,'low'],
    ['demoBeats',plan,Array.from($('steps').children).slice(observations.length),'high'],
  ]) {
    const row = $(id);
    row.replaceChildren();
    if (!times.length) row.textContent = '没有单击';
    times.forEach((at,i)=>{
      const dot = document.createElement('i');
      dot.style.left = (100*at/beatSpan)+'%';
      dot.title = seconds(at);
      row.append(dot);
      const card=cards[i], strip=strips.find(s=>s.list===card.parentElement);
      beats.push({at,dot,voice,card,strip});
    });
  }
  for(const strip of strips) strip.show(strip.list.firstElementChild);
  $('rhythm').hidden = !beats.length;
  label('beatTime','0 – '+seconds(beatSpan));
}
$('playBeats').onclick = () => {
  if (beatStart != null) return stopBeats();
  resultSoundAt = null;
  audio.stop();
  audio.unlock();
  for(const strip of strips) strip.show(strip.list.firstElementChild);
  beatStart = performance.now();
  $('rhythm').classList.add('playing');
  label('playBeats','停止播放');
  playBeats(beatStart);
};
function playBeats(now) {
  const p = Math.max(0,now-beatStart)/clockDuration;
  if (p>beatSpan) return stopBeats();
  $('rhythm').style.setProperty('--cursor',(100*p/beatSpan)+'%');
  label('beatTime',seconds(p)+' / '+seconds(beatSpan));
  for (const beat of beats) {
    const age = (p-beat.at)*clockDuration;
    if (age>=0 && !beat.dot.classList.contains('lit')) {
      beat.dot.classList.add('lit');
      beat.strip.show(beat.card);
      if (age<100) audio.play(beat.voice);
    }
    beat.card.classList.toggle('sounding',age>=0 && age<300);
  }
}

function compareAttempt() {
  if ($('compare').hidden) return;
  stopAdvance();
  stopBeats();
  const upgrade = phase === 'win';
  const open = $('attempt').hidden;
  $('compare').setAttribute('aria-expanded', String(open));
  label('compare', open ? '收起对照' : upgrade ? '对照精准示范' : '对照这局');
  $('lesson').hidden = $('attempt').hidden = $('tryAgain').hidden = !open;
  if (!open) return;
  const list = $('mySteps');
  list.replaceChildren();
  function pose(title, at, snapshot, result) {
    const card = document.createElement('li');
    const heading = document.createElement('b');
    heading.textContent = title + ' · ' + seconds(at);
    const art = document.createElement('canvas');
    art.width = 688; art.height = 182;
    paint(art, game, snapshot, at, false, result);
    card.append(heading, art);
    list.append(card);
  }
  for (const tap of recentTaps) {
    let note = tap.bounced ? ' · 图案不同，锁弹开了' : '';
    if (tap.ignored) {
      if (game.id==='moon') note=' · 信封还没开，等变白再点';
      else if (game.id==='count') note=' · 这下早了，还能等第二颗再点一次';
      else if (game.id==='w2-cart') note=' · 抢推被挡住了，等双箭头亮再推';
      else if (game.id==='w2-cloth') note=tap.state.zip!=null || tap.state.unfolded?' · 布已经在滑出，等杯子落稳':' · 手还没抓好，等双箭头再抽';
      else if (game.id==='w2-carton') note=tap.state.closed===null?' · 猫爪顶开了箱盖，等箱身亮下箭头再盖':' · 箱盖已经在合，停手';
      else if (game.id==='w2-label') note=' · 收扇时先等，扇面再亮再点';
      else if (game.id==='w2-shim') note=' · 木板已经放倒，等它落稳';
      else if (game.id==='w2-mosquito') note=' · 这下不扣次数，等拍面再变白';
      else if (game.id==='w2-bowls') note=' · 碗还在落，等它叠稳';
      else if (game.id==='w2-queue') note=tap.state.waiting?' · 举手时抢早了，等门牌变白再点':' · 最后一位已经出发，停手';
      else if (game.id==='w2-bubble') note=' · 已经刮中了，等气泡滑出去';
      else if (game.id==='w2-receipt') note=tap.state.taps===3?' · 最后一截已经在收，停手':' · 卷轴还在转，等双箭头再收';
      else if (game.id==='w2-rice') note=tap.state.chopping?' · 还在切，这下没生效，等抬起再点':' · 这条已经切好，等另一条缝滑到刀下';
      else if (game.id==='w2-pan') note=' · 刷子还没抬起，等刷头再次亮星';
      else if (game.id==='w2-straw') note=tap.state.rollingIn?' · 这下已经能进杯，停手':' · 推杆还在回弹，等双箭头';
      else if (game.id==='w2-bag') note=tap.state.sealed?' · 袋口已经撑开，停手':' · 还在换气，等纸袋张嘴再吹';
      else if (game.id==='w2-cap') note=' · 已经弹出，等它落桶';
      else if (game.id==='iq-02') note=' · 白框还没出现，这下没改灯';
      else if (game.id==='iq-03') note=tap.state.completed?' · 第一声收到了，等白铃旁出现两重声波':' · 还在记旋律，等铃变白再敲';
      else if (game.id==='retro-02') note=' · 掌机还闭着眼，等亮屏再点';
      else if (game.id==='reality-02') note=tap.state.total?' · 这组已经收好了，等下一组变白':' · 还没亮，先数袜子';
      else if (game.id==='strange-12') note=' · 软盘还在读，等锁打开再切换';
      else if (game.id==='lamp-blanket') note=tap.state.completed?' · 已经换好了，等灯罩再亮':' · 天色还没变，等灯罩变白再点';
      else note=' · 动作还没结束，这下没生效';
    }
    pose('第' + tap.number + '下' + note, tap.at, tap.state);
  }
  pose(upgrade ? '普通通过' : '结束时', progress, state, phase);
  const detail = !tapCount ? '这局没有点击。' : tapCount > recentTaps.length
    ? '只显示最后 ' + recentTaps.length + ' 次点击前的画面。' : '图中是每次点击前的画面。';
  const tip = upgrade ? game.precisionReview?.(progress,state) || game.precisionTip : game.retryHint?.(state,progress) || game.tip;
  label('attemptHint',tip+'　'+detail+'时间从开玩算起，已扣除暂停。');
  label('tryAgain',upgrade ? '再试这一局，挑战精准' : '再试这一局');
  storyboard(state.roundSeed, true);
  $('attemptTitle').focus({preventScroll:true});
  $('lesson').scrollIntoView({block:'start'});
}

function nextWeek() {
  location.href = continuous ? '?week=2&play=1' : '?week=2';
}

function syncPlayOption() {
  if (!firstWeek) document.querySelector('h1').textContent = continuous ? '码鸭夜市 · 自己闯关' : '码鸭夜市 · 看一遍就开玩';
  $('continuous').setAttribute('aria-pressed', String(continuous));
  label('playHint', encore ? '返场时逐关开始。退出返场后恢复连玩设置。' : continuous ? '已开启 · 过关自动接题，按 P 可停下。读题时点一下可提前开始。' :
    '开启后自己闯关。过关自动接下一题，失误可重试。');
  for (const link of document.querySelectorAll('nav a')) {
    const url = new URL(link.href);
    if (continuous) url.searchParams.set('play', '1');
    else url.searchParams.delete('play');
    link.href = url.href;
  }
}

function saveLink() {
  const url = new URL(location.href);
  url.searchParams.set('level', offset + index + 1);
  url.searchParams.set('seed', state.roundSeed);
  if (continuous) url.searchParams.set('play', '1');
  else url.searchParams.delete('play');
  if (Number(bossRound.value)) url.searchParams.set('boss', bossRound.value);
  else url.searchParams.delete('boss');
  history.replaceState(null, '', url);
}

function browse(n, randomize = false) {
  const fresh = !!endEncore();
  stampPractice = false;
  choose(n, randomize, continuous ? 'play' : 'demo', continuous, fresh);
}

function afterWin() {
  choose(index + 1, true, 'play', continuous && Boolean(games[index + 1].endless));
}

function paintAdvance(now) {
  const button = $('pause');
  button.classList.toggle('advancing',nextAt != null);
  if (nextAt != null) {
    const left = Math.max(0,Math.min(1,(nextAt-now)/transitionMs));
    button.style.setProperty('--remaining',(left*100)+'%');
  }
}

function stopAdvance() {
  if (nextAt == null) return;
  nextAt = null;
  nextPreview = reviewPreview = null;
  render();
}

function crossingToMarket() {
  return !drill && continuous && isDescent() && mode === 'play';
}

function weekComplete() {
  return crossingToMarket() && (phase === 'win' || phase === 'lose');
}

function render() {
  $('goal').classList.toggle('upcoming', Boolean(nextPreview));
  syncMusic();
  const playing = phase === 'playing', paused = phase === 'paused';
  const ended = phase === 'win' || phase === 'lose' || phase === 'shown';
  if (game.endless) showEndlessProgress(ended);
  const demo = mode === 'demo', practice = mode === 'practice';
  const guided = demo || practice;
  const last = index === games.length - 1;
  const now = paused ? pausedAt : performance.now();
  paintAdvance(now);
  const preparing = cueOnScreen;
  // Only the two live controls own the gesture. The rest of the page scrolls.
  const direct = playing && mode === 'play' && !game.endless && !preparing;
  for (const id of ['screen','tap']) $(id).classList.toggle('direct-play',direct);
  const cue = preparing ? Math.min(1, 1 - (started - now) / cueDuration) : phase === 'ready' && !game.endless ? 0 : null;
  const animation = resultAt == null || reducedMotion.matches ? 1 :
    outcomeProgress(game, phase === 'win', now - resultAt);
  paint($('board'), game, state, progress, !ended && (!guided || !taps.length), ended ? phase : null,
    animation, { cue, guide, tappedAt, chase:game.endless && (playing || paused) ? chase : undefined, ignored:ignoredTap, duration: clockDuration, reducedMotion: reducedMotion.matches });
  if (animation === 1) resultAt = null;
  const streak = chain + Number(mode === 'play' && phase === 'win' && !game.endless);
  label('number', pad(offset + index + 1) + ' / ' + campaignStages.length);
  label('title', changeNotice && (preparing || phase === 'ready') ? game.title + ' · ' + changeNotice : game.title);
  const rematch = !game.endless && mode === 'play' && phase === 'win';
  const upgrade = rematch && game.precisionTip && !game.perfect(progress,state);
  const canCompare = upgrade || (!game.endless && mode === 'play' && phase === 'lose');
  if ($('attempt').hidden && canCompare) label('compare',upgrade ? '对照精准示范' : '对照这局');
  $('replayToggle').hidden = !(recorder && mode === 'play' && phase === 'lose' && state.ended && recorder.end > recorder.start);
  const timingCue = drillCue(ended,paused);
  $('returnReplay').hidden = !drill;
  $('official').hidden = !game.endless || mode !== 'play' || countsForBest;
  $('retry').hidden = !!drill;
  $('compare').hidden = !canCompare;
  $('pause').hidden = ((stampPractice || (encore && !upgrade)) && rematch) || (canCompare && !rematch) || (game.endless && ended && !weekComplete());
  label('pause', nextAt != null ? '停在这关' : weekComplete() ? '再来一局' : rematch ? '再练同一局' : paused ? '继续' : '暂停');
  label('next', crossingToMarket() ? (phase === 'ready' ? '跳过下落，去第 21 关 →' : '结算后去夜市 →') :
    last ? (firstWeek ? '继续第 21 关 →' : '回到本周第一关') : '下一关 →');
  $('next').hidden = stampPractice || weekComplete() || rematch;
  const upgradeAction = showStampPractice();
  const encoreAction = encore && rematch && (encore.pos===2 ? '原题再闯' :
    '下一关 · '+games[encore.route[encore.pos+1].n].title+' →');
  if (encore && rematch && upgrade) label('pause','再试精准');
  $('pause').disabled = (ended && !rematch && !weekComplete()) || phase === 'ready';
  // Introduce the optional target after a streak, or when revisiting a
  // stamped level. A struggling player gets the basic action back.
  const challenge = mode === 'play' && game.precisionTip && (!misses || phase === 'win')
    && (!continuous || chain >= 3 || stamps.has(game.id));
  if (!game.endless && phase === 'ready') {
    label('mode', recovery && !misses ? '准备 · 渐进提速' : '自己玩 · 准备');
    label('goal', game.guide.goal + (challenge ? '　精准挑战 · ' + game.precisionTip : ''));
    label('instruction', roundInstruction(game, state));
    const target = stampPractice && stamps.get(game.id)===1;
    label('status',target ? '没拿到精准章时，可以对照示范再练同一题。' : '准备好再开始。点画面或按空格也可以。');
    label('tap', '开始挑战');
    $('tap').disabled = false;
    $('pulse').hidden = true;
    return;
  }
  if (isDescent() && guided) {
    label('goal', game.guide.goal);
    label('mode', paused ? '已暂停' : ended ? (practice ? '练习完成' : '示范结束') : practice ? '跟着练' : '自动示范');
    label('instruction', ended ? game.tip : hold ? stepText(1) : step ? '看到勾就不用再点，等它落到第二层。' : stepText(0));
    label('status', paused ? '继续后从这里接着玩。' : ended ? game.guide.result :
      demo ? '先看一次。回转牌亮起时画面会停一下，示范空中转身。' :
      hold ? '点画面或按空格，让码鸭转身。' : '先看着，到该点的时候会自动停住。');
    label('tap', paused ? '继续' : demo ? '自己玩' : ended ? '从这里接着玩' : hold ? game.action : '先看画面');
    $('tap').disabled = practice && playing && !hold;
    $('pulse').hidden = !hold || paused;
    label('pulse', practice ? '现在点一下' : '示范点击');
    const active = ended ? 2 : hold || step ? 1 : 0;
    Array.from($('steps').children).forEach((card, i) => card.classList.toggle('active', i === active));
    return;
  }
  if (game.endless) {
    const ready = phase === 'ready';
    const practicing = drill || Number(bossRound.value) > 0;
    const bossRule = '命中母舰扣 1 点血，击中方框弱点扣 2 点。打空血条才会进入下一星域并提速。';
    label('goal', state.hp ? bossRule : (drill ? '分段练习 · ' : practicing ? 'Boss 练习 · ' : '无尽挑战 · ') + game.prompt);
    const passed = drillPlan && state.tick > drillPlan.goal;
    const coachedStart = ready && drillPlan && !drillPlan.timed;
    const holding = drillPlan && !drillPlan.timed && firstDrillTick==null && !paused && !ended && !ready && !passed;
    label('mode', ready ? '准备' : paused ? '已暂停' : passed ?
      (ended ? '练习结束' : '练习中')+' · 已越过失误点' : ended ? '本局结束' : drill ? '练习中' : '挑战中');
    label('instruction', timingCue || (coachedStart ? drillPlan.hint : holding ?
      '先别点 · 再坚持 '+Math.max(.1,(drillPlan.goal-state.tick)/replayHz).toFixed(1)+' 秒' :
      ended ? game.summary(state) : game.hint?.(progress, state) || game.prompt));
    const flightTip = state.hp ? game.bossTip?.(state) || bossRule
      : state.warnLane >= 0 ? '虚线是已锁定的航道，留意前一波尾弹再换道。'
      : '看机尾，双箭头换道，双竖线停手。菱形亮心时换道可险避，三次出翼星。';
    label('status', ready && drillPlan?.timed ? '这次从稍早的位置开始。先点开始，再自己把握时机。按 R 可重练。' :
      coachedStart ? '画面停在建议时刻。开始后先别再点，试着越过上次失误的位置。按 R 可重练。' :
      ended ? (game.endHint(state) || (weekComplete() ? '下落已结算。看完成绩，点「继续第 21 关」去夜市。' : '已退出本关。')) :
      paused ? '继续后从这里接着玩。' : ready && drill ? '从选中的画面接着玩。按空格开始，按 R 回到练习起点。' :
      state.hp ? flightTip : ready ? (isDescent() ? '点击开始，按空格也可以。' : '右上亮框是当前航段，走完八格就会遇到母舰。') :
      isDescent() ? '每十层有新发现。按 P 暂停，按 R 重新开始。' : flightTip);
    label('tap', coachedStart ? (drillPlan.tap ? (isDescent() ? '转身并开始' : '换道并开始') : '保持并开始') :
      ready ? (practicing ? '开始练习' : '开始挑战') : paused ? '继续' : weekComplete() ? '继续第 21 关 →' :
      ended ? (drill ? '再练这一段' : '再来一局') : game.action || '单击换向');
    $('tap').disabled = false;
    $('pulse').hidden = true;
    return;
  }
  const precise = phase === 'win' && game.perfect?.(progress, state);
  const cleared = (precise ? '精准通过' : '通过') + (streak > 1 ? ' · 连过 ' + streak + ' 关' : '');
  label('mode', paused ? '已暂停' : ended ? (demo ? '示范结束' : phase === 'win' ? cleared : '再试一次') :
    demo ? '自动示范' : practice ? '跟着练' : misses ? '自己玩 · 放慢节奏' : recovery ? '自己玩 · 渐进提速' : '自己玩');
  const review = phase === 'win' && !precise && mode === 'play' ? game.precisionReview?.(progress,state) : null;
  const coaching = !ended && guideLabel(game,state,guide,progress,tappedAt,preparing || phase === 'ready');
  let goal = coaching || (challenge ? game.guide.goal + '　精准挑战 · ' + game.precisionTip : game.guide.goal);
  if (review) goal = '再练一局 · ' + review;
  if (nextPreview) goal = nextPreview.text;
  if (stampPractice && phase==='win' && stamps.get(game.id)===2) {
    const next = nextUpgrade(index);
    goal = next==null ? '已通过的关卡里，能升级的章都拿到了！' :
      '下一枚 · '+games[next].title+'　'+precisionGoal(games[next]);
  }
  label('goal',goal);
  label('instruction', preparing ? roundInstruction(game,state) : ended ? (phase === 'win' ? game.guide.result : game.retryHint?.(state, progress) || game.tip) :
    hold ? stepText(step) : state.solvedAt != null ? '对了，停手！' : game.hint(progress, state) || game.prompt);
  label('status', ended ? (demo ? '看懂了就点「自己玩」。想慢慢来，点「跟着练」。' :
    phase === 'win' ? campaignWinLine(game,state,precise) + (earned ? '　' + earned : '') +
      (reviewPreview ? '　' + reviewPreview.text : nextAt != null ? '　即将进入「' + games[index + 1].title + '」' : '') : game.loseLine) :
    paused ? '继续后从这里接着玩。' : preparing ? '准备好，灰条填满后开始。' : guided && !taps.length ? game.guide.wait :
    demo ? '正在自动演示。每次点之前，画面会停一下。' :
    practice ? (hold ? '画面已停住。点画面任意位置，或按空格。' : '先看着，到该点的时候会自动停住。') : game.guide.goal);
  label('tap', paused ? '继续' : preparing ? '提前开始' : demo ? '自己玩' : ended ?
    (encoreAction || upgradeAction || (practice ? '自己玩' : phase === 'lose' ? '再试一次' : last ? '再玩一遍' : '下一关')) :
    practice && !hold ? '先看画面' : game.action);
  $('tap').disabled = practice && playing && !hold;
  $('pulse').hidden = !hold || paused || ended;
  label('pulse', (practice ? '现在点一下' : '示范点击') + ' · 第 ' + (step + 1) + ' 下');
  const observing = observations.findIndex(note => progress < note.until);
  const active = guided ? (ended ? $('steps').children.length - 1 :
    observing >= 0 ? observing : Math.min(step, Math.max(0,taps.length-1)) + observations.length) : -1;
  for (const [i, card] of Array.from($('steps').children).entries()) {
    card.classList.toggle('active', i === active);
  }
}

let openingProps=null;
function choose(n, randomize = false, nextMode = 'demo', waitForStart = false, fresh = false) {
  closeReplay();
  stopBeats();
  beats = [];
  original = drill = drillPlan = recorder = null;
  const preview=!waitForStart && continuous && nextMode==='play' && n===index+1
    ? nextPreview || reviewPreview : null;
  const shownMs=nextAt==null ? 0 : performance.now()-(nextAt-transitionMs);
  nextPreview=reviewPreview=null;
  nextAt = null;
  cueOnScreen = false;
  const next = (n + games.length) % games.length;
  // A preview streak lasts only while advancing through adjacent stages.
  // Repeating the same seed or watching a demonstration never extends it.
  chain = !fresh && !encore && !stampPractice && mode === 'play' && phase === 'win' && nextMode === 'play' && next === index + 1 ? chain + 1 : 0;
  if (chain) openingProps=nextOpening(game.id,state,game.perfect?.(progress,state));
  else if (fresh || encore || stampPractice || next!==index) openingProps=null;
  audio.stop();
  earned = '';
  recentTaps = [];
  tapCount = 0;
  $('mySteps').replaceChildren();
  $('attempt').hidden = $('tryAgain').hidden = true;
  $('compare').setAttribute('aria-expanded', 'false');
  label('compare', '对照这局');
  label('lessonTitle', '照着这几张图玩');
  resultSoundAt = null;
  // Carry timing only along a cleared route. Restarting an unfinished
  // attempt keeps its help without counting a loss. A voluntary rematch
  // after a win, a lesson, or a jump to another level starts fresh.
  const ordinary = mode === 'play' && nextMode === 'play' && !games[next].endless;
  const retrying = !fresh && ordinary && next === index && phase !== 'win';
  recovery = ordinary && chain ? nextRecovery(misses,recovery) : retrying ? recovery : 0;
  lastBeat = !retrying ? 0 : phase==='lose' ? missedBeat(game,state) : lastBeat;
  misses = retrying ? misses + Number(phase === 'lose') : 0;
  index = next;
  game = games[index];
  cancelHold();
  document.querySelector('.arcade').classList.toggle('endless', Boolean(game.endless));
  $('holdTip').hidden = !game.endless;
  $('bossOptions').hidden = game.id !== 'endless-flight';
  const seed = randomize ? crypto.getRandomValues(new Uint32Array(1))[0] : Number($('seed').value) >>> 0;
  $('seed').value = seed;
  state = Object.assign(newRound(game, seed),openingProps);
  clockDuration = campaignDuration(stages[index], misses, recovery, state);
  if (!game.endless) rememberLayout(recentLayouts,game.id,layoutSample(game,state));
  $('flightStart').hidden = game !== flight || !game.practiceBoss;
  if (game !== flight) bossRound.value = '0';
  if (Number(bossRound.value)) game.practiceBoss(state, Number(bossRound.value) - 1);
  if (game.endless) recorder = createEndlessReplay(game,state);
  const unguided = game.endless && !isDescent();
  mode = unguided ? 'play' : nextMode;
  $('endlessProgress').hidden = !game.endless;
  countsForBest = game.endless && mode === 'play' && !Number(bossRound.value);
  attemptBest = best;
  chase = null;
  $('demo').hidden = $('practice').hidden = Boolean(unguided);
  progress = step = 0;
  hold = null;
  lessonEnd = Infinity;
  taps = mode === 'play' || isDescent() ? [] : [...game.demo(state)];
  if (mode !== 'play') storyboard(seed);
  document.querySelector('.lesson').hidden = mode === 'play';
  saveLink();
  document.querySelectorAll('.level').forEach((node, i) => node.setAttribute('aria-current', String(i === index)));
  phase = unguided || waitForStart ? 'ready' : 'playing';
  resultAt = tappedAt = null;
  ignoredTap = false;
  beatSupport = retrySupport(game,state,misses,lastBeat,clockDuration);
  guide = extendGuide(game,state,openingGuide(game,state,misses),0,misses,clockDuration);
  const briefing = mode === 'play' && !game.endless
    ? campaignBriefing(game.id,roundInstruction(game,state),lastInstructions.get(game.id),guide,continuous)
    : null;
  changeNotice = briefing?.notice || '';
  cueDuration = briefing ? handoffDuration(briefing,game,preview,shownMs) : 0;
  feedback = createRoundFeedback(game, clockDuration, name => audio.play(name));
  if (encore) showEncore();
  if (phase === 'ready') return render();
  startClock();
}

function startClock() {
  if (encore) encore.route[encore.pos].tries++;
  phase = 'playing';
  cueOnScreen = cueDuration > 0;
  started = performance.now() + cueDuration;
  if (cueDuration) audio.play('start');
  else feedback.update(0, state, null, false);
  render();
}

function liveTap() {
  tappedAt = progress;
  if (mode === 'play' && !game.endless) {
    // Only ordinary rounds are captured. These states are plain game data.
    const snapshot = typeof structuredClone === 'function' ? structuredClone(state) : JSON.parse(JSON.stringify(state));
    recentTaps.push({number:++tapCount, at:progress, state:snapshot});
    if (recentTaps.length > 6) recentTaps.shift();
  }
  const { verdict, guide:next, ignored } = playTap(game, progress, state, guide, beatSupport);
  recorder?.capture(state,true);
  guide = extendGuide(game,state,next,progress,misses,clockDuration);
  ignoredTap = ignored;
  if (mode === 'play' && !game.endless) {
    const tap=recentTaps[recentTaps.length-1];
    if (ignored) tap.ignored=true;
    if (state.springLatch && state.bouncedAt!==tap.state.bouncedAt) tap.bounced=true;
  }
  feedback.tap(progress, state, verdict);
  return verdict;
}

function commit(now) {
  const verdict = liveTap();
  step++;
  hold = null;
  started = now - progress * clockDuration;
  if (verdict) phase = verdict;
}

function advance(now, press = false, pausing = false) {
  // Start the clock on the first visible puzzle frame, even after a stall.
  // A tap on the last displayed cue only skips the cue.
  if (cueOnScreen) {
    if (!press && now < started) return render();
    cueOnScreen = false;
    lastInstructions.set(game.id,roundInstruction(game,state));
    started = now;
    press = false;
  }
  if (hold) {
    if (mode === 'practice' ? press : now >= hold.until) commit(now);
    else return;
  } else {
    let elapsed = Math.max(progress, (now - started) / clockDuration);
    // Compare against the last playable picture, including one painted by
    // an input between animation frames. Rebase once so the next frame and
    // pause/resume cannot charge the same stall again. A late press acts on
    // what was visible. Slow displays still move forward one short frame.
    const gap = (elapsed-progress)*clockDuration;
    const stepMs = playableStep(gap,press || pausing);
    if (stepMs !== gap) {
      elapsed = progress + stepMs/clockDuration;
      started = now-elapsed*clockDuration;
    }
    const end = Math.min(game.endless ? lessonEnd : 1, elapsed);
    const stop = step < taps.length && taps[step] <= end;
    progress = stop ? taps[step] : end;
    const verdict = updateRound(game, progress, state).verdict;
    if (!verdict && guide?.repeat) guide = extendGuide(game,state,renewGuide(game,state,guide,progress),progress,misses,clockDuration);
    recorder?.capture(state);
    feedback.update(progress, state, verdict, mode === 'play');
    if (verdict) phase = verdict;
    else if (progress >= lessonEnd) phase = 'shown';
    else if (stop) hold = { until:now + 1450 };
    else if (press && mode === 'play') {
      if (drillPlan && firstDrillTick == null) firstDrillTick = state.tick;
      phase = liveTap() || 'playing';
    }
  }
  if (!game.endless && (phase === 'win' || phase === 'lose')) {
    const hit = phase === 'win';
    const precise = hit && game.perfect?.(progress, state);
    if (encore) {
      const slot = encore.route[encore.pos];
      if (hit) {
        slot.won = true;
        slot.first ||= slot.tries===1;
        slot.firstStar ||= slot.tries===1 && precise;
        slot.star ||= precise;
      }
      showEncore();
    }
    if (hit && mode === 'play') {
      awardStamp(precise);
      if (continuous && !document.hidden && index + 1 < games.length) {
        const advice = !precise && game.precisionReview?.(progress,state);
        // Allow time to reach the comparison button after reading the tip.
        const easing=nextRecovery(misses,recovery);
        // Use the existing next-game caption below the board. The tip and
        // comparison button stay put for the entire reading interval.
        reviewPreview=reviewHandoff(games[index+1],chain+1,easing,advice);
        nextPreview=campaignHandoff(games[index+1],chain+1,easing,
          advice || (!precise && game.precisionTip));
        transitionMs = advice ? campaignResultTime(game,advice) + 600
          : nextPreview?.ms<1500 ? 1100 : 1500;
        nextAt = now + transitionMs;
      }
    }
    feedback.finish(hit, precise, mode === 'play' ? chain + 1 : 0);
    resultSoundAt = now;
  }
  // Animate only the live result. Storyboard cards always use the final pose.
  if ((phase === 'win' || phase === 'lose') && game.outcome && !reducedMotion.matches) resultAt = now;
  render();
}

function pause() {
  if (nextAt != null) return stopAdvance();
  const now = performance.now();
  if (phase === 'playing') {
    advance(now, false, true);
    pausedAt = now;
    if (phase === 'playing') { phase = 'paused'; audio.stop(); }
  } else if (phase === 'paused') {
    started += now - pausedAt;
    if (hold) hold.until += now - pausedAt;
    phase = 'playing';
  }
  render();
}

function press() {
  audio.unlock();
  if (!game.endless && phase === 'ready') return startClock();
  if (phase === 'paused') return pause();
  if (weekComplete()) return nextWeek();
  if (phase === 'shown' && mode === 'practice') {
    mode = 'play';
    lessonEnd = Infinity;
    document.querySelector('.lesson').hidden = true;
    started = performance.now() - progress * clockDuration;
    phase = 'playing';
    return render();
  }
  if (game.endless && (phase === 'ready' || phase === 'win' || phase === 'lose')) {
    if (drill && phase !== 'ready') return resetDrill();
    if (phase !== 'ready') choose(index, false, 'play');
    started = performance.now() - progress * clockDuration;
    // Only the explicitly labelled practice start also acts on the frozen
    // frame. Ordinary scrubbing and pause/resume never inject an input.
    phase = (drillPlan?.tap && !drillPlan.timed && liveTap()) || 'playing';
    return render();
  }
  if (mode === 'demo') return choose(index, false, 'play');
  if (phase === 'playing') return advance(performance.now(), true);
  if (encore) {
    if (phase!=='win') return choose(index,false,'play',true);
    return encore.pos===2 ? resetEncore(false) : enterEncore(encore.pos+1);
  }
  if (stampPractice && phase==='win') {
    if (stamps.get(game.id)===2) return practiceUpgrade(nextUpgrade(index));
    return choose(index,false,'play',true);
  }
  if (mode === 'play' && phase === 'win' && index < games.length - 1) return afterWin();
  choose(index, false, 'play');
}

games.forEach((entry, n) => {
  const button = document.createElement('button');
  button.className = 'level';
  const art = document.createElement('canvas');
  art.width = 688; art.height = 182;
  art.setAttribute('aria-hidden', 'true');
  const sample = newRound(entry, 42);
  const at = !entry.prepare && firstWeek && !entry.endless && !entry.id.startsWith('iq-') ? (entry.demo(sample)[0] ?? 0.65) : 0;
  updateRound(entry, at, sample);
  if (entry.prepare) paint(art, entry, sample, 0, true, null, 1, { cue:0 });
  else paint(art, entry, sample, at, false);
  const title = document.createElement('strong');
  title.textContent = pad(offset + n + 1) + '  ' + entry.title;
  const detail = document.createElement('span');
  detail.textContent = entry.prompt;
  const badge = document.createElement('span');
  badge.className = 'stamp';
  if (entry.endless) badge.id = 'endlessBadge';
  button.append(art, title, detail, badge);
  button.onclick = () => {
    browse(n);
    focusArcade();
  };
  $('levels').append(button);
});
restoreBest();
restoreStamps();
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  const previous = best;
  restoreBest();
  restoreStamps();
  // A different run in this tab may have set a higher mark while this
  // page was cached. Keep completed comparisons tied to their own run.
  if (phase === 'ready' || (phase === 'paused' && best !== previous)) attemptBest = best;
  if (game.endless || stampPractice) render();
});
$('stampLink').onclick = event => {
  event.preventDefault();
  stopPlayback();
  if (phase === 'playing') pause();
  stopAdvance();
  $('stamps').focus({ preventScroll:true });
  $('stamps').scrollIntoView({ block:'start' });
};
// Keep a small square copy in memory. Only the flight renderer receives it.
$('pickBoss').onclick = () => {
  if (phase === 'playing') pause();
  $('bossFile').click();
};
$('bossFile').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  $('tap').focus({ preventScroll: true });
  const request = ++portraitRequest;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    if (request !== portraitRequest) return;
    const size = Math.min(bitmap.width, bitmap.height);
    const portrait = $('bossPortrait');
    const ctx = portrait.getContext('2d');
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, portrait.width, portrait.height);
    ctx.filter = 'grayscale(100%)';
    ctx.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2,
      size, size, 0, 0, portrait.width, portrait.height);
    flightView.avatar = portrait;
    portrait.hidden = $('clearBoss').hidden = false;
    label('bossNote', '母舰登场时会显示这张头像。仅本页预览，不上传。');
    render();
  } catch {
    if (request === portraitRequest) label('bossNote', '无法读取图片，请换一张 PNG、JPEG 或 WebP。');
  } finally {
    bitmap?.close();
  }
};
$('clearBoss').onclick = () => {
  portraitRequest++;
  flightView.avatar = null;
  const portrait = $('bossPortrait');
  portrait.getContext('2d').clearRect(0, 0, portrait.width, portrait.height);
  portrait.hidden = $('clearBoss').hidden = true;
  label('bossNote', defaultBossNote);
  $('tap').focus({ preventScroll: true });
  render();
};
// Match the glasses' two-choice scan. Pause the same round and pin the
// highlight at contact while distinguishing a single tap from a double tap.
const dialog = $('exitDialog');
let held = null, scanStart = 0, pinned = null, selectionTimer = null;
function highlight(now) {
  const index = pinned ?? switchScan(now - scanStart).index;
  if ($(index ? 'leaveChoice' : 'resumeChoice').classList.contains('lit')) return;
  $('resumeChoice').classList.toggle('lit', index === 0);
  $('leaveChoice').classList.toggle('lit', index === 1);
  $('exitSelect').setAttribute('aria-label', '选择' + $(index ? 'leaveChoice' : 'resumeChoice').textContent);
}
function cancelHold() {
  clearTimeout(held?.timer);
  held = null;
}
function askToFinish() {
  if (dialog.open) return;
  if (phase === 'playing') pause();
  // Pausing advances to the contact time. A natural landing or loss on
  // that frame must keep its own result and replay.
  if (phase !== 'paused') return;
  const crossing = crossingToMarket();
  label('exitTitle', crossing ? '下到第 ' + state.floor + ' 层，结算后去夜市？' : '是否退出本关？');
  label('leaveChoice', crossing ? '结算去夜市' : '退出本关');
  $('resumeChoice').classList.remove('lit');
  $('leaveChoice').classList.remove('lit');
  scanStart = performance.now();
  pinned = null;
  highlight(scanStart);
  dialog.showModal();
}
function beginHold(source) {
  cancelHold();
  if (!game.endless || mode !== 'play' || !['playing', 'paused'].includes(phase)) return;
  held = { source, opened: false, timer: setTimeout(() => {
    held.opened = true;
    askToFinish();
  }, 650) };
}
function cancelSelection() {
  clearTimeout(selectionTimer);
  selectionTimer = null;
  pinned = null;
}
function finishSelection(leave) {
  cancelSelection();
  cancelHold();
  dialog.close();
  if (crossingToMarket()) $('screen').focus({preventScroll:true});
  if (!leave) return pause();
  phase = 'lose';
  render();
}
function pinChoice() {
  // A second contact cancels even if its release falls outside the tap window.
  clearTimeout(selectionTimer);
  pinned ??= switchScan(performance.now() - scanStart).index;
  highlight(performance.now());
}
function selectChoice() {
  if (selectionTimer !== null) return cancelSelection();
  pinChoice();
  selectionTimer = setTimeout(() => finishSelection(pinned === 1), 420);
}
dialog.oncancel = event => { event.preventDefault(); finishSelection(false); };
$('exitSelect').onpointerdown = pinChoice;
$('exitSelect').onpointercancel = cancelSelection;
$('exitSelect').onclick = selectChoice;

for (const button of [$('tap'), $('screen')]) {
  let contact = null;
  button.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    contact = { state, phase, cue:cueOnScreen };
    // Match keyboard timing. A release on a later frame may already be
    // outside the window, or even on the next question. Keep that click here.
    if (button.classList.contains('direct-play')) {
      contact.spent = true;
      button.setPointerCapture(event.pointerId);
      press();
      return;
    }
    beginHold(event.pointerId);
    if (held) button.setPointerCapture(event.pointerId);
  };
  button.onpointerup = event => {
    if (held?.source === event.pointerId) clearTimeout(held.timer);
  };
  button.onpointercancel = () => { contact = null; cancelHold(); };
  button.oncontextmenu = event => { if (game.endless) event.preventDefault(); };
  button.onclick = event => {
    // A finger can span a cue boundary, a verdict or an automatic transition.
    // Never spend that contact on an action which appeared after touch-down.
    const down = event.detail ? contact : null;
    contact = null;
    const consumed = held?.opened;
    cancelHold();
    if (down && (down.spent || down.state !== state || down.phase !== phase || (down.cue && !cueOnScreen))) return;
    if (!consumed && !dialog.open) press();
  };
}
// Pin the result at contact, before a slow release can cross the deadline.
$('compare').onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0 || nextAt == null) return;
  // Removing the next-stage sentence can move the button under a held finger.
  event.currentTarget.setPointerCapture(event.pointerId);
  stopAdvance();
};
$('compare').onclick = compareAttempt;
$('retryTop').onclick = $('tryAgain').onclick = () => {
  $('seed').value = state.roundSeed;
  choose(index, false, 'play', true);
  focusArcade();
};
$('continuous').onclick = () => {
  stampPractice = false;
  continuous = !continuous;
  syncPlayOption();
  if (continuous && mode !== 'play') choose(index, true, 'play', true);
  else {
    if (continuous && !$('attempt').hidden) compareAttempt();
    if (!continuous) stopAdvance();
    saveLink();
    render();
  }
  $('screen').focus({ preventScroll:true });
};
function teach(nextMode) {
  stampPractice = false;
  continuous = false;
  syncPlayOption();
  choose(index, false, nextMode);
}
$('demo').onclick = () => teach('demo');
$('practice').onclick = () => teach('practice');
// Only the explicit shuffle consults history. A retry or a shared link
// always plays the exact seed the player chose.
function shuffleSeed() {
  const candidates = crypto.getRandomValues(new Uint32Array(8));
  if (game.endless) return candidates[0];
  return shuffleLayout(game,recentLayouts.get(game.id),candidates,seed=>newRound(game,seed));
}

$('retry').onclick = () => {
  $('seed').value = shuffleSeed();
  choose(index, false, 'play', continuous || stampPractice);
};
$('next').onclick = () => {
  if (crossingToMarket() && (phase === 'playing' || phase === 'paused')) return askToFinish();
  if (firstWeek && index === games.length - 1) nextWeek();
  else browse(index + 1, true);
};
let pinnedAdvance = false;
$('pause').onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0) return;
  pinnedAdvance = nextAt != null;
  if (pinnedAdvance) {
    event.currentTarget.setPointerCapture(event.pointerId);
    stopAdvance();
  }
};
$('pause').onpointercancel = () => { pinnedAdvance = false; };
$('pause').onclick = event => {
  const pinned = pinnedAdvance;
  pinnedAdvance = false;
  if (pinned && event.detail) return;
  if (nextAt != null) return stopAdvance();
  if (weekComplete()) return choose(index, false, 'play', true);
  if (phase === 'win' && !game.endless && mode === 'play') choose(index, false, 'play');
  else pause();
};
$('seed').onchange = () => stampPractice ? choose(index,false,'play',true) : browse(index);
bossRound.onchange = () => {
  choose(index);
  $('tap').focus({ preventScroll: true });
};
// Let Space activate focused controls natively, then return to gameplay.
for (const id of ['next','retry','demo','practice','pause']) {
  $(id).addEventListener('click', () => {
    if (!dialog.open) $('screen').focus({ preventScroll:true });
  });
}
document.addEventListener('keydown', event => {
  if (dialog.open) {
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) pinChoice();
    }
    return;
  }
  if (!$('attempt').hidden && event.code === 'Escape') {
    event.preventDefault();
    compareAttempt();
    $('compare').focus();
    return;
  }
  if (!$('replayPanel').hidden && !event.altKey && !event.ctrlKey && !event.metaKey) {
    if (event.code === 'Escape') {
      event.preventDefault();
      $('closeReplay').click();
      return;
    }
    if (event.code === 'KeyP' || (event.target === seek && event.code === 'Space')) {
      event.preventDefault();
      if (!event.repeat) togglePlayback();
      return;
    }
  }
  // A held Space can outlast the result. Act on keydown while the
  // chosen result is still visible, just as pointer contact pins it.
  if (event.code === 'Space' && nextAt != null && event.target.matches('#pause, #compare')) {
    event.preventDefault();
    if (!event.repeat) event.target.click();
    return;
  }
  if (event.target.matches('input, button:not(#tap):not(#screen), #stampLink, #stamps') && event.code === 'Space') return;
  if (event.target.matches('input, select') || event.altKey || event.ctrlKey || event.metaKey) return;
  if (!['Space','KeyP','KeyR'].includes(event.code)) return;
  event.preventDefault();
  if (event.repeat) return;
  if (!$('attempt').hidden && (event.code === 'Space' || event.code === 'KeyR')) {
    $('tryAgain').click();
    return;
  }
  if (event.code === 'Space') {
    beginHold('space');
    if (!held) press();
  } else if (event.code === 'KeyP') pause();
  else if (drill) resetDrill();
  else choose(index, false, 'play');
});
document.addEventListener('keyup', event => {
  if (event.code !== 'Space') return;
  if (held?.source === 'space') {
    const consumed = held.opened;
    cancelHold();
    if (!consumed && !dialog.open) press();
  } else if (dialog.open && pinned !== null) selectChoice();
});
window.addEventListener('blur', () => { cancelHold(); cancelSelection(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  stopBeats();
  stopPlayback();
  if (phase === 'playing') pause();
  stopAdvance();
  cancelHold();
  cancelSelection();
  resultSoundAt = null;
  audio.stop();
});
window.addEventListener('pagehide', event => {
  stopBeats();
  stopPlayback();
  stopAdvance();
  if (event.persisted) audio.stop();
  else audio.destroy();
});
// Preserve existing week-local links and accept the campaign number too.
const level = Number(query.get('level'));
const requested = level > games.length ? level - offset : level;
syncPlayOption();
browse(Number.isInteger(requested) && requested >= 1 && requested <= games.length ? requested - 1 : 0, continuous && !hasLinkedSeed);
requestAnimationFrame(function frame(now) {
  if (beatStart != null) playBeats(now);
  if (playback) replayFrame(now);
  if (resultSoundAt != null) {
    feedback.resultFrame(now - resultSoundAt);
    if (now - resultSoundAt >= 400) resultSoundAt = null;
  }
  if (nextAt != null) paintAdvance(now);
  if (nextAt != null && now >= nextAt) {
    if (document.hidden) stopAdvance();
    else afterWin();
  } else if (dialog.open) highlight(now);
  else if (phase === 'playing') advance(now);
  else if (resultAt != null) render();
  requestAnimationFrame(frame);
});
