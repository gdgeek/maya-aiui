import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages } from '../pages/index/catalog.js';
import { campaignHandoff, handoffDuration, campaignWinLine } from '../pages/index/campaign-handoff.js';

test('night market teaches the shared arrows early, then previews only public actions on clean streaks', () => {
  const quick=[];
  campaignStages.forEach(({game},i)=>{
    const preview=campaignHandoff(game,3,0,'');
    if (i<3 || i===20) return assert.equal(preview,null);
    assert.deepEqual(campaignHandoff({id:game.id},8),preview);
    assert.match(preview.text,/^下关 · .{1,10}$/u);
    const required=i===21 || game.id==='endless-flight'?1:i===22?2:3;
    assert.equal(campaignHandoff(game,required-1),null);
    assert.deepEqual(campaignHandoff(game,required),preview);
    assert.equal(campaignHandoff(game,3,10),null);
    assert.equal(campaignHandoff(game,3,0,'再试'),null);
    if (preview.ms<1500) quick.push(i+1);
  });
  assert.deepEqual(quick,[5,6,8,11,12,13,22,24,25,26,27,28,29,31,33,34,36,37,38,39]);
  assert.equal(campaignHandoff(null,19),null);
});

test('only shorten the matching cue after a readable preview, preserving changed rules and faster retries',()=>{
  const {game}=campaignStages[4], preview=campaignHandoff(game,3);
  const cue={duration:1500};
  assert.equal(handoffDuration(cue,game,preview,649),1500);
  assert.equal(handoffDuration(cue,game,preview,650),1000);
  assert.equal(handoffDuration({...cue,notice:'换规则'},game,preview,900),1500);
  assert.equal(handoffDuration(cue,campaignStages[5].game,preview,900),1500);
  assert.equal(handoffDuration({duration:520},game,preview,900),520);
});

test('office punchlines follow the earned ending and the actual disk pair or pipe turns',()=>{
  for (const [id,state,pattern] of [
    ['strange-02',{},/升职/], ['strange-12',{truth:true},/飞/],
    ['strange-12',{truth:false},/拳/], ['reality-01',{turnsMade:3},/3颗星/],
    ['reality-03',{},/主厨/], ['reality-02',{},/指挥/],
  ]) {
    const game={id,winLine:'普通'};
    assert.equal(campaignWinLine(game,state,false),game.winLine);
    assert.match(campaignWinLine(game,state,true),pattern);
  }
});

test('review handoffs only borrow time for simple actions on a steady streak',async()=>{
  const {reviewHandoff}=await import('../pages/index/campaign-handoff.js');
  const eligible=[];
  for(const [i,{game}] of campaignStages.entries()) {
    const next=reviewHandoff(game,5,0,'练一下');
    assert.equal(reviewHandoff(game,5,10,'练一下'),null);
    assert.equal(reviewHandoff(game,5,0,null),null);
    if(!next) continue;
    eligible.push(i+1);
    assert.deepEqual(next,campaignHandoff(game,5));
    assert.equal(handoffDuration({duration:1500,notice:'新要求'},game,next,800),1500);
  }
  assert.deepEqual(eligible,[5,6,8,11,12,13,22,24,25,26,27,28,29,31,33,34,36,37,38,39]);
});

test('ordinary office jokes follow the actual labels and coffee orders, leaving the reveal to the drawing',()=>{
  const line=(id,state={})=>campaignWinLine({id},{campaignPrecision:true,...state},false);
  assert.match(line('strange-02'),/上班/);
  assert.match(line('strange-12',{truth:true}),/另一半/);
  assert.match(line('strange-12',{truth:false}),/认错/);
  assert.match(line('reality-01'),/水温/);
  for(const plan of [[true,false],[false,true]]) assert.match(line('reality-03',{plan}),/谁偷喝/);
  assert.match(line('reality-03',{plan:[false,false]}),/空杯/);
  assert.match(line('reality-03',{plan:[true,true]}),/胡子/);
  assert.match(line('reality-02'),/夹子/);
});
