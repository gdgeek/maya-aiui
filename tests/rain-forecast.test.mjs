import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,playTap,renewGuide} from '../pages/index/round-runtime.js';

const g=campaignStages[31].game;
const fresh=seed=>g.create(roundRandom(g.id,seed));
function picture(s,end,view) {
  const marks=[], before=structuredClone(s);
  const c=new Proxy({}, {get:(_,op)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([op,...args]);
  }});
  if(end==null) g.draw(c,s.tick/1200,s,view);
  else g.outcome(c,end,s,true,s.tick/1200);
  assert.deepEqual(s,before);
  return marks;
}

test('waiting for the double arrows leaves room to react on all six shower routes',()=>{
  const variants=new Set(), endings=new Set();
  for(let seed=0;seed<512;seed++) for(const ms of [0,150,300]) {
    const s=fresh(seed);
    variants.add(g.replayVariant(s));
    let tap=null;
    for(let tick=0;tick<=1200&&!s.verdict;tick+=6) {
      const p=tick/1200;
      if(g.step(p,s)) break;
      if(tap==null && g.hint(p,s).includes('亮了')) {
        const marks=picture(s);
        assert.equal(marks.filter(([op,x,y])=>op==='moveTo'&&Math.abs(x-s.umbrellaX)<10&&y===29).length,2);
        tap=p+ms/s.duration;
      }
      if(tap!=null&&p>=tap) {g.tap(p,s);tap=null;}
    }
    assert.equal(g.perfect(1,s),true);
    if(ms===0 && seed<8) {
      // Compare the sprout, mushroom and flower relative to the duck.
      const x=s.umbrellaX>172?94:287;
      endings.add(JSON.stringify(picture(s,1).filter(([op,u,y])=>op==='arc'&&Math.abs(u-x)<15&&y<30).map(([,u,y,r])=>[u-x,y,r])));
    }
  }
  assert.equal(variants.size,3);
  assert.equal(endings.size,3);
});

test('the forecast star agrees with the actual rim crossing, including wall rebounds',()=>{
  let checked=0;
  for(let seed=0;seed<80;seed++) {
    const s=fresh(seed);
    for(let tick=0;tick<1200;tick+=23) {
      const p=tick/1200;
      if(g.step(p,s)) break;
      const marks=picture(s);
      const turn=marks.some(([op,x,y])=>op==='moveTo'&&Math.abs(x-s.umbrellaX)<10&&y===29);
      const star=marks.some(([op,x,y])=>op==='moveTo'&&x===s.umbrellaX+16&&y===31);
      const copy=structuredClone(s), next=copy.drops.find(d=>d.status!=='shielded');
      if(turn) g.tap(p,copy);
      g.step(1,copy);
      assert.equal(star,turn && next.offset<=15);
      if(turn) assert.equal(next.status,'shielded');
      if(seed%3===0?tick===69:turn) g.tap(p,s);
      checked++;
    }
  }
  assert.ok(checked>1500);
});

test('a mistaken opening turn can be repaired, and a delayed planned turn keeps precision',()=>{
  for(let seed=0;seed<512;seed++) for(const mistake of [true,false]) {
    const s=fresh(seed);
    let guide=openingGuide(g,s,3), p=mistake?.03:guide.at+.025;
    for(let i=0;i<5 && p!=null;i++) {
      g.step(p,s);
      guide=renewGuide(g,s,guide,p);
      guide=playTap(g,p,s,guide).guide;
      p=guide?.at==null?null:guide.at+(seed%3-1)*50/s.duration;
    }
    assert.equal(g.step(1,s),'win','seed '+seed);
    assert.equal(g.perfect(1,s),!mistake);
  }
  const ranked=weekTwoGames.find(v=>v.id===g.id);
  assert.equal(ranked.retryPlan,undefined);
  assert.equal(ranked.replayVariant,undefined);
});

