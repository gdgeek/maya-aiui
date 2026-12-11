import { bright, middle, quiet, path, rect } from './catalog-art.js';
import { drawLessonMark } from './endless-lesson.js';

const digits = [
  ['111','101','101','101','111'], ['010','110','010','010','111'],
  ['111','001','111','100','111'], ['111','001','111','001','111'],
  ['101','101','111','001','001'], ['111','100','111','001','111'],
  ['111','100','111','101','111'], ['111','001','010','010','010'],
  ['111','101','111','101','111'], ['111','101','111','001','111'],
];

const ink = '#080808', steel = '#454545', shade = '#262626';
function poly(c, color, points) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  c.fill();
}
function dot(c, x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

// The portrait and runner wear the same headlamp. Feet stay on the collision line.
function miner(c, x, feet, size, direction, state, crouch = 0, turn = null, skid = 0) {
  const airborne = state.grounded == null;
  const cheering = state.floor > 0 && state.floor % 10 === 0 && state.tick-state.landedAt < 70;
  const stride = Math.floor(state.tick / 13) % 2 ? 1 : -1;
  // Flex the legs and lower the helmet without scaling the whole figure.
  const X = u => x + direction * size * u;
  const Y = v => feet + size * (v + crouch * Math.min(1, -v/8));
  const points = list => list.map((n,i) => i % 2 ? Y(n) : X(n));
  const block = (u,v,w,h,color) => rect(c,Math.min(X(u),X(u+w)),Y(v),size*w,Y(v+h)-Y(v),color);
  const shape = (color,list) => poly(c,color,points(list));
  const line = (color,w,list) => path(c,color,size*w,points(list));
  const disc = (u,v,r,color) => dot(c,X(u),Y(v),size*r,color);
  for (const side of [-1, 1]) {
    const foot = side * (3 + stride);
    block(foot - 1.4, side === stride && !airborne ? -3 : -1.6, 4, 1.6, middle);
  }
  shape(bright, [-5,-2,-10,-9,-5,-8,-4,-13,5,-13,6,-5,3,-2]);
  disc(0, -12, 6.5, bright);
  shape(middle, [4,-11,11,-11,10,-8,4,-8]);
  line(ink, 0.9, [5,-10,10,-10]);
  if (state.ended) {
    line(ink, 1, [1,-13,4,-10]);
    line(ink, 1, [4,-13,1,-10]);
  } else if (cheering || turn==='gem' || (state.gemAt===state.landedAt && state.tick-state.gemAt<40)) line(ink, 1, [1,-11,2.6,-13,4,-11]);
  else disc(turn ? 0 : 2.6, -12, 1.2, ink);
  // Reach back towards the turn card. Keep both feet on their actual line.
  if(turn) {
    shape(bright,[-2,-9,-12,-12,-10,-7,-13,-7,-7,-4,-2,-4]);
    line(ink,1.2,[-10,-9,-6,-7,-3,-8]);
  } else line(ink, 1.1, airborne || cheering ? [-6,-6,-9,-11,-3,-9,0,-6] : [-6,-7,-3,-4,0,-6]);
  // The runner changes direction before the hard hat does. It sails
  // behind the head and lands back on the same duck. Never move the
  // feet, steering arrow or collision position with it.
  if(skid) {
    line(ink,1.4,[1,-13,3,-12,1,-11]);
    x-=direction*9*skid;
    feet-=Math.min(8*skid,Math.max(0,feet-21*size-14));
  }
  // Hard hat, brim and lamp.
  shape(middle, [-7,-15,-6,-19,-3,-21,3,-21,6,-18,7,-15]);
  block(-8,-16,16,2,ink);
  block(-8,-16,16,1.1,bright);
  disc(4,-18,3.3,ink);
  disc(4,-18,2.2,bright);
}

// A tiny museum on the depth gauge. Each decade gets a specimen, with
// the egg hatching and the key leading to the chest and crown. Compile
// adjacent pixels once so the display only paints horizontal runs.
const finds = [
  ['水晶', [
    '.......W.......',
    '......WWW......',
    '.....WWggg.....',
    '.....WgWgg.....',
    '..W..WgWgg..W..',
    '.WWg.WgWgg.WWg.',
    '.Wgg.WgWgg.Wgg.',
    '.Wgg.WgWgg.Wgg.',
    '..WggWgWggWgg..',
    '..WggWgWggWgg..',
    '...WgggWgggg...',
    '...ggggggggg...',
  ]],
  ['蘑菇', [
    '.....WWWWW.....',
    '...WWWggWWWW...',
    '..WWWWggWWWWW..',
    '.WggWWWWWWggWW.',
    '.WggWWWggWggWW.',
    'WWWWWWWggWWWWWW',
    'ggggggggggggggg',
    '.....WWWWW.....',
    '....W.WWW.W....',
    '....W.WWW.W....',
    '....WWWWWWW....',
    '.....ggggg.....',
  ]],
  ['鱼化石', [
    '...............',
    '...............',
    'g........WWW...',
    'gg.g.g.g.WWWW..',
    '.g.g.g.g.WW.WW.',
    '..WWWWWWWWWWWWW',
    '.g.g.g.g.WWW...',
    'gg.g.g.g.WWWWW.',
    'g........WWW...',
    '...............',
  ]],
  ['盲鱼', [
    '.......WW......',
    '......WWWW.....',
    '.....W....W....',
    '....W.....WW...',
    'W....gggg......',
    'WW.WWWWWWWW....',
    'WWWggWWWW..WW..',
    'WWWWggWWWWWWW..',
    'WW.WWggWWWW....',
    'W...ggggggggg..',
    '......gggg.....',
  ]],
  ['神秘蛋', [
    '......WWW......',
    '.....WWWWW.....',
    '....WWggWWW....',
    '....WggggWW....',
    '...WWggggWWW...',
    '...WWWWWWWWW...',
    '..WWWWWWWggWW..',
    '..WWggWWWggWW..',
    '..WggggWWWWWW..',
    '..WWggWWWWWWg..',
    '...WWWWWWWWg...',
    '....ggggggg....',
  ]],
  ['小鸭', [
    '......WWWW.....',
    '.....WWWWWW....',
    '.....WWWW.W....',
    '.....WWWWWgggg.',
    '.....WWWWWggg..',
    '..WWWWWWWWW....',
    '...WWWWWWWWW...',
    '..g.WW.g.WW.g..',
    '..ggWggggWggg..',
    '..ggggggggggg..',
    '...ggggggggg...',
    '....ggggggg....',
  ]],
  ['蝙蝠', [
    '...............',
    'WW...........WW',
    'WWW..W...W..WWW',
    'WggW.WWWWW.WggW',
    'WgggWW.W.WWgggW',
    'WggggWWWWWggggW',
    'W.gggW.W.Wggg.W',
    '...g.WWWWW.g...',
    '......WWW......',
    '......g.g......',
  ]],
  ['钥匙', [
    '...............',
    '...............',
    '..WWW..........',
    '.WWWWW.........',
    'WW...WW........',
    'WW...WWWWWWWWWW',
    'WW...WWgggggggg',
    '.WWWWW....W..WW',
    '..WWW........gg',
    '...............',
  ]],
  ['宝箱', [
    '...WWWWWWWWW...',
    '..WggWgggggWW..',
    '.WgggWgggggWgW.',
    '.WWWWWWWWWWWWW.',
    '......WWW......',
    '.WWWWWWWWWWWWW.',
    '.WgggW...WgggW.',
    '.WgggWW.WWgggW.',
    '.WgggWW.WWgggW.',
    '.WggggWWWggggW.',
    '.WWWWWWWWWWWWW.',
  ]],
  ['王冠', [
    '.......W.......',
    '......WWW......',
    'W......W......W',
    'WW....WWW....WW',
    'WWW..WWWWW..WWW',
    '.WWWWW.W.WWWWW.',
    '.WWWWGGGGGWWWW.',
    '.gWWWGGGGGWWWg.',
    '..ggWWGGGWWgg..',
    '..ggggggggggg..',
    '...............',
    '..WWWWWWWWWWW..',
  ]],
].map(([name, rows]) => {
  const runs = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const pixel = row[x], start = x++;
      while (row[x] === pixel) x++;
      if (pixel !== '.') runs.push([start, y, x-start, pixel === 'W' ? bright : pixel === 'g' ? middle : steel]);
    }
  });
  return { name, runs };
});

