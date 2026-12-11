import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,playTap,updateRound} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';

const game=weekTwoStages[8].game;
const start=(seed,g=game)=>g.create(roundRandom(g.id,seed));
function draw(s,p,end) {
  const before=structuredClone(s),marks=[];
  const ctx=new Proxy({},{get:(_,key)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([key,...args]);
  }});
  if(end==null) game.draw(ctx,p,s);
  else game.outcome(ctx,end,s,true,p);
  assert.deepEqual(s,before);
  return marks;
}

test('the pearl itself shows the real recoil, release and stop, with one chime per return',()=>{
  const variants=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=start(seed), taps=game.demo(s), cues=createArcadeCues(game);
    variants.add(game.replayVariant(s));
    assert.equal(taps.length,s.thick?3:2);
    const arrowCount=p=>draw(s,p).filter(([op,x,y])=>op==='moveTo' && y===34 && Math.abs(x-172)<12).length;
    assert.equal(arrowCount(0),1);
    for(const [i,p] of taps.entries()) {
      game.tap(p,s);
      cues.tap(p,s);
      const last=i===taps.length-1;
      assert.equal(s.rollingIn,last);
      assert.equal(draw(s,p).some(([op,x,y])=>op==='moveTo' && x===166 && y===40),last);
      assert.equal(arrowCount(p),0);
      if(last) {
        assert.match(game.hint(p,s),/停手/);
        continue;
      }
      const mid=(p+s.release)/2;
      game.step(mid,s);
      const bar=draw(s,mid).filter(([op,x,y,w,h])=>op==='fillRect' && x===156 && y===59 && h===4);
      assert.equal(bar.length,2);
      assert.ok(Math.abs(bar[1][3]-16)<1e-8);
      const before=s.release-1/1200;
      game.step(before,s);
      assert.equal(s.readyAt,null);
      assert.equal(cues.update(before,s),'pop');
      game.step(s.release,s);
      assert.equal(s.readyAt,s.release);
      assert.equal(arrowCount(s.release),2);
      assert.match(game.hint(s.release,s),/双箭头亮/);
      // A late impact observation must never mute the actionable release.
      assert.equal(cues.update(s.release,s),"chime");
      assert.equal(cues.update(s.release+.03,s),null);
    }
    assert.equal(game.step(1,s),'win');
    assert.ok(game.perfect(1,s));
  }
  assert.equal(variants.size,4);
});

test('a normal frame cadence gives one impact per push and one chime per available follow-up',()=>{
  for(const seed of [0,1,4,6]) {
    const s=start(seed), taps=game.demo(s), cues=createArcadeCues(game),sounds=[];
    let next=0;
    for(let tick=0;tick<1200 && !s.verdict;tick+=4) {
      const p=tick/1200;
      game.step(p,s);
      sounds.push(cues.update(p,s));
      if(p>=taps[next]) {
        game.tap(p,s); next++;
        sounds.push(cues.tap(p,s));
      }
    }
    assert.deepEqual(sounds.filter(Boolean),taps.length===2?['pop','chime','pop']:['pop','chime','pop','chime','pop']);
  }
});

test('late starts still earn all four crowns, while an extra finish tap gets its own advice',()=>{
  const endings=new Set();
  for(const seed of [0,1,4,6]) {
    const s=start(seed);
    let guide=openingGuide(game,s,3);
    for(let i=0;guide?.at!=null && i<4;i++) {
      const p=guide.at+(i===0?300/game.duration:0);
      guide=playTap(game,p,s,guide).guide;
    }
    assert.ok(s.rollingIn);
    const extra=structuredClone(s);
    assert.ok(playTap(game,s.lastTap+.01,extra,guide).ignored);
    assert.equal(updateRound(game,1,extra).verdict,'win');
    assert.equal(game.perfect(1,extra),false);
    assert.match(game.precisionReview(1,extra),/看到勾就停手/);
    assert.equal(updateRound(game,1,s).verdict,'win');
    assert.ok(game.perfect(1,s));
    for(let i=0;i<=50;i++) draw(s,1,i/50);
    endings.add(JSON.stringify(draw(s,1,1)));
  }
  assert.equal(endings.size,4);
  const ranked=weekTwoGames.find(g=>g.id===game.id);
  assert.equal(start(0,ranked).returns,undefined);
  assert.equal(ranked.replayVariant,undefined);
});

