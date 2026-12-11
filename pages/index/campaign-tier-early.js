import { box, bright, circle, middle, path, quiet, rect } from './catalog-art.js';
import { confirmDelay, handheldAwake, levelAt, pairReady } from './chapter-machines.js';
import { orderCell } from './creative-puzzles.js';
import { tapRound, updateRound } from './round-runtime.js';

const dark = '#080808';
const pulse = (p, start, end) => p >= start && p < end;
const variants = new Map();
const form = (ms, change, extra = {}) => ({ ms, change, ...extra });
const digit = n => '一二三'[n];
const bounded = p => Math.max(0, Math.min(1, p));

function holdBars(c, x, y, ink=bright) {
  for(const dx of [-4,4]) rect(c,x+dx-2,y-6,4,12,ink);
}

function seal(c,x,y,mark,angle=0) {
  c.save();
  c.translate(x,y);
  c.rotate(angle);
  circle(c,0,0,12,bright,2.5);
  path(c,bright,4,mark===0?[-5,0,5,0]:mark===1?[0,-5,0,5]:[-4,-4,4,4]);
  c.restore();
}

function decorated(base, difficulty, spec) {
  const definitions = spec.forms[difficulty-1];
  let duration = 0;
  const phases = definitions.map(def => {
    const start = duration;
    duration += (def.intro || 0) + def.ms;
    return { ...def, start, end: duration };
  });
  // Each phase accepts the same normalized clock in animation, retry and
  // replay. Drawing is read-only, including while an interlude is held.
  const time = p => p * duration;
  const local = (p,f) => bounded((time(p)-f.start-(f.intro || 0))/f.ms);
  const reading = (p,f) => time(p)+1e-7 < f.start+(f.intro || 0);
  const rule = spec.hold ? { ...base, solved: undefined } : base;

  function settle(q,s,contact=false) {
    if(!spec.hold) return updateRound(base,q,s).verdict;
    if(!base.solved(q,s)) s.solvedAt=null;
    else {
      s.solvedAt??=q;
      if(!contact && (q-s.solvedAt)*s.duration>=spec.hold-1e-7) return 'win';
    }
    // The supply needs its full settling time even at the deadline.
    return q>=1?'lose':null;
  }

  function resolve(s,f,part,p,result) {
    if (!result) return null;
    part.result = result;
    part.contact = p;
    if (result === 'lose') return s.result = result;
    part.precise = !part.recovered && !!base.perfect?.(p,part.board);
    if (f === phases.at(-1)) return s.result = 'win';
    return null;
  }

  function step(p,s) {
    if (s.result) return s.result;
    for(;;) {
      const f = phases[s.active], part = s.parts[s.active];
      if (reading(p,f)) return null;
      // Keep a completed action on the original object until the next
      // phase. A frame can arrive beyond the boundary after a pause.
      if (!part.result) {
        const q = local(p,f);
        const result = resolve(s,f,part,q,settle(q,part.board));
        if (result) return result;
      }
      if (time(p)+1e-7 < f.end) return null;
      s.active++;
    }
  }

  function tryPress(p,s,receipt) {
    if (step(p,s)) return s.result;
    const f=phases[s.active], part=s.parts[s.active], q=local(p,f);
    if(part.result) {
      if(receipt) receipt.ignored = true;
      return null;
    }
    let fault;
    if(reading(p,f)) fault=f.introError;
    else fault=f.press?.(q,part);
    if(fault) {
      part.fault = fault;
      return resolve(s,f,part,q,'lose');
    }
    if(reading(p,f)) {
      if(receipt) receipt.ignored = true;
      return null;
    }
    const result=tapRound(rule,q,part.board,receipt);
    if(!result && spec.hold) settle(q,part.board,true);
    return resolve(s,f,part,q,result);
  }

  function boardView(s,part) {
    const cosmetics={};
    for(const key of ['postmark','nightShift','disguise','passenger']) {
      if(s[key]!=null) cosmetics[key]=s[key];
    }
    return {...part.board,...cosmetics};
  }

  return {
    ...base,
    campaignTier: difficulty,
    minimumDuration: duration,
    observeTap: undefined,
    prepare: undefined,
    solved: undefined,
    failed: undefined,
    finishAt: undefined,
    guideValue: undefined,
    guideRadius: undefined,
    openingAction: undefined,
    openingLit: undefined,
    objectLed: undefined,
    retryCue: undefined,
    retryPlan: undefined,
    replanOnTap: false,
    prompt: spec.text[difficulty-1],
    tip: spec.text[difficulty-1],
    winLine: spec.win,
    precisionTip: base.precisionTip ? '每一步都看准，做完就停手' : undefined,
    instruction: () => spec.text[difficulty-1],
    create(random,profile={}) {
      const parts = phases.map(f => {
        const board = base.create(random,{...profile,duration:f.ms});
        board.duration=f.ms;
        board.roundSeed=profile.roundSeed;
        f.change?.(board,random);
        return { board };
      });
      return { parts,active:0,result:null,duration,roundSeed:profile.roundSeed };
    },
    step,
    tap: tryPress,
    timeout(s) { return step(1,s)==='win'; },
    perfect: (_p,s) => s.result==='win' && s.parts.every(part => part.precise),
    precisionReview(_p,s) {
      const i=s.parts.findIndex(part => !part.precise);
      if(i<0) return undefined;
      if(s.parts[i].recovered) return '等有效信号再点，省掉补救那一下';
      const note=base.precisionReview?.(s.parts[i].contact,s.parts[i].board);
      return note || '按亮起的信号出手，完成就停';
    },
    replayVariant(s) {
      return s.parts.map(({board}) => base.replayVariant?.(board) ?? board.center ?? board.reveal).join('/');
    },
    carryState: s => boardView(s,s.parts[s.active]),
    tierFrame(p,s) {
      const f=phases[s.active], part=s.parts[s.active];
      if(reading(p,f) || part.result) return null;
      return { game:base,state:part.board,progress:local(p,f),index:s.active };
    },
    hint(p,s) {
      const f=phases[s.active], part=s.parts[s.active], q=local(p,f);
      if(part.result==='win') return f.next || '接上了，先停一下';
      if(reading(p,f)) return f.introHint || spec.text[difficulty-1];
      return f.hint?.(q,part) || base.hint?.(q,part.board) || spec.text[difficulty-1];
    },
    retryHint(s,p) {
      const f=phases[s.active], part=s.parts[s.active];
      return part.fault || base.retryHint?.(part.board,part.contact??local(p,f)) || spec.text[difficulty-1];
    },
    lessonSteps(s) {
      return s.parts.flatMap(({board},i) => {
        const phase=phases[i], steps=phase.lesson || base.lessonSteps?.(board) || [spec.text[difficulty-1]];
        return phases.length===1 ? steps : steps.map((text,j)=>j ? text : '第'+digit(i)+'段，'+text);
      });
    },
    demo(s) {
      return s.parts.flatMap(({board},i) => {
        const f=phases[i];
        const points = f.demo ? f.demo(board) : base.demo(board);
        return points.map(p=>(f.start+(f.intro||0)+p*f.ms)/duration);
      });
    },
    handsOff(p,s) {
      const f=phases[s.active], part=s.parts[s.active];
      return part.result==='win' || (!reading(p,f) && !!base.handsOff?.(local(p,f),part.board));
    },
    restWindow(s,hostDuration) {
      const f=phases[s.active], part=s.parts[s.active];
      if(s.result || part.result!=='win') return;
      const start=(f.start+(f.intro||0)+part.contact*f.ms)/duration*hostDuration+250;
      const end=f.end/duration*hostDuration;
      if(end>start+180) return [start,end,Math.max(2,(end-start)/180)];
    },
    draw(c,p,s,view={}) {
      const f=phases[s.active], part=s.parts[s.active], q=local(p,f);
      const model=boardView(s,part);
      const childView={...view,duration:f.ms,guide:null,focusAt:null,coaching:false,retryHelp:false};
      if(part.result==='win') {
        const t=bounded((q-part.contact)*f.ms/320);
        return base.outcome(c,t,model,true,part.contact,childView);
      }
      if(reading(p,f) && f.read) return f.read(c,q,model,childView);
      if(f.reverse) { c.save(); c.translate(344,0); c.scale(-1,1); }
      base.draw(c,q,model,childView);
      f.overlay?.(c,q,model,childView);
      if(f.reverse) c.restore();
    },
    outcome(c,t,s,hit,p=1,view={}) {
      const f=phases[s.active], part=s.parts[s.active], q=local(p,f);
      // Leave the real decoy in view first. Then the original game's
      // correction demonstrates the valid target.
      if(!hit && t<.24 && !view.reducedMotion) return this.draw(c,p,s,view);
      base.outcome(c,t,boardView(s,part),hit,part.contact??q,{...view,duration:f.ms});
    },
  };
}