const findIndex = floor => Math.floor(floor / 10) - 1;
export const descentDiscovery = floor => finds[findIndex(floor) % finds.length]?.name || '';

function specimen(c,s) {
  const age = s.tick - s.landedAt;
  const p = s.floor % 10 === 0 && age >= 0 ? Math.min(1,age/70) : 1;
  const y = 61 - Math.round(4 * Math.sin(Math.PI*p));
  miner(c,17,90,1.24,s.direction,s);
  for (const [u,v,w,color] of finds[findIndex(s.floor)%finds.length].runs)
    rect(c,38+u*2,y+v*2,w*2,2,color);
  rect(c,37,87,32,2,quiet);
  if (p < 1) {
    for (const d of [-1,1]) {
      const x = 53+d*(13+Math.round(5*p));
      rect(c,x-2,y,5,1,middle);
      rect(c,x,y-2,1,5,middle);
    }
  }
}

// The four small keepsakes stay lit even after their large portrait
// has moved on. Unreached slots are dim, with no flashing during play.
function keepsakes(c,floor) {
  const color = n => floor >= n ? middle : steel;
  poly(c,color(10),[4,9,8,5,12,9,8,18]);
  path(c,ink,1,[8,8,8,14]);
  path(c,color(30),2,[16,8,19,12,16,16]);
  rect(c,19,11,7,2,color(30));
  rect(c,21,9,2,6,color(30));
  rect(c,25,9,3,6,color(30));
  poly(c,color(50),[52,13,55,6,58,6,61,13,60,17,53,17]);
  rect(c,55,10,2,2,ink);
  rect(c,57,14,2,2,ink);
  poly(c,color(100),[64,8,67,11,69,6,71,11,74,8,73,16,65,16]);
}

