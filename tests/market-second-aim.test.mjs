import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {campaignCap} from '../pages/index/night-market-setup.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,playTap,renewGuide,updateRound} from '../pages/index/round-runtime.js';

const game=weekTwoStages.find(s=>s.game.id==='w2-cap').game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const make=(seed,g=game)=>g.create(roundRandom(g.id,seed));
function picture(g,p,s) {
  const before=structuredClone(s),ops=[];
  g.draw(new Proxy({},{get:(_,name)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([name,...args]);
  }}),p,s);
  assert.deepEqual(s,before);
  return ops;
}
function finish(g,p,s) {
  const action=playTap(g,p,s,null);
  assert.equal(action.verdict,null);
  return updateRound(g,1,s).verdict;
}

test('letting the first aim go by gives the same centred solution with room on either side',()=>{
  for(let seed=0;seed<512;seed++) {
    const s=make(seed),[a]=game.demo(s);
    assert.ok(a<s.restart && s.restart<=s.sweep);
    for(const ms of [-150,0,150]) {
      const p=s.restart+a+ms/s.duration;
      const attempt=structuredClone(s);
      assert.equal(finish(game,p,attempt),'win',seed+' '+ms);
      if(!ms) assert.ok(game.perfect(1,attempt));
      const first=structuredClone(s);
      assert.equal(finish(game,p-s.restart,first),'win');
      for(const key of ['tick','x','y','vx','vy','trail','bounced']) assert.deepEqual(attempt[key],first[key]);
    }
  }
});

test('a still playable locked angle never rewinds, including at the last successful tick',()=>{
  // Adjust only the test slope so that the frozen angle itself can score.
  // The ordinary layouts all sweep beyond the bucket before they lock.
  const tuned=campaignCap({...game,params:{...game.params,angleSpan:-.25}});
  let found=0;
  for(let seed=0;seed<80;seed++) {
    const s=make(seed,tuned);
    if(s.restart!=null) continue;
    found++;
    let last=-1;
    for(let i=Math.ceil(s.sweep*1200);i<1200;i++) {
      const p=i/1200;
      if(finish(tuned,p,structuredClone(s))==='win') last=i;
      else break;
    }
    assert.ok(last>=Math.floor(s.sweep*1200)-1);
    if(last<0) continue;
    assert.equal(finish(tuned,last/1200,structuredClone(s)),'win');
    assert.equal(finish(tuned,(last+1)/1200,structuredClone(s)),'lose');
  }
  assert.ok(found>0);
});

test('the bucket and star predict both sweeps using the real remaining flight ticks',()=>{
  const outcomes=new Set();
  for(const seed of [1,9,41,98]) for(let i=0;i<1200;i+=3) {
    const p=i/1200,s=make(seed);
    const predicted=game.readyCue(p,s);
    const ended=updateRound(game,p,s).verdict;
    const ops=picture(game,p,s);
    const lit=ops.some(([op,x,y],i)=>op==='moveTo'&&x===s.bucketX-21&&y===64&&ops[i+1]?.[1]===s.bucketX+21);
    const star=ops.some(([op,,y,w,h])=>op==='fillRect'&&y===72&&w===20&&h===1);
    const second=p>=s.restart;
    const v=ended || finish(game,p,s), precise=game.perfect(1,s);
    assert.equal(predicted,v==='win');
    assert.equal(lit,v==='win',seed+' '+p);
    assert.equal(star,precise);
    outcomes.add([second,lit,precise].join('/'));
  }
  assert.equal(outcomes.size,6);
});

test('the replacement diamond waits until the first opportunity passes and never offers a third',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed),guide=openingGuide(game,s,3);
    const near=guide.at+.001;
    updateRound(game,near,s);
    assert.equal(renewGuide(game,s,guide,near),guide);
    const later=s.restart-.001;
    updateRound(game,later,s);
    const next=renewGuide(game,s,guide,later);
    assert.equal(next.at,s.restart+guide.at);
    assert.equal(renewGuide(game,s,next,next.at+.01),null);
    const copy=JSON.parse(JSON.stringify(s));
    playTap(game,next.at,copy,next);
    assert.equal(playTap(game,next.at+.001,copy,null).ignored,true);
    assert.equal(updateRound(game,1,copy).verdict,'win');
  }
});

test('coaching survives a frame that jumps straight into the return sweep',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=make(seed), guide=openingGuide(game,s,3);
    updateRound(game,guide.at,s);
    const p=s.restart+.01;
    assert.equal(updateRound(game,p,s).verdict,null);
    const next=renewGuide(game,s,guide,p);
    assert.equal(next.at,s.restart+guide.at);
    assert.equal(next.text,'第二趟，亮星再弹');
    assert.equal(renewGuide(game,s,next,next.at+.02),null);
    playTap(game,next.at,s,next);
    assert.equal(updateRound(game,1,s).verdict,'win');
  }
});

test('ranked aim stays locked, and last-moment taps cannot buy extra flight ticks',()=>{
  for(const g of [game,ranked]) for(const p of [.92,.9999]) {
    const s=make(7,g);
    if(g===ranked) {
      assert.equal(finish(g,p,s),'lose');
      assert.equal(s.restart,undefined);
      assert.equal(s.tick,1200);
      assert.equal(g.retryCue,undefined);
    } else {
      assert.equal(playTap(g,p,s,null).verdict,'lose');
      assert.equal(s.launched,false);
    }
  }
});

