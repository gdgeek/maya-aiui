import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages } from '../pages/index/catalog.js';
import { weekTwoGames } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { tapRound, updateRound } from '../pages/index/round-runtime.js';

const game=campaignStages.find(stage=>stage.game.id==='w2-rain').game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const make=(seed,g=game)=>g.create(roundRandom(g.id,seed));
const rimTick=d=>Math.ceil((d.born+25/180)*1200);

test('a miss on any drop locks at the rim, including taps on that tick and frames skipping to timeout',()=>{
  for(const [seed,index] of [[0,0],[4,1],[31,2]]) {
    const initial=make(seed);
    if(index===0) tapRound(game,0.01,initial);
    if(index===2) tapRound(game,game.demo(initial)[0],initial);
    const tick=rimTick(initial.drops[index]);
    if(index===2) assert.ok(tick/1200+40/180>1,'the old fall would run past timeout');
    const before=structuredClone(initial);
    assert.equal(updateRound(game,(tick-1)/1200,before).verdict,null);
    const exact=structuredClone(before);
    assert.equal(tapRound(game,tick/1200,exact),'lose');
    assert.equal(exact.taps,before.taps);
    assert.equal(exact.tick,tick);
    assert.equal(exact.reason,'coal-wet');
    assert.equal(exact.drops[index].status,'coal');
    assert.ok(game.retryHint(exact,1).startsWith(['第一滴','第二滴','第三滴'][index]));
    for(const stride of [1,7,40,1200]) {
      const s=structuredClone(initial);
      let result;
      for(let i=s.tick;!result;i+=stride) result=updateRound(game,Math.min(1,i/1200),s).verdict;
      assert.equal(result,'lose');
      assert.deepEqual(s,exact);
      assert.equal(tapRound(game,1,s),'lose');
      assert.deepEqual(s,exact);
    }
  }
});

test('all shower routes remain playable until the third catch, and the rim itself counts',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    for(const p of game.demo(s)) assert.equal(tapRound(game,p,s),null);
    const end=structuredClone(s);
    assert.equal(game.step(1,end),'win');
    const rim=rimTick(s.drops[2]);
    const tick=end.finishFrom+Math.ceil((rim-end.finishFrom)/3);
    assert.equal(updateRound(game,(tick-1)/1200,s).verdict,null);
    assert.equal(s.drops[2].status,'falling');
    assert.equal(updateRound(game,tick/1200,s).verdict,'win');
    assert.equal(s.tick,rim);
    assert.deepEqual(s,end);
    assert.ok(game.perfect(tick/1200,s));
  }
  for(const extra of [0,0.01]) {
    const s=make(0), tick=rimTick(s.drops[0]);
    updateRound(game,(tick-1)/1200,s);
    s.drops[0].x=(s.umbrellaX+s.direction*s.speed/1200)+s.halfWidth+extra;
    assert.equal(updateRound(game,tick/1200,s).verdict,extra?'lose':null);
    assert.equal(s.drops[0].status,extra?'coal':'shielded');
  }
});

test('only the unavoidable catch speeds up and keeps its offset and stamp through a trailing press',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    for(const at of game.demo(s)) game.tap(at,s);
    routes.add(s.turns.join('/')+Math.sign(s.startDir));
    const finish=structuredClone(s);
    game.step(1,finish);
    const start=finish.finishFrom, rim=rimTick(s.drops[2]);
    const end=start+Math.ceil((rim-start)/3);
    assert.ok(end<rim-40);
    game.step((start-1)/1200,s);
    assert.equal(s.finishFrom,undefined);
    const distance=()=>Math.abs(s.umbrellaX-s.drops[2].x)+(rim-s.tick)*s.speed/1200;
    assert.ok(distance()>=s.halfWidth-1e-8);
    game.step(start/1200,s);
    assert.equal(s.finishFrom,start);
    assert.ok(distance()<s.halfWidth);
    const saved=JSON.parse(JSON.stringify(s)), extra=structuredClone(s);
    for(let tick=start+1;tick<end;tick++) {
      game.step(tick/1200,s);
      assert.equal(s.tick,start+3*(tick-start));
      assert.ok(game.handsOff(tick/1200,s));
    }
    assert.equal(game.step(end/1200,s),'win');
    assert.deepEqual(s,finish);
    assert.equal(game.step(end/1200,saved),'win');
    assert.deepEqual(saved,s);
    // No further input can be needed on the accelerated ending.
    game.step((start+4)/1200,extra);
    const original=structuredClone(extra);
    const receipt={};
    game.tap((start+4)/1200,extra,receipt);
    assert.equal(receipt.ignored,true);
    assert.deepEqual(extra,original);
    assert.equal(game.step(1,extra),'win');
    assert.deepEqual(extra,finish);
    assert.equal(game.perfect(1,extra),true);
  }
  assert.equal(routes.size,6);
});

test('the miss animation follows the actual column, extinguishes the flames and leaves simulation frozen',()=>{
  for(const seed of [1,3,4]) {
    const s=make(seed);
    assert.equal(updateRound(game,1,s).verdict,'lose');
    const frozen=structuredClone(s), x=s.drops[1].x;
    function frame(t) {
      const marks=[];
      const c=new Proxy({}, {get:(_,key)=>(...args)=>marks.push([key,...args])});
      game.outcome(c,t,s,false,s.tick/1200);
      assert.deepEqual(s,frozen);
      return marks;
    }
    const dropY=marks=>marks.find(([op,u,,r])=>op==='arc'&&u===x&&r===4)?.[2];
    const fires=marks=>marks.filter(([op,u,y])=>op==='moveTo'&&[144,184,223].includes(u)&&y===67).length;
    assert.equal(dropY(frame(0)),42);
    assert.equal(fires(frame(0)),3);
    assert.ok(dropY(frame(.12))>42 && dropY(frame(.12))<68);
    const end=frame(.56);
    assert.equal(dropY(end),undefined);
    assert.equal(fires(end),0);
    for(const side of [-1,1]) assert.ok(end.some(([op,u,,r])=>op==='arc'&&u===x+side*21&&r===6));
    assert.ok(end.some(([op,u,y])=>op==='lineTo'&&u===x&&y===80));
  }
});

test('ranked play keeps the falling interval and can still turn before the coal gets wet',()=>{
  const s=make(4,ranked);
  assert.equal(s.turns,undefined);
  const d=s.drops[1], rim=rimTick(d), coal=Math.ceil((d.born+65/180)*1200);
  assert.equal(updateRound(ranked,rim/1200,s).verdict,null);
  assert.equal(d.status,'falling');
  const direction=s.direction;
  assert.equal(tapRound(ranked,rim/1200,s),null);
  assert.equal(s.direction,-direction);
  assert.equal(updateRound(ranked,(coal-1)/1200,s).verdict,null);
  assert.equal(updateRound(ranked,coal/1200,s).verdict,'lose');
  assert.equal(d.status,'coal');
  assert.equal(s.reason,'coal-wet');
});

test('a recovered shower also skips the inevitable glide without granting a precision stamp',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed);
    const taps=game.demo(s);
    for(const p of [.03,.031,...taps]) game.tap(p,s);
    const end=structuredClone(s);
    assert.equal(game.step(1,end),'win');
    const from=end.finishFrom, rim=rimTick(end.drops[2]);
    assert.ok(from<rim);
    const at=from+Math.ceil((rim-from)/3);
    assert.equal(game.step((at-1)/1200,s),null);
    assert.equal(game.step(at/1200,s),'win');
    assert.deepEqual(s,end);
    assert.equal(game.perfect(1,s),false);
  }
});
