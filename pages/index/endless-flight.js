import { drawLessonMark } from './endless-lesson.js';
import { bossAttack, bossCue, bossName, bossNames, bossPellets, bossTip } from './flight-bosses.js';
import { drawSector, drawApproach, drawFlightTarget, drawDrone, drawCarrier, drawDistantCarrier, drawWarning, drawBreakup, drawTail } from './flight-art.js';
import { bright, middle, quiet, path, rect, circle, carrotGlider, boardingX, boardingY } from './catalog-art.js';

const HZ = 120;
const X = 52;
const portX = 303;
const cockpitRadius = 7;
const catchRadius = 12;
const lanes = [24, 66];
const fullCharge = 6;
const baseSpeed = 96, phaseSpeeds = [1, 1.06, 1.16, 0.84];
const slowestTarget = baseSpeed * Math.min(...phaseSpeeds);
const dodgeWindow = Math.round(HZ * 0.4);

// Four beats at a time: hold a lane, alternate, bait a lock, or wait
// for the tail of a train. Shuffle without replacement across sectors.
const motifs = ['ABBA', 'AABB', 'ABAB', 'AAAB', 'ABAA', 'ABBB'];
function nextMotif(s) {
  if (!s.bag.length) s.bag = motifs.slice();
  return s.bag.splice(Math.floor(random(s) * s.bag.length), 1)[0];
}

function random(s) {
  s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0;
  return s.seed / 4294967296;
}

function volley(s, lane, shape, x, rate) {
  s.wave++;
  const kind = s.hp ? s.bossKind : null;
  function add(dx, spread) {
    s.tail = Math.max(s.tail, s.distance + (x + dx - X + 7) / rate);
    const p = { rate, x: x + dx, y: lanes[lane], lane, shape, wave: s.wave, spread, kind };
    if (kind === 'mine') p.armor = 2;
    if (kind === 'beam') p.link = dx > 0;
    if (!kind && shape === 3 && dx > 0) p.trailer = true;
    s.bullets.push(p);
  }
  if (bossPellets(kind, add)) return;
  const width = (s.phase === 2 ? 3 : 2) + (s.sector >= 2 ? 1 : 0);
  const count = shape === 3 ? 8 : width * 2 + 1;
  for (let j = 0; j < count; j++) {
    const i = j - width;
    const dx = shape === 3 ? j * 11 : shape === 0 ? Math.abs(i) * 9
      : shape === 1 ? j * 6 : 12 * (1 - Math.cos(i));
    add(dx, shape === 3 ? 0 : i * 18 / width);
  }
}

// Only a defeated boss advances the sector. The short quiet interval
// belongs to the old sector, so the new scenery arrives with the speed-up.
function launch(s) {
  if (s.phase === 3) {
    s.sector++;
    s.bossKind = null;
    s.beat = 0;
    s.notice = '第' + (s.sector + 1) + '轮 · 加速';
    s.noticeUntil = s.tick + 2 * HZ;
  }
  const beat = s.beat++;
  if (!beat) {
    s.pattern = (s.sector ? nextMotif(s) : 'AB' + nextMotif(s).slice(2)) + nextMotif(s);
    s.mirror = s.sector && random(s) < 0.5 ? 1 : 0;
    s.trainBeat = s.sector ? 1 + Math.floor(random(s) * 3) : 3;
  }
  s.phase = beat < 4 ? 0 : beat < 8 ? 1 : 2;
  const attack = beat - 8;
  if (attack === 0) {
    s.maxHp = 36 + Math.round(64 * s.sector / (s.sector + 8));
    s.hp = s.maxHp;
    s.drones.length = 0;
  }
  const move = s.hp ? bossAttack(s, attack) : null;
  if (move) s.bossKind = move.kind;
  const rest = beat === 6 || (s.hp && attack % 7 === 6);
  const aimed = beat === 4 || (s.sector > 0 && beat === 2);
  const train = beat === s.trainBeat || (s.sector % 2 && beat === 7);
  const note = s.pattern[beat];
  const lane = move ? move.lane : aimed ? s.lane : Number(note === 'B') ^ s.mirror;
  const shape = move ? move.shape : train ? 3 : Math.floor(random(s) * 3);
  s.next += move ? move.spacing : s.phase ? 171 : 194;
  s.warnLane = -1;
  if (!rest) {
    const first = !beat && !s.sector;
    const rate = move ? move.rate : first ? 1 : [0.74, 0.91, 1.08, 1.26][Math.floor(random(s) * 4)];
    const x = first ? 327 : 296;
    // Schedule at the cockpit, not the muzzle. All movement integrates the
    // same scroll distance, so future accelerations cannot close this gap.
    // At the maximum scroll speed (258 px/s), 150 px gives at least 580 ms
    // between the previous tail clearing the hitbox and the new front.
    // Three extra pixels cover one simulation tick of launch rounding.
    const earliest = s.tail + 153 - (x - X - 7) / rate;
    const warning = move ? move.warning : aimed ? 54 : 0;
    const delay = Math.max(warning, earliest - s.distance);
    if (delay > 0) {
      s.warnLane = lane;
      s.pending = { lane, shape, rate, fireAt: s.distance + delay };
      s.next += delay;
    } else volley(s, lane, shape, x, rate);
  }
  if (s.hp) {
    if (attack % 2 === 0) s.weak = 1 - lane;
  } else {
    const safe = rest ? beat % 2 : 1 - lane;
    const kind = ['scout', 'weaver', 'wing'][(beat + s.sector) % 3];
    const rate = kind === 'wing' ? 1.16 : kind === 'weaver' ? 0.62 : 0.86;
    s.drones.push({ rate, x: 325, y: lanes[safe], lane: safe, kind });
    if (kind === 'wing') s.drones.push({ rate, x: 354, y: lanes[safe], lane: safe, kind });
  }
  if (beat === 1 || rest) s.stars.push({ x: 284, y: lanes[rest ? 1 - s.lane : 1 - lane] });
}