test('the face stays centred through every push, cup landing and coronation, including reduced motion',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), taps=game.demo(s);
    const centres=[],stack=[];
    let dx=0;
    const c=new Proxy({
      save(){stack.push(dx)},restore(){dx=stack.pop()},translate(x){dx+=x},
      arc(x,y,r){if(r>=13 && this.fillStyle==='#ffffff') centres.push(x+dx)},
    },{get:(o,k)=>o[k]??(()=>{})});
    for(let tick=0;tick<=1200&&!s.verdict;tick+=6) {
      const p=tick/1200;
      if(p>=taps[0]) game.tap(taps.shift(),s);
      game.step(p,s);
      if(s.verdict) break;
      const count=centres.length;
      game.draw(c,p,s);
      assert.equal(centres.length-count,game.guideReady(p,s)?1:0);
    }
    assert.equal(s.verdict,'win');
    for(const reducedMotion of [false,true]) for(let i=0;i<=40;i++) {
      const count=centres.length;
      game.outcome(c,i/40,s,true,1,{reducedMotion});
      assert.equal(centres.length-count,1);
      assert.equal(dx,0);
      assert.deepEqual(stack,[]);
    }
    assert.ok(centres.every(x=>Math.abs(x-172)<1e-7));
  }
});

function correction(s,reducedMotion=false) {
  const before=structuredClone(s), marks=[];
  const c=new Proxy({},{get:(_,key)=>(...args)=>marks.push([key,...args])});
  game.outcome(c,reducedMotion?0:1,s,false,1,{resultMarked:true,reducedMotion});
  assert.deepEqual(s,before);
  return marks;
}

test('a missed launch or a first push too late to rebound shows the original single arrow',()=>{
  for(let seed=0;seed<32;seed++) for(const late of [false,true]) {
    const s=start(seed), first=draw(s,0);
    if(late) game.tap(.94,s);
    assert.equal(game.timeout(s),false);
    assert.match(game.retryHint(s),late?/起步晚/:/先推/);
    for(const still of [false,true]) assert.deepEqual(correction(s,still),first);
  }
});

test('each missed pearl push restores its own double arrow, cup distance and shell after a skipped frame',()=>{
  const variants=new Set();
  for(let seed=0;seed<64;seed++) for(const lag of [0,.06]) {
    const s=start(seed);
    game.tap(.06+lag,s);
    for(let n=2;n<=(s.thick?3:2);n++) {
      const skipped=structuredClone(s), at=s.release;
      game.step(at,s);
      const watch=draw(s,at);
      assert.equal(game.timeout(skipped),false);
      assert.match(game.retryHint(skipped),n===2?/第二推/:/第三推/);
      for(const still of [false,true]) assert.deepEqual(correction(skipped,still),watch);
      variants.add(game.replayVariant(s)+'/'+n);
      game.tap(at+.02+lag,s);
    }
    assert.equal(game.timeout(s),true);
  }
  assert.equal(variants.size,6);
});

test('a push too late to land points back to the preceding opening, without changing ranked state',()=>{
  const s=start(1);
  game.tap(.1,s);
  game.step(s.release,s);
  const back=draw(s,s.readyAt);
  game.tap(1199/1200,s);
  assert.equal(game.timeout(s),false);
  assert.match(game.retryHint(s),/时间不够/);
  assert.deepEqual(correction(s),back);
  const ranked=weekTwoGames.find(g=>g.id===game.id), plain=start(1,ranked);
  ranked.tap(.1,plain);ranked.step(.5,plain);
  assert.ok(plain.readyAt!=null);
  assert.equal(plain.lastReturn,undefined);
});

test('a last impact can coast into the cup, but an unstruck or short pearl still misses',()=>{
  let saved=0,short=0;
  for(let seed=0;seed<64;seed++) {
    const initial=start(seed);
    for(const p of game.demo(initial).slice(0,-1)) game.tap(p,initial);
    for(const tick of [1164,1172,1180,1199]) {
      const s=structuredClone(initial);
      game.tap(tick/1200,s);
      // Use the unchanged ranked physics to measure the position at the
      // buzzer and independently continue just the remaining momentum.
      const ranked=weekTwoGames.find(g=>g.id===game.id), raw=structuredClone(s);
      ranked.step(1,raw);
      const landed=raw.verdict==='win', hit=raw.contact;
      const trial={...raw,tick:0,lastTap:-1};
      ranked.step(220/game.duration,trial);
      const expected=landed || (hit && trial.verdict==='win');
      assert.equal(!!s.rollingIn,expected);
      const slow=structuredClone(s);
      for(let t=tick+1;t<=1200;t++) game.step(t/1200,slow);
      assert.equal(game.timeout(s),expected);
      assert.equal(s.plug,slow.plug);
      assert.equal(s.verdict,slow.verdict);
      assert.equal(game.perfect(1,s),false);
      if(tick===1199) assert.ok(!hit && !expected);
      if(!landed && expected) {
        saved++;
        assert.equal(s.tick,1200);
        assert.equal(s.plug,trial.plug);
        assert.deepEqual(s.atBuzzer,{plug:raw.plug,rod:raw.rod});
        const start=draw(s,1,0).find(([op])=>op==='translate');
        assert.ok(Math.abs(start[1]-(172-(72+raw.plug*210)))<1e-8);
      } else if(hit && !expected) short++;
    }
  }
  assert.ok(saved>0 && short>0);
});