test('only the coasting pair arrives close together, with a complete fall and a real steering decision',()=>{
  const seen=new Set();
  for(let seed=0;seed<512;seed++) {
    const s=fresh(seed);
    if(s.turns.length!==1) continue;
    const turn=s.turns[0], straight=1-turn, [a,b,c]=s.drops;
    seen.add(turn);
    const gaps=[b.born-a.born,c.born-b.born];
    // Both reversal routes keep room for a real turn and a full fall.
    assert.ok(gaps[turn]>=(turn===1 ? .21 : .222) && gaps[turn]<=.27);
    assert.ok(gaps[turn]>gaps[straight]);
    assert.ok(turn===0 ? gaps[straight]>25/180 && gaps[straight]<.149
      : gaps[straight]>=.16 && gaps[straight]<=.186);
    if(turn===0) assert.ok(Math.abs(b.x-a.x)>=32-1e-8);
    assert.ok(Math.abs(c.x-b.x)>=32-1e-8);
    const [from,to]=s.drops.slice(straight);
    const at=from.born+25/180+.002;
    assert.ok(to.born>at);
    if(turn===0) g.tap(g.demo(s)[0],s);
    assert.equal(g.step(at,s),null);
    assert.equal(from.status,'shielded');
    assert.equal(to.status,'waiting');
    assert.match(g.hint(at,s),/顺路/);
    g.tap(at,s);
    assert.equal(g.step(1,s),'lose');
    assert.equal(to.status,'coal');
  }
  assert.deepEqual(seen,new Set([0,1]));
});

test('caught coals stay still during steering, celebrate at the finish and leave ranked play unchanged',()=>{
  const at=d=>Math.ceil((d.born+25/180)*1200)/1200;
  const faces=marks=>marks.filter(([op,,y,w,h])=>op==='strokeRect'&&y===65&&w===24&&h===10).length;
  for(const seed of [0,1,4]) {
    const s=fresh(seed), taps=g.demo(s);
    assert.equal(faces(picture(s)),0);
    for(let i=0;i<3;i++) {
      const p=at(s.drops[i]);
      while(taps[0]<p) g.tap(taps.shift(),s);
      g.step(p,s);
      assert.equal(faces(picture(s)),i+1);
      if(i===2) continue;
      const x=[150,190][i]+17;
      g.step(p+160/s.duration,s);
      assert.ok(picture(s).some(([op,u,y])=>op==='lineTo'&&u===x&&y===66));
      assert.ok(!picture(s).some(([op,,y,w,h])=>op==='fillRect'&&y===59&&w===6&&h===2));
      const still=[];
      const ctx=new Proxy({},{get:(_,op)=>(...args)=>still.push([op,...args])});
      g.draw(ctx,p,s,{reducedMotion:true});
      assert.ok(still.some(([op,u,y])=>op==='lineTo'&&u===x&&y===66));
    }
    const finish=picture(s,.25);
    assert.ok(finish.some(([op,x,y])=>op==='lineTo'&&x===246&&y<=61));
    assert.equal(finish.filter(([op,,y,w,h])=>op==='fillRect'&&y===77&&w===6&&h===2).length,3);
  }
  const ranked=weekTwoGames.find(v=>v.id===g.id), s=ranked.create(roundRandom(g.id,1));
  ranked.step(at(s.drops[0]),s);
  assert.equal(s.drops[0].status,'shielded');
  const marks=[];
  ranked.draw(new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])}),s.tick/1200,s);
  assert.equal(faces(marks),0);
});

test('a shorter final flight keeps the original beat, rim offsets and real late misses',()=>{
  // Rebuild the previous last cloud for the longest saved flight.
  const s=fresh(415), old=structuredClone(s);
  old.drops[2].born=.7323460090007736;
  old.drops[2].x=225.81282898289263;
  const [a,b]=g.demo(old);
  assert.deepEqual(g.demo(s),[a,b]);
  for(let dt=-90;dt<=160;dt++) {
    const pair=[s,old].map(start=>{
      const r=structuredClone(start);
      g.tap(a,r);g.tap(b+dt/1200,r);g.step(1,r);
      return r;
    });
    const [now,then]=pair;
    assert.equal(now.verdict,then.verdict);
    assert.equal(g.perfect(1,now),g.perfect(1,then));
    if(now.verdict==='win') {
      assert.equal(then.tick-now.tick,84);
      assert.ok(Math.abs(now.drops[2].offset-then.drops[2].offset)<1e-7);
    }
  }
});