export function approachingWingStar(s) {
  return s.stars?.find(star=>star.earnedAt!=null && star.x>=X);
}

function rewards(s, dx) {
  for (let i = s.stars.length - 1; i >= 0; i--) {
    const star = s.stars[i];
    star.x -= dx;
    if (star.x < 8) s.stars.splice(i, 1);
    else if (Math.abs(star.x - X) < catchRadius && Math.abs(star.y - s.y) < catchRadius) {
      s.stars.splice(i, 1);
      if (star.earnedAt!=null) {
        s.earnedStars=(s.earnedStars || 0)+1;
        s.earnedAt=s.tick;
      }
      s.starUntil = s.tick + 4 * HZ;
      burst(s, X, s.y);
      if (s.charge === fullCharge) {
        for (const p of s.bullets) if (p.x > X && p.x < 335) burst(s, p.x, p.y);
        s.bullets.length = 0;
        s.notice = '满盾清屏';
      } else {
        s.charge = Math.min(fullCharge, s.charge + 2);
        s.notice = '星星充能';
      }
      s.noticeUntil = s.tick + HZ;
    }
  }
}

function hitCarrier(s) {
  if (!s.hp) return;
  const hit = s.shots.findIndex(p => p.x >= 300 && p.x <= 316 && lanes.some(y => Math.abs(p.y - y) < 9));
  if (hit < 0) return;
  const shot = s.shots.splice(hit, 1)[0];
  const critical = Math.abs(shot.y - lanes[s.weak]) < 9;
  burst(s, portX, shot.y);
  s.lastDamage = critical ? 2 : 1;
  s.hp = Math.max(0, s.hp - (critical ? 2 : 1));
  s.flashUntil = s.tick + 9;
  if (s.hp) return;
  s.phase = 3;
  s.breakupAt = s.tick;
  s.tail = 0;
  s.next = s.distance + 210;
  s.bullets.length = 0;
  s.stars.length = 0;
  s.shots.length = 0;
  s.carriers++;
  s.pending = null;
  s.warnLane = -1;
  s.charge = fullCharge;
  s.notice = '击破 BOSS · 下一轮加速';
  s.noticeUntil = s.tick + 4 * HZ;
  for (const y of [18, 45, 72]) burst(s, 313, y);
}

function burst(s, x, y) {
  s.sparks.push({ x, y, age: 0 });
}

// Optional risk: leave a threatened lane in the last 400 ms. Judge when
// the pellet actually passes, not on tap. A train counts at most once.
function checkDodge(s, p) {
  if (s.tick - s.turnAt > dodgeWindow || s.lastDodgeWave === p.wave
    || s.tick < s.starUntil || s.invulnerable || s.lane === p.lane
    || Math.abs(p.y - lanes[p.lane]) > 7 || Math.abs(s.y - lanes[p.lane]) < 18) return;
  s.lastDodgeWave = p.wave;
  s.dodgeAt = s.tick;
  s.dodgeLane = p.lane;
  s.dodges++;
  s.totalDodges = (s.totalDodges || 0) + 1;
  if (s.dodges === 3) {
    s.dodges = 0;
    s.stars.push({ x: 216, y: lanes[s.lane], earnedAt:s.tick });
    s.notice = '三次险避 · 翼星来了';
  } else s.notice = '险避 · 再'+(3-s.dodges)+'次出翼星';
  s.noticeUntil = s.tick + HZ;
}

