import test from 'node:test';
import assert from 'node:assert/strict';
import { weekTwoGames, weekTwoStages } from '../pages/index/night-market.js';
import { campaignDuration } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';

const ranked=weekTwoGames.find(g=>g.id==='w2-cart');
const stage=weekTwoStages.find(s=>s.game.id===ranked.id), game=stage.game;
function play(g,seed,taps) {
  const s=g.create(roundRandom(g.id,seed));
  for(const p of taps ?? g.demo(s)) if(tapRound(g,p,s)) break;
  return s;
}

test('only the proven roll to the flag is shortened, including slower retries',()=>{
  assert.notEqual(game,ranked);
  for(let seed=0;seed<256;seed++) {
    const original=play(ranked,seed);
    const {tick,x,velocity}=original;
    assert.equal(original.runout,undefined);
    assert.equal(updateRound(ranked,1,original).verdict,'win');
    assert.ok((original.tick-tick)*ranked.duration/1200>2000);
    const s=play(game,seed);
    assert.deepEqual([s.tick,s.x,s.velocity],[tick,x,velocity]);
    const end=s.runout.end;
    assert.ok(Math.abs((end-tick)*campaignDuration(stage)/1200-524)<7);
    assert.ok((end-tick)*campaignDuration(stage,3)/1200<800);
    assert.match(game.hint(tick/1200,s),/别再推/);
    assert.equal(updateRound(game,(end-1)/1200,s).verdict,null);
    const spill=structuredClone(s);
    assert.equal(tapRound(game,(end-1)/1200,spill),'lose');
    assert.equal(spill.spilled,true);
    assert.equal(tapRound(game,end/1200,s),'win');
    assert.equal(s.taps,2);
    assert.equal(game.perfect(1,s),true);
    assert.deepEqual([s.x,s.velocity],[original.x,original.velocity]);
    const direct=play(game,seed);
    assert.equal(updateRound(game,1,direct).verdict,'win');
    assert.deepEqual(direct,s);
  }
});

test('late and weak pushes use the original slope and deadline, including the last possible tick',()=>{
  let wins=0,spills=0,short=0;
  for(let seed=0;seed<64;seed++) {
    for(let first=0;first<=600;first+=60) for(let delay=250;delay<=770;delay+=19) {
      const taps=[first/1200,(first+delay)/1200];
      const old=play(ranked,seed,taps), s=play(game,seed,taps);
      const outcome=updateRound(ranked,1,old).verdict;
      assert.equal(Boolean(s.runout),outcome==='win');
      assert.equal(updateRound(game,1,s).verdict,outcome);
      assert.equal(game.perfect(1,s),ranked.perfect(1,old));
      if (old.spilled) {
        // The first dangerous second push now bounces. Without another
        // input the cart follows exactly the single-push trajectory.
        const single=play(ranked,seed,[taps[0]]);
        updateRound(ranked,1,single);
        assert.equal(s.wobbleAt,first+delay);
        assert.deepEqual([s.x,s.velocity,s.spilled],[single.x,single.velocity,false]);
      } else assert.deepEqual([s.x,s.velocity,s.spilled],[old.x,old.velocity,old.spilled]);
      if(outcome==='win') wins++;
      else if(old.spilled) spills++;
      else short++;
    }
  }
  assert.ok(wins && spills && short);
  // A third push recovers a slow second push. Find the actual last rescuable
  // tick with the ranked integrator; a single tick later must remain a miss.
  const taps=[.01,.51];
  const slow=play(game,0,taps);
  assert.equal(slow.runout,undefined);
  assert.equal(game.timeout(slow),false);
  let last=1199;
  while(last>1100 && !ranked.timeout(play(ranked,0,[...taps,last/1200]))) last--;
  assert.ok(last>1100 && last<1199);
  for(const tick of [last,last+1]) {
    const s=play(game,0,[...taps,tick/1200]);
    assert.equal(game.timeout(s),tick===last);
    assert.equal(game.perfect(1,s),false);
  }
});

function road(s,miss=false) {
  const before=structuredClone(s), boxes=[], poles=[];
  const ctx=new Proxy({}, {get:(_,key)=>(...args)=>{
    if(key==='strokeRect') boxes.push(args);
    if(key==='lineTo' && args[1]===8) poles.push(args[0]);
  }});
  if(miss) game.outcome(ctx,.5,s,false,s.tick/1200);
  else game.draw(ctx,s.tick/1200,s);
  assert.deepEqual(s,before);
  return {cart:boxes.find(([, ,w,h])=>w===48 && h===11)[0]+24,flag:poles[0]};
}
const canopy=s=>road(s).cart;

