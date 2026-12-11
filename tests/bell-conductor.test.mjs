import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages,sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,openingGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

const stage=weekOneStages[18], {game,tier,duration}=stage;
const raw=stage.chapter.games.find(g=>g.id===game.id);
const ranked=sprintGamePresentation(raw,stage);
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),{tier,duration,roundSeed:seed});
function picture(s,p,win=false) {
  const ops=[], before=structuredClone(s);
  const ctx=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite),op);
    ops.push([op,...args]);
  }});
  if(win) game.outcome(ctx,p,s,true);
  else game.draw(ctx,p,s);
  assert.deepEqual(s,before);
  return ops;
}
const hasScore=ops=>ops.some(([op,x,y,w])=>op==='fillRect' && x===296 && y===24 && w===43);

test('the conductor counts down without displaying the melody or spending a guided strike',()=>{
  const tunes=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=make(seed), [first,second]=game.demo(s);
    tunes.add(game.replayVariant(s));
    let guide=openingGuide(game,s,3);
    assert.equal(hasScore(picture(s,.2)),false);
    for(const p of [.1,s.reveal+.01]) {
      const early=playTap(game,p,s,guide);
      assert.equal(early.ignored,true);
      guide=early.guide;
      assert.equal(guide.at,first);
    }
    guide=playTap(game,first,s,guide).guide;
    const duplicate=playTap(game,first+.01,s,guide);
    assert.equal(duplicate.ignored,true);
    assert.equal(duplicate.guide.at,second);
    const next=(1+s.open)/2;
    const bars=[];
    for(const p of [s.reveal+.003,first+.02,next-.01,next+.02,second]) {
      const ops=picture(s,p);
      assert.equal(hasScore(ops),false);
      assert.deepEqual(ops,picture({...s,expected:s.expected.map(n=>1-n),original:s.original.map(n=>1-n),reverse:!s.reverse},p));
      bars.push(ops.filter(([op,x,y])=>op==='fillRect'&&x===160&&y===72).at(-1)?.[3]);
    }
    assert.ok(bars[1]>0 && bars[1]<bars[2] && bars[2]<40);
    assert.equal(bars[3],undefined);
    assert.equal(playTap(game,second,s,duplicate.guide).verdict,'win');
    assert.equal(game.perfect(1,s),true);
    assert.equal(hasScore(picture(s,1,true)),false);
    assert.equal(picture(s,1,true).filter(([op,x,y,r])=>op==='arc' && !x && !y && r===14).length,2);
    assert.deepEqual(picture(s,1,true),picture(s,2,true));
  }
  assert.equal(tunes.size,4);
});

test('each missed note closes only after its last valid instant and never invents an incorrect strike',()=>{
  for(let seed=0;seed<256;seed++) for(const i of [0,1]) {
    const s=make(seed);
    if(i) playTap(game,game.demo(s)[0],s,null);
    const slot=Number(s.expected[i]!==s.firstBell[i]);
    const end=s.open+(2*i+slot+1)*(1-s.open)/4;
    const before=end-.001/duration;
    assert.equal(updateRound(game,before,s).verdict,null);
    const played=structuredClone(s);
    assert.equal(playTap(game,before,played,null).verdict,i?'win':null);
    assert.equal(played.completed,i+1);
    assert.equal(updateRound(game,Math.min(1,end+.001/duration),s).verdict,'lose');
    assert.match(game.retryHint(s),/漏了/);
  }
});

test('ranked bells keep both original scans, even after a missed star',()=>{
  assert.equal(ranked.failed,raw.failed);
  assert.equal(ranked.replayVariant,undefined);
  for(let seed=0;seed<32;seed++) {
    const s=make(seed,ranked);
    assert.deepEqual(s,make(seed,raw));
    assert.equal(playTap(ranked,.1,s,null).ignored,false);
    assert.equal(updateRound(ranked,s.open+.4*(1-s.open),s).verdict,null);
    assert.equal(s.waitTap,undefined);
  }
});
