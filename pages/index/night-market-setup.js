import { precisionStar, hop, glint, note, advanceTicks, defineMarketGame, clamp, bright, middle, quiet, path, box, rect, circle, drawProp, arrow, check } from './night-market-common.js';

const value = (params, name, fallback) => params[name] ?? fallback;
const table = ctx => path(ctx, middle, 2, [38, 65, 309, 65, 309, 78]);

function canPush(state, params) {
  return state.velocity + value(params, 'push', 340) <= state.safeSpeed;
}

function rollingHome(state, params) {
  if (state.runout) return true;
  // Beyond the bump each tick brakes before moving. Only advise holding
  // when those remaining ticks really carry the cart across the line.
  if (state.x < (state.ramp ?? state.bump)) return false;
  const brake = value(params,'drag',500) / 1200;
  const ticks = Math.min(1200 - state.tick, Math.floor(state.velocity / brake));
  const travel = ticks * (state.velocity - brake * (ticks + 1) / 2) / 1200;
  return state.x + travel >= value(params,'finish',290);
}

function chevron(ctx, x, y, direction, color=bright) {
  for (const offset of [-6, 5]) {
    path(ctx, color, 4, [x + offset - 4 * direction, y - 8, x + offset + 4 * direction, y, x + offset - 4 * direction, y + 8]);
  }
}

// Both stalls use one place to read the next action. The bar becomes
// arrows on the exact ready tick. A pair of bars means hands off.
function stallSignal(c,x,y,wait,stop,star,early) {
  if(stop) {
    for(const d of [-1,1]) rect(c,x+d*5-2,y-8,4,16);
  } else if(wait!=null) {
    box(c,x-14,y-6,28,12,middle);
    rect(c,x-12,y-4,24*wait,8);
    if(early) {
      rect(c,x-2,y-30,4,13);
      rect(c,x-2,y-15,4,3);
    }
  } else {
    chevron(c,x,y,1);
    if(star) glint(c,x,y-21,star);
  }
}

// Replace the action symbol in place when the last move ran out of time.
function lateClock(ctx,x,y) {
  circle(ctx,x,y,10,bright,2);
  path(ctx,bright,3,[x,y-7,x,y,x+5,y+2]);
}

// Rehearse the next action at the same height and size as in play.
// A locked late start has no remaining action, so keep its clock.
function stallReview(game,repair) {
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,t,s,true,p,view);
    repair(c,view.reducedMotion?1:t,s,p,view);
  }};
}

function refill(c,x,y,t,start) {
  const wait=t<.60 ? start+(1-start)*clamp((t-.20)/.40) : null;
  stallSignal(c,x,y,wait,false,0,t<.20);
}

function rollCart(s,params,dt) {
  const slope=(s.x>s.bump-19 && s.x<s.bump ? 180 : 0)
    +(s.ramp!=null && s.x>s.ramp-19 && s.x<s.ramp ? s.rampDrag : 0);
  s.velocity=Math.max(0,s.velocity-(value(params,'drag',500)+slope)*dt);
  s.x+=s.velocity*dt;
  if (s.x>=value(params,'finish',290)) s.verdict='win';
}

// Use the very same slope and tick order as the live cart. Compute once
// per push, so the gauge and the sound agree even across the bump.
function nextPushTick(s,params) {
  const probe={...s};
  while (probe.tick<1200 && !probe.verdict && !canPush(probe,params)) {
    rollCart(probe,params,1/1200);
    probe.tick++;
  }
  return canPush(probe,params)?probe.tick:Infinity;
}

function pushOverdue(s) {
  return s.windowMs && !s.runout && s.readyTick!=null &&
    (s.tick-s.readyTick)*s.duration>1200*s.windowMs;
}

const firstCartWait=s=>!s.taps && s.firstPushTick!=null && s.tick<s.firstPushTick;

function cartStar(s,params) {
  if (s.taps!==1 || s.wobbleAt!=null || !canPush(s,params) || s.verdict || s.runout) return false;
  const velocity=s.velocity+value(params,'push',340);
  if (velocity<s.safeSpeed-45) return false;
  // A late start can leave enough momentum but too little road time.
  const probe={...s,velocity};
  cartImpulse.advance(1,probe,params);
  return probe.verdict==='win';
}

const cargoNames=['西瓜','奶茶','包子'];
function snack(c,x,y,kind,r) {
  if (kind===0) {
    circle(c,x,y,r,bright,2);
    for (const d of [-1,1]) path(c,middle,1.5,[x+d*r*.43,y-r*.8,x+d*r*.69,y,x+d*r*.43,y+r*.8]);
    path(c,bright,2,[x,y-r,x+2,y-r-3,x+5,y-r-3]);
  } else if (kind===1) {
    path(c,bright,2,[x-r,y-r*.65,x-r*.72,y+r,x+r*.72,y+r,x+r,y-r*.65,x-r,y-r*.65]);
    path(c,bright,2,[x+2,y-r*.65,x+4,y-r-3]);
    for (const d of [-1,0,1]) rect(c,x+d*r*.43-1,y+r*.62,2,2);
  } else {
    path(c,bright,2,[x-r,y,x-r*.6,y-r*.55,x-2,y-r*.7,x,y-r,x+2,y-r*.7,x+r*.6,y-r*.55,x+r,y,x+r,y+r*.5,x+r*.55,y+r*.84,x-r*.55,y+r*.84,x-r,y+r*.5,x-r,y]);
  }
}

function cartSnack(c,x,y,s,end,waiting) {
  // The first rushed push rocks the snack in its stall. Keep the wheels
  // and progress strip fixed to the actual cart, including during help.
  if (s.wobbleAt!=null && !s.spilled && !s.runout && end==null) {
    const t=clamp((s.tick-s.wobbleAt)/90);
    x+=6*(1-t)*Math.sin(t*Math.PI*4);
    y-=3*hop(t,0,1);
  }
  const r=10-s.cargo;
  snack(c,x,y,s.cargo,r);
  for (const d of [-1,1]) {
    const eye=x+d*3;
    if (s.spilled) path(c,bright,1.6,[eye+d*2,y-3,eye,y,eye+d*2,y+2]);
    else if (end!=null || s.runout) path(c,bright,1.5,[eye-2,y,eye,y-2,eye+2,y]);
    else if(waiting) rect(c,eye-2,y,4,1,bright);
    else rect(c,eye,y-2,2,3,bright);
  }
  rect(c,x-1,y+2,2,s.spilled?3:1,bright);
}

// The runaway stall throws its owner a snack as he catches up.
function feedVendor(c,s,t,beak,head) {
  if (t<.22) return;
  const u=clamp((t-.22)/.46);
  if (u<1) {
    const x=s.x+(beak-s.x)*u;
    const y=41+(head-41)*u-23*hop(u,0,1);
    snack(c,x,y,s.cargo,10-4*u);
  } else {
    // A mouthful bigger than his head. Mask the running pose inside
    // the expanding cheek, then let one little burp escape the bill.
    const r=8+2*hop(t,.68,.20), x=beak-24, y=head+7;
    rect(c,x-r+1,y-r+1,2*r-2,2*r-2,'#080808');
    circle(c,x,y,r,bright,2.5);
    for(const dx of [-3,1]) path(c,middle,2,[x+dx,y+2,x+dx+2,y-2]);
    path(c,bright,2,[beak-16,head-4,beak-12,head-7,beak-9,head-4]);
    const puff=clamp((t-.72)/.23);
    if(puff>0) {
      circle(c,beak+4,head-2,1.5,bright,1.5);
      const bx=beak+5+puff*3, by=head-5-puff*10;
      circle(c,bx,by,5,bright,2);
      path(c,middle,1.5,[bx-2,by,bx-1,by-2,bx+1,by-2]);
    }
  }
}

// A perfect delivery overshoots the beak. The actual parcel leaves the
// counter, lands on a brim and bobs along with the running vendor.
function snackHat(c,s,t,run,head) {
  if (t<.22) return;
  const u=clamp((t-.22)/.58);
  const x=s.x+(run-s.x)*u, y=41+(head-18-41)*u-11*hop(u,0,1);
  if (u===1) {
    rect(c,run-16,head-10,32,4);
    for(const d of [-1,1]) glint(c,run+d*22,head-18,4+3*hop(t,.8,.2));
  }
  snack(c,x,y,s.cargo,8+3*u);
  if(u===1) for(const d of [-1,1]) path(c,bright,1.6,[x+d*3-2,y,x+d*3,y-2,x+d*3+2,y]);
}

// The owner loses ground on the final push, then catches the very
// snack that was riding in the stall. Keep him dim until the flag.
function runningVendor(ctx,run,stride,color) {
  const head=38-Math.abs(stride)*4;
  circle(ctx,run,head,10,color,3);
  rect(ctx,run+3,head-3,3,3,color);
  path(ctx,color,2,[run+8,head,run+16,head+3,run+8,head+5]);
  // A trailing neckerchief, round apron and webbed feet keep the
  // silhouette recognisable even on the last, stationary frame.
  path(ctx,color,2,[run-8,head+8,run+6,head+10,run,head+14,run-8,head+8,run-20,head+4,run-16,head+10,run-8,head+8]);
  path(ctx,color,2.5,[run-7,head+10,run-12,53,run-17,51,run-13,58,run-6,61,run+2,59,run+5,54,run+3,head+11]);
  for(const d of [-1,1]) {
    path(ctx,color,3,[run-3,head+13,run+d*stride*15,head+8+d*3]);
    const foot=run-6+d*stride*13;
    path(ctx,color,3,[run-6,59,foot,69+d*2,foot+6,69+d*2]);
  }
  path(ctx,middle,2,[run-38,48,run-21,48]);
  return head;
}

// In the campaign the counter stays just left of the centre signal.
// Project the whole road at one scale, so the bump still passes under
// the wheels on the physics tick and the flag arrives at the real finish.
const roadX=(s,x)=>s.cargo==null ? x : 127+.65*(x-s.x);

// Toss backwards if the pole would cut through the flying snack.
const spillX=(s,params)=>roadX(s,s.x)+(s.cargo!=null && roadX(s,value(params,'finish',290))<191?-52:42);

const cartImpulse = {
  review: s => s.taps>2 ? '试试只推两次' : '第二推可以更早',
  // A clean second push catches the arrow as it lights, before the cart loses
  // another 45 units of speed. Slower reactions can still reach the flag.
  precise: s => s.taps === 2 && s.caughtArrow && s.wobbleAt==null && !s.startedEarly,
  retry: s => s.spilled ? '推得太急，等双箭头再推' : '车没到旗子，箭头一亮就推',
  demo: (s, params) => [0.08, 0.12 + (2 * value(params, 'push', 340) - s.safeSpeed) / value(params, 'drag', 500)],
  hint(_p, state, params) {
    if (rollingHome(state, params)) return '别再推，车能滑过终点';
    if (!canPush(state, params)) return '车在冲，先等一下';
    return state.x < 50 ? '点一下，推向旗子' : '再点一下推车';
  },
  create(random, params) {
    return { x: 31 + random() * 6, velocity: 0, spilled: false, bump: 136 + random() * 29,
      safeSpeed: value(params, 'safeSpeed', 530) + (random() - 0.5) * 70, caughtArrow: false };
  },
  advance(progress, state, params) {
    advanceTicks(state,progress,dt=>rollCart(state,params,dt));
  },
  tap(_progress, state, params) {
    state.velocity += value(params, 'push', 340);
    state.caughtArrow = state.velocity >= state.safeSpeed - 45;
    if (state.velocity > state.safeSpeed) {
      state.spilled = true;
      return 'lose';
    }
    return null;
  },
  timeout: () => false,
  miss(ctx, t, s, params, p) {
    const cart=roadX(s,s.x);
    if (s.spilled) {
      const x = spillX(s,params), y = 30 - 9 * Math.max(0, 1 - Math.abs(s.x - s.bump) / 19);
      const stride = Math.cos(t * Math.PI * 5);
      for (const d of [-1, 1]) {
        path(ctx, bright, 2, [x+d*4,y+13,x+d*9*stride,y+21,x+d*9*stride+4,y+21]);
        path(ctx, middle, 2, [x-22,y+d*4,x-16,y+d*4]);
      }
      for (const dx of [-4, 2]) rect(ctx, cart+dx, 78-3*hop(t), 3, 10);
    } else {
      const x = Math.min(value(params,'finish',290)-17,s.x+49+3*Math.sin(p*38));
      // Never invent a lit arrow when the cart was still coasting.
      const ready = canPush(s,params) && !rollingHome(s,params);
      const target = ready ? x : value(params,'finish',290)+18;
      const y = (ready ? 57 : 39) + 6*hop(t);
      const width = 4+8*t;
      path(ctx, bright, 3, [target-width,y,target+width,y]);
      rect(ctx,target-2,y+5,4,3);
    }
  },
  draw(ctx, progress, state, params, end, view) {
    const x = roadX(state,state.x), finish = roadX(state,value(params,'finish',290));
    const coasting = !state.verdict && end == null && rollingHome(state,params);
    const first=Math.max(0,1-Math.abs(state.x-state.bump)/19)*9;
    const second=state.ramp==null?0:Math.max(0,1-Math.abs(state.x-state.ramp)/19)*state.rampHeight;
    const y=74-Math.max(first,second);
    const road=[9,74,roadX(state,state.bump-19),74,roadX(state,state.bump),65,roadX(state,state.bump+19),74];
    if(state.ramp!=null) road.push(roadX(state,state.ramp-19),74,roadX(state,state.ramp),74-state.rampHeight,roadX(state,state.ramp+19),74);
    path(ctx,middle,2,[...road,336,74]);
    const flag=state.cargo==null || end!=null ? bright : quiet;
    path(ctx, flag, 3, [finish, 74, finish, 8]);
    // As the pole passes behind the canopy, unfurl the flag beside it.
    const banner=state.cargo==null?finish:Math.max(finish,x+69-42*clamp((end??0)/.22));
    if(banner>finish) path(ctx,flag,2,[finish,9,banner,9]);
    box(ctx, banner, 9, 36, 24, flag);
    for (let row = 0; row < 3; row++) for (let col = row % 2; col < 4; col += 2) {
      rect(ctx, banner + col * 9, 9 + row * 8, 9, 8, flag);
    }
    // Striped canopy, counter, cargo and wheels read as one moving stall.
    rect(ctx, x - 23, y - 55, 46, 43, '#080808');
    path(ctx, middle, 2, [x - 20, y - 46, x - 20, y - 12, x + 20, y - 12, x + 20, y - 46]);
    const awning=state.cargo!=null && end==null ? middle : bright;
    box(ctx, x - 24, y - 56, 48, 11, awning);
    for (let i = 0; i < 6; i += 2) rect(ctx, x - 24 + i * 8, y - 56, 8, 14, awning);
    if(state.cargo!=null) {
      path(ctx,awning,2,[x-24,y-56,x-19,y-61,x+19,y-61,x+24,y-56]);
      for(let i=0;i<6;i++) {
        const a=x-24+i*8;
        path(ctx,awning,2,[a,y-45,a+2,y-42,a+6,y-42,a+8,y-45]);
      }
    }
    rect(ctx, x - 22, y - 23, 44, 11, middle);
    if(state.cargo!=null) {
      for(const d of [-1,1]) path(ctx,quiet,2,[x+d*17,y-21,x+d*14,y-15]);
      path(ctx,'#080808',2,[x-4,y-19,x,y-15,x+4,y-19,x,y-21,x-4,y-19]);
    }
    path(ctx, bright, 3, [x - 21, y - 19, x - 27, y - 27, x - 31, y - 27]);
    for (const dx of [-13, 13]) {
      circle(ctx, x + dx, y - 6, 5, bright, 3);
      if (state.cargo==null?coasting:state.taps && !view?.reducedMotion) {
        const u=3*Math.cos(state.x/5), v=3*Math.sin(state.x/5);
        path(ctx,bright,2,[x+dx-u,y-6-v,x+dx+u,y-6+v]);
      }
    }
    // A tall load needs longer to settle than a small parcel.
    const size = 21 + (value(params, 'safeSpeed', 530) - state.safeSpeed) / 7;
    const hat=end!=null && state.cargo!=null && cartImpulse.precise(state);
    if (state.cargo!=null) {
      if (end==null || end<.22) cartSnack(ctx,state.spilled?spillX(state,params):x,y-(state.spilled?44:33),state,end,!canPush(state,params));
    } else drawProp(ctx, 'box', state.spilled?spillX(state,params):x, y - (state.spilled ? 44 : 34), size);
    // The parcel wobbles while another push would spill it.
    if (state.cargo==null && !state.spilled && !state.runout && !canPush(state, params)) {
      const shake = 2 * Math.sin(progress * 100);
      for (const d of [-1, 1]) path(ctx, bright, 2, [x + d * 13 + shake, y - 38, x + d * 16 + shake, y - 34, x + d * 13 + shake, y - 30]);
    }
    if (end != null) {
      const run=state.cargo==null ? 54+147*end : x-78+22*end;
      const head=runningVendor(ctx,run,Math.cos(end*Math.PI*5),bright);
      if (hat) snackHat(ctx,{...state,x},end,run,head);
      else if (state.cargo!=null) feedVendor(ctx,{...state,x},end,run+16,head);
      if(state.cargo==null) check(ctx,321,54);
    } else if (state.cargo!=null) {
      if(coasting && state.runout && !view?.reducedMotion) {
        const r=state.runout, t=clamp((state.tick-r.start)/(r.end-r.start));
        runningVendor(ctx,Math.max(39,x-55-23*t),Math.cos(t*4*Math.PI),middle);
      }
    } else if (state.verdict === 'win') check(ctx,321,54);
    else if (coasting) {
      // Distance drives the streaks and wheel spokes, including after pause.
      // Keep the space ahead empty so nothing resembles another push cue.
      for (let i=0;i<4;i++) {
        const phase=(x/42+i*0.37)%1, tail=x-37-36*phase;
        const length=(9+state.velocity/22)*(1-phase*0.6);
        const row=y-44+i*11;
        path(ctx,phase<0.5?bright:middle,2,[tail-length,row,tail,row]);
      }
    } else if (!state.spilled && !rollingHome(state, params) && canPush(state, params)) {
      const marker = Math.min(finish - 17, x + 49 + 3 * Math.sin(progress * 38));
      chevron(ctx, marker, 42, 1);
      if (state.velocity+value(params,'push',340)>=state.safeSpeed-45) glint(ctx,marker,21,7);
    } else if (!state.spilled) {
      for (const dy of [-35, -24, -13]) path(ctx, middle, 2, [x - 48, y + dy, x - 32, y + dy]);
    }
  },
};

