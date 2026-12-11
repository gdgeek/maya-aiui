import { tooLateToConfirm } from './chapter-machines.js';
import { orderCell } from './creative-puzzles.js';

// Read the next action while the previous punchline plays. These lines
// describe controls only. They must never depend on a seed or future answer.
// Leave the full briefing for rules that need a comparison or memorisation.
const previews = new Map([
  ['strange-01', '印章相同才点'],
  ['strange-03', '双灯同亮就点', 1000],
  ['strange-02', '伞下有黑影才点', 1100],
  ['strange-12', '相同留勾，不同留叉'],
  ['reality-01', '转向空杯，打勾停', 1150],
  ['reality-03', '上下不同就点'],
  ['reality-02', '收两组凑四只'],
  ['retro-02', '开机，睁眼再点', 1100],
  ['retro-03', '启动，光盘变白再点', 1100],
  ['retro-04', '等号点，打勾再点', 1150],
  ['scifi-01', '两片不同才点'],
  ['scifi-04', '先充电，亮圈点停'],
  ['iq-01', '跟住藏王冠的盖子'],
  ['iq-04', '记住左右顺序'],
  ['iq-02', '从左到右记亮暗'],
  ['iq-03', '记铃上两个图案'],
  ['endless-descent', '见回转牌点一下'],
  ['w2-cloth', '抽布也等双箭头', 1100],
  ['w2-lantern', '灯笼脸亮就扶'],
  ['w2-cap', '桶口亮就弹', 1100],
  ['w2-grill', '脸变白就翻面', 1000],
  ['w2-dough', '看擀面杖的双箭头', 1150],
  ['w2-rice', '刀亮就切，共两刀', 1150],
  ['w2-pan', '刷头亮星就刷', 1100],
  ['w2-straw', '先推，双箭头再推', 1000],
  ['w2-bag', '纸袋张嘴就吹'],
  ['w2-bowls', '碗亮就放', 1150],
  ['w2-rain', '伞上双箭头才掉头'],
  ['w2-queue', '门牌亮就放人', 1050],
  ['w2-bubble', '气泡变白就刮', 1000],
  ['w2-receipt', '卷轴亮就收'],
  ['w2-shim', '对岸亮就放桥', 1050],
  ['w2-carton', '箱身亮就盖', 1000],
  ['w2-label', '扇面亮就扇', 1100],
  ['w2-mosquito', '拍子变白就拍', 1050],
  ['endless-flight', '双箭头点，双竖线停'],
].map(([id,action,ms=1500])=>[id,{id,text:'下关 · '+action,ms}]));

export function campaignHandoff(next, streak, recovery, advice) {
  // Carry the same two-push rhythm across the first two stalls, then
  // flag the change to a single timed tap. Introduce flight controls even
  // after a short streak. Recovery advice still wins.
  if (!next || recovery || advice) return null;
  const required=next.id==='w2-cloth' || next.id==='endless-flight'?1:next.id==='w2-lantern'?2:3;
  if (streak<required) return null;
  return previews.get(next.id) || null;
}

// Keep the correction visible throughout. Only borrow the last part of
// the punchline for an action simple enough to shorten the next briefing.
export function reviewHandoff(next, streak, recovery, advice) {
  if (!advice) return null;
  const preview = campaignHandoff(next, streak, recovery);
  return preview?.ms < 1500 ? preview : null;
}

// A stopped transition, an early skip or a new instruction never takes
// reading time away. Familiar retries already have their own shorter cue.
export function handoffDuration(briefing, game, preview, shownMs) {
  if (!preview || preview.id!==game.id || shownMs<650 || briefing.notice) return briefing.duration;
  return Math.min(briefing.duration,preview.ms);
}

