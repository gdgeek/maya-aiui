// Start scripts/preview-night-market.mjs first. As in check-continuous-play,
// supply Playwright externally, with CHROME_BIN if needed. Only the browser
// clock is controlled. Inputs, verdicts, replay and pictures use the real page.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath:process.env.CHROME_BIN });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    let now=0, frame;
    performance.now=()=>now;
    window.requestAnimationFrame=cb=>{ frame=cb; return 1; };
    window.el=id=>document.getElementById(id);
    window.hit=id=>el(id).click();
    window.stall=ms=>{ now+=ms; };
    window.paintAfter=ms=>{ stall(ms); frame(now); };
    window.tick=ms=>{
      while (ms>0) {
        const dt=Math.min(ms,20);
        paintAfter(dt);
        ms-=dt;
      }
    };
    window.hide=value=>{
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });
  async function open(level) {
    await page.goto('http://127.0.0.1:4179/?play=1&week='+(level>20?2:1)+'&level='+level+'&seed=2');
    await page.waitForSelector('.level');
  }
  const text=id=>page.locator('#'+id).innerText();
  const start=()=>page.evaluate(()=>{ hit('tap'); if (el('tap').textContent==='提前开始') hit('tap'); });

  // Derive the second bubble from this layout rather than hard-coding the
  // answer. The cue itself still advances on wall time, consuming no tap.
  await open(3);
  const bubble=await page.evaluate(async()=>{
    const {campaignStages,campaignDuration}=await import('/pages/index/catalog.js');
    const {roundRandom}=await import('/pages/index/round-order.js');
    const stage=campaignStages[2], duration=campaignDuration(stage);
    const s=stage.game.create(roundRandom(stage.game.id,2),stage);
    return {start:s.pulses[1]*duration,end:(s.pulses[1]+s.pulseWidth-stage.tier/2*.035)*duration};
  });
  await page.evaluate(()=>{ hit('tap'); stall(5000); hit('tap'); });
  assert.match(await text('instruction'),/第一颗/);
  await page.evaluate(t=>{ tick(t-140); paintAfter(1800); },bubble.start);
  assert.match(await text('instruction'),/壶盖/);
  await page.evaluate(()=>paintAfter(180)); // a short frame must count in full
  assert.match(await text('instruction'),/第二颗，点/);
  await page.evaluate(()=>hit('tap'));
  assert.match(await text('mode'),/精准通过/);
  await page.evaluate(()=>paintAfter(5000));
  assert.equal(new URL(page.url()).searchParams.get('level'),'4','an already shown result still advances');

  // A click arriving before the next paint belongs to the last visible
  // bubble, even when just a few milliseconds of its window remained.
  await open(3);
  await start();
  await page.evaluate(t=>{ tick(t-5); stall(2000); hit('tap'); },bubble.end);
  assert.match(await text('mode'),/通过/);

  // Repeated stalls still move on slow devices. Hide before another paint,
  // resume, and compare the next picture against an uninterrupted run.
  // Supply the same previous best to both runs so the comparison includes
  // the animated tie flag at the same age, even after a delayed landing.
  const sameBest=()=>page.evaluate(()=>sessionStorage.setItem('maya.preview.best.v1.endless-descent','1'));
  await sameBest();
  await open(20);
  await start();
  const resumed=await page.evaluate(()=>{
    tick(800);
    paintAfter(1400);
    paintAfter(1700);
    stall(4000);
    hide(true);
    if (el('mode').textContent!=='已暂停') throw Error('hide must not simulate unseen landings');
    tick(9000);
    hide(false);
    hit('tap');
    tick(160);
    return el('board').toDataURL();
  });
  assert.match(await text('instruction'),/点一下掉头/);
  await page.evaluate(()=>{ hit('tap'); tick(1450); });
  assert.match(await text('mode'),/挑战中/);
  await sameBest();
  await open(20);
  await start();
  const uninterrupted=await page.evaluate(()=>{ tick(800+2*32+160); return el('board').toDataURL(); });
  assert.match(await text('endlessTarget'),/已追平/);
  assert.ok(resumed===uninterrupted,'no double deduction or hidden catch-up');

  // Flight must apply the late tap before advancing into the first volley.
  // A normal pause then resumes without deducting the stall a second time.
  await open(40);
  await start();
  await page.evaluate(()=>{ tick(2300); stall(3000); hit('tap'); hit('pause'); tick(5000); hit('pause'); tick(850); });
  assert.match(await text('instruction'),/3 秒/);
  assert.match(await text('mode'),/挑战中/);

  // A branch starts at a nonzero simulation tick. Neither a stalled first
  // frame nor resuming from the drill should reset its origin to zero.
  await open(40);
  await start();
  await page.evaluate(()=>{
    tick(6000);
    hit('replayToggle');
    const seek=el('replaySeek');
    seek.value='240';
    seek.dispatchEvent(new Event('input',{bubbles:true}));
    hit('replayPractice');
    hit('tap');
    paintAfter(5000);
  });
  assert.match(await text('mode'),/练习中/);
  assert.match(await text('instruction'),/2 秒/);
  await page.evaluate(()=>{ hit('tap'); tick(1150); });
  assert.match(await text('instruction'),/3 秒/);

  await open(3);
  await page.evaluate(()=>{ hit('practice'); tick(300); paintAfter(9000); });
  assert.equal(await page.locator('#pulse').isVisible(),false,'do not skip straight to the practice hold');
  await page.evaluate(()=>tick(6500));
  assert.equal(await page.locator('#pulse').isVisible(),true);
  await page.evaluate(()=>{ stall(4000); hit('tap'); });
  assert.match(await text('mode'),/通过/);
  assert.deepEqual(errors,[]);
  console.log('长帧、先到输入、隐藏暂停、两款无尽、分段练习和跟练通过');
} finally {
  await browser.close();
}
