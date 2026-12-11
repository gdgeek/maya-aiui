import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';
import {openingGuide,playTap,renewGuide,updateRound} from '../pages/index/round-runtime.js';

const g=campaignStages[30].game, ranked=weekTwoGames.find(x=>x.id===g.id);
const start=(seed,game=g)=>game.create(roundRandom(game.id,seed));
function drawing(s,end) {
  const before=structuredClone(s), marks=[];
  const c=new Proxy({},{get:(_,key)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    marks.push([key,...args]);
  }});
  if(end==null) g.draw(c,s.tick/1200,s);
  else g.outcome(c,end,s,true,s.tick/1200);
  assert.deepEqual(s,before);
  return marks;
}

test('either bowl can miss its original crossing and still earn a centred stack on the return',()=>{
  for(const skip of [1,2]) for(let seed=0;seed<512;seed++) {
    const s=start(seed);
    let q=openingGuide(g,s,3);
    if(skip===2) q=playTap(g,q.at,s,q).guide;
    const first=q.at;
    let p=first;
    while(q && q.at===first && p<1) {
      p+=.007;
      updateRound(g,p,s);
      const safe=g.hint(p,s).includes('放！') || g.hint(p,s).includes('能放');
      q=renewGuide(g,s,q,p);
      if(safe) assert.equal(q.at,first);
    }
    assert.ok(q?.at>p);
    for(const drift of [-50,0,50]) {
      const r=structuredClone(s), at=q.at+drift/s.duration;
      const next=playTap(g,at,r,q).guide;
      if(skip===1) {
        assert.ok(next.at>at);
        playTap(g,next.at-drift/r.duration,r,next);
      }
      assert.equal(updateRound(g,1,r).verdict,'win');
      assert.ok(g.perfect(1,r));
    }
  }
});

test('even a leaning first bowl gets a usable target inside the narrowed support',()=>{
  let ordinary=0,centred=0;
  for(let seed=0;seed<64;seed++) {
    const s=start(seed), q=openingGuide(g,s,3);
    for(let tick=0;tick<1200 && !s.verdict;tick+=4) {
      const p=tick/1200;
      g.step(p,s);
      const hint=g.hint(p,s), star=hint.includes('亮星');
      if(!star && !hint.includes('能放')) continue;
      const r=structuredClone(s);
      const next=playTap(g,p,r,q).guide;
      assert.ok(next?.at>p);
      const ignored=playTap(g,p+.025,r,next);
      assert.ok(ignored.ignored);
      assert.equal(ignored.guide.at,next.at);
      playTap(g,next.at,r,ignored.guide);
      assert.equal(updateRound(g,1,r).verdict,'win');
      assert.equal(g.perfect(1,r),star);
      if(star) centred++; else ordinary++;
    }
    assert.equal(s.verdict,'lose');
    assert.match(g.retryHint(s),/最后一趟/);
  }
  assert.ok(ordinary>1000 && centred>1000);
});

test('the receiving rim lights a star, waits during flight and serves two different specials',()=>{
  const menus=new Set();
  const star=(marks,s)=>marks.some(([op,x,y])=>op==='moveTo'&&x===s.bowls.at(-1).x&&y===s.bowls.at(-1).y-11.5);
  for(const seed of [0,11]) {
    const s=start(seed), plain=start(seed,ranked);
    assert.ok(!star(drawing(s),s));
    for(const p of g.demo(s)) {
      g.step(p,s);
      assert.ok(star(drawing(s),s));
      g.tap(p,s);
      assert.ok(!star(drawing(s),s));
      ranked.tap(p,plain);
    }
    g.step(1,s);
    ranked.step(1,plain);
    const {landings,rhythm,...rest}=s;
    assert.equal(rhythm,0);
    assert.deepEqual(rest,plain);
    assert.equal(landings.length,2);
    const menu=drawing(s,1).some(([op])=>op==='arc')?'fish':'noodles';
    menus.add(menu);
  }
  assert.equal(menus.size,2);
  assert.notEqual(g.replayVariant(start(0)),g.replayVariant(start(1)));
  assert.equal(ranked.retryPlan,undefined);
});

