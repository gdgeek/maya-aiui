// The net forecasts where the insect will be when the stroke lands.
// Every signal stays on that net, including the optional passenger.
import {defineMarketGame,clamp,hop,glint,bright,middle,quiet,path,box,rect,circle,check,drawProp} from './night-market-common.js';

import {rabbit,carrotGlider,boardingX,boardingY} from './catalog-art.js';

const centre=9, reset=.045;
const recovering=(p,s)=>p<s.readyAt;
function shadow(p,s) {
  const [a,b,c]=s.passes;
  const gap=p<a ? .40 : p<b ? b-a : p<c ? c-b : .40;
  const t=p<b ? p-a : p<c ? p-b : p-c;
  const wave=Math.sin(Math.PI*t/gap);
  // Larger loops take longer. Scaling distance by duration keeps the
  // velocity continuous at each crossing and slows the marker in the net.
  const sign=p<b?-s.side:p<c?s.side:-s.side;
  const x=s.targetX+sign*gap*240*wave*(.3+.7*wave*wave);
  return {x,y:46+6*Math.sin(16*p+s.phase)};
}
const offset=(p,s)=>Math.abs(shadow(p,s).x-s.targetX);
const ready=(p,s)=>!s.verdict && !recovering(p,s) && p+s.delay<=1;
const lit=(p,s)=>ready(p,s) && offset(p,s)<=s.radius;
const precise=s=>s.hit && Math.abs(s.swattedAt.x-s.targetX)<=centre;

function create(random,params) {
  const side=random()<.5?1:-1, longFirst=random()<.5;
  const jitter=random()*.018, phase=random()*Math.PI*2;
  const tempo=Math.floor(random()*3), guest=random()<.5?1:2;
  const a=[.131,.19,.251][tempo]+jitter;
  const s={side,longFirst,targetX:side>0?params.targetX:356-params.targetX,
    radius:params.radius,delay:params.delay,phase,tempo,guest,boarded:false,
    passes:[a,a+(longFirst ? .33 : .25),a+.58],strikeAt:null,readyAt:0,
    hit:false,swattedAt:null,landed:false,missAt:null};
  if(params.decoy) s.decoy=true;
  // Keep the very last edge hit. A stroke already in flight can land
  // after this time, so advance checks it before ending an idle round.
  let lo=s.passes[2],hi=1-s.delay;
  for(let i=0;i<42;i++) {
    const mid=(lo+hi)/2;
    if(offset(mid,s)<=s.radius) lo=mid; else hi=mid;
  }
  s.last=hi;
  return s;
}

const connects=s=>Math.abs(s.swattedAt.x-s.targetX)<=s.radius;
const finalStrike=s=>connects(s) || s.taps>=2 || s.readyAt>=s.last;

function advance(p,s) {
  if(s.verdict) return;
  if(s.strikeAt!=null && p>=s.strikeAt) {
    s.landed=true;
    s.hit=connects(s);
    if(finalStrike(s)) {
      s.verdict=s.hit?'win':'lose';
      p=s.strikeAt;
    } else {
      s.missAt=s.strikeAt;
      s.strikeAt=null;
    }
  }
  if(!s.verdict && s.strikeAt==null && p>=s.last) {
    s.verdict='lose';
    p=s.last;
  }
  s.tick=Math.floor(1200*clamp(p)+1e-7);
}

function plan(p,s) {
  if(s.verdict || s.taps>=2) return null;
  if(s.strikeAt!=null && connects(s)) return null;
  // Do not divert a player who can still hit on this pass.
  if(lit(p,s)) return;
  const earliest=Math.max(p+241/s.duration,s.readyAt+51/s.duration);
  let at=s.passes.find(t=>t>=earliest);
  // The net can reopen on the trailing half of the final pass, after
  // the star. Offer an ordinary catch with room on both sides.
  if(at==null && s.taps===1 && earliest<s.last-51/s.duration)
    at=(Math.max(earliest,s.passes[2])+s.last-51/s.duration)/2;
  return at==null?null:{at,text:s.taps?'还有一拍，到菱形再点':'等拍子再亮，到菱形再点'};
}

// Split at the outer turns, well away from every playable window.
function pass(p,s) {
  const [a,b,c]=s.passes;
  return p<(a+b)/2 ? 0 : p<(b+c)/2 ? 1 : 2;
}

// The late passenger gets a carrot glider, alongside the usual escorts.
function passenger(c,t,star) {
  const u=clamp((t-.16)/.75);
  if(!u) return;
  const x=-26+(boardingX+26)*(1-(1-u)**2),y=boardingY+3*hop(u,0,1);
  carrotGlider(c,x,y);
  if(star) glint(c,x+17,y-9,6);
}

function bug(c,x,y,p) {
  const flap=4*Math.sin(p*95);
  for(const d of [-1,1]) {
    path(c,middle,2,[x+d*3,y,x+d*11,y-9+flap,x+d*14,y-4+flap,x+d*5,y+2]);
    path(c,middle,2,[x+d*2,y+4,x+d*6,y+6,x+d*8,y+10]);
  }
  circle(c,x,y,4,middle,2);
  path(c,middle,2,[x,y+4,x-3,y+11]);
}

