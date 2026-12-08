<script setup>
import { chapters } from './catalog.js';
import { getBlock, getChapter, advanceCheckpoint, retryCheckpoint, restoreCampaign, roundProfile, START_LIVES } from './campaign-state.js';
import { drawProp } from './catalog-art.js';
import { roundRandom } from './round-order.js';
import { freshScore, restoreScore, scoreWin, scoreLoss } from './score-run.js';
import { sprint } from './sprint.js';
import { getSprintBlock, sprintBlockProfile, sprintBlockVariant, sprintBlockProgress } from './sprint-course.js';
import { paceDelta, pickSprintFocus, readSprintRecord, recordSprint } from './sprint-record.js';
import { switchScan } from './switch-scan.js';
import { gameClient, sessionStamp } from '../../network/client.js';
import { getAgentDeviceId } from '../../network/device-identity.js';
import { createScoreSession } from '../../network/score-session.js';
import { createMusicPlayer, musicTrackForState } from './music.js';
import { createAnnouncer } from './announcer.js';
import { startupWeeklyFeedback, resultWeeklyFeedback } from './weekly-feedback.js';

const canvasWidth = 344;
const canvasHeight = 91;
const headingHeight = 61;
const verticalMargins = 14;
const sideMargins = 62;
const cueTime = 340;
const firstCueTime = 520;
const resultTime = 650;
const failureTime = 1250;
const celebrationTime = 1550;
const foreground = '#ffffff';
const mid = '#b8b8b8';
const dim = '#666666';
const panelFill = '#181818';
const bestKey = 'leqi-score-best-cleared-boss-v1';
const sprintBestKey = `leqi-${sprint.id}-endless-best-cleared-boss-v1`;
const checkpointKey = 'leqi-campaign-v2';
const sprintRecordRoute = { endless: true };
const toneAssets = {
  start: '/assets/start.wav',
  win: '/assets/repair.wav',
  lose: '/assets/fault.wav',
  beat: '/assets/beat.wav',
};
const openingScenes = [
  { id: 'ai', title: 'AI 三秒写完了', line: '码鸭学了十年的活，一秒都没用上。', ms: 1350 },
  { id: 'push', title: '码鸭自己来验收', line: 'AI 写好了九份，码鸭叫它们排队。', ms: 1250 },
];
const detour = { id: 'urgent', title: '需求变更', line: 'AI：我只加了一点点。', ms: 800 };
const launch = { id: 'launch', title: '只剩上线了', line: 'AI：代码我写的，按钮你点。', ms: 950 };

function now() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function readBest(key) {
  try {
    return Math.max(0, Number(localStorage.getItem(key)) || 0);
  } catch {
    return 0;
  }
}

function sprintStorageKey(userId = gameClient.session()?.user.id) {
  return userId ? `${sprintBestKey}:${userId}` : sprintBestKey;
}

function loadSprintRecord(userId) {
  try {
    const stored = localStorage.getItem(sprintStorageKey(userId));
    return readSprintRecord(JSON.parse(stored), sprintRecordRoute);
  } catch {
    return readSprintRecord(null, sprintRecordRoute);
  }
}

function paceLabel(delta) {
  if (delta === null) return '';
  if (delta === 0) return '齐平';
  return delta > 0 ? `领先 ${delta}` : `落后 ${-delta}`;
}

function focusLabel(focus, game) {
  if (focus.points === null) return `失手 · ${game.title}`;
  return `${game.title} · 少拿 ${focus.points} 分`;
}

function lifeHearts(lives, capacity) {
  const remaining = Math.max(0, Math.min(capacity, Math.floor(Number(lives) || 0)));
  return Array.from({ length: capacity }, (_, index) =>
    index < remaining ? '/assets/heart-full.svg' : '/assets/heart-empty.svg');
}

function readCheckpoint() {
  try {
    const raw = JSON.parse(localStorage.getItem(checkpointKey));
    const position = restoreCampaign(raw, chapters);
    // Older checkpoints stored weighted points. Their cleared count is the
    // proven base score. Boss counts were not saved, so migration adds no
    // unproven boss bonus. New checkpoints must match strictly.
    const legacy = raw?.scoreRule === undefined && raw?.scoring?.points === position.score
      && Number.isSafeInteger(raw?.scoring?.points) && raw.scoring.points >= raw.scoring.cleared;
    const storedScore = legacy ? { ...raw.scoring, points: raw.scoring.cleared, bossCleared: 0 } : raw?.scoring;
    const restored = restoreScore(storedScore);
    const supported = legacy || raw?.scoreRule === 'cleared-boss-v1';
    const scoring = supported && (legacy || restored.points === position.score) ? restored : freshScore();
    return { ...position, score: scoring.points, scoring };
  } catch {
    return { ...restoreCampaign(null, chapters), scoring: freshScore() };
  }
}

function displayLayout(withIdentity = false, action = '') {
  const viewport = typeof window === 'undefined' ? {} : window;
  const viewportWidth = Number(viewport.innerWidth) || 448;
  const viewportHeight = Number(viewport.innerHeight) || 150;
  const reserved = headingHeight + (withIdentity ? 17 : 0);
  const hudWidth = Math.max(1, Math.min(canvasWidth, viewportWidth - sideMargins));
  const drawingHeight = Math.max(1, viewportHeight - reserved - verticalMargins);
  const width = Math.max(1, Math.min(
    canvasWidth,
    viewportWidth - sideMargins,
    Math.floor(drawingHeight * canvasWidth / canvasHeight),
  ));
  const height = Math.max(1, Math.round(width * canvasHeight / canvasWidth));
  const top = Math.max(0, Math.floor((viewportHeight - reserved - height) / 2));
  return {
    boardSize: `width:${width}px;height:${height}px;`,
    hudSize: `width:${hudWidth}px;`,
    topInset: `padding-top:${top}px;`,
    actionLabelStyle: withIdentity && action
      ? `font-size:${Math.min(17, Math.max(1, Math.floor(width / 2 / Array.from(action).length)))}px;` : '',
  };
}

function trace(ctx, color, width, ...points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let index = 2; index < points.length; index += 2) {
    ctx.lineTo(points[index], points[index + 1]);
  }
  ctx.stroke();
}

function kiosk(ctx, x, y, width, height) {
  ctx.fillStyle = panelFill;
  ctx.fillRect(x + 2, y + 3, width - 4, height - 5);
  trace(ctx, dim, 2, x, y + 5, x + 5, y, x + width - 5, y, x + width, y + 5,
    x + width, y + height - 5, x + width - 5, y + height, x + 5, y + height, x, y + height - 5, x, y + 5);
  trace(ctx, mid, 2, x + 5, y, x + 20, y);
  trace(ctx, mid, 2, x + width - 21, y + height, x + width - 5, y + height);
  ctx.fillStyle = dim;
  ctx.fillRect(x + 3, y + 12, width - 6, 1);
  for (let index = 0; index < 3; index++) {
    ctx.fillStyle = index === 0 ? foreground : mid;
    ctx.fillRect(x + 8 + index * 6, y + 5, 3, 3);
  }
}

