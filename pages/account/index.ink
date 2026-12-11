<script setup>
import { bindingTicket, gameClient } from '../../network/client.js';
import { gameplayTelemetry } from '../../network/gameplay-telemetry.js';
import { scanBindingCode } from '../../network/scanner.js';
import { getAgentDeviceId } from '../../network/device-identity.js';

const scanGuide = '手机打开「码鸭制造」小程序，点「绑定眼镜」，按提示登录、授权手机号并获取绑定码。';
const scanAction = { id: 'scan', label: '扫描绑定码' };
const backAction = { id: 'back', label: '返回游戏' };
const scanEntryGuardMs = 750;
const scanExitHoldMs = 650;
const bindingSuccessHoldMs = 900;
const scanExitKeys = ['Enter', 'GlobalHook', 'Backspace'];
const emptyRank = { rank: '', name: '', score: '' };

function rankFields(items = []) {
  const [first, second, third] = items.map(item => ({
    rank: item.rank,
    name: item.nickname || '微信玩家',
    score: `${item.score} 分`,
  }));
  return { firstRank: first || emptyRank, secondRank: second || emptyRank, thirdRank: third || emptyRank };
}

export default {
  data: {
    view: 'account', title: '账号与排行榜', nickname: '眼镜尚未绑定', phone: '',
    status: scanGuide,
    bound: false, busy: false, configured: false, selected: 0,
    scanPhase: 'waiting', scanTitle: '准备扫码', scanHint: '', confirmationCode: '',
    mine: '', actions: [], period: 'all',
    telemetryTitle: '',
    firstAction: '', secondAction: '', thirdAction: '', fourthAction: '', fifthAction: '',
    ...rankFields(),
  },
  onLoad(query) {
    this.revision = 0;
    this.hostTarget = '';
    this.bindEntry = query?.entry === 'bind';
    this.upgradeEntry = query?.entry === 'upgrade';
    this.telemetryEntry = query?.entry === 'telemetry';
  },
  onShow() {
    this.visible = true;
    this.backKeyPending = false;
    if (this.telemetryEntry) {
      this.showTelemetrySettings();
      return;
    }
    this.setData({ busy: false, configured: gameClient.configured() });
    this.refreshAccount();
    if (this.upgradeEntry || this.data.view === 'verify') {
      this.upgradeEntry = false;
      return this.upgradeBinding();
    }
    if (this.bindEntry || this.data.view === 'scan') {
      return this.openScanner();
    }
    if (!gameClient.configured()) this.setData({ status: '绑定服务尚未配置，可以先返回单机开局。' });
    else if (this.data.view === 'board') this.showLeaderboard();
  },
  onHide() {
    this.visible = false;
    this.keyHeld = false;
    this.backKeyPending = false;
    this.clearBindingFeedback();
    this.revision++;
    this.operation?.abort();
  },
  onUnload() { this.onHide(); },
  onTargetChanged(target) {
    if (this.hostTarget !== target) {
      this.clearScanPress();
      this.backKeyPending = false;
    }
    this.hostTarget = target;
    if (!this.visible || this.scanClosing || this.data.view !== 'scan' || this.data.bound || this.data.scanPhase === 'confirm') return;
    if (target === '_blank') this.scan();
    else if (target === '_current') {
      this.revision++;
      this.operation?.abort();
      this.setData({ busy: false, scanPhase: 'waiting', scanTitle: '准备扫码', scanHint: '',
        status: '双击镜腿触控板，进入全屏扫码' });
    }
  },
  refreshAccount() {
    const saved = gameClient.session();
    const actions = this.bindEntry ? (saved ? [backAction] : [scanAction, backAction])
      : saved ? [{ id: 'board', label: '排行榜' }, { id: 'retry', label: '重试上传' },
        { id: 'logout', label: saved.deviceBound || saved.rokidBound ? '解除绑定' : '退出账号' }, backAction]
        : [scanAction, { id: 'board', label: '排行榜' }, backAction];
    if (!this.bindEntry && gameClient.needsSigningUpgrade?.()) actions.push({ id: 'upgrade', label: '升级绑定' });
    const [first, second, third, fourth, fifth] = actions;
    this.setData({ bound: Boolean(saved), nickname: saved?.user.nickname || (saved ? '微信玩家' : '眼镜尚未绑定'),
      phone: saved?.user.phoneMasked || '', actions, selected: 0,
      firstAction: first?.label || '', secondAction: second?.label || '',
      thirdAction: third?.label || '', fourthAction: fourth?.label || '', fifthAction: fifth?.label || '' });
  },
  showTelemetrySettings() {
    const enabled = gameplayTelemetry.enabled();
    const toggle = enabled ? { id: 'telemetry-off', label: '关闭' } : { id: 'telemetry-on', label: '开启' };
    const status = '发送关卡、成败、用时、点击次数及帮助和回看记录，用于改进玩法。';
    this.setData({ view: 'telemetry', telemetryTitle: enabled ? '玩法统计 · 已开启' : '玩法统计 · 已关闭',
      status, busy: false, selected: 0, actions: [backAction, toggle],
      firstAction: backAction.label, secondAction: toggle.label });
  },
  onKeyDown(event) {
    if (!this.visible) return;
    if (['scan', 'verify'].includes(this.data.view) && scanExitKeys.includes(event.code)) {
      event.preventDefault();
      if (event.repeat || this.scanClosing || Date.now() < this.scanExitReadyAt) return;
      if (this.data.view === 'scan' && event.code !== 'Backspace') this.beginScanPress(event.code);
      else this.scanExitKey = event.code;
      return;
    }
    if (event.code === 'Backspace') {
      event.preventDefault();
      if (!event.repeat) this.backKeyPending = true;
      return;
    }
    if (['ArrowDown', 'ArrowUp'].includes(event.code)) {
      event.preventDefault();
      const total = this.data.view === 'board' ? 3 : this.data.actions.length;
      if (total) {
        const selected = (this.data.selected + (event.code === 'ArrowDown' ? 1 : total - 1)) % total;
        this.setData({ selected });
      }
    } else if (['Enter', 'GlobalHook'].includes(event.code)) {
      event.preventDefault();
      if (event.repeat || this.keyHeld) return;
      this.keyHeld = true;
      if (this.data.view === 'board') {
        if (this.data.selected === 0) this.togglePeriod();
        else if (this.data.selected === 1 && !this.data.busy) this.showLeaderboard();
        else if (this.data.selected === 2) this.showAccount();
      }
      else this.activate(this.data.actions[this.data.selected]?.id);
    }
  },
  onKeyUp(event) {
    if (['scan', 'verify'].includes(this.data.view) && scanExitKeys.includes(event.code)) {
      event.preventDefault();
      if (this.scanPress?.code === event.code) this.releaseScanPress();
      else if (event.code === this.scanExitKey) this.exitScan();
      return;
    }
    if (event.code === 'Backspace') {
      event.preventDefault();
      const requested = this.backKeyPending;
      this.backKeyPending = false;
      if (this.visible && requested) this.activate('back');
      return;
    }
    if (['Enter', 'GlobalHook', 'ArrowDown', 'ArrowUp'].includes(event.code)) event.preventDefault();
    if (['Enter', 'GlobalHook'].includes(event.code)) this.keyHeld = false;
  },
  onVoiceWakeup(event) {
    if (!this.visible || this.data.view !== 'scan') return;
    const touch = event.keyword === 'clickAiAssist' ||
      (event.keyword === 'assistant' && this.scanTouchAt != null && Date.now() - this.scanTouchAt <= 1750);
    if (!touch) return;
    event.preventDefault();
    this.exitScan(true);
  },
  clearScanPress() {
    if (this.scanPress?.timer != null) clearTimeout(this.scanPress.timer);
    this.scanPress = null;
    this.scanExitKey = null;
  },
  beginScanPress(code) {
    if (this.scanPress && !(code === 'Enter' && this.scanPress.code === 'GlobalHook')) return;
    this.clearScanPress();
    const startedAt = Date.now();
    if (code === 'GlobalHook') this.scanTouchAt = startedAt;
    const press = { code, startedAt };
    this.scanPress = press;
    press.timer = setTimeout(() => {
      if (this.scanPress === press && this.visible && this.data.view === 'scan') this.exitScan(true);
    }, scanExitHoldMs);
  },
  releaseScanPress() {
    const held = Date.now() - this.scanPress.startedAt >= scanExitHoldMs;
    this.clearScanPress();
    if (held) this.exitScan(true);
  },
  tapFirst() { this.activate(this.data.actions[0]?.id); },
  tapSecond() { this.activate(this.data.actions[1]?.id); },
  tapThird() { this.activate(this.data.actions[2]?.id); },
  tapFourth() { this.activate(this.data.actions[3]?.id); },
  tapFifth() { this.activate(this.data.actions[4]?.id); },
  activate(action) {
    if (!this.visible) return;
    if (action === 'back') {
      this.revision++;
      this.operation?.abort();
      this.clearBindingFeedback();
      this.setData({ busy: false });
      wx.navigateBack();
      return;
    }
    if (this.data.busy) return;
    if (this.telemetryEntry) {
      if (action === 'telemetry-on' || action === 'telemetry-off') {
        const desired = action === 'telemetry-on';
        const enabled = gameplayTelemetry.setEnabled(desired);
        this.showTelemetrySettings();
        if (enabled !== desired) this.setData({ status: '设置未保存，请重新尝试。' });
      }
      return;
    }
    if (action === 'scan') this.openScanner();
    else if (action === 'board') this.showLeaderboard();
    else if (action === 'retry') this.retryResult();
    else if (action === 'logout') this.logout();
    else if (action === 'upgrade') this.upgradeBinding();
  },
  showAccount() {
    this.revision++;
    this.operation?.abort();
    this.setData({ view: 'account', selected: 0, busy: false,
      status: gameClient.session() ? '眼镜已绑定。返回游戏即可开局。' : scanGuide });
    this.refreshAccount();
  },
  openScanner() {
    this.clearBindingFeedback();
    this.keyHeld = false;
    this.backKeyPending = false;
    this.scanTouchAt = null;
    this.scanClosing = false;
    // The host can deliver a second confirmation event after opening this page.
    this.scanExitReadyAt = Date.now() + scanEntryGuardMs;
    this.setData({ view: 'scan', scanPhase: this.data.bound ? 'success' : 'waiting', confirmationCode: '',
      scanTitle: this.data.bound ? '眼镜已绑定' : '准备扫码', scanHint: '',
      status: this.data.bound ? '眼镜已绑定' : '正在准备相机' });
    if (this.data.bound) {
      this.bindingReturnTimer = setTimeout(() => this.exitScan(true), bindingSuccessHoldMs);
      return;
    }
    return this.scan();
  },
  retryScan() {
    if (!this.visible || this.data.busy || this.data.scanPhase !== 'error') return;
    if (this.data.view === 'verify') return this.upgradeBinding();
    if (this.data.view !== 'scan') return;
    this.operation?.abort();
    return this.openScanner();
  },
  returnToGame() { this.activate('back'); },
  clearScanSound() {
    try { this.scanSound?.destroy(); }
    catch (error) { console.warn('[binding] scan sound cleanup failed', String(error)); }
    this.scanSound = null;
  },
  playScanDetected() {
    this.clearScanSound();
    if (typeof Sound !== 'function') return;
    try {
      this.scanSound = new Sound('/assets/start.wav');
      this.scanSound.volume = 0.16;
      const playing = this.scanSound.play();
      if (playing && typeof playing.catch === 'function') {
        playing.catch(error => console.warn('[binding] scan sound unavailable', String(error)));
      }
    } catch (error) {
      console.warn('[binding] scan sound unavailable', String(error));
    }
  },
  exitScan(goHome = false) {
    if (!this.visible || !['scan', 'verify'].includes(this.data.view) || this.scanClosing || Date.now() < this.scanExitReadyAt) return;
    this.scanClosing = true;
    this.clearBindingFeedback();
    this.revision++;
    this.operation?.abort();
    this.setData({ busy: false, scanPhase: this.data.bound ? 'success' : 'waiting', confirmationCode: '' });
    if (goHome === true || this.bindEntry) wx.navigateBack();
    else this.showAccount();
  },
  exitScanToHome() { this.exitScan(true); },
  showBindingSuccess() {
    this.setData({ scanPhase: 'success', scanTitle: '眼镜绑定成功', scanHint: '', confirmationCode: '', status: '挑战准备开工！' });
    if (typeof Sound === 'function') {
      try {
        this.bindingSound = new Sound('/assets/repair.wav');
        this.bindingSound.volume = 0.24;
        const playing = this.bindingSound.play();
        if (playing && typeof playing.catch === 'function') {
          playing.catch(error => console.warn('[binding] success sound unavailable', String(error)));
        }
      } catch (error) {
        console.warn('[binding] success sound unavailable', String(error));
      }
    }
    this.bindingReturnTimer = setTimeout(() => {
      if (!this.visible || this.data.view !== 'scan' || !this.data.bound) return;
      gameClient.queueChallengeAfterBinding?.();
      this.exitScan(true);
    }, bindingSuccessHoldMs);
  },
  clearBindingFeedback() {
    this.clearScanPress();
    this.clearScanSound();
    if (this.bindingReturnTimer != null) clearTimeout(this.bindingReturnTimer);
    this.bindingReturnTimer = null;
    try {
      this.bindingSound?.destroy();
    } catch (error) {
      console.warn('[binding] sound cleanup failed', String(error));
    }
    this.bindingSound = null;
  },
  showConfirmation(code, revision) {
    if (!this.visible || revision !== this.revision) return;
    this.setData({ scanPhase: 'confirm', scanTitle: '核对绑定数字', confirmationCode: `${code.slice(0, 3)} ${code.slice(3)}`,
      scanHint: '', status: '数字一样？在小程序点确认。' });
  },
  async upgradeBinding() {
    if (!gameClient.needsSigningUpgrade()) { this.showAccount(); return; }
    const revision = ++this.revision;
    this.operation?.abort();
    this.operation = new AbortController();
    const { signal } = this.operation;
    this.scanClosing = false;
    this.scanExitReadyAt = Date.now() + scanEntryGuardMs;
    this.setData({ view: 'verify', busy: true, scanPhase: 'binding', scanTitle: '升级眼镜绑定',
      confirmationCode: '', scanHint: '', status: '正在向小程序发出确认申请…' });
    try {
      await gameClient.upgradeSigning(getAgentDeviceId(), signal, code => this.showConfirmation(code, revision));
      if (!this.visible || revision !== this.revision) return;
      this.showAccount();
      this.setData({ status: '绑定已升级，可以继续联网挑战。' });
    } catch (error) {
      if (this.visible && revision === this.revision) {
        this.setData({ scanPhase: 'error', confirmationCode: '', scanTitle: '绑定升级未完成',
          status: error.message || '请稍后重试' });
      }
    } finally {
      if (revision === this.revision) this.setData({ busy: false });
    }
  },
  async scan() {
    if (this.scanClosing || this.data.bound || this.data.busy) return;
    if (!gameClient.configured()) {
      this.setData({ scanPhase: 'error', scanTitle: '绑定服务不可用', scanHint: '请返回游戏，稍后重试', status: '绑定服务尚未配置' });
      return;
    }
    const viewportHeight = typeof window === 'undefined' ? 0 : Number(window.innerHeight);
    if (this.hostTarget === '_current' || (!this.hostTarget && viewportHeight > 0 && viewportHeight <= 170)) {
      this.setData({ scanPhase: 'waiting', scanTitle: '准备扫码', scanHint: '', status: '双击镜腿触控板，进入全屏扫码' });
      return;
    }
    const revision = ++this.revision;
    this.operation = new AbortController();
    const { signal } = this.operation;
    this.setData({ busy: true, scanPhase: 'device', scanTitle: '正在准备扫码', scanHint: '', status: '正在读取眼镜身份…' });
    try {
      const agentDeviceId = getAgentDeviceId();
      if (!this.visible || revision !== this.revision) return;
      const showConfirmation = code => this.showConfirmation(code, revision);
      const pending = gameClient.resumePairing?.(agentDeviceId, signal, showConfirmation);
      if (pending) {
        const saved = await pending;
        if (!this.visible || revision !== this.revision) return;
        gameClient.acceptSession(saved);
        this.refreshAccount();
        this.showBindingSuccess();
        return;
      }
      this.setData({ scanPhase: 'camera', scanTitle: '扫描绑定码', status: '对准小程序绑定码' });
      const raw = await scanBindingCode({
        signal,
        accept(value) {
          try { bindingTicket(value, gameClient.origin); return true; }
          catch { return false; }
        },
      });
      if (!this.visible || revision !== this.revision) return;
      this.playScanDetected();
      this.setData({ scanPhase: 'binding', scanTitle: '正在绑定眼镜',
        scanHint: '', status: '已读到二维码，正在绑定眼镜…' });
      const saved = await gameClient.claim(raw, agentDeviceId, signal, showConfirmation);
      if (!this.visible || revision !== this.revision) return;
      gameClient.acceptSession(saved);
      this.refreshAccount();
      this.showBindingSuccess();
    } catch (error) {
      if (this.visible && revision === this.revision) {
        const scanTitle = error.code === 'DEVICE_ALREADY_BOUND' ? '这副眼镜已有绑定'
          : this.data.scanPhase === 'device' ? '眼镜身份读取失败'
          : this.data.scanPhase === 'camera' ? '扫码未完成' : '眼镜绑定失败';
        const status = error.code === 'DEVICE_ALREADY_BOUND' ? '这副眼镜已有绑定，请先在原微信账号的小程序解除绑定'
          : error.message || '本次操作未完成，请稍后重试';
        const scanHint = ['TICKET_EXPIRED', 'DEVICE_PAIRING_EXPIRED'].includes(error.code)
          ? '等手机刷新绑定码，再试一次。' : '';
        this.setData({ scanPhase: 'error', scanTitle, scanHint, status, confirmationCode: '' });
      }
    } finally {
      if (revision === this.revision) {
        this.setData({ busy: false });
      }
    }
  },
  async showLeaderboard() {
    if (!gameClient.configured()) return;
    const revision = ++this.revision;
    const period = this.data.period;
    this.operation?.abort();
    this.operation = new AbortController();
    this.setData({ busy: true, view: 'board', selected: this.data.view === 'board' ? this.data.selected : 0,
      ...rankFields(), mine: '', status: '读取排行榜…' });
    try {
      const data = await gameClient.leaderboard(period, this.operation.signal);
      if (!this.visible || revision !== this.revision || period !== this.data.period || this.data.view !== 'board') return;
      if (data.period !== period) throw new Error('排行榜暂不可用，请稍后刷新');
      const ranked = typeof data.me?.rank === 'number' && Number.isSafeInteger(data.me.rank) && data.me.rank > 0;
      this.setData({ ...rankFields(data.items), mine: ranked ? `我的第 ${data.me.rank} 名 · ${data.me.score} 分` : '暂无个人榜单成绩',
        status: data.items.length ? '' : period === 'week' ? '本周还没有成绩，来拿下第一名。' : '还没有成绩，来拿下第一名。' });
    } catch (error) {
      if (this.visible && revision === this.revision) this.setData({ status: error.message || '暂时无法读取排行榜' });
    } finally { if (revision === this.revision) this.setData({ busy: false }); }
  },
  togglePeriod() {
    this.setData({ period: this.data.period === 'all' ? 'week' : 'all', selected: 0 });
    return this.showLeaderboard();
  },
  async retryResult() {
    if (!gameClient.pending()) { this.setData({ status: '没有待上传成绩。' }); return; }
    const revision = ++this.revision;
    this.setData({ busy: true, status: '正在重试上传成绩…' });
    try {
      const result = await gameClient.flushPending();
      if (this.visible && revision === this.revision) {
        const ranked = typeof result?.rank === 'number' && Number.isSafeInteger(result.rank) && result.rank > 0;
        const ranking = ranked ? ` · 第 ${result.rank} 名` : '';
        this.setData({ status: result ? `上传成功 · 最佳 ${result.bestScore} 分${ranking}` : '没有待上传成绩。' });
      }
    } catch (error) {
      if (this.visible && revision === this.revision) {
        this.refreshAccount();
        this.setData({ status: error.status === 401 ? '登录已失效，请重新扫码绑定。'
          : error.code === 'DEVICE_SIGNATURE_REQUIRED' ? '请先升级绑定，待传成绩已保留。'
            : '上传未完成，成绩已保存在此账号下，可稍后重试。' });
      }
    } finally { if (revision === this.revision) this.setData({ busy: false }); }
  },
  async logout() {
    const revision = ++this.revision;
    const saved = gameClient.session();
    const linked = Boolean(saved?.deviceBound || saved?.rokidBound);
    this.setData({ busy: true });
    let status;
    try {
      await gameClient.logout();
      status = linked ? '已解除绑定，可以重新扫码' : '已退出。换人使用时，请让新玩家重新扫码绑定。';
    } catch (error) {
      status = error.status === 401 ? '绑定状态已失效，请返回游戏重新扫码'
        : linked ? '未能解除绑定，请检查网络后重试' : '未能退出账号，请稍后重试';
    }
    finally {
      if (this.visible && revision === this.revision) {
        this.refreshAccount();
        this.setData({ busy: false, status });
      }
    }
  },
};
</script>

