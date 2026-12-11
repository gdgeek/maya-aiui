// Week one's opening scenes share timing helpers with the input rules.
import { bright, middle, quiet, rect, box, circle, path, drawMark } from './catalog-art.js';
import { postSky, printTicket, postalEdges, travellingMoon, airMail } from './moon-post-art.js';
import { nextSky } from './night-shift.js';
import { stampHalfWidth, alignsWithStamp as moonReady } from './moon-mail.js';

const dark = '#080808';
const difficulty = state => Math.max(0, Math.min(1, state.difficulty || 0));

function polygon(ctx, ink, points) {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fill();
}

function disk(ctx, x, y, radius, ink) {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function check(ctx, x, y, ink = bright) {
  path(ctx, ink, 4, [x - 10, y, x - 3, y + 7, x + 11, y - 8]);
}

function cross(ctx, x, y, ink = bright) {
  path(ctx, ink, 4, [x - 8, y - 8, x + 8, y + 8]);
  path(ctx, ink, 4, [x + 8, y - 8, x - 8, y + 8]);
}

function sparkle(ctx, x, y, ink = middle) {
  polygon(ctx, ink, [x, y - 7, x + 2, y - 2, x + 6, y, x + 2, y + 2,
    x, y + 7, x - 2, y + 2, x - 6, y, x - 2, y - 2]);
}

function down(ctx, x, y) {
  path(ctx, bright, 3, [x, y - 9, x, y + 2]);
  path(ctx, bright, 3, [x - 6, y - 3, x, y + 3, x + 6, y - 3]);
}

function smile(ctx, x, y, ink = dark) {
  rect(ctx, x - 8, y - 4, 3, 5, ink);
  rect(ctx, x + 5, y - 4, 3, 5, ink);
  path(ctx, ink, 2, [x - 4, y + 3, x, y + 6, x + 4, y + 3]);
}

function crescent(ctx, x, y, ink=bright) {
  disk(ctx, x, y, 17, ink);
  disk(ctx, x + 10, y - 6, 15, dark);
  rect(ctx, x - 11, y - 3, 3, 4, dark);
  path(ctx, dark, 2, [x - 10, y + 5, x - 7, y + 7, x - 4, y + 5]);
}

function envelope(ctx, x, half, open, ink) {
  if (open) {
    path(ctx, middle, 2, [x - half, 52, x, 40, x + half, 52]);
    rect(ctx, x - half, 51, half * 2, 3, ink);
  }
  box(ctx, x - half, 52, half * 2, 25, ink, 3);
  path(ctx, ink, 2, [x - half, 52, x, 69, x + half, 52]);
  path(ctx, middle, 2, [x - half, 77, x - 13, 64]);
  path(ctx, middle, 2, [x + half, 77, x + 13, 64]);
}

const starRadius=.041;
const mailPrecise = (p,s) => Math.abs(p-s.center)<=starRadius;

const plainMoon = {
  // The ranked version retains its original one-way illustration.
  hint: (p, s) => moonReady(p,s) ? '现在能寄，正中更准！' :
    p > s.center ? '错过信封了，下次早点' : '等月牙飞到信封上方',
  draw(ctx, p, s) {
    const x = 33 + 278 * p;
    const target = 33 + 278 * s.center;
    const ready = moonReady(p, s);
    envelope(ctx, target, 278 * stampHalfWidth(s), true, ready ? bright : middle);
    crescent(ctx, x, 21);
    path(ctx, middle, 2, [Math.max(2, x - 46), 20, x - 22, 20]);
    path(ctx, quiet, 2, [Math.max(3, x - 37), 28, x - 20, 28]);
    if (ready) {
      down(ctx, x, 44);
      if (mailPrecise(p,s)) sparkle(ctx, target, 66, bright);
      sparkle(ctx, target + 57, 57, bright);
      sparkle(ctx, target - 57, 67, bright);
    } else if (x < target) {
      path(ctx, middle, 3, [x + 24, 15, x + 31, 21, x + 24, 27]);
    }
  },
  outcome(ctx, p, s, hit) {
    const x = 33 + 278 * s.center;
    if (!hit) {
      envelope(ctx, x, 39, true, quiet);
      crescent(ctx, x + 65, 22 + p * 36);
      cross(ctx, x - 64, 44);
      return;
    }
    const sent = Math.max(0, (p - 0.35) / 0.65);
    const mailX = x + sent * Math.min(71, 302 - x);
    envelope(ctx, mailX, 39, p < 0.35, bright);
    if (p < 0.35) crescent(ctx, x, 20 + p * 80);
    else {
      rect(ctx, mailX + 24, 55, 10, 8, bright);
      path(ctx, middle, 3, [mailX - 69, 60, mailX - 44, 60]);
      check(ctx, mailX, 25);
    }
  },
};

// The opening envelope is as wide as the actual catch window. Mirroring
// the whole route keeps left and right arrivals equally forgiving.
function mailX(s,p) {
  // Ease only the distant ends of the flight to keep the moon on screen.
  const dx=278*(p-s.center), excess=Math.max(0,Math.abs(dx)-110);
  return 172+s.mailSide*(excess ? Math.sign(dx)*(110+excess/(1+excess/35)) : dx);
}
function mailFace(c,x,half,open,look,seal) {
  const ink=open || seal ? bright : middle;
  if(open) {
    for(const d of [-1,1]) path(c,bright,3,[x+d*half,51,x+d*17,42]);
    path(c,bright,3,[x-half,51,x+half,51]);
  }
  rect(c,x-half,52,half*2,25,dark);
  box(c,x-half,52,half*2,25,ink,3);
  path(c,ink,2,[x-half,52,x-12,68,x+12,68,x+half,52]);
  if(seal) {
    circle(c,x,66,10,bright,2);
    rect(c,x-8,60,16,10,dark);
    if(seal==='star') sparkle(c,x,66,bright);
    else {
      disk(c,x,66,6,bright);
      disk(c,x+3,64,5,dark);
    }
    return;
  }
  for(const d of [-1,1]) {
    const eye=x+d*14;
    rect(c,eye-2+look*3,55,4,6,ink);
  }
  if(!open) path(c,ink,2,[x-5,62,x+5,62]);
}

function orderEnvelope(c,half,ready,exact,waiting,look=0,phase=0) {
  const ink=ready?dark:bright;
  rect(c,172-half,44,2*half,36,ready?bright:dark);
  box(c,172-half,44,2*half,36,bright,2);
  postalEdges(c,172,half,44,80,ready);
  for(const d of [-1,1]) {
    path(c,ready?dark:middle,2,[172+d*half,45,172+d*17,61]);
    if(!ready && !waiting) {
      const x=172+d*10;
      if(look) rect(c,x+look*3-2,58,4,7,bright);
      else path(c,bright,3,[x-4,61,x,63,x+4,61]);
    }
  }
  if(waiting) for(const x of [165,175]) rect(c,x,56,5,14,bright);
  else if(exact) polygon(c,ink,[172,48,176,58,186,62,176,66,172,76,168,66,158,62,168,58]);
  else if(ready) {
    // Spread towards the star, then shrink to a short arrow. A late
    // glance can still tell that the optional centre has passed.
    const r=phase>0?10-4*phase:15+4*phase;
    const y=phase>0?60-3*phase:62;
    polygon(c,ink,[169,51,175,51,175,y,172+r,y,172,y+r,172-r,y,169,y]);
  }
  else path(c,middle,2,[169,69,175,69]);
}

// The first work order slips into the same envelope used in play.
export function drawMailOrder(c,p,printing) {
  printTicket(c,p,printing);
  if(printing) return;
  orderEnvelope(c,278*.163,false,false,false);
}

function mailApproach(c,p,s,view,lesson=false) {
  const ready=moonReady(p,s), age=(p-s.earlyAt)*(view?.duration||s.duration||5200);
  const half=stampHalfWidth(s), delta=p-s.center;
  const look=delta<0 && delta>=-half-.12 ? -s.mailSide : 0;
  const travel=view?.reducedMotion ? .5 : (Math.abs(delta)-starRadius)/(half-starRadius);
  postSky(c);
  orderEnvelope(c,278*half,ready,ready && mailPrecise(p,s),
    !lesson && !ready && s.earlyAt!=null && age>=0 && age<470,look,delta<0?-travel:travel);
  // Keep the moving moon dimmer than the fixed tap signal.
  travellingMoon(c,mailX(s,p),21,s.mailSide);
}

function mailResult(c,t,s,hit,at,view) {
  const d=s.mailSide, target=172, half=278*stampHalfWidth(s);
  if(!hit) {
    // Hold the actual miss, then show the first ordinary catch in the
    // same envelope before retry unlocks. Never replay a premature press.
    const entry=s.center-stampHalfWidth(s);
    const replay=entry-.055+.09*Math.min(1,(t-.24)/.40);
    mailApproach(c,t<.24?at:replay,s,view,t>=.24);
    if(!view?.resultMarked) cross(c,12,12);
    return;
  }
  // Catch the moon where it was tapped, then fold it into the letter.
  if(t<.08) return mailApproach(c,at,s);
  const drop=Math.min(1,t/.40), fly=Math.max(0,(t-.40)/.60);
  const x=target+d*55*fly*fly;
  postSky(c);
  if(t<.40) {
    const from=mailX(s,at);
    travellingMoon(c,from+(target-from)*drop,21+44*drop*drop,d,true);
    // Keep the envelope edges fixed as it opens. The front then folds
    // over the falling moon, settling at the smaller sealed height.
    const scale=1+.44*(1-drop);
    c.save();
    c.translate(0,77+3*(1-drop)-77*scale);
    c.scale(1,scale);
    mailFace(c,x,half,true,(from-target)/half*(1-drop));
    c.restore();
    return;
  }
  airMail(c,x,half,d,fly);
  mailFace(c,x,half,false,0,mailPrecise(at,s)?'star':'moon');
  postalEdges(c,x,half,52,77,false);
}

const rankedMail='月牙飞到信封上方，点一下寄出';
const moon = {
  guideRadius:starRadius,
  sprintPrompt:rankedMail,
  instruction:s=>s?.mailSide?'信封变白，点一下寄月牙':rankedMail,
  missed: (p,s) => p>s.center && !moonReady(p,s),
  review: (p,s) => p<s.center ? '再晚一点，等黑星再寄' : '再早一点，黑星一亮就寄',
  demo: s => [s.center],
  sprintTip:'信封口亮起来，再点一下。',
  create(s,random) {
    return {...s,center:.35+(s.center-.40)*(.30/.22),mailSide:random()<.5?1:-1,earlyAt:null};
  },
  replayVariant:s=>s.mailSide,
  precisionTip:'黑星出现时寄',
  perfect:mailPrecise,
  lessonSteps:s=>[(s.mailSide>0?'月牙从左边来。':'月牙从右边来。')+'信封变白就能点，出现黑星时最准。'],
  hint(p,s) {
    if(!s.mailSide) return plainMoon.hint(p,s);
    if(moonReady(p,s)) return mailPrecise(p,s)?'黑星，点一下！':'点一下，寄！';
    if(p>s.center) return '下次变白就点';
    return s.earlyAt!=null?'还能寄，等信封变白':'等信封变白';
  },
  retryHint:()=>'下次信封一变白就点',
  draw(c,p,s,view) {
    if(!s.mailSide) return plainMoon.draw(c,p,s);
    mailApproach(c,p,s,view);
  },
  outcome(c,p,s,hit,at=s.center,view) {
    if(!s.mailSide) return plainMoon.outcome(c,p,s,hit);
    mailResult(c,view?.reducedMotion?1:Math.min(1,Math.max(0,p)),s,hit,at,view);
  },
};

function sky(ctx, night) {
  if (night) {
    crescent(ctx, 73, 38);
    sparkle(ctx, 96, 23);
    sparkle(ctx, 102, 48);
    return;
  }
  disk(ctx, 78, 38, 16, bright);
  smile(ctx, 78, 38);
  for (let i = 0; i < 8; i++) {
    const dx = Math.cos(i * Math.PI / 4), dy = Math.sin(i * Math.PI / 4);
    path(ctx, bright, 3, [78 + dx * 21, 38 + dy * 21, 78 + dx * 28, 38 + dy * 28]);
  }
}

function lamp(ctx, covered, t=1) {
  path(ctx, middle, 5, [222, 75, 222, 16, 214, 9, 172, 9, 172, 21]);
  rect(ctx, 205, 74, 34, 4);
  polygon(ctx, bright, [143, 39, 153, 20, 191, 20, 201, 39, 195, 52, 149, 52]);
  if (t<1) {
    const blink=Math.sin(Math.PI*t);
    for(const x of [162,182]) {
      if(covered || t<.28) path(ctx,dark,2,[x-4,32,x,34,x+4,32]);
      else rect(ctx,x-2,30,4,5+2*blink,dark);
    }
    if(covered) circle(ctx,172,39,2+blink,dark,2);
    else path(ctx,dark,2,[166,38,172,41+3*blink,178,38]);
  } else if (covered) {
    for (const x of [162, 182]) path(ctx, dark, 2, [x - 4, 32, x, 34, x + 4, 32]);
  } else smile(ctx, 172, 36);
  quilt(ctx,covered,t);
}

function quilt(ctx,covered,t) {
  const rise=1-(1-t)**2;
  const wrap=covered?rise:1-rise;
  if(wrap>0) {
    const top=73-31*wrap, hem=2+6*wrap;
    const flutter=4*Math.sin(Math.PI*t*2)*(1-t);
    polygon(ctx, middle, [138,top+flutter,206,top-flutter,206,73,138,73]);
    for (let i = 0; i < 5; i++) {
      const x = 141 + 13 * i;
      rect(ctx,x,73-21*wrap,6,6*wrap,quiet);
      rect(ctx,x+5,73-12*wrap,6,6*wrap,quiet);
      rect(ctx,x,73,3,4*wrap,bright);
    }
    if(t===1) rect(ctx,136,40,72,8,bright);
    else polygon(ctx,bright,[136,top-2+flutter,208,top-2-flutter,
      208,top-2+hem-flutter,136,top-2+hem+flutter]);
  } else {
    for (const dx of [-1, 0, 1]) path(ctx, bright, 3, [172 + 14 * dx, 58, 172 + 25 * dx, 72]);
  }
}

const skyAction = night => night?'月亮出来，点一下盖被':'太阳出来，点一下掀被';
const waitingTap = (p,s) => s.waitTapAt!=null && p>=s.waitTapAt && p-s.waitTapAt<.09;
function blanketArrow(ctx,night,shift=0) {
  const dy=night?1:-1, y=45+dy*shift;
  path(ctx,bright,3,[121,y-11*dy,121,y+11*dy]);
  path(ctx,bright,3,[114,y+4*dy,121,y+11*dy,128,y+4*dy]);
}

// A cast-iron street lamp bends down like a bedside reading light.
// Keep the metal below the shade's contrast, including its little rivet.
function lampStand(c) {
  path(c,quiet,4,[172,12,172,9,178,5,204,5,216,9,223,17,226,29,226,73]);
  path(c,middle,2,[180,4,205,4,214,7,220,12]);
  path(c,quiet,3,[205,7,221,26,226,26]);
  disk(c,226,29,6,middle);
  disk(c,226,29,2.5,dark);
  polygon(c,quiet,[221,76,222,61,230,61,231,76,238,76,240,80,212,80,214,76]);
  rect(c,220,58,12,3,middle);
  rect(c,223,65,2,9,middle);
  rect(c,165,8,14,4,middle);
}

// The shade itself pulls the quilt to its chin. On the reverse beat
// the same mittens stretch out to greet the letter in the light.
function tuckLamp(c,covered,t) {
  const ease=1-(1-t)**3, wrap=covered?ease:1-ease;
  const toss=Math.sin(Math.PI*t), y=77-34*wrap-6*toss;
  const tilt=(covered?5:-5)*toss;
  if(wrap>.025) {
    // Fold the cuff flat as it drops to the foot of the bed.
    const fold=Math.min(1,(80-y)/13);
    polygon(c,middle,[134,y+tilt,210,y-tilt,207,73,200,78,144,78,137,73]);
    // A single thread catches the light on each quilted diamond.
    if(y<56) {
      for(const x of [146,172,198]) {
        polygon(c,quiet,[x,56,x+10,65,x,74,x-10,65]);
        path(c,bright,1.5,[x-8,65,x,58,x+4,62]);
        rect(c,x-2,63,4,4,dark);
      }
    }
    for(const x of [145,158,171,184,197]) rect(c,x,77,3,4*wrap,middle);
    polygon(c,bright,[131,y+tilt,153,y+fold,172,y+3*fold,191,y+fold,213,y-tilt,
      212,y+8*fold-tilt,172,y+12*fold,132,y+8*fold+tilt]);
    path(c,quiet,2,[135,y+9*fold+tilt,172,y+13*fold,209,y+9*fold-tilt]);
  } else {
    // Leave the centre of the beam clear for the returning envelope.
    for(const d of [-1,1]) {
      path(c,quiet,2,[172+d*19,58,172+d*29,76]);
      path(c,quiet,2,[172+d*25,56,172+d*32,66]);
    }
  }
  for(const d of [-1,1]) {
    const x=172+d*(41-14*wrap), hand=(1-wrap)*(31-10*toss)+wrap*(y+2-d*tilt*.65);
    if(wrap<.98) path(c,middle,3,[172+d*29,43,x+d*1,hand+10,x,hand]);
    // The black piping keeps the thumbs readable over the white cuff.
    const glove=[x-5,hand+2,x-5,hand-3,x-2,hand-6,x+3,hand-6,
      x+5,hand-3,x+5,hand+2,x+2,hand+5,x-2,hand+5,x-5,hand+2];
    polygon(c,bright,glove);
    path(c,dark,2,glove);
    path(c,dark,1.5,[x+d,hand+4,x+d,hand]);
  }
}

// The same spot shows sleep, wakefulness and the next playable cue.
// Only a lit shade asks for input. Keep its symbol above the moving quilt.
function signalLamp(c,covered,t,night,lead=0,flinch=false) {
  lampStand(c);
  const shade=[140,39,145,30,150,14,157,11,187,11,194,14,199,30,204,39,
    204,45,198,49,187,47,179,51,165,51,157,47,146,49,140,45,140,39];
  if(night==null) {
    polygon(c,dark,shade);
    path(c,middle,3,shade);
    for(const d of [-1,1]) {
      path(c,quiet,2,[172+d*14,14,172+d*24,39]);
      path(c,middle,2,[172+d*17,31,172+d*14,34]);
      path(c,middle,2,[172+d*20,33,172+d*17,36]);
    }
    if(flinch) {
      // An early touch gets a face, never the white "tap" fill.
      for(const d of [-1,1]) path(c,bright,3,[172+d*13,22,172+d*6,26,172+d*13,30]);
      rect(c,168,34,8,2,bright);
    } else if(lead>0) {
      // Before dawn the sleeper peeks out. Before dusk the day shift
      // yawns. Keep both expressions above the raised hem.
      const h=covered?2+7*lead:6-4*lead;
      for(const x of [163,181]) rect(c,x-2,27-h,5,h,bright);
      if(covered) path(c,bright,2,[167,31,172,33+2*lead,177,31]);
      else circle(c,172,34,2+3*lead,bright,2);
    } else if(covered) {
      for(const x of [162,182]) path(c,bright,2.5,[x-5,24,x-3,27,x+3,27,x+5,24]);
      circle(c,172,34,2,bright,2);
    } else {
      for(const x of [162,182]) rect(c,x-2,21,5,8,bright);
      path(c,bright,3,[165,33,172,37,179,33]);
    }
  } else {
    polygon(c,bright,shade);
    for(const d of [-1,1]) path(c,quiet,2,[172+d*17,14,172+d*27,40]);
    if(night) {
      disk(c,172,25,11,dark);
      disk(c,178,21,9,bright);
      sparkle(c,187,26,dark);
    } else {
      disk(c,172,25,7,dark);
      for(let i=0;i<8;i++) {
        const dx=Math.cos(i*Math.PI/4),dy=Math.sin(i*Math.PI/4);
        path(c,dark,2,[172+10*dx,25+10*dy,172+13*dx,25+13*dy]);
      }
    }
  }
  tuckLamp(c,covered,t);
}

// The lamp clocks off. The quilt's turned cuff becomes a matching
// nightcap, with the pompom falling a beat behind the point.
function lampNightcap(c,t) {
  if(t<=.34) return;
  const u=Math.min(1,(t-.34)/.44), drop=1-(1-u)**3;
  const x=151-22*drop,y=10+17*drop*drop+3*Math.sin(u*Math.PI*2);
  const hat=[149,13,154,6,165,2,179,3,191,12,149,13];
  polygon(c,dark,hat);
  path(c,bright,2,hat);
  const tip=[160,4,x+6,5+4*drop,x,y,151,12,160,4];
  polygon(c,quiet,tip);
  path(c,middle,2,tip);
  path(c,bright,3,[151,13,172,11,193,13]);
  disk(c,x,y,4,bright);
}

// Yesterday's letter arrives once both changes are complete.
function bedsideMail(c,s,t=0) {
  if(!s.blanketGap || (s.postmark!=='star' && s.postmark!=='moon')) return;
  if(t<=.18) return;
  // Unfold the stamp directly below the face. At night it settles back
  // into the quilt. In daylight it opens its wings in the lamp beam.
  const u=Math.min(1,(t-.18)/.6), land=Math.max(0,(t-.78)/.22);
  const size=(.28+.5*(1-(1-u)**2))+(s.covered?-.10:.14)*land;
  c.save();
  c.translate(172,61+10*(1-u)-5*Math.sin(Math.PI*u));
  c.scale(size,size);
  const wing=Math.min(1,4*u)*(s.covered?1-land:1);
  for(const d of [-1,1]) {
    if(wing>0) {
      const flap=wing*(13+6*Math.sin(4*Math.PI*t));
      const edge=[22*d,1,(22+16*wing)*d,-flap,(22+14*wing)*d,1,
        (22+19*wing)*d,-1,(22+10*wing)*d,8,22*d,8];
      path(c,dark,6,edge);
      path(c,bright,3,edge);
    }
    if(s.covered && land>.5) {
      for(let y=-11;y<=10;y+=7) rect(c,26*d-1,y,3,4,dark);
    }
  }
  c.translate(0,-66);
  mailFace(c,0,22,false,0,s.postmark);
  c.restore();
}

const rankedBlanket='太阳出来掀被，月亮出来盖被';
const blanket = {
  sprintPrompt:rankedBlanket,
  sprintTip:'天色每变一次点一下。右边打勾就停手，下一次箭头出现再点。',
  instruction:s=>s.blanketGap?'灯亮一次，点一次':rankedBlanket,
  create(s,random) {
    return {...s,blanketGap:[.125,.19,.255][Math.floor(random()*3)],changedAt:null,waitTapAt:null};
  },
  replayVariant:s=>s.blanketGap,
  lessonSteps:s=>[skyAction(s.needsBlanket[0])+'。','等灯再亮。'+skyAction(s.needsBlanket[1])+'。'],
  missed: (p,s) => !s.completed && p>=s.phaseStarts[1],
  retryHint: s => s.blanketGap ?
    '漏了'+(s.completed?'第二':'第一')+'下，灯亮就点' :
    s.completed ? '换天了，再点一次换被子。' : '第一次天亮或天黑就点，别等第二次。',
  demo(s) {
    if(!s.blanketGap) return s.phaseStarts.map(start=>start+.14);
    const first=s.phaseStarts[0]+.09;
    return [first,nextSky(first,s)+.09];
  },
  hint(p, s) {
    if (s.completed === 2) return '路灯作息正常';
    if(s.blanketGap) {
      if(p>=s.phaseStarts[s.completed]) return s.needsBlanket[s.completed]?'点一下盖被':'点一下掀被';
      if(waitingTap(p,s)) return s.completed?'换好了，等灯再亮':'还没到，等灯亮';
      return s.completed?'等灯再亮':'等灯罩变白';
    }
    if (p < s.phaseStarts[s.completed]) return '等太阳或月亮出现';
    return s.needsBlanket[s.completed] ? '月亮出来了，点一下盖被' : '太阳出来了，点一下掀被';
  },
  draw(ctx, p, s,view) {
    const period = p >= s.phaseStarts[1] ? 1 : p >= s.phaseStarts[0] ? 0 : -1;
    // A last-instant first tap can leave less than one cloth animation.
    // Settle before showing the opposite cue so both poses agree.
    const t=s.changedAt==null || view?.reducedMotion || period===s.completed
      ? 1 : Math.max(0,Math.min(1,(p-s.changedAt)*(view?.duration||s.duration)/360));
    if(s.blanketGap) {
      const ms=view?.duration || s.duration;
      const left=(s.phaseStarts[s.completed]-p)*ms;
      const lead=left>0 && left<300 ? (view?.reducedMotion?1:1-left/300) : 0;
      const flinch=s.waitTapAt!=null && p>=s.waitTapAt && (p-s.waitTapAt)*ms<160;
      // Two lit frames can be adjacent after a late first touch. Give
      // the second shade a distinct silhouette even if the dark frame
      // never reached the display. Keep the original tap window.
      if(period===1 && s.completed===1 && s.changedAt!=null && (s.phaseStarts[1]-s.changedAt)*ms<360) {
        for(const d of [-1,1]) {
          path(ctx,bright,4,[172+d*30,20,172+d*39,12]);
          path(ctx,bright,4,[172+d*35,32,172+d*45,32]);
        }
      }
      return signalLamp(ctx,s.covered,t,period===s.completed?s.needsBlanket[period]:null,lead,flinch);
    }
    lamp(ctx,s.covered,t);
    if (period >= 0) sky(ctx, s.needsBlanket[period]);
    if (period === s.completed) blanketArrow(ctx,s.needsBlanket[period]);
    for (let i = 0; i < 2; i++) {
      const x = 265 + i * 35;
      circle(ctx, x, 42, 14, i === period || i < s.completed ? bright : quiet);
      if (i < s.completed) check(ctx, x, 42);
      else if (i === s.completed && p < s.phaseStarts[i]) {
        const t = p / s.phaseStarts[i] * Math.PI * 2;
        path(ctx, middle, 2, [x,42,x+9*Math.sin(t),42-9*Math.cos(t)]);
      }
    }
  },
  outcome(ctx, p, s, hit,at,view) {
    if(s.blanketGap) {
      const t=view?.reducedMotion?1:Math.min(1,Math.max(0,p));
      if(!hit) {
        // Replay the same anticipation and hold the missed light before
        // retry becomes available. The next round can reverse day and night.
        if(t<.46) signalLamp(ctx,s.covered,1,null,t/.46);
        else blanket.draw(ctx,s.phaseStarts[s.completed]??1,s,view);
        if(!view?.resultMarked) cross(ctx,238,30);
        return;
      }
      signalLamp(ctx,s.covered,Math.min(1,t*2),null);
      bedsideMail(ctx,s,t);
      if(s.covered) {
        lampNightcap(ctx,t);
        if(t>.48) {
          const x=201+4*t,y=27-10*t;
          path(ctx,bright,2,[x,y,x+9,y,x,y+9,x+9,y+9]);
        }
      }
      return;
    }
    sky(ctx, hit ? s.covered : !s.covered);
    lamp(ctx, s.covered);
    if (!hit) return cross(ctx, 275, 41);
    check(ctx, 289, 48);
    // Snores float up at night. The day shift punches in with a tiny clock.
    if (s.covered) {
      for (let i=0;i<2;i++) {
        const x=233+13*p+i*18, y=41-14*p-i*15;
        path(ctx,bright,2,[x,y,x+10,y,x,y+10,x+10,y+10]);
      }
    } else {
      circle(ctx,251,42,15,bright,2);
      const angle=p*Math.PI*2;
      path(ctx,bright,2,[244,42,251,42,251+11*Math.sin(angle),42-11*Math.cos(angle)]);
      for (const d of [-1,1]) path(ctx,middle,3,[251+d*8,26,251+d*15,31]);
    }
  },
};

const bubbleEnd=(start,s)=>start+s.pulseWidth-difficulty(s)*.035;
const starBeat=.075;
function bubbleAt(p, s) {
  return s.pulses.findIndex(start => p >= start && p <= bubbleEnd(start,s));
}

// Teach the same tell on the harmless first hiccup. The lid only tilts
// during this final intake, never during the longer breath in between.
const intake = .095;
function kettleLid(ctx,p,s,y,ink,salute) {
  const next = s.pulses.find(start => start>p);
  const wind = next == null ? 0 : Math.max(0,1-(next-p)/intake);
  // The enamel lid doubles as a bowler. It tips in greeting after
  // the bubbles land, using the same hinge that warned of each hiccup.
  const lift = 14*wind+9*salute;
  const brim=19+y;
  path(ctx,ink,4,[111,brim,154,brim-lift]);
  const hat=[118,0,120,-9,125,-13,139,-13,145,-9,147,0];
  for(let i=0;i<hat.length;i+=2) hat[i+1]+=brim-(hat[i]-111)*lift/43;
  polygon(ctx,ink,hat);
  path(ctx,dark,2,[119,brim-4-8*lift/43,146,brim-4-35*lift/43]);
  if (wind>.32) {
    const h = 19+y-lift;
    path(ctx,middle,2,[160,h,168,h-4]);
    path(ctx,middle,2,[161,h+5,171,h+6]);
  }
  return wind;
}

function puffCheeks(ctx,y,pressure) {
  for (const d of [-1,1]) {
    const eye = 135+d*9;
    path(ctx,dark,3,[eye+d*4,40+y,eye,43+y,eye+d*4,45+y]);
    circle(ctx,135+d*(14+pressure*3),53+y,3+pressure*3,dark,2);
  }
  path(ctx,dark,3,[131,53+y,139,53+y]);
}

// Both pops occupy the same spot above the spout. The number of dots
// distinguishes the beats even without sound or a change in brightness.
function spit(ctx,x,y,second,star,remaining=0) {
  if(second) {
    disk(ctx,x,y,20,bright);
    path(ctx,dark,2,[x-13,y-8,x-9,y-13,x-5,y-15]);
    for(const d of [-1,1]) disk(ctx,x+11*d,y,3,dark);
    if(star) sparkle(ctx,x,y,dark);
    else {
      // The bubble purses its lips as it runs out of breath. Keep its
      // white face and both dots intact through the last playable frame.
      const half=2+Math.round(8*remaining);
      rect(ctx,x-half,y+7,half*2,4,dark);
    }
  } else {
    circle(ctx,x,y,19,middle,3);
    path(ctx,middle,3,[x-12,y-7,x-8,y-11,x-5,y-12]);
    disk(ctx,x,y,3,bright);
  }
}

function kettleMiss(ctx,t,s,at,marked) {
  const second=s.pulses[1];
  // Hold a rush or the final pursed lips, then replay the intake and
  // the actual opening. Keep both faces over the spout.
  if(t<.30) {
    kettle.draw(ctx,at,s);
    if(at>second) spit(ctx,172,26,true,false);
  } else {
    const from=at>second ? second-intake : Math.max(at,second-intake);
    kettle.draw(ctx,second-(second-from)*unit((.66-t)/.36),s);
  }
  if(!marked) cross(ctx,172,58);
}

// The second hiccup leaves a different disguise according to how long the
// kettle held its breath.
function bubbleDisguise(ctx,p,s,precise) {
  const t=unit((p-.2)/.65), grow=unit((p-.36)/.48);
  // Lift the face above the foam as it grows.
  const eyes=48-8*t;
  rect(ctx,119,33,33,25,bright);
  // The barber winks as his hat tips. The bespectacled version
  // holds the wink behind the lens and catches a sliver of light.
  for (const d of [-1,1]) {
    const x=135+d*(7+4*t);
    if(d>0 && p>.68 && (p<.83 || s.breathBeat===1))
      path(ctx,dark,2,[x-4,eyes+2,x,eyes-1,x+4,eyes+2]);
    else rect(ctx,x-1,eyes-2,3,5,dark);
  }
  path(ctx,dark,2,[131,eyes+5,135,eyes+8,139,eyes+5]);
  if (s.breathBeat===2 && grow>0) {
    // A whole beard of foam spills down over the bottom of the pot.
    for (const [dx,dy,r] of [[-14,5,8],[14,5,8],[-7,11,8],[7,11,8],[0,17,7],[0,4,10]]) {
      const x=135+dx*grow, y=64+dy*grow+2*bounce(grow), size=r*grow;
      disk(ctx,x,y,size+1.5,dark);
      disk(ctx,x,y,size,bright);
      if (size>4) disk(ctx,x-size*.35,y-size*.28,1.5,dark);
    }
  }
  for (const d of [-1,1]) {
    const x=135+d*(9+8*(1-t)), y=60-5*bounce(t);
    disk(ctx,x,y,2+4*t,bright);
    circle(ctx,x,y,2+4*t,dark,2);
    disk(ctx,x+d*8,y-2,1+2*t,bright);
    circle(ctx,x+d*8,y-2,1+2*t,dark,1.5);
    if (s.breathBeat===0 && grow>0) {
      // The quick puff twirls the tips all the way out past the cheeks.
      const end=x+d*(9+18*grow), lift=y-2-9*grow-4*bounce(grow);
      const curl=[x+d*10,y,end-d*10*grow,y+4*grow,end-d*4*grow,y+2*grow,end,lift+4];
      path(ctx,dark,6,curl);
      path(ctx,bright,2,curl);
      disk(ctx,end,lift,6*grow+2,dark);
      circle(ctx,end,lift,6*grow,bright,2);
      disk(ctx,end,lift,2*grow,bright);
    } else if (s.breathBeat===1 && grow>0) {
      // Two bubbles rise to the eyes and join into round spectacles.
      const lens=135+d*11, top=57-17*grow-3*bounce(grow);
      circle(ctx,lens,top,9*grow,dark,2.5);
      path(ctx,dark,2,[lens+d*9*grow,top,lens+d*15*grow,top-4*grow]);
      if (d===1 && grow>.85) path(ctx,dark,2,[131,top,139,top]);
      if (d<0 && grow>.82) path(ctx,dark,1.6,[lens-6,top-2,lens-3,top-5]);
    }
  }
  if (precise && p>=.48) {
    const shine=unit((p-.48)/.42);
    for (const d of [-1,1]) sparkle(ctx,133+d*(39+8*shine),21-6*bounce(shine),bright);
  }
}

// Broad facets, a rolled lip and a hollow handle survive the small
// display. Only the bubble gets white during play. The pot turns white
// when the customer has already pressed.
function enamel(ctx,y,ink,pressure) {
  const bulge=4*pressure;
  const body=[96,50,99-bulge,37,107,27,118,22,148,22,158,27,
    165,37,168+bulge,50,165+bulge,61,155,70,112,70,101-bulge,62];
  ctx.save();
  ctx.translate(0,y);
  path(ctx,ink,7,[108,36,92,27,81,27,73,35,73,45,79,54,91,60,104,60]);
  path(ctx,dark,2,[78,37,83,32,91,32]);
  polygon(ctx,ink,[157,42,174,38,188,24,196,32,186,49,175,57,158,61]);
  path(ctx,ink,4,[183,22,199,35]);
  path(ctx,dark,2,[183,30,192,37]);
  polygon(ctx,ink,body);
  // A narrow reflection follows the shoulder as the cheeks inflate.
  path(ctx,dark,3,[103-bulge,47,106-bulge,38,112,31,117,29]);
  rect(ctx,102-bulge,50,3,4,dark);
  path(ctx,dark,2,[107,62,113,66,154,66,161,60]);
  rect(ctx,110,72,46,3,ink);
  ctx.restore();
}

function pot(ctx,p,s,active,ink=bright,salute=0) {
  const holding = s.breath && active<0 && p>s.pulses[0] && p<s.pulses[1];
  const pressure = holding ? Math.max(0,(p-s.pulses[0]-s.pulseWidth)/(s.pulses[1]-s.pulses[0]-s.pulseWidth)) : 0;
  const y = active >= 0 ? 0 : 3+4*pressure;
  let wind = 0;
  if (s.breath) {
    wind=kettleLid(ctx,p,s,y,ink,salute);
    enamel(ctx,y,ink,Math.max(wind,pressure));
  } else {
    path(ctx, middle, 6, [107, 34 + y, 81, 30 + y, 75, 45 + y, 86, 61 + y, 108, 61 + y]);
    polygon(ctx, ink, [96, 65 + y, 103, 31 + y, 116, 22 + y, 151, 22 + y,
      164, 39 + y, 191, 27 + y, 196, 34 + y, 167, 58 + y, 163, 72 + y, 102, 72 + y]);
    const winding = s.pulses.some(start => p < start && p > start - 0.09);
    const lift = winding ? 5 * Math.abs(Math.sin(p * 85)) : 0;
    rect(ctx, 111, 17 + y - lift, 43, 4, middle);
    disk(ctx, 132, 12 + y - lift, 5, bright);
  }
  if (holding || wind) puffCheeks(ctx,y,Math.max(pressure,wind));
  else if (active < 0) smile(ctx, 135, 47 + y);
  else {
    for (const x of [126, 144]) path(ctx, dark, 3, [x - 4, 41, x, 44, x + 4, 41]);
    disk(ctx, 135, 54, 5, dark);
  }
  return wind;
}

function liveKettle(ctx,p,s,active) {
  ctx.save();
  ctx.translate(-14,12);
  ctx.scale(.86,.86);
  // Save the large white silhouette for the playable bubble.
  const wind=pot(ctx,p,s,active,middle);
  ctx.restore();
  const rescued=s.hiccupAt!=null && p>=s.hiccupAt && p<s.pulses[1];
  if(rescued) {
    // Replace the first dot in place. Even after the outline disappears
    // the bars stay at the next bubble, clear of the steam.
    if(active===0) circle(ctx,172,26,19,middle,3);
    for(const x of [165,175]) rect(ctx,x,18,4,16,bright);
  } else if(active>=0) {
    const start=s.pulses[1], end=bubbleEnd(start,s);
    // After a false start the entire second bubble is an ordinary hit.
    const ordinary=start+(s.hiccupAt==null?starBeat:0);
    spit(ctx,172,26,active===1,kettle.perfect(p,s),unit((end-p)/(end-ordinary)));
  }
  else if(wind>0) {
    // Steam, unlike the bubble, never closes into a circle.
    for(const d of [-1,1]) {
      const x=165+d*4;
      path(ctx,middle,2,[x,39,x+3,34-5*wind,x+2,31-10*wind]);
    }
  }
}

function popFoam(ctx,t,s,at) {
  // Split the actual bubble at the spout. Both halves land on the lip
  // before the foam grows into the disguise earned by this breath.
  if(t<=0) return liveKettle(ctx,at,s,1);
  const u=unit(t/.38), slide=u*u*(3-2*u), size=.86+.02*slide;
  const left=-14+62*slide, top=12-4*slide;
  ctx.save();
  ctx.translate(left,top);
  ctx.scale(size,size);
  if(u<1) pot(ctx,at,s,1,middle);
  else {
    pot(ctx,1,s,-1,bright,bounce((t-.42)/.48));
    bubbleDisguise(ctx,t,s,kettle.perfect(at,s));
  }
  ctx.restore();
  if(u<1) {
    for(const d of [-1,1]) {
      const x=172+(left+size*(135+13*d)-172)*slide+d*12*bounce(u);
      const y=26+(top+size*60-26)*slide-10*bounce(u);
      const r=18-15*u;
      disk(ctx,x,y,r+1,dark);
      disk(ctx,x,y,r,bright);
      if(u<.7) disk(ctx,x+d*r*.45,y,Math.max(1,r*.16),dark);
    }
  }
  // Set the lamp down beyond the rolled lip. Leave a clear gap even
  // for the widest curls. The lamp wakes as the hat tips.
  if(s.nightShift!=null && t>.38) {
    const rise=unit((t-.38)/.29), scale=.62*rise;
    ctx.save();
    ctx.translate(249-172*scale,77-78*scale-5*bounce(rise));
    ctx.scale(scale,scale);
    lamp(ctx,s.nightShift && t<.69);
    ctx.restore();
  }
}

const kettle = {
  create(s,random) {
    // Even at the widest tolerance the quick window closes before the
    // slow one opens. Keep the shared tap, sound and precision clocks.
    if (s.target!==1 || s.pulses.length!==2) return s;
    const beat = Math.min(2,Math.floor(random()*3));
    const second = .46+.12*beat+.025*random();
    return {...s,pulses:[s.pulses[0],second],breath:true,breathBeat:beat};
  },
  replayVariant: s => s.breathBeat,
  missed: (p,s) => p>s.pulses[s.target] && bubbleAt(p,s)!==s.target,
  sprintPrompt:'放过第一颗泡泡，第二颗冒出来就点',
  sprintTip:'第一颗泡泡消失后，等下一颗从壶嘴冒出来。',
  instruction:s=>s.breath?'第一颗等，第二颗点':'放过第一颗泡泡，第二颗冒出来就点',
  retryHint: (s,p) => p<s.pulses[0] ? '太早了，等白泡再点' :
    bubbleAt(p,s)===0 ? '第一颗等，第二颗点' :
    p<=s.pulses[1]-intake ? '还在憋气，等白泡再点' :
    p < s.pulses[1] ? '壶盖翘起先等，白泡才点' : '白泡飘走了，冒头就点',
  precisionTip: '第二颗亮黑星时点',
  review: (_,s) => s?.hiccupAt!=null ? '补中了！下次只点第二颗' : '晚了点，第二颗亮黑星就点',
  perfect: (p,s) => s.hiccupAt==null && p >= s.pulses[1] && p <= s.pulses[1] + starBeat,
  demo: s => [s.pulses[s.target] + 0.05],
  hint(p, s) {
    const active = bubbleAt(p, s);
    if (active === s.target) return s.hiccupAt!=null ? '第二颗，补点一下！' : '第二颗，点一下！';
    if (s.hiccupAt!=null && p<s.pulses[1]) return '还能补，等白泡';
    if (p > s.pulses[1]) return '第二颗飘走了';
    if (s.breath) {
      if(active===0) return '第一颗，先等';
      if(p<s.pulses[0]) return '第一颗先别点';
      return p<s.pulses[1]-intake ? '憋住，等白泡' : '壶盖翘了，先等';
    }
    return active === 0 ? '第一颗，让它飘走' : '等壶嘴吐出第二颗泡泡';
  },
  draw(ctx,p,s) {
    const active=bubbleAt(p,s);
    if(s.breath) return liveKettle(ctx,p,s,active);
    pot(ctx,p,s,active);
    if(active>=0) {
      const age = (p - s.pulses[active]) / s.pulseWidth;
      const x = 215 + age * 44, bubbleY = 31 - age * 12;
      circle(ctx, x, bubbleY, 14, bright, 3);
      path(ctx, middle, 3, [x - 8, bubbleY, x - 6, bubbleY - 5, x - 2, bubbleY - 7]);
      if (kettle.perfect(p,s)) sparkle(ctx, x + 24, bubbleY + 3, bright);
    }
    for (let i = 0; i < 2; i++) {
      const x = 229 + i * 37;
      circle(ctx, x, 62, 10, middle);
      if (p >= s.pulses[i]) disk(ctx, x, 62, 6, bright);
      if (i === s.target) box(ctx, x - 15, 47, 30, 30, bright);
    }
  },
  outcome(ctx, p, s, hit, at=s.pulses[0],view={}) {
    if(s.breath) {
      p=unit(p);
      const t=view?.reducedMotion?1:p;
      return hit ? popFoam(ctx,t,s,at) : kettleMiss(ctx,t,s,at,view?.resultMarked);
    }
    if (!hit) {
      kettle.draw(ctx, at, s);
      cross(ctx, 287, 28);
      return;
    }
    kettle.draw(ctx, 1, s);
    const radius = 6 + p * 16;
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3;
      const dx = Math.cos(angle), dy = Math.sin(angle);
      path(ctx, middle, 2, [239 + dx * radius, 24 + dy * radius,
        239 + dx * (radius + 4), 24 + dy * (radius + 4)]);
    }
    check(ctx, 239, 24);
  },
};

