import assert from 'node:assert/strict';
import test from 'node:test';
import { gameData } from '../pages/index/game-data.generated.js';
import { campaignCarton, closingFactories } from '../pages/index/night-market-closing.js';
import { roundRandom } from '../pages/index/round-order.js';
import { openingGuide, restBoost, tapRound, updateRound } from '../pages/index/round-runtime.js';

const spec = gameData['week-two'].games.find(g => g.id === 'w2-carton');
const game = campaignCarton(spec);
const create = seed => game.create(roundRandom(game.id, seed));

function close(state, at) {
  const copy = structuredClone(state);
  const verdict = tapRound(game,at,copy) || updateRound(game,at+0.071,copy).verdict;
  return {copy,verdict,perfect:game.perfect(at,copy)};
}

function frame(state,p,loss=false,t=1,view) {
  const lines=[], blocks=[];
  let line;
  const ctx={
    save(){},restore(){},translate(){},
    beginPath(){line=[];}, moveTo(x,y){line.push(x,y);}, lineTo(x,y){line.push(x,y);},
    stroke(){lines.push(line);}, fillRect(...args){blocks.push(args);},
    closePath(){}, fill(){}, arc(){}, strokeRect(){},
  };
  if(loss) game.outcome(ctx,t,state,false,p,view);
  else game.draw(ctx,p,state,view);
  return {lines,blocks};
}

const arrow = pose => pose.lines.some(line => line.join() === '157,54,157,68,149,60,157,68,165,60');
const star = pose => pose.lines.some(line=>line.length===18 && line[0]===157 && line[1]===53);
const paws = pose => pose.blocks.filter(([,y,w,h]) => y===44 && w===10 && h===7).length;

test('seeded peeks withdraw, never offer a close, and keep the actual mistake available for comparison', () => {
  const s=create(42), before=structuredClone(s), at=s.peek+0.085;
  assert.notEqual(s.peek,null);
  assert.equal(create(0).peek,null);
  const pose=frame(s,at);
  assert.equal(paws(pose),2);
  assert.equal(arrow(pose),false);
  assert.match(game.hint(at,s),/等/);
  assert.equal(paws(frame(s,s.start-0.02)),0);
  const blocked=close(s,at);
  assert.equal(blocked.verdict,null);
  assert.equal(blocked.copy.closed,null);
  assert.match(game.hint(at,blocked.copy),/顶开/);
  const {copy,verdict}=close(blocked.copy,at+.005);
  assert.equal(verdict,'lose');
  assert.match(game.retryHint(copy),/探头/);
  const loss=frame(copy,at+0.071,true,0);
  assert.equal(paws(loss),2);
  assert.equal(arrow(loss),false);
  assert.match(game.retryHint(copy),/等箱身亮/);
  assert.deepEqual(frame(s,at),pose);
  assert.deepEqual(s,before);
  assert.equal(updateRound(game,1,structuredClone(s)).verdict,'lose');
});

test('a failed close restores the exact wait pose and a timeout shows the playable second jump',()=>{
  const marked={resultMarked:true};
  for(let seed=0;seed<64;seed++) {
    const s=create(seed), rim=s.start+s.period*.77, second=(1+rim)/2;
    const cases=[[.01,/早/],[rim,/两跳之间/],[.999,/晚/],[null,/漏了两跳/]];
    if(s.peek!=null) cases.push([s.peek+.09,/探头/]);
    for(const [at,reason] of cases) {
      const live=structuredClone(s);
      if(s.peek!=null && at===s.peek+.09) assert.equal(tapRound(game,at-.01,live),null);
      const pose=frame(live,at??1);
      const failed=at==null?live:close(live,at).copy;
      assert.equal(updateRound(game,1,failed).verdict,'lose');
      const before=structuredClone(failed);
      assert.match(game.retryHint(failed),reason);
      const shown=frame(failed,1,true,1,marked);
      const still={...marked,reducedMotion:true};
      assert.deepEqual(frame(failed,1,true,.1,still),frame(failed,1,true,1,still));
      assert.deepEqual(frame(failed,1,true,.15,marked),pose);
      assert.equal(arrow(shown),true);
      assert.equal(star(shown),false);
      assert.deepEqual(frame(failed,1,true,0,still),shown);
      assert.deepEqual(failed,before);
    }
    assert.equal(close(s,second).verdict,'win');
  }
});

