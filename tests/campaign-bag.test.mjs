import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignWinLine} from '../pages/index/campaign-handoff.js';
import { campaignStages } from '../pages/index/catalog.js';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';

const game=campaignStages[29].game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const make=(seed,rules=game)=>rules.create(roundRandom(game.id,seed));
const ms=t=>t/game.duration;
function play(seed,taps) {
  const s=make(seed);
  for (const p of taps) if (tapRound(game,p,s)) break;
  return {s,won:updateRound(game,1,s).verdict==='win',precise:game.perfect(1,s)};
}

test('the two folds can each leak fast or slowly and the old fixed rhythm cannot clear every bag',()=>{
  const routes=new Set();
  let fixedWins=0, fixedPrecise=0;
  for (let seed=0;seed<64;seed++) {
    const s=make(seed);
    assert.deepEqual(s,make(seed));
    const [a,b,c]=game.demo(s);
    const rhythm=[b-a,c-b].map(dt=>dt*game.duration<1250?'快':'慢');
    routes.add(rhythm.join(''));
    const steps=game.lessonSteps(s);
    assert.ok(steps[1].includes(rhythm[0]) && steps[2].includes(rhythm[1]));
    const fixed=play(seed,[520,1997,2884].map(ms));
    fixedWins+=Number(fixed.won);
    fixedPrecise+=Number(fixed.precise);
  }
  assert.equal(routes.size,4);
  assert.ok(fixedWins>0 && fixedWins<64);
  assert.equal(fixedPrecise,0);
});

test('all three breaths tolerate independent early and late input, including opposite shifts',()=>{
  for (let seed=0;seed<64;seed++) {
    const taps=game.demo(make(seed));
    assert.equal(taps.length,3);
    for (const margin of [60,150,200]) {
      for (const a of [-1,0,1]) for (const b of [-1,0,1]) for (const c of [-1,0,1]) {
        const offsets=[a,b,c];
        const result=play(seed,taps.map((p,i)=>p+ms(offsets[i]*margin)));
        assert.equal(result.won,true,seed+' '+margin+' '+offsets);
        if (margin===60) assert.equal(result.precise,true);
        else if (!result.precise) assert.match(game.precisionReview(1,result.s),/第二口|第三口/);
      }
    }
  }
});

// Read only the mouth in the glasses drawing. No seed, plan or HUD.
function mouth(p,s) {
  const marks=[];
  const ctx=new Proxy({}, {get:(o,name)=>name==='fillRect'?
    (x,y,w,h)=>marks.push([x,y,w,h,o.fillStyle]):o[name]??(()=>{})});
  game.draw(ctx,p,s);
  assert.ok(!marks.some(([x])=>x>290),'no remote pressure gauge');
  if(!marks.some(([x,y,w,h,color])=>x===197 && y===51 && w===30 && h===12 && color==='#ffffff')) return 'closed';
  if(marks.some(([x,y,w,h])=>x===205 && y===55 && w===14 && h===4)) return 'plus';
  if(marks.some(([x,y,w,h])=>x===203 && y===57 && w===18 && h===1)) return 'star';
  return 'open';
}

test('both visible cues agree with the hint and leave room to react on every rhythm',()=>{
  for (let seed=0;seed<64;seed++) {
    const s=make(seed);
    assert.equal(mouth(0,s),'open');
    tapRound(game,ms(700),s);
    assert.equal(mouth(ms(700),s),'closed');
    let seenAt;
    for (let t=740;t<game.duration && !s.verdict;t+=40) {
      const p=ms(t);
      const {hint}=updateRound(game,p,s);
      if (s.verdict) break;
      const lit=mouth(p,s)==='star';
      assert.equal(lit,hint.includes('亮星'));
      if (lit && seenAt==null) seenAt=t;
      if (seenAt!=null && t-seenAt>=200) {
        assert.ok(lit);
        tapRound(game,p,s);
        seenAt=undefined;
      }
    }
    assert.equal(s.taps,3);
    assert.equal(game.perfect(1,s),true);
  }
});

test('a weak third puff opens a wider rescue opportunity, while rapid overpressure still bursts',()=>{
  for (let seed=0;seed<64;seed++) {
    const s=make(seed), [a,b,c]=game.demo(s);
    tapRound(game,a,s);
    tapRound(game,b,s);
    // Miss even the ordinary opening by a little.
    const late=c+ms(115/s.leaks[1]);
    tapRound(game,late,s);
    assert.equal(s.sealed,false);
    const rescue=late+ms(400);
    updateRound(game,rescue,s);
    assert.equal(mouth(rescue,s),'plus',String(seed));
    tapRound(game,rescue,s);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
    assert.match(game.precisionReview(1,s),/三口/);
  }
  const burst=play(0,[.08,.15,.22]);
  assert.equal(burst.s.reason,'bag-burst');
  assert.match(game.retryHint(burst.s),/吹爆/);
  const [a,b,c]=game.demo(make(1));
  const extra=play(1,[a,a+.001,b,c]);
  assert.ok(extra.won && !extra.precise);
  assert.match(game.precisionReview(1,extra.s),/多点/);
  assert.equal(play(0,[.08,.25]).won,false);
});

