function openContext() {
  return typeof AudioContext === 'function' ? new AudioContext() : null;
}

async function readPackagedAudio(path) {
  // AIUI fetch resolves a leading slash against the installed package root.
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Music could not be read (${response.status}): ${path}`);
  return response.arrayBuffer();
}

export function createMusicRatePlayer({ createContext = openContext, readBytes = readPackagedAudio } = {}) {
  const context = createContext();
  if (!context) return null;
  const gain = context.createGain();
  gain.connect(context.destination);
  let canPlay, onError, onEnded;
  let buffer = null;
  let source = null;
  let generation = 0;
  let wantsPlay = false;
  let position = 0;
  let started = 0;
  let rate = 1;

  function currentTime() {
    if (!source) return position;
    const elapsed = position + (context.currentTime - started) * rate;
    return source.loop ? elapsed % buffer.duration : Math.min(elapsed, buffer.duration);
  }

  function arrangeRate(node, value) {
    const speed = node.playbackRate;
    if (!speed || value > speed.maxValue) throw new RangeError(`Unsupported audio playback rate: ${value}`);
    speed.value = value;
  }

  function stop() {
    wantsPlay = false;
    position = 0;
    if (!source) return;
    const node = source;
    source = null;
    node.onended = null;
    node.stop();
    node.disconnect();
  }

  function start(loop) {
    if (!wantsPlay || !buffer || source) return;
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = loop;
    arrangeRate(node, rate);
    node.connect(gain);
    position = loop ? position % buffer.duration : Math.min(position, buffer.duration);
    started = context.currentTime;
    node.onended = () => {
      if (source !== node) return;
      source = null;
      position = buffer.duration;
      node.disconnect();
      onEnded?.();
    };
    node.start(0, position);
    source = node;
  }

  function resume() {
    const id = generation;
    function failed(error) {
      if (id !== generation || !wantsPlay) return;
      const message = String(error?.message ?? error);
      if (error?.name === 'NotAllowedError' || /autoplay|user (?:activation|gesture|interaction)/i.test(message)) {
        throw error;
      }
      onError?.(error);
    }
    try { return Promise.resolve(context.resume()).catch(failed); }
    catch (error) { return failed(error); }
  }

  return {
    loop: false,
    set volume(value) { gain.gain.value = value; },
    get currentTime() { return currentTime(); },
    set currentTime(value) { position = value; },
    set rate(value) {
      if (rate === value) return;
      if (source) {
        const at = currentTime();
        arrangeRate(source, value);
        position = at;
        started = context.currentTime;
      }
      rate = value;
    },
    set src(path) {
      stop();
      buffer = null;
      const id = ++generation;
      Promise.resolve().then(() => readBytes(path)).then(bytes => {
        if (id !== generation) return null;
        return context.decodeAudioData(bytes);
      }).then(audio => {
        if (id !== generation) return;
        if (!(audio?.duration > 0)) throw new Error(`Music decoded an empty track: ${path}`);
        buffer = audio;
        canPlay?.();
        if (id === generation) start(this.loop);
      }).catch(error => { if (id === generation) onError?.(error); });
    },
    onCanplay(callback) { canPlay = callback; },
    offCanplay() { canPlay = null; },
    onError(callback) { onError = callback; },
    offError() { onError = null; },
    onEnded(callback) { onEnded = callback; },
    offEnded() { onEnded = null; },
    play() {
      wantsPlay = true;
      try { start(this.loop); }
      catch (error) { onError?.(error); return; }
      return resume();
    },
    unlock() {
      if (wantsPlay) return resume();
    },
    pause() {
      wantsPlay = false;
      return context.suspend();
    },
    stop,
    destroy() {
      generation++;
      stop();
      gain.disconnect();
      buffer = null;
      return context.close();
    },
  };
}
