import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,playTap,updateRound,roundInstruction,campaignBriefing} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {campaignWinLine} from '../pages/index/campaign-handoff.js';

function run(n,seed,ranked=false) {
  const stage=campaignStages[n-1], {tier,duration}=stage;
  const original=stage.chapter.games.find(g=>g.id===stage.game.id);
  const g=ranked?sprintGamePresentation(original,stage):stage.game;
  const s=createRoundState(g,roundRandom(g.id,seed),{tier,duration,difficulty:tier/2,roundSeed:seed});
  const cues=createArcadeCues(g);
  const tap=p=>cues.tap(p,s,playTap(g,p,s).verdict);
  const frame=p=>cues.update(p,s,updateRound(g,p,s).verdict);
  return {g,s,tap,frame};
}

test('disc direction, position and speed never change reading time or sound before the disc lights',()=>{
  const prompts=new Map();
  for(let seed=0;seed<128;seed++) {
    const {g,s,tap,frame}=run(12,seed);
    const prompt=roundInstruction(g,s);
    assert.match(prompt,/盘变白再点/);
    if(prompts.has(s.fromRight)) assert.equal(prompt,prompts.get(s.fromRight));
    prompts.set(s.fromRight,prompt);
    const start=.04, at=ms=>start+ms/s.duration;
    assert.equal(frame(0),null);
    assert.equal(tap(start),'click');
    const first=220+s.target*s.dwell;
    assert.equal(frame(at(first-1)),null);
    assert.equal(frame(at(first+1)),'chime');
    assert.equal(frame(at(first+2)),null);
    // Jump straight to a later visit without rendering its intervening gap.
    assert.equal(frame(at(first+s.slots*s.dwell+1)),'chime');
    assert.equal(frame(at(first+s.slots*s.dwell+2)),null);
  }
  assert.equal(prompts.size,2);
  const [left,right]=prompts.values();
  assert.equal(campaignBriefing('retro-03',left,left,null).duration,520);
  assert.deepEqual(campaignBriefing('retro-03',right,left,null),{duration:520,notice:''});
});

test('cassette sounds on a visible match and again at the check, never for a lock too late to confirm',()=>{
  for(let seed=0;seed<128;seed++) {
    const {s,tap,frame}=run(13,seed);
    const at=s.slot/s.order.length;
    assert.equal(frame(at-.001),null);
    assert.equal(frame(at+.001),'chime');
    assert.equal(frame(at+.002),null);
    assert.equal(tap(at+.05),'click');
    assert.equal(frame(at+.05+(s.confirmDelay-1)/s.duration),null);
    assert.equal(frame(at+.05+(s.confirmDelay+1)/s.duration),'chime');
    assert.equal(frame(at+.05+(s.confirmDelay+2)/s.duration),null);
    const late=run(13,seed);
    assert.equal(late.frame(at+.01),'chime');
    assert.equal(late.frame(1-.95/late.s.order.length),'chime');
    assert.equal(run(13,seed).frame(.99),null);
  }
});

test('gate one distinguishes holding course from changing, and the moon sounds only inside its live star',()=>{
  const heard=new Set();
  for(let seed=0;seed<128;seed++) {
    const flight=run(14,seed);
    const {requests}=flight.s;
    if(flight.s.mode!==requests[0]) flight.tap(.12);
    const {gates}=flight.s;
    const sound=flight.frame(gates[0]+.001);
    assert.equal(sound,requests[0]===requests[1]?'land':'chime');
    heard.add(sound);
    assert.equal(flight.frame(gates[0]+.002),null);
    const {g,s,tap,frame}=run(15,seed);
    const [start,center]=g.demo(s);
    const star=center-(s.width-s.difficulty*.032)*.3/s.rate;
    assert.equal(tap(start),'click');
    assert.equal(frame(star-.0001),null);
    assert.equal(frame(star+.0001),'chime');
    assert.equal(frame(center),null);
    tap(center);
    assert.equal(g.perfect(center,s),true);
    assert.equal(frame(center+.001),null);
    const skipped=run(15,seed);
    skipped.tap(start);
    assert.equal(skipped.frame(center+.05),null);
  }
  assert.equal(heard.size,2);
});

test('ranked machines keep their original prompts and do not gain campaign timing cues',()=>{
  for(const n of [12,13,14,15]) {
    const {g,s,tap,frame}=run(n,0,true);
    assert.equal(roundInstruction(g,s),g.prompt);
    if(n===14) continue; // Crossing the first gate still has a ranked cue.
    if(n!==13) tap(.01);
    for(let i=2;i<99;i++) assert.notEqual(frame(i/100),'chime');
  }
});

test('precision captions match the disc cast and the lunar phase',()=>{
  const lines=new Set();
  for(let n=11;n<=15;n++) for(let seed=0;seed<64;seed++) {
    const {g,s}=run(n,seed);
    const ordinary=campaignWinLine(g,s,false);
    if(n===15) assert.match(ordinary,[/睡帽/,/耳机/,/白班/][s.phase]);
    else assert.match(ordinary,[/电就跑/,/赞/,/随礼/,/胡子/][n-11]);
    const line=campaignWinLine(g,s,true);
    assert.notEqual(line,g.winLine);
    if(n===12) assert.equal(line.includes('鸭'),s.slots===3);
    if(n===15) assert.match(line,[/睡/,/合唱/,/伞/][s.phase]);
    lines.add(line);
  }
  assert.equal(lines.size,9);
});

test('locking immediately after the rewind chime still clicks once and remembers the return',()=>{
  const {g,s,frame,tap}=run(13,1);
  const at=(s.order.length-1)/s.order.length+.002;
  assert.equal(frame(at),'chime');
  assert.equal(tap(at+.006),'click');
  assert.equal(frame(at+.009),null);
  const ready=at+.006+s.confirmDelay/s.duration;
  assert.equal(frame(ready),'chime');
  tap(ready+.01);
  assert.ok(s.confirmed);
  assert.match(campaignWinLine(g,s,false),/倒带/);
});