// Keep the flag beside the number, away from both the permanent hundredth
// floor crown above it and the new specimen below. The pole stays planted
// as the pennant fills on a tie and becomes a little crown on a new best.
function depthFlag(c,chase,t,personal,tone) {
  const lift=3*Math.sin(Math.PI*t);
  if (personal) {
    const y=27-lift;
    rect(c,8,y,2,44-y,tone);
    rect(c,5,42,8,2,tone);
    if (chase.record) {
      poly(c,tone,[9,y,13,y+4,16,y-1,19,y+4,23,y,21,y+10,9,y+10]);
    } else {
      const pennant=[9,y,22,y+5,9,y+10,9,y];
      if (chase.kind==='break') poly(c,tone,pennant);
      path(c,tone,2,pennant);
    }
    if (t>0 && t<1) {
      const x=18+t*3, size=3*Math.sin(Math.PI*t);
      path(c,tone,1.6,[x-size,40,x+size,40]);
      path(c,tone,1.6,[x,40-size,x,40+size]);
    }
  } else if (t<1) {
    path(c,tone,3,[7,35-lift,12,40-lift,22,29-lift]);
  }
}

function depth(c,s,view) {
  // Keep personal records readable without competing with a white turn sign.
  const tone=view?.focusPlay ? middle : bright;
  const chase=view?.chase?.score===s.floor ? view.chase : null;
  const personal=chase && (chase.record || chase.kind==='tie' || chase.kind==='break');
  const age=chase?.event ? s.tick-chase.at : -1;
  const t=age>=0 && age<84 ? (view.reducedMotion || view.focusPlay ? 0 : age/84) : 1;
  const text = String(s.floor);
  // Reserve a fixed margin for long numbers throughout the run, so a
  // brief check never makes the counter jump sideways or change size.
  const inset=chase && text.length>=3;
  const size = Math.min(4, (inset ? 44 : 58) / (text.length * 4 - 1));
  const left = (inset ? 49 : 40) - (text.length * 4 - 1) * size / 2;
  if(!view?.focusPlay) keepsakes(c,s.floor);
  if (s.floor >= 100) poly(c, tone, [29,6,35,12,40,3,45,12,51,6,48,19,32,19]);
  else if(!view?.focusPlay) {
    path(c, tone, 3, [40,4,40,18]);
    path(c, tone, 3, [33,12,40,19,47,12]);
  }
  if (chase) depthFlag(c,chase,t,personal,tone);
  for (let i = 0; i < text.length; i++) {
    digits[Number(text[i])].forEach((row, y) => {
      for (let x = 0; x < 3; x++) if (row[x] === '1')
        rect(c, left + (i * 4 + x) * size, 25 + y * size, size, size, tone);
    });
  }
  // Hold the full row on the milestone itself, then start a fresh row.
  const count = s.floor ? (s.floor - 1) % 10 + 1 : 0;
  for (let i = 0; i < 10; i++) {
    const lit = i < count;
    // The hollow lamp shows where to land next. Never wrap a target
    // onto the completed decade while its ten lights are still lit.
    if (!lit && chase?.target===s.floor-count+i+1) {
      rect(c,10+i*6,47,4,6,tone);
      rect(c,11+i*6,48,2,4,ink);
      continue;
    }
    const pulse = !view?.focusPlay && s.tick - s.landedAt < 42 && (count === 10 || i === count - 1);
    const wave = pulse && count === 10 ? Math.max(0, 1-Math.abs(s.tick-s.landedAt-i*5-8)/9) : 0;
    const h = lit && pulse ? 6 + 2*wave : 3 + 5*wave;
    rect(c, 10 + i * 6, 52 - h, 4, h, lit ? tone : steel);
  }
  if(view?.focusPlay) return;
  if (s.floor < 10) miner(c, 39, 91, 1.70, s.direction, s);
  else specimen(c,s);
}