// Compress only a proven coast. Keep the original position and velocity for
// judging another push until the displayed cart actually crosses the flag.
function cartPose(s) {
  if (s.shortRun) return {...s,x:s.lastPushX};
  const r=s.runout;
  if (!r || s.verdict==='win') return s;
  const u=clamp((s.tick-r.start)/(r.end-r.start));
  const x=r.from+(r.flag-r.from)*u*(1.3-.3*u);
  return {...s,x};
}

// Plan a late recovery against the remaining road. The shared guide
// rehearses the proposed taps with reaction margins before displaying them.
function pushPlan(p,s,params) {
  const probe={...s}, plan=[];
  for (let i=0;i<3;i++) {
    const ready=nextPushTick(probe,params);
    // Aim 32 ticks inside the 45-speed precision band. The shared
    // rehearsal rejects a plan if ordinary reaction drift could spill it.
    const tick=Math.max(ready+32,Math.ceil((p+320/s.duration)*1200));
    if (tick>=1200) break;
    cartImpulse.advance(tick/1200,probe,params);
    if (probe.verdict || cartImpulse.tap(tick/1200,probe,params)) break;
    plan.push(tick/1200);
    const finish={...probe};
    cartImpulse.advance(1,finish,params);
    if (finish.verdict==='win') return {at:plan[0],remaining:plan.slice(1),step:1,text:'跟菱形推车，双竖线就停'};
  }
  return null;
}

export function campaignCart(spec) {
  const game=defineMarketGame({
    ...spec,replayVariant:s=>s.cargo,
    winAnimationMs:540,
    // Shorten the closed part of the gauge only. Leave the last 320 ms
    // at normal speed so the player can anticipate the first legal tap.
    restWindow(s,duration,elapsed) {
      if(s.runout || s.verdict || s.readyTick==null) return;
      const start=s.pushedAt*duration/1200, end=s.readyTick*duration/1200-320;
      if(elapsed<end) return [start,end,Math.min(3,(end-start)/700)];
    },
    objectLed:(_p,s)=>s.taps>0 && s.wobbleAt==null,
    handsOff:(_p,s)=>!!s.runout,
    guideReady:(_p,s)=>!s.verdict && !s.runout && !firstCartWait(s) &&
      canPush(s,spec.params) && !rollingHome(s,spec.params),
    precisionTip:'双箭头旁亮星再推，滑到旗子',
    tip:'看车头。双箭头亮就推，双竖线就停。',
    lessonSteps:s=>['点一下推出'+cargoNames[s.cargo]+'车。等车头白条变成双箭头。','双箭头又亮了，趁闪星推第二下。双竖线亮就停手。'],
    replanOnTap:true,
    retryPlan(p,s,after) {
      // Once the arrows are lit the player may push immediately. Do not
      // keep moving the diamond away from a still valid press.
      if (p!==after && canPush(s,spec.params)) return;
      return pushPlan(p,s,spec.params);
    },
  },{
    ...cartImpulse,
    create(random,params) {
      const s=cartImpulse.create(random,params);
      s.cargo=s.safeSpeed<518?0:s.safeSpeed<542?1:2;
      if(spec.campaignTier) {
        s.ramp=210+random()*19;
        s.rampHeight=spec.campaignTier===2?13:7;
        s.rampDrag=spec.campaignTier===2?290:155;
        s.windowMs=spec.campaignTier===2?430:590;
        if(spec.campaignTier===2) s.firstPushTick=Math.floor(29+random()*58);
      }
      return s;
    },
    demo(s,params) {
      const shift=s.firstPushTick!=null ? s.firstPushTick/1200-.05 : 0;
      return cartImpulse.demo(s,params).map(p=>p+shift);
    },
    hint(p,s,params) {
      if (s.shortRun) return '推早些';
      if (s.runout) return '别再推';
      if(firstCartWait(s)) return '先等车头亮';
      if (!s.taps) return '看车头，双箭头亮就推';
      if (!canPush(s,params)) return s.wobbleAt!=null ? '接住了！再抢会洒，等双箭头' : '等双箭头';
      return '再推一下';
    },
    review:s=>s.wobbleAt!=null ? '第二下抢早了，等双箭头亮再推' : cartImpulse.review(s),
    retry:s=>s.rampStall?'亮箭头时及时推，上坡不能停太久':
      s.shortRun?(s.waited?'箭头亮了就推，留时间滑到旗子':'时间不够，第一下早些推'):s.spilled && s.runout?'已经能滑到旗子了，双竖线就停手':
      s.spilled?'推早了，等车头白条填满、双箭头再亮':!s.taps?'先点一下推出摊车':'没推到旗子。双箭头再亮就推',
    tap(p,s,params) {
      if(firstCartWait(s)) {
        if(s.startedEarly) return 'lose';
        s.startedEarly=true;
        return false;
      }
      // One catch on the opening push only. No impulse is queued, and the
      // original ready tick, remaining travel and deadline stay intact.
      if (spec.campaignTier!==2 && s.taps===1 && !s.runout && s.wobbleAt==null && !canPush(s,params)) {
        s.wobbleAt=s.tick;
        return false;
      }
      const verdict=cartImpulse.tap(p,s,params);
      if (verdict) return verdict;
      // Simulate the actual slope, braking order and remaining ticks. In
      // particular, a late push cannot buy extra time by starting a dash.
      const finish={...s};
      cartImpulse.advance(1,finish,params);
      if (finish.verdict==='win') {
        // A clean push gets a quicker sprint. Both keep the stop sign
        // actionable until the displayed crossing, even on a slow retry.
        const dash=s.taps===1 && s.caughtArrow && s.wobbleAt==null ? 86 : 106;
        const end=Math.min(finish.tick,s.runout?.end ?? (s.tick+dash));
        s.runout={start:s.tick,end,from:cartPose(s).x,flag:value(params,'finish',290),
          to:finish.x,velocity:finish.velocity};
      } else {
        delete s.runout;
        s.pushedAt=s.tick;
        const ready=nextPushTick(s,params);
        // The coast falls short and every remaining push would spill.
        // Keep the physical endpoint, including the final braking tick.
        if (ready>=1200) {
          s.shortRun=true;
          s.waited=s.readyTick!=null && s.tick>s.readyTick+108;
          s.readyTick=null;
          s.lastPushX=s.x;
          s.x=finish.x;
          s.velocity=finish.velocity;
          s.tick=finish.tick;
          return 'lose';
        }
        s.readyTick=ready;
      }
      return null;
    },
    advance(p,s,params) {
      const r=s.runout;
      if(!r || s.verdict) {
        const limit=s.windowMs && s.readyTick!=null && !s.verdict ?
          Math.min(1200,s.readyTick+Math.floor(s.windowMs*1200/s.duration)+1) : 1200;
        cartImpulse.advance(Math.min(p,limit/1200),s,params);
        if(!s.verdict && pushOverdue(s)) {
          s.rampStall=true;
          s.verdict='lose';
        }
        return;
      }
      cartImpulse.advance(Math.min(p,r.end/1200),s,params);
      if (s.tick>=r.end) {
        s.x=r.to;
        s.velocity=r.velocity;
        s.verdict='win';
      }
    },
    draw(ctx,p,s,params,end,view) {
      if(end!=null && view?.reducedMotion) end=1;
      const pose=cartPose(s);
      cartImpulse.draw(ctx,p,pose,params,end,view);
      if (end!=null || s.spilled || s.verdict) return;
      const x=172;
      const wait=firstCartWait(s)?s.tick/s.firstPushTick:s.readyTick!=null && s.tick<s.readyTick
        ? clamp((s.tick-s.pushedAt)/(s.readyTick-s.pushedAt)) : null;
      // Keep the signal legible while the pole passes behind it.
      rect(ctx,x-16,11,32,46,'#080808');
      stallSignal(ctx,x,42,view?.cue!=null?0:wait,s.runout,cartStar(s,params)?7:0,s.wobbleAt!=null && (s.tick-s.wobbleAt)*s.duration<360*1200);
    },
  });
  return stallReview(game,(c,t,s,p,view)=>{
    const restore=s.spilled && t>=.24;
    const pose=cartPose(s);
    // The cargo settles and opens its eyes with the arrows, as in play.
    const replay=restore?{...pose,spilled:false,wobbleAt:null,velocity:t<.60?pose.velocity:0}:pose;
    cartImpulse.draw(c,p,replay,spec.params,undefined,view);
    if(s.spilled && !restore) return;
    rect(c,156,11,32,46,'#080808');
    if(s.shortRun || (!s.spilled && t<.25)) return lateClock(c,172,42);
    if(s.runout) return stallSignal(c,172,42,null,true);
    if(s.spilled) return refill(c,172,42,t,clamp((s.tick-s.pushedAt)/Math.max(1,s.readyTick-s.pushedAt)));
    chevron(c,172,42,1);
  });
}

// The hand must reach the next fold before it can tug again. Early taps
// give feedback but leave the cloth moving, so the player can recover.
const gripping = s => s.firstPull != null && s.tick / 1200 - s.firstPull < s.reachTime;

const quickPull = s => s.firstPull != null && !gripping(s) && s.tick / 1200 - s.firstPull <= s.reachTime + 0.10;

const clothCoasting = (s,params) =>
  s.cloth + s.clothVelocity ** 2 / (2 * value(params, 'friction', 1050)) >= value(params, 'exit', 265);

// The first two cups leave this gap clear even as the cloth slides.
const tugX=153;
// Eyes point at the cue. Each cup sings as it lands, wearing a piece of
// the missing tablecloth. The number of pleats picks the soloist.
function singingCup(c,x,y,{side,singing,solo,bounce,worried,gaze,waiting,encore}) {
  const ink=encore?bright:middle;
  const black='#080808';
  path(c,middle,3,[x+side*14,y-7,x+side*20,y-7,x+side*20,y+4,x+side*14,y+7]);
  path(c,ink,2.5,[x-16,y-14,x+16,y-14,x+12,y+16,x-12,y+16,x-16,y-14]);
  // Glazed rim and a narrow reflection on the side opposite the handle.
  path(c,quiet,1.5,[x-13,y-11,x+13,y-11]);
  path(c,middle,1.5,[x-side*12,y-7,x-side*11,y+1]);
  if(!singing) path(c,quiet,2,[x-9,y+12,x+9,y+12]);
  for(const d of [-1,1]) {
    const eye=x+d*7;
    if(solo) {
      rect(c,eye-5,y-8,10,8,bright);
      path(c,black,1.5,[eye-3,y-3,eye,y-6]);
    } else if(worried) {
      path(c,ink,2,[eye+d*2,y-9,eye-d*2,y-6,eye+d*2,y-3]);
    } else if(singing) path(c,bright,2,[eye-3,y-3,eye,y-7,eye+3,y-3]);
    else if(waiting) path(c,ink,2,[eye-3,y-5,eye,y-3,eye+3,y-5]);
    else rect(c,eye+gaze*2-1.5,y-8,3,5,ink);
  }
  if(solo) path(c,bright,2,[x-3,y-6,x+3,y-6]);
  if(singing) {
    circle(c,x,y+4,2+2*bounce,bright,2);
    for(const d of [-1,1]) {
      path(c,bright,3,[x,y+16,x+d*9,y+12,x+d*9,y+20,x,y+16]);
      rect(c,x+d*7-1,y+15,2,2,middle);
    }
    rect(c,x-2,y+14,4,5);
  } else if(worried) path(c,ink,2,[x-5,y+7,x,y+3,x+5,y+7]);
  else if(waiting) circle(c,x,y+5,2,ink,2);
  else path(c,ink,2,[x-5,y+3,x,y+6,x+5,y+3]);
}

// The checked cloth pops back up as a singing duck puppet. The microphone
// rises beside the same cup that was chosen by the number of folds.
function clothDuet(c,s,t) {
  const u=clamp((t-.38)/.43);
  if (!u) return;
  const x=47, y=56-18*u-7*hop(u,0,1);
  const side=s.folds===3?-1:1, mic=s.cups[s.folds-1].x-34*side;
  rect(c,x-17,y-16,34,80-y,'#080808');
  path(c,bright,3,[x-15,63,x-15,y-7,x-8,y-14,x+9,y-14,x+14,y-8,x+14,63]);
  rect(c,x+4,y-7,4,5);
  path(c,bright,2,[x+11,y,x+25,y+2,x+12,y+4,x+23,y+8,x+11,y+8]);
  for(let row=0;row<2;row++) for(let i=row;i<4;i+=2) {
    const top=y+12+row*6;
    if(top<64) rect(c,x-12+6*i,top,6,Math.min(6,64-top));
  }
  if (u>.5) note(c,x-22,y-7);
  const h=58-22*u;
  path(c,bright,2,[mic,64,mic,h+8,mic+8*side,h+2]);
  circle(c,mic+10*side,h,4,bright,2);
  rect(c,mic-7,62,14,2);
}

// The lead cup turns the checked cloth and a dinner fork into a guitar.
// Keep the neck pointing into the gap, below the face and the snack hat.
function forkGuitar(c,x,cupY,d,t) {
  const u=clamp((t-.43)/.38);
  if(!u) return;
  const black='#080808', kick=hop(u,0,1), strum=Math.sin(u*Math.PI*4);
  const y=cupY+26-6*u-2*kick, X=n=>x+d*n;
  const dy=9+12*u+4*kick, Y=n=>y-dy*(n+4)/45;
  const stroke=(ink,w,...points)=>path(c,ink,w,points);
  // The silhouette has two bouts and a narrow waist. Draw both rims
  // before filling, so the halves read as one instrument.
  for(const [ink,r] of [[black,14],[bright,12],[black,10]]) {
    circle(c,X(-16),y+2,r/2,ink,r);
    circle(c,X(-3),y-1,(r-2)/2,ink,r-2);
  }
  for(let row=0;row<3;row++) for(let col=0;col<3;col++) {
    if((row+col)%2===0) rect(c,X(-20+4*col)-2,y-4+4*row,4,4,bright);
  }
  stroke(black,10,X(-5),Y(-5),X(39),Y(39));
  stroke(bright,6,X(-5),Y(-5),X(39),Y(39));
  stroke(black,2,X(-5),Y(-5),X(35),Y(35));
  for(const n of [8,15,22,29]) stroke(black,1.5,X(n-1),Y(n)-3,X(n+1),Y(n)+3);
  // Three separated tines catch the light at the end of the last chord.
  stroke(bright,3,X(34),Y(38)-4,X(39),Y(38)+5);
  for(const n of [-1,0,1]) {
    const a=37+2.5*n, b=Y(38)+4.5*n;
    stroke(bright,2.5,X(a),b,X(a+12),b-6);
  }
  for(const [a,b] of [[-8,y-3+4*strum],[18,Y(18)+2]]) {
    circle(c,X(a),b,3,black,6);
    circle(c,X(a),b,2,bright,4);
  }
  if(u>.7) {
    stroke(middle,2,X(42),Y(38)-12,X(43),Y(38)-17);
    stroke(middle,2,X(48),Y(38)-10,X(52),Y(38)-14);
  }
}

