// The first campaign uses the introductory memory rules. Keep the shutters,
// moving pointers and demo taps on the same normalized clock as chapter-decisions.
import { sequenceOption, readingLamp, memorySlot } from './chapter-decisions.js';
import { onBeat, lampName } from './guide-memory.js';
import { bright as white, middle as grey, quiet as dim, path, box, rect, circle, drawProp } from './catalog-art.js';
import { badgeDecision, exchangeLid } from './campaign-tier-memory.js';

const black = '#090909';
const scan = (p, s, n) => p < s.open ? -1 : Math.min(n - 1, Math.floor((p - s.open) / (1 - s.open) * n));
const middleOf = (s, i, n) => s.open + (i + 0.5) * (1 - s.open) / n;
const far = i => 100 + i * 85;

function solid(ctx, ink, points) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fillStyle = ink;
  ctx.fill();
}

function tick(ctx, x, y) {
  path(ctx, white, 3, [x-7,y,x-2,y+5,x+8,y-6]);
}

function cross(ctx,x,y) {
  path(ctx,white,3,[x-6,y-6,x+6,y+6]);
  path(ctx,white,3,[x-6,y+6,x+6,y-6]);
}

function pointer(ctx, x, p) {
  upArrow(ctx,x,77 - 2 * Math.sin(p * 37));
}

function upArrow(ctx,x,y) {
  solid(ctx, white, [x-9,y-6,x,y-14,x+9,y-6,x+4,y-6,x+4,y,x-4,y,x-4,y-6]);
}

// Every candidate gets the same middle 40% of its own turn. The two
// approaching marks show the rhythm even before the jewel or notes appear.
function beatOffset(p,s,n) {
  const cell = scan(p,s,n);
  return (p-middleOf(s,cell,n))*n/(1-s.open);
}

function beatMarks(ctx,x,y,offset,travel=12) {
  const d = 12+Math.max(0,Math.abs(offset)-.2)*travel/.3;
  for (const side of [-1,1]) {
    const a=x+side*d;
    path(ctx,onBeat(offset)?white:grey,2,[a+side*4,y-4,a,y,a+side*4,y+4]);
  }
}

// On every lid, dots approach the arrow before the jewel. After it,
// shrinking dashes mean the lid is still selectable but waiting won't help.
// Leave the lower rim clear so its travelling notches remain readable.
function jewelBeat(ctx,x,offset) {
  if (!onBeat(offset)) {
    solid(ctx,black,[x-3,31,x+3,31,x+3,39,x+10,39,x,48,x-10,39,x-3,39]);
    const early=offset<0;
    const d=early ? 12+Math.round(6*(-offset-.2)/.3) : 12;
    const w=early ? 4 : 3+Math.round(7*(.5-offset)/.3);
    for(const left of [x-d-w,x+d]) rect(ctx,left,38,w,early?4:2,black);
    return;
  }
  solid(ctx,black,[x-9,38,x-5,33,x+5,33,x+9,38,x,48]);
  path(ctx,white,1.4,[x-7,38,x+7,38]);
  path(ctx,white,1.4,[x-3,34,x,38,x+3,34]);
  // The approaching dots become smiling eyes on every lid, including decoys.
  for(const d of [-1,1]) path(ctx,black,2.5,[x+15*d-4,41,x+15*d,37,x+15*d+4,41]);
}

function note(ctx,x,y) {
  circle(ctx,x-2,y+4,2,white,4);
  path(ctx,white,2.5,[x+1,y+4,x+1,y-7,x+7,y-4]);
}

// An open eye marks the short look phase. A closing eyelid separates it from play.
function eye(ctx, p, end) {
  if (p >= end + 0.055) return;
  const h = 10 * Math.max(0, Math.min(1, (end + 0.055 - p) / 0.055));
  path(ctx, white, 2.5, [19,38,27,38-h*.8,36,38-h,45,38-h*.8,53,38,45,38+h*.8,36,38+h,27,38+h*.8,19,38]);
  if (h > 6) {
    circle(ctx, 36, 38, 4, white, 4);
    rect(ctx, 36, 34, 2, 2, black);
  }
  rect(ctx, 20, 57, 32, 2, dim);
  rect(ctx, 20, 57, 32*Math.max(0, 1-p/end), 2, white);
}

// Keep every prop on one beat. A stagger or a single bright prop could
// look like the first answer, especially when the real reveal follows.
function closedEye(ctx,t) {
  const lift = 5*Math.sin(t*Math.PI*.8);
  const y = 38-lift*.4;
  path(ctx,grey,3,[19,y-4,27,y+1,36,y+3,45,y+1,53,y-4]);
  for (const d of [-1,0,1]) {
    const h = y+3-3*Math.abs(d);
    path(ctx,grey,2,[36+d*11,h,36+d*15,h+6]);
  }
  return lift;
}

function unknown(ctx,x,y) {
  path(ctx,white,3,[x-6,y-5,x-4,y-9,x+4,y-9,x+6,y-6,x+6,y-3,x,y+1,x,y+4]);
  rect(ctx,x-2,y+7,4,4,white);
}

function crown(ctx, x, y, ornate=false) {
  solid(ctx, white, [x-21,y-11,x-10,y-3,x,y-16,x+10,y-3,x+21,y-11,x+16,y+12,x-16,y+12]);
  for (const dx of [-20,0,20]) circle(ctx,x+dx,y-(dx ? 13 : 17),2,white,2);
  for (const dx of [-7,5]) rect(ctx,x+dx,y,3,4,black);
  path(ctx,black,2,[x-3,y+5,x,y+7,x+3,y+5]);
  rect(ctx,x-15,y+13,30,3,white);
  if(!ornate) return;
  // Facets on the side points leave the centre free for the earned jewel.
  for(const d of [-1,1]) {
    solid(ctx,grey,[x+d*18,y-7,x+d*11,y-2,x+d*16,y+1]);
    path(ctx,black,1.5,[x+d*14,y+4,x+d*11,y+6]);
  }
  rect(ctx,x-15,y+9,30,1.5,black);
  for(let i=-2;i<=2;i++) rect(ctx,x+6*i-1,y+13,2,2,black);
}

// The same glint on every dome. It sits outside the glances and never
// follows an individual lid into the selection phase.
function lidGlint(ctx,x,base,top,ink) {
  if(base-top<30) return;
  path(ctx,ink,2,[x-20,top+16,x-17,top+10,x-12,top+7]);
  path(ctx,ink,2,[x+21,top+19,x+22,top+23]);
}

function lidDome(x,base,top) {
  const height=base-top;
  return [x-29,base,x-25,top+height*.32,x-17,top+height*.1,x-8,top,x+8,top,x+17,top+height*.1,x+25,top+height*.32,x+29,base];
}

function crownSlot(i, pair) {
  return i === pair ? i+1 : i === pair+1 ? i-1 : i;
}

// The same notches travel with each lid. All three have a mark, even
// when the two empty lids trade places and the crown stays put.
function crownRim(ctx,x,y,i,ink,tooth) {
  rect(ctx,x-31,y-2,62,5,ink);
  for (let j=0;j<=i;j++) {
    const a=x+(j-i/2)*9-2;
    rect(ctx,a,y-2,4,5,black);
    // The bright tooth remains legible when the dark notch crosses a lid.
    if (tooth) rect(ctx,a,y-7,4,4,tooth);
  }
}

// The rim is a row of teeth. Watch just above it for a glance before
// each pass. Sleep through a stationary beat, then close all eyes for
// the choice. Only the current pair knows which way to look.
function lidGlance(ctx,x,base,d) {
  for(const side of [-1,1]) {
    const eye=x+side*9;
    if(!d) rect(ctx,eye-4,base-14,8,2,dim);
    else {
      rect(ctx,eye-6,base-17,12,7,grey);
      rect(ctx,eye+(d>0?0:-5),base-16,5,5,black);
    }
  }
}

// Keep the tapped lid distinct from the lid that was missed. A scan
// advancing past the target is not a tap on its neighbour.
const lidName = i => ['左','中','右'][i];
// Trace only moves of the marked lid. A trip out and back still needs
// both arrows, even though the crown finishes where it started.
function viaLid(s) {
  if(s.swap2==null) return null;
  const start=s.displayed[0], mid=crownSlot(start,s.swap);
  return mid!==start && mid!==s.target ? mid : null;
}
function twoMoves(ctx,s,middle) {
  const start=s.displayed[0];
  for(let i=0;i<2;i++) {
    const x=far(i?middle:start), tip=far(i?s.target:middle), y=66+14*i;
    circle(ctx,x,y,4,grey,2);
    if(i) path(ctx,grey,2,[x,y-14,x,y-5]);
    const d=Math.sign(tip-x);
    path(ctx,white,2,[x+5*d,y,tip,y,tip-7*d,y-5]);
    path(ctx,white,2,[tip,y,tip-7*d,y+5]);
  }
}
function lidReview(ctx,s) {
  const from=far(s.displayed[0]), to=far(s.target);
  if (s.crownPick>=0 && s.crownPick!==s.target) cross(ctx,far(s.crownPick),44);
  const via=viaLid(s);
  if (via!=null) return twoMoves(ctx,s,via);
  if (from===to) return upArrow(ctx,to,80);
  const d=Math.sign(to-from), tip=to;
  circle(ctx,from,73,4,grey,2);
  path(ctx,white,3,[from+d*5,73,tip,73,tip-d*8,67]);
  path(ctx,white,3,[tip,73,tip-d*8,79]);
}

function royalBow(ctx,p,x,disguised) {
  const t=Math.min(1,Math.max(0,(p-.27)/.63));
  if (!t) return;
  const bow=Math.sin(t*Math.PI);
  // The king is the crown itself. Out come two little legs, then a bow.
  for (const d of [-1,1]) {
    path(ctx,white,3,[x+d*9,55,x+d*(10+4*bow),61,x+d*10,65,x+d*16,65]);
    const lift=11*bow+(d>0?7*t:0);
    if(!disguised) path(ctx,white,2,[x+d*19,48,x+d*27,52-lift,x+d*33,48-lift]);
    if (bow>.5) path(ctx,black,2,[x+d*6-3,42,x+d*6,43,x+d*6+3,42]);
  }
  if (t>.6) tick(ctx,x,76);
}

