import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoGames,weekTwoStages} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=weekTwoStages.find(s=>s.game.id==='w2-queue').game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const make=(seed,g=game)=>g.create(roundRandom(g.id,seed));
function play(seed,taps,g=game) {
  const s=make(seed,g);
  for(const p of taps) if(g.tap(p,s)) break;
  g.timeout(s);
  return s;
}
function draw(p,s) {
  const marks=[];
  const ctx=new Proxy({},{get:(_,method)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([method,...args]);
  }});
  game.draw(ctx,p,s);
  return marks;
}

test('six visible orders change the two gaps, with a quick final crossing and room for opposite timing errors',()=>{
  const orders=new Map();
  const fixed=[650,2184,3718].map(ms=>ms/game.duration);
  let repeated=0;
  for(let seed=128;seed<256;seed++) {
    const s=make(seed), plan=game.demo(s);
    assert.notEqual(s.paces[0],s.paces[1]);
    assert.equal(s.paces[2],1.35);
    assert.equal(game.lessonSteps(s).length,3);
    orders.set(game.replayVariant(s),JSON.stringify(draw(0,s)));
    const demo=play(seed,plan);
    assert.equal(demo.verdict,'win');
    assert.ok(game.perfect(1,demo));
    assert.ok((demo.tick/1200-plan[2])*game.duration<740);
    for(const a of [-150,0,150]) for(const b of [-150,0,150]) for(const c of [-150,0,150]) {
      const shifted=plan.map((p,i)=>p+[a,b,c][i]/game.duration);
      assert.equal(play(seed,shifted).verdict,'win',seed+' '+shifted);
    }
    if(play(seed,fixed).verdict==='win') repeated++;
    assert.equal(play(seed,fixed,ranked).verdict,'win');
  }
  assert.equal(orders.size,6);
  assert.equal(new Set(orders.values()).size,6,'the opening silhouettes tell all six rhythms apart');
  assert.ok(repeated>0 && repeated<64);
});

test('dark plaque, filling bar and hint agree with the actual collision boundary after a pause',()=>{
  for(const seed of [0,2,12]) {
    const s=make(seed);
    game.tap(.1,s);
    const first=s.paces[0], ready=s.tick+Math.ceil(1200*s.gap/(s.speed*first));
    game.step((ready-1)/1200,s);
    const saved=JSON.parse(JSON.stringify(s));
    const image=draw((ready-1)/1200,s);
    assert.ok(image.some(([op,x,y,w,h])=>op==='fillRect' && x===135 && y===11 && w>29 && w<30 && h===4));
    assert.match(game.hint((ready-1)/1200,s),/等门牌亮/);
    const receipt={};
    assert.equal(game.tap((ready-1)/1200,s,receipt),null);
    assert.equal(receipt.ignored,true);
    assert.match(game.hint((ready-1)/1200,s),/抢早/);
    assert.equal(s.served,1);
    assert.equal(game.tap((ready-1)/1200,s),'lose');
    assert.match(game.retryHint(s),first<1?/背包客/:first>1?/头带客/:/散步客/);
    assert.deepEqual(draw((ready-1)/1200,saved),image);
    game.step(ready/1200,saved);
    assert.match(game.hint(ready/1200,saved),/点一下放/);
    assert.equal(game.tap(ready/1200,saved),null);
    assert.equal(saved.served,2);
    assert.equal(saved.longestWait,0);
  }
});

test('ranked guests retain independent draws, original speed and demo spacing',()=>{
  const draws=[.1,.1,.1,.5];
  const s=ranked.create(()=>draws.shift());
  assert.deepEqual(s.paces,[.7,.7,.7]);
  assert.equal(s.speed,330);
  assert.equal(s.mixedQueue,undefined);
  assert.equal(ranked.demo(s)[1],.1+48/(330*.7)+.028);
  assert.equal(ranked.replayVariant,undefined);
});
