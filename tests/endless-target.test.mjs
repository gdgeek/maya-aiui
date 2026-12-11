import test from 'node:test';
import assert from 'node:assert/strict';
import { endlessDescent } from '../pages/index/endless-descent.js';
import { endlessFlight } from '../pages/index/endless-flight.js';
import { advanceChase, chaseTick, chaseLabel, endlessTarget, endlessComparison } from '../pages/index/endless-target.js';

const mine = 'endless-descent', flight = 'endless-flight';

test('opening goals stay short, then lead into ten-floor and fifteen-second intervals', () => {
  for (const [id,score,next] of [[mine,0,2],[mine,2,5],[mine,5,10],[mine,99,100],[mine,100,110],
    [flight,0,5],[flight,5,10],[flight,10,20],[flight,20,30],[flight,30,45],[flight,119,120]]) {
    const unit = id === mine ? '层' : '秒';
    assert.ok(endlessTarget(id,score,null).includes(next+unit));
    assert.equal(endlessTarget(id,score,900),endlessTarget(id,score,null));
  }
});

test('nearby personal records take priority through the tie, break and next landmark', () => {
  assert.equal(endlessTarget(mine,10,null),'10层达成 · 下一站 20层');
  assert.equal(endlessTarget(flight,15,null),'距20秒还差5秒');
  assert.equal(endlessTarget(mine,7,9),'还差2层追平纪录');
  assert.equal(endlessTarget(mine,9,9),'已追平 · 再1层破纪录');
  assert.equal(endlessTarget(mine,10,9),'新纪录！10层');
  assert.equal(endlessTarget(mine,11,9),'新高 · 再9层到20层');
  assert.equal(endlessTarget(flight,0,0),'再1秒破纪录');
  assert.equal(endlessComparison(flight,0,null),'首次纪录');
  assert.equal(endlessComparison(flight,0,0),'追平纪录');
  assert.equal(endlessComparison(flight,1,0),'新纪录 +1秒');
  assert.equal(endlessComparison(mine,8,12),'差4层追平');
});

test('the flag agrees with the next attainable goal on every floor and second',()=>{
  for(const [id,marks] of [[mine,[2,5,10,20,30,40,50,60,70,80,90,100,110]],
    [flight,[5,10,20,30,45,60,75,90,105,120]]]) {
    for(const best of [null,0,1,2,3,5,9,10,13,19,20,34,99,100,500]) {
      let chase=null;
      for(let score=0;score<=100;score++) {
        const tick=score*120;
        const next=advanceChase(chase,id,score,best,tick);
        const mark=marks.find(n=>n>score);
        const target=best===score?score+1:best>score?Math.min(mark,best):mark;
        const event=score===0?null:best===score?'tie':best!=null && best+1===score?'record':
          marks.includes(score)?'landmark':null;
        assert.equal(next.target,target);
        assert.equal(next.event,event);
        assert.equal(next.record,best!=null && score>best);
        assert.ok(next.start<=score && score<next.target);
        assert.equal(next.at,tick);
        assert.equal(chaseLabel(next),endlessTarget(id,score,best));
        assert.equal(advanceChase(next,id,score,best,tick+100),next,'redraw never restarts an accent');
        chase=next;
      }
    }
  }
});

test('a tie, a record and the next milestone each have one moment even when goals coincide',()=>{
  let c=advanceChase(null,mine,8,9,0);
  c=advanceChase(c,mine,9,9,200);
  assert.deepEqual([c.kind,c.event,c.start,c.target],['break','tie',9,10]);
  c=advanceChase(c,mine,10,9,312);
  assert.deepEqual([c.kind,c.event,c.start,c.target],['landmark','record',10,20]);
  c=advanceChase(c,mine,20,9,2000);
  assert.equal(c.event,'landmark');
  assert.equal(chaseLabel(c),'20层达成 · 下一站 30层');
  assert.ok(c.record);
  const first=advanceChase(null,flight,0,null,0);
  assert.equal(advanceChase(first,flight,1,null,120).event,null);
  const zero=advanceChase(null,flight,0,0,0);
  assert.equal(advanceChase(zero,flight,1,0,120).event,'record');
});

test('a synced best or account change replaces the flag without celebrating a storage update',()=>{
  let c=advanceChase(null,flight,7,7,840);
  c=advanceChase(c,flight,8,7,960);
  assert.equal(c.event,'record');
  for(const [best,kind] of [[9,'tie'],[8,'break'],[null,'landmark']]) {
    c=advanceChase(c,flight,8,best,980);
    assert.equal(c.event,null);
    assert.equal(c.record,false);
    assert.equal(c.kind,kind);
    assert.equal(c.best,best);
  }
  assert.equal(advanceChase(c,flight,-1,null,1000),null);
});

test('a delayed frame sees the same age of the first tie as a smooth run',()=>{
  for(const game of [endlessDescent,endlessFlight]) {
    function run(stride) {
      const s=game.create(()=>.2,{duration:1000});
      let c=advanceChase(null,game.id,0,1,0);
      for(let tick=stride;tick<=150;tick+=stride) {
        game.step(tick/120,s);
        c=advanceChase(c,game.id,s.floor??s.seconds,1,chaseTick(game.id,s));
      }
      assert.equal(c.event,'tie');
      assert.ok(c.at>0 && c.at<s.tick);
      return c;
    }
    assert.deepEqual(run(25),run(1));
  }
});