// Match the full public rule, so a new variation never inherits an
// incomplete shortcut. Keep a longer beat for comparisons and two actions.
const shortRules=new Map([
  ['两个章一样就点，不同就等到底',['两个章一样才点',1050]],
  ['白框亮，上下不同才点',['白框亮，上下不同才点',1050]],
  ['点一下开机，睁眼再点',['先点，睁眼再点',850]],
  ['点一下启动，盘变白再点',['先点，盘变白再点',850]],
  ['两片不同就点，一样就等',['两片不同才点',1050]],
  ['点一下抽布，等双箭头再亮再抽',['先抽，双箭头再抽',1050]],
  ['纸袋张嘴就吹，闭嘴就等',['纸袋张嘴才吹',850]],
  ['中间的碗亮就放，叠两只',['碗亮就放，叠两只',900]],
  ['扇面亮就点，吹灭两边',['扇面亮就点',850]],
]);

// Here the object itself shows the entire first timing decision. Keep
// comparisons, route choices, memory and manual starts out of this list.
const visibleFirstTap=new Set([
  'strange-03','w2-lantern','w2-cap','w2-grill','w2-pan',
  'w2-bubble','w2-shim','w2-carton','w2-mosquito',
]);

// These rounds start with a visible wait. The same line stays on the
// board as motion starts. Never shorten a comparison reveal, a changed
// instruction, or a round that accepts an immediate opening action here.
const openingRules=new Map([
  ['strange-03','双灯齐亮就点'],
  ['strange-02','伞下有黑影才点'],
  ['w2-lantern','脸亮就扶'],
  ['w2-cap','桶亮就弹'],
  ['w2-grill','脸变白就翻面'],
  ['w2-dough','双箭头亮就点'],
  ['w2-rice','刀亮就切，共两刀'],
  ['w2-pan','刷头亮星就点'],
  ['w2-rain','双竖线等，双箭头点'],
  ['w2-bubble','气泡变白就刮'],
  ['w2-receipt','双箭头亮就收，共三截'],
  ['w2-shim','桥台亮就放'],
  ['w2-carton','箱身亮就盖'],
  ['w2-label','扇面亮就点'],
]);

export function glassesBriefing(briefing,game,instruction,streak,recovery,familiar=false) {
  // Only the public instruction and past clears can shorten this beat.
  // Keep the full transition into a memory reveal, even on a perfect run.
  if(familiar && streak>=3 && !recovery && briefing.duration===520 && !briefing.notice && !game.id.startsWith('iq-'))
    return {text:instruction,duration:320,objectLed:!!game.objectLed || visibleFirstTap.has(game.id)};
  const simple=campaignHandoff(game,streak,recovery);
  const full={text:instruction,duration:briefing.duration};
  if(briefing.notice || !simple) return full;
  if(streak>=3 && briefing.duration===1500 && openingRules.has(game.id))
    return {text:openingRules.get(game.id),duration:600,continuous:true};
  const short=streak>=3 && briefing.duration===1500 && shortRules.get(instruction);
  if(short) return {text:short[0],duration:short[1]};
  if(simple.ms>=1500) return full;
  const reading=Math.max(streak>=3?850:1100,170+75*instruction.length);
  return {text:instruction,duration:Math.min(briefing.duration,reading)};
}

// Keep a changed layout readable until the first action. The live rule
// takes over sooner if a warning or a different opportunity appears.
export function layoutRule(id,s,rule,instruction) {
  switch(id) {
    case 'w2-rice': case 'w2-pan': return instruction;
    case 'w2-receipt': return '第'+(s.hookPull===1?'一':'二')+'截绕钩，双箭头亮就收';
    default: return rule;
  }
}

const arrowRule='双箭头亮一次，点一下';
const pearlRule=s=>'见箭头点一下，共'+(s.thick?'三':'两')+'次';

// A fixed sweep can already be actionable while reading. Keep these
// separate from relative launches used to align the results replay.
export function litOpening(game,state) {
  if(openingRules.has(game.id) && game.openingLit?.(state))
    return openingRules.get(game.id);
  return null;
}

// Only actions that are always useful at time zero can start a round.
// The same press must work on both sides of the automatic start.
export function openingAction(game,state,instruction) {
  switch(game.id) {
    // Every pipe needs at least one turn. Precision still follows the star.
    case 'reality-01': return game.guideValue(0,state)===1 ? '点一下接通，黑星时更准' : '点一下转管，打勾就停';
    case 'retro-02': return '点一下开机，睁眼再点';
    case 'retro-03': return '点一下启动，盘变白再点';
    case 'scifi-04': return '点一下'+instruction;
    case 'w2-cart': case 'w2-cloth': return arrowRule;
    case 'w2-straw': return pearlRule(state);
    default: return game.openingAction?.(state) || null;
  }
}

