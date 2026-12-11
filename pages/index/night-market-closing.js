import { precisionStar, hop, glint, note, defineMarketGame, advanceTicks, clamp, bright, middle, quiet, path, box, rect, circle, drawProp, arrow, check } from './night-market-common.js';

const TAU = Math.PI * 2;
const blend = (from, to, amount) => from + (to - from) * clamp(amount);


function cross(ctx, x, y) {
  path(ctx, bright, 3, [x-7,y-7,x+7,y+7]);
  path(ctx, bright, 3, [x+7,y-7,x-7,y+7]);
}

function person(ctx, x, y, active = false, pace = 1, stride = null) {
  const ink = active ? bright : middle;
  const step = stride ?? 0;
  // Keep the headband below the plaque even at full stride.
  const lift = pace>1 ? 0 : Math.abs(step)*2;
  y -= lift;
  circle(ctx, x, y - 14, 9, ink, 3);
  rect(ctx, x + 2, y - 16, 3, 3, ink);
  path(ctx, ink, 3, [x-6,y-4,x+6,y-4,x+8,y+11,x-8,y+11,x-6,y-4]);
  for (const d of [-1,1]) {
    const foot=x+d*(6+4*step), sole=y+19+lift-5*Math.max(0,d*step);
    path(ctx, ink, 3, [x+4*d,y+11,foot,sole,foot+4,sole]);
  }
  // A heavy pack means a slow crossing. Runners wear a trailing headband.
  if (pace < 1) box(ctx,x-16,y-4,9,14,ink,2);
  if (pace > 1) path(ctx,ink,3,[x+8,y-18,x-10,y-18,x-17,y-22]);
  if (stride==null) return;
  // The rolled blanket and the long headband are visible in line, before
  // the player commits to the next crossing.
  if (pace<1) {
    box(ctx,x-18,y-10,10,5,ink,2);
    path(ctx,ink,2,[x-15,y+1,x-8,y+1]);
  } else if (pace>1) {
    path(ctx,ink,2,[x-9,y-18,x-18,y-15+step*2]);
  }
}

const occupied = s => s.walkers.some(w => w.x - s.gate < s.gap);
// Only one guest can be in the doorway. Someone who has already walked
// off screen still counts, even if the next guest entered on the same tap.
const queueCleared = s => s.served - Number(occupied(s));

// The same customers form a band after crossing. Their luggage turns
// into a drum, a flute or a pair of shakers.
function streetBand(c,x,y,pace,beat) {
  const ink='#080808';
  rect(c,x-10,y-3,20,15,ink);
  if (pace<1) {
    box(c,x-12,y,24,12,bright,2);
    path(c,bright,2,[x-11,y+1,x-6,y+10,x,y+1,x+6,y+10,x+11,y+1]);
    for(const d of [-1,1]) path(c,bright,2,[x+d*17,y-7,x+d*6,y-2-6*beat]);
  } else if (pace>1) {
    for(const d of [-1,1]) {
      const h=y-7-8*(d>0?beat:1-beat);
      path(c,bright,3,[x+d*5,y+5,x+d*14,y,x+d*16,h+5]);
      circle(c,x+d*16,h,5,bright,2);
    }
  } else {
    path(c,bright,3,[x+2,y-6,x+20,y-4]);
    for(const d of [-1,1]) path(c,bright,2,[x+d*6,y+6,x+8+d*4,y-4]);
  }
}

// The empty doorway borrows the first guest's outfit and conducts
// the returning band. Keep the baton on the queue side of the arch.
function duckConductor(c,s,t) {
  const ink='#080808', x=s.gate+s.gap/2-3, pace=s.paces[0];
  const beat=hop(t,.36,.34)+hop(t,.7,.3);
  const y=14-4*beat;
  rect(c,x-28,y+5,56,53,bright);
  rect(c,x-23,y,46,6,bright);
  for(const d of [-1,1]) {
    rect(c,x+d*12,y+17,5,7,ink);
    path(c,ink,4,[x,y+47,x+d*10,y+42,x+d*10,y+52,x,y+47]);
  }
  const w=12+10*clamp((t-.36)/.21);
  path(c,ink,3,[x-w,y+32,x-8,y+27,x+8,y+27,x+w,y+32,x+w-5,y+39,x-w+5,y+39,x-w,y+32,x+w,y+32]);
  if(pace<1) {
    box(c,x-42,y+25,14,18,bright,2);
    box(c,x-45,y+19,17,6,bright,2);
    path(c,bright,3,[x-6,y-7,x,y+1,x+5,y-7]);
  } else if(pace>1) {
    rect(c,x-28,y+7,56,5,ink);
    path(c,bright,3,[x-28,y+9,x-47,y+4,x-56,y+9]);
  } else {
    rect(c,x-17,y-3,34,5,bright);
    rect(c,x-11,y-10,22,8,bright);
  }
  const tip=x-67+10*beat, top=32+11*beat;
  path(c,bright,4,[x-28,y+47,x-41,65,x-53,59]);
  path(c,bright,2,[x-53,59,tip,top]);
  glint(c,tip,top,5+3*beat);
}

function crossingMarks(ctx,s,end,still) {
  const count=queueCleared(s);
  // The clock stops at the last crossing. Let the result animation carry
  // that last tick into place, away from the dancing guests and gate star.
  const age=still ? 1 : end/.45;
  const bounce=hop(age,0,1);
  for(let i=0;i<s.paces.length;i++) {
    const x=28+26*i;
    if(i>=count) {
      rect(ctx,x-7,16,15,2,quiet);
      continue;
    }
    const fresh=i===count-1 && age<1;
    check(ctx,x,15-(fresh?5*bounce:0),fresh?bright:middle);
    if(fresh) {
      // Two short strokes on the exit post connect the mark to the
      // crossing. Leave the opening itself free for the next signal.
      const edge=s.gate+s.gap+4, spread=4+6*clamp(age);
      path(ctx,bright,2,[edge,18,edge+spread,18-spread]);
      path(ctx,bright,2,[edge+2,23,edge+2+spread,23]);
    }
  }
}

function lineUp(random,params,paces) {
  return { waiting:paces.length, paces, walkers: [], served: 0, speed: (params.walkSpeed ?? 320) + random() * 20,
    clearedAt: 0, longestWait: 0, gap: params.safeGap ?? 48, gate: 126, crowded: false };
}
// The hand anticipates the opening. One early press anywhere in the
// crossing gets a warning, never an automatic release.
const handUp=s=>s.waiting && occupied(s) && s.walkers.at(-1).x>s.gate+s.gap*.72;
// Only the last release commits the whole line. Run the walkway and
// runner together so the new dash cannot overtake a departing guest.
const finalDash=1.6;
// Show the time left to admit this guest, allowing every remaining
// guest to cross. The round timer also includes their walking time.
const lastCallMs=700;
const callMs=s=>(s.lastCalls[s.served]-s.tick)*s.duration/1200;
// Both games invert the target itself. A four-point cutout is only
// present while this tap can still earn a precision stamp.
function stallSpark(c,x,y,ink='#080808',radius=8) {
  path(c,ink,2,[x,y-radius,x+2,y-2,x+radius,y,x+2,y+2,x,y+radius,x-2,y+2,x-radius,y,x-2,y-2,x,y-radius]);
  c.fillStyle=ink;
  c.fill();
}

const queueGap=(p,s)=>p-s.clearedAt-(s.served===1?(s.companionNext||0):0);
function companionAt(p,s) {
  if(s.verdict) return false;
  if(!s.served) return p<s.companionEnd;
  return s.served===1 && !occupied(s) && p-s.clearedAt<s.companionNext;
}

function gatePlaque(c,p,s,blocked,preparing) {
  const x=s.gate+s.gap/2, dark='#080808';
  if(preparing) {
    rect(c,x-22,1,44,25,dark);
    box(c,x-20,2,40,22,quiet,2);
    return;
  }
  if(companionAt(p,s)) {
    rect(c,x-22,1,44,25,dark);
    box(c,x-20,2,40,22,middle,2);
    // The companion has a head and a bag. There is no white sign
    // or arrow to accept this person into the actual queue.
    const age=s.served?p-s.clearedAt:p, span=s.served?s.companionNext:s.companionEnd;
    const u=x-11+22*clamp(age/span);
    circle(c,u,9,3.5,middle,2);
    path(c,middle,2,[u,13,u,18,u-4,22,u,18,u+4,22]);
    rect(c,u-7,13,5,5,quiet);
    return;
  }
  if(blocked || !s.waiting || s.verdict) {
    rect(c,x-29,1,58,25,dark);
    box(c,x-27,2,54,22,quiet,2);
    if(s.crowded || s.closedEarly) cross(c,x,13);
    else if(!blocked) check(c,x,13,middle);
    else {
      // Each musician carries one note across the sign. Even the final
      // guest must clear the doorway before their check is earned.
      const u=clamp((s.walkers.at(-1).x-s.gate)/s.gap);
      const beat=Math.round(x-15+30*u);
      rect(c,x-15,11,30*u,4,middle);
      rect(c,beat-5,11,6,4,dark);
      if(s.warned===s.served) {
        rect(c,beat-2,5,4,10,bright);
        rect(c,beat-2,17,4,3,bright);
      } else note(c,beat,17);
    }
    return;
  }
  rect(c,x-22,1,44,25,dark);
  rect(c,x-20,2,40,22,bright);
  if(s.served && !s.warned && !s.slowGuest && queueGap(p,s)<=.055) stallSpark(c,x,13);
  else arrow(c,x,13,1,dark);
  const remaining=callMs(s);
  if(remaining<lastCallMs) rect(c,x-19,21,38*(1-clamp(remaining/lastCallMs)),2,dark);
}
const queueRelease = {
  review: () => '门一空就能放人',
  precise: s => !s.warned && s.longestWait <= 0.055,
  retry: s => s.crowded ? '挤到了，叉变箭头再放人' : '门一空就放人，别等客人走远',
  demo(s) {
    const taps = [0.10];
    // Independent 150 ms errors can shorten a gap by 300 ms. In the
    // campaign aim 325 ms into the 357.5 ms sparkle, allowing for tick rounding.
    const pause=s.mixedQueue ? .05 : .028;
    for (let i=1; i<s.waiting; i++) taps.push(taps[i-1] + s.gap / (s.speed*s.paces[i-1]) + pause);
    return taps;
  },
  hint(_p,s) {
    if (!s.waiting) return '等客人走出去';
    if (!occupied(s)) return '点一下放一位';
    return s.walkers.at(-1).pace < 1 ? '背包客走得慢，等箭头' : '白线走满再放人';
  },
  create(random, params) {
    const waiting = params.customers ?? 3;
    const paces = Array.from({length:waiting}, () => [0.7, 1, 1.35][Math.floor(random()*3)]);
    return lineUp(random,params,paces);
  },
  advance(progress, state) {
    advanceTicks(state, progress, (dt, now) => {
      const wasBlocked = occupied(state);
      // The remaining guests could enter on the very tick each predecessor
      // clears. Keep that last possible release and every committed walk.
      if(state.lastCalls && !wasBlocked && state.waiting && state.tick+1>state.lastCalls[state.served]) {
        state.closedEarly=true;
        state.verdict='lose';
        return;
      }
      for (const person of state.walkers) {
        // Beyond the gate everyone boards the same fast walkway, so a later
        // runner cannot overlap a backpacker who has already cleared the gate.
        person.x += (state.hurrySpeed ?? state.speed) * (person.x-state.gate < state.gap ? person.pace : 1.35) * dt;
      }
      state.walkers = state.walkers.filter(person => person.x < 316);
      if (wasBlocked && !occupied(state)) {
        state.clearedAt = now;
        if (!state.waiting) state.verdict = 'win';
      }
    });
  },
  tap(progress, state) {
    if (!state.waiting) return null;
    if (occupied(state)) {
      state.crowded = true;
      return 'lose';
    }
    if (state.served) {
      state.longestWait = Math.max(state.longestWait, queueGap(progress,state));
    }
    state.waiting--;
    state.walkers.push({ x: state.gate, pace: state.paces[state.served] });
    state.served++;
    return null;
  },
  timeout(state) { return !state.waiting && !occupied(state); },
  miss(ctx,t,s) {
    if(s.closedEarly) {
      // Drop the shutter where the release arrow used to be. Keep the
      // earned checks visible while the padlock clicks shut.
      const x=s.gate+s.gap/2-3, fall=clamp(t/.68);
      const y=13+57*fall;
      for(let v=18;v<y;v+=7) rect(ctx,x-25,v,50,2,middle);
      rect(ctx,x-27,y,54,3,bright);
      if(t>.55) {
        rect(ctx,x-13,29,26,29,'#080808');
        box(ctx,x-6,30,12,16,bright,3);
        rect(ctx,x-11,38+5*clamp((t-.55)/.36),22,15,bright);
        rect(ctx,x-2,47,4,7,'#080808');
      }
      return;
    }
    // Keep the actual gate bar intact. Under it, measure how much room the
    // last walker still needed. An empty gate gets a pair of impatient taps.
    const end=s.gate+s.gap, blocked=occupied(s);
    const from=blocked?s.walkers.at(-1).x:s.gate;
    const x=blend(from,end,t), y=80-3*hop(t,0,1);
    path(ctx,bright,2,[from,75,from,82,x,82]);
    rect(ctx,end-1,75,3,9);
    if(blocked) {
      // The person still in the doorway breaks into a sweat.
      const drop=27+12*t*t;
      path(ctx,bright,2,[from+15,drop-5,from+12,drop,from+15,drop+2,from+17,drop,from+15,drop-5]);
      rect(ctx,from+20,drop+4,3,3,middle);
    } else {
      const center=s.gate+s.gap/2;
      arrow(ctx,center+5*hop(t,0,0.5)+5*hop(t,0.5,0.5),y-3);
      for(const d of [-1,1]) path(ctx,bright,2,[center+12*d,37,center+18*d,30-5*hop(t)]);
    }
  },
  draw(ctx, p, s, _params, end, view) {
    // Centre the sign and keep the whole street below it. The walking
    // pace and the note still come from the very same crossing.
    const tracking=s.mixedQueue && end==null;
    const centre=s.gate+s.gap/2;
    if(tracking) {
      ctx.save();
      ctx.translate(172,37);
      ctx.scale(.66,.66);
      ctx.translate(-centre,-12);
    }
    path(ctx, quiet, 2, [18,72,321,72]);
    const blocked = occupied(s);
    path(ctx, middle, 3, [s.gate-7,72,s.gate-7,12,s.gate+s.gap,12,s.gate+s.gap,72]);
    // Leave air between the trailing headband and the next guest's face.
    const spacing=s.mixedQueue?36:30;
    for (let i=0; i<s.waiting; i++) {
      const u=s.gate-27-i*spacing;
      person(ctx,u,51,false,s.paces[s.served+i],s.mixedQueue?0:null);
      if (s.mixedQueue && i===0 && handUp(s))
        path(ctx,middle,3,[u+5,54,u+14,46,u+14,39]);
    }
    // Bring even the people who already left the screen back for the chorus.
    const walkers = end==null ? s.walkers : [
      ...s.paces.slice(0,s.served-s.walkers.length).map(pace=>({x:336,pace})),
      ...s.walkers,
    ];
    walkers.forEach((walker,i)=>{
      const jump=end==null?0:10*hop(end,i*0.14,0.55);
      const x=end==null?walker.x:s.mixedQueue
        ? blend(Math.min(walker.x,372-i*28),308-i*52,end)
        : blend(walker.x,304-i*49,end);
      const stride=s.mixedQueue ? (end==null && !view?.reducedMotion ? Math.sin((x-s.gate)*TAU/32) : 0) : null;
      person(ctx,x,51-jump,!s.mixedQueue || end!=null,walker.pace,stride);
      const solo=s.mixedQueue && !s.waiting && i===walkers.length-1;
      if(solo && end==null) {
        // The last runner starts shaking the maracas on the way in.
        // Keep both hands below the note that tracks the crossing.
        const beat=view?.reducedMotion ? .5 : hop((x-s.gate)/s.gap,0,1);
        streetBand(ctx,x,51,walker.pace,beat);
      }
      if(end!=null) {
        if(solo || (s.mixedQueue && end>.34)) streetBand(ctx,x,51-jump,walker.pace,hop(end,i*.13,.62));
        else for(const d of [-1,1]) path(ctx,bright,2,[x+d*6,50-jump,x+d*15,40-jump]);
        if(end>i*0.14) note(ctx,x,23-jump);
      }
    });
    if(s.mixedQueue) {
      if(end==null) {
        ctx.restore();
        ctx.save();
        ctx.translate(172-centre,19);
        gatePlaque(ctx,p,s,blocked,view?.cue!=null);
        ctx.restore();
        if(s.verdict) crossingMarks(ctx,s,1,true);
        return;
      }
      crossingMarks(ctx,s,end,view?.reducedMotion);
    } else {
      if (blocked) rect(ctx,s.gate,9,s.walkers.at(-1).x-s.gate,4,bright);
      if (blocked || s.crowded) cross(ctx,s.gate-23,14);
      else if (s.waiting) {
        arrow(ctx,s.gate+s.gap/2,44);
        if (s.served && p-s.clearedAt<=0.055) glint(ctx,s.gate+s.gap/2,24,6);
      }
    }
    if(end!=null && end>.36 && s.mixedQueue && queueRelease.precise(s)) return duckConductor(ctx,s,end);
    if(end!=null) return check(ctx,s.gate+s.gap/2,41);
    if(!s.closedEarly) arrow(ctx,309,20);
    if(!s.mixedQueue) for (let i=0; i<s.served; i++) check(ctx,220+i*20,16,middle);
  },
};