function simulate(s) {
  s.tick++;
  s.seconds = Math.floor(s.tick / HZ);
  // Baseline keeps climbing, approaching a readable limit. Even at the
  // fastest crest (258 px/s), successive fronts are over 0.57 s apart.
  const t = s.tick / HZ;
  const baseline = baseSpeed + 38 * t / (t + 90) + 88 * s.sector / (s.sector + 3);
  const target = baseline * phaseSpeeds[s.phase];
  s.speed += (target - s.speed) / HZ;
  const dx = s.speed / HZ;
  s.distance += dx;
  if (s.distance >= s.next) launch(s);
  if (s.pending && s.distance >= s.pending.fireAt) {
    volley(s, s.pending.lane, s.pending.shape, 296, s.pending.rate);
    s.pending = null;
    s.warnLane = -1;
  }
  const dy = lanes[s.lane] - s.y;
  s.y += Math.max(-2.25, Math.min(2.25, dy));
  if (s.invulnerable) s.invulnerable--;
  rewards(s, dx);
  for (const spark of s.sparks) spark.age++;
  while (s.sparks[0]?.age > 35) s.sparks.shift();

  if (s.tick % 20 === 1) s.shots.push({ x: X + 17, y: s.y });
  for (const shot of s.shots) shot.x += 370 / HZ;
  for (let i = s.drones.length - 1; i >= 0; i--) {
    const drone = s.drones[i];
    drone.x -= dx * (drone.rate || 0.86);
    if (drone.kind === 'weaver' && drone.x >= 134) drone.y = lanes[drone.lane] + 10 * Math.sin(drone.x / 22);
    // Surviving scouts peel away before reaching the player.
    if (drone.x < 134) drone.y += (drone.lane ? 1 : -1) * dx;
    if (drone.y < -10 || drone.y > 101) {
      s.drones.splice(i, 1);
      continue;
    }
    const hit = s.shots.findIndex(p => Math.abs(p.x - drone.x) <= 12 && Math.abs(p.y - drone.y) <= 7);
    if (hit !== -1) {
      s.shots.splice(hit, 1);
      s.drones.splice(i, 1);
      burst(s, drone.x, drone.y);
      s.kills++;
      s.charge = Math.min(fullCharge, s.charge + 1);
    }
  }
  hitCarrier(s);
  while (s.shots[0]?.x > 342) s.shots.shift();

  for (let i = s.bullets.length - 1; i >= 0; i--) {
    const p = s.bullets[i];
    const previousX = p.x;
    p.x -= dx * p.rate;
    if (p.spent || p.x < 5) {
      s.bullets.splice(i, 1);
      continue;
    }
    const spread = Math.max(0, Math.min(1, (328 - p.x) / 155));
    const ripple = p.shape === 2 ? 1 + 0.15 * Math.sin(p.x / 24) : 1;
    p.y = lanes[p.lane] + p.spread * (0.45 + 0.55 * spread) * ripple;
    if (p.kind === 'cross') {
      // Finish crossing well before the reaction zone. Each pellet keeps
      // its final lane for collision, warning arrows and the visible tail.
      const u = Math.max(0, Math.min(1, (296 - p.x) / 111));
      const bend = u * u * (3 - 2 * u);
      p.y = lanes[1 - p.lane] + (p.y - lanes[1 - p.lane]) * bend;
    }
    if (p.armor) {
      const hit = s.shots.findIndex(shot => Math.abs(shot.x - p.x) < 10 && Math.abs(shot.y - p.y) < 8);
      if (hit >= 0) {
        s.shots.splice(hit, 1);
        if (--p.armor === 0) {
          burst(s, p.x, p.y);
          s.bullets.splice(i, 1);
          continue;
        }
      }
    }
    // Only the cockpit center is vulnerable. A shield absorbs the whole
    // local volley, so adjacent pellets cannot take the same hit twice.
    if (s.tick >= s.starUntil && !s.invulnerable && (p.x - X) ** 2 + (p.y - s.y) ** 2 <= cockpitRadius ** 2) {
      burst(s, X, s.y);
      if (s.charge < fullCharge) {
        // The next wave may already be on screen and the pilot may be
        // switching lanes. Remember the actual collision for the recap.
        s.impact = { lane:p.lane, wave:p.wave, kind:p.kind, trailer:!!p.trailer };
        s.ended = 'hit';
        return;
      }
      s.charge = 0;
      s.invulnerable = 48;
      // A long train can outlast the flash. Absorb its remaining pellets.
      for (const other of s.bullets) if (other.wave === p.wave) other.spent = true;
    }
    if (previousX > X && p.x <= X) {
      checkDodge(s, p);
    }
  }
  // A campaign wave clears only after its last live pellet passes the
  // cockpit or is intercepted. The first pellet can lead a long train.
  if(s.campaignWaveGoal) {
    while(s.campaignLastWave<s.wave && s.campaignWaves<s.campaignWaveGoal) {
      const next=s.campaignLastWave+1;
      if(s.bullets.some(p=>p.wave===next && !p.spent && p.x>=X-cockpitRadius)) break;
      s.campaignLastWave=next;
      s.campaignWaves++;
    }
  }
}

function advance(progress, s) {
  const target = Math.floor(progress * s.duration * HZ / 1000 + 1e-6);
  if (Number.isFinite(target)) while (!s.ended && s.tick < target &&
    !(s.campaignWaves >= s.campaignWaveGoal) && !(s.carriers >= s.campaignCarrierGoal)) simulate(s);
  return s.ended ? 'lose' : null;
}

// The duck always pilots the fighter, including on the collection card.
export function drawFighter(ctx, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  for (const side of [-1, 1]) {
    path(ctx, middle, 3, [-13, side * 13, -6, side * 11, 7, 0]);
    rect(ctx, -13, side * 6 - 1, 10, 2);
  }
  rect(ctx, -12, -3, 22, 6);
  rect(ctx, 10, -2, 5, 4);
  rect(ctx, 15, -1, 3, 2);
  rect(ctx, -10, -10, 20, 20);
  rect(ctx, -9, -9, 18, 18, '#111111');
  rect(ctx, -7, 1, 11, 6);
  rect(ctx, -3, -6, 8, 10);
  rect(ctx, 1, -4, 2, 2, '#111111');
  rect(ctx, 4, -1, 4, 3, middle);
  rect(ctx, -6, 3, 5, 2, quiet);
  ctx.restore();
}

// The next warning can point elsewhere while the old lane is still blocked.
// Follow the nearest live wave, including the empty space between echoes.
// At 90 px ahead even the second echo is already in range when the first
// passes. The lane stays marked through the back edge of the cockpit.
function approachingTail(s) {
  if (s.ended) return null;
  let front;
  for (const p of s.bullets) {
    if (p.spent || p.x < X-cockpitRadius || p.x > X+90) continue;
    if (!front || p.x < front.x) front=p;
  }
  if (!front || (front.shape!==3 && front.kind!=='echo')) return null;
  return front;
}

function tailCue(s,front) {
  const safe=front.lane?'上路':'下路';
  if (s.lane===front.lane) return '点一下去'+safe;
  const tail=front.kind==='echo'?'回声':front.kind==='beam'?'光束':'尾弹';
  return '留在'+safe+'，等'+tail+'过去';
}

// Reuse the opening signs when a carrier locks on. A new sight can already
// be on the other lane while the previous fan is still crossing the cockpit.
// The scheduler guarantees arrival order, even when the newer wave is faster.
function guidedWave(s) {
  const lock=s.hp && s.bossKind==='lock';
  if ((!lock && (s.sector || s.beat>3)) || s.ended || s.tick<s.starUntil) return null;
  let front=null;
  for (const p of s.bullets) {
    if (!p.spent && p.x>=X-cockpitRadius && (lock || p.wave<=2) && (!front || p.wave<front.wave)) front=p;
  }
  return front || (lock ? s.pending : null);
}

// After the two teaching waves the player can read the field unaided
// until a wave is close. Ease from 680 to 520 ms across the first five
// sectors. Cover the 82 px gap between echoes even at low speed.
function nearbyWave(s) {
  if(s.ended || s.tick<s.starUntil) return null;
  const taught=guidedWave(s);
  if(taught) return taught;
  let front=null;
  for(const p of s.bullets) {
    if(p.spent || p.x<X-cockpitRadius) continue;
    if(!front || p.x<front.x) front=p;
  }
  if(!front) return null;
  const seconds=.68-.04*Math.min(4,s.sector);
  const lead=Math.max(90,cockpitRadius+front.rate*s.speed*seconds);
  return front.x<=X+lead?front:null;
}

