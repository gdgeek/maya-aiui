<script setup>
import { createExample } from './result-example.js';
import { lessonPosition, lessonLine, replayMark } from './endless-lesson.js';
import { createPractice } from './endless-practice.js';
import { createEndlessReplay } from './endless-replay.js';
import { ticketSnapshot, compareTicket, returnTarget, improved, returnHud } from './campaign-return.js';
import { drawCampaignStamps, stampDuration } from './campaign-stamps.js';
import { campaignDuration, nextRecovery, campaignProgressLimit } from './catalog.js';
import { campaignStages, campaignProfile, campaignStageCount, sectionLength, sectionSheet, sectionRecap } from './campaign-route.js';
import { campaignStories } from './campaign-scenes.js';
import { loadSection, saveSection, sectionStart } from './campaign-sections.js';
import { nextOpening } from './opening-story.js';
import { glassesBriefing, openingAction, litOpening, steadyRule, layoutRule, campaignWinLine } from './campaign-handoff.js';
import { repeatMarketCue } from './guide-market.js';
import { readingCaption } from './guide-observation.js';
import { createRoundState, drawRound, outcomeProgress, openingGuide, missedBeat, retrySupport, playTap, guideVisible, guideLabel, extendGuide, renewGuide, campaignBriefing, campaignResultTime, playableStep, restBoost, reviewSkipTime, campaignWinTime, roundInstruction, settledConfirmation, updateRound } from './round-runtime.js';
import { newCampaignProgress, START_LIVES } from './campaign-state.js';
import { drawProp } from './catalog-art.js';
import { layoutSample, rememberLayout, returningLayout } from './round-variety.js';
import { randomRoundSeed, roundRandom } from './round-order.js';
import { freshScore, scoreWin, scoreLoss } from './score-run.js';
import { sprint } from './sprint.js';
import { getSprintBlock, sprintBlockProfile, sprintBlockProgress, sprintBlockSpeed } from './sprint-course.js';
import { createSprintCueState, sprintCueDuration } from './sprint-cue.js';
import { createAvatarSprite } from '../../network/avatar-sprite.js';
import { GAME_BUILD } from '../../network/config.js';
import { gameplayTelemetry } from '../../network/gameplay-telemetry.js';
import { createMinigameSession } from '../../network/minigame-session.js';
import { createPlayerProgressSession } from '../../network/player-progress-session.js';
import { advanceChase, chaseTick, chaseLabel, endlessComparison, skillTip, skillResult } from './endless-target.js';
import { minigameById } from './minigames.js';
import { drawMinigameGallery, drawCollectionReward, rewardDuration } from './minigame-gallery.js';
import { campaignBound } from '../../network/campaign-session.js';
import { paceDelta, pickSprintFocus, readSprintRecord, recordSprint } from './sprint-record.js';
import { switchScan } from './switch-scan.js';
import { gameClient, sessionStamp } from '../../network/client.js';
import { getAgentDeviceId } from '../../network/device-identity.js';
import { createScoreSession } from '../../network/score-session.js';
import { memoryAudio } from './arcade-cues.js';
import { createRoundFeedback } from './round-feedback.js';
import { createMusicPlayer, musicTrackForState } from './music.js';
import { createAnnouncer } from './announcer.js';
import { startupWeeklyFeedback, resultWeeklyFeedback, resultChallengeLabel } from './weekly-feedback.js';
import { createWeeklyRankHeader } from './weekly-rank-header.js';
import { drawMailOrder } from './campaign-art-a.js';
import { drawHud, playLayout, drawPlayHint, drawImpactResult, drawRoundResult, drawCampaignResult, drawLifeHearts } from './hud.js';
import { drawNetworkModal } from './network-modal.js';

const canvasWidth = 344;
const canvasHeight = 91;
const headingHeight = 61;
const verticalMargins = 14;
const sideMargins = 62;
const failureTime = 1250;
const celebrationTime = 1550;
const startupTimeout = 6500;
const introSceneTime = 2600;
const introContactTail = 900;
const helpExitTailDuration = 420;
const helpHoldDuration = 650;
const helpTouchWakeWindow = 1750;
const foreground = '#ffffff';
const mid = '#b8b8b8';
const dim = '#666666';
const panelFill = '#181818';
const sprintBestKey = `leqi-${sprint.id}-endless-best-cleared-boss-v1`;
const sprintRecordRoute = { endless: true };
const toneAssets = {
  start: '/assets/start.wav',
  win: '/assets/repair.wav',
  lose: '/assets/fault.wav',
  beat: '/assets/beat.wav',
  tap: '/assets/cue-tap.wav', click: '/assets/cue-click.wav', pop: '/assets/cue-pop.wav',
  land: '/assets/cue-land.wav', dash: '/assets/cue-dash.wav', chime: '/assets/cue-chime.wav',
  low: '/assets/cue-low.wav', high: '/assets/cue-high.wav',
  step1: '/assets/cue-step1.wav', step2: '/assets/cue-step2.wav', step3: '/assets/cue-step3.wav',
  perfect: '/assets/cue-perfect.wav', streak: '/assets/cue-streak.wav',
  star0: '/assets/star-0.wav', star1: '/assets/star-1.wav',
  star2: '/assets/star-2.wav', star3: '/assets/star-3.wav',
};
const introScenes = [
  ['只改一行！', '中年码农码鸭拍了桌。', '咖啡杯比他先跳起来。', 'slam'],
  ['改了八十个文件', 'AI：小改动，已完成。', '码鸭：谁让你全改了？', 'burst'],
  ['生成中……', '进度条越慢，他越暴躁。', '咖啡凉了，眼皮还在跳。', 'tension'],
  ['我还没保存！', '屏幕打开了一道漩涡。', 'AI 把码鸭吸进了游戏。', 'vortex'],
  ['出口已上锁', '码鸭摔进像素世界。', '退出按钮灰了。', 'land'],
  ['打赢 AI 才能出去', '一台巨大的 AI 堵住出口。', '码鸭扶正帽子：开打！', 'boss'],
];
const openingScenes = [
  { id: 'ai', title: 'AI 替码鸭接单了', line: 'AI 自动接单 · 单击跳过', ms: 1350 },
  { id: 'push', title: '第一单，寄月亮', line: '寄个月亮，包邮。', ms: 1250 },
];
const campaignStorage = typeof localStorage === 'undefined' ? null : localStorage;

const exampleHint = '单击继续 · 双击看示范';