const guest = pace => pace<1 ? '背包客' : pace>1 ? '头带客' : '散步客';

// A last-tick release used to leave just one tick for each following tap.
// Hurry the whole walkway only when needed to give the next lit plaque
// 325 ms. This fits inside the sparkle, preserving every old precise tap.
const openingTicks=spare=>Math.max(60,spare);
function queuePlan(p,s) {
  if (p!==s.calledAt || !s.waiting) return;
  let spare=s.lastCalls[s.served-1]-s.tick;
  const times=s.lastCalls.slice(s.served).map(call=>{
    spare=openingTicks(spare)-33;
    return (call-spare)/1200;
  });
  return {at:times[0],remaining:times.slice(1),text:'门牌亮，跟菱形放'+guest(s.paces[s.served])};
}

export function campaignQueue(spec) {
  const game=defineMarketGame({
    ...spec,
    objectLed:(_p,s)=>!s.waiting || occupied(s) || callMs(s)>=lastCallMs,
    handsOff:(_p,s)=>s.waiting===0,
    guideReady:(p,s)=>s.waiting && !occupied(s) && !companionAt(p,s),
    instruction:s=>s.companionEnd?'陪同客先过，门牌变白再放':guest(s.paces[0])+'先走，门牌亮就点',
    openingAction:s=>s.companionEnd?null:'点一下放'+guest(s.paces[0])+'，等门牌再亮',
    completedSteps:queueCleared,replanOnTap:true,retryPlan:queuePlan,
    prompt:'门牌亮就放一位',
    guide:{...spec.guide,steps:['门牌变白就放第一位','等门牌再亮，放下一位','放完第三位就停手']},
    tip:'只看门牌，变白就放人。抢早一次还能补救，等门牌再亮再点。',
    precisionTip:'后两位都等门牌亮星再放',
    replayVariant:s=>s.paces.slice(0,2).join('/'),
    lessonSteps:s=>[
      '点一下放'+guest(s.paces[0])+'。等门牌再亮。',
      '门牌亮了。点一下放'+guest(s.paces[1])+'。',
      ...(s.paces.length===3?['再亮一次，放最后一位头带客。']:[]),
    ],
  },{
    ...queueRelease,
    create(random,params) {
      // Two distinct rhythms to read. The last guest runs so the player
      // never waits for a slow crossing after their last decision.
      const choices=[0.56,1,1.35];
      const first=choices.splice(Math.floor(random()*3),1)[0];
      const second=choices[Math.floor(random()*2)];
      const s=lineUp(random,params,spec.campaignTier===2?[first,1.35]:[first,second,1.35]);
      const lastCalls=[];
      let last=1200;
      for(let i=s.paces.length-1;i>=0;i--) {
        const speed=i===s.paces.length-1?s.speed*finalDash:s.speed;
        last-=Math.ceil(1200*s.gap/(speed*s.paces[i]));
        lastCalls[i]=last;
      }
      const companionEnd=spec.campaignTier ? .09+random()*.035 : null;
      return {...s,mixedQueue:true,lastCalls,
        ...(companionEnd ? {companionEnd,companionNext:spec.campaignTier===2?.075:0} : {})};
    },
    demo(s) {
      const taps=queueRelease.demo(s);
      if(s.companionEnd) {
        const shift=s.companionEnd+.056-taps[0];
        const hold=Math.max(0,s.companionNext-.035);
        return taps.map((p,i)=>p+shift+(i?hold:0));
      }
      return taps;
    },
    tap(p,s) {
      if(!s.waiting) return false;
      if(companionAt(p,s)) {
        s.wrongGuest=true;
        s.crowded=true;
        return 'lose';
      }
      if(!s.warned && occupied(s)) {
        s.warned=s.served;
        return false;
      }
      if(s.served && !occupied(s) && queueGap(p,s)>.055 && !s.slowGuest) s.slowGuest='第'+(s.served+1)+'位'+guest(s.paces[s.served]);
      s.calledAt=p;
      const verdict=queueRelease.tap(p,s);
      if(verdict) return verdict;
      delete s.hurrySpeed;
      if(!s.waiting) s.speed*=finalDash;
      else {
        const spare=s.lastCalls[s.served-1]-s.tick;
        if(openingTicks(spare)>spare) {
          const ticks=s.lastCalls[s.served]-openingTicks(spare)-s.tick;
          // Cross halfway through the target tick, clear of rounding edges.
          s.hurrySpeed=1200*s.gap/((ticks-.5)*s.paces[s.served-1]);
        }
      }
      return null;
    },
    hint(_p,s) {
      if(!s.waiting) return '放齐了，停手';
      if(companionAt(_p,s)) return '陪同客经过，先等';
      if(!occupied(s)) return callMs(s)<lastCallMs ? '快关门了，点一下' : '点一下放人';
      return s.warned===s.served ? '抢早了，等亮' : '等门牌亮';
    },
    retry:s=>s.wrongGuest ? '陪同客没有号，门牌变白再点' :
      s.crowded ? guest(s.paces[s.served-1])+'还没出去，等门牌变白再点' :
      s.served?'还得留时间过门，门牌一亮就点':'第一位可以马上放，给后面留时间',
    review:s=>s.warned?'点早了，等门牌亮再放':s.slowGuest ? '放'+s.slowGuest+'慢了，门牌刚亮就点' : '门牌亮星时，马上放下一位',
  });
  // Keep the mistake visible, then finish this guest's real crossing.
  // Rebase the clock for a closed gate so the player can see the next
  // legal release without replaying guests who already got through.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(!view.reducedMotion && t<.34) game.draw(c,p,s,view);
    else {
      if(lesson?.source!==s) {
        const pose={...s,walkers:s.walkers.map(w=>({...w})),tick:0,
          clearedAt:-1,verdict:null,crowded:false,closedEarly:false};
        const walker=pose.walkers.at(-1);
        const ticks=occupied(pose)
          ? Math.ceil(1200*(pose.gate+pose.gap-walker.x)/((pose.hurrySpeed ?? pose.speed)*walker.pace))+1 : 0;
        lesson={source:s,pose,ticks};
      }
      const u=view.reducedMotion?1:clamp((t-.34)/.36);
      const pose={...lesson.pose,walkers:lesson.pose.walkers.map(w=>({...w}))};
      queueRelease.advance(u*lesson.ticks/1200,pose);
      game.draw(c,pose.tick/1200,pose,view);
    }
    if(!view.resultMarked) cross(c,11,10);
  }};
}

function bladeAt(progress, state) {
  return 68 + 235 * ((progress * state.sweeps) % 1);
}

function touching(p,s) {
  const gap = s.bubble - bladeAt(p,s);
  return gap >= -5 && gap <= s.contact;
}
// The three parts of the sign house different mascots. Keep the original
// position for the reveal, even after the bubble has left the glass.
const bubbleHome=s=>s.home ?? (s.bubble<187?0:s.bubble<216?1:2);
const pastBubble=(p,s)=>bladeAt(p,s)>s.bubble+5;
const lastContact=s=>(s.sweeps-1+(s.bubble+5-68)/235)/s.sweeps;
function bubbleFace(c,x,y,home,expression,wake=0) {
  for(const d of [-1,1]) {
    const u=x+6*d;
    if(home===0) path(c,bright,2,[x+4*d,y-16,x+12*d,y-23,x+13*d,y-10]);
    if(home===1) path(c,bright,2,[x+3*d,y-16,x+5*d,y-26,x+10*d,y-26,x+10*d,y-14]);
    if(home===2) circle(c,x+d*12,y-14,5,bright,2);
    if(expression==='ears') continue;
    if(expression==='happy') path(c,bright,2,[u-3,y-1,u,y-4,u+3,y-1]);
    else if(expression==='rush' || expression==='flinch') path(c,bright,2,[u+2*d,y-5,u-2*d,y-2,u+2*d,y+1]);
    else if(expression==='watch') {
      const h=3+Math.round(5*wake);
      rect(c,u-3+wake*2,y-2-h/2,3,h,bright);
    } else rect(c,u-1,y-4,3,5,bright);
  }
  if(expression==='ears') return;
  if(expression==='flinch') path(c,bright,2,[x-5,y+8,x,y+5,x+5,y+8]);
  else if(expression==='ready') circle(c,x,y+6,4,bright,2);
  else if(expression==='tease') {
    path(c,bright,2,[x-6,y+5,x+6,y+5]);
    box(c,x-2,y+5,5,6,bright,2);
  } else path(c,bright,2,[x-5,y+5,x,y+8,x+5,y+5]);
}

function glassBubble(c,p,s,view) {
  // Keep the face fixed until the push is committed. Ease back to the
  // actual glass edge during the glide so the sign inherits its position.
  const g=s.glide, t=g?clamp((s.tick-g.start)/(g.end-g.start)):0;
  const track=v=>blend(172+.74*(v-s.bubble),v,t);
  const x=track(s.bubble), home=bubbleHome(s), blade=track(bladeAt(g?s.lastPush:p,s));
  const left=track(53), right=track(298);
  const gap=s.bubble-s.contact-bladeAt(p,s);
  const wake=view?.reducedMotion || gap<0 ? 0 : clamp(1-gap*s.duration/(320*235*s.sweeps));
  const ready=!s.glide && !s.verdict && touching(p,s);
  const dark='#080808';
  // The translucent pane and the passing blade stay behind the face.
  path(c,quiet,2,[right,25,right,14,left,14,left,74,right,74,right,63]);
  path(c,quiet,4,[blade-4,17,blade+4,70]);
  path(c,middle,3,[blade,12,blade+7,4]);
  rect(c,x-17,27,34,34,dark);
  if(s.verdict==='lose') return circle(c,x,44,17,bright,3);
  if(!ready) {
    if(s.greyFoam && !s.glide && gap>8 && gap<56) circle(c,x,44,12,middle,2);
    circle(c,x,44,17,s.glide?middle:bright,2);
    // An empty swipe gets a brief wince on the face itself. A new
    // contact always wins, even one frame after the premature swipe.
    const missed=s.whiff!=null && p>=s.whiff && (p-s.whiff)*s.duration<210;
    bubbleFace(c,x,44,home,s.glide?'rush':missed?'flinch':pastBubble(p,s)?'tease':'watch',wake);
    if(s.glide) {
      for(const d of [-1,1]) path(c,middle,2,[x-36,44+d*6,x-23,44+d*6]);
    }
    return;
  }
  // Keep the silhouette. The whole face lights up on both passes,
  // but the mouth only turns into a star for a clean first pass.
  bubbleFace(c,x,44,home,'ears');
  circle(c,x,44,17,bright,2);
  c.fillStyle=bright;
  c.fill();
  for(const d of [-1,1]) rect(c,x+d*6-1,36,3,4,dark);
  // The blade passes behind the opaque face at the trailing edge.
  // Close the mouth there without losing the white actionable frame.
  const remainingMs=(gap+s.contact+5)*s.duration/(235*s.sweeps);
  const close=view?.reducedMotion?0:clamp(1-remainingMs/240);
  if(!s.taps && p<1/s.sweeps) stallSpark(c,x,49,dark,8-Math.round(3*close));
  else circle(c,x,49,4-1.5*close,dark,3);
}

// Keep the face that just crossed the rim. It springs into the middle
// socket, then each neighbour pops out from behind its nearer sibling.
function bubbleSign(c,s,t) {
  const home=bubbleHome(s), precise=bubbleSqueegee.precise(s);
  const fly=clamp((t-.09)/.37);
  const x=blend(blend(s.bubble,308,t/.09),174,fly*fly*(3-2*fly));
  const y=44+4*fly-12*hop(fly,0,1)-4*hop(t,.46,.22);
  function mascot(u,v,face) {
    rect(c,u-19,v-27,38,46,'#080808');
    circle(c,u,v,17,bright,3);
    bubbleFace(c,u,v,home,face);
  }
  for(let i=2;i>=1;i--) {
    const a=clamp((t-(i===1 ? .46 : .68))/.22);
    if(!a) continue;
    for(const d of [-1,1]) {
      const u=174+d*43*(i-(1-a)*(1-a)), v=48-7*hop(a,0,1);
      if(precise) mascot(u,v,i===1?'ready':'happy');
      else drawProp(c,i===1?(d<0?'fish':'burger'):(d<0?'moon':'star'),u,v-4,34);
    }
  }
  mascot(x,y,t<.16?'rush':'happy');
  if(t<.16) circle(c,x,y,14+3*t/.16,middle,1);
  if(precise && t>.46) glint(c,195,20,4+3*hop(t,.46,.22));
}

const bubbleSqueegee = {
  review: () => '试试第一趟就刮走',
  precise: s => s.taps === 1 && s.lastPush < 1/s.sweeps,
  retry: () => '箭头亮就刮，错过还有第二趟',
  demo(s) { return [(s.bubble - s.contact/2 - 68) / (235*s.sweeps)]; },
  hint(p,s) { return s.velocity > 0 ? '气泡往右滑' : touching(p,s) ? '点一下，刮出去' : '等刮板靠近气泡'; },
  create(random, params) {
    return { bubble: 157 + random() * 89, velocity: 0, sweeps: params.sweeps ?? 2,
      contact: params.contact ?? 38, force: params.pushSpeed ?? 410, friction: params.friction ?? 1.35,
      escaped: false, lastPush: -1 };
  },
  advance(progress, state) {
    advanceTicks(state, progress, dt => {
      state.bubble += state.velocity * dt;
      state.velocity *= Math.exp(-state.friction * dt);
      if (state.bubble >= 296) {
        state.escaped = true;
        state.verdict = 'win';
      }
    });
  },
  tap(progress, state) {
    if (touching(progress,state)) {
      // The return sweep pushes harder so a correctly timed second chance still
      // clears the edge before timeout, including the leftmost bubble layout.
      state.velocity += state.force * (progress >= 1/state.sweeps ? 1.6 : 1);
      state.lastPush = progress;
    }
    return null;
  },
  timeout(state) { return state.escaped; },
  miss(ctx,t,s) {
    // The stubborn bubble blows a smaller bubble. Trace the contact bracket
    // below the glass without moving the real blade to a fictitious position.
    const x=s.bubble, left=x-s.contact;
    for(const d of [-1,1]) rect(ctx,x+6*d-1,44,3,3);
    circle(ctx,x+4,52,2+2*hop(t),bright,2);
    circle(ctx,x+18+12*t,54-26*t*t,2+4*t,bright,2);
    path(ctx,bright,2,[left,78,left,82,blend(left,x+5,t),82]);
    rect(ctx,x+4,78,2,5);
    arrow(ctx,left-13-5*(1-t),80);
  },
  draw(ctx, progress, state, _params, end, view, campaign=false) {
    if (state.missedExit) progress=state.tick/1200;
    if(campaign && end==null) return glassBubble(ctx,progress,state,view);
    path(ctx,middle,3,[298,25,298,14,53,14,53,74,298,74,298,63]);
    for(let x=state.bubble+26;x<293;x+=14) rect(ctx,x,43,6,2,quiet);
    if(end==null) for (let index = 0; index < 6; index++) path(ctx, quiet, 1, [76 + index * 37, 24, 76 + index * 37, 65]);
    if(end!=null) {
      if(campaign) return bubbleSign(ctx,state,view?.reducedMotion?1:clamp(end));
      // The ranked bubble floats away and the night-market sign lights up.
      const x=state.glide ? blend(state.bubble,324,end) : 309+15*end, y=44-28*end;
      if(end<0.72) {
        circle(ctx,x,y,14,bright,2);
        path(ctx,middle,2,[x-6,y,x-3,y-5,x+1,y-6]);
      } else glint(ctx,x,y,10);
      ['moon','fish','cup','burger','star'].forEach((prop,i)=>{
        if(end<i*.12) return;
        const jump=hop(end,i*.12,.42);
        drawProp(ctx,prop,88+i*43,44,34+6*jump);
      });
      return;
    }
    const blade=bladeAt(progress,state);
    path(ctx, bright, 5, [blade - 4, 17, blade + 4, 70]);
    path(ctx, middle, 3, [blade, 12, blade + 7, 4]);
    if (!state.escaped) {
      circle(ctx, state.bubble, 44, 17, bright, 3);
      if (!state.velocity) {
        // Mark the full contact window below the bubble, including its leading edge.
        const left=state.bubble-state.contact, right=state.bubble+5;
        path(ctx,touching(progress,state)?bright:middle,2,[left,66,left,70,right,70,right,66]);
      }
      if (touching(progress,state)) arrow(ctx,state.bubble+34,44);
      else if (state.velocity > 0) arrow(ctx,state.bubble-28,44);
      path(ctx, middle, 2, [state.bubble - 5, 42, state.bubble, 37, state.bubble + 4, 39]);
    }
    if (!state.velocity) {
      for(let i=0;i<state.sweeps;i++) rect(ctx,19+i*12,41,7,7,i>=Math.floor(progress*state.sweeps)?bright:quiet);
    }
    arrow(ctx, 314, 43);
    if (progress - state.lastPush < 0.08) path(ctx, bright, 2, [blade + 12, 30, blade + 20, 30, blade + 26, 38]);
  },
};