// Offer the optional catch only if the regular tail signal won't ask
// the player to reverse again before contact. Check the actual flight,
// including a late response and a shield hit, without advancing the run.
function wingCue(s,front) {
  if(front || s.ended || s.invulnerable || s.tick<s.starUntil) return null;
  const star=approachingWingStar(s);
  if(!star) return null;
  const turn=star.y!==lanes[s.lane];
  function catches(delay) {
    const trial=rehearsal(s);
    const target=trial.stars[s.stars.indexOf(star)];
    while(target.x>X-catchRadius && trial.stars.includes(target)) {
      if(turn && trial.tick===s.tick+delay) switchLane(trial);
      simulate(trial);
      if(trial.ended || trial.invulnerable) return false;
      if(trial.earnedAt===trial.tick && !trial.stars.includes(target))
        return !turn || trial.tick>s.tick+delay;
      const wave=nearbyWave(trial);
      if(wave && wave.lane===trial.lane) return false;
    }
    return false;
  }
  if(!catches(0)) return null;
  return turn ? (catches(22)?'switch':null) : 'hold';
}

function focusHint(s,exit,front,wing) {
  if(s.ended) return s.impact ? impactAdvice(s) : '看左侧，双箭头换道';
  if(front===undefined) front=nearbyWave(s);
  if(exit===undefined) exit=laneExit(s,true,front);
  if(wing===undefined) wing=wingCue(s,front);
  if(exit==='switch') return s.lane?'点一下，换到上路':'点一下，换到下路';
  if(exit==='hold') return '保持，先别换道';
  if(s.tick<s.starUntil && s.earnedAt!=null && s.tick-s.earnedAt<HZ) return '接住翼星，星光护体！';
  if(s.tick<s.starUntil) return s.starUntil-s.tick<=HZ?'护体将尽':'星光护体，自由换道';
  if(wing) return wing==='hold'?'保持，接翼星':'点一下，接翼星';
  if(front) {
    if(front.lane===s.lane) return s.lane?'点一下，换到上路':'点一下，换到下路';
    if(!s.sector && front.wave===1 && s.y===lanes[s.lane]) return '保持 · 长按可暂停';
    if(front.kind==='echo') return '保持，等两波过去';
    return front.shape===3?'保持，等整串过去':'保持，等白弹过去';
  }
  if(s.phase===3) return '母舰退场，下一轮加速';
  if(s.invulnerable) return '护盾挡住了';
  if(approachingWingStar(s)) return '翼星来了';
  if(s.tick-s.dodgeAt<HZ) return s.dodges?'险避！再来'+(3-s.dodges)+'次':'翼星来了';
  if(s.hp) return bossName(s)+'，看左侧';
  if(s.beat===8) return '母舰快到了';
  if(!s.sector && s.beat<=4) return '等左侧双箭头';
  return !s.sector?'菱形亮心，换道算险避':'第'+(s.sector+1)+'轮，等双箭头';
}

function lockAdvice(s) {
  const hit=s.impact;
  const overlap=s.pending?.lane===1-hit.lane ||
    s.bullets?.some(p=>!p.spent && p.wave>hit.wave && p.lane!==hit.lane);
  return overlap ? '先躲旧弹，再躲新锁定' : '看锁定，提早换道';
}

function routeCue(s,front) {
  const safe=front.lane?'上路':'下路';
  return s.lane===front.lane ? '点一下去'+safe : '留在'+safe+'，等白弹过去';
}

function switchLane(s) {
  // Rapid reversals in transit cannot manufacture a last-second dodge.
  s.turnAt = s.y === lanes[s.lane] && s.tick >= s.starUntil && !s.invulnerable ? s.tick : -HZ;
  s.lane = 1 - s.lane;
}

function rehearsal(s) {
  const trial={...s,bag:s.bag.slice()};
  for(const key of ['bullets','drones','shots','stars','sparks']) trial[key]=s[key].map(p=>({...p}));
  return trial;
}

// In the last second of a star the lane may already contain a whole
// train. Look through expiry and the next 400 ms. Only suggest a switch
// when staying costs a shield or the run, and a real switch avoids both.
// A second star, a vanishing mine or the end of a wave can change the call.
function starExit(s,showHold=false) {
  const left=s.starUntil-s.tick;
  const settled=s.y===lanes[s.lane];
  if(left<=0 || left>HZ || s.ended || (!showHold && !settled)) return null;
  const until=s.starUntil+dodgeWindow;
  function exposed(delay) {
    const trial=rehearsal(s);
    while(trial.tick<until) {
      if(trial.tick===s.tick+delay) switchLane(trial);
      simulate(trial);
      if(trial.ended || trial.invulnerable) return true;
    }
    return false;
  }
  if(exposed(-1)) return settled && !exposed(0) && !exposed(15)?'switch':null;
  // A successful tap can still be undone before the star fades. Confirm
  // the safe lane even in transit, but stay quiet if both routes work.
  return showHold && exposed(0) && exposed(15)?'hold':null;
}

function laneExit(s,focus,front) {
  const exit=starExit(s,focus);
  if(exit || !focus || !front || !(s.campaignWaveGoal || s.campaignCarrierGoal)) return exit;
  // After protection ends, the centre of a fan may have passed while
  // its outer pellets are still alongside the player. Crossing that fan
  // could be the only route that causes a hit. Check the actual collision.
  const elapsed=s.tick-s.starUntil;
  if(!s.starUntil || elapsed<0 || elapsed>=dodgeWindow || front.lane!==s.lane) return null;
  function exposed(turn) {
    const trial=rehearsal(s);
    if(turn) switchLane(trial);
    for(let i=0;i<dodgeWindow;i++) {
      simulate(trial);
      if(trial.ended || trial.invulnerable) return true;
      if(trial.campaignWaves>=trial.campaignWaveGoal || trial.carriers>=trial.campaignCarrierGoal) break;
    }
    return false;
  }
  return exposed(true) && !exposed(false) ? 'hold' : null;
}

