import assert from 'node:assert/strict';
import test from 'node:test';
import { drawMinigameGallery, drawCollectionReward } from '../pages/index/minigame-gallery.js';

function canvas() {
  const strings = [];
  const ctx = new Proxy({}, { get(target, key) {
    if (key === 'fillText') return value => strings.push(value);
    return target[key] ?? (() => {});
  } });
  return { ctx, strings };
}

test('the collection shows a real zero-floor record and keeps player data unchanged', () => {
  const entries = [{ id: 'endless-descent', title: '是码鸭就下100层', bestScore: 0, scoreUnit: '层' }];
  const before = structuredClone(entries);
  const { ctx, strings } = canvas();
  drawMinigameGallery(ctx, entries);
  assert.ok(strings.includes('是码鸭就下100层'));
  assert.ok(strings.includes('最高纪录 0 层'));
  assert.ok(strings.includes('1/1'));
  assert.deepEqual(entries, before);
});

test('only the selected registered game is displayed and empty collections stay empty', () => {
  const { ctx, strings } = canvas();
  drawMinigameGallery(ctx, [], 0);
  assert.ok(strings.includes('还没有收集到小游戏'));
  strings.length = 0;
  drawMinigameGallery(ctx, [
    { id: 'endless-descent', title: '是码鸭就下100层', bestScore: 40 },
    { id: 'test-next-game', title: '另一个小游戏', bestScore: 12, scoreUnit: '分' },
  ], 1);
  assert.ok(strings.includes('另一个小游戏'));
  assert.ok(strings.includes('最高纪录 12 分'));
  assert.ok(strings.includes('2/2'));
  assert.ok(!strings.includes('是码鸭就下100层'));
});

test('the collection reward names the collected game without changing its record', () => {
  const entry = { id: 'endless-descent', title: '是码鸭就下100层', bestScore: 0 };
  const before = structuredClone(entry);
  for (const time of [0, 300, 1200]) {
    const { ctx, strings } = canvas();
    drawCollectionReward(ctx, entry, time);
    assert.ok(strings.includes('收集成功'));
    assert.ok(strings.includes(entry.title));
  }
  assert.deepEqual(entry, before);
});

test('both tickets receive one visible punch and settle on a static frame',()=>{
  function frame(id,ms) {
    const marks=[];
    const ctx=new Proxy({}, {get:(o,k)=>o[k] ?? ((...args)=>marks.push([k,...args]))});
    drawCollectionReward(ctx,{id,title:'小游戏'},ms);
    return marks;
  }
  for(const id of ['endless-descent','endless-flight']) {
    const punched=marks=>marks.filter(([op,x,,w,h])=>op==='fillRect' && x===274 && w===36 && h===28).length;
    assert.equal(punched(frame(id,250)),0);
    assert.equal(punched(frame(id,510)),1);
    assert.equal(punched(frame(id,600)),1);
    assert.deepEqual(frame(id,600),frame(id,60000));
  }
});
