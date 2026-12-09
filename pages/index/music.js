const tracks = {
  menu: { volume: 0.20 },
  workshop: { volume: 0.22 },
  arcade: { volume: 0.22 },
  shuffle: { volume: 0.22 },
  rush: { volume: 0.22 },
  boss: { volume: 0.22 },
  clear: { volume: 0.24, once: true },
  result: { volume: 0.18 },
};
const roundTracks = ['workshop', 'arcade', 'shuffle'];

export function musicTrackForState(state) {
  if (state.phase === 'celebrate') return 'clear';
  if (['sprintResult', 'defeat', 'bossFailed', 'chapterClear', 'campaignClear'].includes(state.phase)) return 'result';
  if (!['cue', 'playing', 'result'].includes(state.phase)) return 'menu';
  if (state.isBoss) return 'boss';
  const sprint = state.mode === 'sprint';
  const section = sprint ? state.sprintBlockIndex || 0 : state.run?.chapter || 0;
  if (state.roundState?.tier >= 2 || (!sprint && state.run?.loop > 1) || (sprint && section >= 3)) return 'rush';
  return roundTracks[section % roundTracks.length];
}

function nativePlayer() {
  return typeof AudioPlayer === 'function' ? new AudioPlayer() : null;
}

// One decoder is shared by all music. Sound remains dedicated to short game cues.
export function createMusicPlayer({ createPlayer = nativePlayer, warn = (error) => console.warn('[music]', String(error)) } = {}) {
  let player = null;
  let selected = null;
  let applied = null;
  let visible = false;
  let destroyed = false;
  let ducked = false;
  let speaking = false;
  let ready = false;
  let playing = false;
  let pending = false;
  let blocked = false;
  let ended = false;
  let generation = 0;
  let attempt = 0;
  let listeners = null;

  function volume(track = applied || selected) {
    return tracks[track].volume * Math.min(ducked ? 0.32 : 1, speaking ? 0.24 : 1);
  }

  function safely(action) {
    try { return action(); }
    catch (error) { warn(error); return undefined; }
  }

  function detach() {
    if (!player || !listeners) return;
    for (const [name, callback] of Object.entries(listeners)) {
      safely(() => player[`off${name}`]?.(callback));
    }
    listeners = null;
  }

  function play(interaction = false) {
    if (!player || !visible || destroyed || ended || playing || pending || (blocked && !interaction) || (!ready && !interaction)) return;
    const audio = player;
    const sourceGeneration = generation;
    const playAttempt = ++attempt;
    try {
      const result = audio.play();
      if (result && typeof result.then === 'function') {
        pending = true;
        Promise.resolve(result).then(() => {
          // A play request can finish after the page was hidden. Keep it silent.
          if (!destroyed && audio === player && sourceGeneration === generation && !visible) safely(() => audio.pause());
          if (destroyed || audio !== player || sourceGeneration !== generation || playAttempt !== attempt) return;
          pending = false;
          playing = visible;
          blocked = false;
        }, (error) => {
          if (destroyed || audio !== player || sourceGeneration !== generation || playAttempt !== attempt) return;
          pending = false;
          playing = false;
          blocked = true;
          warn(error);
        });
      } else {
        playing = true;
        blocked = false;
      }
    } catch (error) {
      pending = false;
      playing = false;
      blocked = true;
      warn(error);
    }
  }

  function apply(interaction = false) {
    if (!visible || !selected || destroyed) return;
    if (!player) {
      player = safely(createPlayer) || null;
      if (!player) return;
      safely(() => { player.autoplay = false; });
    }
    if (applied !== selected) {
      generation++;
      attempt++;
      detach();
      if (applied) safely(() => player.stop());
      applied = selected;
      ready = false;
      playing = false;
      pending = false;
      blocked = false;
      ended = false;
      const sourceGeneration = generation;
      const sourceTrack = selected;
      // Local Ogg/Opus keeps every loop offline within the AIX size budget.
      const source = `/assets/music/${selected}.${tracks[selected].once ? 'wav' : 'ogg'}`;
      const current = () => !destroyed && sourceGeneration === generation && applied === sourceTrack;
      listeners = {
        Canplay: () => {
          if (!current()) return;
          // AIUI 0.21 can reset volume while replacing or preparing the source.
          safely(() => { player.volume = volume(applied); });
          ready = true;
          play();
        },
        Error: (error) => {
          if (!current()) return;
          attempt++;
          playing = false;
          pending = false;
          blocked = true;
          warn(error);
        },
        Ended: () => {
          if (!current() || !tracks[applied].once) return;
          attempt++;
          ended = true;
          playing = false;
          pending = false;
        },
      };
      for (const [name, callback] of Object.entries(listeners)) safely(() => player[`on${name}`]?.(callback));
      safely(() => { player.loop = !tracks[selected].once; });
      safely(() => { player.volume = volume(selected); });
      safely(() => { player.src = source; });
      safely(() => { player.volume = volume(selected); });
      // Older compatible players may have no readiness callback.
      if (typeof player.onCanplay !== 'function') ready = true;
    } else safely(() => { player.volume = volume(selected); });
    play(interaction);
  }

  return {
    setSpeaking(value) {
      if (destroyed) return;
      speaking = Boolean(value);
      if (player && applied) safely(() => { player.volume = volume(applied); });
    },
    setTrack(track, options = {}) {
      if (destroyed || !tracks[track]) return;
      selected = track;
      ducked = Boolean(options.ducked);
      apply();
    },
    resume() {
      if (destroyed) return;
      visible = true;
      apply();
    },
    pause() {
      if (destroyed) return;
      visible = false;
      playing = false;
      pending = false;
      attempt++;
      if (player) safely(() => player.pause());
    },
    // Called in the input handler so runtimes with autoplay restrictions can retry.
    unlock() {
      if (destroyed || !visible) return;
      blocked = false;
      apply(true);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      visible = false;
      generation++;
      attempt++;
      detach();
      if (player) {
        safely(() => player.stop());
        safely(() => player.destroy());
      }
      player = null;
      selected = null;
    },
  };
}