test('a centred lantern closes its eyes and fills its own lower rim',()=>{
  const g=weekTwoStages.find(s=>s.game.id==='w2-lantern').game;
  for(const seed of [0,1,9]) {
    const s=make(seed,g),[p]=g.demo(s);
    updateRound(g,p,s);
    assert.match(g.hint(p,s),/现在点/);
    playTap(g,p,s,null);
    assert.match(g.hint(p,s),/别再点/);
    assert.equal(updateRound(g,p+.03,s).verdict,null);
    const marks=picture(g,p+.03,s);
    const x=172, y=45;
    assert.ok(marks.some(([op,a,b,w,h])=>op==='fillRect'&&a===x-12&&b===y+14&&w===12&&h===5));
    assert.ok(marks.some(([op,a,b])=>op==='moveTo'&&a===x-9&&b===y-2));
    assert.equal(updateRound(g,p+.06,s).verdict,'win');
    assert.ok(g.perfect(1,s));
  }
});

test('read only the bucket on either sweep to take an ordinary catch or wait for a centred one',()=>{
  const seen=new Set();
  for(let seed=0;seed<64;seed++) for(const second of [false,true]) {
    const s=make(seed), x=s.bucketX;
    let caught=false;
    for(let ms=0;ms<s.duration*s.sweep;ms+=80) {
      const p=(second?s.restart:0)+ms/s.duration;
      const marks=picture(game,p,s);
      const lit=marks.some(([op,u,y,w,h])=>op==='fillRect' && u===x-15 && y===66 && w===30 && h===13);
      const dot=marks.find(([op,,y,r])=>op==='arc' && y===72 && r<3);
      const star=marks.some(([op,,y,w,h])=>op==='fillRect' && y===72 && w===20 && h===1);
      assert.equal(Number(lit),Number(!!dot)+Number(star));
      if(dot) {
        const shot=structuredClone(s);
        assert.equal(finish(game,p,shot),'win');
        assert.equal(game.perfect(1,shot),false);
        assert.equal(Math.sign(dot[1]-x),Math.sign(shot.x-x));
        assert.ok(Math.abs(dot[1]-x)<12);
        seen.add([second,Math.sign(dot[1]-x)].join('/'));
      }
      if(star && !caught) {
        const shot=structuredClone(s);
        assert.equal(finish(game,p+125/s.duration,shot),'win');
        assert.ok(game.perfect(1,shot));
        caught=true;
      }
    }
    assert.ok(caught);
  }
  assert.equal(seen.size,4);
});

test('after release the bucket follows the real rebound and never lights for a second tap',()=>{
  const s=make(0),p=.28;
  playTap(game,p,s,null);
  let t=p+.01;
  for(const side of [-1,1]) {
    updateRound(game,t,s);
    if(side===1) {
      while(!s.bounced && !s.verdict) updateRound(game,t+=.001,s);
      assert.ok(s.bounced);
    }
    const marks=picture(game,t,JSON.parse(JSON.stringify(s)));
    assert.ok(!marks.some(([op,,y,w,h])=>op==='fillRect' && y===66 && w===30 && h===13));
    const eyes=marks.filter(([op,,y,w,h])=>op==='fillRect' && y===66 && w===3 && h===5);
    assert.equal(eyes.length,2);
    assert.equal(Math.sign((eyes[0][1]+eyes[1][1])/2+1-s.bucketX),side);
  }
});

test('the final sweep closes promptly, preserving every last catch and its flight',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    // Search backwards on an untouched layout, independently of early loss.
    let tick=1200;
    while(tick>0 && !game.readyCue(tick/1200,s)) tick-=12;
    tick+=12;
    while(tick>0 && !game.readyCue(tick/1200,s)) tick--;
    assert.ok(tick/1200>s.restart);
    const at=tick/1200, end=(tick+24)/1200;
    assert.equal(updateRound(game,s.restart-.001,s).verdict,null);
    assert.equal(updateRound(game,at,s).verdict,null);
    const flight=structuredClone(s);
    assert.equal(playTap(game,at,flight,null).verdict,null);
    assert.equal(updateRound(game,end,flight).verdict,null);
    assert.equal(updateRound(game,1,flight).verdict,'win');
    const restored=JSON.parse(JSON.stringify(s));
    assert.equal(updateRound(game,end,s).verdict,'lose');
    assert.match(game.hint(end,s),/错过/);
    assert.equal(playTap(game,end,restored,null).verdict,'lose');
    assert.equal(restored.launched,false);
  }
});

test('the earlier return trims only dark time and replays the entire first opening',()=>{
  let saved=0;
  for(let seed=0;seed<32;seed++) {
    const s=make(seed), old={...s,restart:s.sweep};
    saved+=(s.sweep-s.restart)*s.duration;
    let last=0;
    for(let tick=0;tick<1200*s.sweep;tick++) {
      const p=tick/1200;
      if(!game.readyCue(p,old)) continue;
      last=p;
      assert.ok(p<s.restart);
      assert.ok(game.readyCue(p,s));
      assert.ok(game.readyCue(p+s.restart,s));
    }
    assert.ok(last>0 && (s.restart-last)*s.duration>=180);
  }
  assert.ok(saved/32>300);
});
