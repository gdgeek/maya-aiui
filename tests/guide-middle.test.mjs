import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages, campaignDuration } from '../pages/index/catalog.js';
import { middleGuide } from '../pages/index/guide-middle.js';
import { roundRandom } from '../pages/index/round-order.js';
import {
  createRoundState, openingGuide, extendGuide, renewGuide, guideVisible, guideLabel, playTap, updateRound,
} from '../pages/index/round-runtime.js';

function round(n,seed) {
  const stage=campaignStages[n-1], {game,tier,duration,openingLesson}=stage;
  const s=createRoundState(game,roundRandom(game.id,seed),{
    tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed,
  });
  return {game,s,ms:campaignDuration(stage,3)};
}

// Read just the instruction. A wait mentioning a future tap is not an
// invitation to press. Never look ahead at the seed's demonstration times.
const press=/有黑影，点|点一下换|格，点一下|转最后一下|再转一下就停|点一下倒|现在收|点一下，叫醒|睁眼了，再点|点一下启动|变白了，再点|点一下锁住|再点确认|点一下充电|点一下续充|快点续充|快点接通|点停！/;
function follow(n,seed) {
  const {game,s,ms}=round(n,seed);
  const extend=(guide,p)=>extendGuide(game,s,guide,p,3,ms);
  let guide=extend(openingGuide(game,s,3),0), tapped=null, due=null;
  const history=[];
  assert.doesNotMatch(guideLabel(game,s,guide,0,null,true),/菱形|白条/);
  for(let time=seed%90;time<ms+90;time+=90) {
    const p=Math.min(1,time/ms), frame=updateRound(game,p,s);
    if(frame.verdict) return {verdict:frame.verdict,history};
    if(guide && !guideVisible(guide,p,tapped)) {
      guide=extend(guide.repeat?renewGuide(game,s,guide,p):guide.remaining?guide:null,p);
    }
    const label=guideLabel(game,s,guide,p,tapped) || frame.hint;
    if(label!==history.at(-1)?.[1]) history.push([time,label]);
    assert.doesNotMatch(label,/菱形|白条/);
    if(due===time) {
      const action=playTap(game,p,s,guide);
      if(action.verdict) return {verdict:action.verdict,history};
      guide=extend(action.guide,p);
      tapped=p;
      due=null;
    } else if(due==null && press.test(label)) due=time+180;
  }
  return {history};
}

for(let n=6;n<=15;n++) test('retry '+n+' follows visible instructions at 90 ms intervals with a 180 ms response',()=>{
  for(let seed=0;seed<128;seed++) {
    const {verdict,history}=follow(n,seed);
    assert.equal(verdict,'win',JSON.stringify({seed,history}));
  }
});

test('no answer leaks from the umbrella or disk before the comparison is visible',()=>{
  for(let seed=0;seed<64;seed++) {
    const a=round(6,seed), b=round(7,seed);
    assert.equal(middleGuide(a.game,a.s,{},.079,false),'等黑影');
    assert.equal(middleGuide(b.game,b.s,{},b.s.reveal-.001,false),'先认一个，等两张都亮');
  }
  assert.equal(middleGuide({id:'other'},{},null,0,false),'');
});

test('editable answers track actual changes, including a second tap that undoes a repair',()=>{
  for(let seed=0;seed<64;seed++) {
    for(const n of [7,8,9,14]) {
      const {game,s}=round(n,seed), p=n===14?s.gates[0]/3:.29;
      let at=p;
      const prompt=()=>middleGuide(game,s,{},at,false);
      const before=prompt();
      playTap(game,p,s,null);
      const changed=prompt();
      assert.notEqual(changed,before,game.id);
      at+=160/s.duration;
      playTap(game,at,s,null);
      if(n===8) assert.notEqual(prompt(),changed,game.id);
      else assert.equal(prompt(),before,game.id);
    }
  }
});

test('stopping the charge early changes the lesson to resume, then wait for the live ring',()=>{
  for(let seed=0;seed<64;seed++) {
    const {game,s,ms}=round(15,seed);
    let guide=openingGuide(game,s,3);
    const tap=p=>{
      const action=playTap(game,p,s,guide);
      assert.equal(action.verdict,null);
      guide=extendGuide(game,s,action.guide,p,3,ms);
      return guideLabel(game,s,guide,p,p);
    };
    assert.match(tap(.06),/等整圈/);
    assert.match(tap(.10),/续充/);
    assert.match(tap(.16),/等整圈/);
    const at=.16+(s.target-s.level)/s.rate;
    assert.match(guideLabel(game,s,guide,at,.16) || game.hint(at,s),/点停/);
    playTap(game,at,s,guide);
    assert.equal(updateRound(game,at+351/s.duration,s).verdict,'win');
  }
});