test('ranked bags retain the original single leak, no campaign fields and their three-puff solution',()=>{
  for (let seed=0;seed<64;seed++) {
    const s=make(seed,ranked);
    assert.equal(s.bagRhythm,undefined);
    assert.equal(s.leaks,undefined);
    assert.ok(s.leak>=.11*.85 && s.leak<=.11*1.15);
    for (const p of ranked.demo(s)) tapRound(ranked,p,s);
    assert.equal(updateRound(ranked,1,s).verdict,'win');
    assert.equal(ranked.perfect(1,s),true);
  }
});

test('a last-moment successful puff counts even when the mouth animation has not finished',()=>{
  for (const seed of [0,1,10,11]) {
    const taps=game.demo(make(seed));
    const shifted=taps.map(p=>p+1-taps[2]-ms(10));
    const result=play(seed,shifted);
    assert.ok(result.won && result.precise);
    assert.equal(result.s.opening,1);
  }
});

test('a press while the sealed bag opens cannot revoke an earned stamp',()=>{
  const s=make(10), taps=game.demo(s);
  for (const p of taps) game.tap(p,s);
  const receipt={};
  game.tap(taps[2]+ms(80),s,receipt);
  assert.equal(receipt.ignored,true);
  assert.ok(game.timeout(s) && game.perfect(1,s));
});

test('following only the mouth works at different reaction speeds, with a distinct ending for rescued bags',()=>{
  const ties=new Set();
  for(const delay of [200,480,640,720]) for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    let due=null;
    for(let t=0;t<game.duration && !s.verdict;t+=40) {
      const p=ms(t);
      game.step(p,s);
      if(s.verdict) break;
      const cue=mouth(p,s);
      if(cue==='closed') {due=null; continue;}
      due??=t+delay;
      if(t>=due) {
        game.tap(p,s);
        due=null;
      }
    }
    assert.ok(game.timeout(s),seed+' delay '+delay);
    const precise=game.perfect(1,s);
    if(delay===200) assert.ok(precise);
    const extra=s.taps>3;
    if(extra) assert.ok(!precise);
    const line=campaignWinLine(game,s,precise);
    assert.equal(line.includes('领结'),extra);
    const knots=[];
    const ctx=new Proxy({}, {get:(o,k)=>k==='fillRect'?
      (x,y,w,h)=>{if(x===209 && y===62 && w===6 && h===6) knots.push(1)}:o[k]??(()=>{})});
    const before=structuredClone(s);
    game.outcome(ctx,1,s,true);
    assert.equal(knots.length,+extra);
    assert.deepEqual(s,before);
    ties.add(extra);
  }
  assert.equal(ties.size,2);
});

function centredMouth(paint) {
  let dx=0,signal='closed';
  const stack=[];
  paint(new Proxy({
    save(){stack.push(dx)}, restore(){dx=stack.pop()}, translate(x){dx+=x},
    fillRect(x,y,w,h) {
      if(y===51 && w===30 && h===12) {
        assert.equal(dx+x+w/2,172);
        signal='open';
      }
      if(y===55 && w===14 && h===4) signal='plus';
      if(y===57 && w===18 && h===1) signal='star';
    },
  },{get:(o,k)=>o[k]??(()=>{})}));
  assert.equal(dx,0);
  assert.deepEqual(stack,[]);
  return signal;
}

test('the bag teaches the skipped wait and reopens at the same spot, even after restoring a burst',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed),[a,b,c]=game.demo(s);
    assert.equal(centredMouth(ctx=>game.draw(ctx,0,s)),'open');
    game.tap(a,s);
    game.tap(b,s);
    game.tap(b+.056,s);
    const weak=make(seed);
    for(const p of [a,b,c+ms(115/s.leaks[1])]) game.tap(p,weak);
    assert.equal(game.timeout(weak),false);
    assert.equal(centredMouth(ctx=>game.outcome(ctx,1,weak,false)),'plus');
    // On fast folds the same early press can already be safe.
    if(s.reason!=='bag-burst') {
      assert.ok(s.sealed);
      continue;
    }
    const restored=JSON.parse(JSON.stringify(s)), before=structuredClone(restored);
    const show=(t,reducedMotion=false)=>centredMouth(ctx=>game.outcome(ctx,t,restored,false,1,{resultMarked:true,reducedMotion}));
    assert.equal(show(.42),'closed');
    assert.equal(show(1),'star');
    assert.equal(show(0,true),'star');
    assert.deepEqual(restored,before);
  }
});