test('the down arrow matches the safe window, and the cut-out star matches precise timing', () => {
  for(const seed of [0,1,7,42,20261210]) {
    const s=create(seed);
    let safe=0,precise=0;
    for(let i=0;i<=200;i++) {
      const p=i/200, pose=frame(s,p), result=close(s,p);
      const flashes=star(pose);
      assert.equal(arrow(pose)||flashes,result.verdict==='win');
      assert.equal(game.hint(p,s).includes('盖箱'),arrow(pose)||flashes);
      assert.equal(flashes,result.perfect);
      safe+=Number(arrow(pose)||flashes);
      precise+=Number(flashes);
    }
    assert.ok(safe*spec.duration/200 >= 1650);
    assert.ok(precise*spec.duration/200 >= 580);
  }
});

test('help, demonstration and precision tolerate human reaction time across both openings', () => {
  for(let seed=0;seed<256;seed++) {
    const s=create(seed), [at]=game.demo(s);
    assert.equal(openingGuide(game,s,2).at,at);
    assert.ok(at+0.07<1);
    for(const ms of [-250,0,250]) assert.ok(close(s,at+ms/spec.duration).perfect);
    for(const ms of [-640,640]) {
      const {copy,verdict,perfect}=close(s,at+ms/spec.duration);
      assert.equal(verdict,'win');
      assert.equal(perfect,false);
      assert.match(game.precisionReview(at,copy),ms<0?/晚/:/早/);
    }
  }
});

test('ranked carton retains its original one-draw timing, presentation and state', () => {
  const ranked=closingFactories['cat-carton'](spec);
  let calls=0;
  const s=ranked.create(()=>{calls++;return 0.5;});
  assert.equal(calls,1);
  assert.equal('peek' in s,false);
  assert.equal(s.start,0.06+0.5*0.31);
  assert.equal(ranked.prompt,spec.prompt);
  assert.deepEqual(ranked.demo(s),[s.start+0.61/2]);
});

test('the rolling mouse changes sides before the real leap, never the close signal',()=>{
  const s=create(2), peek=s.peek+.08, [first]=game.demo(s);
  assert.ok(s.mouse && first>.68);
  assert.match(game.lessonSteps(s)[0],/左/);
  const feint=frame(s,peek);
  assert.equal(paws(feint),2);
  assert.equal(arrow(feint),false);
  assert.match(game.hint(peek,s),/探头.*等/);
  const blocked=close(s,peek);
  assert.equal(blocked.verdict,null);
  const rescued=close(blocked.copy,first);
  assert.equal(rescued.verdict,'win');
  assert.equal(rescued.perfect,false);
  // The mouse's square eye moves from the right of the carton to the left.
  const eyeX=p=>frame(s,p).blocks.find(([,y,w,h])=>y===70 && w===3 && h===3)[0];
  assert.ok(eyeX(0)>213 && eyeX(first)<101);
  assert.ok(star(frame(s,first)));
  const done=close(s,first).copy, marks=[];
  const ctx=new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])});
  game.outcome(ctx,1,done,true,first+.071);
  assert.ok(marks.some(([op,x,y,w,h])=>op==='fillRect' && x===226 && y===33 && w===3 && h===3),
    'the mouse rides on the cab roof');
});

test('both left jumps keep a readable arrow and a reachable precise centre across mouse layouts',()=>{
  let mice=0;
  for(let seed=0;seed<256;seed++) {
    const s=create(seed);
    if(!s.mouse) continue;
    mice++;
    const [first]=game.demo(s), second=game.retryCue(s.start+s.period*.77,s).at;
    for(const peak of [first,second]) for(const ms of [-175,0,175]) {
      const p=peak+ms/s.duration;
      assert.ok(game.readyCue(p,s));
      assert.ok(close(s,p).perfect);
    }
    let windows=0,last=false;
    for(let i=0;i<=300;i++) {
      const p=i/300, safe=game.readyCue(p,s);
      if(safe && !last) windows++;
      assert.equal(safe,close(s,p).verdict==='win');
      last=safe;
    }
    assert.equal(windows,2);
  }
  assert.ok(mice>32);
});

