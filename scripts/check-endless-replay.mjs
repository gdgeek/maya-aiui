// Optional browser regression. Start preview-night-market.mjs first.
// Playwright stays outside the glasses package and the Node unit test suite.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    // Keep the rasterizer constant for exact pixel comparisons. Otherwise
    // repeated readbacks can switch Chrome from GPU to CPU antialiasing.
    if (location.search.includes('pixels=1')) {
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,options) {
        return get.call(this,type,type==='2d'?{...options,willReadFrequently:true}:options);
      };
    }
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
    window.seekTo = tick => {
      const slider = el('replaySeek');
      slider.value = tick;
      slider.dispatchEvent(new Event('input',{ bubbles:true }));
    };
  });
  for (const week of [1,2]) {
    const name = week === 1 ? 'descent' : 'flight';
    const key = 'maya.preview.best.v1.endless-' + name;
    const best = () => page.evaluate(k=>sessionStorage.getItem(k),key);
    await page.emulateMedia({ reducedMotion: week===1 ? 'reduce' : 'no-preference' });
    await page.goto('http://127.0.0.1:4179/?play=1&seed=7&week='+week+'&level='+week*20);
    await page.waitForSelector('.level');
    await page.evaluate(()=>{ hit('tap'); tick(6000); });
    assert.ok(await page.locator('#replayToggle').isVisible());
    const score = await best();
    assert.notEqual(score,null);
    const end = await page.evaluate(()=>{
      hit('replayToggle');
      hit('replayPlay');
      tick(500);
      return +el('replaySeek').max;
    });
    const pos = () => page.evaluate(()=>+el('replaySeek').value);
    assert.equal(await pos(),30);
    await page.evaluate(()=>{ hit('replayPlay'); tick(300); });
    assert.equal(await pos(),30);
    await page.evaluate(n=>seekTo(n),end);
    assert.ok(await page.locator('#replayPractice').isDisabled());
    const chosen = week===1 ? 120 : 240;
    await page.evaluate(n=>seekTo(n),chosen);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if (process.env.REPLAY_SHOTS) {
      await page.locator('#replayPanel').screenshot({path:process.env.REPLAY_SHOTS+'/'+name+'-review.png'});
    }
    await page.evaluate(()=>{
      hit('replayPractice'); hit('tap'); hit('tap');
      tick(100); hit('pause'); tick(2000); hit('pause'); tick(16000);
    });
    assert.equal(await best(),score);
    assert.match(await page.locator('#endlessTarget').innerText(),/分段练习/);
    assert.ok(await page.locator('#replayToggle').isVisible());
    await page.evaluate(()=>hit('replayToggle'));
    const later = await page.evaluate(()=>+el('replaySeek').max);
    assert.ok(later>end,name+' correction should survive the original mistake '+later+' vs '+end);
    await page.evaluate(()=>{ hit('replayPractice'); hit('tap'); tick(18000); hit('returnReplay'); });
    assert.equal(await pos(),chosen);
    assert.equal(await page.evaluate(()=>+el('replaySeek').max),end);
    assert.equal(await best(),score);
    await page.evaluate(()=>{ hit('replayPractice'); hit('official'); });
    assert.ok(await page.locator('#returnReplay').isHidden());
    assert.equal(await page.locator('#tap').innerText(),'开始挑战');
    await page.evaluate(()=>{ hit('tap'); tick(800); });
    await page.keyboard.down('Space');
    await page.waitForTimeout(710);
    await page.keyboard.up('Space');
    await page.evaluate(()=>tick(2800));
    await page.keyboard.press('Space');
    await page.waitForTimeout(480);
    assert.match(await page.locator('#status').innerText(),week===1 ? /下落已结算.*去夜市/ : /已退出/);
    assert.ok(await page.locator('#replayToggle').isHidden());
    // Recreate both kinds of verified recovery using real controls. A
    // suggested turn belongs to the start gesture, even after restarting.
    for (const turn of [true,false]) {
      await page.goto('http://127.0.0.1:4179/?play=1&seed=7&week='+week+'&level='+week*20);
      await page.waitForSelector('.level');
      await page.evaluate(({turn,week})=>{
        hit('tap');
        if(!turn) {
          tick(1500); hit('tap');
          tick(week===1?500:800); hit('tap');
        }
        tick(8000); hit('replayToggle');
      },{turn,week});
      const saved=await best();
      assert.ok(await page.locator('#replayAdvice').isVisible());
      await page.locator('#compareRoute').click();
      const at=await pos();
      assert.ok(at>0);
      const goal=await page.evaluate(()=>+el('replaySeek').max);
      await page.evaluate(()=>tick(9000));
      assert.equal(await pos(),goal);
      assert.match(await page.locator('#otherLabel').innerText(),/已避开/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if (process.env.REPLAY_SHOTS && turn) {
        await page.locator('#replayPanel').screenshot({path:process.env.REPLAY_SHOTS+'/'+name+'-compare.png'});
      }
      const same=()=>page.evaluate(()=>el('replayBoard').toDataURL()===el('otherBoard').toDataURL());
      assert.ok(!await same());
      const final=await page.locator('#otherBoard').evaluate(c=>c.toDataURL());
      await page.evaluate(t=>seekTo(t-1),at);
      assert.ok(await same());
      await page.evaluate(t=>seekTo(t),goal);
      assert.ok((await page.locator('#otherBoard').evaluate(c=>c.toDataURL()))===final,'comparison changed after restoring the same frame');
      await page.locator('#practiceRoute').click();
      assert.match(await page.locator('#tap').innerText(),turn?/转身并开始|换道并开始/:/保持并开始/);
      assert.equal(await page.locator('#mode').innerText(),'准备');
      await page.keyboard.press('Space');
      await page.evaluate(()=>{ tick(100); hit('pause'); tick(2000); hit('pause'); });
      await page.evaluate(ms=>tick(ms),(goal-at)*1000/120+80);
      assert.match(await page.locator('#mode').innerText(),/已越过失误点/);
      await page.keyboard.press('r');
      assert.equal(await page.locator('#mode').innerText(),'准备');
      await page.evaluate(()=>{ hit('tap'); tick(18000); });
      assert.match(await page.locator('#mode').innerText(),/已越过失误点/);
      assert.equal(await best(),saved);
      assert.equal(await page.locator('#timeTurn').isVisible(),turn);
      if(turn) {
        await page.locator('#timeTurn').click();
        assert.ok(await page.locator('#turnMeter').isVisible());
        const leadMs=Math.min(at,120)*1000/120;
        // Doing nothing must reproduce the original loss. No hidden turn
        // is injected in this exercise.
        await page.evaluate(()=>{ hit('tap'); tick(9000); });
        assert.match(await page.locator('#drillReport').innerText(),/没有点/);
        await page.keyboard.press('r');
        await page.evaluate(ms=>{
          hit('tap'); tick(ms/2); hit('pause'); tick(2000); hit('pause'); tick(ms/2+100);
        },leadMs);
        assert.match(await page.locator('#instruction').innerText(),/现在点/);
        if(process.env.REPLAY_SHOTS) await page.locator('#screen').screenshot({path:process.env.REPLAY_SHOTS+'/'+name+'-timing.png'});
        await page.evaluate(()=>{ hit('tap'); tick(18000); });
        assert.match(await page.locator('#drillReport').innerText(),/晚0.10 秒.*越过/);
        assert.equal(await best(),saved);
      }
      await page.locator('#returnReplay').click();
      assert.equal(await pos(),goal);
      assert.ok(await page.locator('#otherBoard').isVisible());
      assert.ok((await page.locator('#otherBoard').evaluate(c=>c.toDataURL()))===final,'comparison changed after restoring the same frame');
      await page.locator('#compareRoute').click();
      assert.ok(await page.locator('#otherBoard').isHidden());
    }
    if(week===1) {
      // These two turns leave no verified alternative in this recording.
      await page.goto('http://127.0.0.1:4179/?play=1&seed=7&week=1&level=20');
      await page.waitForSelector('.level');
      await page.evaluate(()=>{ hit('tap'); tick(1000); hit('tap'); tick(800); hit('tap'); tick(6000); hit('replayToggle'); });
      assert.ok(await page.locator('#replayAdvice').isHidden());
      assert.ok(await page.locator('#replayPractice').isEnabled());
    }
    // Hold the same seeded physics frame under three different starting
    // records. Only the side instrument may change. Replaying or practising
    // that frame must never borrow the current attempt's personal flag.
    const samples=[];
    for(const old of [2,1,0]) {
      await page.evaluate(([key,old])=>sessionStorage.setItem(key,String(old)),[key,old]);
      await page.goto('http://127.0.0.1:4179/?pixels=1&play=1&seed=7&week='+week+'&level='+week*20);
      await page.waitForSelector('.level');
      samples.push(await page.evaluate(async week=>{
        const digest=async (id,left=0,right=344)=>{
          const c=el(id), scale=c.width/344;
          const pixels=c.getContext('2d').getImageData(left*scale,0,(right-left)*scale,c.height);
          const hash=await crypto.subtle.digest('SHA-256',pixels.data);
          return Array.from(new Uint8Array(hash)).join('.');
        };
        hit('tap'); tick(1200);
        const label=el('endlessTarget').textContent;
        const cut=week===1?76:32;
        const badge=await digest('board',0,cut), field=await digest('board',cut);
        hit('pause'); tick(3000); hit('pause');
        const same=badge===await digest('board',0,cut);
        tick(5000); hit('replayToggle'); seekTo(144);
        const replay=await digest('replayBoard');
        hit('replayPractice'); hit('tap'); tick(100);
        const practice=await digest('board');
        return {label,badge,field,same,replay,practice,practiceLabel:el('endlessTarget').textContent};
      },week));
    }
    assert.match(samples[0].label,/还差1.追平纪录/);
    assert.match(samples[1].label,/已追平/);
    assert.match(samples[2].label,/新纪录/);
    assert.equal(new Set(samples.map(s=>s.badge)).size,3);
    for(const s of samples) { assert.match(s.practiceLabel,/不计纪录/); assert.ok(s.same,name+' pause moved badge '+s.label); }
    for(const field of ['field','replay','practice']) assert.equal(new Set(samples.map(s=>s[field])).size,1,field);
    console.log(name,{end,chosen,later,score});
  }
  // Play both optional routes through the real 320px controls. Pausing,
  // reviewing and forking must leave the settled collection untouched.
  for (const [week,seed,taps,end,live,bonus] of [
    [1,52,[64,224,332,436,560,656,748,844,940,1032],1048,/三尖冠/,'晶石10颗'],
    [2,9,[312,540,776],1020,/翼星收藏/,'翼星1颗'],
  ]) {
    await page.goto('http://127.0.0.1:4179/?play=1&seed='+seed+'&week='+week+'&level='+week*20);
    await page.waitForSelector('.level');
    const result=await page.evaluate(({taps,end})=>{
      hit('tap');
      let previous=0;
      for(const at of [...taps,end]) {
        tick((at-previous)*1000/120);
        if(at!==end) hit('tap');
        previous=at;
      }
      const read=()=>el('endlessSkill').textContent;
      const live=read();
      hit('pause'); tick(2000);
      const paused=read();
      hit('pause'); tick(10000);
      const settled=read();
      hit('replayToggle'); seekTo(+el('replaySeek').max-30);
      hit('replayPractice'); hit('tap'); tick(500);
      const practice=el('endlessTarget').textContent;
      hit('returnReplay');
      return {live,paused,settled,practice,restored:read(),fits:document.documentElement.scrollWidth<=innerWidth};
    },{taps,end});
    assert.match(result.live,live);
    assert.equal(result.paused,result.live);
    assert.equal(result.settled,'本局 · '+bonus);
    assert.match(result.practice,/分段练习.*不计纪录/);
    assert.equal(result.restored,result.settled);
    assert.ok(result.fits);
    console.log(result.settled+'，暂停和练习返回通过');
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