function mailRoute(s,random) {
  s.center=.64+random()*.12;
  s.practice=false;
}
function returnMail(c,p,s) {
  if(!pulse(p,.09,.31)) return;
  // Same postal window, but the return stamp is a bold cross on gray.
  rect(c,135,45,74,34,quiet);
  box(c,135,45,74,34,middle,2);
  path(c,middle,2,[135,45,172,65,209,45]);
  path(c,bright,3,[164,54,180,70]);
  path(c,bright,3,[180,54,164,70]);
}
const mail=(ms)=>form(ms,mailRoute,{
  overlay:returnMail,
  hint:p=>pulse(p,.09,.31)?'退件先过，白信封才寄':null,
  press:p=>pulse(p,.09,.31)?'点到退件了，等白信封':null,
  lesson:['退件盖叉，等白信封。','白信封就寄，趁黑星更准。'],
  next:'已寄一封，等下一封',
});
variants.set('moon',{
  text:['退件先过，白信封才寄','退件先过，寄两封白信'],
  win:'催了两遍，地址还是我家！',
  forms:[[mail(3480)],[mail(3360),mail(3120)]],
});

function lampTrial(ms,short){
  return form(ms,(s,random)=>{
    s.practice=false;
    s.phaseStarts=[.24+random()*.10,.81];
    // The second opening is relative to the accepted first flash.
    s.blanketGap=(short?.145:.18)+random()*.13;
  },{
    overlay(c,p,s){
      const start=s.phaseStarts[s.completed];
      if(start==null || !pulse(p,start-.11,start-.04)) return;
      for(const d of [-1,1]) {
        path(c,middle,2.5,[172+d*10,28,172+d*5,24,172+d*11,21]);
        rect(c,172+d*8-1,23,3,3,bright);
      }
    },
    press(p,{board:s}){
      return p<s.phaseStarts[s.completed]?'那是猫眼反光，等灯罩整块亮':null;
    },
    lesson:['两点反光先等。灯罩整块亮白才点。','等下一次灯罩亮，再点一下。'],
  });
}
variants.set('lamp-blanket',{
  text:['猫眼反光别点，灯罩亮两次','灯罩亮两次，第二拍会变快'],
  win:'猫替路灯值夜班去了。',
  forms:[[lampTrial(4720,false)],[lampTrial(4160,true)]],
});

