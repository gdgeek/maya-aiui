import {
  hop, glint, drawProp, arrow, check, bright, middle, quiet, path, box, rect, circle, clamp, marketTick, advanceTicks, defineMarketGame,
} from './night-market-common.js';

const triangular = phase => 1 - Math.abs(((phase % 1) + 1) % 1 * 2 - 1);
const seconds = state => (state.duration || 6500) / 1000;
const fail = (state, reason) => { state.reason = reason; state.verdict = 'lose'; };


const ink = '#080808';
function disc(c,x,y,r,color) {
  c.fillStyle=color; c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fill();
}
function face(c,x,y,color) {
  disc(c,x-6,y,2,color); disc(c,x+6,y,2,color);
  path(c,color,2,[x-4,y+5,x,y+8,x+4,y+5]);
}
function down(c,x,y,color=bright) {
  path(c,color,2,[x,y-7,x,y+5,x-5,y,x,y+5,x+5,y]);
}
function dots(c,x,y,to) {
  for(let j=y;j<=to;j+=6) rect(c,x-1,j,2,3,middle);
}
// An upward caret below a missed target stays visible on the still frame.
function missedSpot(c,x,y) {
  path(c,bright,2,[x-5,y+5,x,y,x+5,y+5]);
}
// The check and centre sparkle stay legible after the brief impact.
// Use the actual contact tick, including when the host skipped frames.
// The final contact continues into the existing result animation.
function impact(s,at,end,view) {
  if (view?.reducedMotion || s.verdict==='lose') return 1;
  if (end!=null) return Math.abs(at-s.tick/1200)<1e-7 ? clamp(end*2) : 1;
  return clamp((s.tick/1200-at)*(view?.duration||s.duration)/320);
}

function knifeAt(phase, fromRight) {
  return 202 + (fromRight ? 94 : -94)*Math.cos(phase*2*Math.PI);
}
const cutTime=.065;
const lastCut=1-cutTime;
const overGap=s=>!s.chopping && s.cuts.some(i=>Math.abs(s.knifeX-s.seams[i])<=s.tolerance);
function openSeam(s) {
  return s.seams.findIndex((x,i)=>!s.cuts.includes(i) && Math.abs(x-s.knifeX)<=s.tolerance);
}

// On the return sweep the blade travels monotonically towards its start.
// Stop only after an uncut bracket has passed completely, or there is
// no time to land another cut. A cut already in flight always gets to land.
function missedReturn(s,p) {
  if(p>lastCut) return true;
  if(p-s.pausedSweep+s.phase<.5) return false;
  const dir=s.fromRight?1:-1;
  return s.seams.some((x,i)=>!s.cuts.includes(i) && dir*(s.knifeX-x)>s.tolerance);
}

// Keep the campaign blade at the centre. Slide the cake underneath
// using the original relative distances, including pauses during cuts.
// Ease back into the full-sized celebration without moving the physics.
function cakeX(s,x,end) {
  if(!s.cutMarks) return x;
  const t=end==null?0:clamp(end/.34);
  const live=172+.82*(x-s.knifeX);
  return live*(1-t)+x*t;
}
const cutReady=(p,s)=>!s.chopping && !s.verdict && p<=lastCut ? openSeam(s) : -1;
// Both campaign cuts must land on a star. Allow time to react to each
// flash between display frames, keeping a white-only edge on either side.
// Only the campaign records individual cut marks. Ranked keeps its width.
const centredCut=(s,offset)=>offset<=s.tolerance*(s.cutMarks ? .75 : .5);

// Once the bills leave, each guest turns towards the paying cake and
// throws up a mitten. The nearer guest sees the treat first.
function thankPayer(c,x,y,side,d,t) {
  const a=x+d*4*t, r=4.5*t;
  for(const eye of [a-7,a+7]) {
    if(r<1.5) path(c,ink,2,[eye-3,y,eye,y-3,eye+3,y]);
    else {
      path(c,ink,1,[eye,y+3,eye-r,y+3-r,eye-r,y+3-1.6*r,
        eye-r*.5,y+3-2*r,eye,y+3-1.5*r,eye+r*.5,y+3-2*r,
        eye+r,y+3-1.6*r,eye+r,y+3-r,eye,y+3]);
      c.fillStyle=ink;
      c.fill();
    }
  }
  path(c,ink,2,[a-5,y+6,a-2,y+10,a+2,y+10,a+5,y+6]);
  const u=side+8*d, v=y+3-16*t;
  path(c,bright,3,[side-d,y+7,u,y+3,u,v]);
  for(const finger of [-1,0,1]) path(c,bright,2,[u,v,u+finger*4,v-5]);
}

const riceCut = {
  review: s => s.taps>2 ? '试试两刀切完' : '刀尖再靠近缝心',
  precise: s => s.taps === s.seams.length && centredCut(s,s.worstOffset),
  retry: s => s.reason === 'body-cut' ? '切偏了，刀尖进白框再切' : '两条缝各一刀，回程也能切',
  create(random, params) {
    const fromRight = random() < 0.5;
    const phase = random() * 0.04;
    return { seams: [148 + random()*27, 228 + random()*28], cuts: [], phase, fromRight,
      pausedSweep: 0, worstOffset: 0, pieces: [{ left: 108, right: 296 }], chopping: false, chopAt: -1, bladeDrop: 0,
      knifeX: knifeAt(phase, fromRight), cutX: null, tolerance: params.tolerance ?? 10 };
  },
  advance(progress, state) {
    advanceTicks(state, progress, (_dt, p) => {
      if (!state.chopping) {
        state.bladeDrop = 0;
        state.knifeX = knifeAt(p - state.pausedSweep + state.phase, state.fromRight);
        if(state.cutMarks && missedReturn(state,p)) fail(state,'missed-return');
        return;
      }
      state.bladeDrop = Math.min(30, (p - state.chopAt) / cutTime * 30);
      // Avoid losing the final legal campaign tick to subtraction rounding.
      if (state.cutMarks ? p+1e-10<state.chopAt+cutTime : state.bladeDrop<30) return;
      state.bladeDrop=30;
      const index = state.seams.findIndex(x => Math.abs(x - state.cutX) <= state.tolerance);
      if (index < 0) return fail(state, 'body-cut');
      if (!state.cuts.includes(index)) {
        const seam = state.seams[index];
        const pieceIndex = state.pieces.findIndex(piece => piece.left < seam && piece.right > seam);
        if (pieceIndex >= 0) {
          const piece = state.pieces[pieceIndex];
          state.pieces.splice(pieceIndex, 1, { left: piece.left, right: seam - 3 }, { left: seam + 3, right: piece.right });
          state.cuts.push(index);
          if (state.cutMarks) state.cutMarks.push({at:p,centred:centredCut(state,Math.abs(state.cutX-seam))});
        }
      }
      // Resume from the cut rather than teleporting past the next seam.
      state.pausedSweep += p - state.chopAt;
      state.worstOffset = Math.max(state.worstOffset, Math.abs(state.cutX - state.seams[index]));
      state.chopping = false;
      if (state.pieces.length === state.seams.length+1) state.verdict = 'win';
    });
  },
  tap(progress, state) {
    if (state.chopping) return false;
    state.cutX = state.knifeX;
    state.chopping = true;
    state.chopAt = progress;
    return null;
  },
  timeout(state) { return state.pieces.length === state.seams.length+1; },
  demo(s) {
    const order = s.fromRight ? [...s.seams].reverse() : s.seams;
    return order.map((x,i) => Math.acos((x-202)/(s.fromRight ? 94 : -94))/(2*Math.PI)-s.phase+i*cutTime);
  },
  hint(_p,s) { return s.chopping ? '切！' : s.cuts.length ? '再切另一条虚线' : '刀尖对准虚线就点'; },
  miss(c,t,s) {
    // The cakes sweat. Point only at seams that still need cutting.
    s.seams.forEach((x,i)=>{
      if(!s.cuts.includes(i)) missedSpot(c,cakeX(s,x),77+5*(1-t)-2*hop(t));
    });
    for(const side of [-1,1]) {
      const x=side<0?97:307, y=37+23*t;
      path(c,middle,2,[x,y-6,x-2,y,x+2,y,x,y-6]);
      disc(c,x,y,3,middle);
      if(t<0.75) rect(c,x+side*(4+9*t),41-12*hop(t),3,3);
    }
  },
  draw(c, _p, s, _params, end) {
    const cake=s.cutMarks && end==null ? middle : bright;
    const edges=[108,...s.seams,296].map(x=>cakeX(s,x,end));
    // The first piece cut free offers to pay. A return pass can reverse
    // the order, so follow the cuts rather than the starting direction.
    const treat=end!=null && s.cutMarks && riceCut.precise(s) ? clamp((end-.55)/.37) : 0;
    const count=edges.length-1;
    const payer=s.cuts[0]===s.seams.length-1?count-1:0;
    const host=(edges[payer]+edges[payer+1]+(payer?8:-8))/2;
    if(s.cutMarks) path(c,quiet,2,[edges[0]-6,74,edges.at(-1)+6,74]);
    else path(c,middle,4,[90,74,311,74]);
    for(let i=0;i<count;i++) {
      const l=edges[i]+(s.cuts.includes(i-1)?9:1), r=edges[i+1]-(s.cuts.includes(i)?9:1);
      const order=s.cutMarks && payer ? count-1-i : i;
      const lift=end==null?0:18*hop(end,order*0.17,0.55);
      rect(c,l+4,39-lift,r-l-8,31,cake); rect(c,l,43-lift,r-l,23,cake);
      const cx=(l+r)/2, y=50-lift;
      if (!s.cutMarks) face(c,cx,y,ink);
      else if (end!=null) {
        // The three customers celebrate in the order the bill was split.
        const thanks=treat && order ? clamp((end-(order===1 ? .64 : .78))/.19) : 0;
        if(thanks) thankPayer(c,cx,y,payer?r:l,payer?1:-1,thanks);
        else for(const d of [-1,1]) path(c,ink,2,[cx+d*6-3,y+1,cx+d*6,y-2,cx+d*6+3,y+1]);
        const curl=i===payer && s.dumplingCurl ? clamp((end-.42)/.34) : 0;
        if(curl) {
          // The first freed cake tries on the dumpling's whiskers.
          // A flying pair spins once before settling below the shades.
          const spin=s.dumplingCurl==='flying'?Math.abs(Math.cos(Math.PI*curl)):1;
          const width=Math.min(15,(r-l)/2-3)*curl*(.3+.7*spin);
          for(const d of [-1,1]) path(c,ink,3,[cx,y+6,cx+d*width*.6,y+8,cx+d*width,y+3]);
        } else if(!thanks) disc(c,cx,y+7,3+2*hop(end,order*0.17,0.55),ink);
        if(treat && i===payer) {
          const top=y-4-3*(1-treat);
          rect(c,cx-12,top,24,3,ink);
          for(const d of [-1,1]) {
            rect(c,cx+d*6-5,top,10,7,ink);
            rect(c,cx+d*6-3,top+1,2,2,bright);
          }
          glint(c,cx+(payer?17:-17),top,4+4*hop(treat,0,1));
        }
      } else {
        const look=clamp((172-cx)/18,-1,1)*2;
        for(const d of [-1,1]) {
          if(s.chopping && Math.abs(172-cx)<36) rect(c,cx+d*6-3,y-1,6,2,ink);
          else disc(c,cx+d*6+look,y,2,ink);
        }
        if(s.chopping && Math.abs(172-cx)<36) disc(c,cx,y+7,3,ink);
        else path(c,ink,2,[cx-4,y+5,cx,y+8,cx+4,y+5]);
      }
      if(end!=null && end>order*0.17) {
        // Three individual bills, as requested by the rice cakes.
        drawProp(c,'bill',cx+(host+(i-(count-1)/2)*17-cx)*treat,
          21-0.56*lift-2*hop(treat,0,1)+3*(i===1?-1:1)*treat,21);
      }
    }
    s.seams.forEach((seam,i)=>{
      const x=edges[i+1];
      if(s.cuts.includes(i)) {
        if(!s.cutMarks || (end!=null && !treat)) check(c,x,52);
        return;
      }
      const aligned = s.cutMarks ? cutReady(_p,s)===i : Math.abs(s.knifeX-seam)<=s.tolerance;
      const w=s.cutMarks ? .82*s.tolerance:s.tolerance;
      path(c,aligned?bright:middle,aligned?3:1,[x-w,30,x-w,34,x+w,34,x+w,30]);
      rect(c,x-9,47,18,14,cake);
      for(let y=33;y<71;y+=7) rect(c,x-2,y,4,4,y<39?(aligned?bright:cake):ink);
    });
    if(s.fakeSeam!=null && end==null) {
      const x=cakeX(s,s.fakeSeam);
      path(c,quiet,2,[x-5,43,x+5,48,x-5,53,x+5,58,x-5,63]);
    }
    if(end!=null) return;
    const x=s.cutMarks?172:s.reason==='body-cut'?s.cutX:s.knifeX, y=29+s.bladeDrop;
    if(s.cutMarks) {
      const i=cutReady(_p,s), lit=i>=0;
      // The stamp opens as an uncut seam approaches on either pass.
      // Its entire fill signals a legal press. Precision lives inside it.
      const gap=Math.min(...s.seams.map((v,j)=>s.cuts.includes(j)?Infinity:Math.abs(s.knifeX-v)));
      const w=9+6*clamp(1-(gap-s.tolerance)/26);
      const color=lit ? bright : middle;
      const blade=[x,y,x-w,y-15,x-w,y-20,x+w,y-20,x+w,y-15,x,y];
      // The outline stays readable as the descending blade crosses the
      // cake. Neither the blade nor its seam asks for a second tap.
      if(s.chopping || s.lifting) {
        path(c,ink,7,blade);
        c.fillStyle=ink;
        c.fill();
        rect(c,x-5,y-26,10,10,ink);
      }
      path(c,color,3,blade);
      rect(c,x-3,y-26,6,10,color);
      if(lit) {
        c.fillStyle=bright;
        c.fill();
        if(centredCut(s,Math.abs(s.knifeX-s.seams[i]))) centreStar(c,x,y-13,ink);
      }
    } else {
      path(c,bright,3,[x,y,x,y-17,x+12,y-17,x+12,y-8,x,y]);
      path(c,middle,6,[x+10,y-17,x+22,y-24]);
      if(!s.chopping&&!s.verdict) down(c,x-10,22);
    }
    if(s.reason==='body-cut') path(c,ink,3,[x-7,44,x+5,50,x-4,57,x+7,66]);
  },
};

// Finish any committed cut on a private copy. Its actual landing tick
// pauses the sweep, so the remaining centres move by that exact delay.
function riceRetry(p,s) {
  if(!s.chopping && s.seams.some((x,i)=>!s.cuts.includes(i) && Math.abs(x-s.knifeX)<=s.tolerance)) return;
  const copy={...s,cuts:[...s.cuts],pieces:[...s.pieces],cutMarks:[...s.cutMarks]};
  if(copy.chopping) riceCut.advance(copy.chopAt+0.067,copy);
  if(copy.verdict) return null;
  const passes=[];
  copy.seams.forEach((x,i)=>{
    if(copy.cuts.includes(i)) return;
    const centre=Math.acos((x-202)/(s.fromRight?94:-94))/(2*Math.PI);
    for(const phase of [centre,1-centre]) passes.push({i,at:phase-s.phase+copy.pausedSweep});
  });
  passes.sort((a,b)=>a.at-b.at);
  const chosen=[], times=[];
  for(const pass of passes) {
    const at=pass.at+times.length*cutTime;
    if(chosen.includes(pass.i) || at<p+240/s.duration || at+0.066+50/s.duration>1) continue;
    chosen.push(pass.i);
    times.push(at);
  }
  if(times.length+copy.cuts.length!==copy.seams.length || !times.length) return null;
  return {at:times[0],remaining:times.slice(1),text:copy.cuts.length?'第2下 · 到菱形再切':'跟菱形切，瞄准黑星'};
}

export function campaignRice(spec) {
  const game=defineMarketGame({...spec,completedSteps:s=>s.cuts.length,
    objectLed:(p,s)=>s.chopping || p<=lastCut,
    handsOff:(_p,s)=>s.chopping && s.cuts.length===s.seams.length-1,
    prompt:'看刀，亮了就切',
    instruction:s=>s.fakeSeam!=null ? '切'+(s.seams.length===3?'三':'两')+'道实缝，刀亮才切' :
      (s.fromRight?'右缝':'左缝')+'先到，刀亮就切',
    readyCue:(p,s)=>cutReady(p,s)>=0,
    replayVariant:s=>Number(s.fromRight),replanOnTap:true,retryPlan:riceRetry,
    tip:'盯住中间的刀。变白就切，错过可等年糕滑回来。',
    precisionTip:'刀里出现黑星时各切一次',
    guide:{...spec.guide,steps:['年糕滑过时，刀亮就点。','刀再亮，再切一刀。']},
    lessonSteps:()=>['只看中间的刀。刀里有黑星就切。','刀再次变白再切，回程也能切。'],
  },{
    ...riceCut,
    review:s=>s.taps>s.seams.length?(s.fakeSeam!=null?'每道实缝只切一刀':'试试两刀切完'):'等刀里有黑星再切',
    retry:s=>s.reason==='missed-return'?'错过回程，下次刀亮就切':s.reason==='body-cut'?'切偏了，下次刀亮再切':
      s.fakeSeam!=null?'下次刀亮时切，每条实缝各一次':'下次刀亮时切，两条缝各一次',
    // A second press in an open gap still costs precision, but the blade
    // glides through so the next seam keeps its original beat.
    busy:overGap,
    tap(p,s) {
      if(overGap(s)) return null;
      return riceCut.tap(p,s);
    },
    hint(_p,s) {
      if(s.chopping) return '等刀抬起';
      if(_p>lastCut) return '来不及落刀了';
      if(overGap(s)) return '等另一条缝';
      const i=openSeam(s);
      if(i<0) return s.cuts.length?'等刀再亮':'等刀变白';
      return centredCut(s,Math.abs(s.knifeX-s.seams[i]))?'正中，切！':'刀亮了，切！';
    },
    create(random,params) {
      const s={...riceCut.create(random,params),cutMarks:[]};
      if(spec.campaignTier===2) {
        s.seams=[140+random()*4,196+random()*6,250+random()*7];
        s.fakeSeam=169+random()*2;
      } else if(spec.campaignTier) s.fakeSeam=(s.seams[0]+s.seams[1])/2;
      return s;
    },
    draw(c,p,s,params,end,view) {
      // A contact lasts only one physics tick. Let the blade spring back
      // from the actual landing even on slower displays. Never cover a cue.
      const elapsed=s.cutMarks.length ? (s.tick/1200-s.cutMarks[0].at)*(view?.duration||s.duration) : -1;
      const lifting=end==null && !view?.reducedMotion && !s.chopping && !s.verdict &&
        elapsed>=0 && elapsed<150 && cutReady(p,s)<0;
      riceCut.draw(c,p,lifting?{...s,lifting,bladeDrop:30*(1-elapsed/150)**2}:s,params,end);
      s.cutMarks.forEach(({at,centred},i)=>{
        const x=cakeX(s,s.seams[s.cuts[i]],end), t=impact(s,at,end,view);
        const fresh=(s.tick/1200-at)*(view?.duration||s.duration)<400;
        if(centred && (end!=null || (fresh && cutReady(p,s)<0))) glint(c,x,65,4);
        if(t>=1) return;
        // The grains follow the opening as the cake slides away.
        for(const d of [-1,1]) {
          const u=x+d*(7+16*t), y=35-12*hop(t,0,1);
          disc(c,u,y,2.4-1.3*t,bright);
          disc(c,u+d*5,y-4,1.4,middle);
        }
      });
    },
  });
  // Hold the actual contact, lift the blade, then bring one uncut seam
  // under it. Settle the star before retry appears. Keep any earned gap.
  return {...game,outcome(c,t,s,hit,p,view) {
    if(hit) return game.outcome(c,view?.reducedMotion?1:t,s,true,p,view);
    if(view?.reducedMotion) t=1;
    if(t<=.20) return game.draw(c,p,s,view);
    const target=s.seams.filter((_,i)=>!s.cuts.includes(i))
      .reduce((x,y)=>Math.abs(x-s.knifeX)<=Math.abs(y-s.knifeX)?x:y,Infinity);
    const lift=clamp((t-.20)/(.35-.20)), slide=clamp((t-.35)/(.61-.35));
    const ease=slide*slide*(3-2*slide);
    game.draw(c,0,{...s,reason:null,verdict:null,chopping:lift<1 && s.chopping,
      bladeDrop:s.bladeDrop*(1-lift),knifeX:s.knifeX+(target-s.knifeX)*ease},
      {reducedMotion:true});
  }};
}

