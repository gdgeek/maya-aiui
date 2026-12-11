// Both endless games advance in deterministic 120 Hz ticks. A checkpoint
// contains the generator, moving objects and timers, but no avatar or account.
// Save every input *after* it acts so seeking never needs to invent a tap.
const hz = 120;
const windowTicks = 4 * hz;
const stride = hz / 4;
const maxFrames = 48;
const progressAt = (tick,s) => tick*1000/(hz*s.duration);

// State is plain data. Preserve undefined and non-finite timer sentinels.
function copy(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(copy);
  const result = {};
  for (const key of Object.keys(value)) result[key] = copy(value[key]);
  return result;
}

export function createEndlessReplay(game, initial) {
  return recorder(game, [copy(initial)], initial.tick);
}

// A suggestion is a short, verified alternative, never a promise about
// the rest of the run. Search only on request, with disposable copies.
function suggest(game,death,start,taps,anchor) {
  const descent=game.id==='endless-descent';
  if (descent ? !['fall','ceiling','spikes'].includes(death.ended)
    : game.id!=='endless-flight' || death.ended!=='hit') return null;
  // Promise half a second past the mistake, and test another 150 ms
  // beyond that so the practice target cannot end right on impact.
  const end=death.tick, until=end+60, checkThrough=until+18;
  // Count seeking too: after a long missed paint the nearest snapshot
  // might be minutes back. Faster shafts subdivide each physics tick.
  let budget=12000;
  const cost=descent ? Math.ceil(death.pace)+1 : 1;
  function advance(s,target,seeking=false) {
    if ((target-s.tick)*cost>budget) return false;
    while (s.tick<target) {
      // A shield hit lights invulnerability for 48 ticks. Inspect often
      // enough to catch even a charge lost and replenished mid-branch.
      const next=descent || seeking ? target : Math.min(target,s.tick+30);
      budget-=(next-s.tick)*cost;
      if (game.step(progressAt(next,s),s) || s.tick!==next || (!seeking && s.invulnerable)) return false;
    }
    return !s.ended && !s.invulnerable;
  }
  function safe(base,tap,delay) {
    const s=copy(base);
    if (tap) {
      if (!advance(s,s.tick+delay)) return false;
      if (descent && s.direction!==base.direction) return false; // wall rebound
      if (game.tap(progressAt(s.tick,s),s)) return false;
    }
    if (!advance(s,checkThrough)) return false;
    // Turning back can merely postpone the same fall. Require a real
    // landing and reject a duck already dropping out of the viewport.
    return !descent || (s.floor>base.floor && s.floor>=death.floor && s.y-s.scroll<78);
  }
  // Prefer a readable moment roughly one second before impact. Try the
  // rest of the four-second strip on a coarse grid, without building a
  // second timeline. The chosen frame already includes taps at its tick.
  const fast=descent && death.pace>1.35;
  const lead=fast ? 54 : descent ? 132 : 96;
  const gaps=[];
  for(let gap=fast ? 30 : descent ? 36 : 48;gap<=end-start;gap+=fast ? 12 : 24) gaps.push(gap);
  gaps.sort((a,b)=>Math.abs(a-lead)-Math.abs(b-lead));
  let fallback=null;
  for(const gap of gaps) {
    if (budget<=0) break;
    const tick=end-gap;
    if(taps.some(t=>t<=tick && tick-t<12)) continue;
    const base=copy(anchor(tick));
    if(!advance(base,tick,true)) continue;
    // Holding changes the recorded future only if it omits an input.
    const next=taps.find(t=>t>tick);
    if(next>=tick+24 && next<=tick+72 && safe(base,false,0)) {
      return {tick,tap:false,hint:descent ? '试试先不转向' : base.lane ? '试试留在下路' : '试试留在上路',until};
    }
    // Also test delayed presses from this exact branch (no intervening
    // recorded inputs). Sample every 25 ms out to 125 ms, preferring
    // 200 ms of room. Test the endpoints first to discard tight escapes.
    if([0,15,6,3,9,12].every(delay=>safe(base,true,delay))) {
      const hint=descent ? (base.direction>0 ? '试试这时向左转' : '试试这时向右转')
        : (base.lane ? '试试换到上路' : '试试换到下路');
      const option={tick,tap:true,hint,until};
      if([24,18,21].every(delay=>safe(base,true,delay))) return option;
      if(!fallback) fallback=option;
    }
  }
  return fallback;
}

function recorder(game, frames, end, earliest = frames[0].tick, taps = []) {
  let cached, example;
  const start = () => Math.max(earliest, frames[0].tick, end - windowTicks);
  const clamp = tick => {
    const rounded = Math.round(tick);
    return Number.isNaN(rounded) ? end : Math.max(start(), Math.min(end, rounded));
  };
  function anchor(target) {
    let i = frames.length-1;
    while (i>0 && frames[i].tick>target) i--;
    return frames[i];
  }
  function frame(tick) {
    const target = clamp(tick);
    const state = copy(anchor(target));
    if (state.tick<target) game.step(progressAt(target,state), state);
    return state;
  }
  return {
    get start() { return start(); },
    get end() { return end; },
    capture(state, tapped=false) {
      if (state.tick<end) return;
      cached=example=undefined;
      end = state.tick;
      // Both games settle collisions before acting on an input.
      if (tapped && !state.ended && taps[taps.length-1] !== end) taps.push(end);
      while (taps.length && (taps.length>maxFrames || taps[0]<end-windowTicks-30)) taps.shift();
      const previous = frames[frames.length-1].tick;
      if (!tapped && !state.ended && end-previous<stride) return;
      if (previous===end) frames.pop();
      frames.push(copy(state));
      // Keep one anchor just before the window. A burst of contacts may
      // shorten the window, but can never grow memory without bound.
      while (frames.length>maxFrames || (frames.length>1 && frames[1].tick<=end-windowTicks)) frames.shift();
    },
    frame,
    // A saved input frame is already post-tap. Starting any earlier
    // would require replaying that action to reach the same decision.
    leadIn(tick) {
      const target=clamp(tick);
      let first=Math.max(start(),target-hz);
      for (const t of taps) if (t<=target && t>first) first=t;
      return first;
    },
    suggestion() {
      if (cached===undefined) cached=suggest(game,frames[frames.length-1],start(),taps,anchor);
      return cached && {...cached};
    },
    // Both displays use the same verified branch. Replay just the proposed
    // action, never the later recorded taps. Seeking backwards rebuilds it.
    exampleFrame(tick) {
      const plan=this.suggestion();
      if (!plan || tick<plan.tick || !Number.isFinite(tick)) return null;
      const target=Math.min(plan.until,Math.round(tick));
      if (!example || target<example.tick) {
        example=frame(plan.tick);
        if (plan.tap) game.tap(progressAt(plan.tick,example),example);
      }
      if (target>example.tick) game.step(progressAt(target,example),example);
      return copy(example);
    },
    // A quarter second of simulation stays visible for half a second at half speed.
    recentTap(tick) { return taps.some(t => t<=tick && tick-t<30); },
    fork(tick) {
      const target = clamp(tick);
      // Older checkpoints are private and immutable. Share only those which
      // precede the branch, never the failed future or a mutable live state.
      const history = frames.filter(s=>s.tick<target);
      history.push(frame(target));
      return recorder(game, history, target, start(), taps.filter(t=>t<=target));
    },
  };
}