const whiffReading=.07;
export function campaignBubble(spec) {
  const game=defineMarketGame({
    ...spec,
    // Only hurry the empty return. Keep the tease, an entire missed-swipe
    // hint and the approach to the second white face at their usual pace.
    restWindow(s,duration,elapsed) {
      if(s.sweeps!==2 || s.velocity || s.glide || s.verdict) return null;
      const scale=duration/(235*s.sweeps);
      const end=duration/2+(s.bubble-s.contact-68)*scale-660;
      if(elapsed>=end) return null;
      const start=Math.max((s.bubble+5-68)*scale+320,
        s.whiff==null?0:(s.whiff+whiffReading)*duration);
      return end-start>670 ? [start,end,Math.min(3,(end-start)/670)] : null;
    },
    handsOff:(_p,s)=>!!s.glide,
    prompt:'气泡变白就刮',
    guide:{...spec.guide,steps:['盯住气泡，变白时点一下']},
    precisionTip:'第一趟气泡亮星时只点一次',
    replayVariant:bubbleHome,
    lessonSteps:s=>['这次是'+['猫','兔','熊'][bubbleHome(s)]+'气泡。气泡变白就点，第一趟嘴里有星。'],
    contactLit:(p,s)=>!s.velocity && !s.verdict && touching(p,s),
    tip:'盯住气泡，变白就点。错过第一趟，等它再亮一次。',
    retryCue(p,s) {
      if (s.velocity) return null;
      if (touching(p,s)) return;
      const first=bubbleSqueegee.demo(s)[0];
      const pass=Math.max(0,Math.ceil((p-first)*s.sweeps));
      return pass<s.sweeps ? {at:first+pass/s.sweeps,text:'气泡亮时再刮'} : null;
    },
  },{
    ...bubbleSqueegee,
    create(random,params) {
      return {...bubbleSqueegee.create(random,params),...(spec.campaignTier?{greyFoam:true}:{})};
    },
    draw:(c,p,s,params,end,view)=>bubbleSqueegee.draw(c,p,s,params,end,view,true),
    retry:s=>s.scrapedGlass?'空刮两次，下次等气泡变白':
      s.whiff!=null && s.early?'点早了，等气泡变白':'刮板过去了，下次气泡一亮就点',
    tap(p,s) {
      // Once the bubble starts gliding the stroke is over. Keep the input echo,
      // but an accidental press during the exit cannot revoke the stamp.
      if (s.glide) return false;
      if(!touching(p,s)) {
        const second=s.greyFoam && s.whiff!=null;
        s.whiff=p;
        s.early=bladeAt(p,s)<s.bubble-s.contact;
        if(second) {
          s.scrapedGlass=true;
          return 'lose';
        }
      } else s.home=bubbleHome(s);
      bubbleSqueegee.tap(p,s);
      if (!s.velocity) return null;
      // Keep the original deadline and every chance to push again. Only
      // shorten travel once the unassisted bubble really clears the gap.
      const coast={...s};
      bubbleSqueegee.advance(1,coast);
      if (!coast.escaped) return null;
      const ms=blend(340,520,(296-s.bubble-50)/89);
      const end=Math.min(coast.tick,s.tick+Math.ceil(ms*1200/s.duration));
      s.glide={start:s.tick,end,exit:coast.tick,through:s.tick};
      return null;
    },
    advance(p,s) {
      const g=s.glide;
      if (!g) {
        // Only a stationary bubble is beyond rescue after the final pass.
        // Show the blade just clearing the bracket, even on a stalled frame.
        if (!s.velocity && !s.verdict) {
          const stop=Math.ceil(lastContact(s)*1200)+30;
          if(stop<1200 && p*1200+1e-7>=stop) {
            bubbleSqueegee.advance(stop/1200,s);
            s.missedExit=true;
            s.verdict='lose';
            return;
          }
        }
        return bubbleSqueegee.advance(p,s);
      }
      // Replay every original friction tick, using a separate playback
      // clock so coarse frames, pause and slower retries follow the same arc.
      const tick=Math.min(g.end,Math.floor(p*1200+1e-7));
      if (tick<=s.tick) return;
      const target=g.start+Math.floor((g.exit-g.start)*(tick-g.start)/(g.end-g.start));
      s.tick=g.through;
      bubbleSqueegee.advance(target/1200,s);
      g.through=s.tick;
      s.tick=tick;
    },
    hint(p,s) {
      if (s.glide) return '刮到了，停手';
      if (touching(p,s)) return s.velocity ? '再推一下' : '现在刮！';
      if (s.missedExit || (!s.velocity && p>lastContact(s))) return '错过了';
      if (p-s.whiff<whiffReading) return s.early?'早了，等亮':'慢了，等再亮';
      if (pastBubble(p,s)) return p<1/s.sweeps?'等它再亮':'错过了';
      return p>=1/s.sweeps?'最后一趟，等亮':'等气泡变白';
    },
    review:s=>s.taps>1 ? '第一趟只点一次，滑走就停' : '试试第一趟就刮走',
  });
  // Replay the last empty swipe, then show a real return pass. A round
  // white mouth is enough to escape even after the bonus star is gone.
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,t,s,true,p,view);
    const contact=game.demo(s)[0]+(s.sweeps-1)/s.sweeps;
    const miss=s.whiff??s.tick/1200;
    const edge=contact-s.contact/(2*235*s.sweeps);
    const start=Math.max((s.sweeps-1)/s.sweeps,edge-320/s.duration);
    const at=view.reducedMotion?contact:t<.30?miss:blend(start,contact,(t-.30)/.44);
    game.draw(c,at,{...s,verdict:null,missedExit:false,glide:null},view);
    if(!view.resultMarked) cross(c,11,10);
  }};
}

function receiptAngle(progress, state) {
  return state.baseAngle + state.swing * Math.sin(TAU * progress * (state.cycles ?? 1) + state.phase);
}

function receiptPosition(progress, state) {
  const angle = receiptAngle(progress, state);
  return { x: 73 + Math.cos(angle) * state.length, y: 16 + Math.sin(angle) * state.length };
}

const pullWidth=(s,i=s.taps)=>s.stripWidths?.[i] ?? s.pullLength;
const stripDistance=(s,start,end)=>Array.from({length:Math.max(0,end-start)},(_,i)=>pullWidth(s,start+i))
  .reduce((a,b)=>a+b,0);

function reelPath(p,s) {
  const points = [];
  for(let i=0;i<=12;i++) {
    const distance = Math.min(s.length-30,pullWidth(s))*i/12;
    points.push(receiptPosition(p+distance/s.pullSpeed,{...s,length:s.length-distance}));
  }
  return points;
}

function pathClearance(points, s) {
  let nearest = Infinity;
  for (const pt of points) nearest = Math.min(nearest, Math.hypot(pt.x-s.hookX, pt.y-s.hookY));
  return nearest-s.hookRadius;
}

const receiptReel = {
  review: s => s.taps!==3 ? '试试只收三次' : '擦钩了，等双箭头',
  precise: s => s.taps === 3 && s.closest >= s.hookRadius+5,
  retry: s => s.caught ? '挂住了，等叉变箭头再收' : '分三次收，虚线避开钩子',
  demo(s) {
    // The first and third pulls stay outside the hook's radius. Time the
    // middle crossing so the ticket is at its highest when level with the hook.
    const crossing = (s.length-s.pullLength-Math.hypot(s.hookX-73,s.hookY-16))/s.pullSpeed;
    const second = 0.75-s.phase/TAU-crossing;
    return [0.073,second,second+s.pullLength/s.pullSpeed+0.035];
  },
  hint(p,s) {
    if(s.reeling) return '小票收回中';
    const clearance = pathClearance(reelPath(p,s),s);
    return clearance < 0.4 ? '前面有钩，先等' : clearance < 5.4 ? '能擦边，双箭头更稳' : '双箭头，点一下收绳';
  },
  create(random, params) {
    return { length: (params.length ?? 158) + random() * 8, targetLength: 166,
      pullSpeed: params.pullSpeed ?? 460, pullLength: params.pullLength ?? 46,
      phase: random() * 3.10 - 0.20, baseAngle: params.baseAngle ?? 0.19, swing: params.swing ?? 0.15,
      hookX: params.hookX ?? 164, hookY: (params.hookY ?? 44) + random()*4-2, hookRadius: params.hookRadius ?? 10,
      closest: 344, caught: false, reeling: false };
  },
  advance(progress, state) {
    advanceTicks(state, progress, (dt, now) => {
      if (state.reeling) {
        state.length = Math.max(state.targetLength, state.length - state.pullSpeed * dt);
        if (state.length === state.targetLength) {
          state.reeling = false;
          if(state.hookPull===2 && state.taps===1) state.crossReady=state.tick+1;
        }
      }
      const point = receiptPosition(now, state);
      state.closest = Math.min(state.closest, Math.hypot(point.x-state.hookX, point.y-state.hookY));
      if (state.closest < state.hookRadius) {
        state.caught = true;
        state.verdict = 'lose';
      }
      if (state.length <= 31 && !state.reeling) state.verdict = 'win';
    });
  },
  tap(_progress, state) {
    if (state.reeling) return false;
    state.targetLength = Math.max(30, state.length - pullWidth(state));
    state.reeling = true;
    return null;
  },
  timeout(state) { return state.length <= 31 && !state.caught; },
  miss(ctx,t,s) {
    // The hook has teeth. Mark its actual radius, without inventing a
    // safe trajectory for a ticket that may already be tangled.
    const x=s.hookX, y=s.hookY, r=s.hookRadius+5;
    for(const d of [-1,1]) {
      const side=x+d*(r+7*(1-t));
      path(ctx,s.caught?bright:middle,2,[side-d*4,y-r,side,y-r,side,y+r,side-d*4,y+r]);
    }
    if(s.caught) {
      const bite=6*hop(t,0,0.5)+4*hop(t,0.5,0.5);
      path(ctx,bright,2,[x-8,y+18,x-4,y+23-bite,x,y+18,x+4,y+23-bite,x+8,y+18]);
    }
    // Rehearse the double-arrow signal in the clear space under the reel.
    for(const dx of [0,17]) arrow(ctx,43+dx+12*(1-t),58,-1);
    circle(ctx,54,22,3,bright,2);
    const a=t*TAU;
    rect(ctx,53+9*Math.cos(a),21+9*Math.sin(a),3,3);
  },
  draw(ctx, progress, state, _params, end, view) {
    const point = receiptPosition(progress, state);
    if(state.hookPull) {
      if(end==null) return drawReel(ctx,progress,state,point,view?.reducedMotion,view?.cue!=null);
      return receiptClerk(ctx,view?.reducedMotion?1:end,state);
    }
    circle(ctx,54,22,15,bright,3);
    circle(ctx,54,22,8,middle);
    path(ctx,bright,3,[54,22,42,37,30,37]);
    path(ctx,quiet,2,[68,18,point.x,point.y]);
    if(!state.reeling && !state.verdict) {
      const trail=reelPath(progress,state);
      for(const pt of trail) rect(ctx,pt.x-1,pt.y-1,3,3,bright);
      const end=trail[trail.length-1];
      const clearance=pathClearance(trail,state);
      if (clearance<0.4) cross(ctx,end.x,end.y);
      else {
        arrow(ctx,end.x,end.y,-1);
        if (clearance>=5.4) arrow(ctx,end.x+16,end.y,-1);
      }
    }
    const {x,y}=point;
    if(end!=null) {
      // The receipt made it. The paperwork is already piling up.
      for(let i=0;i<4;i++) {
        const t=clamp((end-i*0.14)/0.32);
        if(!t) continue;
        const px=235+i*8, py=blend(21,57-i*6,t*t);
        rect(ctx,px-15,py-17,30,34,'#080808');
        drawProp(ctx,'bill',px,py,40);
      }
      if(end>0.7) drawProp(ctx,'clock',297,31,34);
    }
    rect(ctx,x-11,y-13,22,26,'#080808');
    path(ctx,bright,2,[x-11,y-13,x+11,y-13,x+11,y+13,x+5,y+9,x,y+13,x-5,y+9,x-11,y+13,x-11,y-13]);
    for(const dy of [-7,-1,5]) rect(ctx,x-7,y+dy,14,2,middle);
    const hx=state.hookX, hy=state.hookY;
    path(ctx,middle,4,[hx-8,76,hx-8,hy,hx-5,hy-6,hx+3,hy-6,hx+8,hy,hx+8,hy+5]);
    path(ctx,quiet,2,[80,77,305,77]);
    if (state.caught) path(ctx, bright, 2, [point.x - 13, point.y - 13, point.x + 13, point.y + 13]);
  },
};

// Only the crossing can touch the hook. At either stop its radius is a
// half-pull away, even if the player waits through another full swing.
// Predict that pull with the collision ticks themselves. A sparse dotted
// trail can otherwise miss a grazing collision between two dots.
function receiptSignal(p,s) {
  if (s.taps+1!==s.hookPull) return 2;
  const tick=Math.floor(p*1200+1e-7);
  // Predict the complete arc even if the round clock will expire midway.
  // Start the copied clock at zero, keeping the current swing angle.
  const probe={...s,tick:0,phase:s.phase+TAU*s.cycles*tick/1200,closest:Infinity};
  receiptReel.tap(p,probe);
  receiptReel.advance(pullWidth(s)/s.pullSpeed+2/1200,probe);
  return probe.caught ? 0 : probe.closest<s.hookRadius+5 ? 1 : 2;
}

// Each swing has one wide passage on the side away from the hook.
// Find its exact first and last clear ticks once, using the same collision
// probe as the arrows. Store only numbers so help and replay can copy them.
function receiptWindows(s) {
  const crossing={...s,taps:s.hookPull-1,length:s.length-stripDistance(s,0,s.hookPull-1)};
  const clear=tick=>receiptSignal(tick/1200,crossing)===2;
  const windows=[];
  for(let turn=-2;turn<=2;turn++) {
    const centre=Math.round(1200*(s.crossingTap+turn/s.cycles));
    const reach=Math.ceil(300/s.cycles);
    if(centre+reach<0 || centre-reach>1200 || !clear(centre)) continue;
    const edge=d=>{
      let inside=0,outside=reach;
      while(outside-inside>1) {
        const mid=(inside+outside)>>1;
        if(clear(centre+d*mid)) inside=mid;
        else outside=mid;
      }
      return centre+d*inside;
    };
    const start=edge(-1),stop=edge(1);
    if(stop>=0 && start<=1200) windows.push({start,stop});
  }
  return windows;
}

