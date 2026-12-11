import assert from 'node:assert/strict';
import test from 'node:test';
import { artC } from '../pages/index/campaign-art-c.js';

// Compare translated drawing commands, including brightness. A brighter or
// earlier moving prop could be mistaken for the first beat of the puzzle.
function frame(rule,t) {
  const marks = [];
  let points;
  function mark(kind,ink,width,coords) {
    for (const [x,y] of coords) {
      assert.ok(x >= width/2 && x <= 344-width/2);
      assert.ok(y >= width/2 && y <= 82-width/2, 'leave the bottom strip clear');
    }
    marks.push({kind,ink,width,coords});
  }
  rule.prepare({
    beginPath() { points = []; }, closePath() {},
    moveTo(x,y) { points.push([x,y]); }, lineTo(x,y) { points.push([x,y]); },
    arc(x,y,r) { points.push([x-r,y-r],[x+r,y+r]); },
    stroke() { mark('stroke',this.strokeStyle,this.lineWidth,points); },
    fill() { mark('fill',this.fillStyle,0,points); },
    strokeRect(x,y,w,h) { mark('box',this.strokeStyle,this.lineWidth,[[x,y],[x+w,y+h]]); },
    fillRect(x,y,w,h) { mark('rect',this.fillStyle,0,[[x,y],[x+w,y+h]]); },
  },t);
  return marks;
}

const slots = {
  'iq-01': [[100,185,270],34],
  'iq-02': [[100,185,270],34],
  'iq-04': [[147,197],21,20], // Compare the two insignia below the lanyard clip.
};

test('each memory cue starts complete, moves and keeps all possible answers visually equal', () => {
  const first = new Set();
  for (const [id,[centers,radius,top=0]] of Object.entries(slots)) {
    const rule = artC[id];
    const start = frame(rule,0);
    first.add(JSON.stringify(start));
    assert.notDeepEqual(frame(rule,.5),start,id);
    for (let i=0;i<=20;i++) {
      const marks = frame(rule,i/20);
      const props = centers.map(center => marks
        .filter(m => m.coords.every(([x,y]) => Math.abs(x-center)<=radius && y>=top))
        .map(m => ({...m,coords:m.coords.map(([x,y]) => [x-center,y])})));
      assert.ok(props[0].length>=3,id);
      for (const prop of props.slice(1)) assert.deepEqual(prop,props[0],id);
    }
  }
  const bell=artC['iq-03'];
  first.add(JSON.stringify(frame(bell,0)));
  assert.notDeepEqual(frame(bell,.5),frame(bell,0));
  assert.equal(first.size,4);
});
