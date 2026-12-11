// Run against preview-night-market.mjs with Playwright and optional CHROME_BIN.
// Only the display clock is simulated. Read the actual white timer edge so a
// correct label cannot hide a skipped allowance or a double slowdown.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  const page=await browser.newPage({viewport:{width:320,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    let now=0, frame;
    performance.now=()=>now;
    window.requestAnimationFrame=fn=>{ frame=fn; return 1; };
    window.el=id=>document.getElementById(id);
    window.hit=id=>el(id).click();
    window.tick=ms=>{
      while(ms>0) {
        const dt=Math.min(20,ms);
        now+=dt;
        ms-=dt;
        frame(now);
      }
    };
    window.start=()=>{
      if(el('tap').textContent==='开始挑战') hit('tap');
      if(el('tap').textContent!=='提前开始') throw Error('missing preparation');
      hit('tap');
    };
  });
  const open=async (n,seed=7)=>{
    await page.goto('http://127.0.0.1:4179/?week='+(n>20?2:1)+'&play=1&level='+n+'&seed='+seed);
    await page.waitForSelector('.level');
  };
  const text=id=>page.locator('#'+id).innerText();
  const advance=()=>page.evaluate(()=>tick(1520));
  const lose=async()=>{
    await page.evaluate(()=>{ start(); tick(20000); });
    assert.match(await text('mode'),/再试/);
    await page.evaluate(()=>hit('tap'));
    assert.match(await text('mode'),/放慢节奏/);
  };

  // Percentages include any opening warmup. Do not use campaignDuration
  // to compute the expected clock or the test would mirror its mistakes.
  async function win(level,percent,pace,withPause=false) {
    const result=await page.evaluate(async({level,percent,withPause})=>{
      const {campaignStages}=await import('/pages/index/catalog.js');
      const {roundRandom}=await import('/pages/index/round-order.js');
      const {createRoundState}=await import('/pages/index/round-runtime.js');
      const {game,tier,duration,openingLesson}=campaignStages[level-1];
      const roundSeed=Number(el('seed').value);
      const s=createRoundState(game,roundRandom(game.id,roundSeed),
        {tier,duration,openingLesson,difficulty:tier/2,roundSeed});
      const plan=game.demo(s);
      start();
      const mode=el('mode').textContent;
      const clock=Math.round(duration*percent/100);
      const sample=Math.min(.13,(plan[0]??1)/2);
      let elapsed=sample*clock;
      tick(elapsed);
      if(withPause) { hit('pause'); tick(5000); hit('pause'); }
      const canvas=el('board'), ctx=canvas.getContext('2d'), scale=canvas.width/344;
      const edge=22+300*(1-sample);
      const ink=x=>ctx.getImageData(Math.floor(x*scale),Math.floor(85.5*scale),1,1).data[0];
      const left=ink(edge-1), right=ink(edge+1);
      if(left<220 || right>150) throw Error('level '+level+' expected '+percent+'% clock, edge '+edge+' samples '+[left,right]);
      for(const p of plan) {
        tick(p*clock-elapsed);
        elapsed=p*clock;
        hit('tap');
      }
      for(let i=0;i<650 && !el('mode').textContent.includes('通过');i++) tick(20);
      return {mode,verdict:el('mode').textContent,precise:Boolean(game.precisionTip)};
    },{level,percent,withPause});
    assert.match(result.mode,pace,'level '+level);
    assert.match(result.verdict,result.precise?/精准通过/:/通过/,'level '+level);
  }

  // Opposite badge answers must look identical in the preparation and
  // observation timer strips, including after pausing. Reveal only at checkAt.
  const hiddenStrips=[];
  for (const seed of [1,2]) {
    await open(17,1);
    await lose(); await lose();
    const result=await page.evaluate(async seed=>{
      const {campaignStages,campaignDuration}=await import('/pages/index/catalog.js');
      const {roundRandom}=await import('/pages/index/round-order.js');
      const stage=campaignStages[16], {game,tier,duration}=stage;
      const check=game.create(roundRandom(game.id,seed),{tier,duration}).checkAt*campaignDuration(stage,2);
      el('seed').value=seed;
      el('seed').dispatchEvent(new Event('change'));
      hit('tap');
      const canvas=el('board'), scale=canvas.width/344;
      const strip=()=>Array.from(canvas.getContext('2d').getImageData(0,82*scale,canvas.width,9*scale).data);
      const before=()=>[el('goal').textContent,strip()];
      const frames=[before()];
      start();
      tick(check-1);
      frames.push(before());
      hit('pause'); tick(2500); hit('pause');
      frames.push(before());
      tick(2);
      return {frames,answer:el('goal').textContent};
    },seed);
    for(const [label] of result.frames) assert.equal(label,'记住左右，等第二张牌');
    assert.match(result.answer,seed===1 ? /菱形/ : /不用点/);
    hiddenStrips.push(result.frames);
  }
  assert.deepEqual(hiddenStrips[0],hiddenStrips[1]);

  // Miss only the second lamp. On the next layout the opener belongs
  // to the player, then the lamp itself cues the second press across a pause.
  await open(2,3);
  await page.evaluate(async()=>{
    const {campaignStages,campaignDuration}=await import('/pages/index/catalog.js');
    const {roundRandom}=await import('/pages/index/round-order.js');
    const stage=campaignStages[1], {game:g,openingLesson,tier,duration}=stage;
    function plan(misses) {
      const roundSeed=Number(el('seed').value);
      const s=g.create(roundRandom(g.id,roundSeed),{roundSeed,openingLesson,tier,duration});
      return g.demo(s).map(p=>p*campaignDuration(stage,misses));
    }
    start(); tick(plan(0)[0]); hit('tap'); tick(10000);
    hit('tap'); start();
    if(el('goal').textContent.includes('菱形')) throw Error('unexpected opening hint');
    const [a,b]=plan(1);
    tick(a); hit('tap');
    if(!el('goal').textContent.includes('等灯再亮')) throw Error('missing follow-up '+el('goal').textContent);
    hit('pause'); tick(2200); hit('pause');
    tick(b-a); hit('tap'); tick(120);
  });
  assert.match(await text('mode'),/通过/);

  // Two losses, not three. Restarting an unfinished attempt preserves the
  // marker and the clock. Only the extra time follows us to the next game.
  await open(1);
  await lose();
  await lose();
  await page.evaluate(()=>{ start(); tick(200); });
  await page.keyboard.press('r');
  assert.match(await text('goal'),/信封变白/);
  await win(1,148,/放慢节奏/);
  await advance();
  assert.doesNotMatch(await text('goal'),/菱形/);
  await page.evaluate(()=>{ start(); tick(200); });
  await page.keyboard.press('r');
  await win(2,132,/渐进提速/,true);
  await advance();
  await win(3,116,/渐进提速/);
  await advance();
  await win(4,100,/^自己玩$/);

  // Finishing with full coaching eases back over three ordinary stages.
  await open(1);
  await lose(); await lose(); await lose();
  await win(1,163,/放慢节奏/);
  await advance();
  await win(2,142,/渐进提速/);
  await advance();
  await win(3,126,/渐进提速/);
  await advance();
  await win(4,110,/渐进提速/);
  await advance();
  await win(5,100,/^自己玩$/);

  // A first miss in the next game keeps 20%, not 20% + 15%. It
  // neither grants a third-attempt guide nor starts another two-game tail.
  await open(1);
  await lose();
  await lose();
  await win(1,148,/放慢节奏/);
  await advance();
  await lose();
  assert.doesNotMatch(await text('goal'),/菱形/);
  await win(2,132,/放慢节奏/);
  await advance();
  await win(3,116,/渐进提速/);
  await page.evaluate(()=>{ hit('pause'); hit('pause'); }); // pin, then replay this win
  await win(3,106,/^自己玩$/);

  await open(1);
  await lose();
  await win(1,133,/放慢节奏/);
  await advance();
  await win(2,112,/^自己玩$/);

  // The endless replay records absolute 120 Hz game ticks. Its final
  // tick must agree with real play time to within one display frame.
  await open(19);
  await lose();
  await lose();
  await win(19,130,/放慢节奏/);
  await advance();
  const gap=await page.evaluate(()=>{
    hit('tap');
    const startTime=performance.now();
    while(el('replayToggle').hidden && performance.now()-startTime<30000) tick(20);
    if(el('replayToggle').hidden) throw Error('expected natural descent loss');
    hit('replayToggle');
    return performance.now()-startTime-Number(el('replaySeek').max)*1000/120;
  });
  assert.ok(Math.abs(gap)<30,'endless clock drift '+gap);
  await page.locator('#tap').click();
  await page.waitForURL(/week=2/);
  await page.waitForSelector('.level');
  await win(21,118,/^自己玩$/);
  // Play from the rendered diamond alone. After the first target passes,
  // wait for a different one, pause, then act when the timer reaches it.
  for(const n of [11,12,13,14,15,23,24,26,27,28,30,31,32,33,34,35,36,37,38,39]) {
    await open(n,n===35?14:n===36?5:n===31||n===38?0:7);
    await lose(); await lose(); await lose();
    const result=await page.evaluate(async n=>{
      const {campaignStages,campaignDuration}=await import('/pages/index/catalog.js');
      const duration=campaignDuration(campaignStages[n-1],3);
      const canvas=el('board'), ctx=canvas.getContext('2d'), scale=canvas.width/344;
      function diamond() {
        const strip=ctx.getImageData(0,82*scale,canvas.width,9*scale);
        const lit=(x,y)=>strip.data[4*(Math.floor(y*scale)*canvas.width+Math.floor((x+.5)*scale))]>230;
        for(let x=22;x<=322;x++) {
          // The inward arrows also have bright tips. Only the diamond
          // has an unbroken vertical spine and both horizontal corners.
          if(!lit(x-4,4.5) || !lit(x+4,4.5)) continue;
          let solid=true;
          for(let y=.5;y<9;y++) if(!lit(x,y)) solid=false;
          if(solid) return (322-x)*duration/300;
        }
        return null;
      }
      start();
      let elapsed=0;
      if([27,28,31,35,38].includes(n)) {
        const first=diamond();
        if(!first) throw Error('missing first pass '+n);
        elapsed=first+110; tick(elapsed);
        while(elapsed<duration && !(diamond()>elapsed)) { tick(25); elapsed+=25; }
        const next=diamond();
        if(!(next>elapsed)) throw Error('missing return '+n);
        tick(next-elapsed); hit('tap'); elapsed=next;
        for(let i=0;i<(n===35?2:1);i++) {
          tick(100); elapsed+=100;
          const last=diamond();
          if(!(last>elapsed)) throw Error('missing follow-up '+n);
          tick(last-elapsed); hit('tap'); elapsed=last;
        }
        for(let i=0;i<250 && !el('mode').textContent.includes('通过');i++) tick(20);
        const label=el('mode').textContent;
        if(!label.includes('精准通过')) throw Error('missed return '+n+' '+label);
        return label;
      }
      if([26,30,32,33].includes(n)) {
        // Act early or late. Read both replacement actions
        // from pixels and verify that the first survives a pause.
        elapsed=n===26?.24*duration:n===32?.03*duration:diamond()+300;
        tick(elapsed); hit('tap'); tick(80); elapsed+=80;
        const repair=diamond();
        if(!(repair>elapsed)) throw Error('missing repair '+n);
        hit('pause'); tick(3000); hit('pause');
        if(diamond()!==repair) throw Error('pause moved repair '+n);
        tick(repair-elapsed); hit('tap'); tick(90);
        const last=diamond();
        if(!(last>repair+90)) throw Error('missing last action '+JSON.stringify({n,repair,last,elapsed,duration,goal:el('goal').textContent}));
        tick(last-repair-90); hit('tap');
        for(let i=0;i<250 && !el('mode').textContent.includes('通过');i++) tick(20);
        const label=el('mode').textContent;
        if(label.includes('精准通过')!==([30,33].includes(n))) throw Error('wrong stamp '+n+' '+label);
        return label;
      }
      if(n===14 || n===15) {
        // Seed 7 starts with the first gate already matched. Change it
        // anyway. On the moon stop short, then recover using only the HUD.
        elapsed=.15*duration;
        tick(elapsed); hit('tap');
        if(n===15) { tick(480); elapsed+=480; hit('tap'); }
        tick(80); elapsed+=80;
        const repair=diamond();
        if(!(repair>elapsed)) throw Error('missing repair '+n);
        hit('pause'); tick(3000); hit('pause');
        if(diamond()!==repair) throw Error('pause moved repair '+n);
        tick(repair-elapsed); hit('tap'); tick(120);
        const final=diamond();
        if(!(final>repair+240)) throw Error('missing final action '+n);
        tick(final-repair-120); hit('tap');
        for(let i=0;i<250 && !el('mode').textContent.includes('通过');i++) tick(20);
        const label=el('mode').textContent;
        if(label.includes('精准通过')!==(n===15)) throw Error('wrong recovery stamp '+n+' '+label);
        return label;
      }
      if(n===39) {
        elapsed=diamond()+duration*.10;
        tick(elapsed); hit('tap'); tick(90); elapsed+=90;
        const next=diamond();
        if(!(next>elapsed)) throw Error('missing second swing');
        hit('pause'); tick(2100); hit('pause');
        if(diamond()!==next) throw Error('pause moved second swing');
        tick(next-elapsed); hit('tap'); tick(650);
        const label=el('mode').textContent;
        if(!label.includes('精准通过')) throw Error('second swing '+label);
        return label;
      }
      if(n<13) {
        elapsed=diamond();
        if(!elapsed) throw Error('missing start marker '+n);
        tick(elapsed); hit('tap'); tick(250); elapsed+=250;
      }
      const first=diamond();
      if(!first) throw Error('missing initial marker '+n);
      tick(first+80-elapsed); elapsed=first+80;
      if(diamond()!==first || el('goal').textContent!=='现在点') throw Error('lost usable marker '+n);
      while(elapsed<duration && !(diamond()>first)) { tick(50); elapsed+=50; }
      const next=diamond();
      if(!(next>elapsed)) throw Error('missing second marker '+n);
      hit('pause'); tick(3000); hit('pause');
      if(diamond()!==next) throw Error('pause moved marker '+n);
      tick(next-elapsed); hit('tap');
      if(n===13) {
        tick(120);
        const confirm=diamond();
        if(!(confirm>next+220)) throw Error('missing confirmation marker');
        tick(confirm-next-120); hit('tap');
      }
      for(let i=0;i<200 && !el('mode').textContent.includes('通过');i++) tick(20);
      return el('mode').textContent;
    },n);
    assert.match(result,/通过/,'second chance '+n);
  }
  assert.deepEqual(errors,[]);
  console.log('渐进提速、重试与暂停、同题重练、无尽计时、跨周重置和二十关补救提示通过');
} finally {
  await browser.close();
}
