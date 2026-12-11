// Week-one illustrations read the original round state. No animation owns a clock.
import { bright as white, middle as gray, quiet as dim, path, box, rect, circle, drawProp } from './catalog-art.js';
import { levelAt as charge, chargeSpan as span, chargeCentered as centered, latchBounceMs, pairReady, tooLateToConfirm, cassetteAt, activeSlot, nextDisc, confirmDelay, selectorDwell, handheldAwake, handheldBeat, eyesOpenMs, napMs } from './chapter-machines.js';

import { orderCell, servedAt } from './creative-puzzles.js';
import { confirmMs } from './round-runtime.js';

const black = '#080808';
const line = (c, ink, width, ...points) => path(c, ink, width, points);
const tick = (c, x, y) => line(c, white, 4, x-8,y, x-2,y+6, x+10,y-8);
const cross = (c,x,y) => {
  line(c,white,3,x-7,y-7,x+7,y+7);
  line(c,white,3,x-7,y+7,x+7,y-7);
};
function face(c,x,y,awake,happy,ink=white) {
  for (const d of [-1,1]) {
    if (awake) rect(c,x+d*8-2,y-5,4,7,ink);
    else line(c,ink,3,x+d*8-4,y,x+d*8+4,y);
  }
  if (happy) line(c,ink,3,x-6,y+5,x-2,y+9,x+2,y+9,x+6,y+5);
  else line(c,ink,2,x-3,y+7,x+3,y+7);
}
function rays(c,x,y) {
  for (const d of [-1,1]) line(c,white,2,x+d*10,y-9,x+d*16,y-15);
  line(c,white,2,x,y-13,x,y-21);
}
function arrow(c,x,y) {
  line(c,white,3,x-9,y,x+8,y,x+2,y-6);
  line(c,white,3,x+8,y,x+2,y+6);
}
function tube(c,points,lit) {
  path(c,lit?white:gray,12,points);
  path(c,black,7,points);
  if (lit) path(c,white,3,points);
}
const ports = [[0,-1],[1,0],[0,1],[-1,0]];
const port = (i,r) => [172+ports[i%4][0]*r,40+ports[i%4][1]*r];
// Both outlets share the horizontal inlet. Only one cup still needs water.
// The optional pressure beat repeats, so missing a star never blocks a clear.
const pipeTurns = s => (s.target-s.rotation+4)%4;
const pulsePeriod = 1900;
const pulseRadius = 470;
function pulseOffset(p,s) {
  const elapsed=p*s.duration-s.pulseCenter;
  return elapsed-Math.round(elapsed/pulsePeriod)*pulsePeriod;
}
function pipeStar(p,s) {
  return pipeTurns(s)===1 && !s.passedCup && Math.abs(pulseOffset(p,s))<=pulseRadius+1e-7;
}
function nextPulse(p,s) {
  return (pulsePeriod-pulseRadius-pulseOffset(p,s))%pulsePeriod;
}
function canWaitForStar(p,s) {
  return !s.passedCup && (pipeStar(p,s) || nextPulse(p,s)+220<(1-p)*s.duration);
}
function pipePlan(s) {
  const count=pipeTurns(s);
  if (s.pulseCenter==null) return Array.from({length:count},(_,i)=>.19+i*.18);
  if (!count) return [];
  const times=Array.from({length:count},(_,i)=>600+i*600);
  let last=s.pulseCenter;
  while (last+120<times[count-1]) last+=pulsePeriod;
  times[count-1]=Math.max(last,times[count-1]);
  return times.map(t=>t/s.duration);
}
// The last pressure flash becomes the tip of the tank's wand. Each turn
// of the elbow earns one star, including when the inlet is on the left.
function tankMagician(c,x,side,t,turns) {
  const dress=clamp(t/.38), flick=clamp((t-.14)/.44);
  const brim=24-4*hop(dress);
  rect(c,x-23,brim-1,46,7,black);
  rect(c,x-20,brim,40,4,white);
  rect(c,x-11,brim-18*dress,22,18*dress,white);
  if(dress>.5) rect(c,x-11,brim-7,22,3,black);
  for(const d of [-1,1]) {
    for(let i=0;i<5;i++) rect(c,x+d*(2+i*1.7*dress)-1,65-i,3,i*2+1,black);
  }
  const tip=x+side*(47-9*flick), y=68-23*flick-7*hop(flick);
  line(c,white,3,x+side*22,64,x+side*29,70,tip,y);
  circle(c,x+side*29,70,4,white,3);
  rect(c,tip-2,y-2,5,5,white);
  for(let i=0;i<turns;i++) {
    const rise=clamp((t-.27-i*.095)/.48);
    if(!rise) continue;
    // First star rises highest. Stagger the trail without losing a star
    // behind the wand on the final frame.
    glint(c,x+side*(38+(i%2)*8+5*hop(rise)),y+(9+i*13-y)*rise);
  }
}

function filledDisc(c,x,y,r,ink=white) {
  c.fillStyle=ink;
  c.beginPath();
  c.arc(x,y,r,0,Math.PI*2);
  c.fill();
}

// On an ordinary clear the reservoir unfolds into a claw-foot bath.
// Mirror the whole tub so the duck always looks towards the open pipe.
function duckBath(c,x,side,t) {
  const open=clamp(t/.32), up=clamp((t-.08)/.39);
  if(!open) return;
  c.save();
  c.translate(x,0);
  c.scale(-side,1);
  // Bend the inlet down into the tub, leaving black space around the bill.
  rect(c,-22,21,66,54,black);
  const feed=40+16*open;
  for(const [ink,width] of [[white,8],[black,5],[white,2]])
    line(c,ink,width,45,40,41,40,41,feed,18,feed);
  const w=21+14*open, rim=25+22*open;
  // The old tank handle swings up into a shower. Three short streams
  // settle into the foam, away from the check on the central valve.
  const head=rim-34*open;
  line(c,gray,4,-w+2,rim,-w+2,head+6,-w+2,head,-w+16,head,-w+16,head+5);
  line(c,white,4,-w+9,head+7,-w+23,head+7);
  if(open>.65) for(let i=0;i<3;i++) {
    const y=head+11+((t*27+4*i)%9);
    line(c,gray,2,-w+11+5*i,y,-w+12+5*i,y+6);
  }
  if(up) {
    const y=rim+8-29*up-6*hop(up);
    filledDisc(c,6,y,15,white);
    rect(c,-5,y+8,21,18,white);
    line(c,black,2,7,y,11,y-3,15,y);
    // Two halves of the bill stay distinct at glasses resolution.
    line(c,white,6,16,y+4,28,y+4,33,y+1);
    line(c,white,4,15,y+10,25,y+10,30,y+8);
    line(c,black,2,14,y+6,25,y+6,31,y+4);
    for(const [dx,dy,r] of [[-11,-10,5],[-6,-16,6],[2,-18,6],[10,-15,5]]) {
      filledDisc(c,6+dx,y+dy,r+1,black);
      filledDisc(c,6+dx,y+dy,r,white);
    }
    const drift=clamp((t-.24)/.5);
    if(drift) {
      circle(c,29+9*drift,27-17*drift,4,white,2);
      circle(c,25+3*drift,30-11*drift,2,gray,2);
    }
  }
  for(const d of [-1,1]) line(c,gray,4,d*(w-11),67,d*(w-8),76,d*(w-4),76);
  rect(c,-w,rim,2*w,71-rim,black);
  line(c,white,3,-w,rim,-w+4,62,-w+10,70,w-10,70,w-4,62,w,rim);
  for(let i=-3;i<=3;i++) filledDisc(c,i*w/4,rim-2,5+(i%2===0?2:0),white);
  line(c,white,5,-w-2,rim,w+2,rim);
  line(c,gray,2,-w+8,rim+6,-w+11,62,-w+14,64);
  c.restore();
}

// Keep the cups beside their own ports. The bright empty cup stays in
// place while the player turns the joint and while the correction plays.
function outletCup(c,x,y,wanted,running,amount,end) {
  const ink=wanted?white:dim;
  line(c,ink,3,x-15,y-14,x-11,y+14,x+11,y+14,x+15,y-14,x-15,y-14);
  if(amount>0) rect(c,x-10,y+12-23*amount,20,23*amount,ink);
  const eye=amount>.65?black:ink, mouth=amount>.4?black:ink;
  for(const d of [-1,1]) {
    if(!wanted && running) line(c,black,2,x+d*8,y-6,x+d*3,y-3,x+d*8,y);
    else rect(c,x+d*5-1.5,y-5,3,4,eye);
  }
  if(wanted && end!=null) {
    // The newly full cup zips its mouth shut.
    const teeth=Math.floor(5*clamp((end-.15)/.65));
    line(c,black,2,x-7,y+5,x+7,y+5);
    for(let i=0;i<teeth;i++) rect(c,x-7+i*3,y+2,2,6,black);
    box(c,x-9+teeth*3,y+3,4,5,black,2);
  } else if(wanted && amount<.6) box(c,x-3,y+2,6,6,mouth,2);
  else line(c,mouth,2,x-5,y+4,x,y+(!wanted && running?1:7),x+5,y+4);
}

function turnArrow(c,ink,angle=0) {
  const cos=Math.cos(angle), sin=Math.sin(angle);
  const at=(x,y)=>[172+x*cos-y*sin,40+x*sin+y*cos];
  line(c,ink,2.5,...at(-6,4),...at(-6,-2),...at(-2,-6),...at(4,-5),...at(7,1));
  line(c,ink,2.5,...at(2,0),...at(7,3),...at(10,-2));
}

function drawTwoCups(c,p,s,end,repair=false,turnAge=1) {
  const h=s.target%2?s.target:(s.target+1)%4;
  const side=ports[h][0], source=172+side*68;
  const turns=pipeTurns(s), joined=!turns;
  const feeding=s.rotation===h || (s.rotation+1)%4===h;
  const top=s.target===0 || s.target===3;
  const level=joined ? clamp(repair ? turnAge : (p-(s.solvedAt??p))*s.duration/confirmMs) : 0;
  tube(c,[source,40,...port(h,23)],true);
  for(const upper of [true,false]) {
    const wanted=upper===top, running=wanted?joined:feeding&&!joined;
    const x=172-side*64, y=upper?19:61, bend=172-side*38, row=upper?8:72;
    tube(c,[172,upper?17:63,172,row,bend,row,bend,y,x+side*14,y],running);
    outletCup(c,x,y,wanted,running,wanted && end==null?level:1,end);
    if(!wanted && running) {
      // A small spill stays on the full cup, clear of the turn signal.
      for(const d of [-1,1]) rect(c,x-side*21-2,y-8+7*d,4,4,gray);
    }
  }
  circle(c,172,40,23,dim);
  tube(c,[...port(s.rotation,23),172,40,...port(s.rotation+1,23)],feeding);
  // Rivets sit outside the rotating joint. Couplings stay dim so the
  // centre arrow, star and check remain the strongest marks.
  for(const dx of [-1,1]) for(const dy of [-1,1])
    rect(c,171+dx*17,39+dy*17,2,2,gray);
  for(const y of [30,47]) rect(c,source-side*25-2,y,5,3,dim);
  box(c,source-20,23,40,48,gray,2);
  rect(c,source-18,35,36,34,end==null?gray:white);
  if(end==null) {
    line(c,gray,2,source-18,35,source-9,32,source,35,source+9,32,source+18,35);
    for(const dx of [-13,13]) rect(c,source+dx-2,72,5,3,dim);
  }
  face(c,source,49,true,joined,black);
  // One turn left, the exact pressure beat, and hands off all share the
  // joint. The pipe ends remain visible around the hub in every state.
  const angle=turnAge>=0 && turnAge<1 ? -Math.PI/2*(1-turnAge)**2 : 0;
  if(turns>1) {
    // The same arrow works from the very first press. Its dark valve
    // turns a quarter click, then reverses contrast for the last turn.
    circle(c,172,40,6.5,black,13);
    circle(c,172,40,13,gray,2);
    turnArrow(c,white,angle);
  } else {
    const star=!joined && !repair && pipeStar(p,s);
    const rising=!joined && !star && !repair && canWaitForStar(p,s);
    circle(c,172,40,7,rising?'#939393':white,14);
    if(rising) {
      // Fill the joint itself between pressure pulses. Keep the turn
      // arrow readable throughout, since an immediate turn still clears.
      const a=Math.acos(2*clamp(nextPulse(p,s)/(pulsePeriod-2*pulseRadius))-1);
      c.beginPath();
      c.arc(172,40,14,Math.PI/2-a,Math.PI/2+a);
      c.closePath();
      c.fillStyle=white;
      c.fill();
    }
    if(joined) line(c,black,4,164,40,170,46,181,34);
    else if(star) {
      // A turn can land in the tail of an earlier pulse. Fold the star
      // in place for its last quarter second. It still scores until gone.
      const r=pulseRadius-pulseOffset(p,s)<260?4:9;
      for(let y=-r;y<=r;y++) {
        const w=1+Math.round((r-1)*(1-Math.sqrt(Math.abs(y)/r)));
        rect(c,172-w,40+y,2*w,1,black);
      }
    } else turnArrow(c,black,repair ? angle : 0);
  }
  if(end!=null) {
    if(elbow.perfect(p,s)) tankMagician(c,source,side,clamp(end),s.turnsMade);
    else duckBath(c,source,side,clamp(end));
  }
}
const rankedPipePrompt='点一下转一格，接通就停';
const elbow = {
  guideValue:(_p,s)=>pipeTurns(s),
  sprintPrompt:rankedPipePrompt,
  sprintTip:'把中间弯管转到水流进杯子。',
  instruction:s=>s.pulseCenter==null?rankedPipePrompt:'转向空杯，打勾就停',
  create: (s,random) => ({ ...s, rotation:(s.target+1+Math.floor(random()*3))%4,
    pulseCenter:950+Math.floor(random()*1200) }),
  replayVariant:s=>s.target+'-'+pipeTurns(s),
  retryPlan(p,s) {
    const count=pipeTurns(s);
    if (!count) return null;
    // Once the planned route is lost, favour a clear over waiting for a star.
    const gap=Math.min(540/s.duration,(1-p)/(count+.5));
    const remaining=Array.from({length:count-1},(_,i)=>p+(i+2)*gap);
    return {at:p+gap,remaining,step:1,text:'还差'+count+'下，跟菱形转'};
  },
  precisionTip:'最后等管心黑星，别多转',
  observeTap(p,s) {
    if(s.turnsNeeded==null) s.turnsNeeded=pipeTurns(s);
    if (!pipeTurns(s)) s.passedCup=true;
    s.turnedAt=p;
    s.onBeat=pipeStar(p,s);
    s.turnsMade=(s.turnsMade||0)+1;
  },
  perfect: (_p,s) => elbow.solved(0,s) && !!s.onBeat && s.turnsMade===s.turnsNeeded,
  review: (_p,s) => s.passedCup ? '这次转'+s.turnsNeeded+'下就够，打勾就停' : '最后一转等管心闪星',
  solved: (_p,s) => s.rotation===s.target,
  demo: pipePlan,
  lessonSteps:s=>pipePlan(s).map((_,i)=>i===pipeTurns(s)-1
    ? '管心亮黑星，点最后一下，打勾就停。'
    : '顺时针转一格。空杯还没接水就继续转。'),
  retryHint: s => s.pulseCenter==null ? '找空杯，满杯溅水就继续转' :
    s.passedCup?'刚才已经接通，见勾就停':'刚才还差'+pipeTurns(s)+'下，打勾就停',
  hint: (p,s) => {
    if (!pipeTurns(s)) return '接通了，停手';
    if (s.pulseCenter==null) return '点一下转一格，转到水流进杯子';
    if (pipeStar(p,s)) return '黑星，转最后一下';
    if (pipeTurns(s)===1) return canWaitForStar(p,s)?'最后一下，等星更准':'再转一下就停';
    if (s.passedCup) return '转过了，再转'+pipeTurns(s)+'下';
    return '转向空杯，打勾停';
  },
  draw(c,p,s,view) {
    if (s.pulseCenter!=null) {
      const t=(p-s.turnedAt)*(view?.duration || s.duration)/220;
      drawTwoCups(c,p,s,null,false,view?.reducedMotion?1:t);
      // Four short diagonal ticks spring away from the joint. The new
      // connection stays readable even on consecutive quick rotations.
      if(!view?.reducedMotion && t>=0 && t<1) {
        const r=17+6*t;
        for(const dx of [-1,1]) for(const dy of [-1,1])
          line(c,white,2,172+dx*r,40+dy*r,172+dx*(r+4),40+dy*(r+4));
      }
      return;
    }
    const joined = s.rotation===s.target;
    const h = s.target%2 ? s.target : (s.target+1)%4;
    const v = (h===s.target ? h+1 : s.target)%4;
    const side = ports[h][0], source = 172+side*111, cup = 172-side*110;
    const y = v===0 ? 8 : 72;
    // The horizontal pipe always feeds the bend. The other pipe leads to a spout.
    tube(c,[source,40,...port(h,27)],true);
    const spout = cup+side*39;
    tube(c,[...port(v,27),172,y,spout,y,spout,17,cup,17,cup,25],joined);
    box(c,source-22,14,44,54,gray,3);
    rect(c,source-19,32,38,33,white);
    line(c,gray,2,source-19,27,source-9,24,source+1,27,source+12,24,source+19,26);
    face(c,source,46,true,joined,black);
    line(c,white,3,cup-23,42,cup-16,73,cup+16,73,cup+23,42,cup-23,42);
    if (joined) {
      rect(c,cup-14,55,28,16,gray);
      for (let i=0;i<2;i++) rect(c,cup-2,26+(p*55+i*12)%24,4,6,white);
      tick(c,222,39);
    } else {
      const x=208;
      line(c,white,3,x,36,x+4,29,x+16,29,x+22,38,x+22,46,x+16,41);
      line(c,white,3,x+22,46,x+28,40);
    }
    circle(c,172,40,23,dim);
    tube(c,[...port(s.rotation,23),172,40,...port(s.rotation+1,23)],joined);
  },
};

