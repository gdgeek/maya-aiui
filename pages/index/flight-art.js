import { bright, middle, quiet, path, rect, circle } from './catalog-art.js';

// Keep the scenery below the contrast of scouts, pickups and white hazards.
const shadow = '#242424';
const rim = '#484848';
const ink = '#101010';

function hull(ctx, color, points) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.fill();
}

function rings(ctx, distance) {
  const x = 202 + 48 * Math.cos(distance / 920);
  circle(ctx, x, 44, 27, rim, 1.2);
  path(ctx, shadow, 3, [x - 21, 33, x + 11, 25]);
  path(ctx, shadow, 2, [x - 12, 63, x + 21, 55]);
  path(ctx, rim, 1.5, [x - 28, 46, x - 49, 59, x - 43, 60,
    x - 14, 54, x + 32, 38, x + 49, 29, x + 42, 28, x + 23, 31]);
  circle(ctx, x - 69, 26, 7, shadow, 2);
}

function belt(ctx, distance) {
  for (let i = 0; i < 11; i++) {
    const size = 5 + i * 7 % 11;
    const x = 360 - (i * 103 + distance * (size + 4) / 110) % 376;
    const r = Math.min(size, x - 1, 342 - x);
    if (r < 1) continue;
    const y = (i % 2 ? 69 : 21) + 5 * Math.sin(i + distance / 180);
    hull(ctx, shadow, [x - r, y, x - r / 2, y - r, x + r / 2, y - r * 0.7,
      x + r, y, x + r / 3, y + r, x - r * 0.8, y + r / 2]);
    path(ctx, rim, 1, [x - r, y, x - r / 2, y - r, x + r / 2, y - r * 0.7]);
    path(ctx, ink, 1, [x - r / 2, y - r, x, y, x + r, y]);
  }
}

function dock(ctx, distance) {
  for (const side of [-1, 1]) {
    const y = 45 + side * 38;
    rect(ctx, 2, y, 340, 2, shadow);
    for (let i = 0; i < 6; i++) {
      const x = 342 - (i * 68 + distance * 0.23) % 408;
      if (x < 1 || x > 298) continue;
      const lift = side * Math.min(1, (x - 1) / 22, (298 - x) / 22);
      path(ctx, rim, 1.5, [x, y, x + 9, y - lift * 8, x + 35, y - lift * 8, x + 43, y]);
      rect(ctx, x + 12, y - lift * 4, 19, 2, shadow);
      rect(ctx, x + 20, y - lift * 12, 4, 5 * Math.abs(lift), rim);
    }
  }
}

function comets(ctx, distance) {
  for (let i = 0; i < 12; i++) {
    const x = 344 - (i * 71 + distance * (0.22 + i % 3 * 0.09)) % 410;
    const y = (i * 31 % 125) - 75 + (344 - x) / 3;
    const length = Math.min(30, 342 - x, (y - 2) * 3);
    if (x < 2 || y > 89 || length < 1) continue;
    const head = Math.min(9, length);
    path(ctx, shadow, 1, [x, y, x + length, y - length / 3]);
    path(ctx, rim, 2, [x, y, x + head, y - head / 3]);
  }
}

const sectors = [rings, belt, dock, comets];

// Eight approach beats include a rest and variable warning delays. Mark the
// current beat with a frame rather than promising a fixed time or kill count.
// The carrier's health bar takes this exact corner when it arrives.
export function drawApproach(ctx, s) {
  if (s.hp) return;
  const cleared = s.phase === 3;
  const current = cleared ? 8 : Math.max(0, Math.min(7, s.beat - 1));
  rect(ctx, 232, 1, 109, 11, ink);
  for (let i = 0; i < 8; i++) {
    const x = 234 + 11 * i;
    if (i < current) rect(ctx, x, 4, 9, 5, middle);
    else if (i === current) {
      rect(ctx, x, 3, 9, 7, bright);
      rect(ctx, x + 2, 5, 5, 3, ink);
    } else rect(ctx, x, 6, 9, 2, quiet);
  }
  if (cleared) {
    path(ctx, bright, 2, [326,6,330,10,339,2]);
    return;
  }
  // Match the slanted eyes and grille of the offline carrier portrait.
  const face = current === 7 ? bright : quiet;
  rect(ctx, 325, 1, 15, 11, face);
  rect(ctx, 326, 2, 13, 9, ink);
  for (const side of [-1, 1]) {
    rect(ctx, 332 + side * 4 - 1, 3, 3, 2, face);
    rect(ctx, 332 + side * 2 - 1, 5, 3, 2, face);
  }
  for (let x = 329; x <= 335; x += 3) rect(ctx, x, 8, 1, 2, face);
}