function duckWing(c,x,y) {
  // A round duck head, flat bill and folded wing echo the lead plane.
  c.fillStyle=bright;
  c.beginPath(); c.arc(x,y-7,10,0,Math.PI*2); c.fill();
  rect(c,x+8,y-7,9,4,bright);
  rect(c,x+3,y-11,3,3,'#080808');
  path(c,bright,2,[x-4,y-16,x-8,y-20,x,y-17]);
  path(c,bright,2,[x-20,y+2,x+23,y+2,x-6,y+12,x-20,y+2,x-4,y+6,x+23,y+2]);
  for(const d of [0,5]) rect(c,x-40-d,y+d,15,2,middle);
}

function departure(c,t,s,marked) {
  // Fold the escapee's wings into a little plane pointed at the finale.
  const start=172+(s.swattedAt?.x ?? s.targetX)-s.targetX;
  const x=start+(172-start)*clamp(t*2)+66*clamp((t-.6)/.4)**2;
  const y=54-25*clamp(t*3)-4*hop(t,.44,.55);
  drawProp(c,'ghost',x,y-3,28);
  if(s.longFirst) {
    rect(c,x-10,y-7,20,2,bright);
    for(const d of [-1,1]) rect(c,x+d*5-3,y-6,6,3,bright);
  } else {
    for(const d of [-1,1]) path(c,bright,2,[x+d*3,y-12,x+d*12,y-18,x+d*9,y-8]);
  }
  const wing=12+22*clamp(t*2);
  path(c,bright,3,[x-wing,y+4,x+wing,y+6,x-12,y+19,x-wing,y+4]);
  path(c,middle,2,[x-12,y+19,x-5,y+10,x+wing,y+6]);
  for(let i=0;i<3;i++) {
    const tail=x-wing-8;
    rect(c,tail-12-i*5,y+3+6*i,12+i*5,2,middle);
  }
  if(precise(s)) {
    glint(c,x+38,y-8,8);
    // One escort for the hit and one more for the unused swing.
    for(let i=0;i<3-s.taps;i++) {
      const u=clamp((t-.36-i*.1)/.53);
      if(!u) continue;
      // Leave a clear lane around the passenger. The lower escort
      // climbs into formation only after passing the carrot.
      const span=i ? (s.boarded?180:114) : 164;
      const py=s.boarded ? (i?78-12*u**3:21) : (i?62:26)-6*hop(u,0,1);
      duckWing(c,-24+span*(1-(1-u)**2),py);
    }
  }
  if(s.boarded) passenger(c,t,precise(s));
  if(!marked) check(c,172,68);
}

function paddle(c,s,y,on,star,guest,wake) {
  const x=s.targetX,r=s.radius, ink='#080808';
  path(c,middle,5,[x+r,y,x+r+26,y-9]);
  rect(c,x-r,y-11,2*r,22,on?bright:ink);
  box(c,x-r,y-11,2*r,22,on?bright:middle,2);
  // The mesh brightens just before entry. Only a solid face invites a tap.
  if(!on) {
    for(const d of [-2,2]) rect(c,x+d*9-1,y-10,2,20,quiet);
    for(const d of [-1,1]) {
      rect(c,x+d*21-4,y-1,8,2,quiet);
      const h=2+Math.round(7*wake), w=8-Math.round(4*wake);
      rect(c,x+d*7-w/2,y-h/2,w,h,middle);
    }
  }
  if(star) {
    for(let i=-9;i<=9;i++) {
      const w=1+Math.round(9*(1-Math.sqrt(Math.abs(i)/9)));
      rect(c,x-w,y+i,2*w,1,ink);
    }
  }
  // This passenger rides the handle. Keep its ears visible throughout
  // the entire eligible pass, even while the chosen strike is in flight.
  if(guest) rabbit(c,x+r-4,y-9,bright);
}