test('a premature turn that needed the far wall still bounces back into the canopy',()=>{
  for(const seed of [30,146,252]) {
    const s=fresh(seed),[a,b]=g.demo(s);
    g.tap(a,s);g.tap(b-90/1200,s);
    const direction=s.direction;
    assert.equal(g.step(1,s),'win');
    assert.equal(s.direction,-direction);
    assert.equal(g.perfect(1,s),false);
  }
});

test('the smile stays on the safe final glide, lifts with the hat and disappears on a wrong turn',()=>{
  const smile=(s,end)=>{
    const gift=end==null?0:Math.min(1,Math.max(0,(end-.16)/.38));
    const duck=s.umbrellaX>172?94:287;
    const x=s.umbrellaX+(duck-s.umbrellaX)*gift;
    return picture(s,end).some(([op,u,y])=>op==='lineTo' && u===x && Math.abs(y-(end==null?41:42-8*gift-(16-7*gift)+11*(1-.48*gift)))<1e-6);
  };
  for(let seed=0;seed<64;seed++) {
    const s=fresh(seed);
    assert.equal(smile(s),false);
    for(const p of g.demo(s)) g.tap(p,s);
    g.step(Math.max(s.tick/1200,s.drops[1].born+25/180+.002),s);
    assert.equal(smile(s),true);
    const wrong=structuredClone(s);
    g.tap(wrong.tick/1200,wrong);
    assert.equal(smile(wrong),false);
    assert.equal(g.step(1,s),'win');
    for(const end of [0,.35,1]) assert.equal(smile(s,end),true);
  }
});

test('bringing the straight pair closer keeps early, centred and late catches on the same beat',()=>{
  const now=fresh(330), old=structuredClone(now);
  Object.assign(old.drops[1],{born:.35506523223720593,x:185.9801308397982});
  Object.assign(old.drops[2],{born:.5468900514213473,x:230.26556336279862});
  const [at]=g.demo(now);
  assert.deepEqual(g.demo(old),[at]);
  const grades=new Set();
  for(let tick=-90;tick<=140;tick++) {
    const [a,b]=[now,old].map(start=>{
      const s=structuredClone(start);
      g.tap(at+tick/1200,s);
      g.step(1,s);
      return s;
    });
    assert.equal(a.verdict,b.verdict);
    assert.equal(g.perfect(1,a),g.perfect(1,b));
    grades.add(a.verdict==='lose'?'miss':g.perfect(1,a)?'centre':'rim');
    if(a.verdict==='win') {
      assert.equal(b.tick-a.tick,92);
      for(let i=1;i<3;i++) assert.ok(Math.abs(a.drops[i].offset-b.drops[i].offset)<1e-7);
    }
  }
  assert.equal(grades.size,3);
});

test('on the final glide the eyes follow the last drop and squint before impact, with still eyes available',()=>{
  const seen=new Set();
  const eyes=(s,still)=>picture(s,null,{reducedMotion:still})
    .filter(([op,,y,w,h])=>op==='fillRect' && y===30 && w===3 && h===6)
    .map(([,x])=>x+1.5);
  for(let seed=0;seed<32;seed++) {
    const s=fresh(seed);
    for(const p of g.demo(s)) g.tap(p,s);
    const d=s.drops[2];
    g.step(d.born+.01,s);
    assert.equal(g.handsOff(s.tick/1200,s),true);
    const dir=Math.sign(d.x-s.umbrellaX);
    seen.add(dir);
    assert.deepEqual(eyes(s,false),[-4,4].map(a=>s.umbrellaX+a+2*dir));
    // Find the squint on the displayed clock, including the quicker
    // last few frames when even a full reversal cannot miss the rim.
    const end=structuredClone(s);
    g.step(1,end);
    const rim=Math.ceil((d.born+25/180)*1200);
    const catchAt=end.finishFrom+Math.ceil((rim-end.finishFrom)/3);
    g.step((catchAt-1)/1200,s);
    assert.deepEqual(eyes(s,false),[]);
    assert.equal(picture(s).filter(([op,x,y])=>op==='lineTo' && y===32 && Math.abs(x-s.umbrellaX)<8).length,2);
    assert.deepEqual(eyes(s,true),[-4,4].map(a=>s.umbrellaX+a));
    assert.equal(g.step(1,s),'win');
  }
  assert.equal(seen.size,2);
});

