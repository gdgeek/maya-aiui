import test from 'node:test';
import assert from 'node:assert/strict';
import {weekOneStages} from '../pages/index/catalog.js';
import {memoryTierGame, badgeChoiceIndex, badgeDecision, badgeWindowEnd, exchangeLid} from '../pages/index/campaign-tier-memory.js';
import {createRoundState, drawRound, extendGuide, guideVisible, openingGuide, playTap, restBoost, updateRound} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {memoryGuide} from '../pages/index/guide-memory.js';
import {readingCaption} from '../pages/index/guide-observation.js';
import {roundRandom} from '../pages/index/round-order.js';

const ids=['iq-01','iq-04','iq-02','iq-03'];
const variant=(id,tier)=>memoryTierGame(weekOneStages.find(s=>s.game.id===id).game,tier);
const fresh=(g,seed)=>createRoundState(g,roundRandom(g.id,seed),{tier:0,duration:g.minimumDuration,roundSeed:seed});

function play(g,s,taps) {
  for(const p of taps) {
    const result=updateRound(g,p,s).verdict || playTap(g,p,s).verdict;
    if(result) return result;
  }
  return updateRound(g,1,s).verdict;
}

test('each tier requires input, rehearses a valid solution and allows an ordinary reaction',()=>{
  for(let tier=0;tier<3;tier++) for(const id of ids) {
    const g=variant(id,tier);
    for(let seed=0;seed<128;seed++) {
      const s=fresh(g,seed), taps=g.demo(s);
      assert.ok(taps.length>0,id);
      assert.equal(play(g,fresh(g,seed),[]),'lose',id);
      const blind=Array.from({length:30},(_,i)=>(i+1)*120/g.minimumDuration);
      assert.equal(play(g,fresh(g,seed),blind),'lose',id);
      assert.equal(play(g,s,taps),'win',id+' '+tier+' '+seed);
      if(g.perfect) assert.ok(g.perfect(taps.at(-1),s),id);
      for(const delay of [-320,320])
        assert.equal(play(g,fresh(g,seed),taps.map(p=>p+delay/g.minimumDuration)),'win',id+' choice too short');
    }
  }
});

function record(draw) {
  const result=[];
  draw(new Proxy({},{
    set(ctx,key,value){result.push([key,value]);ctx[key]=value;return true},
    get(ctx,key){return ctx[key]??((...args)=>{
      assert.ok(args.every(x=>typeof x!=='number' || Number.isFinite(x)),key);
      result.push([key,...args]);
    })},
  }));
  return result;
}

test('the badge answers appear in different orders with identical counts and no audio answer leak',()=>{
  for(let tier=0;tier<3;tier++) {
    const g=variant('iq-04',tier), correct=new Set(), orders=new Set();
    for(let seed=0;seed<128;seed++) {
      const s=fresh(g,seed), [tap]=g.demo(s);
      correct.add(s.badgeCorrect); orders.add(s.badgeOrder.join('/'));
      assert.equal(badgeChoiceIndex(s.checkAt,s),0);
      assert.equal(badgeDecision(s,tap),s.badgeCorrect);
      assert.match(memoryGuide(g,s,openingGuide(g,s,3),tap),/点一下/);
      const guide=extendGuide(g,s,openingGuide(g,s,3),0,3,g.minimumDuration);
      assert.equal(guide.until,badgeWindowEnd(s,tap)-1e-9);
      const cues=createArcadeCues(g);
      for(let i=0;i<s.badgeOrder.length;i++) {
        const at=s.checkAt+(1-s.checkAt)*i/s.badgeOrder.length;
        assert.equal(cues.update(at,s),'click');
        assert.equal(cues.update(at,s),null);
        assert.match(g.hint(at,s),/符合就点/);
      }
      const altered={...s,badgeCorrect:s.badgeOrder.find(option=>option!==s.badgeCorrect)};
      assert.deepEqual(record(c=>g.draw(c,tap,s)),record(c=>g.draw(c,tap,altered)));
      assert.notDeepEqual(record(c=>g.draw(c,tap,s,{coaching:true})),
        record(c=>g.draw(c,tap,altered,{coaching:true})));
      assert.equal(play(g,altered,[tap]),'lose');
      assert.match(g.retryHint(altered,tap),/该选/);
    }
    assert.equal(correct.size,tier===2?3:2);
    assert.equal(orders.size,tier===2?6:2);
  }
});