const clothPull = {
  review: s => s.taps>2 ? '试试两下抽完' : '双箭头一亮就抽',
  precise: s => !s.grabMiss && s.taps === (s.thirdFold?3:2) && s.quickPull && s.cups[2].x < 282,
  retry: s => s.rushed ? '还没抓好布。双箭头再亮时抽' : s.spilled ? '杯子滑了，第二下再早些' : '双箭头再亮时，快抽第二下',
  demo: s => [0.10, 0.16 + s.reachTime],
  hint(_p, state, params) {
    if (!state.clothVelocity && !state.cloth) return '点一下，往右抽布';
    if (gripping(state)) return state.rushed ? '太早啦，等双箭头再亮' : '正在换手，等白条填满';
    return clothCoasting(state,params) ? '等布抽出来' : '趁布还在滑，再点一下';
  },
  create(random) {
    return { firstPull: null, reachTime: 0.07 + random() * 0.12, rushed: false, quickPull: false, cloth: 0, clothVelocity: 0, fabricGrip: 0.97 + random() * 0.06,
      cups: [111, 190, 273].map(x => ({ x: x + (random() - 0.5) * 2, velocity: 0 })), spilled: false };
  },
  advance(progress, state, params) {
    advanceTicks(state, progress, dt => {
      // A gathered hem feeds out more slowly. Scale the whole first glide
      // together so each fold count leaves comparable momentum at the cue.
      if (state.folds && !state.unfolded) dt *= 0.25 / (state.reachTime + 0.055);
      const oldCloth = state.cloth;
      state.clothVelocity = Math.max(0, state.clothVelocity - value(params, 'friction', 1050) * dt);
      state.cloth += state.clothVelocity * dt;
      const distance = state.cloth - oldCloth;
      for (const cup of state.cups) {
        if (state.heldCup && cup===state.cups[2]) continue;
        if (cup.x >= 42 + oldCloth && cup.x <= 284 + oldCloth && distance > 0) {
          const grip = (0.025 + clamp((320 - state.clothVelocity) / 320) * 0.9) * state.fabricGrip;
          cup.x += distance * grip;
          cup.velocity += distance * grip * 0.5;
        }
        cup.x += cup.velocity * dt;
        cup.velocity = Math.max(0, cup.velocity - 25 * dt);
        if (cup.x > 293) { state.spilled = true; state.verdict = 'lose'; }
      }
      if (!state.verdict && state.cloth >= value(params, 'exit', 265)) state.verdict = 'win';
    });
  },
  tap(_progress, state, params) {
    if (gripping(state)) { state.rushed = true; return null; }
    if (state.firstPull == null) state.firstPull = state.tick / 1200;
    else {
      state.quickPull = quickPull(state);
      if (state.folds) state.unfolded = true;
    }
    state.clothVelocity += value(params, 'pull', 560);
    return null;
  },
  timeout: () => false,
  miss(ctx, t, s) {
    // The last cup spits out three drops. Its rim, the table edge and
    // the original cross remain visible throughout the splash.
    if (s.spilled) {
      const x = s.cups[2].x;
      for (let i=0; i<3; i++) {
        const u = clamp((t-i*0.09)/0.78);
        const dx = i===0 ? -1 : 1;
        const px = x+dx*(18+(i===2 ? 17 : 8)*u);
        const py = 48+24*u-(24+i*4)*4*u*(1-u);
        rect(ctx,px-2-u*3,py,4+u*6,3);
        if (u<0.8) rect(ctx,px-1,py-3,2,4);
      }
      // Recall the double arrow that signalled the second pull.
      chevron(ctx,55+6*hop(t),34,1);
    } else {
      const dy = 6*hop(t);
      path(ctx,bright,2,[303,12-dy,317,21-dy,331,12-dy]);
      // Loose fringe flutters under the table if the cloth stayed put.
      for (let i=0;i<3;i++) {
        const x = Math.min(332,305+s.cloth)-6+i*3;
        path(ctx,middle,2,[x,78,x+5*Math.sin(t*9+i),85]);
      }
    }
  },
  draw(ctx, progress, state, params, end, view={}) {
    if(state.folds && end!=null && view?.reducedMotion) end=1;
    const early=state.folds && gripping(state) && state.rushedAt!=null &&
      (progress-state.rushedAt)*(view.duration||state.duration)<360;
    table(ctx);
    path(ctx, middle, 4, [46, 65, 46, 79]);
    const left = Math.min(332, 42 + state.cloth), right = Math.min(332, 305 + state.cloth);
    if (!state.spilled && state.verdict !== 'win') {
      rect(ctx, left, 53, right - left, 11, state.folds?middle:bright);
      for (let x = left; x < right - 6; x += 12) rect(ctx, x, 58, 6, 6, quiet);
      if(state.folds) for(let x=left+6;x<right-6;x+=12) rect(ctx,x,53,6,5,quiet);
      rect(ctx, right - 6, 53, 7, 25, middle);
      if (state.zip != null) {
        // The fringe streams behind the moving hem, below the cups.
        for (let i=0;i<3;i++) {
          const y=55+i*4, length=13+6*Math.sin(left/16+i*2);
          path(ctx,i===1?bright:middle,2,[left-length,y,left-3,y]);
        }
      }
      if (state.folds && !state.unfolded) {
        const pulled = state.firstPull == null ? 0 : clamp((progress-state.firstPull)/state.reachTime);
        // The hanging pleats straighten one by one towards the free end.
        for (let i=0; i<state.folds; i++) {
          const depth = 13*clamp(state.folds*(1-pulled)-i);
          const x = right-6-18*i;
          path(ctx,middle,3,[x-18,67,x-9,67+depth,x,67]);
        }
      }
      if (state.folds && !state.verdict && state.tick<1200) {
        const folding=state.tightenedAt!=null && state.firstPull==null;
        const foldingTime=folding?(state.tick/1200-state.tightenedAt)/state.thirdFold:1;
        const wait=foldingTime<1 ? foldingTime : gripping(state)?clamp((state.tick/1200-state.firstPull)/state.reachTime):null;
        const stop=state.zip!=null || state.gliding;
        if(state.catchCup && !state.verdict) {
          // Invert the same arrows so a second pull visibly asks for a fresh tap.
          rect(ctx,tugX-14,23,28,24);
          chevron(ctx,tugX,35,1,'#000000');
          const leftTicks=state.catchEnd-state.tick;
          rect(ctx,tugX-14,17,Math.ceil(28*leftTicks/(state.catchEnd-state.catchAt)),3);
        } else if(state.fakeGrip && !early && view?.cue==null && wait>.65 && wait<.82) {
          path(ctx,middle,3,[tugX-3,27,tugX+5,35,tugX-3,43]);
        } else if(!state.tooLate) stallSignal(ctx,tugX,35,view?.cue!=null?0:wait,stop,state.taps===(state.thirdFold?2:1) && state.tick<=state.lastClean?6:0,early);
      } else if (!state.folds && !clothCoasting(state,params)) {
        if (gripping(state)) {
          const filled = clamp((progress - state.firstPull) / state.reachTime);
          box(ctx, 303, 29, 29, 12, middle);
          rect(ctx, 305, 31, 25 * filled, 8, bright);
        } else {
          const wave=view.reducedMotion?0:Math.sin(progress*35);
          chevron(ctx,317+wave*3,35,1);
          if(quickPull(state)) glint(ctx,317,14,6);
        }
      }
    }
    for (const [i, cup] of state.cups.entries()) {
      const bounce = end == null ? 0 : hop(end, i * 0.18, 0.48);
      const x = cup.x;
      let y = cup.x > 293 ? 60 : state.verdict === 'win' || x < left ? 43 - 13*bounce : 33;
      if (state.zip != null && !state.verdict && x < left) {
        // Each cup drops one cloth thickness, then kicks up a pair of
        // short impact marks. Drive the pose from travel so pause is exact.
        const drop=clamp((left-x)/22);
        y=33+10*drop*drop;
        const puff=hop(left-x,22,36);
        if (puff>0) for (const d of [-1,1]) {
          path(ctx,bright,2,[x+d*17,62,x+d*(17+8*puff),62-5*puff]);
        }
      }
      if (end != null && end >= i * 0.18) note(ctx, x + 22, y - 13);
      if(state.folds) {
        const singing=end!=null && end>=i*.18, solo=singing && i===state.folds-1;
        singingCup(ctx,x,y,{side:i===2?-1:1,singing,solo,bounce,
          worried:early || state.spilled || (i===2 && x>280),gaze:x<tugX?1:-1,
          waiting:!state.verdict && gripping(state),encore:end!=null});
        // Wait for even the last cup to land so the hat clears the top edge.
        if(solo && state.snackHat!=null && end>=.76) {
          const r=9*clamp((end-.73)/.18);
          rect(ctx,x-16,y-17,32,4);
          snack(ctx,x,y-18-r,state.snackHat,r);
        }
        if(solo && !clothPull.precise(state)) forkGuitar(ctx,x,y,i===2?-1:1,end);
      }
      else drawProp(ctx, 'cup', x, y, 44);
      if (!state.folds && end == null && (state.verdict === 'win' || (!state.spilled && x < left))) check(ctx, x, 11);
      if (cup.x > 293) path(ctx, bright, 3, [x - 14, 17, x + 13, 41, x, 28, x + 13, 17, x - 14, 41]);
    }
    if(state.folds && end!=null && clothPull.precise(state)) clothDuet(ctx,state,end);
    if (state.heldCup && !state.verdict) {
      // A mitten grips the last handle until the cloth is clear.
      const x=state.cups[2].x-24;
      for(const dy of [26,32,38]) path(ctx,bright,4,[x-8,dy,x+4,dy]);
      path(ctx,bright,3,[x-8,24,x-12,32,x-9,40]);
    }
  },
};

// Later tugs leave less momentum and drag the last cup farther. The
// nominal quick interval can outlast the actual stamp by several ticks.
// Find its last clean tick once at the first tug, never during rendering.
function lastCleanPull(s,params) {
  const ready=(s.firstPull+s.reachTime)*1200;
  let lo=Math.ceil(ready)-1, hi=Math.min(1199,Math.floor(ready+120));
  // Reuse the common approach for every trial. Keep just its geometry
  // for showing the live second-pull pose after a spill or a missed cue.
  const start={...s,cups:s.cups.map(c=>({...c})),taps:2};
  clothPull.advance(Math.min(1,(lo+1)/1200),start,params);
  s.pullPose=[start.cloth,...start.cups.map(c=>c.x)];
  while(lo<hi) {
    const tick=Math.ceil((lo+hi)/2), p=tick/1200;
    const trial={...start,cups:start.cups.map(c=>({...c}))};
    clothPull.advance(p,trial,params);
    clothPull.tap(p,trial,params);
    clothPull.advance(1,trial,params);
    if(trial.verdict==='win' && clothPull.precise(trial)) lo=tick;
    else hi=tick-1;
  }
  return lo;
}

export function campaignCloth(spec) {
  const drawingTight=(p,s)=>s.thirdFold && s.tightenedAt!=null && s.firstPull==null && p<s.tightenedAt+s.thirdFold;
  const game=defineMarketGame({
    ...spec,
    guideReady:(p,s)=>!s.verdict && !s.tooLate && s.zip==null && !drawingTight(p,s) && !gripping(s) && !s.gliding,
    // A late pull can leave the arrows on continuously or ask for a catch.
    // Keep words for either change, even after a clean previous round.
    objectLed:(_p,s)=>s.firstPull!=null && !s.rushed && !s.unfolded,
    handsOff:(_p,s)=>s.zip!=null || !!s.gliding,
    replayVariant:s=>s.folds,
    prompt:spec.campaignTier===2?'双箭头亮就抽，分三次抽布':spec.prompt,
    replanOnTap:true,
    retryPlan(p,s) {
      if (s.zip!=null || s.unfolded) return null;
      if(s.thirdFold && s.firstPull==null) {
        const at=Math.max(p+300/s.duration,(s.tightenedAt??p)+s.thirdFold+.035);
        const count=s.tightenedAt==null?[at,at+s.thirdFold+.055]:[at];
        return {at:count[0],remaining:[...count.slice(1),count.at(-1)+s.reachTime+.055],step:1,text:'双箭头亮时，跟菱形抽布'};
      }
      // The second cue follows the actual grab. If the player skipped
      // the opening cue, the shared rehearsal verifies both new times.
      const soon=p+260/s.duration;
      if (s.firstPull==null) {
        const at=p+460/s.duration;
        return {at,remaining:[at+s.reachTime+.055],step:1,text:'跟菱形抽第一下'};
      }
      const at=Math.max(soon,s.firstPull+s.reachTime+.055);
      return {at,text:'第2下 · 箭头亮了跟菱形抽'};
    },
    tip:'看杯子之间。双箭头亮就抽，变成白底再点扶杯，双竖线就停。',
    lessonSteps:s => s.thirdFold ? ['双箭头亮，先把布拉紧。','白条满了再抽，等双箭头再亮抽最后一次。'] :
      [s.folds+' 道褶。点一下，看杯间白条。', '双箭头回来了。再抽一下。'],
  },{
    ...clothPull,
    review:s=>s.heldCup?'接住了！下次双箭头一亮就抽第二下':clothPull.review(s),
    create(random) {
      const s=clothPull.create(random);
      const folds=1+Math.floor(random()*3);
      const reachTime=[0.083,0.18,0.305][folds-1]+random()*0.018;
      return {...s,folds,unfolded:false,reachTime,
        ...(spec.campaignTier ? {fakeGrip:true} : {}),
        ...(spec.campaignTier===2 ? {thirdFold:.096+random()*.040} : {})};
    },
    busy:gripping,
    advance(p,s,params) {
      if (s.zip == null) {
        // Hold a near-edge cup long enough to read the rescue. Spend
        // only time left over after the verified exit, never extend play.
        if(s.catchCup && s.tick<s.holdUntil) {
          const target=Math.floor(clamp(p)*1200+1e-7);
          s.tick=Math.max(s.tick,Math.min(target,s.holdUntil));
        }
        clothPull.advance(p,s,params);
        // A single pull cannot travel far enough. Keep the very last
        // possible regrip tick, including same-tick rapid follow-ups.
        if(s.firstPull==null && s.tick/1200+s.reachTime>1+1e-9) s.verdict='lose';
        return;
      }
      // Replay every original physics tick, three per clock tick. Keep
      // the public tick on the host clock for pauses, taps and seeking.
      const target=Math.floor(clamp(p)*1200+1e-7);
      s.tick=s.zip+3*(s.tick-s.zip);
      clothPull.advance((s.zip+3*(target-s.zip))/1200,s,params);
      s.tick=s.zip+Math.ceil((s.tick-s.zip)/3);
    },
    tap(p,s,params) {
      if(s.thirdFold && s.tightenedAt==null) {
        s.tightenedAt=p;
        s.cloth=8;
        return null;
      }
      if(drawingTight(p,s) || (spec.campaignTier && gripping(s))) {
        if(s.grabMiss) return 'lose';
        s.grabMiss=true;
        s.rushed=true;
        s.rushedAt=p;
        return false;
      }
      if(s.catchCup) {
        s.catchCup=false;
        s.heldCup=true;
        s.cups[2].velocity=0;
        s.zip=s.tick;
        return null;
      }
      // Both ordinary and quick exits show the same stop sign. An extra
      // impulse can knock a safe cup off the edge, so ignore it on both.
      if (s.zip != null || s.gliding) return false;
      const first=s.firstPull==null;
      if(gripping(s)) s.rushedAt=p;
      clothPull.tap(p,s,params);
      if(first) s.lastClean=lastCleanPull(s,params);
      if (s.unfolded && clothCoasting(s,params)) {
        // A slow tug can clear the table yet drag the last cup off it.
        // Offer a catch only if holding it would actually save the round.
        const trial=(heldCup,extra=false)=> {
          const copy={...s,heldCup,cups:s.cups.map(c=>({...c}))};
          if(extra) clothPull.tap(p,copy,params);
          clothPull.advance(1,copy,params);
          return copy;
        };
        const miss=trial(false);
        // Momentum alone ignores the deadline. Only show stop after a
        // proven finish. A slow pull can still be followed by another.
        s.gliding=miss.verdict==='win';
        s.tooLate=false;
        if(s.quickPull) {
          if(s.gliding) s.zip=s.tick;
          else {
            // Quick exits already lock further input. Skip a doomed wait.
            s.shortRun=true;
            return 'lose';
          }
        } else if(miss.spilled) {
          const saved=trial(true);
          if(saved.verdict==='win') {
            s.catchCup=true;
            // Remember only visible positions, including an extra tug that saved the catch.
            s.catchPose=[s.cloth,...s.cups.map(c=>c.x)];
            const spare=1200-saved.tick;
            s.holdUntil=s.tick+clamp(110-(miss.tick-s.tick),0,spare);
            // The no-tap trial already found the spill tick. Only the hold shifts it.
            s.catchAt=s.tick;
            s.catchEnd=Math.min(1200,miss.tick+s.holdUntil-s.tick);
          }
        }
        // Another tug can buy enough time for a catch. Keep the arrows
        // if that route works, without granting the catch or locking input.
        if(!s.gliding && !s.catchCup) s.tooLate=trial(true,true).verdict!=='win';
      }
      return null;
    },
    retry:s => s.grabMiss ? '换手时先等，双箭头亮了再抽' :
      s.catchCup ? '白底双箭头亮了，再点扶杯' : s.firstPull==null ? '先点一下抽布，留时间换手' :
      s.rushed && !s.unfolded ? '第二下抢早了。等双箭头再亮还能补抽' :
      s.spilled ? '杯子滑了，第二下再早些' : s.unfolded ? '起手再早些，留时间让布滑出' : clothPull.retry(s),
    demo:s => s.thirdFold?[.06,.095+s.thirdFold,.15+s.thirdFold+s.reachTime]:[0.10,0.155+s.reachTime],
    hint(p,s,params) {
      if(drawingTight(p,s)) return '先等布拉紧';
      if(s.thirdFold && s.tightenedAt==null) return '双箭头亮，点一下拉紧布';
      if (s.firstPull == null) return '杯间双箭头亮就抽';
      if (s.catchCup) return '再点，扶住杯子';
      if (s.tooLate) return '下次早些抽';
      if (s.shortRun) return '起手早些';
      if (s.zip != null || s.gliding) return '收手';
      if (gripping(s)) return s.rushed?'太早啦，等双箭头':'等双箭头';
      return '再抽一下';
    },
  });
  return stallReview(game,(c,t,s,p,view)=>{
    // A missed save needs the inverted catch sign, not another pull.
    // Revisit the exact frame when the cup was still within reach.
    const replay=t>=.25 && !s.shortRun && (s.catchCup?s.catchPose:s.pullPose);
    if(replay) {
      const pose={...s,spilled:false,cloth:replay[0],cups:s.cups.map((cup,i)=>({...cup,x:replay[i+1]}))};
      if(s.catchCup) return game.draw(c,s.catchAt/1200,{...pose,tick:s.catchAt,verdict:null},view);
      game.draw(c,p,{...pose,verdict:'lose'},view);
    } else game.draw(c,p,s,view);
    if(s.shortRun) return lateClock(c,tugX,35);
    if(s.rushed && !s.unfolded) return refill(c,tugX,35,t,clamp((s.rushedAt-s.firstPull)/s.reachTime));
    if(t<.25) return lateClock(c,tugX,35);
    chevron(c,tugX,35,1);
  });
}

