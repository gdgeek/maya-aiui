import assert from 'node:assert/strict';
import test from 'node:test';
import { drawRound } from '../preview/timing-overlay.js';

function frame(at, progress, options = {}) {
  const marks = [];
  const ctx = { fillRect(x,y,w,h) {
    assert.ok(x >= 0 && y >= 82 && x+w <= 344 && y+h <= 91, [x,y,w,h].join(','));
    marks.push({ x,y,w,h,color:this.fillStyle });
  }};
  drawRound(ctx,{draw(){}},progress,{duration:6000},
    {guide:Object.freeze({at}), ...options});
  return marks;
}

const corners = marks => marks.filter(m => m.w===4 && m.h===2 && [82,89].includes(m.y));

test('the single diamond stays put while the four marks converge without covering the timer edge', () => {
  let last = Infinity;
  for (const ms of [1500,750,600,450,300,150,0]) {
    const progress = 0.5-ms/6000;
    const marks = frame(0.5,progress);
    assert.deepEqual(frame(0.5,progress),marks,'redrawing a paused frame must be stable');
    assert.equal(marks.filter(m=>m.x===168 && m.y===86 && m.w===9 && m.color==='#ffffff').length,1);
    const brackets = corners(marks);
    assert.equal(brackets.length,4);
    const gap = brackets[1].x-172;
    assert.equal(172-(brackets[0].x+3),gap);
    assert.ok(gap>=7 && gap<=last);
    last = gap;
  }
  assert.equal(last,7);
});

test('the approach uses real retry time, stays hidden during preparation and disappears on a wait or miss', () => {
  assert.deepEqual(corners(frame(0.5,0.45)),corners(frame(0.5,0.475,{duration:12000})));
  assert.deepEqual(frame(0.03,0,{cue:0.9}),frame(null,0,{cue:0.9}));
  assert.deepEqual(corners(frame(null,0.2)),[]);
  assert.deepEqual(corners(frame(0.5,0.51)),[]);
  for (const at of [0,0.001,0.999,1]) {
    assert.equal(corners(frame(at,at)).length,4);
    frame(at,0,{cue:0});
  }
});

test('observation masks the diamond until reveal, then inward arrows keep its center fixed',()=>{
  const game={id:'iq-04',draw(){}}, state={checkAt:.4,duration:6000};
  const guide={at:.6,until:.62};
  function strip(p,shown) {
    const marks=[];
    drawRound({fillRect(...rect){marks.push([this.fillStyle,...rect]);}},game,p,state,{guide:shown});
    return marks;
  }
  assert.deepEqual(strip(.399,guide),strip(.399,null));
  assert.notDeepEqual(strip(.4,guide),strip(.4,null));
  for (const p of [.6,.61,.62]) {
    const marks=strip(p,guide);
    for (const [x,width] of [[138,9],[133,3],[149,3]]) {
      assert.ok(marks.some(([color,left,y,w,h])=>color==='#ffffff' && left===x && y===86 && w===width && h===1));
    }
  }
  assert.deepEqual(strip(.621,guide),strip(.621,null));
});