test('the three exchanges remain traceable and the last tiers show four lights or three bells',()=>{
  for(let seed=0;seed<64;seed++) {
    for(const [id,tier] of [['iq-01',2],['iq-02',2],['iq-03',2]]) {
      const g=variant(id,tier),s=fresh(g,seed);
      if(id==='iq-01') {
        assert.equal(s.crownMoves.length,3);
        assert.equal(s.crownMoves[1].pair,2);
        assert.equal(s.target,s.crownMoves.reduce((slot,move)=>exchangeLid(slot,move.pair),s.displayed[0]));
        for(const m of s.crownMoves) record(c=>g.draw(c,(m.start+m.end)/2,s));
      } else if(id==='iq-02') {
        assert.equal(s.size,4);
        assert.match(g.instruction(s),/四盏/);
        const last=s.open+(1-s.open)*.97;
        const ops=record(c=>g.draw(c,last,s,{focusPlay:true}));
        assert.equal(ops.filter(([name,,y,w])=>name==='fillRect' && y===69 && w===10).length,4);
      } else {
        assert.equal(s.length,3);
        const cues=createArcadeCues(g);
        for(let i=0;i<3;i++) {
          const p=s.reveal*(i+.5)/3;
          assert.equal(cues.update(p,s),s.expected[i]?'high':'low');
          assert.match(readingCaption(g,s,p),new RegExp('第'+'一二三'[i]+'声'));
          const ops=record(c=>g.draw(c,p,s,{reducedMotion:true}));
          assert.ok(ops.some(([name])=>name==='closePath'),'emblem remains visible without sound');
        }
        const [first,second]=g.demo(s);
        assert.equal(playTap(g,first,s).verdict,null);
        assert.equal(playTap(g,second,s).verdict,null);
        const [start,end]=g.restWindow(s,g.minimumDuration,second*g.minimumDuration);
        assert.equal(start,second*g.minimumDuration);
        assert.equal(end,(s.open+2*(1-s.open)/3)*g.minimumDuration);
        assert.equal(restBoost(s,g.minimumDuration,end,33,g),0);
      }
      for(const p of [0,s.reveal,s.open,.999]) record(c=>drawRound(c,g,p,s,{focusPlay:true}));
      record(c=>g.outcome(c,1,s,false,1,{focusPlay:true,reducedMotion:true}));
      const win=fresh(g,seed), taps=g.demo(win);
      assert.equal(play(g,win,taps),'win');
      record(c=>g.outcome(c,1,win,true,taps.at(-1),{focusPlay:true,reducedMotion:true}));
    }
  }
});

test('a third-attempt guide reacts to the real signal without guessing at the answer',()=>{
  for(let tier=0;tier<3;tier++) for(const id of ids) {
    const g=variant(id,tier), ms=g.minimumDuration*1.30;
    for(let seed=0;seed<64;seed++) {
      const s=fresh(g,seed);
      s.duration=ms;
      let verdict,last=null;
      let guide=extendGuide(g,s,openingGuide(g,s,3),0,3,ms);
      for(let t=seed%66;t<=ms+66 && !verdict;t+=66) {
        const p=Math.min(1,t/ms);
        verdict=updateRound(g,p,s).verdict;
        if(verdict || !guideVisible(guide,p,last)) continue;
        if(!memoryGuide(g,s,guide,p).includes('点一下')) continue;
        t+=210;
        last=t/ms;
        const input=playTap(g,last,s,guide);
        verdict=input.verdict;
        guide=extendGuide(g,s,input.guide,last,3,ms);
      }
      assert.equal(verdict,'win',id+' '+tier+' '+seed);
    }
  }
});