// Too late to hide. Pull a novelty disguise up from below the chin,
// overshoot the eyes and settle with both hands still on the frames.
function royalDisguise(ctx,p,x) {
  const t=Math.min(1,(p-.36)/.47);
  const y=43+24*(1-t)**2-4*Math.sin(Math.PI*t);
  for(const d of [-1,1]) {
    const a=x+d*9;
    path(ctx,grey,2,[x+d*17,51,x+d*30,57]);
    path(ctx,grey,2,[x+d*30,57,x+d*21,y]);
    circle(ctx,x+d*20,y,2.5,white,3);
    circle(ctx,a,y,5.5,white,9);
    circle(ctx,a,y,7,black,3);
    rect(ctx,a-2,y-2,3,5,black);
    path(ctx,grey,1.5,[a+1,y-2,a+3,y-4]);
    // The black curls keep their white outline over the dark lids.
    const curl=[x,y+9,x+d*5,y+7,x+d*13,y+12,x+d*18,y+11,x+d*20,y+7];
    path(ctx,white,8,curl);
    path(ctx,black,5,curl);
    circle(ctx,x+d*20,y+7,3,white,2);
  }
  path(ctx,black,2,[x-3,y,x+3,y]);
  circle(ctx,x,y+5,5,black,3);
  circle(ctx,x,y+5,2.5,white,5);
  if(t>.65) {
    path(ctx,white,2,[x+27,34,x+33,28]);
    path(ctx,white,2,[x+29,38,x+37,36]);
  }
}

function pixelHeart(ctx,x,y,k) {
  rect(ctx,x-3*k,y-3*k,2*k,k);
  rect(ctx,x+k,y-3*k,2*k,k);
  rect(ctx,x-4*k,y-2*k,8*k,2*k);
  for(let i=0;i<4;i++) rect(ctx,x-(4-i)*k,y+i*k,(8-2*i)*k,k);
}

// The empty lids wait until the reveal to become the crown's fan club.
function royalFan(ctx,p,i,target) {
  const t=Math.max(0,Math.min(1,(p-.38)/.56));
  if(!t) return;
  const x=far(i), d=Math.sign(target-i), wave=Math.sin(3*Math.PI*t);
  for(const side of [-1,1]) {
    pixelHeart(ctx,x+side*10+d*2,39,t*1.3);
    path(ctx,white,3,[x+side*9,60,x+side*(10+3*wave),60+11*t,x+side*(10+3*wave)+d*5,60+11*t]);
  }
  path(ctx,white,2,[x-5,46,x,50,x+5,46]);
  // Raise the pennant on the outside, facing the real winning lid.
  const pole=x-d*35, top=50-40*t+3*wave;
  path(ctx,white,2,[x-d*26,48,pole,51,pole,top]);
  solid(ctx,white,[pole,top,pole+d*19*t,top+6,pole,top+12]);
}

const justWaited=(s,p)=>s.memoryWaitAt!=null && p>=s.memoryWaitAt && (p-s.memoryWaitAt)*s.duration<360;
const movesCount=s=>s.crownMoves?.length ?? (s.swap2!=null ? 2 : Number(s.swap!=null));
const moveLabel=s=>['记位置','换一次','换两次','换三次'][movesCount(s)];

function crownPose(s,p) {
  if(s.crownMoves) {
    const i=s.crownMoves.findIndex(move=>p<move.end);
    const index=i<0 ? s.crownMoves.length : i;
    const move=s.crownMoves[index];
    return {
      pair:move?.pair, begin:move?.start, finish:move?.end, second:index>0,
      start:slot=>s.crownMoves.slice(0,index).reduce((a,next)=>exchangeLid(a,next.pair),slot),
      end:slot=>move ? exchangeLid(slot,move.pair) : slot,
    };
  }
  const second=s.swap2!=null && p>=s.swapEnd;
  const pair=second?s.swap2:s.swap;
  return {pair,second,begin:second?s.swapStart2:s.swapStart,finish:second?s.swapEnd2:s.swapEnd,
    start:slot=>second ? crownSlot(slot,s.swap) : slot,
    end:slot=>pair==null ? slot : crownSlot(slot,pair)};
}