test('the flag approaches smoothly while the cart stays beside the signal through pauses and spills',()=>{
  const s=play(game,0), {start,end}=s.runout;
  let previous=road(s).flag;
  for(let tick=start+1;tick<end;tick++) {
    game.step(tick/1200,s);
    const frame=road(s);
    assert.equal(frame.cart,127);
    assert.ok(frame.flag<previous && frame.flag>frame.cart);
    previous=frame.flag;
    const paused=JSON.parse(JSON.stringify(s));
    assert.deepEqual(road(paused),frame);
    assert.equal(tapRound(game,tick/1200,paused),'lose');
    assert.deepEqual(road(paused,true),frame);
  }
  game.step(end/1200,s);
  assert.ok(Math.abs(road(s).flag-127)<1);
});

function chase(s,end,reducedMotion=false) {
  const pic={stops:0}, before=structuredClone(s);
  const ctx=new Proxy({
    fillRect(x,y,w,h) {
      if(w===3 && h===3 && y>=30 && y<=36) pic.owner=[x-3,y+3,this.fillStyle];
      if(w===4 && h===16 && y===34) pic.stops++;
    },
  },{get:(o,k)=>o[k]??(()=>{})});
  if(end==null) game.draw(ctx,s.tick/1200,s,{reducedMotion});
  else game.outcome(ctx,end,s,true,s.tick/1200,{reducedMotion});
  assert.deepEqual(s,before);
  return pic;
}

test('the owner falls behind the fixed stop sign, then continues at the flag without jumping across the screen',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=play(game,seed), {end}=s.runout;
    const first=chase(s);
    assert.equal(first.stops,2);
    const gap=canopy(s)-first.owner[0];
    game.step((end-1)/1200,s);
    const last=chase(s);
    assert.equal(last.stops,2);
    assert.ok(canopy(s)-last.owner[0]>gap+20);
    assert.deepEqual(chase(s,undefined,true),{stops:2});
    assert.deepEqual(chase(JSON.parse(JSON.stringify(s))),last);
    assert.equal(game.step(end/1200,s),'win');
    const caught=chase(s,0);
    assert.equal(caught.stops,0);
    assert.equal(last.owner[2],'#b8b8b8');
    assert.equal(caught.owner[2],'#ffffff');
    assert.ok(Math.hypot(last.owner[0]-caught.owner[0],last.owner[1]-caught.owner[1])<3);
    assert.ok(chase(s,1).owner[0]>caught.owner[0]);
  }
});

test('an early catch still gets a full ordinary coast with no precision bonus',()=>{
  for(let seed=0;seed<128;seed++) {
    const [a,b]=game.demo(game.create(roundRandom(game.id,seed)));
    const s=play(game,seed,[a,a+.05,b]);
    assert.ok(s.wobbleAt!=null);
    const {start,end}=s.runout;
    assert.equal(end-start,106);
    assert.equal(game.step((end-1)/1200,s),null);
    assert.equal(game.step(end/1200,s),'win');
    assert.equal(game.perfect(1,s),false);
  }
});

test('the campaign shortens only the closed gauge and preserves the approach and legal push',async()=>{
  const {restBoost}=await import('../pages/index/round-runtime.js');
  assert.equal(ranked.restWindow,undefined);
  for(let seed=0;seed<64;seed++) for(const misses of [0,3]) {
    const d=campaignDuration(stage,misses),s=play(game,seed,[.08]);
    const ready=s.readyTick*d/1200, start=s.tick*d/1200;
    for(const step of [16,33,125,250]) {
      let elapsed=start,saved=0;
      while(elapsed<ready) {
        const extra=restBoost(s,d,elapsed,step,game);
        if(elapsed>=ready-320) assert.equal(extra,0);
        if(extra) assert.ok(elapsed+extra<ready-320);
        elapsed+=step+extra;
        saved+=extra;
      }
      assert.ok(saved>0 && ready-start-saved>=1020-1e-6);
    }
    const early=structuredClone(s);
    tapRound(game,(s.readyTick-1)/1200,early);
    assert.equal(early.wobbleAt,s.readyTick-1);
    tapRound(game,s.readyTick/1200,s);
    assert.ok(s.runout);
    assert.equal(restBoost(s,d,ready,250,game),0);
    assert.equal(game.step(1,s),'win');
    assert.ok(game.perfect(1,s));
  }
});

test('a rescued snack goes into the cheek, a clean one becomes a hat, and reduced motion holds either pose',async()=>{
  const {campaignWinLine}=await import('../pages/index/campaign-handoff.js');
  for(const clean of [false,true]) {
    const [a,b]=game.demo(game.create(roundRandom(game.id,0)));
    const s=play(game,0,clean?[a,b]:[a,a+.04,b]);
    assert.equal(game.step(1,s),'win');
    assert.match(campaignWinLine(game,s,game.perfect(1,s)),clean?/戴/:/顺嘴/);
    function arcs(t,reducedMotion) {
      const out=[],c=new Proxy({arc:(...args)=>out.push(args)},{get:(o,k)=>o[k]??(()=>{})});
      game.outcome(c,t,s,true,1,{reducedMotion});
      return out;
    }
    assert.deepEqual(arcs(0,true),arcs(1,false));
    assert.notDeepEqual(arcs(0,false),arcs(1,false));
    assert.equal(arcs(1,false).some(a=>a[2]===8),!clean);
  }
});
