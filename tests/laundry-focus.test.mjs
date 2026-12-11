import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {
  createRoundState,drawRound,guideLabel,missedBeat,openingGuide,playTap,restBoost,retrySupport,updateRound,
} from '../pages/index/round-runtime.js';

const stage=campaignStages[9], {game,tier,duration}=stage;
const fresh=seed=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
function picture(g,s,p,view={}) {
  const marks=[];
  const ctx=new Proxy({}, {get:(o,key)=>o[key]??((...args)=>marks.push([key,...args]))});
  drawRound(ctx,g,p,s,{duration,quietTimer:true,...view});
  return marks;
}
const has=(marks,...head)=>marks.some(m=>head.every((v,i)=>v===m[i]));
const centres=[172,240,308];

test('count the three silhouettes once, then watch only the white groups at 95 ms intervals with 180 ms reaction time',()=>{
  const orders=new Set();
  for(let seed=0;seed<128;seed++) for(const exact of [false,true]) {
    const s=fresh(seed), first=picture(game,s,0);
    const sizes=centres.map(x=>first.filter(([op,a,b])=>op==='moveTo' && b===22 && Math.abs(a+6-x)<32).length);
    orders.add(sizes.join(''));
    let pending=null,won=false,hats=0;
    for(let ms=0;ms<duration;ms+=95) {
      if(pending!=null && pending<=ms) {
        const contact=picture(game,s,pending/duration);
        if(has(contact,'fillRect',166,56,13,1)) hats++;
        const result=playTap(game,pending/duration,s);
        pending=null;
        if(result.verdict==='win'){won=true;break}
        assert.equal(result.verdict,null);
      }
      const p=ms/duration;
      assert.equal(updateRound(game,p,s).verdict,null);
      const marks=picture(game,s,p,{reducedMotion:true});
      if(pending!=null || !has(marks,'fillRect',138,13,68,55))continue;
      const count=new Set(marks.filter(([op,x,y])=>op==='moveTo' && y===22 && Math.abs(x+6-172)<32).map(([,x])=>x)).size;
      const i=sizes.indexOf(count);
      if(i<0 || !sizes.some((n,j)=>j!==i && n+count===4))continue;
      if(!exact || has(marks,'fillRect',166,56,13,1)) pending=ms+180;
    }
    assert.ok(won);
    if(exact) assert.equal(hats,2);
    assert.equal(game.perfect(1,s),hats===2);
  }
  assert.equal(orders.size,12);
});

test('after missing the second catch, point to that group on the new line only after an independent first catch',()=>{
  for(let seed=0;seed<32;seed++) {
    const old=fresh(seed);
    playTap(game,game.demo(old)[0],old);
    assert.equal(updateRound(game,1,old).verdict,'lose');
    const s=fresh(seed+1),[a,b]=game.demo(s);
    const support=retrySupport(game,s,1,missedBeat(game,old),duration);
    assert.equal(openingGuide(game,s,1),null);
    const x=172;
    assert.ok(!has(picture(game,s,a),'lineTo',x,9));
    const {guide}=playTap(game,a,s,null,support);
    assert.equal(guide.at,b);
    assert.match(guideLabel(game,s,guide,a,a),/箭头.*黑星/);
    for(const delta of [-.201,-.199,0,.199,.201]) {
      const p=b+delta*.92/3;
      const frame=picture(game,s,p,{guide,tappedAt:a});
      const star=has(frame,'fillRect',x-6,56,13,1);
      assert.equal(guideLabel(game,s,guide,p,a)==='现在收',star);
      assert.ok(has(frame,'lineTo',x,9));
      if(delta>.2) assert.match(guideLabel(game,s,guide,p,a),/还能收/);
    }
    const marks=picture(game,s,b,{guide,tappedAt:a});
    assert.ok(has(marks,'lineTo',x,9));
    assert.ok(has(marks,'fillRect',x-6,56,13,1));
    assert.ok(!has(marks,'fillRect',Math.round(22+300*(1-b)),82,1,1));
    assert.ok(!has(picture(game,s,b,{guide,tappedAt:a+.01}),'lineTo',x,9));
    assert.equal(playTap(game,b,s,guide,support).verdict,'win');
  }
});

