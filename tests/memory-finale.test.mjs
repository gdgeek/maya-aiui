import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,playTap} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {campaignWinLine} from '../pages/index/campaign-handoff.js';

function run(n,seed) {
  const {game:g,tier,duration}=campaignStages[n-1];
  const s=createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
  const cues=createArcadeCues(g);
  return {g,s,frame:p=>cues.update(p,s),tap:p=>cues.tap(p,s,playTap(g,p,s).verdict)};
}

test('both reading beats and the reveal sound identical for every badge, including a skipped turn',()=>{
  const cast=new Set();
  for(let seed=0;seed<128;seed++) {
    const {g,s,frame}=run(17,seed);
    const kind=g.replayVariant(s);
    cast.add(kind);
    assert.match(campaignWinLine(g,s,false),{same:/本鸭/,swap:/贴反/,left:/左边/,right:/右边/}[kind]);
    assert.deepEqual([0,s.reveal*.49,s.reveal/2,s.reveal,s.checkAt,s.checkAt].map(frame),
      ['tap',null,'tap',null,'click',null]);
    const late=run(17,seed);
    assert.equal(late.frame(s.checkAt),'click');
    assert.equal(late.frame(s.checkAt),null);
  }
  assert.equal(cast.size,4);
});

test('lamp notes follow real repairs, without replaying a covered row or rewarding repeated toggles',()=>{
  for(let seed=0;seed<128;seed++) {
    const {g,s,frame,tap}=run(18,seed);
    const [first,second]=g.demo(s);
    assert.equal(tap(.01),null);
    assert.equal(tap(first),second?'step1':'step2');
    assert.equal(frame(first),null);
    assert.doesNotMatch(tap(first+.015)||'',/step/);
    assert.doesNotMatch(tap(first+.035)||'',/step/);
    if(second) assert.equal(tap(second),'step2');
    assert.match(campaignWinLine(g,s,true),second?/乐队/:/独奏/);
    assert.match(campaignWinLine(g,s,false),/咖啡/);
  }
});

test('the crown fans and headphones belong to the precise ending',()=>{
  for(const [n,text] of [[16,/粉丝/],[19,/耳机/]]) {
    const {g,s}=run(n,0);
    assert.match(campaignWinLine(g,s,false),n===16?/胡子/:/踩拍/);
    assert.match(campaignWinLine(g,s,true),text);
  }
});
