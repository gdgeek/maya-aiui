import assert from 'node:assert/strict';
import test from 'node:test';
import {drawCampaignStamps,stampDuration} from '../pages/index/campaign-stamps.js';

function picture(week,full,recap,at=stampDuration) {
  const text=[],pixels=new Uint8Array(344*91);
  const marks=Array.from({length:19},(_,i)=>({
    number:i+1+(week-1)*20,earned:true,precision:week===2 || i>=3,perfect:full || i!==18,
  }));
  const ctx={
    save(){},restore(){},
    fillRect(x,y,w,h) {
      assert.ok([x,y,w,h].every(Number.isInteger));
      assert.ok(x>=5 && x+w<=339 && y>=3 && y+h<=88 && w>0 && h>0);
      for(let row=y;row<y+h;row++) pixels.fill(this.fillStyle==='#000000'?0:1,row*344+x,row*344+x+w);
    },
    fillText(value,x,y) {
      const size=parseInt(this.font,10);
      const width=Array.from(value).reduce((sum,c)=>sum+size*(c.charCodeAt(0)<128?.62:1),0);
      const left=this.textAlign==='center'?x-width/2:x;
      text.push({value,left,right:left+width,top:y-size/2,bottom:y+size/2});
    },
  };
  const before=structuredClone(recap);
  drawCampaignStamps(ctx,week,marks,at,recap);
  assert.deepEqual(recap,before);
  for(const a of text) {
    assert.ok(a.left>6 && a.right<338 && a.top>5 && a.bottom<86,a.value);
    for(const b of text) if(a!==b)
      assert.ok(a.right+2<=b.left || b.right+2<=a.left || a.bottom+2<=b.top || b.bottom+2<=a.top,a.value);
    for(let y=a.top;y<a.bottom;y++) for(let x=Math.floor(a.left);x<a.right;x++)
      assert.equal(pixels[y*344+x],0,a.value);
  }
  return {text:text.map(v=>v.value),pixels};
}

const recap={firstTry:18,comeback:{number:39,misses:100},focus:39,tip:'等到拍面变白亮黑星再拍下'};

test('both personal gains fit alongside the longest comeback and next goal, and zero gains leave the original ticket intact',()=>{
  const draw=extra=>picture(2,false,{...recap,...extra});
  assert.deepEqual(draw({}),draw({upgrades:0,cleanUps:0}));
  assert.ok(draw({upgrades:2}).text.includes('比上次　2关升精准'));
  assert.ok(draw({cleanUps:1}).text.includes('比上次　1关变首过'));
  const both=draw({upgrades:18,cleanUps:17});
  assert.deepEqual(both.text.slice(-4),['比上次　18关升精准　17关变首过','18关一遍过','第39关重试99+次拿下','39关 '+recap.tip]);
  assert.equal(both.pixels[35*344+319],1);
});

test('each complete week keeps its own crowned seal after landing, with or without a comparison',()=>{
  const seals=[];
  for(const week of [1,2]) {
    const gains={...recap,upgrades:16,cleanUps:18};
    const last=picture(week,true,gains);
    assert.deepEqual(last,picture(week,true,gains,9999));
    assert.deepEqual(last,picture(week,true,gains,NaN));
    const stub=p=>p.pixels.filter((_,i)=>i%344<77);
    const seal=stub(last);
    assert.deepEqual(seal,stub(picture(week,true,null)));
    assert.notDeepEqual(seal,stub(picture(week,true,gains,240)));
    assert.notDeepEqual(seal,stub(picture(week,false,gains)));
    for(const t of [0,90,179,180,240,319,320,459]) {
      const frame=picture(week,true,gains,t);
      assert.deepEqual(frame.text,last.text);
      assert.equal(frame.pixels[4*344+42],1,'crown stays inside the ticket border');
    }
    seals.push(seal);
  }
  assert.notDeepEqual(...seals);
});