test('glasses leave the confirmation on the object and clear the timer as soon as the puzzle is solved',()=>{
  for(const n of [7,8,9,15,18]) {
    const {game:g,tier,duration}=campaignStages[n-1];
    const s=createRoundState(g,roundRandom(g.id,4),{tier,duration,roundSeed:4});
    const taps=g.demo(s);
    for(const at of taps) playTap(g,at,s);
    const p=taps.at(-1)??.75;
    assert.equal(updateRound(g,p,s).hint,'对了，停手！');
    assert.equal(s.solvedAt,p);
    const marks=picture(g,s,p);
    assert.ok(marks.length>0);
    assert.ok(!has(marks,'fillRect',22,86));
    assert.ok(!has(marks,'fillRect',22,87));
    assert.ok(has(picture(g,s,p,{quietTimer:false}),'fillRect',22,86));
  }
});

test('glasses coach only the current tag and keep a late ordinary catch available',()=>{
  const s=fresh(6), [a,b]=game.demo(s);
  const support=retrySupport(game,s,1,1,duration);
  const early=openingGuide(game,s,3);
  const screen=(p,guide,tappedAt)=>{
    const marks=[];
    const ctx=new Proxy({}, {get:(o,key)=>o[key]??((...args)=>marks.push([key,...args]))});
    const line=drawRound(ctx,game,p,s,{duration,guide,tappedAt,focusPlay:true,centerTimer:true});
    return {line,marks};
  };
  const skip=screen(.23,early);
  assert.equal(skip.line,'跳过这组');
  assert.ok(has(skip.marks,'fillRect',166,50,4,12));
  assert.ok(!has(skip.marks,'fillRect',166,56,13,1));
  assert.ok(!has(skip.marks,'lineTo',172,9));
  assert.ok(has(screen(.23,null).marks,'fillRect',166,56,13,1));
  assert.equal(screen(a,early).line,'星亮了，收！');
  const {guide}=playTap(game,a,s,null,support);
  assert.equal(guide.at,b);
  assert.ok(!has(screen(a+.01,guide,a).marks,'lineTo',172,9));
  assert.match(screen(.76,guide,a).line,/等星/);
  const late=b+.065;
  const {line,marks}=screen(late,guide,a);
  assert.match(line,/还能收/);
  assert.ok(has(marks,'lineTo',172,9));
  assert.ok(has(marks,'fillRect',163,55,18,3));
  assert.equal(playTap(game,late,s,guide).verdict,'win');
  assert.equal(game.perfect(late,s),false);
});

test('the same clothesline can have disjoint early and late stars while midpoint catches still clear it',t=>{
  const rhythms=new Map();
  let precise=0;
  for(let seed=0;seed<512;seed++){
    const s=fresh(seed), key=s.batches.join('');
    const [a,b]=game.demo(s);
    const times=rhythms.get(key)||new Set();
    times.add(b);
    rhythms.set(key,times);
    const middle=p=>.08+(Math.floor((p-.08)*3/.92)+.5)*.92/3;
    playTap(game,middle(a),s);
    assert.equal(playTap(game,middle(b),s).verdict,'win');
    precise+=Number(game.perfect(1,s));
  }
  assert.equal(rhythms.size,12);
  for(const times of rhythms.values()){
    assert.equal(times.size,3);
    assert.ok(Math.max(...times)-Math.min(...times)>2*game.guideRadius);
  }
  assert.ok(precise>0 && precise<256);
  t.diagnostic('512 midpoint runs cleared, '+precise+' precise');
});