// Match the punchline to the ending the player actually earned.
export function campaignWinLine(game,state,precise) {
  if (game.id==='moon' && state.mailSide) return '谁答应包邮的？！';
  if (!precise && state.campaignPrecision) {
    switch(game.id) {
      case 'iq-01': return '都找到了，才贴胡子。';
      case 'iq-02': return '原件睡了，替班的喝咖啡。';
      case 'iq-03': return '这下走路都踩拍了。';
      case 'strange-02': return '影子替我上班了。';
      case 'strange-12': return state.truth ? '找到另一半了！' : '抱歉，认错盘了。';
      case 'reality-01': return '水温刚刚好。';
      case 'reality-03': return ['空杯，满满两只鸭。','谁偷喝了？','两杯咖啡，两撇胡子。'][Number(state.plan[0])+Number(state.plan[1])];
      case 'reality-02': return '夹子还有这用处。';
    }
  }
  if (!precise && game.id==='retro-02' && state.naps) return '刚开机，电就跑了。';
  if (!precise && game.id==='retro-03' && state.fromRight!=null)
    return state.discKnock!=null ? '补读成功，顺手点个赞。' : '读出来一个赞。';
  if (!precise && game.id==='scifi-01' && state.campaignPrecision) return '过个关，怎么还长胡子了？';
  if (game.id==='retro-04' && state.rewind && state.pairTiming?.start*state.order.length>=state.rewind) return '倒带回来，赶上婚礼了！';
  if (!precise && game.id==='retro-04' && state.springLatch) return '配对成功，记得随礼。';
  if (game.id==='w2-mosquito' && state.boarded) return precise ? '兔子开着星光萝卜，跟上了！' : '兔子搭上末班机，行李是根萝卜！';
  if (game.id==='lamp-blanket' && state.postmark) {
    const letter=state.postmark==='star'?'星星信':'月牙信';
    return state.covered ? letter+'缝进被子，晚安。' : letter+'长出翅膀，早安！';
  }
  if (game.id==='count') {
    return ['嗝停了，胡子卷起来了。','这副眼镜，吹出来的。','憋了半天，长了一把胡子。'][state.breathBeat] || game.winLine;
  }
  if (game.id==='strange-01' && state.disguise!=null) {
    const foam=['卷胡子','眼镜','大胡子'][state.disguise];
    return state.truth ? '戴着'+foam+'，挂上后视镜！' : '戴着'+foam+'的，居然是鸭！';
  }
  if (game.id==='strange-03') {
    if (!precise) return state.winkRight!==undefined ? '车也刚起床。' : game.winLine;
    if (!state.passenger) return '起步太快，轮胎跑成了鞋！';
    return (state.passenger==='ghost'?'小幽灵':'小鸭')+'叫了辆跑车。';
  }
  if (game.id==='strange-01') return state.truth ? '验票上车，挂后视镜。' : '布一掀，原来是只鸭！';
  if (game.id==='iq-04') {
    const badge=game.replayVariant(state);
    if (badge==='same') return '是本鸭，比个心！';
    if (badge==='swap') return '贴反了，胡子成眉毛了！';
    return '假胡子溜到'+(badge==='left'?'左':'右')+'边了！';
  }
  if (game.id==='scifi-04' && !precise) return ['睡帽戴好，充个盹。','耳机一戴，整夜开麦。','充成太阳，改上白班。'][state.phase] || game.winLine;
  if (game.id==='w2-cart' && !precise) return state.wobbleAt!=null ? '接住了，顺嘴吃了！' : '开张了！头一位客人是自己。';
  if (game.id==='w2-cloth' && !precise) return '杯子弹起了餐叉吉他！';
  if (game.id==='w2-lantern' && !precise) return state.guestCup ? '杯子唱，灯笼跳！' : '灯笼站稳，流苏跳起踢踏舞！';
  if (game.id==='w2-cap' && !precise) return '瓶盖底下藏了只兔子！';
  if (game.id==='w2-grill' && !precise) return ['戴着墨镜跳绳！','胡子一翘，跳过竹签！','睡着了还在跳绳！'][state.fire];
  if (game.id==='w2-cloth' && state.snackHat!=null) return '领唱戴上了'+['西瓜','奶茶','包子'][state.snackHat]+'帽！';
  if (game.id==='w2-lantern' && state.guestCup) return '领唱杯来和灯笼合唱啦！';
  if (game.id==='w2-cap' && state.fanWind!=null) return '鸭粉追来给桶王加冕！';
  if (game.id==='w2-grill' && state.crownStars) return '桶王把'+(state.crownStars===2?'双':'单')+'星冠传给烤串！';
  if (game.id==='w2-rice' && state.dumplingCurl) return precise ? '胡子老板请客！' : '年糕偷了饺子的胡子！';
  if (game.id==='w2-pan' && state.shadesSide) return '墨镜转眼归鸭了！';
  if (game.id==='w2-straw' && state.duckSide) return '小鸭跳上王冠！';
  if (game.id==='w2-bag' && state.taps>3) return '补的那口气，吹出了个领结！';
  if (game.id==='w2-bag' && state.pearlCrown) return precise ? '纸袋戴冠，吹号巡游！' : '纸袋借走了王冠！';
  if (precise) {
    if (game.id==='w2-cart') return ['西瓜','奶茶','包子'][state.cargo]+'没吃上，倒戴上了！';
    if (game.id==='w2-cloth') return '桌布变鸭，给'+['左','中','右'][state.folds-1]+'杯伴唱！';
    if (game.id==='w2-lantern') return state.wind ? '风把鸭粉吹到'+(state.wind>0?'右':'左')+'边了！' : '没风，两边鸭粉都来了！';
    if (game.id==='w2-cap') return state.restart!=null && state.launchedAt>=state.restart ? '第二趟加冕，桶王戴两颗星！' : '一弹加冕，桶王戴一颗星！';
    if (game.id==='w2-grill') return ['旺火加满，烤串举起六片！','火候正好，烤串举起四片！','慢火热身，烤串先举两片！'][state.fire];
    if (game.id==='w2-dough') return '两三四'[Math.floor(state.thickness.length/3)-2]+'只饺子靠胡子起飞了！';
    if (game.id==='w2-rice') return (state.cuts[0]?'右':'左')+'边那块戴上墨镜，全桌它请！';
    if (game.id==='w2-pan') return '锅底亮了，照出五只小鸭！';
    if (game.id==='w2-straw') return '珍珠登基，'+(state.thick?'三':'两')+'杯奶茶来朝拜！';
    if (game.id==='w2-bag') return '纸袋长腿，吹起了小号！';
    if (game.id==='w2-bowls') return '外卖升空，厨师带着'+(state.amplitude>0?'面':'鱼')+'飞了！';
    if (game.id==='w2-rain') return '伞借给鸭，炭长出了'+(state.turns.length===2?'花':state.turns[0]===0?'蘑菇':'嫩芽')+'！';
    if (game.id==='w2-queue') return '闸门长出鸭嘴，给乐队当指挥！';
    if (game.id==='w2-bubble') return '刮走一只'+['猫','兔','熊'][state.home]+'，招牌冒出五只！';
    if (game.id==='w2-receipt') return '会计变蝴蝶，带着账单飞走了！';
    if (game.id==='w2-shim') return '一份'+['鱼','饮料','汉堡'][game.replayVariant(state)]+'，四顶猫帽！';
    if (game.id==='w2-carton') return state.mouse ? '追了半天，还是让小鼠搭了纸箱车！' : '猫开着纸箱车，自己送货去了！';
    if (game.id==='w2-label') return '月亮变摇篮，哄小'+(state.snuffedAt[0]>state.snuffedAt[1]?'猫':'兔')+'睡着了！';
    if (game.id==='w2-mosquito') return '幽灵领航，'+(state.taps===1?'两':'一')+'架鸭机跟上！';
    if (game.id==='iq-01') return '王冠一鞠躬，锅盖都成了粉丝！';
    if (game.id==='iq-02') return state.changes===1 ? '原件睡了，替班灯开独奏！' : '原件睡了，替班灯组了乐队！';
    if (game.id==='iq-03') return '指挥下班，铃铛改当耳机！';
    if (game.id==='strange-02') return '伞还没下班，影子升职了！';
    if (game.id==='strange-12') return state.truth ? '同款软盘，心都飞了！' : '型号不合，一拳弹开！';
    if (game.id==='reality-01') return '转了'+state.turnsMade+'下，变出'+state.turnsMade+'颗星！';
    if (game.id==='reality-03') return '订单全对，主厨亲自送星！';
    if (game.id==='reality-02') return '四顶礼帽，篮子当指挥！';
    if (game.id==='retro-02') return '难怪没电，电池孵出鸭了！';
    if (game.id==='retro-03') return state.slots===3 ? '循着指纹，抓到一只鸭！' : '光盘当侦探，先查指纹！';
    if (game.id==='retro-04') return '刚配成一对，就多了个小号！';
    if (game.id==='scifi-01') return state.startsAligned && state.repeatRoute && !state.switches
      ? '一路没吵醒，梦里也通关了！' : '过了两道门，配了副同款眼镜！';
    if (game.id==='scifi-04') return ['拔掉插头，陪月牙睡一会儿。','插头变话筒，半月来合唱！','满月太亮，得给鸭撑把伞！'][state.phase] || game.winLine;
  }
  return game.winLine;
}