const brushAt = (s,p) => {
  // The soapy brush enters along the same rail it will scrub. A press
  // during the approach really lowers it and may reach the first spots.
  if(s.entry) return p<s.entry ? 27+84*p/s.entry : 111+170*triangular((p-s.entry)*s.sweep);
  const distance = 170 * triangular(s.phase+p*s.sweep);
  return s.fromRight ? 281-distance : 111+distance;
};

// Include a reversal inside the stroke. The first cleaning tick is the
// tick after the tap, and a stroke cannot travel past the round deadline.
function strokeRange(s,p) {
  const first=(Math.floor(p*1200+1e-7)+1)/1200;
  const last=Math.min(1,Math.floor((p+s.stroke)*1200)/1200);
  const a=brushAt(s,first), b=brushAt(s,last);
  // Entry and the first pass both move right. The first reversal is
  // at the far rim, never at the join between those two straight runs.
  const phase=s.entry ? -s.entry*s.sweep : s.phase;
  const turn=Math.max(s.entry ? .5:0,Math.ceil((phase+s.sweep*first)*2)/2);
  const tick=(turn-phase)/s.sweep*1200;
  const c=tick<=last*1200?brushAt(s,Math.round(tick)/1200):a;
  return [Math.min(a,b,c)-s.radius,Math.max(a,b,c)+s.radius];
}

// A patch earns its note only when its last spot disappears.
function cleanPatches(s) {
  let mask=3;
  for(let i=0;i<s.stains.length;i++) {
    if(!s.stains[i].clean) mask&=~(i<s.patchSplit?1:2);
  }
  return mask;
}

// Keep the eyes, waiting cue and star on the same pixel. The pan slides
// underneath, lifting to the bristles for the duration of the real stroke.
// Compress horizontal travel so even the longest entry fits on glasses.
function scrubHead(c,p,s,view) {
  const x=172,y=32,scale=.56,down=p<=s.downUntil;
  const aim=view?.cue==null && !s.verdict && !down && p<1;
  const ready=aim && patchReach(s,p);
  const soon=p+200/(view?.duration||s.duration);
  const wake=aim && !ready && soon<1 && patchReach(s,soon);
  const left=x+(102-s.brushX)*scale, top=down?37:53;
  path(c,quiet,7,[left+99,top+15,left+122,top+5]);
  rect(c,left,top,102,30,quiet);
  if(s.cleanDecoy!=null) {
    const a=x+(s.cleanDecoy-s.brushX)*scale;
    circle(c,a,top+16,8,middle,1.5);
    path(c,middle,2,[a-4,top+16,a-1,top+19,a+4,top+13]);
  }
  for(const v of s.stains) {
    if(v.clean) continue;
    const a=x+(v.x-s.brushX)*scale,b=top+15+(v.y-49)*.8;
    disc(c,a,b,5,ink);
    disc(c,a+3,b-3,3,ink);
    disc(c,a-4,b+3,2.5,ink);
  }
  path(c,middle,5,[x,y-7,x+6,y-20]);
  for(let i=-10;i<=10;i+=5)
    path(c,down?ink:ready?bright:middle,3,[x+i,y+8,x+i+(down?2:0),down?61:48]);
  rect(c,x-19,y-8,38,16,ready?bright:ink);
  box(c,x-19,y-8,38,16,ready?bright:middle,2);
  if(ready) {
    for(let i=-6;i<=6;i++){
      const half=[6,3,2,1,1,0,0][Math.abs(i)];
      rect(c,x-half,y+i,2*half+1,1,ink);
    }
  } else {
    // Opening eyes anticipate the next whole patch. Only a real star
    // invites a tap. The closed eyes stay closed throughout a stroke.
    const h=down?2:wake?8:4,w=down?7:4;
    const gaze=down || wake || view?.reducedMotion?0:2*Math.sign(brushAt(s,p+.001)-s.brushX);
    for(const d of [-1,1]) rect(c,x+d*7+gaze-w/2,y-h/2,w,h,middle);
    if(down && !view?.reducedMotion) {
      const t=clamp((p-s.lastTap)/s.stroke);
      for(const d of [-1,1]) circle(c,x+d*(15+9*t),44-15*t,2+2*hop(t),middle,1.5);
    }
  }
}

const precisePan=s=>!s.pressedWhileDown && panScrub.precise(s);

// The same motion that brought the brush in gives the reflection its
// hat. Keep the silhouette in the space above the middle duck.
function sudsHat(c,s,x,t,side) {
  const y=34-4*hop(t,0,1), h=clamp(t*2);
  if(!h) return;
  if(s.entry) {
    for(const d of [-1,1,0]) {
      const u=x+12*d*h,v=y-(d?9:17)*h,r=(d?9:12)*h;
      disc(c,u,v,r,bright);
      if(h>.6) disc(c,u-3,v-3,2,ink);
    }
  } else if(s.sweep>1.4) {
    path(c,bright,3,[x-15,y,x-21,y-20*h,x-9,y-11*h,x,y-27*h,
      x+9,y-11*h,x+21,y-20*h,x+15,y,x-15,y]);
    if(h>.6) glint(c,x,y-7,4);
  } else {
    const tip=x+22*side*h;
    path(c,bright,3,[x-16*side,y,x-5*side,y-22*h,x+8*side,y-24*h,
      tip,y-12*h,x+10*side,y-15*h,x+16*side,y,x-16*side,y]);
    disc(c,tip,y-10*h,4*h,bright);
  }
  rect(c,x-16,y-3,32,4,bright);
}

function duckling(c,a,b,dir) {
  rect(c,a-5,b-7,10,14,bright);
  rect(c,a-7,b-5,14,10,bright);
  rect(c,a+dir*3-2,b-9,4,3,bright);
  rect(c,a-dir-1,b-4,3,3,ink);
  const beak=dir<0?a+2:a-10;
  rect(c,beak,b,8,5,ink);
  rect(c,beak+1,b+2,6,1,bright);
}

// Each patch's reflection splits into one pixel duckling per actual
// stain. Keep the two families on their original sides of the pan.
function duckBrood(c,s,t,first) {
  s.stains.forEach(({x,y},i)=>{
    const order=(first>0)===s.fromRight?i:4-i;
    const dir=x<193?-1:1, u=clamp((t-order*.04)/.82);
    const a=Math.round(193+dir*48+(x-193-dir*48)*u);
    const b=Math.round(49+(y-49)*u-5*hop(u,0,1));
    duckling(c,a,b,dir);
  });
}

// The last patch blows a kiss. The reflection catches it on one wing.
function catchKiss(c,d,t) {
  const u=clamp((t-.59)/.29);
  if(!u) return;
  const lift=clamp((u-.25)/.65);
  path(c,ink,3,[193+d*16,58,193+d*29,56-18*lift,193+d*31,61-11*lift,193+d*22,65,193+d*16,58]);
  c.fillStyle=bright; c.fill();
  const x=193+d*(36-10*u), y=44-19*u-14*hop(u,0,1);
  const r=9*clamp(u*2)+2*hop(t,.88,.12);
  path(c,ink,3,[x,y+r,x-r,y,x-r,y-r*.5,x-r*.5,y-r,x,y-r*.5,
    x+r*.5,y-r,x+r,y-r*.5,x+r,y,x,y+r]);
  c.fillStyle=bright; c.fill();
}

const panScrub = {
  review: s => '刷了'+s.taps+'次，试试两次',
  precise: s => s.taps === 2,
  retry: s => s.stains.some(v => v.clean) ? '还有黑斑，回程也能补刷' : '刷到黑斑上方时点一下',
  create(random, params) {
    // Two patches fit in two strokes. Both are reachable again on the
    // return sweep. The wider patch may be on either side.
    const fromRight = random() < 0.5;
    const widerFirst = random() < 0.5;
    const sweep = 0.91 + random()*0.21;
    const near = 27 + 13*random();
    const far = 115 + 12*random();
    const soot = widerFirst ? [near,near+20,near+40,far,far+25]
      : [near,near+25,far,far+20,far+40];
    // Sometimes the brush starts in the clean gap. Catch the far patch
    // first in that case, then get the near one on the return stroke.
    const start = random()<0.5 ? 0 : 76+random()*12;
    return { brushX: fromRight ? 281-start : 111+start, fromRight, sweep, phase:start/340, downUntil: -1, lastTap: -1,
      stains: soot.map((dx,i) => ({ x: fromRight ? 281-dx : 111+dx, y: 48 + (i % 2 ? 8 : -5), clean: false })),
      stroke: params.stroke ?? 0.21, radius: params.radius ?? 19 };
  },
  advance(progress, state) {
    advanceTicks(state, progress, (_dt, p) => {
      state.brushX = brushAt(state,p);
      if (p <= state.downUntil) {
        for (const stain of state.stains) {
          if (Math.abs(state.brushX - stain.x) <= state.radius) stain.clean = true;
        }
        if (state.stains.every(stain => stain.clean)) state.verdict = 'win';
      }
    });
  },
  tap(progress, state) {
    if (progress - state.lastTap < 0.075 || progress < state.downUntil) return false;
    state.lastTap = progress;
    state.downUntil = progress + state.stroke;
    return null;
  },
  timeout(state) { if (state.stains.some(stain => !stain.clean)) state.reason = 'soot-left'; return state.stains.every(stain => stain.clean); },
  demo(s) {
    const split = s.stains.findIndex((v,i) => i>0 && Math.abs(v.x-s.stains[i-1].x)>30);
    const edge = s.fromRight ? 281 : 111;
    const distance = stain => Math.abs(stain.x-edge);
    const route = s.phase===0
      ? [distance(s.stains[0])-6, distance(s.stains[split])+9]
      : [distance(s.stains[split])-5, 340-distance(s.stains[split-1])-5];
    return route.map(dx => (dx/340-s.phase)/s.sweep);
  },
  hint(p,s) { return p<=s.downUntil?'刷子正在擦锅':'黑斑下有白线，点一下就能刷到'; },
  miss(c,t,s,_params,p) {
    // The surviving soot peeks out in sequence beneath the actual brush.
    s.stains.forEach(({x,y,clean},i)=>{
      if(clean) return;
      const blink=hop(t,i*0.11,0.38);
      if(p>s.downUntil || Math.abs(x-s.brushX)>23) {
        for(const side of [-1,1]) rect(c,x+side*3-1,y-2,2,4-3*blink);
      }
      missedSpot(c,x,80+3*(1-t)-2*blink);
    });
  },
  draw(c,p,s,_params,end,view) {
    if(s.patchSplit && end==null) return scrubHead(c,s.finishing?s.tick/1200:p,s,view);
    const prize=end!=null && s.patchSplit && precisePan(s);
    if(prize && view?.reducedMotion) end=1;
    const downNow=p<=s.downUntil, x=s.brushX, y=downNow?38:12;
    path(c,middle,10,[277,49,321,25]);
    rect(c,103,31,180,41,middle);
    path(c,bright,3,[102,31,284,31,284,72,102,72,102,31]);
    for(const stain of s.stains) {
      const {x,y}=stain;
      if(stain.clean) {
        if(!s.patchSplit) {
          path(c,bright,2,[x-4,y,x+4,y]); path(c,bright,2,[x,y-5,x,y+5]);
        }
      } else {
        disc(c,x,y,8,ink); disc(c,x+5,y-4,5,ink); disc(c,x-7,y+5,4,ink);
      }
    }
    if(end!=null) {
      // Clean enough to see the duck reflected in the pan.
      // Two complete strokes end on the second patch. Read that real
      // contact, so reversing the order also reverses the little parade.
      const first=s.patchSplit && s.brushX<193?1:-1;
      const kiss=s.patchSplit && !prize;
      const brood=prize ? clamp((end-.63)/.32) : 0;
      const sweep=prize ? 187+first*(73-151*clamp(end/.63)) : 114+151*end;
      if(!brood && !(kiss && end>=.59)) for(const dx of [0,9]) path(c,bright,dx?3:6,[sweep+dx,67,sweep+dx+12,36]);
      const cx=193, cy=50-3*hop(end);
      rect(c,cx-21,cy-11,42,25,middle);
      // Catch the paying cake's shades before the hat and ducklings appear.
      const side=s.patchSplit && s.shadesSide;
      const slide=side?clamp((end-.12)/.39):0;
      const look=side?side*3*(1-slide):prize?first*4*(1-2*clamp((end-.29)/.13)+clamp((end-.62)/.16)):0;
      if(slide<1) for(const d of [-1,1]) {
        const eye=cx+8*d+look;
        if(kiss && d===-first && end>=.84) path(c,ink,3,[eye-4,cy-2,eye,cy-6,eye+4,cy-2]);
        else disc(c,eye,cy-4,3,ink);
      }
      if(slide) {
        const u=cx+side*26*(1-slide)**2, top=cy-10-7*(1-slide);
        rect(c,u-16,top,32,3,ink);
        for(const d of [-1,1]) {
          rect(c,u+d*8-6,top,12,9,ink);
          rect(c,u+d*8-4,top+2,3,2,bright);
        }
      }
      const bill=cy+(slide?2:0);
      path(c,ink,3,[cx-12,bill+4,cx,bill,cx+12,bill+4,cx,bill+10,cx-12,bill+4,cx+12,bill+4]);
      if(prize) sudsHat(c,s,cx,clamp((end-.5)/.42),first);
      if(brood) duckBrood(c,s,brood,first);
      // Two soot faces reappear as ducklings in the polished reflection.
      if(s.patchSplit && !brood) for(const d of [-1,1]) {
        const t=clamp((end-(d===first?0.15:0.42))*4);
        if(!t) continue;
        const x=cx+d*48, y=59-10*t-6*hop(t,0,1);
        disc(c,x,y,12*t,bright);
        if(t>0.6) {
          for(const side of [-1,1]) disc(c,x+side*4,y-3,1.8,ink);
          if(kiss && d===-first && end>=.59) circle(c,x-d*5,y+3,2,ink,2);
          else path(c,ink,2,[x-6,y+3,x,y+1,x+6,y+3,x,y+6,x-6,y+3]);
        }
      }
      if(kiss) catchKiss(c,-first,end);
      else if(!prize) {
        glint(c,124,25,4+6*hop(end));
        glint(c,261,23,4+6*hop(end,0.24));
      }
      return;
    }
    rect(c,x-19,y,38,10,ink); box(c,x-19,y,38,10,bright,2);
    path(c,bright,5,[x,y,x+6,y-9]);
    for(let i=-16;i<=16;i+=5) path(c,downNow?ink:bright,3,[x+i,y+11,x+i-2,y+20]);
    if(downNow) {
      const remaining=clamp((s.downUntil-p)/s.stroke);
      rect(c,x-18,23,36,3,quiet);
      rect(c,x-18,23,36*remaining,3,bright);
    }
    if(!downNow) {
      const dir=brushAt(s,p+0.001)>x ? 1 : -1;
      arrow(c,x+dir*32,16,dir);
      // Ranked play keeps the original reach marks below the pan.
      const end=brushAt(s,Math.min(1,p+s.stroke));
      const edge=dir>0 ? 281 : 111;
      const turns=Math.abs(edge-x)<340*s.sweep*Math.min(1-p,s.stroke);
      const lo=Math.min(x,end,turns?edge:x)-s.radius, hi=Math.max(x,end,turns?edge:x)+s.radius;
      for(const v of s.stains) if(!v.clean && v.x>=lo && v.x<=hi) rect(c,v.x-5,75,10,3,bright);
    }
    else for(const d of [-1,1]) circle(c,x+d*23,40,3,bright);
  },
};

function patchReach(s,p,range=strokeRange(s,p)) {
  const [lo,hi]=range;
  let dirty=0, partial=0;
  for(let i=0;i<s.stains.length;i++) {
    const stain=s.stains[i];
    if(stain.clean) continue;
    const patch=i<s.patchSplit?1:2;
    dirty|=patch;
    if(stain.x<lo || stain.x>hi) partial|=patch;
  }
  return dirty & ~partial;
}

// Merge adjacent frames that clean the same whole patch. Consider only
// still-dirty spots, including when the previous stroke got half a patch.
function patchWindows(s,from) {
  const windows=[];
  for(let i=Math.ceil(from*240);i<240;i++) {
    const p=i/240, patch=patchReach(s,p);
    if(!patch) continue;
    const last=windows.at(-1);
    if(last?.patch===patch && last.tick===i-1) last.tick=i;
    else windows.push({patch,start:p,tick:i});
  }
  return windows;
}

