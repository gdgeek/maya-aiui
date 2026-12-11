// Read the destination from the frame before a turn, or the first frame
// after the example has already turned. Do not invert the latter twice.
export function lessonDirection(frame,after=false) {
  if(frame.lane!=null) return Boolean(frame.lane)===after?'down':'up';
  return (frame.direction>0)===after?'right':'left';
}

export function replayMark(position,frame,plan) {
  if(!position.choice && !(position.example && position.tick===plan?.tick))
    return {lessonMark:'quiet'};
  return plan.tap ? {lessonMark:'route',lessonDirection:lessonDirection(frame,!!position.example)}
    : {lessonMark:'hold'};
}

// A single 22 px cue travels with the actor. Only a playable trial can
// show the filled button. Watching either recording never invites a tap.
export function drawLessonMark(c,x,y,{lessonMark:mark,lessonProgress=0,lessonDirection:dir}) {
  if(!mark || mark==='quiet') return;
  const white='#ffffff', black='#000000';
  c.beginPath();
  c.arc(x,y,11,0,2*Math.PI);
  c.fillStyle=mark==='tap'?white:black;
  c.fill();
  if(mark==='tap' || mark==='route') {
    const horizontal=dir==='left'||dir==='right';
    const sign=dir==='left'||dir==='up'?-1:1;
    c.fillStyle=mark==='tap'?black:white;
    if(horizontal) c.fillRect(x+(sign>0?-7:-1),y-2,8,4);
    else c.fillRect(x-2,y+(sign>0?-7:-1),4,8);
    for(let i=0;i<7;i++) {
      const a=sign>0?i:-i-1;
      if(horizontal) c.fillRect(x+a,y-7+i,1,14-2*i);
      else c.fillRect(x-7+i,y+a,14-2*i,1);
    }
  } else if(mark==='clear') {
    c.strokeStyle=white;
    c.lineWidth=3;
    c.beginPath();
    c.moveTo(x-7,y); c.lineTo(x-2,y+5); c.lineTo(x+7,y-5);
    c.stroke();
  } else if(mark==='hold') {
    c.fillStyle=white;
    for(const dx of [-5,2]) c.fillRect(x+dx,y-6,3,12);
  } else {
    const top=-Math.PI/2;
    c.lineWidth=2;
    c.strokeStyle='#777777';
    c.beginPath();
    c.arc(x,y,9,0,2*Math.PI);
    c.stroke();
    if(lessonProgress>0) {
      c.lineWidth=3;
      c.strokeStyle=white;
      c.beginPath();
      c.arc(x,y,9,top,top+2*Math.PI*Math.min(1,lessonProgress));
      c.stroke();
    }
  }
}

// Clock is relative to active playback, so sleeping never spends reading
// time. Each key picture gets its full hold starting with its first paint.
// The original runs at half speed and the alternative at normal speed.
export function lessonPosition(start,end,plan,ms,seen) {
  let tick=start+Math.floor(ms*.06);
  if(plan) {
    if(tick<plan.tick) return {tick};
    if(seen.choice==null) seen.choice=ms;
    const after=ms-seen.choice-1200;
    if(after<0) return {tick:plan.tick,choice:true};
    tick=plan.tick+Math.floor(after*.06);
  }
  if(tick<end) return {tick};
  if(seen.impact==null) seen.impact=ms;
  if(ms-seen.impact<500) return {tick:end};
  if(!plan) return null;
  if(seen.example==null) seen.example=ms;
  const ahead=Math.max(0,ms-seen.example-600);
  tick=plan.tick+Math.floor(ahead*.12);
  if(tick<plan.until) return {tick,example:true};
  if(seen.safe==null) seen.safe=ms;
  return ms-seen.safe<900?{tick:plan.until,example:true}:null;
}

function impact(frame) {
  if(frame.ended==='ceiling') return '碰到顶刺';
  if(frame.ended==='spikes') return '踩到尖刺';
  if(frame.ended==='fall') return '没接住下一层';
  const hit=frame.impact;
  if(!hit) return '撞上来弹';
  if(hit.trailer) return '撞上尾弹';
  return ({beam:'碰到光束',echo:'撞上回声弹',mine:'碰到雷',cross:'撞上弯弹',lock:'撞上追踪弹'})[hit.kind]
    || (hit.lane?'下路中弹':'上路中弹');
}

export function lessonLine(position,frame,plan,end,clicked) {
  if(position.example) {
    // Keep the action on screen through the whole example, even if
    // the duck bounces off a wall. Celebrate only at the final freeze.
    if(position.tick>=(plan.until ?? end)) return '已避开这次失误 · 长按练这段';
    return !plan.tap ? '示范 · 没有点' : frame.lane!=null ? '示范 · 已换道' : '示范 · 已掉头';
  }
  if(frame.ended) return '原局 · '+impact(frame);
  if(position.choice) {
    const action=!plan.tap?'先别点':frame.lane!=null
      ? (frame.lane?'换到上路':'换到下路') : (frame.direction>0?'向左转':'向右转');
    return (clicked?'刚才单击 · ':'')+'下次在这里'+action;
  }
  if(clicked) return '原局 · 刚才单击';
  return '失误慢放 · '+(plan?'长按练这段':'单击继续');
}
