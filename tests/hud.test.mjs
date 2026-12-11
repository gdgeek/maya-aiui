import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages } from '../pages/index/catalog.js';
import { campaignHandoff } from '../pages/index/campaign-handoff.js';
import { drawHud, playLayout, drawPlayHint, drawRoundResult, drawImpactResult, drawCampaignResult, drawLifeHearts } from '../pages/index/hud.js';

const full = '/assets/heart-full.svg';
const empty = '/assets/heart-empty.svg';

function recordingContext({ metrics = true } = {}) {
  const calls = [], paths = [];
  let path = [];
  const width = (value, size) => Array.from(value).reduce((sum, character) =>
    sum + (/^[\x00-\x7f]$/u.test(character) ? size * 0.6 : size), 0);
  const ctx = {
    calls, paths, font: '13px sans-serif', fillStyle: '', strokeStyle: '', textAlign: 'left', textBaseline: 'top',
    save() { calls.push({ type: 'save' }); }, restore() { calls.push({ type: 'restore' }); },
    fillRect(x, y, w, h) { calls.push({ type: 'fillRect', x, y, width: w, height: h, color: this.fillStyle }); },
    fillText(value, x, y) {
      const size = Number(this.font.match(/([0-9]+)px/)[1]);
      calls.push({ type: 'text', value, x, y, size, width: width(value, size),
        align: this.textAlign, baseline: this.textBaseline, color: this.fillStyle, font: this.font });
    },
    beginPath() { path = []; },
    moveTo(...points) { path.push({ type: 'move', points }); },
    lineTo(...points) { path.push({type:'line',points}); },
    bezierCurveTo(...points) { path.push({ type: 'curve', points }); },
    closePath() { path.push({ type: 'close', points: [] }); },
    fill() { paths.push({ type: 'fill', color: this.fillStyle, path: [...path] }); },
    stroke() { paths.push({ type: 'stroke', color: this.strokeStyle, path: [...path] }); },
    flush() { calls.push({ type: 'flush' }); },
  };
  if (metrics) ctx.measureText = value => ({ width: width(value, Number(ctx.font.match(/([0-9]+)px/)[1])) });
  return ctx;
}

const data = (overrides = {}) => ({ playerNickname: '镜腿玩家', playerWeeklyRank: '本周第3名',
  helpSingleHint: '', left: '1轮2关 · 3/11', right: '8 分', hearts: [full, full, empty],
  title: '当前小关', prompt: '亮框到目标时点一下', ...overrides });

function texts(ctx) { return ctx.calls.filter(call => call.type === 'text'); }
function bounds(call) {
  const left = call.align === 'right' ? call.x - call.width
    : call.align === 'center' ? call.x - call.width / 2 : call.x;
  return { left, right: left + call.width, top: call.y - call.size / 2, bottom: call.y + call.size / 2 };
}
function textAt(ctx, value) {
  const result = texts(ctx).find(call => call.value === value);
  assert.ok(result, `rendered ${value}`);
  return result;
}

test('the identity row draws nickname left and verified weekly rank right above the game HUD', () => {
  const ctx = recordingContext();
  drawHud(ctx, data(), { width: 344, height: 78, identityRow: true, showWeeklyRank: true });
  const nickname = textAt(ctx, '镜腿玩家'), rank = textAt(ctx, '本周第3名');
  assert.equal(nickname.y, 8.5);
  assert.equal(rank.y, nickname.y);
  assert.equal(nickname.x, 0);
  assert.equal(nickname.align, 'left');
  assert.equal(rank.x, 344);
  assert.equal(rank.align, 'right');
  assert.ok(bounds(nickname).right < bounds(rank).left);
  assert.equal(textAt(ctx, '8 分').y, 25.5);
  const title = textAt(ctx, '当前小关'), prompt = textAt(ctx, '亮框到目标时点一下');
  assert.deepEqual([title.x, title.y, title.size, title.align], [172, 46, 22, 'center']);
  assert.deepEqual([prompt.x, prompt.y, prompt.size, prompt.align], [172, 68, 16, 'center']);
});

