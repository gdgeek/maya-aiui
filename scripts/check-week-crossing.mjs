// Start preview-night-market.mjs first. Drive the real descent and dialog.
// Only animation time is simulated. Long presses use the browser's timer.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  const page=await browser.newPage({viewport:{width:320,height:800}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    let now=0,frame;
    performance.now=()=>now;
    window.requestAnimationFrame=fn=>{frame=fn;return 1;};
    window.el=id=>document.getElementById(id);
    window.hit=id=>el(id).click();
    window.stall=ms=>{now+=ms;};
    window.tick=ms=>{
      while(ms>0) {
        const dt=Math.min(20,ms);
        now+=dt;
        ms-=dt;
        frame(now);
      }
    };
  });
  const by=id=>page.locator('#'+id);
  const text=id=>by(id).innerText();
  const tick=ms=>page.evaluate(ms=>tick(ms),ms);
  const best=()=>page.evaluate(()=>sessionStorage.getItem('maya.preview.best.v1.endless-descent'));
  async function open(week=1,play=true) {
    await page.goto('http://127.0.0.1:4179/?week='+week+'&level='+week*20+'&seed=7'+(play?'&play=1':''));
    await page.waitForSelector('.level');
  }
  async function cross(id) {
    await by(id).click();
    await page.waitForURL(/week=2/);
    await page.waitForSelector('.level');
    assert.match(await text('number'),/^21/);
    assert.equal(await text('tap'),'开始挑战');
    assert.equal(await by('continuous').getAttribute('aria-pressed'),'true');
  }
  async function checkDialog() {
    assert.equal(await by('exitDialog').isVisible(),true);
    assert.match(await text('exitTitle'),/第 \d+ 层，结算后去夜市/);
    assert.equal(await text('leaveChoice'),'结算去夜市');
    assert.equal(await by('exitSelect').getAttribute('aria-label'),'选择继续游戏');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'exitSelect');
    assert.ok(await page.evaluate(()=>el('exitDialog').scrollWidth<=el('exitDialog').clientWidth));
  }
  async function longPress() {
    await by('screen').focus();
    await page.keyboard.down('Space');
    await by('exitDialog').waitFor({state:'visible'});
    await page.keyboard.up('Space');
  }
  await open();
  assert.match(await text('next'),/跳过下落/);
  await cross('next');
  assert.equal(await best(),null,'skipping a ready stage earns no record');

  await open();
  await page.evaluate(()=>{hit('tap');tick(1500);});
  const score=await best();
  assert.ok(Number(score)>0,'positive floor for settlement');
  assert.match(await text('next'),/结算后去夜市/);
  await by('next').click();
  await checkDialog();
  await tick(10000);
  await page.keyboard.press('Escape');
  assert.equal(await text('mode'),'挑战中');
  await tick(100);
  assert.equal(await text('mode'),'挑战中','dialog time does not advance the fall');
  await by('pause').click();
  await by('next').click();
  await checkDialog();
  // Pin the first option on contact, across the switch to the second.
  await tick(2590);
  await page.keyboard.down('Space');
  await tick(50);
  await page.keyboard.up('Space');
  await by('exitDialog').waitFor({state:'hidden'});
  assert.equal(await text('mode'),'挑战中');
  await by('pause').click();
  await by('next').click();
  await tick(2700);
  assert.equal(await by('exitSelect').getAttribute('aria-label'),'选择结算去夜市');
  if(process.env.CROSSING_SHOTS) await by('exitDialog').screenshot({path:process.env.CROSSING_SHOTS+'/confirm.png'});
  await by('exitSelect').click();
  await by('exitDialog').waitFor({state:'hidden'});
  await tick(5000);
  assert.match(await text('number'),/^20/);
  assert.equal(await text('instruction'),'本次下到第 '+score+' 层');
  assert.match(await text('status'),/已结算/);
  assert.equal(await best(),score);
  assert.equal(await by('replayToggle').isVisible(),false);
  assert.equal(await by('next').isVisible(),false);
  if(process.env.CROSSING_SHOTS) await page.locator('.arcade').screenshot({path:process.env.CROSSING_SHOTS+'/result.png'});
  await cross('tap');

  await open();
  await page.evaluate(()=>{hit('tap');tick(500);});
  await longPress();
  await checkDialog();
  await tick(2800);
  await page.keyboard.press('Space');
  await by('exitDialog').waitFor({state:'hidden'});
  assert.match(await text('tap'),/继续第 21 关/);
  assert.equal(await best(),score,'an earlier exit cannot overwrite the best floor');
  await by('pause').click();
  assert.equal(await text('tap'),'开始挑战');

  // Seed 7 naturally misses its landing at about 2.06 s. Contact just
  // after that deadline must preserve the failure and its replay.
  await page.evaluate(()=>{hit('tap');tick(2000);stall(100);hit('next');});
  assert.equal(await by('exitDialog').isVisible(),false);
  assert.equal(await by('replayToggle').isVisible(),true);
  assert.doesNotMatch(await text('status'),/已结算/);
  await cross('tap');

  // A single press before first contact now has a visible cue. It must
  // still land on both boards through the real browser input path.
  await open();
  await page.evaluate(()=>{hit('tap');tick(500);});
  assert.match(await text('instruction'),/先往右/);
  await tick(180);
  assert.match(await text('instruction'),/现在点一下/);
  await page.keyboard.press('Space');
  await tick(40);
  assert.match(await text('instruction'),/保持向左/);
  await tick(1800);
  assert.ok(Number(await best())>=2);

  await open(1,false);
  assert.equal(await text('next'),'继续第 21 关 →');
  const beforePractice=await best();
  await page.evaluate(()=>{hit('practice');tick(680);});
  assert.match(await text('instruction'),/白色回转牌/);
  assert.equal(await by('tap').isEnabled(),true);
  await page.evaluate(()=>{tick(2000);hit('tap');tick(100);});
  assert.match(await text('instruction'),/不用再点/);
  await tick(2400);
  assert.equal(await text('mode'),'练习完成');
  assert.equal(await best(),beforePractice,'guided turns never award a personal record');
  await open(2);
  await page.evaluate(()=>{hit('tap');tick(100);});
  await longPress();
  assert.equal(await text('exitTitle'),'是否退出本关？');
  assert.equal(await text('leaveChoice'),'退出本关');
  await page.keyboard.press('Escape');
  assert.equal(await text('mode'),'挑战中');
  assert.deepEqual(errors,[]);
  console.log('跨周跳过、游玩与暂停确认、取消恢复、长按结算、自然结束回放和第 40 关退出通过');
} finally { await browser.close(); }