// The upper-left pocket ends before the shield, lane arrow and tail ruler.
// A hollow pennant marks a record to catch, a solid one a tie. Once beaten,
// the crown stays while the same strip starts measuring the next short leg.
export function drawFlightTarget(ctx, s, chase, still, hz, tone=bright) {
  const age=(s.tick-chase.at)/hz;
  const reached=chase.event && age>=0 && age<0.6;
  const fraction=still ? 0 : (s.tick%hz)/hz;
  const span=Math.max(1,chase.target-chase.start);
  // Keep counting the next second even while the check is visible.
  const progress=Math.max(0,Math.min(1,(chase.score+fraction-chase.start)/span));
  rect(ctx,1,1,29,15,ink);
  rect(ctx,3,13,19,2,quiet);
  if(progress>0) rect(ctx,3,13,19*progress,2,tone);
  if(chase.record) {
    hull(ctx,tone,[17,5,20,8,23,2,26,8,29,5,27,12,19,12]);
  } else if(chase.kind==='tie' || chase.kind==='break') {
    rect(ctx,21,2,2,13,tone);
    const flag=[22,3,29,6,22,9,22,3];
    if(chase.kind==='break') hull(ctx,tone,flag);
    path(ctx,tone,1.5,flag);
  } else {
    rect(ctx,21,9,2,6,middle);
  }
  if(reached) {
    const y=8-(still ? 0 : 2*Math.sin(Math.PI*age/0.6));
    path(ctx,tone,2,[5,y,8,y+3,14,y-3]);
  }
}

export function drawSector(ctx, s) {
  for (let i = 0; i < 29; i++) {
    const depth = i % 3 + 1;
    const x = 339 - (i * 97 + s.distance * depth * 0.13) % 336;
    rect(ctx, x, 3 + i * 53 % 85, depth, 1, rim);
  }
  sectors[(s.sector || 0) % sectors.length](ctx, s.distance);
}

export function drawDrone(ctx, d) {
  if (d.y < 8 || d.y > 82 || d.x < 10 || d.x > 334) return;
  ctx.save();
  ctx.translate(d.x, d.y);
  if (d.kind === 'weaver') {
    // Split hull with two swept antennae and a suspended square eye.
    for (const side of [-1, 1]) {
      path(ctx, middle, 2, [-8, side * 6, -4, side * 4, 4, side * 4, 8, 0]);
    }
    rect(ctx, -4, -2, 5, 4, middle);
  } else if (d.kind === 'wing') {
    hull(ctx, middle, [-9, 0, 7, -7, 3, -2, 8, 0, 3, 2, 7, 7]);
    rect(ctx, -4, -1, 6, 2, ink);
  } else {
    path(ctx, middle, 2, [7, -6, -4, -4, -8, 0, -4, 4, 7, 6]);
    rect(ctx, -2, -2, 7, 4, middle);
  }
  ctx.restore();
}

// The nose identifies the carrier between volleys. Leave the two ports clear
// for the host's weak-point brackets, even when they overlap the active bay.
function prow(ctx, kind) {
  switch (kind) {
    case 'beam':
      for (const y of [34, 51]) {
        rect(ctx, 286, y, 25, 5, quiet);
        rect(ctx, 286, y, 19, 1.5, middle);
        rect(ctx, 291, y, 2, 5, ink);
      }
      break;
    case 'cross':
      hull(ctx, quiet, [280, 32, 309, 43, 309, 48, 280, 59, 298, 45]);
      path(ctx, middle, 2, [282, 32, 310, 55]);
      path(ctx, middle, 2, [282, 58, 310, 35]);
      break;
    case 'echo':
      for (const x of [291, 301]) {
        path(ctx, middle, 3, [x + 5, 33, x, 39, x, 51, x + 5, 57]);
      }
      rect(ctx, 292, 43, 17, 4, quiet);
      break;
    case 'switch':
      for (const side of [-1, 1]) {
        const x = side < 0 ? 284 : 295;
        hull(ctx, middle, [x, 45 + side * 2, x + 6, 45 + side * 12,
          x + 12, 45 + side * 2, x + 8, 45 + side * 2, x + 8, 45 - side * 9,
          x + 4, 45 - side * 9, x + 4, 45 + side * 2]);
      }
      break;
    case 'mine':
      path(ctx, middle, 2, [282, 45, 311, 45]);
      path(ctx, middle, 2, [295, 33, 295, 57]);
      path(ctx, middle, 2, [286, 36, 304, 54]);
      path(ctx, middle, 2, [286, 54, 304, 36]);
      rect(ctx, 289, 39, 12, 12, ink);
      circle(ctx, 295, 45, 7, middle, 2);
      break;
    default:
      // A tracking dish and its feed horn.
      path(ctx, middle, 2, [290, 34, 299, 39, 302, 45, 299, 51, 290, 56]);
      rect(ctx, 286, 44, 23, 2, quiet);
      rect(ctx, 286, 42, 3, 6, middle);
  }
}

