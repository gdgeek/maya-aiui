// Compare the fresh layout, never a board the player has already changed.
// In comparisons, vary the example on display without selecting for the
// hidden answer. Otherwise "change puzzle" can mean "reverse your answer".
function observationKey(game,s) {
  switch (game.id) {
    case 'strange-01': return s.left;
    case 'strange-12': return (s.roundSeed&1) ? 'R'+s.right : 'L'+s.left;
    // Both starting lenses are visible. Do not favour a different second
    // gate while the player is still deciding whether to hold the first.
    case 'scifi-01': return s.mode+'/'+s.requests[0];
    case 'iq-01': return game.replayVariant(s);
    case 'iq-04': return s.shown.join('/');
    case 'iq-02': return s.original.join('/')+'/'+s.changes;
    case 'iq-03': return s.expected.join('/');
    default: return null;
  }
}

export function layoutSample(game,state) {
  const observation=observationKey(game,state);
  // Mirroring the tray can still give the exact same first white window.
  const key=game.id==='retro-03' ? state.target+'/'+state.dwell : observation ?? game.replayVariant?.(state);
  return {seed:state.roundSeed,key,observe:observation!=null};
}

// Keep only a few recent layouts in the current page. Rehearsing the same
// seed does not push other layouts out of the history.
export function rememberLayout(history,id,sample) {
  if(!sample) return;
  const previous=history.get(id) || [];
  history.set(id,[sample,...previous.filter(item=>item.seed!==sample.seed)].slice(0,4));
}

function freshness(recent,sample) {
  const index=recent.findIndex(item=>item.key===sample.key);
  return index<0 ? recent.length : index;
}

// Only spend a third draw if both candidates repeat the very last clear.
// After A/B/A keep the two-draw odds so B doesn't become nearly automatic.
// Ordinary retries, first encounters and ranked play never use this.
export function returningLayout(game,recent,first,draw) {
  if (!recent?.length) return first;
  const seen=freshness(recent,layoutSample(game,first));
  if (seen===recent.length) return first;
  const other=draw();
  const next=freshness(recent,layoutSample(game,other));
  if(next>seen) return other;
  if(seen!==0) return first;
  const alternating=recent.length>=3 && recent[2].key===recent[0].key && recent[1].key!==recent[0].key;
  if(alternating) return first;
  const third=draw();
  return layoutSample(game,third).key!==recent[0].key ? third : first;
}

// An explicit web shuffle can look further. Prefer an unfamiliar visual
// pattern, then a different rhythm. Equally good candidates retain their
// random order. No rehearsal ever touches the current game state.
export function shuffleLayout(game,recent,seeds,create) {
  const current=recent[0];
  const old=current.observe ? [] : game.demo(create(current.seed));
  let best=null;
  for (const seed of new Set(seeds)) {
    if (seed===current.seed) continue;
    const state=create(seed);
    const sample=layoutSample(game,state);
    const fresh=freshness(recent,sample);
    const unseen=!recent.some(item=>item.seed===seed);
    let change=0;
    if (!sample.observe) {
      const next=game.demo(state);
      change=next.length!==old.length ? 500 :
        Math.min(500,Math.max(0,...next.map((at,i)=>Math.abs(at-old[i])*game.duration)));
    }
    if (!best || fresh>best.fresh || (fresh===best.fresh &&
        (unseen>best.unseen || (unseen===best.unseen && change>best.change)))) {
      best={seed,fresh,unseen,change};
    }
  }
  return best?.seed ?? ((current.seed+1)>>>0);
}