function draw(c,p,s,_params,end,view) {
  if(end!=null) return departure(c,view?.reducedMotion?1:end,s,view?.resultMarked);
  c.save();
  c.translate(172-s.targetX,8);
  if(s.verdict) p=s.tick/1200;
  if(s.decoy && !s.verdict && p<.35 && !lit(p,s)) {
    const x=s.targetX-36+64*p/.35, y=45;
    // A soft little eye across the same paddle. The real insect keeps
    // the notch silhouette and alone changes the white face.
    circle(c,x,y,4,middle,1.5);
    path(c,middle,2,[x-3,y-1,x-8,y-5]);
    path(c,middle,2,[x+3,y-1,x+8,y-5]);
  }
  const moving=s.strikeAt!=null, locked=recovering(p,s);
  const real=moving && s.verdict?s.swattedAt:shadow(p-s.delay,s);
  const on=lit(p,s), star=on && offset(p,s)<=centre;
  const swing=moving?clamp(1-(s.strikeAt-p)/s.delay):locked?clamp((s.readyAt-p)/(s.readyAt-s.missAt)):0;
  const y=26+20*swing;
  const guest=!s.verdict && pass(moving?s.strikeAt-s.delay:p,s)===s.guest;
  bug(c,real.x,real.y,view?.reducedMotion?0:p);
  // Open the eyes only on the incoming side of a real catch. A slow
  // return and a fast return give the same amount of advance notice.
  const lead=320/s.duration;
  const wake=!locked && !s.verdict && !view?.reducedMotion && lit(p+lead,s)
    ? clamp(1-(offset(p,s)-s.radius)/30) : 0;
  paddle(c,s,y,on,star,guest,wake);
  if(locked && !moving && !s.verdict) {
    // The first miss leaves a brief cross on the lifting net.
    rect(c,s.targetX-9,y-9,18,18,'#080808');
    for(const d of [-1,1]) path(c,bright,3,[s.targetX-6,y-6*d,s.targetX+6,y+6*d]);
  }
  c.restore();
}

export function campaignSwat(spec) {
  const game=defineMarketGame({...spec,
    handsOff:(_p,s)=>s.strikeAt!=null && finalStrike(s),
    prompt:'拍子变白就点，拍空还能补一次',
    instruction:s=>'拍子亮就点，第'+(s.guest+1)+'趟可接兔子',
    tip:'看拍子。变白就能拍，黑星最准。想带兔子去星海，等兔子坐上拍子再拍中。',
    precisionTip:'拍面出现黑星时点',
    guide:{...spec.guide,goal:'只看拍子，变白就点。两次机会，拍中一次就能过。',
      steps:['拍子会提前算好落点。变白就能拍，黑星出现时最准。','想接兔子，等它坐上拍子。拍中后它会跟着码鸭飞进星海。'],
      result:'拍中了！小幽灵坐上纸飞机，准备穿星海。'},
    replayVariant:s=>s.side*(1+Number(s.longFirst)+2*s.tempo+6*(s.guest-1)),
    guestPass:(p,s)=>pass(p,s)===s.guest,
    contactLit:lit,replanOnTap:true,retryPlan:plan,
  },{
    create,advance,draw,precise,
    demo:s=>[s.passes[0]],
    tap(p,s) {
      if(!ready(p,s)) return false;
      s.availableAt=s.readyAt;
      s.swingAt=p;
      s.strikeAt=p+s.delay;
      s.swattedAt=shadow(p,s);
      // A near miss just before the final approach used to leave as
      // little as 160 ms to react. Shorten only the lift after impact.
      const lift=!s.taps && !connects(s)
        ? clamp(s.last-s.strikeAt-320/s.duration,.016,reset) : reset;
      s.readyAt=s.strikeAt+lift;
      s.boarded=pass(p,s)===s.guest && connects(s);
      s.landed=false;
    },
    timeout:s=>s.hit,
    hint(p,s) {
      if(s.strikeAt!=null) return '等落拍';
      if(recovering(p,s)) return '拍空了，等抬起';
      const guest=pass(p,s)===s.guest;
      if(lit(p,s)) {
        if(offset(p,s)<=centre) return guest?'黑星，接兔子！':'黑星，拍！';
        return guest?'点一下接兔子':'亮了，拍！';
      }
      if(guest) return '兔子来了，等拍子亮';
      return s.taps?'还有一拍，等亮':'拍子变白就点';
    },
    retry:s=>s.taps>=2?'两拍都偏了，拍面变白再点':s.strikeAt!=null?'最后一趟拍偏了，下次等白':s.taps?'拍空了，抬起后等它再亮':'错过了，拍面变白就点',
    review:s=>(s.swattedAt?.x ?? s.targetX)<s.targetX?'偏左了，等拍面出现黑星':'偏右了，等拍面出现黑星',
  });
  // Hold the actual empty swing. Replay the closest available approach
  // from this same route, stopping at a plain white catch before the star.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,t,s,true,p,view);
    if(lesson?.source!==s) {
      const miss=s.swingAt??s.last;
      const pose={...s,verdict:null,strikeAt:null,readyAt:s.availableAt??0,landed:false};
      let at=null;
      for(const centreAt of s.passes) {
        if(centreAt<pose.readyAt) continue;
        let lo=Math.max(pose.readyAt,centreAt-.14),hi=centreAt;
        for(let i=0;i<13;i++) {
          const mid=(lo+hi)/2;
          if(lit(mid,pose)) hi=mid;
          else lo=mid;
        }
        if(at==null || Math.abs(hi-miss)<Math.abs(at-miss)) at=hi;
      }
      lesson={source:s,pose,miss,at:at??s.last-1/1200};
    }
    const {pose,miss,at}=lesson;
    const from=Math.max(pose.readyAt,at-400/s.duration);
    const time=view.reducedMotion?at:t<.3?miss:from+(at-from)*clamp((t-.3)/.45);
    game.draw(c,time,pose,view);
    if(!view.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}
