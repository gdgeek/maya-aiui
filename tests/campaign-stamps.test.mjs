import assert from 'node:assert/strict';
import test from 'node:test';
import { drawCampaignStamps } from '../pages/index/campaign-stamps.js';

function render(week, marks, elapsed, recap) {
  const boxes = [];
  const labels = [], pixels = new Uint8Array(344 * 91);
  let depth = 0;
  drawCampaignStamps({
    save() { depth++; }, restore() { depth--; },
    fillText(text, x, y) {
      const size = parseInt(this.font, 10);
      const width = Array.from(text).reduce((n, c) => n + (/^[ -~]$/.test(c) ? 0.62 : 1) * size, 0);
      const left = this.textAlign === 'center' ? x - width / 2 : x;
      assert.ok(left >= 0 && left + width <= 344 && y >= size / 2 && y + size / 2 <= 91, text);
      const box = { left, right:left + width, top:y - size/2, bottom:y + size/2 };
      assert.ok(box.left > 6 && box.right < 338 && box.top > 5 && box.bottom < 86, text);
      for (const other of boxes) {
        assert.ok(other.right + 2 <= box.left || box.right + 2 <= other.left ||
          other.bottom + 2 <= box.top || box.bottom + 2 <= other.top, text);
      }
      boxes.push(box);
      labels.push(text);
    },
    fillRect(x, y, w, h) {
      assert.ok([x,y,w,h].every(Number.isInteger));
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= 344 && y+h <= 91);
      const shade = parseInt(this.fillStyle.slice(1,3), 16);
      for (let j=y; j<y+h; j++) pixels.fill(shade, j*344+x, j*344+x+w);
    },
  }, week, marks, elapsed, recap);
  for (const box of boxes) {
    for (let y = Math.floor(box.top); y < box.bottom; y++) {
      for (let x = Math.floor(box.left); x < box.right; x++) assert.equal(pixels[y*344+x], 0, 'text overlaps a mark');
    }
  }
  assert.equal(depth, 0);
  return { labels, pixels };
}

const marks = Array.from({length:19}, (_,i) => Object.freeze({
  number:i+1, earned:true, precision:i%3===0, perfect:i===0,
}));

test('week ticket distinguishes a filled diamond, a check and the first hollow upgrade', () => {
  const { labels, pixels } = render(1, marks, 500);
  assert.deepEqual(labels.slice(0,3), ['第一周','通过 19/19','精准 1/7']);
  assert.match(labels[3], /第 4 关/);
  const at = (x,y) => pixels[y*344+x];
  assert.equal(at(98,45),255);
  assert.ok(at(110,48)>0);
  assert.equal(at(136,45),0);
  assert.ok(at(132,45)>0 && at(136,54)>0);
});

test('night market keeps global numbers, never awards missing stages and celebrates a full sheet', () => {
  const full = marks.map((_,i) => ({number:i+21,earned:true,precision:true,perfect:true}));
  assert.match(render(2,full).labels[3], /集齐/);
  full[18].perfect = false;
  full[0].earned = false;
  const { labels } = render(2,full);
  assert.deepEqual(labels.slice(0,3), ['第二周','通过 18/19','精准 17/19']);
  assert.match(labels[3], /第 39 关/);
});

test('postmark lands once, stays in bounds and never hides the result', () => {
  const start = render(1, marks, 0), landed = render(1,marks,460);
  for (const time of [-1,90,179,180,250,459,NaN]) {
    assert.deepEqual(render(1,marks,time).labels,start.labels);
  }
  assert.notDeepEqual(start.pixels,landed.pixels);
  assert.notDeepEqual(render(1,marks,200).pixels,landed.pixels);
  assert.deepEqual(render(1,marks,9000),landed);
});

test('personal ticket fits the longest tip and a long comeback, with the right target underlined', () => {
  const sheet = marks.map((_,i) => ({number:i+21,earned:true,precision:true,perfect:i<18}));
  const tip = '等到拍面变白亮黑星再拍下';
  assert.equal(tip.length,12);
  const recap = {firstTry:18,comeback:{number:39,misses:123},focus:39,tip};
  for (const elapsed of [0,180,459,460]) {
    const {labels,pixels} = render(2,sheet,elapsed,recap);
    assert.deepEqual(labels,['第二周','通过 19/19','精准 18/19','18关一遍过','第39关重试99+次拿下','39关 '+tip]);
    assert.equal(pixels[41*344+319],255);
    assert.equal(pixels[41*344+94],0);
  }
});

test('a full personal ticket crowns all precision marks without inventing a comeback', () => {
  const sheet = marks.map(mark => ({...mark,perfect:mark.precision}));
  const {labels,pixels} = render(1,sheet,460,{firstTry:19,comeback:null,focus:null,tip:''});
  assert.deepEqual(labels,['第一周','通过 19/19','精准 7/7','19关一遍过','本周精准章集齐啦！']);
  assert.equal(pixels[78*344+101],255);
  assert.equal(pixels[67*344+101],255);
});

test('an unrelated tip is never attached to another stage', () => {
  const {labels} = render(1,marks,460,{firstTry:8,comeback:{number:7,misses:3},focus:7,tip:'另一关'});
  assert.deepEqual(labels.slice(-2),['第7关重试3次拿下','4关 下次试试精准过关']);
});