const rankedCrownPrompt='记住王冠在哪，箭头指到那只盖子就点';
const findCrown = {
  winAnimationMs:520,
  sprintPrompt:rankedCrownPrompt,
  sprintTip:'记住王冠在哪，箭头指到那只盖子就点。',
  replayVariant:s=>s.swap2!=null ? (s.swap2===s.swap?4:2)+s.swap : s.swap??-1,
  precisionTip:'选对盖子，黑宝石出现时点',
  observeTap(p,s) {
    if(p<s.open) return;
    s.crownBeat=beatOffset(p,s,s.size);
    s.crownPick=scan(p,s,s.size);
  },
  perfect: (_p,s) => s.memoryWaitAt==null && s.completed>0 && onBeat(s.crownBeat),
  review: (_p,s) => s.memoryWaitAt!=null ? '先别点，等藏王冠的盖子亮黑宝石' :
    s.crownBeat<0 ? '稍早了，等黑宝石' : '稍晚了，看到黑宝石就点',
  prepare(ctx,t) {
    const y = 62-5*Math.sin(t*Math.PI*.8);
    for (let i=0;i<3;i++) {
      const x = far(i);
      circle(ctx,x,y-40,5,grey,3);
      path(ctx,grey,3,[x-28,y,x-19,y-34,x+19,y-34,x+28,y]);
      rect(ctx,x-31,y-2,62,5,grey);
      unknown(ctx,x,y-18);
    }
  },
  create(s,random) {
    if (random()<0.42) return s;
    const swap = random()<0.5 ? 0 : 1;
    const target = crownSlot(s.displayed[0],swap);
    if (random()<1/3) {
      // The same pair may trade back. Nothing in the first pass
      // tells the player which two lids will move next.
      const swap2=random()<.5 ? swap : 1-swap, final=crownSlot(target,swap2);
      // The 8 s display clock gives both passes 1.22 s, a 340 ms
      // handover and a full 960 ms to choose each lid.
      return {...s,swap,swap2,target:final,targets:[final],reveal:.21,
        swapStart:.26,swapEnd:.4125,swapStart2:.455,swapEnd2:.6075,open:.64};
    }
    // At base speed: 1.73s to look, 0.42s to cover, 1.22s to
    // track, 0.26s to settle and about 0.93s per choice.
    return { ...s, swap, target, targets:[target], reveal:0.27,
      swapStart:0.335, swapEnd:0.525, open:0.565 };
  },
  instruction: s => !s.campaignPrecision ? rankedCrownPrompt : s.crownMoves ? moveLabel(s)+'，王冠盖变白就点' :
    s.swap==null ? '记住王冠，盖子变白就点' :
    s.swap2!=null ? '换两次，认准刻痕' : '换一次，认准刻痕',
  missed: (p,s) => scan(p,s,s.size)>s.target,
  retryHint(s,p) {
    if (p<s.open) return '先别揭，等盖子变白。';
    const start=s.displayed[0], end=s.target;
    const mistake=s.crownPick>=0?'揭了'+lidName(s.crownPick)+'盖':'漏点';
    const mark=movesCount(s)===0?'王冠':(start+1)+'道刻痕';
    if(s.crownMoves) {
      const route=[start];
      for(const move of s.crownMoves) {
        const last=route.at(-1), next=exchangeLid(last,move.pair);
        if(next!==last) route.push(next);
      }
      return '刚才'+mistake+'，'+mark+' '+(route.length===1 ? '一直在'+lidName(end) : route.map(lidName).join('→'));
    }
    const via=viaLid(s);
    const route=via!=null ? [start,via,end].map(lidName).join(' → ') :
      start===end?'一直在'+lidName(end):lidName(start)+' → '+lidName(end);
    return '刚才'+mistake+'，'+mark+' '+route;
  },
  outcome(ctx,p,s,hit,at=1,view={}) {
    // A premature press stops the shuffle exactly where it happened.
    // The second move belongs in the optional demonstration.
    if(!hit && s.campaignPrecision && at<s.open) return findCrown.draw(ctx,at,s);
    if(s.campaignPrecision) {
      if(view.reducedMotion) p=1;
      // The scan may already point at the neighbour when time runs out.
      // Put the clock inside the missed lid, then lift that very lid.
      if(!hit) {
        if(p<.22 && s.crownPick!=null) return findCrown.draw(ctx,at,s);
        // Revisit the real selectable lid before lifting it. A recovered
        // early press still sees its ordinary arrow rather than a jewel.
        if(p<.38) return findCrown.draw(ctx,middleOf(s,s.target,s.size),s,{expired:p<.22});
      }
      // Hold the real contact. A successful tap already advanced completed,
      // which would otherwise uncover the crown before the lid lifts.
      if(hit && p<.08 && at<1) return findCrown.draw(ctx,at,{...s,completed:0});
    }
    const lift=Math.max(0,Math.min(1,hit?(p-.08)/.28:(p-.38)/.26));
    const quiet=s.campaignPrecision && !hit && view.resultMarked;
    // Once choices open, show where the marked lid actually ended up.
    for (let i=0;i<s.size;i++) {
      const x=far(i), found=i===s.target;
      const y=s.campaignPrecision ? 58-(found?42*lift:0) : 57-(found?42*Math.min(1,p*3):0);
      const top=Math.max(10,y-36);
      const shell=s.campaignPrecision ? lidDome(x,y,top) :
        [x-28,y,x-19,Math.max(7,y-26),x+19,Math.max(7,y-26),x+28,y];
      const raised=s.campaignPrecision && found;
      const ink=found?white:quiet?dim:grey;
      if (found) {
        crown(ctx,x,41,s.campaignPrecision);
        // A precise catch leaves the jewel on the king's forehead.
        if(hit && s.campaignPrecision && findCrown.perfect(1,s))
          solid(ctx,black,[x,30,x+4,35,x,40,x-4,35]);
        if(s.campaignPrecision && y>19) rect(ctx,x-24,19,48,y-19,black);
        solid(ctx,raised?white:black,shell);
      }
      if(s.campaignPrecision) circle(ctx,x,top-4,3,ink,2);
      path(ctx,ink,s.campaignPrecision?2:3,[...shell,shell[0],y]);
      if(s.campaignPrecision && !found && !(hit && findCrown.perfect(1,s))) lidGlint(ctx,x,y,top,ink);
      // Trace backwards from the final position to recover the original rim.
      const prior=s.swap2==null ? i : crownSlot(i,s.swap2);
      if(s.crownMoves?.length) {
        const original=s.crownMoves.reduceRight((slot,move)=>exchangeLid(slot,move.pair),i);
        crownRim(ctx,x,y,original,ink,raised?black:null);
      } else if (s.swap != null) crownRim(ctx,x,y,crownSlot(prior,s.swap),ink,raised?black:null);
      if (!found && s.campaignPrecision && hit && findCrown.perfect(1,s)) royalFan(ctx,p,i,s.target);
      if (found) {
        if (s.campaignPrecision && hit) {
          const disguised=!findCrown.perfect(1,s) && p>=.36;
          royalBow(ctx,p,x,disguised);
          if(disguised) royalDisguise(ctx,p,x);
        }
        else if (!s.campaignPrecision) {
          rect(ctx,x-24,66,48,3,white);
          if (hit) tick(ctx,x,78);
        }
      }
    }
    // On glasses the result line already names the route. Leave just
    // the lifted lid bright. Standalone diagrams still need the map.
    if (s.campaignPrecision && !hit && !quiet && !s.crownMoves) lidReview(ctx,s);
  },
  demo: s => [middleOf(s, s.target, s.size)],
  hint(p,s) {
    if (!s.campaignPrecision) return p < s.reveal ? '记住王冠在左、中还是右' :
      p < s.open ? '盖子落下，先别点' : '箭头指到王冠原来的位置就点';
    if(s.crownMoves) return p<s.open ? moveLabel(s)+'，跟住藏王冠的盖子' : '王冠盖变白就点';
    if (p < s.reveal) return s.swap==null ? '记住王冠在哪' : '记住盖沿的刻痕';
    if (p >= s.open) return '藏王冠的变白就点';
    if (s.swap==null) return '等盖子落下';
    if (s.swap2!=null && p<s.swapEnd) return '跟住它，还会再换';
    return '跟住刻痕';
  },
  draw(ctx,p,s,view={}) {
    const campaign=s.campaignPrecision;
    if (!campaign) eye(ctx,p,s.reveal);
    const active = scan(p,s,s.size);
    const firstMove=s.crownMoves?.[0]?.start ?? (s.crownMoves ? s.open : s.swapStart ?? s.open);
    const closed = Math.max(0, Math.min(1, (p-s.reveal)/(firstMove-s.reveal)));
    const pose=crownPose(s,p);
    const {pair,begin,finish,second}=pose;
    const t = pair == null ? 0 : Math.max(0,Math.min(1,(p-begin)/(finish-begin)));
    const slide = t*t*(3-2*t);
    for (let i=0; i<s.size; i++) {
      const start=pose.start(i), end=pose.end(start);
      const direction = end-start;
      const x = far(start+direction*slide), found = s.completed > 0 && end === s.target;
      const selected = !s.completed && active === end && (!view.coaching || end===s.target);
      const reveal = i===s.displayed[0] && p<s.reveal;
      // Dim empty lids only while the crown is in plain sight. Once
      // covered, all remaining candidates have the same contrast.
      const quiet=campaign && (p<s.reveal || (active>=0 && end<active));
      const ink = selected || found || reveal || (!campaign && p<s.reveal) ? white : quiet?dim:grey;
      // Separate the two lanes before the rims overlap. Shorten both
      // domes during the pass to leave room for the timer below.
      const rise = direction ? Math.min(1,4*t,4*(1-t)) : 0;
      const lift = rise*rise*(3-2*rise);
      const lane=pair===2 && s.crownMoves ? (direction>0 ? -39 : 22) : (direction>0 ? -28 : 18);
      const base = 16 + (found ? 0 : 42 * closed) + lift*lane;
      if (reveal || found) crown(ctx,x,campaign?44:40,campaign);
      else if (campaign && i===s.displayed[0] && closed<1) {
        // Let the rim cover the crown, then lose every clue to its identity
        // before the shuffle starts, including when the crown stays still.
        crown(ctx,x,44-4*closed,true);
        rect(ctx,x-24,19,48,Math.max(0,base-19),black);
      }
      // Show the raised lid edge-on so the crown remains fully visible.
      const height = Math.min(36-16*lift,base-10), top = base-height;
      // Replace every knob alike. The crown, glances and moving notches
      // remain readable, and no handle identifies the hidden winner.
      if(active<0 && justWaited(s,p)) {
        for(const d of [-1,1]) rect(ctx,x+d*3-1.5,top-10,3,8,ink);
      } else circle(ctx,x,top-4,3,ink,2);
      const dome=lidDome(x,base,top);
      if (campaign && selected) solid(ctx,white,dome);
      path(ctx,ink,selected ? 4 : 2,dome);
      if(campaign && !selected) lidGlint(ctx,x,base,top,ink);
      if (movesCount(s)===0) rect(ctx,x-32,base-1,64,3,ink);
      else {
        crownRim(ctx,x,base,i,ink,selected?black:quiet?dim:white);
        if(campaign && !s.completed && active<0 && closed>=.5) {
          const ready=s.crownMoves ? p>=begin : !second || p>=s.swapEnd+(begin-s.swapEnd)/3;
          lidGlance(ctx,x,base,ready && t<.95 ? direction : 0);
        }
      }
      if (!campaign) {
        if (base>48) path(ctx,grey,2,[x-18,top+18,x-15,top+12,x-10,top+9]);
        rect(ctx,x-33,61,66,2,selected ? white : dim);
        if (selected) pointer(ctx,x,p);
      } else if (selected) {
        if(view.expired) {
          circle(ctx,x,39,10,black,2);
          path(ctx,black,2,[x,32,x,39,x+5,43]);
        } else if(s.memoryWaitAt==null) jewelBeat(ctx,x,beatOffset(p,s,s.size));
        else decisionMark(ctx,x,39,true,black);
      }
      if (found) tick(ctx,x,73);
    }
  },
};

const badgeIcons = ['star','fish','moon','cat'];
const badgeNames = ['星星','鱼','月亮','猫'];
const swappedBadge = s => !s.truth && s.shown[0] === s.alternate[1] && s.shown[1] === s.alternate[0];
// The clip and the two marks stay in the same place across both faces.
// During the turn neither the width nor the decoration encodes the answer.
const badgeHalf=55;
const badgeX=i=>147+50*i;
function badgeFrame(ctx,w,y,open) {
  path(ctx,grey,3,[156,2,168,y,176,y,188,2]);
  box(ctx,172-w,y,w*2,64,open?white:grey,open?3:2);
  if(w>9) rect(ctx,165,y+4,14,3,grey);
}

// Reuse the same pause and press shapes as the opening envelope.
function decisionMark(ctx,x,y,press,ink=white) {
  if(press) solid(ctx,ink,[x-3,y-7,x+3,y-7,x+3,y,x+8,y,x,y+8,x-8,y,x-3,y]);
  else for(const dx of [-6,2]) rect(ctx,x+dx,y-6,4,12,white);
}

function readCard(ctx,p,s,coaching,still=false) {
  const first=p<s.reveal, second=p>=s.checkAt;
  if(!first && !second) {
    const t=(p-s.reveal)/(s.checkAt-s.reveal);
    const w=still?badgeHalf:4+(badgeHalf-4)*Math.abs(Math.cos(t*Math.PI));
    badgeFrame(ctx,w,14,false);
    // The inspector blinks on the blank back. Both decisions use the
    // same eyes, which stay shut until the symbols themselves return.
    if(w>18) {
      const span=Math.min(25,w*.55), shut=still?1:Math.min(1,4*t);
      // Pucker just before the flip, identically on both routes.
      const purse=still?0:Math.max(0,(t-.75)*4);
      for(const d of [-1,1]) {
        const x=172+d*span, h=6-5*shut;
        rect(ctx,x-5,42-h,10,2*h,grey);
      }
      const left=163+5*purse, right=181-5*purse;
      path(ctx,grey,2,[left,54,172,50,right,54,172,59,left,54,right,54]);
    }
    if(justWaited(s,p)) badgeCue(ctx,false,7);
    return;
  }
  badgeFrame(ctx,badgeHalf,14,second);
  const marks=first?s.shown:s.alternate;
  for(let i=0;i<2;i++) {
    const x=badgeX(i), reading=first && i===Number(p>=s.reveal/2);
    drawProp(ctx,badgeIcons[marks[i]],x,45,48,second || reading);
    if(reading) rect(ctx,x-18,71,36,3,white);
  }
  if(second && s.badgeOrder) {
    const answer=badgeDecision(s,p);
    badgeAnswerMark(ctx,answer,coaching && answer!==s.badgeCorrect ? grey : white);
  } else if(second && coaching) badgeCue(ctx,s.truth);
  else if(first && justWaited(s,p)) badgeCue(ctx,false,7);
}

function badgeCue(ctx,press,half=13) {
  // During reading only clear the gap between the two underlines.
  rect(ctx,172-half,68,2*half,17,black);
  decisionMark(ctx,172,75,press);
}

function badgeAnswerMark(ctx,answer,ink=white) {
  rect(ctx,160,68,24,16,black);
  if(answer==='swap') {
    path(ctx,ink,2,[166,71,178,71,175,68]);
    path(ctx,ink,2,[178,77,166,77,169,80]);
    return;
  }
  for(const y of [71,76]) rect(ctx,165,y,14,2,ink);
  if(answer!=='same') path(ctx,ink,2,[168,80,176,68]);
}

