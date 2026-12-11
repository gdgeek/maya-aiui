import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignStages, campaignDuration } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState } from '../pages/index/round-runtime.js';
import { createExample } from '../pages/index/result-example.js';

const ctx=new Proxy({}, {get:()=>()=>{}});
const data={helpSingleHint:'单击返回',title:'原结算',prompt:'原提示',nextAction:'下关'};
function fresh(stage,seed) {
  const {game:g,tier,duration,openingLesson}=stage;
  return createRoundState(g,roundRandom(g.id,seed),
    {tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed});
}

test('every ordinary example actually clears at both campaign clocks and earns every available precision mark',()=>{
  let rounds=0;
  for(const stage of campaignStages) {
    const g=stage.game;
    if(g.endless) {
      assert.equal(createExample(g,{}),null);
      continue;
    }
    for(let seed=0;seed<128;seed++) for(const misses of [0,3]) {
      const s=fresh(stage,seed), plan=g.demo(s), stops=[];
      const ex=createExample(g,s,campaignDuration(stage,misses,0,s));
      const label=g.id+' '+seed+' '+misses;
      for(let i=0;!ex.done && i<600;i++) {
        ex.advance([37,132,249,81][i%4]);
        if(seed>=4) continue;
        const hud=ex.draw(ctx,data);
        assert.equal(hud.helpSingleHint,data.helpSingleHint);
        assert.equal(hud.nextAction,'');
        assert.ok(hud.title && hud.prompt,label);
        assert.doesNotMatch(hud.title+hud.prompt,/undefined|NaN/);
        if(hud.title.includes('示范在这里') && stops.at(-1)!==ex.progress) {
          stops.push(ex.progress);
          assert.ok(hud.title.includes('第 '+stops.length+' 下'));
        }
      }
      assert.ok(ex.done && ex.won,label);
      if(g.precisionTip) assert.ok(g.perfect(ex.progress,s),label);
      assert.equal(s.duration,stage.duration);
      if(seed<4) {
        assert.deepEqual(stops,plan,label);
        const result=ex.draw(ctx,data);
        assert.match(result.title,/通过/);
        ex.advance(500);
        assert.deepEqual(ex.draw(ctx,data),result);
      }
      rounds++;
    }
  }
  assert.equal(rounds,38*128*2);
  assert.equal(data.title,'原结算');
});

test('comparison explanations wait for the reveal, including swaps and no-touch answers',()=>{
  for(const n of [4,7,17]) {
    const stage=campaignStages[n-1], g=stage.game, seen=new Set();
    for(let seed=0;seed<48;seed++) {
      const s=fresh(stage,seed), wait=!g.demo(s).length, ex=createExample(g,s);
      seen.add(wait);
      const reveal=s.checkAt ?? s.reveal;
      while(ex.progress<reveal) {
        const hud=ex.draw(ctx,data);
        assert.doesNotMatch(hud.title,/不用点|第 .* 下|菱形/);
        ex.advance(47);
      }
      if(!wait) continue;
      const hud=ex.draw(ctx,data);
      assert.match(hud.title,/不用点/);
      assert.match(hud.prompt,n===4?/章不同/:n===7?/保持/:g.replayVariant(s)==='swap'?/交换/:/边图案变/);
      for(let i=0;i<200 && !ex.done;i++) ex.advance(113);
      assert.match(ex.draw(ctx,data).title,/全程没点/);
      assert.equal(ex.draw(ctx,data).prompt,hud.prompt);
    }
    assert.equal(seen.size,2);
  }
});

test('a stalled display still shows each decision, with the correct bell for each beat',()=>{
  const stage=campaignStages[18],g=stage.game, directions=new Set();
  for(let seed=0;seed<24;seed++) {
    const s=fresh(stage,seed), ex=createExample(g,s);
    directions.add(s.reverse);
    for(const [i,t] of g.demo(s).entries()) {
      for(let j=0;j<100 && ex.progress<t;j++) ex.advance(230);
      const hud=ex.draw(ctx,data);
      assert.ok(hud.prompt.includes('一二'[i]+'声是'+(s.expected[i]?'月亮':'星星')));
      ex.advance(8000);
      for(let j=0;j<4;j++) ex.advance(200);
      assert.equal(ex.progress,t);
      assert.deepEqual(ex.draw(ctx,data),hud);
      ex.advance(200);
      assert.equal(s.completed,i+1);
    }
  }
  assert.equal(directions.size,2);
});