function ghostSheet(ctx,x,y,r=23,ink=bright) {
  const k=r/23;
  disk(ctx,x,y,r,ink);
  polygon(ctx,ink,[x-r,y,x+r,y,x+r,y+30*k,x+12*k,y+r,x,y+31*k,x-12*k,y+r,x-r,y+30*k]);
}

function ghost(ctx, x, y) {
  ghostSheet(ctx,x,y);
  smile(ctx, x + 4, y - 2);
  path(ctx, dark, 3, [x - 17, y + 4, x - 4, y + 14, x + 14, y + 4]);
  rect(ctx, x - 10, y + 13, 13, 9, dark);
}

function stamp(ctx, x, mark, visible) {
  if (visible) drawMark(ctx, mark, x, 45);
  else {
    for (const dx of [-7, 0, 7]) disk(ctx, x + dx, 45, 1.6, middle);
  }
}

function pass(ctx, x, mark, visible) {
  path(ctx, middle, 3, [x - 12, 4, x, 18, x + 12, 4]);
  box(ctx, x - 26, 17, 52, 57, bright, 2);
  rect(ctx, x - 7, 20, 14, 3, middle);
  stamp(ctx, x, mark, visible);
  rect(ctx, x - 16, 64, 32, 2, quiet);
}

function barrier(ctx,lift) {
  const angle=lift*Math.PI/2, dx=-Math.cos(angle), dy=-Math.sin(angle);
  box(ctx,302,40,13,35,middle);
  path(ctx,bright,6,[308,44,308+54*dx,44+54*dy]);
  for(let r=50;r>=7;r-=12) {
    const x=308+r*dx,y=44+r*dy;
    path(ctx,dark,3,[x-4*dy,y+4*dx,x-5*dx+4*dy,y-5*dy-4*dx]);
  }
  disk(ctx,308,44,4,middle);
}

