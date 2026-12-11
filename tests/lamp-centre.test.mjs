import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound,drawRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[17], g=stage.game;
const make=seed=>createRoundState(g,roundRandom(g.id,seed),
  {duration:stage.duration,tier:stage.tier,roundSeed:seed});

function frame(s,p,view={},result) {
  const marks=[];
  const c=new Proxy({}, {get:(o,k)=>o[k]??((...a)=>{
    assert.ok(a.every(Number.isFinite));
    marks.push([k,...a,o.fillStyle,o.strokeStyle]);
  })});
  if(result==null) g.draw(c,p,s,{focusPlay:true,...view});
  else g.outcome(c,p,s,result,1,{resultMarked:true,...view});
  return marks;
}

// Ignore the caption and everything outside the 60 px centre socket.
// Read its lit contact, face and frame, never the hidden answer or demo.
test('one socket suffices for both passes, including adjacent identical beats',()=>{
  const layouts=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), memory=[], seen=new Set(), repairs=[];
    const view={reducedMotion:!!(seed%2)};
    const clock=campaignDuration(stage);
    let verdict;
    for(let ms=seed%95;ms<clock && !verdict;ms+=95) {
      const p=ms/clock;
      verdict=updateRound(g,p,s).verdict;
      if(verdict) break;
      const marks=frame(s,p,view);
      const contact=marks.find(([op,x,y,w,h,ink])=>op==='fillRect'&&
        x>=142&&x<=202&&y===69&&w===10&&h===5&&ink==='#ffffff');
      if(!contact) continue;
      const i=(contact[1]-153)/14;
      const awake=marks.some(([op,x,y,w,h])=>op==='fillRect'&&x===167&&y===37&&w===3&&h===5);
      const asleep=marks.some(([op,x,y,w,h])=>op==='fillRect'&&x===170&&y===45&&w===4&&h===3);
      assert.notEqual(awake,asleep);
      const active=marks.find(([op,x,y])=>op==='arc'&&x===172&&y===43);
      assert.equal(active[3],awake?6:12);
      const box=marks.some(([op,x,y,w,h])=>op==='strokeRect'&&x===143&&y===22&&w===58&&h===45);
      if(!box) memory[i]=awake;
      else if(!seen.has(i)) {
        assert.equal(memory.length,3);
        seen.add(i);
        if(memory[i]!==awake) {
          repairs.push(i);
          ms+=180;
          tapRound(g,ms/clock,s);
          const after=frame(s,ms/clock,view);
          assert.ok(after.some(([op,x,y])=>op==='moveTo'&&x===165&&y===76));
          assert.ok(!after.some(([op,,y,w,h])=>op==='fillRect'&&y===69&&w===10&&h===5));
        }
      }
    }
    assert.equal(verdict,'win');
    assert.ok(g.perfect(1,s));
    layouts.add(repairs.join(''));
    const end=frame(s,1,{},true);
    assert.ok(end.some(([op,x,y,w,h])=>op==='fillRect'&&x===160&&y===37&&w===24&&h===2));
    assert.deepEqual(frame(s,1,{focusPlay:true,resultMarked:false},true),end);
  }
  assert.equal(layouts.size,6);
});

test('the central face never names a hidden repair and the first correction returns to its socket',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=make(seed),before=structuredClone(s);
    for(const p of [0,.13,.24,s.reveal,s.open-.001])
      assert.deepEqual(frame(s,p),frame({...s,answer:s.answer.map(v=>!v)},p));
    assert.ok(!frame(s,s.reveal).some(([op])=>op==='arc'));
    for(const p of [s.open,.71,.94])
      assert.deepEqual(frame(s,p),frame({...s,original:s.original.map(v=>!v),expected:s.expected.map(v=>!v)},p));
    assert.deepEqual(s,before);
    assert.equal(updateRound(g,1,s).verdict,'lose');
    const still=frame(s,0,{reducedMotion:true},false);
    assert.deepEqual(still,frame(s,1,{},false));
    assert.ok(still.some(([op,x,y,r])=>op==='arc'&&x===172&&y===43&&[6,12].includes(r)));
    assert.ok(still.some(([op,x,y,w,h])=>op==='strokeRect'&&x===143&&y===22&&w===58&&h===45));
  }
});

test('preparation holds one covered socket at the reading position without previewing an answer',()=>{
  function cue(seed,t) {
    const marks=[];
    const ctx=new Proxy({}, {get:(o,k)=>o[k]??((...a)=>marks.push([k,...a]))});
    drawRound(ctx,g,0,make(seed),{cue:t,focusPlay:true,centerTimer:true});
    return marks.filter(([op,,y])=>op!=='fillRect'||y!==86);
  }
  const first=cue(0,0);
  assert.ok(first.some(([op,x,y,r])=>op==='arc' && x===172 && y===41 && r===18));
  for(let seed=0;seed<32;seed++) assert.deepEqual(cue(seed,seed/32),first);
});

test('even identical neighbours sing or yawn again in the socket without announcing the repair',()=>{
  for(const on of [true,false]){
    const s=make(3);
    s.original.fill(on);
    const beat=s.reveal/3;
    for(let i=0;i<3;i++){
      const at=f=>beat*(i+f);
      const pulse=frame(s,at(.2)), settle=frame(s,at(.75));
      assert.notDeepEqual(pulse,settle);
      assert.deepEqual(frame(s,at(.2),{reducedMotion:true}),settle);
      assert.deepEqual(frame({...s,answer:s.answer.map(v=>!v)},at(.2)),pulse);
      const contact=pulse.find(([op,x,y,w,h])=>op==='fillRect' && y===69 && w===10 && h===5);
      assert.equal(contact[1],153+14*i);
      for(const [,x,y] of pulse.filter(m=>!settle.some(n=>JSON.stringify(m)===JSON.stringify(n)))) {
        if(Number.isFinite(x) && Number.isFinite(y)) assert.ok(Math.abs(x-172)<15);
      }
    }
  }
});

test('a missed press and an undone repair rehearse the playable switch in the same centre socket',()=>{
  // The replay has no running clock and keeps the frame even when
  // this repair would finish the entire row. Compare the artwork inside it.
  const art=marks=>marks.filter(([op,,y])=>op!=='strokeRect' && !(op==='fillRect' && y===20))
    .map(mark=>mark.slice(0,-2));
  for(let seed=0;seed<64;seed++) for(const undone of [false,true]) {
    const s=make(seed), p=g.demo(s)[0];
    if(undone) {
      tapRound(g,p-.05,s);
      tapRound(g,p-.02,s);
    }
    const replay=t=>frame(s,t,{},false);
    const view={reducedMotion:true};
    const before=frame(s,p,view);
    const prompt=frame(s,p,{...view,coaching:true});
    const correct=structuredClone(s);
    tapRound(g,p,correct);
    assert.equal(updateRound(g,1,s).verdict,'lose');
    assert.deepEqual(art(replay(0)),art(before));
    assert.deepEqual(art(replay(.4)),art(prompt));
    const end=replay(1);
    assert.deepEqual(art(end),art(frame(correct,p,view)));
    assert.deepEqual(replay(.6),end);
    assert.deepEqual(frame(s,0,view,false),end);
  }
});