test('weekly rank is rendered once on the home header and can be withheld without changing game score', () => {
  const ctx = recordingContext();
  drawHud(ctx, data({ right: '本周第3名' }), { identityRow: true, showWeeklyRank: true });
  assert.equal(texts(ctx).filter(call => call.value === '本周第3名').length, 1);
  const withoutRank = recordingContext();
  drawHud(withoutRank, data(), { identityRow: true, showWeeklyRank: false });
  assert.ok(!texts(withoutRank).some(call => /本周/.test(call.value)));
  assert.ok(textAt(withoutRank, '8 分'));
});

test('help hides the rank and hearts while retaining both small return hints beside the nickname', () => {
  const ctx = recordingContext();
  drawHud(ctx, data({ helpSingleHint: '单击继续本局', left: '帮助' }),
    { width: 344, height: 78, identityRow: true, help: true, showWeeklyRank: true });
  const single = textAt(ctx, '单击继续本局'), hold = textAt(ctx, '长按回开始页');
  assert.deepEqual([single.x, single.y, single.align], [344, 8.5, 'right']);
  assert.deepEqual([hold.x, hold.y, hold.align], [344, 25.5, 'right']);
  assert.ok(textAt(ctx, '镜腿玩家'));
  assert.ok(!texts(ctx).some(call => /本周/.test(call.value)));
  assert.equal(ctx.paths.length, 0);
  assert.equal(single.size, 13);
  assert.equal(hold.size, 13);
});

test('the score sits before the right-aligned vector hearts and full/empty assets choose fill/stroke', () => {
  const ctx = recordingContext();
  drawHud(ctx, data(), { identityRow: true });
  assert.equal(ctx.paths.length, 3);
  assert.deepEqual(ctx.paths.map(heart => heart.type), ['fill', 'fill', 'stroke']);
  assert.ok(ctx.paths.every(heart => heart.color === '#ffffff'));
  assert.ok(ctx.paths.every(heart => heart.path.filter(command => command.type === 'curve').length === 4));
  const centers = ctx.paths.map(heart => heart.path[0].points[0]);
  assert.deepEqual(centers, [307.5, 322.5, 337.5]);
  const score = textAt(ctx, '8 分');
  assert.ok(bounds(score).right < centers[0] - 6.5);
  const allPoints = ctx.paths.flatMap(heart => heart.path.flatMap(command => command.points));
  for (let index = 0; index < allPoints.length; index += 2) {
    assert.ok(allPoints[index] >= 301 && allPoints[index] <= 344);
    assert.ok(allPoints[index + 1] >= 17 && allPoints[index + 1] <= 34);
  }
  assert.ok(!texts(ctx).some(call => /[♥♡❤]/u.test(call.value)), 'lives are vector paths, not font glyphs');
});

test('long identity, progress and result text fit their slots without overlapping or wrapping', () => {
  const ctx = recordingContext();
  drawHud(ctx, data({ playerNickname: '很长的玩家昵称'.repeat(12), playerWeeklyRank: '本周第123456789名',
    left: '第999轮第999关 · 11/11 · 最高档', right: '123456789 分 · 999 连中',
    title: '超长的当前关卡标题'.repeat(8), prompt: '极长的动态操作玩法说明'.repeat(10) }),
  { width: 344, height: 78, identityRow: true, showWeeklyRank: true });
  const identity = texts(ctx).filter(call => call.y === 8.5);
  assert.equal(identity.length, 2);
  assert.ok(identity.some(call => call.value.endsWith('…')));
  assert.ok(bounds(identity[0]).right < bounds(identity[1]).left);
  const stats = texts(ctx).filter(call => call.y === 25.5);
  assert.equal(stats.length, 2);
  assert.ok(bounds(stats[0]).right < bounds(stats[1]).left);
  assert.ok(bounds(stats[1]).right <= 293);
  for (const call of texts(ctx)) {
    const box = bounds(call);
    assert.ok(box.left >= 0 && box.right <= 344, `${call.value} fits horizontally`);
    assert.ok(box.top >= 0 && box.bottom <= 78, `${call.value} fits vertically`);
    assert.doesNotMatch(call.value, /[\r\n]/);
    assert.ok(call.size >= (call.y === 46 ? 14 : call.y === 68 ? 11 : 10));
  }
});