// A shrinking rail sits outside the flight path. Its fixed notch marks
// clearance and its moving notch follows the last pellet. White segments
// show both clusters of an echo, joined across the gap by the dim rail.
export function drawTail(ctx,s,front,clearX) {
  const y=front.lane?88:2, inward=front.lane?-1:1;
  const limit=222; // leave room for the approach cells and carrier health
  let tail=clearX;
  for (const p of s.bullets) {
    if (!p.spent && p.wave===front.wave) tail=Math.max(tail,p.x);
  }
  const right=Math.min(tail,limit);
  rect(ctx,clearX-2,y-2,right-clearX+5,5,ink);
  rect(ctx,clearX,y-1,right-clearX+1,2,quiet);
  for (const p of s.bullets) {
    if (p.spent || p.wave!==front.wave || p.x<clearX || p.x>limit) continue;
    const left=Math.max(clearX,p.x-5);
    rect(ctx,left,y-1,Math.min(right,p.x+5)-left+1,3,bright);
  }
  // Echo pellets reach y=10 or 80. Keep both ticks inside the margin.
  path(ctx,middle,2,[clearX,y-2*inward,clearX,y+3*inward]);
  if (tail<=limit) {
    path(ctx,bright,2,[right,y-2*inward,right,y+3*inward]);
  } else {
    for (const dx of [4,9]) rect(ctx,limit+dx,y-1,2,2,middle);
  }
}

function dashedLane(ctx, y, end) {
  for (let x = 85; x < end; x += 14) rect(ctx, x, y, 6, 1, quiet);
}

function arrow(ctx, x, y) {
  path(ctx, bright, 2, [x + 8, y - 7, x, y, x + 8, y + 7]);
}

export function drawWarning(ctx, s) {
  if (s.warnLane !== 0 && s.warnLane !== 1) return;
  const y = s.warnLane ? 66 : 24;
  const kind = s.hp ? s.bossKind : null;
  if (kind === 'cross') {
    // Trace from the opposite port. Only the final dangerous lane gets a
    // bright arrow, placed where the crossing rounds have settled.
    const origin = 90 - y;
    const route = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      route.push(296 - 111 * u, origin + (y - origin) * u * u * (3 - 2 * u));
    }
    route.push(172, y);
    path(ctx, middle, 1.5, route);
    dashedLane(ctx, y, 170);
    arrow(ctx, 170, y);
    return;
  }
  if (kind === 'beam') {
    for (const edge of [-4, 4]) rect(ctx, 85, y + edge, 192, 1, quiet);
  } else {
    dashedLane(ctx, y, 289);
  }
  arrow(ctx, 282, y);
  if (kind === 'lock') {
    circle(ctx, 100, y, 8, middle, 1.5);
    rect(ctx, 99, y - 12, 2, 7, middle);
    rect(ctx, 99, y + 5, 2, 7, middle);
  } else if (kind === 'echo') {
    arrow(ctx, 268, y);
  } else if (kind === 'switch') {
    // Indicate alternating fire without drawing a second danger line.
    const side = s.warnLane ? -1 : 1;
    path(ctx, middle, 1.5, [266, y + side * 15, 266, y + side * 5]);
    path(ctx, middle, 1.5, [262, y + side * 9, 266, y + side * 5, 270, y + side * 9]);
  } else if (kind === 'mine') {
    circle(ctx, 262, y, 6, middle, 1.5);
    for (const side of [-1, 1]) {
      rect(ctx, 260 + side * 8, y - 1, 4, 2, middle);
      rect(ctx, 261, y - 2 + side * 8, 2, 4, middle);
    }
  }
}

function drawCarrierPortrait(ctx, avatar, tone = bright) {
  if (avatar) {
    try { ctx.drawImage(avatar, 311, 32, 26, 26); return; }
    catch { /* Fall back to the mechanical face when the image is unavailable. */ }
  }
  for (const side of [-1, 1]) {
    path(ctx, tone, 3, [324 + side * 10, 38, 324 + side * 3, 42]);
    rect(ctx, 323 + side * 6, 44, 3, 3, tone);
  }
  for (let i = 0; i < 5; i++) rect(ctx, 317 + i * 3, 50, 2, 4, middle);
}

