import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

const stage = id => weekOneStages.find(({game})=>game.id===id);
function make(id,seed,game=stage(id).game) {
  const {tier,duration}=stage(id);
  return createRoundState(game,roundRandom(id,seed),{tier,duration,difficulty:tier/2});
}
function trace(game,s,p) {
  const calls=[];
  const ctx=new Proxy({}, {
    get:(_,key)=>(...args)=>calls.push([key,...args]),
    set:(_,key,value)=>{ calls.push([key,value]); return true; },
  });
  game.draw(ctx,p,s);
  return calls;
}
function hasBeat(id,calls,cell) {
  if (id==='iq-01') {
    const x=100+85*cell;
    return calls.some(([op,a,b])=>op==='moveTo' && a===x-9 && b===38);
  }
  return calls.some(([op,a,b,r])=>op==='arc' && a===170 && b===13 && r===2);
}

for (const id of ['iq-01','iq-03']) {
  const {game}=stage(id);
  test(id+' shows the same centered beat on every choice without consulting the answer',()=>{
    const s=make(id,3), count=id==='iq-01'?3:4;
    const width=(1-s.open)/count;
    assert.ok(width*s.duration*.4>=350);
    for (let cell=0;cell<count;cell++) {
      if (id==='iq-03') s.completed=Math.floor(cell/2);
      const other=structuredClone(s);
      if (id==='iq-01') {
        other.target=(s.target+1)%3;
        other.targets=[other.target];
      } else other.expected=s.expected.map(v=>1-v);
      for (const offset of [-.4,-.201,-.2,0,.2,.201,.4]) {
        const p=s.open+(cell+.5+offset)*width;
        const calls=trace(game,s,p);
        assert.equal(hasBeat(id,calls,cell),Math.abs(offset)<=.2);
        assert.deepEqual(trace(game,other,p),calls);
      }
    }
  });

  test(id+' grades actual taps on either side of each beat without narrowing ordinary success',()=>{
    for (let seed=0;seed<32;seed++) {
      const initial=make(id,seed), taps=game.demo(initial);
      const width=(1-initial.open)/(id==='iq-01'?3:4);
      for (const index of taps.keys()) for (const offset of [-.4,-.201,-.2,0,.2,.201,.4]) {
        const s=structuredClone(initial);
        let verdict;
        for (const [i,at] of taps.entries()) {
          const p=at+(i===index?offset*width:0);
          assert.equal(updateRound(game,p,s).verdict,null);
          verdict=tapRound(game,p,s);
        }
        assert.equal(verdict,'win');
        // Evaluate later, well outside the beat, as a delayed host might.
        assert.equal(game.perfect(1,s),Math.abs(offset)<=.2);
        if (Math.abs(offset)>.2) {
          const review=game.precisionReview(1,s);
          assert.match(review,offset<0?/早/:/晚/);
          if (id==='iq-03') assert.match(review,index===0?/第一声/:/第二声/);
        }
      }
    }
  });
}

test('only the two audible bell strikes are graded, including repeats and reverse melodies',()=>{
  const id='iq-03', {game}=stage(id), tunes=new Set();
  for (let seed=0;seed<64;seed++) {
    const s=make(id,seed), [a,b]=game.demo(s);
    tunes.add(s.expected.join('')+s.reverse);
    assert.equal(tapRound(game,.1,s),null);
    assert.equal(tapRound(game,a,s),null);
    assert.equal(tapRound(game,a+.001,s),null);
    assert.equal(tapRound(game,b,s),'win');
    assert.equal(game.perfect(b,s),true);
  }
  assert.ok(tunes.size>=5);
});

test('one or two exact lamp repairs earn precision; undoing a mistake still wins normally',()=>{
  const id='iq-02', {game}=stage(id), sizes=new Set();
  for (let seed=0;seed<32;seed++) for (const extra of [0,1,2]) {
    const s=make(id,seed), taps=game.demo(s);
    sizes.add(taps.length);
    if (extra===1) tapRound(game,.1,s); // unnecessary press before scanning
    if (extra===2) {
      tapRound(game,taps[0]-.03,s);
      tapRound(game,taps[0]-.02,s);
    }
    for (const p of taps) assert.equal(tapRound(game,p,s),null);
    const end=taps.at(-1)+.06;
    assert.equal(updateRound(game,end,s).verdict,'win');
    assert.equal(game.perfect(end,s),extra===0);
    if (extra) assert.ok(game.precisionReview(end,s).includes('多点了'+extra+'下'));
  }
  assert.deepEqual([...sizes].sort(),[1,2]);
});

test('ranked memory keeps its own inputs, grading and unadorned scanner',()=>{
  for (const id of ['iq-01','iq-02','iq-03']) {
    const st=stage(id), raw=st.chapter.games.find(g=>g.id===id);
    const ranked=sprintGamePresentation(raw,st);
    assert.equal(ranked.tap,raw.tap);
    assert.equal(ranked.perfect,raw.perfect);
    assert.equal(ranked.precisionTip,undefined);
    const s=make(id,3,ranked);
    assert.deepEqual(s,make(id,3,raw));
    assert.equal(s.campaignPrecision,undefined);
    assert.equal(ranked.prompt,ranked.instruction(s));
    for (const p of ranked.demo(s)) {
      if (id!=='iq-02') {
        const cell=Math.floor((p-s.open)/(1-s.open)*(id==='iq-01'?3:4));
        assert.equal(hasBeat(id,trace(ranked,s,p),cell),false);
      }
      tapRound(ranked,p,s);
    }
    for (const key of ['crownBeat','lampTaps','cleanNotes','offBeat']) assert.equal(s[key],undefined);
  }
});