// The portrait stays in the 46-unit gutter between the comparison
// columns. Even a flying disguise goes below the card before it slides
// sideways, leaving both the old and the replacement stamps readable.
function badgeWhiskers(ctx,fly,side,y) {
  const travel=Math.min(1,fly/.57), slide=Math.max(0,(fly-.57)/.43);
  const x=172+40*side*slide, flip=side?1:1-2*fly;
  const a=side?y+(83-y)*travel:y+(25-y)*fly-12*Math.sin(Math.PI*fly);
  const curl=[x-15,a-5*flip,x-13,a,x-8,a+flip,x,a-4*flip,
    x+8,a+flip,x+13,a,x+15,a-5*flip];
  path(ctx,black,8,curl);
  path(ctx,white,5,curl);
  path(ctx,black,1.5,curl);
}

function badgeDuck(ctx,p,s) {
  const t=Math.min(1,Math.max(0,(p-.36)/.4));
  if(!t) return;
  const side=s.truth || swappedBadge(s)?0:s.shown[0]!==s.alternate[0]?-1:1;
  const fly=Math.min(1,Math.max(0,(p-.5)/.44));
  const y=37+8*(1-t)-4*Math.sin(t*Math.PI);
  const look=side*fly, blink=!s.truth && fly>.05 && fly<.42;
  // The ID photo sits up, straightens its dinner jacket and sneezes.
  for(const d of [-1,1]) {
    path(ctx,grey,2,[172+d*19,y+34,172+d*17,y+23,172+d*10,y+17]);
    path(ctx,white,2,[172+d*13,y+23,172+d*8,y+29,172+d*4,y+26]);
    solid(ctx,white,[172,y+20,172+d*10*t,y+15,172+d*10*t,y+25]);
  }
  rect(ctx,170,y+18,4,5,grey);
  rect(ctx,171,y+29,3,3,white);
  const head=[154,y+6,154,y-6,161,y-15,168,y-16,163,y-21,
    173,y-17,176,y-21,177,y-15,185,y-12,190,y-4,190,y+6,
    182,y+14,162,y+14];
  solid(ctx,white,head);
  for(const d of [-1,1]) {
    const x=172+8*d+3*look;
    if(s.truth && t>.43) {
      solid(ctx,black,[x-5,y-4,x-3,y-6,x,y-4,x+3,y-6,x+5,y-4,x+5,y-1,x,y+4,x-5,y-1]);
    } else if(blink) path(ctx,black,2,[x+3*d,y-5,x-2*d,y-2,x+3*d,y]);
    else {
      rect(ctx,x-2,y-6,5,7,black);
      rect(ctx,x-1,y-5,2,2,white);
    }
  }
  const x=172+8*look;
  const bill=[x-13,y+7,x-5,y+4,x+6,y+4,x+13,y+7,x+8,y+12,x-7,y+12,x-13,y+7];
  path(ctx,black,3,bill);
  solid(ctx,grey,bill);
  path(ctx,black,1.5,[x-11,y+7,x,y+8,x+11,y+7]);
  if(s.truth) {
    rect(ctx,154,12,36,4,black);
    pixelHeart(ctx,172,14-7*t,1.7*t);
    for(const d of [-1,1]) path(ctx,white,2,[172+d*11,y-26,172+d*(11+4*t),y-26-4*t]);
  } else badgeWhiskers(ctx,fly,side,y+7);
}

// Keep the live columns. Only a changed slot needs two silhouettes,
// with the old mark above the new one. The caption already marks a miss.
function badgeMiss(ctx,p,s,at) {
  // Hold what the player actually saw. An early tap can land on the
  // blank back, so never show the unseen second card in that case.
  if(p<.24) return readCard(ctx,at,s,false);
  const early=at<s.checkAt;
  if(early || s.truth) {
    badgeFrame(ctx,badgeHalf,14,!early);
    for(let i=0;i<2;i++) drawProp(ctx,badgeIcons[s.shown[i]],badgeX(i),45,48,true);
    if(s.badgeOrder && !early) badgeAnswerMark(ctx,s.badgeCorrect);
    else badgeCue(ctx,!early);
    return;
  }
  const t=Math.min(1,(p-.24)/.36);
  box(ctx,172-badgeHalf,14-12*t,2*badgeHalf,64+16*t,grey,2);
  for(let i=0;i<2;i++) {
    const x=badgeX(i);
    if(s.shown[i]===s.alternate[i]) {
      drawProp(ctx,badgeIcons[s.shown[i]],x,45,48-6*t,false);
      continue;
    }
    // Drop the mistaken mark in its own column. Unfold the remembered
    // one above it only once the outlines have room to stay separate.
    drawProp(ctx,badgeIcons[s.alternate[i]],x,45+18*t,48-14*t,true);
    if(t>.32) drawProp(ctx,badgeIcons[s.shown[i]],x,21,50*t-16,true);
  }
  // A downward mark means press elsewhere in this game. Both a swap
  // and a single changed stamp need the same wait sign as live coaching.
  if(t===1) {
    if(s.badgeOrder) badgeAnswerMark(ctx,s.badgeCorrect);
    else badgeCue(ctx,false,7);
  }
}

function badgeReview(ctx,p,s,hit,at) {
  if(!hit) return badgeMiss(ctx,p,s,at);
  // Start on the very card the player judged. Open a narrow gap for
  // the inspector. Only a changed mark needs its original above it.
  const t=Math.min(1,p/.36);
  const half=badgeHalf+8*t;
  if(t<.5) badgeFrame(ctx,half,14,true);
  else box(ctx,172-half,14,2*half,64,grey,2);
  for(let i=0;i<2;i++) {
    const x=172+(2*i-1)*(25+15*t);
    if(s.shown[i]===s.alternate[i]) {
      drawProp(ctx,badgeIcons[s.shown[i]],x,45,48-14*t,t<.5 || s.truth);
      continue;
    }
    const y=45+13*t;
    drawProp(ctx,badgeIcons[s.alternate[i]],x,y,48-20*t,true);
    if(t>.55) {
      drawProp(ctx,badgeIcons[s.shown[i]],x,29,28*(t-.55)/.45,false);
      box(ctx,x-16,y-16,32,32,white,2);
    }
  }
  badgeDuck(ctx,p,s);
}

const badge = {
  winAnimationMs:520,
  replayVariant:s=>s.truth?'same':swappedBadge(s)?'swap':s.shown[0]!==s.alternate[0]?'left':'right',
  prepare(ctx,t) {
    const y=14-4*Math.sin(t*Math.PI);
    badgeFrame(ctx,badgeHalf,y,false);
    for(const x of [badgeX(0),badgeX(1)]) {
      box(ctx,x-20,y+11,40,40,dim,2);
      unknown(ctx,x,y+31);
    }
  },
  create(s, random, stage) {
    // Keep both 1056 ms readings and the full 2764 ms decision. Only
    // the blank turn between them contracts, identically for both answers.
    s.readBadge=true;
    const reading=2112;
    s.reveal = reading / stage.duration;
    s.checkAt = (reading+576) / stage.duration;
    // Preserve the original balance of claim/wait rounds. A swapped pair
    // must be distinguishable, and the initial card must never predict it.
    if (!s.truth && s.shown[0] !== s.shown[1] && random() < 0.6) {
      s.alternate = [s.shown[1], s.shown[0]];
    }
    return s;
  },
  retryHint: (s,p) => p<s.checkAt ? '等第二张翻开再看。' : s.truth ?
    '刚才左右都没变，该点一下' :
    swappedBadge(s) ? '刚才左右换了，不用点' :
    '刚才'+(s.shown[0]!==s.alternate[0]?'左':'右')+'边变了，不用点',
  outcome(ctx,p,s,hit,at=1,view) {
    if (s.readBadge) return badgeReview(ctx,view?.reducedMotion?1:p,s,hit,at);
    // Compare old and new marks side by side, circling only the change.
    for (let i=0;i<2;i++) {
      const x=64+i*58;
      drawProp(ctx,badgeIcons[s.shown[i]],x,37,42,true);
      drawProp(ctx,badgeIcons[s.alternate[i]],x+158,37,42,true);
      if (s.shown[i]!==s.alternate[i]) {
        box(ctx,x-24,13,48,48,grey,2);
        box(ctx,x+134,13,48,48,white,3);
      }
    }
    // Inspect both positions in sequence, then stamp the verdict.
    const offset=8*Math.sin(p*Math.PI*2);
    if (swappedBadge(s)) {
      // Only reveal the exchange after the decision.
      for (const sign of [-1,1]) {
        const end = 190 + offset * 0.35, y = 36 + 12 * sign;
        path(ctx,white,2,[153,36-12*sign,end,y,end-8,y]);
        path(ctx,white,2,[end,y,end,y-8*sign]);
      }
    } else path(ctx,grey,3,[154,37,183+offset,37,175+offset,29,183+offset,37,175+offset,45]);
    box(ctx,158,56,26,24,hit?white:grey,2);
    (hit?tick:cross)(ctx,171,69);
  },
  demo: s => s.truth ? [s.checkAt + (1-s.checkAt)*0.42] : [],
  hint(p,s) {
    if (!s.readBadge) return p<s.reveal ? '记住工牌上左右两个图案' :
      p<s.checkAt ? '等下一张工牌' : '图案和左右位置都一样才点';
    if (p>=s.reveal) return p<s.checkAt ? '等下一张' : '左右都一样才点';
    const left=badgeNames[s.shown[0]];
    return p<s.reveal/2 ? '先记'+left : left+' · '+badgeNames[s.shown[1]];
  },
  draw(ctx,p,s,view={}) {
    if(s.readBadge) return readCard(ctx,p,s,view.coaching,view.reducedMotion);
    eye(ctx,p,s.reveal);
    const first = p < s.reveal, second = p >= s.checkAt;
    const marks = first ? s.shown : second ? s.alternate : null;
    // Turn the whole badge edge-on while the two faces are hidden.
    const t = (p-s.reveal)/(s.checkAt-s.reveal);
    const w = marks ? 95 : 5 + 90*Math.abs(Math.cos(t*Math.PI));
    path(ctx,grey,4,[157,1,171,15,181,15,195,1]);
    box(ctx,176-w,14,w*2,61,white,3);
    rect(ctx,170,17,12,4,grey);
    if (!marks) {
      if (w>16) path(ctx,dim,3,[176-w*.6,58,176+w*.6,31]);
      return;
    }
    // A duck portrait, two prominent insignia and a clipped lanyard.
    rect(ctx,89,25,49,41,grey);
    solid(ctx,black,[96,66,100,56,100,39,106,32,119,32,124,38,124,44,134,46,134,51,122,53,121,57,128,66]);
    rect(ctx,115,38,4,4,white);
    path(ctx,grey,2,[147,23,147,66]);
    for (let i=0; i<2; i++) drawProp(ctx,badgeIcons[marks[i]],180+i*55,46,46,true);
    // The second badge waits for a decision. Avoid drawing false buttons.
    if (second) path(ctx,white,3,[280,32,284,25,295,25,300,31,299,36,290,42,290,48]);
    if (second) rect(ctx,288,53,4,4,white);
  },
};

