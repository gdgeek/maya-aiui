// One hop of cosmetic continuity. Never copy input, timers or the next answer.
export function nextOpening(id,s,perfect) {
  // The night market passes one prop to the next celebration only.
  // Zero is a watermelon or a still night, both meaningful outcomes.
  if (id==='w2-cart' && perfect && s.cargo!=null) return {snackHat:s.cargo};
  if (id==='w2-cloth' && s.folds) return {guestCup:s.folds};
  if (id==='w2-lantern' && perfect && s.wind!=null) return {fanWind:s.wind};
  if (id==='w2-cap' && perfect) return {crownStars:s.restart!=null && s.launchedAt>=s.restart?2:1};
  if (id==='w2-dough') return {dumplingCurl:perfect?'flying':'plain'};
  if (id==='w2-rice' && perfect) return {shadesSide:s.cuts[0]?1:-1};
  if (id==='w2-pan' && perfect) return {duckSide:s.brushX<193?1:-1};
  if (id==='w2-straw') return {pearlCrown:s.returns[0]>.2?'long':'short'};
  if (id==='w2-mosquito' && s.boarded) return {rabbitAboard:true};
  if (id==='moon') return {postmark:perfect?'star':'moon'};
  if (id==='lamp-blanket') return {nightShift:!!s.covered};
  if (id==='count') return {disguise:s.breathBeat};
  if (id==='strange-01') {
    const carry={passenger:s.truth?'ghost':'duck'};
    if (s.disguise!=null) carry.disguise=s.disguise;
    return carry;
  }
  return null;
}
