import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

function won(id,seed) {
  const {game,tier,duration} = weekOneStages.find(stage => stage.game.id===id);
  const s = createRoundState(game,roundRandom(id,seed),{tier,duration});
  const taps = game.demo(s);
  let at=0, verdict;
  for (const t of taps) {
    at=t;
    updateRound(game,t,s);
    verdict=tapRound(game,t,s) || updateRound(game,t,s).verdict;
  }
  while (!verdict && at<1) {
    at=Math.min(1,at+.01);
    verdict=updateRound(game,at,s).verdict;
  }
  assert.equal(verdict,'win');
  return { game,s,at,taps };
}

function picture({game,s,at},p,hit=true) {
  const marks=[];
  function point(x,y) {
    assert.ok(x>=0 && x<=344 && y>=0 && y<=91, game.id+' '+x+','+y);
  }
  const ctx = {
    beginPath() {}, closePath() {}, fill() {}, stroke() {},
    moveTo(x,y) { point(x,y); marks.push(['move',x,y,this.strokeStyle]); },
    lineTo(x,y) { point(x,y); marks.push(['line',x,y]); },
    arc(x,y,r) { point(x-r,y-r); point(x+r,y+r); marks.push(['circle',x,y,r]); },
    fillRect(x,y,w,h) { point(x,y); point(x+w,y+h); marks.push(['fill',x,y,w,h,this.fillStyle]); },
    strokeRect(x,y,w,h) { point(x,y); point(x+w,y+h); marks.push(['box',x,y,w,h]); },
  };
  if (p===null) game.draw(ctx,at,s);
  else game.outcome(ctx,p,s,hit,at);
  return marks;
}
const has = (marks,...coords) => marks.some(m => coords.every((v,i)=>m[i]===v));

test('the chosen shadow rises under its own umbrella and shows its own pass', () => {
  const slots=new Set();
  for (const seed of [1,2,3]) {
    const round=won('strange-02',seed);
    const x=172;
    slots.add(round.s.target);
    assert.deepEqual(picture(round,0),picture(round,null));
    assert.ok(has(picture(round,1),'fill',x+25,33,20,18));
    assert.ok(!has(picture(round,1,false),'fill',x+25,33,20,18));
  }
  assert.equal(slots.size,3);
});

test('matching disks stick together, mismatches recoil, including a correct untouched vote', () => {
  const variants=new Set();
  for (const seed of [1,2,3,4]) {
    const round=won('strange-12',seed);
    const same=round.s.truth;
    variants.add([same,round.taps.length].join('/'));
    assert.deepEqual(picture(round,0),picture(round,null));
    const end=picture(round,1);
    assert.ok(has(end,'move',same?111:79,10)); // left disk edge
    assert.ok(has(end,'move',same?173:205,10)); // right disk edge
    assert.ok(has(end,'move',same?172:174,same?91:20));
  }
  assert.equal(variants.size,4);
});

test('the last repair leads the lamp celebration even after the scanner advances', () => {
  const starts=new Set();
  for (let seed=1;seed<=12;seed++) {
    const round=won('iq-02',seed);
    const {open,size,answer}=round.s;
    const last=Math.floor((round.taps.at(-1)-open)/(1-open)*size);
    starts.add(last);
    // Simulate a late result frame. The cursor would now be on the right.
    round.at=1;
    assert.ok(has(picture(round,.1),'box',100+85*last-29,29,58,36));
    const first=picture(round,.32);
    const end=picture(round,1);
    for (let i=0;i<size;i++) {
      const x=100+85*i;
      assert.equal(has(first,'circle',x,43,answer[i]?6:12),i!==last);
      assert.ok(has(end,'circle',x,12,8)); // all originals have gone dark
      assert.ok(has(end,'circle',x,43,answer[i]?6:12));
    }
  }
  assert.equal(starts.size,3);
});

test('the three endings stay on the glasses canvas and never change the round', () => {
  for (const id of ['strange-02','strange-12','iq-02']) for (const seed of [1,2,3,4]) {
    const round=won(id,seed);
    const before=structuredClone(round.s);
    for (let i=0;i<=60;i++) picture(round,i/60);
    assert.deepEqual(round.s,before);
  }
});

test('a lamp fixed just before the scanner moves takes credit even on a slow frame', () => {
  const {game,tier,duration}=weekOneStages[17];
  for (let seed=0;seed<128;seed++) {
    const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration});
    const taps=game.demo(s);
    if (taps.length!==1 || s.answer[0]===s.expected[0]) continue;
    const edge=s.open+(1-s.open)/s.size;
    tapRound(game,edge-0.001,s);
    assert.equal(s.solvedAt,edge-0.001);
    updateRound(game,edge+0.02,s);
    assert.equal(updateRound(game,edge+0.12,s).verdict,'win');
    assert.ok(has(picture({game,s,at:edge+0.12},0.1),'box',71,29,58,36));
    return;
  }
  assert.fail('expected a first-lamp repair');
});