function bulb(ctx,x,y,on,small,quiet=false) {
  const lit=quiet?grey:white, rim=quiet?dim:grey;
  const r = small ? 8 : 12;
  if (on) {
    circle(ctx,x,y,r/2,lit,r);
    rect(ctx,x-4,y+r-3,8,5,lit);
    for (const d of [-1,1]) {
      path(ctx,lit,2,[x+d*(r+4),y,x+d*(r+10),y]);
      path(ctx,lit,2,[x+d*(r+1),y-6,x+d*(r+5),y-10]);
    }
    path(ctx,black,1.5,[x-3,y,x,y+3,x+3,y]);
  } else {
    circle(ctx,x,y,r,rim,2);
    path(ctx,dim,2,[x-3,y,x+3,y]);
  }
  rect(ctx,x-5,y+r+2,10,3,on ? lit : rim);
  rect(ctx,x-3,y+r+6,6,2,rim);
}

// The lamps the player repaired start a one- or two-piece night band.
// Leave the bulb rims and rays visible so the copied pattern still reads.
function shades(ctx,x,y) {
  rect(ctx,x-12,y-6,24,2,white);
  for(const d of [-1,1]) {
    const a=x+d*5-4;
    rect(ctx,a-1,y-6,10,7,white);
    rect(ctx,a,y-5,8,5,black);
    rect(ctx,a+1,y-4,2,2,white);
  }
}

function lampSolo(ctx,x,y,t) {
  const strum=Math.sin(t*Math.PI*3), lift=Math.round(9*(1-t));
  const b=y+24+lift, h=b-15-Math.round(5*t);
  // Stepped white body, dark sound hole, long neck and tuning pegs.
  rect(ctx,x-12,b-5,23,11,white);
  rect(ctx,x-9,b-8,11,17,white);
  rect(ctx,x+3,b-9,8,14,white);
  path(ctx,white,5,[x+6,b-4,x+29,h]);
  rect(ctx,x+25,h-4,9,6,white);
  for(const d of [0,5]) rect(ctx,x+25+d,h-7-d/3,2,4,white);
  rect(ctx,x-2,b-3,6,6,black);
  path(ctx,grey,3,[x-10,y+9,x-17,b-6,x-4,b+4*strum]);
  path(ctx,grey,3,[x+10,y+9,x+16,b-8]);
  if(t>.3) note(ctx,x+31,y-9-6*t);
}

function tuckBulb(ctx,x,t) {
  // A tiny quilt pulls up to the filament. The two shut eyes remain
  // visible even after the original has faded to grey.
  const top=21-7*t;
  rect(ctx,x-7,21,14,8,black);
  for(const d of [-1,1]) path(ctx,grey,1.5,[x+d*3-2,10,x+d*3+2,10]);
  solid(ctx,dim,[x-14,top,x+14,top,x+12,22,x-12,22]);
  path(ctx,grey,2,[x-14,top,x+14,top]);
  if(t>.55) for(const dx of [-7,2]) path(ctx,black,2,[x+dx,17,x+dx+4,21]);
}

function coffeeBreak(ctx,x,y,t,on) {
  // The last replacement gets the night watch's peaked cap and a mug
  // big enough to hide the screw base. The other bulbs keep their checks.
  const cup=72-11*t-5*t*(1-t), side=x+18;
  solid(ctx,white,[x-12,y-10,x-15,y-16,x-9,y-18,x+10,y-18,x+14,y-16,x+11,y-10]);
  rect(ctx,x-13,y-13,26,2,black);
  rect(ctx,x-13,y-10,31,3,white);
  rect(ctx,x-2,y-17,4,3,black);
  path(ctx,grey,3,[x-9,y+9,x-21,cup+8,x-12,cup+10]);
  path(ctx,grey,3,[x+9,y+9,x+22,cup+4,side,cup+10]);
  path(ctx,white,3,[x+11,cup+3,side,cup+3,side,cup+9,x+11,cup+11]);
  solid(ctx,white,[x-14,cup,x+14,cup,x+12,cup+13,x+8,cup+16,x-8,cup+16,x-12,cup+13]);
  rect(ctx,x-11,cup+2,22,2,black);
  path(ctx,black,2,[x-7,cup+6,x-8,cup+9,x-6,cup+12]);
  if(t>.35) {
    const bend=3*Math.sin(t*9);
    path(ctx,white,2,[x+14,cup-1,x+22+bend,cup-6,x+21,cup-11,x+25,cup-15]);
  }
  // Heavy lids shoot open as the coffee reaches the bulb.
  const ink=on?black:white;
  rect(ctx,x-9,y-6,18,7,on?white:black);
  for(const d of [-1,1]) {
    const h=2+5*Math.max(0,(t-.65)/.35);
    rect(ctx,x+5*d-2,y-h,4,h,ink);
  }
}

// Lift the blind for a last comparison. The copy takes over the shift
// and the originals go to sleep, starting above the last repair.
function nightShift(ctx,p,s,at,still,focus) {
  if(still) p=1;

  // The night watch falls asleep on duty.
  if (!focus && p>.18) {
    const t=Math.min(1,(p-.18)/.64);
    closedEye(ctx,t);
    const y=17+10*t;
    path(ctx,grey,2,[18,y,24,y-11,34,y-14,46,y-12,62,y,47,y-6,52,y]);
    path(ctx,grey,4,[18,y,52,y]);
    circle(ctx,62,y+2,3,grey,2);
    if(t>.55) path(ctx,grey,2,[26,57,35,57,26,67,35,67]);
  }
  const last = Math.max(0,scan(s.solvedAt ?? at,s,s.size));
  const band = lamps.perfect(at,s) ? s.touchedLamps : 0;
  const reveal = Math.min(1,p/.25);
  // After the comparison bring the ordinary tableau back to centre.
  const settle=focus && !band ? Math.min(1,Math.max(0,(p-.38)/.36)) : 0;
  for (let i=0;i<s.size;i++) {
    const x = lampX(i,last,focus,s.size)+lampSpacing(s.size)*(last-(s.size-1)/2)*settle;
    const order = (i-last+s.size)%s.size;
    const t = Math.min(1,Math.max(0,(p-.26-order*.11)/.36));
    const jump = 4*t*(1-t);
    const y = 43+6*jump;
    const asleep = t>=.55;
    // One sleep sign on the watch is enough. Dim each original as
    // its replacement takes over, keeping the band in the foreground.
    bulb(ctx,x,12,!asleep && s.original[i],true,asleep);
    if(asleep) tuckBulb(ctx,x,(t-.55)/.45);
    bulb(ctx,x,y,s.answer[i],false);
    if (t>.18 && t<.84) {
      // A spark runs down the side of the pair, clear of both faces.
      const a = x-26, b = 10+(t-.18)*60;
      solid(ctx,white,[a,b-6,a+2,b-2,a+6,b,a+2,b+2,a,b+6,a-2,b+2,a-6,b,a-2,b-2]);
    }
    if (t>0) {
      // Even an unlit copy can grin. Keep the hollow outline and no rays.
      const ink = s.answer[i] ? black : white;
      if (!s.answer[i]) rect(ctx,x-4,y-2,8,4,black);
      for (const d of [-1,1]) rect(ctx,x+d*5-1,y-5,2,3,ink);
      path(ctx,ink,2,[x-3,y,x,y+3,x+3,y]);
      if ((band & (1<<i)) && p>.53) {
        if(i!==last) shades(ctx,x,y);
        lampSolo(ctx,x,y,Math.min(1,(p-.53)/.4));
      } else if(!band && i===last && p>.46) {
        coffeeBreak(ctx,x,y,Math.min(1,(p-.46)/.39),s.answer[i]);
      } else tick(ctx,x,77+4*jump);
    } else if(i===last) {
      // Carry the confirmed smile and check into the reveal. The old
      // selection arrow here used to invite another tap after the win.
      lampReaction(ctx,x,s.answer[i],true);
      tick(ctx,x,76);
      if(p<.25) box(ctx,x-29,29,58,36,dim,2);
    }
    if(i===last && (band & (1<<i)) && p>=.08) {
      const drop=Math.min(1,(p-.08)/.17);
      shades(ctx,x,y-Math.round(12*(1-drop*drop)));
    }
  }
  if (reveal<1) {
    // The blind masks all three originals together, just as during play.
    const h = Math.max(0,29*(1-reveal));
    const x=focus?24:72, w=focus?296:226;
    rect(ctx,x,0,w,h,black);
    if (h>8) {
      rect(ctx,x,4,w,h-8,dim);
      for (let y=8;y<h-5;y+=6) rect(ctx,x,y,w,2,black);
    }
    rect(ctx,x+w/2-3,Math.max(0,h-5),6,Math.min(5,h),grey);
  }
}

const lampCount = ['零','一','两','三','四'];
const changedLamps = s => s.answer.flatMap((v,i) => v !== s.expected[i] ? [i] : []);



