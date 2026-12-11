import assert from 'node:assert/strict';
import test from 'node:test';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {weekOneStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,updateRound,playTap} from '../pages/index/round-runtime.js';

const stage=weekOneStages[18], {game,tier,duration}=stage;
const ranked=sprintGamePresentation(stage.chapter.games.find(g=>g.id===game.id),stage);
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});

function draw(s,p,won=false,g=game) {
  const commands=[], before=structuredClone(s);
  const ctx=new Proxy({}, {get:(_,op)=>(...args)=>commands.push([op,...args])});
  if (won) g.outcome(ctx,p,s,true);
  else g.draw(ctx,p,s,{reducedMotion:true});
  assert.deepEqual(s,before);
  return commands;
}
const bars=commands=>commands.filter(([op,x,y,w,h])=>op==='fillRect' && y===77 && h===3);
const headphones=commands=>commands.some(([op,x,y])=>op==='translate' && x===180 && Math.abs(y-42)<6);

const has=(ops,...head)=>ops.some(row=>head.every((v,i)=>row[i]===v));
function read(ops) {
  const waves=ops.filter(([op,x,y])=>op==='moveTo' && x>172 && y===29).length;
  const tails=ops.filter(([op,x,y])=>op==='moveTo' && x===202 && [36,41,46].includes(y)).length;
  const beat=waves || tails ? waves+tails-1 : null;
  const mark=has(ops,'moveTo',178,25)?1:has(ops,'moveTo',172,25)?0:null;
  return {beat,mark,white:ops.filter(([op,x,y])=>op==='moveTo'&&x===139&&y===66).length===2,
    exact:has(ops,'arc',170,13,2)};
}

test('one silent bell shows both beats in place, hides them, then offers the same choices for every melody',()=>{
  const tunes=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    tunes.add(s.expected.join(''));
    for(const beat of [0,1]) {
      assert.deepEqual(read(draw(s,beat*s.reveal/2)),{beat,mark:s.expected[beat],white:false,exact:false});
    }
    assert.deepEqual(read(draw(s,s.reveal)),{beat:null,mark:null,white:false,exact:false});
    for(const p of [s.reveal,s.open,.73]) {
      assert.deepEqual(draw(s,p),draw({...s,reverse:!s.reverse,original:[1,0],expected:[0,1]},p));
    }
  }
  assert.equal(tunes.size,4);
});

test('watching just the centre every 95 ms with 180 ms reaction time works for ordinary and precise strikes',()=>{
  for(let seed=0;seed<64;seed++) for(const precise of [false,true]) {
    const s=make(seed),heard=[];
    let pending=null,win=false;
    for(let ms=0;ms<duration;ms+=95) {
      if(pending!=null && pending<=ms) {
        const result=playTap(game,pending/duration,s,null);
        pending=null;
        if(result.verdict==='win'){win=true;break}
        assert.equal(result.verdict,null);
      }
      const p=ms/duration;
      assert.equal(updateRound(game,p,s).verdict,null);
      const {beat,mark,white,exact}=read(draw(s,p));
      if(!white && mark!=null) heard[beat]=mark;
      if(white && mark===heard[beat] && (!precise || exact) && pending==null) pending=ms+180;
    }
    assert.equal(win,true);
    assert.equal(game.perfect(1,s),precise);
  }
});

test('only two accurate strikes turn the bells into headphones, preserving every melody',()=>{
  const poses=new Map();
  for(let seed=0;seed<128;seed++) for(const precise of [true,false]) {
    const s=make(seed), [a,b]=game.demo(s);
    playTap(game,precise?a:a-.35*(1-s.open)/4,s,null);
    assert.equal(playTap(game,b,s,null).verdict,'win');
    assert.equal(game.perfect(b,s),precise);
    assert.equal(headphones(draw(s,.4,true)),false);
    const end=draw(s,1,true);
    assert.equal(headphones(end),precise);
    assert.deepEqual(end,draw(s,2,true));
    if(precise) poses.set(s.expected.join(''),JSON.stringify(end));
  }
  assert.equal(new Set(poses.values()).size,4);
  const s=make(0,ranked);
  assert.deepEqual(bars(draw(s,.1,false,ranked)),[]);
  assert.equal(headphones(draw({...s,completed:2,cleanNotes:2},1,true,ranked)),false);
});

