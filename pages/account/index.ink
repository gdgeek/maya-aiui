<script setup>
import { bindingTicket, gameClient } from '../../network/client.js';
import { scanBindingCode } from '../../network/scanner.js';
import { getRokidCredentials } from '../../network/rokid-account.js';

const scanGuide = '在微信小程序打开绑定二维码，再用眼镜扫描。';
const scanAction = { id: 'scan', label: '扫描绑定码' };
const backAction = { id: 'back', label: '返回游戏' };
const profileRefreshMs = 4 * 60 * 1000;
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
    view: 'account', title: '账号与排行榜', nickname: '尚未绑定微信', phone: '',
    status: scanGuide,
    bound: false, busy: false, configured: false, selected: 0,
    mine: '', actions: [], period: 'all',
    firstAction: '', secondAction: '', thirdAction: '', fourthAction: '',
    ...rankFields(),
  },
  onLoad(query) {
    this.revision = 0;
    this.hostTarget = '';
    this.bindEntry = query?.entry === 'bind';
  },
  onShow() {
    this.visible = true;
    this.setData({ busy: false, configured: gameClient.configured() });
    this.refreshAccount();
    if (this.bindEntry || this.data.view === 'scan') {
      return this.openScanner();
    }
    if (!gameClient.configured()) this.setData({ status: '绑定服务尚未配置，可以先返回单机开局。' });
    else if (this.data.view === 'board') this.showLeaderboard();
  },
  onHide() {
    this.visible = false;
    this.keyHeld = false;
    this.scanExitKey = null;
    this.clearBindingFeedback();
    this.revision++;
    this.operation?.abort();
  },
  onUnload() { this.onHide(); },
  onTargetChanged(target) {
    if (this.hostTarget !== target) this.scanExitKey = null;
    this.hostTarget = target;
    if (!this.visible || this.data.view !== 'scan' || this.data.bound) return;
    if (target === '_blank') this.scan();
    else if (target === '_current') {
      this.revision++;
      this.operation?.abort();
      this.setData({ busy: false, status: '双击全屏开始扫码' });
    }
  },
  refreshAccount() {
    const saved = gameClient.session();
    const actions = this.bindEntry ? (saved ? [backAction] : [scanAction, backAction])
      : saved ? [{ id: 'board', label: '排行榜' }, { id: 'retry', label: '重试上传' },
        { id: 'logout', label: saved.rokidBound ? '解除绑定' : '退出账号' }, backAction]
        : [scanAction, { id: 'board', label: '排行榜' }, backAction];
    const [first, second, third, fourth] = actions;
    this.setData({ bound: Boolean(saved), nickname: saved?.user.nickname || (saved ? '微信玩家' : '尚未绑定微信'),
      phone: saved?.user.phoneMasked || '', actions, selected: 0,
      firstAction: first?.label || '', secondAction: second?.label || '',
      thirdAction: third?.label || '', fourthAction: fourth?.label || '' });
  },
  onKeyDown(event) {
    if (this.data.view === 'scan' && scanExitKeys.includes(event.code)) {
      event.preventDefault();
      if (!event.repeat && Date.now() >= this.scanExitReadyAt) {
        if (event.code === 'Backspace') { this.exitScan(); return; }
        this.scanExitKey = event.code;
      }
      return;
    }
    if (event.code === 'Backspace') {
      event.preventDefault();
      if (!event.repeat) this.activate('back');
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
    if (this.data.view === 'scan' && scanExitKeys.includes(event.code)) {
      event.preventDefault();
      if (event.code === this.scanExitKey) this.exitScan();
      return;
    }
    if (['Enter', 'GlobalHook', 'ArrowDown', 'ArrowUp'].includes(event.code)) event.preventDefault();
    if (['Enter', 'GlobalHook'].includes(event.code)) this.keyHeld = false;
  },
  tapFirst() { this.activate(this.data.actions[0]?.id); },
  tapSecond() { this.activate(this.data.actions[1]?.id); },
  tapThird() { this.activate(this.data.actions[2]?.id); },
  tapFourth() { this.activate(this.data.actions[3]?.id); },
  activate(action) {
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
  },
  showAccount() {
    this.revision++;
    this.operation?.abort();
    this.setData({ view: 'account', selected: 0, busy: false,
      status: gameClient.session() ? '已绑定微信。返回游戏即可开局。' : scanGuide });
    this.refreshAccount();
  },
  openScanner() {
    this.keyHeld = false;
    this.scanExitKey = null;
    this.scanClosing = false;
    // The host can deliver a second confirmation event after opening this page.
    this.scanExitReadyAt = Date.now() + scanEntryGuardMs;
    this.setData({ view: 'scan', status: this.data.bound ? '微信已绑定' : '将小程序绑定码对准框内' });
    return this.scan();
  },
  exitScan() {
    if (!this.visible || this.data.view !== 'scan' || this.scanClosing || Date.now() < this.scanExitReadyAt) return;
    this.scanClosing = true;
    this.scanExitKey = null;
    this.clearBindingFeedback();
    this.revision++;
    this.operation?.abort();
    this.setData({ busy: false });
    if (this.bindEntry) wx.navigateBack();
    else this.showAccount();
  },
  showBindingSuccess() {
    this.setData({ status: '微信绑定成功，正在返回' });
    if (typeof Sound === 'function') {
      try {
        this.bindingSound = new Sound('/assets/repair.wav');
        this.bindingSound.volume = 0.24;
        this.bindingSound.play();
      } catch (error) {
        console.warn('[binding] success sound unavailable', String(error));
      }
    }
    this.bindingReturnTimer = setTimeout(() => this.exitScan(), bindingSuccessHoldMs);
  },
  clearBindingFeedback() {
    if (this.bindingReturnTimer != null) clearTimeout(this.bindingReturnTimer);
    this.bindingReturnTimer = null;
    try {
      this.bindingSound?.destroy();
    } catch (error) {
      console.warn('[binding] sound cleanup failed', String(error));
    }
    this.bindingSound = null;
  },
  async scan() {
    if (this.data.bound || this.data.busy) return;
    if (!gameClient.configured()) {
      this.setData({ status: '绑定服务尚未配置' });
      return;
    }
    const viewportHeight = typeof window === 'undefined' ? 0 : Number(window.innerHeight);
    if (this.hostTarget === '_current' || (!this.hostTarget && viewportHeight > 0 && viewportHeight <= 170)) {
      this.setData({ status: '双击全屏开始扫码' });
      return;
    }
    const revision = ++this.revision;
    this.operation = new AbortController();
    const { signal } = this.operation;
    this.setData({ busy: true, status: '正在读取 Rokid 账号…' });
    let hintTimer = null;
    try {
      let credentials = await getRokidCredentials({ signal });
      if (!this.visible || revision !== this.revision) return;
      const readAt = Date.now();
      this.setData({ status: '将小程序绑定码对准框内' });
      hintTimer = setTimeout(() => {
        if (this.visible && revision === this.revision) {
          this.setData({ status: '还没识别到绑定码，请对准小程序里带倒计时的二维码' });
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
      this.setData({ status: '正在绑定微信…' });
      if (Date.now() - readAt >= profileRefreshMs) {
        const renewed = await getRokidCredentials({ signal });
        if (!this.visible || revision !== this.revision) return;
        if (credentials.accountId !== renewed.accountId) throw new Error('Rokid 账号已切换，请重新扫码');
        credentials = renewed;
      }
      const saved = await gameClient.claim(raw, credentials, signal);
      if (!this.visible || revision !== this.revision) return;
      gameClient.acceptSession(saved);
      this.refreshAccount();
      this.showBindingSuccess();
    } catch (error) {
      if (this.visible && revision === this.revision) {
        const status = error.code === 'ROKID_ALREADY_BOUND' ? '已有绑定，请先在原微信账号的小程序解除绑定'
          : error.code === 'ROKID_VERIFICATION_FAILED' ? 'Rokid 账号校验失败，请重新进入扫码页'
          : error.message || '扫码失败，请重新对准后再试';
        this.setData({ status });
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
        this.setData({ status: error.status === 401 ? '登录已失效，请重新扫码绑定。' : '上传未完成，成绩已保存在此账号下，可稍后重试。' });
      }
    } finally { if (revision === this.revision) this.setData({ busy: false }); }
  },
  async logout() {
    const revision = ++this.revision;
    const linked = Boolean(gameClient.session()?.rokidBound);
    this.setData({ busy: true });
    let status;
    try {
      await gameClient.logout();
      status = linked ? '已解除绑定，可以重新扫码' : '已退出。换人使用时，请让新玩家重新扫码绑定。';
    } catch (error) {
      status = error.status === 401 ? '登录已失效，请返回游戏重新验证账号'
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
    <view ink:if="{{view === 'scan'}}" class="finder">
      <text class="finder-status">{{status}}</text>
      <view class="finder-frame {{bound ? 'finder-bound' : ''}}"></view>
      <text class="finder-exit" bindtap="exitScan">单击退出</text>
    </view>
    <text ink:if="{{view !== 'scan'}}" class="hint">{{view === 'board' && period === 'week' ? '周一00:00起 · 北京时间 · 滑动选项' : '滑动选择 · 单击确认'}}</text>
  </view>
</page>

<style>
.account { padding: 4px 54px; color: #ffffff; background: #000; display: flex; flex-direction: column; gap: 2px; }
.account-section { display: flex; flex-direction: column; gap: 2px; }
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
.finder { display: flex; flex-direction: column; align-items: center; gap: 6px; padding-top: 6px; }
.finder-status { font-size: 14px; line-height: 19px; text-align: center; }
.finder-frame { width: 116px; height: 74px; border: 2px solid #b8b8b8; }
.finder-bound { border-color: #ffffff; }
.finder-exit { font-size: 12px; line-height: 16px; color: #cccccc; }
@media (target: _blank) {
  .finder { padding-top: 32px; gap: 12px; }
  .finder-frame { width: 168px; height: 168px; }
}
</style>
