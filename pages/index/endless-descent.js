import { gameData } from './game-data.generated.js';
import { drawDescent, descentDiscovery, gemRadius } from './descent-art.js';

// World coordinates increase down the shaft. The host supplies elapsed seconds
// (duration: 1000), excluding time spent in help or in the background.
const SHAFT_LEFT = 82;
const SHAFT_RIGHT = 332;
const HEIGHT = 91;
const GAP = 23;
const STEP = 1 / 120;
const BODY_HEIGHT = 10;
const BODY_RADIUS = 4;
const CEILING = 13;
const CRUMBLE_TIME = 0.68;
const WALK_SPEED = 76;
const SCROLL_SPEED = 11;
const GRAVITY = 260;

function random(state) {
  let value = state.randomState;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  state.randomState = value >>> 0;
  return state.randomState / 0x100000000;
}

function boardType(state, floor) {
  if (floor < 3 || floor === 4 || floor === 6 || floor === 8 || floor % 10 === 0) return { type: 'normal' };
  if (floor === 3) return { type: 'crumble', age: 0 };
  if (floor === 5 || floor === 7) return { type: 'conveyor', direction: floor === 5 ? -1 : 1 };
  if (floor === 9) return { type: 'spring' };
  const value = random(state);
  if (value < 0.4) return { type: 'normal' };
  if (value < 0.62) return { type: 'crumble', age: 0 };
  if (value < 0.88) return { type: 'conveyor', direction: random(state) < 0.5 ? -1 : 1 };
  return { type: 'spring' };
}

function generate(state) {
  while (state.nextY < state.scroll + HEIGHT + GAP * 2) {
    const floor = state.nextFloor++;
    const width = 68 - Math.min(10, floor / 15);
    let shift = floor === 1 ? 46 : floor === 2 ? -48
      : (random(state) < 0.5 ? -1 : 1) * (48 + random(state) * 10);
    const minCenter = SHAFT_LEFT + width / 2 + 16;
    const maxCenter = SHAFT_RIGHT - width / 2 - 16;
    if (state.previousCenter + shift < minCenter || state.previousCenter + shift > maxCenter) shift *= -1;
    const center = state.previousCenter + shift;
    // Extend only the outside of the first turn, leaving the takeoff point
    // for floor 2 intact. Every tenth landing is a plain, spike-free break.
    const runway = floor === 1 ? 28 : 0;
    state.platforms.push({ id: floor * 2, floor, x: center - width / 2,
      y: state.nextY, width: width + runway, spikes: false, ...boardType(state, floor) });
    if (floor >= 6 && floor % 3 === 0 && floor % 10 !== 0) {
      const x = center < (SHAFT_LEFT + SHAFT_RIGHT) / 2
        ? SHAFT_RIGHT - 40 : SHAFT_LEFT + 7;
      state.platforms.push({ id: floor * 2 + 1, floor, x,
        y: state.nextY, width: 32, spikes: true, type: 'spikes' });
    }
    state.previousCenter = center;
    state.nextY += GAP;
  }
  state.platforms = state.platforms.filter(platform => platform.y >= state.scroll - 10);
}

function overlaps(x, platform) {
  return x + BODY_RADIUS > platform.x && x - BODY_RADIUS < platform.x + platform.width;
}

function visiblePlatform(screenY) {
  return screenY >= 0 && screenY <= HEIGHT - 1;
}

function lose(state, reason) {
  state.ended = reason;
}

const paceAt = (floor,tick) => 1 + floor / 160 + tick * STEP / 80;

function walk(state, dt, conveyor) {
  const velocity = state.direction * WALK_SPEED + conveyor;
  state.x += velocity * dt;
  const left = SHAFT_LEFT + BODY_RADIUS + 1;
  const right = SHAFT_RIGHT - BODY_RADIUS - 1;
  if (state.x < left || state.x > right) {
    // Reflect the overshoot instead of throwing away travel at the wall.
    const span = right - left;
    const distance = ((state.x - left) % (span * 2) + span * 2) % (span * 2);
    state.x = distance <= span ? left + distance : right - (distance - span);
    state.direction = distance <= span ? Math.sign(velocity) : -Math.sign(velocity);
  }
}

