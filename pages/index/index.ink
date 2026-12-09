<script setup>
import { chapters } from './catalog.js';
import { getBlock, getChapter, reachedFurther, advanceCampaignRound, restoreCampaign, roundProfile, START_LIVES } from './campaign-state.js';
import { drawProp } from './catalog-art.js';
import { roundRandom } from './round-order.js';
import { freshScore, restoreScore, scoreWin, scoreLoss } from './score-run.js';
import { sprint } from './sprint.js';
import { getSprintBlock, sprintBlockProfile, sprintBlockVariant, sprintBlockProgress } from './sprint-course.js';
import { createSprintCueState, sprintCueDuration } from './sprint-cue.js';
import { createCampaignSession, campaignBound } from '../../network/campaign-session.js';
import { paceDelta, pickSprintFocus, readSprintRecord, recordSprint } from './sprint-record.js';
import { switchScan } from './switch-scan.js';
import { gameClient, sessionStamp } from '../../network/client.js';
import { getAgentDeviceId } from '../../network/device-identity.js';
import { createScoreSession } from '../../network/score-session.js';
import { createMusicPlayer, musicTrackForState } from './music.js';
import { createAnnouncer } from './announcer.js';
import { startupWeeklyFeedback, resultWeeklyFeedback } from './weekly-feedback.js';
import { createWeeklyRankHeader } from './weekly-rank-header.js';
import { drawHud } from './hud.js';
import { drawNetworkModal } from './network-modal.js';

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
const startupTimeout = 6500;
const helpExitTailDuration = 420;
const helpHoldDuration = 650;
const helpTouchWakeWindow = 1750;
const foreground = '#ffffff';
const mid = '#b8b8b8';
const dim = '#666666';
const panelFill = '#181818';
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

