// Optional browser regression. Start preview-night-market.mjs first.
// Playwright stays outside the glasses package and the Node unit test suite.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  const page = await browser.newPage({ hasTouch:true, viewport: { width: 320, height: 800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    let now = 0, frame;
    performance.now = () => now;
    window.requestAnimationFrame = callback => { frame = callback; return 1; };
    window.el = id => document.getElementById(id);
    window.hit = id => el(id).click();
    window.stall = ms => { now += ms; };
    window.tick = ms => {
      while (ms > 0) {
        const dt = Math.min(ms, 20);
        now += dt;
        ms -= dt;
        frame(now);
      }
    };
    window.changeSeed = n => {
      el('seed').value = n;
      el('seed').dispatchEvent(new Event('change'));
    };
  });
  const open = async (level,seed) => {
    await page.goto('http://127.0.0.1:4179/?week='+(level>20?2:1)+'&play=1&level='+level+'&seed='+seed);
    await page.waitForSelector('.level');
  };
  const tick = ms=>page.evaluate(ms=>tick(ms),ms);
  const text = id=>page.locator('#'+id).innerText();
  async function center(id) {
    const box = await page.locator('#'+id).boundingBox();
    return [box.x+box.width/2,box.y+box.height/2];
  }
  for (const [n,seed,notice] of [[15,2,/月相/],[16,2,/换位/],[18,1,/灯数/],[27,2,/另一边/],[28,1,/速度/],[29,1,/次数/],[33,2,/领头/],[35,1,/绕钩/]]) {
    await open(n,0);
    await page.evaluate(()=>{ hit('tap'); tick(1480); });
    assert.equal(await text('tap'),'提前开始');
    await tick(20);
    await page.evaluate(()=>{ changeSeed(0); hit('tap'); tick(520); });
    assert.notEqual(await text('tap'),'提前开始');
    await page.evaluate(s=>{ changeSeed(s); hit('tap'); tick(1480); },seed);
    assert.equal(await text('tap'),'提前开始');
    assert.match(await text('title'),notice);
    await tick(20);
    assert.doesNotMatch(await text('title'),notice);
  }
  // A different melody still uses the same single bell and instruction.
  await open(19,0);
  await page.evaluate(()=>{ hit('tap'); tick(1500); changeSeed(10); hit('tap'); tick(520); });
  assert.notEqual(await text('tap'),'提前开始');
  // Review the actual reason for an ignored press, using the picture
  // from before the press. Neither of these is a busy animation.
  for(const n of [27,33]) {
    await open(n,0);
    await page.evaluate(async n=>{
      const {campaignStages,campaignDuration}=await import('/pages/index/catalog.js');
      const {roundRandom}=await import('/pages/index/round-order.js');
      const stage=campaignStages[n-1], g=stage.game, ms=campaignDuration(stage);
      const s=g.create(roundRandom(g.id,0));
      hit('tap'); hit('tap');
      tick(g.demo(s)[0]*ms); hit('tap');
      tick((n===27?.068:.85*s.gap/(s.speed*s.paces[0]))*ms); hit('tap');
      tick(ms); hit('compare');
    },n);
    assert.match(await text('mySteps'),n===27?/已经切好/:/举手时抢早/);
  }
  // Press on the second bubble, release after its deadline. Both mouse
  // and touch must earn exactly one hit without advancing on release.
  const session = await page.context().newCDPSession(page);
  for (const touch of [false,true]) {
    await open(3,2);
    await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(5420); });
    const [x,y] = await center(touch?'screen':'tap');
    if (touch) await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    else { await page.mouse.move(x,y); await page.mouse.down(); }
    assert.match(await text('mode'),/通过/);
    await tick(180);
    if (touch) await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.mouse.up();
    assert.match(await text('mode'),/通过/);
    assert.match(await text('number'),/^03/);
  }
  // A release must never rotate the pipe twice. Check an ordinary early
  // connection and the three-turn route with the final touch in the flash.
  await open(8,0);
  await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(120); });
  await page.touchscreen.tap(...await center('screen'));
  await tick(400);
  assert.match(await text('mode'),/通过/);
  assert.doesNotMatch(await text('mode'),/精准/);
  await open(8,3);
  const turns = await page.evaluate(async()=>{
    const {campaignStages,campaignDuration} = await import('/pages/index/catalog.js');
    const {roundRandom} = await import('/pages/index/round-order.js');
    const stage=campaignStages[7], {game,tier,duration,openingLesson}=stage;
    const s=game.create(roundRandom(game.id,3),{tier,duration,openingLesson,difficulty:tier/2});
    hit('tap'); hit('tap');
    return game.demo(s).map(p=>p*campaignDuration(stage));
  });
  assert.equal(turns.length,3);
  let previous=0;
  for (const at of turns) {
    await tick(at-previous);
    previous=at;
    await page.touchscreen.tap(...await center('screen'));
  }
  await tick(400);
  assert.match(await text('mode'),/精准通过/);
  // A held cue press must not be spent after its automatic transition.
  await open(3,2);
  await page.evaluate(()=>{ hit('tap'); tick(1470); });
  await page.mouse.move(...await center('screen'));
  await page.mouse.down();
  await tick(100);
  await page.mouse.up();
  assert.doesNotMatch(await text('mode'),/再试/);
  await tick(5380);
  await page.keyboard.press('Space');
  assert.match(await text('mode'),/通过/);
  for (const input of ['pointer','keyboard']) for (const button of ['pause','compare']) {
    await open(6,2);
    await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(700); hit('tap'); tick(1800); });
    assert.equal(await text('pause'),'停在这关');
    assert.ok(await page.locator('#pause').evaluate(el=>parseFloat(el.style.getPropertyValue('--remaining'))<50));
    if (process.env.PACING_SHOTS && button==='pause') await page.locator('.arcade').screenshot({path:process.env.PACING_SHOTS+'/read-advice.png'});
    if (input==='keyboard') {
      await page.locator('#'+button).focus();
      await page.keyboard.down('Space');
      await tick(2500);
      await page.keyboard.up('Space');
    } else {
      await page.mouse.move(...await center(button));
      await page.mouse.down();
      await tick(2500);
      await page.mouse.up();
    }
    assert.match(await text('number'),/^06/);
    assert.match(await text('mode'),/通过/);
    assert.equal(await page.locator('#attempt').isVisible(),button==='compare');
    assert.equal(await text('pause'),'再练同一局');
  }
  assert.deepEqual(errors,[]);
  console.log('十种变题、熟题快启、鼠标和触屏按下时机、跨截止时间停留与对照通过');
} finally { await browser.close(); }