// Keep the rule still when the object changes. A recoverable mistake may
// change the rule once. Guided retries and replays keep their own timing.
export function steadyRule(game,s,p,line) {
  switch(game.id) {
    case 'moon':
      if(game.failed(p,s)) return null;
      return s.earlyAt!=null ? '还能寄，变白再点' : '信封变白，轻点镜腿';
    case 'lamp-blanket': return '灯亮一次，点一次';
    case 'count':
      if(!s.breath || game.failed(p,s)) return null;
      return s.hiccupAt!=null ? '还能补，白泡再冒就点' : '只点第二颗白泡';
    case 'strange-01': return s.gateLesson ? '同章就点，不同等到底' : null;
    case 'strange-03': return game.failed(p,s) ? null : openingRules.get(game.id);
    // Only public setup information belongs here. Keep the same rule
    // through masking and selection, even when two bells look identical.
    case 'iq-01': return (s.swap==null?'记位置':s.swap2!=null?'换两次':'换一次')+'，王冠盖全白就点';
    case 'iq-04': return '记左右，第二张相同才点';
    case 'iq-02': {
      if(s.solvedAt!=null) return null;
      if(p>=s.open) {
        const i=Math.min(s.size-1,Math.floor((p-s.open)*s.size/(1-s.open)));
        if(s.lampIndex===i && s.answer[i]!==s.expected[i]) return null;
      }
      return '白框里亮暗变了就点，共'+(s.changes===2?'两':'一')+'处';
    }
    case 'iq-03': return '记顺序，白铃同图就点';
    case 'retro-02':
      if(s.firstTap==null || game.failed(p,s)) return null;
      return s.sleepTap!=null ? '还能补，睁眼再点' : '睁眼再点一下';
    case 'retro-03':
      if(s.firstTap==null || game.failed(p,s)) return null;
      return s.discKnock!=null ? '还能补，等整张变白' : '整张变白再点';
    case 'retro-04':
      if(tooLateToConfirm(s.firstTap??p,s)) return null;
      if(s.locked!=null) return '打勾再点一下';
      return s.bouncedAt!=null ? '还能补，等号亮就点' : '等号亮就点，打勾再点';
    case 'scifi-01': return s.missed ? null : '两片不同才点，笑了别点';
    case 'scifi-04': return s.charging && !game.failed(p,s) ? '外圈变白就点停' : null;
    case 'w2-cart':
      if(!s.taps || s.runout) return null;
      return s.wobbleAt!=null ? '接住了，双箭头亮再推' : arrowRule;
    case 'w2-cloth':
      if(!s.taps || s.unfolded || s.catchCup || s.tooLate || game.handsOff(p,s)) return null;
      return s.rushed ? '还能补，双箭头亮再抽' : arrowRule;
    case 'w2-lantern':
      if(game.handsOff(p,s) || line==='下次早一摆') return null;
      return openingRules.get(game.id);
    case 'w2-cap':
      if(s.launched) return null;
      return openingRules.get(game.id);
    case 'w2-dough':
      if(s.brake!=null || s.direction<0 || line==='快点，别压破') return null;
      return openingRules.get(game.id);
    case 'w2-rice':
      if(game.handsOff(p,s) || line==='来不及落刀了') return null;
      return openingRules.get(game.id);
    case 'w2-pan':
      return s.finishing || (s.pressedWhileDown && p<=s.downUntil) ? null : openingRules.get(game.id);
    case 'w2-straw':
      if(!s.taps || game.handsOff(p,s) || line==='早了，等箭头' || line==='单箭头也能推') return null;
      return s.earlyPush!=null || s.taps>=(s.thick?3:2) ? '箭头亮就推，打勾停' : pearlRule(s);
    case 'w2-bag':
      if(!s.taps || s.sealed || line==='补吹一口') return null;
      return '张嘴吹一口，闭嘴等';
    case 'w2-bowls':
      return s.verdict || game.handsOff(p,s) ? null : '碗亮一次放一只';
    case 'w2-rain':
      return game.handsOff(p,s) || s.verdict ? null : openingRules.get(game.id);
    case 'w2-queue':
      if(!s.served || !s.waiting || s.warned===s.served || line==='快关门了，点一下' || line==='抢早了，等亮') return null;
      return '门牌亮，再放一位';
    case 'w2-bubble':
      if(s.velocity || s.glide || line==='错过了' || (s.whiff!=null && p-s.whiff<.07)) return null;
      return p>=1/s.sweeps || line==='等它再亮' ? '最后一趟，变白就刮' : openingRules.get(game.id);
    case 'w2-receipt':
      return game.handsOff(p,s) || line==='能擦边，点一下' || line==='下次早些收' ? null : openingRules.get(game.id);
    case 'w2-shim':
      return s.drop!=null || line==='托住了，等再亮' || line==='错过回程了' ? null : openingRules.get(game.id);
    case 'w2-carton':
      if(s.closed!==null || !['等箱身亮','亮星，盖箱！','亮了，盖箱！'].includes(line)) return null;
      return openingRules.get(game.id);
    case 'w2-label':
      if(line==='风来不及了' || line==='最后一趟，扇！') return null;
      if(s.gust && (game.handsOff(p,s) || !['强风，等再亮','够了，等再亮'].includes(line))) return null;
      return openingRules.get(game.id);
    case 'w2-mosquito':
      if(s.strikeAt!=null || p<s.readyAt) return null;
      if(game.guestPass(p,s)) return '拍子变白，点一下接兔子';
      if(!s.taps && p<s.passes[s.guest]) return game.instruction(s);
      return s.taps ? '还有一拍，变白就点' : '拍子变白就点';
    case 'w2-grill':
      return s.returnedCooked || game.handsOff(p,s) ? null : openingRules.get(game.id);
    case 'strange-02': return s.umbrellaWaitAt!=null ? null : openingRules.get(game.id);
    case 'strange-12':
      if(s.solvedAt!=null || (s.diskEarlyAt!=null && p<s.reveal)) return null;
      return '同留勾，异留叉，点一下切换';
    case 'reality-01':
      if(s.solvedAt!=null || s.passedCup) return null;
      return openingAction(game,s);
    case 'reality-03': {
      const i=orderCell(p,s);
      if(s.solvedAt!=null || (s.beforeFrame && i<0)) return null;
      if(s.pours?.[i] && s.plan[i]!==s.lamps[i]) return null;
      return '白框亮，上下不同才点';
    }
    case 'reality-02':
      return s.total===4 ? null : s.total ? '还差'+(4-s.total)+'只，夹齐再收' : '选两组凑四只，变白才收';
    default: return null;
  }
}