// Read only the receiving rim. The heavy end points along the projected
// landing's travel, which need not match the upper bowl's motion.
function signal(s) {
  const {x,y,width}=s.bowls.at(-1), mid=y-6.5;
  let dot,tail,color,star=false;
  const c=new Proxy({
    arc(u,v,r){if(v===mid && r===3.6) {dot=u;color=this.fillStyle}},
    fillRect(u,v,w,h){if(v===mid-1 && w===8 && h===2) tail=u+4},
    moveTo(u,v){if(u===x && v===mid-5) star=true},
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(c,s.tick/1200,s,{reducedMotion:true});
  if(dot==null) return star?'star':'off';
  assert.ok(!star && Math.abs(dot-x)+3.6<width*.3 && Math.abs(tail-x)+4<width*.3);
  if(color!=='#080808') return 'off';
  return (dot-x)*(tail-dot)>0?'approaching':'leaving';
}

test('a lit rim distinguishes approach from departure, also on the opposite swing',()=>{
  const s=start(0);
  for(const [p,want] of [[.30,'approaching'],[.337,'star'],[.37,'leaving'],[.48,'off'],
    [.58,'approaching'],[.611,'star'],[.64,'leaving']]) {
    g.step(p,s);
    assert.equal(signal(s),want);
    if(want==='off') continue;
    const r=structuredClone(s);
    g.tap(p,r);
    assert.equal(signal(r),'off');
    g.step(p+.1,r);
    assert.equal(r.placed,1);
    assert.equal(Math.abs(r.bowls[1].x-r.bowls[0].x)<=10,want==='star');
  }
});

test('watching the rim at 60 ms intervals still earns both stars after 110 ms reaction time, including a skipped pass',()=>{
  for(let seed=0;seed<64;seed++) for(const skip of [false,true]) {
    const s=start(seed);
    let seen=false,delay=skip,due=null;
    for(let ms=0;ms<s.duration && !s.verdict;ms+=60) {
      if(due!=null && ms>=due) {
        g.step(due/s.duration,s);
        g.tap(due/s.duration,s);
        due=null;
      }
      g.step(ms/s.duration,s);
      const mark=signal(s);
      if(delay) {
        if(mark==='star') seen=true;
        if(seen && mark==='leaving') delay=false;
      } else if(mark==='star' && due==null) due=ms+110;
    }
    assert.equal(s.verdict,'win',seed+' skip '+skip);
    assert.equal(g.perfect(1,s),true,seed+' skip '+skip);
  }
});

test('three opening rhythms move the actual crossings and start on the visible arc',()=>{
  const rhythms=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), key=g.replayVariant(s);
    rhythms.add(key);
    const [a,b]=g.demo(s);
    const [first,second]=g.demo({...s,rhythm:0});
    assert.ok(Math.abs(first-a-(key===0?0:.1))<.003);
    assert.ok(Math.abs(second-b-(key===2 ? .1:0))<.003);
    const x=s.bowl.x;
    g.step(1/1200,s);
    assert.ok(Math.abs(s.bowl.x-x)<1);
    assert.equal(start(seed,ranked).rhythm,undefined);
  }
  assert.deepEqual([...rhythms].sort(),[0,1,2]);
});

// Include the camera transform. Relative coordinates alone would miss
// a second rim that jumps sideways after an off-centre landing.
function screen(paint) {
  let dx=0,dy=0,path=[];
  const stack=[],fills=[],lines=[];
  const c=new Proxy({
    save(){stack.push([dx,dy])},
    restore(){[dx,dy]=stack.pop()},
    translate(x,y){dx+=x;dy+=y},
    beginPath(){path=[]},
    moveTo(x,y){path.push([x+dx,y+dy])},
    lineTo(x,y){path.push([x+dx,y+dy])},
    stroke(){lines.push(path)},
    fill(){fills.push([this.fillStyle,path])},
  },{get:(o,k)=>o[k]??(()=>{})});
  paint(c);
  assert.deepEqual([stack.length,dx,dy],[0,0,0]);
  const white=fills.find(([ink,a])=>ink==='#ffffff' && a.length===7)?.[1];
  if(white) {
    assert.ok(Math.abs((white[0][0]+white[5][0])/2-172)<1e-6);
    assert.equal(white[0][1],44);
  }
  return {lit:!!white,lines,fills};
}

test('both drop openings and the missed-bowl lesson stay centred on the same rim, including a late leaning stack',()=>{
  const paths=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=start(seed), skip=seed%2;
    const first=g.demo(s)[0];
    if(skip) g.step(first+.1,s);
    for(let i=0;i<2;i++) {
      const retry=structuredClone(s);
      while(!s.verdict && s.tick<1200 && !g.readyCue(s.tick/1200,s)) g.step((s.tick+1)/1200,s);
      const at=s.tick/1200;
      assert.ok(g.readyCue(at,s));
      const opening=screen(c=>g.draw(c,at,s,{reducedMotion:true}));
      assert.ok(opening.lit);
      g.step(1,retry);
      assert.equal(retry.verdict,'lose');
      const before=structuredClone(retry);
      const lesson=(t,reducedMotion)=>screen(c=>g.outcome(c,t,retry,false,1,{resultMarked:true,reducedMotion}));
      assert.equal(lesson(0,false).lit,false);
      const example=i?s:start(seed);
      while(!example.verdict && example.tick<1200 && !g.readyCue(example.tick/1200,example))
        g.step((example.tick+1)/1200,example);
      const firstOpening=screen(c=>g.draw(c,example.tick/1200,example,{reducedMotion:true}));
      assert.deepEqual(lesson(1,true),firstOpening);
      assert.deepEqual(lesson(0,true),firstOpening);
      assert.deepEqual(retry,before);
      g.tap(at,s);
      assert.equal(screen(c=>g.draw(c,at,s)).lit,false);
      while(s.falling && !s.verdict) g.step((s.tick+1)/1200,s);
      assert.equal(s.placed,i+1);
      if(!i) paths.add(skip+':'+Math.sign(s.bowls[1].x-s.bowls[0].x));
    }
    assert.equal(s.verdict,'win');
  }
  assert.equal(paths.size,4);
});