// The swing keeps its absolute time. Only the free pulls should move with
// the player's last tap. Reserve time for each later pull and the last pixel.
function receiptPlan(p,s) {
  if(s.taps===3 || s.caught) return null;
  const crossing=s.taps+1===s.hookPull;
  if(p!==s.pulledAt && (!crossing || (!s.reeling && receiptSignal(p,s)>0))) return;
  const ready=s.reeling?s.tick/1200+(s.length-s.targetLength)/s.pullSpeed:p;
  const length=s.reeling?s.targetLength:s.length;
  const tail=2-s.taps, pull=pullWidth(s)/s.pullSpeed;
  const last=(length-stripDistance(s,s.taps,2)-31)/s.pullSpeed;
  const margin=.06/(s.duration/1000);
  // A player may react late again on each later free pull. Leave enough
  // time to offer those markers even after using the current margin.
  const delay=(i,gap)=>gap+(stripDistance(s,s.taps,s.taps+i)-i*pullWidth(s))/s.pullSpeed;
  const deadline=gap=>1-last-delay(tail,tail*Math.max(gap,pull+.011+margin))-margin-.002;
  const text='第'+(s.taps+1)+'截 · 到菱形再收';
  const plan=(at,gap,label=text)=>({at,remaining:Array.from({length:tail},(_,i)=>at+delay(i+1,(i+1)*gap)),text:label});
  // Before the first pull the demonstration already gives the opener.
  // If that opener crossed the hook, waiting a full swing may still work.
  if(!s.taps && !crossing) return;
  for(const gapAfter of [.05,.024,.011]) {
    const gap=pull+gapAfter;
    const earliest=Math.max(p+241/s.duration,ready+(s.reeling?gapAfter:0));
    const latest=deadline(gap);
    if(earliest>latest) continue;
    if(!crossing) return plan(earliest,gap);
    for(const w of s.windows) {
      const lo=Math.max(earliest,w.start/1200+margin);
      const hi=Math.min(latest,w.stop/1200-margin);
      if(lo>hi) continue;
      const at=(lo+hi)/2;
      return plan(at,gap);
    }
  }
  // A grazing pass can still save the round. Check both sides of the
  // target, including the smaller opening on the opposite swing.
  const gap=pull+.02;
  const earliest=Math.max(p+241/s.duration,ready+.02);
  const latest=deadline(gap);
  const probe={...s,length,reeling:false};
  for(let at=earliest;at<=latest;at+=.006) {
    if([0,-margin,margin].every(d=>receiptSignal(at+d,probe)>0))
      return plan(at,gap,'还能过，到菱形收绳');
  }
  return null;
}

// The serrated edge of the receipt unfolds into wings. The spots on
// either side repeat the number of the pull that cleared the hook.
function paperWings(c,x,y,s,t) {
  const span=clamp(t*2.4)-.28*hop(t,.42,.38);
  for(const d of [-1,1]) {
    const u=x+d*24, w=d*42*span;
    path(c,bright,3,[u,y+1,u+w*.55,y-23,u+w,y-25,u+w,y-17,
      u+w*.89,y-14,u+w,y-11,u+w*.89,y-8,u+w,y-5,
      u+w*.55,y+4,
      ...(s.returnPass?[u+w*.76,y+8,u+w*1.08,y+25,u+w*.99,y+25,u+w*.72,y+16]:[u+w*.75,y+13]),
      u+w*.62,y+22,u+w*.32,y+21,u,y+7]);
    if(span<.38) continue;
    for(let i=0;i<s.hookPull;i++) {
      const a=s.hookPull===1 ? .58 : .46+i*.24;
      rect(c,u+w*a-3,y+1-a*22,6,6);
    }
    for(let i=0;i<2;i++) path(c,middle,2,[u+w*.28,y+9+4*i,u+w*.52,y+12+4*i]);
    if(!s.hanging) {
      path(c,bright,2,[x+d*14,y-14,x+d*22,y-22*span-10]);
      rect(c,x+d*22-2,y-22*span-12,5,5);
    }
    if(t>.68) glint(c,x+d*74,y+6,5);
  }
}

// The receipt becomes a clerk's uniform. Where the hook hung determines
// the fold, and the number of the crossing selects the spectacles.
function receiptClerk(c,t,s) {
  const flight=receiptReel.precise(s)?clamp((t-.48)/.52):0;
  const rise=clamp(t/.4);
  const x=172, y=blend(39,s.hanging?48:35,rise)-6*hop(t,.18,.55)-7*hop(flight,.18,.76)+2*flight;
  if(flight) paperWings(c,x,y,s,flight);
  const fold=clamp((t-.12)/.44);
  const paper=(u,v,w,h)=>{
    rect(c,u-w/2,v-h/2,w,h,'#080808');
    box(c,u-w/2,v-h/2,w,h,bright,2);
    for(let i=-1;i<=1;i++) rect(c,u-w*.3,v+i*4,w*.6,2,middle);
  };
  box(c,x-24,y-14,48,30,bright,3);
  for(const d of [-1,1]) {
    const u=x+d*11;
    if(s.hookPull===1) {
      box(c,u-8,y-9,16,11,bright,2);
      rect(c,u-1,y-6,3,6);
    } else {
      rect(c,u-8,y-9,16,11);
      path(c,'#080808',2,[u-4,y,u+2,y-7]);
    }
  }
  rect(c,x-4,y-6,8,2);
  path(c,bright,2,[x-6,y+7,x,y+11,x+6,y+7]);
  const v=s.hanging?y-27:y+27;
  for(const d of [-1,1]) {
    const u=x+d*blend(55,12,fold);
    if(fold<.74) paper(u,blend(35,v,fold),18,19);
    else {
      const width=blend(12,24,(fold-.74)/.26);
      path(c,bright,2,[x,v,x+d*width,v-10,x+d*width,v+10,x,v]);
      for(const h of [-3,2]) rect(c,x+d*width*.72-2,v+h,5,2,middle);
    }
  }
  if(fold>=.74) rect(c,x-4,v-4,8,8);
}

// The original deadline also accepts a last pixel still on the reel.
const receiptSteps=s=>s.verdict==='win'?3:s.taps-Number(s.reeling);

// Use a single stationary reel for the whole pull. The paper and the hook
// stay behind it in grey, including where their outlines cross.
function drawReel(c,p,s,point,still,reading) {
  // Compress the strip and hook together so their contact stays exact.
  const project=a=>190+.74*(a-73);
  const x=172,y=39, ink='#080808', u=project(point.x),v=point.y;
  const hx=project(s.hookX),hy=s.hookY,d=s.hanging?-1:1;
  path(c,quiet,2,[x+18,y,u,v]);
  path(c,quiet,3,[hx-8,s.hanging?3:76,hx-8,hy,hx-5,hy-d*6,hx+3,hy-d*6,hx+8,hy,hx+8,hy+d*5]);
  rect(c,u-11,v-13,22,26,ink);
  path(c,middle,2,[u-11,v-13,u+11,v-13,u+11,v+13,u+5,v+9,u,v+13,u-5,v+9,u-11,v+13,u-11,v-13]);
  if(s.caught) cross(c,u,v);
  else {
    for(const a of [-4,4]) rect(c,u+a-1,v-7,3,4,middle);
    path(c,middle,2,[u-5,v,u,v+3,u+5,v]);
    rect(c,u-7,v+6,14,2,quiet);
  }
  const signal=reading || s.reeling || s.verdict ? 0 : pullLight(p,s);
  const lit=signal===2;
  path(c,middle,3,[x,y+18,x-16,y+27,x-30,y+27]);
  const winding=s.reeling && !s.verdict && s.taps<3;
  circle(c,x,y,20,lit?bright:winding?quiet:middle,3);
  c.fillStyle=lit?bright:ink;
  c.fill();
  if(reading) {
    // Guided readings cannot take a pull yet.
    for(const d of [-1,1]) rect(c,x+d*6-2,y-7,4,14,middle);
    return;
  }
  if(s.reeling && !s.verdict && s.taps===3) {
    // The clerk peeks out of the reel as the last strip winds in.
    // The two earlier pulls keep the rotating handle for "wait".
    const width=still?6:3+4*clamp(1-(s.length-s.targetLength)/pullWidth(s,s.taps-1));
    for(const d of [-1,1]) {
      const u=x+d*8;
      box(c,u-width,y-9,2*width,10,bright,2);
      rect(c,u-1,y-6,2,5);
    }
    rect(c,x-2,y-6,4,2);
    path(c,bright,2,[x-6,y+6,x,y+10,x+6,y+6]);
  } else if(s.reeling && !s.verdict) {
    // The rim unwinds to twelve o'clock as this strip comes in. Keep
    // the face dark until the next pull is actually clear of the hook.
    const top=-TAU/4;
    const a=top+TAU*clamp((s.length-s.targetLength)/pullWidth(s,s.taps-1));
    c.beginPath();
    c.arc(x,y,20,top,a);
    c.strokeStyle=middle;
    c.lineWidth=4;
    c.stroke();
    path(c,middle,4,[x,y,x+13*Math.cos(a),y+13*Math.sin(a)]);
    circle(c,x,y,4,middle);
  } else if(signal>0) {
    for(const dx of lit?[-5,5]:[0])
      path(c,lit?ink:bright,4,[x+dx+4,y-8,x+dx-4,y,x+dx+4,y+8]);
  } else if(p<s.curlUntil && !s.verdict) {
    path(c,middle,2,[x-9,y+7,x-9,y-7,x+7,y-7,x+7,y+3,x+1,y+9,x-9,y+7]);
    path(c,middle,2,[x+7,y+3,x+1,y+3,x+1,y+9]);
  } else cross(c,x,y);

  // Give the crossing a short wind-up directly against the rim. Never
  // promise a second chance if the remaining paper cannot get home.
  if(!still && !s.reeling && !s.verdict && !lit && s.taps+1===s.hookPull) {
    const tick=Math.floor(p*1200+1e-7);
    const next=s.windows.find(w=>w.start>tick);
    if(!next || !timeToReel(next.start,s)) return;
    const ms=(next.start-tick)*s.duration/1200;
    if(ms>360) return;
    for(const d of [-1,1]) {
      const edge=x+d*(23+10*ms/360);
      path(c,middle,3,[edge+4*d,y-6,edge,y-6,edge,y+6,edge+4*d,y+6]);
    }
  }
}

// A clear trajectory can still be too late to reel in the final pixel.
// Each complete strip ends on a tick. Only the last one may stop at 31.
// Repeat the same subtractions as advance. Rounding the duration of
// each pull to ticks can be one tick short at an intermediate stop.
function reelDeadlines(s) {
  const starts=[];
  let length=s.length,tick=0;
  while(length>31 && starts.length<3) {
    starts.push(tick);
    const target=Math.max(30,length-pullWidth(s,starts.length-1));
    while(length>target && length>31) {
      if(tick>=1200) return [-1,-1,-1];
      length=Math.max(target,length-s.pullSpeed*(1/1200));
      tick++;
    }
  }
  return length>31?[-1,-1,-1]:starts.map(at=>1200-tick+at);
}
const timeToReel=(tick,s)=>tick<=s.deadlines[s.taps];
function pullLight(p,s) {
  const tick=Math.floor(p*1200+1e-7);
  if(!timeToReel(tick,s)) return -1;
  if(p<s.curlUntil) return 0;
  if(s.windows.some(w=>tick>=w.start && tick<=w.stop)) return 2;
  return receiptSignal(p,s);
}

// A single arrow is worth calling out only when waiting for two
// would lose the round. Keep this rescue visible on mastered replays.
function lastGraze(p,s,signal) {
  if(signal!==1) return false;
  const tick=Math.floor(p*1200+1e-7);
  return !s.windows.some(w=>w.stop>=tick && timeToReel(w.start,s));
}

export function campaignReceipt(spec) {
  const direction=s=>s.hanging?'从钩下绕':'从钩上绕';
  const game=defineMarketGame({
    ...spec,
    restWindow(s,duration,elapsed) {
      if(s.verdict || s.reeling || s.taps+1!==s.hookPull) return null;
      const next=s.windows.find(w=>w.start*duration/1200>elapsed);
      if(!next || !timeToReel(next.start,s)) return null;
      const turn=duration/s.cycles;
      const centre=s.crossingTap*duration;
      const peak=centre+Math.round((next.start*duration/1200-centre)/turn)*turn;
      // At half pull the paper passes through the hook on the middle
      // half of this swing. The longer first strip can just skim past
      // at the opposite extreme. Keep that single-arrow escape at 1x.
      let start=peak-.75*turn,end=peak-.25*turn;
      if(s.hookPull===1) {
        if(elapsed<peak-.6*turn) end=peak-.6*turn;
        else start=peak-.4*turn;
      }
      // Always draw the end of the first winding, even on a 250 ms frame.
      start=Math.max(start,(s.crossReady||0)*duration/1200+260);
      end=Math.min(end,next.start*duration/1200-400);
      return elapsed<end && start<end ? [start,end,2.2] : null;
    },
    openingLit:s=>pullLight(0,s)===2,
    guideReady:(p,s)=>!s.reeling && pullLight(p,s)===2,
    guideHint(p,s,at) {
      // Both full coaching and the one-beat reminder retain the target
      // time. A replacement route can deliberately use a single arrow.
      const tick=Math.floor(at*1200+1e-7);
      const graze=s.taps+1===s.hookPull && !s.windows.some(w=>tick>=w.start && tick<=w.stop);
      const signal=s.reeling?0:pullLight(p,s);
      if(signal<0) return '下次早些收';
      if(signal===2) return '点一下，收一截';
      if(signal===1 && (graze || lastGraze(p,s,signal))) return '点一下，擦边收';
      return graze?'等卷轴出箭头':'等卷轴双箭头';
    },
    objectLed(p,s) {
      if(s.reeling) return true;
      const signal=pullLight(p,s);
      return signal>=0 && !lastGraze(p,s,signal);
    },
    handsOff:(_p,s)=>s.reeling && s.taps===3,
    instruction:s=>'收三截，第'+(s.hookPull===1?'一':'二')+'截绕钩，卷轴亮就收',
    // Reuse the exact windows behind the reel signal. No extra physics
    // forecast on each sound update, and no cue while the reel is busy.
    readyCue:(_p,s)=>!s.reeling && !s.verdict && s.taps+1===s.hookPull &&
      // Leave enough time to reel in the remaining length, including
      // tick rounding at the separate stops.
      timeToReel(s.tick,s) &&
      s.windows.some(w=>s.tick>=w.start && s.tick<=w.stop),
    completedSteps:receiptSteps,
    replanOnTap:true,retryPlan:receiptPlan,
    winLine:'小票收回来了，会计多了个纸蝴蝶结。',
    guide:{...spec.guide,goal:'收三截。卷轴变白、亮双箭头就点。',result:'三截收齐，会计把小票折成了蝴蝶结。'},
    replayVariant:s=>s.hookPull+(s.hanging ? 0 : 2),
    prompt:'卷轴亮就收，共三截',
    precisionTip:'每截等双箭头再收',
    tip:'只看卷轴。亮白双箭头就收，转动或出叉就等。单箭头会擦边。',
    lessonSteps:s=>[
      s.hookPull===1 ? '第一截就有钩。'+direction(s)+'，等双箭头再收。' : '第一截没有钩，点一下收绳。',
      s.hookPull===2 ? '第二截有钩。'+direction(s)+'，等双箭头再收。' : '已经绕过钩子，箭头再亮就收第二截。',
      '箭头再亮，收回最后一截。',
    ],
  },{
    ...receiptReel,
    advance(p,s) {
      // Each deadline already includes every remaining winding tick.
      // Stop on the first impossible tick, even on a skipped frame.
      // Once the third pull starts the original last-pixel rule owns it.
      const last=s.deadlines[s.taps] ?? 1200;
      receiptReel.advance(Math.min(p,(last+1)/1200),s);
      if(!s.verdict && s.tick>last) s.verdict='lose';
    },
    create(random,params) {
      const s=receiptReel.create(random,params);
      s.startLength=s.length;
      if(spec.campaignTier===2) s.stripWidths=[37,51,52];
      s.deadlines=reelDeadlines(s);
      s.hookPull=random()<.5?1:2;
      s.hanging=random()<.5;
      s.baseAngle=.155;
      s.swing=spec.campaignTier===2?.143:.128;
      s.cycles=1.85+.28*random();
      const radius=s.length-stripDistance(s,0,s.hookPull-1)-pullWidth(s,s.hookPull-1)/2;
      const angle=s.baseAngle+(s.hanging ? -1 : 1)*(s.hookPull===1 ? .05 : .078);
      s.hookX=73+radius*Math.cos(angle);
      s.hookY=16+radius*Math.sin(angle);
      // Centre the crossing on the far side of the swing. Both the
      // approach and the remaining pulls have time on either route.
      const at=random();
      s.crossingTap=spec.campaignTier ? (s.hookPull===1?.22:.39)+.25*at :
        (s.hookPull===1 ? .10 : .25)+.44*at;
      if(spec.campaignTier) s.curlUntil=.100+random()*.015;
      const mid=s.crossingTap+pullWidth(s,s.hookPull-1)/(2*s.pullSpeed);
      s.phase=TAU*((s.hanging ? .25 : .75)-mid*s.cycles);
      s.windows=receiptWindows(s);
      return s;
    },
    tap(p,s) {
      if(s.reeling) return false;
      if(p<s.curlUntil) {
        s.caught=true;
        return 'lose';
      }
      // Only a bright window the player could actually have used counts.
      // A swing that ended while the first strip wound in was never a choice.
      if(s.taps+1===s.hookPull)
        s.returnPass=s.windows.some(w=>w.stop>=(s.crossReady??0) && w.stop<s.tick);
      s.pulledAt=p;
      return receiptReel.tap(p,s);
    },
    demo(s) {
      const second=s.hookPull===1?s.crossingTap+pullWidth(s,0)/s.pullSpeed+.05:s.crossingTap;
      return [s.hookPull===1?s.crossingTap:s.curlUntil?s.curlUntil+.05:.08,second,second+pullWidth(s,1)/s.pullSpeed+.05];
    },
    timeout(s) {
      // The original deadline accepts the last pixel while the reel is
      // still turning. Keep the same win and let it earn a stamp or review.
      if (!receiptReel.timeout(s)) return false;
      s.verdict='win';
      return true;
    },
    hint(p,s) {
      if(s.reeling) return s.taps===3?'停手':'等卷轴亮';
      if(p<s.curlUntil) return '卷角了，等票展平';
      const signal=pullLight(p,s);
      if(signal<0) return '下次早些收';
      if(signal===1) return lastGraze(p,s,signal)?'能擦边，点一下':'能擦边';
      return signal ? '双箭头，点一下' : '等卷轴亮';
    },
    retry:s=>s.caught ? '第'+(s.hookPull===1?'一':'二')+'截挂住了，等双箭头' : '时间不够，下次双箭头亮就收',
  });
  // Freeze the contact, then replay just the missed pull from this
  // layout's successful route. Earlier strips stay wound on the reel.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,t,s,true,p,view);
    if(!view.reducedMotion && t<.34) game.draw(c,p,s,view);
    else {
      if(lesson?.source!==s) {
        const i=s.caught?s.hookPull-1:Math.min(2,receiptSteps(s));
        const pose={...s,length:s.startLength,tick:0,taps:0,verdict:null,
          reeling:false,caught:false,closest:344,crossReady:null};
        const taps=game.demo(pose);
        for(let j=0;j<i;j++) game.tap(taps[j],pose);
        game.step(taps[i],pose);
        lesson={source:s,pose,at:taps[i]};
      }
      game.draw(c,lesson.at,lesson.pose,view);
    }
    if(!view.resultMarked) cross(c,11,10);
  }};
}

