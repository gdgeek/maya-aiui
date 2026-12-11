import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignDuration, sprintGamePresentation, weekOneStages } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';
import { createArcadeCues } from '../pages/index/arcade-cues.js';

const stage = weekOneStages.find(({game})=>game.id==='count');
const {game,tier,duration} = stage;
const make = (seed,difficulty=tier/2) => createRoundState(game,roundRandom(game.id,seed),{tier,duration,difficulty});

test('three reproducible kettle rhythms have no universal tap, even at maximum tolerance', () => {
  const bands = new Set();
  let earliestEnd=1, latestStart=0;
  for (let seed=0;seed<96;seed++) {
    const s=make(seed,0);
    assert.deepEqual(s,make(seed,0));
    const [first,second]=s.pulses;
    assert.equal(first,.16);
    assert.equal(s.target,1);
    assert.equal(s.pulseWidth,.20);
    assert.ok(second-first-s.pulseWidth>=.095 && second+s.pulseWidth<1);
    bands.add(Math.round(second*10));
    earliestEnd=Math.min(earliestEnd,second+s.pulseWidth);
    latestStart=Math.max(latestStart,second);
  }
  assert.equal(bands.size,3);
  assert.ok(earliestEnd<latestStart);
});

test('only bubble two scores, with the original early precision and full ordinary window', () => {
  for (const seed of [0,1,2]) for (const difficulty of [0,.5,1]) {
    const s=make(seed,difficulty);
    const [first,second]=s.pulses;
    const width=.20-difficulty*.035;
    const end=second+.20-difficulty*.035;
    assert.ok(width*campaignDuration(stage)>=1000);
    const rescued=structuredClone(s), receipt={};
    assert.equal(tapRound(game,first,rescued,receipt),null);
    assert.equal(receipt.ignored,true);
    assert.match(game.hint(first,rescued),/还能补/);
    assert.equal(tapRound(game,second-.001,structuredClone(rescued)),'lose');
    assert.match(game.hint(second,rescued),/补点/);
    assert.equal(tapRound(game,second,rescued),'win');
    assert.equal(game.perfect(second,rescued),false);
    assert.match(game.precisionReview(second,rescued),/只点第二颗/);
    assert.equal(tapRound(game,0,structuredClone(s)),null);
    for (const p of [second,...game.demo(s),second+.075,end]) {
      assert.equal(tapRound(game,p,s),'win');
      assert.equal(game.perfect(p,s),p<=second+.075);
    }
    assert.equal(tapRound(game,end+.001,s),'lose');
    assert.equal(updateRound(game,end+.001,s).verdict,'lose');
  }
});

function frame(s,p) {
  const marks=[];
  const ctx=new Proxy({}, {get:(_,name)=>(...args)=>marks.push([name,...args])});
  game.draw(ctx,p,s);
  const hinge=marks.findIndex(([op,x])=>op==='moveTo' && x===111);
  assert.ok(hinge>=0);
  return {
    tilt:marks[hinge][2]-marks[hinge+1][2],
    bubble:marks.some(([op,x,y,r])=>op==='arc' && x===172 && y===26 && (r===19 || r===20)),
  };
}

test('each lid rises once before its pop, with no decoy bubble or extra sound in the long pause', () => {
  for (const seed of [0,1,2]) {
    const s=make(seed), before=structuredClone(s);
    const cues=createArcadeCues(game);
    for (const start of s.pulses) {
      assert.deepEqual(frame(s,start-.098),{tilt:0,bubble:false});
      const early=frame(s,start-.07), late=frame(s,start-.015);
      assert.ok(early.tilt>0 && late.tilt>early.tilt && late.tilt>10);
      assert.ok(!early.bubble && !late.bubble);
      assert.equal(cues.update(start-.015,s),null);
      assert.deepEqual(frame(s,start),{tilt:0,bubble:true});
      assert.equal(cues.update(start,s),'pop');
      assert.equal(cues.update(start+.01,s),null);
    }
    assert.deepEqual(s,before);
  }
  assert.match(game.hint(.5,make(2)),/憋住/);
});

test('ranked two-bubble games retain their seed stream, timings and artwork path', () => {
  const raw=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(raw,stage);
  for (let seed=0;seed<32;seed++) {
    const a=roundRandom(game.id,seed), b=roundRandom(game.id,seed);
    const s=ranked.create(a,{tier});
    assert.deepEqual(s,raw.create(b,{tier}));
    assert.equal(a(),b());
    assert.equal(s.breath,undefined);
    assert.ok(s.pulses[1]>=.53 && s.pulses[1]<=.63);
    assert.equal(tapRound(ranked,s.pulses[0],s),'lose');
    assert.equal(ranked.perfect,raw.perfect);
  }
});

// The player samples only the marks at the spout. The pulse clock and
// verdict are never used to choose when to press.
function readSpout(s,p) {
  const marks=[];
  game.draw(new Proxy({}, {get:(_,op)=>(...args)=>marks.push([op,...args])}),p,s);
  const has=(...prefix)=>marks.some(m=>prefix.every((v,i)=>m[i]===v));
  return {
    wait:has('arc',172,26,19) && has('arc',172,26,3),
    tap:has('arc',172,26,20) && [161,183].every(x=>has('arc',x,26,3)),
    star:has('moveTo',172,19),
  };
}