// Normally project only onto the next visible row. A spring
// can catch the duck again, so wait until its surface is above the feet.
// Reuse the actual substeps and wall rebounds without advancing the course.
function footprint(s,direction=s.direction,mode='normal') {
  // A late turn must keep a real landing even if its ledge only comes
  // on screen during the fall. Never draw that hidden prediction.
  const air=mode==='air', follow=air || mode==='rescue';
  if (s.ended || s.grounded!=null || s.vy<=0 || (!follow && s.floor<(mode==='early'?1:2))) return null;
  let row=s.platforms.findIndex(b=>!b.broken && (follow || !b.spikes) && b.y>=s.y-1e-6);
  let p=s.platforms[row];
  if (!p || p.floor<=s.floor || (!air && (p.y-s.scroll>(follow?90:85) || p.y-s.scroll<25))) return null;
  const ghost={x:s.x,direction};
  let y=s.y,vy=s.vy,scroll=s.scroll;
  // Even a drop from rest across the full viewport takes under one second.
  for(let tick=s.tick;tick<s.tick+120;tick++) {
    const pace=paceAt(s.floor,tick), n=Math.ceil(pace), dt=STEP*pace/n;
    for(let i=0;i<n;i++) {
      const oldX=ghost.x;
      walk(ghost,dt,0);
      vy+=GRAVITY*dt;
      const next=y+vy*dt;
      scroll+=SCROLL_SPEED*dt;
      if(follow && next-scroll<=CEILING+BODY_HEIGHT) return null;
      while(next>=p.y) {
        const fraction=(p.y-y)/(next-y);
        if(air && !visiblePlatform(p.y-scroll+SCROLL_SPEED*dt*(1-fraction))) return null;
        const x=oldX+(ghost.x-oldX)*fraction;
        const safe=overlaps(x,p);
        if(!follow) return {id:p.id,x,safe};
        // A spike on the missed row blocks the lower ledge too.
        if(!p.broken && safe) return p.spikes?null:{id:p.id,x,safe,visible:p.y-s.scroll<=85};
        p=s.platforms[++row];
        if(!p || (!air && p.y-s.scroll>90)) return null;
      }
      y=next;
    }
  }
  return null;
}