function teeth(c, x, y, count, width, height) {
  for (let i = 0; i < count; i++, x += width) {
    poly(c, middle, [x,y,x+width/2,y+height,x+width,y]);
    poly(c, steel, [x+width/2,y,x+width/2,y+height,x+width,y]);
  }
}

function shaft(c, scroll, floor) {
  for (const x of [76,332]) {
    rect(c,x,0,6,91,shade);
    rect(c,x+2,0,2,91,quiet);
    for (let y = 17 - scroll % 24; y < 89; y += 24) {
      if (y < 2) continue;
      rect(c,x-1,y-2,8,4,steel);
      rect(c,x+2,y-1,2,2,middle);
    }
  }
  // Short seams scroll with the shaft, well outside the playable ledges.
  for (let i = 0; i < 2; i++) {
    const x = i ? 308 : 92;
    for (let y = 32 + i * 12 - scroll % 37; y < 86; y += 37) {
      if (y < 18) continue;
      // Dim wall textures never cover the bright platforms painted later.
      const zone = findIndex(floor) % finds.length;
      if (zone < 0) {
        rect(c,x,y,14,1,shade);
        rect(c,x+6,y+1,1,4,shade);
        rect(c,x+3,y+5,10,1,shade);
      } else if (zone < 2) {
        poly(c,shade,[x,y+6,x+3,y+1,x+5,y+6]);
        poly(c,shade,[x+5,y+6,x+9,y-2,x+12,y+6]);
      } else if (zone < 4) {
        dot(c,x+3,y+3,3,shade);
        dot(c,x+3,y+3,1.5,ink);
        dot(c,x+10,y-1,1.5,shade);
      } else if (zone < 7) {
        dot(c,x+5,y+4,2.5,shade);
        for (let j=0;j<3;j++) dot(c,x+1+4*j,y-1,1.4,shade);
      } else {
        rect(c,x,y,6,3,shade);
        rect(c,x+7,y,6,3,shade);
        rect(c,x+4,y+4,6,2,shade);
      }
    }
  }
  rect(c,82,1,250,4,steel);
  teeth(c,82,5,25,10,8);
}