function bubbles(ms,fast) {
  return form(ms,(s,random)=>{
    s.pulses=[.12,(fast?.58:.63)+random()*.10];
  },{
    overlay(c,p) {
      if(!pulse(p,.37,.49)) return;
      circle(c,172,26,8,middle,2);
      circle(c,172,26,2,quiet,2);
    },
    press(p){ return pulse(p,.37,.49)?'那颗太小，只数白边的大泡':null; },
    hint:p=>pulse(p,.37,.49)?'小泡不算，只数大泡':null,
    lesson:['让第一颗大泡和中间的小泡经过。','第二颗大泡出现就点。'],
    next:'止住一口，等下一口',
  });
}
variants.set('count',{
  text:['小泡不算，点第二颗大泡','两口气，各点第二颗大泡'],
  win:'憋了两口气，吹出两撇胡子。',
  forms:[[bubbles(3830,false)],[bubbles(3660,false),bubbles(3420,true)]],
});

function compareBadge(ms,match) {
  return form(ms,(s,random)=>{
    s.reveal=.32;
    s.left=Math.floor(random()*3);
    s.truth=match==null ? random()<.5 : match;
    s.right=s.truth?s.left:(s.left+1+Math.floor(random()*2))%3;
  },{
    overlay(c,p,s) {
      if(p<s.reveal) return;
      for(const d of [-1,1]) {
        const x=172+d*31;
        rect(c,x-17,31,34,35,dark);
        seal(c,x,48,d<0?s.left:s.right);
      }
    },
    next:'验完一张，等第二张',
    lesson:['等工牌翻面，比较圈里的线。','两条线一样才点，圈一样还不够。'],
  });
}
variants.set('strange-01',{
  text:['圆边都一样，章心相同才点','连验两次，章心相同才放行'],
  win:'两张工牌，只有一张是来上班的。',
  forms:[[compareBadge(2960)],[compareBadge(2660,false),compareBadge(2510,true)]],
});