// Draw the upright plank in perspective so its entire reach fits the narrow display.
const reachAt = p => 42 + 215 * clamp(p / 0.78);
const fits = (reach,s) => reach >= s.gap && reach <= s.gap+s.width;
const plankBridge = {
  review: s => s.reach<s.gap+s.width/2 ? '再长一点就居中' : '再短一点就居中',
  precise: s => Math.abs(s.reach-s.gap-s.width/2)<=10,
  retry: s => s.drop === null ? '箭头到白台就放倒' : s.reach < s.gap ? '板短了，晚一点放' :
    s.reach > s.gap+s.width ? '板太长，早一点放' : '给木板留点落下的时间',
  create(random,params) {
    return {gap:(params.reach??122)+random()*95-35,width:params.width??60,drop:null,reach:42};
  },
  demo(s) { return [(s.gap+s.width/2-42)*0.78/215]; },
  hint(p,s) {
    if(s.drop!==null) return '木板倒下了';
    return fits(reachAt(p),s) ? '点一下搭桥' : '让虚线落在白台上';
  },
  tap(p,s) { if(s.drop===null){s.drop=p;s.reach=reachAt(p);} },
  advance(p,s) {
    if(s.drop!==null && p>=s.drop+0.14) s.verdict=fits(s.reach,s)?'win':'lose';
  },
  timeout:s=>s.verdict==='win',
  miss(ctx,t,s,_params,p) {
    // The cat cries over its measuring job. A ruler relates the actual
    // plank tip (or the dotted projection on timeout) to the landing strip.
    const left=61+s.gap, right=left+s.width, center=(left+right)/2;
    const tip=61+(s.drop===null?reachAt(p):s.reach);
    const x=blend(tip,center,t);
    path(ctx,bright,2,[left,32,left,27,right,27,right,32]);
    for(let at=Math.min(tip,center);at<Math.max(tip,center);at+=8) rect(ctx,at,18,4,2,middle);
    if(Math.abs(tip-center)>7) arrow(ctx,x,19,center>tip?1:-1);
    else glint(ctx,center,19,4+3*hop(t));
    const y=44+15*t*t;
    path(ctx,bright,2,[19,y-5,16,y,19,y+2,21,y,19,y-5]);
  },
  draw(ctx,p,s,_params, ending) {
    const start=61, y=65, end=start+s.gap;
    const len=s.drop===null?reachAt(p):s.reach;
    const angle=s.drop===null?0:clamp((p-s.drop)/0.14)**2*Math.PI/2;
    rect(ctx,16,y,50,14,middle);
    rect(ctx,end,y,s.width,14,bright);
    for(let x=end+6;x<end+s.width-3;x+=10) path(ctx,quiet,2,[x,y+4,x-4,y+10]);
    for(let x=76;x<end-10;x+=19) path(ctx,quiet,2,[x,74,x+4,77,x+9,74,x+14,77]);
    rect(ctx,end+s.width/2-10,y,20,6,'#080808');
    rect(ctx,end+s.width/2-8,y+2,16,2,bright);
    if(ending!=null) {
      // Carry the parcel across the plank in two bounds.
      const x=blend(37,start+len,clamp(ending/0.85));
      const y=46-10*(hop(ending,0,0.42)+hop(ending,0.42,0.43));
      drawProp(ctx,'cat',x,y,32);
      drawProp(ctx,'box',x-17,y-17,20);
    } else drawProp(ctx,'cat',s.verdict==='win'?start+len:37,48,32);
    if(s.drop===null){
      for(let x=start+9;x<start+len;x+=10) rect(ctx,x,59,5,2,middle);
      const x=start+len;
      path(ctx,bright,3,[x,36,x,54,x-6,48,x,54,x+6,48]);
      path(ctx,middle,2,[83,18,97,24,104,36,105,42,98,38,105,42,109,35]);
    }
    path(ctx,bright,7,[start,61,start+len*Math.sin(angle),61-len*0.21*Math.cos(angle)]);
    circle(ctx,start,61,4,quiet);
    if(s.verdict==='win' && (ending==null || ending>0.85)) check(ctx,end+s.width/2+25,15);
    if(s.verdict==='lose') cross(ctx,start+len,43);
  },
};

// Keep every original outward landing. Once the tip has cleared the far
// lip by six pixels the telescoping plank retracts. Even the longest gap
// leaves time for the entire return window and the drop.
const bridgeSpeed=215/.78, retractSpeed=bridgeSpeed*1.24, bridgeFall=.06;
const bridgeMid=s=>s.gap+s.width/2;
const centredBridge=(reach,s)=>Math.abs(reach-s.gap-s.width/2)<=10;
const bridgePeak=s=>s.gap+s.width+(s.overhang ?? 6);
const peakTime=s=>(bridgePeak(s)-42)/bridgeSpeed;
const onReturn=(s,reach)=>peakTime(s)+(bridgePeak(s)-reach)/retractSpeed;
const bridgeLength=(p,s)=>p<peakTime(s)?reachAt(p):bridgePeak(s)-(p-peakTime(s))*retractSpeed;
const delivery=s=>s.gap<119?0:s.gap<150?1:2;
const orders=['fish','cup','burger'];
const orderNames=['鱼','饮料','汉堡'];

// The waiting diner looks towards the approaching tip. Both passes use
// the real lip crossing. Only the existing white platform invites a tap.
function waitingDiner(c,p,s,reach,view) {
  if(fits(reach,s) || p>onReturn(s,s.gap)) return;
  const back=reach>s.gap+s.width;
  const at=back?onReturn(s,s.gap+s.width):(s.gap-42)/bridgeSpeed;
  const left=(at-p)*(view?.duration || s.duration);
  const wake=view?.reducedMotion?0:clamp(1-left/450);
  // Follow the six pixels of overshoot out and back, even if a frame
  // skips the turn. The eyes stay grey until the plank fits again.
  const look=back?2+(view?.reducedMotion?0:Math.round((reach-s.gap-s.width)/3)):-2;
  const x=61+bridgeMid(s), h=2+Math.round(4*wake);
  path(c,quiet,2,[x-14,73,x-13,64,x-7,67,x+7,67,x+13,64,x+14,73]);
  for(const side of [-1,1]) rect(c,x+look+side*6-2,74-h,4,h,middle);
  path(c,middle,2,[x-2,75,x,77,x+2,75]);
  if(s.blockedAt!=null) {
    // The waiting cat props up the overlong tip until the white block
    // returns. Leave the centre dark so the paw cannot read as "go".
    const tip=61+reach;
    path(c,middle,3,[x+12,76,tip-5,67,tip,61]);
    path(c,bright,3,[tip-6,58,tip,61,tip+6,58]);
  }
}

// Only shorten the empty gap. The landing stays full size and the tip
// still crosses both lips and the middle at their actual scoring times.
function bridgeView(c,s,end) {
  const t=clamp((end??0)/.38), open=t*t*(3-2*t);
  const left=61+s.gap, mid=61+bridgeMid(s), scale=blend(.51,1,open);
  c.translate((172-mid)*(1-open),-23*(1-open));
  return {open,left,mid,start:left-s.gap*scale,tip:r=>left+Math.min(0,r-s.gap)*scale+Math.max(0,r-s.gap)};
}

function landing(c,s,reach,scene,angle=null,returning=false,still=false) {
  const {left,mid,start}=scene, held=angle==null;
  const tip=scene.tip(reach), safe=fits(reach,s), centre=centredBridge(reach,s);
  // The same landing block changes from outline to white. A small
  // projected tip crosses its rim twice, once out and once on return.
  if(held) {
    box(c,left,62,s.width,18,safe?bright:middle,2);
    if(safe) {
      rect(c,left,62,s.width,18,bright);
      if(centre && s.blockedAt==null) {
        precisionStar(c,mid,71);
      } else {
        // Widen towards the star on either pass. After it, a squint
        // means the white landing is still safe but the centre has gone.
        const side=Math.sign(tip-mid), ahead=returning?side>0:side<0;
        const near=still ? .5 : clamp((s.width/2-Math.abs(tip-mid))/(s.width/2-10));
        const look=side*(ahead?Math.round(2*(1-near)):2);
        const h=ahead?4+Math.round(4*near):2;
        for(const d of [-1,1]) rect(c,mid+d*6-2+look,71-h,4,h,'#080808');
        path(c,'#080808',2,[mid-4,73,mid,76,mid+4,73]);
      }
    }
    path(c,quiet,2,[tip-5,50,tip,57,tip+5,50]);
  } else rect(c,left,65,s.width,14,middle);
  const span=tip-start;
  path(c,held?quiet:bright,6,[start,61,start+span*Math.sin(angle??0),61-span*.21*Math.cos(angle??0)]);
  circle(c,start,61,4,quiet);
}

// A last-moment short drop can time out before the fall sets a verdict.
const missedLanding=(p,s)=>s.verdict==='lose' || (!s.verdict && p>=1);
const fallAngle=(p,s)=>clamp((p-s.drop)/bridgeFall)**2*Math.PI/2;

function deliveryScene(c,p,s,_params,end,view) {
  c.save();
  const scene=bridgeView(c,s,end), {left,mid,start,open}=scene, held=s.drop==null;
  const centre=centredBridge(s.reach,s), dish=orders[delivery(s)];
  const pad=blend(37,49,open);
  rect(c,start-pad,65,pad+5,14,middle);
  for(let x=start+15;x<left-14;x+=19) path(c,quiet,2,[x,74,x+4,77,x+9,74,x+14,77]);
  const missed=missedLanding(p,s);
  if(held) {
    const reach=missed?s.gap-6:bridgeLength(p,s);
    landing(c,s,reach,scene,null,p>=peakTime(s),view?.reducedMotion);
    if(!missed) waitingDiner(c,p,s,reach,view);
  } else {
    landing(c,s,s.reach,scene,fallAngle(p,s));
    if(missed) cross(c,scene.tip(s.reach),44);
  }
  // The courier's lunch turns out to be a hat. A second diner pops up
  // on the bridge and wears the order that was visible from the start.
  const t=end??0, x=blend(start-blend(19,26,open),mid,clamp(t/.68));
  const y=blend(53,48,open)-blend(2,7,open)*hop(t,0,.34)-7*hop(t,.34,.34);
  const parade=end!=null && centre && s.blockedAt==null;
  const reveal=parade?clamp((t-.56)/.19):clamp((t-.65)/.25), diner=x-37;
  if(reveal>0) drawProp(c,'cat',diner,64-16*reveal,28*reveal);
  const lit=!held && !missed;
  drawProp(c,'cat',x,y,blend(23,32,open),lit);
  drawProp(c,dish,blend(x,diner,reveal),y-blend(19,25,open)-7*hop(reveal,0,1),blend(16,23,open)+6*reveal,lit);
  if(parade && t>.65) {
    // The diner ordered matching hats for the whole queue. Pop the two
    // waiting cats up through the plank, then crown the courier too.
    for(const i of [2,3,0]) {
      const u=clamp((t-(i===2?.65:i===3?.71:.76))/.19);
      if(!u) continue;
      const cx=x-i*37, cy=48+(i?15*(1-u):0)-4*hop(u,0,1);
      if(i) drawProp(c,'cat',cx,cy,28*u);
      drawProp(c,dish,cx,cy-25+6*(1-u),29*u);
      if(u>.5) glint(c,cx-15,19,3+2*hop(u,0,1));
    }
  }
  if(end!=null && end>.85) {
    check(c,mid+26,23);
  }
  c.restore();
}