const lanternSpring = (s, params) => value(params, 'stiffness', 95) * s.swingRate;
const catchBand=s=>s.lanternCatch ?? .30;

function hangingLantern(random,minimum,spread) {
  return {angle:(.74+random()*.04)*(random()<.5?-1:1), angularVelocity:0,
    swingRate:minimum+random()*spread, calm:0, snapped:false};
}

// On fast passes, allow about 135 ms of travel either side of centre
// at the base tempo. Keep the original band on slow returns and leave
// ordinary white on both sides. Judge the pose before the grab impulse.
const lanternBand=(s,pose)=>clamp(Math.abs(pose.angularVelocity)*135/s.duration,.12,.18);
const preciseLantern=s=>s.taps===1 && s.grabOffset<=(s.lastReach?lanternBand(s,s.lastReach):.12);

// Paper ribs and the silk binding frame the live face without lighting
// its centre. Keep the lower brass band free for the settling signal.
function festivalPaper(c,x,y,ink) {
  for(const d of [-1,1]) {
    path(c,ink,2.5,[x+d*10,y-15,x+d*21,y-10,x+d*24,y-4,
      x+d*24,y+4,x+d*20,y+10,x+d*10,y+16]);
    path(c,quiet,2,[x+d*8,y-13,x+d*16,y-8,x+d*17,y,
      x+d*16,y+8,x+d*8,y+14]);
    for(const dy of [-5,0,5]) path(c,middle,1.5,[x+d*18,y+dy,x+d*23,y+dy]);
    rect(c,x+8*d-1,y-17,2,3,'#080808');
  }
}

// Once the body stops swinging, the silk fringe sprouts patent shoes.
// Alternate feet, then hold one high kick opposite the visiting singer.
function tasselDance(c,s,t) {
  const grow=clamp((t-.2)/.2), finish=s.guestCup>1?-1:1;
  const black='#080808';
  rect(c,157,26,30,3);
  const crown=12*grow;
  rect(c,162,26-crown,20,crown);
  if(crown>5) rect(c,162,21,20,2,black);
  for(const d of [-1,1]) {
    // Take a short step on the singer's side, clear of its bow tie.
    const kick=d===finish?Math.max(hop(t,.35,.25),clamp((t-.75)/.15)):hop(t,.55,.27)*(s.guestCup ? .25 : 1);
    const x=172+d*(4+5*grow+15*kick),y=74+5*grow-17*kick;
    path(c,bright,3,[172+d*4,64,172+d*(6+10*kick),68+4*grow-9*kick,x,y]);
    if(!grow) continue;
    // A flash along the toe and a flat sole keep the lifted foot legible.
    const toe=x+d*12*grow;
    path(c,bright,5*grow,[x,y-2*grow,x,y+2*grow,toe-3*d*grow,y-1-2*kick,toe,y-2*kick]);
    path(c,bright,1.6*grow,[x-2*d*grow,y+6*grow,toe+2*d*grow,y+4*grow-2*kick]);
    if(kick>.6) path(c,middle,2,[toe+4*d,y-4,toe+8*d,y-8]);
    // The dancer's gloves keep time next to the paper ribs.
    const hand=172+d*(26+3*grow), h=47-12*grow+6*kick;
    path(c,middle,2,[172+22*d,50,hand,50,hand,h]);
    rect(c,hand-3,h-3,6,6);
    rect(c,hand+2*d-1,h-6,2,4);
  }
}

const lanternDamp = {
  review: s => s.taps>1 ? '试试只扶一次' : '再靠近中线一点',
  precise: s => s.taps === 1 && s.grabOffset <= 0.12,
  retry: s => s.taps ? '等灯笼正中发亮，只扶一次' : '灯笼会摆回来，亮起时点',
  demo(s, params) {
    // First centre crossing of the damped swing, starting at rest.
    const damping = value(params, 'damping', 1.4) / 2;
    const frequency = Math.sqrt(lanternSpring(s, params) - damping ** 2);
    return [(Math.PI / 2 + Math.atan(damping / frequency)) / frequency];
  },
  hint(_p, state) {
    if (state.calm) return '扶住了，别再点';
    return Math.abs(state.angle) <= 0.30 ? '现在点一下扶住' : '等灯笼摆到中线';
  },
  create(random) {
    return hangingLantern(random,.50,.84);
  },
  advance(progress, state, params) {
    advanceTicks(state, progress, dt => {
      const spring = lanternSpring(state, params);
      state.angularVelocity += (-spring * state.angle - value(params, 'damping', 1.4) * state.angularVelocity) * dt;
      state.angle += state.angularVelocity * dt;
      const energy = state.angularVelocity ** 2 + spring * state.angle ** 2;
      state.calm = energy < 1.8 ? state.calm + dt : 0;
      if (Math.abs(state.angle) > 1.19) { state.snapped = true; state.verdict = 'lose'; }
      else if (state.calm >= 0.14) state.verdict = 'win';
    });
  },
  tap(_progress, state, params) {
    state.grabOffset = Math.abs(state.angle);
    const direction = Math.sign(state.angularVelocity || state.angle);
    state.angularVelocity -= direction * value(params, 'kick', 6.2);
    // Grabbing near the centre steadies the cord even on later, slower swings.
    if (Math.abs(state.angle) <= catchBand(state)) {
      state.angle *= 0.22;
      state.angularVelocity *= 0.10;
    }
    return null;
  },
  timeout: () => false,
  miss(ctx, t, s) {
    // The lantern sheds a single bead of sweat. The two brackets below
    // close towards the safe centre, independent of the swing direction.
    const x = 172+Math.sin(s.angle)*77;
    const side = x<172 ? -1 : 1;
    const y = 9+Math.cos(s.angle)*(46-12*s.swingRate);
    const drop = y-13+41*t;
    rect(ctx,x+side*49-2,drop,5,5);
    rect(ctx,x+side*49-1,drop-4,3,4);
    const spread = 26+35*(1-t)**2;
    for (const d of [-1,1]) {
      const edge = 172+d*spread;
      path(ctx,bright,3,[edge+13*d,82,edge,82,edge+5*d,77,edge,82,edge+5*d,87]);
    }
    rect(ctx,169,80,6,5);
  },
  draw(ctx, _progress, state, _params, end) {
    // Track the face on glasses. The slider and cord show the actual
    // signed angle, even when a gust carries the lamp away from vertical.
    const campaign=state.firstPass!=null;
    const x=campaign?172:172+Math.sin(state.angle)*77;
    const y=campaign?45:9+Math.cos(state.angle)*(46-12*state.swingRate);
    const pivot=campaign?172-22*Math.tan(Math.max(-1.19,Math.min(1.19,state.angle))):172;
    path(ctx, campaign?quiet:middle, 3, [67, 6, 277, 6]);
    if(campaign) rect(ctx,pivot-5,3,10,6,middle);
    else for(let h=11;h<=74;h+=9) rect(ctx,171,h,3,5,middle);
    if(!campaign) for (const d of [-1, 1]) path(ctx, quiet, 2, [172 + d * 14, 26, 172 + d * 23, 26, 172 + d * 23, 62, 172 + d * 14, 62]);
    const ink = campaign ? (canCatch(state,_params)||end!=null?bright:middle)
      : Math.abs(state.angle) <= 0.30 ? bright : middle;
    path(ctx, campaign?ink:bright, 3, [pivot, 6, x, y - 17]);
    rect(ctx, x - 12, y - 18, 24, 5, ink);
    rect(ctx, x - 12, y + 14, 24, 5, ink);
    if(campaign) festivalPaper(ctx,x,y,ink);
    else for (const d of [-1, 1]) {
      path(ctx, ink, 3, [x + d * 8, y - 13, x + d * 17, y - 8, x + d * 19, y, x + d * 17, y + 9, x + d * 8, y + 14]);
      path(ctx, ink, 2, [x + d * 4, y - 13, x + d * 8, y, x + d * 4, y + 14]);
    }
    const dance=campaign && end!=null && !preciseLantern(state);
    if(dance && end>=.2) tasselDance(ctx,state,end);
    else for(const dx of [-4,0,4]) {
      if(campaign) {
        const drift=Math.max(-9,Math.min(9,-state.angularVelocity*1.3));
        path(ctx,ink,2,[x+dx,y+19,x+dx+drift,y+30-Math.abs(drift)*.35]);
      } else rect(ctx,x+dx,y+19,2,11,ink);
    }
    if (!campaign && Math.abs(state.angle) <= 0.12) {
      for (const d of [-1, 1]) path(ctx, bright, 3, [172 + d * 31, 19, 172 + d * 38, 13]);
    }
    if (end != null) {
      // The lantern is still. Everything around it is dancing.
      for (const d of [-1, 1]) {
        if(campaign && state.guestCup && end>=.32 && d===(state.guestCup===1?-1:1)) {
          // Trade a burst of rays for the returning soloist, close to the lamp.
          const beat=hop(end,.32,.6), cy=y+12-12*beat-(state.guestCup===2?9:0);
          singingCup(ctx,x+d*49,cy,{side:state.guestCup===2?1:-1,singing:true,solo:true,bounce:beat});
          note(ctx,x+d*49,cy-24);
          continue;
        }
        if(dance) {
          if(end>=.32) note(ctx,x+d*48,35+6*d*hop(end,.34,.5));
          continue;
        }
        if (state.firstPass!=null && end>=.32 && preciseLantern(state) && (!state.wind || d===state.wind)) continue;
        const reach = 69 + 21 * hop(end);
        for (const dy of [-19, 0, 19]) path(ctx, bright, 3,
          [x + d * 55, y + dy * 0.6, x + d * reach, y + dy]);
        note(ctx, x + d * 110, y + 9 + d * 14 * Math.sin(end * Math.PI * 2));
      }
    }
    if(campaign) return;
    if (state.calm || state.verdict === 'win') check(ctx, x + 42, y);
    else if (Math.abs(state.angularVelocity) > 0.4) arrow(ctx, x + 33 * Math.sign(state.angularVelocity), y, Math.sign(state.angularVelocity));
  },
};

// Keep the original 168-tick test, but show only its first 72 ticks
// after a verified grab. Another touch during that beat still acts on
// the live pendulum and cancels the forecast.
const soloBeat=72, calmTicks=168;
function lowSwing(s,params) {
  return s.angularVelocity**2+lanternSpring(s,params)*s.angle**2<1.8;
}
function settling(s,params) {
  return s.calm>0 || (s.taps>0 && lowSwing(s,params));
}

function canCatch(s,params) {
  return !s.verdict && s.tick<=1200-calmTicks && !settling(s,params) && Math.abs(s.angle)<=catchBand(s);
}

// The grill needs a narrower mouth that can close vertically.
function marketStar(c,x,y,ink,height=6) {
  for(let dy=-height;dy<=height;dy++) {
    const r=Math.round(6*(1-Math.abs(dy)/height)**2);
    rect(c,x-r,y+dy,2*r+1,1,ink);
  }
}

// The lamp itself is the cue. A bright face means tap. Closed eyes and
// the shrinking gap in its lower rim mean the grab is already settling.
function lanternFace(c,s,params,end,still) {
  const x=172,y=45;
  const ready=canCatch(s,params), steady=settling(s,params);
  const ink=ready?'#080808':bright;
  rect(c,x-13,y-9,26,18,ready?bright:'#080808');
  // Keep the narrower target inside the same lit face on either pass.
  const band=lanternBand(s,s);
  if(ready && !s.taps && Math.abs(s.angle)<=band) return precisionStar(c,x,y);
  // A gust can carry the lamp away before it swings back. Its eyes
  // open on the approach, but only the real catch window lights it.
  const inward=s.angle*s.angularVelocity<0 && s.tick<1200-calmTicks;
  // Open wider towards the star, then relax without dimming a legal catch.
  let h=ready?6:4;
  if(!still) {
    const angle=Math.abs(s.angle);
    if(!ready) h=inward?2+Math.round(4*clamp((.68-angle)/.38)):2;
    else if(!s.taps) h=inward?6+Math.round(2*clamp((catchBand(s)-angle)/(catchBand(s)-band))):4;
  }
  for(const d of [-1,1]) {
    const eye=x+d*6;
    if(end!=null) path(c,ink,2,[eye-3,y-1,eye,y-4,eye+3,y-1]);
    else if(steady) path(c,ink,2,[eye-3,y-2,eye+3,y-2]);
    else rect(c,eye-2-2*Math.sign(s.angle),y-2-h/2,4,h,ink);
  }
  if(steady || ready || end!=null) path(c,ink,2,[x-4,y+3,x,y+5,x+4,y+3]);
  // A missed grab changes the swing but used to leave the same blank
  // face. A short frown acknowledges it. A new opening always wins.
  else if(s.lastReach && (s.tick-s.lastReach.tick)*s.duration<240*1200)
    path(c,ink,2,[x-4,y+5,x,y+2,x+4,y+5]);
  else rect(c,x-2,y+3,4,2,middle);
  if(end!=null || s.verdict) return;
  if(steady) {
    const t=s.soloAt==null ? clamp(s.calm/.14) : clamp(1-(s.soloAt-s.tick)/soloBeat);
    rect(c,x-12,y+14,24,5,quiet);
    rect(c,x-12,y+14,24*t,5,bright);
  }
}

function duckFan(c,a,b,d,end) {
  rect(c,a-13,b,26,14);
  rect(c,a-9,b-15,18,18);
  rect(c,a-d*4-2,b-11,4,4,'#080808');
  rect(c,a-d*13-5,b-5,10,4);
  rect(c,a-5,b+5,10,2,'#080808');
  for (const foot of [-1,1]) rect(c,a+foot*6-2,b+14,4,2);
  const tip=a-d*(29+4*hop(end,.4,.6));
  path(c,bright,3,[a-d*8,b+8,a-d*23,b+4,tip,b-14]);
  glint(c,tip,b-17,6);
}

// The gust swept the audience to one side. On a still night both fans
// stay for the solo. The light sticks bounce on opposite beats.
function lanternSolo(c,s,end) {
  if (end<.32 || !preciseLantern(s)) return;
  const t=clamp((end-.32)/.46);
  const x=172,y=45;
  circle(c,x-14,y+12,3,'#080808',8);
  circle(c,x-14,y+12,4,bright,3);
  path(c,bright,4,[x-17,y+15,x-27,y+26]);
  for(const d of [-1,1]) {
    if(s.wind && d!==s.wind) continue;
    const a=172+d*110, b=74-20*t-6*hop(end,d<0?.34:.48,.45);
    duckFan(c,a,b,d,end);
    note(c,a+d*13,b-19);
  }
}