function compareStamps(ctx,x,s,t) {
  for(const y of [41,49]) path(ctx,bright,3,[x-8,y,x+8,y]);
  // Even the first frame of a mismatch must read as “different”.
  if(!s.truth) path(ctx,bright,3,[x+6+2*t,36-3*t,x-6-2*t,54+3*t]);
}

// Keep the same silhouettes on the passes, the headlights and the mask.
function gateMark(ctx,x,y,mark,k,ink) {
  const w=Math.max(1.6,4*k);
  if(mark===0) circle(ctx,x,y,14*k,ink,w);
  else if(mark===1) box(ctx,x-13*k,y-13*k,26*k,26*k,ink,w);
  else if(mark===2) path(ctx,ink,w,[x,y-15*k,x+15*k,y+12*k,x-15*k,y+12*k,x,y-15*k,x+5*k,y-6*k]);
  else path(ctx,ink,w,[x,y-16*k,x+15*k,y,x,y+16*k,x-15*k,y,x,y-16*k,x+15*k,y]);
}

// Keep a clear channel for retry signals. The ghost sinks behind the
// cards at exactly the same pace on a match and a mismatch.
function gateCards(ctx,s,p,still=false) {
  const shown=p>=s.reveal;
  const wait=still?0:unit((p-s.reveal)/(1-s.reveal));
  const y=21+3*(1-unit(p/s.reveal))+3*wait;
  // A shy sheet holds both passes at arm's length. Fingers turn with
  // the cards, leaving the faces and the channel between them clear.
  const half=shown?20:20-15*unit((p/s.reveal-.8)*5);
  const grip=still?0:bounce(unit(wait/.21));
  polygon(ctx,quiet,[158,y,186,y,190,71,181,79,173,73,166,80,154,73]);
  polygon(ctx,dark,[161,22,183,22,183,69,173,65,161,70]);
  disk(ctx,172,y,17,middle);
  // Keep the comparison and retry symbols on black below the hem.
  rect(ctx,155,y,34,20,dark);
  polygon(ctx,middle,[155,y-1,189,y-1,189,y+12,178,y+6,172,y+11,166,y+6,155,y+12]);
  path(ctx,dark,2,[169,y-1,172,y+1,175,y-1]);
  for(const d of [-1,1]) {
    const blink=Math.abs(wait-.46)<.035;
    rect(ctx,170+d*6,y-(blink?7:9),4,blink?2:6,dark);
    const x=172+d*31, mark=d<0?s.left:s.right;
    // Turn the backs edge-on just before the decision window opens.
    const edge=x+d*half, palm=53-4*grip;
    path(ctx,quiet,8,[172+d*15,66,edge+d*8,65,edge+d*10,palm+4]);
    rect(ctx,x-half,21,2*half,54,dark);
    box(ctx,x-half,21,2*half,54,middle,2);
    if(half>10) {
      rect(ctx,x-6,24,12,3,quiet);
      path(ctx,middle,2,[x-3,25,x-3,15,x+3,15,x+3,25]);
      for(let i=-2;i<=2;i++) rect(ctx,x+4*i,67,i%2?1:2,4,quiet);
    }
    if(!shown) {
      if(half>14) for(const dx of [-8,0,8]) disk(ctx,x+dx,48,2,middle);
    } else gateMark(ctx,x,48,mark,1,bright);
    disk(ctx,edge+d*9,palm,9,middle);
    for(let i=-1;i<=1;i++) {
      const tip=edge-d*(i?0:2);
      path(ctx,middle,5,[tip,palm+i*5,edge+d*10,palm+i*5]);
      if(i<1) path(ctx,dark,1.6,[tip-d,palm+i*5+2.5,edge+d*7,palm+i*5+2.5]);
    }
  }
}

