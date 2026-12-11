// Time from the last demonstrated input to the verdict, excluding the result
// animation. Some waits still require watching the game or choosing to hold.
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,updateRound,tapRound} from '../pages/index/round-runtime.js';

function replay(stage,seed,game=stage.game) {
  const {tier,duration,openingLesson}=stage;
  const s=createRoundState(game,roundRandom(game.id,seed),
    {tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed});
  const clock=campaignDuration(stage,0,0,s);
  const taps=game.demo(s);
  let p=0,frame=0,i=0,verdict;
  while (!verdict) {
    p=Math.min(1,frame*1000/60/clock,taps[i]??1);
    verdict=updateRound(game,p,s).verdict;
    if (!verdict && p===taps[i]) {
      i++;
      verdict=tapRound(game,p,s);
    } else frame++;
    assert.ok(verdict || p<1,game.id+' stalled at timeout');
  }
  assert.equal(verdict,'win',game.id+' seed '+seed);
  assert.equal(i,taps.length,game.id+' ended before the demonstration finished');
  if (game.precisionTip) assert.ok(game.perfect(p,s),game.id+' seed '+seed);
  return {wait:i ? (p-taps[i-1])*clock : null,elapsed:p*clock,taps};
}

const rows=[], savedMs=Array(128).fill(0);
function percentile(values,q) {
  if (!values.length) return '—';
  const sorted=[...values].sort((a,b)=>a-b);
  const i=q*(sorted.length-1), low=Math.floor(i);
  return Math.round(sorted[low]+(i-low)*(sorted[Math.ceil(i)]-sorted[low]));
}
for(const [i,stage] of campaignStages.entries()) {
  const {game}=stage;
  if(game.endless) continue;
  // The ship used the second gate's original crossing time. The cart and
  // bubble previously shared the unchanged ranked physics. Use identical
  // layouts, campaign clocks and inputs. The cloth needs its campaign
  // folds, so disable only its fast exit after each tug.
  const old=game.id==='scifi-01' ? {...game,finishAt:s=>s.gates.at(-1)} :
    game.id==='w2-cloth' ? {...game,tap(p,s,receipt) {
      const verdict=game.tap(p,s,receipt);
      delete s.zip;
      return verdict;
    }} :
    ['w2-cart','w2-bubble'].includes(game.id) ? weekTwoGames.find(g=>g.id===game.id) : null;
  const waits=[], previous=[], elapsed=[];
  for(let seed=0;seed<128;seed++) {
    const run=replay(stage,seed);
    elapsed.push(run.elapsed);
    if(run.wait!=null) waits.push(run.wait);
    if(old) {
      const before=replay(stage,seed,old);
      assert.deepEqual(run.taps,before.taps);
      assert.ok(run.wait<=before.wait);
      if(before.wait!=null) previous.push(before.wait);
      savedMs[seed]+=before.elapsed-run.elapsed;
    }
  }
  if(old) assert.ok(percentile(waits,.5)<percentile(previous,.5));
  rows.push({关卡:i+1,名称:game.title,有点击局数:waits.length,原中位毫秒:old?percentile(previous,.5):'—',
    末按后中位毫秒:percentile(waits,.5),末按后P90:percentile(waits,.9),整局中位毫秒:percentile(elapsed,.5)});
}
assert.equal(rows.length,38);
console.table(rows);
console.log('每个种子依次通过这四关，合计节省的中位时间为 '+percentile(savedMs,.5)+' 毫秒。');

// Isolate the lamp's response from the speed of either demonstration.
// Give both versions exactly the same first press and time the next sky.
{
  const stage=campaignStages[1], {game,tier,duration,openingLesson}=stage;
  const clock=campaignDuration(stage);
  let old=0,current=0;
  for(let seed=0;seed<256;seed++) {
    const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,openingLesson,roundSeed:seed});
    const [at]=game.demo(s), original=s.phaseStarts[1];
    assert.equal(tapRound(game,at,s),null);
    assert.ok(s.phaseStarts[1]<=original);
    old+=(original-at)*clock;
    current+=(s.phaseStarts[1]-at)*clock;
  }
  console.log('路灯同一时刻按下，256 局平均等下一次变天从 '+Math.round(old/256)+' 毫秒缩至 '+Math.round(current/256)+' 毫秒。');
}