// Read left to right at an even pace. All three originals stay visible
// for the full look phase. The beat never depends on which copy changes.
// On glasses each lamp takes the same centre socket on both passes.
// Its neighbours stay in order for a glance. The three contacts under
// the socket give the position even on two identical consecutive beats.
const lampSpacing=count=>count===4 ? 46 : 58;
const lampX=(i,active,focus,count=3)=>focus ? 172+lampSpacing(count)*(i-active) : count===4 ? 68+70*i : far(i);
function lampRow(ctx,row,active,focus,touched=false,coaching=false,attack=0) {
  for(let i=0;i<row.length;i++) {
    const x=lampX(i,active,focus,row.length);
    if(focus && i!==active) {
      // Keep the neighbours legible as a preview without three competing
      // faces and sets of rays. Only the centre singer moves.
      circle(ctx,x,43,row[i]?4:8,dim,row[i]?8:2);
      rect(ctx,x-4,54,8,2,dim);
    } else bulb(ctx,x,43,row[i],false,i!==active);
  }
  if(!focus || active<0 || touched) return;
  if(!coaching) for(let i=0;i<row.length;i++) {
    const x=row.length===3 ? 153+14*i : 146+14*i;
    rect(ctx,x,69,10,i===active?5:2,i===active?white:dim);
  }
  // Same face on both passes. Only the visible power switch decides
  // whether the singer is awake. The hidden repair never changes it.
  const on=row[active];
  rect(ctx,165,36,14,14,on?white:black);
  for(const d of [-1,1]) {
    if(on) rect(ctx,171+4*d,37,3,5,black);
    else path(ctx,grey,2,[170+4*d,40,172+4*d,41,174+4*d,40]);
  }
  // Sing or yawn on each new beat, even on two identical neighbours.
  // Keep eyes, brightness and socket position readable on every frame.
  const breath=Math.round(3*Math.max(0,Math.sin(Math.PI*Math.min(1,attack))));
  if(on) {
    path(ctx,black,2,[168-breath,45,172,49+breath,176+breath,45]);
    if(breath) path(ctx,black,2,[168-breath,45,176+breath,45]);
  } else {
    rect(ctx,170,45,4,3,grey);
    if(breath) circle(ctx,172,46,1+breath,grey,2);
  }
}
function readLamps(ctx,p,s,still,focus) {
  const beat=readingLamp(p,s);
  lampRow(ctx,s.original,beat,focus,false,false,still?0:(p*s.size/s.reveal-beat)*2.5);
  if(focus) return;
  const x=lampX(beat,beat,false,s.size);
  rect(ctx,x-17,69,34,still?5:3,white);
  if(!still) for(const d of [-1,1]) path(ctx,white,2,[x+d*20,65,x+d*24,61]);
}

// Hide the whole row together to prevent a changed bulb giving itself
// away in the swap. The player then returns to exactly the same sockets.
function repairLamps(ctx,p,s,coaching,still,focus) {
  if(p<s.open) {
    const start=focus?143:s.size===4?40:72, width=focus?58:s.size===4?266:226;
    rect(ctx,start,24,width,42,dim);
    for(let y=30;y<66;y+=7) rect(ctx,start,y,width,2,black);
    // Carry the last reading underline back to the first switch. Let
    // it settle before the other three sides of the live frame appear.
    const t=still?1:Math.min(1,(p-s.reveal)/(.72*(s.open-s.reveal)));
    const travel=t*t*(3-2*t);
    const x=focus?172:lampX(s.size-1,0,false,s.size)*(1-travel)+lampX(0,0,false,s.size)*travel;
    const half=Math.round(17+12*travel);
    rect(ctx,Math.round(x)-half,68-Math.round(2*travel),2*half,3,white);
    return;
  }
  const solved=s.solvedAt!=null, i=memorySlot(s.solvedAt??p,s);
  lampRow(ctx,s.answer,i,focus,i===s.lampIndex,coaching,still||solved?0:((p-s.open)*s.size/(1-s.open)-i)*4);
  const x=lampX(i,i,focus,s.size);
  if(!solved) {
    // The frame's top edge gives the time left for this switch.
    const left=1+i-(p-s.open)*s.size/(1-s.open);
    box(ctx,x-29,22,58,45,white,2);
    rect(ctx,x-30,20,60,4,dim);
    rect(ctx,x-30,20,60*Math.max(0,left),4,white);
  }
  if(coaching && !solved && i!==s.lampIndex) decisionMark(ctx,x,76,s.answer[i]!==s.expected[i]);
  if(i===s.lampIndex) switchFeedback(ctx,x,s.answer[i],s.answer[i]===s.expected[i]);
}

function switchFeedback(ctx,x,on,correct) {
  lampReaction(ctx,x,on,correct);
  if(correct) tick(ctx,x,76);
  else {
    path(ctx,white,2,[x-6,81,x+6,81,x+6,72,x-6,72,x-1,68]);
    path(ctx,white,2,[x-6,72,x-1,77]);
  }
}

// Only a bulb the player just touched can react. Untouched columns must
// remain equally plausible once the blind has come down.
function lampReaction(ctx,x,on,correct) {
  const ink=on?black:white;
  rect(ctx,x-7,38,14,11,on?white:black);
  for (const d of [-1,1]) {
    if (correct) path(ctx,ink,2,[x+d*4-2,41,x+d*4,39,x+d*4+2,41]);
    else path(ctx,ink,2,[x+d*6,38,x+d*3,41,x+d*6,42]);
  }
  path(ctx,ink,2,[x-4,46,x,correct?49:44,x+4,46]);
}

// The scanner leaves a column as soon as it locks. Only the first wrong
// lamp cost the round. Do not mark later lamps the player never reached.
function missedLamp(ctx,p,s,focus) {
  const i=changedLamps(s)[0];
  if(i==null) return;
  // Replay one switch in its live socket. A missed press gets the
  // lesson arrow. A wrong press keeps its undo sign until the fix.
  const fixed=p>=.58, touched=i===s.lampIndex || fixed;
  const prompt=!touched && p>=.26, x=lampX(i,i,focus,s.size);
  const row=s.answer.slice();
  if(fixed) row[i]=s.expected[i];
  lampRow(ctx,row,i,focus,touched,prompt);
  box(ctx,x-29,22,58,45,white,2);
  if(touched) switchFeedback(ctx,x,row[i],fixed);
  else if(prompt) decisionMark(ctx,x,76,true);
}

const rankedLampPrompt='记住上排。下排扫到亮暗不对的那盏就点';
const lamps = {
  winAnimationMs:520,
  sprintPrompt:rankedLampPrompt,
  sprintTip:'记住上排，箭头指到下排不同的灯就点。',
  precisionTip:'只改不同的灯，每盏点一次',
  replayVariant: s=>changedLamps(s).join(''),
  observeTap(p,s,receipt) {
    // Extra contacts still count for precision, even during memorisation.
    s.lampTaps=(s.lampTaps||0)+1;
    s.lampAt=p;
    s.lampIndex=scan(p,s,s.size);
    if(s.lampIndex>=0) s.touchedLamps=(s.touchedLamps||0) | (1<<s.lampIndex);
    if(s.lampIndex<0 && receipt) receipt.ignored=true;
  },
  replanOnTap:true,
  retryPlan(p,s) {
    const changed=changedLamps(s);
    if(!changed.length) return null;
    const first=changed[0], end=s.open+(first+1)*(1-s.open)/s.size;
    // Prefer the middle of the turn. A late mistake can still be undone
    // if there is time to react before this column locks.
    const at=Math.min(end-55/s.duration,Math.max(middleOf(s,first,s.size),p+245/s.duration));
    const remaining=changed.slice(1).map(i=>middleOf(s,i,s.size));
    return {at,remaining,step:1,text:'跟菱形改'+lampName(first)};
  },
  perfect: (_p,s) => s.lampTaps>0 && s.lampTaps===s.changes && changedLamps(s).length===0,
  review: (_p,s) => s.lampTaps>s.changes ?
    '多点了'+(s.lampTaps-s.changes)+'下，只需改'+lampCount[s.changes]+'盏' : '只改不同的灯，每盏点一次',
  prepare(ctx,t,focus=false) {
    if(focus) {
      circle(ctx,172,41,18,grey,3);
      unknown(ctx,172,41);
      rect(ctx,163,61,18,4,grey);
      for(let i=0;i<3;i++) rect(ctx,153+14*i,69,10,2,dim);
      return;
    }
    const y = 36-5*Math.sin(t*Math.PI*.8);
    for (let i=0;i<3;i++) {
      const x = far(i);
      circle(ctx,x,y,20,grey,3);
      unknown(ctx,x,y);
      rect(ctx,x-9,y+22,18,4,grey);
      rect(ctx,x-7,y+29,14,3,grey);
      rect(ctx,x-4,y+35,8,3,dim);
    }
  },
  missed: (p,s) => s.answer.some((v,i)=>i<scan(p,s,s.size) && v!==s.expected[i]),
  create(s,random) {
    // The ranked stencil still creates its original single discrepancy.
    if (random() < 0.4) {
      const first = changedLamps(s)[0];
      const second = (first + 1 + Math.floor(random()*2)) % s.size;
      s.answer[second] = !s.answer[second];
    }
    return { ...s, hideAnswer:true, changes:changedLamps(s).length };
  },
  instruction: s => s.hideAnswer ? '记亮暗，找出变了的'+lampCount[s.changes]+'盏' :
    rankedLampPrompt,
  solved: (p,s) => p>=s.open && s.answer.every((v,i)=>v===s.expected[i]),
  retryHint(s) {
    const missed=changedLamps(s), first=missed[0];
    if(!missed.length) return s.size===4?'四盏都对了，停手。':'三盏都对了，停手。';
    const place=lampName(first), desired=s.expected[first]?'亮':'灭';
    // Only the first locked mismatch ended the round. Later lamps may
    // still be different because their turns never arrived.
    return '刚才'+place+'要'+desired+(s.lampIndex===first?'，换灯前可改回':'，框到时点');
  },
  outcome(ctx,p,s,hit,at=1,view) {
    const focus=view?.focusPlay || view?.resultMarked;
    if (s.hideAnswer) return hit ? nightShift(ctx,p,s,at,view?.reducedMotion,focus) : missedLamp(ctx,view?.reducedMotion?1:p,s,focus);
    lamps.draw(ctx,1,s);
    // Check each copied bulb in order. Keep both rows visible for comparison.
    s.answer.forEach((v,i)=>{
      const x=far(i), t=Math.min(1,Math.max(0,(p-i*0.22)*3));
      if (t>0) (v===s.expected[i]?tick:cross)(ctx,x,68+8*t);
      if (t>0 && t<1) box(ctx,x-25,2,50,59,white,2);
    });
  },
  demo: s => changedLamps(s).map(i => middleOf(s,i,s.size)),
  hint(p,s) {
    if (!s.hideAnswer) return p < s.reveal ? '记住上排哪几盏亮着' :
      p < s.open ? '找出下排变了的那一盏' : '箭头指到不同的灯，点一下就停';
    if (p < s.reveal) {
      const chant=s.original.slice(0,readingLamp(p,s)+1).map(on=>on?'亮':'灭').join(' · ');
      return (s.lampIndex===-1?'先别点，记住 ':'跟着念　')+chant;
    }
    if (p < s.open) return '盖住了，等第一盏';
    const remaining = changedLamps(s).length;
    if (!remaining) return s.size===4?'四盏都对了，停手':'三盏都对了，停手';
    const i=scan(p,s,s.size);
    if(i!==s.lampIndex) return '框里变了才点';
    return s.answer[i]===s.expected[i] ? (s.size===4 ? '核对下一盏' : '还要改'+lampCount[remaining]+'盏') : '再点改回';
  },
  draw(ctx,p,s,view={}) {
    if(s.hideAnswer) {
      if(p<s.reveal) return readLamps(ctx,p,s,view.reducedMotion,view.focusPlay);
      return repairLamps(ctx,p,s,view.coaching,view.reducedMotion,view.focusPlay);
    }
    // Ranked play retains its original two-row stencil.
    eye(ctx,p,s.reveal);
    const active=scan(p,s,s.size);
    if(p>=s.reveal && p<1) {
      rect(ctx,72,4,226,21,dim);
      for(let y=8;y<24;y+=6) rect(ctx,72,y,226,2,black);
      rect(ctx,182,24,6,5,grey);
    }
    for(let i=0;i<s.size;i++) {
      const x=far(i);
      if(p<s.reveal || p>=1) bulb(ctx,x,12,s.original[i],true);
      bulb(ctx,x,43,s.answer[i],false);
      if(active===i && p<1) {
        box(ctx,x-29,29,58,36,white,2);
        pointer(ctx,x,p);
      }
    }
  },
};

