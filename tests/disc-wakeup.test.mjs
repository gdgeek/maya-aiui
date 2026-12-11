import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound} from '../pages/index/round-runtime.js';

const stage=weekOneStages[11], {game,duration}=stage;
const start=seed=>createRoundState(game,roundRandom(game.id,seed),{tier:stage.tier,duration,roundSeed:seed});
const boot=.14, at=ms=>boot+ms/duration;

function read(s,ms,reducedMotion) {
  const x=172;
  const seen={arc:0,eyes:0,white:false,other:[]};
  const ctx=new Proxy({
    arc(a,b,r,from,to) {
      if(a!==x || b!==40)return;
      if(r===20 && from<0) seen.arc=(to-from)/(2*Math.PI);
      if(r===11 && this.lineWidth===22) seen.white=true;
    },
    lineTo(a,b) { if(b===37 && Math.abs(a-x)===7) seen.eyes++; },
    strokeRect(a,b,w) { if(b===11 && a+w/2!==x)seen.other.push([this.strokeStyle,this.lineWidth]); },
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,at(ms),s,{reducedMotion});
  return seen;
}

test('the disc itself acknowledges boot on contact and counts both waits without lighting empty trays',()=>{
  const layouts=new Set();
  for(let seed=0;seed<256;seed++) for(const still of [false,true]) {
    const s=start(seed), first=220+s.target*s.dwell, lap=s.slots*s.dwell;
    layouts.add([s.slots,s.target,s.fromRight,s.dwell].join('/'));
    const idle=read(s,0,still);
    assert.equal(idle.eyes,0);
    assert.equal(idle.arc,0);
    tapRound(game,boot,s);
    const saved=structuredClone(s);
    for(const [from,to] of [[0,first],[first+s.dwell+.01,first+lap]]) {
      let last=0;
      for(const f of [0,.25,.5,.75,.999]) {
        const ms=from+(to-from)*f, frame=read(s,ms,still);
        assert.equal(frame.eyes,2);
        assert.ok(frame.arc>last && frame.arc<1);
        assert.deepEqual(frame.other,idle.other);
        assert.equal(frame.white,false);
        last=frame.arc;
      }
      const p=at(to+.01), copy=structuredClone(s);
      assert.equal(read(s,to+.01,still).white,true);
      assert.equal(tapRound(game,p,copy),'win');
      assert.equal(game.perfect(p,copy),from===0);
    }
    assert.deepEqual(s,saved);
  }
  assert.equal(layouts.size,30);
});

test('one dark knock keeps the same scan, admits the first white frame and spends precision across all layouts',async()=>{
  const {playTap}=await import('../pages/index/round-runtime.js');
  const {createArcadeCues}=await import('../pages/index/arcade-cues.js');
  const layouts=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=start(seed),cues=createArcadeCues(game);
    const first=220+s.target*s.dwell, next=first+(s.target?0:s.slots*s.dwell);
    layouts.add([s.slots,s.target,s.fromRight,s.dwell].join('/'));
    tapRound(game,boot,s);
    assert.equal(cues.tap(boot,s),'click');
    const dark=next-160,p=at(dark);
    const guide={at:at(next+80),after:boot,repeat:true};
    const hit=playTap(game,p,s,guide);
    assert.equal(hit.verdict,null);
    assert.equal(hit.ignored,true);
    assert.equal(hit.guide.at,guide.at);
    assert.equal(s.firstTap,boot);
    assert.equal(cues.tap(p,s),'land');
    assert.match(game.hint(p,s),/还能补/);
    const flinch=read(s,dark,true);
    assert.equal(flinch.eyes,0);
    assert.equal(flinch.white,false);
    assert.ok(flinch.arc>0);
    const copy=JSON.parse(JSON.stringify(s));
    assert.equal(tapRound(game,at(next-5),copy),null);
    assert.equal(cues.tap(at(next-5),copy),null);
    const ready=at(next+.01);
    assert.ok(read(copy,next+.01,true).white);
    assert.equal(cues.update(ready,copy),'chime');
    assert.equal(cues.update(ready,copy),null);
    assert.equal(tapRound(game,ready,copy),'win');
    assert.equal(game.perfect(ready,copy),false);
  }
  assert.equal(layouts.size,30);
});

test('a second deliberate dark selection fails, and a scan with no white time left never promises a rescue',()=>{
  const s=start(1);
  tapRound(game,boot,s);
  assert.equal(tapRound(game,at(300),s),null);
  assert.equal(tapRound(game,at(599),s),null);
  assert.equal(tapRound(game,at(600),s),'lose');
  for(const spare of [-1,0,1,90]) {
    const last=start(1),first=220+last.target*last.dwell;
    const startAt=1-(first+spare)/duration;
    tapRound(game,startAt,last);
    assert.equal(tapRound(game,startAt+400/duration,last),spare<=0?'lose':null);
    if(spare>0) assert.equal(tapRound(game,1-spare/2/duration,last),'win');
  }
});

test('the original catalog selection fails on the first empty slot',()=>{
  const original=stage.chapter.games.find(g=>g.id===game.id);
  const s=original.create(()=>.4,{tier:1,duration});
  assert.equal(s.discKnock,undefined);
  tapRound(original,boot,s);
  assert.equal(tapRound(original,at(220+325*1.5),s),'lose');
});
