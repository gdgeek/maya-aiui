// One observer per live round. Only inspect visible changes *after* simulation.
// No timers: freezing the round also freezes its rhythm. Missed frames never
// build a queue of stale sounds, and drawing help cannot consume an event.
import { handheldAwake, pairReady, activeSlot, cassetteAt, tooLateToConfirm, confirmDelay, chargeCentered } from './chapter-machines.js';

import { readingLamp, memorySlot } from './chapter-decisions.js';
import { badgeChoiceIndex } from './campaign-tier-memory.js';

const bell = mark => mark ? 'high' : 'low';

export const memoryAudio=(game,s)=>game?.id==='iq-03' ||
  (game?.id==='iq-02' && s?.hideAnswer) || (game?.id==='iq-01' && s?.campaignPrecision);

// These campaign puzzles have a common finish note. If only one
// action was needed, go straight to it. Never award the initial layout,
// an extra turn past the outlet or restoring a cup that started correct.
function workshopStep(id,s) {
  if (!s.campaignPrecision) return 0;
  switch (id) {
    case 'iq-02': {
      if (s.lampIndex==null || s.lampIndex<0) return 0;
      const left=s.answer.reduce((n,v,i)=>n+Number(v!==s.expected[i]),0);
      return left===0 ? 2 : left<s.changes ? 1 : 0;
    }
    case 'reality-01':
      if (!s.turnsMade || s.passedCup) return 0;
      return s.rotation===s.target ? 2 : (s.rotation+1)%4===s.target ? 1 : 0;
    case 'reality-03':
      // Never reveal the next order through the pitch of the first pour.
      if (s.solvedAt!=null) return 2;
      return s.pours?.[0]%2===1 && s.lamps[0]===s.plan[0] ? 1 : 0;
    case 'reality-02':
      if (s.total===s.goal) return 2;
      return s.taken.some((taken,i)=>taken &&
        s.batches.some((n,j)=>i!==j && s.batches[i]+n===s.goal)) ? 1 : 0;
    default:
      return 0;
  }
}