function bell(ctx,x,mark,active) {
  const ink = active ? white : grey;
  circle(ctx,x,12,5,ink,3);
  path(ctx,ink,active ? 4 : 2,[x-29,53,x-22,45,x-20,25,x-14,18,x-6,15,x+6,15,x+14,18,x+20,25,x+22,45,x+29,53,x-29,53]);
  rect(ctx,x-5,56,10,4,ink);
  drawProp(ctx,mark===0?'star':'moon',x,35,29,true);
  if (active) {
    for (const d of [-1,1]) {
      path(ctx,white,2,[x+d*27,24,x+d*34,19]);
      path(ctx,white,2,[x+d*29,32,x+d*37,32]);
    }
  }
}

function bellMark(ctx,mark,ink) {
  if(mark===0) solid(ctx,ink,[172,25,177,36,190,37,180,46,183,58,172,52,161,58,164,46,154,37,167,36]);
  if(mark===1) solid(ctx,ink,[178,25,170,31,168,40,173,48,182,49,188,44,185,53,176,59,165,57,157,50,156,39,161,30,169,26]);
}

// Keep the beat count beside the emblem through listening and answering.
// A dim coaching decoy uses dots so it cannot look like a new note.
function soloBell(ctx,mark,beat,play,exact,pulse=null,offset=null,still=false) {
  const rim=[139,66,147,56,150,32,157,21,166,17,178,17,187,21,194,32,197,56,205,66,139,66];
  if(exact) note(ctx,172,9);
  else circle(ctx,172,10,5,play?white:grey,3);
  if(play) solid(ctx,white,rim);
  path(ctx,play?white:grey,3,rim);
  const ink=play?black:white;
  bellMark(ctx,mark,ink);
  if(mark==null) {
    for(const x of [164,180]) path(ctx,grey,2,[x-4,40,x,43,x+4,40]);
    path(ctx,grey,2,[168,50,172,53,176,50]);
  }
  const listening=pulse!=null && mark!=null;
  if(listening || offset!=null) {
    // The same one or two marks stay beside the emblem. After the note,
    // short horizontal tails mean there is still time for a normal hit.
    const late=!exact && offset>0;
    const drift=listening?5*pulse:still || exact || late?0:9*Math.max(0,(-offset-.2)/.3);
    for(const d of [-1,1]) for(let i=0;i<=beat;i++) {
      if(late) {
        const width=still?12:Math.max(5,18*(.5-offset)/.3);
        const y=41+10*i-5*beat;
        path(ctx,grey,3,[172+d*30,y,172+d*(30+width),y]);
      } else {
        const x=172+d*(30+10*i+drift);
        // The echoes close around the emblem on the same beat as the
        // tiny roof note. Their count still identifies the first or
        // second strike, even when both emblems are identical.
        if(exact) {
          path(ctx,white,4,[x+d*6,29,x,40,x,42,x+d*6,53]);
          ctx.fillStyle=white;
          ctx.fill();
        } else path(ctx,listening?white:grey,3,[x,29,x+d*5,36,x+d*5,46,x,53]);
      }
    }
    return;
  }
  if(pulse==null && beat===0) circle(ctx,172,75,3,white,3);
  if(pulse==null && beat===1) for(const x of [165,179]) circle(ctx,x,75,3,white,3);
  if(pulse>0) for(const d of [-1,1]) {
    const x=172+d*(31+6*pulse);
    path(ctx,white,3,[x,35,x+8*d,29]);
    path(ctx,white,3,[x,44,x+10*d,44]);
  }
}

// A duck conducts the gap between the two turns. Its baton follows the
// clock, never the hidden melody. The little bar ends when either choice
// can be played again.
function conductor(ctx,t,bow=false,still=false) {
  const y=bow?37+9*t:37, lift=bow?1-t:still?1:t;
  path(ctx,white,2,[168,y,168,y-8,174,y-14,185,y-14,191,y-8,191,y+3,186,y+9,173,y+9,168,y+5]);
  if(bow) {
    rect(ctx,174,y-7,3,4,white);
    rect(ctx,183,y-7,3,4,white);
  } else for(const x of [175,184]) path(ctx,white,2,[x-3,y-5,x,y-8,x+3,y-5]);
  solid(ctx,white,[171,y,179,y-2,188,y,180,y+5]);
  path(ctx,white,2,[172,y+10,165,y+25,194,y+25,187,y+10]);
  solid(ctx,white,[174,y+10,186,y+16,186,y+10,174,y+16]);
  const x=bow?202+6*(1-lift):209, hand=55-11*lift;
  path(ctx,white,3,[189,y+14,199,hand]);
  if (bow) {
    path(ctx,white,2,[199,hand,x,hand-20]);
    circle(ctx,x,hand-20,1.5,white,2);
  } else {
    // The baton salutes the accepted strike. Retire the check before
    // either next choice appears so it never endorses a decoy.
    path(ctx,grey,2,[199,hand,x-3,hand-12]);
    path(ctx,white,4,[x-12,hand-21,x-3,hand-13,x+13,hand-31]);
    rect(ctx,160,72,40,3,dim);
    rect(ctx,160,72,40*t,3,white);
  }
}

// The headphones replay the two notes in the order heard.
function headphones(ctx,t,s) {
  const pop=1-(1-t)**3+.12*Math.sin(Math.PI*t);
  const y=42-5*Math.sin(2*Math.PI*t);
  ctx.save();
  ctx.translate(180,y);
  ctx.scale(.75+.25*pop,.75+.25*pop);
  path(ctx,white,5,[-50,-5,-50,-20,-33,-34,33,-34,50,-20,50,-5]);
  solid(ctx,white,[-32,12,-32,-9,-23,-20,23,-20,32,-9,32,12,22,23,-22,23]);
  for(let i=0;i<2;i++) {
    const d=i?1:-1, x=d*13;
    // The two responses become the ear cups in the order actually played.
    ctx.save();
    ctx.translate(d*48,1);
    circle(ctx,0,0,14,white,3);
    ctx.fillStyle=white;
    ctx.fill();
    ctx.scale(.57,.57);
    ctx.translate(-172,-42);
    bellMark(ctx,s.expected[i],black);
    ctx.restore();
    if (s.expected[i]===s.expected[1-i] || s.expected[i])
      path(ctx,black,3,[x-6,-2,x,-7,x+6,-2]);
    else rect(ctx,x-2,-9,5,8,black);
  }
  solid(ctx,black,[-19,9,-8,4,8,4,19,9,8,18,-8,18]);
  rect(ctx,-11,9,22,2);
  solid(ctx,white,[-14,28,0,33,14,28,14,40,0,35,-14,40]);
  ctx.restore();
}

// The two bells land on the conductor's feet, left then right. Each
// boot keeps its own emblem, including when the melody repeats a note.
function bellBoot(ctx,x,y,mark,d,step,land) {
  circle(ctx,x,y-14,3,white,2);
  solid(ctx,white,[x-18,y+10,x-13,y+4,x-12,y-6,x-7,y-11,x+7,y-11,x+12,y-6,x+13,y+4,x+18,y+10]);
  const toe=x+d*(18+10*land);
  if(land) solid(ctx,white,[x+d*11,y,x+d*20,y+1,toe,y+6,toe,y+10,x+d*11,y+10]);
  path(ctx,white,3,[x-d*18,y+13,toe,y+13]);
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(.49,.49);
  ctx.translate(-172,-42);
  bellMark(ctx,mark,black);
  ctx.restore();
  if(step) {
    for(const dy of [-5,3]) path(ctx,white,2,[x+d*27,y+dy-3,x+d*34,y+dy*2-3]);
  }
}