function simulate(state, dt) {
  for (const platform of state.platforms) {
    if (platform.type === 'crumble' && platform.cracking && !platform.broken) {
      platform.age += dt;
      if (platform.age >= CRUMBLE_TIME) platform.broken = true;
    }
  }
  const support = state.platforms.find(platform => !platform.broken && platform.id === state.grounded);
  const conveyor = support?.type === 'conveyor' ? support.direction * 22 : 0;
  const oldX = state.x;
  walk(state,dt,conveyor);
  const oldScroll = state.scroll;
  state.scroll += SCROLL_SPEED * dt;

  if (support && overlaps(state.x, support)) {
    state.y = support.y;
    state.vy = 0;
  } else {
    state.grounded = null;
    const oldY = state.y;
    state.vy += GRAVITY * dt;
    const nextY = oldY + state.vy * dt;
    let landed = null, contactX;
    for (const platform of state.platforms) {
      if (platform.broken || state.vy < 0 || platform.y < oldY - 0.000001 || platform.y > nextY) continue;
      const fraction = nextY === oldY ? 1 : (platform.y - oldY) / (nextY - oldY);
      // Platforms are generated below the viewport in advance. They cannot
      // catch a falling player until their surface is actually on screen at
      // the collision time; the landing camera must never reveal a rescue.
      if (!visiblePlatform(platform.y - (oldScroll + SCROLL_SPEED * dt * fraction))) continue;
      const crossingX=oldX+(state.x-oldX)*fraction;
      if (overlaps(crossingX,platform)) {
        if (!landed || platform.y<landed.y) {
          landed=platform;
          contactX=crossingX;
        }
      } else if (!state.missedLedge && !platform.spikes && platform.type!=='spikes' && platform.floor>state.floor) {
        // Capture the first missed surface at crossing, before a wall
        // reflection or late turn can move the duck to the opposite side.
        state.missedLedge={id:platform.id,floor:platform.floor,x:crossingX,
          side:crossingX<platform.x?-1:1};
      }
    }
    if (landed) {
      state.y = landed.y;
      state.vy = 0;
      if (landed.spikes || landed.type === 'spikes') lose(state, 'spikes');
      else {
        state.grounded = landed.id;
        if (state.missedLedge) state.missedLedge=null;
        if (landed.floor > state.floor) {
          // Judge the feet at the actual crossing, before a spring bounce
          // or conveyor can move them. Walking over the mark earns nothing.
          if (landed.floor>=3 && Math.abs(contactX-landed.x-landed.width/2)<=gemRadius(state.gems)) {
            state.gems=(state.gems || 0)+1;
            state.gemAt=state.tick;
          }
          state.floor = landed.floor;
          state.landedAt = state.tick;
          // Fix the impact to the board, even if the duck immediately turns.
          state.landingX = contactX;
        }
        // A successful landing brings the next platforms into view. Free fall
        // cannot drag the camera down, so missing the boards still has an end.
        state.scroll = Math.max(state.scroll, landed.y - 54);
        if (landed.type === 'crumble' && !landed.cracking) {
          landed.cracking = true;
          landed.age = 0;
        }
        if (landed.type === 'spring' && !landed.bounced) {
          landed.bounced = true;
          const clearance = state.y - state.scroll - BODY_HEIGHT - CEILING;
          // Include upward camera travel in the headroom budget. A board near
          // the ceiling acts as a normal board instead of causing instant loss.
          const impulse = Math.min(48, Math.max(0,
            Math.sqrt(2 * GRAVITY * Math.max(0, clearance - 4)) - SCROLL_SPEED));
          if (impulse > 0) {
            state.vy = -impulse;
            state.y -= 0.001;
            state.grounded = null;
          }
        }
      }
    } else state.y = nextY;
  }
  if (state.y - state.scroll - BODY_HEIGHT <= CEILING) lose(state, 'ceiling');
  else if (state.y - state.scroll >= HEIGHT) lose(state, 'fall');
  generate(state);
}

function advance(progress, state) {
  if (state.ended) return 'lose';
  const seconds = Math.max(0, Number.isFinite(progress) ? progress : 0) * state.duration / 1000;
  const target = Math.floor(seconds / STEP + 0.000001);
  while (state.tick < target && !state.ended && !(state.floor >= state.campaignFloor)) {
    // No speed ceiling: both progress and time keep increasing the multiplier.
    // Scaling simulation time makes horizontal speed, scrolling and gravity
    // grow together. Subdivision keeps each physics step small at any pace.
    state.pace = paceAt(state.floor,state.tick);
    const subdivisions = Math.ceil(state.pace);
    const dt = STEP * state.pace / subdivisions;
    for (let index = 0; index < subdivisions && !state.ended && !(state.floor >= state.campaignFloor); index++) simulate(state, dt);
    state.tick++;
  }
  return state.ended ? 'lose' : null;
}

// On the fixed opening, turning as soon as the duck walks off the right
// edge still catches floor one. Show the remaining runway, not a timer:
// a pause, replay or another reversal must use the actual position.
function openingTurn(s) {
  if (s.ended || s.floor>1 || s.missedLedge) return null;
  const falling=s.floor===0 && s.grounded==null && s.vy>0;
  if (!falling && !(s.floor===1 && s.grounded===2)) return null;
  const first=s.platforms.find(p=>p.id===2);
  if (!first || first.broken || s.y>first.y || s.x<=first.x-BODY_RADIUS) return null;
  // After repeated changes of mind there may no longer be room under
  // the ceiling to walk back. Do not promise a safe turn in that case.
  const walk=(s.x-first.x+BODY_RADIUS)/WALK_SPEED;
  if (s.y-s.scroll<=CEILING+BODY_HEIGHT+1 ||
      first.y-s.scroll-walk*SCROLL_SPEED<=CEILING+BODY_HEIGHT+1) return null;
  const edge=first.x+first.width+BODY_RADIUS;
  const start=s.platforms.find(p=>p.id===0);
  if (!start) return null;
  const runway=edge-start.x-start.width-BODY_RADIUS;
  return runway>0 ? Math.max(0,Math.min(1,(edge-s.x)/runway)) : null;
}