export function campaignLantern(spec) {
  const starts=['顺风，脸很快就亮','无风，灯笼自然摆回','风把灯笼吹远了，等它摆回来'];
  const game=defineMarketGame({
    ...spec,
    prompt:'灯笼的脸亮了就点',
    tip:'盯住灯笼，脸一亮就点。错过可以等它摆回来。',
    precisionTip:'脸上出现黑星时，一次扶稳',
    replayVariant:s=>s.launch,
    readyCue:(_p,s)=>canCatch(s,spec.params),
    handsOff:(_p,s)=>settling(s,spec.params),
    retryCue(_p,s) {
      if (s.calm) return null;
      if (Math.abs(s.angle)<=catchBand(s)) return;
      // An early grab changes velocity. Find the next zero from the live
      // pendulum, then let the shared guide verify it on the tick clock.
      const damping=value(spec.params,'damping',1.4)/2;
      const w=Math.sqrt(lanternSpring(s,spec.params)-damping**2);
      const delay=(Math.PI/2+Math.atan((s.angularVelocity/s.angle+damping)/w))/w;
      return {at:s.tick/1200+delay,text:'脸再亮时扶'};
    },
    lessonSteps:s=>[starts[s.launch+1]+'。脸亮了，点一下扶稳。'],
  },{
    ...lanternDamp,
    precise:preciseLantern,
    review:s=>s.taps>1 ? "试试只扶一次" : "试试黑星亮时扶",
    create(random,params) {
      // Keep the centre window generous on the fast approach and leave
      // room for a second crossing and the full settling time on all three.
      const rates=spec.marketSwing || [.81,.16];
      const s=hangingLantern(random,...rates);
      if(spec.campaignTier===1) s.lanternCatch=.35;
      s.startAngle=s.angle;
      const launch=Math.floor(3*random())-1;
      s.launch=spec.marketWind ?? launch;
      s.wind=s.launch && Math.sign(s.angle)*s.launch;
      s.angularVelocity=s.wind*(s.launch<0?3.25:6);
      // First zero of the damped oscillator with nonzero launch velocity.
      const damping=value(params,'damping',1.4)/2;
      const frequency=Math.sqrt(lanternSpring(s,params)-damping**2);
      s.firstPass=(Math.PI/2+Math.atan((s.angularVelocity/s.angle+damping)/frequency))/frequency;
      return s;
    },
    demo:s=>[s.firstPass],
    advance(p,s,params) {
      if(s.soloAt==null || p*1200+1e-7<s.soloAt) {
        lanternDamp.advance(p,s,params);
        // A fresh hold needs all 168 ticks. Never interrupt an existing hold.
        if(!s.verdict && !s.calm && s.soloAt==null && s.tick>1200-calmTicks) s.verdict='lose';
        return;
      }
      lanternDamp.advance((s.soloAt+calmTicks-soloBeat)/1200,s,params);
      s.tick=s.soloAt;
      delete s.soloAt;
    },
    draw(c,p,s,params,end,view) {
      lanternDamp.draw(c,p,s,params,end);
      lanternFace(c,s,params,end,view?.reducedMotion);
      if(end!=null) lanternSolo(c,s,end);
    },
    tap(p,s,params) {
      // Read the approach before the grab reverses or damps the swing.
      s.lastReach={angle:s.angle,angularVelocity:s.angularVelocity,tick:s.tick,calm:s.calm,taps:s.taps,soloAt:s.soloAt,previous:s.lastReach?.tick};
      s.lastApproach=Math.abs(s.angle)<=catchBand(s) ? 'centre' :
        s.angle*s.angularVelocity>0 ? 'away' : 'toward';
      if(spec.campaignTier && s.lastApproach!=='centre') {
        if(s.falseGrab) return 'lose';
        s.falseGrab=true;
      }
      delete s.soloAt;
      lanternDamp.tap(p,s,params);
      if(!s.calm && s.tick+calmTicks<=1200 && lowSwing(s,params)) {
        const forecast={...s};
        lanternDamp.advance((s.tick+calmTicks)/1200,forecast,params);
        if(forecast.verdict==='win') s.soloAt=s.tick+soloBeat;
      }
      return null;
    },
    hint(p,s,params) {
      if (settling(s,params)) return '别再点';
      if (s.tick>1200-calmTicks) return '下次早一摆';
      return canCatch(s,params) ? '现在点一下' : '灯亮就扶';
    },
    retry:s=>s.lastApproach==='away' ? '刚才往外摆，下次脸亮再点。' :
      s.lastApproach==='toward' ? '点早了，下次脸亮再扶。' :
      s.lastApproach==='centre' ? '扶对了，留点时间让它停稳。下次早一趟扶。' :
      '下次第一摆亮了就扶，留时间停稳',
  });
  // Revisit the last reach, then show how the eyes open before the
  // first white face. Only simulate the short approach during playback.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(t<.24 && !view.reducedMotion) {
      const previous=s.lastReach?.previous;
      game.draw(c,p,s.lastReach?{...s,...s.lastReach,lastReach:previous==null?null:{tick:previous},verdict:null,snapped:false}:s,view);
    } else {
      if(lesson?.source!==s) {
        const pose={...s,angle:s.startAngle,angularVelocity:s.wind*(s.launch<0?3.25:6),
          tick:0,taps:0,calm:0,soloAt:null,verdict:null,snapped:false,lastReach:null};
        while(Math.abs(pose.angle)>.58 && pose.tick<1200 && !pose.verdict)
          lanternDamp.advance((pose.tick+1)/1200,pose,spec.params);
        const approach={...pose};
        while(!pose.verdict && pose.tick<1200 && !canCatch(pose,spec.params))
          lanternDamp.advance((pose.tick+1)/1200,pose,spec.params);
        lesson={source:s,pose,approach};
      }
      let pose=lesson.pose;
      if(t<.60 && !view.reducedMotion) {
        pose={...lesson.approach};
        const tick=pose.tick+(lesson.pose.tick-pose.tick)*(t-.24)/.36;
        lanternDamp.advance(tick/1200,pose,spec.params);
      }
      game.draw(c,pose.tick/1200,pose,view);
    }
    if(!view.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}

function capAngle(progress, state, params) {
  return value(params, 'angleStart', -0.18) + value(params, 'angleSpan', -0.5) * clamp(progress / state.sweep) + state.aimOffset;
}

const trailStride=22;
function moveCap(state, params, dt) {
  const oldDistance = (state.x - 174) * 42 - (state.y - 15) * 20;
  state.vy += value(params, 'gravity', 300) * dt;
  state.x += state.vx * dt;
  state.y += state.vy * dt;
  const distance = (state.x - 174) * 42 - (state.y - 15) * 20;
  if (!state.bounced && oldDistance < 0 && distance >= 0 && state.y >= 13 && state.y <= 59) {
    const length = Math.hypot(42, 20);
    const nx = 42 / length, ny = -20 / length;
    const dot = state.vx * nx + state.vy * ny;
    state.vx = (state.vx - 2 * dot * nx) * 0.86;
    state.vy = (state.vy - 2 * dot * ny) * 0.86;
    state.bounced = true;
    if (state.launchedAt!=null && state.trail) state.impact={tick:state.tick+1,x:state.x,y:state.y};
  }
  if (state.trail && state.tick % trailStride === 0) {
    state.trail.push([state.x, state.y]);
    if (state.trail.length > 7) state.trail.shift();
  }
  if (state.y >= 72 && state.vy > 0) {
    state.verdict = state.bounced && Math.abs(state.x - state.bucketX) <= value(params, 'bucketWidth', 42) / 2 ? 'win' : 'lose';
  } else if (state.x < 2 || state.x > 341 || state.y < -8) state.verdict = 'lose';
}

function capPreview(progress, state, params, drawTrail = true, limit = 1200) {
  const ghost = { ...state, trail: null };
  capRicochet.tap(progress, ghost, params);
  const points = [];
  for (let tick = Math.floor(progress * 1200 + 1e-7); tick < limit && !ghost.verdict; tick++) {
    moveCap(ghost, params, 1 / 1200);
    if (drawTrail && tick % 34 === 0 && ghost.y > 1) points.push([ghost.x, ghost.y]);
  }
  return { points, lands: ghost.verdict === 'win', landingX: ghost.x,
    returned:ghost.bounced && ghost.y>=72 };
}

const parkedCap=()=>({x:52,y:65,vx:0,vy:0,launched:false,bounced:false,trail:[]});
const capRicochet = {
  review: s => s.x<s.bucketX ? '落在桶心左边' : '落在桶心右边',
  precise: s => Math.abs(s.x - s.bucketX) <= 9,
  retry: s => s.reason === 'flight-timeout' ? '没赶上落桶，下次早点弹'
    : s.bounced ? '看反弹虚线，落在桶口再弹' : '等虚线碰板折回桶里再点',
  demo(s, params) {
    // Within the board's reflecting arc, later launches land farther left.
    // Use the same preview as the player, including discrete collision ticks.
    let low = s.sweep * 0.28, high = s.sweep * 0.68;
    for (let i = 0; i < 7; i++) {
      const p = (low + high) / 2;
      if (capPreview(p, s, params, false).landingX > s.bucketX) low = p;
      else high = p;
    }
    // A centred shot can run out of flight ticks just before reaching the
    // bucket. Keep it when possible, otherwise find a nearby precise shot
    // with room to react on both sides of the cue.
    const center = (low + high) / 2, margin = 150 / s.duration;
    for (let ms = 0; ms <= 200; ms += 20) {
      const at = center - ms / s.duration;
      if (at < margin) break;
      const shot = capPreview(at,s,params,false);
      if (shot.lands && Math.abs(shot.landingX - s.bucketX) <= 9 &&
          capPreview(at + margin,s,params,false).lands &&
          capPreview(at - margin,s,params,false).lands) return [at];
    }
    return [center];
  },
  hint: (p, state, params) => state.launched ? '看瓶盖反弹' : capPreview(p, state, params, false).lands ? '桶口亮了，弹！' : '等虚线折回桶里',
  create(random, params) {
    return { bucketX: value(params, 'bucketX', 145) + Math.round((random() - 0.5) * 32),
      sweep: 0.39 + random() * 0.13, ...parkedCap(), aimOffset: (random() - 0.5) * 0.018 };
  },
  advance(progress, state, params) {
    advanceTicks(state, progress, dt => {
      if (!state.launched) return;
      moveCap(state, params, dt);
    });
    if (state.launched && state.tick === 1200 && !state.verdict) state.reason = 'flight-timeout';
  },
  tap(progress, state, params) {
    if (state.launched) return null;
    const angle = capAngle(progress, state, params);
    state.vx = Math.cos(angle) * value(params, 'speed', 350);
    state.vy = Math.sin(angle) * value(params, 'speed', 350);
    state.launched = true;
    return null;
  },
  timeout: () => false,
  miss(ctx, t, s, params) {
    // The empty bucket looks towards the actual miss. Keep the mouth
    // open: a solid line there would falsely indicate a successful shot.
    const x = s.bucketX, half = value(params,'bucketWidth',42)/2;
    const gaze = Math.sign(s.x-x)*2;
    for (const d of [-1,1]) {
      const edge = x+d*half;
      const lift = 7*hop(t);
      path(ctx,bright,2,[edge+d*9,59-lift,edge,63-lift,edge,53-lift]);
      rect(ctx,x+d*7+gaze-1,68,3,2+3*clamp(t*3));
    }
    path(ctx,bright,2,[x-4,73,x,71,x+4,73]);
  },
  draw(ctx, progress, state, params, end, view, previewShot) {
    const target = state.bucketX, half = value(params, 'bucketWidth', 42) / 2;
    path(ctx, middle, 2, [target - half, 64, target - half + 5, 79, target + half - 5, 79, target + half, 64]);
    if (!previewShot && (end == null || end < 0.25)) rect(ctx, target - 6, 76, 12, 3, bright);
    // While aiming, leave the strongest contrast to the bucket. Once
    // released, follow the real cap and its bounce.
    const ink=previewShot || state.launchedAt!=null ? middle : bright;
    const fans=end>=.48 && state.fanWind!=null;
    if(fans) {
      for(const d of [-1,1]) if(!state.fanWind || d===state.fanWind) {
        duckFan(ctx,target+d*67,63-9*hop(end,.48,.45),d,end);
      }
    } else {
      // Each prop recedes as soon as the cap has left it.
      const released=state.launchedAt!=null;
      path(ctx, released && state.bounced ? quiet : ink, 4, [174, 15, 194, 57]);
      path(ctx, quiet, 1, [181, 14, 201, 56]);
      const angle = capAngle(state.launchedAt ?? progress, state, params);
      path(ctx, released ? quiet : ink, 6, [43, 69, 52 + Math.cos(angle) * 25, 65 + Math.sin(angle) * 25]);
    }
    if (!state.launched) {
      const preview = previewShot || capPreview(progress, state, params);
      for (const [x, y] of preview.points) rect(ctx, x - 1, y - 1, 3, 3, previewShot ? quiet : preview.lands ? bright : middle);
      if (preview.lands) path(ctx, bright, 3, [target - half, 64, target + half, 64]);
    }
    const trail = end == null ? state.trail : state.trail.slice(0,Math.ceil(state.trail.length*clamp(1-4*end)));
    if (state.launchedAt!=null && !state.verdict && trail.length) capWake(ctx,state,view);
    else for (const [x, y] of trail) circle(ctx, x, y, 1, quiet, 1);
    if (end != null) {
      // The bucket catches the cap a second time, as a tiny hat. Start at
      // the real point of contact, even for a shot that clipped the rim.
      const land = clamp(end / 0.72);
      const x = state.x + (target - state.x) * land;
      const y = state.y + (58 - state.y) * land - 31 * hop(end,0,0.72) - 4 * hop(end,0.72,0.22);
      const brim = 13 * clamp((end - 0.35) / 0.37);
      circle(ctx,x,y,4,bright);
      if (brim > 1) path(ctx,bright,3,[x-brim,y+5,x+brim,y+5]);
      if (end < 0.25) return;
      for (const d of [-1, 1]) {
        const eye = target + d*7;
        if (end < 0.72) rect(ctx,eye+(x-target)*0.18-1,65,3,4);
        else path(ctx,bright,2,[eye-3,68,eye,65,eye+3,68]);
        const hand = target+d*(half+12);
        const lift = 12*clamp((end-0.5)/0.22) + 7*hop(end,0.72,0.23);
        path(ctx,bright,2,[target+d*(half-2),71,hand,75-lift,hand+4*d,70-lift]);
        if (end >= 0.72 && (!fans || (state.fanWind && d!==state.fanWind))) glint(ctx,target+d*22,47,4+3*hop(end,0.72,0.28));
      }
      path(ctx,bright,2,[target-5,72,target,75,target+5,72]);
      return;
    }
    circle(ctx, state.x, state.y, 4, previewShot?middle:bright);
    if (state.verdict === 'win') check(ctx, target, 42);
  },
};

// The trail samples every 22 ticks. Insert the real collision between
// samples, so the streak reaches the board even on a slow display.
function capWake(c,s,view) {
  const hit=s.impact, trail=s.trail;
  const first=s.tick-(s.tick-1)%trailStride-trailStride*(trail.length-1);
  let from=trail[0];
  for(let i=1;i<=trail.length;i++) {
    const to=trail[i] || [s.x,s.y], tick=first+trailStride*(i-1);
    const ink=i>trail.length-2?bright:i>trail.length-5?middle:quiet;
    if(hit && hit.tick>tick && hit.tick<=tick+trailStride) {
      path(c,ink,2,[...from,hit.x,hit.y,...to]);
    } else path(c,ink,2,[...from,...to]);
    from=to;
  }
  if(!hit || s.tick-hit.tick>=148) return;
  const t=view?.reducedMotion ? 0 : (s.tick-hit.tick)/148;
  const x=hit.x+12+6*t, y=hit.y;
  for(const d of [-1,0,1]) path(c,bright,2,[x,y+d*4,x+(1-t)*(d?7:12),y+d*(10-6*t)]);
}

// When the sweep locks, every later first-pass launch is the same path
// with fewer flight ticks. Rewind only if even that longest path misses.
// Both sweeps keep the original aim speed and replay the same flight in
// sixfold time. The preview and the live shot share the remaining ticks.
const capAgain=(p,s)=>s.restart!=null && p>=s.restart;
const capAim=(p,s)=>capAgain(p,s)?p-s.restart:p;
const flightTick=p=>Math.floor(clamp(p)*1200+1e-7);
const capClock=(p,at,s)=>capAim(at,s)+6*(p-at);
function marketShot(p,s,params,trail) {
  const aim=capAim(p,s);
  const limit=flightTick(capClock(1,p,s));
  return capPreview(aim,s,params,trail,limit);
}

// Keep the player's eyes on the real bucket. The lip brightens on the
// same frame as the audio cue. The star belongs to that same opening.
// The bucket reaches up as the landing comes within range. Only its
// mouth turns white, and only while the simulated shot actually lands.
function bucketHands(c,x,lift,ink) {
  for(const d of [-1,1]) {
    const y=76-14*lift;
    path(c,ink,2,[x+d*18,72,x+d*27,y,x+d*30,y-4]);
  }
}

function bucketAim(c,s,shot,params,still) {
  const x=s.bucketX;
  if(s.bucketStand) {
    // The second stall's taller handle distinguishes it before the
    // bucket is even ready. The floor and catch geometry stay the same.
    path(c,quiet,2,[x-18,58,x-23,50,x-18,44,x+18,44,x+23,50,x+18,58]);
  }
  if(!shot.lands) {
    // The cap sweeps in from the right. Wake the bucket just before
    // the catch, never for a timeout or a shot that missed the board.
    const gap=shot.landingX-x-value(params,'bucketWidth',42)/2;
    const wake=!still && shot.returned && gap>0 ? clamp(1-gap/20) : 0;
    bucketHands(c,x,wake,quiet);
    const h=2+Math.round(6*wake), w=7-Math.round(3*wake);
    for(const d of [-1,1]) rect(c,x+d*7-Math.floor(w/2),73-h,w,h,middle);
    return;
  }
  bucketHands(c,x,1,middle);
  rect(c,x-15,66,30,13,bright);
  // Read the sweep inside the bucket. Right of centre there is still
  // time to wait for the star. Left of centre this is a last ordinary catch.
  const dx=shot.landingX-x, ink='#080808';
  if(Math.abs(dx)<=9) precisionStar(c,x,72,true);
  else {
    // Size encodes distance at this exact position, including a frozen
    // correction. No animation clock or extra moving marker is needed.
    const offset=Math.round(dx*.5), distance=Math.abs(offset);
    const r=distance<=6?2.25:distance<=8?1.875:1.5;
    circle(c,x+offset,72,r,ink,2*r);
  }
}