function marchingBells(ctx,t,s) {
  const kick=Math.max(0,Math.min(1,(t-.67)/.30)), bounce=Math.sin(kick*Math.PI*2);
  const y=21+5*Math.sin(Math.PI*Math.min(1,t/.59))-3*Math.abs(bounce);
  const tip=37-13*bounce;
  for(let i=0;i<2;i++) {
    const d=i?1:-1, drop=Math.max(0,Math.min(1,(t-.14-.24*i)/.26));
    const land=drop*drop, step=Math.max(0,d*bounce)+(i?kick**3*.54:0);
    const x=172+d*(54-32*land+6*step), foot=32+36*land-14*step;
    path(ctx,grey,4,[172+d*7,y+27,172+d*15,y+35-7*step,172+d*22,60-14*step]);
    if(land<.72) rect(ctx,172+d*22-5,59-14*step,11,3,grey);
    bellBoot(ctx,x,foot,s.expected[i],d,drop>0 && (drop<1 || step>.25),land);
  }
  // A tuxedo and a flying baton keep the little duck recognisable.
  path(ctx,white,3,[161,y+18,148,y+11-6*bounce]);
  path(ctx,white,3,[183,y+18,196,tip]);
  path(ctx,grey,2,[196,tip,208,tip-19]);
  circle(ctx,208,tip-19,2,white,2);
  solid(ctx,white,[159,y+31,164,y+10,180,y+10,185,y+31]);
  solid(ctx,black,[165,y+15,179,y+22,179,y+15,165,y+22]);
  rect(ctx,171,y+25,3,3,black);
  circle(ctx,172,y,8,white,16);
  path(ctx,white,3,[166,y-18,171,y-13,177,y-18]);
  for(const d of [-1,1]) {
    const x=172+d*7;
    if(kick) path(ctx,black,2,[x-3,y-2,x,y-5,x+3,y-2]);
    else rect(ctx,x-2,y-6,4,5,black);
  }
  path(ctx,black,7,[162,y+6,172,y+4,182,y+6]);
  rect(ctx,166,y+5,12,2,white);
}

function encore(ctx,p,s) {
  const t=Math.max(0,Math.min(1,p));
  if(s.length===3) {
    if(!bells.perfect(1,s)) marchingBells(ctx,t,s);
    else headphones(ctx,Math.min(1,t/.52),s);
    // The spare bell lands on the head after the two boots or ear cups.
    if(t>.44) {
      const drop=Math.min(1,(t-.44)/.32), y=13-18*(1-drop)**2;
      ctx.save();
      ctx.translate(s.cleanNotes===3?180:172,y);
      ctx.scale(.42,.42);
      ctx.translate(-172,-42);
      soloBell(ctx,s.expected[2],-1,true,false);
      ctx.restore();
    }
    return;
  }
  if(!bells.perfect(1,s)) return marchingBells(ctx,t,s);
  if(t>=.5) return headphones(ctx,Math.min(1,(t-.5)/.4),s);
  conductor(ctx,0,true);
  for(let i=0;i<2;i++) {
    const age=Math.max(0,Math.min(1,(t-.4*i)/.36));
    const lift=7*Math.sin(Math.PI*age);
    ctx.save();
    ctx.translate(180+(i?48:-48),21-lift);
    ctx.scale(.6,.6);
    bell(ctx,0,s.expected[i],t>=.4*i);
    ctx.restore();
  }
}

function missedBell(ctx,p,s) {
  const t=Math.min(1,Math.max(0,p)), wrong=s.wrongBell??null;
  // Replay the missed beat in the same bell. Never blame the next
  // choice when the player simply let the wanted emblem go by.
  if(t<.30) {
    soloBell(ctx,wrong??-1,s.completed,false,false,null,0,true);
    if(wrong==null) drawProp(ctx,'clock',172,42,27);
    return;
  }
  // Rehearse the actual approach and hold the playable accent. Its
  // one or two bright echoes identify both the beat and the tap.
  const offset=Math.min(0,(t-.60)*1.6);
  soloBell(ctx,s.expected[s.completed],s.completed,true,onBeat(offset),null,offset);
}

const bells = {
  precisionTip:'两声都等两侧指向图案再点',
  replayVariant:s=>s.expected.join(''),
  // Once the wanted emblem disappears this round has no second pass.
  // Record actual wrong strikes separately, so a newly lit option never
  // gets blamed for a missed beat at the transition.
  missed:(p,s)=>s.completed<s.length &&
    scan(p,s,s.length*s.choices)>s.completed*s.choices+sequenceOption(s,s.completed,s.expected[s.completed]),
  observeTap(p,s,receipt) {
    const n=s.length*s.choices, cell=scan(p,s,n);
    const round=Math.floor(cell/s.choices);
    if (round<s.completed) {
      if (receipt) receipt.ignored=true;
      return;
    }
    // Input can arrive before the first paint past the deadline. Use
    // the same cutoff as the frame so an unseen decoy gets no blame.
    if (round>s.completed || bells.missed(p,s)) return;
    const mark=sequenceOption(s,round,cell%s.choices);
    if (mark!==s.expected[s.completed]) {
      s.wrongBell=mark;
      return;
    }
    if (!s.completed) s.firstStrike=p;
    if(s.memoryTier!=null) s.lastStrike=p;
    const offset=beatOffset(p,s,n);
    if (onBeat(offset)) s.cleanNotes=(s.cleanNotes||0)+1;
    else if (!s.offBeat) s.offBeat={beat:s.completed+1,early:offset<0};
  },
  perfect: (_p,s) => s.completed===s.length && s.cleanNotes===s.length,
  review: (_p,s) => !s.offBeat ? (s.length===3?'每声':'两声都')+'等两侧指向图案再点' :
    '第'+'一二三'[s.offBeat.beat-1]+'声'+(s.offBeat.early?'早了，等两侧指向图案':'晚了，两侧指向图案就点'),
  prepare(ctx,t) {
    soloBell(ctx,null,-1,false,false,Math.sin(Math.PI*t));
  },
  create(s,random) {
    // A repeated note makes remembering the second beat matter.
    if (random()<0.4) s.original[1]=s.expected[1]=s.original[0];
    s.reverse = s.original[0]!==s.original[1] && random()<0.5;
    s.expected = s.reverse ? [...s.original].reverse() : [...s.original];
    s.firstBell=[Number(random()<.5),Number(random()<.5)];
    return s;
  },
  instruction: s => s?.length===3 ? '记三声，白铃图案对就点' : '记两声，白铃图案对就点',
  retryHint(s) {
    if (s.completed===s.length) return s.length===3?'三声都敲对了':'两声都敲对了';
    const wrong=s.wrongBell??null;
    const beat='第'+'一二三'[s.completed]+'声';
    const target=s.expected[s.completed]?'月亮':'星星';
    if(wrong==null) return '刚才'+beat+'漏了'+target+'，下次早一点';
    return '刚才'+beat+'敲成了'+(wrong?'月亮':'星星')+'，该敲'+target;
  },
  outcome(ctx,p,s,hit,at=1,view={}) {
    if (hit && s.campaignPrecision) return encore(ctx,view?.reducedMotion?1:p,s);
    if (!hit && s.campaignPrecision && s.completed<s.length) return missedBell(ctx,view.reducedMotion?1:p,s);
    s.expected.forEach((mark,i)=>{
      const x=120+i*120;
      const t=Math.min(1,Math.max(0,(p-i*0.4)/0.6));
      const swing=10*(1-t)*Math.sin(t*4*Math.PI);
      bell(ctx,x+swing,mark,p>=i*0.4);
      (i<s.completed?tick:cross)(ctx,x,74);
    });
  },
  demo: s => s.expected.map((v,i)=>middleOf(s,i*s.choices+sequenceOption(s,i,v),s.length*s.choices)),
  hint(p,s) {
    if(p<s.reveal) return '记第'+'一二三'[Math.min(s.length-1,Math.floor(p*s.length/s.reveal))]+'声';
    if(p<s.open) return '白铃图案对就点';
    if(s.completed===s.length) return s.length===3?'三声都敲对了':'两声都敲对了';
    if(scan(p,s,s.length*s.choices)<s.completed*s.choices)
      return '对了，等第'+'一二三'[s.completed]+'轮';
    return '第'+'一二三'[s.completed]+'声，一样就点';
  },
  draw(ctx,p,s,view={}) {
    if(p<s.reveal) {
      const age=p*s.length/s.reveal, beat=Math.min(s.length-1,Math.floor(age));
      soloBell(ctx,s.expected[beat],beat,false,false,view.reducedMotion?0:Math.max(0,1-2*(age-beat)));
      return;
    }
    const cells=s.length*s.choices, cell=scan(p,s,cells);
    if(cell<0) return soloBell(ctx,null,-1,false,false);
    if(s.completed>0 && s.completed<s.length && cell<s.completed*s.choices) {
      const start=s.lastStrike??s.firstStrike??s.open, next=s.open+(1-s.open)*s.completed/s.length;
      const t=Math.max(0,Math.min(1,(p-start)/(next-start)));
      conductor(ctx,t,false,view.reducedMotion);
      return;
    }
    if(s.completed===s.length) return tick(ctx,172,42);
    const beat=Math.floor(cell/s.choices);
    if(beat>s.completed) return soloBell(ctx,null,-1,false,false);
    // Keep decoys equally plausible until assistance is earned.
    const mark=sequenceOption(s,beat,cell%s.choices);
    const lit=!view.coaching || mark===s.expected[s.completed];
    const offset=lit && s.campaignPrecision?beatOffset(p,s,cells):null;
    if(!lit && s.campaignPrecision) {
      soloBell(ctx,mark,-1,false,false);
      for(const d of [-1,1]) for(let i=0;i<=beat;i++) rect(ctx,170+d*(32+10*i),39,4,4,grey);
      return;
    }
    soloBell(ctx,mark,beat,lit,offset!=null && onBeat(offset),null,offset,view.reducedMotion);
  },
};

export const artC = { 'iq-01':findCrown, 'iq-04':badge, 'iq-02':lamps, 'iq-03':bells };