function actionSign(ctx,y,tap) {
  if(tap) down(ctx,172,y+3);
  else for(const x of [166,174]) rect(ctx,x,y-6,4,12,bright);
}

function ghostMiss(ctx,t,s,at) {
  // Never reveal a hidden pair. Return to the closed cards with the
  // same wait sign the player saw on the first premature press.
  if(at<s.reveal) {
    gateCards(ctx,s,at*(1-unit(t/.62)));
    return actionSign(ctx,48,false);
  }
  gateCards(ctx,s,at);
  // Explain the comparison, then replace it in place with the very
  // same action sign used in assisted play.
  if(t<.56) compareStamps(ctx,172,s,t/.56);
  else actionSign(ctx,48,s.truth);
}

// The passenger shrinks into the mirror charm seen in the next game's car.
// Draw the charm at its current size so the eyes survive the last tiny frame.
// The kettle's foam turns up again only after the gate decision.
function borrowedFoam(ctx,x,y,r,id) {
  if(id===1) {
    path(ctx,dark,2,[x-r*.3,y,x+r*.3,y]);
    for(const d of [-1,1]) {
      const a=x+d*r*.44;
      disk(ctx,a,y,r*.34,bright);
      circle(ctx,a,y,r*.34,dark,2);
      disk(ctx,a,y,r*.12,dark);
    }
  } else if(id===0) {
    for(const d of [-1,1]) {
      const curl=[x,y+r*.64,x+d*r*.35,y+r*.82,x+d*r,y+r*.72,x+d*r*1.19,y+r*.39];
      path(ctx,dark,r*.48,curl);
      path(ctx,bright,r*.19,curl);
      circle(ctx,x+d*r*1.19,y+r*.39,r*.15,bright,1.6);
    }
  } else if(id===2) {
    for(const [a,b] of [[-.65,.88],[.65,.88],[-.36,1.29],[.36,1.29],[0,1.69],[0,1]]) {
      disk(ctx,x+a*r,y+b*r,r*.38+1.4,dark);
      disk(ctx,x+a*r,y+b*r,r*.38,bright);
      disk(ctx,x+(a-.1)*r,y+(b-.1)*r,1,dark);
    }
  }
}

