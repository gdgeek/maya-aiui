import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,missedBeat,retrySupport,openingGuide,playTap,updateRound} from '../pages/index/round-runtime.js';

const levels=[2,10,11,12,13,21,22,27,28,29,30,31,33,35,38];
function fresh(n,seed,misses=1) {
  const stage=campaignStages[n-1], {game:g,tier,duration,openingLesson}=stage;
  const s=createRoundState(g,roundRandom(g.id,seed),{tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed});
  return {g,s,ms:campaignDuration(stage,misses)};
}

test('a partial miss teaches just the missing beat on a fresh layout, without borrowing the previous clock',()=>{
  for(const n of levels) for(let seed=0;seed<64;seed++) {
    const {g,s}=fresh(n,seed);
    assert.equal(missedBeat(g,s),0);
    for(const p of g.demo(s).slice(0,-1)) playTap(g,p,s);
    assert.equal(updateRound(g,1,s).verdict,'lose');
    const done=missedBeat(g,s);
    assert.ok(done>0);
    for(const misses of [1,2]) {
      const {s:t,ms}=fresh(n,seed+1,misses);
      const plan=g.demo(t),count=Math.min(done,plan.length-1);
      const support=retrySupport(g,t,misses,done,ms);
      let q=openingGuide(g,t,misses);
      if(misses===1) assert.equal(q,null);
      for(let i=0;i<count;i++) {
        q=playTap(g,plan[i],t,q,support).guide;
        if(i+1<count) assert.equal(q,null);
      }
      assert.ok(q?.at>plan[count-1],n+' seed '+seed);
      assert.equal(q.repeat,undefined);
      assert.equal(q.remaining,undefined);
      for(const p of [q.at-50/t.duration,q.at,q.until]) {
        const copy=structuredClone(t);
        const action=playTap(g,p,copy,q,structuredClone(support));
        assert.equal(action.ignored,false);
        assert.equal(action.guide,null);
        // A thicker pearl this time needs one more unassisted push.
        if(n===29 && count+1<plan.length) {
          g.step(copy.release,copy);
          const extra=playTap(g,copy.release,copy,action.guide,support);
          assert.equal(extra.guide,null);
        }
        assert.equal(action.verdict || updateRound(g,1,copy).verdict,'win',n+' seed '+seed);
      }
    }
  }
});

test('a queued third guest needs two releases, ignored presses cannot consume or multiply the reminder',()=>{
  const {g,s,ms}=fresh(33,0);
  const [a,b]=g.demo(s),support=retrySupport(g,s,1,2,ms);
  assert.equal(playTap(g,a,s,null,support).guide,null);
  const early=a+.85*s.gap/(s.speed*s.paces[0]);
  assert.ok(playTap(g,early,s,null,support).ignored);
  assert.equal(support.presses,1);
  const q=playTap(g,b,s,null,support).guide;
  assert.ok(q.at>b);
  assert.equal(playTap(g,q.at,s,q,support).guide,null);
  assert.equal(updateRound(g,1,s).verdict,'win');
});

test('no help leaks into a fresh run, full coaching, memory or an impossible finish',()=>{
  for(let n=1;n<=40;n++) {
    const {g,s,ms}=fresh(n,1);
    if(!levels.includes(n)) assert.equal(missedBeat(g,s),0);
    for(const [misses,done] of [[0,1],[1,0],[3,1],[4,2]])
      assert.equal(retrySupport(g,s,misses,done,ms),null);
  }
  const {g,s,ms}=fresh(27,0);
  const support=retrySupport(g,s,1,1,ms);
  assert.equal(playTap(g,.01,s,null,support).guide,null);
});
