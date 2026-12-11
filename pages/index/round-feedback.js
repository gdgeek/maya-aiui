import { createArcadeCues, memoryAudio } from './arcade-cues.js';

// The two hosts advance this alongside simulation, never from draw/help.
// Keep time in the host clock so slowing a retry also preserves real spacing
// between sounds. No timers can fire after a pause or leak into another round.
export function createRoundFeedback(game, duration, play) {
  const cues = createArcadeCues(game);
  // A warning beep can sound like an instruction to tap. Silence it on both
  // variants of a wait-or-tap puzzle so audio never gives away the answer.
  const allowBeat = !game.endless && !game.campaignMotor
    && !['strange-01', 'strange-12', 'iq-04', 'iq-03'].includes(game.id);
  let beat = 0, lastAction = -Infinity, lastStep = -Infinity, rewardDelay = 0, pending = null;

  function action(name, progress, state) {
    if (!name || game.starPart?.(state) != null) return;
    lastAction = progress * duration;
    if (name.startsWith('step')) lastStep = lastAction;
    play(name);
  }

  return {
    update(progress, state, verdict, countdown = true) {
      // A solved cup or pipe can reach timeout less than one note after
      // the final tap. Preserve only the remaining part of that note.
      if (verdict==='win') rewardDelay=Math.max(rewardDelay,110-(progress*duration-lastStep));
      if (verdict && (!game.completedSteps || verdict!=='win')) return;
      const name=cues.update(progress,state,verdict);
      action(name,progress,state);
      if (verdict) {
        if (name) rewardDelay=110;
        return;
      }
      if (!allowBeat || !countdown || memoryAudio(game,state)) return;
      const elapsed = progress * duration;
      const left = duration - elapsed;
      const next = left <= 450 ? 2 : left <= 900 ? 1 : 0;
      if (next <= beat) return;
      beat = next;
      // Consume this warning silently while the last action plays out.
      // A later correction must not replay a beat whose deadline has passed.
      if (elapsed - lastAction >= 220 && state.solvedAt == null && !game.handsOff?.(progress,state)) play('beat');
    },
    tap(progress, state, verdict) {
      const name = cues.tap(progress, state, verdict);
      if (verdict==='win') rewardDelay=name ? (game.id==='iq-03'?190:110)
        : Math.max(0,110-(progress*duration-lastStep));
      if (!verdict || (verdict==='win' && name)) action(name, progress, state);
    },
    finish(hit, perfect, combo) {
      if (game.endless) return;
      const tone = !hit ? 'lose' : combo > 0 && combo % 5 === 0 ? 'streak' : perfect ? 'perfect' : 'win';
      if (hit && rewardDelay) pending = tone;
      else play(tone);
    },
    resultFrame(elapsed) {
      if (!pending || elapsed < rewardDelay) return;
      const tone = pending;
      pending = null;
      if (elapsed < 400) play(tone);
    },
  };
}