export function campaignBridge(spec) {
  const game=defineMarketGame({
    ...spec,replayVariant:delivery,
    handsOff:(_p,s)=>s.drop!=null,
    winProgress:s=>s.drop+bridgeFall,
    readyCue:(p,s)=>!s.verdict && s.drop==null && fits(bridgeLength(p,s),s),
    prompt:'对岸亮就放桥',
    guide:{...spec.guide,goal:'对岸亮就放桥',steps:['等对岸变白，点一下放倒木板。台里有星更准。']},
    tip:'盯住对岸。桥台变白就放，台里有星更准。猫托住了就等再亮。',
    precisionTip:'对岸亮星时放桥',
    lessonSteps:s=>['送'+orderNames[delivery(s)]+'过桥。对岸变白就放，亮星更准。'],
    retryCue(p,s) {
      if(s.drop!=null || p>onReturn(s,s.gap)) return null;
      // A coarse frame can skip the whole turnaround. Don't lose a
      // reachable centre just because the tip is already moving left.
      if(p<peakTime(s) && bridgeLength(p,s)<=s.gap+s.width) return;
      if(p>=onReturn(s,bridgeMid(s))) return;
      return {at:onReturn(s,bridgeMid(s)),text:'等木板缩回来，到菱形再放'};
    },
  },{
    ...plankBridge,
    create(random,params) {
      const s=plankBridge.create(random,params);
      if(spec.campaignTier) s.overhang=spec.campaignTier===2?19:13;
      return s;
    },
    precise:s=>s.blockedAt==null && centredBridge(s.reach,s),
    tap(p,s) {
      if(s.drop!=null) return false;
      const reach=bridgeLength(p,s);
      // One save in the brief dark turnaround. No buffered release:
      // the player must still catch the return, on its original clock.
      if(s.blockedAt==null && reach>s.gap+s.width) {
        s.blockedAt=p;
        return false;
      }
      s.drop=p;
      s.reach=reach;
    },
    advance(p,s) {
      if(s.drop!=null) {
        if(p>=s.drop+bridgeFall) s.verdict=fits(s.reach,s)?'win':'lose';
      } else if(p>=onReturn(s,s.gap-6)) {
        s.reason='missed-return';
        s.verdict='lose';
      }
    },
    hint(p,s) {
      if(s.drop!=null) return '木板在落，停手';
      const len=bridgeLength(p,s);
      if(s.blockedAt==null && centredBridge(len,s)) return '亮星，放桥！';
      if(fits(len,s)) return '对岸亮了，放桥';
      if(s.blockedAt!=null && len>s.gap+s.width) return '托住了，等再亮';
      if(len>s.gap+s.width) return '等它缩回';
      return p>peakTime(s)?'错过回程了':'等对岸亮';
    },
    review:s=>s.blockedAt!=null?'猫帮忙托住了，下次亮星只放一次':
      (s.reach<bridgeMid(s))===(s.drop<peakTime(s))?'再晚一点，闪星时放':'再早一点，闪星时放',
    retry:s=>s.drop==null?(s.blockedAt!=null?'猫托住后，桥台再亮就放':'两趟都错过了，对岸变白就放'):
      s.reach<s.gap?(s.drop<peakTime(s)?'板短了，等对岸变白再放':'缩得太短了，早点放'):
      '板太长，等它缩回白台再放',
    draw:deliveryScene,
  });
  // Rewind the same clock, including the diner's anticipation. A short
  // first drop replays the outward pass. Other misses use the return.
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(!view.reducedMotion && t<.24) game.draw(c,p,s,view);
    else {
      const early=s.drop!=null && s.drop<peakTime(s) && s.reach<s.gap;
      const start=early?s.drop:peakTime(s);
      const centre=early?game.demo(s)[0]:onReturn(s,bridgeMid(s));
      // Give the ordinary white opening its own beat even when the
      // original press was very early. The star remains optional.
      const lip=early?(s.gap-42)/bridgeSpeed:onReturn(s,s.gap+s.width);
      const at=view.reducedMotion?centre:t<.48?blend(start,lip,(t-.24)/.24)
        :blend(lip,centre,(t-.48)/.34);
      game.draw(c,at,{...s,drop:null,reach:42,blockedAt:null,reason:null,verdict:null},view);
    }
    if(!view.resultMarked) cross(c,11,10);
  }};
}

const peekLength = 0.17;
function peeking(p,s) {
  return s.peek != null && p >= s.peek && p < s.peek + peekLength;
}

// The parcel springs the cat back off the right flap on its return.
// Keep the original leap, including its very last safe closing instant.
const rebound=s=>s.start+s.period*.77;
const bounceTime=(p,s)=>(p-rebound(s))/(1-rebound(s));
const secondPeak=s=>blend(rebound(s),1,.5);
function catAt(p,s) {
  if (peeking(p,s)) {
    // Up, a brief look over the rim, then back down. Even at full stretch
    // both paws stay on the box.
    const t=(p-s.peek)/peekLength;
    const lift=Math.min(1,t/0.36,(1-t)/0.34);
    // The toy mouse draws a longer feint to the right. Both paws
    // still touch the carton. Only the chase to the left is a real leap.
    return {x:155+(s.mouse?44:7)*lift,y:50-24*lift,peek:lift};
  }
  const t=clamp((p-s.start)/s.period);
  let out=Math.sin(Math.PI*t)**2;
  if(s.peek!==undefined && p>=rebound(s)) {
    const u=bounceTime(p,s), rim=Math.sin(Math.PI*.77)**2;
    // Touch the rim, spring out, linger over the prize, then slip back.
    out=u<.26 ? blend(rim,1,1-(1-u/.26)**2) :
      1-clamp((u-.74)/.26)**2;
  }
  return {x:155+(s.mouse?-129:133)*out,y:50-28*Math.sin(Math.PI*out)-out*(s.mouse?10:4)};
}
const outside = cat => cat.x>235 || cat.x<78;
const atFarthest = (p,s) => s.peek!==undefined && p>=rebound(s)
  ? Math.abs(bounceTime(p,s)-.5)<=.24
  : Math.abs(p-s.start-s.period/2) <= s.period*0.08;

// The sealed parcel sprouts a bonnet and wheels. A second leap gives
// the little van two puffs of exhaust. The paw stamp stays on its door.
function parcelVan(c,s,end) {
  const u=clamp((end-.62)/.33), nose=213+48*u;
  const ink='#080808';
  if(!u) return;
  rect(c,53,75,269,5,ink);
  rect(c,55,76+11*u,265,2,quiet);
  path(c,bright,3,[213,44,213+23*u,44,nose-8*u,56,nose,57,nose,73,213,73]);
  if(u>.45) {
    path(c,bright,2,[220,48,220,55,nose-13*u,55]);
    rect(c,nose-6,60,5,4);
    path(c,middle,2,[nose+5,59,nose+14,56]);
  }
  for(const x of [121,213+23*u]) {
    const y=74, r=11*u, a=6*u;
    rect(c,x-r,y-r,2*r,2*r,ink);
    circle(c,x,y,r,bright,3);
    path(c,bright,3,[x-a*Math.cos(a),y-a*Math.sin(a),x+a*Math.cos(a),y+a*Math.sin(a)]);
  }
  for(let i=0;i<(s.closed>=rebound(s)?2:1);i++) {
    circle(c,96-(14+21*i)*u,69-i*7,(5+3*i)*u,middle,2);
  }
  for(let i=0;i<3;i++) {
    const x=92-(i%2)*12*u, y=48-i*8;
    rect(c,x-(22+12*i)*u,y,(22+12*i)*u,2,i===1?bright:middle);
  }
}

// The mouse rolls behind the label while the paws are on the rim.
// A successful close gives it a lift on the parcel, or its own cab.
function toyMouse(c,s,p,t,color) {
  const run=clamp(((s.closed??p)-s.peek-.055)/.21);
  const x=blend(blend(290,17,run),catCarton.precise(s)?224:201,t);
  // Roll under the returning cat before hopping onto the roof.
  const leap=clamp((t-.73)/.27);
  const y=blend(71,34,leap)-15*hop(leap,0,1);
  const d=t>0?1:-1;
  if(run>0 && run<1 && !t) {
    rect(c,x+17,y,15,2,middle);
    rect(c,x+19,y+5,8,2,middle);
  }
  const ink='#080808';
  rect(c,x-12,y-10,24,19,ink);
  path(c,color,2,[x-9*d,y,x-16*d,y-3,x-13*d,y-7]);
  path(c,color,2,[x-9*d,y+4,x-9*d,y-3,x-4*d,y-6,x+3*d,y-6,x+12*d,y+4,x-9*d,y+4]);
  rect(c,x-7,y-2,13,6,color);
  circle(c,x-4*d,y-8,4,color,2);
  rect(c,x+3*d-1,y-1,3,3,ink);
  for(const a of [-5,5]) circle(c,x+a,y+7,2,color,2);
}
function catPrize(c,s,p,end) {
  const color=end==null?quiet:bright;
  const t=end==null?0:clamp(end/.83);
  const x=blend(315,182,t), y=65-34*t-10*hop(t,0,1);
  if(s.mouse) toyMouse(c,s,p,t,color);
  else if(s.peek!=null) {
    path(c,color,2,[x-12,y,x-4,y-6,x+4,y-4,x+10,y-8,x+10,y+8,x+4,y+4,x-4,y+6,x-12,y]);
    rect(c,x-6,y-2,2,2,color);
  } else {
    circle(c,x,y,9,color,2);
    path(c,color,2,[x-8,y,x+4,y-7,x-6,y+5,x+8,y,x,y+9,x+14,y+10]);
  }
  if(t>.88) {
    // The cat ships its paw print instead.
    circle(c,174,65,4,bright,4);
    for(const d of [-1,1]) {
      circle(c,174+d*4,56,1,bright,2);
      circle(c,174+d*9,60,1,bright,2);
    }
    if(catCarton.precise(s)) glint(c,157,8,5);
  }
}

// The parcel label stays in one place through the feint and both jumps.
function parcelSignal(c,p,s,cat,still) {
  if(s.closed!=null || s.verdict) return;
  const ink='#080808';
  if(!outside(cat)) {
    // Only a real departure wakes the label. A peek never invites a tap.
    const soon=p+320/s.duration;
    const wake=!still && !peeking(p,s) && soon<1 && outside(catAt(soon,s));
    const h=wake?15:9;
    for(const x of [150,160]) rect(c,x,61-h/2,4,h,wake?middle:quiet);
    return;
  }
  rect(c,139,51,36,21,bright);
  if(s.blockedAt==null && atFarthest(p,s)) stallSpark(c,157,61);
  else path(c,ink,4,[157,54,157,68,149,60,157,68,165,60]);
}
function cartonLids(ctx,shut,color=bright) {
  const a=(1-shut)*0.59;
  path(ctx,color,5,[101,46,101+56*Math.cos(a),46-56*Math.sin(a)]);
  path(ctx,color,5,[213,46,213-56*Math.cos(a),46-56*Math.sin(a)]);
}
const catCarton = {
  review: s => s.closed<s.start+s.period/2 ? '再晚一点盖箱' : '再早一点盖箱',
  precise: s => s.blockedAt==null && atFarthest(s.closed,s),
  retry: s => s.closed !== null && s.closed < s.start+s.period/2 ? '盖早了，等整条尾巴出箱' : '猫会跳回来，冲到最远就盖',
  create(random,params) { return {start:0.06+random()*0.31,period:params.period??0.61,closed:null}; },
  demo:s=>[s.start+s.period/2],
  hint(p,s) { return s.closed!==null?'盖上了':outside(catAt(p,s))?'现在盖箱！':'等猫跳出去'; },
  tap(p,s) { if(s.closed===null) s.closed=p; },
  advance(p,s) {
    if(s.closed!==null && p>=s.closed+0.07) s.verdict=outside(catAt(s.closed,s))?'win':'lose';
  },
  timeout:s=>s.verdict==='win',
  miss(ctx,t,s) {
    // Scratches appear on the box when the cat is still inside. Show a
    // paw print at the far end of the jump, never a second live cat.
    if(s.closed!==null && !outside(catAt(s.closed,s))) {
      for(let i=0;i<3;i++) {
        const k=clamp((t-i*0.09)/0.38), x=121+7*i;
        path(ctx,bright,2,[x,53,x-5*k,53+15*k]);
      }
    }
    const x=s.mouse?28:288, y=40+11*t-13*hop(t,0,0.8);
    circle(ctx,x,y,4,bright,6);
    for(const d of [-1,1]) {
      circle(ctx,x+d*5,y-12,2,bright,3);
      circle(ctx,x+d*12,y-6,2,bright,3);
    }
    path(ctx,bright,2,[x-18,63,x-18,67,x+18,67,x+18,63]);
  },
  draw(ctx,p,s,_params,end,view) {
    const at=s.closed??p, campaign=s.peek!==undefined;
    const pose=catAt(at,s);
    // Once the lid is safely closed the cat immediately sits on the parcel.
    const t=end==null?0:clamp(end/0.83);
    const shut=s.closed===null?0:clamp((p-s.closed)/(campaign?clamp(1-s.closed,.00001,.07):.07));
    // On an early close the cat ducks under the lid. The replay still has
    // the exact tap pose, while the verdict clearly shows a cat inside.
    const duck=campaign && !outside(pose) ? shut : 0;
    const cat={x:blend(pose.x,157,t+duck),y:blend(blend(pose.y,29,t)-10*hop(t,0,1),62,duck)};
    path(ctx,quiet,2,[55,77,320,77]);
    // Keep the ears and face readable in front of the raised flaps. A
    // closing lid comes forward again after contact.
    if(campaign && !shut) {
      // Paws knock the flaps back without moving the jump or its guide.
      const blocked=s.blockedAt!=null && s.closed===null && p>=s.blockedAt &&
        p<s.blockedAt+.08 && !outside(pose);
      const lift=blocked && !view?.reducedMotion ? hop((p-s.blockedAt)/.08,0,1) : 0;
      cartonLids(ctx,-.4*lift,middle);
    }
    if(duck<1) {
      const d=s.mouse && at>=s.start ? 1 : -1;
      path(ctx,middle,3,[cat.x+12*d,cat.y+10,cat.x+21*d,cat.y+7,cat.x+22*d,cat.y-2]);
      drawProp(ctx,'cat',cat.x,cat.y,36,!campaign || end!=null);
    }
    if(!campaign && s.closed===null && !pose.peek && p<s.start && s.start-p<0.09) {
      for(const d of [-1,1]) path(ctx,bright,2,[155+d*15,29,155+d*21,21]);
    }
    if(!campaign && end==null && cat.x>279) {
      for(const d of [-1,1]) path(ctx,bright,2,[cat.x+d*17,26,cat.x+d*22,20]);
    }
    rect(ctx,101,48,112,27,'#080808');
    box(ctx,101,48,112,27,middle,3);
    if(!campaign || s.closed!=null) rect(ctx,145,49,21,24,quiet);
    if(!campaign || shut) cartonLids(ctx,shut);
    if(pose.peek && !shut) {
      for(const d of [-1,1]) {
        const x=cat.x+d*10;
        path(ctx,middle,3,[x,cat.y+10,x,47]);
        rect(ctx,x-5,44,10,7,middle);
        rect(ctx,x-1,47,2,4,'#080808');
      }
    }
    if(campaign && s.closed==null && s.blockedAt>s.start && p>=s.blockedAt &&
       p<secondPeak(s) && !outside(pose)) {
      // On the way back the nearest paw braces the flap until the box
      // lights again. Keep the central wait bars readable in still mode.
      const x=s.mouse?109:205;
      rect(ctx,x-6,43,12,9,middle);
      for(const d of [-1,1]) rect(ctx,x+2*d-1,48,2,4,'#080808');
    }
    if(s.closed===null){
      if(campaign) parcelSignal(ctx,p,s,cat,view?.reducedMotion);
      else if(outside(cat)) path(ctx,bright,3,[157,6,157,33,149,25,157,33,165,25]);
      else arrow(ctx,251,32);
    } else if(s.verdict==='lose') cross(ctx,157,33);
    else if(end!=null) {
      if(t===1) {
        if(!campaign) note(ctx,190,25);
        glint(ctx,128,24,4);
      }
    } else if(s.verdict==='win') check(ctx,157,29);
  },
};

