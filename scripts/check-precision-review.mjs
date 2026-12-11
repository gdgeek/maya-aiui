// Optional browser regression. Start preview-night-market.mjs first.
// Playwright stays outside the glasses package and the Node unit test suite.
import assert from 'node:assert/strict';
import { campaignStages, campaignDuration } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState } from '../pages/index/round-runtime.js';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 } });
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
  });
  const level = () => Number(new URL(page.url()).searchParams.get('level'));
  async function open(n, seed = 7) {
    await page.goto('http://127.0.0.1:4179/?play=1&week=' + (n > 20 ? 2 : 1) + '&level=' + n + '&seed=' + seed);
    await page.waitForSelector('.level');
    assert.equal(await page.locator('#continuous').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#lesson').isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  // Observe actual Web Audio sources. Leave decoding, scheduling and playback intact.
  await page.addInitScript(()=>{
    const paths = new WeakMap();
    window.heard = [];
    window.loaded = [];
    const read = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function(...args) {
      const bytes = await read.apply(this,args);
      paths.set(bytes,this.url.split('/').pop());
      return bytes;
    };
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = async function(bytes,...args) {
      const buffer = await decode.call(this,bytes,...args);
      paths.set(buffer,paths.get(bytes));
      loaded.push(paths.get(bytes));
      return buffer;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      heard.push(paths.get(this.buffer));
      return start.apply(this,args);
    };
  });
  await open(6,2);
  // The shadow is on the first umbrella. A correct early choice earns
  // ordinary credit. Opening the comparison pins this exact layout.
  await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(700); hit('tap'); });
  assert.equal(await page.locator('#compare').innerText(),'对照精准示范');
  await page.evaluate(()=>{ hit('compare'); tick(4000); });
  assert.equal(level(),6);
  assert.match(await page.locator('#beatSummary').innerText(),/早点了 0.65 秒/);
  await page.locator('#beatSound').click();
  assert.equal(await page.locator('#soundToggle').getAttribute('aria-pressed'),'true');
  await page.waitForFunction(()=>['cue-low.wav','cue-high.wav'].every(f=>loaded.includes(f)),null,{polling:50});
  assert.match(await page.locator('#lessonTitle').innerText(),/精准示范/);
  assert.match(await page.locator('#attemptHint').innerText(),/稍等.*双星/);
  assert.equal(await page.locator('#yourBeats i').count(),1);
  assert.equal(await page.locator('#demoBeats i').count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const rank = () => page.evaluate(()=>JSON.parse(sessionStorage.getItem('maya.preview.stamps.v1.week1'))['strange-02']);
  assert.equal(await rank(),1);
  if (process.env.REPLAY_SHOTS) {
    await page.locator('#lesson').screenshot({path:process.env.REPLAY_SHOTS+'/precision-phone.png'});
    await page.setViewportSize({width:1000,height:840});
    await page.locator('#lesson').screenshot({path:process.env.REPLAY_SHOTS+'/precision-review.png'});
    await page.setViewportSize({width:320,height:800});
  }
  await page.evaluate(()=>{ heard.length=0; hit('playBeats'); tick(720); });
  assert.deepEqual(await page.evaluate(()=>heard),['cue-low.wav']);
  assert.equal(await page.locator('#mySteps .sounding').count(),1);
  await page.evaluate(()=>tick(660));
  assert.deepEqual(await page.evaluate(()=>heard),['cue-low.wav','cue-high.wav']);
  assert.equal(await page.locator('#steps .sounding').count(),1);
  await page.evaluate(()=>tick(3000));
  assert.equal(await page.locator('#playBeats').innerText(),'播放节奏');
  assert.equal(await rank(),1);
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#lesson').isHidden());
  await page.evaluate(()=>{ hit('compare'); hit('tryAgain'); hit('tap'); hit('tap'); tick(1350); hit('tap'); });
  assert.equal(await rank(),2);
  assert.ok(await page.locator('#compare').isHidden());
  assert.match(await page.locator('#status').innerText(),/升级为精准章/);
  // A missed tap can leave one row empty. Silence is meaningful, and
  // retrying or hiding the page must stop playback without advancing.
  await open(6,2);
  await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(6500); hit('compare'); });
  assert.match(await page.locator('#yourBeats').innerText(),/没有单击/);
  await page.evaluate(()=>{
    hit('playBeats'); tick(200);
    Object.defineProperty(document,'hidden',{value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    tick(5000);
  });
  assert.equal(await page.locator('#playBeats').innerText(),'播放节奏');
  assert.equal(await rank(),2);
  // Miss an actual required action in every ordinary game. Include a
  // second badge round where leaving the cards alone is the solution.
  let checked = 0;
  for (const [index,stage] of campaignStages.entries()) {
    const {game,tier,duration,openingLesson} = stage;
    if (game.endless) continue;
    for (const wait of game.id==='iq-04' ? [false,true] : [false]) {
      let plan, clock, seed=0;
      for (;seed<128;seed++) {
        const s = createRoundState(game,roundRandom(game.id,seed),{
          tier,duration,openingLesson,difficulty:tier/2,roundSeed:seed,
        });
        plan = game.demo(s);
        clock=campaignDuration(stage,0,0,s);
        if ((!plan.length)===wait) break;
      }
      assert.ok(seed<128,game.id);
      await open(index+1,seed);
      await page.evaluate(({wait,duration})=>{
        hit('tap'); hit('tap');
        if (wait) { tick(duration*.7); hit('tap'); }
        tick(duration+100);
      },{wait,duration:clock});
      assert.ok(await page.locator('#compare').isVisible(),game.id);
      await page.evaluate(()=>hit('compare'));
      assert.equal(await page.locator('#demoBeats i').count(),plan.length,game.id);
      assert.equal(await page.locator('#yourBeats i').count(),Number(wait),game.id);
      assert.match(await page.locator('#steps li:last-child b').innerText(),game.precisionTip ? /精准通过/ : /过关/,game.id);
      assert.doesNotMatch(await page.locator('#lesson').innerText(),/NaN|undefined/,game.id);
      await page.evaluate(ms=>{ hit('playBeats'); tick(ms); },clock+500);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),game.id);
      assert.equal(level(),index+1);
      checked++;
    }
  }
  assert.equal(checked,39);

  // The spring latch rejects one mismatch. A quick trailing touch must
  // neither cost another attempt nor hide what happened in the review.
  await open(13,1);
  await page.locator('#soundToggle').click();
  await page.waitForFunction(()=>['land','click','chime'].every(k=>loaded.includes('cue-'+k+'.wav')),null,{polling:50});
  await page.evaluate(()=>{
    hit('tap'); hit('tap');
    tick(330); hit('tap');
    tick(80); hit('tap');
  });
  assert.match(await page.locator('#instruction').innerText(),/弹开/);
  await page.evaluate(()=>{tick(5200);hit('tap');tick(240);});
  // Seed 1 has the longer spring. The lock is still closing at 240 ms.
  assert.match(await page.locator('#instruction').innerText(),/等锁/);
  await page.evaluate(()=>tick(130));
  assert.match(await page.locator('#instruction').innerText(),/确认/);
  await page.evaluate(()=>hit('tap'));
  assert.equal(await page.locator('#mode').innerText(),'通过');
  assert.deepEqual(await page.evaluate(()=>heard.filter(f=>/^cue-(land|click|chime)/.test(f))),
    // Bounce, two visible matching slots, lock, then the confirmation check.
    ['cue-land.wav','cue-chime.wav','cue-chime.wav','cue-click.wav','cue-chime.wav']);
  await page.evaluate(()=>hit('compare'));
  assert.match(await page.locator('#mySteps').innerText(),/第1下.*弹开[\s\S]*第2下.*没生效/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  // Run real play through the Web Audio host, including the result frame.
  // Stop before continuous play can start the following round.
  for(const [n,count] of [[27,2],[28,2],[31,2],[32,3],[33,3],[35,3],[38,2]]) {
    const stage=campaignStages[n-1], {game}=stage;
    const plan=game.demo(createRoundState(game,roundRandom(game.id,7),{duration:stage.duration}));
    await open(n,7);
    await page.locator('#soundToggle').click();
    await page.waitForFunction(()=>['step1','step2','step3','perfect'].every(k=>loaded.includes('cue-'+k+'.wav')),null,{polling:50});
    const notes=await page.evaluate(({plan,duration})=>{
      hit('tap'); hit('tap');
      let elapsed=0;
      for(const p of plan) {
        const at=Math.round(p*duration);
        tick(at-elapsed); hit('tap'); elapsed=at;
      }
      while(elapsed<duration+450 && !heard.includes('cue-perfect.wav')) { tick(20); elapsed+=20; }
      return heard.filter(f=>/^cue-(step|perfect)/.test(f));
    },{plan,duration:campaignDuration(stage)});
    assert.deepEqual(notes,[...['cue-step1.wav','cue-step2.wav','cue-step3.wav'].slice(0,count),'cue-perfect.wav'],game.id);
  }
  // The opening stall catches exactly one rushed push. The live hint,
  // ordinary result and comparison must agree about that contact.
  const cart=campaignStages[20], duration=campaignDuration(cart);
  const [a,b]=cart.game.demo(cart.game.create(roundRandom(cart.game.id,0)));
  const first=Math.round(a*duration), second=Math.round(b*duration);
  await open(21,0);
  await page.evaluate(first=>{hit('tap');hit('tap');tick(first);hit('tap');tick(600);hit('tap');},first);
  assert.match(await page.locator('#instruction').innerText(),/再抢会洒/);
  await page.evaluate(gap=>{tick(gap);hit('tap');tick(1100);},second-first-600);
  assert.equal(await page.locator('#mode').innerText(),'通过');
  assert.match(await page.locator('#status').innerText(),/接住/);
  await page.evaluate(()=>hit('compare'));
  assert.match(await page.locator('#mySteps').innerText(),/抢推被挡住/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  // An ordinary win can keep its advice above the board and show an
  // action below. Do not credit a preview the player skipped or stopped.
  for(const route of ['read','skip','stop']) {
    await open(21,0);
    await page.evaluate(([a,b])=>{
      hit('tap'); hit('tap'); tick(a); hit('tap'); tick(600); hit('tap');
      tick(b-a-600); hit('tap');
      for(let i=0;i<160 && el('mode').textContent!=='通过';i++) tick(20);
    },[first,second]);
    assert.match(await page.locator('#goal').innerText(),/第二下抢早/);
    assert.match(await page.locator('#status').innerText(),/接住.*抽布也等双箭头/);
    assert.ok(await page.locator('#compare').isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.evaluate(route=>{
      tick(route==='skip'?300:900);
      if(route==='stop') hit('pause');
      hit('tap');
      tick(1200);
    },route);
    assert.equal(level(),22);
    assert.equal(await page.locator('#tap').innerText()==='提前开始',route!=='read',route);
  }

  // A clean cart run previews the same gesture and shortens the cloth cue.
  await open(21,0);
  await page.evaluate(([a,b])=>{
    hit('tap');hit('tap');tick(a);hit('tap');tick(b-a);hit('tap');
    for(let i=0;i<80 && !el('goal').textContent.includes('抽布也等双箭头');i++) tick(20);
  },[first,second]);
  assert.match(await page.locator('#goal').innerText(),/抽布也等双箭头/);
  // Measure the new cue from entry, independent of cart speed and the
  // precise-result caption. It should last 1100 ms, not the full 1500.
  await page.evaluate(()=>{
    for(let i=0;i<100 && new URL(location.href).searchParams.get('level')==='21';i++) tick(20);
    tick(1040);
  });
  assert.equal(level(),22);
  assert.equal(await page.locator('#tap').innerText(),'提前开始');
  await page.evaluate(()=>tick(120));
  assert.notEqual(await page.locator('#tap').innerText(),'提前开始');
  // Exercise the optional endings through the actual mobile controls.
  for (const [n,seed,caption,guest] of [[13,1,/倒带回来/],[37,2,/小鼠搭了纸箱车/],
    [39,1,/星光萝卜/,true],[39,7,/星光萝卜/,true],[39,7,/两架鸭机/]]) {
    const stage=campaignStages[n-1], g=stage.game, duration=campaignDuration(stage);
    const s=createRoundState(g,roundRandom(g.id,seed),{duration,roundSeed:seed});
    const taps=n===13 ? [.87,.93] : guest ? [s.passes[s.guest]] : g.demo(s);
    await open(n,seed);
    await page.evaluate(times=>{
      hit('tap'); hit('tap');
      let last=0;
      for(const at of times) { tick(at-last); hit('tap'); last=at; }
      tick(470);
    },taps.map(p=>Math.round(p*duration)));
    assert.match(await page.locator('#status').innerText(),caption);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(errors,[]);
  console.log('精准对照、两轨音序、原题升级、无点击与后台停止通过');
} finally {
  await browser.close();
}