function panPlan(s,windows,earliest,margin) {
  // Keep room for a late release followed by an early second tap.
  const gap=s.stroke+2*margin;
  if(cleanPatches(s)) {
    for(const a of windows) {
      const first=Math.max(earliest,a.start+margin), last=a.tick/240-margin;
      if(last>=first) return [(first+last)/2];
    }
    return null;
  }
  for(const b of windows) for(const a of windows) {
    if(a.patch===b.patch || a.start>b.start) continue;
    const first=Math.max(earliest,a.start+margin), last=Math.min(a.tick/240-margin,b.tick/240-margin-gap);
    if(last<first || b.tick/240-b.start<2*margin) continue;
    const at=(first+last)/2;
    return [at,(Math.max(at+gap,b.start+margin)+b.tick/240-margin)/2];
  }
  return null;
}

function panRetry(p,s) {
  // Don't move a missed target while its full stroke is still available.
  if(p>s.downUntil && patchReach(s,p)) return;
  const copy={...s,stains:s.stains.map(v=>({...v}))};
  if(p<=s.downUntil) panScrub.advance(s.downUntil,copy);
  if(copy.verdict || copy.tick>=1200) return null;
  const windows=patchWindows(copy,Math.max(p,s.downUntil));
  for(const ms of [180,100,55]) {
    const at=Math.max(p+240/s.duration,s.downUntil+ms/s.duration);
    const plan=panPlan(copy,windows,at,ms/s.duration);
    if(plan) return {at:plan[0],remaining:plan.slice(1),text:'跟菱形刷，闭眼就等'};
  }
  return null;
}

// The rail is fixed even when the brush is raised. Find the last exit
// from each spot on either half of the triangle wave. Entry layouts
// always make a full sweep after sliding in, so only the rail matters.
function lastBristle(s,x) {
  if(Math.abs(brushAt(s,1)-x)<=s.radius) return 1200;
  const d=!s.entry && s.fromRight ? 281-x : x-111;
  const phase=s.entry ? -s.entry*s.sweep : s.phase;
  const end=phase+s.sweep;
  const exit=edge=>edge+Math.floor(end-edge);
  const last=Math.max(d+s.radius<170 ? exit((d+s.radius)/340) : -Infinity,
    d>s.radius ? exit(1-(d-s.radius)/340) : -Infinity);
  // Round outwards so a contact on the boundary always gets its tick.
  return Math.ceil((last-phase)*1200/s.sweep);
}