export function drawDistantCarrier(ctx, avatar) {
  // The campaign approach shows the carrier's signal before its guns arrive.
  // Place the panel between the lanes and behind the moving flight objects.
  const hullEdge = [342, 25, 329, 28, 318, 35, 306, 45, 318, 55, 329, 62, 342, 65];
  hull(ctx, ink, hullEdge);
  path(ctx, quiet, 1.5, hullEdge);
  rect(ctx, 309, 30, 30, 30, quiet);
  rect(ctx, 310, 31, 28, 28, ink);
  drawCarrierPortrait(ctx, avatar, middle);
}

export function drawCarrier(ctx, s, avatar, deferWarning, steady) {
  // The two bays line up with the flight lanes. An armed bay opens its
  // shutters and lights up so the warning also reads by silhouette.
  hull(ctx, quiet, [342, 3, 328, 9, 318, 24, 324, 35, 312, 45,
    324, 55, 318, 66, 328, 81, 342, 87]);
  path(ctx, middle, 2, [341, 4, 329, 10, 320, 24, 326, 35, 313, 45,
    326, 55, 320, 66, 329, 80, 341, 86]);
  prow(ctx, s.bossKind);
  const firingLane = s.bossKind === 'cross' && s.warnLane >= 0 ? 1 - s.warnLane : s.warnLane;
  for (let lane = 0; lane < 2; lane++) {
    const y = lane ? 66 : 24;
    const armed = !deferWarning && firingLane === lane;
    const light = armed ? bright : quiet;
    rect(ctx, 313, y - 7, 26, 14, ink);
    rect(ctx, 307, y - 3, 24, 6, light);
    rect(ctx, 307, y - 1, 22, 2, ink);
    for (const side of [-1, 1]) {
      const gap = armed ? 8 : 4;
      path(ctx, armed ? bright : middle, 2, [304, y + side * gap,
        311, y + side * gap, 318, y + side * 6, 337, y + side * 6]);
    }
    if (armed) rect(ctx, 304, y - 4, 3, 8, bright);
  }
  // Keep the portrait between the firing lanes and the health bar above
  // them, clear of the bullets. The mechanical face also works offline.
  const edge = !steady && s.tick < s.flashUntil ? bright : middle;
  rect(ctx, 308, 29, 32, 32, edge);
  rect(ctx, 310, 31, 28, 28, ink);
  rect(ctx, 233, 3, 107, 7, quiet);
  rect(ctx, 234, 4, 105, 5, ink);
  const health = Math.max(1, Math.round(103 * s.hp / s.maxHp));
  rect(ctx, 235, 5, health, 3, bright);
  // One or two chips lift off the lost end of the bar. The active bay can
  // change on the next beat, so use the damage that actually registered.
  const age = s.tick-s.flashUntil+9;
  if (age>=0 && age<18) {
    for (let i=0;i<s.lastDamage;i++)
      rect(ctx,235+health+4*i,5-age*0.25,2,2,age<9 ? bright : middle);
  }
  drawCarrierPortrait(ctx, avatar);
}

// The two bays split apart and a tiny, dazed escape pod drifts away.
// Only runs in the quiet interval. No avatar copies or simulated debris.
export function drawBreakup(ctx, age) {
  if (!(age>=0 && age<0.96)) return;
  if (age<0.36) {
    for (const side of [-1,1]) {
      const x = 308-73*age, y = 45+side*(18+46*age);
      hull(ctx,quiet,[x-16,y,x+11,y-side*7,x+28,y-side*3,x+20,y+side*8,x-8,y+side*4]);
      path(ctx,middle,2,[x-12,y,x+13,y-side*4,x+21,y]);
      rect(ctx,x+4,y,12,2,ink);
    }
  }
  const t = age/0.96;
  const x = 323-110*t, y = 45-95*t+128*t*t;
  const edge = t<0.85 ? bright : quiet;
  if (t>0.26) {
    // Open the parachute at the top of the arc.
    const w = Math.min(15, (t-0.26)*150);
    hull(ctx,middle,[x-w,y-16,x-w*0.6,y-21,x,y-23,x+w*0.6,y-21,x+w,y-16]);
    for (const side of [-1,1]) path(ctx,quiet,1.5,[x+side*w,y-16,x+side*5,y-8]);
  }
  rect(ctx,x-10,y-8,20,16,edge);
  rect(ctx,x-8,y-6,16,12,ink);
  for (const eye of [x-4,x+4]) {
    path(ctx,edge,1.4,[eye-1.6,y-4,eye+1.6,y]);
    path(ctx,edge,1.4,[eye-1.6,y,eye+1.6,y-4]);
  }
  path(ctx,edge,1.3,[x-3,y+4,x,y+2,x+3,y+4]);
}