function taxi(ms,different=false) {
  return form(ms,(s,random)=>{
    s.windowCenters=[(different?.68:.63)+random()*.18];
    s.decoys=[.18+random()*.06,.36+random()*.075];
    s.width=.106;
  },{
    demo:s=>[s.windowCenters[0]-.071],
    lesson:['左右单灯都是试灯。','两盏都亮白再点。'],
    next:'试车已过，等下一次齐亮',
  });
}
variants.set('strange-03',{
  text:['左右轮着试灯，两盏齐亮才点','两次齐亮各点，单灯都先等'],
  win:'试车两趟，兔耳拖鞋一点没掉。',
  forms:[[taxi(4240)],[taxi(3880),taxi(3360,true)]],
});

function shadowShape(c,mark,ink) {
  if(mark) box(c,158,61,28,13,ink,4);
  else path(c,ink,4,[156,72,172,58,188,72,156,72]);
}
function shadowTicket(ms,shape) {
  return form(ms,(s,random)=>{
    s.count=shape?4:3;
    s.target=1+Math.floor(random()*(s.count-1));
    s.targets=[s.target];
    s.shadowShape=random()<.5?0:1;
    s.shadowDecoy=Math.floor(random()*s.target);
  },{
    intro:shape?720:0,
    introHint:'记住订单上的影子',
    read(c,_p,s) {
      path(c,bright,3,[142,21,202,21,202,31,197,37,202,43,202,60,142,60,142,43,147,37,142,31,142,21]);
      c.save();
      c.translate(0,-24);
      shadowShape(c,s.shadowShape,bright);
      c.restore();
    },
    overlay(c,p,s){
      const i=p<.08?-1:Math.min(s.count-1,Math.floor((p-.08)*s.count/.92));
      if(!shape) {
        if(i===s.shadowDecoy) path(c,dark,3,[154,69,163,66,176,68,190,67]);
        return;
      }
      if(i!==s.target && i!==s.shadowDecoy) return;
      rect(c,149,57,46,21,bright);
      shadowShape(c,i===s.target?s.shadowShape:1-s.shadowShape,dark);
    },
    press(p,{board:s}){
      const i=p<.08?-1:Math.floor((p-.08)*s.count/.92);
      if(i===s.shadowDecoy) return shape?'那是另一种影子，找和订单一样的':'刚才只是细线，等完整黑影';
      return null;
    },
    hint:()=>shape?'伞下影形，照订单点':'细影先等，完整黑影才点',
    lesson:shape?['先记住影形。','伞下出现同形黑影时点。']:['细影不是目标，黑影完整时才点。'],
  });
}
variants.set('strange-02',{
  text:['细影先过，完整黑影才点','记住影形，伞下对上才点'],
  win:'影子拿着工单，自己打卡去了。',
  forms:[[shadowTicket(4080,false)],[shadowTicket(3720,true)]],
});