function symbol(ctx, kind) {
  kiosk(ctx, 109, 13, 144, 58);
  if (kind === 'win') {
    trace(ctx, foreground, 4, 168, 45, 178, 54, 194, 35);
  } else if (kind === 'lose') {
    trace(ctx, foreground, 4, 169, 34, 193, 57);
    trace(ctx, foreground, 4, 193, 34, 169, 57);
  } else {
    trace(ctx, dim, 1, 121, 47, 241, 47);
    trace(ctx, foreground, 3, 127, 47, 148, 47, 159, 36, 171, 57,
      185, 29, 198, 47, 231, 47);
  }
}

function statusMark(ctx, hit) {
  ctx.strokeStyle = foreground;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(290, 31);
  if (hit) {
    ctx.lineTo(298, 40);
    ctx.lineTo(314, 23);
  } else {
    ctx.lineTo(308, 49);
    ctx.moveTo(308, 31);
    ctx.lineTo(290, 49);
  }
  ctx.stroke();
}

function storyPanel(ctx, scene, progress) {
  const left = 129;
  const top = 14;
  if (scene.id === 'push') {
    ctx.fillStyle = dim;
    for (let lane = 0; lane < 3; lane++) {
      ctx.fillRect(left + 26 * lane, 24 + 18 * lane, 18 + 3 * lane, 2);
    }
    trace(ctx, mid, 1, left, 42, 274, 42);
    const tip = 232 + 38 * progress;
    trace(ctx, foreground, 3, tip - 51, 42, tip, 42, tip - 17, 26);
    trace(ctx, foreground, 3, tip, 42, tip - 17, 58);
    return;
  }
  kiosk(ctx, left, top, 132, 56);
  if (scene.prop) {
    drawProp(ctx, scene.prop, left + 66, 47, 33);
  } else if (scene.id === 'urgent') {
    for (let request = 0; request < 5; request++) {
      const height = 6 + 6 * Math.min(request, progress * 5);
      const x = left + 12 + request * 23;
      ctx.fillStyle = dim;
      ctx.fillRect(x, 63 - height, 17, height);
      ctx.fillStyle = request === 4 ? foreground : mid;
      ctx.fillRect(x, 63 - height, 17, 3);
      if (height >= 13) ctx.fillRect(x + 4, 69 - height, 8, 1);
    }
  } else if (scene.id === 'launch') {
    ctx.lineWidth = 1;
    ctx.strokeStyle = mid;
    ctx.strokeRect(left + 23, 39, 86, 13);
    for (let index = 0; index < 10; index++) {
      ctx.fillStyle = index < progress * 10 ? foreground : dim;
      ctx.fillRect(left + 27 + index * 8, 42, 6, 7);
    }
  } else {
    ctx.fillStyle = foreground;
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('3s', left + 51, 54);
    if (progress < 0.45 || progress > 0.70) ctx.fillRect(left + 88, 52, 8, 2);
  }
}

function drawCelebration(ctx, chapter, progress) {
  const rise = Math.sin(progress * Math.PI) * 23;
  const drift = chapter.motion === 'dash' ? progress * 56 : Math.sin(progress * Math.PI * 2) * 18;
  const x = 181 + drift;
  const y = 52 - rise;
  drawProp(ctx, chapter.prop, x, y, 44);
  for (let spark = 0; spark < 6; spark++) {
    const angle = spark * Math.PI / 3 + progress * 1.65;
    const radius = 30 + progress * 17;
    const sx = x + Math.cos(angle) * radius;
    const sy = y + Math.sin(angle) * radius * 0.53;
    ctx.fillStyle = spark % 2 ? mid : foreground;
    ctx.fillRect(sx - 2, sy - 2, 4, 4);
  }
  trace(ctx, dim, 2, 110, 75, 284, 75);
}

function drawTimer(ctx, progress) {
  const start = 22;
  const remaining = 300 * (1 - progress);
  ctx.fillStyle = dim;
  ctx.fillRect(start, 87, 300, 1);
  for (let mark = 0; mark <= 6; mark++) {
    ctx.fillRect(start + mark * 50, 83, 1, 5);
  }
  if (remaining > 0) {
    ctx.fillStyle = foreground;
    ctx.fillRect(start, 85, remaining, 2);
    ctx.fillRect(start + Math.max(0, remaining - 2), 83, Math.min(2, remaining), 5);
  }
}

function drawAnimationFrame(ctx) {
  trace(ctx, mid, 2, 4, 12, 12, 4, 332, 4, 340, 12,
    340, 79, 332, 87, 12, 87, 4, 79, 4, 12);
  trace(ctx, foreground, 2, 14, 9, 33, 9);
  trace(ctx, foreground, 2, 311, 82, 330, 82);
}

function actionBox(ctx, left, right, focused, progress) {
  ctx.fillStyle = panelFill;
  ctx.fillRect(left, 23, right - left, 42);
  const border = focused ? foreground : dim;
  trace(ctx, border, focused ? 3 : 1, left, 65, left, 23, right, 23, right, 65, left, 65);
  if (focused && progress !== undefined) {
    ctx.fillStyle = foreground;
    ctx.fillRect(left + 8, 58, Math.max(1, (right - left - 16) * (1 - progress)), 2);
  }
}

function drawAction(ctx, selection) {
  if (selection) {
    actionBox(ctx, 93, 202, selection.index === 0, selection.progress);
    actionBox(ctx, 210, 337, selection.index === 1, selection.progress);
  } else actionBox(ctx, 112, 286, true);
}