const middle=b=>b.x+b.width/2;

// Give the last white card a little follow-through. Only a tap can
// catch the lip. Fall speed measures time since walking off, so this
// survives replay seeks and shrinks naturally with the course tempo.
function catchEdge(s) {
  if(s.ended || !s.floor || s.grounded!=null || s.vy<=0 || s.vy>GRAVITY*.10) return null;
  const b=s.platforms.find(p=>p.floor===s.floor && !p.spikes && !p.broken);
  if(!b || s.y<=b.y || s.y-b.y>1.5 || b.y-s.scroll<=CEILING+BODY_HEIGHT+1 ||
      (b.cracking && b.age+.10>=CRUMBLE_TIME)) return null;
  const d=s.direction, edge=d>0?b.x+b.width+BODY_RADIUS:b.x-BODY_RADIUS;
  const gap=(s.x-edge)*d;
  if(gap<0 || gap>8) return null;
  const next=s.platforms.find(p=>p.floor>s.floor && !p.spikes && !p.broken);
  if(!next || (middle(next)-middle(b))*d>=0) return null;
  if(footprint(s,-d,'air') || footprint(s,d,'air')) return null;
  return {id:b.id,x:edge-d,y:b.y};
}

// The player needs time to react *before* walking off a narrow landing.
// Offer the early turn only once the reversed flight also catches that
// ledge. A late tap can still turn on the ground. The crystal is optional.
function localTurn(s,runway,landing) {
  if(s.ended) return null;
  if(runway!=null) return s.direction>0?'turn':null;
  const board=s.platforms.find(b=>!b.broken && !b.spikes && b.floor===s.floor);
  if(board && (s.grounded===board.id || (board.bounced && s.y<=board.y))) {
    const next=s.platforms.find(b=>!b.broken && !b.spikes && b.floor>s.floor);
    return next && (middle(next)-middle(board))*s.direction<0?'turn':null;
  }
  if(!landing) return null;
  const target=s.platforms.find(b=>b.id===landing.id);
  const after=s.platforms.find(b=>!b.broken && !b.spikes && b.floor>target.floor);
  if(landing.safe && (!after || (middle(after)-middle(target))*s.direction>=0)) return null;
  const reverse=footprint(s,-s.direction,'early');
  if(!reverse?.safe) return null;
  return target.floor>=3 && Math.abs(reverse.x-middle(target))<=gemRadius(s.gems)?'gem':'turn';
}

// An early reversal can leave too little headroom to cross the start
// board again. Walk off the nearer end instead, then let the airborne
// prediction choose the turn below. Both walk and scroll use the same
// physics step, so pace cancels out of the distance budget.
function startExit(s) {
  if(s.ended || s.floor || s.grounded!==0) return null;
  const b=s.platforms.find(p=>p.id===0);
  if(!b) return null;
  // Allow for the short dip in clearance as falling speed catches up
  // with the scrolling ceiling, plus one simulation step at the lip.
  const dip=SCROLL_SPEED*SCROLL_SPEED/(2*GRAVITY);
  const room=b.y-s.scroll-CEILING-BODY_HEIGHT-dip-SCROLL_SPEED*STEP;
  const reach=room*WALK_SPEED/SCROLL_SPEED;
  if(b.x+b.width+BODY_RADIUS-s.x<reach) return null;
  if(s.x-b.x+BODY_RADIUS>=reach) return {stranded:true};
  return s.direction>0 ? {turn:'turn',escape:true} : {escape:true};
}

// Missing one board is not always fatal. Keep the white card beside the
// duck while a reversal can still catch a lower board. Once on course,
// move the soles there and let the player hold that direction.
function focusRoute(s) {
  const exit=startExit(s);
  if(exit) return exit;
  const runway=openingTurn(s), landing=footprint(s,s.direction,'early');
  const turn=localTurn(s,runway,landing);
  if(!turn && runway==null && !landing?.safe && !s.ended && s.grounded==null && s.vy>0) {
    const below=footprint(s,s.direction,'rescue');
    if(below) return {landing:below.visible?below:null,holding:true};
    if(footprint(s,-s.direction,'rescue')) return {turn:'rescue'};
    if(catchEdge(s)) return {turn:'turn'};
  }
  return {runway,landing,turn};
}