// Read the same small patch in display coordinates, including the camera.
function canopySignal(paint) {
  let dx=0, arrows=0,bars=0,awake=0,star=false;
  const stack=[];
  paint(new Proxy({
    save(){stack.push(dx)},restore(){dx=stack.pop()},translate(x){dx+=x},
    moveTo(x,y) {
      x+=dx;
      if(y===29 && Math.abs(x-172)<10) arrows++;
      if(y===31 && Math.abs(x-188)<1e-6 && this.strokeStyle==='#080808') star=true;
    },
    fillRect(x,y,w,h){
      if(Math.abs(Math.abs(x+dx+w/2-172)-4)>1e-6)return;
      if(y===30 && w===3 && (h===9 || h===6)) bars++;
      if(y===28 && w===4 && h===13) awake++;
    },
  },{get:(o,k)=>o[k]??(()=>{})}));
  assert.deepEqual(stack,[]);
  assert.equal(dx,0);
  return {arrows,bars,awake,star};
}

test('the fixed canopy warns before every planned turn, and its arrows alone work with reaction delay',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=fresh(seed);
    routes.add(s.direction+'/'+s.turns);
    let due=null,woke=false;
    for(let ms=0;ms<s.duration&&!s.verdict;ms+=90) {
      const p=ms/s.duration;
      if(g.step(p,s)) break;
      const cue=canopySignal(c=>g.draw(c,p,s));
      assert.equal(cue.star,g.readyCue(p,s));
      assert.equal(cue.arrows,g.guideReady(p,s)?2:0);
      if(cue.awake) {
        assert.equal(cue.awake,2);
        assert.equal(cue.arrows,0);
        woke=true;
      }
      if(cue.arrows && due==null) {
        assert.ok(woke,'advance warning for seed '+seed);
        due=ms+180;
      }
      if(due!=null && ms>=due) {
        g.tap(p,s);
        due=null;
        woke=false;
      }
    }
    assert.equal(g.step(1,s),'win');
    assert.ok(g.perfect(1,s));
  }
  assert.equal(routes.size,6);
});

test('after a miss the canopy replays wait or turn for that exact drop, including a still or restored result',()=>{
  const seen=new Set();
  for(let seed=0;seed<128;seed++) for(let i=0;i<3;i++) {
    const s=fresh(seed);
    const at=i?s.drops[i-1].born+25/180+.043:.015;
    const turn=s.turns.includes(i-1);
    for(const tap of g.demo(s)) if(tap<at) g.tap(tap,s);
    if(!turn) g.tap(at,s);
    if(g.step(1,s)!=='lose' || s.drops[i].status!=='coal') continue;
    seen.add(i+'/'+turn);
    const copy=structuredClone(s);
    const review=(t,pose,still)=>canopySignal(c=>g.outcome(c,t,pose,false,pose.tick/1200,
      {resultMarked:true,reducedMotion:still}));
    const expected=turn?{arrows:2,bars:0,awake:0,star:true}:{arrows:0,bars:2,awake:0,star:false};
    assert.deepEqual(review(1,s,false),expected);
    assert.deepEqual(review(0,JSON.parse(JSON.stringify(s)),true),expected);
    assert.deepEqual(s,copy);
  }
  assert.equal(seen.size,5);
});