function diskVote(ms,second=false) {
  return form(ms,(s,random)=>{
    s.reveal=.30;
    s.turnSeal = random()<.5?-1:1;
    s.decision = second ? !s.truth : s.decision;
    // Same icon may be quarter-turned; compare the mark to the notch.
    s.sealForms=[s.left%3,s.truth?s.left%3:(s.left%3+1+Math.floor(random()*2))%3];
  },{
    press(p,{board:s}){
      if(p>=s.reveal && s.diskChanges) return '只切一次，对上就等核验';
      return null;
    },
    overlay(c,p,s){
      if(p<s.reveal) return;
      for(const [i,x] of [129,215].entries()) {
        rect(c,x-19,28,38,32,dark);
        c.save();
        c.translate(x,43);
        c.rotate(i*s.turnSeal*Math.PI/2);
        // One keeper notch on the head of both marks.
        rect(c,-3,-13,6,5,middle);
        path(c,bright,3,[-9,0,7,0]);
        const arm=s.sealForms[i];
        if(arm===0) path(c,bright,3,[3,0,3,7]);
        else if(arm===1) path(c,bright,3,[-5,0,-5,-6]);
        else path(c,bright,3,[1,-5,1,5]);
        c.restore();
      }
    },
    next:'核完一张，等下一张',
    lesson:['看每个缺口在自己的哪一边再比较。','相同留勾，不同留叉。'],
  });
}
variants.set('strange-12',{
  hold:680,
  text:['按缺口方向比图，相同留勾','连核两对，按缺口比较'],
  win:'配对成功，软盘又开始转圈。',
  forms:[[diskVote(3580)],[diskVote(3460),diskVote(3020,true)]],
});

function pipe(ms,side) {
  return form(ms,(s,random)=>{
    if(side!=null) s.target=(s.target%2?1:0)+(side?2:0);
    s.rotation=(s.target+1+Math.floor(random()*3))%4;
    // Every illustrated pulse is reachable, including with three turns.
    s.pulseCenter=1900+Math.floor(random()*360);
  },{
    overlay(c,p,s){
      const h=s.target%2?s.target:(s.target+1)%4;
      const x=172-(h===1?1:-1)*64;
      const y=s.target===0||s.target===3?61:19;
      // The stopper lives on the full cup, never on the central joint.
      rect(c,x-10,y-10,20,5,quiet);
      path(c,middle,2,[x-8,y-12,x+8,y-6]);
      path(c,middle,2,[x+8,y-12,x-8,y-6]);
    },
    press(p,{board:s}) {
      return s.rotation===s.target?'已经接通，再转会洒，见勾就停':null;
    },
    next:'接满第一杯，换下一杯',
    lesson:['塞住的杯先放着，转向空杯。','接通打勾时停手。'],
  });
}
variants.set('reality-01',{
  hold:620,
  text:['转向没塞子的空杯，打勾停','接两只空杯，接稳再换'],
  win:'两杯接满，码鸭终于能泡澡了。',
  forms:[[pipe(3680)],[pipe(3500,0),pipe(3260,1)]],
});

function coffee(ms,last=false) {
  return form(ms,(s,random)=>{
    const mark=random()<.5;
    if(last) {
      s.plan=[mark,!mark];
      s.lamps=[mark,mark];
      s.serveAt=.08;
    } else {
      const change=random()<.5 ? 0 : 1;
      // The froth changes on exactly the same pour that edits the order.
      // Some cups are already right, so passing through by drumming fails.
      s.lamps=s.plan.map((v,i)=>change===i?!v:v);
      s.serveAt=change===0?.62:.36;
    }
  },{
    overlay(c,p,s){
      const i=orderCell(p,s);
      if(i<0) return;
      // Tiny white-edged tags live on the two cups, in the comparison's
      // viewing corridor; a line or a dot identifies the requested foam.
      const x=173;
      for(const [y,v] of [[12,s.plan[i]],[52,s.lamps[i]]]) {
        rect(c,x-9,y-4,18,8,dark);
        if(v) circle(c,x,y,3,bright,2);
        else path(c,bright,2,[x-5,y,x+5,y]);
      }
    },
    press(p,{board:s}) {
      const i=orderCell(p,s);
      return i>=0 && s.plan[i]===s.lamps[i]?'这杯奶泡一样，留着等换杯':null;
    },
    hint:()=>last?'最后一杯，只改不同的奶泡':'对照奶泡，标记不同才点',
    lesson:['上面是订单，下面是杯子。','看奶泡标记。白框里和订单不一样才点。'],
    next:'前两杯做好，等最后一杯',
  });
}
variants.set('reality-03',{
  text:['比较奶泡标记，不同才倒','依次检查三杯，标记不同才倒'],
  win:'奶泡全对，码鸭终于敢喝了。',
  forms:[[coffee(4040)],[coffee(3900),coffee(2180,true)]],
});

