import test from 'node:test';
import assert from 'node:assert/strict';
import {endlessFlight as game} from '../pages/index/endless-flight.js';
import {roundRandom} from '../pages/index/round-order.js';

function read(s,view={}) {
  let arrows=0,bars=0,lesson=false,route=false;
  const d=s.lane?-1:1,y=view.focusPlay===false?(s.lane?66:24):45;
  const c=new Proxy({
    moveTo(x,v) {
      if(x===15 && (v===y-6*d || v===y+d)) arrows++;
    },
    fillRect(x,v,w,h) {
      if((x===10 || x===19) && v===y-6 && w===4 && h===13) bars++;
      if(x===232 && v===1 && w===109 && h===11) route=true;
    },
    arc(x,v,r) {if(x===16 && v===y && r===11) lesson=true;},
  },{get:(obj,k)=>obj[k]??(()=>{})});
  game.draw(c,s.tick/120,s,{focusPlay:true,...view});
  return {sign:arrows===2?'switch':bars===2?'hold':null,lesson,route};
}

test('the live sign stays between lanes during a bank, and practice can replace or silence it',()=>{
  const s=game.create(()=>0);
  assert.equal(read(s).sign,'switch');
  game.tap(.2,s);
  game.step(.27,s);
  assert.ok(s.y>24 && s.y<66);
  const before=structuredClone(s);
  assert.deepEqual(read(s),{sign:'hold',lesson:false,route:false});
  for(const lessonMark of ['wait','tap','hold','quiet'])
    assert.deepEqual(read(s,{lessonMark}),{sign:null,lesson:lessonMark!=='quiet',route:false});
  assert.deepEqual(read(s,{focusPlay:false}),{sign:'hold',lesson:false,route:true});
  assert.deepEqual(s,before);
});

test('after the lesson the sign waits for approach, stays through the last tail and allows a later diamond',()=>{
  const s=game.create(roundRandom(game.id,0));
  game.tap(24/120,s);
  game.tap(400/120,s);
  for(const [tick,sign,label] of [
    [1080,null,/等左侧/],[1200,'hold',/整串/],[1276,'hold',/整串/],
    [1320,null,/菱形/],[1416,'switch',/换到下路/],[1456,'switch',/换到下路/],
  ]) {
    game.step(tick/120,s);
    assert.equal(read(s).sign,sign);
    assert.match(game.focusHint(s),label);
  }
  game.tap(1464/120,s);
  game.step(1504/120,s);
  assert.equal(s.totalDodges,1);
});

test('a later echo keeps priority over a new lock during the quiet gap',()=>{
  const s=game.create(()=>0);
  game.practiceBoss(s,3);
  game.tap(172/120,s);
  let gap=false;
  for(let tick=194;tick<288;tick++){
    game.step(tick/120,s);
    const first=s.bullets.filter(p=>p.wave===2);
    if(first.some(p=>p.x<45) && first.some(p=>p.x>59) && first.every(p=>p.x<45 || p.x>59)) {
      gap=true;
      assert.equal(read(s).sign,'hold');
      assert.match(game.focusHint(s),/等两波/);
    }
  }
  assert.ok(gap);
  game.step(340/120,s);
  assert.equal(read(s).sign,'switch');
});

test('the same approach gets less advance notice at speed without losing the safe direction',()=>{
  const s=game.create(()=>0);
  Object.assign(s,{beat:5,speed:200,bullets:[{x:180,y:24,rate:1,lane:0,wave:5,shape:1}]});
  assert.equal(read(s).sign,'switch');
  s.sector=4;
  assert.equal(read(s).sign,null);
  s.bullets[0].x=156;
  assert.equal(read(s).sign,'switch');
});

// Read only the rendered tail every 100 ms. Wait 22 ticks (183 ms) to
// respond. Replay the same input with no intermediate paints or updates.
test('tail-only play survives six sectors and all twelve carrier drills with a delayed press',()=>{
  for(let boss=-1;boss<12;boss++) for(let seed=0;seed<8;seed++) {
    const s=game.create(()=>seed/8);
    if(boss>=0) game.practiceBoss(s,boss);
    const replay=structuredClone(s);
    let due=null;
    for(let tick=seed;tick<=120*(boss<0?130:26);tick+=12) {
      if(due!=null && due<=tick) {
        game.tap(due/120,s);
        game.tap(due/120,replay);
        due=null;
      }
      game.step(tick/120,s);
      assert.equal(s.ended,null);
      assert.equal(s.invulnerable,0);
      if(boss>=0 && s.carriers) break;
      const {sign}=read(s,{reducedMotion:seed%2===0});
      const hint=game.focusHint(s);
      assert.ok(hint.length<=14,hint);
      if(sign==='switch') {
        if(s.tick>=s.starUntil) assert.match(hint,/点一下/);
        if(due==null) due=tick+22;
      } else if(sign==='hold') assert.match(hint,/保持/);
    }
    assert.ok(s.carriers>=(boss<0?6:1));
    game.step(s.tick/120,replay);
    assert.deepEqual(replay,s);
  }
});