// Campaign adds a second jump if the lid is still open.
// The ranked factory below never creates a peek or consumes another draw.
export function campaignCarton(spec) {
  const game=defineMarketGame({
    ...spec,
    winProgress:s=>Math.min(1,s.closed+.07),
    prompt:'箱身亮就盖',
    // Keep the random anticipation but spend less time on a completely
    // still cat. Both the feint and the full chase play at normal speed.
    // An early close must also keep its original lid animation.
    restWindow(s,duration,elapsed) {
      const end=(s.peek??s.start)*duration;
      if(elapsed>=end || s.closed!=null) return null;
      return [0,end,Math.min(2.6,end/(300+.22*end))];
    },
    handsOff:(_p,s)=>s.closed!=null,
    readyCue:(p,s)=>!s.verdict && s.closed===null && outside(catAt(p,s)),
    tip:'箱身亮就盖，有星更准。被猫顶开或错过第一跳，还能等它再亮。',
    replayVariant:s=>s.mouse?2:Number(s.peek!=null),
    lessonSteps:s=>[(s.mouse?'小鼠往左逃。':s.peek!=null?'猫探头时先等。':'错过还能等第二跳。')+'只看箱身，亮白就盖，黑星最准。'],
    retryCue(p,s) {
      if(s.closed!==null) return null;
      if(outside(catAt(p,s))) return;
      if(p<secondPeak(s)) return {at:secondPeak(s),text:'等第二跳，箱身亮了再盖'};
      return null;
    },
    precisionTip:'箱身亮星时盖',
    guide:{ ...spec.guide, goal:'看箱身。双竖线先等，变白就盖。',
      wait:'探头时箱子没亮，先等',
      steps:['猫已整个跳出箱口。箱身变白，点一下盖箱。'] },
  }, {
    ...catCarton,
    draw(c,p,s,params,end,view) {
      c.save();
      c.translate(15,0);
      // The mouse passes behind the parcel so it cannot cover the cue.
      if(end==null && !s.verdict) catPrize(c,s,p,end);
      catCarton.draw(c,p,s,params,end,view);
      if(end!=null) {
        catPrize(c,s,p,end);
        if(catCarton.precise(s)) parcelVan(c,s,end);
      }
      c.restore();
    },
    tap(p,s) {
      if(s.closed!==null) return false;
      // The same one paw save also covers the trailing edge of jump
      // one. Once the cat springs off the rim the second leap is live.
      const returning=p>s.start+s.period/2 && p<rebound(s) && !outside(catAt(p,s));
      if(s.blockedAt==null && (peeking(p,s) || returning)) {
        s.blockedAt=p;
        return false;
      }
      s.closed=p;
    },
    advance(p,s) {
      // A late but legal close still wins. Compress the lid's travel
      // rather than rejecting a tap made while the arrow was visible.
      if(s.closed!==null && p>=Math.min(1,s.closed+.07))
        s.verdict=outside(catAt(s.closed,s))?'win':'lose';
    },
    review:s=>s.blockedAt!=null?(s.blockedAt<s.start?'探头时别盖，等猫跳远再点':'猫顶开了，下次亮星只盖一次'):
      s.closed<(s.closed>=rebound(s)?secondPeak(s):s.start+s.period/2)
      ? '再晚一点盖箱，等箱身亮星' : '再早一点盖箱，趁箱身还有星',
    create(random,params) {
      const s=catCarton.create(random,params);
      const lure=random();
      if(lure<0.6 || spec.campaignTier) {
        s.peek=0.035+random()*0.07;
        s.start=s.peek+peekLength+0.055+random()*0.05;
        if(spec.marketMouse ?? (lure>=.15 && lure<.37)) {
          s.mouse=true;
          s.peek+=.055;
          // Delay the chase while the toy crosses. The quicker leap
          // leaves enough room to catch either jump precisely.
          s.start=.375+s.peek/2;
          s.period=.55;
        }
      } else {
        s.peek=null;
        s.start=0.09+random()*0.15;
      }
      return s;
    },
    hint(p,s) {
      if(s.closed!==null) return '盖上了';
      if(s.blockedAt!=null && p<s.start) return '顶开了，等箱亮';
      if(peeking(p,s)) return '只是探头，等';
      if(outside(catAt(p,s))) return s.blockedAt==null && atFarthest(p,s) ? '亮星，盖箱！' : '亮了，盖箱！';
      if(p>secondPeak(s)) return '猫跳回来了';
      if(s.blockedAt>s.start) return '顶开了，等再亮';
      return p>s.start+s.period/2 ? '等第二跳' : '等箱身亮';
    },
    retry(s) {
      if(s.closed===null) return s.blockedAt>s.start?'顶开后，等箱身再亮就盖':'漏了两跳，箱身像这样亮就盖';
      if(peeking(s.closed,s)) return '只是探头，等箱身亮再盖';
      if(s.closed>s.start+s.period/2 && s.closed<secondPeak(s)) return '两跳之间先等，箱身再亮才盖';
      return s.closed<s.start+s.period/2 ? '盖早了，等箱身亮' : '盖晚了，趁箱身亮就盖';
    },
  });
  // Show the actual mistake, then replay the opening of the relevant
  // jump. Hold an ordinary arrow so precision never looks compulsory.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(lesson?.source!==s) {
      const first=s.closed!=null && s.closed<s.start+s.period/2;
      let lo=first?s.start:rebound(s), hi=first?s.start+s.period/2:secondPeak(s);
      for(let i=0;i<14;i++) {
        const mid=(lo+hi)/2;
        if(outside(catAt(mid,s))) hi=mid;
        else lo=mid;
      }
      lesson={source:s,open:hi,pose:{...s,closed:null,verdict:null}};
    }
    const u=view.reducedMotion?1:clamp((t-.32)/.42);
    const at=!view.reducedMotion && t<.32 ? (s.closed??1) :
      lesson.open-(1-u)*320/s.duration;
    game.draw(c,at,lesson.pose,view);
    if(!view.resultMarked) cross(c,11,10);
  }};
}

const fanDirection=(p,s)=>Math.sin(TAU*p/s.period+s.phase);
function sleepingCandle(ctx,x,age,resting) {
  // Closed eyes stay behind after the puff drifts away. The last candle
  // finishes its puff under the moon on the result clock.
  // Save the bright sleeping face for the celebration. During the next
  // swing the fan should outshine the candle that no longer needs a tap.
  const face=resting?quiet:bright;
  for(const d of [-1,1]) {
    const eye=x+d*5;
    path(ctx,face,2,[eye-3,54,eye,56,eye+3,54]);
  }
  circle(ctx,x,64,2,resting?quiet:middle,2);
  const t=clamp(age);
  if(t<1) {
    const y=33-21*t, dx=4*Math.sin(t*TAU);
    path(ctx,middle,2,[x,y+4,x+dx-4,y,x+dx+3,y-5,x+dx,y-9]);
  }
  if(t>.4) {
    const y=23-6*clamp((t-.4)/.6);
    path(ctx,face,2,[x-15,y,x-7,y,x-15,y+8,x-7,y+8]);
  }
}

const gustEnd=gust=>gust.at+(gust.span??.1);
const fanCandles = {
  review: s => s.taps>2 ? '试试每边只扇一次' : '等双箭头再扇',
  precise: s => s.taps === 2 && s.weakest >= 0.85,
  retry: s => s.lit[0] !== s.lit[1] ? '只剩一根，朝还亮的那边扇' : '扇到最左和最右各点一次',
  create(random,params) { return {period:params.period??0.62,phase:random()*TAU,lit:[true,true],weakest:1,gust:null}; },
  demo(s) {
    // Aim at the centre of the strong gust, not the first qualifying frame.
    const half=s.period/2;
    let first=s.period*(0.25-s.phase/TAU);
    while(first<0.09) first+=half;
    return [first,first+half];
  },
  hint(p,s) {
    if(s.gust) return '风吹过去了';
    const d=fanDirection(p,s);
    if(Math.abs(d)<0.55 || !s.lit[d>0?1:0]) return '对准火苗再点';
    return d>0?'点一下吹右边':'点一下吹左边';
  },
  tap(p,s) { if(s.gust) return false; s.gust={at:p,d:fanDirection(p,s)}; },
  advance(p,s) {
    if(s.gust && p>=gustEnd(s.gust)) {
      const d=s.gust.d;
      s.weakest=Math.min(s.weakest,Math.abs(d));
      const i=d>0?1:0;
      if(Math.abs(d)>=0.55 && s.lit[i]) {
        s.lit[i]=false;
        if(s.snuffedAt) s.snuffedAt[i]=gustEnd(s.gust);
      }
      s.gust=null;
      if(!s.lit.some(Boolean)) s.verdict='win';
    }
  },
  timeout:s=>!s.lit.some(Boolean),
  miss(ctx,t,s) {
    // Only the surviving candles grin. Point outwards along the bottom,
    // away from the real fan and its frozen direction indicator.
    s.lit.forEach((lit,i)=>{
      if(!lit || (s.missedSide!=null && s.missedSide!==i)) return;
      const x=i?285:59, d=i?1:-1;
      for(const side of [-1,1]) rect(ctx,x+side*4-1,49,3,3);
      const grin=65+4*hop(t,i*0.15,0.75);
      path(ctx,bright,2,[x-6,61,x-3,grin,x+3,grin,x+6,61]);
      const tip=x-d*(29+48*(1-t));
      arrow(ctx,tip,68,d);
      arrow(ctx,tip-d*17,68,d,middle);
    });
  },
  draw(ctx,p,s,_params,end,view) {
    const d=s.gust?.d??fanDirection(p,s), side=d>0?1:-1;
    for(let i=0;i<2;i++) {
      const x=i?285:59;
      const resting=s.snuffedAt && end==null && !s.lit[i];
      const tone=resting?quiet:s.snuffedAt && end==null ? middle : bright;
      box(ctx,x-12,44,24,31,tone,3);
      path(ctx,resting?quiet:middle,2,[x,44,x,37]);
      if(!s.snuffedAt || s.lit[i]) path(ctx,quiet,2,[x-10,55,x-3,59,x+4,54,x+10,58]);
      if(s.lit[i]) {
        // While playing, only the arriving breeze moves a flame. Keep
        // the candle lit until the same physical landing used by scoring.
        const bend=s.gust && side===(i?1:-1) ? clamp(((p-s.gust.at)/.1-.58)/.42)*d*8 : 0;
        const flicker=s.snuffedAt ? (view?.reducedMotion?0:bend) : 3*Math.sin(61*p+i);
        path(ctx,tone,3,[x,37,x-9,31,x-8,23,x-3,24,x+flicker,7,x+9,25,x+7,34,x,37]);
        rect(ctx,x-2,26,4,8,tone);
      } else {
        if(s.snuffedAt) {
          const last=end!=null && s.snuffedAt[i]>s.snuffedAt[1-i];
          sleepingCandle(ctx,x,view?.reducedMotion ? 1 : last ? end/.75 : (p-s.snuffedAt[i])/.075,resting);
        } else path(ctx,quiet,2,[x,35,x-5,28,x+3,20,x,14]);
        if(!s.snuffedAt) check(ctx,x+20,23);
      }
    }
    if(end!=null) {
      if(s.snuffedAt && fanCandles.precise(s)) return;
      drawProp(ctx,'moon',172,blend(66,26,clamp(end*1.65)),40);
      for(const side of [-1,1]) {
        glint(ctx,172+side*43,24,3+6*hop(end,0.22));
        glint(ctx,172+side*65,54,2+4*hop(end,0.12));
      }
      path(ctx,middle,3,[121,73,145,59,166,68,191,55,220,73]);
      return;
    }
    // Ranked play keeps its pivoting fan and separate direction arrows.
    if(s.snuffedAt) return;
    const a=d*1.18;
    const pt=(angle,r)=>[172+Math.sin(angle)*r,59-Math.cos(angle)*r];
    path(ctx,bright,5,[...pt(a,-17),172,59]);
    const rim=[];
    for(let i=-3;i<=3;i++){
      const tip=pt(a+i*0.19,40);
      path(ctx,middle,2,[172,59,...tip]);
      rim.push(...tip);
    }
    path(ctx,bright,3,rim);
    if(Math.abs(d)>=0.55 && s.lit[d>0?1:0]) {
      arrow(ctx,172+side*69,29,side);
      if(Math.abs(d)>=0.85) arrow(ctx,172+side*87,29,side);
    }
    if(s.gust) {
      const t=clamp((p-s.gust.at)/0.10);
      const x=172+side*(42+t*66), y=Math.max(4,32-(1-Math.abs(d))*38);
      for(const offset of [-6,0,6]) path(ctx,bright,2,[x-17*side,Math.max(2,y+offset),x,Math.max(2,y+offset)]);
    }
  },
};

// Predict the side actually extinguished by a gust already in flight.
// A free fan can turn either way. Search both orders, preferring two
// strong gusts while there is time, then a safe single-arrow finish.
function fanPlan(p,s) {
  const lit=s.lit.slice();
  if(s.gust && Math.abs(s.gust.d)>=.55) lit[s.gust.d>0?1:0]=false;
  const now=fanDirection(p,s);
  if(!s.gust && Math.abs(now)>=.55 && lit[now>0?1:0]) return;
  const margin=65/s.duration;
  const start=Math.max(p+245/s.duration,s.gust?gustEnd(s.gust)+margin:0);
  const peak=(.25-s.phase/TAU)*s.period;
  for(const floor of [.85,.55]) {
    const radius=Math.acos(floor)*s.period/TAU-margin;
    const slots=[];
    for(let i=Math.floor(-2*peak/s.period);peak+i*s.period/2<1+s.period/4;i++) {
      const centre=peak+i*s.period/2, side=i%2===0?1:0;
      if(!lit[side]) continue;
      const lo=Math.max(start,centre-radius), hi=Math.min(.9-margin,centre+radius);
      if(lo<=hi) slots.push({side,at:(lo+hi)/2});
    }
    for(const a of slots) {
      const b=slots.find(v=>v.side!==a.side && v.at>a.at+.1+2*margin);
      if(!lit[1-a.side] || b) return {at:a.at,remaining:b?[b.at]:[],
        text:'跟菱形吹'+(a.side?'右':'左')+'边，等风过去'};
    }
  }
  return null;
}

// The last gust swings a crescent cradle towards the sleeper. The
// pointed ears or long ears still identify which candle went out last.
function moonCradle(c,t,side) {
  const u=clamp(t/.66), x=172+side*(21*hop(t,.18,.52)-10*hop(t,.7,.3));
  const y=80-24*u, w=12+31*u;
  for(const d of [-1,1]) {
    const tip=x+d*w;
    path(c,middle,2,[172+d*43,3,tip,y-25]);
    glint(c,tip,y-25,5);
    glint(c,172+d*71,36+d*12,4+4*hop(t,.26,.68));
  }
  // Two shallow arcs make the silhouette legible even at 344 pixels.
  const rim=[];
  for(let i=-12;i<=12;i++) {
    const a=i/12;
    rim.push(x+w*a,y-25+43*Math.sqrt(1-a*a));
  }
  for(let i=11;i>=-12;i--) {
    const a=i/12;
    rim.push(x+w*a,y-25+22*(1-a*a));
  }
  path(c,bright,2,rim);
  c.fillStyle=bright;
  c.fill();
  if(t<.22) return;
  const v=y-15-10*hop(t,.22,.49);
  circle(c,x,v,12,bright,2);
  for(const d of [-1,1]) {
    const h=side<0?18:26;
    path(c,bright,2,[x+d*3,v-11,x+d*7,v-h,x+d*10,v-h+(side<0?7:0),x+d*10,v-7]);
    path(c,bright,2,[x+d*5-3,v,x+d*5,v+2,x+d*5+3,v]);
    rect(c,x+d*8-1,v+5,3,2,middle);
  }
  if(t>.58) path(c,bright,2,[x+17,v-16,x+26,v-16,x+17,v-7,x+26,v-7]);
}

// Keep feedback on the folded fan for the full flight. The candle
// itself still goes out only on arrival. A recovered run can earn a check.
function foldedWind(s) {
  const {d,at}=s.gust;
  if(at>.9) return 'late';
  if(Math.abs(d)<.55) return 'weak';
  const side=d>0?1:0;
  if(!s.lit[side]) return 'asleep';
  return Math.abs(d)>=.85 && s.weakest>=.85 && s.taps===(s.lit[1-side]?1:2) ? 'star' : 'hit';
}