const scan = (p,n) => p<0.08 ? -1 : Math.min(n-1,Math.floor((p-0.08)/0.92*n));
const scanCenter = (i,n) => 0.08+0.92*(i+0.5)/n;
function mug(c,x,y,full,d=1) {
  line(c,gray,3,x+d*15,y-6,x+d*23,y-6,x+d*23,y+3,x+d*15,y+5);
  line(c,white,2,x-16,y-9,x+16,y-9,x+14,y+9,x-14,y+9,x-16,y-9);
  if (full) rect(c,x-12,y-4,24,11,white);
  line(c,gray,2,x-21,y+12,x+21,y+12);
}

// Both guests try to look innocent. The full cup gives its guest away
// when the bill unfurls into two enormous curls.
function coffeeDuck(c,x,y,curl,chef=false) {
  filledDisc(c,x,y,19);
  rect(c,x-15,y,30,18,white);
  if(!chef) line(c,white,4,x-7,y-23,x-2,y-17,x+5,y-24);
  for(const d of [-1,1]) {
    const eye=x+d*8;
    if(chef || curl) line(c,black,3,eye-4,y-3,eye,y-6,eye+4,y-3);
    else rect(c,eye-2,y-8,4,7,black);
  }
  if(!curl) {
    // Broad, round bill with a thin smile between its two halves.
    for(const d of [-1,1]) filledDisc(c,x+d*8,y+5,5,black);
    line(c,black,11,x-8,y+5,x,y+4,x+8,y+5);
    return line(c,white,2,x-9,y+4,x,y+6,x+9,y+4);
  }
  for(const d of [-1,1]) {
    const tip=x+d*(11+15*curl), top=y+4-10*curl;
    const tail=[x+d*8,y+6,x+d*(10+7*curl),y+7,tip-d*2,top+7,tip,top+3,tip-d*2,top];
    path(c,white,9,tail);
    filledDisc(c,tip-d*2,top,4.5);
    path(c,black,4,tail);
    filledDisc(c,tip-d*2,top,2,black);
    filledDisc(c,x+d*8,y+5,6,black);
  }
  line(c,black,5,x-6,y+4,x,y+2,x+6,y+4);
}

// Aim comfortably inside the next frame. A repair can change its start.
function poursFor(s,p=0) {
  const taps=[];
  let handoff=s.serveAt ?? .54;
  if (s.plan[0]!==s.lamps[0]) {
    if (p>=handoff) return null;
    const at=p ? Math.max(.31,(p+handoff)/2) : .31;
    taps.push(at);
    if (s.serveAt!=null) handoff=servedAt(at,s.duration);
  }
  if (s.plan[1]!==s.lamps[1]) {
    const aim=s.serveAt==null ? .77 : handoff+.13;
    taps.push(Math.max(aim,p+Math.min(.13,(1-p)/2)));
  }
  return taps;
}

// Flip both handles at the real handoff, even on two identical orders.
// The fill levels stay in exactly the same place.
function counterCup(c,y,full,i) {
  const side=i?-1:1;
  line(c,white,3,172+19*side,y-7,172+31*side,y-7,172+31*side,y+1,172+26*side,y+7,172+18*side,y+7);
  if(i) {
    // A low saucer remains visible after the handle flash, even if
    // both orders are identical or the player blinked at handoff.
    line(c,white,2,151,y-11,193,y-11,190,y+7,186,y+11,158,y+11,154,y+7,151,y-11);
    line(c,white,2,147,y+9,153,y+13,191,y+13,197,y+9);
  } else line(c,white,2,152,y-11,192,y-11,189,y+11,155,y+11,152,y-11);
  if(full) rect(c,157,y-6,30,15,white);
}
const cupName=i=>i?'第二杯':'第一杯';
const wrongCup=s=>s.plan[0]!==s.lamps[0]?0:1;
// The same arrow replaces the frown, teaches the retry and marks a miss.
// Its tip stays inside the drink, even on the smaller glasses display.
function pourArrow(c,full,t=1) {
  const ink=full?black:white, d=full?1:-1, tip=58+d*(2+3*t);
  line(c,ink,2.5,172,58-d*5,172,tip);
  line(c,ink,2.5,167,tip-d*5,172,tip,177,tip-d*5);
}
function orderCounter(c,p,s,view,correction) {
  const active=orderCell(p,s);
  // An unserved order locks at handoff. Keep the missed pair visible
  // through the correction instead of briefly showing the next order.
  const missed=active===1 && s.plan[0]!==s.lamps[0];
  const i=missed?0:Math.max(0,active);
  const actual=s.lamps[i], ready=active>=0;
  // The order slip folds in just before the change. Both correct
  // and incorrect cups get exactly the same warning. Never move the
  // contents or show the next drink until it can actually be changed.
  const remaining=(s.serveAt-p)*(view?.duration||s.duration);
  const fold=i || missed || view?.reducedMotion ? 0 : clamp(1-remaining/460);
  const inset=Math.round(15*fold);
  line(c,gray,2,135+inset,33,135+inset,3,211,3,211,33,135+inset,33);
  counterCup(c,18,s.plan[i],i);
  const ink=ready?white:dim;
  box(c,135,40,76,36,ink,ready?3:2);
  counterCup(c,58,actual,i);
  if(!ready)return;
  // Both cups can look identical. Light the new handles together,
  // even when the second order needs no tap.
  if(i && (p-s.serveAt)*s.duration<430)
    for(const y of [18,58]) rect(c,142,y-6,10,10,white);
  const left=i===0?(s.serveAt-p)/(s.serveAt-.08):(1-p)/(1-s.serveAt);
  // Let the frame's lower edge recede as the handoff approaches.
  // Keep the other three sides bright even on the last editable frame.
  const w=72*(1-clamp(left));
  if(w>0)rect(c,209-w,74.5,w,3,dim);
  const correct=actual===s.plan[i], faceInk=actual?black:white;
  const ms=view?.duration||s.duration;
  // Let the mistake register, then show how to undo it while this cup
  // is still editable. Never restart that arrow when the order locks.
  if(!correct && s.pours?.[i] && (view?.reducedMotion || (p-s.pourAt)*ms>=220))
    return pourArrow(c,actual);
  if(correction!=null) return pourArrow(c,actual,correction);
  if(!s.pours?.[i]) {
    // After the handles light, look up at the order. Identical eyes on
    // both routes keep the comparison with the player. Smile only once
    // the actual confirmation starts; a stray pour can still undo it.
    if(i && s.solvedAt!=null) {
      face(c,172,55,false,true,faceInk);
      return;
    }
    if(!view?.retryHelp) {
      const age=(p-s.serveAt)*(view?.duration||s.duration);
      if(i && age>=430) {
        const rise=view?.reducedMotion ? 3 : Math.round(3*clamp((age-430)/320));
        for(const x of [165,179]) {
          rect(c,x-3,54,7,8,faceInk);
          rect(c,x-1,58-rise,3,3,actual?white:black);
        }
      }
      return;
    }
    if(missed) return;
    if((p-(i?s.serveAt:.08))*view.duration<420) return cupName(i)+'，不同才点';
    // Use the face area until the first pour replaces it with a reaction.
    if(correct) {
      for(const x of [167,174]) rect(c,x,54,3,9,faceInk);
      return i?'一样，别点':'一样，等换杯';
    }
    pourArrow(c,actual);
    return s.plan[i]?'点一下倒满':'点一下倒空';
  }
  // After the splash, glance towards the incoming handles. Both orders
  // share this anticipation. Only the real handoff reveals the next cup.
  const glance=correct && !i && !view?.reducedMotion && (p-s.pourAt)*ms>=440
    ? clamp((460-(s.serveAt-p)*ms)/260) : 0;
  for(const d of [-1,1]) {
    const x=172+7*d;
    if(glance) {
      rect(c,x-4,53,8,6,faceInk);
      rect(c,x-1-Math.round(2*glance),54,3,4,actual?white:black);
    }
    else if(correct) line(c,faceInk,2,x-3,57,x,54,x+3,57);
    else rect(c,x-2,54,4,5,faceInk);
  }
  if(correct) line(c,faceInk,2,166,60,170,64,174,64,178,60);
  else line(c,faceInk,2,167,64,170,61,174,61,177,64);
  if(view?.reducedMotion)return;
  const t=clamp((p-s.pourAt)*ms/440);
  if(t>0 && t<1) {
    const spread=actual?1-t:t;
    for(const d of [-1,1])rect(c,171+d*(4+29*spread),46-10*hop(t),3,4,white);
  }
}

const rankedCoffeePrompt='每杯都看，上下不同时点亮框';
const coffee = {
  sprintPrompt:rankedCoffeePrompt,
  sprintTip:'照上排订单，点一下切换下排亮框里的杯子。',
  instruction:s=>s.campaignPrecision?'白框亮，上下不同才点':rankedCoffeePrompt,
  precisionTip:'只改不同的杯子，每杯一次',
  observeTap(p,s) {
    const i=orderCell(p,s);
    s.pourAt=p;
    if(i<0) { s.beforeFrame=true; return; }
    if(!s.pours) s.pours=[0,0];
    if(s.lamps[i]===s.plan[i] && s.extraPour==null) s.extraPour=i;
    s.pours[i]++;
  },
  perfect: (p,s) => coffee.solved(p,s) && !s.beforeFrame && s.extraPour==null,
  review: (_p,s) => s.beforeFrame?'等白框出现再点':cupName(s.extraPour)+'已对，别再倒',
  missed: (p,s) => orderCell(p,s)===1 && s.plan[0]!==s.lamps[0],
  create(s,random) {
    if (random()<0.4) s.lamps=s.plan.map(v=>!v);
    // A pair of identical orders breaks the "other cup must be opposite"
    // shortcut. Flip both rows together to preserve each seed's tap plan.
    if(random()<.5) {
      s.plan[1]=!s.plan[1];
      s.lamps[1]=!s.lamps[1];
    }
    // Sometimes the barista got both right. A matching first cup must
    // never tell the player whether the next one needs a change.
    if(s.plan.every((v,i)=>v!==s.lamps[i]) && random()<.36) s.lamps=s.plan.slice();
    s.serveAt=s.plan[0]===s.lamps[0] ? .30 : .54;
    return s;
  },
  replanOnTap:true,
  replayVariant:s=>Number(s.plan[0]!==s.lamps[0])+2*Number(s.plan[1]!==s.lamps[1]),
  retryPlan(p,s,after) {
    // On a guided retry a stray tap can undo a correct cup. Rebuild the
    // remaining taps while the frame is still here, including the other cup.
    if(p!==after) return;
    const [at,...remaining]=poursFor(s,p) || [];
    return at==null ? null : {at,remaining,step:1,text:'白条到菱形，改这杯'};
  },
  // Always serve both orders. A deliberate second pour can confirm
  // immediately. Otherwise leave time to inspect the untouched cup.
  solved: (p,s) => s.plan.every((v,i)=>s.lamps[i]===v) &&
    (s.serveAt==null || (p>=s.serveAt && (s.pours?.[1]>0 || (p-s.serveAt)*s.duration>=1100))),
  demo: s => poursFor(s),
  lessonSteps:s=>s.plan.flatMap((full,i)=>full===s.lamps[i]?[]:[
    (i && s.plan[0]===s.lamps[0]?'第一杯不用改。':'')+
    cupName(i)+'上下不同，点一下倒'+(full?'满':'空')+'。'
  ]),
  retryHint(s) {
    const i=wrongCup(s),target=cupName(i)+'该倒'+(s.plan[i]?'满':'空');
    return '刚才'+target+(s.pours?.[i]?(i?'，结束前能改回':'，换杯前能改回'):'，上下不同才点');
  },
  hint(p,s) {
    if (coffee.solved(p,s)) return '两杯都对了，停手';
    const i=orderCell(p,s);
    if(!s.campaignPrecision) return i<0 || s.plan[i]===s.lamps[i] ? '等白框移到上下不同的那杯' :
      (i?'右':'左')+'杯，点一下倒'+(s.plan[i]?'满':'空');
    if(i<0)return s.beforeFrame?'还没倒，等白框':'先看上下，等白框';
    if(s.pours?.[i])return s.plan[i]===s.lamps[i]?'对了，等把手换边':'还能改，再点一下';
    return cupName(i)+'，不同才点';
  },
  draw(c,p,s,view) {
    if(s.campaignPrecision)return orderCounter(c,p,s,view);
    // The ranked stencil still shows both columns and scans left to right.
    const active=orderCell(p,s);
    drawProp(c,'bill',54,19,32);
    line(c,gray,3,42,55,48,70,64,70,70,55,42,55);
    line(c,gray,2,69,57,77,57,77,64,67,64);
    line(c,dim,2,82,37,291,37);
    for(let i=0;i<2;i++) {
      const x=133+i*104;
      mug(c,x,17,s.plan[i]);
      mug(c,x,58,s.lamps[i]);
      if(i===active) {
        box(c,x-33,41,68,36,white,3);
        const left=i===0 ? (.54-p)/.46 : (1-p)/.46;
        rect(c,x-30,79,60*clamp(left),2,gray);
      }
      if(s.plan[i]===s.lamps[i]) tick(c,x+49,57);
    }
  },
};

function sock(c,x,y,ink,filled) {
  const points=[x-6,y-12,x+4,y-12,x+4,y,x+9,y+3,x+9,y+9,x+5,y+11,x-4,y+8,x-6,y+4,x-6,y-12];
  if(filled) {
    c.beginPath(); c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.fillStyle=ink; c.fill();
  }
  path(c,ink,2,points);
  line(c,filled?(ink===black?white:black):ink,2,x-5,y-7,x+3,y-7);
}
// Each layout has exactly one pair of groups that fills the four spaces.
const fitsBasket = (s,i) => i!==s.skipPattern && s.batches.some((n,j)=>i!==j && j!==s.skipPattern && n+s.batches[i]===s.goal);
// The first rack teaches the beat. Later racks can lead or lag, including
// the decoy. The entire white frame stays playable on every rhythm.
const sockSlot=.92/3;
const sockBeat=(s,i)=>scanCenter(i,3)+(s.beats?.[i]??0)*sockSlot;
const sockOffset=(p,s,i)=>(p-sockBeat(s,i))/sockSlot;
const sockBeatWidth=.2;
const inSockBeat = offset => Math.abs(offset)<=sockBeatWidth+1e-9;
// Feed the clothesline through one fixed catching point. Even the
// furthest three-sock group fits inside the 344-unit board.
const groupX=(i,current)=>172+68*(i-current);
const sockX=(x,j,n)=>x+(j-(n-1)/2)*21;
const slotX=i=>134+i*25;
const rankedSockPrompt='白框扫过时收两组，刚好凑四只';

// Rolled cuffs, a darned heel and a contrasting toe. Keep the first
// corner on the peg grid even when the sock starts singing.
function knittedSock(c,x,y,ink,filled) {
  const edge=[x-6,y-12,x+5,y-12,x+5,y-7,x+4,y-6,x+4,y,
    x+8,y+2,x+9,y+5,x+8,y+9,x+5,y+11,x-4,y+9,x-7,y+6,
    x-6,y-6,x-7,y-7,x-7,y-11,x-6,y-12];
  path(c,ink,2,edge);
  if(filled) { c.fillStyle=ink; c.fill(); }
  const thread=filled?(ink===black?white:black):ink;
  line(c,thread,1.6,x-6,y-7,x+4,y-7);
  line(c,thread,1.6,x+6,y+2,x+3,y+5,x+3,y+10);
  line(c,thread,1.6,x-6,y+5,x-3,y+8);
  if(filled) for(const dx of [-4,2]) rect(c,x+dx,y-11,1.5,2,thread);
}