test('a player watching only the spout can react across all breaths, including after one false start',()=>{
  const ms=campaignDuration(stage);
  for(let seed=0;seed<128;seed++) for(const mode of ['precise','late','rescue']) {
    const s=make(seed,1);
    let sawFirst=false, won=false;
    for(let time=seed%95;time<ms;time+=95) {
      const cue=readSpout(s,time/ms);
      assert.equal(cue.star,cue.tap && game.perfect(time/ms,s));
      if(cue.wait && !sawFirst) {
        sawFirst=true;
        if(mode==='rescue') {
          time+=180;
          const receipt={};
          assert.equal(tapRound(game,time/ms,s,receipt),null);
          assert.equal(receipt.ignored,true);
        }
      }
      if(!cue.tap) continue;
      assert.ok(sawFirst);
      const at=(time+(mode==='late'?550:180))/ms;
      const reaction=readSpout(s,at);
      assert.ok(reaction.tap);
      assert.equal(reaction.star,mode==='precise');
      assert.equal(tapRound(game,at,s),'win');
      assert.equal(game.perfect(at,s),reaction.star);
      won=true;
      break;
    }
    assert.ok(won);
  }
});

test('the second bubble purses its lips through the ordinary window and replays the opening in place after a miss',()=>{
  function mouth(paint,x=172,y=26) {
    const widths=[];
    const ctx=new Proxy({fillRect(left,top,w,h) {
      if(left+w/2===x && top===y+7 && h===4 && this.fillStyle==='#080808') widths.push(w);
    }},{get:(o,k)=>o[k]??(()=>{})});
    paint(ctx);
    return widths;
  }
  for(const seed of [0,1,2]) for(const difficulty of [0,.5,1]) for(const rescue of [false,true]) {
    const s=make(seed,difficulty), [first,second]=s.pulses;
    if(rescue) tapRound(game,first,s);
    const initial=structuredClone(s);
    const open=second+(rescue?0:.075), end=second+s.pulseWidth-difficulty*.035;
    const read=p=>mouth(ctx=>game.draw(ctx,p,s));
    assert.deepEqual(read(first),[]);
    if(!rescue) assert.deepEqual(read(open),[]);
    for(const [part,width] of [[.001,20],[.25,16],[.5,12],[.75,8],[1,4]]) {
      const p=part===1?end:open+part*(end-open);
      assert.deepEqual(read(p),[width]);
      assert.deepEqual(readSpout(s,p),{wait:false,tap:true,star:false});
      assert.equal(tapRound(game,p,structuredClone(s)),'win');
    }
    const late=end+.00001;
    assert.deepEqual(read(late),[]);
    assert.equal(updateRound(game,late,structuredClone(s)).verdict,'lose');
    assert.deepEqual(mouth(ctx=>game.outcome(ctx,0,s,false,late)),[4]);
    assert.deepEqual(mouth(ctx=>game.outcome(ctx,1,s,false,late)),read(second));
    assert.deepEqual(s,initial);
  }
});

test('after a false start the pause bars turn into the playable face at the same spot, including the correction',()=>{
  function marks(paint) {
    const calls=[];
    paint(new Proxy({},{get:(_,op)=>(...args)=>calls.push([op,...args])}));
    return calls;
  }
  for(let seed=0;seed<48;seed++) {
    const s=make(seed),[first,second]=s.pulses;
    const at=[.03,first+.03,second-.04][seed%3];
    assert.equal(tapRound(game,at,s),null);
    const live=p=>marks(c=>game.draw(c,p,s));
    const bars=frame=>frame.filter(([op,x,y,w,h])=>op==='fillRect' && y===18 && w===4 && h===16);
    for(const p of [at,Math.max(at,first),Math.max(at,first+.21),second-.00001]) {
      assert.deepEqual(bars(live(p)).map(m=>m[1]),[165,175]);
      assert.equal(readSpout(s,p).tap,false);
    }
    assert.deepEqual(bars(live(second)),[]);
    assert.deepEqual(readSpout(s,second),{wait:false,tap:true,star:false});
    assert.equal(tapRound(game,second,structuredClone(s)),'win');
    const again=at+.01;
    assert.equal(tapRound(game,again,s),'lose');
    const before=structuredClone(s);
    const replay=(t,reducedMotion=false)=>marks(c=>game.outcome(c,t,s,false,again,{resultMarked:true,reducedMotion}));
    assert.deepEqual(replay(0),live(again));
    assert.equal(bars(replay(.5)).length,2);
    assert.deepEqual(replay(.7),live(second));
    assert.deepEqual(replay(1),live(second));
    assert.deepEqual(replay(0,true),live(second));
    assert.deepEqual(s,before);
  }
});

test('the kettle stays grey while the playable bubble fills white, then brightens for the disguise',()=>{
  const s=make(0);
  function fills(paint) {
    let shape;
    const ink={};
    const c=new Proxy({
      moveTo(x){shape=x===96?'pot':null},
      arc(x,y,r){shape=x===172 && y===26 && r===20?'bubble':null},
      fill(){if(shape) ink[shape]=this.fillStyle},
    },{get:(o,k)=>o[k]??(()=>{})});
    paint(c);
    return ink;
  }
  const [first,second]=s.pulses;
  assert.deepEqual(fills(c=>game.draw(c,first,s)),{pot:'#b8b8b8'});
  const ready={pot:'#b8b8b8',bubble:'#ffffff'};
  assert.deepEqual(fills(c=>game.draw(c,second,s)),ready);
  assert.deepEqual(fills(c=>game.outcome(c,1,s,false,1)),ready);
  assert.equal(fills(c=>game.outcome(c,1,s,true,second)).pot,'#ffffff');
});