function crown(c,x,y,t,width) {
  path(c,bright,width,[x-13,y-16*t,x-11,y,x+11,y,x+13,y-16*t,
    x+6,y-9*t,x,y-20*t,x-6,y-9*t,x-13,y-16*t]);
}

// Follow the real rebound into the trick. The bucket widens into a
// magician's hat, then two ears push the original bottle cap back up.
function rabbitBucket(c,s,t) {
  const x=s.bucketX, dark='#080808';
  const open=clamp((t-.23)/.29), pop=clamp((t-.53)/.34);
  const up=pop+hop(pop,0,1)*.18;
  const rim=64-12*open, w=21+5*open;
  if(t>=.48 && s.fanWind!=null) {
    for(const d of [-1,1]) if(!s.fanWind || d===s.fanWind)
      duckFan(c,x+d*73,63-9*hop(t,.48,.45),d,t);
  }
  // Hide the rabbit below the brim without a clip or a sprite sheet.
  const y=rim+17-34*up;
  if(pop) {
    for(const d of [-1,1]) {
      const a=x+d*9, b=x+d*(13+6*hop(pop,0,1));
      path(c,bright,10,[a,y-9,b,y-24]);
      circle(c,b,y-24,2.5,bright,5);
      path(c,dark,3,[a,y-11,b,y-23]);
    }
    circle(c,x,y,8,bright,16);
    rect(c,x-13,y,26,17);
    for(const d of [-1,1]) {
      const a=x+d*7;
      if(pop<.64) rect(c,a-2,y-6,4,6,dark);
      else path(c,dark,2.5,[a-3,y-2,a,y-5,a+3,y-2]);
      path(c,dark,2,[x,y+3,x+d*3,y+6,x+d*6,y+4]);
    }
    rect(c,x-2,y+1,4,3,dark);
    rect(c,x-23,rim,46,88-rim,dark);
  }
  path(c,bright,3,[x-w,rim,x-17,79,x+17,79,x+w,rim]);
  path(c,bright,4,[x-w-5*open,rim,x+w+5*open,rim]);
  if(open>.5) {
    rect(c,x-18,68,36,4,middle);
    for(const d of [-1,1]) path(c,bright,4,[x+d*8,66,x+d*8,74,x,70,x+d*8,66]);
    rect(c,x-2,68,4,5,bright);
  }
  if(pop>.45) for(const d of [-1,1]) {
    const paw=x+d*13;
    circle(c,paw,rim,3,dark,5);
    circle(c,paw,rim,2,bright,4);
  }
  const land=clamp(t/.72), settle=clamp((t-.29)/.24);
  const a=x+(s.x-x)*(1-land)*(1-settle);
  const bounce=s.y+(58-s.y)*land-31*hop(t,0,.72);
  const b=bounce+(rim-5-bounce)*settle-28*up;
  if(pop) {
    rect(c,a-7,b-4,14,8,dark);
    path(c,dark,6,[a-8,b+4,a+8,b+4]);
  }
  circle(c,a,b,4,bright);
  path(c,bright,3,[a-7*open,b+4,a+7*open,b+4]);
}

// The cap becomes the jewel in a crown, with a star for each sweep.
function crownBucket(c,s,end) {
  if(end<.58 || !capRicochet.precise(s)) return;
  const t=clamp((end-.58)/.32), x=s.bucketX;
  const y=53-7*hop(end,.58,.32);
  crown(c,x,y,t,3);
  const pair=capAgain(s.launchedAt,s);
  if(pair) glint(c,x-10,22,6*t);
  glint(c,x+(pair?10:0),22,6*t);
}