function ledge(c, p, y, tick, crumbleTime, preview) {
  const x = p.x, w = p.width, m = x + w/2;
  if (p.spikes || p.type === 'spikes') {
    teeth(c,x,y,4,w/4,-7);
    rect(c,x,y,w,Math.min(3,91-y),quiet);
    return;
  }
  rect(c,x,y,w,Math.min(2,91-y));
  if (y > 85) return;
  poly(c, steel, [x,y+2,x+w,y+2,x+w-4,y+6,x+4,y+6]);
  if (p.type === 'crumble') {
    const gap = p.cracking ? 2 + 4*p.age : 1.5;
    for (const f of [0.24,0.53,0.77]) {
      const a = x+w*f;
      path(c, ink, gap, [a,y+0.5,a-2,y+2,a+1,y+3,a-1,y+5]);
    }
    if (p.cracking && y < 81) {
      rect(c,x,y+7,w*Math.max(0,1-p.age/crumbleTime),1.5);
      for (let i=1;i<=3;i++) rect(c,x+i*w/4,y+7+(tick+i*3)%3,2,1,middle);
    }
  } else if (p.type === 'conveyor') {
    const d = p.direction;
    for (let a=x+6+(d*Math.floor(tick/5)%10+10)%10;a<x+w-5;a+=10)
      path(c,bright,1.4,[a-d*2,y+2,a,y+3.7,a-d*2,y+5.4]);
  } else if (p.type === 'spring') {
    const h = p.bounced ? 4 : 9;
    if (y+h+3 <= 91) {
      rect(c,x,y+2,w,4,ink);
      for (const a of [m-14,m+14])
        path(c,middle,1.6,[a-5,y+2,a+5,y+h*0.45,a-5,y+h*0.75,a+5,y+h+1]);
      // Leave a gap for the hollow arrow even at the bottom of the shaft.
      if (preview) {
        rect(c,m-24,y+h+1,13,2,quiet);
        rect(c,m+11,y+h+1,13,2,quiet);
      } else rect(c,m-24,y+h+1,48,2,quiet);
    }
  } else {
    for (const a of [x+6,x+w-8]) rect(c,a,y+3,2,1.5,middle);
    // Match each rest ledge to the ten lamps on the depth gauge.
    if (p.floor > 0 && p.floor % 10 === 0)
      for (let i=0;i<10;i++) rect(c,m-19+i*4,y+3,2,2,bright);
  }
}

// Short sprays stay just above the surface. They follow the camera but
// never follow the runner, so the exact point of contact stays legible.
function touchdown(c,s) {
  const t = (s.tick-s.landedAt)/38;
  if (s.ended || t<0 || t>=1 || !Number.isFinite(s.landingX)) return;
  const board = s.platforms.find(p=>p.id===s.floor*2);
  if (!board || board.broken) return;
  const y = board.y-s.scroll;
  for (const d of [-1,1]) {
    for (let i=0;i<3;i++) {
      const x = s.landingX+d*(6+t*(12+6*i));
      const top = y-2-(4+2*i)*4*t*(1-t);
      if (x<83 || x>328 || top<15 || top>88) continue;
      rect(c,x,top,3-2*t,2-t,t<0.36 ? bright : middle);
    }
  }
}

// The marks and the landing test use the same half-width. Tighten only
// after the player has assembled a whole piece of headgear.
export const gemRadius = n => n>=6 ? 12 : n>=3 ? 15 : 19;

function crystal(c,x,y,lit) {
  poly(c,lit?bright:middle,[x-5,y-1,x-3,y-4,x+3,y-4,x+5,y-1,x,y+5]);
  if (lit) path(c,ink,1.3,[x-3,y-1,x+2,y-1,x,y+2]);
  else poly(c,ink,[x-3,y-1,x,y-3,x+3,y-1,x,y+3]);
}

function seam(c,p,y,gems,showCrystal) {
  const x=p.x+p.width/2, r=gemRadius(gems);
  if(showCrystal) crystal(c,x,y-7,true);
  for (const d of [-1,1]) {
    path(c,middle,1.6,[x+d*r,y-5,x+d*r,y-2,x+d*6,y-2]);
  }
}

// Two little soles sit inside the plank, below the crystal and above
// the next exit arrow. In a gap use the same cross as the final recap.
function feet(c,x,y,safe) {
  if (!safe) {
    rect(c,x-5,y-10,10,10,ink);
    for(const d of [-1,1]) path(c,bright,2,[x-3*d,y-8,x+3*d,y-2]);
    return;
  }
  rect(c,x-5,y,10,6,ink);
  for(const d of [-1,1]) {
    const toe=y+(d>0?1:0);
    rect(c,x+d*2.5-1.5,toe,3,2,bright);
    rect(c,x+d*2-1,toe+3,2,2,bright);
  }
}

function gemRack(c,s,view) {
  // Use the shaft wall. The decade museum and personal flag stay intact.
  rect(c,330,25,12,43,ink);
  const n=s.gems || 0, age=s.tick-s.gemAt;
  const count=n%3 || (n && age<90 ? 3 : 0);
  for (let i=0;i<3;i++) {
    const y=60-14*i;
    crystal(c,336,y,i<count);
    if (i===count-1 && age>=0 && age<48) {
      const h=view?.reducedMotion ? 0 : 2*Math.sin(Math.PI*age/48);
      for(const d of [-1,1]) rect(c,333,y+d*(5+h),6,1.5,bright);
    }
  }
}