<page>
  <view class="account {{view === 'scan' ? 'scan-account' : ''}}">
    <view ink:if="{{view === 'account' || view === 'telemetry'}}" class="account-section">
      <text ink:if="{{view === 'telemetry'}}" class="heading">{{telemetryTitle}}</text>
      <text ink:else class="heading">{{nickname}} {{phone}}</text>
      <text class="status">{{status}}</text>
      <view class="actions">
        <button ink:if="{{firstAction}}" class="action {{selected === 0 ? 'selected' : ''}}"
          bindtap="tapFirst">{{firstAction}}</button>
        <button ink:if="{{secondAction}}" class="action {{selected === 1 ? 'selected' : ''}}"
          bindtap="tapSecond">{{secondAction}}</button>
        <button ink:if="{{thirdAction}}" class="action {{selected === 2 ? 'selected' : ''}}"
          bindtap="tapThird">{{thirdAction}}</button>
        <button ink:if="{{fourthAction}}" class="action {{selected === 3 ? 'selected' : ''}}"
          bindtap="tapFourth">{{fourthAction}}</button>
        <button ink:if="{{fifthAction}}" class="action {{selected === 4 ? 'selected' : ''}}"
          bindtap="tapFifth">{{fifthAction}}</button>
      </view>
    </view>
    <view ink:if="{{view === 'board'}}" class="account-section">
      <text class="heading">码鸭制造 · {{period === 'week' ? '本周榜' : '总榜'}}</text>
      <view ink:if="{{firstRank.score}}" class="rank-row">
        <text class="rank">{{firstRank.rank}}</text><text class="name">{{firstRank.name}}</text><text>{{firstRank.score}}</text>
      </view>
      <view ink:if="{{secondRank.score}}" class="rank-row">
        <text class="rank">{{secondRank.rank}}</text><text class="name">{{secondRank.name}}</text><text>{{secondRank.score}}</text>
      </view>
      <view ink:if="{{thirdRank.score}}" class="rank-row">
        <text class="rank">{{thirdRank.rank}}</text><text class="name">{{thirdRank.name}}</text><text>{{thirdRank.score}}</text>
      </view>
      <text class="mine">{{status || mine}}</text>
      <view class="actions">
        <button class="action {{selected === 0 ? 'selected' : ''}}" bindtap="togglePeriod">{{period === 'all' ? '看本周榜' : '看总榜'}}</button>
        <button class="action {{selected === 1 ? 'selected' : ''}}" disabled="{{busy}}" bindtap="showLeaderboard">刷新</button>
        <button class="action {{selected === 2 ? 'selected' : ''}}" bindtap="showAccount">返回账号</button>
      </view>
    </view>
    <view ink:if="{{view === 'scan' && !bound && (scanPhase === 'waiting' || scanPhase === 'device' || scanPhase === 'camera')}}" class="scan-tutorial">
      <view class="scan-art">
        <image class="scan-drawing" src="/assets/scan-tutorial/maya.png" mode="scaleToFill" />
        <view class="scan-copy">
          <text class="scan-line">微信搜「码鸭制造」</text>
          <text class="scan-line">点「绑定眼镜」</text>
          <text class="scan-line scan-lead">亮码对准框，开工！</text>
        </view>
        <view ink:if="{{scanPhase === 'camera'}}" class="scan-reticle">
          <view class="scan-corner scan-corner-tl" />
          <view class="scan-corner scan-corner-tr" />
          <view class="scan-corner scan-corner-bl" />
          <view class="scan-corner scan-corner-br" />
          <view class="scan-beam" />
        </view>
      </view>
      <text class="scan-controls">{{scanPhase === 'waiting' ? '双击进全屏 · 长按回首页' : '长按回首页'}}</text>
    </view>
    <view ink:elif="{{view === 'scan' || view === 'verify'}}" class="finder">
      <text class="finder-title">{{scanTitle}}</text>
      <text ink:if="{{confirmationCode}}" class="confirmation-code">{{confirmationCode}}</text>
      <text class="finder-status">{{status}}</text>
      <text ink:if="{{!bound && scanHint}}" class="finder-hint">{{scanHint}}</text>
      <view ink:if="{{scanPhase === 'error'}}" class="actions">
        <button class="action finder-retry" bindtap="retryScan">重新尝试</button>
        <button class="action finder-return" bindtap="returnToGame">返回游戏</button>
      </view>
      <text ink:if="{{view === 'verify'}}" class="finder-exit" bindtap="exitScan">单击镜腿返回</text>
      <text ink:elif="{{scanPhase !== 'success' && scanPhase !== 'error'}}" class="finder-exit" bindtap="exitScanToHome">长按回首页</text>
    </view>
    <text ink:if="{{view === 'account' || view === 'board' || view === 'telemetry'}}" class="hint">{{view === 'board' && period === 'week' ? '周一00:00起 · 北京时间 · 滑动选项' : '滑动选择 · 单击确认'}}</text>
  </view>
