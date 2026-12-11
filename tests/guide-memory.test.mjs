import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {drawRound,guideLabel,createRoundState,openingGuide,extendGuide,guideVisible,playTap,updateRound} from '../pages/index/round-runtime.js';
import {observationHint} from '../pages/index/guide-observation.js';
import {memoryGuide} from '../pages/index/guide-memory.js';

function run(n,seed,misses=3) {
  const stage=campaignStages[n-1], {game:g,tier,duration}=stage;
  const s=createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
  const ms=campaignDuration(stage,misses,0,s);
  return {g,s,ms,guide:extendGuide(g,s,openingGuide(g,s,misses),0,misses,ms)};
}

test('memory help keeps the same observation line until each public reveal',()=>{
  for(let n=16;n<=19;n++) for(let seed=0;seed<128;seed++) {
    const {g,s,guide}=run(n,seed,2);
    const reveal=s.checkAt??s.open, observe=observationHint(g.id,s,0);
    assert.equal(memoryGuide(g,s,guide,1,true),observe);
    assert.equal(memoryGuide(g,s,guide,reveal-1e-7),observe);
    const line=memoryGuide(g,s,guide,reveal);
    assert.ok(line && line!==observe && !/菱形|白条/.test(line));
    if(n===17) assert.equal(line,s.truth?'左右一样，点一下':'不同，不用点');
  }
  assert.equal(memoryGuide({id:'moon'},{},{},0),'');
});

function markVisible(g,s,p) {
  const ops=[];
  const ctx=new Proxy({},{get:(_,name)=>(...args)=>ops.push([name,...args])});
  g.draw(ctx,p,s);
  return g.id==='iq-01'
    ? ops.some(([op,x,y])=>op==='moveTo' && x===100+s.target*85-9 && y===38)
    : ops.some(([op,x,y,r])=>op==='arc' && x===170 && y===13 && r===2);
}

test('reading only the retry action every 90 ms and reacting 180 ms later solves all four memory games',()=>{
  for(let n=16;n<=19;n++) for(let seed=0;seed<128;seed++) {
    const r=run(n,seed), {g,s,ms}=r;
    let guide=r.guide,last=null,verdict=null;
    for(let time=seed%90;time<ms+90 && !verdict;time+=90) {
      const p=Math.min(1,time/ms);
      verdict=updateRound(g,p,s).verdict;
      if(verdict || !guideVisible(guide,p,last)) continue;
      const line=memoryGuide(g,s,guide,p);
      if(!line.includes('点一下')) continue;
      if(n===16 || n===19) assert.ok(markVisible(g,s,p),g.id+' missing beat '+seed);
      time+=180;
      last=time/ms;
      assert.equal(updateRound(g,last,s).verdict,null);
      const action=playTap(g,last,s,guide);
      verdict=action.verdict;
      guide=extendGuide(g,s,action.guide,last,3,ms);
    }
    assert.equal(verdict,'win',g.id+' '+seed);
    if(g.perfect) assert.ok(g.perfect(last,s),g.id+' precision '+seed);
  }
});

test('a mistaken switch gets a correction on the same lamp before the frame moves',()=>{
  let checked=0;
  for(let seed=0;seed<128;seed++) {
    const {g,s,guide,ms}=run(18,seed);
    if(s.answer[0]!==s.expected[0]) continue;
    const p=s.open+100/ms;
    assert.match(memoryGuide(g,s,guide,p),/等第[二三]盏出现白框/);
    const mistake=playTap(g,p,s,guide);
    const repair=p+180/ms;
    assert.ok(guideVisible(mistake.guide,repair,p));
    assert.match(memoryGuide(g,s,mistake.guide,repair),/第一盏，点一下/);
    const next=playTap(g,repair,s,mistake.guide);
    assert.equal(s.answer[0],s.expected[0]);
    assert.match(memoryGuide(g,s,next.guide,repair),/等第[二三]盏出现白框/);
    checked++;
  }
  assert.ok(checked>0);
});

function picture({g,s,ms,guide},p,assisted=true) {
  const ops=[];
  const ctx=new Proxy({},{get:(obj,key)=>obj[key]??((...args)=>ops.push([key,...args]))});
  drawRound(ctx,g,p,s,{duration:ms,quietTimer:true,centerTimer:true,guide:assisted?guide:null});
  return ops;
}
const has=(ops,op,x,y)=>ops.some(([k,a,b])=>k===op && x===a && y===b);

test('coaching never marks a choice before reveal, even for a wait-only hand',()=>{
  for(let n=16;n<=19;n++) for(let seed=0;seed<32;seed++) {
    const r=run(n,seed,2);
    for(const p of [.06,(r.s.checkAt??r.s.open)-1e-6])
      assert.deepEqual(picture(r,p),picture(r,p,false));
  }
});

test('only assisted decoys lose the jewel and the note, and the real choice stays readable past precision',()=>{
  let skipped=0;
  for(const n of [16,19]) for(let seed=0;seed<64;seed++) {
    const r=run(n,seed,2), {g,s,guide}=r;
    const count=n===16?s.size:s.length*s.choices;
    const width=(1-s.open)/count, target=n===16?s.target:Number(s.expected[0]!==s.firstBell[0]);
    for(let i=0;i<=target;i++) {
      const p=s.open+(i+.5)*width;
      const lit=ops=>n===16?has(ops,'moveTo',100+i*85-9,38):has(ops,'arc',170,13);
      assert.ok(lit(picture(r,p,false)));
      assert.equal(lit(picture(r,p)),i===target);
      if(i!==target) skipped++;
    }
    const late=s.open+(target+.93)*width;
    assert.match(guideLabel(g,s,guide,late,null),/点一下/);
    assert.equal(guideVisible(guide,s.open+(target+1)*width,null),false);
    assert.notEqual(playTap(g,late,s,guide).verdict,'lose');
  }
  assert.ok(skipped>20);
});

test('badge rim and lamp use press or pause marks at the choice itself',()=>{
  for(let seed=0;seed<32;seed++) {
    const badge=run(17,seed,2), b=picture(badge,.96);
    assert.equal(has(b,'moveTo',169,68),badge.s.truth);
    assert.equal(has(b,'fillRect',166,69),!badge.s.truth);
    const lamp=run(18,seed,2), s=lamp.s, a=picture(lamp,s.open+.01);
    assert.equal(has(a,'moveTo',97,69),s.answer[0]!==s.expected[0]);
    assert.equal(has(a,'fillRect',94,70),s.answer[0]===s.expected[0]);
  }
});
