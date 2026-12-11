const familiarCue = 360;
const learningCue = 750;

// The original hand-drawn games predate catalog `type` metadata. Group them
// with the same operation in the catalog instead of treating every skin as new.
const legacyMechanisms = {
  moon: 'catch',
  monday: 'readyOnly',
  'bill-pop': 'catch',
  tune: 'dial',
  'lamp-blanket': 'repeat',
  count: 'count',
  bridge: 'catch',
};
const openingTiming = new Set(['catch', 'readyOnly', 'dial', 'meter', 'repeat', 'count']);

export function createSprintCueState() {
  return { seen: new Set(), slot: null, duration: null };
}

export function sprintCueDuration(state, blockIndex, roundIndex, game, profile) {
  if (game.campaignMotor) return 1200;
  const slot = `${blockIndex}:${roundIndex}:${game.id}`;
  // A repeated preparation of this round must not consume its learning cue.
  if (state.slot === slot) return state.duration;

  // Boss instructions remain a separate first encounter, even when their
  // ordinary practice games share an outer type or an operation chain.
  const boss = game.id === 'boss' || game.id.startsWith('boss-');
  const mechanism = boss ? `boss:${game.id}`
    : game.mechanism?.(profile) || legacyMechanisms[game.id] || game.type || game.id;
  const lesson = profile.openingLesson || '';
  const key = `${mechanism}:${game.campaignTier ?? profile.tier}:${lesson}`;
  const first = !state.seen.has(key);
  state.seen.add(key);

  const opening = blockIndex === 0;
  const needsLesson = lesson || !openingTiming.has(mechanism);
  const duration = first && (!opening || needsLesson) ? learningCue
    : opening ? Math.max(450, 700 - roundIndex * 50) : familiarCue;
  state.slot = slot;
  state.duration = duration;
  return duration;
}