// Compare identical missed actions at 60 Hz. These are scripted cases,
// not a prediction of how frequently people miss or how long they play.
for(const [number,scenario,plan] of [
  [11,'没有开机',[]],[11,'开机后漏按',[.17]],
  [12,'没有启动',[]],[12,'启动后漏选',[.14]],
  [15,'没有接通',[]],[15,'只充了短短一段就停',[.15,.19]],
  [19,'漏第一声',[]],[19,'敲对第一声后漏第二声',(g,s)=>g.demo(s).slice(0,1)],
]) {
  const stage=campaignStages[number-1], {game,tier,duration}=stage;
  const raw=stage.chapter.games.find(g=>g.id===game.id);
  const previous={...game,failed:raw.failed};
  const saved=[];
  for(let seed=0;seed<256;seed++) {
    const initial=createRoundState(game,roundRandom(game.id,seed),
      {tier,duration,difficulty:tier/2,roundSeed:seed});
    const actions=typeof plan==='function'?plan(game,initial):plan;
    function missedAt(g) {
      const s=structuredClone(initial);
      let frame=0,i=0;
      for(;;) {
        const p=Math.min(1,frame*1000/(60*duration),actions[i]??1);
        let v=updateRound(g,p,s).verdict;
        if(!v && p===actions[i]) { v=tapRound(g,p,s); i++; }
        else frame++;
        if(v) { assert.equal(v,'lose'); return p*duration; }
        assert.ok(p<1);
      }
    }
    const diff=missedAt(previous)-missedAt(game);
    assert.ok(diff>=0);
    saved.push(diff);
  }
  const mean=Math.round(saved.reduce((a,b)=>a+b,0)/saved.length);
  console.log('第'+number+'关'+scenario+'，256 局平均提前 '+mean+' 毫秒纠错。');
}

// Compare the same opening layouts and decisions at 60 Hz. Coffee changes
// when the right cup opens, so measure its actual frame boundary separately
// from the time a scripted player chooses to press.
{
  const stage=campaignStages[8], {game,tier,duration}=stage;
  const groups=[[],[]];
  for(let seed=0;seed<256;seed++) {
    const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
    if(s.plan[1]===s.lamps[1]) continue;
    const left=s.plan[0]!==s.lamps[0];
    if(left) tapRound(game,game.demo(s)[0],s);
    assert.ok(s.serveAt<.54);
    groups[Number(left)].push(s.serveAt*campaignDuration(stage));
  }
  groups.forEach((times,i)=>console.log('咖啡'+(i?'按示范改好第一杯':'只改第二杯')+'，'+times.length+
    ' 局，开局到第二杯亮框从 '+Math.round(.54*duration)+' 毫秒缩至 '+percentile(times,.5)+' 毫秒。'));
}

for(const stage of campaignStages.slice(22,24)) {
  const {game}=stage, lamp=game.id==='w2-lantern';
  const old=lamp ? {...game,tap(p,s,receipt){
    const result=game.tap(p,s,receipt);
    delete s.soloAt;
    return result;
  }} : {...game,step(p,s){
    // These examples all use the first sweep. Replay its former 4x clock
    // through the current 6x trajectory, preserving the launch instant.
    const at=s.launchedAt;
    if(at!=null) assert.ok(s.restart==null || at<s.restart);
    return game.step(at==null?p:at+(p-at)*4/6,s);
  }};
  const before=[], after=[];
  for(let seed=0;seed<128;seed++) {
    const a=replay(stage,seed,old), b=replay(stage,seed);
    assert.deepEqual(a.taps,b.taps);
    assert.ok(b.wait<a.wait);
    before.push(a.wait);
    after.push(b.wait);
  }
  console.log(game.title+'，128 局，末按到结算中位时间从 '+percentile(before,.5)+' 毫秒缩至 '+percentile(after,.5)+' 毫秒。');
}