function dancingSock(c,x,y,ink,hat,lift=0,width=8) {
  knittedSock(c,x,y,ink,true);
  for(const d of [-1,1]) rect(c,x-2+d*2,y-4,2,3,black);
  line(c,black,1.5,x-4,y+1,x-1,y+3,x+2,y+1);
  if(hat) laundryHat(c,x-1,y-13-lift,width,ink);
}

// Keep the groups in counting order. A successful catch
// wakes the socks in place. Each precise group keeps its hats for the dance.
function laundry(c,p,s,view) {
  const active=scan(p,3);
  const target=view?.focusAt==null ? -1 : scan(view.focusAt,3);
  const coach=view?.focusPlay && target>=0;
  let hint;
  for(let i=0;i<3;i++) {
    const x=groupX(i,Math.max(0,active)), n=s.batches[i], open=i===active&&!s.taken[i];
    if(s.taken[i]) {
      const offset=s.pickOffsets?.[i], hat=offset!=null && inSockBeat(offset);
      const age=(p-sockBeat(s,i)-(offset??0)*sockSlot)*(view?.duration||s.duration||6800);
      const settled=view?.reducedMotion || i!==active, ink=i===active?white:dim;
      for(let j=0;j<n;j++) {
        // Pass a bow towards the next rack, finishing within the same beat.
        const t=settled?1:clamp((age-j*55)/(320-(n-1)*55));
        const a=sockX(x,j,n), y=34-8*hop(t);
        dancingSock(c,a,y,ink,hat,4*(1-t));
      }
      continue;
    }
    const wait=open && ((coach && i!==target) || (s.total && n+s.total!==s.goal));
    let singing=false;
    if(open) {
      if(wait) box(c,x-33,14,66,53,dim,2);
      else rect(c,x-34,13,68,55,white);
      const offset=sockOffset(p,s,i);
      // The first choice still asks the player to find a pair. Once
      // the pegs show exactly how many are missing, a mismatched group
      // rests instead of singing on a beat that cannot earn a hat.
      if(wait) {
        for(const d of [-1,1]) rect(c,x+d*4-2,50,4,12,white);
        hint='跳过这组';
      } else if(inSockBeat(offset)) {
        singing=true;
        glint(c,x,56,black);
      } else if(offset<0) {
        const gap=7+Math.round(38*(-offset-sockBeatWidth));
        for(const d of [-1,1]) rect(c,x+d*gap-2,54,4,4,black);
      } else rect(c,x-9,55,18,3,black);
      if(coach && i===target) {
        line(c,white,3,x-7,2,x,9,x+7,2);
        hint=inSockBeat(offset)?'星亮了，收！':offset<0?'这组能收，等星更准':'还能收，点一下';
      }
    }
    // Watch the cuffs for both fit and timing. Once a group is caught,
    // its remaining pegs tell the player everything on the live tag.
    const ink=wait ? gray : open ? black : (i<active || s.total) ? dim : gray;
    for(let j=0;j<n;j++) {
      const a=sockX(x,j,n);
      knittedSock(c,a,34,ink,open);
      if(open) {
        for(const d of [-1,1]) rect(c,a-2+d*2,31,2,singing?4:1,wait?black:white);
        if(singing) rect(c,a-2,37,3,3,white);
        if(s.sockPatterns) {
          // The cuff beside the face repeats the live basket's order tag.
          rect(c,a-6,23,12,8,black);
          line(c,white,2,a-4,s.sockPatterns[i]?24:27,a+4,s.sockPatterns[i]?30:27);
        }
      }
    }
    // After the first catch, hang one peg per empty space over the live
    // cuffs. Only a matching group puts exactly one sock under each peg.
    if(open && s.total) {
      const left=s.goal-s.total;
      for(let j=0;j<left;j++) {
        const u=sockX(x,j,left)-1;
        rect(c,u-3,15,6,9,wait?gray:black);
        rect(c,u-1,17,2,2,wait?black:white);
      }
    }
    if(!view?.focusPlay && target===i) {
      line(c,white,3,x-7,2,x,9,x+7,2);
    }
  }
  if(coach) return hint || socks.hint(p,s);
}

const socks = {
  // Shuffle the sum itself (2+2, 1+3 or 3+1), even on a solved board.
  replayVariant:s=>s.batches.find((_,i)=>fitsBasket(s,i)),
  // Both sides of every star are valid for the entire fixed scan.
  guideRadius:sockBeatWidth*sockSlot,
  sprintPrompt:rankedSockPrompt,
  sprintTip:'白框圈住两只袜子就收，三只那组跳过。',
  instruction:s=>s.countSocks?'收两组凑四只，变白才收':rankedSockPrompt,
  precisionTip:'两组都等黑星出现再收',
  observeTap(p,s) {
    const i=scan(p,3);
    if(i<0 || s.taken[i]) return;
    s.sockCaughtAt=p;
    if(!s.pickOffsets) s.pickOffsets=[null,null,null];
    s.pickOffsets[i]=sockOffset(p,s,i);
  },
  perfect: (_p,s) => s.total===s.goal && s.taken.every((v,i)=>!v ||
    (s.pickOffsets?.[i]!=null && inSockBeat(s.pickOffsets[i]))),
  review(_p,s) {
    const i=s.taken.findIndex((v,j)=>v && s.pickOffsets?.[j]!=null && !inSockBeat(s.pickOffsets[j]));
    if(i<0) return undefined;
    const group=['左','中','右'][i];
    return group+'组'+(s.pickOffsets[i]<0?'收早了，等闪星':'收晚了，闪星就收');
  },
  create(s,random) {
    if(random()<0.5) {
      const first=random()<0.5?1:3;
      const pair=s.batches.indexOf(2);
      s.batches=s.batches.map((n,i)=>n===3?2:i===pair?first:4-first);
    } else if(random()<.5) {
      // A lone sock is not always part of a 1+3 pair.
      s.batches=s.batches.map(n=>n===3?1:n);
    }
    const shift=()=>.225*(Math.floor(3*random())-1);
    return {...s,countSocks:true,beats:[0,shift(),shift()]};
  },
  missed: (p,s) => s.taken.some((taken,i)=>fitsBasket(s,i) ? i<scan(p,3) && !taken : taken),
  retryHint(s) {
    const wrong=s.taken.some((taken,i)=>taken && !fitsBasket(s,i));
    const pair=s.batches.filter((_,i)=>fitsBasket(s,i));
    return (wrong?'收错了':'漏了')+'，刚才是'+pair[0]+'＋'+pair[1];
  },
  demo: s => s.batches.flatMap((_,i)=>fitsBasket(s,i)?[sockBeat(s,i)]:[]),
  hint(p,s) {
    if(s.total===4) return '四只收齐了';
    const i=scan(p,3);
    if(s.countSocks) {
      if(s.total) return s.taken[i]?'还差'+(4-s.total)+'只':'夹子和袜子对齐才收';
      return i<0?'哪两组凑四只？':'凑四只，变白才收';
    }
    return i<0 || s.taken[i] ? '等白框圈住两只袜子' : s.batches[i]===2 ? '两只一组，点一下收走' : '这组三只，跳过';
  },
  draw(c,p,s,view) {
    if(s.countSocks) return laundry(c,p,s,view);
    const active=scan(p,3);
    line(c,gray,2,25,11,319,11);
    s.batches.forEach((n,i)=>{
      const x=72+i*100;
      if(active===i) box(c,x-40,4,80,40,white,3);
      if(s.taken[i]) tick(c,x,26);
      else for(let j=0;j<n;j++) sock(c,x+(j-(n-1)/2)*21,24,i<active?dim:white,true);
    });
    line(c,gray,3,112,50,119,78,225,78,232,50);
    for(let i=0;i<4;i++)sock(c,slotX(i),63,i<s.total?white:dim,i<s.total);
    if(s.total===4)tick(c,262,62);
    else if(s.taken.some((v,i)=>v&&!fitsBasket(s,i))) {
      cross(c,262,62);
      sock(c,290,60,white,true);
    }
  },
};

const age = (p,s) => s.firstTap===null ? -1 : (p-s.firstTap)*s.duration;
function glint(c,x,y,ink=white) {
  // Solid four-point star stays distinct from the handheld's plus-shaped pad.
  for (let dy=-7;dy<=7;dy++) {
    const radius=Math.round(6*(1-Math.abs(dy)/7)**3);
    rect(c,x-radius,y+dy,2*radius+1,1,ink);
  }
}
const sleepDelays = [540,1250,1960];
// Count only time that cannot yield another opening. Use the same signed
// beat as the button, including its tolerance at the first and last edges.
function outOfWakes(p,s) {
  if (!s.naps || s.completed) return false;
  if (s.firstTap===null) return (1-p)*s.duration<s.confirmDelay && !pairReady(1,{...s,firstTap:p});
  const beat=handheldBeat(p,s);
  return beat<0 && -beat>(1-p)*s.duration;
}

// The face carries the whole beat. Sleep depth is visible before boot,
// the yawn anticipates the opening and the eyes narrow just before sleep.
function sleepyScreen(c,p,s,on,view) {
  const idle=s.firstTap===null, beat=handheldBeat(p,s);
  if(on) {
    const star=s.pairTiming?.taps===1 && age(p,s)<=s.confirmDelay+500+1e-6;
    const h=3+4*clamp((1-beat/eyesOpenMs)*4);
    for(const x of [158,186]) {
      if(star) glint(c,x,31,black);
      else {
        rect(c,x-4,32-h,8,2*h,black);
        if(h>5)rect(c,x-2,34-h,3,3,white);
      }
    }
    // The grin is widest on the first flash. It closes down to the
    // ordinary smile as the half-second for a perfect pair runs out.
    const grin=star?(view.reducedMotion?1:clamp(1-beat/500)):0;
    line(c,black,2,168-7*grin,36,172,40+4*grin,176+7*grin,36);
    return;
  }
  const first=age(p,s)<s.confirmDelay;
  const amount=idle?0:clamp(1+beat/(first?s.confirmDelay:napMs));
  const early=s.sleepTap!=null && p>=s.sleepTap && (p-s.sleepTap)*(view.duration||s.duration)<360;
  const lift=Math.round(3*amount);
  // A short squeeze acknowledges boot, including the long sleep.
  // Pinch both lids again immediately before each playable opening.
  const pinch=idle || view.reducedMotion ? 0 : Math.max(
    first?clamp(1-age(p,s)/220):0,clamp(1+beat/230));
  for(const d of [-1,1]) {
    const x=172+d*14;
    if(early) line(c,white,3,x+d*5,25,x-d*4,30,x+d*5,34);
    else line(c,white,3,x-6,31-lift-3*pinch,x,33-lift,x+6,31-lift-3*pinch);
  }
  circle(c,172,39-lift,idle?2:3+4*Math.sin(Math.PI*amount),white,2);
  // Keep the Zs inside the display. Each one becomes a duck in the encore.
  const count=first?sleepDelays.indexOf(s.confirmDelay)+1:2;
  for(let i=0;i<count*(1-amount)-0.25;i++) {
    const x=205-i*10,y=19+(view.reducedMotion?0:1-amount);
    line(c,gray,2,x,y,x+5,y,x,y+5,x+5,y+5);
  }
}

// A two-piece shell, recessed pad and slotted speaker frame the screen.
// Nothing outside the glass changes brightness on a playable beat.
function pocketShell(c) {
  line(c,dim,3,67,62,73,76,96,76,112,62,232,62,248,76,271,76,277,62);
  for(const d of [-1,1]) {
    rect(c,172+d*72-14,4,28,4,dim);
    for(let i=0;i<4;i++) {
      const x=172+d*(77+i*4);
      line(c,dim,2,x,60,x+d*3,53);
    }
    line(c,dim,2,172+d*49,14,172+d*52,14,172+d*52,53,172+d*49,53);
  }
  circle(c,98,35,16,dim,1.5);
  for(const [x,y] of [[241,39],[256,26]]) line(c,dim,2,x-7,y+5,x-3,y+9,x+4,y+9,x+8,y+4);
}

const handheld = {
  objectLed:(_p,s)=>s.firstTap!=null && s.sleepTap==null,
  create: (s,random) => ({ ...s, naps:true, confirmDelay:sleepDelays[Math.floor(random()*sleepDelays.length)], pairTiming:{taps:0} }),
  replayVariant: s => s.confirmDelay,
  missed: outOfWakes,
  observeTap(p,s) {
    if (s.firstTap!==null && !handheldAwake(p,s)) s.sleepTap=p;
  },
  retryCue(p,s) {
    if (s.firstTap==null) return null;
    const beat=handheldBeat(p,s);
    if (beat>=0) return; // Still awake. Do not tell the player to wait.
    return {at:p+(340-beat)/s.duration,text:'再睁眼时点一下'};
  },
  precisionTip: '只点两下，首次睁眼亮星就定',
  review: (_p,s) => s.pairTiming?.taps>2 ? '闭眼先等，亮屏只点一次' :
    s.pairTiming.elapsed>=s.confirmDelay+eyesOpenMs ? '下次抓第一次睁眼的闪星' : '睁眼后再快一点',
  perfect: (_p,s) => s.completed>0 && s.pairTiming?.taps===2 && s.pairTiming.elapsed <= s.confirmDelay+500+1e-6,
  sprintTip:'先开机，亮屏后再点。',
  retryHint: s => s.firstTap===null ? '先点一下开机。' :
    !pairReady(1,s) ? '开机太晚，早点叫醒它。' :
    s.sleepTap!=null ? '闭眼先等，亮屏再点。' : '错过了，亮屏就点。',
  demo: s => [0.17,0.17+((s.confirmDelay??confirmDelay)+(s.naps?340:290))/s.duration],
  hint(p,s) {
    if(s.completed) return '掌机醒了！';
    if(handheldAwake(p,s)) return '睁眼了，再点一下';
    if(s.firstTap===null) return '点一下，叫醒掌机';
    if(!s.naps) return '等它睁眼';
    if(outOfWakes(p,s)) return '没有下一次了，下次亮屏就点';
    if(s.sleepTap!=null && p>=s.sleepTap && (p-s.sleepTap)*s.duration<380) return '还在睡，先等';
    return age(p,s)<s.confirmDelay?'等它睁眼':'又睡了，等再睁眼';
  },
  draw(c,p,s,view={}) {
    const on=handheldAwake(p,s), done=s.completed>0;
    const controls=s.naps?dim:gray;
    line(c,s.naps?dim:white,s.naps?2:3,81,9,263,9,278,60,271,72,248,72,233,58,111,58,96,72,73,72,66,60,81,9);
    if(s.naps) pocketShell(c);
    box(c,124,14,96,39,on?white:gray,2);
    if(on)rect(c,127,17,90,33,white);
    if(s.naps && !done) sleepyScreen(c,p,s,on,view);
    else face(c,172,31,on,done,on?black:white);
    rect(c,85,30,27,9,controls); rect(c,94,21,9,27,controls);
    circle(c,241,39,6,controls,2); circle(c,256,26,6,s.naps?controls:white,3);
    if(s.naps) return;
    if(on) { rect(c,252,22,8,8,white); rays(c,256,26); }
    if(done)tick(c,305,37);
    else if(!on && s.firstTap!==null) {
      // The boot bar acknowledges the first tap while confirmation is locked.
      rect(c,134,45,76,3,dim);
      rect(c,134,45,76*Math.max(0,age(p,s))/(s.confirmDelay??confirmDelay),3,white);
    } else if(!on) {
      const dy=Math.sin(p*12)*2;
      line(c,gray,2,285,28+dy,295,28+dy,285,38+dy,295,38+dy);
      line(c,gray,2,300,9+dy,314,9+dy,300,23+dy,314,23+dy);
    }
  },
};