test('a fractional frame before recoil ends never flashes a playable single arrow',()=>{
  for(let seed=0;seed<256;seed++) {
    const s=start(seed);
    const taps=game.demo(s);
    for(const p of taps.slice(0,-1)) {
      game.tap(p,s);
      const at=s.release,before=at-1e-7;
      game.step(before,s);
      assert.equal(s.readyAt,null);
      assert.equal(game.hint(before,s),'等回弹');
      assert.equal(game.objectLed(before,s),true);
      assert.equal(game.guideReady(before,s),false);
      assert.ok(!draw(s,before).some(([op,x,y])=>op==='moveTo' && y===34 && Math.abs(x-172)<12));
      const early=structuredClone(s),receipt={};
      game.tap(before,early,receipt);
      assert.equal(receipt.ignored,true);
      assert.equal(early.taps,s.taps);
      // Subtracting a page timestamp can put the exact tick a few ulps below release.
      const edge=at-Number.EPSILON;
      game.step(edge,s);
      assert.equal(s.readyAt,at);
      assert.equal(game.guideReady(edge,s),true);
      assert.match(game.hint(edge,s),/双箭头/);
      assert.equal(draw(s,edge).filter(([op,x,y])=>op==='moveTo' && y===34 && Math.abs(x-172)<12).length,2);
      const onTime=structuredClone(s);
      game.tap(edge,onTime);
      assert.equal(onTime.taps,s.taps+1);
      assert.ok(onTime.quick);
    }
  }
});

test('a late return that cannot reach the cup rewinds to the last useful push',()=>{
  for(const taps of [[.65],[.10,.84]]) {
    const s=start(1), initial=draw(s,0);
    let previous;
    for(const p of taps) {
      if(s.release!=null) {
        const live=structuredClone(s);
        game.step(live.release,live);
        previous=draw(live,live.release);
        game.tap(live.release,live);
        game.tap(live.release,live);
        assert.equal(game.timeout(live),true);
      }
      game.tap(p,s);
    }
    const late=structuredClone(s);
    assert.ok(late.release<1);
    game.tap(late.release,late);
    assert.equal(game.timeout(late),false);
    const fine=structuredClone(s);
    for(let i=s.tick+1;i<=1200;i++) game.step(i/1200,fine);
    for(const end of [s,fine]) {
      assert.equal(game.timeout(end),false);
      assert.match(game.retryHint(end),previous?/时间不够/:/起步晚/);
      for(const still of [false,true]) assert.deepEqual(correction(end,still),previous||initial);
    }
  }
});

test('a premature push frowns on the pearl, then yields to the actual release',()=>{
  const frown=marks=>marks.some(([op,x,y])=>op==='moveTo' && x===168 && y===46);
  for(const delay of [.03,.12]) {
    const s=start(1);
    game.tap(.1,s);
    const release=s.release, at=.1+delay;
    assert.equal(playTap(game,at,s,null).ignored,true);
    assert.equal(s.release,release);
    assert.ok(frown(draw(s,at)));
    game.step(at+.04,s);
    assert.ok(!frown(draw(s,at+.04)));
    game.tap(release-.001,s);
    assert.ok(frown(draw(s,release-.001)));
    game.step(release,s);
    const marks=draw(s,release);
    assert.ok(!frown(marks));
    assert.equal(marks.filter(([op,x,y])=>op==='moveTo' && y===34 && Math.abs(x-172)<12).length,2);
    game.tap(release,s);
    game.tap(s.release,s);
    assert.equal(game.timeout(s),true);
    assert.equal(game.perfect(1,s),false);
  }
});

test('ordinary rabbit bites its carrot and cat raises a coin, keeping the duck on the crown',()=>{
  for(const seed of [0,1,4,6]) {
    const s=start(seed), [a,...rest]=game.demo(s);
    game.tap(a,s);
    game.tap(a+.02,s);
    for(const p of rest) game.tap(p,s);
    assert.equal(game.timeout(s),true);
    assert.equal(game.perfect(1,s),false);
    const rabbit=s.returns[0]>.2;
    const frame=(t,still=false)=>{
      const marks=[];
      game.outcome(new Proxy({},{get:(_,key)=>(...args)=>marks.push([key,...args])}),t,s,true,1,{reducedMotion:still});
      return marks;
    };
    const last=frame(1);
    assert.deepEqual(frame(0,true),last);
    const has=(marks,op,...a)=>marks.some(([key,...args])=>key===op && a.every((v,i)=>v===args[i]));
    assert.equal(has(last,'strokeRect',196,65,8,8),!rabbit);
    assert.equal(has(last,'arc',141,43,5),rabbit);
    assert.ok(has(last,'moveTo',156,46));
    assert.ok(!has(frame(.82),'moveTo',156,46));
    s.duckSide=-1;
    assert.notDeepEqual(frame(1),last);
    assert.deepEqual(frame(0,true),frame(1));
    assert.equal(has(frame(1),'strokeRect',196,65,8,8),!rabbit);
    assert.equal(has(frame(1),'arc',141,43,5),rabbit);
  }
});
