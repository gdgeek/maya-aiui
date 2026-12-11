import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignFinale} from '../pages/index/campaign-finals.js';
import {campaignStages} from '../pages/index/campaign-route.js';
import {endlessDescent} from '../pages/index/endless-descent.js';
import {endlessFlight} from '../pages/index/endless-flight.js';
import {roundRandom} from '../pages/index/round-order.js';
import {visibleFinaleTap} from './helpers/campaign-finale-bot.mjs';

const portrait = { width: 64, height: 64 };

function stage40Art(draw, avatar) {
  const images = [], grille = [];
  const ctx = new Proxy({
    drawImage(...args) { images.push(args); },
    fillRect(x, y, width, height) {
      if (x >= 317 && x <= 329 && y === 50 && width === 2 && height === 4) grille.push(x);
    },
  }, { get: (target, key) => target[key] ?? (() => {}) });
  draw(ctx, { avatar, focusPlay: true });
  return { images, grille };
}

function assertStage40Portrait(game, state, info) {
  const before = structuredClone(state);
  const progress = state.tick * 1000 / 120 / game.minimumDuration;
  for (const draw of [(ctx, view) => game.draw(ctx, progress, state, view),
    (ctx, view) => game.outcome(ctx, 1, state, true, progress, view)]) {
    const online = stage40Art(draw, portrait);
    const offline = stage40Art(draw, null);
    assert.deepEqual(online, { images: [[portrait, 311, 32, 26, 26]], grille: [] }, info);
    assert.deepEqual(offline, { images: [], grille: [317, 320, 323, 326, 329] }, info);
  }
  assert.deepEqual(state, before, info);
}

function pilot(game,seed,delay,frameMs) {
  const s=game.create(roundRandom(game.id,seed));
  let since=null,last=-Infinity,taps=0,verdict=null;
  for(let ms=0;ms<=game.minimumDuration && !verdict;ms+=frameMs) {
    const p=ms/game.minimumDuration;
    verdict=game.step(p,s);
    if(verdict) break;
    if(!visibleFinaleTap(game,p,s)) {
      since=null;
      continue;
    }
    since??=ms;
    if(ms-since<delay || ms-last<180) continue;
    verdict=game.tap(p,s);
    since=null;
    last=ms;
    taps++;
  }
  return {s,verdict,taps};
}

test('all six timed finales require an action and are reachable from the visible signal',()=>{
  const beginnerFlight = campaignStages[39];
  assert.equal(beginnerFlight.difficulty, 0);
  assert.equal(beginnerFlight.game.id, endlessFlight.id);
  for(const base of [endlessDescent,endlessFlight]) for(let tier=0;tier<3;tier++) {
    const game=base===endlessFlight && tier===0 ? beginnerFlight.game : campaignFinale(base,tier);
    const seeds=[0,65,423799260,...Array.from({length:29},(_,i)=>Math.imul(i+17,0x9e3779b9)>>>0)];
    for(const seed of seeds) {
      const untouched=game.create(roundRandom(game.id,seed));
      assert.equal(game.step(1,untouched),'lose',game.id+' '+tier+' idle');
      for(const [delay,frameMs] of [[180,25],[240,32],[300,25]]) {
        const {s,verdict,taps}=pilot(game,seed,delay,frameMs);
        const info=[game.id,tier,seed,delay,s.floor,s.carriers,s.ended].join('/');
        assert.equal(verdict,'win',info);
        assert.ok(taps>=1,info);
        assert.equal(s.ended,null);
        if(base===endlessDescent) assert.equal(s.floor,[6,9,12][tier]);
        else if(tier===0) {
          assert.equal(s.campaignWaves,3);
          assert.equal(s.carriers,0);
          assert.equal(s.hp,0);
          assert.ok(!s.bullets.some(p=>p.wave<=s.campaignLastWave && !p.spent && p.x>=45),info);
          assertStage40Portrait(game,s,info);
        } else assert.equal(s.carriers,tier);
        assert.equal(visibleFinaleTap({...game,draw:(c,p,state,view)=>game.outcome(c,1,state,true,p,view)},1,s),
          false,'resolved approach should retire the input sign');
      }
    }
  }
});

test('the opening campaign approach shows the portrait while standalone flight still waits for its carrier', () => {
  const game = campaignStages[39].game;
  const initial = game.create(() => 0);
  const withPortrait = stage40Art((ctx, view) => game.draw(ctx, 0, initial, view), portrait);
  assert.deepEqual(withPortrait.images, [[portrait, 311, 32, 26, 26]]);
  const standalone = endlessFlight.create(() => 0);
  const withoutCarrier = stage40Art((ctx, view) => endlessFlight.draw(ctx, 0, standalone, view), portrait);
  assert.deepEqual(withoutCarrier, { images: [], grille: [] });
});

test('a fan beside the cockpit cannot bait an immediate reversal just after a star expires',()=>{
  const game=campaignFinale(endlessFlight,0);
  for(const seed of [423799260,922480543,3006791957,2140814344]) for(const delay of [0,25]) {
    const {s,verdict}=pilot(game,seed,delay,25);
    assert.equal(verdict,'win',seed+' delay '+delay);
    assert.equal(s.campaignWaves,3);
  }
});

test('the third wave remains pending until every live pellet is clear of the aircraft',()=>{
  const game=campaignFinale(endlessFlight,0), s=game.create(()=>0);
  Object.assign(s,{campaignWaves:2,campaignLastWave:2,wave:3,next:1e8,tick:60,stars:[],
    drones:[],lane:1,y:66,bullets:[...Array.from({length:3},(_,i)=>({
      lane:0,wave:3,rate:1,x:52+25*i,y:24,spread:0,shape:3,
    }))]});
  const advance=seconds=>game.step(seconds*1000/game.minimumDuration,s);
  assert.equal(advance(.64),null);
  assert.equal(s.campaignWaves,2,'the front has crossed while the tail remains');
  assert.equal(advance(1.2),'win');
  assert.equal(s.campaignWaves,3);
});

test('regular collection and legacy endless runs do not inherit campaign goals',()=>{
  for(const base of [endlessDescent,endlessFlight]) {
    const standalone=base.create(()=>0);
    const campaign=campaignFinale(base,2).create(()=>0);
    assert.equal(standalone.duration,1000);
    for(const key of ['campaignFloor','campaignWaveGoal','campaignCarrierGoal'])
      assert.equal(standalone[key],undefined);
    assert.notEqual(campaign.duration,standalone.duration);
    assert.equal(base.endless,true);
  }
});