// Rehearse the same ticks as an actual press. A distance-only flash is
// misleading when a star, an intercepted mine or a second wave intervenes.
function earnsDiamond(s,delay) {
  const trial=rehearsal(s);
  for(let i=0;i<delay+dodgeWindow;i++) {
    if(i===delay) switchLane(trial);
    simulate(trial);
    if(trial.ended || trial.invulnerable) return false;
  }
  return trial.dodgeAt>s.tick+delay;
}

function diamondReady(s) {
  if(s.ended || s.invulnerable || s.tick<s.starUntil || s.y!==lanes[s.lane]) return false;
  // Cull distant waves before copying. The extra speed allowance covers
  // acceleration through the next 400 ms. Leave 125 ms to react.
  if(!s.bullets.some(p=>!p.spent && p.wave!==s.lastDodgeWave && p.lane===s.lane &&
    p.x>X && p.x-X<=(s.speed+60)*p.rate*dodgeWindow/HZ)) return false;
  return earnsDiamond(s,0) && earnsDiamond(s,15);
}

function laneSignal(c,s,first,view,exit) {
  // One instrument between the lanes. A bank changes the direction of
  // the arrows immediately, without moving the next decision away.
  const y=view?.focusPlay?45:lanes[s.lane], d=s.lane?-1:1;
  if(view?.lessonMark) {
    rect(c,1,y-11,29,22,'#101010');
    drawLessonMark(c,16,y,view);
    return;
  }
  // A press is ignored during takeoff. Reserve the arrow's position,
  // but light the switch sign only on the first playable frame.
  if(view?.focusPlay && view.cue!=null) {
    const count=view.reducedMotion?3:Math.min(3,1+Math.floor(view.cue*3));
    for(let i=0;i<count;i++) rect(c,13+i*6,y-2,4,4,middle);
    return;
  }
  const ready=diamondReady(s);
  if(!first && !ready && !exit) return;
  rect(c,1,y-10,30,21,'#101010');
  if(exit==='hold' || (first && first.lane!==s.lane)) {
    for(const x of [10,19]) rect(c,x,y-6,4,13,bright);
    return;
  }
  if(first || exit) {
    // Only a tap gets a white tile. Leave the nearby dodge diamond clear.
    if(view?.focusPlay) rect(c,13,y-9,17,19,bright);
    for(const offset of [-4,3]) {
      const v=y+offset*d;
      path(c,view?.focusPlay?'#101010':bright,2.5,[15,v-2*d,21,v+3*d,27,v-2*d]);
    }
  }
  if(ready) {
    const x=first?7:16, r=first?5:7;
    path(c,bright,2,[x-r,y,x,y-r,x+r,y,x,y+r,x-r,y]);
    rect(c,x-1.5,y-1.5,3,3,bright);
  }
}

// Keep the same silhouette from the three-diamond reward to the tiny
// pin behind the ship. Ordinary supply stars never grow wings or a face.
function starShape(c,x,y,wings,caught=false) {
  if(wings!=null) for(const d of [-1,1]) {
    const tip=y-5-wings*6;
    path(c,bright,2,[x+d*10,y+1,x+d*18,tip]);
    path(c,bright,2,[x+d*18,tip,x+d*17,tip+5,x+d*12,y+5,x+d*8,y+5]);
  }
  path(c,bright,1.7,[x,y-9,x+3,y-3,x+9,y-2,x+4,y+2,x+5,y+8,x,y+5,
    x-5,y+8,x-4,y+2,x-9,y-2,x-3,y-3,x,y-9]);
  if(caught) {
    c.fillStyle=bright;
    c.fill();
    for(const d of [-1,1]) rect(c,x+d*2-1,y-1,2,4,'#080808');
  }
}

function drawMeters(ctx,s,presentation,dim) {
  const focus=presentation?.focusPlay;
  // Only outgoing pellets can enter x < 30, well behind the collision
  // boundary at x=45. Keep them from erasing a newly raised pennant.
  if (presentation?.chase) drawFlightTarget(ctx,s,presentation.chase,focus || presentation.reducedMotion,HZ,focus ? middle : bright);
  // The same outgoing fan can otherwise hide the diamond it just earned.
  const shift=focus?19:0;
  rect(ctx,1,38+shift,31,18,'#080808');
  if(!focus || s.charge) for (let i = 0; i < fullCharge; i++) rect(ctx, 3 + i * 5, 39+shift, 3.5, 3, i < s.charge ? (focus?middle:bright) : dim);
  if(!focus || s.dodges || s.tick-s.dodgeAt<42) for (let i = 0; i < 3; i++) {
    const x = 7 + i * 10;
    const pulse = s.tick - s.dodgeAt < 42 && (!s.dodges || i === s.dodges - 1);
    const size = pulse && !presentation?.reducedMotion ? 4 : 3;
    const y=50+shift;
    path(ctx, pulse ? bright : i < s.dodges ? (focus?middle:bright) : dim, 2,
      [x-size,y,x,y-size,x+size,y,x,y+size,x-size,y]);
    if(i<s.dodges) rect(ctx,x-1.5,y-1.5,3,3,focus&&!pulse?middle:bright);
  }
  // Carry a hollow diamond from the vacated lane into its meter. Keep it
  // behind the cockpit, away from approaching pellets and collectible stars.
  const drift = (s.tick-s.dodgeAt)/38;
  if (drift>=0 && drift<1 && s.dodgeLane != null && !presentation?.reducedMotion) {
    const target = 7 + ((s.dodges+2)%3)*10;
    const x = 35 + (target-35)*drift - 4*Math.sin(Math.PI*drift);
    const y = lanes[s.dodgeLane] + (50+shift-lanes[s.dodgeLane])*drift;
    const r = 6 - 3*drift;
    path(ctx,bright,1.6,[x-r,y,x,y-r,x+r,y,x,y+r,x-r,y]);
  }
  if(s.earnedStars) {
    const t=(s.tick-s.earnedAt)/HZ;
    const flap=presentation?.reducedMotion || t>=1 ? .5 : .5+.5*Math.sin(4*Math.PI*t);
    rect(ctx,1,75,30,16,'#080808');
    ctx.save();
    ctx.translate(16,83);
    ctx.scale(.72,.72);
    starShape(ctx,0,0,flap,true);
    ctx.restore();
  }
}

