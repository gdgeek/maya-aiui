import test from 'node:test';
import assert from 'node:assert/strict';
import { drawHud } from '../pages/index/hud.js';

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
