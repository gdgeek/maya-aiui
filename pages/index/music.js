import { createMusicRatePlayer } from './music-rate-player.js';

const tracks = {
  menu: { volume: 0.20 },
  workshop: { volume: 0.22 },
  arcade: { volume: 0.22 },
  shuffle: { volume: 0.22 },
  rush: { volume: 0.22 },
  boss: { volume: 0.22 },
  challenge: { volume: 0.21 },
  clear: { volume: 0.24, once: true },
  result: { volume: 0.18 },
};
const roundTracks = ['workshop', 'arcade', 'shuffle'];

// Hold a loop across a group of related actions. Give the memory sequence
// a calmer bed, then pick up speed at the mine and the market's closing rush.
function campaignTrack(offset) {
  if (offset < 5) return 'workshop';
  if (offset < 10) return 'shuffle';
  if (offset < 15) return 'arcade';
  if (offset < 19) return 'workshop';
  if (offset === 19) return 'arcade';
  if (offset < 26) return 'shuffle';
  if (offset < 32) return 'arcade';
  return 'rush';
}

export function musicTrackForState(state) {
  const phase = state.phase === 'help' ? state.helpReturn?.phase :
    state.phase === 'endlessExit' ? 'playing' : state.phase;
  if (phase === 'celebrate') return 'clear';
  if (['sprintResult', 'defeat', 'bossFailed', 'chapterClear', 'campaignClear'].includes(phase)) return 'result';
  if (!['cue', 'playing', 'result'].includes(phase)) return 'menu';
  if (state.mode === 'sprint') return 'challenge';
  if (state.game?.musicTrack) return state.game.musicTrack;
  if (state.isBoss) return 'boss';
  if (state.game?.id === 'endless-descent') return 'arcade';
  if (state.mode === 'campaign' && Number.isInteger(state.checkpoint?.offset)) {
    // A win advances the checkpoint before the outgoing animation plays.
    return campaignTrack(Math.max(0,state.checkpoint.offset - (phase === 'result' && state.hit ? 1 : 0)) % 40);
  }
  const section = state.run?.chapter || 0;
  if (state.roundState?.tier >= 2 || state.run?.loop > 1) return 'rush';
  return roundTracks[section % roundTracks.length];
}

function nativePlayer() {
  return typeof AudioPlayer === 'function' ? new AudioPlayer() : null;
}

// One decoder is shared by all music. Sound remains dedicated to short game cues.
export function createMusicPlayer({ createPlayer = nativePlayer, createRatePlayer = createMusicRatePlayer,
  warn = (error) => console.warn('[music]', String(error)) } = {}) {
  let player = null;
  let ratePlayer = false;
  let rateUnavailable = false;
  let rate = 1;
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
    try {
      const value = action();
      if (value && typeof value.then === 'function') Promise.resolve(value).catch(warn);
      return value;
    }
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
      if (audio !== player || sourceGeneration !== generation) return;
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

  function releasePlayer() {
    generation++;
    attempt++;
    detach();
    if (player) {
      safely(() => player.stop());
      safely(() => player.destroy());
    }
    player = null;
    applied = null;
    ratePlayer = false;
  }

  function savedPosition() {
    const seconds = applied === selected && safely(() => player?.currentTime);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  }

  function recoverFilePlayback(error) {
    const position = savedPosition();
    rateUnavailable = true;
    warn(error);
    releasePlayer();
    apply(false, position);
  }

  function apply(interaction = false, position = 0) {
    if (!visible || !selected || destroyed || (selected === applied && ended)) return;
    if (rate === 1 && ratePlayer) {
      position = savedPosition();
      releasePlayer();
    } else if (rate !== 1 && !rateUnavailable && !ratePlayer) {
      const accelerated = safely(createRatePlayer);
      if (accelerated) {
        position = savedPosition();
        releasePlayer();
        player = accelerated;
        ratePlayer = true;
      } else rateUnavailable = true;
    }
    if (!player) {
      player = safely(createPlayer) || null;
      if (!player) return;
      safely(() => { player.autoplay = false; });
    }
    if (ratePlayer) {
      try { player.rate = rate; }
      catch (error) { recoverFilePlayback(error); return; }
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
      // Local Ogg/Opus keeps every track offline within the AIX size budget.
      const source = `/assets/music/${selected}.ogg`;
      const current = () => !destroyed && sourceGeneration === generation && applied === sourceTrack;
      listeners = {
        Canplay: () => {
          if (!current()) return;
          if (position) {
            const at = position;
            position = 0;
            safely(() => { player.currentTime = at; });
          }
          // AIUI 0.21 can reset volume while replacing or preparing the source.
          safely(() => { player.volume = volume(applied); });
          ready = true;
          play();
        },
        Error: (error) => {
          if (!current()) return;
          if (ratePlayer) { recoverFilePlayback(error); return; }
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
      rate = Number.isFinite(options.rate) && options.rate > 0 ? options.rate : 1;
      if (rate === 1) rateUnavailable = false;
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
      if (ratePlayer && pending) safely(() => player.unlock());
      apply(true);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      visible = false;
      releasePlayer();
      selected = null;
    },
  };
}
