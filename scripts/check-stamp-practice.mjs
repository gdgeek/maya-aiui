// Start preview-night-market.mjs first. Seed only prior stamps, the layout
// and the display clock. All attempts and upgrades use real game controls.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { campaignDuration, campaignStages } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState } from '../pages/index/round-runtime.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  const page = await browser.newPage({viewport:{width:320,height:800}});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(4000);
  await page.addInitScript(()=>{
    let now=0,frame;
    performance.now=()=>now;
    window.requestAnimationFrame=fn=>{ frame=fn; return 1; };
    window.el=id=>document.getElementById(id);
    window.hit=id=>el(id).click();
    window.tick=ms=>{
      while(ms>0) {
        const dt=Math.min(ms,20);
        ms-=dt;
        now+=dt;
        frame(now);
      }
    };
  });
  const key=week=>'maya.preview.stamps.v1.week'+week;
  const url=week=>'http://127.0.0.1:4179/?play=1&week='+week+'&seed=2';
  const level=()=>Number(new URL(page.url()).searchParams.get('level'));
  const seed=()=>Number(new URL(page.url()).searchParams.get('seed'));
  const by=id=>page.locator('#'+id);
  const visible=id=>by(id).isVisible();
  const click=id=>by(id).click();
  const text=id=>by(id).innerText();
  const wait=ms=>page.evaluate(ms=>tick(ms),ms);
  const saved=week=>page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),key(week));
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'phone overflow');
  async function shot(name,id='.arcade') {
    if (process.env.STAMP_SHOTS) await page.locator(id).screenshot({path:process.env.STAMP_SHOTS+'/'+name+'.png'});
  }
  async function open(week,stamps) {
    await page.goto(url(week));
    await page.evaluate(([k,value])=>sessionStorage.setItem(k,JSON.stringify(value)),[key(week),stamps]);
    await page.reload();
    await page.waitForSelector('.level');
    assert.equal(await visible('stampPractice'),false);
  }
  async function enter(n) {
    // Force a reproducible umbrella layout for the ordinary clear below.
    await page.evaluate(()=>{
      const original=crypto.getRandomValues;
      crypto.getRandomValues=array=>array.fill(2);
      try { hit('practiceStamps'); } finally { crypto.getRandomValues=original; }
    });
    assert.equal(level(),n);
    assert.equal(await visible('stampPractice'),true);
    assert.equal(await by('continuous').getAttribute('aria-pressed'),'false');
    assert.equal(new URL(page.url()).searchParams.has('play'),false);
    assert.equal(await text('tap'),'开始挑战');
    await fits();
  }
  async function precise() {
    const stage=campaignStages[level()-1];
    const {game,tier,duration,openingLesson}=stage;
    const roundSeed=seed();
    const state=createRoundState(game,roundRandom(game.id,roundSeed),
      {tier,duration,openingLesson,difficulty:tier/2,roundSeed});
    await page.evaluate(plan=>{
      if(el('tap').textContent==='开始挑战') hit('tap');
      if(el('tap').textContent==='提前开始') hit('tap');
      let previous=0;
      for(const at of plan) {
        tick(at-previous);
        hit('tap');
        previous=at;
      }
      tick(20000);
    },game.demo(state).map(p=>p*campaignDuration(stage,0,0,state)));
    assert.match(await text('mode'),/精准通过/,game.id);
    assert.equal(await visible('stampPractice'),true);
    await fits();
  }

  // A missed ordinary stage is not a pending precision upgrade. Neither
  // is an already upgraded stamp, a plain pass without a star, or endless.
  await open(1,{});
  assert.equal(await visible('practiceStamps'),false);
  await open(1,{moon:2,'strange-01':1,'endless-descent':1});
  assert.equal(await visible('practiceStamps'),false);
  assert.equal(await visible('nextStamp'),true);

  const first={moon:2,'strange-01':1,'strange-02':1,'reality-01':1};
  await open(1,first);
  assert.match(await text('practiceStamps'),/2 枚/);
  assert.match(await text('practiceHint'),/第 6 关/);
  assert.match(await text('stampLink'),/可补 2 枚/);
  await shot('choose','#stamps');
  await enter(6);
  assert.match(await text('practiceCount'),/2 枚/);
  await shot('target');
  assert.equal(await visible('skipPractice'),true);
  await click('skipPractice');
  assert.equal(level(),8);
  await click('skipPractice');
  assert.equal(level(),6);
  assert.deepEqual(await saved(1),first);
  // Re-enter with seed 2. An early correct choice passes without precision.
  await click('leavePractice');
  assert.equal(await visible('stampPractice'),false);
  await enter(6);
  assert.equal(seed(),2);
  await page.evaluate(()=>{
    hit('tap'); hit('tap'); tick(300);
    hit('pause'); tick(5000); hit('pause'); tick(400); hit('tap'); tick(20000);
  });
  assert.equal(level(),6);
  assert.match(await text('mode'),/通过/);
  assert.doesNotMatch(await text('mode'),/精准通过/);
  assert.equal(await visible('compare'),true);
  assert.deepEqual(await saved(1),first);
  assert.equal(await visible('pause'),false,'one primary retry action is enough');
  await shot('review');
  await click('compare');
  assert.equal(await visible('attempt'),true);
  await wait(10000);
  await page.keyboard.press('Escape');
  await click('tap');
  assert.equal(level(),6);
  assert.equal(seed(),2);
  assert.equal(await visible('stampPractice'),true);
  await precise();
  assert.equal((await saved(1))['strange-02'],2);
  assert.match(await text('practiceCount'),/1 枚/);
  assert.match(await text('goal'),/下一枚.*管心/);
  assert.match(await text('stampLink'),/可补 1 枚/);
  await shot('upgrade');
  await click('tap');
  assert.equal(level(),8);
  assert.equal(await text('tap'),'开始挑战');
  assert.equal(await visible('skipPractice'),false);
  await precise();
  assert.match(await text('tap'),/集章/);
  assert.match(await text('practiceCount'),/本轮补了 2 枚/);
  await shot('complete');
  await click('tap');
  assert.equal(await visible('stampPractice'),false);
  assert.equal(await visible('practiceStamps'),false);
  assert.ok(await by('stamps').evaluate(el=>el.getBoundingClientRect().top<innerHeight));
  assert.deepEqual(await saved(1),{...first,'strange-02':2,'reality-01':2});

  // Week two uses campaign numbers. Replaying or shuffling keeps the
  // target. Explicit navigation or switching modes must release it.
  const night={'w2-cart':2,'w2-cloth':1,'w2-cap':1};
  await open(2,night);
  await enter(22);
  await click('retry');
  assert.equal(level(),22);
  assert.equal(await visible('stampPractice'),true);
  await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(20000); });
  assert.match(await text('mode'),/再试/);
  await click('compare');
  await click('tryAgain');
  assert.equal(await visible('stampPractice'),true);
  assert.equal(level(),22);
  assert.deepEqual(await saved(2),night);
  for (const exit of ['demo','practice','continuous','level']) {
    await open(2,night);
    await enter(22);
    if (exit==='level') await page.locator('.level').nth(3).click();
    else await click(exit);
    assert.equal(await visible('stampPractice'),false,exit);
    assert.deepEqual(await saved(2),night);
  }
  await open(2,night);
  await enter(22);
  await precise();
  await page.keyboard.press('r');
  assert.equal(level(),22);
  assert.equal(await visible('stampPractice'),true);
  assert.equal(await visible('skipPractice'),true,'replaying an upgraded stage must not strand the last target');
  await click('skipPractice');
  assert.equal(level(),24);
  await precise();
  assert.match(await text('practiceCount'),/本轮补了 2 枚/);
  await click('tap');
  assert.equal(await visible('practiceStamps'),false);
  assert.deepEqual(await saved(2),{'w2-cart':2,'w2-cloth':2,'w2-cap':2});
  assert.equal((await saved(1))['reality-01'],2);
  await page.reload();
  await page.waitForSelector('.level');
  assert.equal(await visible('practiceStamps'),false);
  await fits();
  // Once the player has seen the whole week, highlight the remaining
  // precision route and keep the single-stage shortcut available.
  const full=Object.fromEntries(campaignStages.slice(0,19).map(({game})=>[game.id,game.precisionTip ? 2 : 1]));
  await open(1,{...full,'strange-02':1});
  assert.equal(await by('practiceStamps').evaluate(el=>el.classList.contains('primary')),true);
  assert.match(await text('nextStamp'),/挑战精准/);
  assert.doesNotMatch(await text('practiceHint'),/跳过/);
  await enter(6);
  await precise();
  await click('tap');
  assert.match(await text('nextStamp'),/全部集齐/);
  assert.equal(await by('nextStamp').isDisabled(),true);
  // With storage blocked, a real ordinary clear must still create a
  // practice entry immediately, and a real upgrade should retire it.
  await page.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{
    get(){ throw new DOMException('blocked','SecurityError'); },
  }));
  await page.goto(url(1)+'&level=6');
  await page.waitForSelector('.level');
  assert.equal(await visible('practiceStamps'),false);
  await page.evaluate(()=>{hit('tap');hit('tap');tick(700);hit('tap');});
  assert.equal(await visible('practiceStamps'),true);
  await click('practiceStamps');
  assert.equal(level(),6);
  await precise();
  await click('tap');
  assert.equal(await visible('practiceStamps'),false);
  assert.match(await text('stampScope'),/未开放存储/);
  assert.deepEqual(errors,[]);
  console.log('两周补章、原题复练、对照、跳过、退出、手机宽度和标签页保存通过');
} finally {
  await browser.close();
}
