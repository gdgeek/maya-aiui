import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,renewGuide,playTap,updateRound} from '../pages/index/round-runtime.js';
import {createArcadeCues} from '../pages/index/arcade-cues.js';

const gate=weekTwoStages[12].game, sign=weekTwoStages[13].game;
const fresh=(g,seed)=>g.create(roundRandom(g.id,seed));
const ranked=g=>weekTwoGames.find(x=>x.id===g.id);
function picture(g,s,p,end) {
  const before=structuredClone(s),ops=[];
  const ctx=new Proxy({},{get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    ops.push([op,...args]);
  }});
  if(end==null) g.draw(ctx,p,s);
  else g.outcome(ctx,end,s,s.verdict==='win',p);
  assert.deepEqual(s,before);
  return ops;
}

test('both gate reminders follow actual releases, including a late start and opposite timing errors',()=>{
  const bands=new Set();
  for(let seed=0;seed<256;seed++) for(const drift of [-90,90]) {
    const s=fresh(gate,seed), first=.18;
    let q=openingGuide(gate,s,3);
    updateRound(gate,first,s);
    q=renewGuide(gate,s,q,first);
    q=playTap(gate,first,s,q).guide;
    const second=q.at+drift/s.duration;
    updateRound(gate,second,s);
    q=playTap(gate,second,s,renewGuide(gate,s,q,second)).guide;
    const third=q.at-drift/s.duration;
    const hold=playTap(gate,third,s,q).guide;
    assert.equal(hold.at,null);
    assert.ok(playTap(gate,third+.01,s,hold).ignored);
    assert.equal(updateRound(gate,1,s).verdict,'win');
    assert.equal(gate.perfect(1,s),true);
    assert.equal(gate.completedSteps(s),3);
    assert.equal(s.taps,3);
    bands.add(JSON.stringify(picture(gate,s,1,1)));
  }
  assert.equal(bands.size,6);
  assert.equal(ranked(gate).retryPlan,undefined);
});

test('a tight closing time shortens the suggested waits, an impossible finish gets no marker',()=>{
  for(let seed=0;seed<64;seed++) {
    for(const spare of [50,-1]) {
      const s=fresh(gate,seed);
      // Walk the fastest legal line. The final runner now dashes,
      // so its crossing cannot be inferred from the opening speed.
      const probe=structuredClone(s);
      for(let i=0;i<3;i++) {
        gate.tap(probe.tick/1200,probe);
        while(!probe.verdict && gate.completedSteps(probe)===i && probe.tick<1200)
          gate.step((probe.tick+1)/1200,probe);
      }
      assert.equal(probe.verdict,'win');
      const ticks=probe.tick;
      const p=(1200-ticks-spare)/1200;
      let q=playTap(gate,p,s,openingGuide(gate,s,3)).guide;
      if(spare<0) {assert.equal(q,null);continue;}
      for(let i=0;i<2;i++) q=playTap(gate,q.at,s,q).guide;
      assert.equal(updateRound(gate,1,s).verdict,'win');
      assert.ok(gate.perfect(1,s));
    }
  }
});

test('both real contact windows sound once, and a quick successful push still pops',()=>{
  const faces=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=fresh(sign,seed), cue=createArcadeCues(sign);
    const [a]=sign.demo(s);
    for(const at of [a,a+.5]) {
      for(const [offset,tone] of [[-.07,null],[-.03,'chime'],[-.025,null]]) {
        const p=at+offset;
        updateRound(sign,p,s);
        assert.equal(cue.update(p,s,null),tone);
      }
      if(at===a) assert.ok(picture(sign,s,at).some(([op,x,y])=>op==='moveTo'&&x===172&&y===41));
    }
    const p=a+.48;
    playTap(sign,p,s,null);
    assert.equal(cue.tap(p,s,null),'pop');
    assert.equal(updateRound(sign,1,s).verdict,'win');
    assert.equal(sign.perfect(1,s),false);
    faces.add(JSON.stringify(picture(sign,s,1,1)));
  }
  assert.equal(faces.size,3);
  assert.equal(ranked(sign).contactLit,undefined);
});

test('only the dead tail is cut, and a stalled tap and a fine replay hold the same missed sign',()=>{
  for(let seed=0;seed<256;seed++) {
    const s=fresh(sign,seed), fine=structuredClone(s), last=.5+(s.bubble+5-68)/470;
    const edge=structuredClone(s);
    playTap(sign,last-1e-7,edge,null);
    assert.equal(updateRound(sign,1,edge).verdict,'win');
    assert.equal(playTap(sign,.99,s,null).verdict,'lose');
    for(let i=0;i<=1200&&!fine.verdict;i+=7) updateRound(sign,i/1200,fine);
    assert.deepEqual(s,fine);
    assert.equal(s.taps,0);
    assert.ok(s.tick/1200>last && s.tick/1200<last+.027);
    assert.deepEqual(picture(sign,s,.99,1),picture(sign,fine,fine.tick/1200,1));
  }
});