function headdress(c,x,y,n=0) {
  if(n<3 || y<22) return;
  if(n>=6) {
    for(const d of [-1,1]) {
      if(n>=9) poly(c,bright,[x+d*2,y-2,x+d*9,y-8,x+d*7,y,x+d*2,y]);
      else path(c,bright,1.6,[x+d*4,y-3,x+d*9,y-4,x+d*7,y-2,x+d*5,y-1]);
    }
  }
  crystal(c,x,y-4,true);
  if(n>=9) rect(c,x-7,y-1,14,2,bright);
}

// Collect on the helmet, where the player is already watching for turns.
// The third stone folds the row into the permanent lamp, wings or crown.
function helmet(c,x,y,s,view,turn) {
  const n=s.gems || 0, age=s.tick-s.gemAt;
  const count=n%3 || 3;
  if(!view?.focusPlay || !n || s.ended || turn || view.lessonMark ||
      s.gemAt!==s.landedAt || !(age>=0 && age<66) || y<26 ||
      (count===3 && age>=50)) return headdress(c,x,y,n);
  const still=view.reducedMotion;
  const spacing=count===3 && !still ? 12*Math.min(1,(50-age)/16) : 12;
  const lift=still?0:3*Math.sin(Math.PI*Math.min(1,age/24));
  const span=(count-1)*spacing/2;
  // Mask the previous plank behind the jewels, keeping the avatar clear.
  rect(c,x-span-6,y-11-lift,2*span+12,11+lift,ink);
  for(let i=0;i<count;i++) {
    crystal(c,x-span+i*spacing,y-6-(i===count-1?lift:0),true);
  }
}

function turnBadge(c,x,y,d,gem) {
  rect(c,x-12,y-11,24,22,ink);
  rect(c,x-11,y-10,22,20,bright);
  // A gem window can last just a few frames. Keep the same turn
  // silhouette throughout and tuck the optional jewel inside its bend.
  path(c,ink,2.6,[x+d*7,y+7,x+d*7,y-2,x+d*5,y-4,x-d*7,y-4]);
  path(c,ink,2.6,[x-d*2,y-8,x-d*7,y-4,x-d*2,y]);
  if(!gem) return;
  const u=x-d*2;
  poly(c,ink,[u-5,y+4,u-3,y+2,u+3,y+2,u+5,y+4,u,y+9]);
  path(c,bright,1,[u-2.5,y+4.5,u+2.5,y+4.5]);
}

// Carry the find behind the shoulder for three floors. The front
// stays free for steering. Give the entire silhouette back to a turn.
function carryFind(c,s,view,left,top,size) {
  if(s.floor<10 || s.floor%10>=3 || s.ended || size<18) return;
  const x=Math.round(s.direction>0 ? left-17 : left+size+2);
  if(x<83 || x+15>331) return;
  const age=s.tick-s.landedAt;
  const hop=s.floor%10 || view.reducedMotion || age<0 || age>=36 ? 0 : 4*Math.sin(Math.PI*age/36);
  const y=Math.round(top+size-14-hop);
  rect(c,x-1,y-1,17,14,ink);
  for(const [u,v,w,color] of finds[findIndex(s.floor)%finds.length].runs)
    rect(c,x+u,y+v,w,1,color);
}