export default {
  data: {
    title: '码鸭制造',
    prompt: '冲分短局',
    left: '',
    right: '',
    playerNickname: '',
    actionLabelStyle: '',
    hearts: ['/assets/heart-full.svg', '/assets/heart-full.svg', '/assets/heart-full.svg'],
    pose: 'avatar-portrait',
    action: '单击开局',
    showBinding: false,
    homeIndex: 0,
    boardSize: 'width:302px;height:80px;',
    hudSize: 'width:302px;',
    topInset: 'padding-top:7px;',
    accountAvailable: true,
  },

  onLoad(query) {
    this.inputCode = query?.input === 'GlobalHook' || query?.input === 'Enter' ? query.input : null;
    this.launchMode = query?.mode === 'campaign' ? 'campaign' : 'sprint';
    gameClient.lockLinkedSession();
    this.checkpoint = readCheckpoint();
    this.saveCheckpoint(this.checkpoint, this.checkpoint.scoring);
    this.best = readBest(bestKey);
    this.sprintRecord = loadSprintRecord();
    this.phase = 'ready';
    this.unloaded = false;
    this.exitIntent = null;
    this.exitPending = null;
    this.exitRequested = false;
    this.exitRetryTimer = null;
    this.exitExpiryTimer = null;
    this.presentationTarget = null;
    this.frame = null;
    this.sounds = {};
    this.music = createMusicPlayer();
    this.announcer = createAnnouncer({ onSpeakingChange: speaking => this.music.setSpeaking?.(speaking) });
    this.scores = createScoreSession(gameClient);
    this.ownerStamp = sessionStamp(gameClient.session());
    this.deviceRecovery = null;
    this.cloudMessage = '';
    this.weeklyIntroOwner = '';
    this.weeklyIntroDone = false;
    this.weeklyIntroLabel = '';
    this.weeklyRequest = null;
    this.weeklyOutcome = null;
    this.weeklyOutcomeOwner = '';
    this.weeklyOutcomeAnnounced = false;
  },

  onShow() {
    this.visible = true;
    const owner = sessionStamp(gameClient.session());
    if (owner !== this.ownerStamp) {
      this.cancelWeeklyWelcome();
      this.announcer.cancel();
      this.weeklyIntroDone = false;
      this.weeklyIntroLabel = '';
      this.weeklyOutcome = null;
      this.ownerStamp = owner;
      this.scores.reset();
      this.sprintRecord = loadSprintRecord();
      this.hiddenAt = undefined;
      if (this.context) this.showHome(now());
    }
    this.syncIdentityHeader(true);
    if (this.hiddenAt !== undefined) {
      const time = now();
      if (this.phase === 'ready') {
        this.phaseAt = time;
        this.setData({ homeIndex: 0 });
      } else this.phaseAt += time - this.hiddenAt;
      this.hiddenAt = undefined;
    }
    this.syncMusic();
    this.music.resume();
    if (this.context) {
      if (this.phase === 'ready') {
        this.restoreDeviceSession();
        if (this.deviceRecovery) this.showHome(now());
      } else if (this.phase === 'sprintResult') {
        this.restoreDeviceSession();
        this.refreshResultActions(now(), true);
      }
      this.paint(now());
      this.queueFrame();
    }
    if (this.phase === 'ready') this.loadWeeklyWelcome();
    else this.announceWeeklyResult();
  },

  onReady() {
    this.context = wx.createCanvasContext('repair-board');
    this.syncIdentityHeader(true);
    this.restoreDeviceSession();
    this.showHome(now());
    console.log('[signal] ready');
  },

  onHide() {
    this.visible = false;
    this.cancelWeeklyWelcome();
    this.announcer.cancel();
    this.cancelDeviceRecovery();
    this.hiddenAt = now();
    this.keyHeld = false;
    this.stopFrame();
    this.music.pause();
    for (const sound of Object.values(this.sounds)) sound.stop();
  },

  onUnload() {
    this.unloaded = true;
    this.cancelExitIntent();
    this.exitPending = null;
    if (this.mode === 'sprint' && this.scoring?.attempted > 0 && this.scores.active()) {
      // A normal page exit ends the run; hiding it only pauses. Persist the
      // exact completed-round snapshot before attempting the network request.
      this.scores.finish({ ...this.scoring }).catch(() => {});
    }
    this.cancelWeeklyWelcome();
    this.announcer.destroy();
    this.cancelDeviceRecovery();
    this.stopFrame();
    this.music.destroy();
    for (const sound of Object.values(this.sounds)) sound.destroy();
    this.context = null;
  },

  onKeyDown(event) {
    const code = event.code;
    if (code === 'ArrowUp' && this.visible && this.data.accountAvailable) {
      event.preventDefault();
      if (!event.repeat) this.openAccount();
      return;
    }
    if (code !== 'Enter' && code !== 'GlobalHook') return;
    event.preventDefault();
    if (!this.visible || !this.context || event.repeat || this.keyHeld) return;
    if (this.inputCode && code !== this.inputCode) return;
    this.inputCode = code;
    this.keyHeld = true;
    this.playPress(now());
  },

  onKeyUp(event) {
    if (event.code === 'Backspace' && this.visible) {
      event.preventDefault();
      if (this.phase === 'ready') this.exitGame();
      else if (this.phase === 'help') this.returnToStart();
      else this.showHelp(now());
      return;
    }
    if (event.code === 'ArrowUp' && this.data.accountAvailable) { event.preventDefault(); return; }
    if (event.code !== 'Enter' && event.code !== 'GlobalHook') return;
    event.preventDefault();
    if (event.code === this.inputCode) this.keyHeld = false;
  },

  exitGame() {
    if (!this.visible || this.unloaded || this.phase !== 'ready' || this.exitIntent || this.exitPending) return;
    const intent = { expiresAt: now() + 2000, attempts: 0, retryReady: false, sawCurrent: false };
    this.exitIntent = intent;
    this.exitRequested = true;
    this.exitExpiryTimer = setTimeout(() => {
      if (this.exitIntent !== intent) return;
      this.exitExpiryTimer = null;
      this.failExitIntent(intent);
    }, 2000);
    this.requestExit(intent);
  },

  onTargetChanged(target) {
    this.presentationTarget = target;
    if (target === '_current' && this.exitIntent) {
      this.exitIntent.sawCurrent = true;
      this.scheduleExitRetry(this.exitIntent);
    }
  },

  cancelExitIntent() {
    this.exitIntent = null;
    this.exitRequested = false;
    if (this.exitRetryTimer != null) clearTimeout(this.exitRetryTimer);
    if (this.exitExpiryTimer != null) clearTimeout(this.exitExpiryTimer);
    this.exitRetryTimer = null;
    this.exitExpiryTimer = null;
  },

  failExitIntent(intent) {
    if (this.exitIntent !== intent) return;
    this.cancelExitIntent();
    if (this.visible && this.phase === 'ready') this.setData({ prompt: '退出未完成，请再次返回' });
  },

  requestExit(intent) {
    if (this.exitIntent !== intent || this.exitPending || this.unloaded || this.phase !== 'ready') return;
    intent.attempts++;
    intent.retryReady = false;
    const request = { failed: false, completed: false };
    this.exitPending = request;
    const complete = () => {
      if (request.completed) return;
      request.completed = true;
      if (this.exitPending === request) this.exitPending = null;
      if (this.exitIntent !== intent) return;
      if (!request.failed) { this.cancelExitIntent(); return; }
      if (intent.attempts >= 2) { this.failExitIntent(intent); return; }
      intent.retryReady = true;
      this.scheduleExitRetry(intent);
    };
    try {
      wx.exitMiniProgram({
        success: () => { if (this.exitIntent === intent) this.cancelExitIntent(); },
        fail: () => { request.failed = true; },
        complete,
      });
    } catch { request.failed = true; complete(); }
  },

  canRetryExit(intent) {
    return this.exitIntent === intent && !this.exitPending && !this.unloaded && this.phase === 'ready'
      && intent.attempts === 1 && intent.retryReady && intent.sawCurrent
      && this.presentationTarget === '_current' && now() < intent.expiresAt;
  },

  scheduleExitRetry(intent) {
    if (!this.canRetryExit(intent) || this.exitRetryTimer != null) return;
    // The host may first reject full-screen exit while moving us into a card.
    // Wait for that request to complete and let the presentation switch settle.
    this.exitRetryTimer = setTimeout(() => {
      if (this.exitIntent !== intent) return;
      this.exitRetryTimer = null;
      if (this.canRetryExit(intent)) this.requestExit(intent);
    }, 50);
  },

  showHelp(time) {
    if (this.phase === 'ready' || this.phase === 'help') return;
    this.cancelExitIntent();
    this.helpReturn = { phase: this.phase, phaseAt: this.phaseAt, openedAt: time, data: { ...this.data } };
    this.cancelWeeklyWelcome();
    this.cancelDeviceRecovery();
    this.announcer.cancel();
    this.stopFrame();
    this.phase = 'help';
    this.phaseAt = time;
    this.keyHeld = false;
    this.setData({ title: '操作说明', prompt: '单击作答 · 单击选亮框',
      left: '帮助', right: '双击回开始页', hearts: [], pose: 'avatar-portrait',
      action: '单击继续本局', showBinding: false, homeIndex: 0, accountAvailable: false });
    this.syncIdentityHeader();
    this.syncMusic();
    this.paint(time);
  },

  resumeFromHelp(time) {
    this.cancelExitIntent();
    const saved = this.helpReturn;
    if (!saved) { this.showHome(time); return; }
    this.helpReturn = null;
    this.phase = saved.phase;
    this.phaseAt = saved.phaseAt + Math.max(0, time - saved.openedAt);
    this.setData(saved.data);
    this.syncIdentityHeader();
    this.syncMusic();
    if (this.phase === 'sprintResult') {
      if (this.sprintUserId) this.setData({ right: this.cloudMessage });
      this.restoreDeviceSession();
      this.refreshResultActions(time, true);
      this.announceWeeklyResult();
    }
    this.paint(time);
    this.queueFrame();
  },

  returnToStart() {
    this.cancelExitIntent();
    if (this.mode === 'sprint' && this.scoring?.attempted > 0 && this.scores.active()) {
      this.scores.finish({ ...this.scoring }).catch(() => {});
    }
    this.scores.reset();
    this.resultSerial = (this.resultSerial || 0) + 1;
    this.cancelDeviceRecovery();
    this.announcer.cancel();
    this.showHome(now());
    this.restoreDeviceSession();
    if (this.deviceRecovery) this.showHome(now());
  },

  playPress(time, chooseHighlight = true) {
    this.music.unlock();
    if (this.phase === 'help') this.resumeFromHelp(time);
    else if (this.phase === 'ready' || this.phase === 'sprintResult') {
      if (chooseHighlight && this.data.showBinding && this.data.homeIndex === 1) this.openAccount();
      else if (this.phase === 'ready' && this.launchMode === 'campaign') this.enterBlock(time);
      else this.startSprint(time);
    } else if (['checkpoint', 'defeat', 'bossFailed', 'chapterClear', 'campaignClear'].includes(this.phase)) {
      this.enterBlock(time);
    } else if (this.phase === 'playing') {
      const progress = (time - this.phaseAt) / this.duration;
      if (progress >= 1) {
        this.finishRound(this.game.timeout(this.roundState), time);
        return;
      }
      const outcome = this.game.tap(progress, this.roundState);
      if (outcome) this.finishRound(outcome === 'win', time);
      else this.paint(time);
    }
  },

  cancelDeviceRecovery() {
    this.deviceRecovery?.abort();
    this.deviceRecovery = null;
  },

  cancelWeeklyWelcome() {
    this.weeklyRequest?.abort();
    this.weeklyRequest = null;
  },

  async loadWeeklyWelcome() {
    const current = gameClient.session();
    if (!this.visible || this.phase !== 'ready' || this.entering || !current?.deviceBound
      || !gameClient.configured() || typeof gameClient.leaderboard !== 'function') return;
    const owner = sessionStamp(current);
    if (owner === this.weeklyIntroOwner && (this.weeklyIntroDone || this.weeklyRequest)) return;
    this.cancelWeeklyWelcome();
    if (owner !== this.weeklyIntroOwner) {
      this.weeklyIntroOwner = owner;
      this.weeklyIntroDone = false;
      this.weeklyIntroLabel = '';
    }
    const controller = new AbortController();
    this.weeklyRequest = controller;
    const currentRequest = () => this.weeklyRequest === controller && !controller.signal.aborted
      && this.visible && this.phase === 'ready' && !this.entering && sessionStamp(gameClient.session()) === owner;
    try {
      const board = await gameClient.leaderboard('week', controller.signal);
      if (!currentRequest()) return;
      const feedback = startupWeeklyFeedback(board);
      this.weeklyIntroDone = true;
      if (!feedback) return;
      this.weeklyIntroLabel = feedback.label;
      this.setData({ right: feedback.label });
      this.announcer.say(feedback.text);
    } catch {
      if (currentRequest()) {
        this.weeklyIntroDone = true;
        this.weeklyIntroLabel = '周榜暂不可用';
        this.setData({ right: this.weeklyIntroLabel });
      }
    } finally {
      if (this.weeklyRequest === controller) {
        this.weeklyRequest = null;
        if (!controller.signal.aborted && this.visible && this.phase === 'ready' && !this.entering
          && sessionStamp(gameClient.session()) !== owner) {
          this.weeklyIntroLabel = '';
          this.ownerStamp = sessionStamp(gameClient.session());
          this.sprintRecord = loadSprintRecord();
          this.showHome(now());
        }
      }
    }
  },

  announceWeeklyResult() {
    if (!this.visible || this.phase !== 'sprintResult' || this.entering || this.weeklyOutcomeAnnounced
      || !gameClient.session()?.deviceBound || this.weeklyOutcomeOwner !== sessionStamp(gameClient.session())) return;
    const feedback = resultWeeklyFeedback(this.weeklyOutcome);
    if (!feedback) return;
    this.weeklyOutcomeAnnounced = true;
    this.setData({ prompt: feedback.label });
    this.announcer.say(feedback.text);
  },

  accountAccessBlocked() {
    const saved = gameClient.storedSession();
    return Boolean(this.deviceRecovery || ((saved?.deviceBound || saved?.rokidBound) && !gameClient.session()));
  },

  syncIdentityHeader(force = false) {
    const current = gameClient.session();
    const nickname = current ? current.user.nickname || '微信玩家' : '';
    if (!force && nickname === this.data.playerNickname && this.identityAction === this.data.action) return;
    this.identityAction = this.data.action;
    this.setData({ playerNickname: nickname, ...displayLayout(Boolean(nickname), this.data.action) });
  },

  async restoreDeviceSession() {
    if (this.launchMode === 'campaign' || this.deviceRecovery || !gameClient.configured()
      || (gameClient.session() && this.phase !== 'ready')) return;
    const saved = gameClient.storedSession();
    // A public device ID never grants a session. Only an existing bearer can
    // restore this installation; missing/expired credentials need a fresh scan.
    if (!saved) return;
    const owner = sessionStamp(saved);
    gameClient.lockLinkedSession();
    const controller = new AbortController();
    this.deviceRecovery = controller;
    const { signal } = controller;
    try {
      const agentDeviceId = getAgentDeviceId();
      const current = gameClient.storedSession();
      if (signal.aborted || sessionStamp(current) !== owner) return;
      if (!current?.deviceBound || current.agentDeviceId !== agentDeviceId) {
        gameClient.clearSession();
        return;
      }
      await gameClient.confirmDeviceSession(agentDeviceId, signal);
    } catch { /* Cached credentials stay private; a local game is available. */ }
    finally {
      if (this.deviceRecovery === controller) {
        this.deviceRecovery = null;
        if (this.visible) this.syncIdentityHeader();
        if (this.visible && this.context && this.phase === 'ready') {
          this.ownerStamp = sessionStamp(gameClient.session());
          this.sprintRecord = loadSprintRecord();
          this.showHome(now());
        } else if (this.visible && this.phase === 'sprintResult') {
          this.refreshResultActions();
        }
      }
    }
  },

  showHome(time) {
    this.helpReturn = null;
    const campaign = this.launchMode === 'campaign';
    const checking = this.accountAccessBlocked();
    const bound = Boolean(gameClient.session()) && !checking;
    const showBinding = !campaign && !checking && !bound;
    this.phase = 'ready';
    this.phaseAt = time;
    this.syncMusic();
    this.setData({
      action: campaign || bound ? '单击开局' : '单机开局',
      showBinding, homeIndex: 0, accountAvailable: !checking, pose: 'avatar-portrait',
      title: '码鸭制造',
      prompt: campaign ? '战役' : showBinding ? '冲分短局 · 单击选亮框' : '冲分短局',
      left: campaign ? `${chapters.length} 个大关` : '小关 +1 · Boss +3',
      hearts: lifeHearts(campaign ? this.checkpoint.lives : sprint.lives, campaign ? START_LIVES : sprint.lives),
      right: campaign ? `第 ${this.checkpoint.loop} 周目`
        : bound && this.weeklyIntroOwner === sessionStamp(gameClient.session()) && this.weeklyIntroLabel
          ? this.weeklyIntroLabel : !checking && this.sprintRecord.points ? `纪录 ${this.sprintRecord.points}` : '过关继续',
    });
    this.syncIdentityHeader();
    this.paint(time);
    this.queueFrame();
    this.loadWeeklyWelcome();
  },

  pressAction() {
    if (this.data.action && this.visible && this.context) this.playPress(now(), false);
  },

  refreshResultActions(time = now(), resetSelection = false) {
    if (this.phase !== 'sprintResult') return;
    const checking = this.accountAccessBlocked();
    const showBinding = !checking && !gameClient.session();
    const reset = resetSelection || showBinding !== this.data.showBinding;
    if (reset) this.phaseAt = time;
    this.setData({ showBinding, accountAvailable: !checking,
      action: showBinding ? '再来一局' : '单击再来一局',
      ...(reset ? { homeIndex: 0 } : {}) });
    this.syncIdentityHeader();
    if (this.visible) {
      this.paint(time);
      this.queueFrame();
    }
  },

  openAccount() {
    if (!this.data.accountAvailable || this.entering || this.accountAccessBlocked()) return;
    this.cancelExitIntent();
    this.music.unlock();
    const entry = this.data.showBinding ? '?entry=bind' : '';
    wx.navigateTo({ url: `/pages/account/index${entry}` });
  },

  async startSprint(time) {
    if (this.entering) return;
    this.cancelExitIntent();
    this.cancelWeeklyWelcome();
    this.announcer.cancel();
    this.weeklyOutcome = null;
    this.weeklyOutcomeOwner = '';
    this.weeklyOutcomeAnnounced = false;
    this.entering = true;
    const current = this.deviceRecovery ? null : gameClient.session();
    this.cancelDeviceRecovery();
    const owner = sessionStamp(current);
    this.scores.reset();
    this.resultSerial = (this.resultSerial || 0) + 1;
    try {
      if (current) {
        this.setData({ prompt: '正在连接计分服务…', accountAvailable: false });
        const started = await this.scores.begin(freshScore());
        this.cloudMessage = started ? '本局计入排行榜' : '本局仅保存本地';
      } else this.cloudMessage = '未绑定 · 本地分';
    } catch { this.cloudMessage = '离线 · 本地分'; }
    finally { this.entering = false; }
    const currentOwner = sessionStamp(gameClient.session());
    this.syncIdentityHeader();
    if (!this.visible || (owner && currentOwner && owner !== currentOwner)) {
      this.scores.reset();
      if (this.visible) this.showHome(now());
      return;
    }
    this.ownerStamp = currentOwner;
    this.sprintUserId = owner && owner === currentOwner ? current.user.id : null;
    this.sprintRecord = loadSprintRecord(this.sprintUserId);
    let seed = Math.floor(Math.random() * 0x100000000);
    if (seed === this.sprintSeed) seed = (seed + 1) >>> 0;
    this.sprintSeed = seed;
    time = now();
    this.mode = 'sprint';
    this.lives = sprint.lives;
    this.scoring = freshScore();
    this.sprintSplits = [];
    this.sprintDelta = null;
    this.setData({ action: '', showBinding: false, accountAvailable: false });
    console.log('[signal] mode sprint');
    this.enterSprintBlock(0, time);
  },

  enterSprintBlock(index, time) {
    this.sprintBlockIndex = index;
    this.chapter = getSprintBlock(index, this.sprintSeed);
    this.order = this.chapter.rounds;
    this.roundIndex = 0;
    console.log(`[signal] sprint block ${index + 1} ${this.lives} ${this.scoring.points}`);
    this.prepareRound(time);
  },

  enterBlock(time) {
    this.cancelExitIntent();
    const previous = this.phase;
    this.mode = 'campaign';
    this.setData({ action: '', showBinding: false, accountAvailable: false });
    if (previous === 'ready') console.log('[signal] mode campaign');
    this.run = this.checkpoint;
    this.lives = this.run.lives;
    this.scoring = this.run.scoring;
    const { chapter, rounds } = getBlock(chapters, this.run);
    this.chapter = chapter;
    this.order = rounds;
    this.roundIndex = 0;
    console.log(`[signal] block ${this.run.loop} ${chapter.id} ${this.run.offset}`);
    const scene = {
      id: `chapter-${chapter.id}`,
      title: `第 ${this.run.chapter + 1} 章 · ${chapter.title}`,
      line: chapter.scene,
      prop: chapter.prop,
      badge: `操作 · ${chapter.focus}`,
      ms: 1200,
    };
    if (previous === 'ready' && this.run.loop === 1 && this.run.chapter === 0 && this.run.offset === 0) {
      console.log('[signal] started');
      this.showScene([...openingScenes, scene], time, (endTime) => this.prepareRound(endTime));
    } else if (!this.run.offset && ['ready', 'chapterClear', 'campaignClear'].includes(previous)) {
      this.showScene([scene], time, (endTime) => this.prepareRound(endTime));
    } else this.prepareRound(time);
  },

  showScene(scenes, time, proceed) {
    this.scenes = [...scenes];
    this.afterScenes = proceed;
    this.advanceScene(time);
    this.queueFrame();
  },

  advanceScene(time) {
    const scene = this.scenes.shift();
    if (!scene) {
      const proceed = this.afterScenes;
      this.afterScenes = null;
      proceed(time);
      return;
    }
    this.scene = scene;
    this.phase = 'story';
    this.phaseAt = time;
    this.syncMusic();
    this.setData({
      title: scene.title,
      prompt: scene.line,
      left: '▶ 动画 · 无需操作',
      right: scene.badge || '',
      hearts: lifeHearts(this.lives, this.mode === 'sprint' ? sprint.lives : START_LIVES),
      pose: scene.id === 'push' ? 'avatar-run' : 'avatar-portrait',
    });
    this.playTone('start');
    this.paint(time);
    console.log(`[signal] story ${scene.id}`);
  },

  prepareRound(time) {
    this.game = this.order[this.roundIndex];
    this.isBoss = this.game === this.chapter.boss;
    const short = this.mode === 'sprint';
    const profile = short ? sprintBlockProfile(this.sprintBlockIndex, this.roundIndex, this.game, this.isBoss)
      : roundProfile(this.run, this.chapter, this.roundIndex, this.isBoss);
    const variant = short ? sprintBlockVariant(this.sprintBlockIndex, this.sprintSeed) : `${this.run.seed}:${this.run.loop}`;
    this.roundState = this.game.create(roundRandom(this.game.id, variant), profile);
    Object.assign(this.roundState, profile);
    this.duration = profile.duration;
    this.instruction = this.game.instruction?.(this.roundState) || this.game.prompt;
    this.cueDuration = short ? (this.sprintBlockIndex === 0 ? Math.max(450, 700 - this.roundIndex * 50) : 360)
      : this.run.loop === 1 && this.run.chapter === 0 && this.run.offset === 0 && this.roundIndex === 0
        ? firstCueTime : cueTime;
    this.phase = 'cue';
    this.phaseAt = time;
    this.syncMusic();
    this.countdownBeat = 0;
    this.updateHud(this.game.title, this.instruction, 'avatar-run');
    this.playTone('start');
    this.paint(time);
    console.log(`[signal] cue ${this.game.id}`);
    this.queueFrame();
  },

  syncMusic() {
    this.music.setTrack(musicTrackForState(this), { ducked: this.phase === 'result' });
  },

  playTone(kind) {
    if (typeof Sound !== 'function') return;
    try {
      if (!this.sounds[kind]) {
        this.sounds[kind] = new Sound(toneAssets[kind]);
        this.sounds[kind].volume = kind === 'beat' ? 0.14 : 0.24;
      }
      this.sounds[kind].play();
    } catch (error) {
      console.warn('[signal] sound unavailable', String(error));
    }
  },

  updateHud(title, prompt, pose) {
    const chain = this.scoring.combo > 1 ? ` · ${this.scoring.combo} 连中` : '';
    if (this.mode === 'sprint') {
      const progress = this.isBoss ? '验收' : `${this.roundIndex + 1}/${this.order.length - 1}`;
      const { lap, stage } = sprintBlockProgress(this.sprintBlockIndex);
      const label = paceLabel(this.sprintDelta);
      this.setData({
        title, prompt, pose,
        left: `${lap}轮${stage}关 · ${progress} · ${this.roundState.tier + 1}档`,
        hearts: lifeHearts(this.lives, sprint.lives),
        right: `${this.scoring.points} 分${label ? ` · ${label}` : chain}`,
      });
      return;
    }
    const progress = this.isBoss ? '大关' : `${this.run.offset + this.roundIndex + 1}/${this.chapter.games.length}`;
    const meter = this.phase === 'result' ? `${this.scoring.points} 分${chain}` : `${progress} · ${this.scoring.points} 分`;
    this.setData({
      title,
      prompt,
      left: this.chapter.focus,
      hearts: lifeHearts(this.lives, START_LIVES),
      right: meter,
      pose,
    });
  },

  finishRound(hit, time) {
    this.hit = hit;
    this.finalProgress = Math.min(1, (time - this.phaseAt) / this.duration);
    this.resultDuration = hit ? (this.mode === 'sprint' ? 360 : resultTime) : failureTime;
    if (!hit) this.failureHint = this.game.retryHint?.(this.roundState) || this.instruction;
    let title = this.isBoss ? '大关未过' : '翻车！';
    let gained = 0;
    if (hit) {
      const perfect = !this.isBoss && (this.mode === 'sprint' && this.game.mastery
        ? Boolean(this.game.mastery(this.finalProgress, this.roundState))
        : Boolean(this.game.perfect?.(this.finalProgress, this.roundState)));
      const reward = scoreWin(this.scoring, { boss: this.isBoss, perfect });
      this.scoring = reward.state;
      gained = reward.gained;
      title = perfect ? `精准 +${gained} 分` : `+${gained} 分`;
      if (this.mode === 'campaign' && this.scoring.points > this.best) {
        this.best = this.scoring.points;
        try {
          localStorage.setItem(bestKey, String(this.best));
        } catch {
          // A run can continue if this runtime has no storage.
        }
      }
    } else {
      this.lives--;
      this.scoring = scoreLoss(this.scoring);
    }
    if (this.mode === 'sprint') {
      this.sprintSplits.push(this.scoring.points);
      this.sprintDelta = paceDelta(this.sprintRecord, this.sprintSplits.length - 1, this.scoring.points);
    }
    this.phase = 'result';
    this.phaseAt = time;
    this.syncMusic();
    this.updateHud(
      title,
      hit ? this.game.winLine : this.failureHint,
      hit ? 'avatar-win' : 'avatar-lose',
    );
    this.playTone(hit ? 'win' : 'lose');
    this.paint(time);
    console.log(`[signal] result ${this.game.id} ${hit ? 'win' : 'lose'} ${this.lives}`);
    console.log(`[signal] score ${this.scoring.points} ${this.scoring.combo} ${gained}`);
    if (this.mode === 'sprint') {
      console.log(`[signal] split ${this.game.id} ${this.scoring.points} ${this.sprintDelta ?? 'none'}`);
    }
  },

  saveCheckpoint(value, scoring = this.scoring) {
    this.checkpoint = { ...value, score: scoring.points, scoring, scoreRule: 'cleared-boss-v1' };
    try {
      localStorage.setItem(checkpointKey, JSON.stringify(this.checkpoint));
    } catch {
      // The current session can continue if this runtime has no storage.
    }
  },

  endBlock(time) {
    if (this.isBoss && this.hit) {
      if (this.mode === 'campaign') {
        const next = advanceCheckpoint(this.run, chapters, this.scoring.points, this.lives);
        this.saveCheckpoint(next, next.loop === this.run.loop ? this.scoring : freshScore());
        console.log(`[signal] chapter ${this.chapter.id} cleared`);
      }
      this.celebrate(time);
      return;
    }
    if (this.mode === 'sprint') {
      this.showSprintResult(time, this.isBoss ? 'bossFailed' : 'defeat');
      return;
    }
    if (this.isBoss || !this.lives) {
      this.saveCheckpoint(retryCheckpoint(this.run), freshScore());
      this.showBoundary(this.isBoss ? 'bossFailed' : 'defeat', time);
      if (this.isBoss) console.log(`[signal] chapter ${this.chapter.id} failed`);
      return;
    }
    this.saveCheckpoint(advanceCheckpoint(this.run, chapters, this.scoring.points, this.lives));
    this.showBoundary('checkpoint', time);
  },

  celebrate(time) {
    this.phase = 'celebrate';
    this.phaseAt = time;
    this.syncMusic();
    const progress = this.mode === 'sprint' ? sprintBlockProgress(this.sprintBlockIndex) : null;
    this.setData({
      title: this.mode === 'sprint'
        ? `${progress.lap}轮${progress.stage}关通关 · ${progress.maxSpeed ? '最高档提速！' : '提速！'}`
        : `${this.chapter.title}通关！`,
      prompt: this.game.winLine,
      left: '▶ 动画 · 无需操作',
      right: `${this.scoring.points} 分`,
      hearts: lifeHearts(this.lives, this.mode === 'sprint' ? sprint.lives : START_LIVES),
      pose: `avatar-celebrate avatar-${this.chapter.motion}`,
    });
  },

  submitSprintResult() {
    if (this.scores.active()) {
      const owner = sessionStamp(gameClient.session());
      const serial = this.resultSerial;
      this.cloudMessage = '正在上传本局…';
      this.scores.finish(this.scoring).then(result => {
        if (this.unloaded || owner !== sessionStamp(gameClient.session()) || serial !== this.resultSerial) return;
        this.weeklyOutcome = result;
        this.weeklyOutcomeOwner = owner;
        const ranked = typeof result?.rank === 'number' && Number.isSafeInteger(result.rank) && result.rank > 0;
        this.cloudMessage = result ? ranked ? `本局上榜 #${result.rank}` : '本局已记录' : '本地分';
        if (this.phase === 'sprintResult') this.setData({ right: this.cloudMessage });
        this.announceWeeklyResult();
      }).catch(error => {
        const current = sessionStamp(gameClient.session());
        if (this.unloaded || (current && current !== owner) || serial !== this.resultSerial) return;
        this.cloudMessage = error.status === 401 ? '登录失效 · 重新绑定' : '待上传 · 上滑重试';
        if (this.phase === 'sprintResult') {
          this.setData({ right: this.cloudMessage });
          this.refreshResultActions();
        }
      });
    }
  },

  showSprintResult(time, outcome) {
    const points = this.scoring.points;
    const previous = this.sprintRecord;
    const coach = pickSprintFocus(previous, this.sprintSplits, sprint.rounds.length);
    const coachGame = coach ? getSprintBlock(Math.floor(coach.index / sprint.rounds.length), this.sprintSeed)
      .rounds[coach.index % sprint.rounds.length] : null;
    const next = recordSprint(previous, this.sprintSplits, sprintRecordRoute);
    this.sprintRecord = next.record;
    if (next.record !== previous) {
      try {
        localStorage.setItem(sprintStorageKey(this.sprintUserId), JSON.stringify(next.record));
      } catch {
        // Keep the record for this session when persistent storage is unavailable.
      }
    }
    const status = outcome === 'clear' ? '大关通关' : outcome === 'bossFailed' ? '大关未过' : '命用完了';
    const comparison = next.improved ? '刷新纪录' : points && points === previous.points ? '追平纪录'
      : previous.points ? `离纪录 ${previous.points - points} 分` : `最长 ${this.scoring.maxCombo} 连中`;
    if (coach) {
      console.log(`[signal] coach ${coachGame.id} ${coach.points ?? 'none'} ${coach.missed ? 'miss' : 'under'}`);
    }
    this.phase = 'sprintResult';
    this.phaseAt = time;
    this.submitSprintResult();
    this.syncMusic();
    this.setData({
      action: '单击再来一局', pose: outcome === 'clear' ? 'avatar-win' : 'avatar-lose',
      accountAvailable: !this.accountAccessBlocked(), title: `${points} 分 · ${status}`,
      prompt: coach ? focusLabel(coach, coachGame) : `最长 ${this.scoring.maxCombo} 连中`,
      left: comparison,
      hearts: lifeHearts(this.lives, sprint.lives),
      right: this.sprintUserId ? this.cloudMessage : `纪录 ${this.sprintRecord.points}`,
    });
    this.refreshResultActions(time);
    console.log(`[signal] sprint ended ${points} ${outcome}`);
    this.announceWeeklyResult();
    this.restoreDeviceSession();
  },

  showBoundary(mode, time) {
    this.phase = mode;
    this.phaseAt = time;
    this.syncMusic();
    const messages = {
      checkpoint: ['到达检查点', `下一关 · 第 ${this.checkpoint.offset + 1} 小关`, '单击继续', 'avatar-portrait'],
      bossFailed: ['本章未通关', this.failureHint, '单击重新冲分', 'avatar-lose'],
      defeat: ['挑战中断', this.failureHint, '单击重新冲分', 'avatar-lose'],
      chapterClear: ['本章通关！', `下一章 · ${getChapter(chapters, this.checkpoint).title} · 提速`, '单击进下一章', 'avatar-win'],
      campaignClear: [`第 ${this.run.loop} 周目通关！`, 'AI：太好了，出事找你。', '单击进入加速周目', 'avatar-win'],
    };
    const [title, prompt, right, pose] = messages[mode];
    this.setData({
      title, prompt, pose, right,
      left: mode === 'defeat' || mode === 'bossFailed'
        ? `本局 ${this.scoring.points} · 最高 ${this.best}`
        : mode === 'campaignClear' ? `本周目 ${this.scoring.points} 分`
          : `${this.checkpoint.score} 分`,
      hearts: lifeHearts(mode === 'defeat' || mode === 'bossFailed' ? this.lives : this.checkpoint.lives, START_LIVES),
    });
    console.log(`[signal] ended ${mode}`);
  },

  update(time) {
    const elapsed = time - this.phaseAt;
    if (this.phase === 'story' && elapsed >= this.scene.ms) {
      this.advanceScene(time);
    } else if (this.phase === 'cue' && elapsed >= this.cueDuration) {
      this.phase = 'playing';
      this.phaseAt = time;
      this.syncMusic();
      this.updateHud(this.game.title, this.instruction, 'avatar-small');
      console.log(`[signal] round ${this.game.id} ${this.duration} ${JSON.stringify(this.roundState)}`);
    } else if (this.phase === 'playing') {
      const left = this.duration - elapsed;
      const progress = elapsed / this.duration;
      const step = left > 0 ? this.game.step?.(progress, this.roundState) : null;
      const hint = this.game.hint?.(progress, this.roundState);
      if (hint && hint !== this.data.prompt) this.setData({ prompt: hint });
      if (step) {
        this.finishRound(step === 'win', time);
      } else if (left <= 0) {
        this.finishRound(this.game.timeout(this.roundState), time);
      } else if (this.game.failed?.(progress, this.roundState)) {
        this.finishRound(false, time);
      } else if (left <= 900) {
        const beat = left <= 450 ? 2 : 1;
        if (beat !== this.countdownBeat) {
          this.countdownBeat = beat;
          this.playTone('beat');
        }
      }
    } else if (this.phase === 'result' && elapsed >= this.resultDuration) {
      if (!this.lives || this.isBoss || this.roundIndex + 1 === this.order.length) this.endBlock(time);
      else {
        this.roundIndex++;
        const nextIsBoss = this.order[this.roundIndex] === this.chapter.boss;
        const scene = this.mode === 'sprint' ? null
          : nextIsBoss && this.run.chapter === chapters.length - 1 ? launch
            : this.run.loop === 1 && this.run.chapter === 0 && this.run.offset === 0 && this.roundIndex === 2 ? detour
              : null;
        if (scene) this.showScene([scene], time, (endTime) => this.prepareRound(endTime));
        else this.prepareRound(time);
      }
    } else if (this.phase === 'celebrate' && elapsed >= celebrationTime) {
      if (this.mode === 'sprint') this.enterSprintBlock(this.sprintBlockIndex + 1, time);
      else this.showBoundary(this.checkpoint.loop !== this.run.loop ? 'campaignClear' : 'chapterClear', time);
    }
  },

  queueFrame() {
    const choosing = (this.phase === 'ready' || this.phase === 'sprintResult') && this.data.showBinding;
    const animating = ['story', 'cue', 'playing', 'result', 'celebrate'].includes(this.phase);
    if (!this.visible || this.frame !== null || (!choosing && !animating)) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      const time = now();
      this.update(time);
      this.paint(time);
      this.queueFrame();
    });
  },

  stopFrame() {
    if (this.frame == null) return;
    cancelAnimationFrame(this.frame);
    this.frame = null;
  },

  paint(time) {
    this.syncIdentityHeader();
    const ctx = this.context;
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    if (this.data.action) {
      const selection = this.data.showBinding ? switchScan(time - this.phaseAt) : null;
      drawAction(ctx, selection);
      if (selection && selection.index !== this.data.homeIndex) this.setData({ homeIndex: selection.index });
    } else if (this.phase === 'cue' || this.phase === 'playing') {
      const progress = this.phase === 'cue' ? 0 : Math.max(0, Math.min(1, (time - this.phaseAt) / this.duration));
      this.game.draw(ctx, progress, this.roundState);
      drawTimer(ctx, progress);
    } else if (this.phase === 'result') {
      if (this.game.outcome) {
        const progress = Math.max(0, Math.min(1, (time - this.phaseAt) / this.resultDuration));
        this.game.outcome(ctx, progress, this.roundState, this.hit);
      } else {
        this.game.draw(ctx, this.finalProgress, this.roundState);
        statusMark(ctx, this.hit);
      }
    } else if (this.phase === 'story') {
      storyPanel(ctx, this.scene, Math.max(0, Math.min(1, (time - this.phaseAt) / this.scene.ms)));
      drawAnimationFrame(ctx);
    } else if (this.phase === 'celebrate') {
      drawCelebration(ctx, this.chapter, Math.max(0, Math.min(1, (time - this.phaseAt) / celebrationTime)));
      drawAnimationFrame(ctx);
    } else {
      const outcome = ['chapterClear', 'campaignClear'].includes(this.phase) ? 'win'
        : ['bossFailed', 'defeat'].includes(this.phase) ? 'lose' : null;
      symbol(ctx, outcome);
    }
    ctx.flush();
  },
};
</script>