// Once contact is impossible, let the trail die before it can be
// mistaken for the next signal behind the cockpit. Keep frozen impacts.
function recede(ctx,x,y) {
  if(x>32) rect(ctx,x-1,y-1,2,2,quiet);
}

function draw(ctx, _progress, s, presentation) {
  const dim = '#454545';
  // The collection result and the replay must show the same contact,
  // even when the host uses the wider result layout.
  const impact=s.ended==='hit' && !!s.impact;
  const focus=impact || presentation?.focusPlay;
  const front=impact?null:focus?nearbyWave(s):guidedWave(s);
  const exit=impact?null:laneExit(s,focus,front);
  const wing=focus && !impact && !presentation.lessonMark ? wingCue(s,front) : null;
  // A port and its route are one warning. Lighting just the next port
  // during an echo gap can tell the player to leave the only safe lane.
  const deferWarning=focus && !impact && !!(front || exit || wing);
  if(impact) {
    ctx.save();
    ctx.globalAlpha=.35;
  }
  drawSector(ctx, s);
  // Paint the route behind every moving object, including high spread pellets.
  if(!focus) drawApproach(ctx, s);
  if (s.phase === 3) drawBreakup(ctx, (s.tick-s.breakupAt)/HZ);
  if (s.hp) {
    drawCarrier(ctx, s, presentation?.avatar, deferWarning, focus && !impact);
    const y = lanes[s.weak];
    path(ctx, bright, 1.5, [301,y-8,295,y-8,295,y+8,301,y+8]);
    path(ctx, bright, 1.5, [310,y-8,316,y-8,316,y+8,310,y+8]);
    rect(ctx, 302, y-2, 5, 4, bright);
  } else if (s.campaignWaveGoal) drawDistantCarrier(ctx, presentation?.avatar);
  // A distant sight can already point to the opposite lane. Read only
  // the live wave at the tail until the last edge has cleared the ship.
  if (!impact && s.warnLane >= 0 && !deferWarning) drawWarning(ctx, s);
  const tail=!focus && approachingTail(s);
  if (tail) drawTail(ctx,s,tail,X-cockpitRadius);
  for (const star of s.stars) {
    const { x, y } = star;
    if(focus && !impact && x<=X-catchRadius) { recede(ctx,x,y); continue; }
    // Three earned diamonds converge on the bonus star in its own lane.
    const age=star.earnedAt==null?1:(s.tick-star.earnedAt)/72;
    if(age>=0 && age<1) for(let i=-1;i<=1;i++) {
      const spread=presentation?.reducedMotion ? .5 : 1-age;
      const u=x+25+spread*(i?9:21), v=y+i*(9+5*spread);
      path(ctx,bright,1.6,[u-3,v,u,v-3,u+3,v,u,v+3,u-3,v]);
    }
    starShape(ctx,x,y,star.earnedAt==null?null:presentation?.reducedMotion ? .5 :
      .5+.5*Math.cos((s.tick-star.earnedAt)*Math.PI/36));
  }
  if(!focus) for (const y of lanes) {
    // The destination responds on the tap itself, even before the next tick.
    const turning = s.y !== lanes[s.lane] && y === lanes[s.lane];
    path(ctx, turning ? bright : quiet, turning ? 2.5 : 1.5, [14, y - 4, 19, y, 14, y + 4]);
    if (!s.hp) path(ctx, quiet, 1.5, [331, y - 5, 326, y, 331, y + 5]);
  }
  for (const p of s.shots) if (p.x < (s.hp ? 304 : 335)) rect(ctx, p.x - 4, p.y - 1, 8, 2, middle);
  for (const d of s.drones) drawDrone(ctx, d);
  // The widest fans can graze the top strip. Clear behind them before drawing
  // any pellets so their white outlines stay distinct from the route cells.
  if (!s.hp) for (const p of s.bullets) {
    if (!p.spent && p.x >= 226 && p.x <= 338 && p.y < 18) {
      rect(ctx, p.x - 6, p.y - 6, p.rate > 1.1 ? 18 : 12, 12, '#080808');
    }
  }
  // Keep the star ring and the next dangerous wave legible together.
  // Speed eases towards a target no lower than slowestTarget. Even at
  // that floor, these pellets clear the cockpit before the last protected
  // tick. Leave uncertain tails bright, including across a boss breakup.
  const covered=focus && !impact
    ? Math.max(0,s.starUntil-s.tick-1)*Math.min(s.speed,slowestTarget)/HZ : 0;
  for (const p of s.bullets) {
    if (p.spent || p.x > (s.hp ? 294 : 338)) continue;
    if(focus && !impact && p.x<X-cockpitRadius) { recede(ctx,p.x,p.y); continue; }
    const passes=covered>0 && p.x-(X-cockpitRadius)<covered*p.rate;
    const face=passes?quiet:bright, trail=passes?dim:middle;
    if (p.armor) {
      circle(ctx, p.x, p.y, 5, face, 1.5);
      for (const side of [-1, 1]) {
        rect(ctx, p.x + side * 7 - 1, p.y - 1, 3, 2, face);
        rect(ctx, p.x - 1, p.y + side * 7 - 1, 2, 3, face);
      }
      if (p.armor === 2) rect(ctx, p.x - 2, p.y - 2, 4, 4, face);
      continue;
    }
    if (p.kind === 'beam') {
      const length = p.link ? 11 : 3;
      rect(ctx, Math.max(0, p.x - length), p.y - 4, length + 1, 8, trail);
      rect(ctx, Math.max(0, p.x - length), p.y - 2, length + 1, 4, face);
      continue;
    }
    if (p.rate > 1.1) rect(ctx, p.x + 4, p.y - 0.7, 6, 1.4, trail);
    circle(ctx, p.x, p.y, 2.5, face, 2.5);
  }
  for (const spark of s.sparks) {
    // The health chips already show single and double hits. Save the
    // large port bursts for the breakup, when there is nothing to dodge.
    if(focus && !impact && s.hp && spark.x===portX) continue;
    const radius = 4 + spark.age * 0.4;
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const x = spark.x + Math.cos(angle) * radius;
      const y = spark.y + Math.sin(angle) * radius;
      if (x > 1 && x < 340 && y > 1 && y < 89) rect(ctx, x, y, 2, 2, spark.age < 16 ? bright : middle);
    }
  }
  if(impact) ctx.restore();
  // In a lesson the nearby clock, arrow or check owns the tail. Do not
  // let a moving reward or a row of diamonds compete with that signal.
  if (!impact && !presentation?.lessonMark) drawMeters(ctx,s,presentation,dim);
  const flame = 5 + Math.floor(s.tick / 6) % 5;
  const bank = Math.sign(lanes[s.lane]-s.y);
  for (const side of [-1, 1]) {
    const y = s.y + side*6;
    if (bank) path(ctx,middle,2,[X-15,y,X-16-flame,y-bank*8]);
    else rect(ctx,X-15-flame,y-1,flame,2,middle);
  }
  drawFighter(ctx, X, s.y);
  // The optional passenger sits behind the pilot, inside the shield.
  // It travels with the cockpit and never participates in collision tests.
  if(s.rabbitAboard) {
    const t=presentation?.cue==null || presentation.reducedMotion ? 1
      : Math.min(1,Math.max(0,presentation.cue)/.8);
    const x=X-6,y=s.y-5;
    if(t<1) {
      const u=t*t*(3-2*t), scale=1-.5*u;
      const a=boardingX+(x-boardingX)*u;
      const b=boardingY+(y-boardingY)*u-6*Math.sin(Math.PI*u);
      ctx.save();
      ctx.translate(a,b);
      ctx.scale(scale,scale);
      ctx.translate(-a,-b);
      carrotGlider(ctx,a,b,Math.min(1,2*(1-u)));
      ctx.restore();
    } else {
      rect(ctx,x-5,y-5,10,10,'#111111');
      rect(ctx,x-4,y-4,8,8,middle);
      for(const d of [-1,1]) {
        rect(ctx,x+2*d-1,y-10,2,7,middle);
        rect(ctx,x+2*d-1,y-1,1,2,'#111111');
      }
    }
  }
  if (s.tick < s.starUntil) {
    // Four one-second arcs unwind towards the top. A small star rides
    // the edge instead of flashing over incoming pellets.
    const left=(s.starUntil-s.tick)/HZ, quarter=Math.PI/2;
    circle(ctx,X,s.y,19,dim,1.5);
    ctx.strokeStyle=bright;
    ctx.lineWidth=3;
    for(let i=0;i<4 && i<left;i++) {
      const a=(i-1)*quarter+.12;
      ctx.beginPath();
      ctx.arc(X,s.y,19,a,a+(quarter-.24)*Math.min(1,left-i));
      ctx.stroke();
    }
    const angle=((presentation?.reducedMotion?Math.ceil(left):left)-1)*quarter;
    const x=X+19*Math.cos(angle), y=s.y+19*Math.sin(angle);
    rect(ctx,x-4,y-1,8,2,bright);
    rect(ctx,x-1,y-4,2,8,bright);
  } else if (s.charge === fullCharge || s.invulnerable) circle(ctx, X, s.y, 19, s.invulnerable ? quiet : middle, 1.5);
  // The cockpit is drawn over the final pellet. On the frozen replay,
  // bring that contact back into view without changing the recording.
  if(impact) {
    for(let i=s.bullets.length-1;i>=0;i--) {
      const p=s.bullets[i];
      if(p.spent || p.wave!==s.impact.wave || p.lane!==s.impact.lane ||
          (p.x-X)**2+(p.y-s.y)**2>cockpitRadius**2) continue;
      for(const a of [-1,1]) for(const b of [-1,1]) {
        const ray=[p.x+7*a,p.y+7*b,p.x+12*a,p.y+12*b];
        path(ctx,'#000000',5,ray);
        path(ctx,bright,2.5,ray);
      }
      circle(ctx,p.x,p.y,4,'#000000',5);
      circle(ctx,p.x,p.y,3,bright,3);
      break;
    }
  }
  if (!impact && !presentation?.campaignSettled) laneSignal(ctx,s,front,presentation,exit || wing);
  // Share this frame’s prediction with the caption, including a tap
  // between simulation ticks. Never cache it on replayable game state.
  // Teach the fixed sign through the first pass. Once its tail clears,
  // the sign and the shrinking ring carry the rest of the run.
  if(focus && presentation?.teachSign && !impact) {
    if(front?.wave!==1 || s.sector) return '';
    return front.lane!==s.lane
      ? '保持 · 长按可暂停' : '双箭头点，双竖线等';
  }
  if(focus) return focusHint(s,exit,front,wing);
}