function fanReadout(c,p,s,end,view) {
  if(end!=null) {
    // The last candle chooses who curls up under the moon.
    const side=s.snuffedAt[0]>s.snuffedAt[1]?-1:1;
    if(fanCandles.precise(s)) return moonCradle(c,end,side);
    const t=clamp((end-.25)/.55);
    if(t) {
      const x=172+side*28,y=47-6*hop(t,0,1);
      circle(c,x,y,9,bright,2);
      for(const d of [-1,1]) path(c,bright,2,[x+3*d-2,y,x+3*d,y+1,x+3*d+2,y]);
      const u=x+(side<0?-23:15);
      if(side<0) {
        for(const d of [-1,1]) path(c,bright,2,[x+3*d,y-8,x+6*d,y-14,x+8*d,y-5]);
      } else {
        for(const d of [-1,1]) path(c,bright,2,[x+2*d,y-8,x+3*d,y-19,x+6*d,y-19,x+6*d,y-7]);
      }
      if(t>.6) path(c,bright,2,[u,35,u+8,35,u,43,u+8,43]);
    }
    return;
  }
  // Keep the signal centred as the fan leans. The dark ribs turn into
  // one or two cut-out arrows. A folded fan never calls for a second tap.
  const d=s.gust?.d??fanDirection(p,s), dir=d>0?1:-1;
  const power=view?.cue==null ? fanSignal(p,s) : 0, ink='#080808';
  // Keep the face and its feedback in the same spot. A sleepy fan
  // unfolds just before a playable swing, never towards an unlit wick.
  const soon=Math.min(.9,p+320/s.duration);
  const waking=view?.cue==null && !power && !s.gust && p<soon && fanSignal(soon,s);
  const open=waking ? clamp(1-Math.abs(.55-Math.abs(d))*s.period*s.duration/(320*TAU)) : 0;
  const w=s.gust?23:power?43:view?.reducedMotion?33:29+14*open;
  const rim=[172,63,172-w,23,172-w*.48,13,172,10,
    172+w*.48,13,172+w,23,172,63];
  path(c,power?bright:middle,2,rim);
  c.fillStyle=power?bright:ink;
  c.fill();
  path(c,middle,4,[172,61,172-(view?.reducedMotion?0:d*7),76]);
  if(power) {
    for(const a of power===2?[-6,6]:[0]) {
      const x=172+a;
      path(c,ink,4,[x-4*dir,23,x+4*dir,31,x-4*dir,39]);
    }
  } else if(!s.gust) {
    const h=view?.reducedMotion?3:2+Math.round(6*open);
    for(const side of [-1,1]) {
      path(c,quiet,2,[172,59,172+side*w*.55,38]);
      rect(c,172+side*7-2,28-h/2,4,h,middle);
    }
    if(s.shiftedFan && Math.abs(d)<.4 && !view?.reducedMotion)
      path(c,quiet,3,[164,32,172,28,180,32,172,36,164,32]);
    else path(c,middle,2,[168,35,172,37,176,35]);
  } else {
    const wind=foldedWind(s),cx=172;
    if(wind==='star') stallSpark(c,cx,30,bright);
    else if(wind==='hit') check(c,cx,30,bright);
    else cross(c,cx,30);
    const u=clamp((p-s.gust.at)/(s.gust.span??.1)), weak=wind==='weak';
    if(view?.reducedMotion) return;
    const x=172+dir*(30+(weak?18:44)*u),y=36-(1-Math.abs(d))*20;
    const length=weak?12*(1-u):15;
    for(const dy of [-6,0,6]) {
      const tip=x-(dy?length*.4:0)*dir;
      path(c,middle,2,[x-length*dir,y+dy,tip,y+dy]);
    }
  }
}

function fanSignal(p,s) {
  if(s.gust || s.verdict || p>.9) return 0;
  // Don't flash the tail of a swing already receding when play begins.
  // Both sides still get a full sweep. Immediate presses keep their physics.
  const start=s.phase%Math.PI;
  if(start>=Math.PI/2 && start+TAU*p/s.period<Math.PI) return 0;
  const d=fanDirection(p,s);
  if(Math.abs(d)<.55 || !s.lit[d>0?1:0]) return 0;
  return Math.abs(d)>=.85?2:1;
}

// Work back from the last legal launch to the end of each side's
// ordinary wind window. A weak but sufficient single arrow still counts.
function lastPeak(s,side) {
  const peak=(side ? .25 : .75)-s.phase/TAU;
  const half=Math.acos(.55)/TAU;
  const cycle=Math.floor(.9/s.period-peak+half+1e-12);
  return peak+cycle;
}

function lastWind(s,side) {
  return Math.min(.9,(lastPeak(s,side)+Math.acos(.55)/TAU)*s.period);
}

const lastSweep=(p,s)=>lastWind(s,fanDirection(p,s)>0?1:0)-p<s.period/2;

// Find the ordinary leading edge of the missed side's final swing.
// A single arrow is sufficient. Keep the other candle asleep if earned.
function fanLesson(s) {
  const left=s.lit[0]?lastWind(s,0):Infinity;
  const right=s.lit[1]?lastWind(s,1):Infinity;
  const side=left<right?0:1;
  const pose={...s,verdict:null,gust:null,missedWind:null,missedSide:null,
    snuffedAt:s.lit.map(lit=>lit?null:-1)};
  const at=Math.min(.9,(lastPeak(s,side)-Math.acos(.64)/TAU)*s.period);
  return {source:s,pose,at};
}

export function campaignCandles(spec) {
  const game=defineMarketGame({
    ...spec,
    objectLed(p,s) {
      if(s.gust) {
        const wind=foldedWind(s);
        return wind==='star' || wind==='hit';
      }
      return p<=.9 && (!fanSignal(p,s) || !lastSweep(p,s));
    },
    openingLit:s=>fanSignal(0,s)>0,
    guideReady:(p,s)=>fanSignal(p,s)>0,
    handsOff:(_p,s)=>!!s.gust && s.lit[0]!==s.lit[1] && ['star','hit'].includes(foldedWind(s)),
    prompt:'扇面亮就点，吹灭两边',
    precisionTip:'两次都等扇面双箭头',
    guide:{...spec.guide,goal:'扇面亮就点，一边扇一次',wait:'等扇面亮',steps:['扇面亮就点','收扇时等，再亮再点']},
    readyCue:(p,s)=>fanSignal(p,s)===2,
    completedSteps:s=>Number(!s.lit[0])+Number(!s.lit[1]),
    replanOnTap:true,retryPlan:fanPlan,
    replayVariant:s=>Math.sign(fanDirection(fanCandles.demo(s)[0],s)),
    tip:'扇面亮白就扇，收扇时等。勾和星都能吹灭。两次双箭头能连星，最后一趟单箭头也能过。',
    lessonSteps:s=>{
      const right=fanDirection(fanCandles.demo(s)[0],s)>0;
      return ['扇面亮了，双箭头指向'+(right?'右':'左')+'边，点一下。',
        '风到以后，等双箭头指向'+(right?'左':'右')+'边再点。'];
    },
  },{
    ...fanCandles,
    demo(s) {
      const taps=fanCandles.demo(s);
      if(spec.campaignTier!==2) return taps;
      const a=taps[0], probe={...s,lit:[...s.lit],snuffedAt:[...s.snuffedAt]};
      game.tap(a,probe);
      game.step(a+.10,probe);
      const phase=(probe.lit[1] ? .25 : .75)-probe.phase/TAU;
      let at=phase*probe.period;
      while(at<a+.10) at+=probe.period;
      return [a,Math.min(at,.9)];
    },
    tap(p,s) {
      if(fanCandles.tap(p,s)===false) return false;
      const d=s.gust.d;
      if(spec.campaignTier && (Math.abs(d)<.55 || !s.lit[d>0?1:0])) {
        if(s.emptyPuff || (spec.campaignTier===2 && s.lit[0]!==s.lit[1])) {
          s.tangledFan=true;
          return 'lose';
        }
        s.emptyPuff=true;
      }
      // If an empty puff would cover the last playable swing, fold
      // it early. A real gust always keeps the full flight to its wick.
      if(s.lit[0]===s.lit[1]) return;
      const side=s.lit[1]?1:0;
      if(Math.abs(d)>=.55 && (d>0?1:0)===side) return;
      // Leave about a third of a second to tap again when possible,
      // with at least 208 ms for the cross to register on the fan.
      const span=lastWind(s,side)-p-.052;
      if(span<.1) s.gust.span=Math.max(.032,span);
    },
    advance(p,s) {
      if(s.verdict) return;
      const landing=s.gust ? gustEnd(s.gust) : 0;
      fanCandles.advance(p,s);
      if(spec.campaignTier===2 && !s.shiftedFan && landing && !s.gust && s.lit[0]!==s.lit[1]) {
        // Shift only the remaining swing, anchoring the current angle at
        // the landing tick so the fan never jumps when a frame skips it.
        const angle=TAU*landing/s.period+s.phase;
        s.period*=s.lit[1]?.82:.91;
        s.phase=((angle-TAU*landing/s.period)%TAU+TAU)%TAU;
        s.shiftedFan=true;
      }
      // A puff launched exactly at .9 still reaches its candle in time.
      // Resolve a miss only when there is no outstanding puff to watch.
      if(s.verdict || s.gust) return;
      const left=s.lit[0]?lastWind(s,0):Infinity;
      const right=s.lit[1]?lastWind(s,1):Infinity;
      const last=Math.min(left,right);
      if(p>last+1e-12) {
        s.missedSide=left<right?0:1;
        s.missedWind=Math.max(last,landing);
        s.verdict='lose';
      }
    },
    retry:s=>s.tangledFan?'扇空两次，等扇面亮再点':
      s.missedWind!=null?'错过'+(s.missedSide?'右':'左')+'边最后一阵风，单箭头也能吹灭':fanCandles.retry(s),
    hint(p,s) {
      if(s.gust) {
        switch(foldedWind(s)) {
          case 'weak': return '风太弱，等扇亮';
          case 'asleep': return '这边已灭，等扇亮';
          case 'late': return '风来不及了';
          case 'star': return s.taps===1?'强风，等再亮':'两次强风，停手';
          default: return s.lit[0] && s.lit[1]?'够了，等再亮':'够了，停手';
        }
      }
      if(s.missedWind!=null || p>.9) return '风来不及了';
      const power=fanSignal(p,s);
      if(!power) return '等扇面亮';
      const last=lastSweep(p,s);
      return last?'最后一趟，扇！':power===2?'双箭头，扇！':'亮了，能扇';
    },
    draw(c,p,s,params,end,view) {
      p=s.missedWind??p;
      if(end==null) {
        c.save();
        c.translate(172,54);
        c.scale(.69,.69);
        c.translate(-172,-54);
      }
      fanCandles.draw(c,p,s,params,end,view);
      if(end==null) c.restore();
      fanReadout(c,p,s,end,view);
    },
    create(random,params) {
      return {...fanCandles.create(random,params),snuffedAt:[null,null]};
    },
  });
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(t<.3 && !view.reducedMotion) game.draw(c,p,s,view);
    else {
      if(lesson?.source!==s) lesson=fanLesson(s);
      const {at,pose}=lesson;
      const start=Math.max(0,at-430/s.duration);
      game.draw(c,view.reducedMotion?at:blend(start,at,(t-.3)/.42),pose,view);
    }
    if(!view.resultMarked) cross(c,11,10);
  }};
}

function mosquitoAt(progress, state) {
  return { x: 178 + state.amplitude * Math.sin(progress * state.frequency + state.phase),
    y: 43 + 10 * Math.sin(progress * 9 + state.phase * 0.7) };
}

const delayedSwat = {
  review: s => s.swattedAt.x<s.targetX ? '落点偏左，瞄亮点' : '落点偏右，瞄亮点',
  precise: s => Math.abs(s.swattedAt.x-s.targetX)<=9,
  retry: s => s.swattedAt ? '拍偏了，盯空心圆进框再拍' : '留出落拍时间，空心圆进框就点',
  demo(s) {
    let best=Infinity, at=0;
    for(let i=120;i<=960;i++) {
      const d=Math.abs(mosquitoAt(i/1200+s.delay,s).x-s.targetX);
      if(d<best){best=d;at=i/1200;}
    }
    return [at];
  },
  hint(p,s) {
    if(s.strikeAt!==null) return '拍子落下了';
    return Math.abs(mosquitoAt(p+s.delay,s).x-s.targetX)<=s.radius ? '现在拍！' : '等小影子飞到拍下';
  },
  create(random, params) {
    const phase=random()*TAU, target=params.targetX ?? 222;
    return { phase, amplitude: params.amplitude ?? 87,
      frequency: params.frequency ?? Math.PI * 4, delay: params.delay ?? 0.115,
      targetX: random()<0.5 ? target : 356-target, radius: params.radius ?? 19, strikeAt: null,
      hit: false, swattedAt: null, landed: false };
  },
  advance(progress, state) {
    if (!state.landed && state.strikeAt !== null && progress >= state.strikeAt) {
      const target = mosquitoAt(state.strikeAt, state);
      state.swattedAt = target;
      state.hit = Math.abs(target.x - state.targetX) <= state.radius && Math.abs(target.y - 43) <= 19;
      state.landed = true;
      state.verdict = state.hit ? 'win' : 'lose';
    }
    state.tick = Math.floor(clamp(progress) * 1200 + 1e-7);
  },
  tap(progress, state) {
    if (state.strikeAt === null) state.strikeAt = progress + state.delay;
    return null;
  },
  timeout(state) { return state.hit; },
  miss(ctx,t,s,_params,p) {
    // The escapee hums above the miss. Compare the predicted landing
    // position with the paddle's width on a separate line below the scene.
    const bug=s.swattedAt??mosquitoAt(p,s);
    const landing=s.swattedAt??mosquitoAt(s.strikeAt??p+s.delay,s);
    const left=s.targetX-s.radius, right=s.targetX+s.radius;
    path(ctx,bright,2,[left,77,left,83,right,83,right,77]);
    const x=blend(landing.x,s.targetX,t);
    if(landing.x<left || landing.x>right) {
      rect(ctx,landing.x-1,76,3,8,middle);
      for(let at=Math.min(landing.x,x);at<Math.max(landing.x,x);at+=8) rect(ctx,at,78,3,1,quiet);
    }
    circle(ctx,x,77,5,bright,2);
    const songX=bug.x<s.targetX ? Math.min(bug.x-19,left-14) : Math.max(bug.x+19,right+30);
    note(ctx,songX,26-9*t);
  },
  draw(ctx, progress, state, _params, end) {
    const bug = state.landed ? state.swattedAt : mosquitoAt(progress, state);
    path(ctx, quiet, 2, [49, 73, 303, 73]);
    for(const x of [state.targetX-state.radius,state.targetX+state.radius])
      for(let y=24;y<68;y+=8) rect(ctx,x,y,2,4,middle);
    if(state.strikeAt===null) {
      for(let i=1;i<6;i++){
        const pt=mosquitoAt(progress+state.delay*i/6,state);
        rect(ctx,pt.x,pt.y,2,2,middle);
      }
      const end=mosquitoAt(progress+state.delay,state);
      const aligned=Math.abs(end.x-state.targetX)<=state.radius;
      circle(ctx,end.x,end.y,6,bright,aligned?3:2);
      if(Math.abs(end.x-state.targetX)<=9) rect(ctx,end.x-2,end.y-2,4,4,bright);
      if(aligned) rect(ctx,state.targetX-state.radius,20,state.radius*2,2,bright);
    }
    if (bug && !state.hit) {
      circle(ctx, bug.x, bug.y, 3, bright);
      path(ctx, bright, 1, [bug.x - 2, bug.y, bug.x - 9, bug.y - 6, bug.x - 12, bug.y - 1, bug.x - 5, bug.y + 3]);
      path(ctx, middle, 1, [bug.x + 2, bug.y, bug.x + 9, bug.y - 7, bug.x + 12, bug.y - 1, bug.x + 5, bug.y + 3]);
      path(ctx, middle, 1, [bug.x - 4, bug.y + 3, bug.x - 8, bug.y + 10, bug.x + 2, bug.y + 4, bug.x + 6, bug.y + 11]);
    }
    const swing = state.strikeAt === null ? 0 : clamp(1 - (state.strikeAt - progress) / state.delay);
    const y = blend(12, 44, swing);
    box(ctx, state.targetX - state.radius, y - 6, state.radius * 2, 12, state.hit ? bright : middle);
    path(ctx, middle, 3, [state.targetX + state.radius, y, state.targetX + state.radius + 25, y - 8]);
    for (let index = 1; index < 4; index++) path(ctx, quiet, 1,
      [state.targetX - state.radius + index * state.radius / 2, y - 5, state.targetX - state.radius + index * state.radius / 2, y + 5]);
    if (state.hit) check(ctx, state.targetX, 63);
    if(end!=null) {
      // One last, very small ghost rises from the swatter.
      const x=state.swattedAt?.x??state.targetX;
      const y=37-23*clamp(end*1.5);
      drawProp(ctx,'ghost',x,y,24);
      for(const d of [-1,1]) {
        const wing=y-5+4*Math.sin(end*24);
        path(ctx,middle,2,[x+d*9,y,x+d*21,wing,x+d*18,y+4,x+d*9,y]);
        glint(ctx,state.targetX+d*(state.radius+18),61,3+4*hop(end));
      }
    }
  },
};

export const closingFactories = {
  'queue-release': spec => defineMarketGame(spec, queueRelease),
  'bubble-squeegee': spec => defineMarketGame(spec, bubbleSqueegee),
  'receipt-reel': spec => defineMarketGame(spec, receiptReel),
  'plank-bridge': spec => defineMarketGame(spec, plankBridge),
  'cat-carton': spec => defineMarketGame(spec, catCarton),
  'fan-candles': spec => defineMarketGame(spec, fanCandles),
  'delayed-swat': spec => defineMarketGame(spec, delayedSwat),
};