<page>
  <view class="stage" style="{{ topInset }}">
    <view ink:if="{{playerNickname}}" class="hud identity-header" style="{{ hudSize }}">
      <text class="hud-status">{{ playerNickname }}</text>
      <view class="hud-lives">
        <image ink:for="{{ hearts }}" ink:key="index" class="heart" src="{{ item }}" mode="aspectFit"></image>
      </view>
    </view>
    <view class="hud" style="{{ hudSize }}">
      <text class="hud-status">{{ left }}</text>
      <view ink:if="{{!playerNickname}}" class="hud-lives">
        <image ink:for="{{ hearts }}" ink:key="index" class="heart" src="{{ item }}" mode="aspectFit"></image>
      </view>
      <text class="hud-score">{{ right }}</text>
    </view>
    <text class="title">{{ title }}</text>
    <text class="prompt">{{ prompt }}</text>
    <view class="playfield" style="{{ boardSize }}">
      <canvas id="repair-board" width="344" height="91" class="board" style="{{ boardSize }}"></canvas>
      <text ink:if="{{action}}" class="action-label {{showBinding ? 'offline-label' : ''}} {{homeIndex == 1 && showBinding ? 'action-dim' : ''}}" style="{{actionLabelStyle}}" bindtap="pressAction">{{ action }}</text>
      <text ink:if="{{showBinding}}" class="action-label binding-label {{homeIndex == 0 ? 'action-dim' : ''}}" bindtap="openAccount">扫码绑定微信</text>
      <image class="avatar {{pose}}" src="/assets/maya-monochrome.svg" mode="aspectFit"></image>
    </view>
  </view>