// Replay the previous full sweep on the same bucket. Count only frames
// that could really land, including any isolated tick near the rim.
{
  const stage=campaignStages[23], {game}=stage;
  let before=0,after=0,openings=0;
  for(let seed=0;seed<256;seed++) {
    const s=game.create(roundRandom(game.id,seed)), old={...s,restart:s.sweep};
    const ms=campaignDuration(stage,0,0,s);
    let first,last;
    for(let tick=0;tick<s.sweep*1200;tick++) {
      const p=tick/1200;
      if(!game.readyCue(p,old)) continue;
      first??=p;
      last=p;
      openings++;
      assert.ok(p<s.restart && game.readyCue(p,s) && game.readyCue(p+s.restart,s),game.id+' '+seed+' '+tick);
    }
    assert.ok(first<=last && s.restart<=s.sweep);
    before+=(s.sweep+first-last)*ms;
    after+=(s.restart+first-last)*ms;
  }
  assert.ok(after<before);
  console.log('瓶盖，256 局保留 '+openings+' 个可接时刻。两趟间平均等待从 '+
    Math.round(before/256)+' 毫秒缩至 '+Math.round(after/256)+' 毫秒。');
}

// The ranked rain integrator runs every physical tick at the old speed.
// Feed it the same campaign layout and turns, including the last drop.
{
  const stage=campaignStages[31], {game}=stage;
  const old={...game,step:weekTwoGames.find(g=>g.id===game.id).step};
  const before=[],after=[];
  for(let seed=0;seed<128;seed++) {
    const a=replay(stage,seed,old),b=replay(stage,seed);
    assert.deepEqual(a.taps,b.taps);
    assert.ok(b.wait<=a.wait);
    before.push(a.wait);
    after.push(b.wait);
  }
  for(const q of [.5,.9]) {
    const a=percentile(before,q),b=percentile(after,q);
    assert.ok(b<a);
    console.log(game.title+'，128 局，末按到结算 P'+(q*100)+' 从 '+a+' 毫秒缩至 '+b+' 毫秒。');
  }
}

// A fixed reaction time isolates the faster gate crossing from changes
// to the demonstration. Read only the current pair, never the next gate.
{
  const {game,tier,duration}=campaignStages[13];
  const elapsed=[], repeat=[];
  for(let seed=0;seed<256;seed++) {
    const s=createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
    let since=null,last=0;
    for(let ms=0;ms<=duration;ms+=10) {
      const p=ms/duration, verdict=updateRound(game,p,s).verdict;
      if(verdict) {
        assert.equal(verdict,'win');
        assert.ok(game.perfect(p,s));
        elapsed.push(ms);
        if(s.repeatRoute && !s.startsAligned) repeat.push(ms-last);
        break;
      }
      if(s.mode===s.requests[s.completed]) since=null;
      else if(since==null) since=ms;
      else if(ms-since===380) {
        assert.equal(tapRound(game,p,s),null);
        last=ms;
        since=null;
      }
    }
  }
  assert.equal(elapsed.length,256);
  console.log('飞船，看到不同后等 380 毫秒再点。256 局用时中位数 '+percentile(elapsed,.5)+
    ' 毫秒，其中 '+repeat.length+' 局先换后等，点后等待中位数 '+percentile(repeat,.5)+' 毫秒。');
}

// An extra contact after the second puff removes precision. Compare the
// first safe plus with the former opening at the ordinary star threshold.
{
  const stage=campaignStages[29], {game}=stage;
  let before=0,after=0;
  for(let seed=0;seed<256;seed++) {
    const s=game.create(roundRandom(game.id,seed)), ms=campaignDuration(stage,0,0,s);
    const [a,b]=game.demo(s);
    game.tap(a,s);
    game.tap(b,s);
    const clean=structuredClone(s);
    game.tap(b+60/ms,s);
    let plus,star;
    for(let tick=Math.ceil((b+60/ms)*1200);tick<1200;tick++) {
      const p=tick/1200;
      game.step(p,s);
      game.step(p,clean);
      if(plus==null && game.bagFlashing(p,s)) {
        plus=p;
        const copy=structuredClone(s);
        game.tap(p+180/ms,copy);
        assert.equal(game.step(1,copy),'win');
        assert.equal(game.perfect(1,copy),false);
      }
      if(game.bagFlashing(p,clean)) {star=p;break}
    }
    assert.ok(plus<star);
    before+=(star-b)*ms;
    after+=(plus-b)*ms;
  }
  console.log('纸袋，第二口后多点一次，256 局从第二口到能补吹的平均等待从 '+
    Math.round(before/256)+' 毫秒缩至 '+Math.round(after/256)+' 毫秒。');
}