test('after routes diverge, ignored bursts and later contacts never label an unrelated demonstration pose',()=>{
  const stage=campaignStages[12],g=stage.game,s=fresh(stage,1);
  const [first]=g.demo(s);
  const history={count:18,taps:[{at:.005},{at:.01,ignored:true},{at:first},{at:.99}]};
  const old=structuredClone(history);
  const ex=createExample(g,s,s.duration,history), hud=()=>ex.draw(ctx,data);
  ex.advance(180);
  assert.equal(ex.progress,.005);
  assert.match(hud().context,/这里点了第一下/);
  for(let i=0;i<4;i++) ex.advance(200);
  assert.equal(ex.progress,.005);
  ex.advance(100);
  assert.doesNotMatch(hud().context,/原局第2|没生效/);
  assert.equal(s.locked,null);
  for(let i=0;i<30 && ex.progress<first;i++) ex.advance(100);
  assert.doesNotMatch(hud().context,/你当时|第3下/);
  ex.advance(5000);
  for(let i=0;i<3;i++) ex.advance(210);
  assert.equal(ex.progress,first);
  assert.equal(hud().left,'原题示范 · 不计分');
  for(let i=0;i<100 && !ex.done;i++) ex.advance(117);
  assert.ok(ex.won);
  assert.ok(ex.progress<.99);
  assert.equal(hud().left,'原局 18 下 · 不计分');
  assert.match(hud().title,/共点 2 下/);
  assert.deepEqual(history,old);
});

test('an early original press gets a frozen, unassisted frame before the correct press, without entering the simulation',()=>{
  const stage=campaignStages[9],g=stage.game,s=fresh(stage,6);
  const e=createExample(g,s,s.duration,{count:1,taps:[{at:.22}]});
  const frame=()=>{
    const rects=[];
    const c=new Proxy({fillRect:(...v)=>rects.push(v)},{get:(o,k)=>o[k]??(()=>{})});
    return {hud:e.draw(c,data),rects};
  };
  while(e.progress<.22) e.advance(137);
  assert.equal(e.progress,.22);
  const original=frame();
  assert.match(original.hud.context,/这里点了第一下/);
  assert.ok(original.rects.some(([x,y,w])=>x===166 && y===56 && w===13),'original star stays visible');
  assert.equal(s.total,0);
  e.advance(9000);
  for(let i=0;i<3;i++) e.advance(200);
  assert.equal(e.progress,.22);
  assert.deepEqual(frame(),original);
  const [at]=g.demo(s);
  while(e.progress<at) e.advance(90);
  assert.match(frame().hud.focus,/第1下.*先收2只/);
  for(let i=0;i<180 && !e.done;i++) e.advance(100);
  assert.ok(e.won && e.done);
  assert.equal(frame().hud.focus,'原局 1 下 · 示范 2 下');
  assert.equal(frame().hud.precise,true);
});

test('a close or later first contact does not stop the example on a pose from a different route',()=>{
  const stage=campaignStages[9],g=stage.game;
  for(const delta of [-250,450]) {
    const s=fresh(stage,6),at=g.demo(s)[0];
    const e=createExample(g,s,s.duration,{count:1,taps:[{at:at+delta/s.duration}]});
    for(let i=0;i<170 && !e.done;i++) {
      e.advance(120);
      assert.doesNotMatch(e.draw(ctx,data).context,/这里点了第一下/);
    }
    assert.ok(e.won && e.done);
  }
});

test('a ship that needs a switch never gets a keep instruction at a demonstration press',()=>{
  const stage=campaignStages[13],g=stage.game;
  for(let seed=0;seed<48;seed++) {
    const s=fresh(stage,seed),plan=g.demo(s),e=createExample(g,s);
    for(const at of plan) {
      for(let i=0;i<140 && e.progress<at;i++) e.advance(110);
      assert.equal(e.progress,at);
      assert.notEqual(s.mode,s.requests[s.completed]);
      assert.match(e.draw(ctx,data).focus,/不同.*换/);
    }
  }
});