export function campaignCap(spec) {
  // Until launch the layout is fixed. Share one trajectory between the
  // hint, sound and drawing for this frame, outside snapshots and replays.
  let last;
  function forecast(p,s) {
    if (last?.state!==s || last.p!==p || last.verdict!==s.verdict) {
      last={state:s,p,verdict:s.verdict,shot:marketShot(p,s,spec.params,true)};
    }
    return last.shot;
  }
  // Search outwards from a playable shot. A bounce can round to either
  // tick near the rim, so keep slack beyond the last opening on both runs.
  function lastCatch(s,params,start,end) {
    let low=start+capRicochet.demo(s,params)[0], high=end;
    if(!marketShot(low,s,params,false).lands) return end;
    for(let i=0;i<9;i++) {
      const mid=(low+high)/2;
      if(marketShot(mid,s,params,false).lands) low=mid;
      else high=mid;
    }
    return high;
  }
  let closing;
  function missed(p,s,params) {
    if(!capAgain(p,s) || s.launched || s.verdict) return false;
    if(closing?.state!==s) {
      closing={state:s,at:lastCatch(s,params,s.restart,1)+.012};
    }
    return p>=closing.at && !forecast(p,s).lands;
  }
  const game=defineMarketGame({
    ...spec,
    readyCue:(p,s)=>!s.launched && forecast(p,s).lands,
    handsOff:(_p,s)=>s.launched,
    winProgress:s=>s.launchedAt+Math.max(0,(s.tick/1200-capAim(s.launchedAt,s))/6),
    prompt:'看桶口，亮了就弹',
    precisionTip:'桶里亮星时弹',
    tip:'桶亮就能弹。想拿精准章，等黑点变星。错过可以等第二趟。',
    replayVariant:s=>Math.floor((s.bucketX-129)/11),
    retryCue(p,s) {
      if(s.launched || s.restart==null) return null;
      // A slow frame can skip the entire dark beat between sweeps.
      if(p<s.restart && marketShot(p,s,spec.params,false).lands) return;
      const at=s.restart+capRicochet.demo(s,spec.params)[0];
      return p>=at?null:{at,text:p<s.restart?'等第二趟，亮星再弹':'第二趟，亮星再弹'};
    },
  },{
    ...capRicochet,
    create(random,params,profile) {
      const s=capRicochet.create(random,params);
      s.duration=profile.duration || spec.duration;
      if(spec.marketBucketSweep) s.sweep+=spec.marketBucketSweep;
      if(spec.marketBucketStand) s.bucketStand=true;
      // Leave a dark beat after the first rim, then repeat at the same
      // speed. A scoring locked angle must stay playable to the deadline.
      s.restart=capPreview(s.sweep,s,params,false).lands?null:
        Math.min(s.sweep,lastCatch(s,params,0,s.sweep)+220/s.duration);
      return s;
    },
    busy:s=>s.launched,
    hint(p,s,params) {
      if(s.launched) return '等桶接住';
      if(s.verdict==='lose') return '错过了，下次亮了就弹';
      const shot=forecast(p,s);
      if(shot.lands) return Math.abs(shot.landingX-s.bucketX)<=9?'亮星，现在弹！':'现在弹！';
      if(s.restart!=null && p<s.restart && p>s.restart-.06) return '等下一趟';
      return '桶亮就弹';
    },
    retry(s) {
      if(!s.launched) return '下次桶口亮了就弹，不必等星星';
      if(s.reason==='flight-timeout') return '没赶上落桶，下次早点弹';
      if(s.bounced && s.y>=72) return s.x>s.bucketX?'落在右边了，稍晚一点弹':'落在左边了，稍早一点弹';
      return '盯住桶口，亮白再弹';
    },
    tap(p,s,params) {
      if(s.launched) return null;
      s.launchedAt=p;
      const aim=capAim(p,s);
      s.tick=flightTick(aim);
      return capRicochet.tap(aim,s,params);
    },
    advance(p,s,params) {
      const at=s.launchedAt;
      const clock=s.launched?capClock(p,at,s):p;
      capRicochet.advance(clock,s,params);
      if(missed(p,s,params)) s.verdict='lose';
      if(s.launched && (s.tick===1200 || p>=1) && !s.verdict) {
        s.reason='flight-timeout';
        s.verdict='lose';
      }
    },
    draw(c,p,s,params,end,view) {
      const aim=capAim(s.launchedAt??p,s);
      const shot=s.launched?null:forecast(p,s);
      c.save();
      c.translate(172-s.bucketX,0);
      if(end!=null && view?.reducedMotion) end=1;
      if(end>=.23 && !capRicochet.precise(s)) {
        rabbitBucket(c,s,end);
        c.restore();
        return;
      }
      capRicochet.draw(c,aim,s.launched?{...s,launchedAt:aim}:s,params,end,view,shot);
      if(shot && end==null) bucketAim(c,s,shot,params,view?.reducedMotion);
      if(s.launched && !s.verdict && end==null) {
        // Let the bucket follow the cap into its hat trick. Keep the
        // mouth dark after release so it cannot signal another press.
        const gaze=view?.reducedMotion?0:4*Math.max(-1,Math.min(1,(s.x-s.bucketX)/38));
        for(const d of [-1,1]) rect(c,s.bucketX+gaze+d*6-1,66,3,5,bright);
      }
      if(end!=null) crownBucket(c,s,end);
      c.restore();
    },
    miss(c,_t,s) {
      // A skipped shot already has sleeping eyes. Only a real launch
      // earns a glance towards the miss, inside the centred bucket.
      if(!s.launched) return;
      const gaze=Math.sign(s.x-s.bucketX)*3;
      for(const d of [-1,1]) rect(c,171+gaze+d*6,66,3,5,bright);
      path(c,bright,2,[168,75,172,73,176,75]);
    },
  });
  // Hold the real miss, then show the same bucket at a playable opening.
  // Prefer an ordinary catch so the star never looks mandatory. Calculate
  // once per attempt, even when a paused result is repainted many times.
  let lesson;
  return {...game,outcome(c,t,s,hit,p,view) {
    if(hit) return game.outcome(c,t,s,true,p,view);
    if(t<.38 && !view?.reducedMotion) return game.outcome(c,t/.38,s,false,p,view);
    if(lesson?.source!==s) {
      const pose={...s,...parkedCap(),verdict:null,launchedAt:null};
      let [at]=game.demo(pose), before=0;
      for(let i=0;i<6;i++) {
        const mid=(before+at)/2, shot=marketShot(mid,pose,spec.params,false);
        if(!shot.lands) before=mid;
        else {
          at=mid;
          if(Math.abs(shot.landingX-s.bucketX)>9) break;
        }
      }
      lesson={source:s,pose,at};
    }
    game.draw(c,lesson.at,lesson.pose,view);
    if(!view?.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}

const grillFlip = {
  review: s => s.taps>1 ? '试试只翻一次' : '下次刚熟就翻',
  precise: (s, params) => s.taps === 1 && Math.max(...s.heat) <= value(params, 'ready', 0.86) + 0.18,
  retry: s => s.burnt ? '烤焦了，勾一亮就翻面' : '两面都要熟，打勾再翻',
  demo: (state, params) => [(value(params, 'ready', 0.86) + 0.10) / (value(params, 'heatRate', 2.6) * state.rate)],
  hint(_p, state, params) {
    const ready = value(params, 'ready', 0.86);
    if (state.heat[state.side] >= ready) return '熟了！点一下翻面';
    return state.heat[1 - state.side] >= ready ? '等另一面烤熟' : '等这一面打勾再翻';
  },
  create(random) {
    return { side: 0, heat: [0, 0], rate: 0.88 + random() * 0.40, burnt: false };
  },
  advance(progress, state, params) {
    advanceTicks(state, progress, dt => {
      state.heat[state.side] += dt * value(params, 'heatRate', 2.6) * state.rate;
      if (state.heat.some(heat => heat > value(params, 'burn', 1.45))) { state.burnt = true; state.verdict = 'lose'; }
      else if (state.heat.every(heat => heat >= value(params, 'ready', 0.86))) state.verdict = 'win';
    });
  },
  tap(progress, state) { state.side = 1 - state.side; state.flippedAt = progress; return null; },
  timeout: () => false,
  miss(ctx, t, s, params, p) {
    // Charcoal faces cough in sequence. Leave the heat gauges intact
    // and frame the tick the player needed to react to on the burnt side.
    const turn = clamp((p-(s.flippedAt??-1))/0.08);
    const y = 34-12*Math.sin(turn*Math.PI);
    const ready = value(params,'ready',0.86);
    for (let i=0; i<4 && s.burnt; i++) {
      const x = 149+35*i, u = clamp((t-i*0.1)/0.6);
      if (u<=0 || y<30) continue;
      for (const d of [-1,1]) path(ctx,bright,2,[x+8*d,y-5,x+4*d,y-2,x+8*d,y]);
      box(ctx,x-2,y+3,4,2+4*hop(u),bright,1);
      const h = y-15-13*u;
      path(ctx,middle,2,[x,h+4,x+3,h,x-2,h-4,x+2,h-8]);
    }
    const row = 21+32*s.side;
    if (s.heat[s.side]>=ready) {
      const r = 11+3*hop(t);
      box(ctx,108-r,row-r,2*r,2*r,bright,2);
    } else {
      const x = 90+9*hop(t)-4*t;
      path(ctx,bright,2,[x-5,row+18,x,row+12,x+5,row+18]);
    }
  },
  draw(ctx, progress, state, params, end) {
    const ready = value(params, 'ready', 0.86);
    const turn = clamp((progress - (state.flippedAt ?? -1)) / 0.08);
    const y = 34 - 12 * Math.sin(turn * Math.PI) - (end == null ? 0 : 7 * hop(end));
    const half = 13 - 10 * Math.sin(turn * Math.PI);
    for (let side = 0; side < 2; side++) {
      const row = 21 + side * 32;
      if (end == null && side === state.side) arrow(ctx, 26, row);
      box(ctx, 42, row - 8, 51, 16, side === state.side ? bright : middle);
      rect(ctx, 45, row - 5, clamp(state.heat[side] / ready) * 45, 10);
      if (state.heat[side] >= ready) {
        check(ctx, 108, row);
        if (side === state.side && state.heat[side] <= ready + 0.18) glint(ctx,108,row-13,5);
        // Once cooked, the shrinking underline is the time left before charring.
        const margin = (value(params, 'burn', 1.45) - state.heat[side]) / (value(params, 'burn', 1.45) - ready);
        rect(ctx, 42, row + 11, 51 * clamp(margin), 3);
      }
    }
    path(ctx, middle, 5, [127, y, 309, y]);
    for (let i = 0; i < 4; i++) {
      const x = 149 + 35 * i;
      rect(ctx, x - 14, y - half, 28, 2 * half, state.burnt ? '#111111' : middle);
      box(ctx, x - 14, y - half, 28, 2 * half, bright);
      for (let mark = 0; mark < Math.min(3, Math.floor(3 * state.heat[state.side] / ready)); mark++) {
        path(ctx, '#111111', 3, [x - 6 + mark * 7, y - half + 2, x - 10 + mark * 7, y + half - 2]);
      }
      if (end != null && end > i * 0.13) {
        // Each grilled cube wakes up as the skewer lifts.
        rect(ctx, x - 12, y - 8, 24, 16, '#111111');
        for (const d of [-1, 1]) rect(ctx, x + d * 6 - 1, y - 5, 3, 4);
        path(ctx, bright, 2, [x - 4, y + 2, x, y + 5, x + 4, y + 2]);
        glint(ctx, x, y - 20, 3 + 3 * hop(end, i * 0.13, 0.4));
      }
      const h = 55 - (state.rate - 0.88) * 21 + 2 * Math.sin(progress * 50 + i);
      path(ctx, bright, 2, [x - 10, 68, x - 12, 59, x - 5, 62, x, h, x + 5, 61, x + 10, 57, x + 9, 68]);
    }
    path(ctx, middle, 4, [128, 67, 135, 76, 272, 76, 279, 67]);
    if (end != null) check(ctx, 310, 55);
    else if (state.burnt) path(ctx, quiet, 3, [201, 24, 196, 17, 203, 10, 198, 3]);
    else if (state.heat[state.side] >= ready) {
      path(ctx, bright, 3, [293, 18, 311, 18, 321, 30, 321, 42, 309, 53, 294, 53, 302, 45, 294, 53, 302, 61]);
    }
  },
};

// A quick sear, an even fire, or coals that catch slowly. All three settle
// to the same low flame at the check, keeping the reaction window fair.
const grillFires = [[1.95,1.58],[1,.9],[.51,.83]];
const holdingFire = .86;
function grillRate(s,ready) {
  if (s.heat[s.side]>=ready) return holdingFire;
  // Only shorten the hands-off finish. A return to the cooked face
  // restores the original holding rate and its full remaining margin.
  if (s.heat[1-s.side]>=ready) return 2.95;
  if (s.side===1) return 1.92;
  return grillFires[s.fire][s.heat[0]<ready/2 ? 0 : 1]*s.draft;
}

// Follow the same face that inherits the bucket crown. Its eyes widen
// before the turn, its mouth holds the precision star, then it smiles.
function drawSkewer(c,p,s,params,end,view) {
  if (end!=null) return grillParade(c,s,view?.reducedMotion?1:end,grillFlip.precise(s,params));
  const ready=value(params,'ready',.86), heat=s.heat[s.side], flip=heat>=ready;
  const rest=s.heat[1-s.side]>=ready, dark='#111111';
  const turn=flip || view?.reducedMotion ? 0 : Math.sin(Math.PI*clamp((p-(s.flippedAt??-1))/.08));
  const y=36-11*turn, half=16-6*turn;
  const danger=clamp((heat-ready)/(value(params,'burn',1.45)-ready));
  const rate=grillRate(s,ready), fire=clamp((rate-.45)/1.5);
  // In the last half of cooking each fire has a steady rate. Blush
  // for the same lead-in on every fire, including a rescued early turn.
  const left=(ready-heat)*s.duration/(rate*value(params,'heatRate',2.6));
  path(c,middle,5,[76,y,273,y]);
  path(c,middle,4,[87,73,96,81,248,81,257,73]);
  for(let i=0;i<4;i++) {
    const x=112+40*i, wave=view?.reducedMotion?0:Math.sin(p*55+i*2);
    const h=s.burnt?4:7+12*Math.max(fire,danger)+wave;
    path(c,quiet,2,[x-11,73,x-10,73-h*.55,x-4,73-h*.36,
      x+wave*2,73-h,x+5,73-h*.4,x+10,73-h*.65,x+10,73]);
    const lead=i===1, lit=lead && flip && !s.burnt;
    const edge=lead?bright:quiet, face=lit?dark:edge;
    rect(c,x-17,y-half,34,2*half,lit?bright:dark);
    box(c,x-17,y-half,34,2*half,edge,lead?3:2);
    if (s.burnt) continue;
    const awake=heat>=ready*(i+1)/5;
    for(const d of [-1,1]) {
      const eye=x+d*7;
      if (lit && s.returnedCooked) path(c,face,3,[eye+3*d,y-10,eye-3*d,y-6,eye+3*d,y-2]);
      else if (rest && awake) path(c,face,2,[eye-3,y-3,eye,y-6,eye+3,y-3]);
      else if (awake) {
        const h=lead && !rest ? 3+5*clamp((heat/ready-.4)/.6) : 5;
        rect(c,eye-2,y-2-h,4,h,face);
      } else rect(c,eye-3,y-4,6,2,edge);
    }
    if(lead && !rest && !flip && heat>=ready/2 && left<=390) {
      for(const d of [-1,1]) {
        const cheek=x+10*d;
        path(c,bright,2,[cheek-2,y+5,cheek,y+1]);
        if(left<=190) path(c,bright,2,[cheek+1,y+5,cheek+3,y+1]);
      }
    }
    if(lead && s.steamDecoy && !rest && left>390 && left<950) {
      const a=view?.reducedMotion?0:4*hop((950-left)/560,0,1);
      path(c,middle,2,[x-6,y-half-3-a,x-10,y-half-8-a,x-6,y-half-13-a]);
      path(c,middle,2,[x+6,y-half-3-a,x+2,y-half-8-a,x+6,y-half-13-a]);
    }
    if (rest) path(c,face,2,[x-5,y+2,x,y+6,x+5,y+2]);
    else if (lit && !s.taps && !s.verdict && heat<=ready+.18) {
      // The mouth closes as the precise window runs out. Keep the
      // horizontal tips readable until the ordinary square mouth takes over.
      const height=view?.reducedMotion ? 6 : 8-Math.round(4*clamp((heat-ready)/.18));
      marketStar(c,x,y+6,dark,height);
    }
    else if (flip) {
      rect(c,x-5,y+1,10,8,face);
      // After the star the mouth still invites a normal flip. A single
      // bead runs down the same cheek as the burnt limit approaches.
      if(lead && danger>.38) {
        const v=y+(view?.reducedMotion?5:Math.round(10*(danger-.38)));
        path(c,dark,2,[x+11,v,x+9,v+4,x+13,v+4,x+11,v]);
      }
    }
    else rect(c,x-3,y+4,6,2,edge);
  }
}

// The ordinary skewer bends into a skipping rope. Both outside pieces
// turn it together. Hold the last jump with daylight under all eight feet.
function skippingStick(c,t) {
  const turn=clamp((t-.43)/.43), swing=hop(turn,0,1);
  const y=48-7*swing, bend=-31+69*turn;
  const rope=[];
  for(let i=-12;i<=12;i++) {
    const u=i/12;
    rope.push(172+98*u,y+bend*Math.sqrt(1-u*u));
  }
  path(c,bright,3,rope);
  for(const d of [-1,1]) {
    const hand=172+d*98;
    path(c,middle,3,[172+d*70,44,hand,y]);
    path(c,bright,5,[hand,y,hand+5*d,y-6]);
    if(turn>.65) path(c,middle,2,[hand+d*7,y+10,hand+d*3,y+17,hand-d*4,y+23]);
  }
}

// The four pieces slip off the skewer in a wave. The fire the player
// watched determines the costume: shades, curled moustaches or sleep caps.
function grillParade(ctx,s,t,precise) {
  const dark='#111111', lift=clamp(t/.45);
  // Make room under the lifted bar for the bucket king's crown.
  const settle=s.crownStars?clamp((t-.65)/.22):0;
  const drop=8*settle;
  const skip=!precise && t>=.43;
  const jump=skip?clamp((t-.64)/.23):0;
  if(skip) skippingStick(ctx,t);
  else path(ctx,middle,4,[87,73+drop,96,81+drop,248,81+drop,257,73+drop]);
  const stick=76+197*lift;
  if (!skip && stick<272) path(ctx,middle,5,[stick,36,273,36]);
  // The skewer comes back as a barbell. A hotter fire earns heavier
  // plates. Lift behind the faces so the costumes stay readable.
  const press=precise && t>=.58 ? clamp((t-.62)/.28) : null;
  const bar=press==null ? 0 : 70-57*press-5*hop(press,.45,.55);
  if (press!=null) {
    path(ctx,bright,3,[78,bar,266,bar]);
    for (const d of [-1,1]) for (let j=0;j<3-s.fire;j++) {
      const h=20-4*j;
      rect(ctx,(d<0?96:248)+d*6*j-2,bar-h/2,4,h);
    }
  }
  for (let i=0;i<4;i++) {
    const x=112+40*i, u=clamp((t-i*.11)/.48), bounce=4*u*(1-u);
    const y=34+drop+12*u-11*bounce+(precise?4*hop(t,.51,.27):4*hop(t,.5,.21)-12*jump-3*hop(jump,0,1));
    if (press!=null) for (const d of [-1,1]) {
      const hand=x+d*(15-(i===1 && s.crownStars?0:6)*press);
      path(ctx,bright,2,[x+d*13,y+3,x+d*16,(bar+y)/2,hand,bar]);
      rect(ctx,hand-2,bar-3,4,6);
    }
    if (u>0) for (const d of [-1,1]) {
      const foot=x+d*6;
      if(jump) {
        const kick=(i%2?1:-1)*d, heel=foot+d*3*jump, h=y+21-2*kick*jump;
        path(ctx,bright,3,[foot,y+12,heel,h,heel+d*5,h-2*jump]);
      } else path(ctx,bright,2,[foot,y+13,foot+d*3*bounce,y+20,foot+d*(4+3*bounce),y+20]);
    }
    const face=skip?dark:bright;
    rect(ctx,x-14,y-13,28,26,skip?bright:dark);
    box(ctx,x-14,y-13,28,26,bright,2);
    if (!u) {
      for (let j=0;j<3;j++) path(ctx,middle,3,[x-6+j*7,y-10,x-10+j*7,y+10]);
      continue;
    }
    for (const d of [-1,1]) {
      const eye=x+6*d;
      if (s.fire===0) {
        rect(ctx,eye-5,y-7,10,7,face);
        path(ctx,skip?bright:dark,1.5,[eye-2,y-2,eye+1,y-5]);
      } else if (s.fire===1) {
        rect(ctx,eye-1,y-8,3,4,face);
        path(ctx,face,3,[x,y+1,x+d*5,y+4,x+d*9,y+2,x+d*9,y]);
      } else path(ctx,face,2,[eye-3,y-3,eye,y-1,eye+3,y-3]);
    }
    if(skip) {
      // Grill marks become little stripes on the rising dancers.
      for(const dx of [-12,-8]) path(ctx,quiet,2,[x+dx,y+10,x+dx+2,y+7]);
      if(s.fire===1) for(const d of [-1,1])
        path(ctx,dark,3,[x+d*3,y+2,x+d*9,y+3,x+d*12,y-jump*3,x+d*10,y-1-jump*3]);
    }
    if (s.fire===0) path(ctx,face,2,[x-14,y-7,x+14,y-7]);
    if (i===1 && s.crownStars && t>=.89) {
      crown(ctx,x,y-14,.58,2);
      const pair=s.crownStars===2;
      if(pair) glint(ctx,x-7,y-32,4);
      glint(ctx,x+(pair?7:0),y-32,4);
    } else if (s.fire===2) {
      path(ctx,bright,2,[x-12,y-14,x-5,y-22,x+8,y-22,x+13,y-16,x+5,y-18,x+7,y-14]);
      rect(ctx,x+11,y-17,4,4);
      if(skip) {
        path(ctx,bright,3,[x-5,y-21,x-1,y-15]);
        path(ctx,dark,2,[x-12,y-11,x+12,y-11]);
      }
    }
    const mouth=y+(s.fire===1?7:4);
    path(ctx,face,2,[x-4,mouth,x,mouth+3,x+4,mouth]);
  }

}

function grillRepair(p,s,params) {
  const ready=value(params,'ready',.86), rate=value(params,'heatRate',2.6);
  const heat=s.heat[s.side];
  if (s.heat[1-s.side]>=ready) return null;
  // Follow the actual two-stage fire after a premature turn. The centre
  // of the original star is still a comfortable time to turn back.
  const [a,b]=grillFires[s.fire];
  const raw=s.side===1 ? Math.max(0,ready-heat)/1.92 :
    (Math.max(0,ready/2-heat)/a+Math.max(0,ready-Math.max(heat,ready/2))/b)/s.draft;
  const margin=clamp(ready+.09-heat,0,.09)/holdingFire;
  const at=p+Math.max(260/s.duration,(raw+margin)/rate);
  return {at,text:'跟菱形翻一次，再等另一面熟'};
}

export function campaignGrill(spec) {
  const game=defineMarketGame({
    ...spec,
    guideReady:(_p,s)=>s.heat[s.side]>=value(spec.params,'ready',.86),
    handsOff:(_p,s)=>s.heat[1-s.side]>=value(spec.params,'ready',.86),
    replayVariant:s=>s.fire,
    replanOnTap:true,
    retryPlan:(p,s)=>grillRepair(p,s,spec.params),
    prompt:'脸亮就翻一次',
    tip:'盯住白框那张脸，变白就翻一次，笑了就等出炉。',
    guide:{...spec.guide,steps:['白框里的脸变白时翻一次'],result:'烤串笑了，等它们跳下签子。'},
    precisionTip:'嘴变黑星时，只翻一次',
    lessonSteps:s=>[['旺火熟得快','这炉火很匀','这炉火慢慢烧旺'][s.fire]+'。脸变白就翻一次，笑了就等出炉。'],
  },{
    ...grillFlip,
    create(random) {
      const fire=Math.floor(random()*3), draft=.96+random()*.08;
      return {side:0,heat:[0,0],fire:spec.marketFire ?? fire,draft,burnt:false,
        ...(spec.campaignTier ? {steamDecoy:true} : {})};
    },
    demo(s,params) {
      const [a,b]=grillFires[s.fire], ready=value(params,'ready',.86);
      const rate=value(params,'heatRate',2.6);
      return [(ready*(1/a+1/b)/(2*s.draft)+.09/holdingFire)/rate];
    },
    advance(p,s,params) {
      const ready=value(params,'ready',.86), burn=value(params,'burn',1.45);
      const rate=value(params,'heatRate',2.6);
      advanceTicks(s,p,dt=>{
        s.heat[s.side]+=dt*rate*grillRate(s,ready);
        if (s.heat[s.side]>burn) { s.burnt=true; s.verdict='lose'; }
        else if (s.heat[0]>=ready && s.heat[1]>=ready) s.verdict='win';
      });
    },
    hint(_p,s,params) {
      const ready=value(params,'ready',.86);
      if (s.heat[s.side]>=ready) return s.returnedCooked ? '快翻回去' : '翻一下';
      if (s.heat[1-s.side]>=ready) return '等出炉';
      return '等脸变白';
    },
    review:s=>s.taps>1 ? '脸变白，只翻一次' : '翻晚了，嘴变黑星就翻',
    retry:s=>s.overturned ? '翻太急了，脸变白再翻' :
      s.returnedCooked ? '翻回了熟面，笑了就停手' :
      s.burnt && s.side===1 ? '第一面还生，另一面亮了要翻回去' :
      s.burnt ? '烤焦了，脸变白就翻' : '脸变白再翻，笑了就等',
    tap(p,s,params) {
      const ready=value(params,'ready',.86);
      if(spec.campaignTier && s.heat[s.side]<ready) {
        if(s.rushedTurn) {
          s.overturned=true;
          return 'lose';
        }
        s.rushedTurn=true;
      }
      s.returnedCooked=s.heat[1-s.side]>=ready;
      return grillFlip.tap(p,s);
    },
    draw:drawSkewer,
    miss(ctx,t,s) {
      if (!s.burnt) return;
      // One cough in the frame the player was watching.
      for(const d of [-1,1]) path(ctx,bright,2,[152+10*d,30,152+5*d,33,152+10*d,36]);
      rect(ctx,149,39,6,2+4*hop(t,0,.30),bright);
    },
  });
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit || (!view.reducedMotion && t<.30)) return game.outcome(c,t,s,hit,p,view);
    // Reuse the live faces. A missed turn goes from blushing to white.
    // Undoing a good flip instead holds the smile just before serving.
    const ready=value(spec.params,'ready',.86), wait=s.returnedCooked;
    const heat=s.heat.slice(), side=wait?1-s.side:s.side;
    if(wait) {
      heat[s.side]=ready+.09;
      heat[side]=ready-.02;
    } else heat[side]=!view.reducedMotion && t<.56?ready-.02:ready+.09;
    const pose={...s,side,heat,burnt:false,verdict:null};
    game.outcome(c,1,pose,false,p,{...view,reducedMotion:true});
  }};
}

// Even the slowest roll needs time for both 288 px passes and a turn.
const rollSpeed = (s, params) => Math.max(610, value(params, 'speed', 650) * s.rollRate);
const turnWindow = 0.11;
const atEdge = (s, p) => s.arrived != null && p - s.arrived <= turnWindow;

const doughRoll = {
  review: s => s.taps>1 ? '只需掉头一次' : '试试右端闪星时回头',
  precise: s => s.taps === 1 && s.cleanTurn,
  retry: s => s.torn >= 0 ? '擀破了，右端只掉头一次' : '等杖到最右端，再点一次',
  demo: (s, params) => [288 / rollSpeed(s, params) + 0.04],
  hint(_p, state) {
    return state.direction < 0 ? '让它擀回左边' : state.x >= 316 ? '到头了，点一下往回擀' : '等擀面杖走到最右边';
  },
  create(random) {
    return { x: 28, direction: 1, rollRate: 0.83 + random() * 0.40, arrived: null, cleanTurn: false, thickness: Array.from({ length: 13 }, () => 1.12 + random() * 0.06), torn: -1 };
  },
  advance(progress, state, params) {
    advanceTicks(state, progress, dt => {
      const previous = state.x;
      state.x = clamp(state.x + state.direction * rollSpeed(state, params) * dt, 28, 316);
      if (state.x === 316 && state.arrived == null) state.arrived = (state.tick + 1) / 1200;
      if (state.x !== previous) {
        for (let index = 0; index < state.thickness.length; index++) {
          if (Math.abs(52 + index * 20 - (previous + state.x) / 2) < 26) {
            // Flatten by distance, so a faster pass still presses the same dough.
            state.thickness[index] -= value(params, 'pressRate', 4.8) * Math.abs(state.x - previous) / value(params, 'speed', 650);
            if (state.thickness[index] < value(params, 'holeThickness', 0.08)) { state.torn = index; state.verdict = 'lose'; }
          }
        }
      }
      if (!state.verdict && state.thickness.every(thickness => thickness >= value(params, 'minThickness', 0.2) && thickness <= value(params, 'maxThickness', 0.64))) state.verdict = 'win';
    });
  },
  tap(progress, state) { state.cleanTurn = atEdge(state, progress); state.direction *= -1; return null; },
  timeout: () => false,
  miss(ctx, t, s) {
    // A worried dumpling peeks up over the damaged patch. Also point
    // underneath the tear, which the rolling pin itself can obscure.
    if (s.torn>=0) {
      const tear = 52+20*s.torn;
      const x = clamp(s.x + (s.x<150 ? 48 : -48),45,256);
      const y = 34-8*hop(t);
      path(ctx,bright,2,[x-13,y,x-8,y-13,x-3,y-10,x+2,y-14,x+9,y-11,x+13,y,x-13,y]);
      for (const d of [-1,1]) rect(ctx,x+d*4-1,y-7,2,4);
      path(ctx,bright,2,[tear-5,79,tear,73,tear+5,79]);
    }
    // Trace just one return stroke, right to left, along the free margin.
    const x = 315-55*clamp(t/0.85);
    path(ctx,bright,2,[326,73,326,83,x,83,x+5,78,x,83,x+5,88]);
  },
  draw(ctx, progress, state, params, end) {
    path(ctx, middle, 3, [17, 69, 327, 69]);
    const target = value(params, 'maxThickness', 0.64);
    for (let i = 0; i < state.thickness.length; i++) {
      const x = 42 + i * 20;
      const h = Math.max(1, 5 + state.thickness[i] * 21);
      rect(ctx, x, 67 - h, 20, h, state.thickness[i] <= target ? quiet : middle);
      rect(ctx, x + 4, 71 - h, 3, 2, '#111111');
      if (state.thickness[i] <= target && state.thickness[i] >= value(params, 'minThickness', 0.2)) {
        path(ctx, bright, 2, [x + 5, 58, x + 9, 62, x + 15, 55]);
      }
      if (state.torn === i) path(ctx, '#080808', 4, [x, 53, x + 12, 62, x + 6, 68]);
    }
    const x = state.x;
    rect(ctx, x - 3, 4, 6, 75, middle);
    rect(ctx, x - 13, 15, 26, 52, '#181818');
    box(ctx, x - 13, 15, 26, 52, bright, 3);
    path(ctx, middle, 2, [x - 6, 20, x - 6, 61]);
    if (end != null) {
      // Tiny dumplings spring up along the finished dough.
      for (let i = 0; i < 4; i++) {
        if (end < i * 0.14) continue;
        const cx = 108 + i * 41, cy = 44 - 17 * hop(end, i * 0.14, 0.5);
        path(ctx, bright, 3, [cx-15,cy,cx-11,cy-10,cx-5,cy-15,cx,cy-12,
          cx+5,cy-15,cx+11,cy-10,cx+15,cy,cx-15,cy]);
        for (const d of [-1, 1]) rect(ctx, cx+d*4-1, cy-8, 3, 4);
      }
    } else if (state.verdict === 'win') check(ctx, 172, 22);
    else if (state.direction > 0 && x < 316) {
      path(ctx, middle, 3, [292, 8, 320, 8, 320, 27, 292, 27, 300, 19, 292, 27, 300, 35]);
      if (x < 235) arrow(ctx, x + 31, 22);
    } else if (state.direction > 0) {
      chevron(ctx, x - 42 + Math.sin(progress * 39) * 3, 22, -1);
      if (atEdge(state, progress)) glint(ctx, x - 68, 22, 9);
    }
  },
};