function startAdvice(s,route) {
  if(s.floor || s.ended) return null;
  if(route.stranded) return '';
  if(route.escape) return route.turn?'点一下，往左落':'先往左落，白牌亮再点';
  if(route.turn==='rescue') return '点一下，接下面那层';
  if(s.direction<0 && route.turn) return '点一下，转回右边';
  if(route.holding) return '能接住，先别点';
  if(route.runway==null && s.grounded==null && !route.turn) return '';
  return null;
}

// Keep the landing under the proposed route on both sides of a replay
// cut. The original duck has not turned yet, the example already has.
function lessonLanding(s,mark,direction) {
  if(mark==='wait') return null;
  const turn=mark==='route' || mark==='tap';
  const d=!turn?s.direction:direction==='left'?-1:direction==='right'?1:-s.direction;
  const target=footprint(s,d,'rescue');
  if(target) return target.visible?target:null;
  // Only the unmarked recording may show where the old path goes wrong.
  if(mark!=='quiet') return null;
  const miss=footprint(s,d,'early');
  return miss && !miss.safe?miss:null;
}

export const endlessDescent = {
  openingTurn,
  id: 'endless-descent', title: '是码鸭就下100层', type: 'endless-descent', endless: true,
  ...gameData.catalog.campaign.find(stage => stage.id === 'endless-descent').presentation,
  winLine: 'to be continue', loseLine: 'to be continue',
  create(source = Math.random, profile = {}) {
    const seed = (Math.floor(source() * 0x100000000) ^ 0x6d2b79f5) >>> 0;
    const state = { duration: profile.duration || 1000, randomState: seed || 1, tick: 0, pace: 1,
      x: 194, y: 44, vy: 0, direction: 1, scroll: 0, floor: 0, landedAt: -120, grounded: 0,
      ended: null, gems:0, gemAt:-120, nextY: 44 + GAP, nextFloor: 1, previousCenter: 194,
      platforms: [{ id: 0, floor: 0, x: 158, y: 44, width: 72, spikes: false, type: 'normal' }] };
    generate(state);
    return state;
  },
  instruction() { return '先往右走，回转牌亮起点一下掉头'; },
  focusHint(s,route=focusRoute(s)) {
    if(s.ended) return endlessDescent.endHint(s);
    const first=startAdvice(s,route);
    if(first!=null) return first;
    const {runway,landing,turn,holding}=route;
    if(turn==='rescue') return '点一下，接下面那层';
    if(holding) return '能接住，先别点';
    if(turn) return turn==='gem'?'黑晶石，点一下掉头':'回转，点一下';
    if(runway!=null) return '保持向左 · 长按可暂停';
    if(landing && !landing.safe) return '看脚下，避开叉号';
    if(s.missedLedge && s.grounded==null && !landing) return '';
    if(s.floor && s.floor%10===0 && s.tick-s.landedAt<96) return '发现'+descentDiscovery(s.floor);
    if(s.floor<3) return '等鸭旁回转牌变白';
    return '保持，白牌亮再点';
  },
  hint(_progress, state) {
    if (state.ended) return { ceiling: '碰到顶刺了', spikes: '踩到尖刺了', fall: '没接住，掉下去了' }[state.ended];
    if(!state.floor) {
      const first=startAdvice(state,focusRoute(state));
      if(first!=null) return first || '下次早点走出平台';
    }
    if (openingTurn(state)!=null) return state.direction>0
      ? '现在点一下掉头，往左走' : '转对了，保持向左';
    if (!state.floor && state.grounded===0) return state.direction>0
      ? '先往右走，亮起回转牌再点' : '点一下回到向右，走出边缘';
    if (state.floor===1 && state.grounded===2 && state.direction>0) return '快向左，别碰顶刺';
    const board = state.platforms.find(p => p.id === state.grounded);
    if (board?.type === 'crumble') return '板要碎了，快离开！';
    if (board?.type === 'conveyor') return board.direction > 0 ? '传送带往右推 · 点一下换向' : '传送带往左推 · 点一下换向';
    if (state.vy < 0) return '弹起来了，空中也能换向';
    if (state.floor >= 100 && state.floor % 10 === 0 && state.tick - state.landedAt < 96)
      return `${descentDiscovery(state.floor)}点亮 · 100层后继续`;
    if (state.floor && state.floor % 10 === 0 && state.tick - state.landedAt < 96)
      return `十盏灯全亮！发现${descentDiscovery(state.floor)}`;
    if (!board && state.vy>0) {
      const mark=footprint(state);
      if (mark && !mark.safe) return '叉号会踩空，空中也能换向';
      if (mark && state.floor===2) return '脚印是落点，落在短线间拿晶石';
    }
    if (state.floor<3 && board) {
      const next=state.platforms.find(p=>!p.spikes && !p.broken && p.floor>state.floor);
      if (next) {
        const side=next.x+next.width/2>board.x+board.width/2?1:-1;
        return (side===state.direction?'保持向':'点一下，转向')+(side>0?'右':'左')+
          (state.floor===2?'，看脚印落在哪':'，走下这块板');
      }
    }
    if (state.floor < 10) return '实心指本层出口，空心指落地后往哪走';
    if (state.floor < 20) return `${descentDiscovery(state.floor)} · 实心指本层出口，空心指下层`;
    return `矿井发现 · ${descentDiscovery(state.floor)}　单击换向`;
  },
  endHint(s) {
    if (s?.ended === 'ceiling') return '碰到顶刺，早点走下平台';
    if (s?.ended === 'spikes') return '踩到尖刺，找两边有标记的板';
    if (s?.ended !== 'fall') return '';
    if (!s.floor) return '先别点，往右落到第一层';
    if (s.floor===1 && (!s.missedLedge || s.missedLedge.side>0)) return '回转牌一亮就点，往左接第二层';
    if (s.missedLedge) {
      const m=s.missedLedge;
      return '第'+m.floor+'层偏'+(m.side>0?'右，往左靠':'左，往右靠');
    }
    return '踏空了，空中也能点一下掉头';
  },
  summary(state) { return `本次下到第 ${state.floor} 层`; },
  pace(state) { return state.pace; },
  step: advance,
  tap(progress, state) {
    const verdict = advance(progress, state);
    if (!verdict) {
      const edge=catchEdge(state);
      // Record the actual reversal, so a replay gets the same hat gag.
      // A second press cancels it immediately, even on the same tick.
      if(edge || (state.direction>0 && openingTurn(state)!=null)) state.hatTurn=state.tick;
      else if(state.hatTurn!=null) state.hatTurn=null;
      if(edge) {
        state.x=edge.x;
        state.y=edge.y;
        state.vy=0;
        state.grounded=edge.id;
      }
      state.direction *= -1;
    }
    return verdict;
  },
  failed(_progress, state) { return Boolean(state.ended); },
  timeout() { return false; },
  perfect() { return false; },
  draw(ctx, _progress, state, presentation) {
    const route=presentation?.campaignSettled ? {} : presentation?.lessonMark
      ? {landing:lessonLanding(state,presentation.lessonMark,presentation.lessonDirection)}
      : presentation?.focusPlay ? focusRoute(state)
      : {runway:openingTurn(state),landing:footprint(state)};
    const {runway,landing,turn}=route;
    drawDescent(ctx,state,presentation?.avatar,CRUMBLE_TIME,presentation,runway,landing,turn);
    if(presentation?.teachSign) {
      // A left detour can change from turn to wait and back within
      // 250 ms. Keep one caption while the card itself changes.
      if(!state.floor && !state.ended && (route.escape || (state.direction<0 && turn)))
        return '白牌亮就点，没亮就等';
      const first=startAdvice(state,route);
      if(first!=null) return first;
      if(runway!=null && state.direction<0) return '保持向左 · 长按可暂停';
      return state.floor && runway==null ? '' : '等鸭旁白牌亮，再点一下掉头';
    }
    if(presentation?.campaignFocus && !presentation.campaignSettled)
      return endlessDescent.focusHint(state,route);
  },
};