// Keep time in scan order for input, retries and replays. Only the physical
// tray positions mirror when the drive starts on the right.
const trayX = (s,i) => 172+(s.fromRight?-1:1)*(i-(s.slots-1)/2)*(s.slots===3?90:106);
const trayEdge = s => 172-Math.abs(trayX(s,0)-172)-(s.slots===3?39:47)-11;
function lastDiscGone(p,s) {
  if (s.fromRight==null || s.confirmed) return false;
  // Before boot, allow even the latest start that might touch the first
  // target before timeout. Use a strict comparison at the rounding edge.
  if (s.firstTap==null) return p+(confirmDelay+s.target*s.dwell)/s.duration>1;
  const elapsed=age(p,s);
  return activeSlot(elapsed,s.slots,s.dwell)!==s.target &&
    nextDisc(elapsed,s)>(1-s.firstTap)*s.duration;
}
function discRim(c,x,r,amount,reverse) {
  if(amount<=0) return;
  c.strokeStyle=white;
  c.lineWidth=4;
  c.beginPath();
  const sweep=2*Math.PI*clamp(amount), start=-Math.PI/2-(reverse?sweep:0);
  c.arc(x,40,r,start,start+sweep);
  c.stroke();
}
// A sleeping duck acknowledges boot on the contact frame. Its rim counts
// down to the next real opening, including the return after a missed lap.
// Only a playable disc ever fills in.
function flinching(elapsed,s) {
  const at=s.discKnock??s.pairTiming?.waitAge;
  return at!=null && elapsed>=at && elapsed-at<latchBounceMs;
}
function sleepingDisc(c,x,elapsed,s,still) {
  const until=nextDisc(elapsed,s), first=confirmDelay+s.target*s.dwell;
  const span=until===first?first:(s.slots-1)*s.dwell;
  const t=clamp(1-(until-elapsed)/span);
  circle(c,x,40,20,dim,2);
  const coming=until<(1-(s.pairTiming?.start??s.firstTap))*s.duration;
  if(coming) discRim(c,x,20,(1+15*t)/16,s.fromRight);
  if(flinching(elapsed,s)) {
    for(const d of [-1,1]) line(c,white,3,x+d*12,31,x+d*5,36,x+d*12,39);
    circle(c,x,47,4,white,2);
    return;
  }
  // Each empty slot costs one yawn. Reserve the end of every lap for
  // the eyes to open, including a first tray that needs no wait cycle.
  const yawns=until===first?s.target:s.slots-1;
  const wake=Math.min(360,span*.75), left=until-elapsed;
  const eyes=coming && !still ? Math.round(8*clamp(1-left/wake)) : 0;
  const breath=coming && !still && left>wake ?
    Math.sin(Math.PI*yawns*clamp((span-left)/(span-wake)))**2 : 0;
  for(const d of [-1,1]) {
    const a=x+7*d;
    line(c,white,3,a-4,35,a,37,a+4,35);
    if(eyes) rect(c,a-2,37-eyes,4,eyes,white);
  }
  const w=7-2*breath;
  line(c,white,2,x-w,45,x,42,x+w,45,x,48+6*breath,x-w,45);
  if(breath>.5) rect(c,x-2,48,4,2,gray);
}
// A single spindle stays under the player's gaze. The empty slots
// still set the rhythm, but only a white disc can take the second tap.
function readDisc(c,p,s,elapsed,lit,still) {
  const x=172;
  // Fixed tray rails leave a full black gap around the live countdown.
  if(!s.confirmed) {
    for(const d of [-1,1]) {
      line(c,dim,2,x+d*26,9,x+d*35,9,x+d*44,18,x+d*44,63,x+d*36,71,x+d*26,71);
      for(const y of [29,35,41,47]) rect(c,x+d*38-2,y,4,2,dim);
    }
    line(c,dim,2,x-19,73,x-14,77,x+14,77,x+19,73);
  }
  if(!s.confirmed && elapsed>=0) {
    if(!lit) return sleepingDisc(c,x,elapsed,s,still);
    const star=s.pairTiming?.taps===1 && elapsed<confirmDelay+(s.target+1)*s.dwell;
    circle(c,x,40,11,white,22);
    if(star) glint(c,x,40,black);
    else circle(c,x,40,3,black,5);
    // The sleepy duck wakes up in negative. The spindle is its nose.
    for(const d of [-1,1]) rect(c,x+9*d-2,30,4,7,black);
    line(c,black,2,x-7,49,x,53,x+7,49);
    const left=s.dwell-(elapsed-confirmDelay)%s.dwell;
    return discRim(c,x,26,Math.min(left,(1-p)*s.duration)/s.dwell,s.fromRight);
  }
  circle(c,x,40,20,white,4);
  circle(c,x,40,5,white,3);
  line(c,white,3,x-14,34,x-6,26);
  line(c,gray,3,x+14,46,x+6,54);
}
// Only the disc lights in campaign play. A rejected press cannot tell
// us that the player looked at any of the empty trays.
function discMiss(s) {
  const start=s.pairTiming?.start??s.firstTap;
  const first=confirmDelay+s.target*s.dwell;
  if(start==null) return 'idle';
  if(start+first/s.duration>=1) return 'lateBoot';
  if(s.pairTiming?.elapsed==null) return 'missed';
  return s.pairTiming.elapsed<first?'early':'dark';
}
const discAdvice={
  idle:'先点一下启动。',
  lateBoot:'早点启动，等光盘变白。',
  early:'还没亮，等整张变白再点',
  dark:'已经暗了，趁整张白时点',
  missed:'漏点了，整张变白就点',
};
const rankedTrayPrompt='点一下启动，白框圈住光盘时再点';
const trays = {
  objectLed:(_p,s)=>s.firstTap!=null && s.discKnock==null,
  sprintPrompt:rankedTrayPrompt,
  instruction:s=>s.fromRight==null ? rankedTrayPrompt : '点一下启动，盘变白再点',
  missed:lastDiscGone,
  sprintTip:'白框从左到右循环。等它圈住光盘再选。',
  create(s,random) {
    const slots=random()<0.5?2:3;
    return { ...s, slots, target:Math.floor(random()*slots), fromRight:random()<.5,
      dwell:640+90*Math.floor(random()*3), discKnock:null, pairTiming:{taps:0} };
  },
  replayVariant:s=>s.fromRight,
  lessonSteps:()=>['点一下启动光盘。','盯住光盘，整张变白就点。错过可等下一圈。'],
  retryCue(p,s) {
    if (s.firstTap==null) return null;
    const elapsed=age(p,s);
    if (activeSlot(elapsed,s.slots,s.dwell)===s.target) return;
    const start=nextDisc(elapsed,s);
    const end=Math.min(start+s.dwell,(1-s.firstTap)*s.duration);
    if (end<=start) return null;
    return {at:s.firstTap+(start+end)/2/s.duration,text:'光盘变白时点'};
  },
  precisionTip: '只点两下，盘心亮星就选',
  review: (_p,s) => s.discKnock!=null ? '补中了，下次等盘心亮星再点' : s.pairTiming?.taps>2 ? '启动后只需再点一次' : '下次试试第一圈',
  perfect: (_p,s) => s.confirmed && s.pairTiming?.taps===2 && s.pairTiming.elapsed < confirmDelay+(s.target+1)*s.dwell,
  demo: s => [0.14,0.14+(confirmDelay+(s.target+0.5)*(s.dwell??selectorDwell))/s.duration],
  retryHint: s => discAdvice[discMiss(s)],
  hint(p,s) {
    if(s.confirmed) return '读到了！';
    if(s.firstTap===null) return '点一下启动选盘';
    if(s.fromRight==null) return '白框圈住光盘就点';
    const elapsed=age(p,s), active=activeSlot(elapsed,s.slots,s.dwell);
    if(active<0) return '启动中，盯住光盘';
    if(active===s.target) return '变白了，再点一下';
    if(lastDiscGone(p,s)) return '这次来不及了';
    if(s.discKnock!=null) return '还能补，等整张变白';
    return elapsed>confirmDelay+s.target*s.dwell?'等光盘再亮':'等光盘变白';
  },
  draw(c,p,s,view={}) {
    const elapsed=s.pairTiming?.elapsed??age(p,s);
    const active=s.confirmed?s.target:activeSlot(elapsed,s.slots,s.dwell);
    if(s.fromRight!=null) return readDisc(c,p,s,elapsed,active===s.target,view.reducedMotion);
    const half=s.slots===3?39:47, edge=trayEdge(s);
    box(c,edge,5,344-2*edge,71,gray,2);
    for(let i=0;i<s.slots;i++) {
      const x=trayX(s,i), lit=active===i;
      box(c,x-half,11,2*half,59,lit?white:dim,lit?4:2);
      if(i===s.target) {
        circle(c,x,40,20,white,4); circle(c,x,40,5,white,3);
        line(c,white,4,x-14,34,x-6,26);
        line(c,gray,3,x+14,46,x+6,54);
      } else {
        circle(c,x,40,20,dim);
        rect(c,x-3,37,6,6,dim);
      }
      if(lit) {
        const left=s.confirmed?1:1-(Math.max(0,elapsed-confirmDelay)/selectorDwell)%1;
        rect(c,x-half+6,66,(2*half-12)*left,4,white);
      }
    }
    if(s.confirmed)tick(c,344-edge+15,41);
    else if(elapsed<0)arrow(c,edge-15,40);
  },
};

function emblem(c,x,y,id,ink=white) {
  if(id===0)circle(c,x,y,11,ink,4);
  if(id===1)box(c,x-10,y-10,20,20,ink,4);
  if(id===2)line(c,ink,3,x,y-12,x+12,y+10,x-12,y+10,x,y-12);
  if(id===3)line(c,ink,3,x,y-13,x+12,y,x,y+13,x-12,y,x,y-13);
}
function cassette(c,x,mark,open=1) {
  const w=21+10*open, top=13-4*open, bottom=66+4*open;
  line(c,open?white:gray,2+open,x-w,top,x+w-8,top,x+w,top+8,x+w,bottom,x-w,bottom,x-w,top);
  if(open>.45) box(c,x-w+8,21-6*open,2*w-16,36,gray,2);
  emblem(c,x,39-6*open,mark);
  const teeth=open>.6?3:2;
  for(let i=-teeth;i<=teeth;i++)rect(c,x+i*6-1,57,3,8+3*open,gray);
}
// Give the final confirmation some slack on the faster six-card feed.
const lockTime = (s,slot) => (slot+(s.rewind && slot===s.order.length-1 ? .22 : .28))/s.order.length;
// Both labels flank one mechanical latch. Its window stays in the
// same place while feeding, springing back, locking and confirming.
function deck(c,p,s,still) {
  const current=s.locked??cassetteAt(p,s), phase=p*s.order.length;
  const paired=current===s.target, held=s.locked!=null;
  const bounce=!paired && !held && s.bouncedAt!=null ?
    clamp(1-(p-s.bouncedAt)*s.duration/latchBounceMs):0;
  const kick=still?0:6*Math.sin(Math.PI*bounce);
  for(const d of [-1,1]) {
    const x=172+d*41+(d>0?kick:0);
    cassette(c,x,d<0?s.target:current,0);
    // Recessed labels and a ribbed grip. Keep both cartridges equally
    // dim until the central latch lights up.
    box(c,x-16,23,32,32,dim,1.5);
    for(const y of [17,20]) line(c,dim,1.5,x-15,y,x+8,y);
    for(const side of [-1,1]) rect(c,x+side*18-1,60,2,3,gray);
  }
  if(!paired) {
    if(held || bounce>0) return cross(c,172,39);
    // The rollers reverse on the exact turn. Their tips approach the
    // edge before each change without displaying a second candidate.
    const d=s.rewind && phase>=s.rewind?-1:1;
    const slide=still?0:4*clamp(1-(1-phase%1)*s.duration/s.order.length/480);
    for(const x of [166,177]) {
      const u=x+d*slide;
      line(c,dim,3,u-3*d,32,u+3*d,39,u-3*d,46);
    }
    return;
  }
  if(!s.confirmed && tooLateToConfirm(held?s.firstTap:p,s)) {
    circle(c,172,39,10,gray,2);
    line(c,white,2,172,32,172,39,178,42);
    return;
  }
  if(held && !s.confirmed && !pairReady(p,s)) {
    const travel=still ? .6:clamp(age(p,s)/(s.confirmDelay??confirmDelay));
    // The shackle seats in the lock just as the white check replaces
    // it. Keep the waiting silhouette distinct from a playable check.
    const y=23+5*travel;
    line(c,gray,3,165,38,165,y+3,168,y,176,y,179,y+3,179,y+7);
    rect(c,160,36,24,17,gray);
    // Replace the keyhole only while the lock is still closing. The
    // playable check always wins, even one tick after an early press.
    if(s.pairTiming?.waitAge!=null && age(p,s)>=s.pairTiming.waitAge) {
      for(const x of [166,174]) rect(c,x,39,4,11,black);
    } else rect(c,170,40,4,8,black);
    return;
  }
  rect(c,156,21,32,36,white);
  if(held) return line(c,black,5,161,39,169,47,183,30);
  const exact=s.pairTiming.taps===0 && phase-s.slot<.48;
  const y=exact?43:33;
  rect(c,162,y,20,4,black);
  rect(c,162,y+8,20,4,black);
  if(exact) for(let i=-8;i<=8;i++) {
    const w=1+Math.round(7*(1-Math.sqrt(Math.abs(i)/8)));
    rect(c,172-w,32+i,w*2,1,black);
  }
}

