import { makeCatalogGame } from './catalog-engine.js';
import { puzzleGame } from './creative-puzzles.js';
import { createMicrogames, boss } from './microgames.js';
import { moonMail } from './moon-mail.js';
import { nightShift } from './night-shift.js';
import { sequenceRound } from './sequence-round.js';

const opening = new Map([...moonMail, ...nightShift, ...createMicrogames()].map(game => [game.id, game]));
const timing = [
  ...['moon', 'monday', 'bill-pop', 'tune', 'lamp-blanket', 'bridge'].map(id => opening.get(id)),
  makeCatalogGame(['match', '截住滑走的袜子', 'catch', 'sock', [0.59, 0.14, -1], '另一只正在赶来', '它今天单穿']),
  makeCatalogGame(['verify', '给泡面停热水', 'meter', 'cup', [0.52, 0.14, 1], '面硬得刚刚好', '面没喝饱，你先等会']),
  opening.get('count'),
  makeCatalogGame(['recall', '盖章别盖到手', 'dial', 'ticket', [0.52, 0.14, true], '甲方手上清清白白', '这一章盖在老板手上了']),
  makeCatalogGame(['intro-a01', '抢救最后一张工单', 'catch', 'ticket', [0.69, 0.12, -1], '差点成为历史遗留', '工单已经去财务了']),
  makeCatalogGame(['intro-a02', '别让工位爆灯', 'meter', 'lamp', [0.68, 0.14, 2], '亮度刚够摸鱼', '隔壁以为开演唱会']),
];

const assemblySpecs = [
  ['接好保温杯水管', 'elbow', 'cup', { practice: true }, '保温杯通了，还保密', '水走进了码鸭的袖口'],
  ['凑齐桌上的两只袜子', 'quota', 'sock', { batches: [1, 2, 3], goal: 2 }, '两只这回都姓左', '洗衣机只收双数'],
  ['补一格咖啡单', 'stencil', 'cup', { cells: 3, changes: 1 }, '咖啡终于对到人了', '拿的是客户的咖啡'],
  ['接好生日蛋糕蜡管', 'elbow', 'gift', { turns: 2 }, '一边漏风一边吹灭了', '生日愿望进了暖气管'],
  ['给午餐盒凑四个角', 'quota', 'box', { batches: [3, 5, 1], goal: 4 }, '盒子方了，饭依然是圆的', '盒子长出了第五个角'],
  ['照图拼好鞋扣', 'stencil', 'shoe', { cells: 3, changes: 2 }, '两只鞋终于同意出门', '门槛先把鞋扣解开了'],
  ['接通猫碗冲洗器', 'elbow', 'cat', { turns: 3 }, '猫同意下周试用', '冲洗器突然冲猫'],
  ['装满早餐机的空格', 'quota', 'burger', { batches: [2, 5, 1, 3], goal: 4 }, '给老板留了一个空气汉堡', '多出来的夹进面包里了'],
  ['照清单压好三枚发票', 'stencil', 'ticket', { cells: 3, changes: 3 }, '报销装完，钱还没到', '发票给了财务三个叉'],
  ['给鱼发齐工牌', 'quota', 'fish', { batches: [2, 1, 4], goal: 5 }, '每条鱼都有身份', '鱼排队领了两遍'],
  ['把门把手装回原位', 'elbow', 'key', { turns: 2 }, '从会议室里找回了出口', '门把手装在门里面了'],
  ['配对四张外卖标签', 'stencil', 'burger', { cells: 4, changes: 1 }, '终于把没辣贴到没辣那份', '第一份是辣椒蘸辣椒'],
  ['拼好饮水机排水口', 'elbow', 'bottle', { turns: 1 }, '不需要在桌下划船了', '水流向了考勤机'],
  ['把书盒空隙装满', 'quota', 'book', { batches: [2, 4, 3], goal: 6 }, '夹页里还有上次的周报', '盒盖已经表示不同意'],
  ['照蓝图装四盏电梯灯', 'stencil', 'bell', { cells: 4, changes: 2 }, '二楼亮了，电梯还在一楼', '一亮灯就开始倒数'],
  ['接回地下车库排气管', 'elbow', 'car', { turns: 3 }, '终于不用把废话排到楼上', '空气一路游到一层'],
  ['拼出雨天缺的六格', 'quota', 'umbrella', { batches: [4, 1, 5, 2], goal: 6 }, '保住了两只鞋', '最外面那格还在漏'],
  ['照停车图装好车挡', 'stencil', 'cone', { cells: 4, changes: 3 }, '车挡停在自己的车位', '给推车留了轿车位'],
  ['把纸杯按箱装齐', 'quota', 'cup', { batches: [3, 1, 2, 4], goal: 7 }, '纸杯终于能一起搬家', '还有一个杯子挤在外面'],
  ['拼回打印机进纸弯头', 'elbow', 'chip', {}, '纸不必从办公室后门进了', '进纸槽只吃回形针'],
  ['照着邻居的门灯接线', 'stencil', 'lamp', { cells: 4, changes: 4 }, '邻居说现在门认识你了', '装成了隔壁楼的楼道'],
  ['给矿泉水凑齐七瓶', 'quota', 'bottle', { batches: [5, 2, 3, 1], goal: 7 }, '第七瓶成功摸到鱼', '瓶子宁愿继续单着'],
  ['给雨伞接回雨水旁路', 'elbow', 'umbrella', {}, '雨水走自己的道', '雨走进了茶水间'],
  ['交付四格绿植浇水台', 'stencil', 'plant', { cells: 4, changes: 3 }, '四盆都想起名字了', '第三盆把雨浇到了第四盆'],
];

