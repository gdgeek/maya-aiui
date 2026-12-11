import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {marketGuide} from '../pages/index/guide-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,extendGuide,renewGuide,guideLabel,playTap,retrySupport} from '../pages/index/round-runtime.js';

const market=campaignStages.slice(20,39);
const make=(g,seed)=>g.create(roundRandom(g.id,seed));

test('after missing the clean crossing, the reel teaches the actual grazing rescue on the same arrow',()=>{
  const stage=campaignStages[34],g=stage.game,duration=campaignDuration(stage,3);
  for(const seed of [0,2,8]) {
    const s=make(g,seed);
    const first=extendGuide(g,s,openingGuide(g,s,3),0,3,duration);
    let q=first,tapped=null,due=null;
    const commands=[];
    for(let ms=Math.ceil(first.at*duration);ms<duration;ms+=90) {
      const p=ms/duration;
      if(g.step(p,s)) break;
      const next=renewGuide(g,s,q,p);
      if(next!==q) q=extendGuide(g,s,next,p,3,duration);
      if(q===first) continue;
      const line=guideLabel(g,s,q,p,tapped);
      if(due==null && line.startsWith('点一下，')) {
        commands.push(line);
        due=ms+180;
      }
      if(ms!==due) continue;
      tapped=p;
      q=extendGuide(g,s,playTap(g,p,s,q).guide,p,3,duration);
      due=null;
    }
    assert.deepEqual(commands,['点一下，擦边收','点一下，收一截','点一下，收一截']);
    assert.equal(g.step(1,s),'win');
    assert.equal(g.perfect(1,s),false);
  }
});

test('a single retry reminder can rescue a late first pull without asking for a nonexistent double arrow',()=>{
  const stage=campaignStages[34],g=stage.game,s=make(g,1),first=.39;
  const support=retrySupport(g,s,1,1,campaignDuration(stage,1));
  const q=playTap(g,first,s,null,support).guide;
  assert.equal(q.remaining,undefined);
  assert.equal(guideLabel(g,s,q,first,first),'等卷轴出箭头');
  g.step(q.at,s);
  assert.equal(guideLabel(g,s,q,q.at,first),'点一下，擦边收');
  g.tap(q.at,s);
  g.tap(q.at+.15,s);
  assert.equal(g.step(1,s),'win');
  assert.equal(g.perfect(1,s),false);
});

test('market briefings point to a visible change, without issuing a live tap or coaching another chapter',()=>{
  const focus=['车头','杯间','脸','桶口','白框','擀面杖','刀','刷头','珍珠','纸袋','碗','伞面','门牌','气泡','卷轴','对岸','箱身','扇面','拍面'];
  for(const [i,{game:g}] of market.entries()) {
    const s=make(g,0), before=structuredClone(s), guide=openingGuide(g,s,3);
    const line=guideLabel(g,s,guide,0,null,true);
    assert.ok(line.includes(focus[i]),g.id+' '+line);
    assert.doesNotMatch(line,/菱形|白条|点一下，/);
    assert.ok(line.length<=12);
    assert.match(marketGuide(g,s,{at:null},0,false),/停手/);
    assert.deepEqual(s,before);
  }
  assert.equal(marketGuide(campaignStages[0].game,{},null,0,false),'');
  assert.equal(marketGuide(campaignStages[39].game,{},null,0,false),'');
});

for(const stage of market) test(stage.game.id+' clears on visible retry commands sampled every 90 ms with a 180 ms response',()=>{
  const g=stage.game, duration=campaignDuration(stage,3);
  for(let seed=0;seed<128;seed++) {
    const s=make(g,seed);
    let guide=extendGuide(g,s,openingGuide(g,s,3),0,3,duration);
    let due=null, tapped=null;
    for(let ms=seed%90;ms<duration;ms+=90) {
      const p=ms/duration;
      if(g.step(p,s)) break;
      const next=renewGuide(g,s,guide,p);
      if(next!==guide) guide=extendGuide(g,s,next,p,3,duration);
      // The player never reads the planned timestamp or the underlying
      // signal. Once a response starts it lands even if the line changes.
      const line=guideLabel(g,s,guide,p,tapped);
      assert.doesNotMatch(line,/菱形|白条/);
      if(due==null && line.startsWith('点一下，')) due=ms+180;
      if(ms===due) {
        const action=playTap(g,p,s,guide);
        assert.equal(action.ignored,false,g.id+' seed '+seed);
        tapped=p;
        guide=extendGuide(g,s,action.guide,p,3,duration);
        due=null;
      }
    }
    assert.equal(g.step(1,s),'win',g.id+' seed '+seed);
  }
});

test('an early brake and a slipping cup change the verb on the same object',()=>{
  const pin=campaignStages[25].game, dough=make(pin,2);
  const early=dough.travel*.48;
  pin.tap(early,dough);
  assert.match(marketGuide(pin,dough,{at:early+.05},early,false),/往右擀/);

  const cloth=campaignStages[21].game;
  for(let seed=0;seed<48;seed++) for(const delay of [.12,.20,.26,.31,.38]) {
    const s=make(cloth,seed);
    cloth.tap(.1,s);
    const p=.1+s.reachTime+delay;
    cloth.tap(p,s);
    if(!s.catchCup) continue;
    const guide={at:p};
    assert.match(marketGuide(cloth,s,guide,p,false),/扶住杯子/);
    cloth.tap(p,s);
    assert.doesNotMatch(marketGuide(cloth,s,guide,p,false),/^点一下/);
    assert.ok(cloth.timeout(s));
    return;
  }
  assert.fail('no recoverable spill exercised');
});