export function createArcadeCues(game) {
  let seen={}, leg=null, lastSound=-Infinity, completed=0;

  function changed(key, value, initial = 0) {
    const previous = seen[key] ?? initial;
    seen[key] = value;
    return value !== previous;
  }

  // The underlines in the memory round move in playback order, which can
  // differ from screen order. Index beats, not pitches: repeats matter.
  function bells(p, s, tapped) {
    if (p < s.reveal) {
      const size=s.expected.length;
      const beat = Math.min(size,1+Math.floor(p*size/s.reveal));
      return changed('beat', beat) ? bell(s.expected[beat-1]) : null;
    }
    if (changed('completed', s.completed) && tapped && s.completed > 0) {
      return bell(s.expected[s.completed-1]);
    }
    return null;
  }

  function endless(s, tapped) {
    if (s.ended) return null;
    if (game.id === 'endless-descent') {
      const landed=changed('floor',s.floor) && s.floor>0;
      const gem=changed('gems',s.gems || 0) && s.gems && s.tick-s.gemAt<24;
      if (gem) return 'step'+(1+(s.gems-1)%3);
      if (!seen.turn && game.openingTurn?.(s)!=null) {
        seen.turn=true;
        if (s.direction>0 && !tapped) return 'chime';
      }
      if (landed) return s.floor % 10 ? 'land' : 'chime';
      return tapped ? 'tap' : null;
    }
    if (game.id !== 'endless-flight') return null;
    const cleared = changed('carriers', s.carriers);
    const dodged = changed('dodge', s.dodgeAt, -120);
    const shield = changed('blocked', s.invulnerable > 0, false) && s.invulnerable > 0;
    // Leave the star melody and its final warning unobstructed.
    if (s.tick < s.starUntil) return null;
    if (cleared) return 'chime';
    if (dodged) return s.dodges ? 'pop' : 'chime';
    if (shield) return 'land';
    return tapped ? 'dash' : null;
  }

  function ordinary(game,p,s,tapped) {
    if (game.readyCue) {
      const ready=game.readyCue(p,s);
      if (changed('ready',ready,false) && ready && !tapped) return 'chime';
    }
    switch (game.id) {
      case 'moon':
        return changed('open', p >= s.center-s.halfWidth, false) && p <= s.center+s.halfWidth ? 'pop' : null;
      case 'lamp-blanket': {
        const moved = changed('completed', s.completed);
        const sky = changed('sky', p >= s.phaseStarts[1] ? 2 : p >= s.phaseStarts[0] ? 1 : 0);
        return moved ? 'tap' : sky ? 'pop' : null;
      }
      case 'count': {
        const pulse = s.pulses.findIndex(start => p >= start && p <= start+s.pulseWidth-(s.difficulty || 0)*0.035);
        if (changed('bubble', pulse, -1) && pulse >= 0) return 'pop';
        return tapped && s.hiccupAt===p ? 'land' : null;
      }
      case 'iq-04':
        // Mark the two reading beats identically for every possible answer.
        if (s.readBadge && p<s.reveal) return changed('reading',p<s.reveal/2?1:2) ? 'tap' : null;
        if (s.badgeOrder) return changed('choice',badgeChoiceIndex(p,s),-1) ? 'click' : null;
        return changed('shown',p>=(s.checkAt??s.reveal),false) ? 'click' : null;
      case 'strange-01':
        // The same flip, whether the pair matches or not.
        return changed('shown', p >= (s.checkAt ?? s.reveal), false) ? 'click' : null;
      case 'strange-03': {
        const lit = Math.abs(p-s.windowCenters[0]) <= s.width || s.decoys.some(at => Math.abs(p-at)<=0.065);
        return changed('lit', lit, false) && lit ? 'click' : null;
      }
      case 'strange-02':
        return changed('slot', p < 0.08 ? 0 : 1+Math.floor((p-0.08)*s.count/0.92)) ? 'tap' : null;
      case 'strange-12':
        if (changed('shown', p >= s.reveal, false)) return 'click';
        return tapped && p >= s.reveal ? 'click' : null;
      case 'reality-01':
        return tapped ? (!s.campaignPrecision && s.pulseCenter!=null && s.rotation===s.target ? 'chime' : 'click') : null;
      case 'reality-02':
        return !s.campaignPrecision && changed('total', s.total) ? 'land' : null;
      case 'reality-03': {
        // Signal the new editable cup once, even if a frame skipped the handoff.
        const right=s.serveAt!=null && p>=s.serveAt;
        const moved=changed('rightCup',right,false);
        if (tapped && p>=.08) return 'pop';
        return moved && right && !s.pours?.[1] ? 'chime' : null;
      }
      case 'retro-02':
      case 'retro-03':
      case 'retro-04': {
        if (tapped && s.discKnock!=null && changed('knock',s.discKnock,-1)) return 'land';
        if (s.springLatch && changed('bounce',s.bouncedAt??-1,-1)) return 'land';
        // Use the visible visit number. A stalled frame can skip the entire
        // gap between two visits, but should never replay the missed one.
        if (s.springLatch && s.locked==null) {
          const slot=Math.floor(p*s.order.length);
          if (cassetteAt(p,s)===s.target && !tooLateToConfirm(p,s) &&
              changed('match',slot,-1)) return 'chime';
        }
        if (s.firstTap == null) return null;
        if (changed('start', s.firstTap, -1)) return 'click';
        if (s.springLatch) return changed('latched',pairReady(p,s),false) ? 'chime' : null;
        if (game.id==='retro-03' && s.fromRight!=null) {
          const age=(p-s.firstTap)*s.duration;
          if (activeSlot(age,s.slots,s.dwell)!==s.target) return null;
          const visit=Math.floor(Math.max(0,age-confirmDelay)/(s.slots*s.dwell));
          return changed('disc',visit,-1) ? 'chime' : null;
        }
        const awake = game.id === 'retro-02' && handheldAwake(p,s);
        return changed('awake', awake, false) && awake ? 'chime' : null;
      }
      case 'scifi-01':
        if (changed('gates',s.completed)) {
          // A soft landing says to hold. Reserve the bright cue for a switch.
          return s.campaignPrecision && s.requests[s.completed]===s.mode ? 'land' : 'chime';
        }
        return tapped ? 'click' : null;
      case 'scifi-04':
        if (s.phase!=null && s.charging && chargeCentered(p,s) && !seen.star) {
          seen.star=true;
          return 'chime';
        }
        return tapped ? 'click' : null;
      case 'iq-01':
      case 'iq-02':
        if(game.id==='iq-02' && s.hideAnswer) {
          if(p<s.reveal) {
            const i=readingLamp(p,s);
            return !tapped && changed('reading',i,-1) ? bell(s.original[i]) : null;
          }
          if(p>=s.open) {
            // A tap already changed the bulb. Never play its new pitch
            // as if it had been the question on the following frame.
            if(tapped) return 'click';
            const i=memorySlot(p,s);
            return s.solvedAt==null && changed('socket',i,-1) ? bell(s.answer[i]) : null;
          }
          // Leave a silent gap between the two three-note phrases.
          return null;
        }
        // After a skipped exchange, play only the live lid. Every lid
        // has the same arrival sound, irrespective of the hidden crown.
        if(game.id==='iq-01' && s.campaignPrecision && p>=s.open)
          return changed('lid',memorySlot(p,s),-1) ? 'pop' : null;
        if (game.id === 'iq-01' && (s.swap != null || s.crownMoves?.length)) {
          // One click per completed exchange. Never queue missed beats.
          const settled=s.crownMoves ? s.crownMoves.filter(move=>p>=move.end).length :
            p>=s.swapEnd2 ? 2 : p>=s.swapEnd ? 1 : 0;
          if (changed('settled',settled) && settled) {
            seen.covered=true;
            return 'click';
          }
        }
        if (changed('covered', p >= s.reveal, false)) return 'land';
        return game.id === 'iq-02' && tapped && p >= s.open ? 'click' : null;

      // Some market taps are deliberately ignored during recovery. Use the
      // accepted counter or an actual physical event, never raw input alone.
      case 'w2-cart': {
        const ready=s.readyTick!=null && s.tick>=s.readyTick && !s.runout;
        const justReady=changed('push',ready,false);
        if (tapped && s.wobbleAt===s.tick && !s.spilled) return 'low';
        return tapped?'land':justReady && ready?(s.cargo!=null?'chime':'click'):null;
      }
      case 'w2-cloth': {
        if (s.firstPull == null) return null;
        const ready = s.tick/1200-s.firstPull >= s.reachTime;
        const justReady = changed('grip', ready, false);
        const pulled = changed('taps', s.taps);
        if (tapped && pulled && (s.taps===1 || ready)) return 'dash';
        return justReady ? (s.folds!=null?'chime':'click') : null;
      }
      case 'w2-grill': {
        const threshold = game.params?.ready ?? 0.86;
        // In the campaign the bell follows the white face, even when a
        // second tap puts the cooked side back on the fire.
        if (s.fire != null) {
          const lit = s.heat[s.side] >= threshold;
          if (changed('lit', lit, false) && lit) return 'chime';
          return tapped ? 'click' : null;
        }
        const ready = s.heat.some(heat => heat >= threshold);
        const cooked = changed('ready', ready, false);
        return tapped ? 'click' : cooked ? 'chime' : null;
      }
      case 'w2-dough': {
        if (s.travel!=null) {
          const lit = game.guideReady(p,s);
          const press = changed('turn',s.taps);
          if (changed('arrow',lit,false) && lit) return 'chime';
          return tapped && press ? 'click' : null;
        }
        const edge = changed('edge', s.arrived != null, false);
        return tapped ? 'click' : edge ? 'tap' : null;
      }
      case 'w2-pan':
        // A redundant press can count against precision while the brush
        // stays down. Only an actual new stroke makes a contact sound.
        if (game.completedSteps) return tapped && changed('stroke',s.lastTap,-1) ? 'click' : null;
        return changed('taps', s.taps) ? 'click' : null;
      case 'w2-lantern':
      case 'w2-receipt':
        if (game.completedSteps && !tapped) return null;
        return changed('taps', s.taps) ? 'click' : null;
      case 'w2-cap': {
        const fired = changed('launched', s.launched, false);
        return changed('bounce', s.bounced, false) ? 'click' : fired ? 'pop' : null;
      }
      case 'w2-rice':
        if (game.completedSteps) return tapped && changed('chop',s.chopAt,-1) ? 'dash' : null;
        return changed('cuts', s.cuts.length) ? 'click' : null;
      case 'w2-straw': {
        const ready=s.returns && s.readyAt!=null && !s.rollingIn && !s.coasting;
        const released=changed('release',!!ready,false);
        const hit=changed('hits',s.hits);
        return ready && released ? 'chime' : hit ? 'pop' : null;
      }
      case 'w2-bag': {
        const lit = game.bagFlashing?.(p,s) ?? false;
        const flash = changed('flash',lit,false);
        if (changed('taps',s.taps)) return 'pop';
        return flash && lit ? 'chime' : null;
      }
      case 'w2-bowls':
        if (game.completedSteps) return tapped && s.falling && changed('release',s.placed,-1) ? 'tap' : null;
        return changed('placed', s.placed) ? 'land' : null;
      case 'w2-rain':
        if (game.completedSteps) return null;
        return changed('caught', s.drops.reduce((n, d) => n + Number(d.status === 'shielded'), 0)) ? 'pop' : null;
      case 'w2-queue': {
        if (game.completedSteps) return tapped && changed('served',s.served) ? 'tap' : null;
        const clear = changed('gate', s.clearedAt);
        return changed('served', s.served) ? 'tap' : clear && s.waiting ? 'click' : null;
      }
      case 'w2-bubble': {
        const lit=game.contactLit?.(p,s) || false;
        const opened=changed('contact',lit,false) && lit;
        return changed('push',s.lastPush,-1) ? 'pop' : opened ? 'chime' : null;
      }
      case 'w2-shim':
        if (changed('saved',s.blockedAt!=null,false) && tapped) return 'low';
        return changed('dropped', s.drop != null, false) ? 'land' : null;
      case 'w2-carton':
        if (changed('saved',s.blockedAt!=null,false) && tapped) return 'low';
        return changed('closed', s.closed != null, false) ? 'click' : null;
      case 'w2-label':
        if (game.completedSteps && !tapped) return null;
        return changed('taps', s.taps) ? 'dash' : null;
      case 'w2-mosquito': {
        if(!game.contactLit) return changed('strike',s.strikeAt!=null,false)?'dash':null;
        const lit=game.contactLit(p,s), opened=changed('inFrame',lit,false) && lit;
        return changed('swings',s.taps)?'dash':opened?'chime':null;
      }
      default:
        return null;
    }
  }

  function observe(elapsed,state,tapped,verdict) {
    if (verdict === 'lose' || state.verdict === 'lose') return null;
    const ms=elapsed*(game.endless ? 1000 : state.duration);
    const motor=game.endless || game.campaignMotor;
    const frame=game.tierFrame?.(elapsed,state);
    const source=frame?.game ?? game;
    const s=frame?.state ?? state, p=frame?.progress ?? elapsed;
    if(frame && frame.index!==leg) {
      // The new board may have the same values as the first. Forget those
      // edges and earned steps while retaining the actual time of the last sound.
      leg=frame.index;
      seen={};
      completed=0;
    }
    if(!motor && game.campaignTier!=null && !frame?.game && s.memoryTier==null) {
      if(!tapped || verdict || (game.tierFrame && !frame) || ms-lastSound<110) return null;
      lastSound=ms;
      return 'tap';
    }
    if (s.verdict === 'lose') return null;
    // Count completed physical actions, including the one that wins.
    // A skipped frame plays only the latest note. Never replay a missed
    // staircase, or let a nearby contact sound suppress an earned note.
    if(tapped && source.id==='iq-02' && s.hideAnswer && p>=s.open) seen.socket=memorySlot(p,s);
    const count=source.completedSteps ? source.completedSteps(s) :
      (tapped || (source.id==='reality-03' && s.solvedAt!=null)) ? workshopStep(source.id,s) : 0;
    if (count>completed) {
      // If a new opening coincides with a landing, the earned note owns
      // this beat. Holding the same picture must not play a second note.
      if(source.readyCue) seen.ready=source.readyCue(p,s);
      if(source.id==='reality-03') seen.rightCup=p>=s.serveAt;
      completed=count;
      lastSound=ms;
      return 'step'+Math.min(count,3);
    }
    if (source.id === 'iq-03') return bells(p, s, tapped);
    if (verdict || s.verdict || (!motor && p >= 1)) return null;
    const sound = motor ? endless(s, tapped) : ordinary(source,p,s,tapped);
    if (!sound) return null;
    // A last-moment dodge often follows a lane change within this interval.
    // Reward that actual dodge, but suppress a burst of steering noises.
    const reward = (source.id==='iq-01' && sound==='pop') || sound === 'low' || sound === 'high' || sound === 'chime' || sound.startsWith('step') || (source.contactLit && (sound==='pop' || sound==='dash')) || (source.id === 'endless-flight' && sound !== 'dash');
    // Locking just after the matching card lights up still needs a click.
    const locked = source.id === 'retro-04' && s.springLatch && tapped && sound === 'click' && s.locked === s.target;
    if (!reward && !locked && ms-lastSound < 110) return null;
    lastSound = ms;
    return sound;
  }

  return {
    update: (progress, state, verdict) => observe(progress, state, false, verdict),
    tap: (progress, state, verdict) => observe(progress, state, true, verdict),
  };
}
