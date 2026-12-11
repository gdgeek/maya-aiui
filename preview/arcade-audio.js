// This is also the preview server's complete WAV allowlist. Never construct
// a request from a game ID, user input or a path supplied by a client.
const cues = ['tap', 'click', 'pop', 'chime', 'low', 'high', 'land', 'dash', 'step1', 'step2', 'step3', 'perfect', 'streak'];
export const previewClips = Object.freeze({
  start: 'start.wav', beat: 'beat.wav', win: 'repair.wav', lose: 'fault.wav',
  ...Object.fromEntries(cues.map(name => [name, 'cue-' + name + '.wav'])),
});

export function createPreviewAudio(reviewToggle) {
  const toggle = document.getElementById('soundToggle');
  const clips = new Map(), active = new Map(), loading = new Set();
  let context, enabled = false, destroyed = false;
  let starBuffer, star, deadline = 0;
  const available = typeof window.AudioContext === 'function';

  function indicate(message) {
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.querySelector('span').textContent = message || (enabled ? '声音开' : '声音关');
    if (reviewToggle) {
      reviewToggle.setAttribute('aria-pressed',String(enabled));
      reviewToggle.textContent = message || (enabled ? '声音开' : '声音关');
    }
    toggle.title = enabled ? '关闭操作音效和接星音乐' : '开启操作音效和接星音乐';
  }

  async function load(name, file) {
    if (clips.has(name) || loading.has(name)) return;
    loading.add(name);
    try {
      const response = await fetch('/assets/' + file);
      if (!response.ok) return;
      const clip = await context.decodeAudioData(await response.arrayBuffer());
      if (!destroyed) clips.set(name, clip);
    } catch { /* One missing clip must not interrupt play. */ }
    finally { loading.delete(name); }
  }

  async function loadStars() {
    if (starBuffer || loading.has('star')) return;
    loading.add('star');
    try {
      const { starSamples } = await import('../pages/index/star-music.js');
      if (destroyed) return;
      const buffer = context.createBuffer(1, 4 * 22050, 22050);
      for (let part = 0; part < 4; part++) buffer.copyToChannel(starSamples(part), 0, part * 22050);
      starBuffer = buffer;
    } catch { /* The visual star countdown is independent of audio. */ }
    finally { loading.delete('star'); }
  }

  function release(source) {
    const gain = active.get(source);
    if (!gain) return;
    active.delete(source);
    source.onended = null;
    source.disconnect();
    gain.disconnect();
    if (source === star) star = null;
  }

  function silence(source) {
    try { source.stop(); } catch {}
    release(source);
  }

  function stop() {
    for (const source of active.keys()) silence(source);
    deadline = 0;
  }

  async function unlock() {
    if (!enabled || destroyed) return;
    try {
      context ??= new window.AudioContext();
      if (context.state !== 'running') await context.resume();
    } catch {
      if (!enabled || destroyed) return;
      enabled = false;
      stop();
      indicate('重试声音');
    }
  }

  function change(event) {
    enabled = !enabled;
    indicate();
    if (enabled) {
      unlock();
      if (enabled) {
        for (const [name, file] of Object.entries(previewClips)) load(name, file);
        loadStars();
      }
    } else stop();
    // Pointer users can immediately resume playing with Space. Keyboard
    // users keep focus on the toggle and can change their selection again.
    if (event.detail && (!reviewToggle || event.currentTarget !== reviewToggle)) document.getElementById('screen').focus({ preventScroll: true });
  }

  function start(buffer, volume, offset = 0) {
    if (!enabled || destroyed || !buffer || context?.state !== 'running') return null;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(context.destination);
    source.onended = () => release(source);
    active.set(source, gain);
    try { source.start(0, offset); }
    catch { release(source); return null; }
    return source;
  }

  // Never queue short cues. A decoded tap from an earlier round would be
  // indistinguishable from an instruction to tap in the current round.
  function play(name) {
    start(clips.get(name), name === 'beat' ? 0.14 : 0.26);
  }

  // Treat the four bars as one phrase so animation frames can't introduce
  // gaps. On resume, late load or a fresh pickup, seek using simulation time.
  function syncStar(part, until, tick) {
    const live = Number.isInteger(part) && part >= 0 && part < 4 && until > tick;
    if (star && (!live || deadline !== until)) silence(star);
    if (!live || star || !starBuffer) return;
    deadline = until;
    star = start(starBuffer, 0.36, Math.max(0, 4 - (until - tick) / 120));
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    enabled = false;
    toggle.removeEventListener('click', change);
    reviewToggle?.removeEventListener('click',change);
    stop();
    clips.clear();
    starBuffer = null;
    context?.close().catch(() => {});
  }

  toggle.disabled = !available;
  if (reviewToggle) {
    reviewToggle.disabled = !available;
    if (available) reviewToggle.addEventListener('click',change);
  }
  indicate(available ? undefined : '无声音');
  if (available) toggle.addEventListener('click', change);
  else toggle.title = '浏览器不支持游戏声音';
  return { unlock, play, syncStar, stop, destroy };
}