export const endlessFlight = {
  id: 'endless-flight', type: 'endless-flight', title: '码鸭穿星海', endless: true,
  action: '单击换道',
  prompt: '单击换道躲白弹，自动开火。双箭头换道，双竖线停手',
  musicTrack: 'boss',
  winLine: 'to be continue', loseLine: 'to be continue',
  create(source = Math.random, profile = {}) {
    const s = { duration: profile.duration || 1000, seed: Math.floor(source() * 4294967296) >>> 0,
      tick: 0, seconds: 0, speed: 96, distance: 0, next: 0, beat: 0, phase: 0,
      lane: 0, y: lanes[0], kills: 0, charge: 0, invulnerable: 0, ended: null,
      turnAt: -HZ, dodgeAt: -HZ, lastDodgeWave: -1, dodges: 0, earnedStars:0, earnedAt:null,
      sector: 0, bossKind: null, tail: 0, starUntil: 0, wave: 0, bag: [], hp: 0, maxHp: 0, flashUntil: 0, weak: 0, carriers: 0, warnLane: -1, pending: null,
      stars: [], notice: '', noticeUntil: 0, bullets: [], drones: [], shots: [], sparks: [] };
    launch(s);
    return s;
  },
  bossNames, bossTip, focusHint,
  // Preview drills start with a fresh fighter and the same boss rules.
  practiceBoss(s, sector) {
    if (!Number.isSafeInteger(sector) || sector < 0 || s.tick !== 0) return;
    Object.assign(s, { sector, beat: 8, next: 0, tail: 0, bullets: [], drones: [],
      speed: 96 + 88 * sector / (sector + 3) });
    launch(s);
  },
  instruction() { return this.prompt; },
  hint(_progress, s) {
    if (s.tick < s.starUntil) {
      const seconds = Math.ceil((s.starUntil - s.tick) / HZ);
      if(starExit(s)) return s.seconds+' 秒 · 无敌将尽 · 点一下去'+(s.lane?'上路':'下路');
      if(s.earnedAt!=null && s.tick-s.earnedAt<HZ) return s.seconds+' 秒 · 接住翼星！无敌 '+seconds+' 秒';
      const target = s.hp ? bossName(s) + ' ' + s.hp + '/' + s.maxHp : seconds === 1 ? '准备躲弹' : '穿过白弹';
      return s.seconds + ' 秒 · 无敌 ' + seconds + ' 秒 · ' + target;
    }
    const shield = s.invulnerable ? '护盾抵挡' : s.charge === fullCharge ? '护盾就绪' : `护盾 ${s.charge}/${fullCharge}`;
    if (s.hp) {
      const tail=approachingTail(s);
      const front=guidedWave(s);
      const tip = tail ? tailCue(s,tail) : s.bossKind==='lock'
        ? bossName(s)+' · '+(front ? routeCue(s,front) : '等下次锁定') : bossCue(s);
      return `${s.seconds}秒 · ${s.hp}/${s.maxHp} · ${tip}`;
    }
    // Teach the first two volleys in arrival order. Do not send the player
    // back while a tail still occupies the lane, even if a new warning fires.
    const front=guidedWave(s);
    if (front) return s.seconds + ' 秒 · ' + routeCue(s,front);
    const tail=approachingTail(s);
    const reward=approachingWingStar(s);
    const cue = tail ? tailCue(s,tail)
      : s.warnLane >= 0 ? (s.warnLane ? '锁定下路' : '锁定上路')
      : reward ? '三次险避 · '+(reward.y===lanes[0]?'上':'下')+'路翼星'
      : s.tick < s.noticeUntil ? s.notice
      : s.stars.length ? '接星无敌'
      : s.bullets.some(p => p.shape === 3 && p.x > X) ? '等尾弹通过'
      : s.beat === 8 && s.phase !== 3 ? '最后一格，母舰将至'
      : !s.sector && s.phase === 0 ? '右上八格走完见母舰'
      : !s.sector && s.phase === 1 ? '左侧亮菱形，换道攒星'
      : s.phase === 3 ? '补给' : '第' + (s.sector + 1) + '轮';
    return `${s.seconds} 秒 · ${cue} · ${shield}`;
  },
  endHint(s) {
    if (s?.ended !== 'hit') return '';
    if(!s.totalDodges) return impactAdvice(s);
    // The glasses prepend the campaign heading on the same 344 px line.
    const hit=s.impact;
    const advice=hit?.trailer?'等尾弹过完':hit?.kind==='beam'?'等光束过去':
      hit?.kind==='echo'?'等两波都过':hit?.kind==='mine'?'雷还在就换道':
      hit?.kind==='cross'?'看弯弹落点':hit?.kind==='lock'?lockAdvice(s):
      hit?.lane?'提早去上路':'提早去下路';
    return '险避'+s.totalDodges+'次 · '+advice;
  },
  summary(s) { return `本次生存 ${s.seconds} 秒` + (s.carriers ? ` · 击破母舰 ${s.carriers} 艘` : ''); },
  starPart(s) { return s && s.tick < s.starUntil ? 4 - Math.ceil((s.starUntil - s.tick) / HZ) : null; },
  pace(s) { return s.speed / 96; },
  step: advance,
  tap(progress, s) {
    const verdict = advance(progress, s);
    if (!verdict) switchLane(s);
    return verdict;
  },
  failed(_progress, s) { return Boolean(s.ended); },
  timeout() { return false; },
  perfect() { return false; },
  draw,
};

function impactAdvice(s) {
  const hit = s.impact;
  if (!hit) return '白弹靠近前，点一下换道';
  if (hit.trailer) return '撞到尾弹，等整串过去再回来';
  if (hit.kind === 'beam') return '等光束尾端过去再回来';
  if (hit.kind === 'echo') return '同路还有第二波，等两波都过';
  if (hit.kind === 'mine') return '雷没打碎，先换道避开';
  if (hit.kind === 'cross') return '弯弹会换道，看箭头避开落点';
  if (hit.kind === 'lock') return lockAdvice(s);
  return hit.lane ? '下路来弹，点一下去上路' : '上路来弹，点一下去下路';
}