test('the header keeps the 61px or 78px row geometry and clears only its own black canvas', () => {
  for (const identityRow of [false, true]) {
    const height = identityRow ? 78 : 61;
    const ctx = recordingContext();
    drawHud(ctx, data({ playerNickname: identityRow ? '镜腿玩家' : '' }), { width: 344, height, identityRow });
    assert.deepEqual(ctx.calls.find(call => call.type === 'fillRect'),
      { type: 'fillRect', x: 0, y: 0, width: 344, height, color: '#000000' });
    assert.equal(textAt(ctx, '当前小关').y, identityRow ? 46 : 29);
    assert.equal(textAt(ctx, '亮框到目标时点一下').y, identityRow ? 68 : 51);
    assert.ok(texts(ctx).every(call => bounds(call).top >= 0 && bounds(call).bottom <= height));
    assert.equal(ctx.calls.at(-1).type, 'flush');
    assert.equal(ctx.calls.filter(call => call.type === 'flush').length, 1);
  }
});

test('missing or broken native text metrics still shrink and ellipsize long labels safely', () => {
  for (const measure of [undefined, () => { throw new Error('not supported'); }, () => ({ width: NaN })]) {
    const ctx = recordingContext({ metrics: false });
    ctx.measureText = measure;
    drawHud(ctx, data({ playerNickname: '字'.repeat(100), title: '题'.repeat(100), prompt: '说'.repeat(100) }),
      { width: 180, height: 78, identityRow: true, showWeeklyRank: true });
    assert.equal(ctx.calls.at(-1).type, 'flush');
    assert.ok(texts(ctx).some(call => call.value.endsWith('…')));
    assert.ok(texts(ctx).every(call => bounds(call).left >= 0 && bounds(call).right <= 180));
  }
});

test('drawing a HUD does not mutate display data, nested arrays or attached game state', () => {
  const state = Object.freeze({ cursor: 2, duration: 3000 });
  const values = Object.freeze({ ...data(), hearts: Object.freeze([full, empty]), roundState: state });
  const before = JSON.stringify(values);
  const ctx = recordingContext();
  drawHud(ctx, values, Object.freeze({ width: 344, height: 78, identityRow: true, showWeeklyRank: true }));
  assert.equal(JSON.stringify(values), before);
  assert.equal(values.roundState, state);
});

test('a shared stage canvas can defer HUD submission until its game drawing is complete', () => {
  const ctx = recordingContext();
  drawHud(ctx, data(), { identityRow: true, flush: false });
  assert.ok(textAt(ctx, '镜腿玩家'));
  assert.ok(textAt(ctx, '当前小关'));
  assert.equal(ctx.calls.at(-1).type, 'restore', 'HUD still restores its drawing state');
  assert.equal(ctx.calls.filter(call => call.type === 'flush').length, 0);
  ctx.fillRect(0, 78, 344, 91);
  ctx.flush();
  assert.equal(ctx.calls.filter(call => call.type === 'flush').length, 1);
  assert.equal(ctx.calls.at(-2).type, 'fillRect');
});

test('a long weekly challenge and overall rank borrow unused record space without covering the hearts', () => {
  const ctx = recordingContext();
  const right = '首领还差99999个 · 总榜123456';
  drawHud(ctx, data({ left: '刷新纪录', right }), { width: 344, height: 78, identityRow: true, showWeeklyRank: true });
  const record = bounds(textAt(ctx, '刷新纪录')), status = bounds(textAt(ctx, right));
  assert.ok(record.right < status.left);
  assert.ok(status.right < 344 - 43);
});

