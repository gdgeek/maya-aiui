function nativeRuntime() {
  if (typeof speechSynthesis === 'undefined' || typeof speechSynthesis.synthesize !== 'function'
    || typeof SpeechSynthesisUtterance !== 'function' || typeof SpeechAudioPlayer !== 'function') return null;
  return {
    createUtterance: text => new SpeechSynthesisUtterance(text),
    synthesize: (utterance, options) => speechSynthesis.synthesize(utterance, options),
    createPlayer: task => new SpeechAudioPlayer(task),
  };
}

// Dedicated synthesis tasks avoid touching AIUI's shared speak() queue. Its
// utterance lifecycle and global cancel() are not currently exposed by AIUI.
export function createAnnouncer({
  onSpeakingChange = () => {},
  voice = 'female-tianmei',
  getRuntime = nativeRuntime,
  timeoutMs = 15000,
  warn = error => console.warn('[announcer]', String(error)),
} = {}) {
  let queue = [];
  let active = null;
  let destroyed = false;
  let speaking = false;

  function report(error) {
    try { warn(error); } catch { /* Logging must not interrupt game input. */ }
  }

  function safely(action) {
    try {
      const result = action();
      if (result && typeof result.then === 'function') Promise.resolve(result).catch(report);
      return result;
    } catch (error) { report(error); return undefined; }
  }

  function setSpeaking(value) {
    if (speaking === value) return;
    speaking = value;
    safely(() => onSpeakingChange(value));
  }

  function current(entry) {
    return !destroyed && active === entry && !entry.done;
  }

  function observeTask(entry, task) {
    if (task?.finished && typeof task.finished.then === 'function') {
      Promise.resolve(task.finished).catch(error => {
        if (!current(entry)) return;
        report(error);
        finish(entry, false);
      });
    }
  }

  function abortTask(task) {
    if (task && task.state !== 'completed' && task.state !== 'aborted') safely(() => task.abort?.());
  }

  function listen(entry, target, name, callback) {
    if (!target) return false;
    const handler = (...args) => { if (current(entry)) callback(...args); };
    if (typeof target[`on${name}`] === 'function') {
      target[`on${name}`](handler);
      entry.cleanup.push(() => target[`off${name}`]?.(handler));
      return true;
    }
    if (typeof target.addEventListener === 'function') {
      const event = name.toLowerCase();
      target.addEventListener(event, handler);
      entry.cleanup.push(() => target.removeEventListener?.(event, handler));
      return true;
    }
    return false;
  }

  function finish(entry, success) {
    if (entry.done) return;
    entry.done = true;
    if (entry.timer != null) clearTimeout(entry.timer);
    for (const cleanup of entry.cleanup) safely(cleanup);
    if (!success) {
      safely(() => entry.controller?.abort());
    }
    abortTask(entry.task);
    if (entry.player) {
      safely(() => entry.player.stop());
      safely(() => entry.player.destroy());
    }
    if (active === entry) {
      active = null;
      setSpeaking(false);
    }
    entry.resolve(Boolean(success));
    pump();
  }

  async function start(entry, runtime) {
    try {
      const utterance = runtime.createUtterance(entry.text);
      if (voice) utterance.voice = voice;
      const options = { subtitles: 'none' };
      if (entry.controller) options.signal = entry.controller.signal;
      const task = await runtime.synthesize(utterance, options);
      observeTask(entry, task);
      if (!current(entry)) { abortTask(task); return; }
      entry.task = task;
      if (!task || task.state === 'errored' || task.state === 'aborted') { finish(entry, false); return; }
      listen(entry, task, 'Error', error => { report(error); finish(entry, false); });
      listen(entry, task, 'Abort', () => finish(entry, false));
      const player = runtime.createPlayer(task);
      entry.player = player;
      if (!current(entry)) {
        if (player) { safely(() => player.stop()); safely(() => player.destroy()); }
        return;
      }
      if (!player) { finish(entry, false); return; }
      const audio = player.audioPlayer;
      const observesStart = listen(entry, audio, 'Play', () => setSpeaking(true));
      listen(entry, audio, 'Ended', () => finish(entry, true));
      listen(entry, audio, 'Error', error => { report(error); finish(entry, false); });
      if (!observesStart) setSpeaking(true);
      const result = player.play();
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).then(() => {
          // A deferred play must not restore sound after hide/unload canceled it.
          if (!current(entry)) safely(() => player.stop());
        }, error => {
          if (!current(entry)) return;
          report(error);
          finish(entry, false);
        });
      }
    } catch (error) {
      if (!current(entry)) return;
      report(error);
      finish(entry, false);
    }
  }

  function pump() {
    if (destroyed || active || queue.length === 0) return;
    const entry = queue.shift();
    active = entry;
    const runtime = safely(getRuntime);
    if (!runtime) { finish(entry, false); return; }
    entry.controller = typeof AbortController === 'function' ? new AbortController() : null;
    entry.timer = setTimeout(() => finish(entry, false), Math.max(1, Number(timeoutMs) || 15000));
    start(entry, runtime);
  }

  function cancel() {
    const canceled = queue;
    queue = [];
    for (const entry of canceled) { entry.done = true; entry.resolve(false); }
    if (active) finish(active, false);
  }

  return {
    // Resolves after playback, or false on cancellation/unavailable speech. Game
    // transitions should call this without awaiting the optional announcement.
    say(text) {
      if (destroyed || typeof text !== 'string' || !text.trim()) return Promise.resolve(false);
      return new Promise(resolve => {
        queue.push({ text: text.trim(), resolve, done: false, cleanup: [] });
        pump();
      });
    },
    cancel,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancel();
    },
  };
}
