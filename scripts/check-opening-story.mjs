// Start preview-night-market.mjs first. Only the display clock and the
// next deal's seed are fixed. All taps and transitions use the preview UI.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  for(const seed of [0,1]) {
    const page=await browser.newPage({viewport:{width:320,height:800}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(seed=>{
      let now=0,frame;
      const random=crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues=a=>a instanceof Uint32Array && a.length===1?a.fill(seed):random(a);
      performance.now=()=>now;
      window.requestAnimationFrame=f=>{frame=f;return 1;};
      window.tick=ms=>{
        while(ms>0) {
          const dt=Math.min(ms,20);
          ms-=dt; now+=dt; frame(now);
        }
      };
    },seed);
    await page.goto('http://127.0.0.1:4179/?play=1&week=1&level=1&seed='+seed);
    await page.waitForSelector('.level');
    const lines=await page.evaluate(async seed=>{
      const {campaignStages,campaignDuration}=await import('/pages/index/catalog.js');
      const {roundRandom}=await import('/pages/index/round-order.js');
      const {createRoundState}=await import('/pages/index/round-runtime.js');
      const el=id=>document.getElementById(id);
      const text=id=>el(id).textContent;
      const tap=()=>el('tap').click();
      const level=()=>Number(new URL(location).searchParams.get('level'));
      const jump=n=>document.querySelectorAll('.level')[n-1].click();
      const start=()=>{
        if(text('tap')==='开始挑战') tap();
        if(text('tap')==='提前开始') tap();
      };
      function until(done) {
        for(let i=0;i<650 && !done();i++) tick(20);
        if(!done()) throw Error([level(),text('mode'),text('status'),text('tap')].join(' '));
      }
      const lines=[];
      function win(n,misses=0) {
        until(()=>level()===n);
        const stage=campaignStages[n-1],{game,tier,duration,openingLesson}=stage;
        const roundSeed=Number(el('seed').value);
        const s=createRoundState(game,roundRandom(game.id,roundSeed),
          {tier,duration,openingLesson,difficulty:tier/2,roundSeed});
        start();
        let elapsed=0;
        if(n===3 && seed===1) {
          tick(160); tap(); tick(60); elapsed=220;
          if(!text('instruction').includes('还能补')) throw Error(text('instruction'));
        }
        for(const at of game.demo(s)) {
          const next=at*campaignDuration(stage,misses);
          tick(next-elapsed); tap(); elapsed=next;
        }
        until(()=>text('mode').includes('通过'));
        if(n===3 && text('mode').includes('精准通过')!==(seed===0)) throw Error(text('mode'));
        lines.push(text('status').split('　')[0]);
      }
      for(let n=1;n<=4;n++) win(n);
      until(()=>level()===5);
      // Losing the car must keep the same passenger for the slower retry.
      start(); tap();
      until(()=>text('mode').includes('再试'));
      tap(); win(5,1);
      // Browsing back discards the foam. Skipping the gate on a fresh
      // visit must not reuse the previous run's passenger.
      jump(4); win(4);
      jump(2); jump(5); win(5);
      return lines;
    },seed);
    assert.match(lines[1],/星星信/);
    const foam=lines[2].includes('眼镜')?'眼镜':lines[2].includes('卷')?'卷胡子':'大胡子';
    assert.match(lines[2],/胡子|眼镜/);
    assert.equal(lines[3],seed?'戴着'+foam+'的，居然是鸭！':'戴着'+foam+'，挂上后视镜！');
    assert.equal(lines[4],seed?'小鸭叫了辆跑车。':'小幽灵叫了辆跑车。');
    assert.match(lines[5],/^(验票上车|布一掀)/);
    assert.equal(lines[6],'起步太快，轮胎跑成了鞋！');
    assert.deepEqual(errors,[]);
    console.log(lines.join(' → '));
    await page.close();
  }
} finally {
  await browser.close();
}
