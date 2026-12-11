import assert from 'node:assert/strict';
import test from 'node:test';
import { drawRound, tapRound, updateRound } from '../pages/index/round-runtime.js';

test('endless rounds keep receiving elapsed time and taps past the ordinary time limit', () => {
  const state = { turns: 0 }, steps = [];
  const game = {
    endless: true,
    step(progress, current) { assert.equal(current, state); steps.push(progress); return null; },
    tap(progress, current) { assert.equal(progress, 125.5); current.turns++; return null; },
    timeout() { assert.fail('endless rounds do not settle by elapsed time'); },
  };
  for (const progress of [1, 2.5, 125.5]) assert.equal(updateRound(game, progress, state).verdict, null);
  assert.deepEqual(steps, [1, 2.5, 125.5]);
  assert.equal(tapRound(game, 125.5, state), null);
  assert.equal(state.turns, 1);
  assert.equal(updateRound({ ...game, step: () => 'lose' }, 126, state).verdict, 'lose', 'a real gameplay failure still ends an endless attempt');
});

test('endless drawing passes unbounded time without a time bar while ordinary rounds retain expiry', () => {
  const frames = [], rectangles = [];
  const ctx = { fillRect: (...args) => rectangles.push(args) };
  const game = { endless: true, draw(_ctx, progress) { frames.push(progress); } };
  drawRound(ctx, game, 125.5, {});
  assert.deepEqual(frames, [125.5]);
  assert.deepEqual(rectangles, []);
  const ordinary = { ...game, endless: false, timeout: () => true,
    step() { assert.fail('an expired ordinary round no longer steps'); },
    tap() { assert.fail('a late tap must retain the ordinary timeout verdict'); } };
  assert.equal(updateRound(ordinary, 1.2, {}).verdict, 'win');
  assert.equal(tapRound(ordinary, 1.2, {}), 'win');
  drawRound(ctx, ordinary, 1.2, {});
  assert.deepEqual(frames, [125.5, 1]);
  assert.ok(rectangles.some(([x, y, width]) => x === 22 && y === 87 && width === 300), 'ordinary rounds still draw their time bar');
});

test('a stable solution needs a continuous confirmation and a new tap cancels the hold', () => {
  const game = { solved: (_, s) => s.correct, tap: (_, s) => { s.correct = !s.correct; }, timeout: s => s.correct };
  const state = { duration: 5000, correct: true };
  const verdict = p => updateRound(game, p, state).verdict;
  assert.equal(verdict(0.1), null);
  assert.equal(verdict(0.16), null);
  tapRound(game, 0.164, state);
  tapRound(game, 0.166, state);
  assert.equal(verdict(0.17), null);
  assert.equal(verdict(0.23), null);
  assert.equal(verdict(0.25), 'win');
  assert.equal(verdict(1), 'win');
});

test('the native clock stays centered and ignores taps and guidance', () => {
  const paint = (p, view) => {
    const rects = [];
    drawRound({ fillRect: (...args) => rects.push(args) }, { draw() {} }, p, { duration: 5000 }, { ...view,quietTimer:true,centerTimer:true });
    for (const [x,y,w,h] of rects) assert.ok(x >= 0 && y >= 82 && x+w <= 344 && y+h <= 91);
    return rects;
  };
  const guide = { at: 0.5 };
  assert.deepEqual(paint(0,{cue:.25}),[[134,86,76,2]]);
  assert.deepEqual(paint(.5,{guide}),[[97,86,150,2]]);
  for(let i=0;i<=100;i++) {
    const p=i/100,plain=paint(p,{});
    assert.deepEqual(paint(p,{guide,tappedAt:p,ignored:true}),plain);
    if(i===100) assert.deepEqual(plain,[]);
    else assert.equal(plain[0][0]+plain[0][2]/2,172);
  }
});

test('hands-off confirmation replaces the tap target, closes symmetrically and respects reduced motion', () => {
  const game = { draw() {}, solved: () => true };
  function strip(p, solvedAt, reducedMotion=false) {
    const marks=[];
    drawRound({fillRect:(...r)=>marks.push(r)},game,p,{duration:5000,solvedAt},
      {guide:{at:0.99},reducedMotion});
    for (const [x,y,w,h] of marks) assert.ok(x>=0 && x+w<=344 && y>=82 && y+h<=91);
    return marks;
  }
  const first=strip(0.1,0.1), mid=strip(0.135,0.1), last=strip(0.17,0.1);
  assert.ok(first[2][2]<mid[2][2] && mid[2][2]<last[2][2]);
  for (const marks of [first,mid,last]) {
    assert.equal(marks[2][2],marks[3][2]);
    assert.equal(marks[3][0]+marks[3][2],322);
  }
  assert.deepEqual(strip(0.1,0.1,true),last);
  assert.deepEqual(strip(1,0.99),last);
  assert.notDeepEqual(strip(0.13,null),mid);
});

test('watching a final action removes stale coaching and the clock together, preserving the object hint',()=>{
  const marks=[],views=[];
  const ctx={fillRect:(...r)=>marks.push(r)};
  const game={
    id:'watch',handsOff:(_p,s)=>s.done,
    draw(_ctx,_p,_s,view){views.push(view);return '等落稳'}
  };
  const guide={at:.75}, view={guide,quietTimer:true,centerTimer:true,coaching:true,focusAt:.75};
  assert.equal(drawRound(ctx,game,.5,{done:true},view),'等落稳');
  assert.deepEqual(marks,[]);
  assert.equal(views[0].guide,null);
  assert.equal(views[0].coaching,false);
  assert.equal(views[0].focusAt,null);
  drawRound(ctx,game,.5,{done:false},view);
  assert.equal(views[1].guide,guide);
  assert.deepEqual(marks.pop(),[97,86,150,2]);
  drawRound(ctx,game,0,{done:true},{...view,cue:.5});
  assert.deepEqual(marks.pop(),[97,86,150,2]);
});