function laundry(ms,marked) {
  return form(ms,(s,random)=>{
    const skip=Math.floor(random()*2);
    s.batches=[2,2,2];
    if(!marked) s.batches[skip]=1;
    s.orderPattern=random()<.5?0:1;
    s.skipPattern=skip;
    if(marked) s.sockPatterns=s.batches.map((_,i)=>i===skip?1-s.orderPattern:s.orderPattern);
  },{
    overlay(c,p,s){
      if(!marked) return;
      const active=p<.08?-1:Math.min(2,Math.floor((p-.08)*3/.92));
      if(active<0) return;
      // The order tag stays at the top of the same clip.
      box(c,163,1,18,10,middle,1.5);
      path(c,bright,2,s.orderPattern?[168,3,176,9]:[168,6,176,6]);
    },
    press(p,{board:s}) {
      const active=p<.08?-1:Math.min(2,Math.floor((p-.08)*3/.92));
      if(active===s.skipPattern) return marked?'条纹不符，选订单同纹':'单只袜跳过，只收成对的';
      return null;
    },
    hint:(p,{board:s})=>s.total>0?'已收一对，等另一对':marked?'找订单同纹的两组':'收两对，单只先过',
    demo:s=>s.batches.flatMap((_,i)=>i===s.skipPattern?[]:[.08+(i+.5+(s.beats?.[i]||0))*.92/3]),
    lesson:marked?['看夹子顶上的订单条纹。','只收两组同纹袜子。']:['单只袜让过去，两只一组才收。'],
  });
}
variants.set('reality-02',{
  text:['单只先过，收两对袜子','照订单纹路，收两对袜子'],
  win:'两双成对，篮子里开演唱会了。',
  forms:[[laundry(4900,false)],[laundry(4310,true)]],
});

function handheld(ms,second=false) {
  return form(ms,(s,random)=>{
    s.confirmDelay=(second?900:1280)+Math.floor(random()*(second?340:600));
    if(second) {
      s.firstTap=0;
      s.pairTiming.taps=1;
    }
  },{
    overlay(c,p,s){
      if(s.firstTap==null) return;
      const age=(p-s.firstTap)*s.duration;
      if(age<s.confirmDelay-650 || age>=s.confirmDelay-320) return;
      for(const x of [158,186]) path(c,middle,2,[x-4,28,x,25,x+4,28]);
    },
    press(p,part){
      const s=part.board;
      if(s.firstTap==null || handheldAwake(p,s)) return null;
      if(part.recovered && (p-(part.firstMiss??p))*s.duration>=160-1e-7)
        return '闭眼时别连按，等白屏睁眼';
      part.recovered=true;
      part.firstMiss??=p;
      return null;
    },
    hint(p,{board:s}) {
      return s.firstTap==null?'先开机，再盯屏幕':
        handheldAwake(p,s)?'白屏睁眼，点一下':'先等，白屏睁眼再点';
    },
    demo:s=>second ? [(s.confirmDelay+340)/s.duration] : [.16,.16+(s.confirmDelay+340)/s.duration],
    lesson:second?['亮白睁眼，再点一次。']:['点一下开机，闭眼先等。','白屏睁眼时点。'],
    next:'第一次醒了，先等下一次',
  });
}
variants.set('retro-02',{
  text:['先开机，等睁眼，闭眼别连按','开机一次，两次睁眼各点'],
  win:'刚叫醒两次，电池鸭开始打牌。',
  forms:[[handheld(4020)],[handheld(3740),handheld(2680,true)]],
});