test('launch examples keep the real start and compare the next press without losing precision',()=>{
  for(const n of [11,12,15,21,22,29,30,33]) for(let seed=0;seed<48;seed++) for(const misses of [0,3]) {
    const stage=campaignStages[n-1],g=stage.game,s=fresh(stage,seed);
    const duration=campaignDuration(stage,misses,0,s);
    const [a,b]=g.demo(s),first=misses ? .057 : 0;
    const history={count:2,taps:[{at:first},{at:first+.18*(b-a)}]};
    const before=structuredClone(history),e=createExample(g,s,duration,history);
    const label=[n,seed,misses].join('/'),seen=[];
    for(let i=0;i<260 && !e.done;i++) {
      e.advance([117,81,5000,249][i%4]);
      const hud=e.draw(ctx,data);
      if(hud.context?.includes('跟你同一拍') && e.progress===first) seen[0]=true;
      if(hud.context==='原局 · 第2下') {
        seen[1]=true;
        assert.equal(e.progress,history.taps[1].at,label);
        assert.deepEqual(e.draw(ctx,data),hud);
      }
      if(hud.context==='示范 · 比刚才晚') {
        seen[2]=true;
        assert.ok(Math.abs(e.progress-(first+b-a))<1e-8,label);
      }
    }
    assert.deepEqual(seen,[true,true,true],label);
    assert.ok(e.done && e.won && g.perfect(e.progress,s),label);
    assert.deepEqual(history,before);
  }
});

test('a late launch cannot push a precision demonstration beyond the deadline',()=>{
  for(const n of [11,12,15,21,22,29,30,33]) {
    const stage=campaignStages[n-1],g=stage.game,s=fresh(stage,13);
    const e=createExample(g,s,s.duration,{count:1,taps:[{at:.99}]});
    for(let i=0;i<200 && !e.done;i++) {
      e.advance(110);
      assert.doesNotMatch(e.draw(ctx,data).context||'',/跟你同一拍/);
    }
    assert.ok(e.done && e.won && g.perfect(e.progress,s),String(n));
  }
});

test('a missed second press gets one prompt, while an alternate precise beat is kept without correction',()=>{
  const stage=campaignStages[10],g=stage.game;
  for(const missed of [true,false]) {
    const s=fresh(stage,3),[a,b]=g.demo(s),second=b-a-.025;
    const taps=missed?[{at:0}]:[{at:0},{at:second}];
    const e=createExample(g,s,s.duration,{count:taps.length,taps});
    const stops=new Map();
    for(let i=0;i<200 && !e.done;i++) {
      e.advance(95);
      const hud=e.draw(ctx,data);
      if(hud.title.includes('示范在这里')) stops.set(e.progress,hud.context);
      assert.doesNotMatch(hud.context||'',/比刚才|原局 · 第/);
    }
    assert.deepEqual([...stops],[[0,'示范 · 跟你同一拍'],[missed?b-a:second,missed?'示范 · 补上这一下':'示范 · 跟你同一拍']]);
    assert.ok(e.done && e.won && g.perfect(e.progress,s));
  }
});

test('examples keep the current memory phrase and drop it as soon as the object is hidden',()=>{
  for(const n of [17,18,19]) for(const seed of [0,2,10,13]) {
    const stage=campaignStages[n-1],g=stage.game,s=fresh(stage,seed);
    const e=createExample(g,s,s.duration);
    let hidden=false;
    for(let i=0;i<100 && e.progress<(s.checkAt??s.open);i++) {
      const p=e.progress,line=e.draw(ctx,data).focus;
      if(p>=s.reveal) {
        hidden=true;
        assert.doesNotMatch(line,/星星|月亮|猫|鱼|亮 ·|灭 ·/);
      }
      if(n!==19) assert.equal(line,g.hint(p,s));
      else if(p<s.reveal) {
        const beat=p<s.reveal/2?0:1;
        assert.equal(line,(beat?'第二声 · ':'第一声 · ')+(s.expected[beat]?'月亮':'星星'));
      }
      e.advance(45);
    }
    assert.ok(hidden,n);
  }
});