// Split windscreen, wing mirrors and a low chrome bumper identify the
// same little taxi at the barrier, at rest and on its way out.
function taxiTrim(ctx,parked,wide=false) {
  const rim=wide?68:53, y=wide?32:31;
  for(const d of [-1,1]) {
    const edge=172+d*rim, a=172+d*(wide?26:17);
    polygon(ctx,parked?middle:bright,[a,12,a+d*7,12,a+d,25,a-d*6,25]);
    path(ctx,quiet,3,[edge-d*(parked||wide?8:15),y+(parked||wide?3:10),edge+d*7,y-5]);
    polygon(ctx,middle,[edge+d*3,y-9,edge+d*16,y-11,edge+d*15,y-3,edge+d*5,y-3]);
    path(ctx,quiet,2,[edge-d*13,wide?61:64,edge-d*4,wide?61:64]);
  }
  if(parked) rect(ctx,171,11,2,15,dark);
}

function ghostRide(ctx,t,s) {
  const fly=unit(t/.66), swing=unit((t-.66)/.34);
  // Keep the passenger between the same two stamp positions. The gate
  // lifts beside the car while the passenger shrinks onto its mirror.
  const angle=fly*1.47;
  box(ctx,93,52,10,24,middle);
  path(ctx,middle,4,[98,54,98+45*Math.cos(angle),54-45*Math.sin(angle)]);
  for(let i=9;i<44;i+=10)
    path(ctx,dark,3,[98+i*Math.cos(angle),54-i*Math.sin(angle),98+(i+4)*Math.cos(angle),54-(i+4)*Math.sin(angle)]);
  path(ctx,bright,3,[118,67,118,50,130,41,142,7,202,7,214,41,226,50,226,67,118,67]);
  taxiTrim(ctx,false);
  path(ctx,middle,2,[131,49,213,49]);
  path(ctx,middle,2,[159,56,166,61,178,61,185,56]);
  rect(ctx,162,8,20,4,middle);
  for(const d of [-1,1]) {
    const x=172+d*36;
    gateMark(ctx,x,58,s.left,.41,middle);
    rect(ctx,x-6,69,12,8,middle);
  }
  const x=172+12*Math.sin(swing*Math.PI*2)*(1-swing);
  const y=37-6*fly-3*bounce(fly);
  const r=21-9*fly, eye=Math.max(2,r*.14);
  path(ctx,bright,2,[172,12,x,y-r]);
  // A pair of sleeves waves goodbye as the passenger swings onto the mirror.
  for(const d of [-1,1]) {
    const hand=x+d*(r+5), up=y+5-(d>0?9*bounce(swing):0);
    path(ctx,bright,4,[x+d*(r-2),y+8,hand,up]);
    disk(ctx,hand,up,3,bright);
  }
  ghostSheet(ctx,x,y,r);
  for(const d of [-1,1]) rect(ctx,x+d*.38*r-eye/2,y-.34*r,eye,eye*1.5,dark);
  path(ctx,dark,Math.max(1.5,r*.1),[x-.25*r,y+.16*r,x,y+.38*r,x+.25*r,y+.16*r]);
  if(fly>.48) borrowedFoam(ctx,x,y-.23*r,r,s.disguise);
  if(fly===1) {
    sparkle(ctx,149,31-5*bounce(swing),bright);
    sparkle(ctx,195,37-7*bounce(swing),bright);
  }
}

// Waiting catches a duck under a sheet. The empty costume and the duck
// stay separated in the held pose, even with animations disabled.
function unmaskGhost(ctx,t,s) {
  const peel=unit(t/.73), hop=bounce(peel);
  box(ctx,238,43,13,33,middle);
  path(ctx,middle,5,[244,45,215,45]);
  for(let x=222;x<240;x+=9) path(ctx,dark,3,[x,42,x-4,48]);
  const x=172+9*peel, y=39+5*peel-5*hop;
  disk(ctx,x,y,14,bright);
  polygon(ctx,bright,[x-20,y+5,x-9,y+9,x+9,y+7,x+14,y+14,x+9,y+24,x-10,y+24,x-18,y+16]);
  rect(ctx,x+10,y+1,15,6,middle);
  rect(ctx,x+4,y-4,3,4,dark);
  path(ctx,dark,2,[x-9,y+8,x,y+16,x+10,y+8]);
  rect(ctx,x-5,y+15,10,7,dark);
  rect(ctx,x-3,y+17,6,2,middle);
  for(const d of [-1,1]) path(ctx,middle,3,[x+5*d,y+24,x+5*d,y+30,x+5*d+6,y+30]);
  const clothX=172-56*peel, clothY=39-15*hop+5*peel;
  ghostSheet(ctx,clothX,clothY,23,peel>.72?middle:bright);
  // The hollow costume crumples at the hem. A black fold stays visible
  // against the duck until the two silhouettes separate.
  if(peel>.4) {
    const fold=unit((peel-.4)/.6);
    for(const d of [-1,1]) {
      const u=clothX+d*12;
      polygon(ctx,dark,[u-3,clothY+25,u,clothY+25-15*fold,u+3,clothY+25]);
    }
    path(ctx,dark,2,[clothX-4,clothY+7,clothX,clothY+5,clothX+4,clothY+7]);
  }
  for(const d of [-1,1])
    gateMark(ctx,clothX+d*9,clothY-4,d<0?s.left:s.right,.35,dark);
  if(peel<.4) path(ctx,dark,2,[clothX,clothY+3,clothX+4,clothY+6,clothX+8,clothY+3]);
  if(peel>.72) {
    borrowedFoam(ctx,x-(s.disguise===0?3:0),y-3,13,s.disguise);
    if(s.disguise===0) rect(ctx,x+12,y-1,16,5,middle);
    const drop=unit((t-.56)/.44);
    polygon(ctx,bright,[x-18,y-15+9*drop,x-23,y-4+9*drop,x-14,y-4+9*drop]);
    disk(ctx,x-18.5,y-4+9*drop,4.5,bright);
    for(const d of [-1,1]) path(ctx,bright,3,[x+d*5,y-20,x+d*9,y-28]);
  }
}

// Give the player a beat to compare. A changed vote needs immediate
// feedback, even if the original demonstration has already expired.
function compareHelp(ctx,p,s,view,stamp) {
  if(!view.retryHelp || p<s.reveal || p>=1 || s.solvedAt!=null) return;
  if(!s.diskChanges && (p-s.reveal)*view.duration<420)
    return stamp?'同章才点':'相同留勾，不同留叉';
  const tap=stamp?s.truth:s.decision!==s.truth;
  actionSign(ctx,stamp?48:15,tap);
  if(stamp) return tap?'同章，点一下':'不同，等到底';
  return (tap?'点一下，切到':'别点，留')+(s.truth?'勾':'叉');
}

const ghostPass = {
  replayVariant:s=>s.truth,
  // Keep the original entrance. Only shorten the decision after the flip.
  create(s, _random, stage) {
    s.reveal = 832 / stage.duration;
    s.gateLesson = true;
    return s;
  },
  retryHint: (s,p) => p < s.reveal ? '还没翻牌，等两个章出现再比' :
    s.truth ? '刚才同章，该点一下放行' : '刚才章不同，该等到结束',
  demo: s => s.truth ? [s.reveal + 0.22] : [],
  hint: (p, s) => p < s.reveal ? '等翻牌' : '同章就点，不同就等到底',
  draw(ctx, p, s, view={}) {
    if(s.gateLesson) {
      gateCards(ctx,s,p,view.reducedMotion);
      // The same spot gives the retry cue after the flip. Clear the wait
      // sign on the reveal frame even if the touch was only a tick ago.
      if(s.gateWaitAt!=null && p>=s.gateWaitAt && p<s.reveal)
        actionSign(ctx,48,false);
      return compareHelp(ctx,p,s,view,true);
    }
    ghost(ctx, 42 + 25*p, 36 + Math.sin(p * 10) * 3);
    pass(ctx, 130, s.left, p >= s.reveal);
    pass(ctx, 210, s.right, p >= s.reveal);
    // The barrier stays shut until the player has decided to admit the ghost.
    barrier(ctx,0);
  },
  outcome(ctx, p, s, hit, at=1, view={}) {
    if(s.gateLesson) {
      p=view?.reducedMotion?1:unit(p);
      if(!hit) return ghostMiss(ctx,p,s,at);
      // Confirm the comparison in place, then give the passenger the
      // whole stage. No duplicate badges compete with the punchline.
      if(p<.24) {
        gateCards(ctx,s,at);
        return compareStamps(ctx,172,s,p/.24);
      }
      // Follow the actual pair from the cards into the car or the sheet.
      // The centres meet their final sockets before the costume appears.
      if(p<.4) {
        const u=(p-.24)/.16;
        const gap=31+(s.truth?5:-22)*u, y=48+(s.truth?10:-13)*u;
        for(const d of [-1,1])
          gateMark(ctx,172+d*gap,y,d<0?s.left:s.right,1-(s.truth ? .59 : .65)*u,bright);
        return;
      }
      const t=(p-.4)/.6;
      return s.truth ? ghostRide(ctx,t,s) : unmaskGhost(ctx,t,s);
    }
    const open = hit === s.truth;
    const x = 84 + (open ? p * 118 : 18*Math.sin(p*Math.PI)-23*p);
    ghost(ctx, x, 38-6*Math.sin(p*Math.PI*2));
    box(ctx, 173, 43, 12, 33, middle);
    path(ctx, bright, 5, [179, 44, open ? 176 : 126, open ? 6 : 44]);
    stamp(ctx, 256, s.left, true);
    stamp(ctx, 306, s.right, true);
    if (hit) check(ctx, 281, 71);
    else cross(ctx, 281, 71);
  },
};

function headlightsReady(p, s) {
  return Math.abs(p - s.windowCenters[0]) <= s.width - (s.difficulty || 0) * 0.018;
}

const winkHalf=.065;
const winkIndex=(p,s)=>s.decoys.findIndex(at=>Math.abs(p-at)<=winkHalf);
function winkSide(s,i) {
  if(i<0) return 0;
  return (i===1 ? !s.winkRight : s.winkRight) ? 1 : -1;
}

function headlight(ctx, x, on, strolling=false) {
  circle(ctx, x, 49, 11, on ? bright : middle, 2);
  if (!on) return;
  disk(ctx, x, 49, 8, bright);
  const direction = x < 172 ? -1 : 1;
  for (const slope of [-1, 0, 1]) {
    if(strolling && slope>0) continue; // Leave the ears silhouetted.
    path(ctx, bright, 3, [x + direction * 29, 49 + 7 * slope,
      x + direction * 61, 49 + 18 * slope]);
  }
}