test('a wing star uses the tail after danger clears, follows a mistaken turn and confirms contact only',()=>{
  const s=game.create(roundRandom(game.id,9));
  for(const t of [312,540,776]) game.tap(t/120,s);
  game.step(820/120,s);
  assert.equal(s.totalDodges,3);
  assert.match(game.focusHint(s),/白弹/);
  game.step(890/120,s);
  assert.equal(read(s).sign,'hold');
  assert.match(game.focusHint(s),/保持.*翼星/);
  game.tap(890/120,s);
  const before=structuredClone(s);
  assert.equal(read(s).sign,'switch');
  assert.equal(read(s,{reducedMotion:true}).sign,'switch');
  assert.equal(read(s,{lessonMark:'quiet'}).sign,null);
  assert.match(game.focusHint(s),/点一下.*翼星/);
  assert.deepEqual(s,before);
  for(let delay=0;delay<=22;delay++) {
    const run=structuredClone(s);
    game.tap((890+delay)/120,run);
    assert.equal(read(run).sign,'hold');
    game.step(991/120,run);
    assert.equal(run.earnedStars,0);
    assert.doesNotMatch(game.focusHint(run),/接住翼星/);
    game.step(992/120,run);
    assert.equal(run.earnedStars,1);
    assert.match(game.focusHint(run),/接住翼星/);
    game.step(1112/120,run);
    assert.doesNotMatch(game.focusHint(run),/接住翼星/);
  }
  // A still-visible star is no reason to send a late switch.
  game.step(990/120,s);
  assert.ok(s.stars.length);
  assert.equal(read(s).sign,null);
  game.step(1030/120,s);
  assert.equal(s.earnedStars,0);
});

test('optional wing guidance yields even to an approaching wave outside the current warning range',()=>{
  const s=game.create(roundRandom(game.id,9));
  for(const t of [312,540,776,890]) game.tap(t/120,s);
  assert.equal(read(s).sign,'switch');
  s.bullets=[{x:161,y:66,rate:1.26,lane:1,wave:8,shape:0,spread:0}];
  assert.equal(read(s).sign,null);
  assert.doesNotMatch(game.focusHint(s),/点一下/);
  game.step(911/120,s);
  assert.equal(read(s).sign,'hold');
  assert.match(game.focusHint(s),/白弹/);
});

test('watching only the fixed white tile with 200 ms reaction time clears the first carrier',()=>{
  const noop=()=>{};
  let lit=false;
  const c=new Proxy({fillRect(x,y,w,h){
    if(w===17 && h===19 && this.fillStyle==='#ffffff') {
      assert.deepEqual([x,y],[13,36]);
      lit=true;
    }
  }},{get:(o,k)=>o[k]??noop});
  for(let seed=0;seed<64;seed++){
    const s=game.create(roundRandom(game.id,seed));
    let due=null;
    for(let tick=0;tick<=120*45;tick+=12) {
      game.step(tick/120,s);
      assert.ok(!s.ended,'seed '+seed+' tick '+tick);
      lit=false;
      const line=game.draw(c,tick/120,s,{focusPlay:true,teachSign:true,reducedMotion:!!(seed%2)});
      if(tick<24) assert.equal(line,'双箭头点，双竖线等');
      if(tick>=480) assert.equal(line,'','later waves and bosses leave the sign alone');
      if(lit) due??=tick+24;
      else due=null;
      if(tick===due) {
        game.tap(tick/120,s);
        due=null;
      }
    }
    assert.ok(s.carriers>=1);
  }
});

test('the next port waits through the echo gap and steady damage chips replace repeated flashes',()=>{
  const s=game.create(()=>.23);
  game.practiceBoss(s,3);
  game.tap(0,s);
  function frame(focusPlay,reducedMotion=false) {
    const marks=[];
    const c=new Proxy({fillRect(x,y,w,h){marks.push([x,y,w,h,this.fillStyle]);}},
      {get:(o,k)=>o[k]??(()=>{})});
    const before=structuredClone(s);
    game.draw(c,s.tick/120,s,{focusPlay,reducedMotion});
    assert.deepEqual(s,before);
    const white=marks.filter(m=>m[4]==='#ffffff');
    return {
      ports:white.filter(([x,,w,h])=>x===304 && w===3 && h===8).map(m=>m[1]),
      flash:white.some(([x,y,w,h])=>x===308 && y===29 && w===32 && h===32),
      chips:white.filter(([x,y,w,h])=>x>=235 && y<6 && w===2 && h===2).length,
      sparks:white.filter(([x,y,w,h])=>x>280 && y>45 && w===2 && h===2).length,
      weak:white.some(([x,y,w,h])=>x===302 && y===64 && w===5 && h===4),
    };
  }
  assert.deepEqual(frame(true).ports,[20],'an unobstructed warning still opens its port');
  game.step(200/120,s);
  assert.equal(s.warnLane,1);
  assert.equal(s.lane,1);
  assert.equal(read(s).sign,'hold');
  for(const still of [false,true])
    assert.deepEqual(frame(true,still),{ports:[],flash:false,chips:2,sparks:0,weak:true});
  const full=frame(false);
  assert.deepEqual(full.ports,[62]);
  assert.ok(full.flash && full.sparks>=8);
  game.step(1.9,s);
  assert.ok(s.bullets.every(p=>p.x<45 || p.x>100));
  assert.equal(s.warnLane,1);
  assert.deepEqual(frame(true).ports,[]);
  assert.equal(read(s).sign,'hold');
  game.step(340/120,s);
  assert.equal(read(s).sign,'switch');
});