test('after counting the first group, matching pegs to live cuffs alone finds the second catch',()=>{
  const orders=new Set();
  const pegs=marks=>marks.filter(([op,,y,w,h])=>op==='fillRect' && y===15 && w===6 && h===9).map(([,x])=>x+3);
  for(let seed=0;seed<128;seed++) {
    const s=fresh(seed), [a]=game.demo(s);
    orders.add(s.batches.join(''));
    assert.deepEqual(pegs(picture(game,s,a)),[]);
    playTap(game,a,s);
    assert.deepEqual(pegs(picture(game,s,a)),[]);
    for(let ms=Math.ceil(a*duration);ms<duration;ms+=95) {
      const p=ms/duration, marks=picture(game,s,p,{focusPlay:true});
      const x=centres.find(x=>has(marks,'fillRect',x-34,13,68,55));
      if(x==null) continue;
      const clips=pegs(marks);
      assert.equal(clips.length,4-s.total);
      assert.deepEqual(pegs(picture(game,s,p,{reducedMotion:true})),clips);
      // Filled socks have two outlines. Count each visible cuff once.
      const cuffs=[...new Set(marks.filter(([op,u,y])=>op==='moveTo' && y===22 && Math.abs(u+6-x)<32).map(([,u])=>u+5))];
      if(clips.length!==cuffs.length || !clips.every((u,j)=>u===cuffs[j])) continue;
      if(!has(marks,'fillRect',x-6,56,13,1)) continue;
      const at=p+180/duration;
      assert.equal(playTap(game,at,s).verdict,'win');
      assert.ok(game.perfect(at,s));
      break;
    }
    assert.equal(s.total,4);
  }
  assert.equal(orders.size,12);
});

test('after the first catch a spare group rests throughout its turn, even on its old star beat',()=>{
  const pairs=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=fresh(seed),[a,b]=game.demo(s);
    if(a>=.08+.92/3 || b<.08+2*.92/3) continue;
    pairs.add(s.batches[0]+'+'+s.batches[2]);
    playTap(game,a,s);
    for(const reducedMotion of [false,true]) {
      const view={focusPlay:true,reducedMotion};
      for(let i=0;i<48;i++) {
        const marks=picture(game,s,.08+.92/3*(1+(i+.5)/48),view);
        assert.ok(!has(marks,'fillRect',138,13,68,55));
        assert.equal(marks.filter(([op,,y,w,h])=>op==='fillRect' && y===15 && w===6 && h===9).length,4-s.total);
        for(const x of [166,174]) assert.ok(has(marks,'fillRect',x,50,4,12));
        assert.ok(!has(marks,'fillRect',166,56,13,1));
        assert.ok(!marks.some(([op,,y,w,h])=>op==='fillRect' && y===37 && w===3 && h===3));
      }
      const next=picture(game,s,b,view);
      assert.ok(has(next,'fillRect',166,56,13,1));
      assert.ok(!has(next,'fillRect',166,50,4,12));
    }
    assert.equal(playTap(game,b,s).verdict,'win');
  }
  assert.deepEqual(pairs,new Set(['1+3','2+2','3+1']));
});

test('only a caught group can give time back, including on slower retries and near the changeover',t=>{
  let before=0,after=0;
  const layouts=new Set(),slot=.92/3;
  for(let seed=0;seed<256;seed++) for(const scale of [1,1.45]) {
    const s=fresh(seed),ms=s.duration=duration*scale,[a,b]=game.demo(s);
    layouts.add(s.batches.join(''));
    const end=(.08+(1+Math.floor((a-.08)/slot))*slot)*ms;
    assert.equal(restBoost(s,ms,a*ms,80),0);
    const late=structuredClone(s);
    playTap(game,(end-40)/ms,late);
    assert.equal(restBoost(late,ms,end-40,90),0);
    playTap(game,a,s);
    let saved=0;
    for(let elapsed=a*ms;elapsed<end+100;) {
      const step=1000/30,extra=restBoost(s,ms,elapsed,step);
      if(elapsed+step<=a*ms+320 || elapsed>=end) assert.equal(extra,0);
      saved+=extra;
      elapsed+=step+extra;
    }
    const gap=end-a*ms;
    assert.ok(gap-saved>=Math.min(gap,620)-1e-6);
    if(scale===1) { before+=gap;after+=gap-saved; }
    assert.equal(playTap(game,b,s).verdict,'win');
    assert.ok(game.perfect(1,s));
  }
  assert.equal(layouts.size,12);
  assert.ok((before-after)/256>400);
  t.diagnostic('Mean handoff in ms: '+Math.round(before/256)+' → '+Math.round(after/256));
});