test('a departing rim can still steady three pixels of drift, without widening a star or the approach',()=>{
  const sides=new Set();
  for(let seed=0;seed<96;seed++) {
    const s=start(seed);
    for(let i=0;i<2;i++) {
      while(s.falling) g.step((s.tick+1)/1200,s);
      let caught=false,approach;
      for(let tick=s.tick;tick<1200 && !s.verdict;tick++) {
        const p=tick/1200;
        g.step(p,s);
        const support=s.bowls.at(-1),base=s.bowls[0],b=s.bowl;
        const dt=s.duration/1200000;
        const ticks=Math.ceil((Math.sqrt(1+8*(support.y-10-b.y)/(320*dt*dt))-1)/2);
        const x=b.x+b.vx*dt*ticks;
        const radius=(support.width-b.width*.45)/2;
        const left=Math.max(support.x-radius,(base.x-25)*(i+1)-(i?support.x:0));
        const right=Math.min(support.x+radius,(base.x+25)*(i+1)-(i?support.x:0));
        const gap=x-Math.max(left,Math.min(right,x));
        if(!g.readyCue(p,s)) {
          if(!approach && Math.abs(gap)<=3 && Math.abs(gap)>1) {
            approach=structuredClone(s);
            g.tap(p,approach);
            assert.equal(g.step(1,approach),'lose');
            assert.equal(approach.reason,'stack-tipped');
          }
          continue;
        }
        assert.ok(Math.abs(gap)<=3);
        if(Math.abs(gap)<1.5) continue;
        assert.equal(signal(s),'leaving');
        const outside=structuredClone(s);
        g.tap(p,s);
        assert.equal(s.bowl.hand,Math.sign(gap));
        sides.add(i+':'+s.bowl.hand);
        assert.ok(drawing(s).some(([op,u])=>op==='lineTo' &&
          Math.abs(u-(b.x+b.hand*(b.width*.36+10)))<1e-6));
        while(!outside.verdict && g.readyCue(outside.tick/1200,outside))
          g.step((outside.tick+1)/1200,outside);
        if(!outside.verdict) {
          g.tap(outside.tick/1200,outside);
          assert.equal(g.step(1,outside),'lose');
        }
        caught=true;
        break;
      }
      assert.ok(caught,seed+'/'+i);
      if(!i) assert.ok(approach);
    }
    assert.equal(g.step(1,s),'win');
    assert.equal(g.perfect(1,s),false);
  }
  assert.equal(sides.size,4);
});

test('a misplaced bowl teaches the nearest pass from dark to light, including the reverse swing',()=>{
  for(let seed=0;seed<32;seed++) for(const second of [false,true]) {
    const base=start(seed);
    if(second) {
      g.tap(g.demo(base)[0],base);
      while(base.falling) g.step((base.tick+1)/1200,base);
    }
    const scan=structuredClone(base),opens=[];
    let lit=false,late;
    while(!scan.verdict && scan.tick<1200) {
      const p=(scan.tick+1)/1200;
      g.step(p,scan);
      const now=g.readyCue(p,scan);
      if(now && !lit) opens.push(structuredClone(scan));
      if(lit && !now && !scan.verdict && !late) late=scan.tick;
      lit=now;
    }
    assert.equal(opens.length,2);
    for(const [tick,opening,when] of [[opens[0].tick-5,opens[0],'早'],[late+5,opens[0],'晚'],[opens[1].tick-5,opens[1],'早']]) {
      const s=structuredClone(base);
      g.tap(tick/1200,s);
      assert.equal(g.step(1,s),'lose');
      const before=structuredClone(s);
      assert.ok(g.retryHint(s).startsWith((second?'第二只':'第一只')+when));
      const lesson=(t,reducedMotion=false)=>screen(c=>g.outcome(c,t,s,false,1,{resultMarked:true,reducedMotion}));
      const expected=screen(c=>g.draw(c,opening.tick/1200,opening));
      assert.ok(expected.lit);
      assert.equal(lesson(.35).lit,false);
      assert.deepEqual(lesson(.8),expected);
      assert.deepEqual(lesson(0,true),expected);
      assert.equal(lesson(.5).lit,false);
      assert.deepEqual(lesson(1),expected);
      assert.deepEqual(s,before);
    }
  }
});