function disc(ms,second=false) {
  return form(ms,(s,random)=>{
    s.target=1+Math.floor(random()*(s.slots-1));
    if(second) {
      s.dwell=570+Math.floor(random()*2)*110;
      s.fromRight=!s.fromRight;
    }
  },{
    overlay(c,p,s){
      if(s.firstTap==null) return;
      const age=(p-s.firstTap)*s.duration;
      if(!pulse(age,280,565)) return;
      circle(c,172,40,12,middle,3);
      circle(c,172,40,3,quiet,2);
    },
    press(p,part){
      const s=part.board;
      if(s.firstTap==null) return null;
      const age=(p-s.firstTap)*s.duration;
      const darkNow=Math.floor((age-confirmDelay)/s.dwell)%s.slots!==s.target;
      if(pulse(age,280,565) && darkNow)
        return '刚才是灰盘预热，白盘才读';
      if(s.discKnock!=null && darkNow && age-s.discKnock>=160-1e-7)
        return '读盘别连按，整盘变白再点';
      return null;
    },
    hint(p,{board:s}) {
      const age=(p-s.firstTap)*s.duration;
      if(s.firstTap!=null && pulse(age,280,565)) return '灰盘在预热，等整盘白';
      return null;
    },
    lesson:['先启动，灰圈是预热。','整张盘变白时再点。'],
    next:'一片读完，等下一片',
  });
}
variants.set('retro-03',{
  text:['灰盘只预热，整盘变白才读','连读两片，灰盘先等'],
  win:'光盘当侦探，查到了自己的指纹。',
  forms:[[disc(4980)],[disc(4580),disc(3980,true)]],
});

function tape(ms,second=false) {
  return form(ms,(s,random)=>{
    const other=(s.target+1)%4;
    const late=random()<.5;
    s.order=late?[other,(s.target+2)%4,s.target,(s.target+3)%4]:[other,s.target,(s.target+2)%4,(s.target+3)%4];
    s.slot=late?2:1;
    if(second) {
      // Feed pauses on the decoy for one beat, then resumes. Its pause
      // is part of the same slot clock as the actual switch.
      s.order.unshift(other);
      s.slot++;
    }
    s.rewind=0;
  },{
    overlay(c,p,s){
      if(s.locked!=null || s.order[Math.floor(p*s.order.length)]!==(s.target+1)%4) return;
      // The low half of the equality sign is visibly skewed.
      rect(c,157,22,30,35,dark);
      rect(c,162,33,20,3,middle);
      path(c,middle,3,[162,45,181,40]);
    },
    press(p,{board:s}) {
      if(s.locked!=null) return null;
      return s.order[Math.floor(p*s.order.length)]===(s.target+1)%4
        ? '斜线是近似款，等真正的等号':null;
    },
    hint(p,{board:s}) {
      return s.locked!=null && !pairReady(p,s)?'锁扣还没合上，等亮勾':null;
    },
    demo(s){
      const lock=(s.slot+.28)/s.order.length;
      return [lock,lock+(s.confirmDelay+260)/s.duration];
    },
    lesson:['斜线先等，等号亮才锁住。','等锁扣亮勾，再点确认。'],
    next:'一对配好，等另一对',
  });
}
variants.set('retro-04',{
  text:['斜线先等，等号锁，亮勾再点','依次锁好两对，亮勾才确认'],
  win:'卡带成双，给齿轮办了婚礼。',
  forms:[[tape(4900)],[tape(4380),tape(4220,true)]],
});

