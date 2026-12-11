import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,playTap,updateRound} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';
import {createRoundFeedback} from '../pages/index/round-feedback.js';
import {createExample} from '../pages/index/result-example.js';

const stage=campaignStages[17],g=stage.game;
const fresh=(seed,game=g)=>createRoundState(game,roundRandom(game.id,seed),{tier:stage.tier,duration:stage.duration,roundSeed:seed});
const pitch=on=>on?'high':'low';

test('remember three pitches and repair only changed notes without looking at the answer or the clock',()=>{
  const patterns=new Set(),routes=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=fresh(seed),heard=[],song=[];
    const f=createRoundFeedback(g,s.duration,n=>heard.push(n));
    let due=Infinity,verdict=null,slot=0;
    for(let ms=0;!verdict && ms<=s.duration;ms+=95) {
      if(ms>=due) {
        const p=due/s.duration;
        verdict=playTap(g,p,s).verdict;
        f.tap(p,s,verdict);
        due=Infinity;
      }
      const p=ms/s.duration;
      verdict=updateRound(g,p,s).verdict;
      f.update(p,s,verdict);
      f.update(p,s,verdict);
      for(const n of heard.splice(0)) {
        if(n==='step1'||n==='step2')continue;
        assert.ok(n==='high'||n==='low',n);
        if(song.length<3) song.push(n);
        else if(song[slot++]!==n) due=ms+245;
      }
    }
    assert.deepEqual(song,s.original.map(pitch));
    assert.equal(verdict,'win',String(seed));
    assert.ok(g.perfect(1,s));
    patterns.add(song.join());
    routes.add(s.touchedLamps);
  }
  assert.ok(patterns.size>=6);
  assert.equal(routes.size,6);
});

test('only the current lamp sings, never a hidden answer, a covered row or the result of a tap',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=fresh(seed),f=createArcadeCues(g);
    assert.equal(f.update(0,{...s,answer:s.answer.map(x=>!x)}),pitch(s.original[0]));
    assert.equal(f.update(s.reveal*.9,s),pitch(s.original[2]));
    assert.equal(f.update(s.reveal,s),null);
    assert.equal(f.update(s.open-.00001,s),null);
    assert.equal(f.update(s.open,{...s,expected:s.expected.map(x=>!x)}),pitch(s.answer[0]));
    const p=s.open+.4*(1-s.open);
    f.tap(p,s,playTap(g,p,s).verdict);
    assert.equal(f.update(p,s),null);
    assert.equal(f.update(p+.001,s),null);
  }
});

test('review repeats the visible melody once through reading holds, while ranked lamps retain their old sounds',()=>{
  const base=stage.chapter.games.find(x=>x.id===g.id);
  const ranked=sprintGamePresentation(base,stage);
  for(let seed=0;seed<32;seed++) {
    const s=fresh(seed),before=structuredClone(s),notes=[];
    const ex=createExample(g,s,s.duration,null,n=>notes.push(n));
    for(let i=0;i<300 && !ex.done;i++)ex.advance(80);
    assert.ok(ex.done);
    const last=before.answer.findLastIndex((v,i)=>v!==before.expected[i]);
    assert.deepEqual(notes.filter(n=>n==='high'||n==='low'),
      [...before.original,...before.answer.slice(0,last+1)].map(pitch));
    const r=fresh(seed,ranked),f=createArcadeCues(ranked);
    assert.deepEqual([0,r.reveal,r.open].map(p=>f.update(p,r)),[null,'land',null]);
  }
});
