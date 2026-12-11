import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages, campaignStampSheet } from '../pages/index/catalog.js';
import { ticketSnapshot, returnTarget, improved, compareTicket, returnHud } from '../pages/index/campaign-return.js';

test('only fully earned weeks are eligible, with separate goals for all 38 ordinary stages',()=>{
  const marks=Array(40).fill(false), misses=Array(40).fill(1);
  const rows={};
  for(const offset of [19,39]) {
    const sheet=campaignStampSheet(offset,marks);
    assert.equal(ticketSnapshot(sheet,[]),null);
    assert.equal(ticketSnapshot(campaignStampSheet(offset,[]),misses),null);
    Object.assign(rows,ticketSnapshot(sheet,misses));
    const wins=campaignStampSheet(offset,marks.map(()=>true));
    assert.deepEqual(compareTicket(rows,wins,misses.map(()=>0)),{upgrades:sheet.total,cleanUps:19});
    assert.deepEqual(compareTicket(rows,sheet,misses),{upgrades:0,cleanUps:0});
  }
  campaignStages.forEach(({game},i)=>{
    const g=returnTarget(rows,i+1,game);
    if(game.endless) return assert.equal(g,null);
    assert.ok(g.clean);
    assert.equal(Boolean(g.tip),Boolean(game.precisionTip));
    assert.equal(improved(g,false,1),null);
    assert.equal(improved(g,false,0).upgrade,false);
    assert.equal(improved(g,true,1)?.upgrade || false,Boolean(game.precisionTip));
    assert.equal(returnTarget({[i+1]:{clean:false,upgrade:false}},i+1,game),null);
  });
});

test('the comparison never changes instructions, help, original score or saved HUD',()=>{
  const g={number:6,upgrade:true,clean:false,tip:'亮星时点'};
  const data={title:'准备',left:'第6关',right:'5 分',prompt:'点一下',nextAction:'下一关'};
  for(const phase of ['help','ready','campaignClear']) assert.equal(returnHud(data,phase,g),data);
  assert.equal(returnHud(data,'cue',g).title,data.title);
  assert.deepEqual(returnHud(data,'playing',g),{...data,left:'6关 · 挑战精准',title:'精准 · 亮星时点'});
  assert.equal(returnHud(data,'result',improved(g,true,0)).left,'6关 · 新精准');
  assert.equal(data.left,'第6关');
});
