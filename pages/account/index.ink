<script setup>
import { bindingTicket, gameClient } from '../../network/client.js';
import { scanBindingCode } from '../../network/scanner.js';
import { getAgentDeviceId } from '../../network/device-identity.js';

const scanGuide = '手机打开「码鸭制造」小程序，点「绑定眼镜」，按提示登录、授权手机号并获取绑定码。';
const scanAction = { id: 'scan', label: '扫描绑定码' };
const backAction = { id: 'back', label: '返回游戏' };
const scanEntryGuardMs = 750;
const scanHintDelayMs = 5000;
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
    firstAction: '', secondAction: '', thirdAction: '', fourthAction: '', fifthAction: '',
    ...rankFields(),
  },
  onLoad(query) {
    this.revision = 0;
    this.hostTarget = '';
    this.bindEntry = query?.entry === 'bind';
    this.upgradeEntry = query?.entry === 'upgrade';
  },
  onShow() {
    this.visible = true;
    this.backKeyPending = false;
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
    this.scanExitKey = null;
    this.clearBindingFeedback();
    this.revision++;
    this.operation?.abort();
  },
  onUnload() { this.onHide(); },
  onTargetChanged(target) {
    if (this.hostTarget !== target) {
      this.scanExitKey = null;
      this.backKeyPending = false;
    }
    this.hostTarget = target;
    if (!this.visible || this.data.view !== 'scan' || this.data.bound || this.data.scanPhase === 'confirm') return;
    if (target === '_blank') this.scan();
    else if (target === '_current') {
      this.revision++;
      this.operation?.abort();
      this.setData({ busy: false, scanPhase: 'waiting', scanTitle: '准备扫码', scanHint: '', status: '双击镜腿触控板，进入全屏扫码' });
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
  onKeyDown(event) {
    if (!this.visible) return;
    if (['scan', 'verify'].includes(this.data.view) && scanExitKeys.includes(event.code)) {
      event.preventDefault();
      if (!event.repeat && Date.now() >= this.scanExitReadyAt) {
        this.scanExitKey = event.code;
      }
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
      const requested = event.code === this.scanExitKey;
      this.scanExitKey = null;
      if (this.visible && requested) this.exitScan();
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
    this.scanExitKey = null;
    this.scanClosing = false;
    // The host can deliver a second confirmation event after opening this page.
    this.scanExitReadyAt = Date.now() + scanEntryGuardMs;
    this.setData({ view: 'scan', scanPhase: this.data.bound ? 'success' : 'waiting', confirmationCode: '',
      scanTitle: this.data.bound ? '眼镜已绑定' : '准备扫码', scanHint: '',
      status: this.data.bound ? '眼镜已绑定' : '正在准备相机' });
    if (this.data.bound) {
      this.bindingReturnTimer = setTimeout(() => this.exitScan(), bindingSuccessHoldMs);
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
  exitScan() {
    if (!this.visible || !['scan', 'verify'].includes(this.data.view) || this.scanClosing || Date.now() < this.scanExitReadyAt) return;
    this.scanClosing = true;
    this.scanExitKey = null;
    this.clearBindingFeedback();
    this.revision++;
    this.operation?.abort();
    this.setData({ busy: false, scanPhase: this.data.bound ? 'success' : 'waiting', confirmationCode: '' });
    if (this.bindEntry) wx.navigateBack();
    else this.showAccount();
  },
  showBindingSuccess() {
    this.setData({ scanPhase: 'success', scanTitle: '眼镜绑定成功', scanHint: '', confirmationCode: '', status: '眼镜绑定成功，正在返回' });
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
    this.bindingReturnTimer = setTimeout(() => this.exitScan(), bindingSuccessHoldMs);
  },
  clearBindingFeedback() {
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
      scanHint: '', status: '对照小程序中的数字，点击「数字一致，确认绑定」' });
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
    if (this.data.bound || this.data.busy) return;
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
    let hintTimer = null;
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
      this.setData({ scanPhase: 'camera', scanTitle: '扫描绑定码', status: '允许相机访问，将手机二维码对准框内' });
      hintTimer = setTimeout(() => {
        if (this.visible && revision === this.revision) {
          this.setData({ status: '还没识别到：调亮手机屏幕，避开反光并拿稳' });
        }
      }, scanHintDelayMs);
      const raw = await scanBindingCode({
        signal,
        accept(value) {
          try { bindingTicket(value, gameClient.origin); return true; }
          catch { return false; }
        },
      });
      if (hintTimer != null) clearTimeout(hintTimer);
      hintTimer = null;
      if (!this.visible || revision !== this.revision) return;
      this.playScanDetected();
      this.setData({ scanPhase: 'binding', scanTitle: '正在绑定眼镜',
        scanHint: '短提示音表示读到了二维码，请等待「眼镜绑定成功」后自动返回。', status: '已读到二维码，正在绑定眼镜…' });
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
          ? '手机留在绑定码页等待新码；刷新失败点「重试获取绑定码」。单击退出后重新扫码。'
          : error.code === 'DEVICE_ALREADY_BOUND'
            ? '原微信账号在小程序首页点「解除眼镜绑定」，再用新账号获取绑定码。'
            : '处理上方提示后，可点「重新尝试」；也可单击镜腿退出，再进入扫码页。';
        this.setData({ scanPhase: 'error', scanTitle, scanHint, status, confirmationCode: '' });
      }
    } finally {
      if (hintTimer != null) clearTimeout(hintTimer);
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
  <view class="account">
    <view ink:if="{{view === 'account'}}" class="account-section">
      <text class="heading">{{nickname}} {{phone}}</text>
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
    <view ink:if="{{view === 'scan' || view === 'verify'}}" class="finder">
      <text class="finder-title">{{scanTitle}}</text>
      <text ink:if="{{confirmationCode}}" class="confirmation-code">{{confirmationCode}}</text>
      <text ink:if="{{!bound || view === 'verify'}}" class="finder-status">{{status}}</text>
      <view ink:if="{{!bound && (scanPhase === 'waiting' || scanPhase === 'device')}}" class="finder-card-guide">
        <text>手机小程序点「绑定眼镜」</text>
        <text>按提示登录、授权手机号，获取绑定码</text>
      </view>
      <view ink:if="{{!bound && (scanPhase === 'waiting' || scanPhase === 'device' || scanPhase === 'camera')}}" class="finder-body">
        <view ink:if="{{scanPhase === 'camera'}}" class="finder-frame"></view>
        <view class="finder-guide">
          <text>1. 手机打开「码鸭制造」小程序，点「绑定眼镜」，按提示登录、授权手机号。</text>
          <text>2. 翻到最后一页获取绑定码；有「生成绑定码」就点一下。</text>
          <text>3. 允许相机访问，将带倒计时的完整二维码对准框内，拿稳等待自动识别。</text>
        </view>
      </view>
      <view ink:if="{{!bound && (scanPhase === 'waiting' || scanPhase === 'device' || scanPhase === 'camera')}}" class="finder-notes">
        <text>读到码会响短音；看到数字后，在小程序核对并确认。</text>
        <text>扫不到：调亮手机屏幕、避开反光。码过期后，等手机自动刷新。</text>
      </view>
      <text ink:if="{{!bound && scanHint}}" class="finder-hint">{{scanHint}}</text>
      <view ink:if="{{scanPhase === 'error'}}" class="actions">
        <button class="action finder-retry" bindtap="retryScan">重新尝试</button>
        <button class="action finder-return" bindtap="returnToGame">返回游戏</button>
      </view>
      <text ink:if="{{!bound || view === 'verify'}}" class="finder-exit" bindtap="exitScan">单击镜腿返回</text>
    </view>
    <text ink:if="{{view === 'account' || view === 'board'}}" class="hint">{{view === 'board' && period === 'week' ? '周一00:00起 · 北京时间 · 滑动选项' : '滑动选择 · 单击确认'}}</text>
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
.finder { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 4px; border: 1px solid #ffffff; }
.finder-title { font-size: 18px; font-weight: bold; line-height: 24px; text-align: center; }
.confirmation-code { font-size: 34px; font-weight: bold; line-height: 40px; text-align: center; }
.finder-status { font-size: 14px; line-height: 19px; text-align: center; }
.finder-card-guide { font-size: 12px; line-height: 17px; color: #cccccc; text-align: center; }
.finder-body, .finder-notes, .finder-hint { display: none; }
.finder-guide { display: flex; flex-direction: column; gap: 6px; flex: 1; font-size: 13px; line-height: 18px; }
.finder-hint { font-size: 13px; line-height: 18px; color: #cccccc; text-align: center; }
.finder-frame { width: 108px; height: 108px; flex-shrink: 0; border: 2px solid #b8b8b8; }
.finder-retry, .finder-return { padding: 5px 12px; font-size: 14px; line-height: 19px; }
.finder-exit { font-size: 12px; line-height: 16px; color: #cccccc; }
@media (target: _blank) {
  .finder { padding: 12px 8px; gap: 8px; }
  .finder-card-guide { display: none; }
  .finder-body { display: flex; flex-direction: row; align-items: center; gap: 12px; align-self: stretch; }
  .finder-notes { display: flex; flex-direction: column; gap: 4px; align-self: stretch; font-size: 12px; line-height: 17px; color: #cccccc; }
  .finder-hint { display: flex; }
}
</style>
