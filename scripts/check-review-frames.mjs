// Start preview-night-market.mjs before running this optional Chrome check.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  const page=await browser.newPage({viewport:{width:320,height:800},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    let now=0,frame;
    performance.now=()=>now;
    window.requestAnimationFrame=cb=>{frame=cb;return 1;};
    window.hit=id=>document.getElementById(id).click();
    window.tick=ms=>{
      while(ms>0) {
        const dt=Math.min(ms,20);
        now+=dt;
        ms-=dt;
        frame(now);
      }
    };
  });
  const shown=id=>page.locator('#'+id).evaluate(list=>{
    const left=list.getBoundingClientRect().left;
    return [...list.children].findIndex(card=>Math.abs(card.getBoundingClientRect().left-left)<2);
  });
  const pair=async()=>[await shown('mySteps'),await shown('steps')];
  await page.goto('http://127.0.0.1:4179/?play=1&week=2&level=33&seed=0');
  await page.waitForSelector('.level');
  // The second press arrives while the guest raises a hand. Repeating it
  // crowds the gate. The demo has not yet released its second guest.
  await page.evaluate(()=>{
    hit('tap'); hit('tap'); tick(650); hit('tap');
    tick(1450); hit('tap'); tick(50); hit('tap'); tick(800); hit('compare');
  });
  assert.deepEqual(await pair(),[0,0]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok((await page.locator('#retryTop').boundingBox()).y<100);
  await page.getByRole('button',{name:'你的操作下一张'}).tap();
  assert.deepEqual(await pair(),[1,0]);
  await page.getByRole('button',{name:'同局示范下一张'}).tap();
  assert.deepEqual(await pair(),[1,1]);
  if(process.env.REPLAY_SHOTS) await page.screenshot({path:process.env.REPLAY_SHOTS+'/review-frames.png'});
  await page.evaluate(()=>{hit('playBeats');tick(2110);});
  assert.deepEqual(await pair(),[1,0]);
  await page.evaluate(()=>tick(60));
  assert.deepEqual(await pair(),[2,0]);
  await page.evaluate(()=>tick(550));
  assert.deepEqual(await pair(),[2,1]);
  // Native strip scrolling, including touch swipes, must update the
  // counter, pin the chosen frames and leave the other strip alone.
  await page.locator('#mySteps').evaluate(list=>{list.scrollLeft=list.scrollWidth;});
  await page.waitForFunction(()=>document.querySelector('.player-frames .frame-nav span').textContent==='4 / 4',null,{polling:30,timeout:2000});
  assert.equal(await page.locator('#playBeats').innerText(),'播放节奏');
  await page.evaluate(()=>tick(5000));
  assert.deepEqual(await pair(),[3,1]);
  assert.ok(await page.getByRole('button',{name:'你的操作下一张'}).isDisabled());
  await page.setViewportSize({width:960,height:800});
  const a=await page.locator('#mySteps').boundingBox(),b=await page.locator('#steps').boundingBox();
  assert.ok(a.x+a.width<=b.x && Math.abs(a.y-b.y)<2);
  await page.locator('#retryTop').click();
  assert.equal(await page.locator('#seed').inputValue(),'0');
  assert.ok(await page.locator('#lesson').isHidden());
  assert.equal(await page.locator('#tap').innerText(),'开始挑战');
  await page.evaluate(()=>hit('demo'));
  assert.ok(await page.locator('.player-frames').isHidden());
  assert.ok(await page.locator('#steps').isVisible());
  assert.deepEqual(errors,[]);
  console.log('窄屏逐张对照、独立跟拍、手动停留、宽屏并排和同局重练通过');
} finally { await browser.close(); }
