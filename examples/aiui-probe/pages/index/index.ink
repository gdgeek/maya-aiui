<script setup>
const width = 344;
const height = 62;
const trackStart = 20;
const trackLength = 304;
const pulseWidth = 6;
const roundMs = 4000;
const targetStart = 0.46;
const targetEnd = 0.60;
const foreground = '#c4ffae';
const dim = '#56a94f';

function now() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export default {
  data: {
    title: '校准脉冲',
    prompt: '单击开始',
  },

  onLoad(query) {
    this.inputCode = query?.input === 'GlobalHook' ? 'GlobalHook' : 'Enter';
    this.phase = 'ready';
    this.frame = null;
    this.progress = 0;
  },

  onReady() {
    this.context = wx.createCanvasContext('pulse-track');
    this.paint();
  },

  onShow() {
    if (this.context) this.paint();
  },

  onHide() {
    this.stopFrame();
    this.keyHeld = false;
    this.phase = 'ready';
    this.progress = 0;
    this.setData({ title: '校准脉冲', prompt: '单击开始' });
  },

  onUnload() {
    this.stopFrame();
    this.context = null;
  },

  onKeyDown(event) {
    if (!event.repeat) console.log('[pulse] down', event.code);
    if (!this.context || event.code !== this.inputCode || event.repeat || this.keyHeld) return;
    event.preventDefault();
    this.keyHeld = true;

    if (this.phase === 'playing') {
      this.progress = Math.min(1, (now() - this.startedAt) / roundMs);
      this.finishRound(this.progress >= targetStart && this.progress <= targetEnd);
      return;
    }

    if (this.phase === 'result' && now() - this.endedAt < 400) return;
    this.startRound();
  },

  onKeyUp(event) {
    console.log('[pulse] up', event.code);
    if (event.code !== this.inputCode && event.code !== 'Enter') return;
    event.preventDefault();
    if (event.code === this.inputCode) this.keyHeld = false;
  },

  startRound() {
    this.phase = 'playing';
    this.progress = 0;
    this.startedAt = now();
    this.setData({ title: '锁定！', prompt: '脉冲进框时单击' });
    this.paint();
    this.queueFrame();
  },

  queueFrame() {
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.progress = Math.min(1, (now() - this.startedAt) / roundMs);
      if (this.progress >= 1) {
        this.finishRound(false);
        return;
      }
      this.paint();
      this.queueFrame();
    });
  },

  stopFrame() {
    if (this.frame === null) return;
    cancelAnimationFrame(this.frame);
    this.frame = null;
  },

  finishRound(hit) {
    this.stopFrame();
    this.phase = 'result';
    this.endedAt = now();
    this.setData({ title: hit ? '锁定成功' : '校准失败', prompt: '单击重试' });
    this.paint();
  },

  paint() {
    const ctx = this.context;
    const targetX = trackStart + targetStart * trackLength;
    const targetWidth = (targetEnd - targetStart) * trackLength;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = dim;
    ctx.fillRect(trackStart, 30, trackLength, 2);
    ctx.strokeStyle = foreground;
    ctx.lineWidth = 2;
    ctx.strokeRect(targetX, 12, targetWidth, 38);
    ctx.fillStyle = foreground;
    ctx.fillRect(
      trackStart + this.progress * trackLength - pulseWidth / 2,
      20,
      pulseWidth,
      22,
    );
    ctx.flush();
  },
};
</script>

<page>
  <view class="stage">
    <text class="title">{{ title }}</text>
    <canvas id="pulse-track" width="344" height="62" class="track"></canvas>
    <text class="prompt">{{ prompt }}</text>
  </view>
</page>

<style>
.stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 5px 0;
  color: #c4ffae;
  background-color: #000000;
}

.title {
  font-size: 24px;
  font-weight: bold;
}

.track {
  width: 344px;
  height: 62px;
}

.prompt {
  font-size: 18px;
}
</style>