// Draw each gate with the existing cockpit. Replacing its two-gate
// deadline here leaves the ranked flight and first campaign lap intact.
function gates(base,difficulty) {
  const count=difficulty===1?2:3, ms=count===2?4520:5310;
  const text=count===2?'比镜片内图案，不同才换':'过三道门，镜片相同就停';
  const elapsed=(p,s)=>Math.min(s.gates.length-1,s.completed);
  const viewBoard=(p,s)=>({
    ...s,completed:0,requests:[s.requests[elapsed(p,s)]],gates:[s.gates[elapsed(p,s)],1],
    entry:undefined,approach:undefined,repeatRoute:false,
  });
  function step(p,s){
    if(s.result) return s.result;
    while(s.completed<count && p>=s.gates[s.completed]) {
      if(s.mode!==s.requests[s.completed]) {
        s.missed=true;
        return s.result='lose';
      }
      s.completed++;
    }
    return s.completed===count?(s.result='win'):null;
  }
  return {
    ...base,
    campaignTier:difficulty,
    minimumDuration:ms,
    observeTap:undefined,failed:undefined,finishAt:undefined,
    retryCue:undefined,retryPlan:undefined,guideRadius:undefined,
    replanOnTap:false,
    prompt:text,tip:text,winLine:'过完门，码鸭终于换回自己的眼镜。',
    instruction:()=>text,
    create(random,profile={}) {
      const s=base.create(random,{...profile,duration:ms});
      const first=Number(random()<.5);
      const alternate=Number(random()<.5);
      s.requests=count===2?[first,1-first]:[first,alternate?1-first:first,1-first];
      s.mode=random()<.5 ? s.requests[0] : 1-s.requests[0];
      const drift=(random()-.5)*.025;
      s.gates=(count===2?[.43,.87]:[.29,.56,.85]).map(at=>at+drift);
      s.duration=ms;
      s.switched=[];
      s.completed=0;
      return s;
    },
    step,
    tap(p,s){
      if(step(p,s)) return s.result;
      s.switched.push(s.completed);
      if(s.switched.filter(v=>v===s.completed).length>1) {
        s.fault='每道只需换一次，对上就别再点';
        return s.result='lose';
      }
      s.mode=1-s.mode;
      return null;
    },
    timeout:s=>step(1,s)==='win',
    perfect:(_p,s)=>s.result==='win',
    precisionTip:'各道看准，两片对上就停',
    retryHint:s=>s.fault || '第'+digit(s.completed)+'道没对上，比较镜片内图案',
    replayVariant:s=>s.requests.join('/')+'-'+s.mode,
    carryState:s=>s,
    tierFrame:(p,s)=>({game:base,state:s,progress:p,index:0}),
    demo(s) {
      let current=s.mode;
      return s.requests.flatMap((want,i)=>{
        if(want===current) return [];
        current=want;
        return [((s.gates[i-1]??.015)+s.gates[i])/2];
      });
    },
    lessonSteps:s=>s.requests.map((_,i)=>'第'+digit(i)+'道门，两片不同只换一次。'),
    hint(_p,s) {
      if(s.completed===count) return '门都通过了';
      return '第'+digit(s.completed)+'道 · '+(s.mode===s.requests[s.completed]?'对上了，等过门':'镜片不同，点一下');
    },
    handsOff:(_p,s)=>s.completed===count-1 && s.mode===s.requests[s.completed],
    draw(c,p,s,view) {
      base.draw(c,p,viewBoard(p,s),view);
    },
    outcome(c,t,s,hit,p,view){
      const model=viewBoard(p,s);
      if(hit) return base.outcome(c,t,{...model,completed:2,requests:[s.requests.at(-1),s.requests.at(-1)],gates:[.5,.85]},true,p,view);
      base.draw(c,p,t>.48?{...model,missed:false,mode:model.requests[0]}:model,view);
    },
  };
}

function charge(ms,reverse=false) {
  return form(ms,(s,random)=>{
    // The cold start and fake rim are separated from the usable white
    // ring. At least 450 ms of actual charging is always needed here.
    s.phase=reverse?2:1;
    s.target=(reverse?.80:.56)+(random()-.5)*.075;
  },{
    reverse,
    overlay(c,p,s){
      const level=levelAt(p,s);
      if(!s.charging || level<s.target*.34 || level>s.target*.53) return;
      circle(c,172,42,29,middle,2);
    },
    press(p,part){
      const s=part.board, level=levelAt(p,s);
      if(!s.charging || level>=s.target*.60) return null;
      if(part.recovered) return '灰月晕未充满，粗白圈才停';
      part.recovered=true;
      return null;
    },
    hint(p,{board:s}){
      return s.charging && levelAt(p,s)<s.target*.60?'细月晕先等，粗白圈点停':null;
    },
    lesson:['先点一下充电。','细月晕不用点，外圈粗白时再点停。'],
    next:'第一轮充稳，等另一轮',
  });
}
variants.set('scifi-04',{
  text:['细月晕先等，粗白圈点停','给半月和满月分别充到白圈'],
  win:'亮过头了，今晚连路灯都下班了。',
  forms:[[charge(4230)],[charge(3920),charge(3810,true)]],
});

export function earlyTierGame(game,difficulty) {
  if(difficulty!==1 && difficulty!==2) return game;
  if(game.id==='scifi-01') return gates(game,difficulty);
  const spec=variants.get(game.id);
  return spec ? decorated(game,difficulty,spec) : game;
}