test('result and next action both fit the glasses even without font metrics',()=>{
  for (const width of [258,302,344]) for (const metrics of [true,false]) for (const {game} of campaignStages) {
    const nextAction=campaignHandoff(game,3)?.text;
    if (!nextAction) continue;
    const ctx=recordingContext({metrics});
    const title='精准章 19/19 · +1 分';
    drawHud(ctx,data({title,nextAction}),{width,identityRow:true});
    const score=textAt(ctx,width===344 ? title : '章19/19 +1');
    const action=textAt(ctx,width===344 ? nextAction : nextAction.replace(' · ',' '));
    assert.ok(bounds(score).right+6<=bounds(action).left);
    assert.ok(action.size>=14);
    textAt(ctx,data().prompt);
  }
});

test('return rewards leave room for review controls and the next action',async()=>{
  const {returnHud}=await import('../pages/index/campaign-return.js');
  for(const width of [258,302,344]) for(const metrics of [true,false]) {
    for(const skip of [true,false]) {
      const ctx=recordingContext({metrics});
      const model=data({left:skip?'39关 · 单击继续':'39关',right:'123 分',hearts:Array(4).fill(full),
        nextAction:skip?'':'下关 · 连点',title:'过关 · +1 分'});
      const hud=returnHud(model,'result',{number:39,clean:true,upgrade:!skip});
      drawHud(ctx,hud,{width,identityRow:true});
      const badge=textAt(ctx,skip?'首过 · 单击继续':'39关 · 双突破');
      assert.ok(bounds(badge).right<bounds(textAt(ctx,model.right)).left);
      textAt(ctx,model.prompt);
      if(!skip) textAt(ctx,width===344?model.nextAction:'下关 连点');
    }
  }
});

test('both comparison gestures, original contact and decision fit the narrow help header',()=>{
  for(const width of [258,302,344]) for(const metrics of [false,true]) {
    for(const helpSingleHint of ['单击继续 · 双击看示范','单击继续 · 双击看原局']) {
      const ctx=recordingContext({metrics});
      const model=data({playerNickname:'名字很长很长的镜腿玩家',helpSingleHint,
        left:'原局第12下没生效',title:'示范在这里点第 3 下',prompt:'刚才右边是月亮，音符亮了就敲'});
      drawHud(ctx,model,{width,identityRow:true,help:true});
      for(const label of [helpSingleHint,model.left,model.title,model.prompt,'长按回开始页']) {
        const box=bounds(textAt(ctx,label));
        assert.ok(box.left>=0 && box.right<=width);
      }
    }
  }
});

test('the single action and compact result stay above the board on narrow and full glasses canvases',()=>{
  for(const metrics of [false,true]) for(const [width,height] of [[196,112],[304,128],[360,148]]) {
    const {top,left,scale}=playLayout(width,height);
    assert.ok(left>=8 && left+344*scale<=width-8 && top+91*scale<=height);
    const ctx=recordingContext({metrics});
    drawPlayHint(ctx,'看布边，双箭头亮就抽',width,top,false);
    assert.equal(texts(ctx).length,1);
    const result=recordingContext({metrics});
    drawRoundResult(result,'第21关 · 精准章 1/19 · +1 分','西瓜没吃上，倒戴上了！','下关 · 抽布也等双箭头',width,top);
    const [a,b,detail]=texts(result).map(bounds);
    assert.ok(a.right<b.left && b.bottom<detail.top);
    for(const box of [...texts(ctx),...texts(result)].map(bounds)) {
      assert.ok(box.left>=7 && box.right<=width-7 && box.top>=0 && box.bottom<top);
    }
  }
});