const rankedTapePrompt='左右图案相同时点一下，再点确认';
const match = {
  // Read the first label at full speed. Move the remaining mismatches
  // along, faster on the return trip. Scale with the retry allowance,
  // preserving both matches, the spring rebound and the confirmation.
  restWindow(s,duration,elapsed) {
    if(!s.springLatch || s.locked!=null) return null;
    const count=s.order.length, slot=duration/count;
    const first=elapsed<s.slot*slot;
    const rebound=s.bouncedAt==null?0:(s.bouncedAt+latchBounceMs/s.duration)*duration;
    const start=Math.max(first?slot:(s.slot+1)*slot,rebound);
    const end=first?s.slot*slot:duration-slot;
    if(start>=end || elapsed>=end) return null;
    return [start,end,s.duration/count/(first?720:540)];
  },
  objectLed:(_p,s)=>s.locked===s.target && s.bouncedAt==null,
  sprintPrompt:rankedTapePrompt,
  create(s,random) {
    const order=[1,2,3].map(d=>(s.target+d)%4);
    const early=random()<.5;
    for(let i=order.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
    // On a rewind, retrace the feed until the same label comes back.
    // Both routes keep a full final slot for locking and confirming.
    const rewind=random()<.4 ? (early?3:4) : 0;
    const slot=early?1:rewind?3:2;
    order.splice(slot,0,s.target);
    if(rewind) {
      if(!early) order.push(order[1]);
      for(let i=rewind-1;i>=slot;i--) order.push(order[i]);
    } else order.push(s.target);
    // The slow spring still leaves time to react twice on the shortest
    // returning card. Draw the actual travel so the check is predictable.
    const delay=random()<.5 ? confirmDelay : 350;
    return {...s,slot,order,rewind,confirmDelay:delay,springLatch:true,bouncedAt:null,pairTiming:{taps:0}};
  },
  sprintTip:'右边图案和左边一样时锁住，稍等一下再点确认。',
  replayVariant:s=>s.slot+'/'+s.order.length,
  instruction:s=>s.springLatch?'等号亮就点，打勾再点':rankedTapePrompt,
  precisionTip:'初闪黑星就锁，打勾再点',
  review: (_p,s) => s.bouncedAt!=null ? '等黑星和等号一起亮再锁' :
    s.pairTiming?.taps>2 ? '打勾再点，只确认一次' : '第一次亮黑星就锁住',
  perfect: (_p,s) => s.confirmed && s.pairTiming?.taps===2 && s.pairTiming.start*s.order.length-s.slot < 0.48,
  retryHint: s => s.locked===null ? '等号亮时点一下锁住。' :
    s.locked!==s.target ? '又锁错了，等白底等号。' :
    tooLateToConfirm(s.firstTap,s) ? '锁得太晚，等号一亮就点。' : '锁对了，打勾还要再点。',
  lessonSteps:()=>['等号亮时点一下。错过还有一次。','打勾再点一下。'],
  demo(s) {
    const lock=lockTime(s,s.slot);
    return [lock,lock+0.10];
  },
  retryPlan(p,s,after) {
    if(s.locked!==null) {
      if(p!==after) return null;
      // When the returning card was locked late, centre the reminder
      // in the remaining playable time. renewGuide checks both margins.
      const ready=s.firstTap+(s.confirmDelay??confirmDelay)/s.duration;
      return {at:Math.min(Math.max(s.firstTap+.10,p+.06),(ready+1)/2),text:'打勾再点确认'};
    }
    if(cassetteAt(p,s)===s.target) return;
    const slot=p*s.order.length<s.slot?s.slot:s.order.length-1;
    const at=lockTime(s,slot);
    return {at,remaining:[at+.10],step:1,text:'等号再亮就锁'};
  },
  hint(p,s) {
    if(s.confirmed) return '配对成功';
    if(!s.springLatch) return s.locked!==null?'锁住了，再点一下确认':'左右一样时点一下锁住';
    if(tooLateToConfirm(s.locked!=null?s.firstTap:p,s)) return '下次早点锁';
    if(s.locked!==null) return pairReady(p,s)?'再点确认':'等锁打勾';
    if(cassetteAt(p,s)===s.target) return '点一下锁住';
    if(s.bouncedAt!=null) return (p-s.bouncedAt)*s.duration<latchBounceMs?'弹开了，等亮':'等号亮再锁';
    if(s.rewind && p*s.order.length>=s.rewind) return '倒带了，等同款';
    return p*s.order.length>s.slot?'等同款回来':'等号亮就点';
  },
  draw(c,p,s,view) {
    if(s.springLatch) return deck(c,p,s,view?.reducedMotion);
    // Ranked play uses the original wide cartridges and static lock.
    const current=s.locked??cassetteAt(p,s), ink=current===s.target?white:dim;
    cassette(c,102,s.target); cassette(c,238,current);
    line(c,ink,4,160,34,184,34); line(c,ink,4,160,44,184,44);
    if(s.confirmed) tick(c,304,39);
    else if(s.locked!==null) {
      box(c,292,36,23,18,white,3);
      line(c,white,3,297,36,297,26,303,22,310,26,310,36);
      rect(c,302,41,3,8,white);
    } else {
      rect(c,208,75,60*(1-((p*s.order.length)%1)),3,gray);
      line(c,gray,3,291,31,301,21,311,31);
      line(c,gray,3,291,48,301,58,311,48);
    }
  },
};

const shipX = p => 74+248*p;
// Both first gates use the same boost, so its timing never reveals the
// hidden second lens. Save the distance at each switch. Undoing a match
// restores the original deadline without jumping the gate backwards.
const firstArrival=(p,limit,s)=>Math.min(limit,p+680/s.duration);
function firstDistance(p,s) {
  const end=s.gates[0], entry=s.entry;
  if(!entry) return Math.max(0,end-p);
  const t=clamp((p-entry.at)/(end-entry.at));
  const left=entry.left*(1-t);
  return end<entry.limit ? left*(1+.55*t) : left;
}

function switchApproach(p,s) {
  const limit=s.entry?.limit ?? s.gates[0];
  s.entry={at:p,left:firstDistance(p,s),limit};
  const match=(s.mode+1)%s.modeCount===s.requests[0];
  s.gates=[match?firstArrival(p,limit,s):limit,s.gates[1]];
}

// Once the final emblem matches, fly the remaining distance faster.
function gateArrival(s) {
  const [first,last]=s.gates;
  if (!s.campaignPrecision || s.missed || s.mode!==s.requests[1] ||
      (!s.approach && !s.repeatRoute)) return last;
  const {at,from}=s.approach ?? {at:first,from:first};
  const fraction=(last-from)/(last-first);
  // Matching gates need no new action. Leave a short flight between
  // the two checks. A switch still restores the original last deadline.
  if (s.repeatRoute) return Math.min(last,at+(400+220*fraction)/s.duration);
  return Math.min(last,at+(520+560*fraction)/s.duration);
}

function flightPosition(p,s) {
  const [first,last]=s.gates;
  if (!s.campaignPrecision || p<=first) return p;
  const {at,from}=s.approach ?? {at:first,from:first};
  const arrival=gateArrival(s);
  const t=clamp((p-at)/(arrival-at));
  // Ease into the faster leg from cruising speed. The gate now approaches
  // the fixed cockpit, so a correction must preserve its remaining distance.
  const cruise=Math.min(last-from,arrival-at);
  return from+cruise*t+(last-from-cruise)*t*t;
}

// Compare the two lenses without chasing the ship or reading a second gate.
// The left lens is the ship's switch. The right lens shows only the gate
// currently being checked. Matching lenses turn the cockpit into a face.
function cockpit(c,left,right,wink=false,look=null) {
  // Swept tail fins, ribbed nozzle and a riveted nose cone. Keep all
  // the metal darker than the two lenses, including on a boosted leg.
  line(c,gray,2.5,125,22,139,12,201,12,221,20,242,41,221,61,201,69,139,69,125,60,125,22);
  for(const d of [-1,1]) {
    const y=d<0?12:69;
    line(c,dim,3,132,y-5*d,112,y+9*d,142,y+9*d,157,y);
    line(c,gray,2,128,y+6*d,141,y+6*d,150,y);
    rect(c,213,41+13*d-1,3,3,gray);
    rect(c,213,41+6*d-1,3,3,dim);
    line(c,dim,2,220,41+18*d,220,41+3*d);
  }
  line(c,gray,3,229,33,237,41,229,48);
  rect(c,113,28,10,26,dim);
  for(const y of [31,40,49]) rect(c,114,y,8,2,gray);
  line(c,gray,2,114,25,111,25,111,57,114,57);
  if(left==null) {
    for(const x of [152,192]) line(c,gray,3,x-9,36,x,40,x+9,36);
    return;
  }
  for(const [x,shape] of [[152,left],[192,right]]) {
    if(shape)box(c,x-13,24,26,26,white,4);
    else circle(c,x,37,14,white,4);
  }
  if(left!==right)return;
  rect(c,166,35,12,4);
  if(look!=null) {
    for(const x of [152,192]) {
      rect(c,x-7,31,14,12);
      rect(c,x-2+look,33,5,8,black);
    }
  } else {
    rect(c,152,33,5,8);
    if(wink)rect(c,187,36,11,3);
    else rect(c,192,33,5,8);
  }
  line(c,white,3,163,56,172,61,181,56);
}

function exhaust(c,length) {
  line(c,dim,2,107,31,98,33,101,36,107-length,41,101,46,98,49,107,51);
  line(c,gray,3,106,37,106-length*.35,41,106,45);
}

// Only the left lens changes on a press. Keep the target clear.
function lensPress(c) {
  rect(c,150,30,4,11);
  line(c,white,3,146,37,152,43,158,37);
}

function flyGate(c,p,s,still) {
  const i=Math.min(1,s.completed), goal=s.requests[i], aligned=s.mode===goal;
  // Fit even a very early second leg inside the glasses.
  const span=s.gates[1]-s.gates[0];
  const distance=s.missed?0:i===0?firstDistance(p,s):
    Math.max(0,s.gates[1]-flightPosition(p,s))*Math.min(1,.52/span);

  const wink=aligned && s.repeatRoute && i===1 && (p-s.gates[0])*s.duration<300;
  // Watch the right lens just before it updates. Both possible routes
  // must have the same anticipation, even when a late switch moves the gate.
  const left=(s.gates[0]-p)*s.duration;
  const look=!still && !i && aligned && left>0 && left<=460
    ? Math.round(3*clamp((460-left)/120)) : null;
  cockpit(c,s.mode,goal,wink,look);
  if(s.missed)return;
  if(!aligned && s.extraSwitch===i) lensPress(c);
  exhaust(c,aligned && (i===1 || !!s.entry)?24:14);
  // The gate closes around the changing lens. The same distance survives
  // a cancelled boost, so even a late correction cannot rewind the cue.
  const width=4+56*distance;
  // Let the two halves of the first gate spring apart on crossing.
  // Only the rim moves. The new lens is readable on the very first frame.
  const opening=i && !still ? clamp(1-(p-s.gates[0])*s.duration/340) : 0;
  const lift=Math.round(6*hop(opening));
  for(const y of [17-lift,55+lift])rect(c,192-width/2,y,width,3,gray);
}

// The timed sprint keeps the original moving ship and both visible gates.
function rankedGates(c,p,s) {
  for(let x=48;x<321;x+=14)rect(c,x,54,6,2,dim);
  s.gates.forEach((gate,i)=>{
    const x=shipX(gate),passed=i<s.completed;
    if(passed)tick(c,x,18);
    emblem(c,x,17,s.requests[i],i===s.completed?white:gray);
    for(const y of [34,75]) {
      rect(c,x-10,y-3,20,6,passed?dim:gray);
      rect(c,x-4,y-2,8,4,white);
    }
    if(s.missed&&i===s.completed)cross(c,x,53);
    else if(!passed) {
      if(i===s.completed && s.mode===s.requests[i]) {
        line(c,white,2,x-6,42,x,37,x+6,42);
        line(c,white,2,x-6,66,x,71,x+6,66);
      } else for(let y=41;y<72;y+=7)rect(c,x-1,y,2,3,gray);
    }
  });
  const nose=shipX(s.missed?s.gates[s.completed]:p),x=nose-26;
  line(c,white,3,x-20,37,x+8,37,nose,54,x+8,71,x-20,71,x-20,37);
  rect(c,x-18,39,26,30,black);
  emblem(c,x-2,54,s.mode);
  line(c,gray,3,x-22,44,x-31,54,x-22,64);
  line(c,white,2,x-32,48,x-40-3*Math.sin(p*67),54,x-32,60);
}

const rankedGatePrompt='看船和下一道门。相同就等，不同点一下换图案';
const customs = {
  sprintPrompt:rankedGatePrompt,
  instruction:s=>s.campaignPrecision?'两片不同就点，一样就等':rankedGatePrompt,
  sprintTip:'船头过门后再看下一道。图案相同就保持，不同才换。',
  prepare(c,t) {
    cockpit(c,null,null);
    exhaust(c,14+3*Math.sin(t*10.72));
  },
  precisionTip:'每道门只在图案不同时换一次',
  observeTap(p,s) {
    // A tap exactly at gate one belongs to the next leg. The original
    // crossing check will still reject a mismatch at the first gate.
    const leg=p<s.gates[0]?0:1;
    if (leg) s.approach={at:p,from:flightPosition(p,s)};
    else switchApproach(p,s);
    // Remember the latest broken match, unless the first crossing
    // already failed on this frame before the switch could take effect.
    if(s.mode===s.requests[leg] && (!leg || s.completed || s.mode===s.requests[0])) s.extraSwitch=leg;
    s.switches=(s.switches||0)+1;
  },
  perfect: (_p,s) => !s.missed && s.completed===2 && s.extraSwitch==null &&
    (s.switches||0)===Number(!s.startsAligned)+Number(!s.repeatRoute),
  review: (_p,s) => s.extraSwitch===0?'第一道对上就停，等船过门':
    s.requests[0]===s.requests[1]?'两道相同，过第一道后别换':'第二道对上就停，别再换',
  create(s,random,profile) {
    s.duration=profile.duration;
    if (random()<0.4) s.requests[1]=s.requests[0];
    s.repeatRoute=s.requests[1]===s.requests[0];
    // Either opening can lead to a match or a switch at the second gate.
    // Bring that gate closer so the first decision has a short payoff.
    // The unseeded generator can share its gate array with other rounds.
    s.startsAligned=random()<(s.repeatRoute ? .32 : .4);
    if (s.startsAligned) {
      s.mode=s.requests[0];
      const limit=s.gates[0]-.12;
      s.entry={at:0,left:limit,limit};
      // Keep a listening beat on an already matched start. Crossing at
      // 1.5 s lets the usual first switch solve either opening blindly.
      s.gates=[limit-400/s.duration,s.gates[1]];
    }
    return s;
  },
  // Crossing the last gate fixes the outcome even if a tap lands on that frame.
  finishAt: gateArrival,
  // The first match must look identical whether the next gate repeats or changes.
  handsOff: (_p,s) => s.completed===1 && !s.missed && s.mode===s.requests[1],
  replanOnTap:true,
  retryPlan(p,s) {
    const [first,last]=s.gates;
    const before=p<first;
    const changeFirst=before && s.mode!==s.requests[0];
    const changeLast=(before?s.requests[0]:s.mode)!==s.requests[1];
    const taps=[];
    if (changeFirst) taps.push(p+Math.min(650/s.duration,(first-p)*.65));
    if (changeLast) {
      const start=changeFirst?firstArrival(taps[0],first,s):Math.max(first,p);
      taps.push(start+Math.min(850/s.duration,(last-start)*.65));
    }
    const [at,...remaining]=taps;
    return at==null ? null : {at,remaining,step:1,text:changeFirst?'跟菱形对准第一道':'过第一道后跟菱形换'};
  },
  replayVariant:s=>2*Number(s.startsAligned)+Number(s.repeatRoute),
  lessonSteps:s=>s.startsAligned && s.repeatRoute ? [] : s.startsAligned ? ['第一道过了。两片不同，点一下。'] : s.repeatRoute
    ? ['两道门一样。点一下配成眼镜，保持到终点。']
    : ['两片不同，点一下。笑了就等。','第一道过了。两片又不同，再点一下。'],
  demo(s) {
    if (s.startsAligned) return s.repeatRoute?[]:[s.gates[0]+.14];
    const taps=[s.gates[0]*0.5];
    if (s.requests[1]!==s.requests[0]) taps.push(firstArrival(taps[0],s.gates[0],s)+.14);
    return taps;
  },
  retryHint: s => !s.completed && s.startsAligned ? '刚才出发就对上了，笑了别点' :
    !s.completed && s.extraSwitch===0 ? '第一道又换走了，笑了别点。' :
    !s.completed ? '刚才第一道要'+(s.requests[0]?'方形':'圆形')+'，不同才点' :
    s.requests[0]===s.requests[1] ? '刚才两道门一样，笑了别点' :
    s.extraSwitch===1 ? '第二道又换走了，笑了别点。' :
    '刚才第二道要'+(s.requests[1]?'方形':'圆形')+'，不同才点',
  hint(_p,s) {
    if(s.missed)return '船上的图案和门不同';
    if(s.completed===s.requests.length)return '两道门都过了！';
    const aligned=s.mode===s.requests[s.completed];
    if(!s.campaignPrecision)return aligned?'图案相同，等船过门':'点一下，换成下一道门的图案';
    return aligned?'一样了，别点':(s.completed?'第二道':'第一道')+'，不同才换';
  },
  draw(c,p,s,view) {
    if(s.campaignPrecision)flyGate(c,p,s,view?.reducedMotion);
    else rankedGates(c,p,s);
  },
};

const inside = (p,s) => Math.abs(charge(p,s)-s.target)<=span(s);
// Even uninterrupted power must reach the near edge before the deadline.
// Leave the exact boundary playable, including a stop on the last frame.
const chargeSlack = (p,s) => 1-p-Math.max(0,s.target-span(s)-charge(p,s))/s.rate;
// The illuminated edge curves around the moon. Draw the expression with
// contrasting ink on each side so it remains readable at half charge.
// Even a stop on the first legal frame must look like the requested
// phase. Keep the lit fraction continuous across both scoring edges.
function lunarFace(c,s,level,awake,done,breath=0,late=false) {
  const low=s.target-span(s), fraction=clamp((level-low)/(2*span(s)));
  const first=[.15,.41,.89][s.phase], last=[.29,.59,1][s.phase];
  const lit=level<low ? first*clamp(level/low) : first+(last-first)*fraction;
  const edge=y=>(2*lit-1)*Math.sqrt(Math.max(0,484-y*y));
  for(let y=-21;y<=21;y++) {
    const r=Math.sqrt(484-y*y);
    if(lit>0)rect(c,172-r,42+y,r+edge(y),1.2,white);
  }
  const ink=(x,y)=>x<edge(y)?black:white;
  // The moon draws breath before the star and squints afterwards.
  // Split the eyes and mouth at the moving light edge, even on a half moon.
  for(const x of [-8,8]) {
    if(!awake || late) {
      for(let dx=x-4;dx<=x+4;dx++) {
        const y=late ? 38+Math.round((dx-x)*Math.sign(x)*.55) : 39;
        rect(c,172+dx,y,1,3,ink(dx,y-41));
      }
    } else {
      const h=6+Math.round(4*breath);
      for(let dx=x-2;dx<x+2;dx++) rect(c,172+dx,41-h,1,h,ink(dx,-4));
    }
  }
  if(breath || late) {
    const r=late?3:2+Math.round(4*breath);
    for(let x=-r;x<=r;x++) {
      const y=Math.round(Math.sqrt(r*r-x*x));
      const h=Math.abs(x)>=r-1?y+1:2;
      for(const d of [-1,1]) {
        const top=d<0 ? 49-y : 50+y-h;
        rect(c,172+x,top,1,h,ink(x,top-41));
      }
    }
    return;
  }
  for(let x=-6;x<=6;x++) {
    const y=done?8-Math.round(x*x/9):6;
    rect(c,172+x,42+y,1.2,3,ink(x,y));
  }
}

// The rim fills towards twelve o'clock. Only a thick, complete white
// rim accepts a stop. Its centre uses the very same bounds as the chime.
function chargingMoon(c,p,s) {
  const level=charge(p,s), ready=inside(p,s), done=ready&&!s.charging;
  // The smile owns confirmation. Restore the stop cue only if the
  // player reconnects while the moon is still in range.
  const stop=ready && s.charging;
  const exact=stop && centered(p,s);
  circle(c,172,42,29,stop?white:dim,stop?6:2);
  if(exact) {
    c.fillStyle=white;
    c.fill();
    c.beginPath();
    c.moveTo(172,21);
    for(const [x,y] of [[178,36],[193,42],[178,48],[172,63],[166,48],[151,42],[166,36]]) c.lineTo(x,y);
    c.closePath();
    c.fillStyle=black;
    c.fill();
    return;
  }
  const breath=stop && level<s.target
    ? .25+.75*clamp((1-(s.target-level)/span(s))/.7) : 0;
  lunarFace(c,s,level,s.charging||done,done,breath,s.charging && level>s.target);
  if(ready) return;
  if(level>0 && level<s.target) {
    const a=Math.PI*clamp(level/(s.target-span(s)));
    c.strokeStyle=gray;
    c.lineWidth=3;
    c.beginPath();
    c.arc(172,42,29,Math.PI/2-a,Math.PI/2+a);
    c.stroke();
  }
  if(!s.charging) {
    // A small lightning bolt touches the sleeping moon until connected.
    drawProp(c,'bolt',172,62,19,chargeSlack(p,s)*s.duration<1100);
  }
}

const rankedMoonPrompt='点一下充电，电量进入白框再点停';
const moon = {
  objectLed:(_p,s)=>s.charging && !s.level,
  sprintPrompt:rankedMoonPrompt,
  create(s,random) {
    // Separate the three target bands while preserving speed and hit width.
    // Keep the small seeded offset inside each band.
    s.phase=Math.floor(random()*3);
    s.target=[0.235,0.53,0.825][s.phase]+(s.target-0.54)*0.45;
    return s;
  },
  instruction:s=>s.phase==null?rankedMoonPrompt:
    ['充出月牙','充出半月','充出满月'][s.phase]+'，白圈点停',
  solved: (p,s) => !s.chargeMissed && !s.charging && inside(p,s),
  sprintTip:'看电池里白条的右端。进入白框就点停，停准后别再点。',
  replayVariant:s=>s.phase,
  missed:(p,s)=>charge(p,s)>s.target+span(s) || chargeSlack(p,s)<-1e-9,
  replanOnTap:true,
  retryPlan(p,s) {
    const margin=55/s.duration, earliest=p+245/s.duration;
    const toCenter=(s.target-charge(p,s))/s.rate;
    const radius=span(s)/s.rate;
    if (s.charging) {
      const latest=Math.min(1,p+toCenter+radius)-margin;
      const at=Math.min(latest,Math.max(earliest,p+toCenter));
      return {at,text:'跟菱形点停，别再接通'};
    }
    // A short stop leaves the stored charge intact. Allow reaction time
    // for both taps and keep the second inside the remaining target band.
    const gap=Math.max(300/s.duration,toCenter-radius+2*margin);
    // Start sooner if waiting the usual beat would sacrifice a reachable
    // centre. If even that is too late, aim for the near edge instead.
    const latestCenter=1-margin-Math.max(gap,toCenter);
    const at=Math.min(1-margin-gap,p+600/s.duration,Math.max(earliest,latestCenter));
    const stop=Math.min(1-margin,at+Math.max(gap,toCenter));
    return {at,remaining:[stop],step:1,text:s.level?'跟菱形续充，再点停':'跟菱形接通，再点停'};
  },
  precisionTip: '月亮出现黑星时点停',
  review: (_p,s) => s.level<s.target ? '再多充一点就居中' : '再早断电就居中',
  perfect: (p,s) => moon.solved(p,s) && centered(p,s),
  retryHint: (s,p) => charge(p,s)>s.target+span(s) ? '充过头了，白圈就点停。' :
    inside(p,s) ? '白圈时再点一下断电。' :
    !s.charging && s.level ? '停早了，续充到白圈再停。' : '早点接通，白圈点停。',
  demo: s => [0.15,0.15+s.target/s.rate],
  hint(p,s) {
    if(s.phase==null) return inside(p,s)?(s.charging?'进框了，点一下停电':'停准了，别再点'):
      s.charging?'看白条右端，进框就点停':s.level>0?'还差一点，点一下续充':'点一下开始充电';
    if(inside(p,s)) return !s.charging?'停好了':centered(p,s)?'黑星，点停！':'亮了，点停！';
    if(s.charging) return '等整圈变白';
    const now=chargeSlack(p,s)*s.duration<1100;
    return s.level?(now?'快点续充！':'点一下续充'):(now?'快点接通！':'点一下充电');
  },
  draw(c,p,s) {
    if(s.phase!=null) return chargingMoon(c,p,s);
    // Ranked rounds still use their original battery and stop band.
    const level=charge(p,s), done=inside(p,s)&&!s.charging;
    const x=76, width=170;
    const low=x+width*(s.target-span(s)), high=x+width*(s.target+span(s));
    drawProp(c,'bolt',40,42,40,s.charging);
    line(c,s.charging?white:dim,3,56,43,70,43);
    box(c,x-5,26,width+10,34,gray,3);
    rect(c,x+width+5,36,7,14,gray);
    rect(c,x,31,Math.max(0,Math.min(width,level*width)),24,white);
    box(c,low,18,high-low,50,white,3);
    const center=x+width*s.target;
    line(c,white,3,center,56,center,72);
    line(c,black,1,center,44,center,55);
    for(const edge of [low,high]) {
      line(c,black,1,edge,31,edge,55);
    }
    const end=x+Math.min(1,level)*width;
    line(c,white,3,end-6,6,end,13,end+6,6);
    circle(c,294,42,26,done?white:gray,3);
    face(c,294,40,s.charging||done,done);
    circle(c,282,24,3,dim); circle(c,306,58,4,dim);
    if(done)tick(c,328,18);
    else if(level>s.target+span(s))cross(c,328,18);
  },
};

const clamp = t => Math.min(1,Math.max(0,t));
const hop = t => 4*clamp(t)*(1-clamp(t));

function pipeResult(c,p,s,hit,at=1,view) {
  if (hit) {
    if(s.pulseCenter!=null && view?.reducedMotion) p=1;
    return sealedCup(c,p,s,at);
  }
  if (s.pulseCenter==null) { elbow.draw(c,at,s); return cross(c,18,18); }
  if(view?.reducedMotion) p=1;
  // Replay each missing quarter turn at the joint. An overshoot goes
  // straight back to the check. Settle before retry appears at 450 ms.
  const total=s.passedCup?1:pipeTurns(s);
  const beat=.16, first=.51-(total-1)*beat;
  const done=Math.min(total,Math.max(0,1+Math.floor((p-first)/beat)));
  if(!done) return drawTwoCups(c,at,s,null);
  const rotation=done===total?s.target:(s.rotation+done)%4;
  const age=(p-first)/beat-done+1;
  drawTwoCups(c,at,{...s,rotation},null,true,age);
}

function sealedCup(c,p,s,at) {
  if (s.pulseCenter!=null) return drawTwoCups(c,at,s,p);
  elbow.draw(c,at+p,s);
  const h=s.target%2?s.target:(s.target+1)%4;
  const x=172-ports[h][0]*110;
  // The cup fills, grows eyes and zips its mouth shut.
  const rise=clamp(p*2.5);
  rect(c,x-15,55-rise*10,30,16+rise*10,white);
  if (rise<1) return;
  rect(c,x-18,27,36,14,black);
  for (const d of [-1,1]) rect(c,x+d*7-2,49,4,5,black);
  const teeth=Math.floor(7*clamp((p-0.4)/0.5));
  line(c,black,2,x-10,62,x+10,62);
  for (let i=0;i<teeth;i++) rect(c,x-10+i*3,59,2,6,black);
  box(c,x-13+teeth*3,60,5,8,black,2);
}

function coffeeResult(c,p,s,hit,at=1,view) {
  if(hit) {
    if(!s.campaignPrecision) return rankedToast(c,p,s);
    return cheers(c,view?.reducedMotion?1:clamp(p),s,at);
  }
  if(!s.campaignPrecision) {
    coffee.draw(c,at,s);
    return cross(c,18,18);
  }
  // Leave the real fill visible. A missed order gets the same repair
  // inside its cup, with no second pointer beside the counter.
  const t=view?.reducedMotion?1:p<.08?null:clamp((p-.08)/.42);
  orderCounter(c,at,s,view,t);
}

// On a clean order the cashier pops up between the cups in a chef's
// toque. Only the sides the player actually poured receive a star.
function coffeeChef(c,p,s) {
  const t=clamp((p-.62)/.27);
  if(!t) return;
  const y=49-8*t-4*hop(t);
  coffeeDuck(c,172,y,0,true);
  rect(c,157,y-20,30,10,white);
  for(const dx of [-11,0,11]) {
    const top=y-23-(dx===0?4:0);
    c.fillStyle=white;
    c.beginPath();
    c.arc(172+dx,top,8.5,0,Math.PI*2);
    c.fill();
  }
  for(const dx of [-5,5]) rect(c,172+dx,y-22,2,8,black);
  rect(c,157,y+12,29,23,black);
  box(c,157,y+12,29,23,white,2);
  if(s.pours) tick(c,172,y+24);
  else glint(c,172,y+24);
  const lift=clamp((p-.69)/.27);
  if(!lift) return;
  for(const d of [-1,1]) {
    const poured=s.pours?.[(d+1)/2]>0, palm=172+d*(29+3*lift);
    const height=y+8-(poured?18:2)*lift-4*hop(lift);
    line(c,white,3,172+d*14,y+7,palm-d*4,height,palm+d*4,height);
    if(poured) glint(c,palm,height-11);
  }
}

function rankedToast(c,p,s) {
  const meet=clamp(p/.48), apart=clamp((p-.48)/.52);
  const distance=80-61*meet+34*apart, y=60-19*meet+14*apart;
  for(let i=0;i<2;i++) {
    const x=172+(2*i-1)*distance;
    mug(c,x,y,s.lamps[i]);
    if(s.lamps[i]) for(const d of [-6,6]) {
      const bend=4*Math.sin(p*10+d);
      line(c,gray,2,x+d,y-14,x+d+bend,y-20,x+d-bend,y-27);
    }
  }
  if(p>=.4 && p<.7) rays(c,172,y-10);
  if(p>=.7) tick(c,172,y);
}

function toastCup(c,x,rim,d,full,rise,curl) {
  if(rise) {
    coffeeDuck(c,x,rim+18-37*rise-8*hop(rise),full?curl:0);
    // Keep the guest behind the rim even on displays without clipping.
    rect(c,x-35,rim,70,Math.min(41,89-rim),black);
  }
  line(c,gray,4,x+21*d,rim+4,x+34*d,rim+4,x+34*d,rim+12,x+28*d,rim+17,x+19*d,rim+17);
  line(c,white,3,x-23,rim,x+23,rim,x+20,rim+18,x+14,rim+24,x-14,rim+24,x-20,rim+18,x-23,rim);
  if(full) line(c,white,15,x-12,rim+13,x+12,rim+13);
  line(c,gray,2,x-27,rim+24,x-21,rim+28,x+21,rim+28,x+27,rim+24);
  if(!rise) {
    const ink=full?black:white;
    for(const dx of [-7,7]) rect(c,x+dx-2,rim+10,4,3,ink);
    line(c,ink,2,x-4,rim+15,x,rim+17,x+4,rim+15);
  }
}

function cheers(c,p,s,at) {
  if(!p) return coffee.draw(c,at,s);
  const chef=coffee.perfect(1,s);
  const split=clamp(p/.24), meet=clamp((p-.24)/.17), recoil=clamp((p-.41)/.24);
  const distance=49*split-26*meet+(chef?53:17)*recoil;
  const rim=47-15*meet+19*recoil-5*hop(recoil);
  for(let i=0;i<2;i++) {
    const d=i*2-1, x=172+d*distance;
    if(i && split<1) rect(c,x-25,rim-3,54,34,black);
    const rise=clamp((p-.53-.04*i)/.23);
    const curl=clamp((p-.72-.04*i)/.13);
    // Keep both handles outside so neither crosses the other cup's face.
    toastCup(c,x,rim,d,s.lamps[i],rise,curl+.36*hop(curl));
  }
  if(p>=.39 && p<.53) rays(c,172,rim);
  if(chef) coffeeChef(c,p,s);
}

function laundryHat(c,x,y,w,ink=white) {
  rect(c,x-w,y-3,2*w,3,ink);
  rect(c,x-w*.62,y-w,1.24*w,w-3,ink);
  rect(c,x-w*.62,y-6,1.24*w,2,black);
}

// A group earns its own hats on the central beat. Catch both on time
// and the basket conducts the four dancers, tapping out the last beat.
function laundryConductor(c,t) {
  laundryHat(c,172,49-8*hop(t),23);
  for(const d of [-1,1]) {
    for(let i=0;i<6;i++) rect(c,172+d*(i+1),72-i*.5,1.25,2+i,white);
  }
  const up=hop(t), hand=55-7*up;
  line(c,white,3,224,68,235,hand,241,hand);
  line(c,white,2,241,hand,232-9*up,hand-23);
  line(c,white,3,121,68,111,hand+3,104,hand+3);
  for(const x of [134,210]) glint(c,x,32);
}

// A woven hamper springs back up once the last group has jumped out.
// The same peg that counted missing socks finally finds a bigger job.
function hamper(c,beat,concert) {
  const rise=clamp((beat-.37)/.26), top=50-(concert?9:16)*rise;
  line(c,gray,3,114,top+4,121,74,126,78,218,78,223,74,230,top+4);
  for(const d of [-1,1]) {
    const x=172+44*d;
    for(let y=top+11;y<74;y+=9) {
      const u=x-(y-top)*.16*d;
      line(c,dim,4,u-7,y,u+7,y);
      const over=(y-top-11)%18===0 ? 3 : -3;
      rect(c,u+over-2,y-4,4,8,gray);
    }
    line(c,gray,4,172+59*d,top+3,172+31*d,top+3);
    line(c,dim,2,172+31*d,top+3,172+12*d,top+3);
  }
  if(beat<.55) return;
  if(concert) {
    face(c,172,57,true,true);
    laundryConductor(c,clamp((beat-.7)/.3));
    return;
  }
  const t=clamp((beat-.55)/.28), pinch=clamp((t-.63)/.25);
  // First a sniff, then squeezed eyes and two jets of tears.
  for(const d of [-1,1]) {
    const x=172+17*d;
    if(pinch>0) {
      line(c,white,3,x+5*d,42,x-5*d,48,x+5*d,50);
      line(c,gray,3,x+5*d,54,x+9*d,57+6*pinch,x+9*d,61+9*pinch);
    } else rect(c,x-2,42,5,8,white);
    rect(c,172+4*d-1,57,3,3,white);
  }
  circle(c,172,54,10,white,3);
  line(c,white,3,161,73,165,69,169,71,173,68,178,71,182,69,184,73);
  const y=18+23*Math.min(1,t/.74)+3*hop(pinch);
  for(const d of [-1,1]) {
    const jaw=12-6*pinch;
    line(c,black,10,172+d*jaw,y+12,172+d*3,y,172+d*(6+4*pinch),y-17);
    line(c,white,6,172+d*jaw,y+12,172+d*3,y,172+d*(6+4*pinch),y-17);
  }
  circle(c,172,y,4,black,4);
  circle(c,172,y,3,gray,2);
  if(pinch>0) for(const d of [-1,1]) {
    line(c,white,3,172+d*19,31,172+d*29,24);
    line(c,gray,2,172+d*18,25,172+d*22,17);
  }
}

function sockParade(c,p,s) {
  // Jump out in the same two groups the player collected.
  const split=s.batches.find((_,i)=>fitsBasket(s,i));
  const rows=s.countSocks ? s.taken.flatMap((v,i)=>v?[i]:[]) : [];
  const beat=rows.length===2 ? clamp((p-.2)/.8) : p;
  const concert=s.campaignPrecision && socks.perfect(1,s);
  if(s.countSocks) hamper(c,beat,concert);
  else line(c,gray,3,112,50,119,78,225,78,232,50);
  // The basket only appears after the final decision. Both rows drop
  // from their actual positions before splitting into dance partners.
  if(rows.length===2 && p<.2) {
    const t=clamp(p/.2);
    for(let i=0;i<4;i++) {
      const row=rows[i<split?0:1], from=sockX(groupX(row,rows[1]),i<split?i:i-split,s.batches[row]);
      const offset=s.pickOffsets?.[row];
      dancingSock(c,from+(slotX(i)-from)*t,34+29*t*t,white,offset!=null && inSockBeat(offset));
    }
    return;
  }
  for (let i=0;i<4;i++) {
    const t=s.countSocks ? clamp((beat-(i>=split ? .13 : 0))/.67) : clamp((p-(i>=split?0.18:0))/0.78);
    const start=134+i*25;
    const end=split===2 ? start+(i<2?-77:77) :
      i<split ? 56+(i-(split-1)/2)*30 : 288+(i-split-(3-split)/2)*30;
    const x=start+(end-start)*t;
    // Leave headroom for the hats throughout the jump.
    const y=63-(s.countSocks?32:42)*hop(t)-9*t;
    if(!s.countSocks) {
      sock(c,x,y,white,true);
      if(t===1) rays(c,x,y-8);
      continue;
    }
    const offset=s.pickOffsets?.[rows[i<split?0:1]], hat=offset!=null && inSockBeat(offset);
    dancingSock(c,x,y,white,hat,6*hop((beat-.8)/.2),8+2*t);
    if(t===1) {
      line(c,white,2,x-6,y,x-11,y-5);
      line(c,white,2,x+5,y,x+11,y-5);
      if(!hat) line(c,gray,2,x,y-17,x+3,y-22,x-2,y-28,x+1,y-34);
    }
  }
  if(!s.countSocks && beat>.7) face(c,172,62,true,true);
}

function sockResult(c,p,s,hit,at=1,view) {
  if(s.countSocks && view?.reducedMotion) p=1;
  if(hit) return sockParade(c,p,s);
  if(!s.countSocks) {
    socks.draw(c,at,s);
    return cross(c,18,18);
  }
  // Rewind only a wrong catch. Already earned hats and the remaining
  // pegs must match what the player would have seen by waiting.
  const wrong=s.taken.findIndex((v,i)=>v && !fitsBasket(s,i));
  const next=s.batches.findIndex((_,i)=>!s.taken[i] && fitsBasket(s,i));
  if(next<0) return laundry(c,at,s,view);
  const beat=sockBeat(s,next);
  if(wrong>=0) {
    s={...s,total:s.total-s.batches[wrong],taken:s.taken.map((v,i)=>i!==wrong && v)};
    // Show the wait bars on the bad group, then put the correct one
    // under the same gaze. No second cross beside the result caption.
    if(p<.32) return laundry(c,sockBeat(s,wrong),s,{focusPlay:true,focusAt:beat});
  }
  // Even the earliest beat leaves a quarter slot for this approach.
  // Settle on the real star before the retry controls appear.
  const lead=wrong>=0 ? .32 : 0;
  laundry(c,beat-.25*sockSlot*(1-clamp((p-lead)/(.62-lead))),s);
}

// A fingertip taps once, then waits beneath the control. Outline it so
// it stays legible across the gamepad shell as well as the black field.
function pointUp(c,x,y,p) {
  const top=y+3*(1-p)-9*hop(p);
  const shape=[x-9,top+12,x-4,top+16,x-4,top+3,x-2,top,x+2,top,x+3,top+9,
    x+10,top+11,x+10,top+21,x-4,top+21,x-9,top+12];
  path(c,black,6,shape);
  path(c,white,2,shape);
}

// Slide in from below without bouncing across the eyes or disc spindle.
// Hold the cue from 416 ms, before retry appears at 450 ms.
function pairPointer(c,t) {
  pointUp(c,172,55+6*(1-clamp((t-.34)/.30)),1);
}

function wakeResult(c,p,s,hit,at=1,view) {
  if(hit) return lowBattery(c,s.naps && view?.reducedMotion?1:p,s,at);
  if(!s.naps) { handheld.draw(c,at,s); return cross(c,18,18); }
  const t=view?.reducedMotion?1:p;
  // Keep the missed expression, then point below the smile.
  const miss=s.sleepTap??at;
  if(t<.34) return handheld.draw(c,miss,s);
  if(s.firstTap===null || !pairReady(1,s)) {
    handheld.draw(c,0,{...s,firstTap:null,sleepTap:null});
  } else {
    // Replay a reachable opening. The real tap count and lap decide
    // whether the eyes can still show stars, even on a clipped wake.
    const period=eyesOpenMs+napMs;
    const lap=Math.max(0,Math.floor((age(miss,s)-s.confirmDelay)/period));
    const open=s.firstTap+(s.confirmDelay+lap*period)/s.duration;
    handheld.draw(c,Math.min(1,open+180/s.duration),s);
  }
  pairPointer(c,t);
}

function trayResult(c,p,s,hit,at=1,view={}) {
  if(hit) {
    if(s.fromRight!=null && view.reducedMotion) p=1;
    if(s.pairTiming && p<.1) {
      // Keep the actual white contact, including a clipped or late lap.
      const pairTiming={...s.pairTiming,taps:s.pairTiming.taps-1};
      return trays.draw(c,at,{...s,confirmed:false,pairTiming},view);
    }
    return fingerprint(c,p,s,at);
  }
  if(!s.pairTiming) {
    trays.draw(c,at,s);
    return cross(c,18,18);
  }
  // Keep the real miss for one beat. Only point once the same tray
  // shows the action we want: start the drive, or tap a playable disc.
  const t=view.reducedMotion?1:clamp(p);
  if(t<.34) return trays.draw(c,at,s,view);
  const miss=discMiss(s), boot=miss==='idle' || miss==='lateBoot';
  if(boot) trays.draw(c,0,{...s,firstTap:null,pairTiming:{taps:0}},view);
  else {
    const first=confirmDelay+s.target*s.dwell, lap=s.slots*s.dwell;
    const elapsed=s.pairTiming.elapsed??age(at,s);
    const visit=Math.max(0,Math.floor((elapsed-first)/lap));
    const start=s.pairTiming.start??s.firstTap;
    const open=first+visit*lap;
    // Sample a real white frame even if timeout clipped the last visit.
    // A previously ignored press still costs the star in this example.
    const sample=open+Math.min(s.dwell,(1-start)*s.duration-open)/2;
    const taps=s.pairTiming.taps-Number(s.pairTiming.elapsed!=null);
    trays.draw(c,start+sample/s.duration,{...s,firstTap:start,pairTiming:{taps}},view);
  }
  pairPointer(c,t);
}

function matchResult(c,p,s,hit,at=1,view) {
  if(hit) {
    if(s.springLatch && !view?.reducedMotion && p<.07) return deck(c,at,s,true);
    return paired(c,view?.reducedMotion && s.springLatch ? 1 : clamp(p),s);
  }
  if(!s.springLatch) {
    match.draw(c,at,s);
    return cross(c,18,18);
  }
  // Hold the actual mismatch, clock or missed check. Rehearse just the
  // missing press in that same window and settle by 390 ms, before retry.
  const t=view?.reducedMotion?1:p;
  if(t<.25) return deck(c,at,s,true);
  if(s.locked===s.target && !tooLateToConfirm(s.firstTap,s)) deck(c,at,s,true);
  else deck(c,lockTime(s,s.order.length-1),{...s,locked:null},true);
  pointUp(c,172,59,clamp((t-.25)/.35));
}

const cellDrops=[.31,.47,.63];
function runawayCells(c,p,hatch,escaped) {
  // Each missing bar leaves its own socket and lands below the display.
  // One of the opening Zs hatches on each eligible landing.
  for(let i=0;i<escaped;i++) {
    const t=clamp((p-cellDrops[i])/.29);
    const fall=clamp(t/.62), bounce=hop((t-.62)/.38);
    const start=189.5-13*i;
    const x=start+(203-31*i-start)*fall;
    const y=33+37*fall*fall-5*bounce;
    const duck=i<hatch && fall===1;
    // Cut through the case outline as the bar pops free.
    rect(c,x-9,y-13,18,28,black);
    rect(c,x-7,y-9,14,18,white);
    rect(c,x-3,y-12,6,3,white);
    if(!hatch && fall===1) {
      // The missing charge makes a getaway. Each landing pulls a
      // knotted mask into place and kicks the heels in opposite phases.
      const stride=Math.cos((p-cellDrops[i])*19);
      rect(c,x-7,y-6,14,7,black);
      for(const d of [-1,1]) {
        rect(c,x-2+d*3,y-4,3,3,white);
        line(c,gray,3,x+7,y-3,x+13,y-3+d*(3+stride));
        const heel=x+d*(7+2*stride), foot=y+12+d*2*stride;
        line(c,white,2,x+d*3,y+8,heel,foot,heel-4,foot);
        line(c,white,2,x+d*6,y+3,x+d*10,y+5*d*stride,x+d*12,y+3*d);
      }
      line(c,black,2,x-4,y+3,x-1,y+5,x+3,y+2);
      continue;
    }
    for(const d of [-1,1]) {
      const foot=x+d*(4+3*bounce);
      line(c,white,2,x+d*3,y+9,foot,y+14,foot-3,y+14);
    }
    if(duck) {
      rect(c,x-14,y-3,8,5,white);
      rect(c,x-5,y-6,3,3,black);
      rect(c,x+6,y-5*bounce,5,6,white);
      line(c,black,2,x-1,y+1,x+3,y+4,x+8,y+1-5*bounce);
    } else {
      for(const d of [-1,1]) rect(c,x-3+d*3,y-4,2,4,black);
      line(c,black,2,x-4,y+5,x-1,y+2,x+2,y+5);
    }
  }
}
function lowBattery(c,p,s,at) {
  // Keep the eyes the player actually caught. The bright screen
  // contracts around them to become the battery that sheds its cells.
  if(s.naps && p<.2 && s.pairTiming?.start!=null) {
    const pair=s.pairTiming;
    handheld.draw(c,at,{...s,completed:0,firstTap:pair.start,pairTiming:{taps:pair.taps-1}});
    const t=clamp((p-.06)/.14);
    if(t) {
      for(const x of [127,217-17*t]) rect(c,x,17,17*t,33,black);
      rect(c,127,17,90,5*t,black);
      rect(c,127,50-6*t,90,6*t,black);
    }
    return;
  }
  handheld.draw(c,at,s);
  if (p<0.2) return;
  let cells=4;
  if(s.naps) {
    for(const at of cellDrops) if(p>=at) cells--;
  } else cells-=Math.floor(3*clamp((p-0.2)/0.55));
  // The triumphant boot screen immediately consumes almost all the charge.
  rect(c,127,17,90,33,black);
  box(c,142,22,56,22,white,2);
  rect(c,199,28,5,10,white);
  for(let i=0;i<cells;i++) rect(c,146+i*13,26,9,14,white);
  if(cells===1) {
    line(c,white,2,164,29,168,31,164,33);
    line(c,white,2,184,29,180,31,184,33);
    line(c,white,2,170,38,174,35,178,38);
  }
  if(s.naps) runawayCells(c,p,handheld.perfect(at,s)?sleepDelays.indexOf(s.confirmDelay)+1:0,4-cells);
}

// Zoom out from the print to reveal its owner giving a thumbs-up.
// The cuff faces away from the disc on either side of the tray.
function thumbPrint(c,x,y,d,t) {
  const u=clamp((t-.48)/.42);
  if(!u) return;
  const X=n=>x+d*n, pad=13+9*(1-t), base=y+pad, bottom=base+34*u;
  const tip=-29*u-pad, wrist=pad+8*u;
  line(c,white,3,X(pad),base,X(pad),y-6,X(pad-5),y-pad,X(6-pad),y-pad,
    X(-pad),y-6,X(-pad),base,X(tip),base,X(tip-4*u),base+5*u,
    X(tip),bottom-4*u,X(tip+5*u),bottom,X(wrist),bottom,X(wrist),base+7*u,X(pad),base);
  if(u<.55) return;
  for(let i=1;i<=3;i++) {
    const h=base+i*8*u;
    line(c,white,2,X(-29*u-15),h,X(-29*u+4),h);
  }
  const left=Math.min(X(23),X(35));
  rect(c,left,base+5,12,29*u,white);
  filledDisc(c,left+6,base+10,2,black);
  if(u>.9) for(const side of [-1,1])
    line(c,white,2,X(side*18),y-9,X(side*23),y-14);
}

function fingerprint(c,p,s,at) {
  trays.draw(c,at,s);
  // Spin the saved disc, revealing the owner's very literal signature.
  const campaign=s.fromRight!=null;
  const x=campaign?172:trayX(s,s.target);
  const other=campaign?x+(s.fromRight?-68:68):trayX(s,(s.target+1)%s.slots);
  const angle=Math.PI*2*clamp(p/0.68);
  circle(c,x+14*Math.cos(angle),40+14*Math.sin(angle),2,white,3);
  rect(c,other-25,15,50,50,black);
  const ordinary=campaign && !trays.perfect(at,s), d=other>x?1:-1;
  const pull=ordinary?clamp((p-.53)/.38):0;
  const scale=1-.58*pull, px=other+d*12*pull, py=40-19*pull;
  if(pull) thumbPrint(c,px,py,d,pull);
  for(let i=0;i<5;i+=pull>.65?2:1) {
    const r=(4+4*i)*scale;
    const points=[];
    for(let j=0;j<=16;j++) {
      const a=-Math.PI*0.55+i*0.15+j*0.31*clamp((p-i*0.07)/0.6);
      points.push(px+r*Math.cos(a),py+r*1.12*Math.sin(a));
    }
    path(c,white,pull>.65?1.6:2,points);
  }
  if(s.fromRight!=null && p>.36) {
    // The disc spots the giant fingerprint. Its spindle becomes a mouth
    // and a bead of sweat runs down the side away from the print.
    const t=clamp((p-.36)/.5);
    rect(c,x-19,21,38,38,black);
    circle(c,x,40,20,white,4);
    circle(c,x,43,4,white,3);
    for(const side of [-1,1]) rect(c,x+side*7+d*3-2,31,4,6,white);
    if(trays.perfect(at,s)) {
      // The disc puts on a detective hat and brings the print under its lens.
      const brim=26-8*clamp(t*2);
      rect(c,x-23,3,46,brim-3,black);
      rect(c,x-22,brim,44,4,white);
      rect(c,x-13,brim-11,26,11,white);
      rect(c,x-13,brim-5,26,3,black);
      for(const side of [-1,1]) line(c,white,4,x,49,x+side*7,52,x+side*11,49);
      const lens=other-d*19*(1-t);
      circle(c,lens,40,25,white,3);
      line(c,white,6,lens+d*18,58,lens+d*31,71);
      if(s.slots===3 && t>.4) {
        // In the last free tray a duck peeks out, facing the detective.
        const u=2*x-other, side=u>x?-1:1;
        const top=57-24*clamp((t-.4)/.6);
        rect(c,u-24,15,48,50,black);
        rect(c,u-14,top,28,66-top,white);
        rect(c,u-7,top-4,5,4,white);
        rect(c,u+side*8-2,top+4,4,4,black);
        if(top<50) rect(c,u+side*19-6,top+12,12,6,white);
        if(top<43) line(c,black,3,u-side*11,top+20,u-side*4,top+24,u+side*2,top+21);
      }
      return;
    }
    const drop=x-d*30, y=24+t*19;
    line(c,white,2,drop,y-6,drop-3,y,drop-2,y+3,drop+2,y+3,drop+3,y,drop,y-6);
    if(pull) {
      for(const side of [-1,1]) {
        const heel=x+d*(side*13+5*hop(pull)), foot=74-side*5*hop(pull);
        line(c,white,3,x+d*side*8,59,heel,foot,heel+d*7,foot);
      }
      line(c,white,3,x+d*17,51,x+d*26,55,x+d*26,44);
      filledDisc(c,x+d*26,44,3);
      for(let i=-1;i<=1;i++) line(c,white,1.5,x+d*26+i*2,44,x+d*26+i*3,39+Math.abs(i));
    }
  }
}

// The matched label pops out a third time, on a little cartridge with a pacifier.
function littleCassette(c,t,mark) {
  const y=37-13*hop(t), k=.62*clamp(t*4);
  if(!k) return;
  c.save();
  c.translate(172,y);
  c.scale(k,k);
  c.translate(0,-40);
  cassette(c,0,mark);
  rect(c,-23,54,46,15,black);
  for(const d of [-1,1]) {
    rect(c,d*12-2,56,4,6);
    line(c,white,4,d*10,71,d*14,81,d*20,81);
  }
  circle(c,0,65,5,white,3);
  rect(c,-8,60,16,3);
  c.restore();
  if(t>.55) for(const d of [-1,1]) glint(c,172+d*30,y-14);
}

// A "matched pair" poses for its wedding photo. The actual emblems
// stay visible on the two labels. The centre check becomes their hands.
function wedding(c,t,gap) {
  const dress=clamp(t/.6), lift=hop(dress);
  const left=172-gap, right=172+gap;
  if(!dress) return;
  const y=9+17*dress;
  // A silk top hat on one card and a long scalloped veil on the other.
  rect(c,left-22,y-4,44,4,white);
  rect(c,left-13,y-4-17*dress,26,17*dress,white);
  if(dress>.4) rect(c,left-13,y-9,26,3,black);
  const tail=right+26+26*dress;
  line(c,gray,2,right+2,y-4,right+22,y-6,right+33,y+7,tail,64-9*lift);
  line(c,gray,2,right+20,y-4,right+28,y+14,tail-12,60-9*lift);
  line(c,white,2,right+26,57,tail-14,63-9*lift,tail-8,59-9*lift,tail,64-9*lift);
  for(const dx of [-10,0,10]) {
    const cy=y-5-(dx?0:5);
    filledDisc(c,right+dx,cy,6);
    filledDisc(c,right+dx,cy,2,black);
  }
  for(const d of [-1,1]) {
    const x=172+d*gap;
    const hand=172+d*(3+12*(1-dress));
    line(c,white,3,x-d*24,56,x-d*32,60,hand,53-6*lift);
    filledDisc(c,hand,53-6*lift,4);
    // Blush and a bow tie below the smiling face.
    for(const side of [-1,1]) {
      rect(c,x+side*15-2,65,4,2,gray);
      if(d<0) line(c,white,4,x,73,x+side*5,70,x+side*5,75,x,73);
    }
  }
}

function paired(c,p,s) {
  const family=s.springLatch && match.perfect(1,s);
  const t=clamp(p*2-1);
  const gap=s.springLatch ? 41-6*clamp((p-.07)/.41)+(family?49*clamp(t*2):24*t)
    : 70-35*clamp(p*2)+10*t;
  const open=s.springLatch?clamp((p-.07)/.29):1;
  const marry=s.springLatch && !family;
  const dress=marry?clamp(t/.6):0;
  if(dress) {
    c.save();
    c.translate(172,70);
    c.scale(1-.20*dress,1-.28*dress);
    c.translate(-172,-70);
  }
  cassette(c,172-gap,s.target,open);
  cassette(c,172+gap,s.target,open);
  if (p>=0.48) {
    const y=family?75:47-23*clamp((p-0.48)/0.38);
    const size=family ? 1 : clamp((gap-33)/10);
    const heart=[0,9,-10,0,-10,-5,-5,-8,0,-4,5,-8,10,-5,10,0,0,9];
    if(family) littleCassette(c,t,s.target);
    // The heart lands underneath the little one once the pair opens.
    if(!family || t>.64) path(c,white,3,heart.map((v,i)=>(i%2?y:172)+v*size));
    if (!family && !marry && size===1) tick(c,172,59);
    if (s.springLatch) {
      // The contacts turn into two dancers' legs. They bow to one another
      // under their matching labels, then plant their feet together.
      const step=Math.sin(2*Math.PI*clamp((p-.48)/.52));
      for(const d of [-1,1]) {
        const x=172+d*gap;
        if(family && t>.17) {
          const lift=clamp(t*2);
          const hand=172+d*20*clamp(t*4), y=42-13*hop(t);
          line(c,white,3,x-31*d,48,x-40*d,51,hand,y);
          line(c,white,3,x+31*d,48,x+42*d,48,x+50*d,48-19*lift);
          rect(c,hand-3,y-3,6,6);
        }
        rect(c,x-22,54,44,15,black);
        for(const side of [-1,1]) {
          const eye=x+side*9-d*2;
          line(c,white,2,eye-3,62,eye,58,eye+3,62);
          const foot=x+side*12+d*side*step*5, y=80-5*Math.max(0,step*side);
          line(c,white,3,x+side*12,71,foot,y,foot+side*6,y);
        }
        line(c,white,2,x-4,64,x,67,x+4,64);
      }
    }
  }
  if(dress) {
    c.restore();
    wedding(c,t,gap*(1-.20*dress));
  }
}

function gateResult(c,p,s,hit,at=1,view={}) {
  if (hit) return mars(c,s.campaignPrecision && view.reducedMotion?1:p,s);
  if (!s.campaignPrecision || !s.missed) {
    customs.draw(c,at,s);
    return cross(c,18,18);
  }
  // Keep the missed lens visible before showing the repair on the
  // ship itself. If a needless switch broke the match, replay the
  // smile and hold it without suggesting another press.
  const goal=s.requests[s.completed], undo=s.extraSwitch===s.completed;
  const t=view.reducedMotion?1:p;
  if(t<.32) {
    cockpit(c,s.mode,goal);
    if(!view.resultMarked) {
      cross(c,152,58);
      tick(c,192,58);
    }
    return;
  }
  const fixed=t>=.59 || undo;
  cockpit(c,fixed?goal:s.mode,goal);
  if(!fixed) lensPress(c);
}

// A repaired route buys novelty glasses. The nose drops off the bridge
// and the two halves of the moustache unroll past the inspector's ears.
function disguise(c,p) {
  const drop=clamp((p-.21)/.31), curl=clamp((p-.4)/.39);
  if(!drop) return;
  const y=38+14*drop+3*hop(drop);
  if(curl) for(const d of [-1,1]) {
    const reach=43*curl, tip=62-10*curl+6*hop(curl);
    const curlPath=[172,61,172+11*d*curl,58,172+reach*.57*d,65,
      172+reach*.88*d,63,172+reach*d,tip,172+reach*.83*d,tip-1];
    path(c,black,11,curlPath);
    path(c,white,6,curlPath);
    if(curl>.65) line(c,gray,2,172+d*50,57,172+d*57,53);
  }
  const nose=[169,37,175,37,181,y,179,y+5,172,y+7,165,y+5,163,y,169,37];
  path(c,black,4,nose);
  c.fillStyle=white;
  c.fill();
  if(drop>.6) for(const d of [-1,1]) rect(c,171+d*4,y+2,2,2,black);
}

// The cockpit becomes the traveller's souvenir glasses. Hold both eyes
// in place while the hull folds away. The left lens recalls gate one.
function passport(c,p,s,duck) {
  const t=clamp(p/.55), lift=6*hop(t);
  const x=172, y=37;
  if(t<1) {
    const side=48+8*(1-t);
    for(const d of [-1,1])line(c,gray,2,x+d*side,15+20*t,x+d*(side+12*(1-t)),42,x+d*side,67-20*t);
  }
  if(duck) {
    // A crest springs up and the smile unfolds into a bill.
    line(c,white,3,131,75,131,31,143,17,160,14,154,14-9*t,166,14,
      173,14-10*t,176,14,199,17,213,31,213,75);
    const tip=181+33*t;
    line(c,white,3,163,56,172,61-6*t,tip,56+6*t,172,61+9*t,163,56);
    if(t>.45)line(c,white,2,170,62,tip-5,62);
  } else {
    box(c,130,14,84,59,white,2);
    for(const d of [-1,1]) {
      const a=x+d*22;
      line(c,white,2,a,14,a+d*6,6-lift/2);
      rect(c,a+d*6-2,4-lift/2,4,4);
      rect(c,x+d*46-3,31,6,16,gray);
      rect(c,x+d*46-2,35,4,2,black);
      rect(c,x+d*46-2,40,4,2,black);
    }
    if(p<.4) line(c,white,3,163,56,172,61,181,56);
  }
  for(const [i,u] of [152,192].entries()) {
    const shape=p<.2?s.mode:s.requests[i];
    if(shape)box(c,u-13,24,26,26,white,4);
    else circle(c,u,y,14,white,4);
    rect(c,u-2,33-lift/2,5,8);
  }
  rect(c,166,35,12,4);
  if(!duck) disguise(c,p);
}

// The little passenger beside the battery.
function spaceDuck(c,x,y) {
  rect(c,x-17,y-8,34,23);
  rect(c,x-13,y-12,26,4);
  rect(c,x-6,y-16,4,5);
  rect(c,x-2,y-14,6,3);
  rect(c,x-8,y+4,30,9,black);
  rect(c,x-6,y+6,26,5);
  rect(c,x+9,y+8,11,2,black);
}

// The glasses stay in the cockpit while the shutters turn into a sleeping
// duck's face. A snore inflates at the beak and settles into a tiny moon.
function sleepingPilot(c,p,s) {
  const t=clamp(p/.42), puff=clamp((p-.28)/.52);
  if(!t) return cockpit(c,s.mode,s.mode,true);
  const y=38+2*hop(puff);
  // Keep both lenses centred. The last of the ship's fins fold away.
  if(t<1) {
    const wing=28*(1-t);
    for(const h of [18,65]) line(c,gray,2,134,h,134-wing,h,134,h+(h<40?10:-10));
  }
  line(c,white,3,134,74,134,y-12,144,y-25,159,y-28,155,y-35,168,y-29,
    174,y-35,175,y-28,194,y-25,210,y-10,210,74);
  for(const x of [152,192]) {
    if(s.mode) box(c,x-13,y-12,26,25,white,4);
    else circle(c,x,y,14,white,4);
    line(c,white,3,x-7,y,x,y+3,x+7,y);
  }
  rect(c,166,y-2,12,4,white);
  const tip=182+42*t;
  line(c,white,3,163,y+21,174,y+16,tip-10,y+18,tip,y+24,tip-10,y+30,174,y+29,163,y+21);
  if(t>.4)line(c,gray,2,180,y+23,tip-8,y+24);
  if(!puff)return;
  const x=224+18*puff, b=y+22-22*puff, r=2+12*puff+3*hop(puff);
  if(puff>.6) circle(c,226,y+17,2,gray,2);
  circle(c,x,b,r,white,2);
  if(puff>.45) {
    const m=(puff-.45)/.55;
    for(const cut of [0,1]) {
      c.beginPath();
      c.arc(x+(4*cut-1)*m,b+(1-4*cut)*m,(8-cut)*m,0,2*Math.PI);
      c.fillStyle=cut?black:white;
      c.fill();
    }
  }
}

function mars(c,p,s) {
  if(s.campaignPrecision) {
    const precise=customs.perfect(1,s);
    return precise && !s.switches?sleepingPilot(c,p,s):passport(c,p,s,precise);
  }
  for (let i=0;i<2;i++) {
    emblem(c,42+i*46,26,s.requests[i],gray);
    tick(c,42+i*46,58);
  }
  const x=154+62*(1-(1-p)**2), y=42;
  for (const dy of [-7,0,7]) line(c,gray,2,x-51,y+dy,x-28,y+dy);
  line(c,white,3,x-19,y-20,x+9,y-20,x+30,y,x+9,y+20,x-19,y+20,x-19,y-20);
  emblem(c,x,y,s.mode);
  const gap=15*clamp(p*1.6);
  box(c,273,22,32,41,white,2);
  face(c,289,40,true,true);
  for(const d of [-1,1]) {
    const edge=289+d*gap;
    rect(c,d<0?274:edge,24,15-gap,38,black);
    line(c,white,2,edge,23,edge,62);
  }
  circle(c,289,42,32,gray,3);
}

function moonResult(c,p,s,hit,at=1,view) {
  if(hit) return moonrise(c,s.phase!=null && view?.reducedMotion?1:p,s,at);
  if(s.phase==null) {
    moon.draw(c,at,s);
    return cross(c,18,18);
  }
  // Hold the miss, then replay the approach in place. Cut back on an
  // overshoot so the rim never teaches that leaving power on drains it.
  // Hold an ordinary legal stop by 390 ms, before retry opens at 450 ms.
  const t=view?.reducedMotion?1:p;
  if(t<.16) return chargingMoon(c,at,s);
  const low=s.target-span(s), actual=charge(at,s);
  const from=actual<low?actual:low*.55;
  const level=from+(low+span(s)*.1-from)*clamp((t-.16)/.44);
  chargingMoon(c,0,{...s,last:0,level,charging:true});
}

function lunarPatch(c,ink,points) {
  c.beginPath();
  c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
  c.closePath();
  c.fillStyle=ink;
  c.fill();
}

// Keep all three costumes in the same coordinates as the playable face.
// Its only horizontal movement is to make room for the second performer.
function lunarEncore(c,t,phase) {
  const land=clamp(t/.57), accent=clamp((t-.4)/.6);
  if(!t) return;
  if(phase===0) {
    // The bobble falls asleep a beat after the moon. A snore inflates.
    const drop=8*(1-land)-2*hop(land), bob=17*accent+6*hop(accent);
    lunarPatch(c,white,[149,25-drop,159,12-drop,173,5,190,5,204,12,211,15+bob,
      197,15+bob*.5,189,16,192,25-drop]);
    line(c,black,3,165,10,172,23-drop);
    line(c,black,3,180,6,184,22-drop);
    line(c,black,9,147,26-drop,194,26-drop);
    line(c,white,5,147,26-drop,194,26-drop);
    filledDisc(c,210,16+bob,6);
    line(c,gray,5,144,64,151,72,194,72,201,64);
    if(accent) {
      const r=2+9*accent+3*hop(accent);
      const x=182+r+4*accent;
      line(c,white,2,178,50,x,52);
      filledDisc(c,x,52,r,black);
      circle(c,x,52,r,white,2);
      if(r>6) rect(c,x-4,46,3,3,white);
    }
  } else if(phase===1) {
    // The ear cups snap shut, then the note climbs out of the open mouth.
    const gap=10*(1-land), y=42-5*hop(accent);
    line(c,white,4,141-gap,y,141-gap,25,150,12,163,7,181,7,194,12,203+gap,25,203+gap,y);
    for(const d of [-1,1]) {
      const x=172+d*(30+gap);
      rect(c,x-6,y-12,12,24,white);
      rect(c,x+d*3-1,y-8,2,16,black);
      rect(c,x+d*7-2,y-7,4,14,gray);
    }
    if(accent) {
      const r=4+4*accent+2*hop(accent);
      filledDisc(c,172,50,r+1.5,white);
      filledDisc(c,172,50,r,black);
      line(c,white,2,169,53,175,53);
      const x=215+4*hop(accent), h=68-43*accent;
      filledDisc(c,x,h,4);
      line(c,white,3,x+3,h,x+3,h-16,x+9,h-12);
    }
  } else {
    // Shades snap down first. Then the day shift starts and a tie
    // unrolls in the gap that would otherwise hold the bottom ray.
    for(let i=0;i<12;i++) {
      if(i===3) continue;
      const a=i*Math.PI/6, x=Math.cos(a), y=Math.sin(a);
      const r=30+9*land+hop(land);
      line(c,white,4,172+30*x,42+30*y,172+r*x,42+r*y);
    }
    const y=32-13*(1-land)+3*hop(land);
    for(const x of [162,182]) {
      lunarPatch(c,black,[x-9,y,x+9,y,x+7,y+11,x+4,y+14,x-5,y+14,x-8,y+10]);
      line(c,white,2,x-5,y+8,x-1,y+3);
    }
    line(c,black,3,151,y+1,193,y+1);
    if(accent) {
      const x=172-7*hop(accent), y=74+13*accent;
      lunarPatch(c,white,[170,71,174,71,x+5,y-4,x,y,x-5,y-4]);
      line(c,black,2,165,73,179,73);
      lunarPatch(c,white,[166,67,178,67,174,72,170,72]);
    }
  }
}

// The duck joins the moon for an accurate stop.
function lunarDuet(c,t,phase) {
  const y=46-(phase===2?2:7)*hop(t);
  filledDisc(c,36,y,17);
  rect(c,22,y,28,16,white);
  if(phase!==2) line(c,white,3,30,y-20,34,y-15,40,y-21);
  line(c,black,10,33,y+8,56,y+8);
  line(c,white,5,34,y+8,56,y+8);
  line(c,black,2,47,y+8,56,y+8);
  for (const x of [29,43]) {
    if (phase===0) rect(c,x-4,y,8,3,black);
    else rect(c,x-2,y-4,4,6,black);
  }
  if (phase===0) {
    // Pillow and a second snore.
    box(c,13,62,46,10,white,3);
    for(const x of [14,58]) filledDisc(c,x,67,6,gray);
    line(c,white,3,46,y-26,55,y-26,46,y-17,55,y-17);
  } else if (phase===1) {
    // A microphone swings up to the beak.
    const h=y+22-14*t;
    filledDisc(c,63,h,4,gray);
    circle(c,63,h,4,white,3);
    line(c,white,4,64,h+5,67,h+18);
    line(c,white,3,16,y-16,16,y-29,25,y-26);
    rect(c,10,y-18,7,5);
  } else {
    // Daylight already? Open a parasol.
    line(c,white,3,60,24,60,67,53,67);
    line(c,white,3,10,24,22,13,38,9,54,13,66,24,10,24);
    lunarPatch(c,white,[30,24,38,9,46,24]);
    for(const x of [18,38,58]) line(c,gray,2,x-5,27,x+5,27);
  }
}

function moonrise(c,p,s,at) {
  if(s.phase!=null) {
    if(p<=0) return chargingMoon(c,at,s);
    const t=clamp((p-.32)/.5), duet=moon.perfect(at,s);
    const costume=clamp((p-.12)/.75);
    const shift=duet?Math.round(39*t):0;
    c.save();
    c.translate(shift,0);
    circle(c,172,42,26,white,3);
    lunarFace(c,s,s.level,s.phase!==0||costume<.36,true);
    lunarEncore(c,costume,s.phase);
    c.restore();
    // Let the moon clear the microphone before its partner slides in.
    const join=clamp((p-.51)/.37);
    if(duet && join>0) {
      c.save();
      c.translate(76+20*join,0);
      lunarDuet(c,join,s.phase);
      c.restore();
    }
    return;
  }
  moon.draw(c,at,s);
  const t=clamp(p/0.66);
  for(let dx=-Math.floor(22*t);dx<0;dx++) {
    const half=Math.sqrt(22*22-dx*dx);
    rect(c,294+dx,42-half,1.5,2*half,white);
  }
  if (t>0.55) {
    rect(c,284,35,5,8,black);
    line(c,black,2,288,48,293,51);
  }
  if (p>0.45) for (const y of [11,73]) {
    const d=4+5*hop((p-0.45)/0.55);
    line(c,white,2,267-d,y,267+d,y);
    line(c,white,2,267,y-d,267,y+d);
  }
}

export const artB = {
  'reality-01':{...elbow,winAnimationMs:500,outcome:pipeResult}, 'reality-03':{...coffee,winAnimationMs:500,outcome:coffeeResult},
  'reality-02':{...socks,winAnimationMs:500,outcome:sockResult}, 'retro-02':{...handheld,winAnimationMs:520,outcome:wakeResult},
  'retro-03':{...trays,winAnimationMs:520,outcome:trayResult}, 'retro-04':{...match,winAnimationMs:520,outcome:matchResult},
  'scifi-01':{...customs,winAnimationMs:520,outcome:gateResult}, 'scifi-04':{...moon,winAnimationMs:520,outcome:moonResult},
};
