import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {confirmMs,createRoundState,playTap,tapRound,updateRound} from '../pages/index/round-runtime.js';

test('on all five confirmation boards the same instant wins whether a frame or a tap arrives first',()=>{
  const stages=campaignStages.filter(({game})=>game.solved);
  assert.deepEqual(stages.map(({game})=>game.id),['strange-12','reality-01','reality-03','scifi-04','iq-02']);
  for(const {game,tier,duration} of stages) {
    const s=createRoundState(game,roundRandom(game.id,1),{tier,duration});
    for(const p of game.demo(s)) tapRound(game,p,s);
    assert.ok(s.solvedAt!=null,game.id);
    for(const ms of [confirmMs,confirmMs+5,confirmMs+80]) {
      const p=s.solvedAt+ms/duration;
      const frame=structuredClone(s), press=structuredClone(s);
      assert.equal(updateRound(game,p,frame).verdict,'win',game.id);
      assert.equal(playTap(game,p,press,null).verdict,'win',game.id);
      assert.deepEqual(press,frame);
      assert.ok(game.perfect(p,press));
    }
    const before=s.solvedAt+(confirmMs-.01)/duration;
    assert.equal(updateRound(game,before,s).verdict,null);
    assert.notEqual(tapRound(game,before,s),'win');
    assert.equal(s.solvedAt,null,game.id);
  }
});

test('an untouched answer also survives a late press and a shorter deadline still wins',()=>{
  const {game,tier,duration}=campaignStages[6];
  const s=createRoundState(game,roundRandom(game.id,1),{tier,duration});
  s.right=(s.left+1)%4;
  s.truth=s.decision=false;
  for(const at of [.7,.99]) {
    const copy=structuredClone(s);
    assert.equal(updateRound(game,at,copy).verdict,null);
    assert.equal(copy.solvedAt,at);
    const before=structuredClone(copy);
    assert.equal(tapRound(game,Math.min(1,at+confirmMs/duration),copy),'win');
    assert.deepEqual(copy,before);
  }
});