test('campaign captions use the play baseline and leave room for the seal and available controls',()=>{
  for(const metrics of [false,true]) for(const [width,height] of [[196,112],[304,128],[360,148]]) {
    const {top}=playLayout(width,height);
    for(const [mark,line,controls] of [
      [null,'客户：运费按地球算。',''],
      ['star','5连过 · 小幽灵叫了辆跑车。',''],
      ['miss','刚才第三把有影，见黑影就点','最后一命 · 单击重试 · 双击复盘'],
      [null,'想拿精准章 · 再晚一点，等黑星再寄','已过关 · 单击继续'],
    ]) {
      const ctx=recordingContext({metrics});
      drawCampaignResult(ctx,mark,line,controls,width,top);
      const lines=texts(ctx);
      assert.equal(lines.length,controls?2:1);
      assert.equal(lines.at(-1).y,top-15);
      if(controls) assert.ok(bounds(lines[0]).bottom<bounds(lines[1]).top);
      for(const b of lines.map(bounds)) assert.ok(b.left>=7 && b.right<=width-7 && b.top>=0 && b.bottom<top);
    }
  }
});

test('four compact hearts fit in 42 by 8 pixels and keep retry text clear',()=>{
  for (const [width,height] of [[196,112],[304,128],[360,148]]) {
    for (let lives=0;lives<=4;lives++) {
      const ctx=recordingContext();
      const controlsRight=drawLifeHearts(ctx,lives,4,width);
      const pixels=ctx.calls.filter(call=>call.type==='fillRect');
      const left=width-8-42;
      assert.equal(controlsRight,left-6);
      for (let i=0;i<4;i++) {
        const heart=pixels.filter(p=>p.x>=left+11*i && p.x<left+11*i+9);
        assert.ok(heart.some(p=>p.y===3));
        assert.ok(heart.some(p=>p.y===10));
        assert.ok(heart.every(p=>p.y>=3 && p.y<=10 && p.width===1 && p.height===1));
        assert.ok(heart.every(p=>p.color===(i<lives?'#ffffff':'#8c8c8c')));
        assert.equal(heart.some(p=>p.x===left+11*i+4 && p.y===6),i<lives);
      }
      const {top}=playLayout(width,height);
      const retry='最后一命 · 单击重试 · 双击复盘';
      drawCampaignResult(ctx,'miss','等白框亮了再点',retry,width,top,controlsRight);
      const [controls,caption]=texts(ctx);
      assert.ok(bounds(controls).top>=11 || bounds(controls).right<=controlsRight);
      assert.equal(caption.y,top-15);
      assert.match(controls.value,/单击重试/);
      assert.match(controls.value,/双击复盘/);
    }
  }
});

test('a sprint result leaves room for three hearts on a short display', () => {
  const width = 196;
  const { top } = playLayout(width, 112);
  const ctx = recordingContext();
  const controlsRight = drawLifeHearts(ctx, 2, 3, width);
  drawRoundResult(ctx, '剩2命 · 最后一张工单飞走了', '看素材进亮框时单击', '', width, top, controlsRight);
  const [summary, detail] = texts(ctx);
  assert.ok(bounds(summary).top < 11);
  assert.ok(bounds(summary).right <= controlsRight);
  assert.equal(detail.x, width / 2);
});

test('collection impact keeps the lesson nearest the board and separates long records from controls',()=>{
  const controls='单击返回收集 · 长按回看',hint='回转牌一亮就点，往左接第二层';
  for(const [width,height] of [[280,132],[360,148],[448,150]]) {
    const {top}=playLayout(width,height);
    for(const metrics of [false,true]) for(const score of ['2 秒 · 首次纪录','125 秒 · 母舰3艘 · 连续换道12次 · 新纪录 +35秒']) {
      const ctx=recordingContext({metrics});
      drawImpactResult(ctx,score,controls,hint,width,top);
      const rows=texts(ctx);
      assert.deepEqual(rows.map(r=>r.value),[score,controls,hint]);
      const [a,b,c]=rows.map(bounds);
      for(const r of [a,b,c]) {
        assert.ok(r.left>=0 && r.right<=width);
        assert.ok(r.top>=0 && r.bottom<top);
      }
      assert.ok(a.right<b.left || a.bottom<b.top);
      assert.ok(b.bottom<c.top);
    }
  }
});