function player(c,s,avatar,view,turn) {
  const feet = Math.min(91,s.y-s.scroll), d = s.direction;
  const size = Math.max(8,Math.min(20,Math.floor(feet-15)));
  const left = Math.max(82,Math.min(332-size,s.x-size/2));
  const top = feet-size-2;
  // Put the turn card on the side the duck will turn towards. A wall
  // no longer sends it across the duck as the player approaches. After
  // the tap the direction arrow takes over at the very same point.
  const route=view?.lessonDirection;
  const side=route==='left'?-1:route==='right'?1:(view?.lessonMark || turn ? -d : d);
  const wanted=side>0?left+size+15:left-15;
  const blocked=wanted>320 || wanted<94;
  const anchor=blocked?(side>0?left-15:left+size+15):wanted;
  const anchorY=Math.max(24,Math.min(79,top+size/2));
  // The previous ledge often passes straight through the crown. Cut a
  // narrow gap behind the helmet without hiding the ceiling or the feet.
  if(view?.focusPlay && s.gems>=3 && top>=24)
    rect(c,left-2,top-10,size+4,10+size/2,ink);
  if(view?.focusPlay && !turn && !view.lessonMark && !blocked) carryFind(c,s,view,left,top,size);
  let portrait = false;
  if (avatar) {
    try {
      c.drawImage(avatar,left,top,size,size);
      portrait = true;
    } catch { /* A closed bitmap falls back to the miner. */ }
  }
  if (portrait) {
    c.strokeStyle = bright;
    c.lineWidth = 0.75;
    c.strokeRect(left,top,size,size);
    rect(c,s.x-4,feet-2,8,2);
  } else {
    // Bend on impact and stand back up, keeping the feet on the collision line.
    const settle = s.grounded != null ? Math.max(0,1-(s.tick-s.landedAt)/18) : 0;
    const age=s.tick-s.hatTurn;
    const toss=view?.focusPlay && !view.reducedMotion && !view.lessonMark &&
      !turn && !blocked && !s.ended && !s.gems && s.hatTurn!=null && age>0 && age<44;
    const skid=toss?Math.sin(Math.PI*age/44):0;
    miner(c,left+size/2,feet,size/21,d,s,2.5*settle,blocked?null:turn,skid);
  }
  helmet(c,left+size/2,portrait?top:feet-size,s,view,turn);
  if(view?.lessonMark || turn) {
    if(view?.lessonMark) drawLessonMark(c,anchor,anchorY,view);
    else turnBadge(c,anchor,anchorY,d,turn==='gem');
    return;
  }
  if (s.ended) return;
  const y = view?.focusPlay ? anchorY : top+size/2, edge = d>0 ? left+size : left;
  // Keep the arrow visible even when the player is touching a wall.
  const a = view?.focusPlay ? anchor-d*5 :
    edge+d*16 > 332 || edge+d*16 < 82 ? edge-d*(size+16) : edge+d*4;
  // The white lip of a scrolling plank can pass through the arrow.
  // Outline both strokes first so the shaft still joins the tip.
  const shaft=[a,y,a+d*10,y], head=[a+d*6,y-4,a+d*10,y,a+d*6,y+4];
  if(view?.focusPlay) {
    path(c,ink,5,shaft);
    path(c,ink,5,head);
  }
  path(c,bright,2,shaft);
  path(c,bright,2,head);
}

// The camera puts the next surface at y=77 on landing. Its entire arrow
// must fit in the remaining 14 pixels, including on a spring. On contact
// the same arrow fills in and stays put while the player chooses an exit.
function exitArrow(c,board,after,y,current) {
  const x = board.x+board.width/2;
  const d = after.x+after.width/2>x ? 1 : -1;
  const base = y+(current ? 14 : 9.5);
  if (base>87) return;
  const tip = x+d*(current ? 13 : 9);
  const tail = x-d*(current ? 12 : 8);
  const neck = x+d*2;
  const h = current ? 5 : 3.5;
  const points = [tail,base-1.7,neck,base-1.7,neck,base-h,tip,base,
    neck,base+h,neck,base+1.7,tail,base+1.7,tail,base-1.7];
  poly(c,current ? bright : ink,points);
  path(c,bright,current ? 1.6 : 1.4,points);
}

// In the opening, teach when a turn is useful. Keep this beside the
// solid exit, away from the actual player and the next landing surface.
function firstTurn(c,s,board,next,y) {
  const middleX=board.x+board.width/2;
  const d=next.x+next.width/2>middleX?1:-1;
  const x=middleX-d*25, base=y+14;
  if (base>85) return;
  if (d===s.direction) path(c,bright,2,[x-5,base,x-1,base+4,x+5,base-4]);
  else {
    // A U-turn, matching the single reversal made by a tap.
    path(c,bright,2,[x-d*5,base+4,x-d*5,base-1,x-d*2,base-4,x+d*5,base-4]);
    path(c,bright,2,[x+d,base-8,x+d*5,base-4,x+d,base]);
  }
}