function campaignRecordLabel(record) {
  const { loop, chapter, offset } = record;
  const reached = offset === getChapter(chapters, record).games.length ? 'Boss' : `第${offset + 1}小关`;
  return `最远 ${loop}周目${chapter + 1}章 · ${reached}`;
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

function displayLayout(withIdentity = false, action = '', secondaryLabel = '') {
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
    headerWidth: hudWidth,
    headerHeight: reserved,
    headerSize: `width:${hudWidth}px;height:${reserved}px;`,
    stageCanvasWidth: hudWidth + 16,
    stageCanvasHeight: reserved + height + 12,
    stageCanvasSize: `width:${hudWidth + 16}px;height:${reserved + height + 12}px;`,
    boardLeft: 8 + (hudWidth - width) / 2,
    boardTop: reserved + 6,
    boardScale: width / canvasWidth,
    boardOverlayStyle: `position:absolute;left:${8 + (hudWidth - width) / 2}px;top:${reserved + 6}px;width:${width}px;height:${height}px;`,
    topInset: `padding-top:${Math.max(0, top - 6)}px;`,
    screenFrameSize: `width:${hudWidth + 16}px;height:${reserved + height + 12}px;top:${Math.max(0, top - 6)}px;`,
    actionLabelStyle: (withIdentity || secondaryLabel) && action
      ? `font-size:${Math.min(secondaryLabel ? 15 : 17, Math.max(1, Math.floor(width * (secondaryLabel ? 0.32 : 0.5) / Array.from(action).length)))}px;` : '',
    secondaryLabelStyle: secondaryLabel
      ? `font-size:${Math.min(15, Math.max(1, Math.floor(width * 0.37 / Array.from(secondaryLabel).length)))}px;` : '',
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
    prompt: '',
    left: '',
    right: '',
    playerNickname: '',
    playerWeeklyRank: '',
    helpSingleHint: '',
    actionLabelStyle: '',
    secondaryLabelStyle: '',
    showScreenFrame: true,
    screenFrameSize: 'width:318px;height:153px;top:1px;',
    hearts: ['/assets/heart-full.svg', '/assets/heart-full.svg', '/assets/heart-full.svg'],
    pose: 'avatar-portrait',
    networkTitle: '',
    networkStatus: '',
    action: '',
    showBinding: false,
    showChoices: false,
    secondaryLabel: '',
    secondaryAction: '',
    homeIndex: 0,
    boardSize: 'width:302px;height:80px;',
    hudSize: 'width:302px;',
    headerWidth: 302,
    headerHeight: 61,
    headerSize: 'width:302px;height:61px;',
    stageCanvasWidth: 318,
    stageCanvasHeight: 153,
    stageCanvasSize: 'width:318px;height:153px;',
    boardLeft: 8,
    boardTop: 67,
    boardScale: 302 / 344,
    boardOverlayStyle: 'position:absolute;left:8px;top:67px;width:302px;height:80px;',
    topInset: 'padding-top:7px;',
    accountAvailable: false,
  },

  onLoad(query) {
    this.inputCode = query?.input === 'GlobalHook' || query?.input === 'Enter' ? query.input : null;
    gameClient.lockLinkedSession();
    this.checkpoint = readCheckpoint();
    this.saveCheckpoint(this.checkpoint, this.checkpoint.scoring);
    this.sprintRecord = loadSprintRecord();
    this.phase = 'ready';
    this.unloaded = false;
    this.exitIntent = null;
    this.exitPending = null;
    this.exitRequested = false;
    this.exitRetryTimer = null;
    this.exitExpiryTimer = null;
    this.helpHold = null;
    this.helpContactAt = null;
    this.helpExitKey = null;
    this.ignoreHelpTailUntil = 0;
    this.presentationTarget = null;
    this.frame = null;
    this.hudLayoutFrame = null;
    this.hudLayoutPending = false;
    this.sounds = {};
    this.music = createMusicPlayer();
    this.announcer = createAnnouncer({ onSpeakingChange: speaking => this.music.setSpeaking?.(speaking) });
    this.scores = createScoreSession(gameClient);
    this.campaigns = createCampaignSession(gameClient, {
      storage: typeof localStorage === 'undefined' ? undefined : localStorage,
      onStatus: status => {
        this.campaignSaveLabel = ({ loading: '读取云进度…', saving: '正在保存进度',
          saved: '进度已保存', pending: '进度待同步', conflict: '进度已更新，请回首页续玩' })[status] || '';
        if (this.visible && this.mode === 'campaign' && ['cue', 'playing', 'result'].includes(this.phase)) {
          this.setData({ right: this.campaignSaveLabel });
          if (this.context) this.paint(now());
        }
      },
    });
    this.headerRankDirty = false;
    this.weeklyRankHeader = createWeeklyRankHeader(gameClient, { onChange: label => {
      this.setData({ playerWeeklyRank: label }, () => {
        if (this.visible && !this.unloaded && this.context) this.paint(now());
      });
    } });
    this.ownerStamp = sessionStamp(gameClient.session());
    this.deviceRecovery = null;
    this.startupRequest = null;
    this.startupManaged = false;
    this.offline = false;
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
      this.campaigns.close();
      this.campaignOwner = null;
      this.campaignRecord = null;
      this.cancelWeeklyWelcome();
      this.announcer.cancel();
      this.weeklyIntroDone = false;
      this.weeklyIntroLabel = '';
      this.weeklyOutcome = null;
      this.ownerStamp = owner;
      this.scores.reset();
      this.sprintRecord = loadSprintRecord();
      this.hiddenAt = undefined;
      if (this.context && (!this.startupManaged || this.phase !== 'ready')) this.showHome(now());
    }
    if (this.context && this.startupManaged && this.phase === 'ready') {
      this.hiddenAt = undefined;
      this.music.resume();
      if (this.entering) {
        this.paint(now());
        this.queueFrame();
      } else this.loadStartup();
      return;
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
    this.startupManaged = true;
    console.log('[signal] ready release-1.0.30');
    return this.loadStartup();
  },

  onHide() {
    this.campaigns.sync().catch(() => {});
    this.visible = false;
    this.cancelHelpInput();
    this.helpContactAt = null;
    this.helpExitKey = null;
    this.ignoreHelpTailUntil = 0;
    this.cancelStartup();
    this.cancelWeeklyWelcome();
    this.announcer.cancel();
    this.cancelDeviceRecovery();
    this.weeklyRankHeader.suspend();
    this.hiddenAt = now();
    this.keyHeld = false;
    this.stopFrame();
    this.music.pause();
    for (const sound of Object.values(this.sounds)) sound.stop();
  },

  onUnload() {
    this.unloaded = true;
    this.cancelHelpInput();
    this.cancelStartup();
    this.cancelExitIntent();
    this.weeklyRankHeader.destroy();
    this.campaigns.close();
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
    this.frameCanvas = null;
    this.frameContext = null;
  },

  onKeyDown(event) {
    const code = event.code;
    if (this.data.networkTitle) {
      if (['Enter', 'GlobalHook', 'ArrowUp', 'Backspace'].includes(code)) event.preventDefault();
      return;
    }
    if (code === 'Backspace' && this.visible && this.phase === 'help') {
      event.preventDefault();
      this.cancelHelpInput();
      return;
    }
    if (code === 'ArrowUp' && this.visible && this.data.accountAvailable) {
      event.preventDefault();
      if (!event.repeat) this.openAccount();
      return;
    }
    if (code !== 'Enter' && code !== 'GlobalHook') return;
    if (this.visible && this.context && this.phase === 'help') {
      if (code === 'Enter') event.preventDefault();
      if (!event.repeat && (!this.helpHold || (code === 'Enter' && this.helpHold.code === 'GlobalHook'))) {
        this.startHelpPress(now(), code);
      }
      return;
    }
    event.preventDefault();
    if (!this.visible || !this.context || event.repeat || this.keyHeld) return;
    if (this.phase === 'ready' && (this.helpExitKey || now() < this.ignoreHelpTailUntil)) return;
    if (this.inputCode && code !== this.inputCode) return;
    this.inputCode = code;
    this.keyHeld = true;
    this.playPress(now());
  },

  onKeyUp(event) {
    const code = event.code;
    if (code === 'Enter' || code === 'GlobalHook') {
      if (this.visible && this.phase === 'help') {
        if (code === 'Enter') event.preventDefault();
        if (this.helpHold?.code === code) this.releaseHelpPress(now());
        return;
      }
      event.preventDefault();
      if (code === this.inputCode) this.keyHeld = false;
      if (this.helpExitKey === code) {
        this.helpExitKey = null;
        this.ignoreHelpTailUntil = now() + helpExitTailDuration;
      }
      return;
    }
    if (this.data.networkTitle && ['ArrowUp', 'Backspace'].includes(code)) {
      event.preventDefault();
      return;
    }
    if (code === 'Backspace' && this.visible) {
      event.preventDefault();
      if (this.phase === 'ready') {
        if (!this.helpExitKey && now() >= this.ignoreHelpTailUntil) this.exitGame();
      } else if (this.phase === 'help') {
        this.cancelHelpInput();
        this.keyHeld = false;
      }
      else this.showHelp(now());
      return;
    }
    if (code === 'ArrowUp' && this.data.accountAvailable) event.preventDefault();
  },

  onVoiceWakeup(event) {
    if (!this.visible || this.unloaded || this.phase !== 'help') return;
    const time = now();
    // Some hosts give both voice and touch wakeup the generic name
    // "assistant". A recent temple contact identifies the touch gesture.
    const touch = event.keyword === 'clickAiAssist' ||
      (event.keyword === 'assistant' && this.helpContactAt !== null && time - this.helpContactAt <= helpTouchWakeWindow);
    if (!touch) return;
    event.preventDefault();
    this.helpExitKey = this.helpHold?.code ?? null;
    this.returnFromHelpHold(time, 'touch-wakeup');
  },

  exitGame() {
    if (!this.visible || this.unloaded || this.data.networkTitle || this.phase !== 'ready' || this.exitIntent || this.exitPending) return;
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
    if (this.data.networkTitle || this.phase === 'ready' || this.phase === 'help') return;
    this.cancelExitIntent();
    const roundHelp = ['cue', 'playing', 'result'].includes(this.phase) && this.game && this.roundState;
    const prompt = roundHelp
      ? this.phase === 'result' ? (!this.hit && this.failureHint) || this.instruction || this.game.prompt
        : this.data.prompt || this.instruction || this.game.prompt
      : '单击继续 · 长按回开始页';
    let diagram = null;
    if (roundHelp) {
      const progress = this.phase === 'cue' ? 0 : this.phase === 'result' ? this.finalProgress || 0
        : Math.max(0, Math.min(1, (time - this.phaseAt) / this.duration));
      // Some compound games prepare their visual state while drawing. Give
      // help its own copy so its illustration cannot alter the paused round.
      try { diagram = { game: this.game, state: JSON.parse(JSON.stringify(this.roundState)), progress }; } catch {}
    }
    const data = Object.fromEntries(['title', 'prompt', 'left', 'right', 'hearts', 'pose', 'action',
      'showBinding', 'showChoices', 'secondaryLabel', 'secondaryAction', 'homeIndex', 'accountAvailable', 'helpSingleHint'].map(key => [key, this.data[key]]));
    this.helpReturn = { phase: this.phase, phaseAt: this.phaseAt, openedAt: time, data, diagram };
    this.cancelWeeklyWelcome();
    this.cancelDeviceRecovery();
    this.announcer.cancel();
    this.stopFrame();
    this.phase = 'help';
    this.phaseAt = time;
    this.keyHeld = false;
    this.helpContactAt = null;
    this.setData({ title: roundHelp ? this.game.title : '操作说明', prompt,
      left: this.mode === 'campaign' && this.campaignRecord ? campaignRecordLabel(this.campaignRecord) : '玩法说明',
      right: '长按回开始页', hearts: [], pose: 'avatar-portrait',
      helpSingleHint: '单击继续本局', action: '', showBinding: false, showChoices: false,
      secondaryLabel: '', secondaryAction: '', homeIndex: 0, accountAvailable: false });
    this.syncIdentityHeader(true);
    this.syncMusic();
    // Keep presenting the frozen diagram: native composition can clear a
    // submitted frame even after the setData completion callback.
    this.queueFrame();
  },

  cancelHelpInput() {
    if (this.helpHold) clearTimeout(this.helpHold.timer);
    this.helpHold = null;
  },

  startHelpPress(time, code) {
    this.music.unlock();
    if (code === 'GlobalHook') this.helpContactAt = time;
    this.cancelHelpInput();
    const saved = this.helpReturn;
    const hold = { code, startedAt: time, timer: null };
    hold.timer = setTimeout(() => {
      if (this.helpHold !== hold || !this.visible || this.unloaded || this.phase !== 'help' || this.helpReturn !== saved) return;
      this.helpExitKey = code;
      this.returnFromHelpHold(now());
    }, helpHoldDuration);
    this.helpHold = hold;
  },

  releaseHelpPress(time) {
    const hold = this.helpHold;
    if (!hold) return;
    this.cancelHelpInput();
    if (time - hold.startedAt >= helpHoldDuration) {
      this.returnFromHelpHold(time);
      return;
    }
    // GlobalHook can be an instantaneous contact notification even before a
    // physical long press. Only Enter confirms a completed short tap.
    if (hold.code !== 'Enter') return;
    console.log('[signal] help continue');
    this.resumeFromHelp(time);
  },

  returnFromHelpHold(time, source = 'hold') {
    this.ignoreHelpTailUntil = time + helpExitTailDuration;
    console.log(`[signal] help home ${source}`);
    this.returnToStart();
  },

  resumeFromHelp(time) {
    this.cancelHelpInput();
    this.cancelExitIntent();
    this.stopFrame();
    const saved = this.helpReturn;
    if (!saved) { this.showHome(time); return; }
    this.helpReturn = null;
    this.phase = saved.phase;
    this.phaseAt = saved.phaseAt + Math.max(0, time - saved.openedAt);
    this.setData(saved.data);
    this.syncIdentityHeader(true);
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
    this.cancelHelpInput();
    this.cancelExitIntent();
    this.stopFrame();
    if (this.mode === 'sprint' && this.scoring?.attempted > 0 && this.scores.active()) {
      this.scores.finish({ ...this.scoring }).catch(() => {});
    }
    this.scores.reset();
    this.campaigns.sync().catch(() => {});
    if (this.mode !== 'campaign') this.campaigns.close();
    this.campaignOwner = null;
    this.resultSerial = (this.resultSerial || 0) + 1;
    this.cancelDeviceRecovery();
    this.announcer.cancel();
    if (this.startupManaged && !this.offline) return this.loadStartup();
    this.showHome(now());
    this.restoreDeviceSession();
    if (this.deviceRecovery) this.showHome(now());
  },

  playPress(time, chooseHighlight = true) {
    if (this.data.networkTitle) return;
    this.music.unlock();
    if (this.phase === 'help') this.resumeFromHelp(time);
    else if (this.phase === 'ready' || this.phase === 'sprintResult') {
      if (chooseHighlight && this.data.showChoices && this.data.homeIndex === 1) this.pressSecondary();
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

  cancelStartup() {
    if (!this.startupRequest) return;
    const request = this.startupRequest;
    this.startupRequest = null;
    request.abort();
    gameClient.lockLinkedSession();
  },

  showNetwork(status) {
    this.networkAt = now();
    this.setData({ networkTitle: '码鸭正在接线', networkStatus: status, accountAvailable: false,
      playerNickname: '' });
    if (this.context) this.paint(this.networkAt);
    this.queueFrame();
  },

  async syncStartup(signal) {
    const owner = await this.confirmStoredBinding(signal);
    if (signal.aborted || !campaignBound(owner)) return null;
    this.setData({ networkStatus: '同步战役和周榜…' });
    const [campaign, board] = await Promise.all([
      this.campaigns.preload(signal),
      gameClient.leaderboard('week', signal),
    ]);
    if (signal.aborted || sessionStamp(gameClient.session()) !== sessionStamp(owner)) throw new Error('账号已变化');
    return { campaign, board, owner: sessionStamp(owner) };
  },

  async loadStartup() {
    if (!this.visible || this.unloaded || this.startupRequest || this.entering) return;
    this.cancelExitIntent();
    this.cancelWeeklyWelcome();
    this.cancelDeviceRecovery();
    this.announcer.cancel();
    this.phase = 'ready';
    const saved = gameClient.storedSession();
    if (!saved || !gameClient.configured()) {
      this.offline = Boolean(saved && !gameClient.session());
      this.showHome(now());
      return;
    }

    const controller = new AbortController();
    this.startupRequest = controller;
    this.showNetwork('核对微信绑定…');
    const timeout = setTimeout(() => controller.abort(), startupTimeout);
    const canceled = new Promise((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(new Error('网络连接超时')), { once: true });
    });
    let welcome = null;
    try {
      const loaded = await Promise.race([this.syncStartup(controller.signal), canceled]);
      if (this.startupRequest !== controller) return;
      if (loaded) {
        const feedback = this.weeklyRankHeader.prime(loaded.board);
        if (!feedback) throw new Error('本周名次读取失败');
        if (!this.weeklyIntroDone || this.weeklyIntroOwner !== loaded.owner) welcome = feedback.text;
        this.weeklyIntroOwner = loaded.owner;
        this.weeklyIntroDone = true;
        this.weeklyIntroLabel = feedback.label;
        this.setData({ playerWeeklyRank: feedback.label });
      }
      this.campaignRecord = loaded?.campaign.state ?? null;
      this.offline = false;
    } catch {
      if (this.startupRequest !== controller) return;
      this.offline = Boolean(gameClient.storedSession());
      if (this.offline) gameClient.lockLinkedSession();
      this.setData({ playerWeeklyRank: '' });
      this.campaignRecord = null;
    } finally {
      clearTimeout(timeout);
      controller.abort();
      if (this.startupRequest === controller) this.startupRequest = null;
    }
    this.ownerStamp = sessionStamp(gameClient.session());
    this.sprintRecord = loadSprintRecord(this.offline ? null : gameClient.session()?.user.id);
    this.showHome(now());
    if (welcome) this.announcer.say(welcome);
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

  refreshHeaderRank() {
    if (!this.visible || this.startupRequest || this.offline) return;
    const force = this.headerRankDirty;
    this.headerRankDirty = false;
    this.weeklyRankHeader.refresh({ force });
  },

  syncIdentityHeader(force = false) {
    if (this.data.networkTitle) return;
    this.refreshHeaderRank();
    const current = this.offline ? null : gameClient.session();
    const nickname = current ? current.user.nickname || '微信玩家' : '';
    const showScreenFrame = !['cue', 'playing', 'result'].includes(this.phase);
    if (!force && nickname === this.data.playerNickname && this.identityAction === this.data.action
      && this.identitySecondary === this.data.secondaryLabel
      && this.identityHelpHint === this.data.helpSingleHint && showScreenFrame === this.data.showScreenFrame) return;
    this.identityAction = this.data.action;
    this.identitySecondary = this.data.secondaryLabel;
    this.identityHelpHint = this.data.helpSingleHint;
    const layout = displayLayout(Boolean(nickname || this.data.helpSingleHint), this.data.action,
      this.data.showChoices ? this.data.secondaryLabel : '');
    if (layout.stageCanvasWidth !== this.data.stageCanvasWidth || layout.stageCanvasHeight !== this.data.stageCanvasHeight) {
      this.hudLayoutPending = true;
    }
    const help = this.phase === 'help' ? this.helpReturn : null;
    this.setData({ playerNickname: nickname, showScreenFrame, ...layout }, () => {
      // Help is intentionally static. Its only frame must follow the actual
      // native view update, including updates whose Canvas size stays equal.
      // A stale commit must never repaint a help screen that has been closed.
      if (help && this.helpReturn === help && this.phase === 'help'
        && this.visible && !this.unloaded && this.context) this.paint(now());
    });
  },

  async confirmStoredBinding(signal) {
    const saved = gameClient.storedSession();
    if (!saved || signal.aborted) return null;
    const agentDeviceId = getAgentDeviceId();
    if (!saved.deviceBound || saved.agentDeviceId !== agentDeviceId) {
      gameClient.clearSession();
      return null;
    }
    gameClient.lockLinkedSession();
    return gameClient.confirmDeviceSession(agentDeviceId, signal);
  },

  async restoreDeviceSession() {
    if (this.offline || this.startupRequest || this.deviceRecovery || !gameClient.configured()
      || (gameClient.session() && this.phase !== 'ready')) return;
    const saved = gameClient.storedSession();
    // A public device ID never grants a session. Only an existing bearer can
    // restore this installation; missing/expired credentials need a fresh scan.
    if (!saved) return;
    const controller = new AbortController();
    this.deviceRecovery = controller;
    const { signal } = controller;
    try {
      await this.confirmStoredBinding(signal);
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
    this.cancelHelpInput();
    this.helpReturn = null;
    const checking = !this.offline && this.accountAccessBlocked();
    const bound = !this.offline && Boolean(gameClient.session()) && !checking;
    const campaign = bound && campaignBound(gameClient.session());
    const showBinding = !this.offline && !checking && !bound;
    this.phase = 'ready';
    this.phaseAt = time;
    this.syncMusic();
    this.setData({
      networkTitle: '', networkStatus: '',
      action: bound ? '冲分模式' : '单机开局',
      helpSingleHint: '',
      showBinding, showChoices: true,
      secondaryLabel: this.offline ? '重试连接' : campaign ? '战役模式' : checking ? '正在验证绑定' : '扫码绑定微信',
      secondaryAction: this.offline ? 'retry' : campaign ? 'campaign' : 'bind',
      homeIndex: 0, accountAvailable: !this.offline && !checking, pose: 'avatar-portrait',
      title: '码鸭制造',
      prompt: this.offline ? '连接失败 · 已进入离线模式' : '单击选择亮框',
      left: campaign && this.campaignRecord ? campaignRecordLabel(this.campaignRecord) : '小关 +1 · Boss +3',
      hearts: lifeHearts(sprint.lives, sprint.lives),
      right: bound && this.weeklyIntroOwner === sessionStamp(gameClient.session()) && this.weeklyIntroLabel
          ? this.weeklyIntroLabel : !checking && this.sprintRecord.points ? `纪录 ${this.sprintRecord.points}` : '过关继续',
    });
    this.syncIdentityHeader();
    this.paint(time);
    this.queueFrame();
    if (!this.offline) this.loadWeeklyWelcome();
  },

  pressAction() {
    if (!this.data.networkTitle && this.data.action && this.visible && this.context) this.playPress(now(), false);
  },

  pressSecondary() {
    if (!this.visible || !this.context || this.entering || this.data.networkTitle || !this.data.showChoices) return;
    if (this.data.secondaryAction === 'retry') this.loadStartup();
    else if (this.phase === 'ready' && this.data.secondaryAction === 'campaign') this.startCampaign(now());
    else if ((this.phase === 'ready' || this.phase === 'sprintResult') && this.data.secondaryAction === 'bind') this.openAccount();
  },

  async startCampaign(time) {
    if (this.entering || this.data.networkTitle || this.phase !== 'ready') return;
    if (this.offline || this.accountAccessBlocked() || !campaignBound(gameClient.session())) { this.showHome(time); return; }
    this.cancelExitIntent();
    this.cancelWeeklyWelcome();
    this.announcer.cancel();
    this.weeklyOutcome = null;
    this.weeklyOutcomeOwner = '';
    this.weeklyOutcomeAnnounced = false;
    this.resultSerial = (this.resultSerial || 0) + 1;
    this.scores.reset();
    const owner = sessionStamp(gameClient.session());
    this.entering = true;
    this.showNetwork('读取最新战役进度…');
    try {
      const progress = await this.campaigns.start();
      if (!this.visible || this.phase !== 'ready' || sessionStamp(gameClient.session()) !== owner) return;
      this.campaignOwner = owner;
      this.checkpoint = progress;
      this.campaignRecord = progress;
      this.setData({ networkTitle: '', networkStatus: '' });
      this.enterBlock(now());
    } catch (error) {
      if (this.visible && this.phase === 'ready' && sessionStamp(gameClient.session()) === owner) {
        this.showHome(now());
        this.setData({ prompt: '战役进度读取失败，请重试' });
      }
    } finally {
      this.entering = false;
      if (this.phase === 'ready' && this.data.networkTitle) this.setData({ networkTitle: '', networkStatus: '' });
      if (this.visible && this.phase === 'ready' && sessionStamp(gameClient.session()) !== owner) this.showHome(now());
    }
  },

  refreshResultActions(time = now(), resetSelection = false) {
    if (this.phase !== 'sprintResult') return;
    const checking = !this.offline && this.accountAccessBlocked();
    const showBinding = !this.offline && !checking && !gameClient.session();
    const showChoices = this.offline || showBinding;
    const reset = resetSelection || showChoices !== this.data.showChoices;
    if (reset) this.phaseAt = time;
    this.setData({ showBinding, showChoices,
      secondaryLabel: this.offline ? '重试连接' : showBinding ? '扫码绑定微信' : '',
      secondaryAction: this.offline ? 'retry' : showBinding ? 'bind' : '', accountAvailable: !this.offline && !checking,
      action: showChoices ? '再来一局' : '单击再来一局',
      ...(reset ? { homeIndex: 0 } : {}) });
    this.syncIdentityHeader();
    if (this.visible) {
      this.paint(time);
      this.queueFrame();
    }
  },

  openAccount() {
    if (!this.data.accountAvailable || this.entering || this.data.networkTitle || this.accountAccessBlocked()) return;
    this.cancelExitIntent();
    this.music.unlock();
    const entry = this.data.showBinding ? '?entry=bind' : '';
    wx.navigateTo({ url: `/pages/account/index${entry}` });
  },

  async startSprint(time) {
    if (this.entering || this.data.networkTitle) return;
    this.cancelExitIntent();
    this.cancelWeeklyWelcome();
    this.announcer.cancel();
    this.weeklyOutcome = null;
    this.weeklyOutcomeOwner = '';
    this.weeklyOutcomeAnnounced = false;
    this.entering = true;
    this.campaigns.close();
    this.campaignOwner = null;
    const current = this.offline || this.deviceRecovery ? null : gameClient.session();
    this.cancelDeviceRecovery();
    const owner = sessionStamp(current);
    this.scores.reset();
    this.resultSerial = (this.resultSerial || 0) + 1;
    try {
      if (current) {
        this.showNetwork('正在连接计分服务…');
        const started = await this.scores.begin(freshScore());
        this.cloudMessage = started ? '本局计入排行榜' : '本局仅保存本地';
      } else this.cloudMessage = this.offline ? '离线 · 本地分' : '未绑定 · 本地分';
    } catch { this.cloudMessage = '离线 · 本地分'; }
    finally {
      this.entering = false;
      if (this.data.networkTitle) this.setData({ networkTitle: '', networkStatus: '' });
    }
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
    this.sprintCue = createSprintCueState();
    time = now();
    this.mode = 'sprint';
    this.lives = sprint.lives;
    this.scoring = freshScore();
    this.sprintSplits = [];
    this.sprintDelta = null;
    this.setData({ action: '', showBinding: false, showChoices: false, secondaryLabel: '', secondaryAction: '', accountAvailable: false });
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
    this.setData({ action: '', showBinding: false, showChoices: false, secondaryLabel: '', secondaryAction: '', accountAvailable: false });
    if (previous === 'ready') console.log('[signal] mode campaign');
    const position = this.checkpoint;
    const restartChapter = ['ready', 'defeat', 'bossFailed'].includes(previous);
    if (restartChapter) this.checkpoint = { ...position, offset: 0, lives: START_LIVES, score: 0, scoring: freshScore() };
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
      badge: this.campaignRecord ? campaignRecordLabel(this.campaignRecord) : `操作 · ${chapter.focus}`,
      ms: 1200,
    };
    if (previous === 'ready' && this.run.loop === 1 && this.run.chapter === 0 && position.offset === 0) {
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
    if (short && !this.sprintCue) this.sprintCue = createSprintCueState();
    this.cueDuration = short ? sprintCueDuration(this.sprintCue, this.sprintBlockIndex, this.roundIndex, this.game, profile)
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
      left: `${this.run.loop}周目${this.run.chapter + 1}章 · ${progress}`,
      hearts: lifeHearts(this.lives, START_LIVES),
      right: this.campaignSaveLabel || meter,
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
    } else {
      this.lives--;
      this.scoring = scoreLoss(this.scoring);
    }
    if (this.mode === 'campaign') {
      const next = advanceCampaignRound(this.run, chapters, this.roundIndex, this.scoring.points,
        this.lives, this.isBoss, hit);
      this.saveCheckpoint(next, next.loop === this.run.loop ? this.scoring : freshScore());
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
    this.checkpoint = { ...value, score: scoring.points, scoring: { ...scoring }, scoreRule: 'cleared-boss-v1' };
    if (this.campaignOwner) {
      if (this.campaignRecord && !reachedFurther(this.checkpoint, this.campaignRecord)) return;
      this.campaignRecord = { ...this.checkpoint, version: 1 };
      const owner = this.campaignOwner;
      this.campaigns.save(this.campaignRecord).catch(error => {
        if (this.unloaded || !this.visible || this.campaignOwner !== owner) return;
        if ([401, 403].includes(error.status) || sessionStamp(gameClient.session()) !== owner) {
          this.campaigns.close();
          this.campaignOwner = null;
          this.announcer.cancel();
          this.showHome(now());
          this.setData({ prompt: '绑定状态已变化，请重新验证后续玩' });
        }
      });
      return;
    }
    try {
      localStorage.setItem(checkpointKey, JSON.stringify(this.checkpoint));
    } catch {
      // The current session can continue if this runtime has no storage.
    }
  },

  endBlock(time) {
    if (this.isBoss && this.hit) {
      if (this.mode === 'campaign') {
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
      this.showBoundary(this.isBoss ? 'bossFailed' : 'defeat', time);
      if (this.isBoss) console.log(`[signal] chapter ${this.chapter.id} failed`);
      return;
    }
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
        this.headerRankDirty = true;
        this.refreshHeaderRank();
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
      bossFailed: ['本章未通关', this.failureHint, '单击重打本章', 'avatar-lose'],
      defeat: ['挑战中断', this.failureHint, '单击重打本章', 'avatar-lose'],
      chapterClear: ['本章通关！', `下一章 · ${getChapter(chapters, this.checkpoint).title} · 提速`, '单击进下一章', 'avatar-win'],
      campaignClear: [`第 ${this.run.loop} 周目通关！`, 'AI：太好了，出事找你。', '单击进入加速周目', 'avatar-win'],
    };
    const [title, prompt, right, pose] = messages[mode];
    this.setData({
      title, prompt, pose, right,
      left: campaignRecordLabel(this.campaignRecord || this.checkpoint),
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
    const choosing = (this.phase === 'ready' || this.phase === 'sprintResult') && this.data.showChoices;
    const animating = ['story', 'cue', 'playing', 'result', 'celebrate'].includes(this.phase);
    const helping = this.phase === 'help';
    if (!this.visible || this.frame !== null || (!this.data.networkTitle && !choosing && !animating && !helping)) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      const time = now();
      // Help redraws its saved state without advancing gameplay or timers.
      if (this.phase !== 'help' && !this.data.networkTitle) this.update(time);
      this.paint(time);
      this.queueFrame();
    });
  },

  stopFrame() {
    if (this.hudLayoutFrame != null) {
      cancelAnimationFrame(this.hudLayoutFrame);
      this.hudLayoutFrame = null;
      this.hudLayoutPending = true;
    }
    if (this.frame == null) return;
    cancelAnimationFrame(this.frame);
    this.frame = null;
  },

  paint(time) {
    this.syncIdentityHeader();
    if (typeof Canvas === 'function' && (!this.frameCanvas
      || this.frameCanvas.width !== this.data.stageCanvasWidth || this.frameCanvas.height !== this.data.stageCanvasHeight)) {
      this.frameCanvas = new Canvas(this.data.stageCanvasWidth, this.data.stageCanvasHeight);
      this.frameContext = this.frameCanvas.getContext('2d');
    }
    const ctx = this.frameContext || this.context;
    // Compose the header and moving game in the same frame.
    ctx.setTransform?.(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, this.data.stageCanvasWidth, this.data.stageCanvasHeight);
    if (this.data.networkTitle) {
      drawNetworkModal(ctx, {
        width: this.data.stageCanvasWidth, height: this.data.stageCanvasHeight,
        title: this.data.networkTitle, status: this.data.networkStatus,
        elapsed: Math.max(0, time - (this.networkAt ?? time)),
      });
    } else this.paintGame(ctx, time);
    ctx.restore();
    if (this.frameContext) {
      // Present the complete composed image as one quad.
      this.context.setTransform?.(1, 0, 0, 1, 0, 0);
      this.context.drawImage(this.frameCanvas, 0, 0);
      this.context.flush();
    } else ctx.flush();
    if (this.visible && this.hudLayoutPending && this.hudLayoutFrame == null) {
      this.hudLayoutPending = false;
      this.hudLayoutFrame = requestAnimationFrame(() => {
        this.hudLayoutFrame = null;
        if (this.visible && this.context) this.paint(now());
      });
    }
  },

  paintGame(ctx, time) {
    ctx.save();
    ctx.translate(this.data.boardLeft, this.data.boardTop);
    ctx.scale(this.data.boardScale, this.data.boardScale);
    if (this.phase === 'help') {
      const diagram = this.helpReturn?.diagram;
      if (diagram) diagram.game.draw(ctx, diagram.progress, diagram.state);
      else symbol(ctx, null);
    } else if (this.data.action) {
      const selection = this.data.showChoices ? switchScan(time - this.phaseAt) : null;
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
    ctx.restore();
    ctx.save();
    ctx.translate(8, 6);
    drawHud(ctx, this.data, {
      width: this.data.headerWidth, height: this.data.headerHeight,
      identityRow: Boolean(this.data.playerNickname || this.data.helpSingleHint),
      help: this.phase === 'help', showWeeklyRank: Boolean(this.data.playerNickname) && this.phase !== 'help',
      flush: false,
    });
    ctx.restore();
    if (this.data.showScreenFrame) {
      ctx.strokeStyle = foreground;
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, this.data.stageCanvasWidth - 1, this.data.stageCanvasHeight - 1);
    }
  },
};
</script>

<page>
  <view class="stage" style="{{ topInset }}">
    <view class="game-stage" style="{{stageCanvasSize}}">
      <canvas id="repair-board" width="{{stageCanvasWidth}}" height="{{stageCanvasHeight}}" class="board" style="{{stageCanvasSize}}"></canvas>
      <image ink:if="{{networkTitle}}" class="network-avatar" src="/assets/maya-monochrome.png" mode="aspectFit"></image>
      <view ink:if="{{!networkTitle}}" class="playfield" style="{{boardOverlayStyle}}">
        <text ink:if="{{action}}" class="action-label {{showChoices ? 'offline-label' : ''}} {{homeIndex == 1 && showChoices ? 'action-dim' : ''}}" style="{{actionLabelStyle}}" bindtap="pressAction">{{ action }}</text>
        <text ink:if="{{showChoices}}" class="action-label binding-label {{homeIndex == 0 ? 'action-dim' : ''}}" style="{{secondaryLabelStyle}}" bindtap="pressSecondary">{{ secondaryLabel }}</text>
        <image ink:if="{{!helpSingleHint}}" class="avatar {{pose}}" src="/assets/maya-monochrome.png" mode="aspectFit"></image>
      </view>
    </view>
  </view>
</page>

<style>
.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #ffffff;
  background-color: #000000;
}

.game-stage {
  position: relative;
  flex-shrink: 0;
}

.playfield {
  position: relative;
}

.network-avatar {
  position: absolute;
  left: 10%;
  top: 21%;
  width: 65px;
  height: 65px;
  max-width: 22%;
  max-height: 53%;
  animation: network-duck 1800ms ease-in-out infinite;
}

@keyframes network-duck {
  0%, 100% { transform: translate(0, 2px) rotate(-5deg); }
  28% { transform: translate(3px, 2px) rotate(5deg); }
  47% { transform: translate(9px, -7px) rotate(9deg); }
  65% { transform: translate(7px, 2px) rotate(2deg); }
  80% { transform: translate(4px, -2px) rotate(-4deg); }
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