function now() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function telemetryDeciseconds(elapsed) {
  return Math.min(864000, Math.max(0, Math.round(elapsed / 100)));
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
  return campaignStages[record.offset]?.game.endless ? `第${record.offset + 1}关 · 无限挑战` : `已通过 ${record.offset}/${campaignStageCount} 关`;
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
    showScreenFrame: true, pausedEndless: false,
    screenFrameSize: 'width:318px;height:153px;top:1px;',
    hearts: ['/assets/heart-full.svg', '/assets/heart-full.svg', '/assets/heart-full.svg'],
    pose: 'avatar-portrait',
    networkTitle: '',
    networkStatus: '',
    introImage: '',
    introTitle: '',
    introLine: '',
    introDetail: '',
    introEffect: '',
    introContinue: false,
    storyCard: null,
    storyContinue: false,
    storyProgress: '',
    action: '',
    showBinding: false,
    showChoices: false,
    secondaryLabel: '',
    secondaryAction: '',
    secondaryDisabled: false,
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
    galleryVisible: false,
  },

  onLoad(query) {
    this.clearedLayouts = new Map();
    this.inputCode = query?.input === 'GlobalHook' || query?.input === 'Enter' ? query.input : null;
    gameClient.lockLinkedSession();
    this.checkpoint = newCampaignProgress();
    this.sprintRecord = loadSprintRecord();
    this.phase = 'ready';
    this.unloaded = false;
    this.exitIntent = null;
    this.exitPending = null;
    this.exitRequested = false;
    this.exitRetryTimer = null;
    this.exitExpiryTimer = null;
    this.endlessHold = null;
    this.endlessChoice = null;
    this.endlessReturn = null;
    this.endlessContactAt = null;
    this.endlessExitKey = null;
    this.endlessBackDown = false;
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
    this.telemetry = gameplayTelemetry;
    this.campaignOwner = null;
    this.campaignRecordScope = null;
    this.returnBook = null;
    this.returnGoal = null;
    this.minigameOwner = null;
    this.minigameRecordScope = null;
    this.minigameDataOwner = null;
    this.minigameAttempt = null;
    this.pendingCollectionReward = null;
    this.avatarSprite = createAvatarSprite(gameClient, { onChange: () => {
      if (this.visible && !this.unloaded && this.showsGameAvatar()) this.paint(now());
    } });
    this.menuHold = null;
    this.menuPending = null;
    this.menuContactAt = null;
    this.menuTailUntil = 0;
    this.seenStories = new Set();
    this.storyKeys = new Set();
    this.storyContact = null;
    this.minigames = createMinigameSession(gameClient, {
      storage: typeof localStorage === 'undefined' ? undefined : localStorage,
      onChange: () => {
        if (this.minigameAttempt) this.minigameAttempt.displayScore = null;
        if (!this.unloaded && this.visible && this.phase === 'ready' && !this.data.networkTitle) this.updateMinigameHomeHint();
        else if (!this.unloaded && this.visible && this.phase === 'gallery') {
          const entries = this.collectionEntries(), time = now();
          if (!entries.length) return this.showHome(time);
          if (entries.length !== this.galleryEntries.length ||
              entries.some((entry,i) => entry.id !== this.galleryEntries[i].id)) {
            // A synced unlock can insert a card before the one being read.
            const current = this.galleryEntries[this.galleryIndex]?.id;
            this.galleryFirst = Math.max(0, entries.findIndex(entry => entry.id === current));
            this.phaseAt = time;
            this.setData({ left: '已收集 ' + entries.length + ' 个小游戏' });
          }
          this.galleryEntries = entries;
          this.paint(time);
        }
      },
    });
    this.playerProgress = createPlayerProgressSession(gameClient, {
      storage: typeof localStorage === 'undefined' ? undefined : localStorage,
      onChange: () => {
        if (!this.unloaded && this.visible && this.phase === 'ready' && !this.data.networkTitle) {
          this.setData({ left: this.campaignHistoryLabel() });
          this.paint(now());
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
    this.startupIntro = { at: null, elapsed: 0, timer: null, finished: false };
    this.startupPresentation = null;
    this.introSkipKey = null;
    this.ignoreIntroEnterUntil = 0;
    this.offline = false;
    this.signingUpgradeNeeded = false;
    this.cloudMessage = '';
    this.weeklyIntroOwner = '';
    this.weeklyIntroDone = false;
    this.weeklyIntroLabel = '';
    this.weeklyRequest = null;
    this.challengeReceipt = null;
    this.weeklyOutcome = null;
    this.weeklyOutcomeOwner = '';
    this.weeklyOutcomeAnnounced = false;
  },

  onShow() {
    // Account and avatar refreshes may synchronously request a repaint.
    // Restore the clock before any of them can expose background time.
    if (this.hiddenAt !== undefined && ((this.phase === 'playing' && this.mode !== 'sprint') ||
        this.helpReturn?.example || this.practice || (this.phase === 'result' && this.mode === 'campaign'))) {
      this.phaseAt += now() - this.hiddenAt;
      this.hiddenAt = undefined;
    }
    this.visible = true;
    if (this.returnBook) this.checkReturnOwner(this.playerProgress.captureOwner());
    this.telemetry?.flush();
    this.avatarSprite.clear();
    const owner = sessionStamp(gameClient.session());
    if (owner !== this.ownerStamp) {
      const localAttempt = this.phase !== 'ready' && ['campaign', 'minigame'].includes(this.mode);
      this.cancelMenuInput();
      this.minigames.close();
      this.playerProgress.close();
      if (!localAttempt) {
        this.minigameOwner = null;
        this.minigameRecordScope = null;
        this.minigameDataOwner = null;
        this.minigameAttempt = null;
      }
      this.cancelWeeklyWelcome();
      this.announcer.cancel();
      this.weeklyIntroDone = false;
      this.weeklyIntroLabel = '';
      this.weeklyOutcome = null;
      this.ownerStamp = owner;
      this.scores.reset();
      this.sprintRecord = loadSprintRecord();
      if (!localAttempt) {
        this.finishPlayTelemetry(1, now());
        this.hiddenAt = undefined;
        if (this.context && (!this.startupManaged || this.phase !== 'ready')) this.showHome(now());
      }
    }
    if (this.context && this.startupManaged && this.phase === 'ready') {
      this.hiddenAt = undefined;
      this.resumeStartupIntro();
      this.music.resume();
      if (this.entering) {
        this.paint(now());
        this.queueFrame();
      } else this.loadStartup();
      return;
    }
    if (this.showsGameAvatar()) this.avatarSprite.load().catch(() => {});
    this.refreshMinigames();
    if (this.mode === 'minigame' && this.phase === 'cue') {
      this.updateHud(this.data.title, this.data.prompt, this.data.pose);
    }
    if (this.minigameAttempt) {
      this.minigameAttempt.displayScore = null;
      if (this.phase === 'playing') this.updateEndlessTarget();
      if (this.phase === 'campaignClear') this.setData({ prompt: this.minigameSummary() });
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
    this.announceWeeklyResult();
    if (this.context) {
      if (this.phase === 'ready') {
        this.restoreDeviceSession();
        if (this.deviceRecovery) this.showHome(now());
      } else if (this.phase === 'sprintResult') {
        this.restoreDeviceSession();
        this.refreshResultActions(now(), true);
        this.preloadSprintReplay();
      }
      this.paint(now());
      this.queueFrame();
    }
    if (this.phase === 'ready') this.loadWeeklyWelcome();
  },

  onReady() {
    this.context = wx.createCanvasContext('repair-board');
    this.startupManaged = true;
    console.log(`[signal] ready release-${GAME_BUILD}`);
    this.resumeStartupIntro();
    return this.loadStartup();
  },

  onHide() {
    this.cancelChallengeExpiry();
    const hiddenAt = this.hiddenAt ?? now();
    this.syncPlayClock(hiddenAt,true);
    this.recordCampaignHistory();
    this.cancelMenuInput();
    this.menuContactAt = null;
    this.visible = false;
    this.cancelEndlessInput();
    this.endlessExitKey = null;
    this.endlessBackDown = false;
    this.cancelHelpInput();
    this.helpContactAt = null;
    this.helpExitKey = null;
    this.ignoreHelpTailUntil = 0;
    this.pauseStartupIntro();
    this.startupPresentation = null;
    if (this.data.introContinue) this.setData({ introContinue: false });
    this.introSkipKey = null;
    this.ignoreIntroEnterUntil = 0;
    this.cancelStartup();
    this.cancelWeeklyWelcome();
    this.announcer.cancel();
    this.cancelDeviceRecovery();
    this.weeklyRankHeader.suspend();
    this.resultContact = null;
    if (this.helpReturn) this.helpReturn.openingBack = false;
    this.hiddenAt = hiddenAt;
    this.keyHeld = false;
    this.storyKeys.clear();
    this.stopFrame();
    this.music.pause();
    this.stopTones();
    this.telemetry?.suspend();
  },

  onUnload() {
    this.cancelChallengeExpiry();
    this.openingCarry = this.roundProps = null;
    this.finishPlayTelemetry(1, now());
    this.telemetry?.suspend();
    this.unloaded = true;
    this.closeExample();
    this.exampleHistory = null;
    this.returnBook = this.returnGoal = null;
    this.practice = null;
    this.replay = null;
    this.recordCampaignHistory();
    this.recordMinigameScore();
    this.playerProgress.detach();
    this.minigames.detach();
    this.avatarSprite.destroy();
    this.cancelEndlessInput();
    this.cancelMenuInput();
    this.pauseStartupIntro();
    this.startupPresentation = null;
    this.cancelHelpInput();
    this.cancelStartup();
    this.cancelExitIntent();
    this.weeklyRankHeader.destroy();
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
    for (const sound of Object.values(this.sounds)) {
      try { sound.destroy(); } catch {}
    }
    this.context = null;
    this.frameCanvas = null;
    this.frameContext = null;
  },

  endlessScreen() {
    return this.game?.endless && ['campaign', 'minigame'].includes(this.mode)
      && ['cue', 'playing', 'endlessExit', 'campaignClear', 'collectionReward'].includes(this.phase);
  },

  cancelEndlessInput() {
    if (this.endlessHold) clearTimeout(this.endlessHold.timer);
    if (this.endlessChoice?.timer != null) clearTimeout(this.endlessChoice.timer);
    if (this.endlessChoice?.reviewTimer != null) clearTimeout(this.endlessChoice.reviewTimer);
    this.endlessChoice = null;
    this.endlessHold = null;
    this.endlessContactAt = null;
    this.practiceContact = null;
  },

  startEndlessPress(time, code) {
    if (code === 'GlobalHook') this.endlessContactAt = time;
    if (this.endlessHold) {
      if (code !== this.inputCode || this.endlessHold.code === code) return;
      clearTimeout(this.endlessHold.timer);
    }
    const hold = { code, startedAt: time };
    hold.timer = setTimeout(() => {
      if (this.endlessHold === hold) this.askEndlessExit(now());
    }, helpHoldDuration);
    this.endlessHold = hold;
  },

  askEndlessExit(time) {
    if (!this.visible || this.unloaded || !this.endlessScreen() || this.phase !== 'playing') return;
    // Keep the last presented pose even when the hold lands just before
    // a turn or collision. A host without animation frames advances here.
    const shown=this.frame!=null && Number.isFinite(this.playElapsed);
    if (!shown) this.update(time);
    if (this.phase !== 'playing') return;
    this.endlessExitKey = this.endlessHold?.code || null;
    this.menuTailUntil = time + helpExitTailDuration;
    this.cancelEndlessInput();
    this.endlessReturn = {
      elapsed: shown ? this.playElapsed : Math.max(0, time - this.phaseAt),
      hud: { title: this.data.title, prompt: this.data.prompt, left: this.data.left, right: this.data.right, pose: this.data.pose },
    };
    this.stopTones();
    this.phase = 'endlessExit';
    this.phaseAt = time;
    const crossing = this.canContinueCampaign();
    this.setData({ title: crossing ? '结束下落，去夜市？' : '是否退出？', prompt: '单击选择，等待切换', left: skillTip(this.game.id,this.roundState), right: '已暂停', pose: 'avatar-portrait',
      action: '继续游戏', secondaryLabel: crossing ? '结算去夜市' : '退出本关', secondaryAction: '', showChoices: true,
      secondaryDisabled: false, homeIndex: 0 });
    this.syncMusic();
    this.paint(time);
    this.queueFrame();
  },

  canReplay() {
    return this.phase === 'campaignClear' && !!this.roundState?.ended && this.replay?.end > this.replay?.start;
  },

  // The settled run stays untouched. Capture the intent on contact, since
  // playback or a trial can finish while the player is holding the temple.
  reviewIntent() {
    if (this.practice) return this.practice.done ? 'practice' : 'leave';
    return this.replayOffset != null && this.replayAdvice ? 'practice' : 'review';
  },

  reviewHold(time, intent = this.endlessChoice?.intent || this.reviewIntent()) {
    if (!this.visible || this.unloaded || !this.canReplay()) return;
    if (intent === 'review') return this.startReplay(time);
    const choice = this.endlessChoice;
    if (choice && choice.timer == null) this.endlessExitKey = choice.code;
    this.cancelEndlessInput();
    this.menuTailUntil = time + helpExitTailDuration;
    this.replayOffset = null;
    this.practice = intent === 'leave' ? null : createPractice(this.game, this.replay, this.replayAdvice, this.practice?.nextSpeed);
    this.practiceCode = null;
    this.practiceCue = '';
    this.practiceAt = time - this.phaseAt;
    this.paint(time);
    this.queueFrame();
  },

  advancePractice(time, input = false) {
    if (!this.practice || this.practice.done || !this.visible) return;
    const at = time - this.phaseAt;
    const gap = at - Math.max(this.practiceAt, this.menuTailUntil - this.phaseAt);
    this.practiceAt = at;
    if (!this.endlessExitKey && gap > 0) this.practice.advance(playableStep(gap, input));
  },

  startReplay(time) {
    if (!this.visible || this.unloaded || !this.canReplay()) return;
    if (this.replayOffset == null && this.telemetryAttempt) {
      this.telemetry.event([4, this.telemetryAttempt.number]);
      this.telemetry.checkpoint();
    }
    const choice = this.endlessChoice;
    if (choice && choice.timer == null) this.endlessExitKey = choice.code;
    this.cancelEndlessInput();
    this.menuTailUntil = time + helpExitTailDuration;
    // Relative time freezes with the result when the glasses go to sleep.
    this.replayAdvice = this.replay.suggestion();
    this.replaySeen = {};
    this.replayOffset = time - this.phaseAt;
    this.paint(time);
    this.queueFrame();
  },

  replayPosition(time) {
    if (!this.canReplay() || this.replayOffset == null) return null;
    return lessonPosition(this.replay.start,this.replay.end,this.replayAdvice,
      Math.max(0,time-this.phaseAt-this.replayOffset),this.replaySeen);
  },

  startEndlessChoice(time, code) {
    if (time < this.menuTailUntil || this.endlessExitKey) return;
    // Ignore a paired firmware event even if the first release just ended the trial.
    if (this.practice && this.practiceCode && this.practiceCode !== code && time - this.practiceTapAt <= 120) return;
    // A physical tap may also emit an Enter pair. Only a second contact
    // on the same channel cancels the first as a possible double tap.
    if (this.endlessChoice) {
      if (this.endlessChoice.code === code) this.cancelEndlessInput();
      return;
    }
    this.endlessChoice = { index: this.data.homeIndex, phase: this.phase, startedAt: time, code };
    if (this.canReplay()) {
      if (code === 'GlobalHook') this.endlessContactAt = time;
      const choice = this.endlessChoice;
      choice.intent = this.reviewIntent();
      choice.reviewTimer = setTimeout(() => {
        if (this.endlessChoice === choice) this.reviewHold(now());
      }, helpHoldDuration);
    }
  },

  releaseEndlessChoice(time, code) {
    const choice = this.endlessChoice;
    if (!choice || choice.code !== code || choice.timer != null) return;
    if (choice.reviewTimer != null) clearTimeout(choice.reviewTimer);
    if (time - choice.startedAt >= helpHoldDuration) {
      this.cancelEndlessInput();
      if (this.canReplay()) this.reviewHold(time, choice.intent);
      return;
    }
    if (choice.intent === 'leave') {
      // Steering needs the release frame, without the result menu delay.
      // A late wakeup from this contact must still exit, even after impact.
      this.endlessChoice = null;
      if (code === 'GlobalHook') this.practiceContact = time;
      this.practiceCode = code;
      this.practiceTapAt = time;
      if (this.practice && !this.practice.done) this.playPress(time);
      return;
    }
    // Keep the displayed selection fixed while waiting for a possible
    // native Backspace. This also protects the result and reward screens.
    // As in the gallery, some firmware sends an instantaneous pair before
    // the delayed touch wakeup. Only that ambiguous pair needs extra time.
    const waitForWake = this.canReplay() && code === 'GlobalHook' && time - choice.startedAt <= 25;
    choice.timer = setTimeout(() => {
      if (this.endlessChoice !== choice || !this.visible || this.unloaded || this.phase !== choice.phase) return;
      this.cancelEndlessInput();
      if (choice.phase === 'endlessExit') this.resolveEndlessExit(now(), choice.index);
      else {
        this.playPress(now());
        // A repeated crossing already has an active confirmation button.
        if (this.phase === 'story') this.storyContact = { source:choice.code, time:choice.startedAt };
      }
    }, waitForWake ? helpTouchWakeWindow : helpExitTailDuration);
  },

  resolveEndlessExit(time, index) {
    const saved = this.endlessReturn;
    this.endlessReturn = null;
    this.phase = 'playing';
    this.phaseAt = time - saved.elapsed;
    this.setData({ ...saved.hud, action: '', secondaryLabel: '', showChoices: false, homeIndex: 0 });
    if (index === 1) this.finishRound(false, time, 3);
    else {
      this.updateEndlessTarget();
      this.syncMusic();
      this.paint(time);
      this.queueFrame();
    }
  },

  onKeyDown(event) {
    if (this.handleStartupIntroKey(event, false)) return;
    if (this.handleStoryKey(event, false)) return;
    const code = event.code;
    if (this.data.networkTitle) {
      if (['Enter', 'GlobalHook', 'ArrowUp', 'Backspace'].includes(code)) event.preventDefault();
      return;
    }
    if (code === 'ArrowDown' && this.visible && this.phase === 'ready' && !this.data.introImage) {
      event.preventDefault();
      if (!event.repeat) this.openTelemetrySettings();
      return;
    }
    if (code === 'Backspace' && this.visible && this.endlessScreen()) {
      event.preventDefault();
      this.endlessBackDown = true;
      this.cancelEndlessInput();
      return;
    }
    // Catch the result before its timer can move on between down and up.
    // Some hosts deliver only key-up, handled by the usual help path below.
    if (code === 'Backspace' && this.visible && this.canShowExample() && now() >= this.menuTailUntil) {
      event.preventDefault();
      if (!event.repeat) {
        this.showHelp(now());
        if (this.helpReturn) this.helpReturn.openingBack = true;
      }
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
    if (this.visible && this.context && this.menuInputAvailable()) {
      event.preventDefault();
      if (now() < this.menuTailUntil || this.helpExitKey) return;
      if (!event.repeat && (!this.menuHold || (code === 'Enter' && this.menuHold.code === 'GlobalHook'))) this.startMenuPress(now(), code);
      return;
    }
    event.preventDefault();
    if (!this.visible || !this.context || event.repeat || this.keyHeld) return;
    if (now() < this.menuTailUntil) return;
    if (this.endlessExitKey) return;
    if (this.endlessScreen()) {
      if (this.phase === 'playing') this.startEndlessPress(now(), code);
      else if (this.phase !== 'cue') this.startEndlessChoice(now(), code);
      return;
    }
    if (this.phase === 'ready' && (this.helpExitKey || now() < this.ignoreHelpTailUntil)) return;
    const time = now();
    // A raw contact can precede a semantic Enter and then Backspace.
    // Keep the original ending available even when it cannot be skipped.
    // An Enter-only host still handles an ordinary click immediately.
    if (code === 'GlobalHook' && this.canShowExample()) {
      if (!this.inputCode) this.inputCode = code;
      const selected = this.inputCode === code;
      if (selected) this.keyHeld = true;
      // Some units report both contacts before the double-tap key. Give
      // its second contact time too, without stalling on a stream of taps.
      const previous = time < this.resultContact?.until ? this.resultContact : null;
      const limit = previous?.limit ?? time + 2*helpExitTailDuration;
      const ready = this.resultSkipReady(time);
      this.resultContact = {
        until:Math.min(limit,time+helpExitTailDuration), limit, ready,
        skip:!!previous?.skip || (selected && ready),
      };
      if (this.phase === 'defeat') this.queueFrame();
      return;
    }
    if (this.inputCode && code !== this.inputCode) return;
    this.inputCode = code;
    this.keyHeld = true;
    if (this.atEnding() && time < this.resultContact?.until) {
      this.resultContact.skip = this.resultContact.ready;
      return;
    }
    this.playPress(time);
  },

  onKeyUp(event) {
    if (this.handleStartupIntroKey(event, true)) return;
    if (this.handleStoryKey(event, true)) return;
    const code = event.code;
    if (code === 'Backspace' && (this.endlessBackDown || (this.visible && this.endlessScreen()))) {
      event.preventDefault();
      this.endlessBackDown = false;
      this.cancelEndlessInput();
      this.keyHeld = false;
      return;
    }
    if (code === 'Enter' || code === 'GlobalHook') {
      if (this.endlessChoice?.code === code) {
        event.preventDefault();
        this.releaseEndlessChoice(now(), code);
        return;
      }
      if (this.endlessHold?.code === code) {
        event.preventDefault();
        const hold = this.endlessHold;
        clearTimeout(hold.timer);
        this.endlessHold = null;
        const time = now();
        if (time - hold.startedAt >= helpHoldDuration) this.askEndlessExit(time);
        else if (!this.inputCode || this.inputCode === code) {
          // Release acts immediately, including instantaneous GlobalHook
          // pairs. A measured hold never steers the player.
          this.inputCode = code;
          this.playPress(time);
        }
        return;
      }
      if (this.endlessExitKey === code) {
        event.preventDefault();
        this.endlessExitKey = null;
        this.menuTailUntil = now() + helpExitTailDuration;
        return;
      }
      if (this.menuHold?.code === code) { event.preventDefault(); this.releaseMenuPress(now()); return; }
      if (now() < this.menuTailUntil) { event.preventDefault(); this.keyHeld = false; this.helpExitKey = null; return; }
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
      if (now() < this.menuTailUntil) return;
      this.cancelMenuInput();
      if (this.phase === 'gallery') return;
      if (this.phase === 'ready') {
        if (!this.helpExitKey && now() >= this.ignoreHelpTailUntil) this.exitGame();
      } else if (this.phase === 'help') {
        this.cancelHelpInput();
        this.helpContactAt = null;
        this.keyHeld = false;
        if (this.helpReturn?.openingBack) this.helpReturn.openingBack = false;
        else if(this.helpReturn?.page) {
          this.helpReturn.page=this.nextPausePage();
          this.paint(now());
        } else this.toggleExample(now());
      }
      else this.showHelp(now());
      return;
    }
    if (code === 'ArrowUp' && this.data.accountAvailable) event.preventDefault();
    if (code === 'ArrowDown' && this.visible && this.phase === 'ready') event.preventDefault();
  },

  onVoiceWakeup(event) {
    if (this.visible && !this.data.introImage && event.keyword === 'clickAiAssist' && (this.phase === 'story' || this.storyTail('touch',now()))) {
      event.preventDefault();
      return;
    }
    if (this.visible && this.data.introImage && event.keyword === 'clickAiAssist') {
      event.preventDefault();
      this.ignoreIntroEnterUntil = now() + introContactTail;
      this.music.unlock();
      this.skipStartupIntro();
      return;
    }
    if (this.visible && !this.unloaded && this.endlessScreen()) {
      const time = now();
      // A held temple can emit another wakeup after playback has begun.
      if (this.canReplay() && this.endlessExitKey === 'GlobalHook'
        && ['clickAiAssist', 'assistant'].includes(event.keyword)) {
        event.preventDefault();
        return;
      }
      const touch = event.keyword === 'clickAiAssist' || (event.keyword === 'assistant'
        && (time < this.menuTailUntil || (this.endlessContactAt !== null && time - this.endlessContactAt <= helpTouchWakeWindow)));
      if (touch) {
        event.preventDefault();
        if (this.phase === 'playing') this.askEndlessExit(time);
        else if (this.canReplay() && time >= this.menuTailUntil) {
          const steering = !this.endlessChoice && this.practiceContact != null &&
            time - this.practiceContact <= helpTouchWakeWindow;
          this.reviewHold(time, steering ? 'leave' : undefined);
        }
        else this.cancelEndlessInput();
      }
      return;
    }
    if (this.visible && !this.unloaded && this.menuInputAvailable()) {
      const time = now();
      if (time < this.menuTailUntil && ['clickAiAssist', 'assistant'].includes(event.keyword)) { event.preventDefault(); return; }
      const touch = event.keyword === 'clickAiAssist' || (event.keyword === 'assistant' && this.menuContactAt !== null && time - this.menuContactAt <= helpTouchWakeWindow);
      if (touch) { event.preventDefault(); this.performMenuHold(time); }
      return;
    }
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

  hasUnlockedMinigames() {
    return this.collectionEntries().length > 0;
  },

  collectionEntries() {
    const local = this.minigames.localEntries();
    const remote = this.minigames.entries();
    const accountBound = campaignBound(gameClient.session());
    return local.map(entry => {
      const account = remote.find(item => item.id === entry.id);
      const record = accountBound && account?.unlocked && (!entry.unlocked || account.bestScore > entry.bestScore) ? account : entry;
      return { ...record, unlocked: Boolean(entry.unlocked || (accountBound && account?.unlocked)) };
    }).filter(entry => entry.unlocked && minigameById(entry.id));
  },

  updateMinigameHomeHint() {
    if (this.phase === 'ready' && !this.data.networkTitle) {
      this.setData({ prompt: this.hasUnlockedMinigames() ? '长按镜腿进入小游戏收集'
        : this.offline ? '服务不可用 · 离线模式' : this.signingUpgradeNeeded ? '升级绑定后可联网计分' : '单击选择亮框' });
      this.paint(now());
    }
  },

  refreshMinigames() {
    if (gameClient.configured() && campaignBound(gameClient.session())) {
      this.minigames.refresh().catch(() => {});
      this.playerProgress.refresh().catch(() => {});
    }
  },

  campaignHistoryLabel() {
    const local=loadSection(campaignStorage,this.playerProgress.captureOwner());
    if(local?.progress.offset===campaignStageCount && !local.pendingStory) return '已完成 120 关 · 可再挑战';
    if(local?.progress.offset) return '战役已通过 '+local.progress.offset+' 关';
    const record = this.playerProgress.localRecord();
    return record ? `原战役最高到第${record.maxStageReached}关` : '三轮战役 · 每 20 关保存';
  },

  recordCampaignHistory() {
    if (this.mode !== 'campaign' || !this.campaignRecordScope || !this.checkpoint) return;
    const maxCleared = Math.min(campaignProgressLimit, this.checkpoint.offset);
    this.playerProgress.record({ maxStageReached: maxCleared + 1, maxCleared }, this.campaignRecordScope).catch(() => {});
  },

  markMinigamePlayed() {
    const collects = this.mode === 'minigame' || (this.mode === 'campaign' && this.game?.campaignMotor);
    if (!collects || !this.game || !minigameById(this.game.id)) return;
    const previous = this.minigames.localEntries(this.minigameDataOwner).find(entry => entry.id === this.game.id && entry.unlocked);
    if (!previous && !this.knownMinigameUnlocks?.has(this.game.id)) this.pendingCollectionReward = minigameById(this.game.id);
    // Capture before the unlock writes zero. A previous zero is still a real record.
    this.minigameAttempt = { owner: this.minigameDataOwner, id: this.game.id, submitted: false, best: previous?.bestScore ?? null };
    this.minigames.recordLocal(this.game.id, 0, this.minigameDataOwner).catch(() => {});
  },

  recordMinigameScore() {
    const attempt = this.minigameAttempt;
    if (!attempt || attempt.submitted) return;
    attempt.submitted = true;
    const value = minigameById(attempt.id)?.recordScore?.(this.roundState) || 0;
    const score = Math.min(1000000, Math.max(0, Math.floor(value)));
    // A higher record can arrive from the same account during a long run.
    const latest = this.minigames.localEntries(attempt.owner).find(entry => entry.id === attempt.id)?.bestScore;
    if (latest > (attempt.best ?? 0)) attempt.best = latest;
    attempt.score = score;
    this.minigames.recordLocal(attempt.id, score, attempt.owner).catch(() => {});
  },

  sameMinigameOwner(owner) {
    const current = this.minigames.captureOwner();
    return owner && current.origin === owner.origin && current.userId === owner.userId;
  },

  updateEndlessTarget() {
    const attempt = this.minigameAttempt;
    if (!attempt || attempt.submitted || attempt.id !== this.game?.id || this.phase !== 'playing') return;
    const score = minigameById(attempt.id).recordScore(this.roundState);
    // Storage is consulted at most once per landing/second, plus account
    // changes and sync notifications. Never read it on every animation frame.
    if (attempt.displayScore === score) return;
    attempt.displayScore = score;
    const same = this.sameMinigameOwner(attempt.owner);
    if (same) {
      const latest = this.minigames.localEntries(attempt.owner).find(entry => entry.id === attempt.id)?.bestScore;
      // Starting the first attempt writes an unlock with zero, not a prior best.
      if (latest > (attempt.best ?? 0)) attempt.best = latest;
    }
    attempt.chase = advanceChase(attempt.chase, attempt.id, score, same ? attempt.best : null, chaseTick(attempt.id,this.roundState));
    const target = chaseLabel(attempt.chase);
    const stage = this.mode === 'campaign' ? '第 ' + (this.checkpoint.offset + 1) + '/' + campaignStageCount + ' 关 · ' : '';
    const left = stage + target;
    const right = this.endlessHint();
    if (this.data.left !== left || this.data.right !== right) this.setData({ left, right });
  },

  minigameSummary() {
    const bonus = this.game?.endless && skillResult(this.game.id,this.roundState);
    const summary = (this.game?.summary?.(this.roundState) || '') + (bonus ? ' · '+bonus : '');
    const attempt = this.minigameAttempt;
    if (!attempt?.owner || attempt.id !== this.game?.id || !attempt.submitted) return summary;
    if (!this.sameMinigameOwner(attempt.owner)) return summary;
    const comparison = endlessComparison(attempt.id, attempt.score, attempt.best);
    // Keep both the carrier count and the target legible on the 344px HUD.
    const result = attempt.id === 'endless-flight' && this.roundState.carriers
      ? this.roundState.seconds + ' 秒 · 击破' + this.roundState.carriers + '艘母舰' : summary;
    if (bonus) {
      const s=this.roundState;
      const main=attempt.id==='endless-descent' ? '第'+s.floor+'层' :
        s.seconds+'秒'+(s.carriers?' · 母舰'+s.carriers+'艘':'');
      return main+' · '+bonus+' · '+comparison;
    }
    return result + ' · ' + comparison;
  },

  showMinigameGallery(time, firstId) {
    this.avatarSprite.clear();
    this.cancelMenuInput();
    this.cancelHelpInput();
    const entries = this.collectionEntries();
    if (!entries.length) { this.showHome(time); return; }
    this.helpReturn = null;
    this.phase = 'gallery';
    this.mode = 'gallery';
    this.phaseAt = time;
    this.galleryEntries = entries;
    // Returning from a result gives the last game a full turn for a rematch.
    this.galleryFirst = Math.max(0, entries.findIndex(entry => entry.id === firstId));
    this.galleryIndex = this.galleryFirst;
    this.minigameRecordScope = this.canStartChallenge() ? 'account' : 'local';
    this.minigameOwner = this.minigameRecordScope === 'account' ? sessionStamp(gameClient.session()) : null;
    this.minigameDataOwner = this.minigames.captureOwner();
    this.setData({ title: '小游戏收集', prompt: '单击玩 · 长按回首页', left: '已收集 ' + entries.length + ' 个小游戏',
      right: '长按回首页', hearts: [], action: '', showChoices: false, showBinding: false,
      helpSingleHint: '', galleryVisible: true, accountAvailable: false });
    this.syncIdentityHeader(true);
    this.syncMusic();
    this.paint(time);
    this.queueFrame();
  },

  startCollectedMinigame(id, time) {
    const entry = minigameById(id);
    if (!entry || !this.collectionEntries().some(item => item.id === id)) return;
    this.cancelMenuInput();
    this.minigameRecordScope = this.canStartChallenge() ? 'account' : 'local';
    this.minigameOwner = this.minigameRecordScope === 'account' ? sessionStamp(gameClient.session()) : null;
    this.minigameDataOwner = this.minigames.captureOwner();
    this.ownerStamp = sessionStamp(gameClient.session());
    this.minigameAttempt = null;
    this.minigameStage = entry;
    this.chapter = { id: 'minigame', title: '小游戏收集', motion: 'dash' };
    this.mode = 'minigame';
    this.startPlayTelemetry(2);
    this.setData({ action: '', showChoices: false, showBinding: false, helpSingleHint: '', galleryVisible: false, accountAvailable: false });
    this.prepareRound(time);
  },

  endlessHint() {
    // The cue appears before markMinigamePlayed creates the attempt.
    return this.mode === 'campaign' && this.game.id === 'endless-descent' ? '长按暂停或去夜市' : '长按暂停';
  },

  canContinueCampaign() {
    return this.mode === 'campaign' && this.game?.campaignMotor && this.hit
      && this.checkpoint.offset < campaignStageCount;
  },

  leaveEndlessRound(time) {
    this.replay = null;
    if (this.mode === 'minigame') {
      this.finishPlayTelemetry(1, time);
      return this.showMinigameGallery(time, this.game.id);
    }
    return this.returnToStart();
  },

  showCollectionReward(time) {
    this.replay = null;
    this.collectionRewardEntry = this.pendingCollectionReward;
    this.pendingCollectionReward = null;
    this.phase = 'collectionReward';
    this.phaseAt = time;
    const crossing = this.canContinueCampaign();
    const action = crossing ? '单击跳过' : '单击继续';
    this.setData({ title: '收集成功', prompt: crossing ? '即将去夜市 · 首页长按可重玩' : '长按镜腿进入小游戏收集', left: this.collectionRewardEntry.title,
      right: action, hearts: [], action, showChoices: false, showBinding: false,
      galleryVisible: true, helpSingleHint: '', accountAvailable: false });
    this.syncIdentityHeader(true);
    this.paint(time);
    this.queueFrame();
  },

  menuInputAvailable() {
    return this.phase === 'gallery' || (this.phase === 'ready' && !this.data.networkTitle && this.hasUnlockedMinigames());
  },

  cancelMenuInput() {
    if (this.menuHold?.timer != null) clearTimeout(this.menuHold.timer);
    if (this.menuPending?.timer != null) clearTimeout(this.menuPending.timer);
    this.menuHold = null;
    this.menuPending = null;
    this.keyHeld = false;
  },

  startMenuPress(time, code) {
    this.cancelMenuInput();
    this.music.unlock();
    if (code === 'GlobalHook') this.menuContactAt = time;
    const hold = { code, phase: this.phase, owner: sessionStamp(gameClient.session()),
      selection: this.phase === 'gallery' ? this.galleryEntries[this.galleryIndex]?.id : this.data.homeIndex, startedAt: time, timer: null };
    hold.timer = setTimeout(() => {
      if (this.menuHold === hold && this.visible && !this.unloaded && this.phase === hold.phase
        && sessionStamp(gameClient.session()) === hold.owner) this.performMenuHold(now());
    }, helpHoldDuration);
    this.menuHold = hold;
  },

  releaseMenuPress(time) {
    const hold = this.menuHold;
    if (!hold) return;
    clearTimeout(hold.timer);
    this.menuHold = null;
    this.keyHeld = false;
    if (time - hold.startedAt >= helpHoldDuration) { this.performMenuHold(time); return; }
    if (hold.code === 'Enter' || time - hold.startedAt > 25) { this.commitMenuShort(hold, time); return; }
    // Measured firmware emits an instantaneous raw pair before reporting its
    // touch wakeup. Defer only that ambiguous pair so the hold can win.
    hold.timer = setTimeout(() => {
      if (this.menuPending !== hold) return;
      this.menuPending = null;
      this.commitMenuShort(hold, now());
    }, helpTouchWakeWindow);
    this.menuPending = hold;
  },

  commitMenuShort(press, time) {
    if (!this.visible || this.unloaded || this.phase !== press.phase || sessionStamp(gameClient.session()) !== press.owner) return;
    if (this.phase === 'gallery') {
      const index = this.galleryEntries.findIndex(entry => entry.id === press.selection);
      if (index < 0) return;
      this.galleryIndex = index;
    } else this.setData({ homeIndex: press.selection });
    this.playPress(time);
    if (press.phase === 'ready' && this.mode === 'campaign') this.storyContact = { source:press.code, time:press.startedAt };
  },

  performMenuHold(time) {
    const phase = this.phase;
    this.helpExitKey = this.menuHold?.code || null;
    this.cancelMenuInput();
    this.menuContactAt = null;
    this.menuTailUntil = time + helpExitTailDuration;
    this.ignoreHelpTailUntil = this.menuTailUntil;
    if (phase === 'gallery') { this.minigameOwner = null; this.showHome(time); }
    else if (phase === 'ready' && this.hasUnlockedMinigames()) this.showMinigameGallery(time);
  },

  // Hold the last correction for review before replaying the section.
  atEnding() {
    return this.phase === 'result' || this.phase === 'defeat';
  },

  resultSkipReady(time) {
    if (!this.atEnding() || this.mode !== 'campaign' || this.game?.endless) return false;
    if (!this.hit) return this.phase === 'defeat' || time >= this.phaseAt+450;
    const after = reviewSkipTime(this.game);
    return !!(this.showAdvice && this.precisionNote && this.resultDuration > after && time >= this.phaseAt+after);
  },

  resultDeadline() {
    const end = this.phaseAt + this.resultDuration;
    const contact = this.resultContact;
    if (!contact) return end;
    // A touch before the skip gate can extend the review window, but
    // cannot become an instruction to skip merely because time passed.
    return contact.skip ? contact.until : Math.max(end,contact.until);
  },

  canShowExample() {
    return this.atEnding() && this.mode === 'campaign' && !this.game?.endless &&
      !!this.game?.demo && !!this.game.outcome && !!this.campaignStage &&
      Number.isInteger(this.roundState?.roundSeed);
  },

  closeExample() {
    if (!this.helpReturn?.example) return;
    if (memoryAudio(this.game,this.roundState)) this.stopTones();
    this.helpReturn.example = null;
  },

  toggleExample(time) {
    const saved = this.helpReturn;
    if (!saved?.canExample || this.phase !== 'help') return;
    saved.retryShown=false;
    if (saved.example) this.closeExample();
    else {
      // A win already advanced the checkpoint. Rebuild the stage still on
      // screen, with the selected seed and the original logic duration.
      const {roundSeed} = this.roundState;
      const state = createRoundState(this.game, roundRandom(this.game.id, roundSeed),
        {...campaignProfile(this.campaignStage), duration:this.roundState.duration, roundSeed});
      if (this.roundProps) Object.assign(state,this.roundProps);
      saved.example = createExample(this.game, state, this.duration, this.exampleHistory, name=>this.playTone(name));
      saved.exampleAt = time - this.phaseAt;
    }
    this.setData({helpSingleHint:saved.example ? '单击继续 · 双击看原局' : exampleHint});
    this.paint(time);
    this.queueFrame();
  },

  nextPausePage() {
    const saved=this.helpReturn;
    if(saved.page==='live') return 'rule';
    if(saved.page==='rule' && this.game.precisionTip) return 'precision';
    return saved.phase==='cue'?'rule':'live';
  },

  showHelp(time) {
    if (this.data.storyCard) return;
    if (this.endlessScreen() || this.data.networkTitle || ['ready', 'gallery', 'collectionReward', 'help'].includes(this.phase)) return;
    this.cancelExitIntent();
    this.syncPlayClock(time,true);
    this.telemetry?.event([3, this.telemetryAttempt?.number ?? 0]);
    this.telemetry?.checkpoint();
    const ending=this.atEnding();
    const roundHelp = (ending || this.phase==='cue' || this.phase==='playing') && this.game && this.roundState;
    const pause=roundHelp && this.mode==='campaign' && !this.game.endless && !ending;
    // A pause between frames must not cross a reveal or spend part of
    // a timing window that the player has never seen.
    const shown=this.phase==='cue'?this.cueElapsed:this.playElapsed;
    const elapsed=pause && this.frame!=null && Number.isFinite(shown)?shown:time-this.phaseAt;
    if(pause) {
      this.phaseAt=time-elapsed;
      this.objectOnly=false;
      this.quietFinish=false;
    }
    const holdEnding = ending && this.mode === 'campaign' && !!this.game?.outcome;
    let prompt = roundHelp
      ? ending ? (this.hit ? this.precisionNote || (holdEnding && this.data.prompt) : this.failureHint) || this.instruction || this.game.prompt
        : this.game.helpPrompt || this.data.prompt || this.instruction || this.game.prompt
      : '单击继续 · 长按回开始页';
    let diagram = null;
    if (roundHelp) {
      const progress = this.phase === 'cue' ? 0 : ending ? this.finalProgress || 0
        : Math.max(0, this.game.endless ? elapsed / this.duration : Math.min(1, elapsed / this.duration));
      // Some compound games prepare their visual state while drawing. Give
      // help its own copy so its illustration cannot alter the paused round.
      try {
        diagram = {
          game:this.game, state:JSON.parse(JSON.stringify(this.roundState)), progress,
          duration:this.mode === 'sprint' ? this.roundState.duration : this.duration,
          cue:pause && this.phase==='cue'?Math.max(0,Math.min(1,elapsed/this.cueDuration)):null,
          ending:holdEnding?this.hit:null,
        };
      } catch {}
    }
    const data = Object.fromEntries(['title', 'prompt', 'left', 'right', 'hearts', 'pose', 'action',
      'showBinding', 'showChoices', 'secondaryLabel', 'secondaryAction', 'secondaryDisabled', 'homeIndex', 'accountAvailable', 'helpSingleHint'].map(key => [key, this.data[key]]));
    // The pause gesture can cross the shutter between two display frames.
    // The frozen caption must hide the same memory as its picture.
    if (this.phase==='playing' && (diagram?.state?.readBadge || diagram?.state?.hideAnswer)) {
      prompt = data.prompt = this.game.hint(diagram.progress,diagram.state);
    }
    this.resultContact = null;
    this.helpReturn = { phase: this.phase, phaseAt: this.phaseAt, openedAt: time, data, diagram, canExample: this.canShowExample() };
    if(pause && diagram) this.helpReturn.page=this.phase==='cue'?'rule':'live';
    this.cancelWeeklyWelcome();
    this.cancelDeviceRecovery();
    this.announcer.cancel();
    this.stopFrame();
    this.stopTones();
    this.phase = 'help';
    this.phaseAt = time;
    this.keyHeld = false;
    this.helpContactAt = null;
    const precision = roundHelp && this.mode === 'campaign' && this.game.precisionTip;
    const resultStage = precision && ending ? data.left + ' · ' : '';
    this.helpReturn.precisionLine=this.game?.id==='iq-01' && diagram?.state.memoryWaitAt!=null
      ? '这次等白盖，下次不抢早再拿章' : '精准 · '+precision;
    this.setData({ title: roundHelp ? resultStage + this.game.title : '操作说明', prompt,
      left: precision ? this.helpReturn.precisionLine : this.mode === 'campaign' ? campaignRecordLabel(this.checkpoint) : '玩法说明',
      right: '长按回开始页', hearts: [], pose: 'avatar-portrait',
      helpSingleHint: this.helpReturn.canExample ? exampleHint : '单击继续本局', action: '', showBinding: false, showChoices: false,
      secondaryLabel: '', secondaryAction: '', homeIndex: 0, accountAvailable: false });
    this.syncIdentityHeader(true);
    this.syncMusic();
    // Keep presenting help because native composition can clear a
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
    // Bind the action to the frame at contact. A raw touch can precede
    // its Enter pair across the last frame of the demonstration.
    const contact=this.helpContactAt;
    if(code==='GlobalHook' && saved) saved.contactRetry=!!saved.retryShown;
    const paired=contact!=null && time-contact<=helpExitTailDuration;
    const hold = { code, startedAt: time, timer: null, retry:paired ? !!saved?.contactRetry : !!saved?.retryShown };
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
    this.resumeFromHelp(time,hold.retry);
  },

  returnFromHelpHold(time, source = 'hold') {
    this.ignoreHelpTailUntil = time + helpExitTailDuration;
    console.log(`[signal] help home ${source}`);
    this.returnToStart();
  },

  resumeFromHelp(time,retry=this.helpReturn?.retryShown) {
    this.cancelHelpInput();
    this.cancelExitIntent();
    this.stopFrame();
    const saved = this.helpReturn;
    if (!saved) { this.showHome(time); return; }
    this.closeExample();
    this.helpReturn = null;
    this.phase = saved.phase;
    this.phaseAt = saved.phaseAt + Math.max(0, time - saved.openedAt);
    this.setData(saved.data);
    this.syncIdentityHeader(true);
    if(retry && saved.retryShown && !this.hit && this.atEnding()) {
      this.advanceCampaignResult(time,true);
      return;
    }
    this.syncMusic();
    if (this.phase === 'sprintResult') {
      if (this.sprintUserId) this.setData({ right: this.cloudMessage });
      this.restoreDeviceSession();
      this.refreshResultActions(time, true);
      this.preloadSprintReplay();
      this.announceWeeklyResult();
    }
    this.paint(time);
    this.queueFrame();
  },

  returnToStart() {
    this.finishPlayTelemetry(1, now());
    this.recordCampaignHistory();
    this.recordMinigameScore();
    this.cancelMenuInput();
    this.cancelHelpInput();
    this.cancelExitIntent();
    this.stopFrame();
    if (this.mode === 'sprint' && this.scoring?.attempted > 0 && this.scores.active()) {
      this.scores.finish({ ...this.scoring }).catch(() => {});
    }
    if (!['minigame', 'gallery'].includes(this.mode)) this.scores.reset();
    this.campaignOwner = null;
    this.minigameOwner = null;
    this.resultSerial = (this.resultSerial || 0) + 1;
    this.cancelDeviceRecovery();
    this.announcer.cancel();
    if (this.startupManaged && !this.offline) return this.loadStartup();
    this.showHome(now());
    this.restoreDeviceSession();
    if (this.deviceRecovery) this.showHome(now());
  },

  playPress(time, chooseHighlight = true) {
    if (this.data.introImage || this.data.networkTitle) return;
    this.music.unlock();
    if (this.practice) {
      if (this.practice.done) return this.reviewHold(time, 'leave');
      this.advancePractice(time, true);
      if (!this.practice.done) {
        this.practice.tap();
        this.playTone(this.game.id === 'endless-flight' ? 'dash' : 'click');
      }
      this.paint(time);
      this.queueFrame();
      return;
    }
    if (this.phase === 'cue' && this.mode === 'campaign' && !this.game.endless) {
      this.beginPlay(time);
      // In a wordless opening the very first pose can already invite a
      // tap. Honour that exact signal on either side of the clock boundary.
      if (!this.openingAction && !(this.objectOnly && this.quietOpening && this.game.openingLit?.(this.roundState))) {
        if(this.quietOpening) this.objectOnly=false;
        this.paint(time);
        return;
      }
      // Fall through to the normal input path exactly once. This also
      // records the first action in the replay and advances retry coaching.
    }
    if (this.phase === 'story') this.continueStory(time);
    else if (this.phase === 'endlessExit') {
      this.startEndlessChoice(time, 'touch');
      this.releaseEndlessChoice(time, 'touch');
    } else if (this.phase === 'help') this.resumeFromHelp(time);
    else if (this.phase === 'gallery') this.startCollectedMinigame(this.galleryEntries?.[this.galleryIndex || 0]?.id, time);
    else if (this.phase === 'ready' || this.phase === 'sprintResult') {
      if (chooseHighlight && this.data.showChoices && this.data.homeIndex === 1) this.pressSecondary();
      else if (this.phase === 'ready') this.startCampaign(time);
      else this.startSprint(time);
    } else if (this.phase === 'campaignClear') {
      if (this.pendingCollectionReward) this.showCollectionReward(time);
      else this.leaveEndlessRound(time);
    } else if (this.phase === 'collectionReward') {
      this.leaveEndlessRound(time);
    } else if (this.resultSkipReady(time)) {
      this.advanceCampaignResult(time,true);
    } else if (this.phase === 'playing') {
      this.syncPlayClock(time,true);
      this.playElapsed = time - this.phaseAt;
      const progress = this.playElapsed / this.duration;
      // A confirmed answer belongs to the preceding play. Consume the
      // contact before recording a tap, grading precision or playing a cue.
      const settled=settledConfirmation(this.game,progress,this.roundState);
      if(settled) return this.finishRound(settled==='win',time,progress>=1?4:0);
      this.tappedAt = progress;
      const timedOut = !this.game.endless && !this.game.finishAt && progress >= 1;
      const attempt = this.telemetryAttempt;
      if (attempt && !timedOut) {
        attempt.clicks = Math.min(65535, attempt.clicks + 1);
        if (attempt.firstDs < 0) attempt.firstDs = telemetryDeciseconds(this.playElapsed-(this.restSaved||0));
      }
      this.hintProgress = null;
      const action = playTap(this.game, progress, this.roundState, this.openingGuide, this.beatSupport);
      const outcome = action.verdict;
      const history = this.exampleHistory;
      if (history) {
        history.count++;
        if (history.taps.length < 12) history.taps.push({at:progress, ignored:!!action.ignored});
      }
      this.replay?.capture(this.roundState,true);
      this.ignoredTap = action.ignored;
      if(action.ignored) this.objectOnly=false;
      if (this.openingGuide || action.guide) {
        this.openingGuide = extendGuide(this.game,this.roundState,action.guide,progress,this.stageMisses,this.duration);
        if (!outcome) this.setData({ title:guideLabel(this.game,this.roundState,this.openingGuide,progress,this.tappedAt) || this.game.title });
      }
      this.roundFeedback?.tap(progress, this.roundState, outcome);
      if (this.game.endless && !outcome) this.updateEndlessTarget();
      this.syncStarTone();
      if (outcome) this.finishRound(outcome === 'win', time, timedOut ? 4 : 0);
      else this.paint(time);
    }
  },

  cancelDeviceRecovery() {
    this.deviceRecovery?.abort();
    this.deviceRecovery = null;
  },

  resumeStartupIntro() {
    const intro = this.startupIntro;
    if (!this.visible || this.unloaded || intro.finished || intro.at !== null) return;
    this.setData(displayLayout());
    intro.at = now() - intro.elapsed;
    this.syncMusic();
    this.music.resume();
    this.advanceStartupIntro();
  },

  advanceStartupIntro() {
    const intro = this.startupIntro;
    if (intro.at === null) return;
    const elapsed = now() - intro.at;
    const complete = elapsed >= introSceneTime * introScenes.length;
    const index = Math.min(Math.floor(elapsed / introSceneTime), introScenes.length - 1);
    const [introTitle, introLine, introDetail, introEffect] = introScenes[index];
    const slide = String(index + 1).padStart(2, '0');
    if (this.data.introEffect !== introEffect) this.setData({ introImage: `/assets/intro/${slide}.png`,
      introTitle, introLine, introDetail, introEffect });
    if (complete) {
      this.pauseStartupIntro();
      intro.finished = true;
      return;
    }
    intro.timer = setTimeout(() => {
      intro.timer = null;
      this.advanceStartupIntro();
    }, (index + 1) * introSceneTime - elapsed);
  },

  pauseStartupIntro() {
    const intro = this.startupIntro;
    if (intro.at === null) return;
    if (intro.timer !== null) clearTimeout(intro.timer);
    intro.timer = null;
    intro.elapsed = now() - intro.at;
    intro.at = null;
  },

  handleStartupIntroKey(event, released) {
    const code = event.code;
    // The glasses can send Enter over half a second after the initial touch.
    if (code === 'Enter' && now() < this.ignoreIntroEnterUntil) {
      if (released) this.ignoreIntroEnterUntil = 0;
      event.preventDefault();
      return true;
    }
    if (this.visible && this.data.introImage) {
      event.preventDefault();
      if (released && this.introSkipKey === code) {
        this.introSkipKey = null;
        return true;
      }
      if (event.repeat) return true;
      if (!released) this.introSkipKey = code;
      if (code === 'GlobalHook') this.ignoreIntroEnterUntil = now() + introContactTail;
      this.skipStartupIntro();
      this.music.unlock();
      return true;
    }
    if (this.introSkipKey !== null && code === this.introSkipKey) {
      if (released || !event.repeat) this.introSkipKey = null;
      if (released || event.repeat) {
        event.preventDefault();
        return true;
      }
    }
    return false;
  },

  skipStartupIntro() {
    if (!this.visible || !this.data.introImage || !this.data.introContinue) return;
    const presentation = this.startupPresentation;
    if (!presentation) return;
    if (presentation.owner !== sessionStamp(gameClient.session())) {
      this.loadStartup();
      return;
    }
    this.pauseStartupIntro();
    this.startupIntro.finished = true;
    this.startupPresentation = null;
    this.setData({ introImage: '', introContinue: false }, () => {
      if (!this.visible || this.unloaded || this.startupRequest) return;
      if (presentation.owner !== sessionStamp(gameClient.session())) this.loadStartup();
      else this.openStartupHome(presentation.welcome);
    });
  },

  presentStartupHome(welcome = null) {
    if (this.data.introImage) {
      this.startupPresentation = { welcome, owner: sessionStamp(gameClient.session()) };
      this.setData({ introContinue: true, networkTitle: '', networkStatus: '' });
      return;
    }
    this.openStartupHome(welcome);
  },

  openStartupHome(welcome) {
    if (welcome) this.weeklyIntroDone = true;
    this.showHome(now());
    if (gameClient.consumeChallengeAfterBinding?.() && this.canStartChallenge()) {
      this.startSprint(now());
      return;
    }
    if (welcome) this.announcer.say(welcome);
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
    if (signal.aborted) throw new Error('网络连接超时');
    if (!campaignBound(owner)) {
      this.setData({ networkStatus: '检查网络连接…' });
      const board = await gameClient.leaderboard('week', signal);
      if (board?.period !== 'week') throw new Error('周榜暂不可用');
      return null;
    }
    this.refreshMinigames();
    this.setData({ networkStatus: '同步游戏资料…' });
    const [board, scoreReady] = await Promise.all([
      gameClient.leaderboard('week', signal),
      this.scores.preload(signal),
    ]);
    if (!scoreReady) throw new Error('冲分资料未就绪');
    if (signal.aborted || sessionStamp(gameClient.session()) !== sessionStamp(owner)) throw new Error('账号已变化');
    return { board, owner: sessionStamp(owner) };
  },

  async loadStartup() {
    if (!this.visible || this.unloaded || this.startupRequest || this.entering) return;
    this.startupPresentation = null;
    if (this.data.introContinue) this.setData({ introContinue: false });
    this.cancelExitIntent();
    this.cancelWeeklyWelcome();
    this.cancelDeviceRecovery();
    this.announcer.cancel();
    this.phase = 'ready';
    this.signingUpgradeNeeded = false;
    const saved = gameClient.storedSession();
    if (!gameClient.configured()) {
      this.offline = true;
      gameClient.lockLinkedSession();
      this.scores.reset();
      this.presentStartupHome();
      return;
    }

    const controller = new AbortController();
    this.startupRequest = controller;
    this.showNetwork(saved ? '核对微信绑定…' : '检查网络连接…');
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
        if (this.weeklyIntroOwner !== loaded.owner) this.weeklyIntroDone = false;
        if (!this.weeklyIntroDone) welcome = feedback.text;
        this.weeklyIntroOwner = loaded.owner;
        this.weeklyIntroLabel = feedback.label;
        this.setData({ playerWeeklyRank: feedback.label });
      }
      this.offline = false;
    } catch (error) {
      if (this.startupRequest !== controller) return;
      this.signingUpgradeNeeded = error.code === 'DEVICE_SIGNATURE_REQUIRED' && Boolean(gameClient.needsSigningUpgrade?.());
      this.offline = !this.signingUpgradeNeeded;
      if (this.offline) gameClient.lockLinkedSession();
      this.scores.reset();
      this.setData({ playerWeeklyRank: '' });
    } finally {
      clearTimeout(timeout);
      controller.abort();
      if (this.startupRequest === controller) this.startupRequest = null;
    }
    this.ownerStamp = sessionStamp(gameClient.session());
    this.sprintRecord = loadSprintRecord(this.offline ? null : gameClient.session()?.user.id);
    this.presentStartupHome(welcome);
  },

  cancelWeeklyWelcome() {
    this.weeklyRequest?.abort();
    this.weeklyRequest = null;
  },

  async loadWeeklyWelcome() {
    const current = gameClient.session();
    if (!this.visible || this.data.introImage || this.phase !== 'ready' || this.entering || !current?.deviceBound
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

  canStartChallenge() {
    return !this.offline && !this.accountAccessBlocked() && campaignBound(gameClient.session())
      && !(this.signingUpgradeNeeded && gameClient.needsSigningUpgrade?.());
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
    if (!this.offline && this.returnBook) this.checkReturnOwner(null, current);
    const nickname = current ? current.user.nickname || '微信玩家' : '';
    const focusedHelp=this.phase==='help' && (this.helpReturn?.canExample || this.helpReturn?.page);
    const pausedEndless=this.phase==='endlessExit';
    const opening=this.phase==='story' && this.storySequence===openingScenes;
    const showScreenFrame = !focusedHelp && !pausedEndless && !opening && !this.canReplay()
      && !this.atEnding() && !['cue', 'playing'].includes(this.phase);
    if (!force && nickname === this.data.playerNickname && this.identityAction === this.data.action
      && this.identitySecondary === this.data.secondaryLabel
      && this.identityHelpHint === this.data.helpSingleHint && showScreenFrame === this.data.showScreenFrame
      && pausedEndless===this.data.pausedEndless) return;
    this.identityAction = this.data.action;
    this.identitySecondary = this.data.secondaryLabel;
    this.identityHelpHint = this.data.helpSingleHint;
    const layout = displayLayout(Boolean(nickname || (!focusedHelp && this.data.helpSingleHint)), this.data.action,
      this.data.showChoices ? this.data.secondaryLabel : '');
    if (layout.stageCanvasWidth !== this.data.stageCanvasWidth || layout.stageCanvasHeight !== this.data.stageCanvasHeight) {
      this.hudLayoutPending = true;
    }
    const help = this.phase === 'help' ? this.helpReturn : null;
    this.setData({ playerNickname: nickname, showScreenFrame, pausedEndless, ...layout }, () => {
      // Redraw help after the native view update, even at the same Canvas size.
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
        if (this.visible) {
          this.refreshMinigames();
          this.syncIdentityHeader();
        }
        if (this.visible && this.context && this.phase === 'ready') {
          this.ownerStamp = sessionStamp(gameClient.session());
          this.sprintRecord = loadSprintRecord();
          this.showHome(now());
        } else if (this.visible && this.phase === 'sprintResult') {
          this.refreshResultActions();
          this.preloadSprintReplay();
        }
      }
    }
  },

  showHome(time) {
    this.cancelChallengeExpiry();
    this.challengeReceipt = null;
    this.closeExample();
    this.openingCarry = this.roundProps = null;
    this.finishPlayTelemetry(1, time);
    this.telemetry?.flush();
    this.storyContact = null;
    this.storyKeys.clear();
    this.exampleHistory = null;
    this.practice = null;
    this.replay = null;
    this.pendingCollectionReward = null;
    this.avatarSprite.clear();
    this.cancelMenuInput();
    this.cancelHelpInput();
    this.helpReturn = null;
    if (this.mode === 'campaign') {
      this.campaignOwner = null;
      this.checkpoint = newCampaignProgress();
      this.campaignMarks = [];
      this.clearMisses = [];
      this.stampSheet = null;
      this.scoring = freshScore();
      this.lives = START_LIVES;
    }
    const checking = !this.offline && this.accountAccessBlocked();
    const bound = !this.offline && Boolean(gameClient.session()) && !checking;
    const upgrade = bound && this.signingUpgradeNeeded && Boolean(gameClient.needsSigningUpgrade?.());
    const challenge = this.canStartChallenge();
    const showBinding = !this.offline && !checking && !bound;
    this.phase = 'ready';
    this.phaseAt = time;
    this.syncMusic();
    this.setData({
      networkTitle: '', networkStatus: '', galleryVisible: false, storyCard: null, storyContinue: false, storyProgress: '',
      action: '战役模式',
      helpSingleHint: '',
      showBinding, showChoices: true,
      secondaryLabel: '挑战模式',
      secondaryAction: this.offline ? 'bind-disabled' : upgrade ? 'upgrade' : challenge ? 'challenge' : 'bind',
      secondaryDisabled: this.offline,
      homeIndex: 0, accountAvailable: !this.offline && !checking, pose: 'avatar-portrait',
      title: '码鸭制造',
      prompt: this.hasUnlockedMinigames() ? '长按镜腿进入小游戏收集' : this.offline ? '服务不可用 · 离线模式' : upgrade ? '升级绑定后可联网计分' : checking ? '正在验证绑定' : showBinding ? '挑战模式需绑定微信' : '单击选择亮框',
      left: this.campaignHistoryLabel(),
      hearts: lifeHearts(START_LIVES, START_LIVES),
      right: bound && this.weeklyIntroOwner === sessionStamp(gameClient.session()) && this.weeklyIntroLabel
          ? this.weeklyIntroLabel : !checking && this.sprintRecord.points ? `纪录 ${this.sprintRecord.points}` : '过关继续',
    });
    this.syncIdentityHeader();
    this.paint(time);
    this.queueFrame();
    if (!this.offline) this.loadWeeklyWelcome();
  },

  pressAction() {
    if (!this.data.networkTitle && this.data.action && this.visible && this.context) {
      const entering = this.phase === 'ready', time = now();
      this.playPress(time, false);
      if (this.phase === 'story' || (entering && this.mode === 'campaign')) {
        this.storyContact = { source:'touch', time };
      }
    }
  },

  pressSecondary() {
    if (!this.visible || !this.context || this.entering || this.data.introImage || this.data.networkTitle
      || !this.data.showChoices || this.data.secondaryDisabled) return;
    if (this.phase === 'endlessExit') this.playPress(now());
    else if (this.phase === 'ready' && this.data.secondaryAction === 'challenge') this.startSprint(now());
    else if ((this.phase === 'ready' || this.phase === 'sprintResult')
      && ['bind', 'upgrade'].includes(this.data.secondaryAction)) this.openAccount();
  },

  // A sign-in change must not attach the old run to a new player. Drop the
  // comparison, but let the local game continue. Never poll storage in paint.
  checkReturnOwner(scope, session = gameClient.session()) {
    const book = this.returnBook;
    if (!book) return;
    // Header refresh already has the session. Avoid another storage read per frame.
    if (book.origin === (gameClient.origin || '') && (!scope || book.userId === scope.userId) &&
        book.signedIn === (session?.user?.id || null)) return;
    this.returnBook=this.returnGoal=null;
    if(this.stampSheet?.recap) {
      delete this.stampSheet.recap.upgrades;
      delete this.stampSheet.recap.cleanUps;
    }
  },

  startCampaign(time) {
    this.openingCarry = this.roundProps = null;
    if (!this.visible || this.entering || this.data.introImage || this.data.networkTitle || this.phase !== 'ready') return;
    this.cancelExitIntent();
    this.cancelWeeklyWelcome();
    this.cancelChallengeExpiry();
    this.announcer.cancel();
    this.challengeReceipt = null;
    this.weeklyOutcome = null;
    this.weeklyOutcomeOwner = '';
    this.weeklyOutcomeAnnounced = false;
    this.resultSerial = (this.resultSerial || 0) + 1;
    this.scores.reset();
    this.campaignOwner = null;
    this.campaignRecordScope = this.playerProgress.captureOwner();
    this.checkReturnOwner(this.campaignRecordScope);
    if(!this.returnBook) this.returnBook={
      origin:this.campaignRecordScope.origin,userId:this.campaignRecordScope.userId,
      signedIn:gameClient.session()?.user?.id || null,rows:{},clears:new Map(),
    };
    this.ownerStamp = sessionStamp(gameClient.session());
    this.minigameRecordScope = 'local';
    this.minigameDataOwner = this.minigames.captureOwner();
    this.knownMinigameUnlocks = new Set(this.collectionEntries().map(entry => entry.id));
    this.minigameAttempt = null;
    const saved=loadSection(campaignStorage,this.campaignRecordScope);
    const start=saved && (saved.progress.offset<campaignStageCount || saved.pendingStory) ? saved : sectionStart();
    this.applySection(start);
    this.lastBeat = 0;
    this.stampSheet = null;
    this.stageMisses = 0;
    this.recovery = 0;
    this.startPlayTelemetry(0);
    if(start.pendingStory) {
      this.mode='campaign';
      this.setData({action:'',showChoices:false,showBinding:false,accountAvailable:false});
      this.openSectionStory(time);
      return;
    }
    this.enterCampaignStage(time);
    this.recordCampaignHistory();
  },

  cancelChallengeExpiry() {
    if (this.challengeExpiry != null) clearTimeout(this.challengeExpiry);
    this.challengeExpiry = null;
  },

  refreshChallenge() {
    this.cancelChallengeExpiry();
    if (!this.challengeReceipt || this.phase !== 'sprintResult') return;
    const current = this.visible && this.weeklyOutcomeOwner === sessionStamp(gameClient.session());
    const label = current && resultChallengeLabel(this.challengeReceipt);
    this.setData({ right: label || this.cloudMessage });
    if (!label) return;
    // A bound result can remain static across midnight. Recheck once at the
    // boundary and again on returning from the background or help.
    const delay = Math.max(1, Date.parse(this.challengeReceipt.weekly.end) - Date.now());
    this.challengeExpiry = setTimeout(() => {
      if (this.unloaded || !this.visible || this.phase !== 'sprintResult') return;
      this.refreshChallenge();
      if (this.context) this.paint(now());
    }, delay);
  },

  refreshResultActions(time = now(), resetSelection = false) {
    if (this.phase !== 'sprintResult') return;
    this.refreshChallenge();
    const checking = !this.offline && this.accountAccessBlocked();
    const showBinding = !this.offline && !checking && !gameClient.session();
    const showChoices = this.offline || showBinding;
    const reset = resetSelection || showChoices !== this.data.showChoices;
    if (reset) this.phaseAt = time;
    this.setData({ showBinding, showChoices,
      secondaryLabel: this.offline ? '绑定微信' : showBinding ? '扫码绑定微信' : '',
      secondaryAction: this.offline ? 'bind-disabled' : showBinding ? 'bind' : '',
      secondaryDisabled: this.offline, accountAvailable: !this.offline && !checking,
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
    const entry = this.data.showBinding ? '?entry=bind' : this.data.secondaryAction === 'upgrade' ? '?entry=upgrade' : '';
    wx.navigateTo({ url: `/pages/account/index${entry}` });
  },

  openTelemetrySettings() {
    if (!this.visible || this.unloaded || !this.context || this.phase !== 'ready' || this.entering
      || this.data.introImage || this.data.networkTitle) return;
    this.cancelExitIntent();
    this.cancelMenuInput();
    wx.navigateTo({ url: '/pages/account/index?entry=telemetry' });
  },

  async startSprint(time) {
    if (this.entering || this.data.introImage || this.data.networkTitle) return;
    if (!this.canStartChallenge()) { this.showHome(time); return; }
    this.cancelExitIntent();
    this.cancelWeeklyWelcome();
    this.cancelChallengeExpiry();
    this.announcer.cancel();
    this.challengeReceipt = null;
    this.weeklyOutcome = null;
    this.weeklyOutcomeOwner = '';
    this.weeklyOutcomeAnnounced = false;
    this.campaignOwner = null;
    const current = this.offline || this.deviceRecovery ? null : gameClient.session();
    this.cancelDeviceRecovery();
    const owner = sessionStamp(current);
    this.resultSerial = (this.resultSerial || 0) + 1;
    const started = current && this.scores.beginPrepared(freshScore());
    this.cloudMessage = started ? '本局计入排行榜'
      : this.offline || current ? '本局仅保存本地' : '未绑定 · 本地分';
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
    this.startPlayTelemetry(1);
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

  enterCampaignStage(time,manualRetry=false) {
    this.cancelExitIntent();
    const previous = this.phase;
    this.mode = 'campaign';
    this.setData({ action: '', showBinding: false, showChoices: false, secondaryLabel: '', secondaryAction: '', accountAvailable: false });
    if (previous === 'ready') {
      this.lives = this.checkpoint.lives;
      this.scoring = { ...this.checkpoint.scoring };
      console.log('[signal] mode campaign');
    }
    if (this.checkpoint.offset === campaignStageCount) {
      this.showBoundary('campaignClear', time);
      this.paint(time);
      return;
    }
    this.campaignStage = campaignStages[this.checkpoint.offset];
    this.chapter = this.campaignStage.chapter;
    if (previous === 'ready' && this.checkpoint.offset === 0) {
      this.showScene(openingScenes, time, (endTime) => this.prepareRound(endTime));
    } else this.prepareRound(time,manualRetry);
  },

  applySection(section) {
    this.sectionCheckpoint=section;
    this.checkpoint={...section.progress,scoring:{...section.progress.scoring}};
    this.lives=START_LIVES;
    this.scoring={...section.progress.scoring};
    this.campaignMarks=section.marks.slice();
    this.clearMisses=section.misses.slice();
  },

  advanceCampaignResult(time, manual=false) {
    if (!this.lives) {
      if (!manual) return this.showBoundary('defeat',time);
      this.applySection(this.sectionCheckpoint || sectionStart());
      this.recovery=this.stageMisses=this.lastBeat=0;
      this.roundProps=this.openingCarry=null;
      this.returnGoal=null;
      return this.enterCampaignStage(time);
    }
    if (this.hit && this.checkpoint.offset%sectionLength===0) {
      this.sectionCheckpoint=sectionStart(this.checkpoint,this.campaignMarks,this.clearMisses,true);
      saveSection(campaignStorage,this.campaignRecordScope,this.sectionCheckpoint);
      return this.openSectionStory(time);
    }
    this.enterCampaignStage(time,manual && !this.hit);
  },

  openSectionStory(time) {
    const section=this.sectionCheckpoint;
    const scenes=campaignStories[section.progress.offset/sectionLength-1];
    this.roundProps=this.openingCarry=null;
    this.resultContact=null;
    this.pendingCollectionReward=this.minigameAttempt=null;
    this.setData({galleryVisible:false,action:'',showChoices:false});
    this.showScene(scenes,time,end=>{
      const complete=sectionStart(section.progress,section.marks,section.misses);
      saveSection(campaignStorage,this.campaignRecordScope,complete);
      this.applySection(complete);
      this.recovery=this.stageMisses=this.lastBeat=0;
      if(this.checkpoint.offset===campaignStageCount) this.telemetryNaturallyEnded=true;
      this.enterCampaignStage(end);
    });
  },

  showScene(scenes, time, proceed) {
    // Session-local familiarity only. It never advances a checkpoint.
    this.storySequence = scenes;
    const seen = this.seenStories.has(scenes);
    if (this.keyHeld && this.inputCode) {
      this.storyContact = { source:this.inputCode, time };
      this.storyKeys.add(this.inputCode);
    }
    if (seen && scenes === openingScenes) return proceed(time);
    this.scenes = seen ? scenes.slice(-1) : [...scenes];
    this.afterScenes = proceed;
    this.advanceScene(time);
    this.queueFrame();
  },

  continueStory(time = now()) {
    if (!this.visible || this.unloaded || this.phase !== 'story') return;
    if (this.storySequence === openingScenes) this.scenes.length = 0;
    else if (!campaignStories.includes(this.storySequence)) return;
    else if (!this.data.storyContinue) this.scenes = this.scenes.slice(-1);
    this.advanceScene(time);
  },

  // A single temple contact can report touch, GlobalHook and a delayed
  // Enter. Consume aliases and releases here, without selecting the input
  // channel for the next game or blocking a fresh press on the same channel.
  storyTail(source,time) {
    const last = this.storyContact;
    if (!last || time-last.time >= introContactTail) return false;
    if (source === 'Enter' && last.enterReleased) return false;
    return source === 'Backspace' || (source !== last.source &&
      (source === 'Enter' || time-last.time < helpExitTailDuration));
  },

  handleStoryKey(event,released) {
    const code = event.code;
    if (!['Enter','GlobalHook','Backspace'].includes(code)) return false;
    const time = now();
    const tail = this.storyTail(code,time);
    // The canvas opening still supports double-tap help. Only the full-page
    // night market cards and a departing contact consume Backspace.
    if (code === 'Backspace' && !this.data.storyCard && !tail && !this.storyKeys.has(code)) return false;
    if (released) {
      const held = this.storyKeys.delete(code);
      if (!held && this.phase !== 'story' && !tail) return false;
      if (tail && code === 'Enter') this.storyContact.enterReleased = true;
      if (code === this.inputCode) this.keyHeld = false;
      event.preventDefault();
      return true;
    }
    const held = this.storyKeys.has(code);
    if (this.phase !== 'story' && !tail && !held) return false;
    event.preventDefault();
    this.storyKeys.add(code);
    if (!this.visible || this.unloaded || event.repeat || held || tail || code === 'Backspace') return true;
    this.storyContact = { source:code, time };
    this.playPress(time);
    return true;
  },

  pressStoryCard() {
    const time = now();
    if (!this.visible || this.phase !== 'story' || this.storyTail('touch',time)) return;
    this.storyContact = { source:'touch', time };
    this.playPress(time);
  },

  advanceScene(time) {
    const scene = this.scenes.shift();
    if (!scene) {
      const proceed = this.afterScenes;
      this.afterScenes = null;
      this.seenStories.add(this.storySequence);
      this.setData({ storyCard: null, storyContinue: false, storyProgress:'' });
      proceed(time);
      return;
    }
    this.scene = scene;
    this.phase = 'story';
    this.phaseAt = time;
    this.syncMusic();
    const total = this.storySequence.length;
    const position = (total-this.scenes.length) + '/' + total;
    this.setData({
      storyCard: scene.image ? scene : null,
      storyContinue: !!scene.waitForInput,
      storyProgress: position,
      title: scene.title,
      prompt: scene.line,
      left: (scene.image ? '剧情 ' : '开场 ') + position,
      right: scene.image ? '' : '单击跳过',
      hearts: lifeHearts(this.lives, this.mode === 'sprint' ? sprint.lives : START_LIVES),
      pose: scene.id === 'push' ? 'avatar-run' : 'avatar-portrait',
    });
    if (!scene.image) this.playTone('start');
    this.paint(time);
    console.log(`[signal] story ${scene.id}`);
  },

  showsGameAvatar() {
    return Boolean((this.game?.endless || this.game?.campaignMotor) && this.roundState
      && (['cue', 'playing', 'endlessExit', 'help', 'result', 'defeat'].includes(this.phase)
        || (this.mode === 'minigame' && this.phase === 'campaignClear')));
  },

  prepareRound(time,manualRetry=false) {
    this.resultContact = null;
    this.cueElapsed = null;
    this.playElapsed = null;
    this.telemetryAttempt = null;
    this.practice = null;
    this.replay = null;
    this.replayOffset = null;
    this.replayAdvice = null;
    this.replaySeen = null;
    const short = this.mode === 'sprint';
    const stage = short ? this.chapter.stages[this.roundIndex]
      : this.mode === 'minigame' ? this.minigameStage : this.campaignStage;
    this.game = stage.game;
    this.avatarSprite.clear();
    this.isBoss = short && this.game === this.chapter.boss;
    const { speed = 1, ...profile } = short ? sprintBlockProfile(this.sprintBlockIndex, stage)
      : campaignProfile(stage);
    if(this.mode==='campaign' && this.game.campaignTier!=null && !this.game.campaignMotor)
      profile.duration=campaignDuration(stage,this.stageMisses,this.recovery);
    const draw = () => {
      const roundSeed = randomRoundSeed();
      return createRoundState(this.game,roundRandom(this.game.id,roundSeed),{...profile,roundSeed});
    };
    const ordinary = this.mode === 'campaign' && !this.game.campaignMotor;
    const variant = this.game.campaignTier != null;
    const sampleGame=variant && this.game.replayVariant
      ? {...this.game, id:this.game.id+'-tier-'+this.game.campaignTier} : this.game;
    const recent = ordinary && (!this.stageMisses || variant) ? this.clearedLayouts.get(sampleGame.id) : null;
    this.roundState = returningLayout(sampleGame,recent,draw(),draw);
    this.roundProps = this.mode==='campaign' && this.openingCarry?.id===this.game.id ? this.openingCarry.props : null;
    if (this.roundProps) Object.assign(this.roundState,this.roundProps);
    // Local to this question. Count every play contact, but bound the
    // timing comparison even if a player drums on the temple.
    this.exampleHistory = ordinary ? {count:0, taps:[]} : null;
    this.currentLayout = ordinary ? layoutSample(sampleGame,this.roundState) : null;
    this.layoutGameId=sampleGame.id;
    // The two endless rounds separate the weeks. Only carry extra time
    // between ordinary stages, never a retry count or a solution marker.
    if (this.game.endless || this.game.campaignMotor) this.recovery = 0;
    // Keep the simulation clock used by the games and shorten real play time.
    this.duration = this.mode === 'campaign' ? campaignDuration(stage, this.stageMisses, this.recovery, this.roundState)
      : profile.duration / speed;
    this.roundFeedback = createRoundFeedback(this.game, this.duration, name => this.playTone(name));
    this.precisionNote = null;
    this.showAdvice = this.introduceReview = false;
    this.tappedAt = null;
    this.ignoredTap = false;
    if(ordinary) this.checkReturnOwner();
    this.returnGoal = ordinary ? returnTarget(this.returnBook?.rows,this.checkpoint.offset+1,this.game) : null;
    this.beatSupport = ordinary && !variant ? retrySupport(this.game,this.roundState,this.stageMisses,this.lastBeat,this.duration) : null;
    this.openingGuide = ordinary && !variant ? extendGuide(this.game,this.roundState,
      openingGuide(this.game,this.roundState,this.stageMisses),0,this.stageMisses,this.duration) : null;
    const campaignInstruction = variant ? null : stage.instruction;
    this.instruction = campaignInstruction || roundInstruction(this.game, this.roundState);
    if (short && !this.sprintCue) this.sprintCue = createSprintCueState();
    if (ordinary && !this.lastInstructions) this.lastInstructions = new Map();
    const briefing = ordinary ? campaignBriefing(this.game.id,this.instruction,
      this.lastInstructions.get(this.game.id),this.openingGuide) : null;
    const last=ordinary && this.returnBook?.clears.get(this.game.id);
    const familiar=last?.clean && last.instruction===this.instruction && !this.stageMisses && !this.openingGuide;
    const cue = ordinary && !variant ? glassesBriefing(briefing,this.game,this.instruction,this.scoring.combo,this.recovery,familiar) : null;
    this.objectOnly = !!(cue?.objectLed && last.perfect);
    // Each market stall shows its own finish. Keep coaching on retries and after help.
    this.quietFinish = ordinary && !variant && !this.stageMisses && this.game.id.startsWith('w2-');
    this.openingAction = ordinary && !variant ? openingAction(this.game,this.roundState,this.instruction) : null;
    if(ordinary && !variant && !this.openingAction && !this.objectOnly && !this.openingGuide)
      this.openingAction=litOpening(this.game,this.roundState);
    this.startHint = this.openingAction && this.game.hint(0,this.roundState);
    // A mastered, self-explanatory pose can lead straight into motion.
    // Keep a short input buffer so a trailing press cannot answer it.
    this.quietOpening = this.objectOnly && !this.openingAction &&
      (!this.game.objectLed || !!this.game.objectLed(0,this.roundState));
    // A requested retry can flow straight back into the same timing
    // rule. Keep the full preview for a changed task, memory, coaching,
    // or a first action that is already playable during reading.
    this.firstRule=ordinary && !variant && !this.openingAction && !this.openingGuide &&
      steadyRule(this.game,this.roundState,0,this.game.hint?.(0,this.roundState));
    const repeatRule=this.firstRule && this.stageMisses===1 && briefing.duration===520 &&
      !this.game.id.startsWith('iq-');
    this.fastRetry=!!(manualRetry && repeatRule);
    this.continuousCue=!!(cue?.continuous || this.firstRule);
    this.cueInstruction = this.firstRule
      ? (cue.continuous || repeatRule ? this.firstRule : layoutRule(this.game.id,this.roundState,this.firstRule,this.instruction))
      : cue?.text || this.instruction;
    this.cueDuration = short ? sprintCueDuration(this.sprintCue, this.sprintBlockIndex, this.roundIndex, this.game, profile)
      : this.game.endless || this.game.campaignMotor ? 1200
        : variant ? (this.stageMisses ? 850 : 1250) : this.quietOpening ? 160 : this.fastRetry ? 240 : cue.duration;
    this.phase = 'cue';
    this.phaseAt = time;
    this.syncMusic();
    const pace = this.recovery >= 20 ? '稍慢一点' : '渐回原速';
    const cueTitle = !ordinary ? this.game.title : briefing.notice ? briefing.notice + ' · 单击开玩' : this.openingGuide ? '准备 · ' + guideLabel(this.game,this.roundState,this.openingGuide,0,null,true)
      : this.stageMisses ? '准备 · 放慢节奏' : this.recovery ? pace + ' · ' + this.game.title : '准备 · ' + this.game.title + ' · 单击开玩';
    this.updateHud(cueTitle, this.instruction, 'avatar-run');
    this.playTone('start');
    this.paint(time);
    if (this.showsGameAvatar()) this.avatarSprite.load().catch(() => {});
    console.log(`[signal] cue ${this.game.id}`);
    this.queueFrame();
  },

  beginPlay(time) {
    this.playElapsed = 0;
    this.restSaved = 0;
    this.hintProgress = null;
    this.phase = 'playing';
    this.phaseAt = time;
    this.startAttemptTelemetry();
    if (this.mode === 'campaign' && !this.game.endless) this.lastInstructions?.set(this.game.id,this.instruction);
    this.markMinigamePlayed();
    if (this.game.endless) this.replay = createEndlessReplay(this.game,this.roundState);
    this.roundFeedback?.update(0, this.roundState);
    this.syncMusic();
    // Keep the detailed goal in the round model for review. Live play
    // draws only the action that matches the visible pose.
    const challenge = this.mode === 'campaign' && this.scoring?.combo >= 3 && this.game.precisionTip;
    const title = guideLabel(this.game,this.roundState,this.openingGuide,0,null) || (challenge ? '精准 · ' + challenge : this.game.title);
    this.updateHud(title, this.instruction, 'avatar-small');
    if (this.game.endless) this.updateEndlessTarget();
    console.log(`[signal] round ${this.game.id} ${this.duration} ${JSON.stringify(this.roundState)}`);
  },

  startPlayTelemetry(mode) {
    this.telemetryAttempt = null;
    this.telemetryAttemptNumber = 0;
    this.telemetryNaturallyEnded = false;
    this.telemetry?.start(mode);
  },

  startAttemptTelemetry() {
    if (!this.telemetry?.enabled()) return;
    const number = ++this.telemetryAttemptNumber;
    const stage = this.mode === 'sprint' ? this.sprintBlockIndex * sprint.rounds.length + this.roundIndex + 1
      : this.mode === 'campaign' ? this.checkpoint.offset + 1
      : Math.max(1, campaignStages.findIndex(entry => entry.game.id === this.game.id) + 1);
    const difficulty = this.mode === 'sprint' ? this.chapter.stages[this.roundIndex].difficulty : this.roundState.tier;
    const retry = this.mode === 'campaign' ? Math.min(65535, (this.stageMisses || 0) + 1) : 1;
    this.telemetryAttempt = { number, clicks: 0, firstDs: -1, finished: false };
    this.telemetry.event([1, number, this.game.id, stage, difficulty, retry, this.roundState.roundSeed]);
    this.telemetry.checkpoint();
  },

  finishAttemptTelemetry(outcome, elapsed) {
    const attempt = this.telemetryAttempt;
    if (!attempt || attempt.finished) return;
    attempt.finished = true;
    const metric = this.game.endless ? minigameById(this.game.id)?.recordScore(this.roundState) || 0 : 0;
    const duration = this.game.endless ? elapsed : Math.min(this.duration, elapsed);
    const activeDs = telemetryDeciseconds(Math.max(0,duration-(this.restSaved||0)));
    this.telemetry.event([2, attempt.number, outcome, activeDs, attempt.clicks,
      Math.min(attempt.firstDs, activeDs), Math.min(2147483647, metric)]);
    this.telemetry.checkpoint();
  },

  finishPlayTelemetry(reason, time) {
    if (this.telemetryAttempt && !this.telemetryAttempt.finished) {
      let active = 0;
      if (this.phase === 'playing') {
        const stop = this.hiddenAt ?? time;
        this.syncPlayClock(stop, true);
        active = stop - this.phaseAt;
      } else if (this.phase === 'help' && this.helpReturn?.phase === 'playing') {
        active = this.helpReturn.openedAt - this.helpReturn.phaseAt;
      } else if (this.phase === 'endlessExit') active = this.endlessReturn?.elapsed ?? 0;
      this.finishAttemptTelemetry(3, active);
    }
    this.telemetry?.finish(this.telemetryNaturallyEnded ? 0 : reason);
    this.telemetryAttempt = null;
    this.telemetryNaturallyEnded = false;
  },

  syncMusic() {
    this.syncStarTone();
    this.syncTrack();
  },

  syncTrack() {
    const quiet = this.atEnding() || ['help', 'endlessExit'].includes(this.phase)
      || (this.phase === 'playing' && (this.starTone || memoryAudio(this.game,this.roundState)));
    const track = musicTrackForState(this);
    const options = { ducked: Boolean(quiet) };
    if (this.mode === 'sprint' && track !== 'menu' && track !== 'result') {
      const block = (this.sprintBlockIndex ?? 0) + Number(track === 'clear');
      const rate = sprintBlockSpeed(block);
      if (rate !== 1) options.rate = rate;
    }
    this.music.setTrack(track, options);
  },

  syncStarTone() {
    const state = this.roundState;
    const part = this.phase === 'playing' ? this.game?.starPart?.(state) : null;
    const name = part == null ? null : 'star' + part;
    if (name === (this.starTone || null) && (!name || this.starDeadline === state.starUntil)) return;
    try { this.sounds?.[this.starTone]?.stop(); } catch {}
    const changedMix = Boolean(this.starTone) !== Boolean(name);
    this.starTone = name;
    if (changedMix) this.syncTrack();
    if (name) {
      this.starDeadline = state.starUntil;
      this.playTone(name);
    }
  },

  stopTones() {
    this.starTone = null;
    for (const sound of Object.values(this.sounds || {})) {
      try { sound.stop(); } catch {}
    }
  },

  playTone(kind) {
    if (typeof Sound !== 'function' || !toneAssets[kind]) return;
    try {
      if (!this.sounds[kind]) {
        this.sounds[kind] = new Sound(toneAssets[kind]);
        this.sounds[kind].volume = kind === 'beat' ? 0.14 :
          ['low', 'high', 'perfect', 'streak'].includes(kind) ? 0.32 : 0.24;
      }
      this.sounds[kind].play()?.catch?.(() => {});
    } catch (error) {
      console.warn('[signal] sound unavailable', String(error));
    }
  },

  updateHud(title, prompt, pose) {
    const chain = this.scoring?.combo > 1 ? ` · ${this.scoring.combo} 连中` : '';
    if (this.mode === 'sprint') {
      const progress = this.isBoss ? '验收' : `${this.roundIndex + 1}/${this.order.length - 1}`;
      const { lap, stage } = sprintBlockProgress(this.sprintBlockIndex);
      const difficulty = this.chapter.stages[this.roundIndex].difficulty + 1;
      const label = paceLabel(this.sprintDelta);
      this.setData({
        title, prompt, pose,
        left: `${lap}轮${stage}关 · ${progress} · ${difficulty}档`,
        hearts: lifeHearts(this.lives, sprint.lives),
        right: `${this.scoring.points} 分${label ? ` · ${label}` : chain}`,
      });
      return;
    }
    if (this.mode === 'minigame') {
      const same = this.sameMinigameOwner(this.minigameDataOwner);
      const best = same ? this.minigames.localEntries(this.minigameDataOwner).find(entry => entry.id === this.game.id)?.bestScore : null;
      const right = !same ? '独立挑战' : best == null ? '首次挑战' : '最佳 ' + best + ' ' + this.minigameStage.scoreUnit;
      this.setData({ title, prompt, pose, left: '长按暂停', hearts: [], right });
      return;
    }
    if (this.game.endless) {
      this.setData({ title, prompt, pose, left: `第 ${this.checkpoint.offset + 1}/${campaignStageCount} 关 · 无限`,
        hearts: [], right: this.endlessHint() });
      return;
    }
    const offset = this.checkpoint.offset - (this.phase === 'result' && this.hit ? 1 : 0);
    this.setData({
      title,
      prompt,
      left: `第 ${offset + 1}/${campaignStageCount} 关`,
      hearts: lifeHearts(this.lives, START_LIVES),
      right: `${this.scoring.points} 分${chain}`,
      pose,
    });
  },

  finishRound(hit, time, failure = 0) {
    if (this.mode === 'minigame') {
      this.finishAttemptTelemetry(hit ? 1 : failure, time - this.phaseAt);
      if (failure !== 3) {
        // Delay closing the play until the result is dismissed so replays can be linked to it.
        this.telemetryNaturallyEnded = true;
      }
      this.cancelEndlessInput();
      if (!this.roundState?.ended) this.replay = null;
      this.recordMinigameScore();
      this.hit = hit;
      this.showBoundary('campaignClear', time);
      this.paint(time);
      this.queueFrame();
      this.telemetry?.flush();
      return;
    }
    this.hit = hit;
    this.finalProgress = Math.min(1, (time - this.phaseAt) / this.duration);
    this.resultDuration = hit ? (this.mode === 'sprint' ? 360 : campaignWinTime) : failureTime;
    if (!hit) this.failureHint = this.game.retryHint?.(this.roundState, this.finalProgress) || this.game.tip || this.instruction;
    if (this.mode === 'campaign') {
      if(this.game.campaignMotor) {
        this.recordMinigameScore();
        this.pendingCollectionReward=null;
      }
      this.checkReturnOwner();
      if (!hit) this.returnGoal = null;
      if (hit) {
        rememberLayout(this.clearedLayouts,this.layoutGameId || this.game.id,this.currentLayout);
        this.clearMisses[this.checkpoint.offset] = this.stageMisses || 0;
        this.recovery = nextRecovery(this.stageMisses, this.recovery);
      }
      this.lastBeat = hit || this.game.campaignTier!=null ? 0 : missedBeat(this.game,this.roundState);
      this.stageMisses = hit ? 0 : (this.stageMisses || 0) + 1;
      // Leave enough time to read the actual correction before the next attempt.
      if (!hit) this.resultDuration = Math.min(2800, Math.max(failureTime, 550 + this.failureHint.length * 85));
    }
    let title = this.isBoss ? '大关未过' : '翻车！';
    let gained = 0, perfect = false;
    if (this.mode === 'campaign' && !hit) title = this.lives > 1
      ? '翻车！单击重试 · 双击复盘' : '生命用完 · 重开本段';
    if (hit) {
      perfect = !this.isBoss && Boolean(this.game.perfect?.(this.finalProgress, this.roundState));
      if (!perfect && this.mode === 'campaign') {
        this.precisionNote = this.game.precisionReview?.(this.finalProgress, this.roundState);
      }
      const reward = scoreWin(this.scoring, { boss: this.isBoss, perfect });
      this.scoring = reward.state;
      gained = reward.gained;
      title = perfect ? `精准 +${gained} 分` : `+${gained} 分`;
      if (this.mode === 'campaign') {
        const offset = this.checkpoint.offset;
        this.campaignMarks[offset] = perfect;
        const carry=this.game.carryState?.(this.roundState) || this.roundState;
        const props = nextOpening(this.game.id,carry,perfect);
        this.openingCarry = props ? {id:campaignStages[offset+1]?.game.id,props} : null;
        this.returnGoal = improved(this.returnGoal, perfect, this.clearMisses[offset]);
        if (perfect) {
          const sheet = sectionSheet(offset+1, this.campaignMarks);
          title = '精准章 ' + sheet.count + '/' + sheet.total + ' · +' + gained + ' 分';
        }
        if (this.precisionNote) title += ' · ' + this.precisionNote;
        // Once a player is clearing rounds steadily, let the joke land
        // and keep optional precision coaching in the double-tap review.
        const clears=this.returnBook?.clears;
        const last=clears?.get(this.game.id);
        const clean=!this.clearMisses[offset];
        const note=last?.instruction===this.instruction ? last.note : null;
        clears?.set(this.game.id,{instruction:this.instruction,clean,perfect,note});
        this.adviceAt=null;
        const repeated=clean && !this.recovery && note===this.precisionNote;
        this.showAdvice=!!this.precisionNote && !repeated && (this.scoring.combo<3 || this.recovery>0);
        this.introduceReview=!!this.precisionNote && !this.showAdvice && !this.taughtReview;
        const reading=this.returnGoal || this.introduceReview ? 1200 : 0;
        this.resultDuration=Math.max(reading,campaignResultTime(this.game,this.showAdvice?this.precisionNote:null));
      }
    } else {
      this.lives--;
      this.scoring = scoreLoss(this.scoring);
    }
    this.finishAttemptTelemetry(hit ? (perfect ? 2 : 1) : failure, time - this.phaseAt);
    if (this.mode === 'campaign' && hit) {
      this.saveCheckpoint();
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
      !hit ? this.failureHint : this.mode === 'campaign'
        ? this.game.campaignWinLine?.(this.roundState,perfect) ??
          campaignWinLine(this.game,this.game.carryState?.(this.roundState)||this.roundState,perfect)
        : this.game.winLine,
      hit ? 'avatar-win' : 'avatar-lose',
    );
    if (this.roundFeedback) this.roundFeedback.finish(hit, perfect, this.scoring.combo);
    else this.playTone(hit ? 'win' : 'lose');
    this.paint(time);
    console.log(`[signal] result ${this.game.id} ${hit ? 'win' : 'lose'} ${this.lives}`);
    console.log(`[signal] score ${this.scoring.points} ${this.scoring.combo} ${gained}`);
    if (this.mode === 'sprint') {
      console.log(`[signal] split ${this.game.id} ${this.scoring.points} ${this.sprintDelta ?? 'none'}`);
    }
  },

  saveCheckpoint() {
    this.checkpoint = { ...this.checkpoint, offset: this.checkpoint.offset + 1, lives: this.lives,
      score: this.scoring.points, scoring: { ...this.scoring } };
    this.recordCampaignHistory();
  },

  endBlock(time) {
    if (this.isBoss && this.hit) this.celebrate(time);
    else this.showSprintResult(time, this.isBoss ? 'bossFailed' : 'defeat');
  },

  celebrate(time) {
    this.phase = 'celebrate';
    this.phaseAt = time;
    this.syncMusic();
    const progress = sprintBlockProgress(this.sprintBlockIndex);
    this.setData({
      title: `${progress.lap}轮${progress.stage}关通关 · 加速至 ${sprintBlockSpeed(this.sprintBlockIndex + 1).toFixed(2)} 倍`,
      prompt: this.game.winLine,
      left: '▶ 动画 · 无需操作',
      right: `${this.scoring.points} 分`,
      hearts: lifeHearts(this.lives, sprint.lives),
      pose: `avatar-celebrate avatar-${this.chapter.motion}`,
    });
    this.telemetry?.flush();
  },

  submitSprintResult() {
    const run = this.scores.active();
    if (run) {
      const owner = sessionStamp(gameClient.session());
      const serial = this.resultSerial;
      this.cloudMessage = '正在上传本局…';
      return this.scores.finish(this.scoring).then(result => {
        if (this.unloaded || owner !== sessionStamp(gameClient.session()) || serial !== this.resultSerial) return;
        this.headerRankDirty = true;
        this.refreshHeaderRank();
        this.weeklyOutcome = result;
        this.weeklyOutcomeOwner = owner;
        const ranked = typeof result?.rank === 'number' && Number.isSafeInteger(result.rank) && result.rank > 0;
        const matched = owner && run.runId && result?.runId === run.runId;
        this.challengeReceipt = matched && result.challenge ? result : null;
        const saved = matched && result.cartridgeSaved === true;
        this.cloudMessage = saved ? `小程序看周卡带${ranked ? ' · 总榜' + result.rank : ''}`
          : result ? ranked ? `本局上榜 #${result.rank}` : '本局已记录' : '本地分';
        if (this.phase === 'sprintResult') {
          if (this.challengeReceipt) this.refreshChallenge();
          else this.setData({ right: this.cloudMessage });
          this.announceWeeklyResult();
          // A static result has no animation frame. An unchanged rank may not repaint it either.
          if (this.visible && this.context) {
            try { this.paint(now()); } catch { /* A display failure must not mark a saved result pending. */ }
          }
        }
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

  preloadSprintReplay() {
    if (this.visible && !this.unloaded && this.phase === 'sprintResult' && !this.offline
      && campaignBound(gameClient.session()) && !gameClient.pending?.()) this.scores.preload().catch(() => {});
  },

  showSprintResult(time, outcome) {
    this.finishPlayTelemetry(0, time);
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
    const settlement = this.submitSprintResult();
    this.telemetry?.flush();
    if (settlement) settlement.then(() => this.preloadSprintReplay());
    else this.preloadSprintReplay();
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
    const cleared = mode === 'campaignClear';
    this.stampSheet = cleared && this.mode === 'campaign'
      ? sectionSheet(this.checkpoint.offset, this.campaignMarks) : null;
    if (this.stampSheet) {
      this.checkReturnOwner();
      const sheet=this.stampSheet, rows=this.returnBook?.rows;
      sheet.recap=sectionRecap(sheet,this.clearMisses);
      const snapshot=rows && ticketSnapshot(sheet,this.clearMisses);
      if(snapshot) {
        if(rows[sheet.marks[0].number]) Object.assign(sheet.recap,compareTicket(rows,sheet,this.clearMisses));
        Object.assign(rows,snapshot);
      }
    }
    // Leave the score line free for record updates, including late sync.
    // A voluntary exit has no collision and keeps the full celebration.
    const lesson = cleared && this.game?.endHint?.(this.roundState);
    const gallery = this.mode === 'minigame';
    const nextWeek = cleared && this.canContinueCampaign();
    const heading = gallery ? '挑战结束' : nextWeek ? '下一段开启' : '120 关通关 · 码鸭下班！';
    const shortHeading = gallery ? '挑战结束' : nextWeek ? '下一段开启' : '三轮通关';
    this.setData({
      title: !cleared ? '挑战中断' : lesson ? shortHeading + ' · ' + lesson : heading,
      prompt: cleared ? gallery ? this.minigameSummary() : '三轮订单全部签收' : this.failureHint,
      pose: cleared ? 'avatar-win' : 'avatar-lose',
      right: cleared ? this.pendingCollectionReward ? '单击查看收集奖励'
        : this.canContinueCampaign() ? '单击继续战役' : this.mode === 'minigame' ? '单击返回收集' : '单击返回首页' : '单击重开本段',
      left: this.mode === 'minigame' ? '小游戏 · 独立纪录' : cleared
        ? '精准 ' + this.scoring.perfects + ' 关 · 最长 ' + this.scoring.maxCombo + ' 连中'
        : campaignRecordLabel(this.checkpoint),
      hearts: cleared ? [] : lifeHearts(this.lives, START_LIVES),
      helpSingleHint: '',
    });
    console.log(`[signal] ended ${mode}`);
  },

  update(time) {
    const elapsed = time - this.phaseAt;
    // Let an in-flight reward press finish on its own screen.
    if (this.phase === 'collectionReward' && this.canContinueCampaign() && elapsed >= 1800
        && !this.endlessChoice && !this.endlessExitKey) {
      this.leaveEndlessRound(time);
    } else if (this.phase === 'story' && !this.scene.waitForInput && elapsed >= this.scene.ms) {
      this.advanceScene(time);
    } else if (this.phase === 'cue' && time >= this.phaseAt + this.cueDuration) {
      this.beginPlay(time);
    } else if (this.phase === 'playing') {
      this.playElapsed = elapsed;
      const progress = elapsed / this.duration;
      const { hint, verdict } = updateRound(this.game, progress, this.roundState);
      // Reuse the simulation hint on normal frames. A new contact invalidates
      // it even when the press and the previous paint share a timestamp.
      this.hintProgress = progress;
      this.frameHint = hint;
      if (!verdict && this.openingGuide) {
        const old=this.openingGuide;
        if (!guideVisible(old,progress,this.tappedAt)) {
          const next=old.repeat ? renewGuide(this.game,this.roundState,old,progress) : old.remaining ? old : null;
          this.openingGuide=extendGuide(this.game,this.roundState,next,progress,this.stageMisses,this.duration);
        }
        const title=guideLabel(this.game,this.roundState,this.openingGuide,progress,this.tappedAt) || this.game.title;
        if (this.data.title !== title) this.setData({ title });
      }
      this.replay?.capture(this.roundState);
      this.roundFeedback?.update(progress, this.roundState, verdict);
      if (this.game.endless && !verdict) this.updateEndlessTarget();
      this.syncStarTone();
      if (hint && hint !== this.data.prompt && (this.mode !== 'campaign' || !this.campaignStage.instruction)) {
        this.setData({ prompt: hint });
      }
      if (verdict) {
        const timedOut = !this.game.endless && !this.game.finishAt && progress >= 1;
        this.finishRound(verdict === 'win', time, timedOut ? 4 : 0);
      }
    } else if (this.phase === 'result' && time < this.resultDeadline()) {
      this.roundFeedback?.resultFrame(elapsed);
    } else if (this.phase === 'defeat' && this.resultContact && time >= this.resultContact.until) {
      const retry=this.resultContact.skip;
      this.resultContact=null;
      if(retry) this.advanceCampaignResult(time,true);
    } else if (this.phase === 'result') {
      const skip=this.resultContact?.skip;
      this.resultContact = null;
      if (this.mode === 'campaign') {
        this.advanceCampaignResult(time,!!skip);
      } else if (!this.lives || this.isBoss || this.roundIndex + 1 === this.order.length) this.endBlock(time);
      else {
        this.roundIndex++;
        this.prepareRound(time);
      }
    } else if (this.phase === 'celebrate' && elapsed >= celebrationTime) {
      this.enterSprintBlock(this.sprintBlockIndex + 1, time);
    }
  },

  // Only compensate while waiting for a live play frame. Explicit simulation
  // steps, ranked clocks, gesture durations and result timers keep their time.
  // Store elapsed play time so help and background offsets are applied once.
  syncPlayClock(time, hold) {
    if (this.frame == null || this.phase !== 'playing' || !Number.isFinite(this.playElapsed) || !this.visible || this.unloaded
      || (this.mode !== 'campaign' && this.mode !== 'minigame')) return;
    const gap = time - this.phaseAt - this.playElapsed;
    let step = playableStep(gap,hold);
    // Advance idle time only on a displayed frame. Pause, background
    // and input callbacks may inspect the same instant more than once.
    if(!hold && this.mode==='campaign' && (this.game.restWindow ||
      (this.game.campaignTier==null && (this.game.id==='iq-03' || this.game.id==='reality-02')))) {
      const extra=restBoost(this.roundState,this.duration,this.playElapsed,step,this.game);
      this.restSaved+=extra;
      step+=extra;
    }
    if (step !== gap) this.phaseAt = time - (this.playElapsed + step);
  },

  queueFrame() {
    const choosing = ['ready', 'sprintResult', 'endlessExit'].includes(this.phase) && this.data.showChoices && !this.data.secondaryDisabled;
    const stamping = this.phase === 'campaignClear' && this.stampSheet && now() - this.phaseAt < stampDuration;
    const rewarding = this.phase === 'collectionReward' && (this.canContinueCampaign() || now()-this.phaseAt < rewardDuration);
    const animating = stamping || rewarding || (this.phase==='defeat' && this.resultContact) || (this.practice && !this.practice.done) || (this.canReplay() && this.replayOffset != null) || ['story', 'cue', 'playing', 'result', 'celebrate', 'gallery'].includes(this.phase)
      && !this.data.storyContinue;
    const helping = this.phase === 'help';
    if (!this.visible || this.data.introImage || this.frame !== null
      || (!this.data.networkTitle && !choosing && !animating && !helping)) return;
    const frame = requestAnimationFrame(() => {
      // A cancelled callback may already be queued when help or hide runs.
      if (this.frame !== frame || !this.visible || this.unloaded) return;
      const time = now();
      this.syncPlayClock(time,false);
      this.frame = null;
      // Help can animate a separate example while the real result stays paused.
      if (this.phase !== 'help' && !this.data.networkTitle) this.update(time);
      this.paint(time);
      this.queueFrame();
    });
    this.frame = frame;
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
    if (this.data.introImage || this.data.storyCard) return;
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
    // Resume paints before the next animation callback is scheduled. Keep
    // that submitted pose as the reference for intervening layout redraws.
    if (this.phase === 'playing' && this.frame == null && Number.isFinite(this.playElapsed)
      && !this.data.networkTitle) this.playElapsed = time - this.phaseAt;
    if (this.visible && this.hudLayoutPending && this.hudLayoutFrame == null) {
      this.hudLayoutPending = false;
      this.hudLayoutFrame = requestAnimationFrame(() => {
        this.hudLayoutFrame = null;
        if (this.visible && this.context) this.paint(now());
      });
    }
  },

  paintGame(ctx, time) {
    if (this.practice) this.advancePractice(time);
    const playing = this.phase==='cue' || this.phase==='playing';
    const intro=this.phase==='story' && this.storySequence===openingScenes;
    const position=this.replayPosition(time);
    const replayTick=position?.tick;
    const reviewing=this.phase==='help' && this.helpReturn?.canExample;
    const paused=this.phase==='help' && this.helpReturn?.page ? this.helpReturn : null;
    const stopped=this.phase==='endlessExit';
    const ending=this.atEnding();
    const impact=this.mode==='minigame' && this.canReplay() && !this.practice && !position;
    const focus = (intro || playing || paused || stopped || reviewing || ending || this.practice || position || impact)
      ? playLayout(this.data.stageCanvasWidth,this.data.stageCanvasHeight) : null;
    let line, hideHint=false;
    ctx.save();
    ctx.translate(focus ? focus.left : this.data.boardLeft, focus ? focus.top : this.data.boardTop);
    const scale = focus ? focus.scale : this.data.boardScale;
    ctx.scale(scale,scale);
    let replayHud;
    if (replayTick == null) this.replayOffset = null;
    if (this.practice) {
      replayHud = this.practice.draw(ctx, this.data);
      line = replayHud.focus ?? replayHud.title;
      hideHint = !line;
      if (this.visible && this.practiceCue !== this.practice.cue) {
        this.practiceCue = this.practice.cue;
        if (this.practiceCue) this.playTone(this.practiceCue);
      }
    } else if (position) {
      const frame=position.example?this.replay.exampleFrame(replayTick):this.replay.frame(replayTick);
      this.game.draw(ctx,replayTick/120,frame,{avatar:null,focusPlay:true,...replayMark(position,frame,this.replayAdvice)});
      line=lessonLine(position,frame,this.replayAdvice,this.replay.end,this.replay.recentTap(replayTick));
    } else if (this.phase === 'help' && !paused) {
      const saved = this.helpReturn, diagram = saved?.diagram;
      if (saved?.example) {
        // Relative time excludes sleep. Two paints for one layout update
        // must not spend the same interval twice.
        const at = time - this.phaseAt;
        if (this.visible && at > saved.exampleAt) {
          saved.example.advance(at - saved.exampleAt);
          saved.exampleAt = at;
        }
        replayHud = saved.example.draw(ctx, this.data);
      }
      // Hold the punchline or correction without advancing the live result.
      else if (diagram?.ending != null) diagram.game.outcome(ctx, 1, diagram.state, diagram.ending, diagram.progress,
        { reducedMotion: true, resultMarked: reviewing, avatar: this.avatarSprite.current() });
      else if (diagram) diagram.game.draw(ctx, diagram.progress, diagram.state, { avatar: this.avatarSprite.current(), duration: diagram.duration });
      else symbol(ctx, null);
    } else if (this.phase === 'campaignClear' && this.mode==='minigame' && this.roundState?.ended) {
      // Leave the actual collision under its correction until replay starts.
      this.game.draw(ctx,this.roundState.tick/120,this.roundState,{reducedMotion:true,focusPlay:impact,lessonMark:impact?'quiet':null,avatar:this.avatarSprite.current()});
    } else if (this.phase === 'campaignClear' && this.stampSheet) {
      drawCampaignStamps(ctx, this.stampSheet.week, this.stampSheet.marks, Math.max(0, time - this.phaseAt), this.stampSheet.recap);
    } else if (this.phase === 'gallery') {
      const press = this.menuHold || this.menuPending;
      const held = press ? this.galleryEntries.findIndex(entry => entry.id === press.selection) : -1;
      const index = held >= 0 ? held :
        (this.galleryFirst + Math.floor(Math.max(0, time - this.phaseAt) / 2600)) % this.galleryEntries.length;
      this.galleryIndex = index;
      drawMinigameGallery(ctx, this.galleryEntries, index);
    } else if (this.phase === 'collectionReward') {
      drawCollectionReward(ctx, this.collectionRewardEntry, Math.max(0, time - this.phaseAt));
    } else if (this.data.action && !stopped) {
      const selection = this.endlessChoice || (this.data.showChoices
        ? this.data.secondaryDisabled ? { index: 0 } : switchScan(time - this.phaseAt)
        : null);
      drawAction(ctx, selection);
      if (selection && selection.index !== this.data.homeIndex) this.setData({ homeIndex: selection.index });
    } else if (playing || paused || stopped) {
      const preparing=(paused?.phase || this.phase)==='cue';
      const g=this.game, s=paused?paused.diagram.state:this.roundState;
      const variant=g.campaignTier!=null;
      // Avatar and HUD callbacks can redraw between simulation frames.
      // Never show a future pose, or treat a layout refresh as playable time.
      const betweenFrames=this.frame!=null && this.mode!=='sprint' && this.playElapsed!=null;
      const elapsed=stopped ? this.endlessReturn.elapsed : betweenFrames ? this.playElapsed : time-this.phaseAt;
      const progress = paused ? paused.diagram.progress : preparing ? 0 : Math.max(0, this.game.endless
        ? elapsed / this.duration : Math.min(1,elapsed / this.duration));
      if(preparing && !paused) this.cueElapsed=time-this.phaseAt;
      const preparingBoard=preparing && !this.openingAction && (this.mode==='campaign' || g.endless);
      // Use the same decision for the object's pose and its caption.
      if(this.objectOnly && !this.openingGuide) {
        if(this.phase==='cue') hideHint=this.quietOpening;
        else if(this.phase==='playing')
          hideHint=g.objectLed ? g.objectLed(progress,s) : this.tappedAt==null || !!g.handsOff?.(progress,s);
      }
      if(this.mode==='campaign' && this.phase==='playing' && this.quietFinish && !this.openingGuide && !s.catchCup && g.handsOff?.(progress,s))
        hideHint=true;
      const paintedHint=drawRound(ctx,g,progress,s, {
        objectOnly:hideHint, stillCue:this.fastRetry,
        avatar: this.avatarSprite.current(), duration: this.mode === 'sprint' ? s.duration : this.duration,
        chase: this.game.endless && (this.phase==='playing' || stopped) ? this.minigameAttempt?.chase : undefined,
        // An immediately playable board already shows its first signal
        // and a full clock. Neither should jump when reading time ends.
        cue: preparingBoard && !hideHint ? (paused?.diagram.cue ?? (time-this.phaseAt)/this.cueDuration) : null,
        retryHelp:this.mode==='campaign' && !preparing && this.stageMisses>=2,
        guide: this.openingGuide, tappedAt: this.tappedAt, ignored: this.ignoredTap, focusPlay:true, teachSign:g.endless && this.phase==='playing', quietTimer:true, centerTimer:this.mode==='campaign',
      });
      // Use the pose just drawn, including taps between update callbacks.
      const guide=guideLabel(g,s,this.openingGuide,progress,this.tappedAt,preparing);
      // Empty is intentional. After learning the sign, keep the same
      // board position and let the player follow the actor alone.
      if(this.phase==='playing' && g.endless) {
        line=paintedHint ?? g.focusHint?.(s);
        hideHint=!line;
      } else if(variant) {
        line=preparing ? this.instruction : paintedHint || g.hint?.(progress,s) || this.instruction;
      } else if (preparing && this.openingAction) line=this.openingAction;
      else if (preparing && this.continuousCue) line=this.cueInstruction;
      else if (preparing) {
        const last=this.mode==='campaign' && this.lastInstructions?.get(g.id);
        // On a changed layout, show the new rule once before coaching starts.
        line = last && last!==this.instruction ? this.instruction
          : g.id==='moon' && s.mailSide ? '信封变白，轻点镜腿'
          : g.id==='endless-descent' ? '等鸭旁白牌亮，再点一下掉头'
          : g.id==='endless-flight' ? '看左侧，双箭头点，双竖线等'
          : (g.endless ? '长按暂停 · ' : '准备 · ') + (guide || this.cueInstruction || this.instruction || this.data.prompt);
      } else if (g.solved && s.solvedAt!=null) line='对了，停手！';
      else {
        const cached=this.hintProgress===progress ? this.frameHint : null;
        line = (typeof paintedHint==='string' && paintedHint) || readingCaption(g,s,progress,cached) ||
          (!s.catchCup && guide) || cached || g.hint?.(progress,s) || this.data.prompt || g.title;
      }
      if (!preparing && this.openingAction && this.tappedAt==null && !guide && line===this.startHint) line=this.openingAction;
      if (!variant && this.phase==='playing' && this.mode==='campaign' && this.stageMisses>=2 && !guide && !hideHint)
        line=repeatMarketCue(g,s,progress) || line;
      if (!variant && this.phase==='playing' && this.mode==='campaign' && this.stageMisses<2 && !this.openingGuide && !hideHint) {
        const rule=steadyRule(g,s,progress,line);
        line=this.tappedAt==null && rule && rule===this.firstRule ? this.cueInstruction : rule || line;
      }
    } else if (ending) {
      if (this.game.outcome) {
        const animationMs = this.mode === 'campaign' && this.hit ? campaignWinTime : this.resultDuration;
        const progress = this.phase==='defeat' ? 1 : outcomeProgress(this.game, this.hit, time - this.phaseAt, animationMs);
        this.game.outcome(ctx, progress, this.roundState, this.hit, this.finalProgress,
          { resultMarked: this.mode === 'campaign', avatar: this.avatarSprite.current() });
      } else {
        this.game.draw(ctx, this.finalProgress, this.roundState);
        statusMark(ctx, this.hit);
      }
    } else if (this.phase === 'story') {
      if (intro) {
        drawMailOrder(ctx, Math.max(0, Math.min(1, (time-this.phaseAt)/this.scene.ms)), this.scene.id==='ai');
        line=this.scene.line;
      }
      else drawAnimationFrame(ctx);
    } else if (this.phase === 'celebrate') {
      drawCelebration(ctx, this.chapter, Math.max(0, Math.min(1, (time - this.phaseAt) / celebrationTime)));
      drawAnimationFrame(ctx);
    } else {
      symbol(ctx, this.phase === 'campaignClear' ? 'win' : null);
    }
    ctx.restore();
    const tracksLives = this.mode === 'sprint' || (this.mode === 'campaign' && !this.game?.endless);
    const controlsRight = tracksLives && (playing || ending)
      ? drawLifeHearts(ctx, this.lives, this.mode === 'sprint' ? sprint.lives : START_LIVES, this.data.stageCanvasWidth)
      : undefined;
    if(impact) {
      drawImpactResult(ctx,this.data.prompt,this.data.right+' · 长按回看',this.game.endHint(this.roundState),
        this.data.stageCanvasWidth,focus.top);
      return;
    }
    if(this.practice?.done) {
      drawRoundResult(ctx,replayHud.right,replayHud.title,'',this.data.stageCanvasWidth,focus.top);
      return;
    }
    if(stopped) {
      // Keep the selected action on the play caption's baseline. A contact
      // locks the last displayed choice, even across a scan boundary.
      const choice=this.endlessChoice || switchScan(time-this.phaseAt);
      if(choice.index!==this.data.homeIndex) this.setData({homeIndex:choice.index});
      const action=choice.index?this.data.secondaryLabel:this.data.action;
      const next=choice.index?'继续':this.canContinueCampaign()?'去夜市':'退出';
      const width=this.data.stageCanvasWidth;
      drawCampaignResult(ctx,null,this.endlessChoice?action:'单击'+action,
        this.endlessChoice?'已选中':'已暂停 · 稍后可'+next,width,focus.top);
      ctx.fillStyle=foreground;
      const half=Math.round(48*(1-(choice.progress??1)));
      if(half) ctx.fillRect(width/2-half,focus.top-4,2*half,2);
      return;
    }
    if(paused) {
      const next=this.nextPausePage();
      const action=next==='rule'?'看规则':next==='precision'?'看精准':'回提示';
      const controls='单击继续'+(next===paused.page?'':'·双击'+action)+'·长按回首页';
      if(paused.page==='rule') line=this.instruction || this.game.prompt;
      if(paused.page==='precision') line=paused.precisionLine;
      drawCampaignResult(ctx,null,line,controls,this.data.stageCanvasWidth,focus.top);
      return;
    }
    if(reviewing) {
      // Keep the original object and the demonstration on the very same
      // baseline, including the reconstructed original press.
      const saved=this.helpReturn;
      if(!this.hit && saved.example?.done && this.visible && !saved.retryShown) {
        saved.retryShown=true;
        this.setData({helpSingleHint:(this.lives?'单击重试':'单击重开本段')+' · 双击看原局'});
      }
      const controls=saved.retryShown
        ? this.data.helpSingleHint.replace(' · ','·')
        : this.data.helpSingleHint.replace(' · ','·')+'·长按回首页';
      const precise=replayHud ? replayHud.precise : this.hit && this.campaignMarks[this.checkpoint.offset-1];
      const mark=precise?'star':!replayHud && !this.hit?'miss':null;
      // Equal totals cannot explain a timing or choice error.
      const correction=saved.retryShown && replayHud?.sameCount;
      const summary=correction ? '原局 · '+this.failureHint.replace(/^刚才/,'') : replayHud?.focus;
      drawCampaignResult(ctx,correction?null:mark,summary || this.data.prompt,
        replayHud?.context || controls,this.data.stageCanvasWidth,focus.top);
      return;
    }
    if (focus && !ending) {
      if(hideHint) return;
      drawPlayHint(ctx,line,this.data.stageCanvasWidth,focus.top,(this.phase==='cue' && !this.continuousCue) || (this.tappedAt==null && !!this.openingAction && line===this.openingAction));
      return;
    }
    if (ending) {
      const width=this.data.stageCanvasWidth;
      if(this.mode!=='campaign') {
        const summary=this.hit?this.data.title+' · '+this.data.right:'剩'+this.lives+'命 · '+this.data.title;
        drawRoundResult(ctx,summary,this.data.prompt,'',width,focus.top,controlsRight);
        return;
      }
      const ready=this.resultSkipReady(time);
      if(!this.hit) {
        // Let the correction land alone. Reveal both controls together
        // when a single press can actually restart, without moving it.
        const retry=!this.lives ? '单击重开本段' : this.lives===1 ? '最后一命 · 单击重试' : '单击重试';
        const controls=ready ? retry+(this.canShowExample()?' · 双击复盘':'') : '';
        drawCampaignResult(ctx,'miss',this.failureHint,controls,width,focus.top,controlsRight);
        return;
      }
      const precise=this.campaignMarks[this.checkpoint.offset-1];
      const tip=this.showAdvice && time-this.phaseAt>=Math.max(800,reviewSkipTime(this.game));
      // Count only visible reading time. The relative result clock already
      // excludes sleep and review. A skipped or unseen tip stays eligible.
      if(tip && this.visible && this.returnBook) {
        const elapsed=time-this.phaseAt;
        if(this.adviceAt==null) this.adviceAt=elapsed;
        const clear=this.returnBook.clears.get(this.game.id);
        if(clear && elapsed-this.adviceAt>=650) clear.note=this.precisionNote;
      }
      const badge=this.returnGoal?returnHud(this.data,'result',this.returnGoal).left:
        this.scoring.combo>=5 && this.scoring.combo%5===0?this.scoring.combo+'连过':'';
      const line=tip?'想拿精准章 · '+this.precisionNote:
        (badge?badge+' · ':'')+this.data.prompt;
      const controls=tip && ready?'已过关 · 单击继续':this.introduceReview?'双击看精准提示':'';
      if(this.introduceReview && this.visible) this.taughtReview=true;
      drawCampaignResult(ctx,precise?'star':null,line,controls,width,focus.top,controlsRight);
      return;
    }
    const hud = replayHud || (this.canReplay() ? { ...this.data, right:this.data.right + ' · 长按回看' } : this.data);
    ctx.save();
    ctx.translate(8, 6);
    drawHud(ctx, hud, {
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
      <view ink:if="{{introImage}}" class="startup-intro" bindtap="skipStartupIntro">
        <view class="intro-art">
          <image class="intro-image intro-image-{{introEffect}}" src="{{introImage}}" mode="aspectFit"></image>
          <view class="intro-scan"></view>
          <view ink:if="{{introEffect == 'vortex'}}" class="intro-glitch"></view>
        </view>
        <view class="intro-copy">
          <text class="intro-title">{{introTitle}}</text>
          <text class="intro-line">{{introLine}}</text>
          <text class="intro-line">{{introDetail}}</text>
          <text ink:if="{{introContinue}}" class="intro-skip intro-continue">ANY KEY TO CONTINUE</text>
          <text ink:else class="intro-skip">{{networkStatus}}</text>
        </view>
      </view>
      <image ink:if="{{networkTitle && !introImage}}" class="network-avatar" src="/assets/maya-monochrome.png" mode="aspectFit"></image>
      <view ink:if="{{storyCard}}" class="startup-intro" bindtap="pressStoryCard">
        <view class="intro-art">
          <image class="intro-image intro-image-{{storyCard.effect}}" src="{{storyCard.image}}" mode="aspectFit"></image>
          <view class="intro-scan"></view>
        </view>
        <view class="intro-copy">
          <text class="intro-title">{{storyCard.title}}</text>
          <text class="intro-line">{{storyCard.line}}</text>
          <text class="intro-line">{{storyCard.detail}}</text>
          <text ink:if="{{storyContinue}}" class="intro-skip intro-continue">{{storyCard.cta}}</text>
          <text ink:else class="intro-skip">{{storyProgress}} · 单击跳至出发页</text>
        </view>
      </view>
      <view ink:if="{{pausedEndless && !networkTitle}}" style="position:absolute;left:0;top:0;width:100%;height:100%;" bindtap="pressAction"></view>
      <view ink:if="{{!pausedEndless && !networkTitle && !introImage && !storyCard}}" class="playfield" style="{{boardOverlayStyle}}">
        <text ink:if="{{action}}" class="action-label {{showChoices ? 'offline-label' : ''}} {{homeIndex == 1 && showChoices ? 'action-dim' : ''}}" style="{{actionLabelStyle}}" bindtap="pressAction">{{ action }}</text>
        <text ink:if="{{showChoices}}" class="action-label binding-label {{secondaryDisabled ? 'action-disabled' : homeIndex == 0 ? 'action-dim' : ''}}" style="{{secondaryLabelStyle}}" bindtap="pressSecondary">{{ secondaryLabel }}</text>
        <image ink:if="{{showScreenFrame && !helpSingleHint && !galleryVisible}}" class="avatar {{pose}}" src="/assets/maya-monochrome.png" mode="aspectFit"></image>
        <text ink:if="{{action === '战役模式'}}" class="telemetry-settings" bindtap="openTelemetrySettings">下滑 · 玩法统计</text>
      </view>
      <view ink:if="{{storyProgress && !storyCard && !helpSingleHint}}" style="position:absolute;left:0;top:0;width:100%;height:100%;" bindtap="pressStoryCard"></view>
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

.telemetry-settings {
  position: absolute;
  right: 4px;
  bottom: 0;
  font-size: 10px;
  line-height: 12px;
  color: #cccccc;
}

.startup-intro {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: row;
  align-items: center;
  border: 1px solid #b8b8b8;
  background-color: #000000;
}

.intro-art {
  position: relative;
  width: 48%;
  height: 100%;
  overflow: hidden;
  flex-shrink: 0;
  background-color: #101010;
}

.intro-image {
  width: 100%;
  height: 100%;
}

.intro-image-slam {
  animation: intro-slam 280ms ease-out both;
}

.intro-image-burst {
  animation: intro-burst 330ms ease-out both;
}

.intro-image-tension {
  animation: intro-tension 2600ms linear both;
}

.intro-image-vortex {
  animation: intro-vortex 2600ms ease-in both;
}

.intro-image-land {
  animation: intro-land 340ms ease-out both;
}

.intro-image-boss {
  animation: intro-boss 2600ms ease-out both;
}

@keyframes intro-slam {
  0% { transform: translateY(-3px); }
  25% { transform: translateY(3px); }
  65% { transform: translateY(-1px); }
  100% { transform: translateY(0); }
}

@keyframes intro-burst {
  0% { transform: translateX(-4px); }
  40% { transform: translateX(2px); }
  100% { transform: translateX(0); }
}

@keyframes intro-tension {
  0% { transform: scale(1); }
  100% { transform: scale(1.07); }
}

@keyframes intro-vortex {
  0% { transform: scale(1); }
  65% { transform: translateX(-1px) scale(1.05); }
  88% { transform: translateX(-4px) scale(1.16); }
  94% { transform: translateX(-7px) scale(1.22); }
  100% { transform: translateX(-5px) scale(1.24); }
}

@keyframes intro-land {
  0% { transform: translateY(-5px); }
  42% { transform: translateY(3px); }
  100% { transform: translateY(0); }
}

@keyframes intro-boss {
  0% { transform: translateX(3px) scale(1); }
  100% { transform: translateX(-2px) scale(1.07); }
}

.intro-glitch {
  position: absolute;
  left: -2px;
  top: 52%;
  width: 100%;
  height: 5px;
  border-top: 1px solid #b8b8b8;
  border-bottom: 1px solid #ffffff;
  background-color: #000000;
  animation: intro-glitch 2600ms linear both;
}

@keyframes intro-glitch {
  0% { opacity: 0; }
  83% { opacity: 0; }
  88% { opacity: 0.65; transform: translate(-3px, 4px); }
  92% { opacity: 0.2; transform: translate(4px, -7px); }
  96% { opacity: 0.6; transform: translate(-4px, 3px); }
  100% { opacity: 0; }
}

.intro-scan {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 2px;
  background-color: #ffffff;
  animation: intro-scan 2600ms linear infinite;
}

@keyframes intro-scan {
  0% { transform: translateY(0); opacity: 0.18; }
  30% { transform: translateY(144px); opacity: 0; }
  100% { transform: translateY(144px); opacity: 0; }
}

.intro-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 0 6px 0 8px;
}

.intro-title {
  font-size: 15px;
  font-weight: bold;
  color: #ffffff;
  margin-bottom: 6px;
}

.intro-line {
  font-size: 12px;
  color: #ffffff;
}

.intro-skip {
  font-size: 11px;
  color: #b8b8b8;
  margin-top: 8px;
}

.intro-continue {
  color: #ffffff;
  font-weight: bold;
  font-family: monospace;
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

.action-disabled {
  color: #777777;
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