export function campaignPan(spec) {
  const game=defineMarketGame({...spec,completedSteps:s=>{
    const mask=cleanPatches(s);
    return (mask&1)+(mask>>1);
  },instruction:s=>(s.entry?'滑入':s.sweep>1.4?'快刷':'慢刷')+'，刷头亮星就点',
  openingLit:s=>!!patchReach(s,0),
  readyCue:(p,s)=>!s.verdict && p>s.downUntil && p<1 && !!patchReach(s,p),
  handsOff:(p,s)=>p<=s.downUntil && !!s.finishing,
  replayVariant:s=>s.entry?2:Number(s.sweep>1.4),replanOnTap:true,retryPlan:panRetry,
  guide:{...spec.guide,steps:['刷头亮星就点','闭眼就等，再亮星时补刷'],result:'黑斑全擦掉，锅底照出小鸭。'},
  tip:'看刷头，亮星就能刷净一团。闭眼就等，再亮星时补刷。',
  precisionTip:'只点两下，每次亮星点一下',lessonSteps:()=>[
    '刷头亮星，点一下刷净一团。',
    '闭眼就等，再次亮星时点一下。',
  ]},{
    ...panScrub,
    precise:precisePan,
    advance(p,s) {
      // Keep the initial press legible, then ease through a guaranteed
      // finish. Still visit every brush tick, including turns at the rim.
      const tail=s.finishing?Math.max(0,(p-s.lastTap)*s.duration-220):0;
      if(s.finishing || s.verdict) return panScrub.advance(tail?p+.016*tail*tail/s.duration:p,s);
      // Finish the current stroke before checking which spots remain.
      // Split at lift even when a skipped frame spans the whole stroke.
      const lift=Math.ceil(s.downUntil*1200);
      if(s.tick<lift) {
        panScrub.advance(Math.min(p,lift/1200),s);
        if(s.tick<lift || s.verdict) return;
      }
      // Every spot is required. Once even one is out of reach, a later
      // star over the other patch would promise a recovery that cannot win.
      let last=1200;
      for(const v of s.stains) if(!v.clean) last=Math.min(last,v.last);
      panScrub.advance(Math.min(p,last/1200),s);
      if(!s.verdict && s.tick>=last) fail(s,'soot-left');
    },
    review:s=>s.pressedWhileDown?'刷头闭眼时多点了':panScrub.review(s),
    create(random,params) {
      const s=panScrub.create(random,params);
      // Keep clusters farther apart than one stroke, including both bristle edges.
      const start=Math.floor(random()*6);
      // Even a stroke centred on a reversal must cover the inner stain.
      // A quicker brush gets another pass. Lift sooner at that speed so
      // one stroke covers the same distance and still targets one cluster.
      const pace=random();
      s.sweep=pace<0.5?1.01+0.24*pace:1.46+0.4*(pace-0.5);
      // A slow brush needs to start near a turn to visit the first patch
      // again before time runs out. Faster sweeps can also start in the gap.
      s.phase=(pace<0.5?[0.96,0.43,0.45,0.47,0.92,0.94]:[0,0.17,0.36,0.48,0.69,0.84])[start];
      // Some starts come from outside the pan. Give both patches a
      // second full pass, even after the longer approach. Keep the same
      // bristle width and travel per press on every route.
      if(start===2 || start===5 || (pace<.5 ? start===3 : start===1)) {
        s.entry=.175+.07*pace;
        s.sweep=1.45/(1-s.entry);
      }
      s.stroke*=1.10/s.sweep;
      s.brushX=brushAt(s,0);
      s.patchSplit=random()<0.5?2:3;
      const near=13+random()*6, far=152+random()*8;
      s.stains.forEach((v,i)=>{
        const dx=i<s.patchSplit?near+i*17:far-(4-i)*17;
        v.x=s.fromRight?281-dx:111+dx;
        v.last=lastBristle(s,v.x);
      });
      if(spec.campaignTier) s.cleanDecoy=s.fromRight ? 281-76 : 111+76;
      return s;
    },
    tap(p,s) {
      const missed=spec.campaignTier && p>s.downUntil && p-s.lastTap>=.075 && !patchReach(s,p);
      if(missed) {
        if(s.emptyStroke || spec.campaignTier===2) return fail(s,'empty-strokes');
        s.emptyStroke=true;
        s.pressedWhileDown=true;
        return false;
      }
      const result=panScrub.tap(p,s);
      if(result===false) s.pressedWhileDown=true;
      else {
        // Never move a lift or a recovery window while input can help.
        const [lo,hi]=strokeRange(s,p);
        s.finishing=s.stains.every(v=>v.clean || (v.x>=lo && v.x<=hi));
      }
      return result;
    },
    demo(s) {
      const plan=panPlan(s,patchWindows(s,0),0.065,180/s.duration);
      if(!plan) throw new Error('刷锅缺少两次完整落刷机会');
      return plan;
    },
    hint(p,s) {
      if(p<=s.downUntil) return s.finishing?'停手，看锅底':'闭眼等亮星';
      if(p>=1) return '刷完了';
      return patchReach(s,p)?'亮星了，刷！':'等刷头亮星';
    },
    retry:s=>s.reason==='empty-strokes'?'刷错地方了，刷头亮星再点':
      s.stains.some(v=>v.clean)?'漏了黑斑，下次亮星就补刷':'刷头亮星时再点',
  });
  // Hold the actual missed patch, then rewind just the pan. Preserve
  // every clean spot and demonstrate a reachable press on the leftovers.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view) {
    if(hit) {
      c.save();
      c.translate(-21,0);
      game.outcome(c,view?.reducedMotion?1:t,s,true,p,view);
      c.restore();
      return;
    }
    if(t<.25 && !view?.reducedMotion) game.draw(c,p,s,view);
    else {
      if(lesson?.source!==s) {
        const pose={...s,tick:0,verdict:null,finishing:false,downUntil:-1,lastTap:-1};
        // Pick an opening that leaves enough time to finish both patches.
        // Replay the same wide eyes as play just before the star appears.
        const windows=patchWindows(pose,0);
        const at=panPlan(pose,windows,.065,180/s.duration)?.[0] ?? windows[0]?.start ?? 0;
        const window=windows.find(w=>w.start<=at && at<=w.tick/240);
        const lead=window && Math.max(0,window.start-160/s.duration);
        const wake=lead!=null && !patchReach(pose,lead) && patchReach(pose,lead+200/s.duration);
        lesson={source:s,pose,at,lead:wake?lead:at};
      }
      const at=!view?.reducedMotion && t<.60
        ? lesson.lead+(lesson.at-lesson.lead)*clamp((t-.25)/.35) : lesson.at;
      game.draw(c,at,{...lesson.pose,brushX:brushAt(lesson.pose,marketTick(at)/1200)},view);
    }
    if(!view?.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}

// The return becomes playable on a physics tick. Between ticks the
// continuous clock could flash a single arrow before the double arrow
// and chime. Read the same tick as advanceTicks on the campaign board.
const returnTime = (p,s) => s.returns ? marketTick(p)/1200 : p;
const recovering = (p,s) => returnTime(p,s)-s.lastTap<s.resetTime ||
  s.plugV>0.20 || s.rod>Math.max(0.08,s.plug-0.30)+0.11;
// After recoil, a second arrow marks a short opportunity for a quick
// follow-up. A later push still moves the pearl normally.
const quickWindow = 0.085;
const quickPush = (p,s) => s.readyAt != null && returnTime(p,s)>=s.readyAt && p-s.readyAt <= quickWindow;
const strawClear = {
  review: s => s.taps>3 ? '试试三推以内' : '双箭头一亮就推',
  precise: s => s.quick && s.hits === s.taps && s.hits <= 3,
  retry: s => s.hits ? '珍珠还差一点，箭头向右就推' : '箭头向右时点一下推杆',
  create(random, params) {
    // Thin and thick sugar shells leave a margin on either side of the
    // cup rim. A small timing error cannot turn two pushes into three.
    const plug = 0.42 + random()*0.035;
    const sugar = random();
    const crust = sugar < 0.5 ? 0.86 + sugar*0.12 : 0.38 + sugar*0.06;
    return { rod: 0.08, rodV: 0, plug, plugV: 0,
      crust, contact: false, lastTap: -1, readyAt: null, coasting: false, quick: true, hits: 0,
      resetTime: 0.105 + 0.065*random(),
      impulse: params.impulse ?? 6.0 };
  },
  advance(progress, state) {
    advanceTicks(state, progress, (dt,p) => {
      const time = dt * seconds(state);
      const rest = Math.max(0.08, state.plug - 0.30);
      state.rodV += (-45 * (state.rod - rest) - 7 * state.rodV) * time;
      state.rod += state.rodV * time;
      state.rod = Math.max(0.025, state.rod);
      state.plugV *= Math.exp(-3.2 * time);
      state.plugV -= Math.max(0, state.crust) * 0.45 * time;
      state.plug += state.plugV * time;
      state.plug = Math.max(0.40, state.plug);
      if (!state.contact && state.rod >= state.plug - 0.035 && state.rodV > 0) {
        const impact = state.rodV;
        state.hits++;
        state.contact = true;
        state.crust = Math.max(0, state.crust - impact * 0.14);
        state.plugV += impact * 0.27 / (1 + state.crust);
        state.rodV = -impact * 0.32;
      }

      if (state.plug >= 0.91) state.verdict = 'win';
      else if (state.rod > 0.96) fail(state, 'cup-pierced');
      else if (state.lastTap >= 0 && state.readyAt == null && !recovering(p,state)) {
        state.readyAt = p;
        // Once per recoil, check whether momentum will finish the job.
        // readyAt is already set, so the copy cannot start another forecast.
        const coast = { ...state, tick: Math.round(p*1200) };
        strawClear.advance(1,coast);
        state.coasting = coast.verdict === 'win';
        // Freeze one real return, even when the display skips straight
        // to timeout. Keep the changing cup and shell, never a history
        // of simulation states. Ranked play has no alternating returns.
        if(state.returns && !state.coasting) {
          const {plug,rod,rodV,crust,plugV,lastTap,resetTime,hits}=state;
          state.lastReturn={plug,rod,rodV,crust,plugV,lastTap,resetTime,hits,readyAt:p};
        }
      }
    });
  },
  tap(progress, state) {
    if (recovering(progress,state)) return false;
    if (state.lastTap >= 0 && !quickPush(progress,state)) state.quick = false;
    state.readyAt = null;
    state.coasting = false;
    state.lastTap = progress;
    state.contact = false;
    state.rodV += state.impulse;
    return null;
  },
  timeout(state) { if (state.plug < 0.91) state.reason = 'still-blocked'; return state.plug >= 0.91; },
  demo(seed) {
    const s={...seed}, taps=[];
    for(let tick=120;tick<1200&&!s.verdict;tick++) {
      const p=tick/1200;
      strawClear.advance(p,s);
      if(s.verdict || (s.lastTap>=0 && (s.readyAt==null || p-s.readyAt<quickWindow/2))) continue;
      if(s.coasting) break;
      taps.push(p);
      this.tap(p,s);
      s.taps++;
    }
    return taps;
  },
  hint(p,s) { return s.coasting?'快进杯了，停手':recovering(p,s)?'等推杆退回来':quickPush(p,s)?'双箭头，趁现在推！':'点一下，往杯里推'; },
  miss(c,t,s) {
    // A stranded pearl tries to walk to the cup. The ruler underneath
    // measures the actual untravelled distance, even after a late push.
    const x=72+s.plug*210, rim=72+0.91*210;
    for(const side of [-1,1]) {
      const kick=side*5*Math.sin(4*Math.PI*t)*(1-t);
      path(c,bright,2,[x+side*5,56,x+side*5+kick,63,x+side*5+kick+4,63]);
    }
    path(c,middle,2,[x,69,x,74,x+(rim-x)*t,74]);
    path(c,bright,2,[rim,68,rim,79]);
    if(rim-x>18) arrow(c,Math.min(rim-8,x+8+t*(rim-x-16)),74,1);
  },
  draw(c,p,s,_params,end,view) {
    const tip=72+s.rod*210, pearl=72+s.plug*210;
    const rim=s.returns && end==null?quiet:bright;
    const dx=s.returns ? 170*clamp(((end||0)-.32)/.28) : 0;
    if(dx<170) {
      path(c,rim,3,[266+dx,22,315+dx,22,309+dx,76,274+dx,76,271+dx,58]);
      path(c,middle,2,[276+dx,58,309+dx,58]);
    }
    if(end==null) for(let i=0;i<3;i++) disc(c,282+i*10,68,4,middle);
    if(s.returns && end>=0.32) {
      pearlPortrait(c,s,clamp((end-0.32)/0.68),tip);
      return;
    }
    path(c,rim,3,[72,25,278,25]); path(c,rim,3,[72,55,278,55]);
    path(c,middle,5,[tip-66,40,tip-11,40]);
    rect(c,tip-69,29,7,22,bright); rect(c,tip-14,29,6,22,bright);
    // Follow the last push out of the straw. On impact the three pearls
    // already in the cup fly up, then settle as the newcomer's crown.
    const entry=end==null?0:clamp(end/0.32);
    const x=end==null?(s.verdict==='win'?292:pearl):pearl+(292-pearl)*entry;
    const y=end==null?(s.verdict==='win'?47:40):40+10*entry-6*hop(end,0,0.32)+6*hop(end,0.32,0.22);
    disc(c,x,y,13,bright);
    face(c,x,y-3,ink);
    if(end==null && s.crust>0) {
      // A double sugar rim signals the tougher pearl. Each impact chips it away.
      for(const side of [-1,1]) {
        path(c,middle,2,[x+side*13,y-9,x+side*17,y,x+side*13,y+9]);
        if(s.crust>0.65) path(c,bright,2,[x+side*18,y-9,x+side*22,y,x+side*18,y+9]);
      }
    }
    if(end!=null) {
      for(let i=-1;i<=1;i++) {
        const t=clamp((end-0.32-Math.abs(i)*0.05)/0.59);
        const rise=hop(t,0,1);
        const u=292+i*(10+23*rise);
        const v=68-(38-Math.abs(i)*6)*t-32*rise;
        // The centre pearl travels in front of the face for just an instant.
        disc(c,u,v,5,ink);
        disc(c,u,v,4,t>0?bright:middle);
        if(t===1) path(c,bright,2,[u,v+4,292+i*8,39]);
      }
      for(const d of [-1,1]) {
        if(end>0.33) path(c,bright,2,[x+d*12,y,x+d*21,y+6-16*clamp((end-0.33)*3)]);
        if(end>0.82) glint(c,x+d*26,12,5+2*hop(end,0.82,0.18));
      }
      return;
    }
    const recoil=recovering(p,s);
    if(s.coasting || s.rollingIn) check(c,tip-35,17);
    else arrow(c,tip-35,17,recoil?-1:1,recoil?middle:bright);
    if(!s.coasting && !s.rollingIn && !recoil && quickPush(p,s)) {
      arrow(c,tip-16,17,1);
      rect(c,tip-42,6,32*(1-(p-s.readyAt)/quickWindow),2,bright);
    }
    if(recoil) {
      // Show the spring winding up so a slower return is predictable.
      const ready=clamp((p-s.lastTap)/s.resetTime);
      rect(c,tip-14,14,32,4,quiet);
      rect(c,tip-14,14,32*ready,4,bright);
    }
    if(s.contact && p-s.lastTap<0.07) {
      for(const d of [-1,1]) path(c,bright,2,[x-14,40+d*6,x-21,40+d*12]);
    }
    if(!s.verdict) arrow(c,289,40,1,middle);
  },
};

// Keep the pearl under the player's gaze. The cup and plunger move by
// their real distance from it. Nothing outside the face signals a tap.
function trackPearl(c,p,s,view) {
  const x=172,y=40, dx=x-(72+s.plug*210), tip=72+s.rod*210+dx;
  path(c,quiet,3,[266+dx,22,315+dx,22,309+dx,76,274+dx,76,271+dx,58]);
  path(c,quiet,2,[276+dx,58,309+dx,58]);
  for(let i=0;i<3;i++) disc(c,282+dx+i*10,68,4,quiet);
  for(const h of [25,55]) path(c,quiet,3,[Math.max(2,72+dx),h,278+dx,h]);
  path(c,quiet,5,[tip-66,y,tip-11,y]);
  rect(c,tip-69,29,7,22,middle);
  rect(c,tip-14,29,6,22,middle);
  if(s.crust>0) for(const d of [-1,1]) {
    path(c,middle,2,[x+d*13,31,x+d*17,y,x+d*13,49]);
    if(s.crust>.65) path(c,middle,2,[x+d*18,31,x+d*22,y,x+d*18,49]);
  }
  const stop=s.rollingIn || s.coasting || s.verdict==='win';
  const wait=recovering(p,s), quick=quickPush(p,s);
  const ready=!stop && !wait && !s.verdict && view?.cue==null;
  const early=s.earlyPush===s.lastTap && (p-s.earlyAt)*(view?.duration||s.duration)<240;
  const decoy=!early && s.falseReturn && wait && s.release!=null &&
    p>s.lastTap+(s.release-s.lastTap)*.55 && p<s.lastTap+(s.release-s.lastTap)*.68;
  disc(c,x,y,13,ready?bright:middle);
  if(stop) {
    disc(c,x,y,11,ink);
    return check(c,x,y);
  }
  if(ready) {
    for(const d of quick?[-5,5]:[0]) path(c,ink,3.5,[x+d-3,y-6,x+d+3,y,x+d-3,y+6]);
  } else if(decoy) {
    path(c,quiet,3,[x-3,y-6,x+3,y,x-3,y+6]);
  } else if(!early && s.contact && p-s.lastTap<.07) {
    for(const d of [-1,1]) path(c,ink,2,[x+d*8,y-7,x+d*4,y-4,x+d*8,y-1]);
    disc(c,x,y+4,3,ink);
  } else {
    const left=s.release==null?Infinity:(s.release-p)*(view?.duration||s.duration);
    const h=view?.reducedMotion || s.verdict ? 2 : 2+Math.round(4*clamp(1-left/360));
    for(const u of [x-5,x+5]) rect(c,u-3,y-1-h,6,h,ink);
    if(early) path(c,ink,2,[x-4,y+6,x,y+3,x+4,y+6]);
    else rect(c,x-3,y+4,6,2,ink);
  }
  // The short strip tucked under the face fills on recoil and drains
  // over the real bonus window. A single arrow remains playable.
  if(!s.verdict && view?.cue==null && (quick || (wait && s.release!=null))) {
    const fill=clamp(quick?1-(p-s.readyAt)/quickWindow:(p-s.lastTap)/(s.release-s.lastTap));
    rect(c,x-16,59,32,4,quiet);
    if(fill>0) rect(c,x-16,59,32*fill,4,middle);
  }
}

const royalPearl=s=>s.earlyPush==null && strawClear.precise(s);

// One little milk tea per push. They hop in, then fold their knees and
// tip their lids towards the crowned pearl, starting with the nearest cup.
function teaCourt(c,s,t) {
  const ears=s.returns[0]>.2?11:5;
  for(let i=0;i<s.hits;i++) {
    const u=clamp((t-.46-i*.06)/.35);
    if(!u) continue;
    const bow=clamp((u-.6)/.4), x=100-36*i, y=Math.round(90-47*u-34*hop(u,0,1)+8*bow);
    for(const d of [-1,1]) {
      const a=x+d*5;
      path(c,bright,3,[a,y+17,a+5*bow,y+23,a-3*bow,y+26-3*bow]);
      rect(c,a-2,y-ears,4,ears,bright);
    }
    rect(c,x-13,y,26,3,bright);
    rect(c,x-10,y+4,20,10,bright);
    rect(c,x-8,y+14,16,5,bright);
    for(const dx of [-5,3]) rect(c,x+dx+2,y+7+2*bow,3,bow>.5?2:4,ink);
    for(const dx of [-5,0,5]) rect(c,x+dx-1,y+14,2,2,ink);
    path(c,bright,2,[x+10,y+13,x+16,y+10,x+16,y+6]);
  }
}

// The ordinary coronation has no courtiers. The long-eared king takes
// a bite of a carrot. The lucky cat beckons and holds a square-holed coin.
function pearlTreat(c,x,y,t,rabbit) {
  const u=clamp((t-.48)/.43);
  if(!u) return;
  const lift=hop(u,0,1), a=x-42+9*u+(rabbit?10*hop(u,.58,.42):0), b=y+47-44*u-12*lift;
  if(rabbit) {
    const h=b-6;
    for(const d of [-1,0,1]) path(c,bright,4,[a-5,h-7,a-7+d*8,h-17+4*Math.abs(d)]);
    const root=[a-14,h-5,a+3,h-11,a+4,h+18,a-14,h-5];
    path(c,ink,5,root);
    path(c,bright,2,root);
    c.fillStyle=bright;c.fill();
    path(c,ink,2,[a-10,h,a-4,h-2]);
    path(c,ink,2,[a+4,h+4,a,h+5]);
    if(u>.79) disc(c,a+4,h-9,5,ink);
  } else {
    const coin=x+30, row=y+45-31*u;
    path(c,bright,5,[x+12,y+18,coin-6,row+6]);
    disc(c,coin,row,12,ink);
    circle(c,coin,row,10,bright,2);
    box(c,coin-4,row-4,8,8,bright,3);
  }
  const px=rabbit?a-5:a-7*lift, py=rabbit?b+10:b-8*lift;
  path(c,bright,5,[x-13,y+18,px+4,py+11,px,py]);
  disc(c,px,py,10,ink);
  disc(c,px,py,8,bright);
  for(const d of [-1,1]) rect(c,px+d*2-1,py-8,2,6,ink);
}

// Once the pearl lands, the straw slides away and the three smaller pearls
// chase it out of the cup to form a crown. The opening beat determines ears.
function pearlPortrait(c,s,t,tip) {
  const court=royalPearl(s), rabbit=s.returns[0]>.2;
  const slide=clamp(t/0.42), move=clamp(t/0.65), dress=clamp((t-0.58)/0.30);
  if(slide<1) {
    const dx=-282*slide;
    for(const y of [25,55]) path(c,bright,3,[72+dx,y,278+dx,y]);
    path(c,middle,5,[tip-66+dx,40,tip-11+dx,40]);
    for(const d of [-69,-14]) rect(c,tip+d+dx,29,7,22,bright);
  }
  const x=292-122*move,y=50+5*move-13*hop(move,0,1),r=13+10*move;
  for(const d of [-1,1]) {
    const u=x+d*19, v=y-10, h=(rabbit?39:27)*(dress+0.08*hop(dress));
    if(dress>0 && rabbit) {
      path(c,bright,4,[u-4*d,v,u-3*d,v-h+4,u,v-h,u+5*d,v-h,u+8*d,v-h+5,u+4*d,v]);
    } else if(dress>0) path(c,bright,4,[u+2*d,v,u+10*d,v-h,u-10*d,v-8]);
  }
  disc(c,x,y,r+2,ink);
  disc(c,x,y,r,bright);
  for(const d of [-1,1]) {
    if(!court && d<0 && t>.82) path(c,ink,3,[x-14,y-9,x-7,y-6,x-14,y-4]);
    else disc(c,x+d*r*0.43,y-r*0.26,2+move,ink);
    if(s.thick && dress>0) {
      disc(c,x+d*6*dress,y+3,5*dress,ink);
      path(c,ink,3,[x,y+4,x+d*12*dress,y+4,x+d*16*dress,y]);
    } else if(dress>0) {
      for(const dy of [-1,1]) path(c,bright,3,[x+d*r,y+1,x+d*(r+14*dress),y+1+dy*6*dress]);
    }
  }
  const mouth=y+2+7*dress;
  path(c,ink,2,[x-5,mouth,x,mouth+4,x+5,mouth]);
  for(let i=-1;i<=1;i++) {
    // The duck rides the middle pearl up with the face. Reveal it
    // during the leap so even a short result holds the crowned pose.
    const rider=i===0 && s.duckSide;
    const p=clamp((t-Math.abs(i)*.09)/(rider ? .65 : .83));
    const u=292+10*i-122*p;
    const v=rider ? 68-53*p-20*hop(p,0,1) : 68-(49-Math.abs(i)*6)*p-27*hop(p,0,1);
    if(p>.96) path(c,bright,2,[u,v,170+i*9,34]);
    if(rider && p>.45) {
      disc(c,u,v,9,ink);
      duckling(c,u,v,s.duckSide);
    } else {
      disc(c,u,v,6,ink);
      disc(c,u,v,4+p,p>0?bright:middle);
    }
  }
  if(dress>0) for(const d of [-1,1]) glint(c,x+d*51,23,8*dress+3*hop(t,0.81,0.19));
  if(court) teaCourt(c,s,t);
  else pearlTreat(c,x,y,t,rabbit);
}

// A pearl already struck before the buzzer gets one short coast. Replay
// only the free motion on a local clock, with no new release or input.
// Both the check mark and the deadline use this same landing test.
function pearlFlight(p,s) {
  strawClear.advance(p,s);
  if(s.tick!==1200 || s.verdict || !s.contact || s.plugV<=0) return;
  const coast={...s,tick:0,readyAt:0,lastTap:s.lastTap-1};
  strawClear.advance(.22/seconds(s),coast);
  if(coast.verdict==='win') {
    s.atBuzzer={plug:s.plug,rod:s.rod};
    for(const key of ['plug','plugV','rod','rodV','verdict']) s[key]=coast[key];
  }
}

// A very late return can light up with too little time for the remaining
// pushes. Rehearse once per return, including the coast at the buzzer.
// Turn off snapshot capture in the probe. Only the real round keeps a pose.
function playableReturn(s) {
  const back=s.lastReturn;
  const probe={...s,...back,returns:null,tick:marketTick(back.readyAt),verdict:null,coasting:false};
  while(!probe.verdict && probe.tick<1200) {
    if(probe.readyAt!=null && !probe.coasting) {
      strawClear.tap(probe.readyAt,probe);
      probe.resetTime=s.returns[probe.taps%2];
      probe.taps++;
    }
    pearlFlight((probe.tick+1)/1200,probe);
  }
  return probe.verdict==='win';
}

export function campaignStraw(spec) {
  const game=defineMarketGame({...spec,
    // Keep the first push and a missed double arrow readable.
    objectLed:(p,s)=>s.taps>0 && s.earlyPush==null && !s.extraOnFinish &&
      (s.coasting || s.rollingIn || recovering(p,s) || quickPush(p,s)),
    handsOff:(_p,s)=>!!(s.coasting || s.rollingIn),
    guideReady:(p,s)=>!s.coasting && !s.rollingIn && !recovering(p,s),
    instruction:s=>'推'+(s.thick?'三':'两')+'下，等双箭头再推',
    replayVariant:s=>(s.thick?2:0)+(s.returns[0]>0.2?1:0),
    guide:{...spec.guide,steps:['看珍珠，箭头亮就推','等箭头再亮再推，打勾就停']},
    tip:'看珍珠，闭眼就等，箭头亮就推，打勾就停。',
    precisionTip:'三推内，箭头亮再推，别空点',lessonSteps:s=>{
    return ['珍珠脸上有箭头，点一下。等它再亮。',
      s.thick?'双箭头亮了，再推一次。等下一次回弹。':'双箭头亮了，再推一次就停手。',
      '珍珠还在管里。等双箭头再亮，补上第三推。'];
  }},{
    ...strawClear,
    advance(p,s) {
      const previous=s.lastReturn;
      pearlFlight(p,s);
      if(s.lastReturn!==previous && !playableReturn(s)) s.lastReturn=previous;
    },
    precise:royalPearl,
    review:s=>s.extraOnFinish?'最后多点了，看到勾就停手':s.earlyPush!=null?'回弹时多点了，等双箭头再推':strawClear.review(s),
    create(random,params) {
      const s=strawClear.create(random,params);
      if(spec.campaignTier===2) s.crust=Math.max(.86,s.crust);
      const quick=0.14+random()*0.025, slow=0.255+random()*0.025;
      s.returns=random()<0.5?[quick,slow]:[slow,quick];
      if(spec.campaignTier===2) s.returns=[slow,.13];
      if(spec.campaignTier) s.falseReturn=true;
      s.startPlug=s.plug;
      s.startCrust=s.crust;
      s.thick=s.crust>0.65;
      s.resetTime=s.returns[0];
      return s;
    },
    tap(p,s) {
      const result=strawClear.tap(p,s);
      if(result===false) {
        if(spec.campaignTier && !s.rollingIn && !s.coasting &&
          (spec.campaignTier===2?s.earlyPush!=null:s.earlyPush===s.lastTap))
          return fail(s,'rod-jammed');
        s.earlyPush=s.lastTap;
        s.earlyAt=p;
        if(s.rollingIn) s.extraOnFinish=true;
      } else {
        s.resetTime=s.returns[s.taps%2];
        // The last push usually reaches the cup before the spring resets.
        // Predict once, so the stop sign appears immediately even at low FPS.
        const copy={...s};
        pearlFlight(1,copy);
        s.rollingIn=copy.verdict==='win';
        s.release=copy.readyAt;
      }
      return result;
    },
    hint(p,s) {
      if(s.coasting || s.rollingIn) return '打勾了，停手';
      if(recovering(p,s)) return s.earlyPush===s.lastTap?'早了，等箭头':'等回弹';
      if(quickPush(p,s)) return '双箭头亮了，推！';
      return s.lastTap<0?'看珍珠，点一下':'单箭头也能推';
    },
    draw(c,p,s,params,end,view) {
      if(end==null) return trackPearl(c,p,s,view);
      // Start a buzzer landing where the player last saw the cup. The
      // ordinary hop then shows the extra travel without moving the face.
      if(s.atBuzzer) s={...s,...s.atBuzzer};
      const pearl=72+s.plug*210;
      const x=end<.32 ? pearl+(292-pearl)*end/.32 : 292-122*clamp((end-.32)/(.68*.65));
      c.save();
      c.translate(172-x,0);
      strawClear.draw(c,p,s,params,end,view);
      c.restore();
    },
    retry:s=>{
      if(s.reason==='rod-jammed') return '推杆还没退回，等箭头再推';
      if(!s.taps) return '看到单箭头，先推一下';
      const back=s.lastReturn;
      if(!back) return '起步晚了，单箭头就推';
      if(s.lastTap>=back.readyAt || (1-back.readyAt)*s.duration<300)
        return '时间不够，双箭头一亮就推';
      return back.hits===2?'还差第三推，双箭头亮就点':'第二推等双箭头，亮了就点';
    },
  });
  // Return to the latest useful signal. Keep the gaze on the face.
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(t<.3 && !view.reducedMotion) {
      trackPearl(c,p,{...s,verdict:'lose'},view);
    } else {
      const pose=s.lastReturn || {plug:s.startPlug,crust:s.startCrust,rod:.08,plugV:0,lastTap:-1,resetTime:0};
      trackPearl(c,pose.readyAt??0,pose,view);
    }
    if(!view.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}

const bagInflate = {
  review: s => s.taps!==3 ? '试试三口吹开' : s.lastPressure<0.85 ? '第三口再早一点' : '第三口再晚一点',
  precise: s => s.taps === 3 && Math.abs(s.lastPressure-0.85) <= 0.05,
  retry: s => s.reason === 'bag-burst' ? '吹爆了，叹号亮时先停' : '气漏了，短线进框就吹第三口',
  create(random, params) {
    return { pressure: 0, adhesion: 0.62 + random() * 0.08, opening: 0,
      lastTap: -1, puff: (params.puff ?? 0.36)*(0.94+0.16*random()), leak: (params.leak ?? 0.11)*(0.85+0.30*random()) };
  },
  advance(progress, state) {
    advanceTicks(state, progress, (dt) => {
      const time = dt * seconds(state);
      state.pressure = Math.max(0, state.pressure - state.leak * time);
      state.adhesion = Math.max(0, state.adhesion - Math.max(0, state.pressure - 0.12) * 0.65 * time);
      const target = clamp((1 - state.adhesion / 0.72) * state.pressure / 0.50);
      state.opening += (target - state.opening) * Math.min(1, 5 * time);
      if (state.adhesion <= 0.025 && state.opening >= 0.88) state.verdict = 'win';
    });
  },
  tap(progress, state) {
    if (progress - state.lastTap < 0.055) return false;
    state.lastTap = progress;
    state.pressure += state.puff;
    state.lastPressure = state.pressure;
    if (state.pressure > 1.10) return fail(state, 'bag-burst');
    return null;
  },
  timeout(state) { if (!state.verdict) state.reason = 'mouth-stuck'; return state.verdict === 'win'; },
  demo(s) {
    // Between puffs the gauge drops linearly. Place the third puff at
    // the middle of the marked band, leaving room for human reaction.
    const gap = (3*s.puff-0.85)/(2*s.leak*seconds(s));
    return [0.08,0.08+Math.min(gap*1.25,2*gap-0.095),0.08+2*gap];
  },
  hint(_p,s) {
    if(s.taps<2) return '点一下，吹一口气';
    if(s.taps>=3 && s.pressure>0.47) return '停手，等袋口张开';
    const next=s.pressure+s.puff;
    return next>0.90 ? '先等短线降到白框' : next>=0.80 ? '进框了，吹一口' : '气漏了，点一下补气';
  },
  miss(c,t,s) {
    if (!s.bagRhythm) {
      const y=26;
      path(c,bright,2,[342,y,332+4*(1-t),y]);
      const pointer=332+4*(1-t)-2*hop(t);
      path(c,bright,2,[pointer+5,y-5,pointer,y,pointer+5,y+5]);
    }
    if(s.reason==='bag-burst') {
      // A shower of paper scraps makes the blower flinch.
      for(let i=0;i<6;i++) {
        const x=245-(32+19*i)*t, y=38+18*t-31*hop(t,0,0.86)+i%3*6;
        path(c,middle,2,[x-3,y,x,y-3,x+3,y+1]);
      }
      rect(c,65,20,11,9,ink);
      path(c,bright,2,[67,20,74,24,67,28]);
    } else {
      // A tiny last breath escapes through the stuck mouth.
      for(let i=0;i<3;i++) {
        const u=clamp(t*1.4-i*0.2);
        circle(c,196-37*u,13+8*i-6*u,2+3*u,middle,1.5);
      }
    }
  },
  draw(c,p,s,_params,end,view) {
    // A pair of pursed lips, a gust, and a paper bag that visibly bulges.
    const t=end??0;
    const puff=clamp((t-0.32)/0.23), wobble=hop(t,0.55,0.32);
    const live=s.bagRhythm && end==null;
    const outline=live && !s.verdict ? quiet : bright;
    const recoil=14*puff+8*wobble;
    const w=25+s.pressure*30+s.opening*12-22*hop(t,0.05,0.65), mouth=6+s.opening*42;
    if(!live) {
      path(c,outline,3,[58-recoil,10,79-recoil,16,84-recoil,29,97-recoil,33,86-recoil,39,97-recoil,44,82-recoil,49,76-recoil,65,57-recoil,71]);
      if(t<0.4) disc(c,71-recoil,24,3,outline);
      else path(c,bright,3,[65-recoil,19,75-recoil,24,65-recoil,28]);
      circle(c,63-recoil-9*puff,43+4*puff,9+10*puff+2*wobble,live?outline:puff?bright:middle);
      const age=p-s.lastTap;
      if(end==null) for(let i=0;i<3;i++) {
        const x=106+(age<.14?age*190:0);
        path(c,age<.14?bright:quiet,2,[x,39+i*5,x+19,27+i*7,x+30,27+i*7]);
      }
    }
    const parade=s.bagRhythm && t>.54 && musicalBag(s);
    const lift=parade?Math.round(15*clamp((t-.54)/.17)):0;
    // Once the paper hat has flown off, the back fold dips to seat the
    // previous pearl's crown. The front lip and wink stay unobstructed.
    const crown=s.bagRhythm && s.pearlCrown ? clamp((t-.48)/.30) : 0;
    const rim=10+14*crown;
    path(c,live?middle:bright,3,[212-mouth,19,212-w,37,175,74-lift,249,74-lift,212+w,37,212+mouth,19,212,rim,212-mouth,19,212,25+10*s.opening,212+mouth,19]);
    if(crown) {
      const side=rim-(s.pearlCrown==='long'?15:9)*crown;
      for(const d of [-1,0,1]) {
        const x=212+d*16*crown, y=d?side:rim-18*crown;
        path(c,bright,3,[212+d*11*crown,rim-crown,x,y]);
        disc(c,x,y,4.5*crown,bright);
      }
    }
    path(c,live?quiet:middle,2,[178,71-lift,185,62-lift*.6,179,47]);
    if(live) {
      // During preparation a press only starts play. Open on the first
      // playable frame, including a manual start before the cue ends.
      if(view?.cue!=null) {
        for(const x of [201,223]) rect(c,x-4,41,8,2,middle);
        return rect(c,200,55,24,3,middle);
      }
      if(!s.verdict && !s.sealed && s.taps) {
        const swell=view?.reducedMotion?0:hop((p-s.lastTap)*seconds(s),0,.36);
        for(const d of [-1,1]) {
          const x=212+d*(18+5*swell);
          path(c,middle,2,[x,49,x+d*(2+4*swell),54,x,59]);
        }
      }
      return drawBagRhythm(c,p,s);
    }
    face(c,212,47-lift*.4,bright);
    if(end!=null) {
      // The bag returns the last puff. It stays in the customer's cheek.
      for(let i=0;i<3;i++) {
        const travel=clamp((end-0.04-i*0.05)/0.48);
        if(!travel || travel===1) continue;
        const x=154-61*travel-recoil, y=31+i*10;
        path(c,bright,2,[x+29,y-3,x+7,y,x,y-6,x+7,y,x,y+6]);
      }
      if(end>0.4) {
        if(!s.bagRhythm || t<.55) path(c,bright,2,[21,11,15,20,24,20,18,30]);
        if(end>0.62) {
          // The bag winks once the gust has reached its mark.
          rect(c,215,44-lift*.4,7,6,ink);
          path(c,bright,2,[215,47-lift*.4,221,47-lift*.4]);
        }
      }
      if(s.bagRhythm) paperPrize(c,t,s,57-recoil);
      if(parade) bagParade(c,t,s,lift);
      else if(s.bagRhythm && s.taps>3 && t>.45) {
        // Extra air unfolds a bow tie out of the rescued bag's bottom seam.
        const u=clamp((t-.45)/.32), span=16*u+5*hop(u,0,1);
        for(const d of [-1,1]) {
          const x=212+d*span;
          path(c,bright,2,[212,65,x,65-6*u,x,65+6*u,212,65]);
        }
        rect(c,209,62,6,6,bright);
      }
      return;
    }
    // The notch is the pressure after one more puff.
    box(c,315,12,12,59,middle);
    const h=clamp(s.pressure/1.10)*55;
    rect(c,318,69-h,6,h,bright);
    const next=69-clamp((s.pressure+s.puff)/1.10)*55;
    box(c,301,69-0.90*50-1,11,7,next>=24 && next<=29?bright:middle,2);
    path(c,bright,3,[299,next,314,next]);
    if(s.pressure+s.puff>0.90) {
      path(c,bright,4,[288,23,288,41]); disc(c,288,49,3,bright);
    }
    if(s.reason==='bag-burst') path(c,bright,3,[239,38,258,46,235,52,260,59,240,71]);
  },
};

// Each fold leaks at its own rate. The face, hint and sound share the
// same decision, including a weaker breath that can still save the bag.
const bagBand = s => s.taps===1 ? s.secondAim : s.taps>=3 ? .92 : .85;
const bagRadius = s => s.taps>=3 ? .18 : .05;
const bagReady = (p,s) => p-s.lastTap>=.055;
const bagAligned = s => Math.abs(s.pressure+s.puff-bagBand(s))<=bagRadius(s)+1e-9;
// Once the star is out of reach, open the ordinary refill as soon
// as the next puff is safe. Keep the full star window on clean runs.
const missedRhythm=s=>s.offBeat || s.extraPress;
function mouthLimit(s) {
  if(s.taps===2 && (missedRhythm(s) ||
      s.pressure+s.puff-s.leak*seconds(s)*(1200-s.tick)/1200>.90+1e-9))
    return 1.10;
  return bagBand(s)+bagRadius(s)+1e-9;
}
function breath(p,s) {
  if(s.sealed) return 'done';
  if(s.verdict) return 'miss';
  if(!s.taps) return 'first';
  if(!bagReady(p,s) || s.pressure+s.puff>mouthLimit(s)) return 'wait';
  return s.taps<3 && !missedRhythm(s) && bagAligned(s) ? 'star' : 'refill';
}
function bagFlashing(p,s) {
  const cue=breath(p,s);
  return cue==='star' || cue==='refill';
}
const bagRate = fast => fast?'漏得快':'漏得慢';
const musicalBag=s=>s.taps===3 && !missedRhythm(s);

// The bag plays back its two breaths. A fast leak becomes paired eighth
// notes, a slow one a single sustained note. Leave both visible at rest.
function bagParade(c,t,s,lift) {
  const u=clamp((t-.54)/.46), kick=Math.sin(3*Math.PI*u)+u;
  for(const d of [-1,1]) {
    const x=212+d*15, y=74-lift, foot=x+d*10*kick;
    path(c,bright,3,[x,y,x-5,y+lift*.5,foot,y+lift-4-(d<0?4*kick:0)]);
    rect(c,foot-8,y+lift-5-(d<0?4*kick:0),10,5,bright);
  }
  const x=194-Math.round(47*clamp(u/.32)), y=55-lift*.4;
  rect(c,x,y-3,212-x,7,ink);
  path(c,bright,3,[212,y,x+18,y,x,y-11,x,y+11,x+18,y]);
  if(u>.32) {
    path(c,bright,3,[169,y,169,y+8,189,y+8,189,y]);
    for(const a of [174,180,186]) rect(c,a,y-6,3,6,bright);
  }
  for(let i=0;i<2;i++) {
    const v=clamp((u-.34-.25*i)/.36);
    if(!v) continue;
    const a=Math.round(132-(44-26*i)*v), b=Math.round(44-(i?3:18)*v-7*hop(v,0,1));
    rect(c,a,b,7,5,bright);
    rect(c,a+5,b-12,3,14,bright);
    if(s.leaks[i]>.2) {
      rect(c,a+5,b-12,13,3,bright);
      rect(c,a+15,b-12,3,14,bright);
      rect(c,a+10,b,7,5,bright);
    }
  }
}

// The gust carries a folded slip back to the customer. Its two folds
// spring open on landing, revealing the animal for this pair of beats.
function paperPrize(c,t,s,head) {
  if(t<.18) return;
  const u=clamp((t-.18)/.43), open=clamp((t-.57)/.14);
  const x=201+(head-6-201)*u, y=21-6*hop(u,0,1)-2*u;
  const first=s.leaks[0]>.2, last=s.leaks[1]>.2;
  const flap=hop(t,.71,.21);
  const paper=points=>{
    path(c,bright,1.5,points);
    c.fillStyle=bright;
    c.fill();
  };
  if(!open) {
    const tip=y-9+4*Math.sin(u*2*Math.PI);
    paper([x-17,y-3,x+14,tip,x+7,y,x-17,y-3]);
    path(c,ink,1.5,[x-7,y-3,x+11,tip+3]);
    return;
  }
  rect(c,x-19,y-11,38,12,ink);
  rect(c,x-18,y-2,36,3,bright);
  const top=y-3-7*open, ear=top-(7-3*flap)*open;
  if(first && last) {
    // A crowned duck opens its bill on the last note.
    paper([x-12,y,x-12,ear,x-5,top,x,ear,x+5,top,x+11,ear,x+11,y]);
    // Face away from the customer's nose so both profiles read.
    paper([x-11,y-9,x-24,y-6,x-11,y-5]);
    path(c,bright,2,[x-11,y-4,x-21,y-5+4*flap]);
    if(open>.55) disc(c,x-5,y-6,2,ink);
  } else if(!first && last) {
    // The tail flicks while the folded gill stays put.
    paper([x-10,top+2,x+3,ear,x+17,y-7,x+8,y,x-9,y]);
    paper([x-9,y-6,x-19,top-3*open,x-17+3*flap,y-2]);
    if(open>.55) {
      disc(c,x+8,y-7,2,ink);
      path(c,ink,2,[x,y-11,x-3,y-7,x,y-3]);
    }
  } else {
    const brow=first?top+2:top;
    rect(c,x-12,brow,24,y-brow,bright);
    for(const d of [-1,1]) {
      if(first) {
        const a=x+d*6, tip=a+d*(3+(d>0?6*flap:0));
        paper([a-3,brow+1,tip-3,ear+3,tip,ear,tip+3,ear+2,a+3,brow+1]);
        if(open>.8) path(c,ink,1.5,[a,brow,tip,ear+3]);
      } else {
        paper([x+d*12,top+2,x+d*13,ear,x+d*3,top+1]);
        path(c,bright,2,[x+d*10,y-5,x+d*18,y-8]);
      }
      if(open>.55) rect(c,x+d*6-1.5,y-(first?6:8),3,first?3:4,ink);
    }
    if(open>.55) path(c,ink,2,[x-2,y-5,x,y-3,x+2,y-5]);
  }
}

// For a very late start, spend more of the remaining time on the leakier
// fold. At a fixed final time the pressure changes linearly with puff two.
function fitSecond(s,aim,earliest,latest,margin) {
  const first=s.leaks[0]*seconds(s), second=s.leaks[1]*seconds(s);
  const slope=second-first;
  if(Math.abs(slope)<1e-6) return aim;
  const final=3*s.puff-first*(aim-s.lastTap)-second*(1-margin-aim);
  for(const precise of [true,false]) {
    const room=precise ? .05/first-margin : 1;
    const low=Math.max(earliest,aim-room), high=Math.min(latest,aim+room);
    const limit=(precise ? .90 : 1.10)-margin*(Math.abs(slope)+second);
    const edge=aim+(limit-final)/slope;
    const at=clamp(slope>0 ? Math.min(aim,edge) : Math.max(aim,edge),low,high);
    if(low<=high && final+slope*(at-aim)<=limit+1e-9) return at;
  }
  return slope>0 ? earliest : latest;
}

// Start each interval at the pressure actually left in the bag. Project
// through the seal so the shared guide can verify the whole route, including
// a fourth puff. Never slide a diamond forward just because it was missed.
function bagPlan(p,s) {
  if(p!==s.lastTap) return undefined;
  if(s.sealed || s.verdict) return null;
  const route=[], trial={...s}, margin=.065/seconds(s);
  let from=p;
  // Even an empty bag can be refilled in three closely spaced breaths.
  for(let i=0;i<3;i++) {
    const rate=trial.leak*seconds(s);
    // Put the recovery marker just inside the safe opening, with
    // room for an early reaction even on the faster fold.
    const target=trial.taps===2 && missedRhythm(trial) ? 1.10-.18*trial.leak : bagBand(trial);
    const aim=from+(trial.pressure+s.puff-target)/rate;
    const earliest=from+.055+margin*(i?2:1);
    const latest=1-margin-(trial.taps===1 ? .055+2*margin : 0);
    if(earliest>latest+1e-9) return null;
    let at=clamp(trial.taps===1 ? fitSecond(s,aim,earliest,latest,margin) : aim,earliest,latest);
    // At the seal threshold a slightly earlier tap can finish a whole
    // breath sooner. If one puff cannot reliably open it, leave room for
    // a consistent two-puff recovery on either side of the marker.
    const projected=trial.pressure+s.puff-rate*(at-from);
    if(trial.taps>=2 && Math.abs(projected-.74)<margin*rate)
      at+=(projected-.74)/rate+margin;
    if(at>latest+1e-9) return null;
    route.push(at);
    trial.pressure=Math.max(0,trial.pressure-rate*(at-from))+s.puff;
    if(trial.pressure>1.10) return null;
    trial.taps++;
    if(trial.taps>=3 && trial.pressure>=.74) {
      return {at:route[0],remaining:route.slice(1),
        text:s.taps>=3?'还能补气，到菱形再吹':'到菱形吹第'+(s.taps+1)+'口'};
    }
    trial.leak=trial.taps>=3 ? .30 : s.leaks[1];
    from=at;
  }
  return null;
}

function drawBagRhythm(c,p,s) {
  const cue=breath(p,s);
  if(cue==='miss') {
    for(const x of [201,223]) {
      path(c,bright,2,[x-4,39,x+4,47]);
      path(c,bright,2,[x-4,47,x+4,39]);
    }
    path(c,bright,3,[204,61,212,55,220,61]);
    if(s.reason==='bag-burst') path(c,bright,3,[239,38,258,46,235,52,260,59,240,71]);
    return;
  }
  if(cue==='done') {
    for(const x of [201,223]) path(c,bright,3,[x-5,46,x,42,x+5,46]);
    path(c,bright,3,[202,54,212,62,222,54]);
    return;
  }
  if(cue==='wait') {
    // The lips stretch as the next breath approaches. They stay closed
    // even if the player presses again during the short intake.
    const until=Math.max((s.lastTap+.055-p)*seconds(s),
      (s.pressure+s.puff-mouthLimit(s))/s.leak);
    const u=clamp(1-until/.55), w=4+10*u;
    for(const x of [201,223]) rect(c,x-4,41-2*u,8,2+3*u,middle);
    if(s.rushedAt>s.lastTap && p>=s.rushedAt && (p-s.rushedAt)*seconds(s)<.22)
      path(c,middle,3,[202,59,212,54,222,59]);
    else if(s.falseBreath && until>.24 && until<.50) {
      // The fold looks open for a beat. Only the real white mouth has
      // a filled shape and a clear centre available for a breath.
      box(c,201,50,22,13,middle,2);
    } else rect(c,212-w,55,2*w,3,middle);
    return;
  }
  for(const x of [201,223]) disc(c,x,41,3,bright);
  // One bright mouth is the entire target. Its cutout distinguishes
  // a precise beat from an ordinary refill without a separate meter.
  rect(c,197,51,30,12,bright);
  rect(c,201,47,22,20,bright);
  if(cue==='star') {
    for(let i=-8;i<=8;i++) {
      const w=Math.round(8*(1-Math.sqrt(Math.abs(i)/8)))+1;
      rect(c,212-w,57+i,2*w,1,ink);
    }
  } else if(cue==='refill') {
    rect(c,205,55,14,4,ink);
    rect(c,210,50,4,14,ink);
  }
}

export function campaignBag(spec) {
  const prompt='纸袋张嘴就吹，闭嘴就等';
  const game=defineMarketGame({...spec,prompt,
    openingAction:()=>'点一下吹气，等张嘴再吹',
    objectLed:(p,s)=>!missedRhythm(s) && s.taps<=3 && breath(p,s)!=='refill',
    handsOff:(_p,s)=>s.sealed,
    guideReady:(p,s)=>!s.taps || bagFlashing(p,s),
    tip:'张嘴就吹一口，闭嘴就等。嘴里有星能拿精准，有加号就补吹。',
    bagFlashing,replanOnTap:true,retryPlan:bagPlan,
    replayVariant:s=>s.leaks.map(rate=>Number(rate>.2)).join(''),
    precisionTip:'三口吹开，后两口等闪星',
    guide:{...spec.guide,goal:'看纸袋的嘴，张开就吹一口',
      steps:['点一下吹第一口','嘴里亮星时吹第二口','再张嘴亮星时吹第三口']},
    lessonSteps:s=>[
      '纸袋张嘴了，点一下吹第一口。',
      '第一道折缝'+bagRate(s.leaks[0]>.2)+'。嘴里亮星就吹第二口。',
      '第二道折缝'+bagRate(s.leaks[1]>.2)+'。再张嘴亮星就吹第三口。',
    ],
  },{
    ...bagInflate,
    draw(c,p,s,params,end,view) {
      // Make room for the customer only when the bag blows back.
      c.save();
      c.translate(-40*(1-clamp((end??0)/.24)),0);
      bagInflate.draw(c,p,s,params,end,view);
      c.restore();
    },
    create(random) {
      const first=random()<.5, initialSecond=random()<.5;
      const second=spec.campaignTier ? !first : initialSecond;
      const rate=fast=>(fast ? .225 : .13)+random()*.012;
      const leaks=[rate(first),rate(second)];
      const puff=first===second ? (first ? .405 : .475) : .44;
      // Split the two quick breaths evenly enough that a late second tap
      // and an early third still clear the mouth's recovery time.
      const secondAim=2*puff-(first && second ? .18 : .20);
      return {bagRhythm:true,pressure:0,opening:0,lastTap:-1,puff,leaks,leak:leaks[0],
        secondAim,sealed:false,...(spec.campaignTier===2?{falseBreath:true}:{})};
    },
    demo(s) {
      const a=.08, b=a+(2*s.puff-s.secondAim)/(s.leaks[0]*seconds(s));
      return [a,b,b+(s.secondAim+s.puff-.85)/(s.leaks[1]*seconds(s))];
    },
    advance(p,s) {
      advanceTicks(s,p,(dt,at)=>{
        const time=dt*seconds(s);
        if (!s.sealed) s.pressure=Math.max(0,s.pressure-s.leak*time);
        // At three puffs the mouth can pop open and hold its shape. A
        // weak puff leaves it ajar so the next breath can still rescue it.
        const target=s.sealed?1:.32*s.pressure;
        s.opening+=(target-s.opening)*Math.min(1,(s.taps>3?12:5)*time);
        // A successful final breath owns the win even if the last fold
        // would otherwise finish its opening animation after the deadline.
        if (s.sealed && at===1) s.opening=1;
        if (s.sealed && s.opening>=.88) s.verdict='win';
      });
    },
    tap(p,s) {
      if (s.sealed) return false;
      if(spec.campaignTier && breath(p,s)==='wait' && s.badBreath) return fail(s,'mouth-shut');
      if(spec.campaignTier && breath(p,s)==='wait') s.badBreath=true;
      if (!bagReady(p,s)) {
        s.extraPress=true;
        s.rushedAt=p;
        return false;
      }
      if(s.pressure+s.puff>1.10)
        s.beforeBurst={pressure:s.pressure,lastTap:s.lastTap,taps:s.taps,offBeat:s.offBeat??null,
          opening:s.opening,tick:s.tick};
      if (s.taps && !bagAligned(s) && !s.offBeat)
        s.offBeat={puff:s.taps+1,early:s.pressure+s.puff>bagBand(s)};
      s.lastOpening=s.opening;
      s.lastTap=p;
      s.pressure+=s.puff;
      s.lastPressure=s.pressure;
      if (s.pressure>1.10) return fail(s,'bag-burst');
      if (s.taps>=1) s.leak=s.leaks[1];
      if (s.taps>=2 && s.pressure>=.74) s.sealed=true;
      // A weak third breath loosens the fold. Vent faster and show the
      // whole safe range for a rescue puff, not the missed precision band.
      if (s.taps>=2 && !s.sealed) s.leak=.30;
    },
    precise:musicalBag,
    review:s=>s.extraPress?'多点了，闪一次只吹一口':s.taps>3?'试试三口吹开，亮星就吹':
      (s.offBeat?.puff===2?'第二口':'第三口')+(s.offBeat?.early?'早了，等闪星':'晚了，闪星就吹'),
    retry:s=>!s.taps?'纸袋张嘴就点一下':s.reason==='bag-burst'?'吹爆了，闭嘴时先等':
      s.reason==='mouth-shut'?'等嘴里亮出白色标记再吹':s.taps<3 && !missedRhythm(s)?'下次嘴一张就吹':'气不够，嘴里有加号就补吹',
    hint(p,s) {
      switch(breath(p,s)) {
        case 'first': return '张嘴就吹一口';
        case 'wait': return '等它张嘴';
        case 'star': return s.taps===1?'亮星，吹第二口':'亮星，吹第三口';
        case 'refill': return '补吹一口';
        case 'done': return '吹开了，停手';
        default: return '下次看嘴';
      }
    },
  });
  // Replay the skipped wait, then the actual opening at this leak rate.
  // Restart the clock so a late puff can still show the next mouth.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(lesson?.source!==s) {
      const pose={...s,...s.beforeBurst,reason:null,verdict:null,tick:0,rushedAt:null};
      if(s.beforeBurst) pose.lastTap-=s.beforeBurst.tick/1200;
      else if(s.taps) {
        pose.lastTap=s.lastTap-marketTick(s.lastTap)/1200;
        pose.pressure=s.lastPressure;
        pose.opening=s.lastOpening??s.opening;
      }
      const wait={...pose};
      while(pose.taps && pose.tick<1200 && !bagFlashing(pose.tick/1200,pose))
        game.step((pose.tick+1)/1200,pose);
      lesson={source:s,wait,pose};
    }
    if(!view.reducedMotion && t<.26) game.draw(c,p,{...s,verdict:'lose'},view);
    else {
      const pose=!view.reducedMotion && t<.58 ? lesson.wait : lesson.pose;
      game.draw(c,Math.max(pose.lastTap,pose.tick/1200),pose,view);
    }
    if(!view.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}

function firstSwing(p, state) {
  const angle = (p * 0.95 + state.phase + state.placed * 0.29) * Math.PI * 2;
  return { x: 194 + Math.sin(angle) * state.amplitude,
    vx: Math.cos(angle) * state.amplitude * Math.PI * 1.9 / seconds(state) };
}


// Start either the first swing or both swings further along the same
// arc. Shift the return and its deadline together, never the fall.
const swingLead=(s,placed)=>s.rhythm>placed ? .1 : 0;
const lateCatch=s=>s.placed && s.landings[0]+swingLead(s,0)>=.52;
function bowlMotion(p,s) {
  if (!s.landings) return firstSwing(p,s);
  const time=seconds(s);
  if(s.placed===2 && s.targetBowls===3) {
    const a=(p-s.landings[1])*10.5;
    const span=-Math.sign(s.amplitude)*67;
    return {x:s.bowls[2].x+span*Math.cos(a),vx:-10.5*span*Math.sin(a)/time};
  }
  if (lateCatch(s)) {
    // A late first catch gets a fresh, shorter swing over its actual rim.
    const x=s.bowls[1].x, r=x>194?-55:55, a=(p-s.landings[0])*8;
    return {x:x+r*Math.cos(a),vx:-8*r*Math.sin(a)/time};
  }
  p+=swingLead(s,s.placed);
  const join=s.placed ? .69 : .45;
  if(p<=join) return firstSwing(p,s);
  const b=firstSwing(join,s), w=s.placed?(s.bowlTempo??11.45):10.8, a=(p-join)*w;
  const dx=b.x-194, dy=b.vx*time/w;
  return {x:194+dx*Math.cos(a)+dy*Math.sin(a),vx:w*(dy*Math.cos(a)-dx*Math.sin(a))/time};
}

function flightTime(s) {
  return Math.sqrt(Math.max(0,2*(s.bowls.at(-1).y-10-s.bowl.y)/320));
}
const preciseOffset = 10, balanceLimit = 25;
const rimTolerance = (support,bowl) => (support.width - bowl.width * 0.45) / 2;

function bowlRange(s) {
  const support=s.bowls.at(-1);
  // Intersect rim overlap with the stack's balance constraint. A first
  // bowl near the edge can make the safe part of the next rim asymmetric.
  const radius=rimTolerance(support,s.bowl), count=s.bowls.length;
  const placedX=s.bowls.slice(1).reduce((sum,b)=>sum+b.x,0);
  const left=Math.max(support.x-radius,(s.bowls[0].x-balanceLimit)*count-placedX);
  const right=Math.min(support.x+radius,(s.bowls[0].x+balanceLimit)*count-placedX);
  const innerLeft=Math.max(left,support.x-preciseOffset), innerRight=Math.min(right,support.x+preciseOffset);
  return {left,right,innerLeft,innerRight};
}

// Match the semi-implicit fall exactly, including the last partial frame.
function fallTicks(s) {
  const dt=seconds(s)/1200, drop=s.bowls.at(-1).y-10-s.bowl.y;
  return Math.ceil((Math.sqrt(1+8*drop/(320*dt*dt))-1)/2);
}

function drawLandingRange(c,s,landing) {
  const y=s.bowls.at(-1).y-18;
  const {left,right,innerLeft,innerRight}=bowlRange(s);
  path(c,middle,2,[left,y-3,left,y,right,y,right,y-3]);
  path(c,bright,3,[innerLeft,y,innerRight,y]);
  down(c,landing,y-11,landing>=innerLeft&&landing<=innerRight?bright:middle);
}
// Use the same four-point cutout in the receiving rim and the canopy.
function centreStar(c,x,y,color) {
  path(c,color,1,[x,y-5,x+1.5,y-1.5,x+5,y,x+1.5,y+1.5,x,y+5,x-1.5,y+1.5,x-5,y,x-1.5,y-1.5,x,y-5]);
  c.fillStyle=color;
  c.fill();
}

// Keep the projected landing inside the receiving rim. A short tail
// distinguishes an approaching centre from one that just passed, even
// on the return swing. Use landing drift, not the upper bowl's velocity.
function rimSignal(c,s,x,y,w,still) {
  const aim=bowlAim(s);
  if(aim.safe) {
    c.fillStyle=bright;
    c.fill();
  }
  const next=bowlMotion((s.tick+1)/1200,s);
  const drift=next.x+next.vx*seconds(s)*aim.ticks/1200-aim.x;
  // The cook reaches up on approach. Only the actual receiving rim
  // lights, including when the first bowl landed off centre.
  const gap=aim.x-clamp(aim.x,aim.left,aim.right);
  const lift=aim.safe?1:still || gap*drift>=0?0:clamp(1-Math.abs(gap)/22);
  for(const d of [-1,1]) {
    const hand=x+d*(w/2+5), h=y+5-14*lift;
    path(c,aim.safe?middle:quiet,2,[x+d*w*.37,y+2,hand,h,hand+d*3,h-4]);
  }
  if(aim.star) return centreStar(c,x,y,ink);
  const tail=drift>0?-1:1, color=aim.safe?ink:middle;
  // The outer end of the tail must still fit inside the smaller top bowl.
  const dx=aim.x-x, limit=w*.29-(dx*tail>0?8:5);
  const u=x+Math.max(-limit,Math.min(limit,dx*.74));
  rect(c,u+(tail<0?-8:0),y-1,8,2,color);
  disc(c,u,y,3.6,color);
}

const bowlStack = {
  busy: s => s.falling,
  review: s => {
    const i = s.bowls.findIndex((b,j) => j>0 && Math.abs(b.x-s.bowls[j-1].x)>preciseOffset);
    return '第'+i+'次落点偏'+(s.bowls[i].x<s.bowls[i-1].x?'左':'右');
  },
  precise: s => s.bowls.slice(1).every((b,i) => Math.abs(b.x-s.bowls[i].x)<=preciseOffset),
  retry: s => s.reason === 'stack-tipped' ? '落偏了，看虚线落点再放' : '虚线指向下方碗心时放',
  create(random, params) {
    const state = { phase: 0.60 + random() * 0.08, amplitude: params.amplitude ?? 69,
      placed: 0, bowls: [{ x: 186 + random() * 12, y: 75, width: 73 }],
      falling: false, bowl: { x: 155, y: 15, width: 60, vx: 0, vy: 0 } };
    if (random() < 0.5) state.amplitude *= -1;
    Object.assign(state.bowl, bowlMotion(0, { ...state, duration: 7000 }));
    return state;
  },
  advance(progress, state) {
    advanceTicks(state, progress, (dt, p) => {
      if (!state.falling) {
        Object.assign(state.bowl, bowlMotion(p, state));
        if (state.landings && lastBowlPassed(p,state)) fail(state,'bowls-left');
        return;
      }
      const time = dt * seconds(state);
      const bowl = state.bowl;
      const support = state.bowls.at(-1);
      const before = bowl.y;
      bowl.vy += 320 * time;
      bowl.y += bowl.vy * time;
      bowl.x += bowl.vx * time;
      const landingY = support.y - 10;
      if (before <= landingY && bowl.y >= landingY) {
        const tolerance = rimTolerance(support,bowl);
        const centers = [...state.bowls.slice(1).map(item => item.x), bowl.x];
        const centerOfMass = centers.reduce((sum, x) => sum + x, 0) / centers.length;
        if (Math.abs(bowl.x - support.x) > tolerance || Math.abs(centerOfMass - state.bowls[0].x) > balanceLimit) {
          bowl.y = landingY + 7;
          return fail(state, 'stack-tipped');
        }
        bowl.y = landingY;
        state.bowls.push({ x: bowl.x, y: bowl.y, width: bowl.width });
        state.placed++;
        if (state.landings) state.landings.push(p);
        state.falling = false;
        if (state.placed === (state.targetBowls ?? 2)) state.verdict = 'win';
        else state.bowl = { ...bowlMotion(p, state), y: 15, width: state.placed===2?42:51, vy: 0 };
      }
    });
  },
  tap(_p, state) {
    if(state.falling) return null;
    if(state.landings) {
      const aim=bowlAim(state);
      if(!aim.safe) state.missTick=state.tick;
      if(aim.save) {
        // The cook steadies a late release. Keep the original fall time
        // and steer just inside the real overlap and balance limits.
        const x=aim.save<0?aim.left+.1:aim.right-.1;
        state.bowl.vx=(x-state.bowl.x)*1200/(seconds(state)*aim.ticks);
        state.bowl.hand=aim.save;
      }
    }
    state.falling=true;
    return null;
  },
  timeout(state) { if (!state.verdict) state.reason = 'bowls-left'; return state.placed === (state.targetBowls ?? 2); },
  demo(seed) {
    const s={...seed,landings:null,bowl:{...seed.bowl},bowls:seed.bowls.map(b=>({...b}))}, taps=[];
    for(let tick=1;tick<1200&&!s.verdict;tick++) {
      const p=tick/1200;
      bowlStack.advance(p,s);
      if(!s.falling && !s.verdict && Math.abs(s.bowl.x+s.bowl.vx*flightTime(s)-s.bowls.at(-1).x)<4) {
        taps.push(p); bowlStack.tap(p,s);
      }
    }
    return taps;
  },
  hint(_p,s) { return s.falling?'等碗落下':'箭头进框就放，白线最准'; },
  miss(c,t,s) {
    const support=s.bowls.at(-1), x=support.x;
    missedSpot(c,x,81+2*(1-t)-2*hop(t));
    // A misplaced bowl rattles. Show the sideways correction above
    // the collision, leaving both rims and the true contact point visible.
    if(s.reason==='stack-tipped') {
      const b=s.bowl, dir=Math.sign(x-b.x), y=support.y-34;
      const end=b.x+(x-b.x)*clamp(t*1.8);
      path(c,middle,2,[b.x,y+6,b.x,y,end,y]);
      if(Math.abs(end-b.x)>13) arrow(c,end-7*dir,y,dir);
      for(const side of [-1,1]) {
        const u=b.x+side*(b.width/2+5+5*hop(t));
        path(c,bright,2,[u,b.y-20,u+side*6,b.y-25]);
        path(c,middle,2,[u,b.y-13,u+side*8,b.y-13]);
      }
    } else {
      // On timeout no collision happened. Highlight the support centre.
      const reach=10+9*(1-t);
      path(c,bright,2,[x-reach,support.y-18,x,support.y-15,x+reach,support.y-18]);
    }
  },
  draw(c,_p,s,_params,end,view) {
    path(c,quiet,3,[85,78,298,78]);
    const bowls=s.verdict==='win'?s.bowls:[...s.bowls,s.bowl];
    if(!s.landings&&!s.falling&&!s.verdict) {
      const b=s.bowl;
      const support=s.bowls.at(-1);
      const landing=b.x+b.vx*(seconds(s)/1200)*fallTicks(s);
      for(let i=1;i<=5;i++) {
        const t=flightTime(s)*i/6, x=b.x+b.vx*t, y=b.y+160*t*t+5;
        if(y+3<support.y-38 || (y+3<support.y-23 && Math.abs(x-landing)>8)) {
          rect(c,x-1,y,3,3,middle);
        }
      }
      drawLandingRange(c,s,landing);
      arrow(c,b.x+Math.sign(b.vx)*(b.width/2+14),9,Math.sign(b.vx),middle);
    }
    const launch=deliveryFlight(s,end);
    if(launch) bowlThrusters(c,s.bowls[0].x,launch);
    const support=s.landings && !s.verdict ? s.bowls.at(-1) : null;
    for(const b of bowls) {
      const {x,width:w}=b;
      let y=b.y-8*launch;
      if(s.landings && b===s.bowl && end==null) {
        // Shorten only the empty space above the stack. The incoming
        // bowl still touches the rim on its actual landing tick.
        const base=s.bowls.at(-1).y, contact=base-10;
        y+=(base-57+3)*clamp((contact-y)/(contact-15));
        if(s.falling && b.hand) {
          const d=b.hand, u=x+d*w*.36;
          path(c,bright,3,[u-d*5,y+3,u+d*5,y+3,u+d*10,y-5,u+d*10,y-10]);
        }
      }
      const color=support && b!==support && !(s.falling && b===s.bowl) ? quiet : bright;
      path(c,color,3,[x-w/2,y-13,x-w*0.39,y-4,x-w*0.24,y,x+w*0.24,y,x+w*0.39,y-4,x+w/2,y-13,x-w/2,y-13]);
      if(b===support && !s.falling) {
        // The same rim forecasts the landing and acknowledges a safe tap.
        // Recalculate after a leaning catch, including the balance limit.
        rimSignal(c,s,x,y-6.5,w,view?.reducedMotion);
      } else if(b===support && s.bowl.y<y-16) {
        // Replace the aim in the same rim until the incoming foot meets it.
        for(const d of [-1,1]) rect(c,x+d*4-1.5,y-10,3,7,middle);
      } else path(c,color===quiet?quiet:middle,2,[x-w*0.32,y-8,x+w*0.32,y-8]);
      path(c,color,3,[x-8,y+2,x+8,y+2]);
    }
    if(end!=null && !s.landings) {
      const top=s.bowls.at(-1), y=top.y-13;
      const height=29*clamp(end*2);
      path(c,bright,3,[top.x,y,top.x,y-height]);
      if(height>10) {
        const x=top.x, tip=y-height+7+3*Math.sin(end*10);
        path(c,bright,3,[x,y-height,x+24,tip,x,y-height+14]);
      }
      for(const d of [-1,1]) glint(c,top.x+d*45,y,4+5*hop(end,0.26));
    }
    if(!s.landings && s.reason==='stack-tipped') path(c,bright,3,[s.bowl.x+23,54,s.bowl.x+31,62,s.bowl.x+23,70]);
  },
};

function bowlAim(s) {
  const ticks=fallTicks(s);
  const x=s.bowl.x+s.bowl.vx*(seconds(s)/1200)*ticks;
  const {left,right,innerLeft,innerRight}=bowlRange(s);
  const inTime=s.tick+ticks<=1200;
  let save=0;
  // Only extend the trailing edge. Never invite an early release while
  // the landing is still approaching the rim. Three pixels is one finger.
  const gap=x-clamp(x,left,right);
  if(inTime && gap && Math.abs(gap)<=3) {
    const prev=bowlMotion((s.tick-1)/1200,s);
    if((x-prev.x-prev.vx*seconds(s)*ticks/1200)*gap>0) save=Math.sign(gap);
  }
  const safe=inTime && (!gap || !!save);
  return {x,left,right,ticks,safe,save,star:safe && x>=innerLeft && x<=innerRight};
}

// On the final pass the landing indicator crosses the rim once. Stop
// when it leaves the far edge. Another oscillation would leave too
// little time to drop both bowls. A committed fall still plays out.
function lastBowlPassed(p,s) {
  if(s.placed===2 && s.targetBowls===3) return s.tick+fallTicks(s)>=1200;
  const late=lateCatch(s);
  const start=late?s.landings[0]+.13:(s.placed ? .78 : .55)-swingLead(s,s.placed);
  if(p<start) return false;
  const {x,left,right,ticks,safe}=bowlAim(s);
  if(safe) return false;
  const rightward=late ? s.bowls[1].x>194 : s.placed ? s.amplitude>0 : s.amplitude<0;
  return s.tick+1+ticks>1200 || (rightward?x>right:x<left);
}

// Seek the centre of the next crossing, then actually drop the bowl
// before choosing a second target. A leaning stack shifts the next rim.
function nextDrop(s,earliest) {
  const ticks=fallTicks(s), time=seconds(s)*ticks/1200;
  const {innerLeft,innerRight}=bowlRange(s);
  const target=(innerLeft+innerRight)/2;
  let best, error=Infinity;
  for(let i=Math.ceil(earliest*1200);i+ticks<=1200;i++) {
    const b=bowlMotion(i/1200,s), d=Math.abs(b.x+b.vx*time-target);
    if(d<error) { error=d; best=i; }
    else if(error<1) break;
  }
  return error<1 ? best/1200 : null;
}

function bowlPlan(p,s,opening=false) {
  if(!opening && !s.falling && bowlAim(s).safe) return;
  const copy={...s,bowl:{...s.bowl},bowls:s.bowls.slice(),landings:s.landings.slice()};
  const taps=[];
  if(copy.falling) bowlStack.advance(p+.1,copy);
  while(!copy.verdict && copy.tick<1200) {
    const at=nextDrop(copy,Math.max(p+250/s.duration,copy.tick/1200+.045));
    if(at==null) return null;
    taps.push(at);
    bowlStack.advance(at,copy);
    bowlStack.tap(at,copy);
    bowlStack.advance(at+.1,copy);
  }
  if(copy.verdict!=='win' || !taps.length) return null;
  return {at:taps[0],remaining:taps.slice(1),text:taps.length===2?'等碗摆回，到菱形再放':'第2下 · 到菱形再放'};
}

// Centre both landings and the actual stack lifts off with the order.
function deliveryFlight(s,end) {
  return end!=null && s.landings && bowlStack.precise(s) ? clamp((end-.58)/.34) : 0;
}

function bowlThrusters(c,x,t) {
  const y=75-8*t;
  for(const d of [-1,1]) {
    path(c,bright,3,[x+d*25,y-8,x+d*(25+23*t),y+6,x+d*21,y]);
    const u=x+d*10;
    path(c,bright,2,[u-5,y+5,u,y+5+15*t,u+5,y+5]);
    glint(c,x+d*(48+16*t),y+2,6*t);
    rect(c,x+d*55,y-14,2,10*t, middle);
  }
}

// On success the cook pops out of the stack with his meal.
function bowlCook(c,s,end) {
  const x=s.bowls.at(-1).x, lift=8*deliveryFlight(s,end);
  const y=44-18*clamp(end*4)-5*hop(end,.18,.45)-lift;
  rect(c,x-21,y-11,42,Math.max(0,42-lift-y+11),ink);
  path(c,bright,2,[x-14,y-7,x-14,y+7,x-8,y+12,x+8,y+12,x+14,y+7,x+14,y-7]);
  for(const d of [-1,1]) {
    const u=x+d*6;
    path(c,bright,2,[u-3,y+1,u,y-2,u+3,y+1]);
  }
  path(c,bright,2,[x-4,y+5,x,y+8,x+4,y+5]);
  path(c,bright,2,[x-17,y-7,x-11,y-14,x+11,y-14,x+17,y-7,x-17,y-7]);
  if(bowlStack.precise(s)) glint(c,x+25,y-8,7);
  const t=clamp((end-.25)/.45);
  if(!t) return;
  // The two sides serve different specials: tall noodles or a fish.
  const side=Math.sign(s.amplitude), u=x+side*(30+34*t), v=45-9*hop(t,0,1)-lift*.35;
  path(c,bright,3,[x+side*11,y+8,u,v]);
  if(side>0) {
    path(c,bright,3,[u-21,v-12,u-12,v,u+12,v,u+21,v-12,u-21,v-12]);
    for(const d of [-1,0,1]) {
      const a=u+d*6;
      path(c,middle,2,[a,v-13,a+2,v-18,a,v-24*t-13]);
    }
    path(c,bright,2,[u-13,v-24*t-13,u+22,v-24*t-15]);
  } else {
    path(c,bright,3,[u-20,v-11,u-8,v-21,u+6,v-19,u+14,v-12,u+23,v-19,u+23,v-3,u+14,v-10,u+6,v-3,u-8,v-2,u-20,v-11]);
    disc(c,u-9,v-13,2,bright);
    path(c,middle,2,[u,v-15,u+4,v-11,u,v-7]);
  }
}

// Compare the press with both real passes over this particular stack.
// A return travels the other way, so replaying the first pass can teach
// the opposite motion. Only scan on a miss, never on the live frame.
function bowlLesson(s) {
  const start=Math.round((s.landings.at(-1)||0)*1200);
  const pose={...s,falling:false,reason:null,verdict:null};
  function seek(tick) {
    pose.tick=tick;
    pose.bowl={...bowlMotion(tick/1200,pose),y:15,vy:0,width:s.bowl.width};
    return pose;
  }
  const press=s.missTick??start;
  let at=start,late=false;
  for(let d=0;press-d>=start || press+d<=1200;d++) {
    if(press+d<=1200 && bowlAim(seek(press+d)).safe) {
      at=press+d;
      break;
    }
    if(d && press-d>=start && bowlAim(seek(press-d)).safe) {
      at=press-d;
      late=true;
      while(at>start && bowlAim(seek(at-1)).safe) at--;
      break;
    }
  }
  const from=Math.max(start,at-Math.round(360000/s.duration));
  return {source:s,late,frame:t=>seek(Math.round(from+(at-from)*t))};
}

export function campaignBowls(spec) {
  let lesson;
  const missed=s=>lesson?.source===s?lesson:(lesson=bowlLesson(s));
  const game=defineMarketGame({...spec,completedSteps:s=>s.placed,
    objectLed:()=>true, // The bowl itself shows both releases and the landing hold.
    handsOff:(_p,s)=>s.falling && s.placed===1,
    readyCue:(_p,s)=>!s.falling && !s.verdict && bowlAim(s).safe,
    replayVariant:s=>s.rhythm,replanOnTap:true,
    retryPlan:(p,s)=>bowlPlan(p,s),
    prompt:spec.campaignTier===2?'中间的碗亮就放，叠三只':'中间的碗亮就放，叠两只',
    guide:{...spec.guide,steps:['中间的碗亮了就放，黑星最准','等第一只落稳，原处再亮就放']},
    precisionTip:spec.campaignTier===2?'三次都等碗里亮星再放':'两次都等碗里亮星再放',
    tip:'看中间的碗，亮了就放。碗里的黑点移到中心变星时最准。',
    lessonSteps:()=>['中间的碗亮了，等黑星出现放第一只。','看同一个位置，再亮一次就放。'],
  },{
    ...bowlStack,
    create(random,params,profile) {
      const s={...bowlStack.create(random,params),landings:[],rhythm:Math.floor(random()*3)};
      if(spec.campaignTier===1) s.bowlTempo=13;
      if(spec.campaignTier===2) s.targetBowls=3;
      Object.assign(s.bowl,bowlMotion(0,{...s,duration:profile.duration || spec.duration}));
      return s;
    },
    retry:s=>s.reason==='bowls-left'?'错过最后一趟，碗亮就放':
      s.missTick==null?'等中间的碗亮再放':
      (s.placed?'第二只':'第一只')+(missed(s).late?'晚了，碗亮就放':'早了，等碗亮再放'),
    demo(s) {
      const plan=bowlPlan(0,s,true);
      return plan?[plan.at,...plan.remaining]:[];
    },
    hint(p,s) {
      if(s.verdict) return '';
      if(s.falling) return '等落稳';
      const aim=bowlAim(s);
      if(aim.star) return '亮星了，放！';
      if(aim.safe) return '碗亮了，能放';
      return s.placed?'等碗再亮':'碗亮就放';
    },
    draw(c,p,s,params,end,view) {
      // Follow the receiving rim through both releases, even if the
      // first landing was on the edge and the next safe range is skewed.
      const rim=s.bowls.at(-1);
      c.save();
      c.translate(172-rim.x,end==null?57-rim.y:0);
      bowlStack.draw(c,p,s,params,end,view);
      if(end!=null) bowlCook(c,s,end);
      s.landings.forEach((at,i)=>{
        const b=s.bowls[i+1], t=impact(s,at,end,view);
        const fresh=(s.tick/1200-at)*(view?.duration||s.duration)<360;
        if((end!=null || fresh) && Math.abs(b.x-s.bowls[i].x)<=preciseOffset)
          glint(c,b.x+b.width/2+7,b.y-4-8*deliveryFlight(s,end),4);
        if(t>=1) return;
        for(const d of [-1,1]) {
          const x=b.x+d*(b.width/2+4+10*t), y=b.y-8;
          path(c,bright,2,[x,y,x+d*(9-6*t),y-4]);
          path(c,middle,2,[x,y+4,x+d*(7-5*t),y+6]);
        }
      });
      c.restore();
    },
  });
  // Hold the contact, then replay dark to light in the same rim.
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(!view.reducedMotion && t<.34) game.draw(c,p,s,view);
    else {
      const pose=missed(s).frame(view.reducedMotion || s.missTick==null?1:clamp((t-.34)/.44));
      game.draw(c,pose.tick/1200,pose,view);
    }
    if(!view.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}

const rainTravel = (28-3)/180;
const turnDelay = 0.043;
const coals = [150,190,229];
function flame(c,x,height=1,color=bright) {
  if(height<=0) return;
  path(c,color,2,[x-6,67,x-9,67-8*height,x-3,67-5*height,x+4,67-12*height,x+8,67,x-6,67]);
}
function raindrop(c,x,y,color=bright) {
  disc(c,x,y,4,color);
  path(c,color,3,[x-2,y-1,x,y-6,x+2,y-1]);
}
const centredRain=s=>s.taps===s.turns.length && s.drops.every(d=>d.offset<=15);

// During play the splash belongs to the canopy. Keep the tally still
// and dim until the coals can celebrate without competing with a turn.
function cheer(c,x,t,color) {
  const lift=hop(t,0,1);
  rect(c,x-12,65,24,10,ink);
  box(c,x-12,65,24,10,color,2);
  for(const d of [-1,1]) {
    rect(c,x+5*d-1,68,2,3,color);
    path(c,color,2,[x+d*12,71,x+d*17,66-6*lift]);
  }
  path(c,color,1.5,[x-2,71,x,73,x+2,71]);
}

// The two wait bars become eyes on the safe final approach. The same
// face rides the canopy as it folds into the duck's hat.
function canopySmile(c,x,y,k,color) {
  path(c,color,2,[x-3*k,y,x,y+2*k,x+3*k,y]);
}

function canopy(c,x,w,t,smile=false) {
  const y=42-8*t, h=16-7*t, shoulder=y-h*.625;
  path(c,bright,3,[x-w,y,x-w*.7,shoulder,x-9,y-h,x+9,y-h,x+w*.7,shoulder,x+w,y,x-w,y]);
  if(t<1) path(c,middle,2,[x,y-h,x,y+13*(1-t),x+6,y+13*(1-t),x+6,y+9*(1-t)]);
  path(c,middle,2,[x-17,y,x-10,shoulder,x,y-h,x+10,shoulder,x+17,y]);
  if(smile) {
    const k=1-.48*t, top=y-h+2*k;
    rect(c,x-9*k,top,18*k,12*k,ink);
    for(const side of [-1,1]) {
      const u=x+side*5*k;
      path(c,bright,2,[u-2*k,top+5*k,u,top+2*k,u+2*k,top+5*k]);
    }
    canopySmile(c,x,top+7*k,k,bright);
  }
  path(c,bright,4,[x-15,y,x+15,y]);
}

const rainShield = {
  review: s => s.taps!==2 ? '试试只掉头两次' : '第'+(1+s.drops.findIndex(d=>d.offset>15))+'滴再靠近伞心',
  precise: s => s.taps === 2 && s.drops.every(d => d.offset <= 15),
  retry: () => '接住一滴就看下一朵云，点一下掉头',
  create(random, params) {
    const direction = params.mirror && random() < 0.5 ? -1 : 1;
    const lane = x => direction === 1 ? x : 386 - x;
    // Place clouds along an alternating route. After each splash there is
    // a short reaction beat to reverse. The intervals can stretch or shrink.
    const speed = (params.speed ?? 240)*(0.92+0.12*random());
    const first = 0.17 + random()*0.13;
    const gap = 0.23 + random()*0.09;
    const lastGap = 0.24 + random()*0.07;
    const start = 222 + random()*10;
    const second = start - (gap-2*turnDelay)*speed;
    const third = second + (lastGap-2*turnDelay)*speed;
    const positions = [start,second,third];
    return { umbrellaX: lane(start-first*speed), direction, halfWidth: params.halfWidth ?? 37,
      speed, drops: [first,first+gap,first+gap+lastGap].map((at,index) => ({
        born: at - rainTravel, x: lane(positions[index]),
        y: -1, status: 'waiting', hitAt: -1,
      })) };
  },
  advance(progress, state) {
    advanceTicks(state, progress, (dt, p) => {
      state.umbrellaX += state.direction * state.speed * dt;
      if (state.umbrellaX >= 276) { state.umbrellaX = 276; state.direction = -1; }
      if (state.umbrellaX <= 110) { state.umbrellaX = 110; state.direction = 1; }
      for (const drop of state.drops) {
        if (drop.status === 'shielded' || drop.status === 'coal' || p < drop.born) continue;
        const before = drop.y;
        drop.y = 3 + (p - drop.born) * 180;
        drop.status = 'falling';
        const crossing = before < 28 && drop.y >= 28;
        if (crossing && Math.abs(drop.x - state.umbrellaX) <= state.halfWidth) {
          drop.offset = Math.abs(drop.x - state.umbrellaX);
          drop.status = 'shielded'; drop.hitAt = p;
        } else if ((state.turns && crossing) || drop.y >= 68) {
          // Only campaign showers have a turn plan. Lock their miss at
          // the rim and play the rest of the fall on the result clock.
          drop.status = 'coal';
          return fail(state, 'coal-wet');
        }
      }
      if (state.drops.every(drop => drop.status === 'shielded')) state.verdict = 'win';
      else if(state.turns && state.finishFrom==null && state.drops.at(-2).status==='shielded') {
        const tick=state.tick+1, d=state.drops.at(-1), left=rimTick(d)-tick;
        // Even flipping every remaining tick cannot move the rim out
        // from under this drop. Keep every earlier recovery at full time.
        const step=state.speed/1200;
        if(state.taps && Math.abs(d.x-state.umbrellaX)+left*step<state.halfWidth-1e-8 &&
            Math.abs(d.x-coast(state.umbrellaX,state.direction,left,step).x)<=15)
          state.finishFrom=tick;
      }
    });
  },
  tap(_p, state) { state.direction *= -1; return null; },
  timeout(state) { return state.drops.every(drop => drop.status === 'shielded'); },
  demo(s) { return s.drops.slice(0,2).map(d => d.born+rainTravel+turnDelay); },
  hint(p,s) {
    const caught=s.drops.filter(d=>d.status==='shielded').length;
    if(caught && caught<s.drops.length && p-s.drops[caught-1].hitAt<0.10) {
      const ahead=(s.drops[caught].x-s.umbrellaX)*s.direction>0;
      return ahead ? '方向对了，跟住下一朵云' : '接住了，点一下掉头';
    }
    return caught ? '挡住'+caught+'滴，跟着实心云走' : '实心云先下雨，点一下掉头';
  },
  miss(c,t,s) {
    // The umbrella can have travelled far since the miss. Mark the
    // actual rain column, without guessing which way the player turned.
    const d=s.drops.find(drop=>drop.status==='coal') ||
      s.drops.find(drop=>drop.status!=='shielded');
    if(!d) return;
    missedSpot(c,d.x,80+3*(1-t)-2*hop(t));
    if(d.status!=='coal') return;
    // Two startled steam puffs hiss out of the wet coals.
    for(const side of [-1,1]) {
      const x=d.x+side*(9+16*t), y=68-17*t-5*hop(t);
      circle(c,x,y,3+3*t,middle,2);
      disc(c,x+side*7,y-6,2,middle);
    }
  },
  draw(c,p,s,_params,end,view) {
    const x=s.umbrellaX, w=s.halfWidth;
    const live=s.turns && !s.verdict && end==null;
    const missed=s.turns && s.reason==='coal-wet';
    const next=s.drops.find(d=>missed ? d.status==='coal' : d.status==='waiting'||d.status==='falling');
    // Only the original ranked game previews a second cloud.
    const following=s.drops[s.drops.indexOf(next)+1];
    if(!s.turns && next && following) {
      const u=following.x;
      path(c,quiet,2,[u-15,15,u-15,9,u-7,9,u-4,3,u+4,3,u+7,9,u+15,9,u+15,15,u-15,15]);
    }
    if(next) {
      const u=next.x;
      const cloud=live?quiet:middle;
      disc(c,u-10,11,6,cloud); disc(c,u,8,8,cloud); disc(c,u+10,11,6,cloud);
      rect(c,u-10,9,20,8,cloud);
      if(!live) dots(c,u,20,38);
    }
    const duck=x>172?(s.turns?94:56):287;
    const gift=end!=null && s.turns && centredRain(s) ? clamp((end-.16)/.38) : 0;
    if(!s.turns || s.verdict || end!=null) canopy(c,x+(duck-x)*gift,w+(25-w)*gift,gift,!!s.turns && s.verdict==='win');
    if(end==null && !missed && !s.turns) arrow(c,x+s.direction*(w+12),36,s.direction);
    if(end!=null) {
      // The coals stay dry. The duck, just outside the umbrella, does not.
      const u=duck;
      circle(c,u,55,19,bright,3);
      for(const d of [-1,1]) {
        if(gift===1) path(c,bright,2,[u+d*10,52,u+d*7,48,u+d*4,52]);
        else {
          path(c,bright,2,[u+d*12,48,u+d*5,51,u+d*12,53]);
          path(c,middle,2,[u+d*11,55,u+d*12,65]);
        }
      }
      path(c,bright,3,[u-11,60,u,56,u+11,60,u,64,u-11,60]);
      // All that rain sprouts a different hat on the duck for each route.
      const growth=s.turns ? clamp((end-.26)/.48) : 0;
      for(let i=0;i<5;i++) {
        if(gift===1 || (growth && Math.abs(i-2)<2)) continue;
        const dx=u+(i-2)*12, y=4+(end*61+i*13)%25;
        path(c,middle,3,[dx,y,dx-3,y+7]);
      }
      if(gift) {
        if(end>.48) rainHat(c,u,.75*clamp((end-.48)/.25),s.turns,25);
      } else if(growth) rainHat(c,u,growth,s.turns);
    }
    path(c,quiet,3,[127,77,261,77]);
    for(const coalX of coals) {
      box(c,coalX-13,69,26,5,live?quiet:middle,2);
      const bloom=gift ? clamp((end-.52-coals.indexOf(coalX)*.055)/.28) : 0;
      if(bloom) {
        const top=69-13*bloom;
        box(c,coalX-11,top,22,69-top,bright,2);
        if(bloom>.5) for(const d of [-1,1]) rect(c,coalX+d*5-1,top+3,3,4,bright);
        rainHat(c,coalX,bloom,s.turns,top);
      } else if(!s.reason) {
        flame(c,coalX,1,live?quiet:bright);
        const drop=s.turns && s.drops[coals.indexOf(coalX)];
        if(drop?.status==='shielded') cheer(c,coalX,end==null?1:impact(s,drop.hitAt,end,view),end==null?quiet:bright);
      }
    }
    for(const d of s.drops) {
      if(d.status==='falling') {
        const y=d.y<=28?19+(d.y-3)*23/25:42+(d.y-28)*26/40;
        raindrop(c,d.x,y,live?middle:bright);
      } else if(!s.turns&&d.status==='shielded'&&p-d.hitAt<0.09) {
        path(c,middle,2,[d.x-6,30,d.x-11,26,d.x+5,31,d.x+10,26]);
      } else if(!missed && d.status==='coal') path(c,bright,2,[d.x-8,61,d.x-3,55,d.x+6,58,d.x+11,51]);
    }
  },
};

// Follow the next cloud. Some showers continue in the same direction
// before or after the turn. Keep all three centres reachable without a
// wall bounce, including a short reaction beat after the splash.
function shower(random, params, tier) {
  const s = rainShield.create(random, params);
  const route = random();
  if(tier===1) {
    s.turns=[0];
    s.drops.pop();
    return s;
  }
  if(!tier && route<0.4) return shorterReturn({ ...s, turns:[0,1] });
  const turn = route < (tier===2?.5:.7) ? 0 : 1;
  const lane = x => s.direction === 1 ? x : 386-x;
  const first = 0.18 + 0.055*random();
  const gaps = [0.238+0.026*random(), 0.245+0.025*random()];
  gaps[1-turn] -= .078;
  if(turn===0) {
    // The longest glide follows a single early reversal. Slide both
    // clouds along that path by whole ticks, preserving catch offsets
    // and some rhythm variation. Keep a cloud width between centres,
    // including the out-and-back turn, and a full final fall.
    const span=32/s.speed;
    const trim=(gap,min,part)=>gap-Math.floor((gap-min)*part*1200)/1200;
    gaps[0]=trim(gaps[0],Math.max(.222,span+2*turnDelay),.85);
    gaps[1]=trim(gaps[1],Math.max(rainTravel+8/1200,span),.95);
  }
  let x = (turn === 0 ? 239 : 179) + 4*random();
  s.umbrellaX = lane(x-first*s.speed);
  let at = first;
  for (let i=0; i<3; i++) {
    if (i) {
      const gap = gaps[i-1];
      at += gap;
      // At a turn the umbrella travels out and back during the reaction beat.
      x += s.speed * (i<=turn ? gap : i===turn+1 ? 2*turnDelay-gap : -gap);
    }
    s.drops[i].x = lane(x);
    s.drops[i].born = at-rainTravel;
  }
  s.turns=[turn];
  return turn===1 ? shorterReturn(s) : s;
}

// Slide the last cloud back along the outgoing path by whole physics
// ticks. This keeps the same turn beat and catch offsets. Leave a full
// cloud width between centres and some variation in the final flight.
function shorterReturn(s) {
  const [,second,last]=s.drops;
  const dx=last.x-second.x;
  // Keep routes where either wall can bounce a rim catch back into
  // reach. Allow the canopy radius, the reversal beat and tick rounding.
  const near=dx>0 ? Math.min(second.x-110,276-last.x) : Math.min(276-second.x,last.x-110);
  if(near<=s.halfWidth+(turnDelay+1/1200)*s.speed) return s;
  const trim=Math.floor((Math.abs(dx)-32)*.8/s.speed*1200)/1200;
  last.born-=trim;
  last.x-=Math.sign(dx)*s.speed*trim;
  return s;
}

const rainOrder = ['第一','第二','第三'];
const cloudSide = (s,i) => s.drops[i+1].x < s.drops[i].x ? '左' : '右';

function rainHat(c,x,t,turns,base=36) {
  const y=base-19*t-3*hop(t,0,1);
  path(c,bright,3,[x,base,x,y]);
  if(turns.length===2) {
    for(const [a,b] of [[0,-7],[-7,0],[7,0],[0,7]]) disc(c,x+a*t,y+b*t,4*t,bright);
    disc(c,x,y,2*t,ink);
  } else if(turns[0]===0) {
    path(c,bright,3,[x-15*t,y+3*t,x-10*t,y-6*t,x,y-10*t,x+10*t,y-6*t,x+15*t,y+3*t,x-15*t,y+3*t]);
    for(const d of [-1,1]) disc(c,x+d*5*t,y-2*t,2*t,bright);
  } else for(const d of [-1,1]) {
    path(c,bright,3,[x,y+4*t,x+d*6*t,y-5*t,x+d*15*t,y-7*t,x+d*10*t,y+2*t,x,y+4*t]);
  }
}

// Project a straight leg to the rim. A wall consumes the rest of its
// contact tick, just as in advance(). No two walls fit between splashes.
const rimTick=d=>Math.ceil((d.born+rainTravel)*1200);
function coast(x,dir,ticks,step) {
  const wall=dir>0?276:110;
  const hit=Math.ceil(Math.abs(wall-x)/step);
  if(hit>ticks) return {x:x+dir*ticks*step,dir};
  return {x:wall-dir*(ticks-hit)*step,dir:-dir};
}

function forecast(s,d) {
  const dt=rimTick(d)-s.tick, step=s.speed/1200;
  const keep=d.x-coast(s.umbrellaX,s.direction,dt,step).x;
  const turn=d.x-coast(s.umbrellaX,-s.direction,dt,step).x;
  const reverse=s.finishFrom==null && Math.abs(keep)>15 && Math.abs(turn)<Math.abs(keep) &&
    (Math.abs(turn)<=12 || (Math.abs(turn)<=s.halfWidth && turn*s.direction<0));
  return {keep,turn,reverse};
}

// Search only after an actual press. Keep a few routes per splash,
// preferring centred catches with the fewest extra reversals. The shared
// runtime replays the chosen taps with timing jitter before showing them.
function rainPlan(p,s) {
  if (s.finishFrom!=null) return null;
  if (p!==s.turnedAt) return;
  const step=s.speed/1200, lead=Math.ceil(1200*300/s.duration), pad=Math.ceil(1200*55/s.duration);
  let routes=[{x:s.umbrellaX,dir:s.direction,tick:s.tick,taps:[],cost:0}];
  for(const drop of s.drops) {
    if(drop.status==='shielded') continue;
    const tick=rimTick(drop), next=[];
    for(const r of routes) {
      const offer=(pose,taps)=>{
        const distance=Math.abs(pose.x-drop.x);
        if(distance>s.halfWidth-2*pad*step) return;
        const cost=r.cost+distance+(distance>15?30:0)+(taps.length-r.taps.length)*14;
        next.push({...pose,tick,taps,cost});
      };
      offer(coast(r.x,r.dir,tick-r.tick,step),r.taps);
      const earliest=Math.max(r.tick+pad,s.tick+lead,Math.ceil((r.taps.at(-1)||0)*1200)+lead);
      for(let at=earliest;at<tick-pad;at+=6) {
        const a=coast(r.x,r.dir,at-r.tick,step);
        offer(coast(a.x,-a.dir,tick-at,step),[...r.taps,at/1200]);
      }
    }
    if(!next.length) return null;
    next.sort((a,b)=>a.cost-b.cost);
    routes=next.slice(0,10);
  }
  const [at,...remaining]=routes[0].taps;
  return at==null?null:{at,remaining,text:'跟菱形掉头，接住下一滴'};
}

const finalGlide=(s,d,keep,reverse)=>!!s.taps && d===s.drops.at(-1) && !reverse &&
  (s.finishFrom!=null || Math.abs(keep)<=Math.min(15,s.halfWidth));

// Widen the two wait bars before a real change of direction. Predict
// from the current path, including wall bounces and any earlier mistake.
function turnSoon(s,d,keep) {
  const ticks=rimTick(d)-s.tick, next=s.drops[s.drops.indexOf(d)+1];
  if(!next || Math.abs(keep)>s.halfWidth || ticks*s.duration>300*1200) return false;
  const ahead=ticks+Math.round(turnDelay*1200);
  const at=coast(s.umbrellaX,s.direction,ahead,s.speed/1200);
  return forecast({tick:s.tick+ahead,umbrellaX:at.x,direction:at.dir,
    speed:s.speed,halfWidth:s.halfWidth},next).reverse;
}

function rainAhead(c,s,still) {
  const d=s.drops.find(drop=>drop.status!=='shielded');
  if(!d || s.verdict) return;
  const {keep,turn,reverse}=forecast(s,d);
  // The centred canopy itself is the command. Its white silhouette and
  // paired chevrons mean turn. The outlined canopy keeps two still bars.
  const x=s.umbrellaX, w=s.halfWidth;
  path(c,reverse?bright:middle,2,[x-w,43,x-w*.72,31,x-10,25,x+10,25,x+w*.72,31,x+w,43,x-w,43]);
  c.fillStyle=reverse?bright:ink;
  c.fill();
  path(c,middle,2,[x,44,x,54,x+6,54,x+6,50]);
  if(reverse) {
    const dir=-s.direction;
    for(const a of [-5,5]) path(c,ink,3,[x+a-dir*3,29,x+a+dir*3,34,x+a-dir*3,39]);
  } else {
    const smile=finalGlide(s,d,keep,reverse), wake=!still && !smile && turnSoon(s,d,keep);
    // When the last catch is on course, follow the drop with the eyes.
    // Squint before the splash, matching the face that folds into a hat.
    const look=smile && !still ? Math.max(-2,Math.min(2,(d.x-x)/9)) : 0;
    for(const a of [-4,4]) {
      const u=x+a+look;
      if(smile && !still && d.y>=23) path(c,bright,2,[u-2,35,u,32,u+2,35]);
      else if(wake) rect(c,u-2,28,4,13,bright);
      else rect(c,u-1.5,30,3,smile?6:9,middle);
    }
    if(smile) canopySmile(c,x,39,1,bright);
  }
  if(reverse && Math.abs(turn)<=15) centreStar(c,x+16,36,ink);
}

function showerHint(_p,s) {
  const d=s.drops.find(drop=>drop.status!=='shielded');
  if (!d) return s.drops.length===2?'两滴都接住了！':'三滴都接住了！';
  if (d.status==='coal') return '这滴漏过去了';
  const {keep,reverse}=forecast(s,d);
  if(reverse) return '伞亮了，掉头！';
  return Math.abs(keep)>s.halfWidth?'等伞亮':'顺路，先别点';
}

const caughtSteps=s=>s.drops.reduce((n,d)=>n+Number(d.status==='shielded'),0);
function rainCount(c,s,end,view) {
  for (let i=0;i<s.drops.length;i++) {
    const drop=s.drops[i];
    if(drop.status!=='shielded') continue;
    const t=impact(s,drop.hitAt,end,view);
    if(end!=null && drop.offset<=15) glint(c,coals[i]+8,78,3);
    // The split spray starts where the drop hit, even if the umbrella
    // has already reversed. Leave the next cloud and direction arrow free.
    if(t<1) for(const d of [-1,1]) {
      const x=drop.x+d*(5+17*t), v=23+3*t-7*hop(t,0,1);
      disc(c,x,v,2.7-1.3*t,bright);
      disc(c,x+d*5,v+3,1.5,middle);
    }
  }
}

function douseCoals(c,t,s) {
  const drop=s.drops.find(d=>d.status==='coal');
  if(!drop) return;
  const x=drop.x, impact=0.36;
  const steam=clamp((t-impact)/(1-impact));
  // The fire dies outwards from the actual leak, even on mirrored routes.
  for(const coalX of coals) {
    const delay=Math.abs(coalX-x)/260;
    flame(c,coalX,1-clamp((steam-delay)/0.22));
  }
  missedSpot(c,x,80);
  if(t<impact) {
    const fall=t/impact;
    raindrop(c,x,42+26*fall*(0.55+0.45*fall));
    return;
  }
  path(c,bright,3,[x-7,69,x-2,67,x+3,69,x+7,68]);
  for(const side of [-1,1]) {
    const u=x+side*(7+14*steam), y=66-23*steam;
    circle(c,u,y,2+4*steam,middle,2);
    disc(c,u+side*7,y-6,2,middle);
    if(steam<0.55) disc(c,x+side*(4+38*steam),68-13*hop(steam,0,0.55),2,bright);
  }
}

// Keep the clock through earlier straight approaches. Hiding it there
// would reveal whether a later drop needs a turn.
function rainSettling(_p,s) {
  if(!s.taps || caughtSteps(s)!==2) return false;
  const d=s.drops.find(drop=>drop.status!=='shielded');
  if(!d || d.status==='coal' || rimTick(d)<=s.tick) return false;
  const {keep,reverse}=forecast(s,d);
  return finalGlide(s,d,keep,reverse);
}

export function campaignRain(spec) {
  const game=defineMarketGame({
    ...spec,
    handsOff:rainSettling,
    guideReady:(_p,s)=>{
      const d=s.drops.find(drop=>drop.status!=='shielded');
      return !!d && forecast(s,d).reverse;
    },
    completedSteps:caughtSteps,
    readyCue(_p,s) {
      const drop=s.drops.find(d=>d.status!=='shielded');
      if(!drop || drop.y>28 || s.verdict) return false;
      const aim=forecast(s,drop);
      return aim.reverse && Math.abs(aim.turn)<=15;
    },
    replayVariant:s=>s.turns.join('/'),
    replanOnTap:true,retryPlan:rainPlan,
    prompt:'看伞面，亮出双箭头就掉头',
    precisionTip:'只在需要时掉头，用伞心接雨',
    tip:'看伞面。双竖线先别点，双箭头亮就掉头。黑星表示这次掉头能用伞心接住。',
    guide:{ ...spec.guide, steps:['伞面亮出双箭头时，点一下掉头'] },
    lessonSteps: s => s.turns.map(i =>
      (i===1 && s.turns.length===1 ? '前两滴顺路。' : '') +
      '接住'+rainOrder[i]+'滴，点一下往'+cloudSide(s,i)+'走' +
      (i===0 && s.turns.length===1 ? '，最后两滴顺路' : '')),
  }, {
    ...rainShield,
    advance(p,s) {
      // Keep tick, splash offsets and drawing on the original physics
      // clock. Find the same safe tick even when a frame skips over it.
      if(s.finishFrom==null) rainShield.advance(p,s);
      if(s.finishFrom!=null && !s.verdict) {
        const now=Math.floor(clamp(p)*1200+1e-7);
        rainShield.advance((s.finishFrom+3*(now-s.finishFrom))/1200,s);
      }
    },
    create(random,params) {
      const s=shower(random,params,spec.campaignTier);
      return {...s,startX:s.umbrellaX,startDir:s.direction};
    },
    tap(p,s) {
      // Once the last centred catch owns the accelerated ending, a
      // trailing press must not reverse it or take back its stamp.
      if(s.finishFrom!=null) return false;
      s.turnedAt=p;
      return rainShield.tap(p,s);
    },
    miss(c,t,s) {
      c.save();
      c.translate(172-s.umbrellaX,0);
      douseCoals(c,t,s);
      c.restore();
    },
    demo:s=>s.turns.map(i=>s.drops[i].born+rainTravel+turnDelay),
    hint:showerHint,
    precise:centredRain,
    review:s=>s.taps!==s.turns.length ? '这阵雨只要掉头'+s.turns.length+'次' :
      rainOrder[s.drops.findIndex(d=>d.offset>15)]+'滴再靠近伞心',
    retry(s) {
      const i=s.drops.findIndex(d=>d.status!=='shielded');
      // The next shower can reverse the route. Teach the two shapes
      // that stay on the centred canopy, even when the clouds swap sides.
      return rainOrder[Math.max(0,i)]+'滴漏了。看伞，双竖线等，双箭头点一下';
    },
    draw(c,p,s,params,end,view) {
      // Track the umbrella until every drop has landed. Ease out only
      // for the duck's entrance. The wet column keeps the same camera.
      const t=clamp((end??0)/.42);
      c.save();
      c.translate((172-s.umbrellaX)*(1-t*t*(3-2*t)),0);
      rainShield.draw(c,p,s,params,end,view);
      rainCount(c,s,end,view);
      if(end==null) rainAhead(c,s,view?.reducedMotion);
      c.restore();
    },
  });
  // After the actual splash, show the decision for this missed drop.
  // Replaying all preceding ideal turns also covers mistimed extra taps.
  let lesson;
  return {...game,outcome(c,t,s,hit,p=1,view={}) {
    if(hit) return game.outcome(c,view.reducedMotion?1:t,s,true,p,view);
    if(t<.58 && !view.reducedMotion) return game.outcome(c,clamp(t/.54),s,false,p,view);
    if(lesson?.source!==s) {
      const i=Math.max(0,s.drops.findIndex(d=>d.status!=='shielded'));
      const pose={...s,tick:0,taps:0,verdict:null,reason:null,umbrellaX:s.startX,direction:s.startDir,
        drops:s.drops.map(({born,x})=>({born,x,y:-1,status:'waiting',hitAt:-1}))};
      const at=i?s.drops[i-1].born+rainTravel+turnDelay:s.drops[0].born+rainTravel*.7;
      for(const tap of game.demo(pose)) if(tap<at) game.tap(tap,pose);
      game.step(at,pose);
      lesson={source:s,pose,at};
    }
    game.draw(c,lesson.at,lesson.pose,{...view,reducedMotion:true});
    if(!view.resultMarked) {
      path(c,bright,3,[5,4,17,16]);
      path(c,bright,3,[5,16,17,4]);
    }
  }};
}

export const kitchenFactories = Object.fromEntries(Object.entries({
  'rice-cut': riceCut,
  'pan-scrub': panScrub,
  'straw-clear': strawClear,
  'bag-inflate': bagInflate,
  'bowl-stack': bowlStack,
  'rain-shield': rainShield,
}).map(([type, rule]) => [type, spec => defineMarketGame(spec, rule)]));
