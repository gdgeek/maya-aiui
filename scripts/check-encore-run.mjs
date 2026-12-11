// Run against preview-night-market.mjs. Inject only prior stamps, draw seeds
// and a controllable clock. Play each layout through the normal tap button.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {campaignDuration,campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState} from '../pages/index/round-runtime.js';

const {chromium} = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  for (const week of [1,2]) {
    const width = week===1 ? 320 : 1100;
    const page = await browser.newPage({viewport:{width,height:800},hasTouch:week===1});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    const by = id=>page.locator('#'+id);
    const click = id=>by(id).click();
    const score = ()=>by('encoreScore').innerText();
    const layout = ()=>new URL(page.url()).searchParams;
    const fits = async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const shot = async name=>{
      if (process.env.ENCORE_SHOTS) await by('encore').locator('..').screenshot({
        path:process.env.ENCORE_SHOTS+'/encore-'+width+'-'+name+'.png'});
    };
    const key = 'maya.preview.stamps.v1.week'+week;
    const weekGames = campaignStages.slice((week-1)*20,(week-1)*20+19).map(s=>s.game);
    const passed = Object.fromEntries(weekGames.filter(g=>g.precisionTip).slice(0,3).map(g=>[g.id,1]));
    const full = Object.fromEntries(weekGames.map(g=>[g.id,g.precisionTip ? 2 : 1]));
    await page.addInitScript(()=>{
      let now=0,frame;
      performance.now=()=>now;
      window.requestAnimationFrame=fn=>{frame=fn; return 1;};
      window.tap=()=>document.getElementById('tap').click();
      window.tick=ms=>{
        while(ms>0) {
          const dt=Math.min(ms,20);
          ms-=dt;
          frame(now+=dt);
        }
      };
      const random = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues=a=>a.length===2 ? a.fill(0).map((_,i)=>i*2) : random(a);
    });
    await page.goto('http://127.0.0.1:4179/?week='+week+'&seed=71'+(week===1 ? '&play=1' : ''));
    async function load(stamps) {
      await page.evaluate(([k,v])=>sessionStorage.setItem(k,JSON.stringify(v)),[key,stamps]);
      await page.reload();
      await page.waitForSelector('.level');
    }
    async function win(retry=false) {
      const stage=campaignStages[Number(layout().get('level'))-1];
      const {game,tier,duration,openingLesson}=stage;
      const roundSeed=Number(layout().get('seed'));
      const state=createRoundState(game,roundRandom(game.id,roundSeed),
        {tier,duration,openingLesson,difficulty:tier/2,roundSeed});
      await page.evaluate(times=>{
        const action=()=>document.getElementById('tap').textContent;
        if(action()==='开始挑战') tap();
        if(action()==='提前开始') tap();
        let prev=0;
        for(const t of times) {tick(t-prev);tap();prev=t;}
        tick(20000);
      },game.demo(state).map(p=>p*campaignDuration(stage,retry ? 1 : 0,0,state)));
      assert.match(await by('mode').innerText(),/精准通过/,game.id);
      await fits();
    }
    await load(Object.fromEntries(Object.entries(passed).slice(0,2)));
    assert.equal(await by('startEncore').isVisible(),false);
    await load(week===1 ? passed : full);
    const home=Object.fromEntries(layout());
    if(week===1) await by('startEncore').tap();
    else await click('startEncore');
    assert.ok(await by('continuous').isDisabled());
    assert.ok(await by('seed').isDisabled());
    assert.equal(await by('retry').isVisible(),false);
    assert.equal(await by('next').isVisible(),false);
    await fits();
    await shot('ready');
    await click('stampLink');
    await click('startEncore');
    const route=[];
    for(let i=0;i<3;i++) {
      if(i) await click('tap');
      route.push(layout().toString());
      if(!i) {
        await page.evaluate(()=>{tap();tick(20000);});
        assert.equal(await by('tap').innerText(),'再试一次');
        await click('compare');
        await click('retryTop');
        assert.equal(layout().toString(),route[0]);
      }
      await win(!i);
      assert.match(await score(),new RegExp('首过 '+i+'/3 .*精准 '+(i+1)+'/3'));
    }
    assert.equal(new Set(route).size,3);
    assert.match(await by('encoreBest').innerText(),/同组最好 2\/3/);
    await shot('finish');
    for(const original of route) {
      await click('tap');
      assert.equal(layout().toString(),original);
      await win();
    }
    assert.match(await score(),/满星首过.*首过 3\/3 .*精准 3\/3/);
    assert.match(await by('encoreBest').innerText(),/同组最好 3\/3/);
    const saved=await page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),key);
    if(week===2) assert.deepEqual(saved,full);
    else assert.deepEqual(Object.values(saved),[2,2,2]);
    await click('swapEncore');
    assert.match(await score(),/首过 0\/3 .*精准 0\/3/);
    if(week===2) assert.notEqual(layout().toString(),route[0]);
    await click('leaveEncore');
    assert.deepEqual(Object.fromEntries(layout()),home);
    assert.ok(await by('continuous').isEnabled());
    assert.equal(await by('continuous').getAttribute('aria-pressed'),String(week===1));
    await click('startEncore');
    await page.locator('.level').nth(4).click();
    assert.equal(await by('encore').isVisible(),false);
    assert.ok(await by('seed').isEnabled());
    if(week===1) {
      // Improving a first-attempt ordinary clear earns a star, but cannot
      // retroactively count as a first-attempt star. Restarting a live
      // round with R also consumes its first attempt.
      await load({'strange-02':1,'strange-12':1,'reality-01':1});
      await click('startEncore');
      await page.evaluate(()=>{tap();tap();tick(700);tap();tick(20000);});
      assert.match(await score(),/首过 1\/3 .*精准 0\/3/);
      await click('pause');
      await win();
      assert.match(await score(),/首过 1\/3 .*精准 1\/3/);
      await click('tap');
      await click('tap');
      await page.keyboard.press('r');
      await win();
      await click('tap');
      await win();
      assert.match(await score(),/首过 2\/3 .*精准 3\/3/);
      assert.match(await by('encoreBest').innerText(),/同组最好 1\/3/);
    }
    assert.deepEqual(errors,[]);
    console.log('Week '+week+' encore passed at '+width+'px');
    await page.close();
  }
} finally {await browser.close();}
