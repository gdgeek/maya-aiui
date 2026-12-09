// Shared by hosts that provide a Canvas 2D context, a clock and single taps.
export function createRoundState(game, random, profile) {
  return Object.assign(game.create(random, profile), profile);
}

export function roundInstruction(game, state) {
  return game.instruction?.(state) || game.prompt;
}

function timeoutVerdict(game, state) {
  return game.timeout(state) ? 'win' : 'lose';
}

export function updateRound(game, progress, state) {
  const expired = progress >= 1;
  const step = expired ? null : game.step?.(progress, state);
  const hint = game.hint?.(progress, state);
  if (step) return { hint, verdict: step };
  if (expired) return { hint, verdict: timeoutVerdict(game, state) };
  return { hint, verdict: game.failed?.(progress, state) ? 'lose' : null };
}

export function tapRound(game, progress, state) {
  return progress >= 1 ? timeoutVerdict(game, state) : game.tap(progress, state);
}

export function drawRound(ctx, game, progress, state) {
  const elapsed = Math.max(0, Math.min(1, progress));
  game.draw(ctx, elapsed, state);

  const start = 22;
  const remaining = 300 * (1 - elapsed);
  ctx.fillStyle = '#666666';
  ctx.fillRect(start, 87, 300, 1);
  for (let mark = 0; mark <= 6; mark++) {
    ctx.fillRect(start + mark * 50, 83, 1, 5);
  }
  if (remaining > 0) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(start, 85, remaining, 2);
    ctx.fillRect(start + Math.max(0, remaining - 2), 83, Math.min(2, remaining), 5);
  }
}
