import { box, bright, middle, path, quiet, rect } from './catalog-art.js';

export function sequenceRound({ id, title, type, winLine, loseLine, stages, partCounts, fallbackCount = stages.length }) {

  function partCount(profile) {
    return partCounts?.[profile?.tier] ?? fallbackCount;
  }

  function localProgress(progress, state) {
    return Math.max(0, Math.min(1, progress * state.parts.length - state.cursor));
  }

  function currentState(state) {
    const active = state.parts[state.cursor];
    active.difficulty = state.difficulty || 0;
    active.duration = state.duration / state.parts.length;
    return active;
  }

  function advance(progress, state) {
    const count = state.parts.length;
    while (state.cursor < count && progress * count >= state.cursor + 1) {
      if (!state.done && !stages[state.cursor].timeout(currentState(state))) return 'lose';
      state.cursor++;
      state.done = false;
    }
    if (state.cursor === count) return 'win';
    if (!state.done && stages[state.cursor].failed?.(localProgress(progress, state), currentState(state))) {
      return 'lose';
    }
    return null;
  }

  return {
    id, title, type, winLine, loseLine,
    prompt: stages[0].prompt,
    mechanism(profile) {
      // Skin names and the outer relay type do not describe the operations a
      // player must learn. Expose the active chain without creating game state.
      return stages.slice(0, partCount(profile))
        .map(stage => stage.mechanism?.(profile) || stage.type || stage.id).join('>');
    },
    create(random, profile) {
      const count = partCount(profile);
      const local = profile && { ...profile, duration: profile.duration / count };
      return { cursor: 0, done: false, parts: stages.slice(0, count).map(stage => stage.create(random, local)) };
    },
    instruction(state) {
      return stages[0].instruction?.(state.parts[0]) || stages[0].prompt;
    },
    hint(progress, state) {
      const active = stages[state.cursor];
      if (state.cursor >= state.parts.length) return '';
      if (state.done) return '这步好了，等下一步';
      const part = currentState(state);
      return active.hint?.(localProgress(progress, state), part) || active.instruction?.(part) || active.prompt;
    },
    draw(ctx, progress, state) {
      const count = state.parts.length;
      const index = Math.min(count - 1, state.cursor);
      const part = state.parts[index];
      part.difficulty = state.difficulty || 0;
      part.duration = state.duration / count;
      stages[index].draw(ctx, Math.min(1, progress * count - index), part);
      for (let step = 0; step < count; step++) {
        const x = 309;
        const y = 13 + step * 18;
        const complete = step < state.cursor || (step === state.cursor && state.done);
        box(ctx, x, y, 14, 14, step === state.cursor ? bright : quiet);
        if (complete) path(ctx, bright, 2, [x + 3, y + 7, x + 6, y + 10, x + 11, y + 4]);
        else if (step === state.cursor) rect(ctx, x + 5, y + 4, 4, 6, middle);
      }
    },
    tap(progress, state) {
      const verdict = advance(progress, state);
      if (verdict || state.done) return verdict;
      const result = stages[state.cursor].tap(localProgress(progress, state), currentState(state));
      if (result !== 'win') return result;
      state.done = true;
      return state.cursor === state.parts.length - 1 ? 'win' : null;
    },
    step: advance,
    timeout(state) {
      return advance(1, state) === 'win';
    },
    retryHint(state) {
      const index = Math.min(state.cursor, state.parts.length - 1);
      return stages[index].retryHint?.(state.parts[index]) || stages[index].instruction?.(state.parts[index]) || stages[index].prompt;
    },
  };
}