// The lamps themselves are the eyes. A lone eye glances at its sleeping
// neighbour. Stars appear inside both lamps during the quick-start window.
function sleepyCar(ctx,p,s,ready,index,still) {
  const wink=winkSide(s,index);
  path(ctx,middle,3,[119,67,119,37,132,28,143,8,201,8,212,28,225,37,225,67,119,67]);
  polygon(ctx,quiet,[138,25,146,13,198,13,206,25]);
  taxiTrim(ctx,true);
  for(const d of [-1,1]) {
    const x=172+d*22;
    rect(ctx,165+d*40,68,14,9,middle);
    for(const dx of [-4,1]) path(ctx,dark,2,[172+d*40+dx,72,176+d*40+dx,76]);
    // The fenders wrap the lamps like brows. Keep every highlight
    // grey until both eyes really open.
    path(ctx,quiet,3,[x+d*10,29,x+d*18,33,x+d*21,43,x+d*21,57,x+d*15,60]);
    for(const dy of [40,45,50]) rect(ctx,x+d*26-2,dy,4,2,quiet);
    if(ready) {
      const ray=x+d*19;
      path(ctx,bright,2,[ray,38,ray+d*6,33]);
      path(ctx,bright,2,[ray,46,ray+d*7,46]);
      disk(ctx,x,46,15,bright);
      if(headlights.perfect(p,s)) sparkle(ctx,x,46,dark);
      else disk(ctx,x,46,4,dark);
    } else if(wink===d) {
      // A sleepy sideways peek never uses the full white launch signal.
      // Keep the pupil visible even at the narrowest point of the blink.
      const phase=(p-s.decoys[index])/winkHalf;
      const half=still?6:Math.round(7-2*phase*phase);
      disk(ctx,x,46,15,middle);
      disk(ctx,x-d*5,46,4,dark);
      rect(ctx,x-15,31,30,15-half,dark);
      rect(ctx,x-15,46+half,30,15-half,dark);
      circle(ctx,x,46,14,quiet,2);
    } else {
      circle(ctx,x,46,14,quiet,2);
      path(ctx,middle,3,[x-8,45,x,48,x+8,45]);
    }
  }
  // The same small intake precedes a peek and a launch. Only the
  // headlights say which one it is. Keep the motion inside the face.
  const next=s.decoys.find(at=>at-winkHalf>p);
  const gap=(next==null?s.windowCenters[0]-s.width+(s.difficulty||0)*.018:next-winkHalf)-p;
  if(!ready && !wink && gap>0 && gap<.06) {
    const r=still?4:2+3*unit(1-gap/.06);
    circle(ctx,172,55,r,middle,2);
  } else path(ctx,ready?bright:middle,3,[165,55,172,ready?60:55,179,55]);
}

// Two soft steps, then both slippers settle. The ears lag behind the
// lift so the little faces stay readable even at the top of a step.
function bunnySlippers(ctx,t) {
  for(const d of [-1,1]) {
    const phase=2*t-(d>0?1:0), lift=bounce(phase);
    const x=172+d*(80+4*lift), y=75-5*lift;
    const heel=172+d*53, flop=d*4*bounce((phase-.09)/.91);
    path(ctx,middle,7,[heel,65,heel,y, x,y]);
    path(ctx,bright,3,[heel-d*4,y+6,x+d*7,y+6]);
    disk(ctx,heel-d*3,y,4,bright);
    for(const side of [-1,1]) {
      const tip=x+side*5-flop;
      path(ctx,bright,5,[x+side*3,y-4,tip,y-14]);
      disk(ctx,tip,y-14,2.5,bright);
      path(ctx,quiet,1.5,[x+side*3.5,y-8,tip,y-14]);
    }
    disk(ctx,x,y-1,8,bright);
    for(const side of [-1,1]) rect(ctx,x+side*4-1,y-4,2,3,dark);
    path(ctx,dark,2,[x-2,y,x,y+2,x+2,y]);
  }
}

// A quick start is so eager that the tyres grow a pair of running shoes.
// Keep the chassis and lamps still so the running pose reads at a glance.
function sprintShoes(ctx,t) {
  const phase=t*Math.PI*4+.55, kick=unit(t/.18);
  for (const d of [-1,1]) {
    const axle=172+51*d, toe=axle+d*19*Math.cos(phase)*kick;
    const y=79-6*unit(-d*Math.sin(phase))*kick;
    path(ctx,middle,5,[axle,64,axle+5*d,68,toe,y-5]);
    // High tops, two slant laces and a separated sole. The raised
    // foot peels off the road while the planted one keeps its weight.
    polygon(ctx,bright,[toe-8,y-10,toe+4,y-10,toe+9,y-5,toe+16,y-4,
      toe+19,y,toe-8,y]);
    rect(ctx,toe-5,y-8,4,2,dark);
    for(const dx of [2,6]) path(ctx,dark,2,[toe+dx,y-4,toe+dx+3,y-8]);
    path(ctx,bright,2,[toe-8,y+3,toe+17,y+3,toe+20,y+1]);
    const dust=unit((t-.06)/.54);
    if (dust>0 && dust<1) {
      for (let i=0;i<3;i++) circle(ctx,axle+d*(34+38*dust+i*8),75-i*2-2*dust,
        1+(4-i)*bounce(dust),middle,1.5);
    }
  }
}

function mirrorPassenger(ctx,p,s,fast) {
  const zoom=unit((p-.17)/.52), r=6+9*zoom;
  const x=172+(fast?26:15)*Math.sin(3*Math.PI*p)*(1-p), y=21+20*zoom;
  path(ctx,middle,2,[172,9,x,y-r]);
  if(s.passenger==='duck') {
    polygon(ctx,bright,[x,y,x+r,y+r*1.2,x,y+r,x-r,y+r*1.2]);
    disk(ctx,x,y,r,bright);
    rect(ctx,x+.64*r,y,r,Math.max(3,r*.42),middle);
    disk(ctx,x+.36*r,y-.23*r,Math.max(1,r*.13),dark);
  } else {
    ghostSheet(ctx,x,y,r);
    for(const d of [-1,1]) rect(ctx,x+d*.44*r-1,y-.36*r,2,.26*r,dark);
    path(ctx,dark,2,[x-.25*r,y+.16*r,x,y+.38*r,x+.25*r,y+.16*r]);
  }
  if(zoom>.28) {
    const bill=s.passenger==='duck' && s.disguise===0;
    borrowedFoam(ctx,bill?x-.22*r:x,y-.23*r,r,s.disguise);
    if(bill) rect(ctx,x+.84*r,y-.09*r,r,.35*r,middle);
  }
}

const headlights = {
  sprintTip:'只亮一盏先等。两盏都发光时再点。',
  replayVariant:s=>(s.winkRight ? 1 : -1)*(s.decoys.length+(s.syncopated?2:0)),
  missed: (p,s) => p>s.windowCenters[0] && !headlightsReady(p,s),
  create(s,random) {
    // Sometimes the single peek lingers before launch, or both peeks
    // come in quick succession. Counting peeks alone cannot time the tap.
    const twice=random()<.5, drift=random()*.08, winkRight=random()<.5;
    const syncopated=random()>=.5;
    const center=(twice ? (syncopated ? .60:.73) : (syncopated ? .67:.49))+drift;
    const decoys=twice ? (syncopated?[.12,.305]:[.16,.41]) : [syncopated ? .26:.18];
    return {...s,center,windowCenters:[center],decoys,winkRight,syncopated};
  },
  retryHint(s,p) {
    if(p>s.windowCenters[0]) return '灯灭了，下次双灯齐亮就点';
    const wink=winkSide(s,winkIndex(p,s));
    return '刚才'+(wink ? (wink>0?'只亮右灯':'只亮左灯') : '都没亮')+'，齐亮才点';
  },
  precisionTip: '双灯冒星时点',
  review: () => '晚了点，双灯冒星就点',
  perfect: (p,s) => headlightsReady(p,s) && p < s.windowCenters[0] - 0.055,
  demo: s => [s.windowCenters[0]-0.10],
  hint: (p, s) => headlightsReady(p,s) ? '双灯亮，点' :
    p>s.windowCenters[0] ? '车灯熄了，下次早点' : '等双灯齐亮',
  draw(ctx, p, s, presentation) {
    const ready = headlightsReady(p, s);
    const index=winkIndex(p,s);
    if(s.winkRight!==undefined && !presentation?.depart) return sleepyCar(ctx,p,s,ready,index,presentation?.reducedMotion);
    const wink=winkSide(s,index);
    const running=presentation?.launch!=null && s.winkRight!==undefined;
    const strolling=presentation?.walk!=null && s.winkRight!==undefined;
    path(ctx, bright, 3, [104, 65, 104, 40, 117, 31, 133, 7, 211, 7, 227, 31,
      240, 40, 240, 65, 104, 65]);
    path(ctx, middle, 2, [118, 31, 226, 31]);
    polygon(ctx, quiet, [129, 28, 138, 12, 205, 12, 216, 28]);
    if(s.winkRight!==undefined && presentation?.depart) taxiTrim(ctx,false,true);
    if (running) sprintShoes(ctx,presentation.launch);
    else if(strolling) bunnySlippers(ctx,presentation.walk);
    else for (const x of [111, 214]) rect(ctx, x, 65, 18, 12, middle);
    headlight(ctx, 128, ready || wink<0,strolling);
    headlight(ctx, 216, ready || wink>0,strolling);
    if(!presentation?.passenger) {
      for (const x of [162, 180]) rect(ctx, x, 40, 4, 6, bright);
      if (running) {
        polygon(ctx,bright,[156,50,188,50,181,60,163,60]);
        rect(ctx,161,53,22,2,dark);
      } else if (ready) path(ctx, bright, 3, [157, 51, 166, 57, 178, 57, 187, 51]);
      else path(ctx, middle, 3, [158, 54, 186, 54]);
    }
    if(running) {
      for(const d of [-1,1]) {
        const x=172+d*103;
        path(ctx,middle,2,[x,82,x+d*18,82]);
      }
    } else if(strolling) path(ctx,quiet,2,[69,84,275,84]);
    else path(ctx, quiet, 2, [62, 78, 282, 78]);
  },
  outcome(ctx, p, s, hit, at=s.decoys[0], view={}) {
    const lesson=s.winkRight!==undefined;
    if(lesson) p=view?.reducedMotion?1:unit(p);
    if(lesson && !hit) {
      // Keep the real wink first. Let both eyes close for a beat,
      // then hold the ordinary launch, even if the missed cue had stars.
      const start=s.windowCenters[0]-s.width+(s.difficulty||0)*.018;
      const show=p<.36 ? at : p<.60 ? start-.055+.05*(p-.36)/.24 : s.windowCenters[0];
      return headlights.draw(ctx,show,s,view);
    }
    const fast=lesson && hit && headlights.perfect(at,s);
    const passenger=lesson && hit && (s.passenger==='ghost'||s.passenger==='duck');
    headlights.draw(ctx, hit ? s.windowCenters[0] : at, s,
      lesson && hit ? {depart:true,launch:fast?p:null,walk:fast?null:p,passenger:passenger && p>.3} : null);
    if (hit) {
      for (const x of [49, 295]) {
        const y = 52 + (p * 25) % 18;
        path(ctx, middle, 3, [x, y, x + Math.sign(x - 172) * 5, y + 10]);
      }
      if(passenger) mirrorPassenger(ctx,p,s,fast);
      else if(lesson) {
        // The previous gate's little ghost swings from the rear-view mirror.
        const x=172+(fast?33:13)*Math.sin(3*Math.PI*p)*(1-p), y=21;
        path(ctx,middle,2,[172,9,x,y-6]);
        disk(ctx,x,y-1,6,bright);
        polygon(ctx,bright,[x-6,y-1,x+6,y-1,x+6,y+6,x+3,y+4,x,y+7,x-3,y+4,x-6,y+6]);
        for(const d of [-1,1]) rect(ctx,x+2*d-1,y-3,2,3,dark);
        if (fast) {
          // The swinging passenger puts on shades as the shoes hit the road.
          const drop=unit((p-.32)/.24);
          if (drop>0) {
            rect(ctx,x-6,y-8+5*drop,12,2,dark);
            for (const d of [-1,1]) rect(ctx,x+3*d-2,y-8+5*drop,5,4,dark);
          }
        }
      }
      if (fast && p>.45) for (const d of [-1,1]) sparkle(ctx,172+d*(81+18*unit((p-.45)/.4)),19,bright);
    } else cross(ctx, 270, 46);
  },
};

// Three umbrellas pass the same pool of light. The direction is public,
// but neither the motion nor the stars predict which one has a shadow.
const scanDirection = s => s.campaignPrecision && (s.roundSeed & 1) ? -1 : 1;
const umbrellaX = (s,i) => s.campaignPrecision ? 172 : 172+(i-1)*91;

function scanTime(ctx,s,x,left) {
  const w=70*unit(left);
  rect(ctx,scanDirection(s)>0 ? x-35 : x+35-w,9,w,3,middle);
}

function umbrella(ctx, x, y, lit) {
  const ink = lit ? bright : middle;
  path(ctx, ink, 3, [x, y - 4, x, y + 37, x + 3, y + 41, x + 9, y + 41, x + 12, y + 35]);
  polygon(ctx, ink, [x - 29, y + 21, x - 24, y + 10, x - 14, y + 3, x, y,
    x + 14, y + 3, x + 24, y + 10, x + 29, y + 21, x + 15, y + 17,
    x + 10, y + 22, x, y + 18, x - 10, y + 22, x - 15, y + 17]);
  for (const sign of [-1, 1]) path(ctx, dark, 2, [x, y + 1, x + sign * 8, y + 8, x + sign * 11, y + 20]);
}

const unit = t => Math.min(1,Math.max(0,t));
const bounce = t => 4*unit(t)*(1-unit(t));