</page>

<style>
.stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #ffffff;
  background-color: #000000;
}

.hud {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  height: 17px;
  flex-shrink: 0;
  line-height: 17px;
  font-size: 13px;
  color: #cccccc;
}

.hud text { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

.hud .hud-status { flex: 1; min-width: 0; }
.hud .hud-lives { display: flex; flex-direction: row; align-items: center; flex-shrink: 0; padding: 0 6px; gap: 2px; }
.heart { width: 13px; height: 13px; flex-shrink: 0; --image-svg-tint: #ffffff; }
.hud .hud-score { max-width: 48%; flex-shrink: 0; text-align: right; }

.title {
  font-size: 22px;
  line-height: 24px;
  font-weight: bold;
}

.playfield {
  position: relative;
}

.action-label {
  position: absolute;
  left: 33%;
  width: 50%;
  top: 36%;
  font-size: 17px;
  line-height: 20px;
  text-align: center;
  font-weight: bold;
  white-space: nowrap;
}

.offline-label {
  left: 27%;
  width: 32%;
  font-size: 15px;
}

.binding-label {
  left: 61%;
  width: 37%;
  font-size: 15px;
}

.action-dim {
  color: #cccccc;
}

.avatar {
  --image-svg-tint: none;
  position: absolute;
  left: 10px;
  bottom: 8px;
  width: 57px;
  height: 57px;
  max-width: 24%;
  max-height: calc(100% - 5px);
}

.avatar-portrait {
  width: 78px;
  height: 78px;
  bottom: 3px;
}

.avatar-small {
  width: 34px;
  height: 34px;
  left: -10px;
  bottom: 12px;
}

.avatar-run {
  width: 38px;
  height: 38px;
  left: -12px;
  bottom: 11px;
  animation: sprint 340ms ease-out both;
}

.avatar-win,
.avatar-lose {
  left: -20px;
  width: 50px;
  height: 50px;
}

.avatar-win {
  animation: cheer 440ms ease-out both;
}

.avatar-lose {
  transform: rotate(-15deg);
  opacity: 0.75;
}

.avatar-celebrate {
  left: 18px;
  bottom: 8px;
  width: 62px;
  height: 62px;
}

.avatar-hop {
  animation: clear-hop 1550ms ease-out both;
}

.avatar-spin {
  animation: clear-spin 1550ms ease-in-out both;
}

.avatar-dash {
  animation: clear-dash 1550ms ease-out both;
}

@keyframes clear-hop {
  0% { transform: translateX(0); }
  30% { transform: translate(27px, -14px) rotate(-8deg); }
  51% { transform: translate(42px, 0); }
  73% { transform: translate(52px, -10px) rotate(7deg); }
  100% { transform: translateX(56px); }
}

@keyframes clear-spin {
  0% { transform: translateX(0) rotate(0deg); }
  48% { transform: translate(31px, -10px) rotate(345deg); }
  71% { transform: translate(43px, -2px) rotate(372deg); }
  100% { transform: translateX(46px) rotate(360deg); }
}

@keyframes clear-dash {
  0% { transform: translateX(-8px) rotate(-10deg); }
  24% { transform: translate(18px, -5px) rotate(8deg); }
  52% { transform: translate(43px, 1px) rotate(-4deg); }
  83% { transform: translate(74px, -6px) rotate(4deg); }
  100% { transform: translateX(78px); }
}

@keyframes sprint {
  0% { transform: translate(-13px, 3px); }
  70% { transform: translate(8px, -7px); }
  100% { transform: translate(4px, 0); }
}

@keyframes cheer {
  0% { transform: translateY(3px) rotate(-8deg); }
  42% { transform: translateY(-10px) rotate(5deg); }
  100% { transform: translateY(1px) rotate(0deg); }
}

.prompt {
  font-size: 16px;
  line-height: 20px;
  text-align: center;
}
</style>