test('if the star is beyond the deadline the last mouth opens for a safe ordinary seal',()=>{
  const s=make(11), [a,b]=game.demo(s);
  game.tap(.84-b+a,s);
  game.tap(.84,s);
  game.step(.96,s);
  assert.equal(mouth(.96,s),'plus');
  assert.equal(game.hint(.96,s),'补吹一口');
  game.tap(.96,s);
  assert.equal(game.step(1,s),'win');
  assert.equal(game.perfect(1,s),false);
});

test('late refill never invites a burst or steals a remaining precision window',()=>{
  let rescue=0,held=0,unsafe=0;
  for(let seed=0;seed<64;seed++) for(const second of [.57,.72,.79,.84,.90]) {
    const s=make(seed), [a,b]=game.demo(s);
    game.tap(second-b+a,s);
    game.tap(second,s);
    const end=structuredClone(s);
    game.step(1,end);
    for(let tick=Math.ceil((second+.06)*1200);tick<1200;tick+=8) {
      const p=tick/1200;
      game.step(p,s);
      const next=s.pressure+s.puff;
      if(next<=.90+1e-9) continue;
      const cue=mouth(p,s);
      if(next>1.10) {
        unsafe++;
        assert.equal(cue,'closed');
      } else if(end.pressure+s.puff<=.90+1e-9) {
        held++;
        assert.equal(cue,'closed');
      } else {
        rescue++;
        assert.equal(cue,'plus');
        const copy=structuredClone(s);
        game.tap(p,copy);
        assert.equal(game.step(1,copy),'win');
        assert.equal(game.perfect(1,copy),false);
      }
    }
  }
  assert.ok(rescue && held && unsafe);
});

test('a rushed tap closes the lips briefly, then the plus uses the first safe third puff',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed),[a,b]=game.demo(s);
    game.tap(a,s);
    game.tap(b,s);
    const clean=structuredClone(s), early=b+ms(60), receipt={};
    game.tap(early,s,receipt);
    assert.equal(receipt.ignored,true);
    assert.equal(s.taps,2);
    function frown(p,state) {
      let seen=false;
      game.draw(new Proxy({moveTo(x,y){if(x===202 && y===59) seen=true}},
        {get:(o,k)=>o[k]??(()=>{})}),p,state);
      return seen;
    }
    assert.ok(frown(early,s));
    assert.ok(!frown(early,clean));
    const restored=JSON.parse(JSON.stringify(s));
    let saved=false;
    for(let tick=Math.ceil(early*1200);tick<1200;tick++) {
      const p=tick/1200;
      game.step(p,restored);
      game.step(p,clean);
      const safe=p-b>=.055 && restored.pressure+restored.puff<=1.10;
      assert.equal(game.bagFlashing(p,restored),safe);
      if(!safe) continue;
      assert.equal(mouth(p,restored),'plus');
      assert.ok(!frown(p,restored));
      assert.equal(mouth(p,clean),'closed');
      assert.equal(game.hint(p,restored),'补吹一口');
      game.tap(p+ms(180),restored);
      assert.equal(game.step(1,restored),'win');
      assert.equal(game.perfect(1,restored),false);
      saved=true;
      break;
    }
    assert.ok(saved);
  }
});

test('a mistimed second puff can follow the earlier recovery guide without bursting',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed), [a,b,c]=game.demo(s);
    const early=b-ms(65/s.leaks[0]);
    game.tap(a,s);
    game.tap(early,s);
    assert.equal(s.offBeat.puff,2);
    const guide=game.retryPlan(early,s);
    assert.ok(guide.at<c);
    for(const delta of [-50,50]) {
      const copy=structuredClone(s), p=guide.at+ms(delta);
      game.step(p,copy);
      assert.equal(mouth(p,copy),'plus');
      game.tap(p,copy);
      assert.equal(game.step(1,copy),'win');
      assert.equal(game.perfect(1,copy),false);
    }
  }
});

test('timeout replays the actual fold opening from the last puff, including its first safe refill',()=>{
  const frame=draw=>{
    const marks=[];
    draw(new Proxy({},{get:(o,k)=>o[k]??((...args)=>marks.push([k,...args]))}));
    return marks.map(row=>row.map(v=>typeof v==='number'?Math.round(v*1e7)/1e7:v));
  };
  for(let seed=0;seed<32;seed++) {
    const s=make(seed),[a,b]=game.demo(s);
    game.tap(a,s);
    game.tap(b-ms(65/s.leaks[0]),s);
    const live=structuredClone(s);
    assert.equal(game.timeout(s),false);
    const result=t=>frame(c=>game.outcome(c,t,s,false,1,{resultMarked:true}));
    assert.deepEqual(result(.4),frame(c=>game.draw(c,live.lastTap,live)));
    while(live.tick<1200 && !game.bagFlashing(live.tick/1200,live)) game.step((live.tick+1)/1200,live);
    assert.deepEqual(result(1),frame(c=>game.draw(c,live.tick/1200,live)));
    game.tap(live.tick/1200,live);
    assert.equal(game.step(1,live),'win');
  }
});