// Catching both stars earns a promotion. The briefcase swings up
// opposite the badge, leaving the original shadow in its own pool of light.
function shadowBoss(ctx,x,top,p) {
  const t=unit((p-.54)/.38), swing=bounce(t);
  if (t<=0) return;
  const y=top+8;
  rect(ctx,x-13,y-3,26,8,dark);
  path(ctx,bright,2,[x-13,y-2,x+13,y-2]);
  for (const d of [-1,1]) {
    const lens=x+d*6;
    polygon(ctx,bright,[lens-5,y-2,lens+5,y-2,lens+3,y+4,lens-3,y+4]);
    path(ctx,dark,1.5,[lens,y-1,lens-2,y+2]);
  }
  const knot=top+20;
  polygon(ctx,bright,[x-3,knot,x+3,knot,x+1,knot+3,x+4,knot+9,x,knot+12,x-4,knot+9,x-1,knot+3]);
  const bx=x-30-7*t-3*swing, by=70-21*t-8*swing;
  rect(ctx,bx-16,by-7,32,27,dark);
  path(ctx,bright,3,[x-14,top+21,bx+6,by-5,bx,by-5]);
  path(ctx,bright,2,[bx-5,by,bx-5,by-5,bx+5,by-5,bx+5,by]);
  rect(ctx,bx-14,by,28,18,bright);
  rect(ctx,bx-14,by+6,28,2,dark);
  rect(ctx,bx-3,by+4,6,7,dark);
  rect(ctx,bx-1,by+6,2,3,bright);
  if (t>.55) sparkle(ctx,bx-9,by-12,bright);
}

// On an ordinary shift the sleepy shadow clocks in with a hot mug.
// Lift it after the badge, leaving the face between the two props.
function coffeeShift(ctx,x,top,p) {
  const t=unit((p-.47)/.43);
  if(!t) return;
  const lift=bounce(t), a=x-37-4*lift, y=67-23*t-10*lift;
  const arm=[x-14,top+21,x-21,59,a+9,y+5];
  path(ctx,dark,8,arm);
  path(ctx,bright,4,arm);
  circle(ctx,a-11,y,6,dark,6);
  circle(ctx,a-11,y,6,bright,2.5);
  const cup=[a-11,y-9,a+11,y-9,a+10,y+6,a+6,y+10,a-6,y+10,a-10,y+6];
  path(ctx,dark,4,[...cup,a-11,y-9]);
  polygon(ctx,bright,cup);
  rect(ctx,a-8,y-7,16,3,dark);
  polygon(ctx,dark,[a,y+6,a-5,y+1,a-4,y-2,a-2,y-2,a,y,a+2,y-2,a+4,y-2,a+5,y+1]);
  for(const d of [-1,1]) {
    const u=a+4*d, drift=3*lift;
    path(ctx,middle,2,[u,y-12,u+2+drift,y-16,u-1+drift,y-20,u+1,y-24]);
  }
}

// The oval peels off the floor, puts the umbrella on its head and
// produces its own employee pass. Keep it under the umbrella we picked.
function shadowShift(ctx,p,s,at) {
  const x = umbrellaX(s,s.target);
  const rise = unit(p/.58), pop = bounce((p-.25)/.47);
  const flat=s.campaignPrecision ? 1-unit(p/.24) : 0;
  const top = 62-28*rise-5*pop-2*flat;
  for (let i=0;!s.campaignPrecision && i<s.count;i++) {
    const u = umbrellaX(s,i);
    if (i!==s.target) {
      umbrella(ctx,u,15,false);
      rect(ctx,u-32,60,64,12,quiet);
    }
  }
  const frame = 1-unit(p/.22);
  if (!s.campaignPrecision && frame>0) {
    box(ctx,x-39,6,78,71,bright,3);
    const left = unit(1+s.target-(at-.08)*s.count/.92);
    scanTime(ctx,s,x,left*frame);
  }
  if(s.campaignPrecision) {
    const settle=unit(p/.24), t=scanPhase(at,s,s.target);
    spottedCanopy(ctx,x-canopyOffset(s,t)*(1-settle),10+5*settle,s.target,rise>.42);
  } else umbrella(ctx,x,Math.min(15,top-19),true);
  if (s.campaignPrecision) umbrellaFloor(ctx,x,true,false);
  else rect(ctx,x-32,60,64,12,bright);
  // Start with the exact footprint under the lamp, then unfold the shoulders.
  const w=23-7*rise-flat, h=9+5*flat, foot=12+2*flat;
  const side=66+flat, base=70+4*flat, shoulder=top+4-.5*flat;
  const body=[x-w,side,x-w+3+flat,shoulder,x-h,top,x+h,top,x+w-3-flat,shoulder,
    x+w,side,x+foot,base,x-foot,base,x-w,side];
  path(ctx,bright,3,body);
  polygon(ctx,dark,body);
  if (rise>.42) smile(ctx,x,top+10,bright);
  else if(s.campaignPrecision) shadowEyes(ctx,x,top+5+2*flat,scanPhase(at,s,s.target));
  else for (const d of [-1,1]) rect(ctx,x+d*6-1,top+2,3,2,bright);
  if(s.campaignPrecision) {
    if(shadow.perfect(at,s)) shadowBoss(ctx,x,top,p);
    else coffeeShift(ctx,x,top,p);
  }
  if (p>.32) {
    const wave = unit((p-.32)/.42);
    const a = x+21+14*wave, y = 64-22*wave-7*bounce(wave);
    if(s.campaignPrecision) rect(ctx,a-12,y-11,24,22,dark);
    path(ctx,bright,4,[x+14,56,x+22,57,a,y+5]);
    path(ctx,bright,2,[a-4,y-9,a,y-14,a+4,y-9]);
    rect(ctx,a-10,y-9,20,18,bright);
    disk(ctx,a-4,y-2,3,dark);
    rect(ctx,a-8,y+2,8,4,dark);
    rect(ctx,a+2,y-3,6,2,dark);
    rect(ctx,a+2,y+1,5,2,dark);
    if (wave>.7 && (!s.campaignPrecision || shadow.perfect(at,s))) sparkle(ctx,a+12,y-13,bright);
  }
  if(!s.campaignPrecision) check(ctx,x+27+14*rise,16);
}

function umbrellaSlot(p, s) {
  return p < 0.08 ? -1 : Math.min(s.count - 1, Math.floor((p - 0.08) / 0.92 * s.count));
}

// Every umbrella gets the same beat. Whether the pool of light contains
// a shadow must never change the timing, brightness or position of the cue.
const scanPhase = (p,s,i) => (p-0.08)*s.count/0.92-i;
const middleBeat = t => t>=0.32 && t<=0.68;
function umbrellaFloor(ctx,x,lit,shade) {
  rect(ctx,x-50,56,100,22,lit ? bright : quiet);
  if (shade) polygon(ctx,dark,[x-22,67,x-14,60,x+14,60,x+22,67,x+14,74,x-14,74]);
}

// The worker naps, opens both eyes on the beat, then winks goodbye.
// The floor alone shows both the answer and the exact star window.
function shadowEyes(ctx,x,y,t) {
  for(const d of [-1,1]) {
    const open=middleBeat(t) || (t>.68 && d<0);
    rect(ctx,x+7*d-(open?2:3),y-(open?3:1),open?4:6,open?6:2,bright);
  }
}

const canopyOffset=(s,t)=>scanDirection(s)*24*(1-unit(t/.16))**2;
function spottedCanopy(ctx,x,y,i,lit) {
  umbrella(ctx,x,y,lit);
  for(let j=0;j<=i;j++) disk(ctx,x+8*(j-i/2),y+13,2.4,dark);
}

function underLamp(ctx,p,s,still) {
  const i=umbrellaSlot(p,s), t=scanPhase(p,s,i);
  // The pool is fixed and readable even on the very first frame. Only
  // the canopy slides in. Its spots also distinguish consecutive blanks
  // when animation is disabled.
  const x=172-(still || i<0 ? 0 : canopyOffset(s,t));
  spottedCanopy(ctx,x,10,i,false);
  umbrellaFloor(ctx,172,i>=0,i===s.target);
  // After a rescue there is no precision window. Keep the wait bars
  // on the mistaken floor only, never over the arriving shadow.
  if(s.umbrellaWaitAt!=null && p>=s.umbrellaWaitAt) {
    if(i===s.target) shadowEyes(ctx,172,67,t);
    else if(i===umbrellaSlot(s.umbrellaWaitAt,s))
      for(const x of [166,174]) rect(ctx,x,61,4,12,i<0?bright:dark);
    return;
  }
  if(i===s.target) shadowEyes(ctx,172,67,t);
  if(i<0) return;
  // A still frame must distinguish waiting for the stars from missing
  // them. The beat stays identical on a blank floor and a real shadow.
  for(const side of [-1,1]) {
    const x=172+side*34;
    if(middleBeat(t)) sparkle(ctx,x,67,dark);
    else if(t<.32) disk(ctx,x+side*10*(1-unit(t/.32)),67,3,dark);
    else {
      const half=4+5*unit((1-t)/.32);
      rect(ctx,x-half,65,2*half,4,dark);
    }
  }
}

function shadowMiss(ctx,p,s) {
  const center=shadow.demo(s)[0];
  // A missed slot can be detected on the next umbrella. Hold the end
  // of the actual opportunity, never the unrelated blank that follows.
  if(p<.34) return underLamp(ctx,s.umbrellaAt??center+.49*.92/s.count,s,false);
  // Show the ordinary shadow before the optional stars. Keep the
  // centre clear so the player sees exactly what earns a catch.
  underLamp(ctx,center-.25*.92/s.count,s,true);
}

const rankedShadow='白框移到有黑影的伞时点一下';
const shadow = {
  winAnimationMs:500,
  guideValue:umbrellaSlot,
  replayVariant:scanDirection,
  sprintPrompt:rankedShadow,
  sprintTip:rankedShadow,
  instruction:s=>s.campaignPrecision?'伞下有黑影才点':rankedShadow,
  precisionTip: '黑影两侧亮星时点',
  create:s=>({...s,campaignPrecision:true}),
  perfect(_p,s) {
    return s.completed===1 && s.umbrellaWaitAt==null && middleBeat(scanPhase(s.umbrellaAt,s,s.target));
  },
  review(_p,s) {
    if(s.umbrellaWaitAt!=null) return '补中了！下次等黑影旁亮星';
    return scanPhase(s.umbrellaAt,s,s.target)<.5 ? '稍等，双星亮了再点' : '早点，趁双星还亮着点';
  },
  missed: (p,s) => umbrellaSlot(p,s)>s.target,
  retryHint(s) {
    if(s.umbrellaAt==null || umbrellaSlot(s.umbrellaAt,s)>s.target) return '刚才漏了第'+'一二三'[s.target]+'把，见黑影就点';
    return s.umbrellaAt<.08 ? '先等地灯亮，见黑影再点' : '刚才是空白，有黑影才点';
  },
  outcome(ctx,p,s,hit,at=shadow.demo(s)[0],view) {
    if (hit && s.campaignPrecision) {
      if(view?.reducedMotion) return shadowShift(ctx,1,s,at);
      if(p<=0) return underLamp(ctx,at,s,false);
      return shadowShift(ctx,p,s,at);
    }
    if (hit && p<.06) return shadow.draw(ctx,umbrellaSlot(at,s)===s.target ? at : shadow.demo(s)[0],s);
    if (hit) return shadowShift(ctx,p,s,at);
    if (s.campaignPrecision) return shadowMiss(ctx,view?.reducedMotion?1:p,s);
    shadow.draw(ctx,shadow.demo(s)[0],s);
    const x=172+(s.target-1)*91;
    cross(ctx,x+25,19);
  },
  demo: s => [0.08 + (s.target + 0.5) * 0.92 / s.count],
  hint: (_p,s) => s.umbrellaWaitAt!=null?'还能补，见黑影再点':s.campaignPrecision?'中间有黑影才点':'白框里的伞下有黑影才点',
  draw(ctx, p, s, view={}) {
    if(s.campaignPrecision) return underLamp(ctx,p,s,view.reducedMotion);
    const active = umbrellaSlot(p, s);
    for (let i = 0; i < s.count; i++) {
      const x = umbrellaX(s,i);
      const lit = i === active;
      if (lit) {
        box(ctx, x - 39, 6, 78, 71, bright, 3);
        scanTime(ctx,s,x,1-scanPhase(p,s,i));
      }
      umbrella(ctx, x, 15, lit);
      rect(ctx, x - 32, 60, 64, 12, lit ? bright : quiet);
      if (lit && i === s.target) {
        polygon(ctx, dark, [x - 23, 66, x - 14, 62, x + 14, 62, x + 23, 66, x + 14, 70, x - 14, 70]);
      }
      if (s.completed && i === s.target) check(ctx, x + 27, 16);
    }
  },
};