test('both openings wake the same label before an ordinary close, without waking during the feint',()=>{
  const awake=pose=>pose.blocks.filter(([x,,w,h])=>(x===150||x===160)&&w===4&&h===15).length===2;
  for(let seed=0;seed<128;seed++) {
    const s=create(seed);
    if(s.peek!=null) assert.equal(awake(frame(s,s.peek+.08)),false);
    for(const first of [true,false]) {
      let lo=first?s.start:s.start+.77*s.period;
      let hi=first?game.demo(s)[0]:(1+lo)/2;
      for(let j=0;j<18;j++) {
        const p=(lo+hi)/2;
        if(game.readyCue(p,s)) hi=p;
        else lo=p;
      }
      const before=hi-140/s.duration;
      assert.ok(awake(frame(s,before)));
      assert.equal(awake(frame(s,before,false,0,{reducedMotion:true})),false);
      assert.ok(arrow(frame(s,hi)));
      const result=close(s,hi);
      assert.equal(result.verdict,'win');
      assert.equal(result.perfect,false);
    }
  }
});

test('the first returning paw can reopen the lid once, never closing automatically or awarding the star',()=>{
  for(let seed=0;seed<128;seed++){
    const s=create(seed),at=s.start+s.period*.756,second=(1+(s.start+s.period*.77))/2;
    const receipt={};
    assert.equal(game.readyCue(at,s),false);
    assert.equal(tapRound(game,at,s,receipt),null);
    assert.equal(receipt.ignored,true);
    assert.equal(s.closed,null);
    assert.equal(s.blockedAt,at);
    assert.match(game.hint(at,s),/顶开/);
    for(const reducedMotion of [true,false]) {
      const pose=frame(s,at,false,0,{reducedMotion});
      assert.ok(pose.blocks.some(([x,y,w,h])=>x===(s.mouse?103:199) && y===43 && w===12 && h===9));
      assert.equal(arrow(pose),false);
    }
    const idle=structuredClone(s);
    assert.equal(updateRound(game,1,idle).verdict,'lose');
    assert.match(game.retryHint(idle),/顶开/);
    assert.equal(close(s,at+.001).verdict,'lose');
    assert.equal(game.retryCue(at,s).at,second);
    const pose=frame(s,second);
    assert.ok(arrow(pose));
    assert.equal(star(pose),false);
    const result=close(s,second);
    assert.equal(result.verdict,'win');
    assert.equal(result.perfect,false);
    assert.match(game.precisionReview(1,result.copy),/顶开/);
  }
});

test('only the still opening gets shorter, with all movement and an early closing lid at normal speed',t=>{
  const savings=[];
  for(let seed=0;seed<256;seed++) for(const duration of [6500,9100]) {
    const s={...create(seed),duration},end=(s.peek??s.start)*duration;
    assert.deepEqual(frame(s,0),frame(s,(end-.01)/duration));
    const [start,stop,rate]=game.restWindow(s,duration,0);
    assert.equal(start,0);
    assert.equal(stop,end);
    const saved=Math.max(0,end-end/rate);
    if(duration===6500) savings.push(saved);
    for(const step of [17,83,249]) {
      let elapsed=0,wall=0;
      while(elapsed<end+1) {
        elapsed+=step+restBoost(s,duration,elapsed,step,game);
        wall+=step;
      }
      assert.ok(Math.abs(elapsed-wall-saved)<1e-6);
      assert.equal(restBoost(s,duration,elapsed,duration,game),0);
    }
    tapRound(game,.01,s);
    assert.equal(s.closed,.01);
    assert.equal(restBoost(s,duration,10,100,game),0);
  }
  t.diagnostic('Mean still time removed at base speed (ms) '+savings.reduce((a,b)=>a+b)/savings.length);
});