const assembly = assemblySpecs.map(([title, type, prop, options, winLine, loseLine], index) =>
  puzzleGame([`reality-${String(index + 1).padStart(2, '0')}`, title, type, prop, winLine, loseLine], options));

const assemblyBoss = sequenceRound({
  id: 'boss-reality', title: '拼装全自动茶水间', type: 'assembly-boss',
  winLine: '茶水间验收了，老板想给你接个水龙头',
  loseLine: '茶水间考核打翻了',
  stages: [assembly[15], assembly[16], assembly[20]],
  partCounts: [2, 3, 3],
});

const changeSpecs = [
  ['发布一份空预算', 'box', ['catch', 'judge'], '钱没批，空盒先上线', '预算连盒子都没买到'],
  ['给夜班灯塔做两次质检', 'lamp', ['meter', 'pair'], '凌晨三点成功叫醒对岸', '对岸说还没上班'],
  ['验猫老板的工牌', 'cat', ['judge', 'catch'], '它有两张，一张用来摸鱼', '猫老板给你打了个叉'],
  ['给工位做一场升旗', 'flag', ['dial', 'pair'], '旗上写的是可以下班', '班还没下，旗先下了'],
  ['先验再点生日蜡烛', 'gift', ['pair', 'meter'], '码鸭许愿下一个需求不改', '两次生日只吹灭一次'],
  ['把账单投进传送门', 'bill', ['catch', 'dial'], '账单要下月才会抵达', '左边出账单，右边又进来'],
  ['给火箭抢个发射证', 'rocket', ['pair', 'judge'], '发射高度：办公室靠背', '证办成了空调保修单'],
  ['用暗号领午餐', 'burger', ['meter', 'catch'], '汉堡带薪躲午休', '空调拿走了最后一片'],
  ['给松动的芯片做复检', 'chip', ['judge', 'dial'], '它故障得很稳定', '重启画面比故障更长'],
  ['给一打雨鞋办通行', 'shoe', ['pair', 'catch'], '左右脚同意共走', '两只鞋各走各的'],
  ['给插头验方向和电流', 'bolt', ['dial', 'meter'], '插座终于有了社交活动', '它俩相斥得很礼貌'],
  ['给幽灵开加班证明', 'ghost', ['judge', 'pair'], '证明上只有一张工牌', '连加班时间都是透明的'],
  ['让伞下岗前接好最后一场雨', 'umbrella', ['catch', 'meter'], '云开了个离岗证明', '雨倒着下回了天上'],
  ['替灯泡验岗再发工资', 'lamp', ['meter', 'judge'], '拿工资照的还是老板', '灯泡提出辞职'],
  ['给全办公室倒好同款茶', 'cup', ['dial', 'catch'], '茶叶建议迎接下一轮', '杯子一直倒着站'],
  ['把抽屉分成同款发票', 'ticket', ['pair', 'dial'], '上一代发票还没报完', '财务来拿走了抽屉'],
  ['给安全帽发试戴证', 'hat', ['dial', 'judge'], '鹅的发型顺利通过', '证还没下来，帽子已飞走'],
  ['想办法让门铃送达', 'bell', ['catch', 'pair'], '敲开的是昨天的门', '今天的门刚请假'],
  ['校准来路不明的王冠', 'crown', ['meter', 'dial'], '王位只够坐一只鸭', '国王先换桌了'],
  ['核验绿植浇水计划', 'plant', ['judge', 'meter'], '浇到周五，不影响午休', '根部正在申请游泳池'],
  ['让替身软盘通过三道工序', 'disk', ['pair', 'catch', 'judge'], '系统提示：已存入下周', '原件认为自己才是替身'],
  ['把风速写进三张审批', 'flag', ['meter', 'pair', 'dial'], '风吹走了审批，项目通过', '回形针拿出去当锚了'],
  ['追上会换三次需求的叶子', 'leaf', ['catch', 'judge', 'meter'], '叶子说下次不走纸质流程', '已经找不到哪一版是绿的'],
  ['给未来的门锁三次测试', 'key', ['dial', 'pair', 'catch'], '门终于知道自己是出口', '钥匙和门暂时不做同事'],
];