function missedLanding(c,s) {
  const m=s.missedLedge;
  if (s.ended!=='fall' || !m) return;
  const board=s.platforms.find(p=>p.id===m.id);
  if (!board) return;
  const y=board.y-s.scroll;
  if (y<26 || y>90) return;
  const x=Math.max(88,Math.min(326,m.x)), edge=m.side<0?board.x:board.x+board.width;
  const row=y-8;
  // Show the actual crossing even if the duck has since bounced off a wall.
  rect(c,x-6,row-6,12,12,ink);
  path(c,bright,2,[x-4,row-4,x+4,row+4]);
  path(c,bright,2,[x-4,row+4,x+4,row-4]);
  const tip=edge-m.side*13;
  path(c,bright,2,[x-m.side*7,row,tip,row]);
  path(c,bright,2,[tip+m.side*5,row-4,tip,row,tip+m.side*5,row+4]);
  rect(c,edge-m.side*13-5,y-3,10,3,bright);
}

// The first two platforms leave a clear strip on the left. A bright
// U-turn becomes a check immediately, even while the duck is airborne.
function turnSign(c,left,runway) {
  rect(c,98,23,44,31,ink);
  if (left) {
    path(c,bright,4,[108,37,116,45,132,29]);
    return;
  }
  rect(c,99,24,42,25,bright);
  path(c,ink,3,[131,43,131,35,127,31,110,31]);
  path(c,ink,3,[117,25,109,31,117,38]);
  rect(c,99,51,Math.max(1,Math.round(42*runway)),3,bright);
}

export function drawDescent(c,s,avatar,crumbleTime,view,runway=null,landing=null,turn=null) {
  const focus=view?.focusPlay || view?.lessonMark;
  // No floors are earned during a replay or a practice branch.
  if(!view?.lessonMark && !view?.practice) depth(c,s,view);
  shaft(c,s.scroll,s.floor);
  if(!focus && (s.gems || (!s.ended && s.floor>=2))) gemRack(c,s,view);
  // After a miss the duck can still catch a lower ledge. Never highlight
  // a surface already above its feet as the next landing.
  const next = s.platforms.find(p => !p.broken && !p.spikes && p.floor > s.floor && p.y>=s.y-1e-6);
  const route = !s.ended && next;
  const after = next && s.platforms.find(p => !p.broken && !p.spikes && p.floor>next.floor);
  for (const p of s.platforms) {
    const y = p.y-s.scroll;
    if (p.broken || y < 13 || y > 90) continue;
    ledge(c,p,y,s.tick,crumbleTime,!focus && route && p===next && after);
    if (!turn && route && p===next && p.floor>=3 && y>=25) seam(c,p,y,s.gems,true);
    // In play and lessons reserve airborne footprints for the next landing.
    if (!turn && !(focus && (s.grounded==null || landing)) &&
        !s.ended && p.id===s.floor*2 && s.floor>=3 && s.tick-s.landedAt<48 &&
        Number.isFinite(s.landingX) && y>=25 && y<=85) {
      // The third and sixth crystals shrink the NEXT target only.
      seam(c,p,y,s.gems-(s.gemAt===s.landedAt?1:0),false);
      feet(c,s.landingX,y,true);
    }
    // A spring lifts the runner off the board immediately. Keep the exit
    // visible on the way up, but never point from a board already passed.
    if (!focus && route && p.floor===s.floor && !p.spikes &&
        (p.id===s.grounded || (p.bounced && s.y<=p.y))) {
      exitArrow(c,p,next,y,true);
      if (s.floor<3 && runway==null) firstTurn(c,s,p,next,y);
    }
    if (!focus && route && p === next) {
      // Preview the exit even when the following board is still off screen.
      if (after) exitArrow(c,p,after,y,false);
      // Mark the landing surface from outside, leaving the approach unobstructed.
      const pulse = Math.sin(s.tick/17)*1.5;
      for (const d of [-1,1]) {
        const x = (d<0 ? p.x : p.x+p.width)+d*(5+pulse);
        poly(c,bright,[x,y,x+d*5,y-3,x+d*5,Math.min(91,y+3)]);
      }
    }
  }
  // A turn card asks for the opposite route. The straight-ahead soles
  // (or miss) would point away from it. Show the real landing after input.
  if (landing && !turn) {
    const board=s.platforms.find(p=>p.id===landing.id);
    feet(c,landing.x,board.y-s.scroll,landing.safe);
  }
  if (!focus && runway!=null) turnSign(c,s.direction<0,runway);
  if (!turn && !view?.reducedMotion) touchdown(c,s);
  player(c,s,avatar,view,turn);
  missedLanding(c,s);
}