function floppy(ctx, x, mark, visible, open=1) {
  // Keep the bright labels close to the switch. The cases widen only
  // after the vote, as the pair leans in to inspect each other.
  const w=22+8*open, ink=open===0?quiet:bright;
  path(ctx, ink, open===0?2:3, [x-w,10,x+w-9,10,x+w,19,x+w,71,x-w,71,x-w,10]);
  rect(ctx,x-w+12,11,2*w-26,14,open===0?quiet:middle);
  rect(ctx,x+w-25,13,6,10,dark);
  if(open) box(ctx,x-w+9,28,2*w-18,41,middle,2);
  stamp(ctx, x, mark, visible);
  rect(ctx, x - 13, 61, 26, 2, quiet);
}

function votePanel(ctx,s) {
  box(ctx, 227, 19, 87, 43, middle, 2);
  const selected = s.decision ? 249 : 292;
  rect(ctx, selected - 19, 22, 38, 37, bright);
  check(ctx, 249, 40, s.decision ? dark : quiet);
  cross(ctx, 292, 40, s.decision ? quiet : dark);
  polygon(ctx, bright, [selected - 6, 74, selected, 66, selected + 6, 74]);
  return selected;
}

function heartWings(ctx,y,t,cx) {
  const flap=9*Math.sin(3*Math.PI*t)*(1-t);
  for (const d of [-1,1]) {
    const wing=(dx,dy)=>[cx+d*dx,y+dy];
    const shape=[...wing(11,-3),...wing(34,-12+flap),...wing(31,-4+flap),
      ...wing(25,-1),...wing(28,0),...wing(23,5),...wing(13,5)];
    path(ctx,dark,4,[...shape,shape[0],shape[1]]);
    polygon(ctx,bright,shape);
    sparkle(ctx,cx+d*(55+8*t),y-6-7*bounce(t),bright);
  }
}

function boltGloves(ctx,y,t,cx) {
  // Punch in the same direction as each departing disk. The dark cuff
  // separates the fist from the bright edge of the floppy case.
  if (t<.44) return;
  for (const d of [-1,1]) {
    const x=cx+d*(14+12*t+2*bounce(t));
    const fist=(dx,dy)=>[x+d*dx,y+dy];
    const shape=[...fist(-6,-5),...fist(-5,-10),...fist(2,-10),...fist(4,-7),
      ...fist(10,-7),...fist(13,-3),...fist(13,6),...fist(9,9),...fist(-6,9)];
    path(ctx,dark,4,[...shape,shape[0],shape[1]]);
    polygon(ctx,bright,shape);
    path(ctx,dark,2,[...fist(3,-7),...fist(3,-2),...fist(-1,0)]);
    rect(ctx,x-d*10-2,y-6,4,15,bright);
    if (t>.5) {
      for (const side of [-1,1]) path(ctx,bright,2,
        [...fist(9,side*14),...fist(13,side*20),...fist(6,side*17)]);
    }
  }
}

// Matching disks reach across the seam for a squeeze. Strangers plant
// their palms against the spark and recoil. Keep both labels exposed.
function diskHands(ctx,cx,spread,t,match) {
  const reach=unit(t/.53), spring=bounce(t);
  for(const d of [-1,1]) {
    const shoulder=cx+d*(spread+(match?29:-29));
    const x=match ? shoulder-d*(12+58*reach) : cx+d*(16+4*reach);
    const y=match ? 63+d*3 : 40-6*spring;
    const arm=match
      ? [shoulder,44,shoulder+d*8,55,shoulder+d*4,y,x,y]
      : [shoulder,52,(shoulder+x)/2,55,x,y+5];
    path(ctx,dark,8,arm);
    path(ctx,bright,4,arm);
    disk(ctx,x,y,8,dark);
    disk(ctx,x,y,6,bright);
    if(match) {
      disk(ctx,x+d*2,y-5,2.5,bright);
      for(const dy of [-2,1]) path(ctx,dark,1,[x-d*6,y+dy,x-d*2,y+dy]);
    } else {
      for(let i=-1;i<=1;i++) {
        const fx=x+i*4, tip=y-10+(i?2:0);
        path(ctx,bright,3,[fx,y-2,fx,tip]);
        disk(ctx,fx,tip,1.5,bright);
      }
      path(ctx,bright,4,[x,y,x+d*8,y-4]);
      if(t>.45) {
        const brow=cx+d*(spread-21);
        path(ctx,bright,2,[brow,6,brow-d*4,2]);
        path(ctx,bright,2,[brow+d*5,6,brow+d*6,1]);
      }
    }
  }
}

function diskReunion(ctx,p,s) {
  // First lean in to inspect the labels. Twins stick together, impostors
  // spring apart. The campaign payoff takes the place of the switch.
  const t = unit((p-.24)/.48), hop = bounce(t);
  const precise = s.campaignPrecision && diskVote.perfect(1,s);
  const cx=s.campaignPrecision?172:108;
  const open=unit((p-.06)/.18);
  const spread=s.campaignPrecision ? 43-12*open+(s.truth?0:32*t+6*hop)
    : -7*unit(p/.24)+(s.truth ? 0 : 32*t+6*hop);
  for (const d of [-1,1]) {
    const x = (s.campaignPrecision?cx:d<0?69:146)+d*spread;
    floppy(ctx,x,d<0?s.left:s.right,true,s.campaignPrecision?open:1);
    if (p<.12) continue;
    rect(ctx,x-18,11,34,14,bright);
    for (const side of [-1,1]) {
      const eye = x+side*7+(s.truth ? -d : d)*2;
      if(s.campaignPrecision && !precise && s.truth && t>0)
        for(const dx of [10,13]) path(ctx,quiet,1.5,[x+side*dx,23,x+side*dx+1,21]);
      if (s.truth) path(ctx,dark,2,[eye-3,20,eye,16,eye+3,20]);
      else rect(ctx,eye-2,14,4,7,dark);
    }
    for (const side of [-1,1]) {
      const foot = x+side*13, step = 6*hop*(side===d?1:-1);
      path(ctx,bright,3,[foot,72,foot+step,80,foot+step+side*6,80]);
    }
  }
  if (t>0) {
    if(s.campaignPrecision && !precise) diskHands(ctx,cx,spread,t,s.truth);
    if (s.truth) {
      const y = 78-7*hop;
      if (precise) heartWings(ctx,y,t,cx);
      polygon(ctx,dark,[cx,y+13,cx-15,y+1,cx-15,y-8,cx-6,y-12,cx,y-8,cx+6,y-12,cx+15,y-8,cx+15,y+1]);
      polygon(ctx,bright,[cx,y+10,cx-12,y,cx-12,y-6,cx-6,y-9,cx,y-4,cx+6,y-9,cx+12,y-6,cx+12,y]);
    } else {
      const y = 39-6*hop;
      polygon(ctx,bright,[cx+2,y-19,cx-12,y+2,cx-3,y+2,cx-5,y+19,cx+12,y-5,cx+3,y-5]);
      if (precise) boltGloves(ctx,y,t,cx);
      else if(!s.campaignPrecision) for (const d of [-1,1]) path(ctx,middle,3,[cx+d*17,y,cx+d*24,y]);
    }
  }
  if(s.campaignPrecision) return;
  votePanel(ctx,s);
  const selected = s.truth ? 249 : 292;
  rect(ctx,selected-18,79,36,3,bright);
  sparkle(ctx,selected,10,bright);
}

// Only the first label is legible during the scan. The other stays
// covered until the very frame on which a switch can take effect.
function readDisks(ctx,p,s,view,correction=null) {
  const ready=p>=s.reveal, firstAt=s.reveal*.28;
  for (const i of [0,1]) {
    const x=i?215:129, first=i===(s.roundSeed & 1);
    const start=first?0:firstAt, end=first?firstAt:s.reveal;
    floppy(ctx,x,i?s.right:s.left,p>=end,0);
    if (p<start || p>=end) continue;
    const t=unit((p-start)/(end-start));
    rect(ctx,x-18,30,36,29,dark);
    rect(ctx,x-17,view.reducedMotion?45:33+23*t,34,3,bright);
  }
  if (!ready) {
    const early=s.diskEarlyAt!=null && (p-s.diskEarlyAt)*(view.duration||s.duration)<380;
    const ink=early?bright:middle;
    path(ctx,ink,3,[166,42,166,36,169,33,175,33,178,36,178,42]);
    rect(ctx,162,42,20,16,ink);
    rect(ctx,170,46,4,8,dark);
    return;
  }
  // There is just one switch between the two labels. Its colour and
  // bounce acknowledge any change, including an incorrect one.
  // Hold the actual mistake first, then flip the same switch in place.
  const correct=correction!=null && correction>=.32;
  const age=s.diskChangedAt==null?1:unit((p-s.diskChangedAt)*s.duration/320);
  const vote=correct?s.truth:s.decision;
  const flip=correction==null?0:Math.max(0,1-Math.abs(correction-.32)/.16);
  const w=17+(view.reducedMotion || correct?0:3*bounce(age))-15*flip;
  rect(ctx,172-w,28,2*w,34,bright);
  if(w>=13) (vote?check:cross)(ctx,172,45,dark);
  // Give a deliberate switch time to settle. Only a wrong change
  // needs a second tap. Never point at a corrected or untouched vote.
  if(correction==null && !view.retryHelp && s.diskChangedAt!=null &&
    (p-s.diskChangedAt)*s.duration>=600 && s.decision!==s.truth) actionSign(ctx,15,true);
}

const rankedVote='图案相同留勾，不同留叉，点一下切换';
const diskVote = {
  winAnimationMs:500,
  sprintPrompt:rankedVote,
  sprintTip:'看右边白底选中的符号。选反了可以再点，选对了就停手。',
  instruction:s=>s.campaignPrecision?'相同留勾，不同留叉，点一下切换':rankedVote,
  replayVariant: s => s.decision===s.truth,
  retryPlan(p,s) {
    if (s.decision===s.truth) return null;
    return {at:p+Math.min(650/s.duration,(1-p)/2),text:'白条到菱形，切一次就停'};
  },
  precisionTip: '翻牌后，对就等，错只切一次',
  observeTap(p,s,receipt) {
    if (p<s.reveal) {
      s.diskEarlyAt=p;
      if (receipt) receipt.ignored=true;
      return;
    }
    s.diskChanges=(s.diskChanges || 0)+1;
    s.diskChangedAt=p;
  },
  // Every effective tap flips exactly once. A correct result reached with
  // zero or one change is necessarily the shortest solution for this pair.
  perfect(_p,s) { return s.decision===s.truth && (s.diskChanges || 0)<=1; },
  review(_p,s) {
    const mark=s.truth?'勾':'叉';
    return s.diskChanges%2 ? '只切一次，留'+mark : '开局已选'+mark+'，不用点';
  },
  // A deliberate switch can start confirmation immediately. When the
  // default was right, reserve time to inspect both labels before settling.
  solved: (p,s) => s.decision===s.truth && (s.diskChanges>0 || (p-s.reveal)*s.duration>=1600),
  retryHint: s => s.truth ? '刚才图案相同，该留勾' : '刚才图案不同，该留叉',
  outcome(ctx,p,s,hit,at=1,view={}) {
    if(s.campaignPrecision && view.reducedMotion) p=1;
    if (hit && p<.06) return diskVote.draw(ctx,at,s);
    if (hit) return diskReunion(ctx,p,s);
    if (s.campaignPrecision) return readDisks(ctx,at,s,view,p);
    diskVote.draw(ctx,1,s);
    const x=s.truth ? 249 : 292;
    rect(ctx,x-18,79,36*p,3,bright);
    cross(ctx,322,12);
  },
  demo: s => s.decision === s.truth ? [] : [s.reveal + 0.19],
  hint: (p,s) => !s.campaignPrecision ? (p<s.reveal?'等软盘图案出现':'相同留勾，不同留叉，选对就停') :
    p<s.reveal ? (s.diskEarlyAt!=null?'先等锁打开':'等两张都亮') : '相同留勾，不同留叉',
  draw(ctx, p, s, view={}) {
    if (s.campaignPrecision) {
      readDisks(ctx,p,s,view);
      return compareHelp(ctx,p,s,view,false);
    }
    floppy(ctx,69,s.left,p>=s.reveal);
    floppy(ctx,146,s.right,p>=s.reveal);
    path(ctx, middle, 3, [187, 40, 211, 40, 204, 33]);
    path(ctx, middle, 3, [211, 40, 204, 47]);
    votePanel(ctx,s);
  },
};

export const artA = {
  moon,
  'lamp-blanket': blanket,
  count: kettle,
  'strange-01': ghostPass,
  'strange-03': headlights,
  'strange-02': shadow,
  'strange-12': diskVote,
};