test('every melody works with all four response orders without revealing the answer',t=>{
  const layouts=new Set();
  let oldTiming=0;
  for(let seed=0;seed<512;seed++) {
    const s=make(seed), width=(1-s.open)/4;
    const heard=[0,1].map(i=>read(draw(s,(i+.5)*s.reveal/2)).mark);
    const audio=createArcadeCues(game), pitch=mark=>mark?'high':'low';
    assert.equal(audio.update(0,s),pitch(heard[0]));
    assert.equal(audio.update(s.reveal/2,s),pitch(heard[1]));
    const fixed=structuredClone(s);
    let result;
    for(const i of [0,1]) {
      result=playTap(game,fixed.open+(2*i+heard[i]+.5)*width,fixed,null);
      if(result.verdict) break;
    }
    if(result.verdict==='win') oldTiming++;
    const order=[];
    for(const i of [0,1]) {
      const start=s.open+2*i*width;
      const frame=draw(s,start+.5*width);
      const first=read(frame);
      assert.equal(first.beat,i);
      assert.ok(first.white && first.exact);
      assert.deepEqual(frame,draw({...s,expected:s.expected.map(x=>1-x)},start+.5*width));
      order.push(first.mark);
      const at=start+(first.mark===heard[i] ? .5 : 1.5)*width;
      assert.equal(read(draw(s,at)).mark,heard[i]);
      assert.equal(audio.update(start+.5*width,s),null);
      const {verdict}=playTap(game,at,s,null);
      assert.equal(verdict,i?'win':null);
      assert.equal(audio.tap(at,s,verdict),pitch(heard[i]));
    }
    assert.ok(game.perfect(1,s));
    layouts.add(heard.join('')+'/'+order.join(''));
    const cups=draw(s,1,true).filter(([op,x,y])=>op==='moveTo' && y===25 && (x===172 || x===178));
    assert.deepEqual(cups.map(([,x])=>Number(x===178)),heard);
  }
  assert.equal(layouts.size,16);
  assert.ok(oldTiming>0 && oldTiming<256);
  t.diagnostic('Old star-first timing won '+oldTiming+'/512. Reading the centre earned 512 precise clears.');
});

test('ordinary boots land in melody order and reduced motion holds the finished pair or headphones',()=>{
  const tunes=new Set();
  for(let seed=0;seed<32;seed++) for(const precise of [false,true]) {
    const s=make(seed), [a,b]=game.demo(s);
    playTap(game,precise?a:a-.35*(1-s.open)/4,s,null);
    assert.equal(playTap(game,b,s,null).verdict,'win');
    const last=draw(s,1,true), still=[];
    const ctx=new Proxy({},{get:(_,op)=>(...args)=>still.push([op,...args])});
    game.outcome(ctx,.13,s,true,b,{reducedMotion:true});
    assert.deepEqual(still,last);
    if(precise) continue;
    const marks=last.filter(([op,x,y])=>op==='moveTo' && y===25 && (x===172 || x===178));
    assert.deepEqual(marks.map(([,x])=>Number(x===178)),s.expected);
    const boots=t=>draw(s,t,true).filter(([op,x,y])=>op==='arc' && y===54).map(([,x])=>x);
    assert.deepEqual(boots(.42),[150]);
    assert.deepEqual(boots(.66),[150,194]);
    assert.deepEqual(boots(1),[150]);
    tunes.add(s.expected.join());
  }
  assert.equal(tunes.size,4);
});