function stepParams(type, index, step) {
  const place = 0.42 + ((index + 2 * step) % 4) * 0.063;
  const tolerance = index < 6 ? 0.20 : 0.17;
  const direction = (index + step) % 2;
  if (type === 'catch') return [place, tolerance, direction ? -1 : 1];
  if (type === 'dial') return [place, tolerance, Boolean(direction)];
  if (type === 'meter') return [0.46 + direction * 0.13, 0.235, 1];
  if (type === 'judge') return [0.27 + direction * 0.13, 0.48 + step * 0.11];
  return [index < 12 ? 2 : 3, index % 3];
}

function makeRelay(id, title, prop, operations, winLine, loseLine, index) {
  const extra = ['catch', 'pair', 'meter', 'judge', 'dial'].filter(type => !operations.includes(type));
  const chain = operations.length === 2 ? [...operations, extra[index % extra.length]] : operations;
  const stages = chain.map((type, step) =>
    makeCatalogGame([`${id}-${step + 1}`, title, type, prop, stepParams(type, index, step), winLine, loseLine]));
  const partCounts = id === 'boss-mixed' ? [2, 3, 3] : [1, 2, 3];
  return sequenceRound({ id, title, type: 'relay', winLine, loseLine, stages, partCounts, fallbackCount: operations.length });
}

const change = changeSpecs.map(([title, prop, ops, winLine, loseLine], index) =>
  makeRelay(`mixed-${String(index + 1).padStart(2, '0')}`, title, prop, ops, winLine, loseLine, index));

export const workshopChapters = {
  intro: {
    focus: '时机',
    games: timing,
    boss: { ...boss, title: '给上线按钮踩点', winLine: '按钮没坏，码鸭手还在', loseLine: '上线时间改到昨晚了' },
  },
  reality: { focus: '装配', minDuration: 3200, games: assembly, boss: assemblyBoss },
  mixed: {
    focus: '连招',
    minDuration: 3900,
    games: change,
    boss: makeRelay('boss-mixed', '上线前最后三次改稿', 'rocket',
      ['catch', 'dial', 'pair'], '终于上线！AI：我没拿生产权限。', 'AI：刚刚哪一版才是最终版？', 23),
  },
};