</page>

<style>
.account { padding: 4px 54px; color: #ffffff; background: #000; display: flex; flex-direction: column; gap: 2px; }
.account-section { display: flex; flex-direction: column; gap: 2px; border: 1px solid #ffffff; padding: 4px; }
.heading { font-size: 17px; font-weight: bold; line-height: 21px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.status { font-size: 14px; line-height: 19px; min-height: 43px; }
.actions { display: flex; flex-direction: row; gap: 5px; }
.action { padding: 3px 8px; font-size: 13px; line-height: 17px; color: #cccccc; background: #181818; border: 1px solid #666666; }
.selected { color: #ffffff; border-color: #ffffff; background: #303030; }
.hint { font-size: 10px; color: #b8b8b8; }
.rank-row { display: flex; flex-direction: row; align-items: center; gap: 7px; font-size: 13px; line-height: 15px; }
.rank { width: 18px; }
.name { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.mine { font-size: 12px; line-height: 15px; color: #b8b8b8; }
.scan-tutorial { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.scan-account { padding: 4px 16px; }
.scan-art { position: relative; overflow: hidden; width: 100%; max-width: 250px; height: 110px; }
.scan-drawing { width: 100%; height: 100%; }
.scan-copy { position: absolute; top: 28%; left: 62%; right: 0; display: flex; flex-direction: column; align-items: center; gap: 2px; background: #000000; }
.scan-line { color: #dddddd; font-size: 10px; line-height: 14px; white-space: nowrap; }
.scan-lead { color: #ffffff; font-weight: bold; }
.scan-controls { color: #b8b8b8; font-size: 11px; line-height: 15px; text-align: center; }
.scan-reticle { position: absolute; left: 38%; right: 38%; top: 32%; bottom: 24%; }
.scan-corner { position: absolute; width: 13px; height: 11px; border-color: #ffffff; border-style: solid; border-width: 0; animation: scan-pulse 1.6s ease-in-out infinite; }
.scan-corner-tl { left: 0; top: 0; border-left-width: 2px; border-top-width: 2px; }
.scan-corner-tr { right: 0; top: 0; border-right-width: 2px; border-top-width: 2px; }
.scan-corner-bl { left: 0; bottom: 0; border-left-width: 2px; border-bottom-width: 2px; }
.scan-corner-br { right: 0; bottom: 0; border-right-width: 2px; border-bottom-width: 2px; }
.scan-beam { position: absolute; top: 50%; left: 7px; right: 7px; height: 1px; background: #ffffff; animation: scan-pulse 1.6s ease-in-out infinite; }
@keyframes scan-pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}
.finder { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 4px; border: 1px solid #ffffff; }
.finder-title { font-size: 18px; font-weight: bold; line-height: 24px; text-align: center; }
.confirmation-code { font-size: 34px; font-weight: bold; line-height: 40px; text-align: center; }
.finder-status { font-size: 14px; line-height: 19px; text-align: center; }
.finder-hint { font-size: 13px; line-height: 18px; color: #cccccc; text-align: center; }
.finder-retry, .finder-return { padding: 5px 12px; font-size: 14px; line-height: 19px; }
.finder-exit { font-size: 12px; line-height: 16px; color: #cccccc; }
@media (target: _blank) {
  .scan-account { padding: 4px 8px; }
  .scan-art { max-width: 270px; height: 120px; }
  .scan-line { font-size: 11px; line-height: 15px; }
  .finder { padding: 12px 8px; gap: 8px; }
}
</style>