// Campaign batches have visibly different lengths. A heavier, longer batch
// takes longer to roll out. The return stroke is quick enough even for the
// latest legal turn on the longest sheet.
const edgeHold = 0.21;
const batchCenter = (s,i) => s.left+24+20*i;
const batchStar = (s,p) => !s.taps && s.direction>0 && s.arrived!=null && atEdge(s,p);
const underPin = (x,a,b) => Math.max(0,Math.min(Math.max(a,b),x+26)-Math.max(Math.min(a,b),x-26));
const batchRate = params => value(params,'pressRate',6.06)/value(params,'speed',820);

function pressBatch(s,params,from,to) {
  const rate = batchRate(params);
  for (let i=0;i<s.thickness.length;i++) {
    // Exact distance under the pin, including fractions at either edge.
    const x=batchCenter(s,i);
    const length=underPin(x,from,to);
    if (length<=0) continue;
    s.thickness[i]-=length*rate;
    if (s.thickness[i]<value(params,'holeThickness',0.08)) {
      s.torn=i;
      s.verdict='lose';
      return;
    }
  }
  if (s.thickness.every(h=>h>=value(params,'minThickness',0.2) && h<=value(params,'maxThickness',0.64))) s.verdict='win';
}

// Keep the same contact distances and stop on the same patch even when
// playing a guaranteed finish faster.
function rollBack(s,params) {
  const from=s.x;
  s.x=Math.max(s.left,from-(s.right-s.left)/180);
  if (from!==s.x) pressBatch(s,params,from,s.x);
  if (!s.verdict && s.x===s.left && s.short) s.verdict='lose';
}

function returnStride(s,params) {
  if (s.short || s.tick>=1200) return 1;
  const test={...s,thickness:s.thickness.slice()};
  let steps=0;
  while (test.x>test.left && !test.verdict) {
    rollBack(test,params);
    steps++;
  }
  // A late brake rescue can leave less than one return stroke. Once
  // the real path clears, fit only its animation into the time left.
  return test.verdict==='win' ? Math.max(2,Math.ceil(steps/(1200-s.tick))) : 1;
}

const rescueHold=.16;
const edgeTime=s=>s.arrived ?? (s.tick/1200+(s.right-s.x)*s.travel/(s.right-s.left));
function doughPlan(p,s) {
  if (s.brake!=null) {
    const at=s.brake+rescueHold*.52;
    // Keep the planner alive if the player reacts just after the marker.
    if (p>=at) return;
    return {at,remaining:[at+edgeTime(s)-s.tick/1200+.05],text:'点一下，继续往右擀'};
  }
  if (s.direction>0 && s.taps) return {at:edgeTime(s)+.05,text:'右端双箭头亮再回头'};
}

function drawBatch(ctx,p,s,params,end,view) {
  const waiting=s.direction>0 && s.arrived!=null;
  const pressure=waiting ? clamp((p-s.arrived)/edgeHold) : 0;
  // Track the pin until the last stroke. Half scale fits even the longest
  // sheet on either side. Slide the pin away only for the dumpling encore.
  const done=end==null?0:clamp(end/.32);
  const centre=s.x+(172-s.x)*done;
  // Keep the last patch just outside the wood so its squeeze stays visible.
  const onBoard=x=>165+7*done+(x-centre)*.5;
  const left=onBoard(s.left)-8, right=onBoard(s.right)+24;
  path(ctx,quiet,3,[left,69,right,69]);
  path(ctx,middle,2,[right,69,right,61]);
  for (let i=0;i<s.thickness.length;i++) {
    const x=onBoard(batchCenter(s,i)), h=s.thickness[i];
    const flat=h<=value(params,'maxThickness',0.64) && h>=value(params,'minThickness',0.2);
    const squeeze=i===s.thickness.length-1 ? Math.min(11,h*14)*pressure*pressure : 0;
    const y=62-21*h-17*Math.max(0,h-1)+squeeze;
    rect(ctx,x-5,y,10,67-y,flat?quiet:middle);
    if (i===s.torn) path(ctx,'#080808',4,[x-6,y,x+3,57,x-2,67]);
    else if (flat) rect(ctx,x-5,y,10,2,middle);
  }
  // The rolling pin is the signal. Both the normal turn and an early
  // brake light up the same patch of wood, pointing in opposite directions.
  const x=172-126*done;
  const brake=s.brake!=null, lit=!s.verdict && (waiting || brake);
  const dark='#101010';
  rect(ctx,x-3,4,6,75,middle);
  rect(ctx,x-14,15,28,52,lit?bright:dark);
  box(ctx,x-14,15,28,52,lit?bright:middle,2);
  if(lit) {
    const d=brake?1:-1;
    for(const dx of [-5,5]) path(ctx,dark,3,[x+dx-3*d,34,x+dx+3*d,41,x+dx-3*d,48]);
    // The shrinking star gives way to a plain turn. The lower edge
    // drains until the sheet tears or the stalled pin locks.
    if(batchStar(s,p)) {
      const r=3+4*clamp(1-(p-s.arrived)/turnWindow);
      path(ctx,dark,2,[x,24-r,x+2,22,x+r,24,x+2,26,x,24+r,x-2,26,x-r,24,x-2,22,x,24-r]);
    }
    const left=brake?clamp(1-(p-s.brake)/rescueHold):1-pressure;
    rect(ctx,x-11,58,22,4,dark);
    rect(ctx,x-10,59,20*left,2,bright);
  } else {
    const grain=view?.reducedMotion?x:x+7*Math.sin((s.x-s.left)/9);
    // Eyelids lift during the last third of a second on all three lengths.
    // Only the live turn or recovery reverses the contrast of the wood.
    const remaining=(edgeTime(s)-p)*s.duration;
    const wake=s.direction>0 && !view?.reducedMotion ? clamp(1-remaining/360) : 0;
    const h=3+Math.round(6*wake);
    path(ctx,middle,2,[grain,20,grain,29]);
    path(ctx,middle,2,[grain,53,grain,61]);
    for (const d of [-1,1]) {
      const u=x+d*5;
      if (s.fast || end!=null) path(ctx,bright,2,[u-3,38,u,35,u+3,38]);
      else if(s.verdict==='lose') path(ctx,bright,2,[u-3,34,u,37,u+3,34]);
      else rect(ctx,u-2+s.direction,36-h/2,4,h);
    }
    if(s.verdict==='lose') path(ctx,bright,2,[x-5,46,x,43,x+5,46]);
    else path(ctx,bright,2,[x-5,43,x,46,x+5,43]);
  }
  if (end!=null) {
    // Fold the actual sheet into as many dumplings as this batch makes.
    const count=Math.floor(s.thickness.length/3);
    for (let i=0;i<count;i++) {
      const t=clamp((end-i*.11)/.55);
      if (!t) continue;
      // The curls spring off the lip, spin up and carry the batch away.
      const flying=doughRoll.precise(s), age=flying?end-i*.085:0;
      const rise=clamp((age-.38)/.13), lift=clamp((age-.51)/.22);
      const spin=Math.sin(32*age);
      const u=172+(i-(count-1)/2)*46;
      const y=49-17*hop(t,0,1)-lift*(11+5*(i%2)+2*spin);
      if (rise===1) {
        rect(ctx,u-1,y-25,2,9);
        path(ctx,bright,2,[u-3,y-7,u,y-4,u+3,y-7]);
      }
      // The last dumpling grows the biggest moustache as it lands.
      const lead=i===count-1, w=lead?20:16;
      path(ctx,bright,3,[u-w,y,u-12,y-14,u-6,y-19,u,y-16,u+6,y-19,u+12,y-14,u+w,y,u-w,y]);
      for (const d of [-1,1]) {
        if (t>.72) path(ctx,bright,2,[u+d*5-2,y-10,u+d*5,y-12,u+d*5+2,y-10]);
        else rect(ctx,u+d*5-1,y-13,3,4);
        const curl=(lead?17:9)*clamp((t-.38)/.4)*(1-rise)+(15+4*spin)*rise;
        const v=y-6-19*rise;
        if (curl>1) path(ctx,bright,3,[u,v,u+d*curl*.65,v+2,u+d*curl,v-(rise?5:lead?6:1)]);
        if (lift>.25) {
          path(ctx,bright,2,[u+d*6,y,u+d*8,y+4,u+d*13,y+4,u+d*15,y+2]);
          rect(ctx,u+d*6-1,y+7,2,3+2*d*spin,middle);
        }
      }
      // Grounded dumplings puff a little heart of steam as each lands.
      // The last, big moustache gets the biggest puff.
      if(!flying && t>.70) {
        const a=clamp((end-.39-i*.11)/.24), h=hop(a,0,1);
        const top=y-23-6*a, r=(lead?8:6)*a+2*h;
        if(r>1) path(ctx,bright,2,[u,top,u-r,top-r,u-r*.5,top-1.5*r,
          u,top-r,u+r*.5,top-1.5*r,u+r,top-r,u,top]);
        if(h>.1) path(ctx,middle,2,[u,top+2,u+2*h,top+4]);
      }
      if (lead && lift>.5) glint(ctx,u+29,y-16,6);
    }
  } else if (s.verdict==='win') check(ctx,172,20);
}

export function campaignDough(spec) {
  const game=defineMarketGame({
    ...spec,
    guideReady:(_p,s)=>s.brake!=null || (s.direction>0 && s.arrived!=null),
    handsOff:(_p,s)=>!!s.fast,
    replayVariant:s=>s.thickness.length,
    precisionTip:'擀面杖亮星时掉头一次',
    prompt:'擀面杖亮就点',
    tip:'看擀面杖。亮起向左双箭头就掉头，点早卡住时跟着向右双箭头再点。',
    replanOnTap:true,
    retryPlan:doughPlan,
    guide:{...spec.guide,goal:'面皮有长有短，擀到右端只掉头一次。',
      steps:['擀面杖亮起双箭头和星星。点一下，等它自己滚回来。']},
  },{
    create(random) {
      const form=Math.floor(random()*3), size=spec.marketDough ?? form, count=[8,10,13][size];
      const left=28+(13-count)*10, right=344-left;
      const travel=.14+size*.21+random()*.055;
      const crest=random()*(count-1);
      const thickness=Array.from({length:count},(_,i)=>
        1.06+.22*Math.max(0,1-Math.abs(i-crest)/3)+random()*.05);
      return {left,right,travel,thickness,raw:thickness.slice(),x:left,direction:1,arrived:null,cleanTurn:false,torn:-1};
    },
    advance(p,s,params) {
      advanceTicks(s,p,(dt,now)=>{
        if (s.brake!=null) {
          if (now-s.brake>=rescueHold) s.verdict='lose';
          return;
        }
        if (s.direction<0) {
          const steps=s.fast?s.stride:1;
          for(let i=0;i<steps && !s.verdict;i++) rollBack(s,params);
          return;
        }
        const previous=s.x;
        const speed=(s.right-s.left)/s.travel;
        s.x=clamp(previous+s.direction*speed*dt,s.left,s.right);
        if (s.x!==previous) pressBatch(s,params,previous,s.x);
        if (s.x===s.right && s.arrived==null) s.arrived=now;
        if (s.direction>0 && s.arrived!=null && now-s.arrived>=edgeHold) {
          s.torn=s.thickness.length-1;
          s.verdict='lose';
        }
      });
    },
    tap(p,s,params) {
      // The smiling pin is already rolling home. A trailing touch must
      // not tear that sheet or undo the precision earned at the turn.
      if (s.fast) return false;
      if (spec.campaignTier===2 && s.direction>0 && s.taps>=2 && s.arrived==null) {
        s.torn=s.thickness.length-1;
        return 'lose';
      }
      s.cleanTurn=batchStar(s,p);
      s.direction*=-1;
      s.fast=false;
      if (s.direction>0) { s.arrived=null; s.brake=null; }
      // A near-edge turn can still cover the last patch. Never tell that
      // player to reverse again just because the pin missed the stop.
      else {
        s.short=s.thickness.some((h,i)=>h-underPin(batchCenter(s,i),s.x,s.left)*batchRate(params)>value(params,'maxThickness',0.64));
        // Only catch the first premature reversal. A near-edge clear
        // keeps rolling. Repeated reversals still wear through the sheet.
        if (!s.taps && s.short) s.brake=s.tick/1200;
        else {
          s.stride=returnStride(s,params);
          s.fast=s.stride>1;
        }
      }
    },
    timeout:()=>false,
    precise:doughRoll.precise,
    review:s=>s.taps>1?'只需掉头一次':s.arrived==null?'再晚一点，等右端闪星':'到头就点，别等星星熄灭',
    retry:s=>s.brake!=null?'没擀到头，卡住时再点一下往右':s.torn>=0 && s.direction>0 && s.arrived!=null?'右端压破了，双箭头亮就点':
      s.torn>=0?'来回太多次，掉头一次就停手':'还没擀到头，等右端双箭头亮',
    demo:s=>[s.travel+.05],
    hint(p,s) {
      if (s.brake!=null) return '再点，往右擀';
      if (s.direction<0) return s.fast?'停手，等它回来':s.short?'回早了，右边还有厚面':'擀太薄了';
      if (s.arrived!=null) return (s.taps || batchStar(s,p))?'到头了，点一下':'快点，别压破';
      return '等擀面杖亮';
    },
    draw:drawBatch,
  });
  // Replay the actual brake or edge. A saved brake has already spent
  // the star, so its plain left arrow must stay plain in the correction.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(t<.24 && !view.reducedMotion) game.draw(c,p,s,view);
    else {
      if(lesson?.source!==s) {
        const pose={...s,verdict:null};
        let at=s.brake;
        if(s.direction>0 && s.arrived!=null) {
          pose.torn=-1;
          at=s.taps?s.arrived+.05:game.demo(s)[0];
        } else if(at==null) {
          Object.assign(pose,{x:s.left,thickness:s.raw.slice(),direction:1,arrived:null,
            torn:-1,cleanTurn:false,fast:false,tick:0,taps:0});
          at=game.demo(pose)[0];
          game.step(at,pose);
        }
        lesson={source:s,pose,at};
      }
      const {pose,at}=lesson;
      const show=view.reducedMotion || pose.brake!=null ? at :
        at-(at-pose.arrived)*(1-clamp((t-.24)/.36));
      game.draw(c,show,pose,view);
    }
    if(!view.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}

export const setupFactories = {
  'cart-impulse': spec => defineMarketGame(spec, cartImpulse),
  'cloth-pull': spec => defineMarketGame(spec, clothPull),
  'lantern-damp': spec => defineMarketGame(spec, lanternDamp),
  'cap-ricochet': spec => defineMarketGame(spec, capRicochet),
  'grill-flip': spec => defineMarketGame(spec, grillFlip),
  'dough-roll': spec => defineMarketGame(spec, doughRoll),
};
